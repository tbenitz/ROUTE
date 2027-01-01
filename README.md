# ROUTE

A westbound driving simulator for Chrome with nine vehicles, seven highways, and a personal radio. Start at an ocean, pick a shorter leg between towns, or drive a historic corridor. The game runs in the browser from this repository’s root.

**[Open ROUTE on GitHub Pages](https://tbenitz.github.io/ROUTE/)** for a drive. The Pages source is **Deploy from a branch → main → / (root)**. No build step, server application, account or API key is needed. Use HTTP or HTTPS so Chrome can load the modules, assets and route worker.

![Opening panorama from the Photoreal Skies collection](assets/open-road.webp)

## Landscape and 2K pavement

All nine route variants share compressed pavement scans, 3D roadside trees, layered grass, region-dependent fields, and a terrain horizon with distant wooded stands. The density and color vary by location. Desert sections retain arid ground cover. Distant buildings use simplified solids textured from the same models as the near view.

The Pontiac stretch of Modern Route 66 also has individually fitted interstate ramps, pavement tiles, field plots and bridge undersides. Other towns keep their existing street layouts. On a slow GPU try **Balanced** first, then **Eco**. Use `npm run test:geometry` with Node 22.15+ for additional scene checks.

## Pontiac road test

[Try the 10-mile 2K road test](https://tbenitz.github.io/ROUTE/?pontiac). Choose **I-55 road trip** for ten uninterrupted miles or **Overpasses** to start near the first bridge. **Town detour** keeps the drive between Exits 201 and 197 available. The **Original** setting keeps the older pavement for comparison. See [controls and test notes](PONTIAC.md).

## Mapped towns

Select **Mapped towns → Pontiac, IL → Ride along** to leave I-55 at Exit 201, cross Pontiac and return at 197. Steer or brake to take over. **Tab** enlarges the map. **Drive** starts in manual mode with the parking brake on. See [coverage, controls and sources](data/STREETS.md) for all 32 drives. The weather display includes road elevation in feet and grade in percent.

## Realism review

Open **Realism review** beside View map or from the pause menu. There are 19 test drives with a local checklist and notes. Start with Chicago, release **P**, and take the right ramp manually. Amber lines on the inset map lead to and from town. **R** puts you back in lane. See the [full test plan and open work](REALISM.md).

## First drive

1. Choose a highway and use the arrows below the car to switch vehicles. Clicking the name opens the entire garage.
2. Select **Plan trip** to choose your starting town and destination. On US 6, try Denver to Glenwood Springs for a mountain drive. On Route 66, choose the preserved corridor, Santa Fe detour or modern freeway.
3. Select **Start driving**. Accelerate with **W** or use **F** to let the simulation drive. Press **C** once to move from chase view into the cockpit.
4. Use **G** for the next rest stop, fuel or a vehicle change. **Esc** opens the trip menu. **Save and exit** returns to the highways. **My trips** restores each alignment’s latest checkpoint. Release the parking brake with **P** or use **F**.

The trip planner shows approximate travel time. The simulation defaults to real time. At a steady 60 mph, one simulated hour covers 60 miles. **Settings → Drive** offers 2× through 16× travel. **Settings → Weather** controls the daylight cycle separately. Switching tabs pauses the drive.

## Where to see the scenery

- **Route 66 from Chicago** starts among shops, banks, apartments and office towers. The first two miles include the South Branch of the Chicago River, an elevated stretch and the Peoria Street overpass. Follow the highway toward Joliet for outer neighborhoods, industrial lots and open farmland.
- **US 6 from Denver** crosses roads and the South Platte as it heads toward the suburbs and mountain grades. Try **C** for a driver’s view or select the drone in Settings to see the changes in elevation.
- **US 50 from Ocean City** reaches the Sinepuxent Bay bridge within the first mile.

Roadside development combines [Microsoft building footprints](data/STREETS.md) with sampled [2024 USGS land cover](data/LANDUSE.md) on each side. A town can change from busy downtown blocks to residential streets, shopping areas and industrial lots. Farmsteads have separate siting rules. Only agricultural sections can host barns. Their locations are spaced at least 1.8 km apart along each route. Barn sites, houses, trees, parked cars and street furniture are placed deterministically so the same view returns on a later visit.

## Controls

| Action | Control |
| --- | --- |
| Throttle, brake and steering | W, S, A, D or arrow keys |
| Reverse and drive at rest, shift gears in manual | Q and E |
| Toggle auto drive or cruise control | F or K |
| Handbrake and parking brake | Space and P |
| Turn indicators and hazards | Z, X and V |
| Horn and emergency equipment | H and B |
| Headlights, high beams and wipers | L and J |
| Camera cycle, direct chase and cabin selection | C and 1–4 |
| Look around, zoom in free orbit | Drag, mouse wheel |
| Trip map and services | T and G |
| Radio, play or pause, next or previous | M, N, ] and [ |
| Recover in the current lane, toggle HUD | R and U |
| Pause and keyboard help | Esc and ? |

A standard gamepad uses the left stick, drive and brake triggers, A for auto drive and Y for camera changes. Enable optional drag steering under Drive. Driving inputs take over immediately. Auto drive looks ahead for curves, traffic, closures, stopping controls, speed changes and junctions. It uses the in-game simulation only. No neural model or real vehicle interface is connected.

## Local storage and performance

- Trip positions, settings and the personal radio use IndexedDB in the current browser profile. A saved trip restores the vehicle, position, lateral offset, heading, odometer, fuel, time and destination. It starts parked. Nearby traffic is regenerated. Starting another trip on the same alignment replaces its saved checkpoint after confirmation.
- Import files or a music folder in **Radio**. Music stays on the device. Choose a station, edit its queue, search by title or artist, adjust crossfade, and turn station IDs on or off. Format support depends on Chrome’s codecs. Private browsing, storage pressure or clearing site data can remove local saves.
- Rendering requires WebGL 2. Balanced adjusts resolution under load. Eco reduces scene detail and disables shadow maps. For an integrated GPU, try Eco, chase view and lower traffic first. Road geometry loads in a worker. Nearby 150 m sections stream around a moving local origin. The game loads models as needed and reuses them between sections.
- The local 3D and sound libraries have no runtime package install. Vehicle loading falls back to the original Game-Assets repository if the optimized file fails.

## Scope and geography

See the **[road atlas, measured distances and licensing](data/CREDITS.md)**. The paths are connected geographic itineraries. The game follows a single westbound corridor at a time. Selected marked junctions have driveable local blocks and return ramps. Other side streets are scenery. Local networks and additional urban expressway decks are generated. Free navigation through a complete street network is outside this build. Mapped itineraries can diverge from individual signed highway segments.

Selected water crossings, elevated road and rail spans, overpasses, tunnels, towns and terrain elevations use public data. The game estimates deck profiles, support layouts and architectural styles. Vehicles on elevated cross streets are visual traffic. Local terrain, buildings, lane counts, signals, speed limits, service stops, pedestrian activity, traction, weather and time-zone boundaries are simulated or approximated. Some signalized local blocks include crossing pedestrians. The mirror views share one rear camera. Snow tracks and puddles are material effects. Model cabins and vehicle dynamics are game estimates. Current road access, rules, exact buildings and weather cannot be inferred from the simulation.

## Attribution

Roads © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), routed with OSRM. The derived road data is distributed under ODbL 1.0. Towns © GeoNames, CC BY 4.0. Additional data from the Census Bureau, FHWA and Mapzen Terrain Tiles. The [data notes](data/CREDITS.md) include full attribution and changes.

Art comes from [Game-Assets](https://github.com/tbenitz/Game-Assets), [Photoreal-Nature-3D](https://github.com/tbenitz/Photoreal-Nature-3D), [Photoreal-Terrain-PBR](https://github.com/tbenitz/Photoreal-Terrain-PBR) and [Photoreal-Skies-HDRI](https://github.com/tbenitz/Photoreal-Skies-HDRI). The [asset inventory](assets/SOURCES.md) records source artists and selections. The menu uses a rendered view of the Goegap Road panorama. It is illustrative.

Rendering uses [Three.js r169](vendor/LICENSE-three.txt). Local typefaces are [Barlow Condensed](assets/BARLOW.txt) and [DM Sans](assets/DMSANS.txt) under the SIL Open Font License. The engine, horn, siren and weather sound effects use browser audio synthesis.

## Developer checks

Optional headless physics tests run from the repository root with a recent Node.js release. These commands do not install any dependencies.

```sh
node tests/atlas.mjs
node tests/profile.mjs
node tests/structures.mjs
node tests/scenery.mjs
node tests/controls.mjs
node tests/routes.mjs
node tests/routes.mjs 66 5000000 0 0 0
node tests/routes.mjs 80 5000000 1 0 .02
```

The first six commands check atlas distances, elevation profiles, crossing and service placement, parcel spacing, model availability, vehicle controls, speed and distance, fuel stops, handling, and the opening 8 km of every alignment. The scenery check scans all nine alignments and may take a few minutes. The last two are long runs with zero or very light regular traffic. They run the simulation without graphics and do not measure browser frame rates.
