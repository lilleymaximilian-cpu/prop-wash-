# Shifters FPV Simulator

Browser FPV acro drone simulator. Vite + TypeScript + three.js. The flight model is custom (`src/physics/drone.ts`); Rapier is used only for collision queries.

```bash
npm install && npm run dev
```

Open in Chrome, plug in an Xbox controller and press any button on it. Click the page once to turn on sound (browsers only start audio after a click or key press, and controller buttons don't count). Until sound is on, a banner at the top of the screen says so.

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
| Pause menu | Start (☰) | Esc |
| Skip the strike aftermath | A or B | R or Space |
| Get in / out of the car | D-pad up | F |
| Out of the car on foot / back to the drone | D-pad right | G |
| Night vision on / off | D-pad down | N |
| Day / night | D-pad left | L |

## OSD, menus and saving

After loading, the title menu comes up over a slow fly-over of the map: **PLAY** (free flight) at the top, then **Hot Pursuit**, **Sniper Battle 1v1**, **Multiplayer**, **Flight tutorial**, **Target dossier**, **Hangar**, **Armoury** and **Settings**. The pause menu's **Main menu** goes back to it. In single player the game pauses while a menu is open and keeps one still picture behind it instead of redrawing the world every frame, so the soundtrack keeps playing smoothly and nothing in the world slows down or stutters.

The OSD shows flight mode and camera (top left), the flight timer and FPS (top right), the lap clock with last and best lap, or the strike tally when a bomb is fitted (top centre), throttle (bottom left), speed and altitude (bottom right), and DISARMED in the middle. The flight timer counts time armed and resets with the drone. On foot or riding in a car, a **health bar** sits just above the gun and ammo readout (bottom right): green, amber below 60 and red and pulsing below 30, with the health you've just lost showing as a pale trail that catches up a moment later. In co-op every other player has a small health bar under their **P** tag too.

**Mini map** (top right, under the time): a round map that turns with you, so the way you're looking is always up, with an **N** on its rim. It's a real picture of the map from straight above (roads, buildings, trees and shadows), taken once while the game loads. You're the white arrow in the middle; your team are green dots (with their P number), soldiers are red dots, military vehicles red blocks, helicopters red crosses, VIPs small gold dots and the special targets gold diamonds; your parked car is a blue block. Teammates, special targets and your car stay pinned to the rim when they're out of range, so you can see which way they are. It zooms out as you go faster: about 120 m on foot, 200 m in a car and 260 m in the air. It's darker at night, and off in a sniper battle the other player doesn't show. Turn it off with Settings → Graphics → **Mini map**.

A small box on the left says what you are right now (DRONE, ON FOOT, DRIVING or PASSENGER) and which button does what from there: **D-pad up** (keyboard **F**) into a car or back to the drone, **D-pad right** (**G**) on foot or out of the car, **Y** (**C**) to change the view (FPV / chase camera, first / third person, chase / bonnet view), and as a passenger **A** (**R**) to change seat. A row you can't use yet is greyed out and says why (e.g. CAR (WALK UP TO IT) until you're close enough). Turn it off with Settings → Graphics → **Button prompts**.

The pause menu is fully controller-driven (D-pad or stick to move, left/right to adjust, A select, B back, Start close):

- **Spawn point**, **Hangar** (start in the drone or the car, drone, paint, bomb, car model and colour)
- **Rates**: RC rate, super rate and expo per axis, with the full-stick rate shown live
- **Camera**: FPV uptilt and field of view, chase camera distance
- **Physics**, **Controller**, **Audio**
- **Graphics**: quality Low / Medium / High (resolution and shadows), auto resolution, time of day (Day / Night), button prompts, mini map, gore
- **Reset best lap**

Every setting saves to the browser's localStorage as you change it, and so does your best lap.

### Framerate

