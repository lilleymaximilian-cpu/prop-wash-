# Progress

All six milestones are finished. State at 29 December 2026.

| Milestone | State |
|---|---|
| 1 Data pipeline and report | Done. `npm run data` rebuilds everything in about 3 minutes with downloads cached |
| 2 Terrain, roads, bridges | Done. Surface, headroom and bridge-level tests pass |
| 3 Car | Done. Performance tests pass |
| 4 Buildings and landmarks | Done, without photo comparison |
| 5 Street detail, light, weather, sound | Done |
| 6 Optimisation and checks | Done, except frame rate on a real graphics card |

## Last results
- `npm test`: 31 of 31.
- `npm run test:drive`: 5 of 5 legs, 5.1 km, nothing fell or stuck. The car reversed once, on the way to the Quayside, and freed itself.
- `node tests/play.mjs`: keyboard, simulated Xbox pad, cameras, bollards, river recovery, sound and traffic pass. No console errors.
- `node tests/swap.mjs`: car swap works with a stand-in model.
- Speed at 1920 × 1080, **software drawing only** (SwiftShader, 4-core 2.3 GHz Xeon, no graphics card): low 1.8 fps, medium 0.7, high 0.4. That says nothing about a gaming PC. Load on Grey Street: 466 draws and 0.45M triangles (low), 505 and 0.54M (medium), 510 and 0.69M (high). Heaviest landmark view on high: 891 draws, 2.72M triangles. Physics and traffic: under 1 ms.

## Visual passes
1. Whole city: road joins, shop fronts, car shape, stadium, sky.
2. Landmarks: bridge towers, jetty, Glasshouse, Black Gate, shop windows, underpass walls.
3. Night, rain, cockpit and close-ups: cockpit light and dials, sign backs, stadium cladding, Swing Bridge island, false building under the Millennium Bridge.

## Not checked
- 60 fps on a real graphics card.
- A physical Xbox controller, and how the sound actually sounds.
- The Google view (no key).
- Landmarks against photographs (sites blocked).

## If you carry on
- Allow environment.data.gov.uk and upload.wikimedia.org to get 1 m LIDAR, real building heights and reference photos. `pipeline/terrain.py` and `buildings.py` are where they would go in.
- Weakest looks: St James' Park, The Glasshouse and the car body, all simplified.
