# ROUTE • Road atlas

These westbound itineraries are for simulation only. They use precomputed road geometry and require no routing API calls during play. A highway designation can change along a shared stretch, a bypass, an access road or a detour. These files neither establish public access nor track live closures.

| Itinerary | Endpoints | Modelled miles | Shape points |
| --- | --- | ---: | ---: |
| US 20 with park connection | Boston, MA → Newport, OR | 3,294.72 | 18,154 |
| US 6 | Provincetown, MA → Bishop, CA | 3,205.38 | 18,584 |
| US 30 | Atlantic City, NJ → Astoria, OR | 3,079.45 | 14,609 |
| I-90 | Boston, MA → Seattle, WA | 3,083.57 | 14,432 |
| US 50 | Ocean City, MD → West Sacramento, CA | 3,011.03 | 18,845 |
| I-80 | Teaneck, NJ → San Francisco, CA | 2,902.12 | 12,053 |
| Route 66 preserved corridor | Chicago, IL → Santa Monica, CA | 2,287.25 | 11,197 |
| Route 66 modern corridor | Chicago, IL → Santa Monica, CA | 2,138.47 | 7,403 |
| Route 66 via Santa Fe | Chicago, IL → Santa Monica, CA | 2,381.70 | 11,768 |

Mileage is the sum of great-circle segments in the shipped latitude/longitude data using a sphere of radius 6,371 km. The game rounds corners locally for driving. Published highway lengths vary by alignment, date, terminus and whether connecting roads count. The simulator preserves the computed scale without adjusting it to a target mileage.

## Route choices

