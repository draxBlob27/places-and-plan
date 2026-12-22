"""Package the two clients, the deployable web server and reviewed provenance.

The allowlists exclude machine-specific state, SDKs, keystores, service secrets
and raw source-site HTML. Run this from npm run release.
"""

import csv
import hashlib
import json
import os
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "out"
DOCS = ["README.md", "DATA.md", "THIRD_PARTY_NOTICES.txt"]
MEDIA = [
    "Raasta-demo.mp4",
    "Raasta-desktop.png",
    "Raasta-route.png",
    "Raasta-Android-home.png",
    "Raasta-Android-trip.png",
    "Raasta-Android-sights.png",
]
IMAGES = [
    "coasts.webp",
    "food.webp",
    "ghats.webp",
    "icon192.png",
    "icon512.png",
    "posters.webp",
    "sights.webp",
    "snacks.webp",
    "specials.webp",
]
DIST = [
    "app.js",
    "app.webmanifest",
    "dm.woff2",
    "icon.svg",
    "index.html",
    "india.bin",
    "italic.woff2",
    "route-points.json",
    "routing.js",
    "serif.woff2",
    "style.css",
    "sw.js",
] + ["images/" + name for name in IMAGES]
SOURCE = (
    [
        ".gitignore",
        ".vercelignore",
        "downloads/Raasta.apk",
        "vercel.json",
        "package.json",
        "package-lock.json",
        "server.mjs",
        "visits.mjs",
        "android/AndroidManifest.xml",
        "android/Artwork.java",
        "android/Atlas.java",
        "android/MainActivity.java",
        "android/Roads.java",
        "android/RouteService.java",
        "android/Ui.java",
        "android/build.sh",
        "android/prepare-linux.sh",
        "catalog/additional-towns.tsv",
        "catalog/field-notes.tsv",
        "catalog/india.bin",
        "catalog/sights.tsv",
        "catalog/tasteatlas.tsv",
        "catalog/towns-compact.json",
        "tests/AndroidRoutes.java",
        "tests/android.sh",
        "tests/browser.py",
        "tests/catalog.test.mjs",
        "tests/routing.test.mjs",
        "tests/server.test.mjs",
        "tests/vercel.test.mjs",
        "tools/build.mjs",
        "tools/catalog.mjs",
        "tools/mobile-fonts.py",
        "tools/mobile.mjs",
        "tools/pack.py",
        "tools/release.py",
        "tools/roads.py",
        "tools/tasteatlas.py",
        "tools/tourism.py",
        "tools/vercel.mjs",
        "web/app.js",
        "web/app.webmanifest",
        "web/guide.js",
        "web/icon.svg",
        "web/icons.js",
        "web/index.html",
        "web/map.js",
        "web/planner.js",
        "web/roads.js",
        "web/style.css",
        "web/sw.js",
    ]
    + DOCS
    + ["web/images/" + name for name in IMAGES]
    + ["android/fonts/" + name + ".ttf" for name in ("body", "brand", "italic", "medium", "serif")]
)


def csv_field(value):
    """Keep spreadsheet programs from interpreting a name or tip as a formula."""
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def source_index(data):
    name = "Raasta-sources.csv"
    records = data["eats"] + data["sights"]
    with (OUT / name).open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "City",
                "Category",
                "Name",
                "What to order",
                "Address or area",
                "Note",
                "Location precision",
                "Latitude",
                "Longitude",
                "Publisher",
                "Source URL",
                "Regional guide URL",
                "Official menu URL",
                "Listing ID",
            ]
        )
        for row in sorted(records, key=lambda r: (r["city"], r["id"])):
            food = "dishes" in row
            values = [
                row["city"],
                "Food" if food else "Sight",
                row["name"],
                " | ".join(row.get("dishes", [])),
                row.get("address", ""),
                row.get("note", ""),
                ("Area estimate" if row["area"] else "Venue point") if food else "Name search",
                *row.get("pos", ["", ""]),
                row["publisher"],
                row["source"],
                row.get("guide", ""),
                row.get("menu", ""),
                row["id"],
            ]
            writer.writerow([csv_field(v) for v in values])
    with (OUT / name).open(encoding="utf-8-sig", newline="") as handle:
        saved = list(csv.DictReader(handle))
    assert len(saved) == len(records)
    assert {p["Listing ID"]: p["Source URL"] for p in saved} == {
        r["id"]: r["source"] for r in records
    }
    print(
        f"{name} contains {len(records)} references to {len({r['source'] for r in records})} source pages"
    )
    return name


