# Quayside Drive

Newcastle Quayside in Godot 4.6: the first stretch of the Newcastle driving game. The browser games in this repository are separate and unchanged.

## Play
Use a downloaded build, or open this folder in Godot 4.6 and press F5. The first opening takes a minute or two while it prepares the models.

| | Xbox controller | Keyboard |
|---|---|---|
| Accelerate / brake and reverse | RT / LT | W / S or arrows |
| Steer | Left stick | A / D or arrows |
| Look around | Right stick | |
| Handbrake | B | Space |
| Camera (chase, bonnet, low, free) | Y | C |
| Time and weather | D-pad right | L |
| Put the car back | D-pad down | R |
| Menu: places, weather, picture quality | Start | Esc |

## Change things
- `quayside.tscn` holds every building, sign and tree, so they can be moved in the editor. Rebuilding (below) overwrites it.
- `scripts/car.gd` has every handling number at the top.
- `tools/build.sh` rebuilds the city from map data. `tools/heroes.py` has the main buildings, one function each.

## Tests
- `godot --headless --fixed-fps 120 --path godot -- drive` drives the car round by itself and checks the road, brakes and railings.
- `godot --path godot -- shots FOLDER Afternoon name:x,y,z:tx,ty,tz` saves pictures.

Sources, licences and what is approximate: [ATTRIBUTION.md](ATTRIBUTION.md).
