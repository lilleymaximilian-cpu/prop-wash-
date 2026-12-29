# Newcastle Drive

Newcastle upon Tyne city centre, built from open map data, to drive round in a 911 GT3 RS. Runs in a desktop browser. Personal and non-commercial.

## Start

Needs [Node.js](https://nodejs.org) 20 or newer. In this folder:

```
npm start
```

It installs, builds and opens http://localhost:4173. Use Chrome or Edge on a computer with a graphics card. The city data is already here, so nothing else is downloaded.

## Controls

| | Keyboard | Xbox controller |
|---|---|---|
| Accelerate / brake, then reverse | W / S or ↑ / ↓ | Right / left trigger |
| Steer | A / D or ← / → | Left stick |
| Handbrake | Space | B |
| Shift up / down | E / Q | Right / left bumper |
| Automatic or paddles | G | X |
| Camera: chase, bonnet, cockpit, free | C | Y |
| Look around | Drag the mouse | Right stick |
| Put the car back on the road | R | D-pad down |
| Traction control | T | D-pad up |
| Free roam or obey access | F | D-pad left |
| Lights | L | D-pad right |
| Horn | H | Press left stick |
| Map size | M | View |
| Menu: teleport, time, weather, quality | Esc | Menu |

Using a shift paddle switches to manual; G or X goes back to automatic. In the menu, move with the D-pad or left stick, A selects and B closes. Plug the controller in or pair it, then press any button: browsers hide it until you do.

**Free roam** (on at first) lets you drive on pedestrian streets such as Northumberland Street. **Obey access** raises bollards across them.

## Use your own car model

Put one `.glb` file in `assets/car/` and run `npm start` again. It replaces the outside of the car; the cockpit and handling stay.

- Real size in metres, nose along +X, up +Y, origin on the centreline, on the ground, midway between the axles.
- For turning wheels, name four objects `wheel_FL`, `wheel_FR`, `wheel_RL` and `wheel_RR`, each centred on its own hub. Without them the built-in wheels are used.

Check that the model's licence allows it. The swap was tested with a simple stand-in model (`node tests/swap.mjs`), not a real car file.

## Google 3D view (optional, off)

Put `GOOGLE_MAPS_API_KEY=your-key` in a file called `.env` here and run `npm start`. A "Google 3D view" choice then appears in the menu. It is only a picture: nothing is stored or measured, and the game's own roads still carry the car. Google may charge for use of the key. Untested, as I had no key.

## For developers

| | |
|---|---|
| `npm run dev` | Development server |
| `npm test` | Position, road surface, headroom and car tests |
| `npm run preview`, then `npm run test:drive` | Drives the route from Grey Street to St James' Park |
| `node tests/play.mjs` | Keyboard, controller, cameras, sound, traffic |
| `node tests/speed.mjs` | Frame time; `GPU=1` uses the real graphics card |
| `npm run shots` | Landmark pictures into `docs/screenshots` |
| `npm run data` | Rebuilds the city (Python 3.11+, internet the first time) |

The browser tests need Playwright (`npm i -g playwright && npx playwright install chromium`).

See [DECISIONS.md](DECISIONS.md), [PROGRESS.md](PROGRESS.md), [ATTRIBUTION.md](ATTRIBUTION.md) and the [data report](docs/validation.md).