If it's not smooth: Pause → Graphics → **Quality** Medium or Low is the biggest single step (fewer pixels; Low also drops shadows). **Auto resolution** (on by default) does some of this for you: when the framerate drops below about 50 it draws a slightly lower resolution until things recover, and goes back up when there's room (the FPS readout shows "% RES" while it's lowered). It backs off if fewer pixels don't help. Night is a bit heavier than day (the street lamps and headlights are real lights).

Under the hood the game only draws what you can see: the ground, the buildings and the grass are cut into patches, and patches behind you or off the side of the screen are skipped (the shadow pass also skips everything outside the small area round you where shadows are drawn). People off screen or beyond the fog aren't drawn at all; people a way off are drawn without the little bits of kit you couldn't make out at that size and cast no shadow (through a scope they're drawn in full detail again). Grass patches are worked out a little at a time as you move, so driving or flying fast over the fields doesn't stutter, and every muzzle flash, explosion and missile shares one light, so there's less lighting work for every pixel on screen.

## The map

Rolling hills linked by roads, a forest, a house cluster (including Banjo's house, with its neon rooftop billboard, five supercars on the front forecourt and a smoking area out the back and, past it, a big furnished greenhouse with open roof panes to fly in through), an off-licence on the house street with a terrace of four council houses joined on to each side (brick, some with pebble-dashed upstairs, porch canopies, satellite dishes, chimney stacks, wheelie bins in the front gardens and washing lines out the back) and more terraces like them along the other side of the street either side of Banjo's (so there are houses on both sides of the road), lining both sides of the town road all the way from Banjo's to downtown and along the west road, with their residents out walking past, chatting at the gates and in the back gardens, a woodland combat zone in a clearing in the east of the forest (see **On foot**), an abandoned warehouse, a bare concrete bando, a power line, a fortified military base, a road checkpoint, and a downtown of high-rises (an office tower with a rooftop helipad, apartments, a slim tower, a construction site with a crane, a multi-storey car park, shops and a plaza), and a 200 m road tunnel under a grassy embankment east of downtown, lit inside and wide enough to fly through flat out. Nearly every road has pavements and kerbs along both sides (downtown, the main road, the house street, the town and west roads, the warehouse and east roads, the south ring road and its lane, the tunnel road and the bando lane), most of them with street lights. The fields and verges are covered in real grass: thousands of swaying tufts around you, lush green in the low ground, straw-coloured and dry on the hilltops, darker under the trees and worn to soil in patches, thinning out with distance and never growing through roads or buildings. Every house, terrace, the shop parade and the pub stand on level ground graded flat under them, with front gardens sloping gently to the pavement, so nothing is half-buried or left hanging on a slope. The ground under every road is graded smooth along it and level across it, and the road surface has its own fine collider, so cars drive on exactly the road you see; its edges blend into the grass, so driving on or off a road at any angle is smooth, with no jump into the air or sudden stop at the edge. Civilian cars, vans, supercars and bikes and the military convoys drive the whole road network, keeping left: at every junction each one picks a way on (easing round the corner), and only turns round at a dead end; in co-op every player sees the same turns. and two Apache-style attack helicopters (tandem cockpits, chin gun, stub wings with rocket pods and missiles) patrol the sky on different circuits. The SHIFTER blimp drifts slowly round downtown.

Out in the far south-east, a 160 m long, 34 m wide sniper platform stands on tall concrete pylons above the hills: a modern concrete deck with a dark centre lane, glass railings edged with cyan LEDs, lit portal arches with neon SNIPER BATTLE signs, a dark monolith in the middle and mirrored cover down its length (barriers, slabs, planters, angled fins and stacked cases), with a glass-fronted firing pod at each end (blue P1, red P2). It's where **Sniper Battle 1v1** is played.

**The Coach and Horses:** a big white-rendered three-storey pub with a low slate roof and brick chimney stacks, joined on to Family Shopper's end of the shopping parade on the west road (on Family Shopper's left as you face the shops), with its name in black letters across the white front. The front has four bays of six-over-six sash windows, flower-filled window boxes on the first floor, the name painted big in black lettering, an iron lantern bracket over the main doors, black side doors, glazed double doors into the lounge and a big window into the bar. Out front, behind black bollards, there are bistro tables, chalkboards and a few people smoking with their pints. Inside, a corridor runs straight from the front door to the back door. On your right as you walk in is the bar: a long bar with beer pumps, a back bar of bottles and a mirror, stools with regulars on them, a couple of tables, and a pool table further down with two people playing. On your left is the lounge: tables and chairs, sofas facing a big TV with the football on, an armchair, and a big front window with two tables in it. The corridor comes out through an open archway in the pub's old stone back wall (patched with red brick, ivy climbing it, a folded iron gate, a carriage lamp and a maroon hanging board) into the beer garden: pink-red gravel with a flagstone path, a low wooden picket fence, dark wooden picnic benches, and a barrel table by the black cellar doors where the smokers gather.

**Dive tower:** over the woods south-west of town, nine big flat rings (14 m across) float in a tall stack, 13 m apart, glowing red. Dive straight down through them and each one turns green as you pass. The bottom ring is about 40 m above the treetops, so there's room to pull out underneath. The clock starts at the top ring and stops at the bottom one; your best time is kept for a clean dive through all nine. The rings go back to red 6 s after your last pass. A floating launch pad sits beside the top ring (spawn there: pause menu → spawn point → Dive tower).

Spawn points (pick one in the pause menu): race start, base helipad, Banjo's garden, warehouse roof, bando roof, the hilltop, the office tower roof, the woodland combat zone, the sniper platform and the dive tower. Ten gates make a lap: fly through gate 1 to start the clock; gates turn green as you pass them in order, and the next one pulses orange. The layout lives in `src/world/layout.ts`.

## Driving

There's always a car parked by your spawn pad (on a rooftop spawn, it waits down at the race start). Land or fly within 7 m of it and press **D-pad up** (keyboard **F**) to get in. You can get out two ways: **D-pad up** again (nearly stopped) puts you back in the drone, sitting on the roof ready to launch; **D-pad right** (keyboard **G**) gets you out on foot (see **On foot** below), even on the move. A little over walking pace you jump out and stagger a step or two; faster than about 25 km/h you're thrown down and tumble as a ragdoll for a few metres (you don't keep the car's speed, so even at 100 km/h it's only about 8 m), lose some health (more the faster you were going, up to 45, never enough to kill you), and get back up where you stopped. The empty car brakes itself to a stop. In co-op the others see you tumble. By default every life starts on foot, standing by the car's driver door (Hangar → **Vehicle** → **On foot**); set it to **Car** to start at the wheel, or **Drone** to start in the air.

| Action | Xbox | Keyboard |
| --- | --- | --- |
| Accelerate | Right trigger | W / ↑ |
| Brake, then reverse | Left trigger | S / ↓ |
| Steer | Left stick | A / D or ← / → |
| Handbrake (skid, stop fast) | B | Space |
| Aim the gun out of the window | LB (hold) | Right click / V |
| Fire | RB | Left click / K |
| Look around (springs back when you let go) | Right stick | |
| Look behind (while held) | Click the right stick in | B |
| Chase / bonnet camera | Y | C |
| Reset car to spawn | A | R |

The handbrake locks the rear wheels: steering while you pull it swings the back end out into a skid (with tyre screech) for tight turns. Once the tyres are sliding they grip less, so a big handbrake turn keeps swinging round and slides out smoothly instead of snatching to a stop or tipping the car up on two wheels.

**Shooting from the wheel:** hold **LB** (right click) and your gun comes up out of the window: the camera swings round over your shoulder, the right stick aims (all the way round the car), and **RB** (left click) fires. You can keep driving with the left stick and triggers while you aim. Press **RB** without aiming to fire from the hip; the gun goes away a moment after you let go. It's the gun you set up in the Armoury, with its own magazine (reload with X / Q). Not in Hot Pursuit.

Every vehicle has suspension and separate wheels. Each wheel feels the ground under it on its own (rolling up over a kerb rather than hitting it) and has its own spring and damper, so the body sits on the ground you drive over: it tilts with the slope under each wheel, squats back when you pull away, dives when you brake, leans out in corners, and goes light over crests. Drive off a drop and the wheels hang down in the air, then the springs take the landing (a hard one bangs). The front wheels turn with the steering and every wheel spins with your speed. Each kind is set up differently: the supercar is low, stiff and pressed down by its aero at speed; the hatchback is softer; the jeep, pickup and MRAP are soft and long-travel, so they roll and pitch the most. The ground just off the road edge is ramped down to the grass under the surface, so leaving the road at speed doesn't launch you. The bottom of the body catching the ground (the nose dipping over a crest or into a dip, a kerb, a road edge) no longer stops the car dead: the wheels ride over it and you keep going. Walls, garden walls, buildings and other vehicles still stop you, and crashes now behave like crashes: the car bounces back off what it hits (a nudge bounces, a big hit mostly stops it dead), a hit off to one side of the middle spins it round (clip a corner and you can end up facing the other way), and it scrapes along a wall it hits at an angle. Sparks fly off every hit and scrape; a hard one also throws glass and chips of your paint across the ground, with a metal crunch and a camera shake. The chase camera never ends up inside a wall after a spin.

Road traffic reacts too. Ram a car or van and it's shoved off its line, sliding and spinning out (it keeps the speed it had, so rear-ending one sends it on ahead) until the tyres stop it; a few seconds later it pulls back into its lane and drives on. Light cars get thrown about, trucks and tanks barely move. Parked vehicles stay where you push them. Traffic also stops behind your car (or anything else in its lane) instead of driving through it, and queues behind slower traffic. In co-op, ramming another player's car shoves and spins theirs on their screen, and everyone sees the same knocked traffic.

Six cars to choose from in the Hangar: supercar, hatchback, black off-roader, jeep, pickup and armoured MRAP, each with its own top speed, acceleration and grip (`cars` in `src/config.ts`). Drive into people (civilians, soldiers and the special targets alike) and they're knocked flying as ragdolls and killed, counted in the strike tally like any other kill: a special target run down gets their kill card (RUN DOWN CONFIRMED). This works in co-op too: whoever's driving, the host decides who was hit and every player sees them go down and the tally go up.

**The off-roader** is parked on the grass at the end of Banjo's forecourt, past the supercars, nose out to the street: a big black 4×4 with red accents on huge lugged mud tyres (black beadlock rims, red centre caps) and red long-travel coilovers, an open roll cage with padding and tube doors, a roof rack carrying red recovery boards, a high-lift jack and a jerrycan, a winch bumper with a stinger, red shackles and fog lights, rock sliders, a snorkel, a swing-out spare wheel carrier and a dashboard with gauges and harnessed bucket seats. At night its LED light bar, round headlights, fog lights and ditch lights glow with the headlights, and the tail lights and the third brake light go bright red when you brake. Walk or fly up to it and press **D-pad up** (keyboard **F**) when the OSD says TAKE THE OFF-ROADER: it becomes your car (the Hangar switches to it) and you're at the wheel. Pick any other car in the Hangar and it's back at the house. It seats five: the driver (right-hand drive), a raised seat up on the rear deck behind the cage (the first passenger goes there, the best place to shoot from), the seat beside the driver and two on the bench behind.

**Take any vehicle:** walk (or fly) up to a car, van, supercar, jeep, technical or MRAP on the road or parked, and when the OSD says TAKE THE … press **D-pad up** (keyboard **F**): you're at the wheel of one just like it, right where it stood, and the old one (and anyone in it) is gone from the road for everyone in co-op. It comes back on the road later, and your car stays that kind until you pick another in the Hangar.

**Steal the helicopter:** an attack helicopter sits on the second helipad in the north-east corner of the military base (the one with the yellow ring), and the base's guards will shoot at you while you get to it. Walk up to the cockpit and press **D-pad up** (keyboard **F**) when the OSD says FLY THE HELICOPTER. The rotor takes about three seconds to spin up (the OSD shows ROTOR %), then:

| Action | Xbox | Keyboard |
| --- | --- | --- |
| Lift off / climb | RT | ↑ |
| Come down | LT | ↓ |
| Tilt and fly forward, back, left, right | Left stick | W A S D |
| Turn | Right stick (left / right) | ← → |
| Weapons on / off (off to start with: no crosshair, the view stays level) | Y | C |
| Aim up and down | Right stick (up / down) | Q / E |
| Chain gun (from the chin) | RB | Left click / K |
| Rockets (16, one every ¾ second, then a 15-second reload) | LB | Right click / V |
| Get out (landed or hovering low), or bail out with a parachute (in the air) | D-pad up | F |

It flies the way it leans: push forward and the nose dips and it picks up speed (up to about 200 km/h); let go of the sticks and it slows to a hover by itself, holding its height. Full down on the trigger brings it down gently enough to land anywhere flat (the ground, a road, a roof). The camera follows behind and above, and the OSD shows speed and height. Fly into a building, a vehicle or a hillside at speed and it blows up, killing you. A wreck burns for a few seconds and then a new helicopter is back on the pad; one you leave somewhere else comes back to the pad after a couple of minutes. In co-op it's one helicopter for everyone: the others see it take off, fly and land where you left it, and nobody else can climb in while someone's at the controls.

**Weapons:** the chain gun under the chin fires where the crosshair points, about ten rounds a second out to 500 m: it cuts down soldiers, chews through vehicles and hurts other players. The rocket pods on the stub wings fire one rocket at a time from left and right in turn, straight at the crosshair; each one blows up like a missile. The OSD shows the rockets left and the reload.

**Bail out:** press **D-pad up** (**F**) high up and you jump out of the side door. After a second of free fall an olive canopy opens over you and you float down at a gentle rate; push the left stick forward to glide faster, back to slow down, and steer left and right. You land on your feet, ready to fight. The helicopter carries on without you and drops out of the sky. In co-op the others see your canopy.

**Two seats:** in co-op a second player can climb in while someone else is flying: walk up to the side of the helicopter and press **D-pad up** (**F**) when it says GUNNER SEAT. The gunner mans a big six-barrel door gun on the side of the helicopter, seen in first person with their hands on the grips: swing it round and up/down with the **right stick** and fire with **RT** (left click / K). The barrels spin up as you fire, and the pilot sees the gun turn where you aim it. The pilot keeps the rockets. **D-pad up** gets the gunner out, by parachute if you're in the air. If the helicopter crashes, both of you go down with it.

**The military base** has a two-storey headquarters with roof aerials and a dish, two barracks huts, a gatehouse with a barrier arm at the west gate, a sandbagged bunker, a flagpole, a generator and fuel tank, stacks of drums and crates, watchtowers on all four corners and razor wire along the top of the walls. Five floodlight masts light it up at night (drive into one, or blow it up, and it goes over like a street lamp, dark until it's put back up), and there are more guards on the towers, the HQ door and roof, the gate and the bunker.

The engine sound is a V8 made from real firing pulses: a lumpy, burbling idle, a deep exhaust boom with an intake roar over it as you rev, gearbox whine at speed, and pops and crackles on the overrun when you come off the throttle.

Hit a cyclist and the bike goes to pieces and the rider is thrown off; the car takes a thump and loses some speed but keeps going. In co-op, other players see your car while you're in it or out of it on foot (and can be run over by it, see **On foot**). At night it has headlights.

**Street lamps** give way: drive into one faster than walking pace and it snaps off at the foot and topples over the way you were going, with a clang, sparks and the glass breaking, and lands with a thud; your car loses a little speed (about a tenth, less in a heavy one) and carries straight on. Slower than that it's just a post you've bumped. A bomb or a missile going off nearby throws the lamps round it over too. A fallen lamp is dark at night, and it's back on its feet about a minute and a half later (once nobody's close enough to see it pop up). In co-op everyone sees the lamps you knock down.

## On foot

Get out of the car with **D-pad right** (keyboard **G**) and you're a special-operations soldier on the street, mostly in black: a black combat shirt and charcoal trousers, a black plate carrier loaded with magazine pouches, an admin panel with a green patch, a tourniquet and a pack, a radio with its antenna up the back, a black high-cut helmet with rails, an IR strobe, a battery pack and the comms ear cups built into its sides, dual-tube night vision flipped up above the brim, black wraparound combat glasses, a boom mic, a black mask over the mouth and nose, black gloves with knuckle guards, a battle belt, a thigh holster, knee pads and black boots. Unlike everyone else, the soldier is drawn with rounded shapes (cylinder arms and legs, ball shoulders and elbows, softened kit). You carry the gun you picked in the **Armoury**: to start with, an AR-15 carbine (black receiver, tungsten-grey M-LOK handguard, flat dark earth furniture, bronze muzzle brake, a low-profile holographic sight with a clear window and a red ring-and-dot reticle, a green aiming laser and a weapon light).

**Armoury** (its own section in the title menu and the pause menu) is where you choose your gun and set it up, with a turning preview and what each choice does to it. Seven guns, all generic patterns:

| Gun | What it's like |
| --- | --- |
| AR-15 carbine | The all-rounder: full auto at about 700 rounds a minute, light recoil. 30 / 40 / 60 rounds |
| Compact SMG | Small, with a folding wire stock: about 1,000 rounds a minute, tiny recoil, quickest to aim, but weaker and wider far off. 30 / 45 / 60 rounds |
| Combat shotgun | Magazine-fed semi-auto 12 gauge: nine pellets a shot (one shot per trigger pull), deadly up close, nothing past about 70 m, a big kick and a deep boom. 8 / 12 / 20 rounds |
| Battle rifle | Long-barrelled 7.62 mm with a fixed stock: hits much harder, fires slower (about 550 a minute) and kicks harder. Comes with the 3× scope. 20 / 25 / 50 rounds |
| Light machine gun | Belt-fed from a box, with a bipod, a carry handle and a cooling shroud: about 800 rounds a minute for a long time, but slow to aim and to reload. 100 / 150 / 200 rounds |
| Homing launcher | A shoulder-fired missile tube with a seeker and a guidance unit. Aim at a helicopter or a vehicle and hold aim: a box locks onto it, with a rising tone, and goes red with a solid tone when LOCKED (about a second). Fire and the missile chases it, leaving a smoke trail; fired without a lock it flies straight. One missile, then a 2 s reload |
| Bolt-action rifle | Long fluted barrel on a chassis stock: one round per pull, then you work the bolt by hand (the rifle cants over, with the clack of the bolt and the case tinkling away); one body hit kills another player. Pinpoint aimed, wild from the hip. Comes with the 8× scope. 5 / 10 / 15 rounds |

Each gun has its own model (receiver, stock, handguard, barrel and magazine), handling and sound (from the SMG's snap to the shotgun's and bolt rifle's boom), and picking one fits the sight that suits it (change it after if you like). Then set it up:

| Part | Choices |
| --- | --- |
| Sight | Holographic (1.5× zoom, a fine ring with a pin-sharp centre dot for precise aim), micro red dot (quickest to aim), 3× combat scope, 8× long scope (the two scopes fill the screen with their reticle when you aim, in first or third person), iron sights |
| Muzzle | Muzzle brake (less climb, big flash), suppressor (quiet, almost no flash, no tracers), flash hider |
| Magazine | Standard, extended (more rounds, slower reload) or the biggest the gun takes: a drum, a bigger box or a longer magazine (most rounds, slowest reload, heavier to aim). The menu shows how many rounds each holds on your gun |
| Reticle | The colour of the glowing reticle in the holographic, red dot and scope sights: red, green, amber, cyan or white |
| Barrel | Standard; short (quicker to aim, but wider spread, less range and a little more kick); long (tighter groups and a quarter more range, but slower to bring up). The barrel on the model gets shorter or longer to match |
| Foregrip | Vertical grip (steadier), angled grip (quicker to aim), none |
| Stock | The gun's own; folding wire stock (quick to aim, more kick); precision stock (steadier and less kick, slower to aim) |
| Ammo | Standard; armour-piercing (twice the damage to vehicles and helicopters, a little less to players); hollow point (a quarter more damage to players, barely scratches vehicles); no tracers (standard rounds with no glowing streak, so it's harder to see where you're shooting from) |
| Laser | Green, red or blue beam, or off. The beam only comes on while you aim down the sight |
| Finish | Flat dark earth, all black, olive drab, wolf grey, desert tan, ranger green, coyote, arctic white, urban grey, crimson, navy, or gilded (gold metalwork) |

The info line under the choices shows the gun's fire rate, rounds, reload time, range and zoom as you've built it. Barrel, stock and ammo don't change the homing launcher.

Other players see your gun as you've built it, hear it as it is (a suppressed one as a muffled crack).

| Action | Xbox | Keyboard |
| --- | --- | --- |
| Walk | Left stick | W A S D |
| Look around | Right stick | Arrow keys |
| Sprint | Click the left stick in (sprints until you let go of the stick), or hold LB | Shift |
| Crouch / stand up | Click the right stick in | X |
| Next gun | RB | Mouse wheel (either way) |
| Pick a gun | | 1–7 |
| Fire (full auto) | Right trigger | Left mouse button or K |
| Aim down the sight | Left trigger (hold) | Right mouse button or V (hold) |
| Reload | X | Q |
| Punch | B | Space |
| Jump | A | J |
| First / third person | Y | C |
| Back in the car (stand next to it) | D-pad up | F |
| Back to the drone (put down in front of you) | D-pad right | G |

Third person follows over your right shoulder (aiming pulls it in tight); your hands really hold the gun, the right round the pistol grip and the left on the foregrip, whichever gun and grip you've chosen, carried at the low ready, muzzle down and across your body, and brought up into the shoulder pointing exactly where you aim (other players see the same); first person looks down at the rifle in your gloved hands (fingers wrapped round the pistol grip and the foregrip, trigger finger along the guard, knuckle pads, a watch on your left wrist, ranger-green sleeves), and aiming brings the holographic sight up to your eye with the view zoomed in. Walls, fences and vehicles stop you; kerbs and steps don't, and you can jump up onto a garden wall.

The carbine holds 30 rounds with the standard magazine (spare magazines are unlimited; the other guns are in the table above) and fires about 700 a minute; it reloads by itself when it runs dry, or press reload any time. A reload is quick (about 1.3 s with a standard magazine, quicker still with a round chambered): the rifle cants over, your hand drops the old magazine out, brings the new one up and seats it and, if it ran dry, slaps the bolt release, with a click, rattle and clack for every step. A round goes where the middle of the screen is, within a spread that's wide from the hip, grows as you keep the trigger down or move, and is tight when aimed. Aimed, creeping along or a slightly drifting stick doesn't open it up, and through a settled scope even walking barely does, so a held headshot lands at any range. The muzzle climbs as you fire and settles back when you let go. Sprinting is a proper run: you lean into it, knees drive up and fold behind you, the body bounces with each stride and the shoulders twist against the hips, with the rifle carried up across your chest, muzzle high, swinging in time (in first person it drops and cants over and rocks with your steps). You can't fire while sprinting, but aiming wins: hold aim mid-sprint and you drop to a walk and bring the rifle straight up. Crouch (right stick click / X) to drop down on one knee, or creep along in a low squat walk: you're a smaller target behind cover and your aim is steadier (a tighter spread); sprinting or jumping stands you back up, and other players see you crouch. Aiming a gun with a magnifying scope (3× or 8×) takes the view to your eye even in third person, so you always get the full scope picture and zoom. The guns are modelled part by part from real side profiles with rounded, machined edges, never sharp boxes: shaped upper and lower receivers with flared magwells, a one-piece trigger guard loop and curved trigger blade, an ergonomic pistol grip with a palm swell, finger groove, beavertail and stippled panels, a curved ribbed magazine, contoured stocks (the AR's with a raised cheek weld and sling slot, the battle rifle and LMG's one-piece moulded butt, the bolt rifle's skeletonised chassis stock with an adjustable cheek piece and folding monopod), crisp octagonal M-LOK handguards, finger-grooved foregrips, scopes on proper rings with knurled turrets, the bolt rifle's round action, fat bolt knob and fluted heavy barrel, and a big ported brake on the full-power rifles. The metal is satin anodised and the polymer matte, and both catch the light with real reflections, dimmed at night. In first person the rifle is drawn through its own narrower lens, as in most shooters, so it keeps its true shape instead of being stretched by the wide view: you see down its left side to the barrel and muzzle, the laser sits on the left of the handguard and the weapon light on the right, both clear of the sight picture, and the rifle never pokes through walls. Every round has a muzzle flash, a tracer, a spent case flicked out of the side, and grit and sparks where it strikes. The OSD shows the magazine bottom right, and the crosshair opens up with the spread and flashes a hit marker (red for a kill).

One round kills anyone on foot, special targets included: they get their kill card (KILL CONFIRMED, or HEADSHOT CONFIRMED) just as with a bomb. People in or on vehicles are behind metal and glass, so rounds just spark off them, but the vehicles themselves take damage: a jeep or a car dies to about 20 carbine rounds, helicopters take a good few magazines, and armour (MRAP, APC, the SAM launcher, tanks) shrugs off most of it; a damaged one smokes, then burns and blows up, scoring as if you'd bombed it. In co-op the host keeps everyone's damage in step. Everyone on foot (the computer's people and the other players) has two hitboxes: a capsule for the body and a ball that follows the head (helmet included) as they walk, turn, crouch, look and lean, so a headshot counts wherever the head actually is, and a round just past the head or over it misses. Far away a head is only a few pixels across even through a scope, so beyond about 60 m the head ball grows a little with distance (up to half as big again by about 250 m). Accuracy comes in as the sights come up, so it's already pinpoint by the time the scope picture appears; a shot snapped off before then still scatters.

**Switching guns:** press **RB** (or roll the mouse wheel, or press **1–7**) to swap straight to your next gun without opening the Armoury. A list of all seven guns shows down the right of the screen for a moment with the one you've picked lit up. The swap takes about half a second (the gun dips out of view and comes back up), and each gun keeps its own set-up from the Armoury and its own magazine, so a half-empty magazine is still half empty when you swap back. In a sniper battle you keep the bolt rifle.

**Long shots:** every kill with a gun shows how far away it was (e.g. "HOSTILE DOWN  HEADSHOT / 142 M"), and so does a vehicle you shoot to pieces. A kill on an enemy from 100 m or more is a **long shot** and scores bonus points on top: 2 points for every metre past 50 m, half as much again for a headshot (so 142 m in the head is +280). Your longest shot is remembered in the browser, and beating it says **NEW LONGEST**. In co-op the bonus goes on the team score.

A punch kills anyone it lands on, in one blow, and counts like any other kill, special targets included (they get their kill card, KNOCKOUT CONFIRMED, just as with a bomb), but only someone on foot: people in or on a vehicle (drivers, crews, cyclists) are out of reach.

In co-op, the other players see your pilot (with your **P** tag), and your car while you're driving it or have left it to walk. You have health (the health bar, bottom right). Another player driving into you knocks you flying and takes health off: more the faster they're going, so at about 30 km/h or more it kills you outright. Their armed drone flying into you, a blast near you, or a punch from another player on foot kills you at once. A carbine round from them takes a third of your health, or all of it in the head (an SMG round less, a battle rifle round more, a close shotgun blast or a bolt-rifle body hit all of it). You can shoot their drone out of the air (with a bomb aboard, it goes off), and they can shoot yours. Health comes back slowly once you've gone five seconds without being hurt. When you die you're back at the spawn pad four seconds later, and whoever got you sees "P2 DOWN". On foot isn't available during Hot Pursuit.

**Woodland combat zone:** a clearing in the east of the forest, reached by a dirt track off the lane south of the start (or spawn there: pause menu → spawn point → Woodland combat). It's laid out for gun fights: an enemy bunker under camo netting on the west side, a watchtower, a roofless log cabin in the middle, log piles, fallen trees, a burnt-out car and a wrecked truck, sandbag nests, concrete barriers, tyre stacks, crates and drums, and a sandbag line on the east side where you come in. Seven soldiers hold it, and they fight like soldiers: when you come near they sprint from cover to cover (log piles, sandbags, barriers, the cabin walls, the wrecks), kneel down behind it, then rise to peek out and fire before ducking back. They pick cover that's between them and you, move to new cover every so often, and if you flank them so their cover no longer protects them, they run for something that does. When you leave they walk back to their posts. The watchtower guard stays up the tower. Their bullets hit you on foot, so use the cover. They come back 30 seconds after you drop them. In co-op, it's a fight you can take on together.

## Hot Pursuit

A car on the run, drones hunting it. Title menu (or pause menu) → **Hot Pursuit**: a mission briefing beside the menu explains the objective and orders for your role. Pick **Your role**, then **Start round**. The getaway car is always the supercar, whatever you've picked in the Hangar (your own car is back after the round). During a round a small red arrow near the edge of the screen points towards the car you're hunting, or the drone hunting you, whenever it's off screen.

- **Hunter (drone)**: the computer drives an orange getaway supercar round the roads (weaving through the checkpoint's barriers), choosing turns that take it away from you. A red arrow marks it and the OSD shows how far it is. Fly into it to blow it up. Crash and you're put back on the road a way behind it.
- **Runner (car)**: you drive, and the computer flies a hunting drone after you. Survive the clock. The handbrake is your friend.
- Each round: **3, 2, 1, GO**, then the car gets a 6-second head start (hunters can't take off yet), then 3 minutes of chase. Your fastest catch is saved as **BEST CATCH**. **End round** stops it early.
- **Multiplayer**: in a co-op room, the host starts the round for everyone. If the host's role is Runner the host drives and everyone else hunts; otherwise P2 drives. Hunters see the runner's car (in their Hangar paint) with the red arrow over it; the first hunter to hit it wins the round.

Round lengths and the computer's speeds are in `pursuit` in `src/config.ts`.

## Sniper Battle 1v1

Two players, bolt rifles, one long platform. Title menu (or pause menu) → **Sniper Battle 1v1** → **Start round**.

- **In a co-op room** the host starts the round: the host is **P1** in the west pod (blue), the next player **P2** in the east pod (red), 246 m apart. Both are put on foot in their pods with the 8× bolt-action rifle (your own Armoury set-up comes back after the round). **3, 2, 1, GO**, then every kill is a point; **first to 5 wins**. The OSD shows the score. Shoot out of your pod's firing slit, or leave by its side doors and work up the deck from cover to cover.
- Looking round through a scope slows down to match its zoom (the 8× scope turns about eight times slower than your plain view), and small stick movements are extra fine while aimed, for steady corrections on a far target. **Settings → Aim sensitivity** has two sliders: **Look speed** (how fast you turn with a gun out: on foot, shooting from a car and on the helicopter chain gun) and **Aim-down-sight speed** (extra on top while aimed), each from 30% to 250%.
- Die and you're back in your own pod four seconds later. **R** also takes you back to your pod. There's no switching to the drone or a car during a round. Anyone else in the room watches.
- **Headshots** drop the victim on the spot: the head snaps back with the round, the helmet flies off, the knees buckle and the body folds down where it stood, instead of being thrown. Everyone in the room sees the same collapse. It works on the people around the map too.
- **On your own** it's practice: seven steel targets (person-shaped plates with an orange head disc) stand down the deck. They ring and swing when hit, and the OSD counts your hits, hit rate and headshots.

## Night

Graphics → **Time of day** → Night (or D-pad left / L in flight): a dark sky with stars and a moon, cold moonlight, darker fog, glowing street lamps that light the roads (the lamps nearest you cast real light on cars, people and the drone; a knocked-down lamp is dark), Banjo's house lit up with lanterns by the door and on the side walls, floodlights over the forecourt and bulbs hanging under the smoking shelter, and headlights on your car. **Night vision** (D-pad down / N) works day or night: a green, grainy, amplified picture with blooming lights, like an image-intensifier tube.

## Flight tutorial

Pause menu → **Flight tutorial** → **Start tutorial**: twelve short lessons from the race start pad, each passed automatically when you've done it. In angle mode: arm, take off, hover, turn, fly forward, fly through a gate, land. Then in acro: switch modes, hover, flip, roll and punch out. Crash and that lesson starts again from the pad. The bomb is made safe while it runs. The same page can skip a lesson or end the tutorial.

## Strike mode

Fit a bomb in the pause menu's **Hangar** (where you also pick the drone and its colours, with a live preview). Armed and carrying a bomb ("BOMB ARMED" shows as you arm), the drone detonates when it touches a person or an enemy vehicle, or on any crash.

- Enemies guard the base and the checkpoint, patrol the warehouse, the bando and the outlying houses, guard a downtown tank and the car park roof, hold the woodland combat zone, and drive the roads in a jeep, a technical, a truck, a fuel tanker, an MRAP and an APC. Parked armour includes tanks, a SAM launcher, an MRAP and a tanker. Soldiers shoot at the drone, a car or a helicopter when it's within about 70 m (muzzle flashes, tracers and pops, with long pauses between bursts) but can never hit it; soldiers more than about 170 m away aren't heard at all. Any soldier on foot can hit you when you're on foot (about 6–11 health a hit, more likely the closer you are), except within about 28 m of a spawn pad. The crews of the military convoys (jeep, technical, truck, tanker, MRAP, APC) won't just drive past: come within about 30 m on foot and the convoy stops and they jump out and come at you, running to cover and firing; once you've been gone for about 12 seconds they get back in and drive on.
- The soldiers are kitted out properly: camouflage uniforms (each piece in its own pattern), plate carriers with magazine pouches, radios, packs, belts and holsters, knee pads, tan boots and gloves, and helmets with rails, headsets and NVG mounts, in six looks (night vision flipped up, goggles, balaclava, face wrap and glasses, a soft cap), carrying detailed rifles.
- Civilians live in and around the houses, some up on balconies; Banjo's smokers stand out on the open lawn beside the patio. Hitting them scores nothing and counts as civilian casualties. They're all different: T-shirts and jeans, hoodies and joggers, striped tops, dresses, shorts, suits with a tie, long coats and scarves, or workers in hi-vis; caps, beanies and bobble hats, long hair and ponytails, backpacks, shoulder bags and shopping bags, taller, shorter, slimmer and broader, and some walk along staring at their phone. (VIPs and the special targets look as they always have.)
- Bystanders who see someone killed run for it: everyone within about 18 m, and anyone with a clear view of it up to about 55 m, bolts the other way (a fast run, but well short of your sprint), veering round walls and glancing back over their shoulder, for about seven seconds; then they calm down and walk back to where they were.
- VIPs (rainbow jumpers, dyed hair) are worth extra points.
- A special target stands outside the off-licence on the house street, smoking and drinking a can of beer. Taking her out brings up her own kill screen ("THE OFF-LICENCE OPERATIVE ELIMINATED XD").
- A second special target, **The Delivery Gremlin** (blond, green jumper), walks up and down downtown's east plaza with a small white dog in his arms. Hit him and he whimpers, the dog yelps and dies with him, and his own kill screen comes up. 
- A third, **Dax Pumbleton**, wanders the north of the east plaza staring at his phone: blue and grey rain jacket over a grey hoodie with the hood up, black headphones and a rucksack. He shouts "Oi!" when hit.
- A fourth, **Scrangini Banjo**, paces behind the supercars on Banjo's front forecourt: light blue skin, a red mohawk with glowing tips, black aviators, a black hoodie (hood down) with a car on the chest, techy cargo trousers and green wellies. He carries a long sword (red crossguard and pommel) in his left hand, blade down, and smokes as he walks, bringing the cigarette up for a drag now and then.
- The kill-screen names live in `src/targetNames.ts`: edit them there and updates will never overwrite them.
- Pause menu → **Target dossier** has a wanted file on each special target: a surveillance photo, description, reward, live status (AT LARGE / ELIMINATED, with a kill count) and a mini-map marking where they are right now, plus the best spawn point to start from.
- **The blimp:** hit it once and it's holed: it slows, noses down and sinks, trailing smoke, until it comes down and burns. Hit it again on the way down and it bursts in mid-air. Either way you get BLIMP DESTROYED and an American voice on the radio: "Copy that, target destroyed." It's back on its circuit a minute later.
- **The west road** is lined with council houses on both sides (plain brick, pastel-rendered and bay-windowed rows), with an extra-wide road (14 m) and wide pavements, and every house sits back behind its front garden, clear of the pavement. Halfway along is a little parade of shops: **FAMILY SHOPPER**, Boss's corner shop (red shopfront with big plate-glass windows, white sign with red lettering), a chippy (FRESH FRIED) and a barber's. You can walk into Family Shopper, a proper corner shop: pale lino, two aisles of stock, wall shelving, three drinks fridges and crates of beer, a chest freezer, a newspaper rack, a cash machine, CCTV, and an L-shaped counter with the till, scratchcards and a cigarette gantry behind it. **Boss**, a big man in a navy body warmer, stands behind the counter. The shop is brightly lit inside by its own ceiling lights, the same by day and night (it glows out into the street after dark). Its big front windows are real plate glass: shoot one, blow it up or drive a car through it and it shatters in a spray of shards and a crash of glass, leaving a hole you can walk or drive through (everyone in co-op sees it go); the glazier has it back in two minutes. To rob him, aim your gun at him (LT / right-click): his hands go up ("ALRIGHT, ALRIGHT! DON'T SHOOT!"), and if you keep him covered for a moment he hands over £80–£400 from the till. Your cash is kept between visits. The till takes two minutes to fill up again.
- People round the west road queue at the chippy, lean on walls with their arms folded, chat (waving their hands about) over garden walls, take phone calls, jog up and down the pavements, and walk to the shops. There are more looks too: matching tracksuits, puffer gilets and older folk in cardigans who walk more slowly, and all sorts of hair: fringes, quiffs, spikes, curls, afros, buns, top knots, bobs, braids and the odd mohawk. One Charva hangs about outside the shops and another walks the road further along.
- **Charvas** hang about outside the off-licence, the shops street and downtown: black hoodie with the hood up, black gloves, a full black tracksuit with white stripes and white trainers. Get within about 12 m on foot and one shouts "Oi!" and runs at you with a knife. A stab doesn't kill you: you collapse in a heap for a moment, then get back up. They leave you alone for a few seconds after. They count as VIPs, and killing one shows CHARVA ELIMINATED.
- Scores: soldier 100, VIP 500, Charva 500, special target 1000, Delivery Gremlin 750, Dax Pumbleton 750, Scrangini Banjo 750, jeep 150, truck 200, technical 250, tanker 300, MRAP 350, APC 400, SAM 500, tank 600, helicopter 800, blimp hit 200, blimp down 1200. Civilian cars, vans, supercars and bikes score nothing.
- Bombs: fragmentation (wide radius against people), anti-armour (small, but kills tanks), thermobaric (huge, reaches round cover, heavy to carry). The bomb's weight slows the drone down.
- Pause menu → Graphics → **Gore**: *Low* (no blood, bodies stay whole), *Normal*, or *Extra* (heavy spray and red mist, flesh chunks and splatter, limbs off further out and more often, bodies that keep bleeding).
- The military vehicles carry their kit: pioneer tools, tow shackles and cables, jerrycans, rolled cam nets, ammo boxes, rucksacks, ladders, bolted armour panels, smoke launchers, reactive armour on the tank's front and track shoes on its tracks.
- People hit by the blast become ragdolls; vehicles take damage, smoke, then jolt and burn, throwing wheels, panels and turrets, with a secondary fuel explosion (armour cooks off with extra pops). Hit a helicopter and it spins down and explodes where it lands.
- If a strike kills anything, the feed cuts to an **aftermath** camera beside the blast, in slow motion for the first moments, with DOUBLE / TRIPLE / QUAD KILL banners and a radio callout. A or B skips it.
- Pause menu → Audio has separate master, motor and voice volumes (the callouts use the browser's built-in speech), plus the soundtrack: five original synthesised tracks (Shifter; the darker, lower military techno of Black Ops, Night Patrol and Convoy; and the faster Overclock, 145 BPM hard techno with a distorted kick and acid line); Overclock opens the game, and "All tracks" carries on from it play on the boot screen (click once to let the browser play it), and **Music in flight** keeps them going while you fly. **Soundtrack** picks one track or all of them in turn; **Next track** skips.
- Sound effects and music share one mixer (`src/audio/mixer.ts`) with a limiter at the end, so nothing clips when everything is going at once. The soundtrack runs on its own audio clock with a bigger buffer, so a busy moment in the game never makes it stutter, and the motor sound is smoothed so it doesn't flutter. The music makes room: it dips and loses some bass while you're driving (where the engine note lives), and dips further as a helicopter gets close; the rotor sits back a little and higher in pitch while the engine's running so the two don't blur together.
- The dead and the wrecked respawn after 30 seconds. With no bomb fitted, crashes are just crashes, for racing.

All tunable values live in `src/config.ts` (strike tuning under `strike`, `bombs` and `models`).

## Co-op strike (multiplayer)

Up to four pilots share one strike world, joined with a 4-letter room code. Pause menu → **Multiplayer**:

- **Host a co-op room**: the status line shows the room code. Tell it to your friends.
- To join: set the four **Room code letter** rows (left/right) to the host's code, then **Join room**.
- Everyone sees the same enemies, vehicles, helicopters and blimp; a kill by anyone is a kill for everyone, and the score at the top is the team's. Other pilots' drones fly in your world with a **P1–P4** tag over them, and their strikes show on your OSD.
- In co-op the world never pauses or slows down (the aftermath replay plays at normal speed), because it's shared.
- Out of your car on foot, you're in everyone's world as a special-ops soldier with your **P** tag, and you can be killed (see **On foot**). Punches and rounds go through the host like bombs, so the same people die for everyone, and everyone sees and hears each other's gunfire.
- **Whoever gets in first drives:** walk up to another player's car while nobody's in it and the OSD says DRIVE P1'S CAR: press **D-pad up** (**F**) and you're at the wheel. It's your car now (your own goes away) and they can ride with you; they get a car back when they respawn or take another vehicle.
- **Shooting players' vehicles:** a round that hits a player sat in a vehicle (through a window, or in an open jeep or off-roader) hits them as it would on foot, and can kill them. Rounds that hit another player's car (or the helicopter they're flying) damage the vehicle, not them (the OSD shows how much it has left, about 18 carbine rounds for a car, a few magazines for the helicopter). When it's destroyed the car blows up (or the helicopter comes down) and whoever's in it is killed.
- **Blasts take vehicles with them:** a drone strike or missile going off right by a car or the helicopter you're in blows it up, and you with it (your car is a burnt-out shell for a while).
- **Ride together:** walk (or fly) up to another player's car while they're driving it and press **D-pad up** (keyboard **F**) when the OSD says RIDE WITH P1 to get in as a passenger (if your own car is nearer, you get in that instead). The supercar takes two, the hatchback, jeep and MRAP up to four, the off-roader five (two in the MRAP's cab and one standing in the roof hatch), the pickup three (two in the cab and one standing in the bed); P1'S CAR IS FULL means there's no seat left. The driver drives; you ride with your rifle: look round with the right stick (or the mouse), **right trigger** (left click) to fire, **left trigger** (right click) to aim, **X** (**Q**) to reload, just as on foot. Your shots count for the team like any other, the others see you turn and raise your rifle in your seat, and you can't shoot your own car. The chase camera sits over your right shoulder, turning with your aim; **Y** / **C** switches to a first-person view from your seat, inside the car: you see the dashboard, steering wheel, seats, door panels and window pillars around you, look round the whole cabin (out of the back window too) and shoot out of it. **A** (keyboard **R**) moves you to the next free seat (e.g. up on the back of the off-roader). Get out with **D-pad right** (keyboard **G**): out of your side of the car, and at speed you're thrown out and tumble just as when the driver bails (see **Driving**). If the driver flies off in their drone or leaves, you're left standing where the car was. Everyone sees who's in which seat: at the wheel, sat with a rifle across their lap, or standing in the back. The jeep and the off-roader are open so you see everyone in them; the other cars have blacked-out windows, so you only see who's inside from their seats.
- **Leave room** goes back to flying solo. If the host leaves, the room closes.

How it works: the host's game runs the world. Each bomb goes to the host, which works out who it hit and tells everyone, and the host sends a snapshot of the world twice a second so the others stay in step. Each pilot's own drone is flown on their own computer, so it feels exactly the same as solo. The connection is browser to browser (WebRTC); the free public PeerJS server only introduces the browsers to each other, and no game server is needed. A few strict networks (some offices and schools) block browser-to-browser connections.

Everyone needs the game open in their own browser. The easiest way is the public website (see **Play online** below): everyone opens the same link. On the same Wi-Fi, the host can also run `npm run dev -- --host` and friends open the **Network** address it prints.

To test with your own signalling server instead of the public one, open the game with `?peer=host:port`.

## Play online

Every push to `main` builds the game and publishes it to GitHub Pages (`.github/workflows/pages.yml`) at
https://lilleymaximilian-cpu.github.io/prop-wash-/

One-off setup: the repository must be public (or on a paid GitHub plan), and Settings → Pages → Build and deployment → Source must be **GitHub Actions**.
