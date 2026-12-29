# Decisions

## Data
- **Own folder.** The repository already held another game, so everything is in `newcastle/`; nothing outside it changed.
- **OpenStreetMap by another door.** Overpass, the OSM API and Geofabrik were blocked here. The same data came from Overture Maps and the OSM planet file on AWS.
- **2 m terrain, not 1 m.** environment.data.gov.uk was blocked. The AWS terrain tiles carry the Environment Agency's 2 m LIDAR terrain model for this area. Kerb-scale and retaining-wall detail is lost.
- **No surface model (DSM).** So building heights are not DSM minus DTM. In order of preference: published height, OSM height, OSM storeys, Overture's estimate × 1.22, or a typical height for the building's kind and size. About half are typical heights. Roof shapes are inferred from footprint, size and era.
- **No reference photos.** Wikimedia was blocked. Landmarks were modelled from published dimensions, descriptions and general knowledge, and could not be compared with photographs.
- **Textures and sky made by code.** Poly Haven and ambientCG were blocked. This also avoids outside licences.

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
