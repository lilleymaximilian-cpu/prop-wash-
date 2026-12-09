import './style.css';
import { config } from './config';
import { Controls, type Action } from './input/controls';
import { rumble } from './input/rumble';
import { Drone, DroneState } from './physics/drone';
import { CollisionWorld, initCollision } from './physics/collision';
import { resolveCollisions } from './physics/impact';
import { ConnectPrompt } from './ui/connectPrompt';
import { ControllerTest } from './ui/controllerTest';
import { CrashFx } from './ui/crashFx';
import { Menu } from './ui/menu';
import { Osd } from './ui/osd';
import { pauseMenu } from './ui/pauseMenu';
import { CameraRig } from './world/camera';
import { createDroneModel } from './world/droneModel';
import { createRenderer } from './world/renderer';
import { buildMap } from './world/map';

const app = document.getElementById('app');
if (!app) throw new Error('#app element missing');

await initCollision();
const collision = new CollisionWorld();
const { renderer, scene } = createRenderer(app);
const map = buildMap(scene, renderer, collision);
const model = createDroneModel();
scene.add(model);
const rig = new CameraRig();

const controls = new Controls();
const osd = new Osd(app);
const prompt = new ConnectPrompt(app);
const tester = new ControllerTest(app);
const crashFx = new CrashFx(app);
const menu = new Menu(app);
const rootMenu = pauseMenu({
  resume: () => menu.close(),
  openControllerTest: () => {
    menu.close();
    if (!tester.visible) tester.toggle();
  },
});

const drone = new Drone();
drone.reset(map.spawn);
/** State at the start of the latest physics step; rendering interpolates from here to drone.state. */
const prev = new DroneState();
/** Interpolated state actually drawn this frame. */
const shown = new DroneState();
prev.copy(drone.state);

const STEP = 1 / config.sim.hz;
let accumulator = 0;
let last = performance.now();
let fps = 60;
/** Simulation clock (s): advances only with physics steps, so it stops while paused or crashed. */
let simTime = 0;
/** Seconds since the last crash, or null while flying. */
let crashedFor: number | null = null;

function frame(now: number): void {
  // Clamp so a backgrounded tab doesn't produce a huge catch-up.
  const dt = Math.min(config.sim.maxFrameTime, (now - last) / 1000);
  last = now;
  if (dt > 0) fps += (1 / dt - fps) * 0.05;

  // Input is sampled once per frame and held for all of this frame's physics steps.
  const input = controls.update(dt);

  // While the menu is open the sim is paused: input drives the menu only.
  if (menu.isOpen) menu.handle(input.nav);
  else {
    handleActions(input.pressed, input.throttle);
    if (crashedFor === null) accumulator += dt;
    else {
      // Crashed: the drone is frozen while the static plays, then respawns.
      crashedFor += dt;
      crashFx.draw(Math.min(1, crashedFor / config.crash.respawnDelay));
      if (crashedFor >= config.crash.respawnDelay) respawn();
    }
  }

  // Fixed-timestep physics: run as many 2 ms steps as real time has elapsed.
  // Each step: fly, then sweep that motion against the world.
  let hardestBump = 0;
  while (accumulator >= STEP) {
    prev.copy(drone.state);
    drone.step(STEP, input);
    const impact = resolveCollisions(drone, prev.pos, collision, STEP);
    accumulator -= STEP;
    simTime += STEP;
    if (impact >= config.crash.speed) {
      crash(input.pad);
      break;
    }
    hardestBump = Math.max(hardestBump, impact);
    map.race.check(prev.pos, drone.state.pos, simTime);
  }
  if (hardestBump > 1.5) rumble(input.pad, 0, Math.min(1, hardestBump / config.crash.speed), 90);

  // Draw the drone part-way between the last two physics states, so motion is
  // smooth even though physics and display ticks don't line up.
  const alpha = accumulator / STEP;
  shown.pos.lerpVectors(prev.pos, drone.state.pos, alpha);
  shown.quat.slerpQuaternions(prev.quat, drone.state.quat, alpha);
  model.position.copy(shown.pos);
  model.quaternion.copy(shown.quat);
  model.visible = rig.mode === 'chase';
  rig.update(shown, dt);
  map.update(now / 1000, dt, rig.camera.position, shown.pos);

  renderer.render(scene, rig.camera);
  osd.update({ drone, throttle: input.throttle, camera: rig.mode, fps, race: map.race, simTime, altitude: shown.pos.y - map.spawn.y });
  prompt.update(input.pad);
  tester.update(input);
  requestAnimationFrame(frame);
}

function crash(pad: Gamepad | null): void {
  crashedFor = 0;
  accumulator = 0;
  // Freeze the picture at the impact point rather than mid-interpolation.
  prev.copy(drone.state);
  rumble(pad, 1, 1, 350);
}

/** Back to the launch pad, disarmed. Used after a crash and by the reset button. */
function respawn(): void {
  crashedFor = null;
  crashFx.hide();
  drone.reset(map.spawn);
  map.race.reset();
  prev.copy(drone.state);
  accumulator = 0;
  rig.snap();
}

function handleActions(pressed: Record<Action, boolean>, throttle: number): void {
  if (pressed.reset) respawn();
  if (crashedFor !== null) return;
  if (pressed.arm) {
    if (drone.armed) drone.disarm();
    else if (!drone.tryArm(throttle)) osd.flash('THROTTLE NOT ZERO');
  }
  if (pressed.camera) rig.toggle();
  if (pressed.angleMode) drone.angleMode = !drone.angleMode;
  if (pressed.tester) tester.toggle();
  if (pressed.menu) menu.open(rootMenu);
}

requestAnimationFrame(frame);
