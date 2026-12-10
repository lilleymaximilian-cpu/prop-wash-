import './style.css';
import { Group, Vector3 } from 'three';
import { config } from './config';
import { Controls, type Action } from './input/controls';
import { rumble } from './input/rumble';
import { DroneSound } from './audio/droneSound';
import { Voice } from './audio/voice';
import { graphicsPreset, loadBestLap, saveBestLap, settings } from './settings';
import { bombId, currentBomb, currentModel, modelId, paint, type BombSpec } from './loadout';
import { Coop } from './net/coop';
import { Drone, DroneState } from './physics/drone';
import { CollisionWorld, initCollision } from './physics/collision';
import { resolveCollisions } from './physics/impact';
import { SPECIAL_SIDES, StrikeWorld, specialName, type StrikeResult } from './strike/strikeWorld';
import { AftermathOverlay, multiKillName } from './ui/aftermath';
import { loadScreen } from './ui/loadScreen';
import { ConnectPrompt } from './ui/connectPrompt';
import { ControllerTest } from './ui/controllerTest';
import { CrashFx } from './ui/crashFx';
import { Dossier } from './ui/dossier';
import { Hangar } from './ui/hangar';
import { Menu } from './ui/menu';
import { Osd } from './ui/osd';
import { pauseMenu } from './ui/pauseMenu';
import { Tutorial } from './ui/tutorial';
import { CameraRig } from './world/camera';
import { createDroneModel, type DroneLook } from './world/droneModel';
import { createRenderer } from './world/renderer';
import { buildMap } from './world/map';
import { terrainHeight } from './world/terrain';

const app = document.getElementById('app');
if (!app) throw new Error('#app element missing');

loadScreen.begin(5);
await loadScreen.step('PHYSICS CORE');
await initCollision();
const collision = new CollisionWorld();
const { renderer, scene } = createRenderer(app);
await loadScreen.step('TERRAIN AND STRUCTURES');
const map = buildMap(scene, renderer, collision);
const rig = new CameraRig();

const controls = new Controls();
const osd = new Osd(app);
const prompt = new ConnectPrompt(app);
const tester = new ControllerTest(app);
const crashFx = new CrashFx(app);
const aftermathUi = new AftermathOverlay(app);
const menu = new Menu(app);
const hangar = new Hangar();
const dossier = new Dossier(app);
const tutorial = new Tutorial(app);
const sound = new DroneSound(settings.volume, settings.motorVolume);
const voice = new Voice();
/** What the American command net says when the blimp goes down. */
const BLIMP_CONFIRM = 'Copy that, target destroyed.';
voice.setVolume(settings.voiceVolume);
await loadScreen.step('TARGETS AND VEHICLES');
const strike = new StrikeWorld(scene, collision, {
  // Secondary explosions (vehicles cooking off) are quieter the further they are from the camera.
  boom: (at, size) => sound.explosion(size, 1 / (1 + at.distanceTo(rig.camera.position) / 40)),
  shot: (at) => sound.gunshot(at.distanceTo(rig.camera.position)),
  whimper: (at) => sound.whimper(at.distanceTo(rig.camera.position)),
  oi: (at) => sound.oi(at.distanceTo(rig.camera.position)),
  // The holed blimp came down on its own: tell the pilot, wherever they are.
  blimpDown: () => {
    blimpDown();
    coop.blimpDown();
  },
});
const coop = new Coop({
  strike,
  scene,
  strikeLanded: (result, at, bomb, player, mine, n) => {
    if (mine) ownStrikeLanded(result, n);
    else otherStrike(result, at, bomb, player);
  },
  blimpDown: () => blimpDown(),
  notice: (text) => osd.flash(text, 2.5),
});

/** The drone flying in the world; rebuilt whenever the Hangar loadout changes. */
let model = new Group();
applyLoadout();

