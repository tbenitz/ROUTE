# Pontiac, Illinois • Road test

[Open the Pontiac test](https://tbenitz.github.io/ROUTE/?pontiac) or choose **Pontiac 2K** above the highway selector. This preview is opt-in. A regular trip and the old Mapped towns shortcuts keep their original rendering.

## Drive it

Choose **Ride along** on Full drive for a 10-mile run. Start on I-55 south, take Exit 201, cross the mapped street network, return at 197 and continue down I-55. The suggested course passes through roughly 6.9 miles of local roads and ramps. Exploring other streets changes the distance. A shortcut starts partway through the drive.

- **Drive** starts parked. Press **P** and use WASD or the arrows. **Tab** expands the map. The amber line is the suggested route. **R** returns you to the main highway.
- **Ride along** follows the highlighted route. Steer, brake or accelerate to take over. After rejoining the highway the normal auto driver takes over until you use the controls.
- **C** cycles cameras. **1** selects chase and **2** selects the driver. The test starts on the hood.
- **Esc → Compare roads & review** reopens the test menu. Choose **Original** to compare the same start and lighting. Set **2K upgrade** to return. The comparison starts a new test. Ordinary trip checkpoints stay separate.
- Open **Road review** to record three independent decisions and notes. These stay in IndexedDB for this browser profile. No votes are preselected. Nothing is submitted.

## Suggested checks

| Start | Light | Look for |
| --- | --- | --- |
| Exit 201 | Afternoon | Look across the lane split, gore, ramp edge and first turn. Watch for seams and abrupt changes of color. |
| Downtown | Low sun | Check curb height, gutter, storm grates, crosswalks and the turn from North Division onto West North. |
| Downtown | Light rain | Watch the change in sheen under the tires and across patch edges. Compare with dry pavement. |
| Exit 197 | Afternoon | Check the white line at the taper, the return to the outer lane and the transition back to highway speed. |

## What is measured

The existing [Pontiac road graph and footprint extract](data/STREETS.md) supplies the street paths and surrounding development. The test adjusts four ramp ends to fit the game's modeled road width. It uses inferred turning radii, a shallow interstate crown, approximate bridge grades and a lane guide offset from two-way centerlines. The stop controls, curb cuts, driveways, storm grates, turning pocket, weathering, lane lines and repairs are illustrations. Driveways are visual connections. Manual driving is constrained to the street graph. Cross streets are not a survey of current turn rules, traffic or every business entrance. Buildings, vegetation and background traffic still use the existing simulator assets. Use this only for simulation.

## Pipeline

1. The project runs without a build step. To regenerate the corridor data from the repository root, use Node 22+, Python 3, NumPy, SciPy and Shapely 2.1+ with GEOS 3.10+. Run `python tools/pontiac.py`. The script calls `node tools/corridor.mjs` for the playable road alignment.
2. The compiler unions road envelopes, rounds their corners, removes shared at-grade highway pavement and keeps grade-separated crossings. It cuts back longitudinal markings at intersections, adds stop bars and crosswalks, and triangulates the shapes. It packs local 360 m tiles into a single gzip stream split into numbered parts. Keep the manifest and mesh parts together. Derived map database © OpenStreetMap contributors and Microsoft, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
3. Use the [material source list](assets/SOURCES.md) to rebuild the compressed scans. The game loads the pilot data and KTX2 transcoder only when starting an upgraded test. It downloads the packed map and builds the nearby geometry, discarding distant tiles. No third-party API is required during play.
4. Run `node tests/pontiac.mjs` for the route, manual handoffs, guide clearance and packed tile checks. Run `npm test` for the wider regression suite. Test performance on the target Chromebook separately. The 2K setting describes material resolution. Camera render resolution still follows Settings → Quality.
