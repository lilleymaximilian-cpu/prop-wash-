# Propwash

Browser FPV acro drone simulator. Vite + TypeScript + three.js. The flight model is custom (`src/physics/drone.ts`); Rapier is used only for collision queries.

```bash
npm install && npm run dev
```

Open in Chrome, plug in an Xbox controller and press any button on it. Click the page once to turn on sound (browsers only start audio after a click or key press).

## Controls

| Action | Xbox | Keyboard |
| --- | --- | --- |
| Throttle | Right trigger, or left stick (centre = 50% or centre = 0%), set in the pause menu | W / S |
| Yaw | Left stick X | A / D |
| Pitch / roll | Right stick | Arrow keys |
| Arm / disarm (throttle must be zero) | B | Space |
| Reset to spawn point | A | R |
| FPV / chase camera | Y | C |
| Angle (self-level) mode | X | E |
| Controller test + input settings | View | T |
| Pause menu (spawn point, physics, controller, audio) | Start (☰) | Esc |

## The map

Rolling hills linked by roads, a forest, a house cluster (including Banjo's house, with its neon rooftop billboard and a smoking area out the back), an abandoned warehouse, a bare concrete bando, a power line, a fortified military base and a road checkpoint.

Spawn points (pick one in the pause menu): race start, base helipad, Banjo's garden, warehouse roof, bando roof and the hilltop. Ten gates make a lap: fly through gate 1 to start the clock; gates turn green as you pass them in order, and the next one pulses orange. The layout lives in `src/world/layout.ts`.

All tunable values live in `src/config.ts`.