const rootMenu = pauseMenu({
  resume: () => menu.close(),
  openControllerTest: () => {
    menu.close();
    if (!tester.visible) tester.toggle();
  },
  spawnNames: map.spawns.map((s) => s.name),
  targetNames: () => SPECIAL_SIDES.map(specialName),
  tutorial: {
    active: () => tutorial.active,
    start: () => {
      menu.close();
      tutorial.start();
      // Lessons begin in angle mode, on the race start pad (gate 1 is just ahead).
      drone.angleMode = true;
      respawn();
    },
    skip: () => {
      menu.close();
      tutorial.skip();
    },
    end: () => tutorial.end(),
  },
  multiplayer: {
    status: () => coop.status,
    inRoom: () => coop.active,
    host: () => coop.host(),
    join: (code) => coop.join(code),
    leave: () => coop.leave(),
  },
  respawn: () => respawn(),
  setVolume: (v) => sound.setVolume(v),
  setMotorVolume: (v) => sound.setMotorVolume(v),
  setVoiceVolume: (v) => voice.setVolume(v),
  loadoutChanged: () => applyLoadout(),
  graphicsChanged: () => applyGraphics(),
  bestLap: () => map.race.bestLap,
  resetBestLap: () => {
    map.race.bestLap = null;
    saveBestLap(null);
  },
});
map.race.bestLap = loadBestLap();

/** The launch pad chosen in the pause menu (the race start during the flight tutorial). */
const currentSpawn = () => (tutorial.active ? map.spawns[0]! : (map.spawns[settings.spawnIndex % map.spawns.length] ?? map.spawns[0]!));

await loadScreen.step('FLIGHT CONTROLLER');
const drone = new Drone();
drone.reset(currentSpawn());
/** State at the start of the latest physics step; rendering interpolates from here to drone.state. */
const prev = new DroneState();
/** Interpolated state actually drawn this frame. */
const shown = new DroneState();
prev.copy(drone.state);

const STEP = 1 / config.sim.hz;
const SILENT = [0, 0, 0, 0] as const;
const sc = config.strike;
let accumulator = 0;
let last = performance.now();
let fps = 60;
/** Simulation clock (s): advances only with physics steps, so it stops while paused or crashed. */
let simTime = 0;
/** Time spent armed since the last reset (s): the OSD flight timer. */
let flightTime = 0;
/** Seconds since the last crash, or null while flying. */
let crashedFor: number | null = null;
/**
 * After a strike that killed something: the blast point, the direction the
 * drone came from, and time since detonation (the first `feedLossSec` show
 * static, then the aftermath camera).
 */
let aftermath: { at: Vector3; approach: Vector3; t: number } | null = null;
/** Co-op guest: your bomb has gone off and the host hasn't yet said what it hit. */
let pendingStrike: { n: number; at: Vector3; approach: Vector3 } | null = null;

