"""Collect sightseeing candidates from Indian district government sites only.
The file is an editorial worksheet. Verify destinations before inclusion.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit
from bs4 import BeautifulSoup
import subprocess
import re

DISTRICTS = """
agra ahmedabad amritsar visakhapatnam krishna ntr kakinada bangalorerural
bengaluruurban bhopal dehradun indore varanasi haridwar chennai
khordha patna northgoa southgoa vadodara surat gandhinagar gurugram
sonipat rewari hyderabad kolkata lucknow mysore dakshinakannada
meerut muzaffarnagar kozhikode thrissur trivandrum kannur nashik
pune sambhajinagar aurangabadmaha kolhapur jorhat kamrupmetro gangtokdistrict
srinagar jalandhar gurdaspur dindigul nagpur udhagamandalam nilgiris
chandigarh ambala karnal ludhiana shimla kullu kinnaur nainital almora
tehri ernakulam idukki alappuzha kottayam wayanad
kochi mysuru mandya hassan kodagu ramanagara chikkamagaluru udupi
dharwad belagavi vijayanagara koppal hospet kancheepuram chengalpattu
madurai thanjavur coimbatore salem tiruchirappalli puducherry
pondicherry tirunelveli kanyakumari ramanathapuram mathura prayagraj
ayodhya meerut kanpur nagpur jabalpur gwalior ujjain puri darjeeling
ranchi gaya leh jammu eastkhasihills jaipur raigad satara
mumbai mumbaisuburban tirupati vishakhapatnam kanchipuram
""".split()
GOV = set(
    "northgoa southgoa pune ernakulam idukki wayanad kozhikode kannur trivandrum kolhapur varanasi lucknow ahmedabad bharuch vadodara surat gandhinagar alappuzha kottayam leh".split()
)


def links(page):
    soup = BeautifulSoup(page, "lxml")
    found = {}
    for a in soup.select('a[href*="/tourist-place/"]'):
        link = urlsplit(a["href"])
        if link.hostname and link.hostname.endswith((".nic.in", ".gov.in")) and not link.query:
            label = a.get_text(" ", strip=True) or a.get("title", "")
            if link.path not in found or not found[link.path][0]:
                found[link.path] = (label, a["href"])
    return list(found.values())


def fetch(district, cache):
    host = district + (".gov.in" if district in GOV else ".nic.in")
    for prefix in ("", "en/"):
        path = cache / (host + ("-en" if prefix else ""))
        if not path.exists():
            response = subprocess.run(
                [
                    "curl",
                    "-fsL",
                    "--max-time",
                    "25",
                    "--connect-timeout",
                    "9",
                    "https://" + host + "/" + prefix + "tourist-places/",
                ],
                capture_output=True,
            )
            if response.returncode:
                continue
            path.write_bytes(response.stdout)
        items = links(path.read_bytes())
        if items:
            return "\n".join(f"{district}\t{title}\t{url}" for title, url in items)
    return "# " + district


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, default=Path(".cache/tourism"))
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        for result in pool.map(lambda d: fetch(d, args.cache), sorted(set(DISTRICTS))):
            print(result, flush=True)
