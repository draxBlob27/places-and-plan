"""Compile a compact, directed, intercity road network from OpenStreetMap.
Run from a scratch directory. See DATA.md for the source, licence and commands.
"""

import math
import json
import array
from pathlib import Path
import sys
import subprocess
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
import osmium

# Approximate cruising speeds, km/h. Deliberately below posted limits.
SPEEDS = {"motorway": 92, "trunk": 70, "primary": 53, "secondary": 41, "tertiary": 31}
SPEEDS.update({k + "_link": 32 for k in list(SPEEDS)})
INVALID = {"no", "private", "emergency", "agricultural", "forestry"}
DEGREES = 100000


def filter_roads(source):
    if not Path("highways.osm.pbf").exists():
        subprocess.run(
            [
                "osmium",
                "tags-filter",
                source,
                "w/highway=" + ",".join(SPEEDS),
                "n/place=city,town",
                "-o",
                "highways.osm.pbf",
            ],
            check=True,
        )


def read_ways():
    refs, coords = array.array("q"), array.array("i")
    ends, speeds, directions = [], [], []
    cities = []
    data = (
        osmium.FileProcessor("highways.osm.pbf")
        .with_locations("sparse_mem_array")
        .with_filter(osmium.filter.KeyFilter("place", "highway"))
    )
    for obj in data:
        tags = obj.tags
        if obj.is_node():
            if tags.get("place") not in ("city", "town"):
                continue
            name = (tags.get("name:en") or tags.get("name") or "").strip()
            if name:
                cities.append(
                    [
                        name,
                        round(obj.location.lat, 5),
                        round(obj.location.lon, 5),
                        tags.get("place"),
                        tags.get("alt_name:en", ""),
                    ]
                )
            continue
        if not obj.is_way() or len(obj.nodes) < 2:
            continue
        access = next(
            (tags[k] for k in ("motorcar", "motor_vehicle", "vehicle", "access") if k in tags),
            "yes",
        )
        if access in INVALID or tags.get("area") == "yes" or tags.get("highway") not in SPEEDS:
            continue
        speed = SPEEDS[tags["highway"]]
        if tags.get("surface") in ("gravel", "unpaved", "dirt", "ground"):
            speed = min(25, speed)
        limit = tags.get("maxspeed", "")
        if limit.isdigit() and int(limit) > 0:
            speed = min(speed, int(limit) * 0.9)
        if tags.get("junction") == "roundabout":
            speed = 20
        default_oneway = (
            tags.get("junction") in ("roundabout", "circular") or tags["highway"] == "motorway"
        )
        one = tags.get("oneway", "yes" if default_oneway else "no")
        direction = -1 if one in ("-1", "reverse") else 1 if one in ("yes", "true", "1") else 0
        for n in obj.nodes:
            refs.append(n.ref)
            coords.extend((round(n.lat * DEGREES), round(n.lon * DEGREES)))
        ends.append(len(refs))
        speeds.append(speed)
        directions.append(direction)
    print("towns, ways, points", len(cities), len(ends), len(refs), flush=True)
    Path("towns.json").write_text(json.dumps(cities, ensure_ascii=False))
    np.savez(
        "ways.npz",
        ids=np.frombuffer(refs, dtype="int64"),
        coords=np.frombuffer(coords, dtype="int32").reshape(-1, 2),
        ends=ends,
        speeds=speeds,
        directions=directions,
    )


def segment():
    data = np.load("ways.npz")
    ids, coords, ends = data["ids"], data["coords"], data["ends"]
    # Preserve every shared node. Insert an anchor even along a long isolated road.
    _, inverse, counts = np.unique(ids, return_counts=True, return_inverse=True)
    inverse = inverse.reshape(-1)
    cut = counts[inverse] > 1
    cut[0] = True
    cut[ends - 1] = True
    cut[ends[:-1]] = True
    cut[::32] = True
    keys, first, nodes = np.unique(inverse[cut], return_index=True, return_inverse=True)
    nodes = nodes.reshape(-1)
    points = coords[cut][first]
    dlat, dlon = np.diff(coords, axis=0).T / DEGREES
    length = np.hypot(dlat, dlon * np.cos(np.radians(coords[:-1, 0] / DEGREES))) * 111195
    length[ends[:-1] - 1] = 0
    cumulative = np.insert(length.cumsum(), 0, 0.0)
    sizes = np.diff(cumulative[cut])
    seq = np.searchsorted(ends, np.flatnonzero(cut)[:-1], side="right")
    valid = (sizes > 0.01) & (nodes[1:] != nodes[:-1])
    times = sizes * 3.6 / data["speeds"][seq]
    direction = data["directions"][seq]
    forward, reverse = (direction >= 0) & valid, (direction <= 0) & valid
    a, b = nodes[:-1], nodes[1:]
    start = np.r_[a[forward], b[reverse]]
    end = np.r_[b[forward], a[reverse]]
    metres = np.r_[sizes[forward], sizes[reverse]]
    seconds = np.r_[times[forward], times[reverse]]
    print("node and arc counts", len(points), len(start), flush=True)
    np.savez("segments.npz", points=points, start=start, end=end, metres=metres, seconds=seconds)