function frame(now: number): void {
  // Clamp so a backgrounded tab doesn't produce a huge catch-up.
  // The first frame's timestamp can be slightly earlier than `last` (set with performance.now()), so never go negative.
  const dt = Math.max(0, Math.min(config.sim.maxFrameTime, (now - last) / 1000));
  last = now;
  if (dt > 0) fps += (1 / dt - fps) * 0.05;

  // Input is sampled once per frame and held for all of this frame's physics steps.
  const input = controls.update(dt);

  // While the menu is open the sim is paused: input drives the menu only.
  if (menu.isOpen) menu.handle(input.nav);
  else {
    handleActions(input.pressed, input.throttle);
    if (aftermath) {
      aftermath.t += dt;
      if (aftermath.t >= sc.feedLossSec + sc.aftermathSec) respawn();
    } else if (crashedFor === null) accumulator += dt;
    else {
      // Crashed: the drone is frozen while the static plays, then respawns.
      crashedFor += dt;
      if (crashedFor >= config.crash.respawnDelay) respawn();
    }
  }

  // Fixed-timestep physics: run as many 2 ms steps as real time has elapsed.
  // Each step: fly, then sweep that motion against the world.
  let hardestBump = 0;
  let gatePassed = false;
  while (accumulator >= STEP) {
    prev.copy(drone.state);
    drone.step(STEP, input);
    const contact = resolveCollisions(drone, prev.pos, collision, STEP);
    accumulator -= STEP;
    simTime += STEP;
    if (drone.armed) flightTime += STEP;
    // Armed with a bomb aboard: touching an enemy, or any crash, sets it off.
    // The bomb is made safe during the flight tutorial.
    const live = drone.armed && bombId() !== 'none' && !tutorial.active;
    if (live && contact.collider >= 0 && (strike.isTarget(contact.collider) || contact.impact >= config.crash.speed)) {
      detonate(input.pad);
      break;
    }
    if (contact.impact >= config.crash.speed) {
      crash(input.pad);
      break;
    }
    hardestBump = Math.max(hardestBump, contact.impact);
    const event = map.race.check(prev.pos, drone.state.pos, simTime);
    if (event) sound.beep(event);
    if (event) gatePassed = true;
    if (event === 'lap' && map.race.bestLap === map.race.lastLap) saveBestLap(map.race.bestLap);
  }
  if (hardestBump > 1.5) {
    rumble(input.pad, 0, Math.min(1, hardestBump / config.crash.speed), 90);
    sound.impact((0.5 * hardestBump) / config.crash.speed);
  }
  // Motors fall silent while crashed, blown up or paused.
  const silent = crashedFor !== null || aftermath !== null || menu.isOpen;
  sound.update(silent ? SILENT : drone.motorOutputs, silent ? 0 : drone.state.vel.length());

  // Enemies, vehicles, ragdolls and effects: frozen while paused and during the
  // feed-loss static, in slow motion at the start of the aftermath. In co-op the
  // world is shared, so it never stops or slows for one pilot.
  // Soldiers shoot at the drone while it's flying (they can't hit it).
  strike.target = drone.armed && crashedFor === null && aftermath === null ? drone.state.pos : null;
  strike.update(coop.active ? dt : menu.isOpen ? 0 : dt * strikeTimeScale(), now / 1000);
  // The rotor sound follows the nearest helicopter still in the air.
  let heliDistance = Infinity;
  for (const h of strike.helicopters) if (!h.crashed) heliDistance = Math.min(heliDistance, h.position.distanceTo(rig.camera.position));
  sound.setHelicopter(menu.isOpen || heliDistance === Infinity ? null : heliDistance);

  // Draw the drone part-way between the last two physics states, so motion is
  // smooth even though physics and display ticks don't line up.
  const alpha = accumulator / STEP;
  shown.pos.lerpVectors(prev.pos, drone.state.pos, alpha);
  shown.quat.slerpQuaternions(prev.quat, drone.state.quat, alpha);
  model.position.copy(shown.pos);
  model.quaternion.copy(shown.quat);
  model.visible = rig.mode === 'chase' && aftermath === null;
  rig.update(shown, dt);
  if (tutorial.active && crashedFor === null && aftermath === null && !menu.isOpen) {
    const passed = tutorial.update({ drone, altitude: shown.pos.y - currentSpawn().y, grounded: grounded(), gate: gatePassed, dt });
    if (passed) sound.beep('lap');
  }
  coop.update(dt, { pos: shown.pos, quat: shown.quat, visible: crashedFor === null && aftermath === null, look: netLook() });
  if (aftermath) aftermathCamera(aftermath);
  map.update(now / 1000, dt, rig.camera.position, aftermath ? aftermath.at : shown.pos);

  drawStatic();
  if (menu.page?.layout === 'dossier') dossier.show(menu.selected, strike.specialTargets());
  else dossier.hide();
  const inHangar = menu.page?.layout === 'hangar';
  if (inHangar) hangar.render(renderer, dt);
  else renderer.render(scene, rig.camera);
  osd.setVisible(!inHangar && aftermath === null);
  osd.update({
    drone,
    throttle: input.throttle,
    camera: rig.mode,
    fps,
    race: map.race,
    simTime,
    flightTime,
    altitude: shown.pos.y - currentSpawn().y,
    soundOff: !sound.running,
    // The race line instead of the strike tally while the bomb is off or made safe (tutorial).
    strike:
      bombId() === 'none' || tutorial.active
        ? null
        : { bomb: currentBomb().label, ...strike.totals },
    coop: coop.osdLine,
  });
  prompt.update(input.pad, !sound.running);
  tester.update(input);
  requestAnimationFrame(frame);
}

/** Analogue static: a crash, or the moment the drone's own feed dies in a strike. */
function drawStatic(): void {
  if (crashedFor !== null) crashFx.draw(Math.min(1, crashedFor / config.crash.respawnDelay));
  else if (aftermath && aftermath.t < sc.feedLossSec) crashFx.draw((0.25 * aftermath.t) / sc.feedLossSec);
  else crashFx.hide();
}

/** Strike-world time rate: 0 during feed loss, then slow motion, then easing back to real time. */
function strikeTimeScale(): number {
  if (!aftermath) return 1;
  const t = aftermath.t - sc.feedLossSec;
  if (t < 0) return 0;
  if (t < sc.slowMoSec) return sc.slowMo;
  return Math.min(1, sc.slowMo + (t - sc.slowMoSec) * 1.5);
}

