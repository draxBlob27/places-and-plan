# Guide and route data

## Coverage as of 22 December 2026

The bundled snapshot contains 4,691 searchable town and city records and 704 recommendations with 567 distinct primary source links. There are 383 food entries across 171 localities, with 718 dish or drink suggestions. All 133 destinations with sightseeing guides have food entries as well. There are 321 sights. The other localities with food entries include highway towns. Named places can share a name, so choose the displayed state when searching.

The app offers a selection and does not rank every restaurant in India. A missing entry means there was no reviewed match in this release. Route coverage and destination coverage are separate. Restaurant availability, dishes, opening hours and current road conditions can change. The catalogue is updated between releases. No site is scraped during a user’s trip search.

## Where the recommendations come from

| Source group | Food entries | Why it is included |
| --- | ---: | --- |
| [TasteAtlas](https://www.tasteatlas.com/india/restaurants) | 178 | Regional lists connect named restaurants and specific dishes with addresses and map points. Each entry also has a link to its regional list. |
| [Condé Nast Traveller India](https://www.cntraveller.in/) | 147 | Food editors and local specialists identify highway stops, notable dishes and destination restaurants. |
| [Incredible India](https://www.incredibleindia.gov.in/) | 14 | The Ministry of Tourism’s local culinary guides name places to try regional dishes. |
| [Madhya Pradesh Tourism](https://www.mptourism.com/destination-khajuraho.php) | 2 | The state tourism board names local dishes and places to eat in Khajuraho and [Gwalior](https://www.mptourism.com/destination-gwalior.php). |
| Individual restaurants and hotels | 42 | First-party pages document a venue, branch, menu or speciality. These are labelled separately because the venue supplies the information. |

Sight references come from UNESCO World Heritage, state or district tourism and government pages, and the institutions responsible for the site. Some official city and heritage pages cover more than one sight. Each listing carries its own source link. Original articles, publisher photos, ratings and user reviews are excluded. The static illustrations were created with image-generation tools during development and represent categories, food and landscapes. No generative model runs in the app.

The packaged `Raasta-sources.csv` is an audit sheet. Separate columns identify the primary source, regional list and official menu where available. Food recommendations use source-supported dishes and serving suggestions, with editorial notes when useful. Branch pages establish the location. Where a chain publishes a common menu, the suggestions reflect its listed items and availability may vary by store. For example, [Karnal Haveli](https://karnalhaveli.com/) links to its [Punjabi menu](https://karnalhaveli.com/wp-content/uploads/2024/09/Karnal-Haweli-Menu.pdf). Map coordinates may also use OpenStreetMap or an approximate neighbourhood point. Sight entries use a named Google Maps search when opened, so the sheet leaves those coordinates blank.

## How to review and refresh the guide

The reviewed inputs are `catalog/tasteatlas.tsv`, `catalog/field-notes.tsv`, `catalog/sights.tsv` and `catalog/additional-towns.tsv`. Normal builds read these files and need no research network access. The optional tools collect candidates from public HTML for human review. Observe the source’s terms, robots rules and permissions. Keep cached research private and stop on access or layout errors.

```sh
python3 -m pip install beautifulsoup4 lxml
python3 tools/tasteatlas.py
python3 tools/tourism.py > .cache/sight-candidates.tsv
```

- `tools/tasteatlas.py` reads factual restaurant fields from 35 regional guide pages. It uses the lists embedded in the page HTML, filters to India and deduplicates publisher links. Inspect `.cache/candidates.json` before editing the reviewed TSV. Pass `--refresh` only for an intentional new import.
- `tools/tourism.py` reads official district visitor listings. Inspect each source for the name, destination and practical details before adding an original tip.
- For other food entries, check the editorial or venue page for the exact branch and suggested order. For example, [the coastal Karnataka guide](https://www.cntraveller.in/story/mangalore-bhatkal-karwar-udupi-best-highway-food-joints-near-bengaluru-3/) supports specific highway stops. Keep the linked URL, avoid tracking parameters and separate dishes with ` | `.
- Review venue points against the address or mapped place. For field notes, coordinates at neighbourhood precision use fewer than four decimal places for at least one coordinate. The build labels 121 entries as area estimates. The other 262 have venue-level map points, which can still differ from the vehicle entrance. Never add decimal precision just to remove an estimate label.
- `tools/catalog.mjs` validates unique IDs, valid source links, coordinate ranges, city matches, featured route coverage and suggested towns. `tests/catalog.test.mjs` limits publishers to reviewed domains and checks original fields against the compiled listings. Run `npm test` and the native routing checks before distribution. Tests check consistency and attribution. A current menu or open restaurant requires separate verification.

## Road network and licence

The bundled offline road network and town database are derived from **© OpenStreetMap contributors** and made available under the [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Read the [OpenStreetMap copyright and attribution information](https://www.openstreetmap.org/copyright). The source package distributes the full compact database in `catalog/india.bin`, its town index in `catalog/towns-compact.json`, town additions, and the extraction and packing code. Preserve these notices when redistributing the data. The ODbL applies to the derived map database. Editorial references, software, typefaces and artwork have separate rights. Review the source sites’ rights and terms before commercial reuse.

| Input | SHA-256 for the snapshot used |
| --- | --- |
| [Geofabrik India extract for 21 December 2026](https://download.geofabrik.de/asia/india-261221.osm.pbf) | `06c7db38223d31299a3d3c17cb5ff1c7a4562155bed43c7d37cf4be02ac614e3` |
| [India state boundaries](https://raw.githubusercontent.com/udit-001/india-maps-data/main/geojson/india.geojson) used to assign state labels | `e724c14bc5ee68bcdd6cee8c89222b80cb61e180e55c1dab3d067f09b3b9dc8f` |
| Distributed `catalog/india.bin` | `f1d3b714006e7ddf50ac3d4df2efcce566ab32966a3030a61f38c23b6cd71878` |

Geofabrik rotates old extracts. If the snapshot is unavailable, use the [current India extract](https://download.geofabrik.de/asia/india.html), verify its published checksum and document the new date. For a new import use a **fresh scratch directory** because the tools reuse large intermediate files. Install the Osmium command-line program (`osmium-tool`) and Python bindings separately. Allow several GB of disk and RAM. Start at the repository root.

```sh
python3 -m pip install osmium numpy scipy 'shapely>=2'
repo="$PWD"
mkdir -p .cache
work=$(mktemp -d "$repo/.cache/roads-XXXXXXXX")
cd "$work"
curl -fSL https://download.geofabrik.de/asia/india-261221.osm.pbf -o india.osm.pbf
curl -fSL https://raw.githubusercontent.com/udit-001/india-maps-data/main/geojson/india.geojson -o states.geojson
echo '06c7db38223d31299a3d3c17cb5ff1c7a4562155bed43c7d37cf4be02ac614e3  india.osm.pbf' | sha256sum --check -
echo 'e724c14bc5ee68bcdd6cee8c89222b80cb61e180e55c1dab3d067f09b3b9dc8f  states.geojson' | sha256sum --check -
python3 "$repo/tools/roads.py" india.osm.pbf
python3 "$repo/tools/pack.py"
```

Review both output files before replacing the corresponding files in `catalog/`. Regenerate both together since each town points to a numbered road node. A change can affect trip times, town selection and food ordering. Run parity tests for web and Android and inspect changed routes before release.

## What a route means

The compact graph contains 851,121 junctions and 1,873,049 directed edges. It includes motorway, trunk, primary, secondary and tertiary roads and their links. The import accounts for one-way tags, some access restrictions, surfaces and speed limits, then keeps the largest strongly connected component. It compresses non-branching segments. The town index has 4,635 extracted records and 56 additional entries. For this release the destination labelled Goa uses Panaji as its centre.

The web and Java implementations use A* with estimated travel times, typically 92, 70, 53, 41 and 31 km/h for the road classes above. Links use 32 km/h by default. A via town splits the trip into two legs. Street-level turn rules, real-time closures, road works, current conditions, traffic, tolls and reliable last-mile navigation require separate checking. The map is a simplified overview.

A local point-to-segment calculation associates restaurants with their closest route segment and orders them by progress along the drive. Restaurants in the start and end cities are excluded from the intermediate list. A buffer of up to 7 km at either end avoids presenting very early and very late stops. The default radius is 10 km. The app widens to 25 km if that is the nearest available coverage. A 5 km filter is also available. Shown offsets are **straight-line estimates**. A divider, closed exit or access road can make the actual detour longer.

For 23 popular pairs the guide provides suggested via towns. On other routes the planner looks for up to three towns close to the current route, with a sourced food listing within 8 km of the town centre. It considers centres within 28% of trip length, capped at 70 km, and skips the ends of the route. A town’s distance from the route is a straight-line estimate. The drive only changes when the user selects a town. This avoids extra network requests and keeps stops on possible alternative roads separate from the direct route.

When enabled, Google’s route is used in memory for timing, distance and stop matching. The original third-party route is excluded from saved bookmarks, distribution files and the OpenStreetMap basemap. See [setup and privacy](README.md) for configuration and limitations.
