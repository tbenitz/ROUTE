# Mapped towns and roadside buildings

Open **Mapped towns → Pontiac, IL → Ride along** under the interstate bypass. The 6.9-mile drive leaves I-55 at Exit 201 and rejoins at 197. Take over with steering, throttle or brake. Choose **Drive** and release **P** to take the exit yourself. The amber route leads through town to a green return point. **Tab** changes map scale, **Y** starts the guide before the first exit and **R** recovers to the main route.

## Coverage

| Route option | Mapped towns |
| --- | --- |
| Route 66, preserved and historic | Dwight, Pontiac, Lincoln (Illinois) |
| Route 66, interstate bypass | Pontiac, Lincoln (Illinois), Holbrook, Winslow, Williams, Seligman (Arizona) |
| I-80 | Kearney (Nebraska), Elko, Battle Mountain, Winnemucca (Nevada) |
| I-90 | Hardin, Laurel, Livingston, Belgrade, Deer Lodge (Montana) |
| US 6 | Minden, Holdrege, McCook (Nebraska) |
| US 20 | O’Neill, Valentine, Chadron (Nebraska) |
| US 30 | Cozad, Gothenburg, Sidney (Nebraska) |
| US 50 | Ely, Fallon (Nevada) |

There are 32 drives from 29 map extracts. Pontiac and Lincoln each have two approaches, giving 27 unique municipalities. Fifteen drives use interchanges. The others connect two different points on a surface road. The preserved and historic options share three extracts. Generated town loops remain elsewhere.

## What the data represents

The [street files](streets/) contain cropped networks from [Geofabrik US extracts](https://download.geofabrik.de/north-america/us.html). A shared node allows turns. A crossing without a shared node stays separate. The route planner follows one-way edges through a selected town waypoint to a downstream junction. Side streets can end at the map boundary. The game does not enforce every turn restriction or reproduce every traffic control. Street widths, ramp connections to the smoothed highway, building models and local relief are approximations. Cross streets can rise over the highway. The surrounding surface is fitted to the main road at each end of the mapped zone. Main route elevations use [250 m terrain samples](CREDITS.md#elevation-and-overview-map). The driving display shows simulated feet and signed grade. Do not use the map for navigation.

Street data uses metres east and south relative to the route at station m. Point heights are offsets above local ground. Ways list a name, road class, one-way flag and point indices. Entries and returns pair point indices with road stations and available exit labels. The path array is the suggested itinerary. Buildings use approximate footprint centers, dimensions and angles. Service drives, private access and paths are excluded from the intended public street network.

The [roadside profiles](sites/) use [Microsoft US Building Footprints](https://github.com/microsoft/USBuildingFootprints) legacy v2 state extracts. For each side of the road, the scan uses the nearest qualifying footprint center in each 50 m bin, 10–158 m from the sampled centerline. It skips small footprints below about 58 square metres of estimated bounding area. Six samples in each 150 m group store 159 minus distance in metres, with zero for no evidence. Empty groups are run-length encoded. This limits procedural lots and shifts setbacks. [Land cover](LANDUSE.md) helps determine the kind of scenery. Footprints are inferred from imagery and can be incomplete or outdated. The simulation still estimates services, farm details and individual structures.

The all-route scenery scan counted 100,225 generated lots compared with 443,090 before footprint filtering. Counts include repeated corridors and exclude separately streamed mapped buildings. They are a regression measure, not a census.

## Credits

Street geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Building footprints © Microsoft. The derived street, building and setback databases are available in this repository under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