const camFrom = new Vector3();
const camAt = new Vector3();
const UP = new Vector3(0, 1, 0);

/**
 * The aftermath camera stands back from the blast, behind and to one side of
 * the drone's approach, and slowly circles it. A ray from the blast keeps it
 * from ending up inside a wall.
 */
function aftermathCamera(a: { at: Vector3; approach: Vector3; t: number }): void {
  const dist = 7 + currentBomb().radius * 0.5;
  const t = Math.max(0, a.t - sc.feedLossSec);
  camFrom.copy(a.approach).multiplyScalar(-dist).applyAxisAngle(UP, 0.6 + t * 0.1).addScaledVector(UP, dist * 0.45);
  camAt.copy(a.at).addScaledVector(UP, 0.6);
  const len = camFrom.length();
  const hit = collision.rayStatic(camAt, camFrom.normalize(), len);
  camFrom.multiplyScalar(hit === null ? len : Math.max(2, hit - 0.5)).add(camAt);
  camFrom.y = Math.max(camFrom.y, terrainHeight(camFrom.x, camFrom.z) + 1);
  rig.look(camFrom, camAt);
}

function crash(pad: Gamepad | null): void {
  crashedFor = 0;
  accumulator = 0;
  // Freeze the picture at the impact point rather than mid-interpolation.
  prev.copy(drone.state);
  rumble(pad, 1, 1, 350);
  // A short bang: battery and props going.
  sound.explosion(0.8, 0.55);
}

/**
 * The bomb goes off where the drone is. If it got anyone, cut to the
 * aftermath camera; otherwise it's a crash like any other (but louder).
 */
function detonate(pad: Gamepad | null): void {
  const at = drone.state.pos.clone();
  const approach = drone.state.vel.clone().setY(0);
  if (approach.lengthSq() < 1) approach.set(0, 0, -1).applyQuaternion(drone.state.quat).setY(0);
  if (approach.lengthSq() < 1e-6) approach.set(0, 0, -1);
  approach.normalize();

  const bomb = currentBomb();
  const { result, n } = coop.detonate(at, bombId());
  sound.explosion(bomb.fireball);
  rumble(pad, 1, 1, 700);
  accumulator = 0;
  prev.copy(drone.state);
  drone.disarm();
  // The feed dies either way; the aftermath takes over if the bomb got anything.
  crashedFor = 0;
  if (result) showAftermath(result, at, approach, 0);
  else pendingStrike = { n, at, approach };
}

/** Did a strike get anything at all? */
const hitAnything = (r: StrikeResult) => r.hostiles + r.vips + r.specials.length + r.civilians > 0 || r.vehicles.length > 0 || r.blimp !== '';

/** Cut from the static to the aftermath camera (`t` seconds in), with the report and the radio call. */
function showAftermath(result: StrikeResult, at: Vector3, approach: Vector3, t: number): void {
  if (!hitAnything(result)) return;
  crashedFor = null;
  aftermath = { at, approach, t };
  aftermathUi.show(result, currentBomb().label);
  const said = callout(result);
  if (said) voice.say(said);
  if (result.blimp === 'destroyed') voice.say(BLIMP_CONFIRM, 'us', said !== '');
}

/** Co-op guest: the host has said what your bomb `n` did. Show it, unless you've already respawned. */
function ownStrikeLanded(result: StrikeResult, n: number): void {
  const pending = pendingStrike;
  if (!pending || pending.n !== n) return;
  pendingStrike = null;
  if (crashedFor !== null) showAftermath(result, pending.at, pending.approach, Math.min(crashedFor, sc.feedLossSec));
}

/** Another pilot's bomb went off: hear it (quieter far away) and see what it got on the OSD. */
function otherStrike(result: StrikeResult, at: Vector3, bomb: BombSpec, player: number): void {
  sound.explosion(bomb.fireball, 1 / (1 + at.distanceTo(rig.camera.position) / 60));
  if (result.blimp === 'destroyed') blimpDown();
  else if (hitAnything(result)) osd.flash(`P${player} STRIKE  ${strikeSummary(result)}`, 3);
}

