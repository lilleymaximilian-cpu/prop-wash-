import './style.css';
import { config } from './config';
import { Controls, type Action } from './input/controls';
import { Drone, DroneState } from './physics/drone';
import { resolveFlatGround } from './physics/ground';
import { ConnectPrompt } from './ui/connectPrompt';
import { ControllerTest } from './ui/controllerTest';
import { Menu } from './ui/menu';
import { Osd } from './ui/osd';
import { pauseMenu } from './ui/pauseMenu';
import { CameraRig } from './world/camera';
import { createDroneModel } from './world/droneModel';
import { createRenderer } from './world/renderer';
import { buildTestArena } from './world/testArena';

const app = document.getElementById('app');
if (!app) throw new Error('#app element missing');

const { renderer, scene } = createRenderer(app);
buildTestArena(scene, renderer);
const model = createDroneModel();
scene.add(model);
const rig = new CameraRig();

const controls = new Controls();
const osd = new Osd(app);
const prompt = new ConnectPrompt(app);
const tester = new ControllerTest(app);
const menu = new Menu(app);
const rootMenu = pauseMenu({
  resume: () => menu.close(),
  openControllerTest: () => {
    menu.close();
    if (!tester.visible) tester.toggle();
  },
});

const drone = new Drone();
/** State at the start of the latest physics step; rendering interpolates from here to drone.state. */
const prev = new DroneState();
/** Interpolated state actually drawn this frame. */
const shown = new DroneState();
prev.copy(drone.state);

const STEP = 1 / config.sim.hz;
let accumulator = 0;
let last = performance.now();
let fps = 60;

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
    accumulator += dt;
  }

  // Fixed-timestep physics: run as many 2 ms steps as real time has elapsed.
  while (accumulator >= STEP) {
    prev.copy(drone.state);
    drone.step(STEP, input);
    resolveFlatGround(drone, STEP);
    accumulator -= STEP;
  }

  // Draw the drone part-way between the last two physics states, so motion is
  // smooth even though physics and display ticks don't line up.
  const alpha = accumulator / STEP;
  shown.pos.lerpVectors(prev.pos, drone.state.pos, alpha);
  shown.quat.slerpQuaternions(prev.quat, drone.state.quat, alpha);
  model.position.copy(shown.pos);
  model.quaternion.copy(shown.quat);
  model.visible = rig.mode === 'chase';
  rig.update(shown, dt);

  renderer.render(scene, rig.camera);
  osd.update({ drone, throttle: input.throttle, camera: rig.mode, fps });
  prompt.update(input.pad);
  tester.update(input);
  requestAnimationFrame(frame);
}

function handleActions(pressed: Record<Action, boolean>, throttle: number): void {
  if (pressed.arm) {
    if (drone.armed) drone.disarm();
    else if (!drone.tryArm(throttle)) osd.flash('THROTTLE NOT ZERO');
  }
  if (pressed.reset) {
    drone.reset();
    prev.copy(drone.state);
    accumulator = 0;
    rig.snap();
  }
  if (pressed.camera) rig.toggle();
  if (pressed.angleMode) drone.angleMode = !drone.angleMode;
  if (pressed.tester) tester.toggle();
  if (pressed.menu) menu.open(rootMenu);
}

requestAnimationFrame(frame);
