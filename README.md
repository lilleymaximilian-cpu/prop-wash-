# Propwash

Browser FPV acro drone simulator. Vite + TypeScript + three.js. The flight model is custom (`src/physics/drone.ts`); Rapier is used only for collision queries.

```bash
npm install && npm run dev
```

Open in Chrome, plug in an Xbox controller and press any button on it.

## Controls

| Action | Xbox | Keyboard |
| --- | --- | --- |
| Throttle | Right trigger (or left stick Y, see settings) | W / S |
| Yaw | Left stick X | A / D |
| Pitch / roll | Right stick | Arrow keys |
| Arm / disarm (throttle must be zero) | B | Space |
| Reset to start | A | R |
| FPV / chase camera | Y | C |
| Angle (self-level) mode | X | E |
| Controller test + input settings | View | T |
| Pause menu (physics tuning) | Start (☰) | Esc |

## The map

Rolling hills, a forest, a house cluster (including Banjo's house and its smoking area out the back), an abandoned warehouse, a bare concrete bando and a power line. Ten gates make a lap: fly through gate 1 to start the clock; gates turn green as you pass them in order, and the next one pulses orange. The layout lives in `src/world/layout.ts`.

All tunable values live in `src/config.ts`.
