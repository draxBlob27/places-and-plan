"""Refresh factual restaurant candidates from public regional guide HTML.

This is an editorial import, never run by the app. No ratings, review text,
personal data or publisher images are retained. Review changes before release.
"""

import argparse
import json
from pathlib import Path
import re
import subprocess
import time
from urllib.parse import urljoin

REGIONS = """india agra ahmedabad amritsar andhra-pradesh bangalore central-india
chennai delhi eastern-india goa gujarat haryana hyderabad jaipur jodhpur
karnataka kerala kolkata lucknow maharashtra mumbai new-delhi north-eastern-india
northern-india panaji pune punjab rajasthan southern-india tamil-nadu telangana
uttar-pradesh west-bengal western-india""".split()
BASE = "https://www.tasteatlas.com/"
MARKER = "window.ta.whereToEatData = "


def read_region(page, slug):
    if MARKER not in page:
        raise ValueError(f"{slug}: unexpected guide format")
    entries, _ = json.JSONDecoder().raw_decode(page.split(MARKER, 1)[1])
    for entry in entries:
        if (entry.get("Country") or {}).get("UrlLink") != "india":
            continue
        location = entry.get("Location") or {}
        lat, lon = location.get("Lat"), location.get("Long")
        link = entry.get("UrlLink", "")
        if not lat or not lon or not re.fullmatch(r"[\w-]+", link):
            continue
        dishes = list(dict.fromkeys(d["Name"] for d in entry["Dishes"] if d.get("Name")))
        if not dishes:
            continue
        yield dict(
            name=entry["Name"],
            city=entry["Region"]["Name"],
            address=entry["Address"],
            lat=round(lat, 5),
            lon=round(lon, 5),
            dishes=dishes,
            source=urljoin(BASE, link),
            guide=slug,
        )


def import_guides(cache, refresh):
    cache.mkdir(exist_ok=True, parents=True)
    found = {}
    for slug in REGIONS:
        path = cache / (slug + ".html")
        if refresh or not path.exists():
            time.sleep(2)
            raw = subprocess.check_output(
                [
                    "curl",
                    "-fsSL",
                    "--max-time",
                    "45",
                    "--user-agent",
                    "Raasta/1.0 (editorial research)",
                    f"{BASE}{slug}/restaurants",
                ]
            )
            if MARKER.encode() not in raw:
                raise ValueError(f"Check guide {slug} before continuing")
            path.write_bytes(raw)
        for record in read_region(path.read_text(), slug):
            found.setdefault(record["source"], record)
        print(slug, len(found), flush=True)
    return list(found.values())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, default=Path(".cache/tasteatlas"))
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--output", type=Path, default=Path(".cache/candidates.json"))
    args = parser.parse_args()
    rows = import_guides(args.cache, args.refresh)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n")
