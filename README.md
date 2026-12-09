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

All tunable values live in `src/config.ts`.
