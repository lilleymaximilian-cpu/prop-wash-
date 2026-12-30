# Quayside Drive

Newcastle in Godot 4.6: the Quayside and the city centre (Central Station, Grey Street and the Monument, Haymarket, St James' Park), joined by the real streets. The browser games in this repository are separate and unchanged.

## Play
Use a downloaded build, or open this folder in Godot 4.6 and press F5. The first opening takes a minute or two while it prepares the models.

| | Xbox controller | Keyboard |
|---|---|---|
| Accelerate / brake and reverse | RT / LT | W / S or arrows |
| Steer | Left stick | A / D or arrows |
| Look around | Right stick | |
| Handbrake | B | Space |
| Camera (chase, cockpit, bonnet, low, free) | Y | C |
| Time and weather | D-pad right | L |
| Put the car back | D-pad down | R |
| Menu: places, weather, picture quality | Start | Esc |
| Show frames per second | | F |

## Change things
- `quayside.tscn` holds every building, sign and tree, so they can be moved in the editor. Rebuilding (below) overwrites it.
- `scripts/car.gd` has every handling number at the top.
- `tools/build.sh` rebuilds the city from map data. `tools/heroes.py` has the main buildings, one function each; `tools/centre_landmarks.py` has the city centre's, and `tools/centre_photos.py` the station, Monument and Haymarket. `tools/centre.py` builds the ordinary centre streets, with a `NAMED` list for giving a building its style and floors. `tools/roads.py` paints the road markings and places crossings, signals, bus stops, parked cars and street furniture. `tools/signs.py` draws the shop names; it only needs running to change them.
- `tools/sculpt.py` turns a smooth solid into a mesh. `tools/coupe.py` uses it for the player's car, `tools/bus.py` for the buses, `tools/figures.py` for the people, and `tools/corner.py` for the statue and garden by St Mary's Cathedral.

## Tests
- `godot --headless --fixed-fps 120 --path godot --script res://tests/feel.gd` prints acceleration, braking and cornering figures.
- `godot --headless --fixed-fps 120 --path godot -- drive` drives the car round by itself and checks the start places, ten routes, brakes and railings. Set `PART=places,railings,walks`, `PART=people`, `PART=crash` or `PART=4` to run pieces side by side.
- `... -- traffic_check` checks that traffic keeps its distance and keeps moving. `PART=0` to `PART=3` splits it.
- `godot --path godot -- shots FOLDER Afternoon name:x,y,z:tx,ty,tz` saves pictures.

Sources, licences and what is approximate: [ATTRIBUTION.md](ATTRIBUTION.md).

## Speed
Picture quality starts on Auto: Medium, then lower if the computer cannot hold about 50 frames a second. `-- perf [quality]` counts what each view draws; `-- auto` checks that Auto steps down on a slow computer. Buildings hide what is behind them (`_hide_behind` in `scripts/game.gd`).