def write_zip(name, files, extras=None):
    """Each output has an explicit file list and no dependency on a Git worktree."""
    path = OUT / name
    with ZipFile(path, "w", compression=ZIP_DEFLATED, compresslevel=6) as archive:
        for dest, src in sorted(files.items()):
            if src.is_symlink() or not src.resolve().is_relative_to(ROOT) or not src.is_file():
                raise ValueError(f"Unexpected input for {dest}")
            packed = src.suffix in {".apk", ".zip", ".png", ".mp4", ".webp", ".woff2"}
            archive.write(src, dest, compress_type=ZIP_STORED if packed else ZIP_DEFLATED)
        for extra, value in (extras or {}).items():
            archive.writestr(extra, value)
    with ZipFile(path) as check:
        assert set(check.namelist()) == set(files) | set(extras or {})
        assert check.testzip() is None
    print(f"{name} verified, {path.stat().st_size:,} bytes")
    return name


def checksums(files):
    lines = []
    for name, path in sorted(files.items()):
        h = hashlib.sha256()
        with path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(1 << 20), b""):
                h.update(chunk)
        lines.append(f"{h.hexdigest()}  {name}\n")
    return "".join(lines)


def main():
    if os.environ.get("RAASTA_ROUTE_ORIGIN"):
        raise SystemExit(
            "The offline release needs a clean RAASTA_ROUTE_ORIGIN. Use npm run apk for connected builds."
        )
    data = json.loads((ROOT / ".cache/guide.json").read_text(encoding="utf-8"))
    roads = (ROOT / "catalog/india.bin").read_bytes()
    if (ROOT / "dist/india.bin").read_bytes() != roads:
        raise ValueError("Web data is stale")
    with ZipFile(OUT / "Raasta.apk") as apk:
        assert apk.testzip() is None
        assert apk.read("assets/routing.txt") == b""
        assert apk.read("assets/india.bin") == roads
        assert len(apk.read("assets/places.tsv").splitlines()) == len(data["sights"]) + len(
            data["eats"]
        )
        assert len(apk.read("assets/towns.tsv").splitlines()) == len(data["towns"])
        assert apk.read("assets/sights.webp") == (ROOT / "web/images/sights.webp").read_bytes()
        assert not any(n.lower().endswith((".p12", ".jks", ".key", ".pem")) for n in apk.namelist())
    index = source_index(data)
    website = {f"dist/{name}": ROOT / "dist" / name for name in DIST}
    website.update({name: ROOT / name for name in ["server.mjs"] + DOCS})
    web = write_zip("Raasta-web.zip", website)
    src = write_zip("Raasta-source.zip", {name: ROOT / name for name in SOURCE})
    downloads = {name: OUT / name for name in ["Raasta.apk", "Raasta.html", web, src, index]}
    downloads.update({name: OUT / name for name in MEDIA if (OUT / name).is_file()})
    bundle = {name: ROOT / name for name in DOCS}
    bundle.update(downloads)
    full = write_zip("Raasta-complete.zip", bundle, {"SHA256SUMS.txt": checksums(bundle)})
    downloads[full] = OUT / full
    (OUT / "SHA256SUMS.txt").write_text(checksums(downloads), encoding="utf-8")


if __name__ == "__main__":
    main()
