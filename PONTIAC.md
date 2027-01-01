# Pontiac, Illinois • Road test

[Open the Pontiac test](https://tbenitz.github.io/ROUTE/?pontiac) or choose **Pontiac 2K** above the highway selector. This preview is opt-in. A regular trip and the old Mapped towns shortcuts keep their original rendering.

## Drive it

Start with **I-55 road trip → Ride along**. It stays on the interstate for 10 miles under three crossings. **Overpasses** starts a little before the first one. Try **Low sun** to see the beams, pavement texture and field edges in raking light.

**Town detour** keeps the earlier 10-mile route available. It takes Exit 201, crosses Pontiac and returns at Exit 197. About 6.9 miles follow ramps and local streets. Manual exploration changes the distance. Shortcuts start partway through the trip.

- **Drive** starts parked. Press **P** and use WASD or the arrows. **Tab** expands the map. The amber line is the suggested route. **R** returns you to the main highway.
- **Ride along** follows the highlighted route. Steer, brake or accelerate to take over. After rejoining the highway the normal auto driver takes over until you use the controls.
- **C** cycles cameras. **1** selects chase and **2** selects the driver. The test starts on the hood.
- **Esc → Compare roads & review** reopens the test menu. Choose **Original** to compare the same start and lighting. Set **2K upgrade** to return. The comparison starts a new test. Ordinary trip checkpoints stay separate.
- Open **Road review** to record five independent decisions and notes. These stay in IndexedDB for this browser profile. No votes are preselected. Nothing is submitted.

## Before and after

The same I-55 positions in the previous 2K build and this update. Both use the hood camera, afternoon light and Balanced quality. The driving controls are hidden. Click an image to see it full size. These images live in the guide and do not download during play.

| Location | Previous 2K | Updated 2K |
| --- | --- | --- |
| Looking under the Exit 201 crossing | ![Earlier looking under the exit 201 crossing](docs/pontiac/illinois-before.jpg) | ![Updated looking under the exit 201 crossing](docs/pontiac/illinois-after.jpg) |
| The approach to Exit 201 | ![Earlier the approach to exit 201](docs/pontiac/approach-before.jpg) | ![Updated the approach to exit 201](docs/pontiac/approach-after.jpg) |
| The twin decks near Exit 197 | ![Earlier the twin decks near exit 197](docs/pontiac/reynolds-before.jpg) | ![Updated the twin decks near exit 197](docs/pontiac/reynolds-after.jpg) |

## Suggested checks

| Start | Light | Look for |
| --- | --- | --- |
| I-55 road trip | Afternoon | Watch the verge, ditch, field rows and tree clusters at highway speed. There should be stretches of clean pavement between repairs. |
| Overpasses | Low sun | Inspect the approach fills, beams, center piers, wing walls and guardrails below the deck. Press C to try another camera. |
| Exit 201 | Afternoon | Look across the lane split, gore, ramp edge and first turn. Watch for seams and abrupt changes of color. |
| Downtown | Low sun | Check curb height, gutter, storm grates, crosswalks and the turn from North Division onto West North. |
| Downtown | Light rain | Watch the change in sheen under the tires and across patch edges. Compare with dry pavement. |
| Exit 197 | Afternoon | Check the white line at the taper, the return to the outer lane and the transition back to highway speed. |

## What is measured

The existing [Pontiac road graph and footprint extract](data/STREETS.md) supplies the street paths and surrounding development. The test adjusts four ramp ends to fit the game's modeled road width. It uses inferred turning radii, a shallow interstate crown, approximate bridge grades and a lane guide offset from two-way centerlines. The stop controls, curb cuts, driveways, storm grates, turning pocket, weathering, lane lines and repairs are illustrations. Driveways are visual connections. Manual driving is constrained to the street graph. Cross streets are not a survey of current turn rules, traffic or every business entrance. Bridge dimensions, utility poles, fences, planted strips, drainage and field boundaries are approximations. The map locates roads and crossings. It does not specify individual trees, crops or structural drawings. Trees use layered cutouts from the existing foliage atlas. Buildings and traffic still use the simulator assets. Use this only for simulation.

## Pipeline

1. The project runs without a build step. To regenerate the corridor data from the repository root, use Node 22+, Python 3, NumPy, SciPy and Shapely 2.1+ with GEOS 3.10+. Run `python tools/pontiac.py`. The script calls `node tools/corridor.mjs` for the playable road alignment.
2. The compiler unions road envelopes, rounds their corners, removes shared at-grade highway pavement and keeps grade-separated crossings. It cuts back longitudinal markings at intersections, adds stop bars and crosswalks, and triangulates the shapes. It sorts 360 m cells by distance from I-55 and the optional detour. The first compressed pack is about 648 kB and holds the interstate surroundings. Two more cover the town detour. Six further packs are available on demand for exploration. Keep the manifest and mesh parts together. Derived map database © OpenStreetMap contributors and Microsoft, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
3. Use the [material source list](assets/SOURCES.md) to rebuild the compressed scans. The game loads the pilot data and KTX2 transcoder only when starting an upgraded test. A through drive downloads only the first pavement pack. Local driving requests additional packs as needed. The renderer discards distant geometry and builds grass and terrain in a dedicated worker as the vehicle moves. The route graph remains available for navigation. No third-party API is required during play.
4. Run `node tests/pontiac.mjs` for the route, manual handoffs, guide clearance and packed tile checks. Run `npm test` for the wider regression suite. Test performance on the target Chromebook separately. The 2K setting describes material resolution. Camera render resolution still follows Settings → Quality.
