"""Order the road graph spatially. Delta and varint encode addresses and coordinates."""

from pathlib import Path
import json
import numpy as np
from scipy.spatial import cKDTree
import shapely


def unsigned(buf, n):
    while n >= 128:
        buf.append(n & 127 | 128)
        n >>= 7
    buf.append(n)


def signed(buf, n):
    unsigned(buf, n * 2 if n >= 0 else -n * 2 - 1)


def morton(x):
    x = x.astype(np.uint64)
    for width, mask in [
        (16, 0x0000FFFF0000FFFF),
        (8, 0x00FF00FF00FF00FF),
        (4, 0x0F0F0F0F0F0F0F0F),
        (2, 0x3333333333333333),
        (1, 0x5555555555555555),
    ]:
        x = (x | x << width) & mask
    return x


def compress(data):
    _, n, m = map(int, data[:3])
    xy = data[3 : 3 + 2 * n].reshape(-1, 2)
    index = data[3 + 2 * n : 4 + 3 * n]
    edges = data[4 + 3 * n :].reshape(-1, 3)
    order = np.argsort(morton(xy[:, 0]) * 2 + morton(xy[:, 1]))
    inverse = np.argsort(order)
    out = bytearray(b"RS1")
    unsigned(out, n)
    unsigned(out, m)
    lat, lon = 0, 0
    for i, node in enumerate(order):
        y, x = map(int, xy[node])
        signed(out, y - lat)
        signed(out, x - lon)
        lat, lon = y, x
        unsigned(out, int(index[node + 1] - index[node]))
        for target, metres, seconds in edges[index[node] : index[node + 1]]:
            signed(out, int(inverse[target]) - i)
            unsigned(out, int(metres))
            unsigned(out, int(seconds))
    Path("india.bin").write_bytes(out)
    return xy[order] / 1e5, inverse


def towns(xy, inverse):
    districts = json.loads(Path("states.geojson").read_text())["features"]
    states = [x["properties"]["st_nm"] for x in districts]
    polys = [shapely.geometry.shape(x["geometry"]) for x in districts]
    tree = shapely.STRtree(polys)
    settlements = json.loads(Path("town-nodes.json").read_text())
    rows = []
    for name, lat, lon, kind, alt, old in settlements:
        point = shapely.Point(lon, lat)
        idx = tree.nearest(point)
        node = int(inverse[old])
        if (
            polys[idx].distance(point) > 0.04
            or np.linalg.norm((xy[node] - [lat, lon]) * [111, 104]) > 10
        ):
            continue
        if name == "Delhi" and states[idx] == "Delhi":
            continue
        if name == "New Delhi":
            name = "Delhi"
        if name == "Panaji":
            name = "Goa"
        rows.append([name, states[idx], lat, lon, node, int(kind == "city")])
    rows.sort(key=lambda r: (-r[-1], r[0], r[1]))
    Path("towns-compact.json").write_text(
        json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n"
    )
    print(len(rows), "places")


if __name__ == "__main__":
    import shapely.geometry

    towns(*compress(np.fromfile("roads.bin", dtype="<i4")))