/** e.g. "3 KIA  1 VEH". */
function strikeSummary(r: StrikeResult): string {
  const kia = r.hostiles + r.vips + r.specials.length;
  const parts = [kia ? `${kia} KIA` : '', r.vehicles.length ? `${r.vehicles.length} VEH` : '', r.civilians ? `${r.civilians} CIV` : '', r.blimp === 'hit' ? 'BLIMP HIT' : ''];
  return parts.filter(Boolean).join('  ');
}

/** The blimp is down: say so, wherever the pilot is. */
function blimpDown(): void {
  osd.flash('BLIMP DESTROYED', 4);
  voice.say(BLIMP_CONFIRM, 'us');
}


/** Back to the launch pad, disarmed. Used after a crash and by the reset button. */
function respawn(): void {
  crashedFor = null;
  aftermath = null;
  pendingStrike = null;
  tutorial.respawned();
  aftermathUi.hide();
  crashFx.hide();
  drone.reset(currentSpawn());
  map.race.reset();
  flightTime = 0;
  prev.copy(drone.state);
  accumulator = 0;
  rig.snap();
}

function handleActions(pressed: Record<Action, boolean>, throttle: number): void {
  if (pressed.reset) respawn();
  if (aftermath) {
    if (pressed.arm) respawn(); // B skips the aftermath too
    return;
  }
  if (crashedFor !== null) return;
  if (pressed.arm) {
    if (drone.armed) {
      drone.disarm();
      sound.beep('disarm');
    } else if (drone.tryArm(throttle)) {
      sound.beep('arm');
      if (bombId() !== 'none') {
        osd.flash('BOMB ARMED');
        voice.say('Bomb armed.');
      }
    } else {
      osd.flash('THROTTLE NOT ZERO');
      sound.beep('error');
    }
  }
  if (pressed.camera) rig.toggle();
  if (pressed.angleMode) drone.angleMode = !drone.angleMode;
  if (pressed.tester) tester.toggle();
  if (pressed.menu) menu.open(rootMenu);
}

/** What the radio says after a strike: the multi-kill, a VIP, or plain confirmation. */
function callout(r: StrikeResult): string {
  const parts: string[] = [];
  const multi = multiKillName(r);
  for (const name of r.specials) parts.push(`${name.toLowerCase()} eliminated.`);
  if (multi) parts.push(multi.replace(/ ×\d+$/, '').toLowerCase() + '.');
  if (r.vips) parts.push(r.vips > 1 ? 'High value targets eliminated.' : 'High value target eliminated.');
  if (r.blimp === 'hit') parts.push('Blimp hit. She is losing gas.');
  // A burst blimp gets its own confirmation (BLIMP_CONFIRM), in the American voice.
  if (r.blimp === 'destroyed' && r.hostiles + r.vips + r.civilians === 0 && r.vehicles.length === 1) return parts.join(' ');
  if (!parts.length) {
    if (r.hostiles) parts.push('Target down.');
    else if (r.vehicles.length) parts.push('Vehicle destroyed.');
    else parts.push('Civilian casualties.');
  }
  return parts.join(' ');
}

/** Apply the Graphics quality preset: render resolution and sun shadows. */
function applyGraphics(): void {
  const g = graphicsPreset();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, g.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  map.setShadows(g.shadows, g.shadowMapSize);
}

const DOWN = new Vector3(0, -1, 0);

/** Is the drone resting on something (the ground, a roof, the pad)? */
function grounded(): boolean {
  const d = collision.rayStatic(drone.state.pos, DOWN, 2);
  return d !== null && d < config.models[modelId()].half.y + 0.15;
}

/** Your drone's looks, as sent to other co-op pilots. */
function netLook(): [string, number, number, string] {
  return [modelId(), settings.drone.frameColour, settings.drone.accentColour, bombId()];
}

function currentLook(): DroneLook {
  return { model: currentModel(), frame: paint(settings.drone.frameColour), accent: paint(settings.drone.accentColour), bomb: bombId() };
}

/** Rebuild the drone (world and Hangar models, collision box) for the current Hangar choices. */
function applyLoadout(): void {
  scene.remove(model);
  model = createDroneModel(currentLook());
  scene.add(model);
  hangar.setModel(createDroneModel(currentLook()));
  collision.setDroneSize(config.models[modelId()].half);
}

// Compile every shader now, behind the boot screen, so the first seconds of flight don't stutter.
await loadScreen.step('SHADER WARM-UP');
renderer.compile(scene, rig.camera);
await loadScreen.ready();
last = performance.now();
requestAnimationFrame(frame);
