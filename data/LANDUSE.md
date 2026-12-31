# Roadside land cover

ROUTE samples the [U.S. Geological Survey Annual National Land Cover Database](https://www.usgs.gov/centers/eros/science/annual-nlcd-data-access) for 2024. The source is the conterminous United States land cover layer from the [Multi-Resolution Land Characteristics Consortium](https://www.mrlc.gov/data-services-page). The game uses compact local profiles and makes no requests to the map service during play.

## How the profiles were made

1. Sample each of the nine mapped routes every 200 metres along the line. Measure left and right relative to the westbound direction of travel.
2. Query the [MRLC Annual NLCD Web Map Service](https://www.mrlc.gov/geoserver/mrlc_Land-Cover-Native_conus_year_data/wms?service=WMS&version=1.1.1&request=GetCapabilities) using the 2024 layer in longitude and latitude. The sampled map resolution is roughly 100–135 metres, coarser than the original 30 m classification.
3. On each side, use a grid of 15 samples centred 100, 200 and 300 metres away from the route, distributed over 312 metres of road length. This helps keep pavement from dominating the score in rural areas.
4. Group the land classes as shown below. Smooth values along the road with a Gaussian kernel of 120 metres standard deviation, quantize to 16 levels and encode repeated values. Each alignment has separate left and right profiles in [land.js](land.js).

| Score | Land cover classes | Weight |
| --- | --- | --- |
| Development | Developed open space, low, medium and high intensity (21–24) | 0.2, 0.85, 1, 1 |
| Dense development | Medium and high intensity (23–24) | 0.7, 1 |
| Agriculture | Pasture or hay and cultivated crops (81–82) | 1 |
| Tree cover | Deciduous, evergreen and mixed forest, plus woody wetlands (41–43, 90) | 1 |
| Water | Open water (11) | 1 |

These scores describe the surrounding area. For example, developed land can include paved parking areas. The game estimates building types, density, setbacks and other local details. Individual properties and precise shorelines are outside the resolution of this data.

Source land cover courtesy of USGS EROS and MRLC. Route geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The route-indexed data is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See the [road atlas](CREDITS.md) for the complete route credits.

## Street and footprint data

See [mapped coverage, setbacks and licenses](STREETS.md) for street networks © OpenStreetMap contributors and US Building Footprints © Microsoft, distributed under ODbL 1.0.