def compile_graph():
    data = np.load("segments.npz")
    points, start, end, metres, seconds = [
        data[k] for k in ("points", "start", "end", "metres", "seconds")
    ]
    N = len(points)
    graph = csr_matrix((seconds, (start, end)), shape=(N, N))
    nc, ids = connected_components(graph, directed=True, connection="strong")
    counts = np.bincount(ids)
    good = ids == np.argmax(counts)
    print("main component", good.sum(), "of", N, flush=True)
    # Walk through degree-two nodes until a junction, retaining the driving distance.
    # Suppress duplicate arcs, always keeping the quicker route.
    keep = good[start] & good[end]
    start, end, metres, seconds = [a[keep] for a in (start, end, metres, seconds)]
    pick = np.lexsort((seconds, end, start))
    code = start[pick] * N + end[pick]
    pick = pick[np.r_[True, code[1:] != code[:-1]]]
    start, end, metres, seconds = [a[pick] for a in (start, end, metres, seconds)]
    net = csr_matrix((np.ones_like(start, dtype="int8"), (start, end)), shape=(N, N))
    degree = np.diff((net + net.T).indptr)
    # Keep asymmetrical junctions, e.g. two-way to one-way transitions.
    key = good & ((degree != 2) | (np.diff(net.indptr) != np.bincount(end, minlength=N)))
    # Keep a point at least every few kilometres for projecting restaurant locations.
    # Split randomly long chains deterministically by index.
    key |= good & (np.arange(N) % 7 == 0)
    key[end[metres >= 2200]] = True
    key[start[metres >= 2200]] = True
    # A snapped endpoint must never be confused with a motorway ramp when a
    # slower connected town road is available.
    speed = np.full(N, 200.0)
    np.minimum.at(speed, start, metres * 3.6 / seconds)
    towns = json.loads(Path("towns.json").read_text())
    xy = points / DEGREES * [1, 0.93]
    pool = np.flatnonzero(good & (speed < 68))
    tree = cKDTree(xy[pool])
    all_ids = np.flatnonzero(good)
    all_tree = cKDTree(xy[all_ids])
    for town in towns:
        query = np.array(town[1:3]) * [1, 0.93]
        dist, node = tree.query(query)
        fallback, other = all_tree.query(query)
        use = pool[node] if dist < fallback + 0.009 else all_ids[other]
        key[use] = True
        town.append(int(use))
    active = np.flatnonzero(key[start])
    a = start[active]
    b = end[active].copy()
    m = metres[active].copy()
    s = seconds[active].copy()
    prev = a.copy()
    for i in range(5000):
        pending = np.flatnonzero(~key[b])
        if not len(pending):
            break
        idx = net.indptr[b[pending]]
        idx = idx + (end[idx] == prev[pending])
        assert np.all(start[idx] == b[pending])
        prev[pending] = b[pending]
        b[pending] = end[idx]
        m[pending] += metres[idx]
        s[pending] += seconds[idx]
    else:
        raise ValueError("Unterminated chain")
    compact = np.cumsum(key) - 1
    print(
        "final nodes",
        key.sum(),
        "arcs",
        len(a),
        "long links",
        np.percentile(m, [50, 95, 99, 100]),
        flush=True,
    )
    for town in towns:
        town[-1] = int(compact[town[-1]])
    Path("town-nodes.json").write_text(json.dumps(towns, ensure_ascii=False))
    nodes = points[key]
    assert compact.max() < 2**24
    with open("roads.bin", "wb") as f:
        # contiguous 32-bit words, little-endian. Latitude/longitude are scaled by 1e5.
        np.array([1, len(nodes), len(a)], dtype="<u4").tofile(f)
        nodes.astype("<i4").tofile(f)
        np.r_[0, np.bincount(compact[a], minlength=len(nodes)).cumsum()].astype("<u4").tofile(f)
        np.column_stack((compact[b], np.maximum(1, np.rint(m)), np.maximum(1, np.rint(s)))).astype(
            "<u4"
        ).tofile(f)


if __name__ == "__main__":
    filter_roads(sys.argv[1])
    if not Path("ways.npz").exists():
        read_ways()
    if not Path("segments.npz").exists():
        segment()
    compile_graph()
