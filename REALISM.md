# ROUTE • Realism review

[Open the Pontiac road test](https://tbenitz.github.io/ROUTE/?pontiac) to see the highway through the Pontiac area. The [nine review items](PONTIAC.md) cover junctions, materials, markings, the roadside, overpasses, 3D trees, grass and crops, building scale, and how distant scenery changes as you approach. The [paired screenshots](PONTIAC.md#before-and-after) show the same camera and lighting on both builds.

For the landscape pass, try **I-55 road trip** on Balanced, then repeat **Overpasses** in low sun and **Town detour** from the driver's seat. Watch for visible seams where a deck meets the retaining wall, clusters of grass that look rectangular, and any change to roof height when a house comes into focus. Repeat the busiest section on Eco if the motion feels uneven. Leave a note with the exit, quality setting and camera for any issue.

Start at **Realism review** on the highway screen or in the pause menu. Choose **Test drive**, press **P** to release the brake and drive with **WASD**. **C** changes the camera. **Esc → Realism review** returns to the test list. A test uses its own starting time, car and driving settings. Normal trip checkpoints are protected. Starting a test from a regular drive first saves that trip.

There are 19 scene shortcuts and three follow-up reviews. Each checkbox records **your** judgment. Checks and notes stay in IndexedDB in the current browser profile. Clearing site data clears them. Notes do not automatically go to GitHub or to the developer. An unchecked item can be in the game and still need work.

For a useful note, record the camera, lighting, the landmark or mileage and what looked wrong. For example, “Chicago exit, chase, noon. The blue sign hides the first house until I reach the ramp.” Review at normal speed before using time acceleration.

## 1 · Build a reference set

- [ ] Keep paired driver and passenger views for each review location. Include approach, midpoint and departure. Repeat with the same car, time, visibility and field of view after a change.
- [ ] Record the road direction, coordinates, source date, permitted use and location error for each reference. Use road agency diagrams for geometry and licensed imagery for appearance. Avoid treating a place name as evidence of a downtown crossing.
- [ ] Separate **mapped** route geometry, town and state records, selected bridge inventories, terrain and land cover and selected [mapped town streets](data/STREETS.md) from **generated** local streets, buildings, plants, ramps, traffic and works. Flag date or alignment mismatches before trying to match exact landmarks.
- [ ] Compare the first 20 seconds of each scene at full speed and frame by frame. Record the largest visible error first. Check the same view on the target Chromebook before signing off.

## 2 · Terrain, horizon and road height

**Available to inspect** — Colorado approach, high pass, western descent, Chicago elevated highway, Mississippi River.

The car follows a road profile smoothed from terrain samples and structure approaches. A separate geographic mesh extends to approximately 40 km. The outer mesh samples 307 regional elevation tiles at roughly 0.4–1 km spacing depending on latitude and tile resolution. It has distance haze and curvature. The close banks, snow line, cut faces and road grades are estimates. The data can reproduce broad ridgelines. It cannot resolve individual cliffs, lanes, surveyed deck elevations or every mountain outline.

- [ ] At Denver, compare the approach bearing with the ridge line. Near the pass, compare the skyline, tree line, ravines and exposed rock. Look behind on descent. No hill should move with the car or cover the road.
- [ ] Inspect the first and last 300 m of each raised section. Watch wheel contact, bridge joints, rail height, piers, clearance, river width and the view below. A visible lower road should carry vehicles in both directions.
- [ ] Next, sample higher resolution elevation around passes and canyon mouths. Match ridge directions to named peaks. Build slope and watershed masks, rock layers, drains, retaining walls, avalanche fences and approaches from the same local height field.
- [ ] Check bridge family, span count, deck type, paint, piers and trusses against the applicable inventory and reference images. Replace illustrative viaducts with surveyed extents as records become available.

## 3 · Streets, exits and driving

- [ ] Open Mapped towns and try Pontiac from Exit 201 to 197. Try a different street from the guide, then follow the updated directions. Check the manual merge. Repeat on the surface road in Dwight. Compare the two Route 66 approaches and watch the grade display on overpasses.

**Generated examples** — Chicago exit and Boston intersection. The current route scan produces 445 generated highway networks and 672 generated surface-road networks across nine alignments. Shared corridors can be counted on multiple alignments. Only junctions with a local inset map have a driveable town network. Amber means ramp. The top of the inset follows the westbound itinerary. Use **R** to recover. Auto drive follows the through route. Engaging it from a town resets the car to the route.

- [ ] Enter manually, follow the curve, take the first cross street, turn onto the outer street, come back on the last cross street and take the upper ramp. Check the same loop in reverse. Test the pickup and bus as well as a car.
- [ ] Watch two full signal cycles. Check approach speed, stop line, crosswalk use, turn radius, gap acceptance and whether a vehicle disappears. Follow an exiting car through the local network and back onto the highway.
- [ ] Extend mapped coverage beyond the initial 29 extracts. Preserve turn restrictions, one-way streets, actual exit numbers and destinations, lanes, tapers, ramp radii, acceleration lanes and grade separation. Include T junctions, offset grids and cul-de-sacs.
- [ ] Build diamond, folded diamond, partial cloverleaf, directional flyover and urban collector roads where references support them. Validate each branch in both traffic directions. Carry traffic state through the boundary. Resolve conflicts among crossing cars, pedestrians and players with swept vehicle footprints and protected walk intervals.

## 4 · Land use, plants and the skyline

**Available to inspect** — Illinois fields, Arizona dry country, Chicago skyline and photo-layer windows.

- [ ] Check city, fringe, outer neighborhood, fields and bypass as a continuous drive. Look for highway setbacks, frontage gaps, buildings facing streets, credible parking access, and empty lots. Check houses and farm buildings from both directions.
- [ ] Inspect corn height, row separation, soil, shadowing and field breaks. Verify grass and tree height variation, wind, density, and the transition to dry shrubs or conifers. Crops are inferred from land cover and region. Individual farm crops are unverified.
- [ ] Add local vegetation references by ecoregion, elevation and moisture. Capture native grass clumps at three distances with transparent edges and normal maps. Use agricultural survey crop classes for corn, wheat, soybean, orchard, fallow and irrigated parcels. Match growth stage to date.
- [ ] Approach a skyline without changing camera. Towers should keep their position and shape when distant geometry joins the street scene. Replace estimated towers with licensed footprints, roof heights and a few individually modeled silhouettes per city.
- [ ] Inspect selected storefronts and residential bays at walking speed. The room wall, furniture and foreground should move at different rates. Watch for floating panes, bright interiors at midnight and window reflections that disagree with the weather. Extend the current Parallax-Spaces layers to measured window openings, facade depth, blinds and occupancy schedules.

## 5 · Road surface, signs, services and roadworks

**Available to inspect** — I-80 state line, rest stop, scale, paving crew, inactive site, breakdown and radar.

- [ ] Compare asphalt, repairs, shiny areas, wet tire tracks, lane dashes, edge paint, shoulders, concrete barriers and grass medians at noon and dusk. Surface sheen is visual. Verify any future grip changes separately.
- [ ] Read the exit and state sign at approach speed. Check that a small-town departure can have no services. Compare fuel stops with parking, benches and a scale scene. The scale is scenery. Add functioning inspection lanes and state-specific signs only with a matching site plan.
- [ ] Watch the first drum, the full closure and the return to normal traffic. Some sites are empty. Active sites use static crew and equipment models. Check worker clearance and whether the road remains passable. Confirm a disabled vehicle flashes hazards and the parked cruiser stays parked.
- [ ] Next, introduce a temporary lane graph shared by traffic, paint, barriers, signs, routing and collision checks. For contraflow, first close the opposing inner lane, open median gates, then route the reduced lane through separated crossovers. Test opposing traffic, emergency access, barrier continuity and recovery in every phase. Animate equipment and workers only inside protected areas.

## 6 · Night and performance

**Available to inspect** — Illinois midnight, then the same location in rain, fog and overcast.

- [ ] Check that oncoming lamps illuminate pavement, tail lamps brighten under braking, clouds hide stars, and signs remain legible. Check the mirror, driver view and a dark road outside town. The stars are procedural. Distant traffic and models on cross bridges use different levels of detail.
- [ ] On an 8 GB Chromebook, repeat 20 minutes of dense town driving, a mountain approach, a storm and a night drive. Compare Eco and Balanced. Target sustained 30 fps at the chosen resolution. Record median and slowest 1% frame rates, worst streaming pause, GPU resets and memory before and after repeating the loop. These are targets, not measured device performance.
- [ ] Test first load and warm cache. Keep a working road visible if a distant elevation tile fails. Look for a growing count of textures or geometry after switching routes repeatedly. Reduce distant vegetation density and mirror refresh before sacrificing nearby lane markings or collision precision.

## Release checks

Run `npm test` and `npm run test:scenery` from the repository root. The town test uses steering and throttle to leave the route and come back, follows a traffic vehicle through an exit and merge, checks a crossing, and verifies the work-zone lookup. The scenery scan checks parcel inventory, spacing and repeatability. These checks cover geometry and behavior. They do not certify visual realism. Finish with the browser drives and keep any unsatisfactory item unchecked.
