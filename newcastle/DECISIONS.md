# Decisions

## Data
- **Own folder.** The repository already held another game, so everything is in `newcastle/`; nothing outside it changed.
- **OpenStreetMap by another door.** Overpass, the OSM API and Geofabrik were blocked here. The same data came from Overture Maps and the OSM planet file on AWS.
- **Building heights are measured.** The Environment Agency's 1 m surface model (DSM) and terrain model (DTM), 2022 composite, became reachable late on. About 94% of buildings now take their eaves, ridge, flat or pitched roof and any taller tower from DSM minus DTM. The rest are missing from the survey or newer than it, and use OSM, Overture or typical heights.
- **Roads and ground still use the 2 m terrain.** They were finished and tested on it. Against the 1 m model, three-quarters of road points agree within 0.2 m and 90% within 0.5 m, so rebuilding the junctions was not worth the risk.
- **The Glasshouse roof comes from the survey.** Laser light passes through glass, so gaps in it are filled smoothly.
- **Haymarket Metro moved.** It had been modelled on a small kiosk; the survey showed the real station building beside it.
- **Buildings and roads.** Footprints are trimmed where they lap on to a road or bridge, survey points on a bridge deck are ignored, and a test checks that nothing stands in a road.
- **Few reference photos.** Wikimedia limited downloads, so only two photos of St James' Park were used. Other landmarks rest on published dimensions, the survey and general knowledge.
- **Textures and sky made by code.** Poly Haven and ambientCG were blocked until the end, by when the materials were made and tested. This also avoids outside licences.

## Roads and ground
- **Road heights are solved, not copied.** LIDAR terrain has no bridges, so one calculation sets all road heights together, holding to the survey on the ground, joining at junctions and keeping clearance where roads cross.
- Roads more than 4 m above the survey are built as decks. Underpasses with less than 4.9 m of cover are open cuttings.
- **Ramps over rough joins.** After building, a test measures the real surface. Short ramps cover the few joins that are still uneven.
- **The river is fixed at 1.2 m**, about mid-tide.
- **Things mapped as buildings but standing in the river** (bridge fenders) are left out; they had appeared as brick warehouses.
- **High Level Bridge** is bus-only and one-way in OSM, so it is closed in "obey access". The upper end of Grey Street is pedestrian, and the game starts there facing the Monument, in free roam.
- The map runs 60 to 120 m past the requested area so its edge stays out of sight.

## Car
- No GT3 RS model was found with a suitable licence and no login. The car is an original model by code: a track-focused rear-engined coupe with a swan-neck wing. It is not an exact 992.
- **From Porsche's PDF:** gear ratios, final drive, power, drag area, performance figures. **Not confirmed from a source:** tyres 275/35 ZR20 and 335/30 ZR21, taken from general knowledge. **Estimated:** track widths, centre of mass, springs, dampers, tyre curves, wheel inertia.
- The physics runs at 240 steps a second with its own suspension and tyre model on a Rapier body.
- Keyboard steering eases in and narrows with speed.
- Flat-six sound is synthesised.

## Game
- The Google view is off and hidden without a key.
- Traffic is simple: it follows roads, lights and the car in front. It does not overtake or give way at junctions.
- The process skills' approval steps were skipped, as the brief instructed.
