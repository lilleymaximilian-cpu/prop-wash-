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
| Pause menu (spawn point, hangar, physics, controller, audio) | Start (☰) | Esc |
| Skip the strike aftermath | A or B | R or Space |

## The map

Rolling hills linked by roads, a forest, a house cluster (including Banjo's house, with its neon rooftop billboard and a smoking area out the back), an abandoned warehouse, a bare concrete bando, a power line, a fortified military base and a road checkpoint.

Spawn points (pick one in the pause menu): race start, base helipad, Banjo's garden, warehouse roof, bando roof and the hilltop. Ten gates make a lap: fly through gate 1 to start the clock; gates turn green as you pass them in order, and the next one pulses orange. The layout lives in `src/world/layout.ts`.

## Strike mode

Fit a bomb in the pause menu's **Hangar** (where you also pick the drone and its colours, with a live preview). Armed and carrying a bomb ("BOMB ARMED" shows as you arm), the drone detonates when it touches a person or an enemy vehicle, or on any crash.

- Enemies guard the base and the checkpoint, patrol the warehouse, the bando and the outlying houses, and drive the roads in a jeep, a truck and an APC.
- Civilians live in and around the houses, some up on balconies; Banjo's smokers stand out on the open lawn beside the patio. Hitting them scores nothing and counts as civilian casualties.
- VIPs (rainbow jumpers, dyed hair) are worth extra points.
- A special target stands outside the off-licence on the house street, smoking and sipping from a plastic cup. Taking her out brings up her own kill screen (rename it with `strike.specialName` in `src/config.ts`).
- Scores: soldier 100, VIP 500, special target 1000, jeep 150, truck 200, APC 400, tank 600.
- Bombs: fragmentation (wide radius against people), anti-armour (small, but kills tanks), thermobaric (huge, reaches round cover, heavy to carry). The bomb's weight slows the drone down.
- People hit by the blast become ragdolls; vehicles take damage, smoke, then burn with their turret blown off and their crew thrown out.
- If a strike kills anything, the feed cuts to an **aftermath** camera beside the blast, in slow motion for the first moments, with DOUBLE / TRIPLE / QUAD KILL banners and a radio callout. A or B skips it.
- Pause menu → Audio has separate master, motor and voice volumes (the callouts use the browser's built-in speech).
- The dead and the wrecked respawn after 30 seconds. With no bomb fitted, crashes are just crashes, for racing.

All tunable values live in `src/config.ts` (strike tuning under `strike`, `bombs` and `models`).