- US 20 stops at the Yellowstone boundary and resumes on the far side. The game connects the eastern and western sections using park roads from metre 3,790,315 to metre 3,919,067. The trip assumes the open season. See [Yellowstone road access](https://www.nps.gov/yell/planyourvisit/parkroads.htm) and [the FHWA history of US 20](https://highways.fhwa.dot.gov/highway-history/general-highway-history/rambler/ask-rambler-what-longest-road-united-states).
- Route 66 was decommissioned. The preserved itinerary connects surviving alignments with present-day roads and freeway links. The Santa Fe variant follows the older northward bend through New Mexico using current roads, including modern links. It does not reconstruct every 1926 street, abandoned grade or bridge. The modern itinerary prioritizes the freeway corridor. See the [National Park Service on New Mexico realignments](https://www.nps.gov/articles/000/route-66-new-mexico.htm).
- Mapped roads were routed through a sequence of control locations, checked for state order and deviations, and simplified. The chosen roads may differ from a signed route in towns, divided sections, work zones and complex interchanges. Some tight junctions and routing spurs were smoothed or removed. An itinerary is one connected drive with sampled junctions. The complete network of local streets is outside this dataset.

## Sources and permissions

- **Road geometry and maneuver data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)**, routed with [OSRM](https://project-osrm.org/). The road database, including derived coordinates, junction samples and route overviews, is available under the [Open Data Commons Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The machine-readable JSON and index in this directory provide the derivative data.
- [Travel Mapping contributors](https://github.com/TravelMapping/HighwayData) provided a highway itinerary reference for identifying control locations and checking alignments. The bundled geometry comes from routing and processing OSM roads. Raw waypoint files are excluded.
- Selected populated places and approximate populations from [GeoNames](https://www.geonames.org/), [US gazetteer](https://download.geonames.org/export/dump/US.zip), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Selected, filtered for spacing, and projected to route distance. Some labels represent nearby places or metro areas and may mark the point closest to a city instead of its center. Population estimates differ by reporting date.
- Approximate state transitions from the [U.S. Census Bureau 2024 cartographic boundary files](https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip), scale 1:500,000. Very brief boundary oscillations are filtered.

## Data format

Each JSON file contains one westbound itinerary. Distances along the line use metres. The index includes lightweight overviews and the coordinate decoder.

- `line` uses signed latitude and longitude deltas at five decimal places, in encoded polyline format.
- `towns` contains distance, place name, state abbreviation and approximate population.
- `states` contains distance and state abbreviation.
- `junctions` contains distance, exit identifier if reported, observed or inferred maneuver type, approach lane count if known, and an optional label. A zero lane count indicates missing information. Samples are thinned for play. An approach may include turn lanes. Junction timing, signage, road widths, lane layouts, stop controls and traffic events in the game are approximations.
- `freeway` contains estimated start and end distances of freeway-style sections from route numbers and road names. I-80 and I-90 use a continuous freeway profile.
- `parkRoad` records the US 20 park connection.

Land cover on either side of the centerline is sampled from [USGS Annual NLCD 2024](LANDUSE.md). Scenery, individual building footprints, businesses, rest facilities and traffic are simulated. A town label does not identify an actual fuel station or guarantee a public stopping place.

## Selected bridges and tunnels

The `structures` array contains approximate start and end distances in metres, type (`bridge` or `tunnel`) and a short label. Bridge labels describe the water body or feature crossed. They may differ from official structure names. The initial 455 intervals are augmented by the local [crossing inventory](crossings.js). Across all nine alignments the game renders 1,521 water crossings, 3,330 elevated stretches over land or rail, 2,805 overhead cross streets and 29 tunnels. Totals count shared stretches on each alignment. Overhead cross streets include 1,800 labels.

The crossing file contains route-indexed arrays of overhead crossing distances, viaduct spans with an optional railroad flag, water crossing intervals, selected structural types and cross-street names. A smoothed five-metre vertical profile interpolates approach ramps to the road decks. The roadway, vehicle, scenery and camera share that profile. The game estimates the span heights and the highways under or over the main route. Some nearby structures may be consolidated or omitted. The routing data and precomputed inventory are distributed under the ODbL terms above.

These samples use the Federal Highway Administration’s [2025 National Bridge Inventory](https://www.fhwa.dot.gov/bridge/nbi/ascii2025.cfm) and [2026 National Tunnel Inventory](https://www.fhwa.dot.gov/bridge/inspection/tunnel/inventory/download.cfm). Selected highway records were matched by position, facility, direction and route. Adjacent tunnel sections and parallel bridge spans were consolidated where appropriate. Start and end distances are inferred from reference points and reported lengths. Coverage is selective. Roadside water, support geometry, tunnel interiors, clearances and cuttings are simulated.

## Elevation and overview map

The `.dem` files store little-endian signed 16-bit elevation samples in metres at 250 m intervals. Each record is a smoothed center height and two lateral terrain samples. The base data has a 6.8% grade cap. The driving profile is smoothed again after adding the bridge approaches and limited to 6.6% in both directions. Ground measurements can differ from the roadway at cuts, decks, elevated streets and tunnels. Rendered ridgelines and ground detail are procedural.

Terrain Tiles was accessed on 2026-12-30 from [AWS Open Data](https://registry.opendata.aws/terrain-tiles/), using Mapzen Terrarium tiles at zoom 9. United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data from the U.S. National Oceanic and Atmospheric Administration. Canadian terrain data contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). Full [terrain data acknowledgments](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

The planner uses the contiguous states from the U.S. Census Bureau’s cartographic boundary data via [US Atlas](https://github.com/topojson/us-atlas), rendered in a cylindrical projection.

### Distant relief

The same Mapzen Terrain Tiles attribution above applies to the zoom 8 Terrarium samples in `relief/`. Source RGB heights were converted to metres, sampled at 256 or 128 cells per tile, quantized at two metres, delta encoded and gzip compressed in independent tile records. The renderer streams nearby packs. The generated clearances, illustrated viaducts and inferred ramp layouts are simulation geometry.

## Street and footprint data

See [mapped coverage, setbacks and licenses](STREETS.md) for street networks © OpenStreetMap contributors and US Building Footprints © Microsoft, distributed under ODbL 1.0.
