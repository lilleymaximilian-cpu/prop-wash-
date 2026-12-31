import { CarLamps } from './strike/carLamps';
import { SkidMarks } from './world/skidMarks';
import { Police, type Suspect } from './police/police';
import { POLICE, type Crime } from './police/config';
import { PAD_TOP, RELEASE_SPOT, ROOF_PAD } from './world/structures/policeStation';
import './style.css';
import { setBusLight } from './strike/busModel';
import { AdditiveBlending, Color, SpotLight, CylinderGeometry, DoubleSide, Fog, Group, MathUtils, Matrix4, Mesh, MeshBasicMaterial, PMREMGenerator, Quaternion, Vector2, Vector3, Vector4, type Light, type Object3D } from 'three';
import type { Message } from './net/room';
import { config } from './config';
import { Controls, type Action, type ControlState } from './input/controls';
import { rumble } from './input/rumble';
import { DroneSound } from './audio/droneSound';
import { Voice } from './audio/voice';
import { graphicsPreset, loadBestLap, loadBestRaceLap, saveBestLap, saveBestRaceLap, saveSettings, settings } from './settings';
import { bombId, currentBomb, currentModel, exactPaint, modelId, paint, type BombSpec } from './loadout';
import { Coop } from './net/coop';
import { Drone, DroneState } from './physics/drone';
import { Car, CAR_IDS, carId, type CarId } from './physics/car';
import { KINDS, vehicleModel, type KindId } from './strike/vehicle';
import { CollisionWorld, initCollision } from './physics/collision';
import { resolveCollisions } from './physics/impact';
import { SPECIAL_SIDES, StrikeWorld, specialName, type StrikeResult } from './strike/strikeWorld';
import { AftermathOverlay, multiKillName } from './ui/aftermath';
import { nextPaint, loadScreen } from './ui/loadScreen';
import { ConnectPrompt } from './ui/connectPrompt';
import { ControllerTest } from './ui/controllerTest';
import { CrashFx } from './ui/crashFx';
import { Dossier } from './ui/dossier';
import { Hangar } from './ui/hangar';
import { Menu } from './ui/menu';
import { Osd, type OsdInfo } from './ui/osd';
import { DamageIndicator } from './ui/damageIndicator';
import { KillFeed } from './ui/killFeed';
import { ActionPrompt } from './ui/actionPrompt';
import { Walker } from './strike/walker';
import { FOV, Gun } from './strike/gun';
import { VIEW_FOV, ViewModelPass } from './strike/viewModel';
import { HitBox } from './strike/hitbox';
import { setGunEnvironment, setSleeves } from './strike/rifle';
import { everydayTail, loadEverydayCars } from './strike/everydayCars';
import { ARMY, armyLamps, armyReady, loadArmy, setArmyLight, turnRadars } from './strike/army';
import { isPoliceCar, loadPoliceCars, policeCarTail, setPoliceCarLight } from './strike/policeCars';
import { loadTownCar, setTownCarLight } from './strike/townCar';
import { loadCops } from './police/bodies';
import { loadOperatorModel, setOperatorLight } from './strike/operatorModel';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LASERS, RETICLES, TORCHES, WEAPON_IDS, loadoutFor, loadoutKey, myLoadout, selectGun, type Loadout } from './strike/loadout';
import { WeaponBar } from './ui/weaponBar';
import { BodyKatana, SWINGS, ViewKatana } from './strike/katana';
import { type Blip, Minimap } from './ui/minimap';
import { Mist } from './zombies/mist';
import { Rifts } from './zombies/rifts';
import { BigMap, type BigMapMark } from './ui/bigMap';
import { ECONOMY, VICTORY } from './zombies/config';
import { ZOMBIE_TYPES } from './zombies/types';
import { Horde, type ZPlayer } from './zombies/horde';
import { Wildlife } from './world/wildlife';
import { GunFx } from './strike/gunFx';
import { Crosshair, LockBox, ScopeView } from './ui/crosshair';
import { Missiles, type MissileTarget } from './strike/missile';
import { flashLight } from './strike/flashLight';
import { showRifle } from './strike/rifle';
import { packShot, type Ragdoll, type Shot } from './strike/ragdoll';
import { type PerfCut, PerfMonitor, type PerfScene } from './dev/perf';
import { RagdollTest } from './dev/ragdollTest';
import { carSeats, seatLabel } from './physics/carSeats';
import { TRICK_LABEL, traits, type Arms } from './physics/traits';
import { Rope, SmokeScreens, setSmoke } from './strike/gadgets';
import type { RemoteCar } from './net/remoteCar';
import { pauseMenu, titleMenu, type PauseMenuHooks } from './ui/pauseMenu';
import { Tutorial } from './ui/tutorial';
import { CameraRig } from './world/camera';
import { createDroneModel, type DroneLook } from './world/droneModel';
import { createRenderer } from './world/renderer';
import { blankCanvas } from './world/topDown';
import { buildMap } from './world/map';
import { lightBank, setBankQuality } from './world/structures/bankSkin';
import { BANK, POLICE_STATION, BANJOS_HOUSE, BASE, DOWNTOWN, HELI_PARK, LIFTER_PARK, PARADE, ROADS, SPOONS, WAREHOUSE } from './world/layout';
import { roadCurve } from './world/roadCurve';
import { SPOONS_UP } from './world/structures/spoons';
import { PUB_AT } from './world/structures/pub';
import { CABIN, StolenHeli, type HeliInput, type HeliSync } from './strike/stolenHeli';
import { PITCH_MAX as DOOR_PITCH_MAX, PITCH_MIN as DOOR_PITCH_MIN, YAW_LIMIT as DOOR_YAW_LIMIT } from './strike/doorGun';
import { Canopy } from './strike/parachute';
import { EDGE, terrainHeight } from './world/terrain';
import { bloom } from './world/bloom';
import { NightVision } from './world/nightVision';
import { AutoResolution } from './world/autoResolution';
import { music } from './audio/music';
import { RaceForSlips } from './modes/raceForSlips';
import { SniperBattle } from './modes/sniperBattle';
import { WarehouseSolo } from './modes/warehouseSolo';
import { HIP, P } from './strike/humanoid';
import { onTarmac } from './world/roads';
import { bankPoint } from './world/structures/bank';
import { BankNav } from './heist/bankNav';
import { Heist } from './heist/heist';
import { HEIST } from './heist/config';
import { BagView } from './heist/bagView';
import { BankShow } from './heist/show';
import { HeistHud, showHeistResults } from './ui/heistHud';
import { showDuelResult, showWarehouseResults } from './ui/warehouseResults';
import { RifleDuel } from './modes/rifleDuel';
import type { Difficulty } from './modes/rifleConfig';
import { RIFLE, rifleDamage } from './modes/rifleConfig';
import { inRifleArena, rifleFloorY, showRifleArenaLights } from './world/structures/rifleArena';

const app = document.getElementById('app');
if (!app) throw new Error('#app element missing');

loadScreen.begin(5);
await loadScreen.step('PHYSICS CORE');
await initCollision();
const collision = new CollisionWorld();
const { renderer, scene } = createRenderer(app);
bloom.use(renderer);
bloom.on = settings.graphics.bloom;
await loadScreen.step('TERRAIN AND STRUCTURES');
const map = buildMap(scene, renderer, collision);
// The mini map's picture of the whole map from above, taken before anyone is out on it.
const topView = map.topDown();
/** Every car's lit lamps, in one go (strike/carLamps.ts). */
const carLamps = new CarLamps(scene);
/** Traffic slowing down shows its brakes: how fast each was going, and how brightly its brakes are lit. */
const lampWas = new WeakMap<object, { v: number; lit: number }>();
const lampVel = new Vector3();
/** The kinds whose tail lamps' own lenses light up. */
function lightTail(kind: string, group: Object3D, level: number, lights: boolean): void {
  if (armyReady(kind)) return armyLamps(group, lights ? 1 : 0, level);
  if (isPoliceCar(kind)) policeCarTail(group, level);
  else if (kind === 'car' || kind === 'van') everydayTail(group, level);
}
function showCarLamps(dt: number): void {
  const night = settings.graphics.night || zombieNight;
  carLamps.begin(camAt);
  for (const v of strike.vehicles) {
    if (v.destroyed || v.taken || !v.group.visible) continue;
    const speed = v.velocity(lampVel).length();
    let was = lampWas.get(v);
    if (!was) lampWas.set(v, (was = { v: speed, lit: 0 }));
    const manned = v.crew.length > 0 || v.service || v.locked;
    const slowing = dt > 0 && manned && (was.v - speed > 1.2 * dt || (speed < 0.3 && was.lit > 0.5));
    was.lit = slowing ? Math.min(1, was.lit + dt * 14) : Math.max(0, was.lit - dt * 5);
    was.v = speed;
    carLamps.car(v.kindId, v.group.position, v.group.quaternion, night && manned, was.lit, false);
    lightTail(v.kindId, v.group, Math.max(night && manned ? 0.35 : 0, was.lit), night && manned);
  }
  if (!race.active) {
    const l = car.lampState;
    if (car.present) carLamps.car(car.kind, car.pos, car.group.quaternion, l.lights, l.brake, driving && l.reverse);
    if (car.present) lightTail(car.kind, car.group, Math.max(l.lights ? 0.35 : 0, l.brake), l.lights);
    coop.eachCar((c) => {
      if (!c.present) return;
      carLamps.car(c.kind, c.pos, c.quat, (c.lamps & 4) > 0, c.lamps & 1, (c.lamps & 2) > 0);
      lightTail(c.kind, c.group, Math.max((c.lamps & 4) > 0 ? 0.35 : 0, c.lamps & 1), (c.lamps & 4) > 0);
    });
  }
  carLamps.end();
}

/** Rubber left on the town's roads (the race has its own). */
const skidMarks = new SkidMarks(scene, 1200);
map.setNight(settings.graphics.night);
/** If the map picture came out empty (some browsers can't take it before the game is running), try again a few times. */
let mapRetries = blankCanvas(topView) ? 3 : 0;
let mapRetryIn = 60;
const gunEnv = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
await Promise.all([
  loadArmy(ARMY),
  lightBank(map.bankSkins), loadTownCar(), loadEverydayCars(), loadPoliceCars(), loadOperatorModel('operator'), loadCops(), ...(settings.look === 'arctic' || settings.look === 'recon' ? [loadOperatorModel(settings.look)] : [])]);
/** The guns' (and supercar's) reflections, dimmed at night. */
function gunLight(): void {
  setGunEnvironment(gunEnv, settings.graphics.night ? 0.12 : 1);
  setBusLight(gunEnv, settings.graphics.night);
  setTownCarLight(gunEnv, settings.graphics.night);
  setPoliceCarLight(gunEnv, settings.graphics.night);
  setArmyLight(gunEnv, settings.graphics.night);
  setOperatorLight(gunEnv, settings.graphics.night ? 0.12 : 1);
}
gunLight();
const nightVision = new NightVision();
const autoRes = new AutoResolution();
const rig = new CameraRig();

const controls = new Controls();
const osd = new Osd(app);
const dmgUi = new DamageIndicator();
const weaponBar = new WeaponBar(app);
const minimap = new Minimap(app, topView);
const bigMap = new BigMap(app, topView);
/** The menu or the full map is up: the game takes no input (and, solo, pauses). */
const uiOpen = (): boolean => menu.isOpen || bigMap.isOpen;
// The waypoint's beam of light in the world.
const beacon = new Mesh(
  new CylinderGeometry(1.4, 1.4, 160, 12, 1, true),
  new MeshBasicMaterial({ color: 0xff4fd8, transparent: true, opacity: 0.32, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
);
beacon.visible = false;
beacon.frustumCulled = false;
// When the soundtrack moves on to a new track, say which (only while it's audible in flight).
music.onTrack = (name) => {
  if (music.audible) osd.flash(`♪ ${name.toUpperCase()}`);
};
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
/** Dogs and pigeons about town (made below, once the world is up; gunfire and blasts scare the birds). */
let wildlife: Wildlife | undefined;
const strike = new StrikeWorld(scene, collision, {
  // Secondary explosions (vehicles cooking off) are quieter the further they are from the camera.
  boom: (at, size) => {
    wildlife?.scare(at, true);
    sound.explosion(size, 1 / (1 + at.distanceTo(rig.camera.position) / 40));
  },
  shot: (at) => {
    wildlife?.scare(at);
    sound.gunshot(at.distanceTo(rig.camera.position));
  },
  whimper: (at) => sound.whimper(at.distanceTo(rig.camera.position)),
  oi: (at) => sound.oi(at.distanceTo(rig.camera.position)),
  // The holed blimp came down on its own: tell the pilot, wherever they are.
  blimpDown: () => {
    blimpDown();
    coop.blimpDown();
  },
});
strike.onPlayerShot = (damage, from) => {
  if (!horde.active) shotBySoldier(damage, from);
};
strike.onStabbed = (from) => stabbedByCharva(from);

const coop = new Coop({
  strike,
  scene,
  strikeLanded: (result, at, bomb, player, mine, n) => {
    if (bomb !== config.bombs.rounds) blastScenery(at, bomb, mine);
    const weapon = bomb === config.bombs.rounds || bomb === config.bombs.missile || bomb === config.bombs.pump;
    if (mine && weapon) weaponStrike(result, bomb === config.bombs.missile, bomb === config.bombs.pump ? 'Petrol pump' : undefined);
    else if (mine) ownStrikeLanded(result, n);
    else otherStrike(result, at, bomb, player);
  },
  blimpDown: () => blimpDown(),
  notice: (text) => osd.flash(text, 2.5),
  localCar: (out: Matrix4) => {
    if (!(driving || walking || riding) || racing()) return null;
    car.frame(out);
    return { kind: car.kind, body: car.bodyShown };
  },
  game: (msg, from) => (msg.t === 'cx-take' ? carTaken(msg, from) : msg.t.startsWith('hx-') ? heliFromRoom(msg, from) : msg.t.startsWith('wl-') ? lampFromRoom(msg) : msg.t.startsWith('sb-') ? sniper.fromRoom(msg, from) : msg.t.startsWith('rv-') ? duel.fromRoom(msg, from) : msg.t.startsWith('zb-') ? horde.fromRoom(msg, from) : msg.t.startsWith('po-') ? police.fromRoom(msg, from) : msg.t.startsWith('bk-') ? heist.fromRoom(msg, from) : msg.t.startsWith('mv-') ? trickFromRoom(msg, from) : msg.t.startsWith('rl-') ? race.fromRoom(msg, from) : undefined),
  world: collision.world,
  collision,
  punched: (result, player, mine, shot) => {
    if (mine) punchLanded(result, shot);
    else if (hitAnything(result)) {
      osd.flash(`P${player} ${shot ? 'KILL' : 'KNOCKOUT'}  ${strikeSummary(result)}`, 2.5);
      killFeed.push(`P${player}`, strikeSummary(result), shot ? '' : 'KNOCKOUT');
    }
  },
  rammed: (result, player, mine) => {
    if (mine) roadkill(result);
    else if (hitAnything(result)) osd.flash(`P${player} RAN DOWN  ${strikeSummary(result)}`, 2.5);
  },
  knockedOut: (by, from) => !heist.mates(by) && walkerKilled(`KNOCKED OUT BY P${by}`, from, 6, by),
  shot: (by, damage, from, head, vehicle, hit) => shotByPlayer(by, damage, from, head, vehicle, hit),
  droneShot: (by) => droneShotDown(by),
  bumped: (by, dv, spin, at, speed) => carBumped(by, dv, spin, at, speed),
  gunfire: (a, b, _player, suppressed, heavy) => {
    gunFx.shot(a, b, suppressed ? 0.15 : 1, !suppressed);
    sound.rifleShot(a.distanceTo(rig.camera.position), suppressed, heavy);
  },
});

/** The car you can drive (Hangar → Car), and whether you're in it rather than flying. */
// The tank and the bus are only ever borrowed: a reload never starts you in one.
if (borrowed() && settings.car.model !== 'bus' && !isPoliceCar(settings.car.model)) settings.car.colour = 6; // not the army's green
if (borrowed()) settings.car.model = 'supercar';
const car = new Car(scene, collision);
/** The helicopters anyone can climb into and fly (strike/stolenHeli.ts): the army's at the base, and the police one on the roof of the station. */
const heliFx = {
  blast: (at: Vector3, size: number) => strike.wreckBlast(at, size),
  burn: (at: Vector3, size: number) => strike.burn(at, size),
};
const helis = [
  new StolenHeli(scene, collision, new Vector3(HELI_PARK.x, terrainHeight(BASE.x, BASE.z) + HELI_PARK.raised, HELI_PARK.z), (-HELI_PARK.headingDeg * Math.PI) / 180, heliFx),
  new StolenHeli(scene, collision, new Vector3(ROOF_PAD.x, terrainHeight(POLICE_STATION.x, POLICE_STATION.z) + PAD_TOP + 0.01, ROOF_PAD.z), (-ROOF_PAD.headingDeg * Math.PI) / 180, heliFx, 'police'),
  new StolenHeli(scene, collision, new Vector3(LIFTER_PARK.x, terrainHeight(LIFTER_PARK.x, LIFTER_PARK.z) + 0.02, LIFTER_PARK.z), (-LIFTER_PARK.headingDeg * Math.PI) / 180, heliFx, 'lifter'),
] as const;
/** The one you're in, or the nearest. */
let heli: StolenHeli = helis[0];
/** Flying the helicopter. */
let flying = false;
/** On the helicopter's door gun, while another player flies it (co-op). */
let gunner = false;
/** Or in the back of the big one: which seat (-1: on the gun). */
let cabinSeat = -1;
/** The gunner's aim, relative to straight out of the right-hand door (rad): round (+ towards the nose) and up. */
let gunYaw = 0.1;
let gunPitch = -0.2;
/** The door gun firing this frame. */
let doorFiring = false;
let doorSendFor = 0;
/** Its weapons: a chin chain gun and two pods of unguided rockets, reloaded on the move. */
const CHAIN_RATE = 10;
const HELI_RANGE = 500;
const CHAIN_PLAYER_DAMAGE = 60;
const CHAIN_VEHICLE_POWER = 5;
const ROCKETS = 16;
const ROCKET_GAP = 0.75;
const ROCKET_RELOAD = 15;
/** The pilot's weapons are off (Y / C turns them on): no crosshair, the view stays level, RB and LB do nothing. */
let heliArmed = false;
let chainFor = 0;
let rocketFor = 0;
let rocketsLeft = ROCKETS;
let rocketReload = 0;
let rocketSide = 1;
/** Your parachute, when you've bailed out (strike/parachute.ts). */
const canopy = new Canopy();
scene.add(canopy.group);
let canopyOpen = 0;
/** How close (m) to its cockpit you have to be to climb in. */
const HELI_REACH = 3;
const heliCam = new Vector3();
const heliEye = new Vector3();
const heliAt = new Vector3();
const heliFwd = new Vector3();
let heliCamReady = false;
let heliLook = 0;
// What the car can shove when it hits it (road traffic, other players' cars), and how fast those are going.
car.massOf = (handle) => {
  const i = strike.vehicleByHandle(handle);
  if (i >= 0) return strike.vehicleMass(i);
  const player = coop.active ? coop.carByHandle(handle) : 0;
  return player ? coop.carMass(player) : Infinity;
};
car.velocityOf = (handle, out) => {
  const i = strike.vehicleByHandle(handle);
  if (i >= 0) {
    strike.vehicleVelocity(i, out);
    return true;
  }
  const player = coop.active ? coop.carByHandle(handle) : 0;
  if (!player) return false;
  coop.carVelocity(player, out);
  return true;
};
/**
 * The street lamps: a car hitting one at more than walking pace knocks it
 * flat and drives on through, a little slower (see Car.breakable); everyone
 * in the room sees it go over.
 */
const POLE_PAINT = new Color(0x4c5054);
const lampNormal = new Vector3();
const lampUp = new Vector3(0, 1, 0);
function knockLamp(handle: number, speed: number, dx: number, dz: number, at: Vector3): boolean {
  // A shop window: straight through it.
  const pane = map.shopGlass.byCollider(handle);
  if (pane >= 0) return smashGlass(pane, true);
  // A bin: sent flying.
  const bin = map.bins.byCollider(handle);
  if (bin >= 0) return knockBin(bin, dx, dz, speed, true);
  // A petrol pump: over it goes, and up a moment later. Keep driving.
  const pump = map.pumps.byCollider(handle);
  if (pump >= 0) return speed > 4 && lightPump(pump, 1.5, true, dx, dz);
  const i = map.lampPosts.byCollider(handle);
  if (i < 0 || !map.lampPosts.knock(i, dx, dz, speed)) return false;
  coop.sendGame({ t: 'wl-lamp', i, x: Math.round(dx * 100) / 100, z: Math.round(dz * 100) / 100, s: Math.round(speed * 10) / 10 });
  lampNormal.set(-dx, 0, -dz).normalize();
  strike.carCrash(at, lampNormal, speed * 0.5, map.lampPosts.isSign(i) ? signPaint.set(map.lampPosts.paint(i)) : POLE_PAINT);
  sound.poleClang(Math.min(1, 0.35 + speed / 20) / (1 + at.distanceTo(rig.camera.position) / 40));
  return true;
}
car.breakable = knockLamp;
/** A lamp's or crossing light's glass shattering, and its light going out. `tell`: let the others in the room know. */
const signPaint = new Color();
function smashGlobe(i: number, tell: boolean): boolean {
  if (!map.lampPosts.smashGlobe(i)) return false;
  const at = map.lampPosts.head(i);
  strike.carCrash(at, lampUp, 5, signPaint.set(map.lampPosts.paint(i)));
  sound.glassSmash(0.45 / (1 + at.distanceTo(rig.camera.position) / 30));
  if (tell) coop.sendGame({ t: 'wl-lamp', i, g: 1 });
  return true;
}
/** A round from `from` to `end` that goes through a lamp's glass smashes it and stops there (`end` is moved). */
function shootLamp(from: Vector3, dir: Vector3, end: Vector3): boolean {
  const lamp = map.lampPosts.glassAlong(from, dir, from.distanceTo(end) + 0.2);
  if (!lamp) return false;
  end.copy(from).addScaledVector(dir, lamp.dist);
  return smashGlobe(lamp.i, true);
}
/** A round (or blade) of `power` going along `dir` into a road sign or crossing light: it rings, and with enough of them it goes over. */
function shootSign(handle: number, power: number, dir: Vector3, at: Vector3): boolean {
  const i = map.lampPosts.byCollider(handle);
  const did = i < 0 ? null : map.lampPosts.shot(i, handle, power);
  if (did === 'globe') return smashGlobe(i, true);
  if (did === 'down') return knockLamp(handle, 3, dir.x, dir.z, at);
  if (did === 'dent') sound.poleClang(0.45 / (1 + at.distanceTo(rig.camera.position) / 25));
  return did !== null;
}
/** A round from `from` to `end` that only just missed a pole counts as hitting it. */
const poleAt = new Vector3();
function grazePole(power: number, from: Vector3, dir: Vector3, end: Vector3): void {
  const i = map.lampPosts.poleAlong(from, dir, from.distanceTo(end));
  if (i < 0) return;
  map.lampPosts.base(i, poleAt).setY(from.y);
  poleAt.y += dir.y * from.distanceTo(poleAt);
  shootSign(map.lampPosts.pole(i), power, dir, poleAt);
  strike.sparksAt(poleAt);
}
/**
 * A shop window shattering: shards spray out, glass crashes, and the hole is
 * open to walk or drive through. `tell`: let the others in the room know
 * (blasts happen for everyone anyway).
 */
const GLASS_SHARDS = new Color(0xcfe6f2);
const glassUp = new Vector3(0, 1, 0);
function smashGlass(i: number, tell: boolean): boolean {
  if (!map.shopGlass.smash(i)) return false;
  const at = map.shopGlass.centre(i);
  strike.carCrash(at, glassUp, 9, GLASS_SHARDS);
  sound.glassSmash(1 / (1 + at.distanceTo(rig.camera.position) / 30));
  heist.broke(at);
  if (tell) coop.sendGame({ t: 'wl-glass', i });
  return true;
}
/**
 * A bin knocked flying (by a car, a round or a blast): rubbish bursts out
 * and it clatters. `tell`: let the others in the room know.
 */
const BIN_RUBBISH = new Color(0x8a8578);
const binAt = new Vector3();
function binDebris(i: number, level: number): void {
  map.bins.centre(i, binAt);
  strike.carCrash(binAt, glassUp, 4, BIN_RUBBISH);
  sound.impact(level / (1 + binAt.distanceTo(rig.camera.position) / 25));
}
function knockBin(i: number, dx: number, dz: number, speed: number, tell: boolean): boolean {
  if (!map.bins.knock(i, dx, dz, speed)) return false;
  binDebris(i, Math.min(1, 0.4 + speed / 20));
  if (tell) coop.sendGame({ t: 'wl-bin', i, x: Math.round(dx * 100) / 100, z: Math.round(dz * 100) / 100, s: Math.round(speed * 10) / 10 });
  return true;
}
/** A bomb, missile or pump going off throws over the lamps and bins round it, breaks windows and sets off petrol pumps. */
function blastScenery(at: Vector3, bomb: BombSpec, mine: boolean): void {
  map.lampPosts.blast(at, Math.max(5, bomb.fireball * 1.8));
  for (const i of map.bins.blast(at, Math.max(6, bomb.fireball * 2.2))) binDebris(i, 0.8);
  for (const i of map.shopGlass.near(at, Math.max(6, bomb.fireball * 2.5))) smashGlass(i, false);
  // Whoever set it off says which pumps caught (see lightPump), so the whole room agrees.
  if (mine) for (const i of map.pumps.near(at, Math.max(4, bomb.radius * 0.8))) lightPump(i, 0.3 + Math.random() * 0.8, true);
}
/** Flames on each pump that's caught, and the fires left burning once they've gone up (one to an island). */
const pumpFlames = new Map<number, ReturnType<StrikeWorld['burn']>>();
const forecourt = new Map<number, { fire: ReturnType<StrikeWorld['burn']>; left: number }>();
const pumpAt = new Vector3();
/** Petrol pump `i` catches light: people run, and it goes up in `fuse` s. `mine`: you did it, so your game works out what it gets. */
function lightPump(i: number, fuse: number, mine: boolean, dx = 0, dz = 0): boolean {
  if (!map.pumps.light(i, fuse, mine, dx, dz)) return false;
  map.pumps.centre(i, pumpAt);
  if (fuse > 1) pumpFlames.set(i, strike.burn(pumpAt.clone(), 0.7));
  strike.scatter(pumpAt, 32);
  const d = pumpAt.distanceTo(rig.camera.position);
  sound.impact(1 / (1 + d / 25));
  if (fuse > 1 && d < 18) osd.flash("PUMP'S ON FIRE - GET BACK!", 1.4);
  if (mine) coop.sendGame({ t: 'wl-pump', i, b: 0, x: Math.round(dx * 100) / 100, z: Math.round(dz * 100) / 100, s: fuse > 1 ? 1 : 0 });
  return true;
}
/** What's left once pump `i` has gone up. */
function pumpGone(i: number): boolean {
  if (!map.pumps.blow(i)) return false;
  pumpFlames.get(i)?.stop();
  pumpFlames.delete(i);
  const isle = i >> 1;
  const was = forecourt.get(isle);
  if (was) was.left = 35;
  else forecourt.set(isle, { fire: strike.burn(map.pumps.centre(i).setY(map.pumps.centre(i).y - 0.7), 1.5), left: 35 });
  return true;
}
map.pumps.onBlow = (i, mine) => {
  if (!pumpGone(i) || !mine) return;
  coop.sendGame({ t: 'wl-pump', i, b: 1 });
  weaponBlast(map.pumps.centre(i), 'pump', 'CAUGHT IN THE EXPLOSION');
};
function updatePumpFires(dt: number): void {
  for (const [isle, f] of forecourt) if ((f.left -= dt) <= 0) {
    f.fire.stop();
    forecourt.delete(isle);
  }
}
/** A round into something: true if it was a petrol pump (which may now be on fire). */
function shootPump(handle: number, power: number): boolean {
  const i = map.pumps.byCollider(handle);
  if (i < 0) return false;
  if (map.pumps.hurt(i, power)) lightPump(i, 1.3, true);
  return true;
}
/** Your missile, shell or petrol pump goes off at `at`: everything it does to people, vehicles, the scenery and you. */
function weaponBlast(at: Vector3, id: 'missile' | 'rocket' | 'pump', killed: string): void {
  const bomb = config.bombs[id];
  sound.explosion(bomb.fireball, 1 / (1 + at.distanceTo(rig.camera.position) / 40));
  const { result } = coop.detonate(at, id);
  lastHit = { dist: walker.pilot.chest(footFist).distanceTo(at), head: false, t: performance.now() };
  if (result) {
    weaponStrike(result, id !== 'pump', id === 'pump' ? 'Petrol pump' : undefined);
    blastScenery(at, bomb, true);
  }
  if (walking && walkerDeadFor === null && !tumble && strike.blastKills(at, bomb, walker.pilot.chest(footFist))) {
    walkerKilled(killed, at, config.strike.throwSpeed);
  }
  vehicleBlast(at, bomb, killed);
  horde.blast(at, bomb.radius, coop.me || 1);
  police.blast(at, bomb.radius, coop.me || 1);
}

/**
 * A door, a gate or the garage at Banjo's opening or shutting. `tell`: let the
 * others in the room know.
 */
map.doors.onMove = (at, open, big) => {
  const level = 1 / (1 + at.distanceTo(rig.camera.position) / 8);
  if (level > 0.08) sound.door(level, open, big);
};
function moveDoor(i: number, open: boolean, tell: boolean): void {
  if (!map.doors.set(i, open)) return;
  doorsHeld = 3;
  if (tell) coop.sendGame({ t: 'wl-door', i, o: open ? 1 : 0 });
}
/** Seconds until the host next tells the room how every door stands (so anyone who's just joined has them right). */
let doorsTell = 0;
/** ...and seconds for which what's just been moved here counts over what the host last said. */
let doorsHeld = 0;
const doorEye = new Vector3();
/** The door within reach this frame, or −1. */
let door = -1;
const doorBodies = [{ at: new Vector3(), r: 0 }, { at: new Vector3(), r: 1.9 }];
/** The door you'd open by pressing the button now, or −1. */
function doorNear(): number {
  if (!walking || walkerDeadFor !== null || tumble) return -1;
  return map.doors.near(walker.pilot.chest(doorEye), walker.yaw);
}
/** 'OPEN THE FRONT DOOR', or '' if there's no door to hand. */
function doorHint(i: number): string {
  if (i >= 0 && map.doors.isLocked(i)) return `THE ${map.doors.name(i)} IS LOCKED`;
  return i < 0 ? '' : `D-PAD ↑ / F: ${map.doors.isOpen(i) ? 'CLOSE' : 'OPEN'} THE ${map.doors.name(i)}`;
}
/** Is the door the thing the button means, rather than a vehicle also in reach? You have to be right at it. */
const doorFirst = (i: number) => i >= 0 && !map.doors.forCars(i) && map.doors.gap(i, doorEye) < 1.1;
function updateDoors(dt: number): void {
  walker.pilot.chest(doorBodies[0]!.at);
  doorBodies[0]!.r = walking ? 0.35 : -9;
  doorBodies[1]!.at.copy(car.pos);
  map.doors.update(dt, rig.camera.position, doorBodies);
  door = doorNear();
  // Banjo's gates and garage open themselves for a car.
  if (driving && dt > 0) for (const i of map.doors.forCar(car.pos)) moveDoor(i, true, true);
  // The dead shove any shut door open.
  if (horde.active && (!coop.active || coop.isHost)) for (let i = 0; i < map.doors.count; i++) {
    if (map.doors.isOpen(i)) continue;
    const c = map.doors.centre(i);
    for (const z of horde.zombies.values()) if (Math.abs(z.pos.y + 1 - c.y) < 1.6 && z.pos.distanceToSquared(c) < 25 && map.doors.gap(i, z.pos) < 0.9) {
      moveDoor(i, true, true);
      break;
    }
  }
  doorsHeld = Math.max(0, doorsHeld - dt);
  if (coop.active && coop.isHost && (doorsTell -= dt) <= 0) {
    doorsTell = 3;
    coop.sendGame({ t: 'wl-doors', m: map.doors.mask });
  }
}
/** Another player's car knocked a lamp over (or smashed a shop window, or sent a bin flying). */
function lampFromRoom(msg: Message): void {
  const i = Number(msg.i);
  if (msg.t === 'wl-door') {
    if (Number.isInteger(i)) moveDoor(i, msg.o === 1, false);
    return;
  }
  if (msg.t === 'wl-doors') {
    if (Number.isInteger(msg.m) && doorsHeld <= 0) map.doors.setMask(Number(msg.m));
    return;
  }
  if (msg.t === 'wl-bin') {
    if (Number.isInteger(i)) knockBin(i, Number(msg.x) || 0, Number(msg.z) || 0, Math.min(30, Math.max(0, Number(msg.s) || 0)), false);
    return;
  }
  if (msg.t === 'wl-pump') {
    if (!Number.isInteger(i) || i < 0 || i >= map.pumps.count) return;
    if (msg.b === 1) pumpGone(i);
    else lightPump(i, msg.s === 1 ? 1.3 : 0.5, false, Number(msg.x) || 0, Number(msg.z) || 0);
    return;
  }
  if (msg.t === 'wl-glass') {
    if (Number.isInteger(i)) smashGlass(i, false);
    return;
  }
  if (msg.t !== 'wl-lamp' || !Number.isInteger(i)) return;
  if (msg.g === 1) {
    smashGlobe(i, false);
    return;
  }
  const speed = Math.min(40, Math.max(0, Number(msg.s) || 0));
  if (!map.lampPosts.knock(i, Number(msg.x) || 0, Number(msg.z) || 0, speed)) return;
  map.lampPosts.head(i, lampNormal);
  sound.poleClang(Math.min(1, 0.35 + speed / 20) / (1 + lampNormal.distanceTo(rig.camera.position) / 40));
}
// Where a falling lamp comes down: a clang and a puff off the ground.
map.lampPosts.onLanded = (head) => {
  strike.bulletHit(head, lampUp);
  sound.poleClang(0.8 / (1 + head.distanceTo(rig.camera.position) / 40), true);
};
let driving = false;
/**
 * The black off-roader, parked down the side of Banjo's drive, nose-out to
 * the street. Get in it (D-pad ↑ / F, close by) and it becomes your car (Hangar →
 * Car switches to it); it's back at the house whenever your car is another.
 */
const OFFROADER_SPOT = (() => {
  const a = (-BANJOS_HOUSE.headingDeg * Math.PI) / 180;
  const lx = -12.6;
  const lz = -9.2;
  return { x: BANJOS_HOUSE.x + lx * Math.cos(a) + lz * Math.sin(a), z: BANJOS_HOUSE.z - lx * Math.sin(a) + lz * Math.cos(a), headingDeg: BANJOS_HOUSE.headingDeg };
})();
const offroader = new Car(scene, collision);
offroader.breakable = knockLamp;
offroader.setLook('offroader');
offroader.setHeadlights(false, false);
offroader.setPresent(false);
// Parked on the first frame, once the map's ground is there to stand on.
let offroaderParked = false;
/** Keep the parked off-roader at the house only while your car is another kind. */
function showOffroader(): void {
  const want = carId() !== 'offroader';
  if (want === offroaderParked) return;
  offroaderParked = want;
  if (want) offroader.park(OFFROADER_SPOT.x, OFFROADER_SPOT.z, OFFROADER_SPOT.headingDeg);
  offroader.setPresent(want);
}
/**
 * Riding in another player's car in co-op: whose it is (player number) and
 * which seat (0 is the driver's, so never yours). Not driving, not on foot.
 */
let riding: { car: number; seat: number } | null = null;
const rideFrame = new Matrix4();
const rideEye = new Vector3();
/** Your own pilot is being drawn sat in a car (at the wheel of yours, or riding in someone else's). */
let pilotSeated = false;
/** Hangar preview: showing the car (true) or the drone. */
let hangarShows = 'drone';
/** Driving camera: where it is (it trails the car), and scratch vectors. */
const carCam = new Vector3();
let carCamReady = false;
/** Camera while driving: behind the car, or from the driver's seat. Y switches. */
let carView: 'chase' | 'bonnet' = 'chase';
const carAim = new Vector3();
/** Right-stick look while driving: how far the camera is swung round (rad) and up/down. */
let lookYaw = 0;
let lookPitch = 0;
/** Right stick clicked in while driving: looking straight back. */
let lookingBack = false;
const carCentre = new Vector3();
const carFrom = new Vector3();
const carAt = new Vector3();

/**
 * You on foot, out of the car: a fighter pilot walking the streets (see
 * strike/walker.ts). While dead, `walkerDeadFor` counts up to the respawn.
 */
const walker = new Walker(collision);
// Stood in the back of the transport, the camera stays in there with you.
walker.within = (from, dir, max) => {
  for (const h of helis) {
    const d = h.cabinWall(from, dir, max);
    if (d !== null) return d;
  }
  return null;
};
/** Hangar → Player appearance: the soldier, or the mad scientist once unlocked. */
/** Whether the zombie run has forced night on. */
let zombieNight = false;
/** The graphics quality the bloom was last timed at. */
let bloomFor = '';
const applyLook = () => {
  walker.pilot.setLook(settings.look === 'scientist' && settings.unlocked.scientist ? 'scientist' : settings.look === 'arctic' || settings.look === 'recon' ? settings.look : 'soldier');
  setSleeves(walker.pilot.outfit);
};
applyLook();
let walking = false;
const spectateList: { player: number; at: Vector3; onFoot: boolean }[] = [];
const spectateCam = new Vector3();
let walkerDeadFor: number | null = null;
/** When each person or bike (p3, b12) was last hit by your car (ms), so a hit counts once. */
const rammedAt = new Map<string, number>();
/** Where you were killed from, and by whom, for the others (sent once by coop.update). */
let walkerDied: Vector3 | null = null;
/** How you were killed (ragdoll.packShot), sent with your death. */
let walkerDiedShot: number[] | null = null;
/**
 * Thrown out of a moving car: your body tumbling as a ragdoll (no control, not
 * a target) until it comes to rest and you get up. `tumbleVel` is what it was
 * thrown at, for the others to see the same tumble.
 */
let tumble: Ragdoll | null = null;
let tumbleFor = 0;
const tumbleVel = new Vector3();
const tumbleCam = new Vector3();
/** Getting out faster than this (m/s) stumbles you; faster than TUMBLE_SPEED throws you down. */
const STUMBLE_SPEED = 3;
const TUMBLE_SPEED = 7;
/** The paused game has been drawn once since the menu opened (see frame()). */
let duelFrozen = false; // Rifle 1v1 countdown: feet frozen
let frozenDrawn = false;
let frozenMenu = -1;
window.addEventListener('resize', () => {
  frozenDrawn = false;
});
let walkerKiller = 0;
/** Your last death was a round through the head (the others see you crumple). */
let walkerHeadshot = false;
/**
 * Health on foot (0–100). Bombs and punches kill outright; another player's
 * car knocks you flying and takes off more the faster it was going. It
 * comes back slowly once you've gone a few seconds without being hurt.
 */
let walkerHp = 100;
let walkerSafeFor = 0;
/** After a car hits you, a moment before it can hit you again (it's still touching you). */
let carHitWait = 0;
const carQuat = new Quaternion();
/** Timer that takes a special target's knockout card down again. */
let knockoutCard = 0;
const WALKER_RESPAWN_SEC = 4;
/** How far a punch reaches from the fist (m). */
const PUNCH_REACH = 1.2;
const footEye = new Vector3();
const footAt = new Vector3();
const footFist = new Vector3();
const footDir = new Vector3();

/**
 * The pilot's AR-15 (strike/gun.ts): fired on full auto with RT / left mouse,
 * aimed down the holographic sight with LT / right mouse. Rounds are
 * hit-scan from the middle of the screen: they kill anyone on foot outright
 * (special targets included), take a third of another player's health (all
 * of it in the head), bring other players' drones down, and kick up grit off
 * everything else.
 */
scene.add(rig.camera);
// Hidden things (the arenas, spent effects, whole buildings' insides) needn't have their places worked out every
// frame: they are again, before being drawn, the moment they show. Those that something reads while hidden keep up.
scene.updateMatrixWorld = (force?: boolean) => {
  for (const o of scene.children) if (o.visible || force || o.userData.tracked) o.updateMatrixWorld(force);
};
scene.add(beacon);
/** The first-person rifle is drawn in its own pass, through a narrower lens. */
const viewPass = new ViewModelPass(scene);
let viewFov = VIEW_FOV;
const gun = new Gun(viewPass.holder, sound, scene, myLoadout());
const scopeView = new ScopeView();
const gunFx = new GunFx(scene);
{
  const down = new Vector3(0, -1, 0);
  const up = new Vector3(0, 1, 0);
  const side = new Vector3();
  const from = new Vector3();
  wildlife = new Wildlife(scene, (x, z, near) => {
    from.set(x, near + 1.5, z);
    const d = collision.rayStatic(from, down, 6);
    return d === null ? terrainHeight(x, z) : from.y - d;
  }, (x, y, z) => {
    // Nothing overhead, and room all round (not tucked against a wall).
    from.set(x, y + 0.4, z);
    if (collision.rayStatic(from, up, 40) !== null) return false;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      side.set(dx, 0, dz);
      if (collision.rayStatic(from, side, 3) !== null) return false;
    }
    return true;
  });
  gunFx.onShot = (at) => wildlife?.scare(at);
}
const crosshair = new Crosshair();
// Every hit marker also ticks (a heavier ping for a headshot or kill).
{
  const mark = crosshair.hit.bind(crosshair);
  crosshair.hit = (heavy: boolean) => {
    mark(heavy);
    sound.hitConfirm(heavy);
  };
}
const killFeed = new KillFeed();
const actionPrompt = new ActionPrompt();
/** 'D-PAD ↑ / F: GET IN THE CAR' → the big prompt, and '' for the small OSD line. */
function useHint(h: string): string {
  const m = /^D-PAD ↑ \/ F: (.*)$/.exec(h);
  const action = m ? (m[1] === 'DOOR GUN' ? 'MAN THE DOOR GUN' : m[1]!) : '';
  actionPrompt.set(menu.isOpen ? '' : action, controls.state.device === 'gamepad');
  return m ? '' : h;
}
sound.hitLevel = settings.hitVolume;
/** One of your kills: the feed line and the kill sound. */
function myKill(victim: string, head: boolean, detail = ''): void {
  killFeed.push('YOU', victim, detail, head, 'mine');
  sound.hitConfirm(head, true);
}
const lockBox = new LockBox();
/**
 * The homing launcher's missiles. Each goes off where it hits (see
 * Coop.detonate, so co-op players see and share the blast); your own can
 * kill you if you're too close.
 */
const missiles = new Missiles(scene, collision, (t, out) => strike.machineCentre(t.m, t.i, out), (at, rocket) => {
  weaponBlast(at, rocket ? 'rocket' : 'missile', rocket ? 'CAUGHT BY YOUR OWN ROCKETS' : 'KILLED BY YOUR OWN MISSILE');
});
const NO_TRIGGER = { fire: false, aim: false, reload: false };
/** How far a round carries (m). */
const RANGE = 400;
/** Damage to another player on foot: body and head. */
const BODY_DAMAGE = 34;
const HEAD_DAMAGE = 100;
const aimDir = new Vector3();
/** The weapon light (Armoury → Flashlight): one spotlight, always in the scene, dark when off. */
const weaponLight = new SpotLight(0xffffff, 0, 45, 0.36, 0.45, 1);
weaponLight.castShadow = false;
// Put in the scene the first time it's switched on (an extra light costs every frame, even dark).
let weaponLightOn = false;
const lightSide = new Vector3();
const shotDir = new Vector3();
const shotFrom = new Vector3();
const shotEnd = new Vector3();
const muzzleAt = new Vector3();
const portAt = new Vector3();
const gunRight = new Vector3();
const laserEnd = new Vector3();

/** Race for Slips: a circuit round the town, against the computer or your room (see modes/raceForSlips.ts). */
const race = new RaceForSlips({
  renderer,
  enter: () => {
    if (bigMap.isOpen) bigMap.toggle(mapYou(), mapMarks());
    clearFeed();
    if (riding) leaveRide();
    if (flying || gunner) {
      leaveGunnerSeat();
      flying = false;
    }
    returnBorrowed();
    carBack();
    drone.disarm();
    setWalking(false);
    police.forget(coop.me || 1);
    crashedFor = null;
    // (Nobody's anywhere in the town: the race has a world of its own.)
    driving = true;
    carView = 'chase';
    carCamReady = false;
    quietWorld();
    music.stop(0.6);
    coop.rest();
  },
  finished: () => {
    respawn();
    if (settings.musicInFlight) music.start();
  },
  relight: () => gunLight(),
  colour: () => paint(settings.car.colour),
  shadows: () => (graphicsPreset().shadows ? graphicsPreset().shadowMapSize : 0),
  calm: () => settings.raceCalm,
  inside: () => carView === 'bonnet',
  volumes: () => ({ sfx: settings.volume, music: settings.musicVolume }),
  engine: (revs, load, speed) => sound.setEngine(revs, load, speed),
  flash: (text, seconds) => osd.flash(text, seconds),
  bestLap: loadBestRaceLap,
  saveBestLap: saveBestRaceLap,
  me: () => coop.me || 1,
  isHost: () => coop.isHost,
  online: () => coop.active,
  players: () => coop.players,
  send: (msg) => coop.sendGame(msg),
});

/** Sniper Battle 1v1: bolt rifles at either end of the sniper platform. */
/** Warehouse solo: waves of the computer's soldiers in the warehouse arena (see modes/warehouseSolo.ts). */
const warehouse = new WarehouseSolo({
  scene,
  strike,
  world: collision.world,
  collision,
  placeOnFoot: (x, y, z, headingDeg) => putOnFoot(x, y, z, headingDeg),
  player: () => ({ pos: walker.pos, crouched: walker.crouched, prone: walker.proned, alive: walking && walkerDeadFor === null && !tumble, sprinting: walker.sprinting }),
  hurtPlayer: (damage, from) => shotBySoldier(damage, from),
  shotFx: (muzzle, end) => gunFx.shot(muzzle, end, 1, true),
  shotSound: (distance, heavy) => sound.rifleShot(distance, false, heavy, 0.9),
  impact: (at, normal) => strike.bulletHit(at, normal),
  footstep: (metal, distance, level) => sound.footstep(metal, distance, 0, level),
  say: (text, secs) => osd.flash(text, secs ?? 2),
  flash: (text, secs) => osd.flash(text, secs ?? 1.5),
  marker: (head, kill) => crosshair.hit(head || kill),
  killed: (label, head, dist) => myKill(label.toUpperCase(), head, `AR-15 · ${Math.round(dist)} M`),
  heal: (hp) => {
    walkerHp = Math.min(100, Math.max(walkerHp, hp));
  },
  addReserve: (rounds, cap) => {
    gun.reserve = Math.min(cap, (Number.isFinite(gun.reserve) ? gun.reserve : 0) + rounds);
  },
  results: (r) => showWarehouseResults(r, () => warehouse.leave()),
  finished: () => {
    respawn();
  },
});

/** Rifle 1v1 scoreboard, top centre (round, score, clock). */
const duelBoard = document.createElement('div');
duelBoard.className = 'duel-board';
document.body.appendChild(duelBoard);
let duelBoardText = '';
function drawDuelBoard(): void {
  const text = duel.fighting ? duel.hud : '';
  if (text === duelBoardText) return;
  duelBoardText = text;
  duelBoard.textContent = text;
  duelBoard.style.display = text ? 'block' : 'none';
}

/** Rifle 1v1 in the warehouse (see modes/rifleDuel.ts); the room's host referees. */
let closeDuelResult: (() => void) | null = null;
const duel = new RifleDuel({
  send: (msg) => coop.sendGame(msg),
  me: () => coop.me,
  players: () => (coop.active ? coop.players : [coop.me]),
  posOf: (player) => (player === coop.me ? (walking && walkerDeadFor === null ? walker.pos : null) : coop.walkerAt(player)),
  clearLine: (a, b) => {
    const d = a.distanceTo(b);
    return d < 0.01 || collision.rayStatic(a, footDir.copy(b).sub(a).divideScalar(d), d, true) === null;
  },
  placeOnFoot: (x, y, z, headingDeg) => {
    closeDuelResult?.();
    closeDuelResult = null;
    if (warehouse.active) warehouse.stop();
    putOnFoot(x, y, z, headingDeg);
  },
  refill: () => {
    gun.setLoadout(rifleLoadout());
    gun.mag = gun.magSize;
    gun.reserve = RIFLE.reserve;
  },
  setHp: (hp, from) => {
    if (hp < walkerHp) {
      dmgUi.hit(walkerHp - hp, from);
      rumble(controls.state.pad, 0.8, 1, 120);
      sound.impact(0.35);
    }
    walkerHp = hp;
    walkerSafeFor = 0;
  },
  downed: (by, to, head) => {
    if (by === coop.me) myKill(`P${to}`, head, 'AR-15');
    else killFeed.push(`P${by}`, `P${to}`, 'AR-15', head);
  },
  killMe: (by, head, from) => walkerKilled(head ? `HEADSHOT BY P${by}` : `KILLED BY P${by}`, from, 4.5, by, head),
  freeze: (on) => {
    duelFrozen = on;
  },
  flash: (text, secs) => osd.flash(text, secs ?? 2),
  say: (text) => voice.say(text),
  beep: (kind) => sound.beep(kind),
  final: (text, won) => {
    closeDuelResult = showDuelResult(text, won, () => duel.askRematch(), () => duel.leave());
  },
  finished: () => {
    closeDuelResult?.();
    closeDuelResult = null;
    duelFrozen = false;
    respawn();
  },
});

const sniper = new SniperBattle({
  scene,
  placeOnFoot: (x, y, z, headingDeg) => putOnFoot(x, y, z, headingDeg),
  finished: () => {
    gun.setLoadout(rifleLoadout());
    respawn();
  },
  flash: (text, seconds) => osd.flash(text, seconds),
  say: (text) => voice.say(text),
  beep: (kind) => sound.beep(kind),
  ding: (at) => sound.ding(1 / (1 + at.distanceTo(rig.camera.position) / 90)),
  send: (msg) => coop.sendGame(msg),
  me: () => coop.me || 1,
  players: () => coop.players,
});

/** Zombie mode (see src/zombies/): off unless started from the menu. */
const zPlayers: ZPlayer[] = [];
/** Zombie mode: down (waiting for a revive), your health cap and gun damage (perks), a revive in progress. */
let zDowned = false;
let zMaxHp = 100;
let zDamageMul = 1;
let reviveFor = -1;
let reviveWho = -1;
const mist = new Mist(scene);
const rifts = new Rifts(scene);
/** The victory cutscene's wave of cure has gone out: the sky clears and the mist lifts. */
let victoryCleared = false;
const vicEye = new Vector3();
const vicAt = new Vector3();
let zWasOn = false;
const objectiveDots: { x: number; z: number }[] = [];
function zLosePerks(): void {
  zMaxHp = 100;
  zDamageMul = 1;
  gun.reloadMul = 1;
  horde.lostPerks();
}
/** A round of yours that hit collider `handle`: if that's an officer (or their helicopter) they take it, and the round's dealt with. */
function hitPolice(handle: number, damage: number, headDamage: number, from: Vector3, weapon: string, power: number): boolean {
  if (handle === police.heli.handle && police.shootHeli(power)) {
    crosshair.hit(false);
    strike.sparksAt(shotEnd);
    policeCrime('hurtOfficer');
    return true;
  }
  const o = police.byHandle(handle);
  if (!o) return false;
  const head = o.hitbox.isHead(handle);
  const dist = from.distanceTo(shotEnd);
  const got = police.hit(o, head ? headDamage : damage, head, from.clone(), { point: shotEnd.clone(), dir: shotDir.clone(), weapon });
  crosshair.hit(got === 'down' || head);
  if (got === 'down') {
    osd.flash(`${UNIT_NAMES[o.kind]} DOWN${head ? '  HEADSHOT' : ''}`, 1.6);
    myKill(UNIT_NAMES[o.kind], head, `${weaponName()} · ${Math.round(dist)} M`);
  }
  return true;
}
const UNIT_NAMES = { patrol: 'OFFICER', sergeant: 'SERGEANT', armed: 'ARMED OFFICER', riot: 'RIOT OFFICER', soldier: 'SOLDIER', security: 'BANK GUARD' } as const;

/** You've broken the law, here. */
const crimeAt = new Vector3();
function policeCrime(kind: Crime): void {
  police.crime(kind, crimeAt.copy(herePos()));
}

/**
 * A shot rang out. Nobody rings the police over a Charva: rounds at (or near) one, or at one
 * coming for you, go unreported, as does everything else for a few seconds after.
 */
let charvaTill = 0;
function shotsFired(from: Vector3, to: Vector3): void {
  const now = performance.now();
  const len = Math.max(0.1, from.distanceTo(to));
  const line = crimeAt.copy(to).sub(from).divideScalar(len);
  const me = herePos();
  for (const p of strike.people) {
    if (p.side !== 'charva' || (!p.alive && p.deadFor > 5)) continue;
    const at = p.at;
    const near = Math.hypot(at.x - me.x, at.z - me.z);
    const t = Math.max(0, Math.min(len + 2, (at.x - from.x) * line.x + (at.y + 1 - from.y) * line.y + (at.z - from.z) * line.z));
    const wide = Math.hypot(from.x + line.x * t - at.x, from.y + line.y * t - at.y - 1, from.z + line.z * t - at.z);
    if (wide < 2.5 + t * 0.03 || (p.alive && p.prey && near < 14)) {
      charvaTill = now + 4000;
      break;
    }
  }
  if (now >= charvaTill) policeCrime('shotsFired');
}

/** Shot (or hit with a baton) by the police, or a soldier they've called in. */
function hurtByPolice(damage: number, from: Vector3, by: string): void {
  if (zDowned && heist.active) return;
  if (walkerDeadFor !== null || tumble || crashedFor !== null || aftermath !== null) return;
  const what = by === 'riot' ? 'BATONED BY THE POLICE' : by === 'soldier' ? 'SHOT BY A SOLDIER' : by === 'heli' ? 'SHOT FROM THE POLICE HELICOPTER' : 'SHOT BY THE POLICE';
  if (walking) {
    walkerHp -= damage;
    dmgUi.hit(damage, from);
    walkerSafeFor = 0;
    rumble(controls.state.pad, 0.6, 0.9, 90);
    if (walkerHp <= 0 && heist.fall()) {
      // Down, not dead: somebody can still get you up.
      walkerHp = 0;
      zDowned = true;
      return;
    }
    if (walkerHp <= 0) {
      walkerKilled(what, from, by === 'riot' ? 6 : 4);
      return;
    }
    sound.impact(0.3);
    return;
  }
  if (!(driving || flying || riding || gunner)) return;
  // The vehicle takes it.
  dmgUi.hit(damage, from);
  vehicleHp -= damage;
  sound.impact(0.2);
  if (vehicleHp > 0) return;
  vehicleHp = vehicleMax();
  if (flying) {
    heli.wreck();
    return;
  }
  if (gunner) {
    heliCrashed();
    return;
  }
  const at = (driving ? car.pos : (rideCar()?.pos ?? from)).clone();
  strike.wreckBlast(at.setY(at.y + 1), 2.2);
  sound.explosion(2.2, 1);
  dieInVehicle(what, at, config.strike.throwSpeed, 0, false, true);
}

/** Nicked: let out on the station steps, all square. */
function arrested(): void {
  if (walkerDeadFor !== null) return;
  heist.caught('YOU WERE ARRESTED');
  if (riding) endRide();
  const y = terrainHeight(RELEASE_SPOT.x, RELEASE_SPOT.z) + 0.1;
  putOnFoot(RELEASE_SPOT.x, y, RELEASE_SPOT.z, RELEASE_SPOT.headingDeg);
  walkerHp = 100;
  osd.flash('ARRESTED\nRELEASED FROM THE STATION WITH A CAUTION', 4);
  sound.door(0.6, true, false);
}

/** Per frame, before the strike world: who the police (and so the army) are after. */
const suspects: Suspect[] = [];
const suspectWas = new Map<number, { at: Vector3; vel: Vector3; t: number }>();
const roomPlayers: { player: number; at: Vector3; onFoot: boolean }[] = [];
let suspectsAt = -1;
function policeSuspects(): Suspect[] {
  if (suspectsAt === simClock) return suspects;
  suspectsAt = simClock;
  suspects.length = 0;
  const add = (player: number, at: Vector3, mode: Suspect['mode'], armed: boolean) => {
    let w = suspectWas.get(player);
    if (!w) suspectWas.set(player, (w = { at: at.clone(), vel: new Vector3(), t: simClock }));
    const dt = simClock - w.t;
    if (dt > 0.09) {
      w.vel.copy(at).sub(w.at).divideScalar(dt);
      if (w.vel.length() > 70) w.vel.set(0, 0, 0);
      w.at.copy(at);
      w.t = simClock;
    }
    suspects.push({ player, at: at.clone(), mode, vel: w.vel, armed });
  };
  if (walkerDeadFor === null && !inTitle()) {
    const mode = zDowned && heist.active ? 'away' : walking ? 'foot' : driving || riding ? 'car' : flying || gunner ? 'heli' : 'away';
    add(coop.me || 1, herePos(), mode, (walking && (bladeOut() || gun.ads > 0.5)) || flying);
  }
  if (coop.active) {
    roomPlayers.length = 0;
    coop.zombiePlayers(roomPlayers);
    for (const r of roomPlayers) add(r.player, r.at, heist.isDown(r.player) ? 'away' : r.onFoot ? 'foot' : 'car', coop.aimingPlayer(r.player));
  }
  return suspects;
}
let simClock = 0;
const inTitle = (): boolean => menu.root?.layout === 'title';

const police = new Police({
  scene,
  strike,
  collision,
  isHost: () => !coop.active || coop.isHost,
  inRoom: () => coop.active,
  me: () => coop.me || 1,
  suspects: policeSuspects,
  send: (msg) => coop.sendGame(msg),
  hurt: hurtByPolice,
  arrested,
  say: (text, at, big) => {
    const d = at ? at.distanceTo(rig.camera.position) : 0;
    if (d > 45) return;
    if (big) sound.beep('error');
    else sound.oi(d);
    osd.flash(text, big ? 4.5 : 1.8);
  },
  shot: (from, to, rifle) => {
    gunFx.shot(from, to, rifle ? 1 : 0.8, true);
    heist.noise(from, false);
    const d = from.distanceTo(rig.camera.position);
    if (rifle) sound.rifleShot(d, false, 1.1, 0.6);
    else sound.gunshot(d);
  },
  openDoor: (at) => {
    for (let i = 0; i < map.doors.count; i++) {
      if (map.doors.isOpen(i) || map.doors.centre(i).distanceToSquared(at) > 9) continue;
      if (/CELL|ARMOURY/.test(map.doors.name(i)) || map.doors.isLocked(i)) continue;
      if (map.doors.gap(i, footAt.copy(at).setY(at.y + 1.2)) < 0.7) moveDoor(i, true, true);
    }
  },
  starsChanged: (n, up) => {
    if (up) sound.beep('error');
    if (n === 0) osd.flash('YOU’VE LOST THEM', 2.5);
    else if (up && n === 5) osd.flash(`ALL UNITS: ARMY REQUESTED\nTHEY ARRIVE IN ${POLICE.military.delaySec} SECONDS`, 5);
    else if (up) osd.flash(['', 'POLICE ALERTED', 'PATROL CARS RESPONDING', 'ARMED RESPONSE CALLED', 'RIOT UNITS AND HELICOPTER CALLED'][n]!, 2.5);
  },
});
strike.otherHeli = () => (police.heli.on && !police.heli.down ? police.heli.pos : null);

const bankNav = new BankNav(collision, (handle) => map.doors.owns(handle));
police.bank = bankNav;
const heistLook = new Vector3();
const heist = new Heist({
  scene,
  strike,
  police,
  doors: map.doors,
  nav: bankNav,
  props: map.bank,
  me: () => coop.me || 1,
  inRoom: () => coop.active,
  guest: () => coop.active && coop.isGuest,
  send: (msg) => coop.sendGame(msg),
  players: () => (coop.active ? coop.players : [1]),
  where: (n) => coop.whereIs(n),
  muster: (i) => musterAtBank(i),
  busy: () => inMatch() || horde.active || race.active || sniper.active || tutorial.active,
  up: (saved) => {
    if (!zDowned) return;
    zDowned = false;
    walkerHp = HEIST.crew.reviveHp;
    walker.pilot.crouched = walker.pilot.proned = false;
    if (saved) {
      osd.flash('BACK ON YOUR FEET', 2);
      sound.beep('gate');
    }
  },
  bledOut: () => {
    zDowned = false;
    walkerKilled('YOU BLED OUT', walker.pos.clone(), 1);
  },
  you: () => ({
    at: walking ? walker.pilot.pos : herePos(),
    look: rig.camera.getWorldDirection(heistLook),
    eye: rig.camera.position,
    walking: walking && !tumble,
    alive: walkerDeadFor === null,
    aiming: walking && (gun.ads > 0.5 || walker.shooting),
    crouched: walking && walker.pilot.crouched,
    speed: walking ? walker.speed : 0,
    running: walking && (walker.sprinting || walker.pilot.sliding),
  }),
  sight: (from, d, max) => collision.rayStatic(from, d, max, true),
  shout: (at) => sound.oi(at.distanceTo(rig.camera.position)),
  moveDoor: (i, open) => moveDoor(i, open, true),
  flash: (text, seconds) => osd.flash(text, seconds),
  sound: (what) => {
    if (what === 'bag') {
      sound.reload('seat');
      rumble(controls.state.pad, 0.3, 0.4, 90);
    } else if (what === 'jam') {
      sound.poleClang(0.6);
      rumble(controls.state.pad, 0.6, 0.6, 200);
    } else if (what === 'open') return; // (heard where it is: see bankShow)
    else if (what === 'alarm' || what === 'wave' || what === 'lose' || what === 'down') sound.heistHit(what === 'wave' ? 0.8 : 1);
    else if (what === 'win') sound.beep('lap');
    else if (what === 'click') sound.gunClick(1.4, 0.5);
    else sound.beep('error');
  },
  load: (k) => {
    walker.load = k;
  },
  goTo: (to) => {
    bigMap.waypoint = to ? { x: to.x, z: to.z } : null;
  },
  results: (r) => {
    cash += r.cut;
    if (r.cut) localStorage.setItem('propwash.cash', String(cash));
    const total = cash;
    // A moment first, so a death or an arrest is seen for what it is.
    setTimeout(() => showHeistResults(r, total), r.won ? 300 : 2200);
  },
});
const heistHud = new HeistHud();
const bankShow = new BankShow({
  scene,
  props: map.bank,
  doors: map.doors,
  collision,
  effects: strike.fx,
  sound: (what, level) => (what === 'vault' ? sound.vaultDoor(level) : what === 'shutters' ? sound.shutters(level) : what === 'gold' ? sound.gold(level) : sound.notes(level)),
});
/** Everyone's holdall, by player (yours is 0). */
const bagViews = [0, 1, 2, 3, 4].map(() => new BagView());
for (const b of bagViews) scene.add(b.mesh);
/** Across the avenue from the bank's front steps, `i`th in the line, your car beside you and pointing away. */
function musterAtBank(i: number): void {
  if (menu.isOpen) menu.close();
  if (flying) {
    flying = false;
    sendHeli();
  }
  leaveGunnerSeat();
  driving = false;
  endRide();
  // (On the pavement over the road: any nearer and you start in the traffic.)
  const at = bankPoint(0.6 + i * 1.6, -30.5);
  putOnFoot(at.x, terrainHeight(at.x, at.z), at.z, 0);
  const by = bankPoint(-9 - i * 6.5, -17);
  if (!carGone) car.parkNear(by.x, by.z, 90);
  osd.flash(`${coop.active ? 'THE WHOLE ROOM’S IN ON IT\n' : 'VALE & THORNE\n'}GET IN QUIETLY, OR AIM AT SOMEONE INSIDE TO GO LOUD`, 5);
}

const horde = new Horde({
  scene,
  ui: app,
  world: collision.world,
  rayStatic: (from, d, max) => collision.rayStatic(from, d, max),
  floorBelow: (at) => strike.floorBelow(at),
  isHost: () => coop.isHost,
  inRoom: () => coop.active,
  me: () => coop.me || 1,
  players: () => {
    zPlayers.length = 0;
    const alive = walkerDeadFor === null;
    if (alive) zPlayers.push({ player: coop.me || 1, at: herePos(), onFoot: walking && !tumble && !zDowned });
    if (coop.active) coop.zombiePlayers(zPlayers);
    return zPlayers;
  },
  send: (msg) => coop.sendGame(msg),
  bitten: (damage, from, kind) => bittenByZombie(damage, from, kind),
  burst: (at) => {
    const floor = strike.floorBelow(at);
    strike.fx.gibs(at, new Vector3(0, 1, 0), floor, 18);
    strike.fx.splatter(at, floor, 30, 3.5);
    strike.fx.mist(at, floor, 20);
    strike.fx.pool(at, floor, 2.2);
    sound.impact(0.7);
  },
  bodyDown: (frames, paint, figure, from, speed, head, shot) => strike.bodyDown(frames, paint, figure, from, speed, head, shot),
  blood: (at, d, amount) => {
    if (settings.graphics.gore !== 'low') strike.fx.blood(at, d, strike.floorBelow(at), settings.graphics.gore === 'extra' ? amount * 2 : amount);
  },
  flash: (text, seconds) => osd.flash(text, seconds),
  beep: (kind) => sound.beep(kind),
  cue: (kind) => (kind === 'board' ? sound.crunch(0.45) : sound.zombieCue(kind)),
  voice: (kind, at) => sound.zombieVoice(kind, at.distanceTo(rig.camera.position)),
  step: (kind, at) => sound.zombieStep(kind, at.distanceTo(rig.camera.position)),
  gore: (at, big) => sound.zombieGore(at.distanceTo(rig.camera.position), big),
  zap: (at) => sound.zombieZap(at.distanceTo(rig.camera.position)),
  cureBurst: () => sound.cureBurst(),
  wonRun: () => {
    if (settings.unlocked.scientist) return;
    settings.unlocked.scientist = true;
    saveSettings();
    // Shown once the cutscene's results are up.
    setTimeout(() => achievement('Total Madness?', 'Character unlocked: the Mad Scientist', 'Equip him in Hangar → Player appearance'), 1500);
  },
  people: () => strike.people,
  got: (kind) => {
    if (kind === 'ammo') gun.reserve = Math.max(gun.reserve, ECONOMY.ammo.reserve);
    else if (kind === 'thickSkin') walkerHp = zMaxHp = ECONOMY.perks.thickSkin.maxHp;
    else if (kind === 'fastHands') gun.reloadMul = ECONOMY.perks.fastHands.reload;
    else zDamageMul = ECONOMY.perks.deadeye.damage;
  },
  bledOut: () => {
    if (!zDowned) return;
    zDowned = false;
    walkerKilled('YOU BLED OUT', walker.pos.clone(), 1);
  },
  revived: () => {
    if (!zDowned) return;
    zDowned = false;
    walkerHp = ECONOMY.reviveHp;
    walker.pilot.crouched = walker.pilot.proned = false;
    osd.flash('REVIVED!', 2);
  },
  help: (at) => {
    osd.flash(`SOMEONE'S CALLING FOR HELP · ${Math.round(at.distanceTo(walker.pos))} M`, 2.5);
  },
  finished: () => respawn(),
});
(window as unknown as { zombies: unknown }).zombies = {
  skipRound: () => horde.debugSkipRound(),
  spawn: (type = 0) => horde.debugSpawn(type, walker.pos, (walker.yaw * 180) / Math.PI),
  killAll: () => horde.debugKillAll(),
  infect: () => horde.debugInfect(walker.pos),
  turn: () => horde.debugInfect(walker.pos, true),
  stage: (n = 0) => horde.debugStage(n, walker.pos, (walker.yaw * 180) / Math.PI),
  power: (kind?: string) => horde.debugPower(walker.pos, (walker.yaw * 180) / Math.PI, kind as never),
};
// Debug keys while zombie mode is on (host or solo): F6 skip round, F7 spawn a zombie ahead (Shift+F7 picks which type), F8 kill them all, F9 infect the nearest townsperson (Shift+F9: they turn now), F10 jump to the next objective stage, Shift+F6 drop a power-up.
window.addEventListener('keydown', (e) => {
  if (police.active && (e.code === 'F7' || e.code === 'F8' || e.code === 'F9')) {
    // Debug keys for the police (host or solo): F7 one more star, F8 clear them, F9 skip most of the wait for the army.
    const me = coop.me || 1;
    if (e.code === 'F7') police.setStars(me, Math.min(5, police.starsOf(me) + 1));
    else if (e.code === 'F8') police.setStars(me, 0);
    else police.skipToArmy(me);
    e.preventDefault();
    return;
  }
  if (!horde.active) return;
  if (e.code === 'F6' && e.shiftKey) horde.debugPower(walker.pos, (walker.yaw * 180) / Math.PI);
  else if (e.code === 'F6') horde.debugSkipRound();
  else if (e.code === 'F7' && e.shiftKey) {
    horde.debugType = (horde.debugType + 1) % ZOMBIE_TYPES.length;
    osd.flash(`F7 NOW SPAWNS: ${ZOMBIE_TYPES[horde.debugType]!.name.toUpperCase()}`, 1.5);
  } else if (e.code === 'F7') horde.debugSpawn(horde.debugType, walker.pos, (walker.yaw * 180) / Math.PI);
  else if (e.code === 'F8') horde.debugKillAll();
  else if (e.code === 'F9') horde.debugInfect(walker.pos, e.shiftKey);
  else if (e.code === 'F10') horde.debugStage(horde.objective.stage + 1, walker.pos, (walker.yaw * 180) / Math.PI);
  else return;
  e.preventDefault();
});

/** A zombie bit you (on foot). */
function bittenByZombie(damage: number, from: Vector3, kind: 'bite' | 'acid' | 'burst' = 'bite'): void {
  if (!walking || walkerDeadFor !== null || tumble || zDowned) return;
  walkerHp -= damage;
  dmgUi.hit(damage, from);
  walkerSafeFor = 0;
  rumble(controls.state.pad, 0.8, 1, 140);
  sound.impact(0.45);
  if (walkerHp <= 0) {
    if (horde.active) {
      // Down, not dead: a teammate has a while to get you up.
      walkerHp = 0;
      if (!zDowned) {
        zDowned = true;
        zLosePerks();
        horde.goDown();
      }
      return;
    }
    walkerKilled('KILLED BY A ZOMBIE', from, 3);
    return;
  }
  osd.flash(`${kind === 'acid' ? 'ACID' : kind === 'burst' ? 'CAUGHT IN THE BURST' : 'BITTEN'}  −${damage}`, 1);
}

/** The drone flying in the world; rebuilt whenever the Hangar loadout changes. */
let model = new Group();
applyLoadout();


/** End whatever round, run or lesson is on, so two modes never run at once. */
function endModes(): void {
  if (tutorial.active) tutorial.end();
  if (race.active) race.end();
  if (sniper.active || sniper.practice) sniper.endRound();
  if (duel.active) duel.leave();
  if (warehouse.active) warehouse.leave();
  if (horde.active) horde.end();
  heist.stop();
}

/** In someone else's room with a round on: a guest can't walk off into a mode of their own. */
function hostsRound(): boolean {
  if (!coop.isGuest || !(race.active || sniper.active || duel.active || horde.active)) return false;
  osd.flash('A ROUND IS ON IN THIS ROOM');
  return true;
}

const menuHooks: PauseMenuHooks = {
  resume: () => menu.close(),
  play: () => {
    menu.close();
    if (!race.active && !inMatch()) respawn();
  },
  zombies: {
    active: () => horde.active,
    status: () => (horde.active ? horde.osdLine() ?? 'Running' : coop.active ? `Off. ${coop.players.length} in your room.` : 'Off.'),
    canStart: () => !coop.isGuest,
    start: () => {
      if (coop.isGuest) {
        osd.flash('THE HOST STARTS THE RUN');
        return;
      }
      menu.close();
      endModes();
      respawn();
      horde.start();
    },
    end: () => {
      menu.close();
      horde.end();
    },
  },
  mainMenu: () => {
    endModes();
    menu.open(titlePage);
  },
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
      if (hostsRound()) return;
      endModes();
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
    room: () => (coop.active && coop.players.length > 1 ? `Room ${coop.code} · ${coop.players.length} players` : ''),
    host: () => coop.host(),
    join: (code) => coop.join(code),
    leave: () => coop.leave(),
  },
  respawn: () => (inMatch() ? osd.flash('NOT IN THE WAREHOUSE') : respawn()),
  setVolume: (v) => sound.setVolume(v),
  setMotorVolume: (v) => sound.setMotorVolume(v),
  setVoiceVolume: (v) => voice.setVolume(v),
  setHitVolume: (v) => {
    sound.hitLevel = v;
  },
  loadoutChanged: () => {
    applyLook();
    gun.setLoadout(rifleLoadout());
    applyLoadout();
    if (!driving) parkCar();
  },
  graphicsChanged: () => applyGraphics(),
  race: {
    active: () => race.active,
    status: () => (race.active ? 'Race on.' : coop.isGuest ? 'Waiting for the host to start a race.' : ''),
    canStart: () => !coop.isGuest,
    start: () => {
      if (coop.isGuest) {
        osd.flash('THE HOST STARTS THE RACE');
        return;
      }
      menu.close();
      endModes();
      if (coop.active && coop.players.length > 1) race.startRoom(coop.players);
      else race.startSolo();
    },
    end: () => {
      menu.close();
      race.end();
    },
  },
  sniper: {
    active: () => sniper.active || sniper.practice,
    status: () => sniperStatus(),
    canStart: () => !coop.isGuest,
    start: () => {
      if (coop.isGuest) {
        osd.flash('THE HOST STARTS THE ROUND');
        return;
      }
      menu.close();
      endModes();
      if (coop.active && coop.players.length > 1) sniper.startRoom(coop.players);
      else sniper.startSolo();
    },
    end: () => {
      menu.close();
      sniper.endRound();
    },
  },
  warehouse: {
    active: () => inMatch(),
    status: () => (duel.active ? `Rifle 1v1: ${duel.status}` : warehouse.status),
    duel: () => {
      if (coop.isGuest) {
        osd.flash('THE HOST STARTS THE MATCH');
        return;
      }
      if (!coop.active || coop.players.length < 2) {
        osd.flash('HOST A ROOM WITH A FRIEND IN MULTIPLAYER FIRST');
        return;
      }
      menu.close();
      endModes();
      duel.start(coop.players);
    },
    canDuel: () => coop.active && !coop.isGuest && coop.players.length > 1,
    start: (d: Difficulty) => {
      menu.close();
      if (hostsRound()) return;
      endModes();
      warehouse.start(d);
    },
    end: () => {
      menu.close();
      if (duel.active) duel.leave();
      else if (warehouse.active) warehouse.leave();
    },
  },
  heist: {
    active: () => heist.active || heist.job === 'ready',
    busy: () => heist.busy,
    status: () => heist.status,
    start: (d) => {
      menu.close();
      if (hostsRound()) return;
      // (A guest only drops what they're doing once the host's said yes.)
      if (!coop.active || !coop.isGuest) endModes();
      heist.prepare(d);
    },
    end: () => {
      menu.close();
      heist.stop();
    },
  },
  bestLap: () => map.race.bestLap,
  resetBestLap: () => {
    map.race.bestLap = null;
    saveBestLap(null);
  },
};
const rootMenu = pauseMenu(menuHooks);
/** The main menu after loading (and from the pause menu's Main menu). */
const titlePage = titleMenu(menuHooks);
map.race.bestLap = loadBestLap();

/** The launch pad chosen in the pause menu (the race start during the flight tutorial). */
const currentSpawn = () => (tutorial.active ? map.spawns[0]! : (map.spawns[settings.spawnIndex % map.spawns.length] ?? map.spawns[0]!));

await loadScreen.step('FLIGHT CONTROLLER');
const drone = new Drone();
drone.reset(currentSpawn());
parkCar();
driving = settings.car.startInCar;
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
  perf.frame(now);
  killFeed.visible = settings.graphics.killFeed;
  dmgUi.update(dt, rig.camera, walker.pos, Math.max(0, walkerHp) / (horde.active ? zMaxHp : 100), walking && walkerDeadFor === null);
  HitBox.viewer.copy(rig.camera.position);
  if (dt > 0) fps += (1 / dt - fps) * 0.05;
  if (mapRetries > 0 && --mapRetryIn <= 0) {
    mapRetries--;
    mapRetryIn = 120;
    const again = map.topDown();
    map.setNight(settings.graphics.night || zombieNight);
    if (!blankCanvas(again)) {
      topView.getContext('2d')!.drawImage(again, 0, 0);
      mapRetries = 0;
    }
    if (horde.active) map.setInfected(true);
  }
  // Draw fewer pixels while the framerate is struggling (Graphics → Auto resolution).
  if (settings.graphics.autoRes && testScale === null && autoRes.update(dt)) {
    renderer.setPixelRatio(pixelRatio());
    frozenDrawn = false;
  }

  // Input is sampled once per frame and held for all of this frame's physics steps.
  const input = controls.update(dt);

  // While the menu is open the sim is paused: input drives the menu only.
  if (bigMap.isOpen) {
    if (bigMap.handle(input.left, dt) || input.pressed.map || input.pressed.menu) bigMap.toggle(mapYou(), mapMarks());
    else bigMap.refresh(mapYou(), mapMarks());
  } else if (menu.isOpen) menu.handle(input.nav);
  // (Not in a race: it's a map of the town, and it would take your hands off the wheel.)
  else if (input.pressed.map && !(menu.root?.layout === 'title') && !race.active) bigMap.toggle(mapYou(), mapMarks());
  else {
    handleActions(input.pressed, input.throttle, input.foot.jump);
    if (aftermath) {
      aftermath.t += dt;
      if (aftermath.t >= sc.feedLossSec + sc.aftermathSec) respawn();
    } else if (crashedFor === null) {
      if (!driving && !walking && !riding && !flying && !gunner) accumulator += dt;
    } else {
      // Crashed: the drone is frozen while the static plays, then respawns.
      crashedFor += dt;
      if (crashedFor >= config.crash.respawnDelay) respawn();
    }
  }

  // Racing: none of the town is run or drawn. (Unless this is the host's machine and someone in the
  // room isn't racing: then it carries on for them, but still isn't drawn.)
  if (race.active && !(coop.isHost && race.on && !race.on.everyone)) {
    raceFrame(dt, input);
    perf.end();
    requestAnimationFrame(frame);
    return;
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
    const dive = map.diveRings.check(prev.pos, drone.state.pos, simTime);
    if (dive) {
      sound.beep(dive.time !== undefined ? 'lap' : 'gate');
      if (dive.time !== undefined) {
        const clean = dive.passed === dive.total;
        osd.flash(`${clean ? 'CLEAN DIVE' : 'DIVE'} ${dive.passed}/${dive.total}  ${dive.time.toFixed(2)} S${clean && dive.best === dive.time ? '  BEST' : dive.best !== undefined ? `  BEST ${dive.best.toFixed(2)}` : ''}`, 3);
      } else osd.flash(`RING ${dive.passed}/${dive.total}`, 0.8);
    }
  }
  if (hardestBump > 1.5) {
    rumble(input.pad, 0, Math.min(1, hardestBump / config.crash.speed), 90);
    sound.impact((0.5 * hardestBump) / config.crash.speed);
  }
  // Motors fall silent while crashed, blown up or paused.
  // The car: driven, or parked with the handbrake on. It stops while paused (solo).
  const carDt = uiOpen() && !coop.active ? 0 : dt;
  const carHit = race.active ? 0 : car.update(carDt, driving && !uiOpen() ? input.drive : null);
  if (race.active) race.update(dt, input, uiOpen());
  sniper.update(carDt);
  arenaTick(carDt);
  warehouse.update(carDt);
  duel.update(carDt);
  if (heist.job !== 'off' && (inMatch() || horde.active || race.active || sniper.active || tutorial.active)) heist.stop();
  heist.update(carDt, walking && !uiOpen() && input.held.vehicle);
  strike.charvasMind = heist.job !== 'off';
  bankShow.update(carDt, heist.stage, rig.camera.position);
  music.score(heist.danger);
  sound.setBell(heist.bell(rig.camera.position));
  sound.setDrill(uiOpen() ? null : heist.drilling(rig.camera.position));
  drawDuelBoard();
  // Zombie mode switching on or off: spare ammo and perks start fresh either way.
  if (horde.active !== zWasOn) {
    zWasOn = horde.active;
    strike.setCalm(horde.active);
    map.setInfected(horde.active);
    mist.show(horde.active);
    rifts.show(horde.active);
    strike.blimp.setAway(horde.active);
    victoryCleared = false;
    osd.setZombie(horde.active);
    zDowned = false;
    zLosePerks();
    gun.reserve = horde.active ? ECONOMY.startReserve : Infinity;
    if (walkerHp > 100) walkerHp = 100;
  }
  // A revive in progress: stay close to finish it.
  if (reviveFor >= 0) {
    if (!walking || zDowned || horde.reviveTarget(walker.pos) !== reviveWho) reviveFor = -1;
    else {
      reviveFor += dt;
      if (reviveFor >= ECONOMY.reviveTime) {
        horde.revive(reviveWho);
        reviveFor = -1;
      }
    }
  }
  horde.reviving = reviveFor >= 0 ? reviveFor / ECONOMY.reviveTime : -1;
  // The big map doesn't pause a zombie run (it's a live map); the pause menu does.
  horde.update((horde.active ? menu.isOpen : uiOpen()) && !coop.active ? 0 : dt, rig.camera.position);
  mist.update(dt, rig.camera.position);
  rifts.update(dt, rig.camera.position);
  if (horde.victory.active && horde.victory.t >= VICTORY.burst && !victoryCleared) {
    victoryCleared = true;
    rifts.show(false);
    mist.show(false);
    map.setInfected(false);
  }
  document.body.classList.toggle('cutscene', horde.victory.active || horde.rising.active);
  // People in the car's way are knocked down: civilians, soldiers, special targets, cyclists. In co-op
  // the host does it for everyone (a guest's hits go to the host), so everyone sees the same bodies.
  // (Not in a race: nobody's on the track.)
  if (driving && !race.active) {
    horde.ram(car.pos, Math.abs(car.speed));
    if (police.ram((p, m) => car.contains(p, m), Math.abs(car.speed), car.pos)) sound.impact(0.5);
    const hits = strike.runOverHits(car);
    const now = performance.now();
    const fresh = (key: string) => {
      // Each one once: a guest keeps touching them for a moment while the host answers.
      if (now - (rammedAt.get(key) ?? -1e9) < 1500) return false;
      rammedAt.set(key, now);
      return true;
    };
    const people = hits ? hits.people.filter((i) => fresh(`p${i}`)) : [];
    const bikes = hits ? hits.bikes.filter((i) => fresh(`b${i}`)) : [];
    if (people.length || bikes.length) {
      // A bike is a proper thump: it takes a chunk of speed off, but you keep going.
      const bike = bikes.length > 0;
      if (bike) car.knock(0.72);
      sound.impact(bike ? 0.8 : 0.5);
      rumble(input.pad, bike ? 0.9 : 0.6, bike ? 1 : 0.8, bike ? 260 : 150);
      const result = coop.ram(people, bikes, car.heading, car.speed);
      if (result) roadkill(result);
    }
  }
  if (driving && carHit > 2) {
    const hard = carHit >= config.driving.hardHit;
    rumble(input.pad, hard ? 1 : 0.4, hard ? 1 : 0.5, hard ? 300 : 120);
    sound.impact(Math.min(1, carHit / config.driving.hardHit));
  }
  if (!race.active) carCrashed(carDt);
  updateHelis(carDt, input);
  // Road traffic stops behind the players' cars rather than driving through them.
  strike.playerCars.length = 0;
  if (car.present && !race.active) {
    ownCarObstacle.x = car.pos.x;
    ownCarObstacle.z = car.pos.z;
    ownCarObstacle.r = car.halfWidth;
    strike.playerCars.push(ownCarObstacle);
    if (car.kind === 'bus') for (const f of [-4.2, 4.2]) {
      car.local(f, 0, carAim);
      strike.playerCars.push({ x: carAim.x, z: carAim.z, r: car.halfWidth, player: true });
    }
  }
  if (walking) strike.playerCars.push({ x: walker.pilot.pos.x, z: walker.pilot.pos.z, r: 0.5, player: true, walker: true });
  if (coop.active) coop.carObstacles(strike.playerCars);
  if (walking) {
    if (walkerDeadFor !== null) {
      walkerDeadFor += dt;
      // In a co-op zombie run you're back when the round ends (or the run does).
      const back = heist.backSec;
      if (back !== null) {
        if (walkerDeadFor >= back) {
          const i = heist.place;
          respawn();
          musterAtBank(i);
        }
      } else if (walkerDeadFor >= WALKER_RESPAWN_SEC && !(horde.active && coop.active && horde.phase === 'wave') && !warehouse.active && !duel.active) respawn();
    } else if (tumble) {
      tumbleFor += dt;
      if ((tumbleFor > 1.4 && tumble.speed < 0.5) || tumbleFor > 3.2) getUp();
    } else {
      walker.ads = gun.ads;
      robTick();
      // A magnifying scope takes the view to your eye as it comes up, in either view.
      walker.scoping = gun.scoped && gun.ads > 0.35 && gun.reloading === 0;
      gun.crouched = walker.crouched;
      gun.prone = walker.proned && walker.pilot.prone > 0.8;
      walker.canLie = !zDowned;
      walker.zoom = aimFov(walker.firstPerson) / FOV;
      walker.shooting = bladeOut() ? walker.pilot.blade.swinging : gun.sinceShot < 0.5;
      if (zDowned) {
        // Down: on your knees, can't move, can still shoot.
        input.foot.moveX = input.foot.moveY = 0;
        input.foot.jump = input.foot.sprint = false;
        walker.pilot.crouched = true;
      }
      bladeInput(dt, input.foot, input.pad);
      if (!uiOpen() && walker.update(dt, duelFrozen ? { ...input.foot, moveX: 0, moveY: 0, jump: false, sprint: false, fire: false, punch: false } : input.foot)) throwPunch(input.pad);
      hurtByCars(dt, input.pad);
    }
  }
  keepRide();
  const ride = rideCar();
  const silent = crashedFor !== null || aftermath !== null || uiOpen() || driving || walking || flying || gunner || !!ride;
  sound.update(silent ? SILENT : drone.motorOutputs, silent ? 0 : drone.state.vel.length());
  if (ride) {
    // Riding: you hear the car you're in, from its speed.
    const v = Math.abs(ride.forwardSpeed);
    sound.voice = traits(ride.kind).voice ?? null;
    sound.setEngine(uiOpen() ? null : 0.15 + 0.85 * Math.min(1, v / 45), Math.min(1, v / 30), ride.forwardSpeed, 0, ride.kind === 'tank', ride.kind === 'bus', ride.kind === 'supercar');
  } else if (!race.active) {
    sound.voice = traits(car.kind).voice ?? null;
    sound.setEngine(driving && !uiOpen() ? car.revs : null, car.load, car.speed, car.tracked ? 0 : car.skid, car.kind === 'tank', car.kind === 'bus', car.kind === 'supercar');
  }
  SkidMarks.tick(dt);
  if (driving && !race.active) car.leaveMarks(skidMarks);
  car.setHeadlights(driving && settings.graphics.night, settings.graphics.night);
  showOffroader();

  // Enemies, vehicles, ragdolls and effects: frozen while paused and during the
  // feed-loss static, in slow motion at the start of the aftermath. In co-op the
  // world is shared, so it never stops or slows for one pilot.
  // Soldiers shoot at the drone while it's flying (they can't hit it).
  mapEdge(dt);
  strike.target = race.active ? null : flying || gunner ? heli.local(0, 2, 0, carAim) : driving ? car.local(0, 1.2, carAim) : ride ? ride.local(0, 1.2, carAim) : walking ? (walkerDeadFor === null && !tumble ? walker.pilot.chest(carAim) : null) : drone.armed && crashedFor === null && aftermath === null ? drone.state.pos : null;
  // On the title menu (or a page opened from it): the world carries on behind a fly-over.
  const onTitle = menu.root?.layout === 'title' && menu.page?.layout !== 'hangar';
  strike.targetOnFoot = !driving && walking && walkerDeadFor === null && !tumble;
  // Pilots on foot, for the combat zone's soldiers (yours, and the other players' in co-op).
  strike.threats.length = 0;
  simClock += dt;
  police.heli.setNight(settings.graphics.night);
  // The host started a round while you were in the warehouse on your own.
  // (Zombies are out in the town, so that brings you back there; the others put you where you belong.)
  if (warehouse.active && horde.active) warehouse.leave();
  else if (warehouse.active && (race.active || sniper.active || duel.active)) warehouse.stop();
  police.setActive(!(horde.active || warehouse.active || duel.active || sniper.active || sniper.fighting || inArena || (race.active && (race.on?.everyone ?? true)) || tutorial.active));
  police.update(uiOpen() && !coop.active ? 0 : dt, rig.camera.position);
  const wantedNow = police.mine;
  osd.setWanted(wantedNow.stars, wantedNow.hidden, wantedNow.army, wantedNow.held, wantedNow.low);
  sound.setSiren(uiOpen() && !coop.active || !Number.isFinite(police.sirenAt) ? null : police.sirenAt);
  // The army only takes on players it's been called in for, or who are on its ground.
  strike.targetFair = police.armyMay(coop.me || 1, herePos());
  if (strike.targetOnFoot && strike.targetFair) strike.threats.push(walker.pos);
  if (coop.active) {
    roomPlayers.length = 0;
    coop.zombiePlayers(roomPlayers);
    for (const r of roomPlayers) if (r.onFoot && police.armyMay(r.player, r.at)) strike.threats.push(r.at);
  }
  if (coop.active) coop.swingsHeard((at) => sound.bladeSwing(Math.max(0, 1 - at.distanceTo(rig.camera.position) / 25)));
  // People off screen or lost in the fog aren't drawn (last frame's camera is close enough).
  // Nothing past the fog can be seen, so don't draw it: the far plane stops just beyond it.
  if (scene.fog instanceof Fog) {
    const far = scene.fog.far + 60;
    if (Math.abs(rig.camera.far - far) > 1) {
      rig.camera.far = far;
      rig.camera.updateProjectionMatrix();
    }
  }
  strike.setView(rig.camera, map.bankView.sealed ? 40 : scene.fog instanceof Fog ? scene.fog.far : Infinity, map.bankView);
  turnRadars(dt);
  strike.update((coop.active || onTitle ? dt : uiOpen() ? 0 : dt * strikeTimeScale()) * (ragdollTest?.timeScale ?? 1), now / 1000);
  strike.playFootball(uiOpen() && !coop.active ? 0 : dt, rig.camera.position, walking && walkerDeadFor === null ? walker.pos : null);
  updatePumpFires(dt);
  ragdollTest?.update();
  missiles.update(coop.active ? dt : uiOpen() ? 0 : dt * strikeTimeScale());
  // The rotor sound follows the nearest helicopter still in the air.
  let heliDistance = Infinity;
  for (const h of strike.helicopters) if (!h.crashed) heliDistance = Math.min(heliDistance, h.position.distanceTo(rig.camera.position));
  // The one you can fly: as loud as its rotor is fast (right on top of you when you're in it).
  // Your own helicopter's rotor speed when it's the one you hear; the patrols' always spin at full speed.
  let heliSpin = 1;
  for (const h of helis) {
    if (h.spool <= 0.02) continue;
    const far = ((flying || gunner) && h === heli ? 5 : h.pos.distanceTo(rig.camera.position)) / h.spool;
    if (far >= heliDistance) continue;
    heliDistance = far;
    heliSpin = h.spool;
  }
  if (police.heli.on && !police.heli.down) {
    const far = police.heli.pos.distanceTo(rig.camera.position);
    if (far < heliDistance) {
      heliDistance = far;
      heliSpin = 1;
    }
  }
  sound.setHelicopter(uiOpen() || heliDistance === Infinity ? null : heliDistance, heliSpin, flying || gunner);

  // Draw the drone part-way between the last two physics states, so motion is
  // smooth even though physics and display ticks don't line up.
  const alpha = accumulator / STEP;
  shown.pos.lerpVectors(prev.pos, drone.state.pos, alpha);
  shown.quat.slerpQuaternions(prev.quat, drone.state.quat, alpha);
  model.position.copy(shown.pos);
  model.quaternion.copy(shown.quat);
  model.visible = rig.mode === 'chase' && aftermath === null && !driving && !walking && !flying && !gunner && !ride;
  updateDriveGun(dt, input.drive);
  if (ride) rideAim(dt, ride, uiOpen() ? null : input.foot);
  else if (driveGun) rideAim(dt, car, uiOpen() ? null : { lookX: input.drive.lookX, lookY: input.drive.lookY });
  seatPilot();
  updateTank(dt, input);
  updateTricks(dt);
  const tankCam = inTank() ? tankBody() : null;
  if (flying) heliCamera(dt, uiOpen() || !heliArmed ? 0 : input.heli.aim);
  else if (gunner) gunnerCamera(dt, uiOpen() ? 0 : input.foot.lookX, uiOpen() ? 0 : input.foot.lookY);
  else if (tankCam) tankCamera(dt, tankCam);
  else if (driving && driveGun) rideCamera(car, 0);
  else if (driving) carCamera(dt, uiOpen() ? 0 : input.drive.lookX, uiOpen() ? 0 : input.drive.lookY, !uiOpen() && input.drive.lookBack, car, cabEye());
  else if (ride && riding) rideCamera(ride, riding.seat);
  else if (walking) {
    car.showBody(true);
    if (tumble) {
      // Tumbling: the camera follows the body from behind and above, the way it was thrown.
      walker.pilot.hideHead = false;
      tumble.torso(footAt);
      footDir.set(tumbleVel.x, 0, tumbleVel.z).normalize();
      footEye.copy(footAt).addScaledVector(footDir, -4.5);
      footEye.y += 2.4;
      tumbleCam.lerp(footEye, Math.min(1, dt * 4));
      footEye.copy(tumbleCam);
    } else if (walkerDeadFor === null) walker.camera(dt, footEye, footAt);
    else {
      // Dead: the camera stays put, looking down at where you fell, or in a
      // zombie run follows a teammate who's still up, from behind and above.
      walker.pilot.hideHead = false;
      footEye.copy(walker.cam);
      footAt.copy(walker.pos);
      if (horde.active && coop.active) {
        spectateList.length = 0;
        coop.zombiePlayers(spectateList);
        const mate = spectateList[0];
        if (mate) {
          footAt.copy(mate.at);
          footAt.y += 1.2;
          spectateCam.set(mate.at.x - 5, mate.at.y + 4.5, mate.at.z - 5);
          footEye.copy(spectateCam);
        }
      }
    }
    rig.look(footEye, footAt, aimFov(walker.firstPerson), -walker.lean * 0.16);
  } else {
    car.showBody(true);
    rig.update(shown, dt);
  }
  for (const h of helis) updateDoorGun(dt, h);
  footGun(dt, tankCam ? { ...input.foot, fire: false, aim: false, gunStep: 0, gunPick: -1 } : driveGun ? { ...input.foot, fire: input.drive.fire, aim: input.drive.aim, gunStep: 0, gunPick: -1 } : input.foot, input.pad);
  if (tankCam) crosshair.update(dt, !uiOpen() && tankCam.kind !== 'robot', 5, false);
  updateRadar();
  heliWeapons(dt, input);
  // Your parachute, over you while it's open.
  canopyOpen = walking && walker.chute === 'open' ? Math.min(1, canopyOpen + dt * 2.5) : 0;
  canopy.open(canopyOpen);
  if (canopyOpen > 0) {
    canopy.group.position.copy(walker.pilot.pos);
    canopy.group.rotation.y = -walker.pilot.heading;
  }
  gunFx.update(dt);
  wildlife?.update(dt, strike.people, rig.camera.position);
  {
    // The Coach and Horses' chatter and jukebox: audible from about 35 m, muffled until you're inside.
    const a = -PARADE.headingDeg * (Math.PI / 180);
    const dx = rig.camera.position.x - PARADE.x;
    const dz = rig.camera.position.z - PARADE.z;
    const lx = dx * Math.cos(a) - dz * Math.sin(a) - PUB_AT;
    const lz = dx * Math.sin(a) + dz * Math.cos(a) - 1.5;
    const inside = Math.abs(lx) < 8.5 && lz > -7 && lz < 7 && rig.camera.position.y - terrainHeight(rig.camera.position.x, rig.camera.position.z) < 6;
    const d = Math.max(0, Math.hypot(lx, lz) - 9);
    sound.pubAmbience(horde.active ? 0 : inside ? 1 : Math.max(0, 1 - d / 26) * 0.6, inside);
  }
  if (tutorial.active && crashedFor === null && aftermath === null && !uiOpen() && !walking) {
    const passed = tutorial.update({ drone, altitude: shown.pos.y - currentSpawn().y, grounded: grounded(), gate: gatePassed, dt });
    if (passed) sound.beep('lap');
  }
  // In a car (yours at the wheel, or riding), the others see you sat in it.
  trackVehicleHp();
  const seat = race.active || robotHome ? null : driving ? { car: coop.me, index: 0 } : riding ? { car: riding.car, index: riding.seat } : null;
  const hpNet = Math.max(0, Math.ceil(walkerHp));
  const onFoot = (walking || robotHome) && walkerDeadFor === null ? { pilot: walker.pilot, died: null, by: 0, tumble: tumble ? tumbleVel : null, seat: null, hp: hpNet } : seat ? { pilot: walker.pilot, died: null, by: 0, tumble: null, seat, hp: hpNet } : null;
  const footNet = walkerDied ? { pilot: walker.pilot, died: walkerDied, by: walkerKiller, head: walkerHeadshot, shot: walkerDiedShot, tumble: null, seat: null } : onFoot;
  walkerDied = null;
  // Your car, for the others to see (and be hit by) while you're driving it or out of it on foot.
  const carNet = (driving || walking || riding || flying || gunner) && !carGone
    ? { pos: car.pos, quat: car.leans ? carQuat.copy(car.drawnQuat) : carQuat.setFromAxisAngle(UP, -car.heading), up: gunUp, special: trickPart, damage: carWear, model: carId(), colour: settings.car.colour, speed: car.speed, turret: car.turretYaw, lamps: (car.lampState.brake > 0.3 ? 1 : 0) + (car.lampState.reverse ? 2 : 0) + (car.lampState.lights ? 4 : 0) }
    : null;
  coop.showTags(!sniper.active && !duel.active);
  coop.update(dt, { pos: shown.pos, quat: shown.quat, visible: crashedFor === null && aftermath === null && !driving && !walking && !riding && !flying && !gunner, look: netLook() }, footNet, carNet);
  if (aftermath) aftermathCamera(aftermath);
  if (onTitle) titleCamera(now / 1000);
  map.update(now / 1000, dt, rig.camera.position, aftermath ? aftermath.at : flying || gunner ? heli.pos : driving ? car.pos : ride ? ride.pos : walking ? walker.pos : shown.pos);
  updateDoors(dt);

  drawStatic();
  if (menu.page?.layout === 'dossier') dossier.show(menu.selected, strike.specialTargets());
  else dossier.hide();
  const inHangar = menu.page?.layout === 'hangar';
  // The brightest muzzle flash, explosion or missile motor this frame lights the scene.
  // The victory cutscene takes the camera.
  if (horde.victory.active) {
    const fov = horde.victory.camera(vicEye, vicAt);
    rig.look(vicEye, vicAt, fov);
  } else if (horde.rising.active) {
    const fov = horde.rising.camera(vicEye, vicAt, 2.4);
    rig.look(vicEye, vicAt, fov);
  }
  flashLight.apply();
  // Paused (solo, menu open over the game): the world is frozen, so draw it
  // once and leave it on screen, rather than redrawing the same picture every
  // frame. That leaves the computer free for the menu and the music.
  const frozen = uiOpen() && !coop.active && !onTitle && !inHangar;
  music.home(menu.root?.layout === 'title', settings.musicInFlight);
  // Anything changed in the menu (night, graphics, ...): draw the paused picture again.
  if (menu.version !== frozenMenu) {
    frozenMenu = menu.version;
    frozenDrawn = false;
  }
  perf.drawing();
  if (race.on) race.on.render();
  else if (inHangar) {
    previewVehicle();
    hangar.render(renderer, dt);
  } else if ((!frozen || !frozenDrawn) && !skip.world && !menu.covers) {
    viewPass.lightLevel = settings.graphics.night || zombieNight ? 0.3 : 1;
    viewPass.sync(rig.camera, viewFov);
    rig.camera.updateMatrixWorld();
    map.bankView.peek(rig.camera);
    map.behind.update(camAt.setFromMatrixPosition(rig.camera.matrixWorld), strike.vehicles, map.bankView.openings);
    showCarLamps(dt);
    map.bankView.begin(renderer, rig.camera, walking ? walker.pos : camAt);
    const gunInHand = () => {
      if (!horde.victory.active && !horde.rising.active && !skip.gun) viewPass.render(renderer);
    };
    if (nightVision.on) nightVision.render(renderer, scene, rig.camera, settings.graphics.night, now / 1000, gunInHand);
    else {
      bloom.draw(zombieNight ? 'zombies' : settings.graphics.night ? 'town' : null, () => {
        renderer.render(scene, rig.camera);
        gunInHand();
      });
    }
    map.bankView.end(renderer, rig.camera);
  }
  perf.drawn();
  frozenDrawn = frozen;
  osd.setVisible(!inHangar && aftermath === null && !onTitle);
  osd.update({
    job: heist.phase !== 'off',
    drone,
    throttle: input.throttle,
    camera: rig.mode,
    fps,
    resolution: settings.graphics.autoRes ? autoRes.scale : 1,
    race: map.race,
    simTime,
    flightTime,
    altitude: shown.pos.y - currentSpawn().y,
    soundOff: !sound.running,
    heli: flying || gunner ? { kmh: heli.speed * 3.6, alt: heli.pos.y - strike.floorBelow(heli.pos), rotor: heli.spool, gunner, weapons: gunner ? (cabinSeat >= 0 ? 'IN THE BACK' : 'DOOR GUN') : heli.kind === 'lifter' ? (heli.lit ? 'RAMP UP' : 'RAMP DOWN') : !heli.armed ? (heli.lit ? 'SEARCHLIGHT ON' : 'SEARCHLIGHT OFF') : !heliArmed ? 'WEAPONS OFF' : rocketReload > 0 ? `ROCKETS RELOADING ${Math.ceil(rocketReload)}` : `ROCKETS ${rocketsLeft}` } : null,
    car: driving
      ? { kmh: car.kmh, view: carView === 'bonnet' ? 'BONNET' : 'CHASE', canGetOut: !race.active, ammo: car.isTank ? armsLine(car) : driveGun ? ammoLine() : undefined, tank: car.isTank, arms: armsHelp(car), trick: trickHelp(), name: traits(car.kind).borrowed ? config.cars[carId()].label.toUpperCase() : undefined, hp: traits(car.kind).borrowed || car.isTank ? Math.max(1, Math.ceil((vehicleHp / vehicleMax()) * 100)) : undefined, bus: car.kind === 'bus' }
      : ride && riding
        ? { kmh: Math.abs(ride.forwardSpeed) * 3.6, view: carView === 'bonnet' ? 'SEAT' : 'CHASE', canGetOut: true, passenger: riding.car, tank: inTank() === 'gunner', arms: armsHelp(ride), ammo: inTank() === 'gunner' ? armsLine(ride) : ammoLine(), hp: Math.max(0, Math.ceil(walkerHp)) }
        : null,
    foot: walking ? { kmh: walker.speed * 3.6, view: walker.view === 'first' ? 'FIRST PERSON' : 'THIRD PERSON', dead: walkerDeadFor !== null, hp: Math.max(0, Math.ceil(walkerHp)), ammo: ammoLine(), magSize: !bladeOut() && Number.isFinite(gun.magSize) ? gun.magSize : undefined, blade: bladeOut() } : null,
    hint: useHint(duel.fighting ? '' : warehouse.active ? warehouse.hud : flying || gunner || driving || ride || race.active || sniper.fighting || walkerDeadFor !== null || tumble ? '' : bossNear() && gun.ads < 0.5 ? 'AIM YOUR GUN AT BOSS TO ROB HIM' : heist.prompt ? heist.prompt : doorFirst(door) ? doorHint(door) : heliGap() < HELI_REACH ? (heliSeat() === 'gunner' ? 'D-PAD ↑ / F: DOOR GUN' : heliSeat() === 'cabin' ? 'D-PAD ↑ / F: RIDE IN THE BACK' : heli.kind === 'lifter' ? 'D-PAD ↑ / F: FLY THE TRANSPORT' : 'D-PAD ↑ / F: FLY THE HELICOPTER') : nearCar() ? (car.kind === 'bus' ? 'D-PAD ↑ / F: DRIVE THE BUS' : 'D-PAD ↑ / F: GET IN THE CAR') : offroaderGap() < config.driving.enterDistance ? 'D-PAD ↑ / F: TAKE THE OFF-ROADER' : rideHint() || doorHint(door)),
    round: sniper.osdLine() ?? horde.osdLine() ?? (heist.phase !== 'off' ? `BANK JOB · ${heist.difficulty.toUpperCase()}` : null),
    // The race line instead of the strike tally while the bomb is off or made safe (tutorial).
    strike:
      bombId() === 'none' || tutorial.active
        ? null
        : { bomb: currentBomb().label, ...strike.totals },
    coop: coop.osdLine,
    switches: switchPanel(),
  });
  heistHud.update(heist, uiOpen() || inHangar, rig.camera);
  bagViews[0]!.update(heist.bag.lots && heist.active && walking && walkerDeadFor === null && !tumble && walker.view !== 'first' ? walker.pilot.frames[P.torso]! : null, heist.bag.kg / HEIST.bag.max);
  for (let n = 1; n < bagViews.length; n++) {
    const c = coop.active && n !== coop.me ? heist.crew.find((x) => x.n === n) : undefined;
    bagViews[n]!.update(c?.lots ? (coop.bodyOf(n)?.frames[P.torso] ?? null) : null, (c?.kg ?? 0) / HEIST.bag.max);
  }
  weaponBar.update(uiOpen() || inHangar || !(walking || riding) || walkerDeadFor !== null);
  updateMinimap(dt, uiOpen() || inHangar || onTitle || aftermath !== null || crashedFor !== null, herePos());
  prompt.update(input.pad, !sound.running);
  tester.update(input);
  perf.end();
  requestAnimationFrame(frame);
}

/** Everything you might still be hearing from the town, off. */
function quietWorld(): void {
  sound.update(SILENT, 0);
  sound.setEngine(null);
  sound.setHelicopter(null);
  sound.setSiren(null);
  sound.setBell(null);
  sound.setDrill(null);
  sound.pubAmbience(0, false);
}

// In another tab nothing runs, so whatever was sounding would be stuck on one note: hush until you're back.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  quietWorld();
  race.on?.hush();
});

let raceStill = false;
/** One frame of a race: its cars, its circuit, its display, and nothing else in the game. */
function raceFrame(dt: number, input: ControlState): void {
  const open = uiOpen();
  const still = open && !coop.active;
  race.update(still ? 0 : dt, input, open);
  music.home(false);
  if (menu.version !== frozenMenu) {
    frozenMenu = menu.version;
    raceStill = false;
  }
  perf.drawing();
  // (Paused: drawn once and left.)
  if (race.on && !(still && raceStill)) race.on.render();
  perf.drawn();
  raceStill = still;
  frozenDrawn = false;
  osd.setVisible(false);
  prompt.update(input.pad, !sound.running);
  tester.update(input);
}

const blips: Blip[] = [];
const radarOut: number[] = [];
const teamOut: { x: number; z: number; player: number }[] = [];
const RADAR_KINDS = ['foe', 'armour', 'heli', 'special', 'vip'] as const;
const zombieDots: { x: number; z: number }[] = [];
const lookDir = new Vector3();
/** Where you are: on foot, in a car (yours or a ride), the helicopter, or the drone. */
function herePos(): Vector3 {
  const ride = rideCar();
  return flying || gunner ? heli.pos : driving ? car.pos : ride ? ride.pos : walking ? walker.pos : shown.pos;
}
function mapYou(): { x: number; z: number; heading: number } {
  const p = herePos();
  rig.camera.getWorldDirection(lookDir);
  return { x: p.x, z: p.z, heading: Math.atan2(lookDir.x, -lookDir.z) };
}
function mapMarks(): BigMapMark[] {
  const out: BigMapMark[] = [
    { x: car.pos.x, z: car.pos.z, kind: 'car' as const, label: 'CAR' },
    ...helis.map((h) => ({ x: h.pos.x, z: h.pos.z, kind: 'heli' as const, label: h.kind === 'police' ? 'POLICE HELI' : 'HELI' })),
    { x: SPOONS.x, z: SPOONS.z, kind: 'place' as const, label: 'SPOONS' },
    { x: WAREHOUSE.x, z: WAREHOUSE.z, kind: 'place' as const, label: 'WAREHOUSE' },
    { x: BASE.x, z: BASE.z, kind: 'place' as const, label: 'BASE' },
    { x: POLICE_STATION.x, z: POLICE_STATION.z, kind: 'place' as const, label: 'POLICE' },
    { x: DOWNTOWN.mid, z: DOWNTOWN.south - 35, kind: 'place' as const, label: 'DOWNTOWN' },
  ];
  // Live: zombies, objectives and power-ups in a run, and your team.
  horde.mapMarks(out);
  if (coop.active && !sniper.fighting && !duel.fighting) {
    coop.teamBlips(teamOut);
    for (const t of teamOut) out.push({ x: t.x, z: t.z, kind: 'team', label: `P${t.player}` });
  }
  return out;
}

/** The mini map round `at` (you: on foot, in a car or the drone), turned the way the camera looks. */
function updateMinimap(dt: number, hidden: boolean, at: Vector3): void {
  // The waypoint: its beam, the distance readout, and cleared once you get there.
  const wp = bigMap.waypoint;
  if (wp && Math.hypot(wp.x - at.x, wp.z - at.z) < 12) {
    bigMap.waypoint = null;
    osd.flash('WAYPOINT REACHED');
  }
  beacon.visible = !!bigMap.waypoint;
  if (bigMap.waypoint) beacon.position.set(bigMap.waypoint.x, terrainHeight(bigMap.waypoint.x, bigMap.waypoint.z) + 80, bigMap.waypoint.z);
  bigMap.showReadout(at.x, at.z, !hidden);
  if (hidden || !settings.graphics.minimap) {
    minimap.hide();
    return;
  }
  if (bigMap.waypoint) blips.push({ x: bigMap.waypoint.x, z: bigMap.waypoint.z, kind: 'waypoint' });
  // Further out the faster you go: on foot, in a car, in the air.
  const range = walking ? 120 : driving || riding ? 200 : flying || gunner ? 340 : 260;
  blips.length = 0;
  strike.radar(at, range * 1.05, radarOut);
  for (let i = 0; i + 2 < radarOut.length; i += 3) {
    blips.push({ x: radarOut[i]!, z: radarOut[i + 1]!, kind: RADAR_KINDS[radarOut[i + 2]!] ?? 'foe' });
  }
  police.blips(at, range, (x, z, big) => blips.push({ x, z, kind: big ? 'policeCar' : 'police' }));
  if (horde.active) {
    horde.positions(zombieDots);
    for (const d of zombieDots) if (Math.abs(d.x - at.x) < range && Math.abs(d.z - at.z) < range) blips.push({ x: d.x, z: d.z, kind: 'foe' });
    horde.objectiveSpots(objectiveDots);
    for (const d of objectiveDots) blips.push({ x: d.x, z: d.z, kind: 'special', label: 'OBJ' });
  }
  // Your team (not in a sniper battle: the other player there is who you're hunting).
  if (coop.active && !sniper.fighting && !duel.fighting) {
    coop.teamBlips(teamOut);
    for (const t of teamOut) blips.push({ x: t.x, z: t.z, kind: 'team', label: `P${t.player}` });
  }
  // Landmarks.
  blips.push({ x: SPOONS.x, z: SPOONS.z, kind: 'place', label: 'SPOONS' });
  blips.push({ x: BANK.x, z: BANK.z, kind: 'place', label: 'BANK' });
  const drop = heist.dropOff;
  if (drop) blips.push({ x: drop.x, z: drop.z, kind: 'special', label: 'DROP' });
  blips.push({ x: POLICE_STATION.x, z: POLICE_STATION.z, kind: 'place', label: 'POLICE' });
  // Your car, where you left it.
  if (walking) blips.push({ x: car.pos.x, z: car.pos.z, kind: 'car' });
  // The helicopters you can fly, wherever they've been left.
  if (!flying && !gunner && !sniper.fighting) for (const h of helis) if (!h.wrecked) blips.push({ x: h.pos.x, z: h.pos.z, kind: 'car' });
  rig.camera.getWorldDirection(lookDir);
  minimap.show({ x: at.x, z: at.z, fx: lookDir.x, fz: lookDir.z, range, night: settings.graphics.night, blips }, dt);
}

/** Analogue static: a crash, or the moment the drone's own feed dies in a strike. */
function drawStatic(): void {
  if (crashedFor !== null) crashFx.draw(Math.min(1, crashedFor / config.crash.respawnDelay));
  else if (aftermath && aftermath.t < sc.feedLossSec) crashFx.draw((0.25 * aftermath.t) / sc.feedLossSec);
  else crashFx.hide();
}

/** The title menu's camera: a slow, high circle over the map. */
function titleCamera(t: number): void {
  const a = t * 0.035;
  camFrom.set(-30 + Math.sin(a) * 210, 85, -110 + Math.cos(a) * 210);
  camAt.set(-30 + Math.sin(a + 0.9) * 40, 8, -110 + Math.cos(a + 0.9) * 40);
  rig.look(camFrom, camAt);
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
  horde.blast(at, bomb.radius, coop.me || 1);
  police.blast(at, bomb.radius, 0);
  wildlife?.scare(at, true);
  sound.explosion(bomb.fireball);
  rumble(pad, 1, 1, 700);
  accumulator = 0;
  prev.copy(drone.state);
  drone.disarm();
  // The feed dies either way; the aftermath takes over if the bomb got anything.
  crashedFor = 0;
  if (result && bomb.radius > 0) blastScenery(at, bomb, true);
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

/** Your rounds or missile wrecked something (or someone): say what. */
function weaponStrike(r: StrikeResult, missile: boolean, by: string = missile ? 'Homing launcher' : gun.weapon.label): void {
  if (r.civilians + r.specials.length) policeCrime('murder');
  if (r.vehicles.some((v) => v.includes('POLICE'))) policeCrime('wreckPoliceCar');
  const hit = recentHit();
  if (r.specials[0]) {
    punchLanded(r, false, false, [by, 'KILL CONFIRMED']);
    return;
  }
  if (r.blimp === 'destroyed') blimpDown();
  else if (r.vehicles.length) osd.flash(`${r.vehicles.join(' + ')} DESTROYED  +${r.points}${hit ? `\n${Math.round(hit.dist)} M` : ''}`, 2.5);
  else if (hitAnything(r)) osd.flash(strikeSummary(r), 2);
}

/** Another pilot's bomb went off: hear it (quieter far away) and see what it got on the OSD. */
function otherStrike(result: StrikeResult, at: Vector3, bomb: BombSpec, player: number): void {
  if (bomb.fireball > 0) sound.explosion(bomb.fireball, 1 / (1 + at.distanceTo(rig.camera.position) / 60));
  // Out on foot, you're as easy a kill as anyone else in the street.
  if (walking && walkerDeadFor === null && !tumble && strike.blastKills(at, bomb, walker.pilot.chest(footFist))) {
    walkerKilled(`KILLED BY P${player}`, at, config.strike.throwSpeed, player);
  }
  vehicleBlast(at, bomb, `KILLED BY P${player}`, player);
  horde.blast(at, bomb.radius, player);
  police.blast(at, bomb.radius, bomb === config.bombs.missile || bomb === config.bombs.pump ? player : 0);
  if (result.blimp === 'destroyed') blimpDown();
  else if (hitAnything(result)) osd.flash(`P${player} STRIKE  ${strikeSummary(result)}`, 3);
}

/**
 * A bomb or missile went off by the vehicle you're in: close enough and the
 * vehicle goes up (your car burns out, the helicopter comes down) and you're
 * killed with it.
 */
function vehicleBlast(at: Vector3, bomb: BombSpec, message: string, by = 0): void {
  if (walkerDeadFor !== null || tumble) return;
  const centre = new Vector3();
  if (flying || gunner) heli.local(0, 1.5, 0, centre);
  else if (driving) car.local(0, car.height / 2, centre);
  else if (riding) {
    const rc = rideCar();
    if (!rc) return;
    rc.local(0, rc.height / 2, centre);
  } else return;
  const reach = at.distanceTo(centre) < bomb.radius * 0.55;
  if (!reach && !strike.blastKills(at, bomb, centre)) return;
  if (flying) {
    heli.wreck();
    return; // the crash takes the pilot (and the gunner) with it next frame
  }
  if (gunner) {
    heliCrashed();
    return;
  }
  // A tank's armour takes the blast: it only goes when its armour's worn through.
  const armour = traits(driving ? car.kind : (rideCar()?.kind ?? ''));
  if (armour.arms || armour.hp > 2000) {
    vehicleHp -= bomb.radius * 450;
    if (vehicleHp > 0) {
      sound.explosion(1.2, 0.8);
      osd.flash(`${config.cars[driving ? carId() : 'tank'].label.toUpperCase()} HIT  ARMOUR ${Math.max(0, Math.round((vehicleHp / vehicleMax()) * 100))}%`, 1.2);
      return;
    }
  }
  strike.wreckBlast(centre, 2.2);
  sound.explosion(2.2, 1);
  dieInVehicle(message, at, config.strike.throwSpeed, by, false, true);
}

/** Killed where you sit (car, passenger seat or helicopter): your body falls out beside it. `wreck` burns out your car. */
function dieInVehicle(message: string, from: Vector3, speed: number, by: number, head: boolean, wreck: boolean): void {
  const centre = new Vector3();
  if (flying || gunner) {
    heli.local(gunner ? 2.3 : -2.3, 0.5, -1.3, centre);
    if (flying) {
      flying = false;
      sendHeli();
    }
    leaveGunnerSeat();
  } else if (driving && robotHome) {
    // Only the robot's gone: you're stood where you left yourself.
    carWear = 2;
    car.setLook(carId(), 2);
    carGone = true;
    leaveRobot('ROBOT LOST');
    if (wreck) return;
    centre.copy(walker.pos).add(new Vector3(-1.6, 0, 0));
  } else if (driving) {
    car.local(0, 0, centre);
    driving = false;
    controls.zeroThrottle();
    if (wreck) {
      carWear = 2; // (a burnt-out wreck)
      car.setLook(carId(), 2);
      window.setTimeout(() => {
        if (driving || carWear < 2) return;
        carWear = 0;
        car.setLook();
      }, 20000);
    }
  } else if (riding) {
    rideCar()?.local(0, 0, centre);
    endRide();
  } else return;
  walker.place(centre.setY(terrainHeight(centre.x, centre.z)).add(new Vector3(1.6, 0, 0)), walker.yaw);
  setWalking(true);
  walkerKilled(message, from, speed, by, head);
}

/** e.g. "3 KIA  1 VEH". */
/** Your car ran someone down: say who (a special target gets their kill card, as with a bomb). */
function roadkill(r: StrikeResult): void {
  if (r.civilians + r.specials.length + r.vehicles.length) policeCrime('hitAndRun');
  if (r.specials[0]) {
    punchLanded(r, false, false, [config.cars[carId()].label, 'RUN DOWN CONFIRMED']);
    osd.flash(`${r.specials[0]} RUN DOWN`, 2.5);
    return;
  }
  osd.flash(r.charvas ? 'CHARVA ELIMINATED' : r.vips ? 'VIP RUN DOWN' : r.hostiles ? 'ROADKILL' : r.vehicles.length ? 'CYCLIST DOWN' : 'CIVILIAN HIT');
}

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
/** Someone got into your empty car and drove off in it. */
function carTaken(msg: { t: string; [k: string]: unknown }, from: number): void {
  if (msg.p !== coop.me || driving) return;
  carGone = true;
  car.setPresent(false);
  osd.flash(`P${from} TOOK YOUR CAR`, 2.5);
}

/** A tank, bus or police car you'd taken: back to your own. */
function returnBorrowed(): void {
  if (!borrowed()) return;
  settings.car.model = beforeTank;
  if (beforeTankColour !== null) settings.car.colour = beforeTankColour;
  saveSettings();
  car.setLook(beforeTank);
}

function respawn(): void {
  carBack();
  clearFeed();
  tutorial.respawned();
  // Fighting in Sniper Battle: back in your own pod.
  const pod = sniper.respawnPoint();
  if (pod) {
    putOnFoot(...pod);
    return;
  }
  drone.reset(currentSpawn());
  police.forget(coop.me || 1);
  returnBorrowed();
  parkCar();
  leaveGunnerSeat();
  flying = false;
  setWalking(false);
  driving = settings.car.startInCar && !tutorial.active;
  if (driving) drone.disarm();
  map.race.reset();
  flightTime = 0;
  prev.copy(drone.state);
  accumulator = 0;
  startOnFoot();
  rig.snap();
}

/** Hangar → Vehicle → On foot: step out of the parked car's driver door, ready to go. */
function startOnFoot(): void {
  if (!settings.car.startOnFoot || tutorial.active || race.active) return;
  driving = true;
  getOutOnFoot();
}

/** The rifle to carry: the bolt rifle in a Sniper Battle round, else your Armoury set-up. */
function rifleLoadout(): Loadout {
  // The warehouse: everyone carries the same rifle (see modes/rifleConfig).
  if (inArena) return RIFLE.loadout;
  if (!sniper.fighting) return myLoadout();
  return { ...myLoadout(), gun: 'sniper', optic: 'sniper', mag: 'std', laser: 'off' };
}

/** On foot at (x, y, z) facing `headingDeg`, with the drone parked just behind you (Sniper Battle). */
function putOnFoot(x: number, y: number, z: number, headingDeg: number): void {
  clearFeed();
  driving = false;
  leaveGunnerSeat();
  flying = false;
  const heading = (headingDeg * Math.PI) / 180;
  drone.reset({ x: x - Math.sin(heading) * 2.5, y: y + config.models[modelId()].half.y + 0.05, z: z + Math.cos(heading) * 2.5, headingDeg });
  drone.disarm();
  prev.copy(drone.state);
  accumulator = 0;
  flightTime = 0;
  gun.setLoadout(rifleLoadout());
  walker.place(footAt.set(x, y + 0.4, z), heading);
  setWalking(true);
  rig.snap();
}

/** One line for the Sniper Battle page: what's going on. */
function sniperStatus(): string {
  if (sniper.practice) return 'Practising';
  if (sniper.active) return sniper.side === null ? 'Watching a round' : `Round on: you’re P${sniper.side + 1}`;
  if (coop.active && coop.players.length > 1) return coop.isGuest ? 'Host starts the round' : 'Ready for a 1v1';
  return 'Solo: practice range';
}

/** The view's field of view (deg) with the rifle up: the sight's zoom first person, less zoom over the shoulder. */
function aimFov(first: boolean): number {
  return MathUtils.lerp(FOV, first ? gun.adsFov : Math.max(40, gun.adsFov + 8), gun.ads);
}

/** Your own car as something on the road for traffic to stop behind. */
const ownCarObstacle = { x: 0, z: 0, r: 1, player: true };
const camRay = new Vector3();
/** The chase or bonnet camera's shake after a crash (m), dying away. */
let carShake = 0;
/** Time since the last scrape sparks (s). */
let scrapeFor = 0;
const crashPaint = new Color();
const crashCentre = new Vector3();
/** When (ms) the last shove went to each road vehicle and each other player's car, so a long push isn't a flood. */
const shovedAt = new Map<string, number>();

/** How much a shove `push` (m/s) at `at` spins something whose middle is `centre` (rad/s, + clockwise from above). */
function shoveSpin(push: Vector3, at: Vector3, centre: Vector3): number {
  const rx = at.x - centre.x;
  const rz = at.z - centre.z;
  // A car-sized box's turning inertia per unit mass, about (length² + width²) / 12.
  return (push.x * -rz + push.z * rx) * 0.45;
}

/**
 * The car hit something in the last update: sparks (and glass and bits of
 * bodywork on a hard hit), a crunch and a shake, sparks while it scrapes
 * along a wall, and the shove it gives road traffic or another player's car.
 */
function carCrashed(dt: number): void {
  const imp = car.impact;
  scrapeFor += dt;
  if (!imp) return;
  crashPaint.set(paint(settings.car.colour));
  if (imp.speed > 1.5) {
    strike.carCrash(imp.at, imp.normal, imp.speed, crashPaint);
    if (driving || rideCar()) carShake = Math.max(carShake, Math.min(0.35, imp.speed * 0.02));
    if (imp.speed > 7) sound.crunch(Math.min(1, imp.speed / 22));
  } else if (imp.scrape > 3 && scrapeFor > 0.06) {
    scrapeFor = 0;
    strike.carCrash(imp.at, imp.normal, 0.5, crashPaint);
  }
  if (imp.push.lengthSq() < 0.04) return;
  const now = performance.now();
  const fresh = (key: string) => {
    if (now - (shovedAt.get(key) ?? -1e9) < 150) return false;
    shovedAt.set(key, now);
    return true;
  };
  const vi = strike.vehicleByHandle(imp.collider);
  if (vi >= 0 && fresh(`v${vi}`)) {
    const spin = shoveSpin(imp.push, imp.at, strike.vehicleCentre(vi, crashCentre));
    coop.knockVehicle(vi, imp.push.x, imp.push.z, (spin * 180) / Math.PI);
    return;
  }
  const player = coop.active ? coop.carByHandle(imp.collider) : 0;
  const centre = player ? coop.carCentre(player) : null;
  if (player && centre && fresh(`p${player}`)) coop.bumpCar(player, imp.push, shoveSpin(imp.push, imp.at, centre), imp.at, imp.speed);
}

/** Another player's car hit yours: it's shoved (and spun), with the sparks and bang on your side too. */
function carBumped(by: number, dv: Vector3, spin: number, at: Vector3, speed: number): void {
  if (!car.present || race.active) return;
  car.shove(dv, spin);
  crashPaint.set(paint(settings.car.colour));
  const normal = crashCentre.copy(dv).normalize();
  if (speed > 1.5) strike.carCrash(at, normal, speed, crashPaint);
  if (driving || rideCar()) {
    carShake = Math.max(carShake, Math.min(0.35, speed * 0.02));
    sound.impact(Math.min(1, speed / config.driving.hardHit));
    if (speed > 7) sound.crunch(Math.min(1, speed / 22));
    if (speed > 8) osd.flash(`RAMMED BY P${by}`, 1.5);
  }
}

/** Stop showing a crash or an aftermath. */
function clearFeed(): void {
  crashedFor = null;
  aftermath = null;
  pendingStrike = null;
  aftermathUi.hide();
  crashFx.hide();
}

/** In a warehouse match (against soldiers, or the Rifle 1v1). */
const inMatch = (): boolean => warehouse.active || duel.active;

function handleActions(pressed: Record<Action, boolean>, throttle: number, jump: boolean): void {
  // On foot, A is jump: it doesn't send you back to the pad (R on the keyboard still does).
  if (walking && jump) pressed = { ...pressed, reset: false };
  // A passenger can't put someone else's car back (get out first).
  if (riding && pressed.reset) changeSeat();
  if (riding) pressed = { ...pressed, reset: false };
  // In a warehouse match you stay in the warehouse: no going back to the pad, or out to the drone.
  if (inMatch()) {
    if ((pressed.reset || pressed.onFoot) && walkerDeadFor === null) osd.flash('NOT IN THE WAREHOUSE');
    pressed = { ...pressed, reset: false, onFoot: false };
  }
  // In a race there's only the car: back on the track, change the view, or the menu.
  if (race.active) {
    if (pressed.reset) race.on?.reset();
    if (pressed.camera) carView = carView === 'chase' ? 'bonnet' : 'chase';
    if (pressed.menu) menu.open(rootMenu);
    return;
  }
  // A while driving puts the car back by the spawn pad, and you stay in it.
  if (pressed.reset && driving && !aftermath) parkCar();
  else if (pressed.reset) respawn();
  if (aftermath) {
    if (pressed.arm) respawn(); // B skips the aftermath too
    return;
  }
  if (crashedFor !== null) return;
  if (walkerDeadFor !== null || tumble) {
    if (pressed.menu) menu.open(rootMenu);
    return;
  }
  if (driving && robotHome && (pressed.vehicle || pressed.onFoot)) leaveRobot('BACK WITH YOURSELF');
  else if (riding && (pressed.vehicle || pressed.onFoot)) leaveRide();
  else if ((flying || gunner) && (pressed.vehicle || pressed.onFoot)) exitHeli();
  else if ((pressed.vehicle || pressed.onFoot) && sniper.fighting) osd.flash('NOT IN SNIPER BATTLE');
  else if (pressed.vehicle && zDowned) {
    // Down: nothing to do but wait (or shoot).
  } else if (pressed.vehicle && walking && heist.canUse) {
    // Held, not pressed: the drill and the loot see to themselves (see heist.ts).
  } else if (pressed.vehicle && walking && horde.reviveTarget(walker.pos) >= 0) {
    reviveWho = horde.reviveTarget(walker.pos);
    reviveFor = 0;
  } else if (pressed.vehicle && walking && horde.tryBuy(walker.pos)) {
    // Bought ammo or a perk at a safe house (zombie mode).
  } else if (pressed.vehicle && walking && horde.tryRepair(walker.pos)) {
    // Nailing a board back onto a safe house's door or window (zombie mode).
  } else if (pressed.vehicle && walking && door >= 0 && (doorFirst(door) || (heliGap() >= HELI_REACH && !nearCar() && offroaderGap() >= config.driving.enterDistance && !rideHint()))) {
    moveDoor(door, !map.doors.isOpen(door), true);
  } else if (pressed.vehicle) {
    // (With a bank job on you stay on your feet: no flying the bag out.)
    if (driving) heist.active ? getOutOnFoot() : getOutOfCar();
    else getInCar();
  } else if (pressed.onFoot) {
    if (driving) getOutOnFoot();
    else if (walking && heist.active) osd.flash('NOT WITH A JOB ON');
    else if (walking) backToDrone();
    else if (nearCar()) {
      // From the drone parked by the car: out beside the car on foot.
      driving = true;
      getOutOnFoot();
      if (!walking) driving = false;
    } else {
      // Anywhere else: drop straight down from the drone onto the ground (or a roof)
      // below, with the drone set down beside you for later.
      const at = new Vector3(drone.state.pos.x, drone.state.pos.y, drone.state.pos.z);
      const face = walker.yaw;
      driving = false;
      drone.disarm();
      landOnFoot(at, face, new Vector3(), new Vector3(1, 0, 0));
      const g = walker.pilot.pos;
      drone.reset({ x: g.x + 1.4, y: g.y + 0.3, z: g.z, headingDeg: (face * 180) / Math.PI });
      prev.copy(drone.state);
      accumulator = 0;
    }
  }
  if (pressed.tester) tester.toggle();
  if (pressed.nightVision) {
    nightVision.on = !nightVision.on;
    osd.flash(nightVision.on ? 'NIGHT VISION ON' : 'NIGHT VISION OFF');
    sound.beep(nightVision.on ? 'arm' : 'disarm');
  }
  // Zombies always runs at night; the saved day/night choice comes back afterwards.
  if (horde.active !== zombieNight) {
    zombieNight = horde.active;
    wildlife?.show(!horde.active);
    map.setNight(zombieNight || settings.graphics.night);
    gunLight();
  }
  if (pressed.dayNight && horde.active) osd.flash('ZOMBIES IS ALWAYS AT NIGHT');
  else if (pressed.dayNight) {
    settings.graphics.night = !settings.graphics.night;
    saveSettings();
    map.setNight(settings.graphics.night);
    gunLight();
    osd.flash(settings.graphics.night ? 'NIGHT' : 'DAY');
  }
  if (pressed.menu) menu.open(rootMenu);
  if (flying && pressed.camera) {
    if (heli.armed) {
      heliArmed = !heliArmed;
      osd.flash(heliArmed ? 'WEAPONS ON' : 'WEAPONS OFF', 1.2);
      sound.beep(heliArmed ? 'arm' : 'disarm');
    } else {
      heli.lit = !heli.lit;
      if (heli.kind === 'lifter') {
        osd.flash(heli.lit ? 'RAMP UP' : 'RAMP DOWN', 1.2);
        sound.door(0.7, !heli.lit, true);
      } else osd.flash(!heli.lit ? 'SEARCHLIGHT OFF' : settings.graphics.night ? 'SEARCHLIGHT ON' : 'SEARCHLIGHT ON  ·  FOR AFTER DARK', 1.4);
      sound.beep(heli.lit ? 'arm' : 'disarm');
    }
  }
  if (flying || gunner) return;
  if (driving || riding) {
    if (pressed.camera) carView = carView === 'chase' ? 'bonnet' : 'chase';
    if (pressed.angleMode && driving && !race.active) useTrick();
    return;
  }
  if (walking) {
    if (pressed.camera) walker.view = walker.view === 'third' ? 'first' : 'third';
    return;
  }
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
  if (pressed.angleMode && !walking) drone.angleMode = !drone.angleMode;
}


/** How far the chase camera is turned towards the way a slide is going (rad). */
let slideYaw = 0;

/**
 * Camera while driving. Chase: behind and above the car, following smoothly
 * (it swings round wide in a fast turn, like a car game's camera). Bonnet: low
 * on the bonnet, looking ahead. Y switches between them.
 */
function carCamera(dt: number, lookX: number, lookY: number, lookBack: boolean, v: CamCar, eye: Vector3 | null): void {
  car.showInterior(false);
  const d = config.driving;
  // Right stick: look round (up to ~150° either way) and up/down; let go and it swings back.
  // Clicking the right stick in (B on the keyboard) looks straight behind while held,
  // snapping round at once like a rear-view glance.
  const k = Math.min(1, dt * 7);
  const glance = lookBack !== lookingBack;
  lookingBack = lookBack;
  if (lookBack) {
    lookYaw = Math.PI;
    lookPitch += (0 - lookPitch) * k;
  } else {
    if (glance) lookYaw = 0;
    lookYaw += (lookX * 2.6 - lookYaw) * k;
    lookPitch += (lookY * 0.45 - lookPitch) * k;
  }
  // In bonnet view the body is hidden: the camera sits where the driver's eyes
  // would be, and the car's own panels would otherwise fill the screen.
  // (The bus is modelled inside too, so there you see the real thing.)
  const bus = v.kind === 'bus';
  v.showBody(carView === 'chase' || bus || v.insideModelled);
  if (carView === 'bonnet') {
    // From the driver's seat (or a passenger's): turn your head.
    if (eye) {
      carFrom.copy(eye);
      v.local(30, 0, carAt).sub(v.local(0, 0, carCentre)).add(eye);
      carAt.y -= bus ? 4 : 0.3; // (down over the bus's dash)
    } else {
      v.local(0.3, v.height * 0.85, carFrom);
      v.local(30, v.height * 0.75, carAt);
    }
    carAt.sub(carFrom).applyAxisAngle(UP, -lookYaw).add(carFrom);
    carAt.y += lookPitch * 30;
    carCam.copy(carFrom);
  } else {
    // Behind the car, swung round it by the right stick. Pulling the stick
    // down lifts the camera up over the car into a near top-down view.
    const top = Math.max(0, Math.min(1, -lookPitch / 0.45));
    v.local(0, v.height * 0.7, carCentre);
    v.local(-(bus ? 15 : d.chaseBack) * (1 - 0.75 * top), d.chaseUp + v.height * (bus ? 0.85 : 0.5) + top * (bus ? 22 : 16), carFrom);
    // In a slide it looks part of the way towards where you're really going, not just where the nose points.
    const going = v === car && car.speed > 4 && !lookBack ? Math.max(-0.5, Math.min(0.5, Math.atan2(car.side, car.speed) * 0.55)) : 0;
    slideYaw += (going - slideYaw) * Math.min(1, dt * 5);
    const round = -lookYaw - slideYaw;
    carFrom.sub(carCentre).applyAxisAngle(UP, round).add(carCentre);
    carFrom.y = Math.max(carFrom.y, terrainHeight(carFrom.x, carFrom.z) + 1);
    // Never behind a wall: pulled in towards the car if something's between them.
    const back = camRay.copy(carFrom).sub(carCentre);
    const reach = back.length();
    if (reach > 0.5) {
      const wall = collision.rayStatic(carCentre, back.divideScalar(reach), reach);
      if (wall !== null) carFrom.copy(carCentre).addScaledVector(back, Math.max(0.8, wall - 0.4));
    }
    if (!carCamReady || glance) carCam.copy(carFrom);
    // (Quicker the faster you go, so the car doesn't run away from it.)
    else carCam.lerp(carFrom, 1 - Math.exp(-dt * (d.chaseFollow + (v === car ? Math.abs(car.speed) * 0.16 : 0))));
    // The camera trails behind where it should be: keep that out of walls too.
    const trail = camRay.copy(carCam).sub(carCentre);
    const far = trail.length();
    if (far > 0.5) {
      const wall = collision.rayStatic(carCentre, trail.divideScalar(far), far);
      if (wall !== null) carCam.copy(carCentre).addScaledVector(trail, Math.max(0.8, wall - 0.4));
    }
    v.local(4 * (1 - top) + 1.5 * top, v.height * 0.7, carAt);
    carAt.sub(carCentre).applyAxisAngle(UP, round).add(carCentre);
    carAt.y += Math.max(0, lookPitch) * 8;
  }
  carCamReady = true;
  if (carShake > 0.002) {
    const k = carShake;
    carCam.x += (Math.random() - 0.5) * k;
    carCam.y += (Math.random() - 0.5) * k;
    carCam.z += (Math.random() - 0.5) * k;
    carAt.y += (Math.random() - 0.5) * k * 2;
    carShake *= Math.exp(-dt * 7);
  } else carShake = 0;
  rig.look(carCam, carAt);
}

/** In a race (for the co-op hooks, which are made before it). */
function racing(): boolean {
  return race.active;
}

/** The driver's eyes in the bus's cab, for the seat view (null in anything else: the car's own guess is used). */
function cabEye(): Vector3 | null {
  if (car.kind !== 'bus') return null;
  return rideEye.set(0.5, 1.88, -3.82).applyMatrix4(car.frame(rideFrame));
}

/** What the driving camera follows: your car or the one you're riding in. */
interface CamCar {
  local(forward: number, up: number, out: Vector3): Vector3;
  readonly height: number;
  readonly kind: string;
  showBody(on: boolean): void;
  readonly insideModelled: boolean;
}

/** The other player's car you're riding in (null when you're not, or it's gone). */
function rideCar(): RemoteCar | null {
  return riding && coop.active ? coop.carOf(riding.car) : null;
}

/** A car you can shoot out of: the one you're riding in, or your own while you aim or fire from the wheel. */
type GunCar = Pick<RemoteCar, 'tracked' | 'frame' | 'local' | 'height' | 'kind' | 'forwardSpeed' | 'colliderHandle' | 'insideModelled' | 'showBody' | 'showInterior'>;
/** At the wheel with the gun out (LB to aim, RB to fire), and how long since you last held either. */
let driveGun = false;
let driveGunIdle = 0;
function gunCar(): GunCar | null {
  return rideCar() ?? (driving && driveGun ? car : null);
}

/**
 * At the wheel: holding LB (right mouse) brings the gun up out of the window
 * and the camera round over your shoulder; RB (left mouse) fires, from the
 * hip if you aren't aiming. The gun goes away a moment after you let go.
 */
function updateDriveGun(dt: number, d: ControlState['drive']): void {
  const can = driving && !car.isTank && !uiOpen() && !race.active && crashedFor === null && aftermath === null && walkerDeadFor === null;
  const held = can && (d.aim || d.fire);
  driveGunIdle = held ? 0 : driveGunIdle + dt;
  const on = can && (held || (driveGun && (driveGunIdle < 0.8 || gun.ads > 0.05)));
  if (on && !driveGun) {
    // Out comes the gun, pointing where the car's going.
    car.frame(rideFrame);
    const ahead = footDir.set(0, 0, -1).transformDirection(rideFrame);
    walker.yaw = Math.atan2(ahead.x, -ahead.z);
    walker.pitch = 0.02;
    rideYaw = null;
  }
  if (!on && driveGun) {
    rideYaw = null;
    car.showBody(true);
    car.showInterior(false);
    walker.pilot.aiming = false;
    carCamReady = false;
  }
  driveGun = on;
}

/** On foot (or flying) beside another player's car: who it is, if you're close enough to get in. */
function rideNear(): number {
  if (!coop.active || race.active || crashedFor !== null || aftermath !== null || driving || riding) return 0;
  if (walking && (walkerDeadFor !== null || tumble)) return 0;
  const me = walking ? walker.pilot.chest(footAt) : drone.state.pos;
  const near = coop.nearestCar(me);
  return near && near.distance < config.driving.enterDistance ? near.player : 0;
}

/** The rifle's magazine for the OSD. */
function ammoLine(): string {
  if (bladeOut()) return 'KATANA  READY';
  return gun.reloading > 0 ? `${gun.weapon.short}  RELOADING` : `${gun.weapon.short}  ${String(gun.mag).padStart(2, '0')} / ${Number.isFinite(gun.reserve) ? gun.reserve : '∞'}`;
}

/**
 * The panel of switching buttons on the left of the screen: what you are now
 * (drone, on foot, driving, passenger) and the buttons to the others and for
 * the view. Rows you can't use yet (too far from the car) are greyed out.
 */
function switchPanel(): OsdInfo['switches'] {
  if (!settings.graphics.prompts || uiOpen()) return null;
  if (crashedFor !== null || aftermath !== null || walkerDeadFor !== null || tumble) return null;
  const F = 'D-PAD ↑ / F';
  const G = 'D-PAD → / G';
  const Y = 'Y / C';
  const crouchRow = { keys: 'B / X', label: walker.proned ? 'CROUCH · HOLD: STAND UP' : walker.crouched ? 'STAND UP · HOLD: PRONE' : 'CROUCH · HOLD: PRONE', ok: true };
  if (sniper.fighting) {
    return { now: 'SNIPER', rows: [{ keys: Y, label: walker.view === 'first' ? 'THIRD PERSON' : 'FIRST PERSON', ok: true }, crouchRow, { keys: 'R', label: 'BACK TO YOUR POD', ok: true }, { keys: '—', label: 'NO SWITCHING IN SNIPER BATTLE', ok: false }] };
  }
  if (riding) {
    return {
      now: 'PASSENGER',
      rows: [
        { keys: G, label: 'GET OUT ON FOOT', ok: true },
        { keys: 'A / R', label: 'CHANGE SEAT', ok: true },
        { keys: Y, label: carView === 'bonnet' ? 'CHASE VIEW' : 'SEAT VIEW', ok: true },
      ],
    };
  }
  if (flying || gunner) {
    const low = heli.landed || heli.pos.y - strike.floorBelow(heli.pos) < 3;
    return {
      now: gunner ? (cabinSeat >= 0 ? 'IN THE BACK' : 'DOOR GUNNER') : 'HELICOPTER',
      rows: [
        { keys: F, label: low ? 'GET OUT' : 'BAIL OUT (PARACHUTE)', ok: true },
        ...(gunner
          ? cabinSeat >= 0 ? [] : [{ keys: 'RT / L-CLICK', label: 'FIRE THE DOOR GUN', ok: true }]
          : [
              { keys: 'RT / ↑', label: heli.landed ? 'LIFT OFF' : 'CLIMB', ok: heli.spool > 0.95 },
              { keys: 'Y / C', label: heli.kind === 'lifter' ? (heli.lit ? 'RAMP DOWN' : 'RAMP UP') : !heli.armed ? 'SEARCHLIGHT' : heliArmed ? 'WEAPONS OFF' : 'WEAPONS ON', ok: true },
              ...(heliArmed
                ? [
                    { keys: 'RB / L-CLICK', label: 'CHAIN GUN', ok: heli.spool > 0.5 },
                    { keys: 'LB / R-CLICK', label: rocketReload > 0 ? `ROCKETS (RELOADING ${Math.ceil(rocketReload)})` : `ROCKETS (${rocketsLeft})`, ok: heli.spool > 0.5 && rocketReload <= 0 },
                  ]
                : []),
            ]),
      ],
    };
  }
  if (driving) {
    return {
      now: 'DRIVING',
      rows: [
        { keys: F, label: 'OUT TO THE DRONE', ok: true },
        { keys: G, label: 'OUT ON FOOT', ok: true },
        { keys: Y, label: carView === 'bonnet' ? 'CHASE VIEW' : 'BONNET VIEW', ok: true },
        ...(traits(car.kind).trick ? [{ keys: 'X / E', label: trickHelp(), ok: trickWait <= 0 }] : []),
        ...(car.isTank
          ? [
              { keys: 'R-STICK', label: car.kind === 'robot' ? 'LOOK ROUND' : 'AIM THE GUN', ok: true },
              ...(armsOf(car).main.kind === 'none' ? [] : [{ keys: 'RB / L-CLICK', label: `${armsOf(car).main.name}${cannonWait > 0 ? ' (RELOADING)' : ''}`, ok: cannonWait <= 0 }]),
              ...(armsOf(car).coax ? [{ keys: 'LB / R-CLICK', label: 'MACHINE GUN', ok: true }] : []),
            ]
          : [
              { keys: 'LB / R-CLICK', label: 'AIM OUT OF THE WINDOW', ok: !race.active },
              { keys: 'RB / L-CLICK', label: 'FIRE', ok: !race.active },
            ]),
      ],
    };
  }
  const near = nearCar();
  const offroad = offroaderGap() < config.driving.enterDistance;
  const ride = rideNear();
  const take = near || offroad || ride ? null : takeableNear();
  const takeLabel = take?.kind === 'bus' ? 'DRIVE THE BUS' : take ? `TAKE THE ${config.cars[TAKE_AS[take.kind] ?? 'hatch'].label.toUpperCase()}` : '';
  const heliNear = heliGap() < HELI_REACH;
  const carLabel = heliNear ? (heliSeat() === 'gunner' ? 'HELICOPTER GUNNER SEAT' : heliSeat() === 'cabin' ? 'RIDE IN THE BACK' : heli.kind === 'lifter' ? 'FLY THE TRANSPORT' : 'FLY THE HELICOPTER') : near ? (car.kind === 'bus' ? 'DRIVE THE BUS' : 'GET IN THE CAR') : offroad ? 'TAKE THE OFF-ROADER' : ride ? `RIDE WITH P${ride}` : take ? takeLabel : walking ? 'CAR (WALK UP TO IT)' : 'CAR (FLY UP TO IT)';
  if (walking) {
    return {
      now: 'ON FOOT',
      rows: [
        { keys: G, label: 'BACK TO THE DRONE', ok: true },
        { keys: F, label: carLabel, ok: heliNear || near || offroad || !!ride || !!take },
        { keys: Y, label: walker.view === 'first' ? 'THIRD PERSON' : 'FIRST PERSON', ok: true },
        crouchRow,
      ],
    };
  }
  return {
    now: 'DRONE',
    rows: [
      { keys: F, label: carLabel, ok: heliNear || near || offroad || !!ride || !!take },
      { keys: G, label: near ? 'ON FOOT' : 'ON FOOT (BY THE CAR)', ok: near },
      { keys: Y, label: rig.mode === 'fpv' ? 'CHASE CAM' : 'FPV CAM', ok: true },
    ],
  };
}

function rideHint(): string {
  const player = rideNear();
  if (player) return coop.hasDriver(player) ? `D-PAD ↑ / F: RIDE WITH P${player}` : `D-PAD ↑ / F: DRIVE P${player}'S CAR`;
  const take = takeableNear();
  return take?.kind === 'bus' ? 'D-PAD ↑ / F: DRIVE THE BUS' : take ? `D-PAD ↑ / F: TAKE THE ${config.cars[TAKE_AS[take.kind] ?? 'hatch'].label.toUpperCase()}` : '';
}

/** Another player took your car while you were out of it: it's theirs now, gone from yours until you respawn or take another. */
let carGone = false;
function carBack(): void {
  if (!carGone) return;
  carGone = false;
  car.setPresent(true);
}

/** Into another player's car: at the wheel if nobody's driving it (it becomes yours), else as a passenger in the first free seat. */
function rideWith(player: number): void {
  const empty = coop.carOf(player);
  if (empty && !coop.hasDriver(player)) {
    const { car: id, colour } = empty.look;
    const m = empty.frame(new Matrix4());
    const fwd = new Vector3(0, 0, -1).transformDirection(m);
    const at = new Vector3().setFromMatrixPosition(m);
    if ((CAR_IDS as string[]).includes(id)) settings.car.model = id;
    settings.car.colour = colour;
    saveSettings();
    carBack();
    car.setLook();
    car.park(at.x, at.z, (Math.atan2(fwd.x, -fwd.z) * 180) / Math.PI);
    coop.sendGame({ t: 'cx-take', p: player });
    drone.disarm();
    controls.zeroThrottle();
    setWalking(false);
    driving = true;
    carView = 'chase';
    carCamReady = false;
    osd.flash(`P${player}'S CAR TAKEN`, 2);
    sound.beep('arm');
    return;
  }
  const seat = coop.seatIn(player);
  if (seat < 0) {
    osd.flash(`P${player}'S CAR IS FULL`);
    sound.beep('error');
    return;
  }
  drone.disarm();
  controls.zeroThrottle();
  setWalking(false);
  riding = { car: player, seat };
  carCamReady = false;
  carView = 'chase';
  rideYaw = null;
  walker.pitch = -0.08;
  // Looking the way the car faces.
  const rc = coop.carOf(player);
  if (rc) {
    const ahead = footDir.set(0, 0, -1).transformDirection(rc.frame(rideFrame));
    walker.yaw = Math.atan2(ahead.x, -ahead.z);
  }
  osd.flash(`RIDING WITH P${player} · ${coop.carOf(player) ? seatLabel(coop.carOf(player)!.kind, seat) : ''}`, 1.5);
}

/**
 * Every frame while riding: keep your seat (if someone with a lower player
 * number took the same one at the same moment, move to a free one), and if
 * the car's gone (its driver took off in their drone, or left), you're
 * left standing where it was.
 */
function keepRide(): void {
  if (!riding) return;
  const rc = rideCar();
  if (!rc) {
    const player = riding.car;
    const at = walker.pilot.pos.clone();
    at.y += 0.6;
    landOnFoot(at, walker.yaw, new Vector3(), new Vector3());
    osd.flash(`P${player}'S CAR HAS GONE`, 2);
    return;
  }
  const seat = coop.seatIn(riding.car, riding.seat);
  if (seat < 0) {
    leaveRide();
    osd.flash(`P${riding ? riding.car : ''}'S CAR IS FULL`);
    return;
  }
  riding.seat = seat;
}

/** Riding: move to the next free seat (not the driver's), round the car. */
function changeSeat(): void {
  const rc = rideCar();
  if (!riding || !rc) return;
  const n = carSeats(rc.kind).length;
  for (let k = 1; k < n; k++) {
    const i = ((riding.seat - 1 + k) % (n - 1)) + 1;
    if (coop.seatIn(riding.car, i) === i) {
      riding.seat = i;
      carCamReady = false;
      osd.flash(seatLabel(rc.kind, i), 1.5);
      sound.beep('arm');
      return;
    }
  }
  osd.flash('NO FREE SEAT');
  sound.beep('error');
}

/** Out of the car you're riding in, on your side of it (the other side if that's against a wall), moving or not. */
function leaveRide(): void {
  const rc = rideCar();
  if (!riding || !rc) return;
  const seat = carSeats(rc.kind)[riding.seat];
  rc.frame(rideFrame);
  const bus = rc.kind === 'bus';
  const z = bus ? -4.14 : seat ? seat.hip[2] : 0;
  let side = bus || (seat && seat.hip[0] < 0) ? -1 : 1;
  const centre = new Vector3(0, 0.9, z).applyMatrix4(rideFrame);
  const across = new Vector3(1, 0, 0).transformDirection(rideFrame);
  across.y = 0;
  across.normalize();
  const out = rc.halfWidth + 0.55;
  const blocked = (s: number) => (collision.rayStatic(centre, footDir.copy(across).multiplyScalar(s), out + 0.4) ?? Infinity) < out + 0.4;
  if (blocked(side) && !blocked(-side)) side = -side;
  const at = centre.clone().addScaledVector(across, side * out);
  const ahead = new Vector3(0, 0, -1).transformDirection(rideFrame);
  const heading = Math.atan2(ahead.x, -ahead.z);
  const moving = new Vector3(ahead.x, 0, ahead.z).normalize().multiplyScalar(rc.forwardSpeed);
  landOnFoot(at, heading, moving, across.multiplyScalar(side));
}

/** How fast you're moving, for the rifle's spread: on foot, or a quarter of the speed of the car you're riding in. */
function gunSpeed(): number {
  const ride = gunCar();
  return ride ? Math.abs(ride.forwardSpeed) * 0.25 : walker.speed;
}

/** The collider your rounds pass through: the car you're shooting out of. */
function shotIgnore(): number {
  return gunCar()?.colliderHandle ?? -1;
}

const ownCentre = new Vector3();
const ownFrame = new Matrix4();
const rayFrom = new Vector3();
/**
 * A shot's ray that passes through the vehicle you're shooting from: its
 * other parts, and the people sat in it (you included), don't stop it.
 */
function ownRay(from: Vector3, dir: Vector3, max: number, ignore: number): ReturnType<CollisionWorld['rayHit']> {
  const ride = flying || gunner ? null : gunCar();
  let radius = 0;
  if (flying || gunner) {
    heli.local(0, 1.5, 0, ownCentre);
    radius = 7.5;
  } else if (ride) {
    ownCentre.setFromMatrixPosition(ride.frame(ownFrame));
    ownCentre.y += ride.height / 2;
    radius = ride.kind === 'bus' ? 6.3 : 3.6;
  }
  rayFrom.copy(from);
  let gone = 0;
  for (let k = 0; k < 6; k++) {
    const hit = collision.rayHit(rayFrom, dir, max - gone, ignore);
    if (!hit || radius === 0) return hit && { ...hit, toi: hit.toi + gone };
    const step = hit.toi + 0.05;
    if (rayFrom.clone().addScaledVector(dir, hit.toi).distanceTo(ownCentre) > radius) return { ...hit, toi: hit.toi + gone };
    rayFrom.addScaledVector(dir, step);
    gone += step;
    if (gone >= max) return null;
  }
  return null;
}

/** Which way the car you're riding in faces (rad), last frame: your aim turns with it. */
let rideYaw: number | null = null;

/**
 * Riding: aim with the right stick as on foot (the view turns with the car,
 * so you keep pointing the same way relative to it), with your pilot sat
 * facing that way and the rifle up while aiming or firing.
 */
function rideAim(dt: number, ride: GunCar, f: { lookX: number; lookY: number } | null): void {
  ride.frame(rideFrame);
  const ahead = footDir.set(0, 0, -1).transformDirection(rideFrame);
  const yaw = Math.atan2(ahead.x, -ahead.z);
  // A tank's turret is stabilised: the aim stays put in the world as the hull turns.
  if (rideYaw !== null && (!traits(ride.kind).arms || ride.kind === 'robot')) walker.yaw += Math.atan2(Math.sin(yaw - rideYaw), Math.cos(yaw - rideYaw));
  rideYaw = yaw;
  walker.ads = gun.ads;
  walker.zoom = aimFov(carView === 'bonnet') / FOV;
  if (f) walker.turnView(dt, f.lookX, f.lookY);
  const p = walker.pilot;
  p.heading = walker.yaw;
  p.aiming = gun.ads > 0.3 || gun.sinceShot < 0.5;
  p.aimPitch = walker.pitch;
  p.armed = true;
}

/**
 * Riding camera: in seat view, through your own eyes; otherwise from behind
 * and above the car, looking the way you're aiming (round the car with the
 * right stick).
 */
function rideCamera(ride: GunCar, index: number): void {
  const seat = carSeats(ride.kind)[index];
  const p = walker.pilot;
  const cp = Math.cos(walker.pitch);
  const fwd = carAt.set(Math.sin(walker.yaw) * cp, Math.sin(walker.pitch), -Math.cos(walker.yaw) * cp);
  ride.frame(rideFrame);
  const bus = ride.kind === 'bus';
  ride.showBody(carView === 'chase' || bus || ride.insideModelled);
  // In seat view you're inside it: the dash, the doors, the roof and pillars round you, the windows open to shoot through.
  ride.showInterior(carView === 'bonnet' && !bus && !ride.insideModelled, index);
  if (carView === 'bonnet') {
    p.eye(carFrom);
    // Never above the roof of a closed cab.
    if (seat?.eye !== undefined) carFrom.y = Math.min(carFrom.y, rideEye.set(seat.hip[0], seat.eye, seat.hip[2]).applyMatrix4(rideFrame).y);
    carCam.copy(carFrom);
  } else {
    // Over your right shoulder, so your own head isn't in front of the crosshair.
    ride.local(0, ride.height + 0.6, carCentre);
    carCentre.x += Math.cos(walker.yaw) * 1.1;
    carCentre.z += Math.sin(walker.yaw) * 1.1;
    carCam.copy(carCentre).addScaledVector(fwd, bus ? -11 : -6.5);
    carCam.y += 1.3;
    carCam.y = Math.max(carCam.y, terrainHeight(carCam.x, carCam.z) + 1);
    carFrom.copy(carCentre);
  }
  rig.look(carCam, carFrom.addScaledVector(fwd, 25), aimFov(carView === 'bonnet'));
}

/** Leaving a car you were riding in: its bodywork back on show (seat view hides it). */
function endRide(): void {
  if (!riding) return;
  rideCar()?.showBody(true);
  rideCar()?.showInterior(false);
  riding = null;
}

/**
 * Your own pilot sat in a car: at the wheel of yours, or in your seat in
 * someone else's, holding the rifle as a passenger (footGun places it).
 * Drawn in the chase view (in seat or bonnet view the camera's in your head).
 */
function seatPilot(): void {
  const p = walker.pilot;
  const ride = rideCar();
  const kind = driving ? car.kind : ride ? ride.kind : null;
  const seat = kind ? carSeats(kind)[driving ? 0 : riding!.seat] : undefined;
  if (driving && robotHome && menu.page?.layout !== 'hangar') {
    // Working the robot: stood where you were, handset out in front of you.
    p.hideHead = p.hideArms = false;
    rideFrame.makeRotationY(-robotHome.yaw).setPosition(robotHome.at);
    p.sit(rideFrame, [0, HIP, 0], 'stand');
    p.heading = robotHome.yaw;
    strike.figures.add(p);
    pilotSeated = true;
    if (robotHome.at.distanceTo(car.pos) > ROBOT_RANGE) leaveRobot('SIGNAL LOST');
    return;
  }
  if (!seat || menu.page?.layout === 'hangar') {
    if (pilotSeated && !walking) strike.figures.delete(p);
    pilotSeated = false;
    return;
  }
  if (driving) car.frame(rideFrame);
  else ride!.frame(rideFrame);
  p.hideHead = false;
  p.hideArms = false;
  p.sit(rideFrame, seat.hip, seat.pose, (riding || driveGun) && p.aiming ? { heading: walker.yaw, pitch: walker.pitch } : null);
  // In a closed cab you're out of sight (see carSeats); in seat view the camera's in your head.
  const show = carView === 'chase' && !seat.closed;
  if (show) strike.figures.add(p);
  else strike.figures.delete(p);
  pilotSeated = true;
}

/** Park the car beside the spawn pad (on a roof-top pad, down at the race start instead). */
function parkCar(): void {
  const s = currentSpawn();
  const raised = s.y - terrainHeight(s.x, s.z) > 3;
  const at = raised ? map.spawns[0]! : s;
  car.parkNear(at.x, at.z, at.headingDeg);
  carCamReady = false;
}

/** Is the drone close enough to the car to get in? */
function nearCar(): boolean {
  const me = walking ? walker.pilot.chest(footAt) : drone.state.pos;
  return !carGone && crashedFor === null && aftermath === null && me.distanceTo(car.local(0, car.height / 2, carAim)) < config.driving.enterDistance;
}

/** Road vehicles you can get into, and the car each becomes when you do. */
const TAKE_AS: Record<string, CarId> = { tank: 'tank', car: 'hatch', van: 'van', supercar: 'supercar', offroader: 'offroader', jeep: 'jeep', technical: 'technical', mrap: 'mrap', humvee: 'humvee', humveeBed: 'humveeBed', humveeArmour: 'humveeArmour', apc: 'apc', buggy: 'buggy', truck: 'truck', mlrs: 'mlrs', flak: 'flak', moto: 'moto', dozer: 'dozer', robot: 'robot', bus: 'bus', police: 'police', armedCar: 'armedCar', policeTruck: 'policeTruck' };
const TAKE_KINDS = Object.keys(TAKE_AS);

/** The nearest road vehicle you could get into right now (traffic, parked or military), or null. */
function takeableNear(): ReturnType<StrikeWorld['takeable']> {
  if (driving || riding || race.active || sniper.fighting || crashedFor !== null || aftermath !== null || walkerDeadFor !== null || tumble) return null;
  const me = walking ? walker.pilot.chest(footAt) : drone.state.pos;
  return strike.takeable(me, config.driving.enterDistance - 3, TAKE_KINDS);
}

/**
 * Get into road vehicle `h`: it leaves the road (for everyone, in co-op) and
 * your car becomes one of that kind, just where it was, with you at the wheel.
 */
function takeVehicle(h: NonNullable<ReturnType<StrikeWorld['takeable']>>): void {
  const id = TAKE_AS[h.kind];
  if (!id) return;
  carBack();
  // Out of the tank (or the bus) again when you respawn: back to the car you had before.
  if (traits(config.cars[id].kind).borrowed && !borrowed()) {
    beforeTank = carId();
    beforeTankColour = settings.car.colour;
  }
  settings.car.model = id;
  // It keeps the paint it had.
  if (id !== 'bus') settings.car.colour = exactPaint(h.paint);
  saveSettings();
  coop.takeVehicle(h.i);
  carWear = 0;
  hpFor = '';
  policeCrime(isPoliceCar(id) ? 'policeCarTheft' : 'carTheft');
  showOffroader();
  car.setLook(id);
  // From just above the ground where it stood, not on top of whatever's over it (the base's camo net).
  car.park(h.x, h.z, h.heading, terrainHeight(h.x, h.z) + 3);
  if (id === 'robot') sendRobot();
  drone.disarm();
  setWalking(false);
  driving = true;
  carCamReady = false;
  resetTrick();
  const kit = traits(car.kind);
  if (kit.arms) {
    walker.yaw = (h.heading * Math.PI) / 180;
    walker.pitch = 0.02;
    tankTurret = 0;
    car.setTurret(0);
    belt = kit.arms.main.belt;
    cannonWait = 0;
  }
  osd.flash(takenLine(id), kit.arms || kit.trick ? 5 : 2);
  sound.beep('arm');
}

/** How far you are from the parked off-roader (Infinity when it isn't there). */
function offroaderGap(): number {
  if (!offroaderParked || race.active || crashedFor !== null || aftermath !== null) return Infinity;
  const me = walking ? walker.pilot.chest(footAt) : drone.state.pos;
  return me.distanceTo(offroader.local(0, offroader.height / 2, carAim));
}

/** Take the off-roader from Banjo's: it becomes your car, where it's parked, and you're at the wheel. */
function takeOffroader(): void {
  carBack();
  settings.car.model = 'offroader';
  saveSettings();
  const at = offroader.pos.clone();
  const heading = (offroader.heading * 180) / Math.PI;
  showOffroader();
  car.setLook('offroader');
  car.park(at.x, at.z, heading);
  drone.disarm();
  setWalking(false);
  driving = true;
  carCamReady = false;
  startUp();
  osd.flash('OFF-ROADER IS YOURS', 2);
  sound.beep('arm');
}

/** Which seat in the helicopter you'd get: the pilot's, or (co-op) the gunner's while someone else flies it; null if neither is free. */
function heliSeat(): 'pilot' | 'gunner' | 'cabin' | null {
  const other = coop.active && heli.holder !== 0 && heli.holder !== coop.me && heli.occupied && heli.heardFor < 4;
  if (!other) return 'pilot';
  if (heli.gunner === 0 || heli.gunner === coop.me) return 'gunner';
  return heli.kind === 'lifter' && heli.cabin.some((c) => c === 0 || c === coop.me) ? 'cabin' : null;
}

/** How far you are from the helicopter's cockpit (Infinity when you can't get in now). */
function heliGap(): number {
  if (flying || gunner || driving || riding || race.active || sniper.fighting || crashedFor !== null || aftermath !== null || walkerDeadFor !== null || tumble) return Infinity;
  if (!heliSeat()) return Infinity;
  return heli.doorGap(walking ? walker.pilot.chest(footAt) : drone.state.pos);
}

/** Climb into the helicopter and take the controls. */
function enterHeli(): void {
  drone.disarm();
  setWalking(false);
  driving = false;
  flying = true;
  heliArmed = false;
  // Theirs: it's on the radio straight away.
  if (heli.kind === 'police' && heli.atHome) {
    policeCrime('policeCarTheft');
    if (settings.graphics.night) heli.lit = true;
  }
  heli.holder = coop.active ? coop.me : 0;
  heliCamReady = false;
  sound.beep('arm');
  sendHeli();
}

/** Into the front seat on the chain gun, while another player flies (co-op). */
function enterGunner(): void {
  drone.disarm();
  setWalking(false);
  driving = false;
  gunner = true;
  cabinSeat = heliSeat() === 'cabin' ? heli.cabin.findIndex((c) => c === 0 || c === coop.me) : -1;
  gunYaw = 0.1;
  gunPitch = -0.2;
  heliCamReady = false;
  if (cabinSeat < 0) heli.gunner = coop.me;
  else {
    heli.cabin[cabinSeat] = coop.me;
    walker.yaw = heli.yaw * -1 + (cabinSeat ? -1 : 1) * 1.2;
    walker.pitch = 0;
  }
  coop.sendGame({ t: 'hx-g', on: 1, n: helis.indexOf(heli), c: cabinSeat });
  sound.beep('arm');
}

/** Out of the gunner's seat (however: getting out, killed, respawned); tells the pilot. */
function leaveGunnerSeat(): void {
  if (!gunner) return;
  gunner = false;
  heli.doorGun.showHands(false);
  if (heli.gunner === coop.me) heli.gunner = 0;
  if (cabinSeat >= 0) heli.cabin[cabinSeat] = 0;
  coop.sendGame({ t: 'hx-g', on: 0, n: helis.indexOf(heli), c: cabinSeat });
  cabinSeat = -1;
}

/**
 * Out of the helicopter (either seat). On the ground, or just above it, you
 * step out by the cockpit door; higher up you bail out and fall, and the
 * parachute opens a second later. A helicopter left without a pilot sinks
 * and crashes.
 */
function exitHeli(): void {
  const height = heli.pos.y - strike.floorBelow(heli.pos);
  const low = heli.landed || height < 3;
  const wasPilot = flying;
  flying = false;
  leaveGunnerSeat();
  const centre = heli.local(0, 1.4, wasPilot ? -1.3 : -2.55, new Vector3());
  // Out of the left side (the pilot) or the right (the gunner), or the other if something's there.
  let side = wasPilot ? -1 : 1;
  const right = heli.local(1, 1.4, -1.3, new Vector3()).sub(heli.local(0, 1.4, -1.3, carFrom)).setY(0).normalize();
  const blocked = (s: number) => (collision.rayStatic(centre, footDir.copy(right).multiplyScalar(s), 2.8) ?? Infinity) < 2.8;
  if (low && blocked(side) && !blocked(-side)) side = -side;
  const at = centre.clone().addScaledVector(right, side * 2.3);
  if (low) landOnFoot(at, -heli.yaw, heli.vel.clone().setY(0), right.multiplyScalar(side));
  else {
    setWalking(true);
    walker.placeAir(at, -heli.yaw, heli.vel.clone().addScaledVector(right, side * 2));
    canopyOpen = 0;
    osd.flash('BAILED OUT', 1.5);
    sound.beep('disarm');
  }
  if (wasPilot) sendHeli();
}

/** The helicopter went down with you in it. */
function heliCrashed(): void {
  const wasPilot = flying;
  flying = false;
  leaveGunnerSeat();
  const at = heli.local(wasPilot ? -2.3 : 2.3, 0.5, -1.3, new Vector3());
  walker.place(at, -heli.yaw);
  setWalking(true);
  walkerKilled('HELICOPTER CRASHED', heli.pos.clone(), 7);
  if (wasPilot) sendHeli();
}

/** The pilot's controls: left stick (WASD) tilts it, right stick (← →) turns, RT / LT (↑ ↓) up and down. */
function heliInput(input: ControlState): HeliInput {
  const f = input.foot;
  const pad = input.device === 'gamepad';
  return { moveX: f.moveX, moveY: f.moveY, yaw: f.lookX, climb: pad ? input.drive.gas - input.drive.brake : f.lookY };
}

/** The helicopters, every frame: the one you're flying does as it's told, the rest stand (or coast, or fall). */
function updateHelis(dt: number, input: ControlState): void {
  if (!flying && !gunner) {
    const here = herePos();
    for (const h of helis) if (h !== heli && h.pos.distanceToSquared(here) < heli.pos.distanceToSquared(here)) heli = h;
  }
  updateHeli(dt, input);
  for (const h of helis) {
    if (h !== heli) idleHeli(h, dt);
    h.night = settings.graphics.night;
    h.show(dt, h.gunner !== 0 || (gunner && h === heli));
  }
}

/** One you've nothing to do with. */
function idleHeli(h: StolenHeli, dt: number): void {
  if (coop.active && h.holder !== 0 && h.holder !== coop.me) {
    if (h.heardFor > 4) h.release();
    else {
      h.coast(dt);
      return;
    }
  }
  h.update(dt, null);
  heliNews(h, dt);
}

/** Keep the others in the room up to date with one you had last. */
function heliNews(h: StolenHeli, dt: number): void {
  if (!coop.active || h.holder !== coop.me || dt <= 0 || (h.sendIn -= dt) > 0) return;
  sendHeli(h);
  h.sendIn = (flying && h === heli) || !h.landed || h.spool > 0.02 ? 0.1 : 1;
}

/** Fly (or coast) the helicopter you're in or nearest, and keep the others in the room up to date with it. */
function updateHeli(dt: number, input: ControlState): void {
  if (coop.active && heli.holder !== 0 && heli.holder !== coop.me && !flying) {
    // Someone else had it last: their copy leads. Gone quiet (left the room)? Ours carries on.
    if (heli.heardFor > 4) heli.release();
    else {
      heli.coast(dt);
      if (gunner && heli.wrecked) heliCrashed();
      return;
    }
  }
  if (gunner && heli.wrecked) heliCrashed();
  const hit = heli.update(dt, flying && !uiOpen() ? heliInput(input) : null);
  if (flying && hit > 3) {
    rumble(input.pad, 0.6, 0.8, 150);
    sound.impact(Math.min(1, hit / 12));
  }
  if (flying && heli.wrecked) heliCrashed();
  heliNews(heli, dt);
}

function sendHeli(h = heli): void {
  if (coop.active) coop.sendGame({ t: 'hx-s', n: helis.indexOf(h), ...h.sync(flying && h === heli) });
}

/** Another player's helicopter update, or someone getting into or out of its gunner's seat. */
function heliFromRoom(msg: Message, from: number): void {
  const h: StolenHeli = helis[Number(msg.n)] ?? helis[0];
  if (msg.t === 'hx-a') {
    // The gunner swinging the door gun round (and whether it's firing).
    if (from === h.gunner && !(gunner && h === heli)) {
      h.aimed.yaw = Number(msg.y) || 0;
      h.aimed.pitch = Number(msg.p) || 0;
      h.aimed.firing = msg.f === 1;
      h.aimed.heard = 0;
    }
    return;
  }
  if (msg.t === 'hx-g') {
    // Only whoever has it keeps the seat list (and sends it on with its updates).
    const c = Number(msg.c ?? -1);
    if (c === 0 || c === 1) {
      if (msg.on === 1 && h.cabin[c] === 0) h.cabin[c] = from;
      else if (msg.on !== 1 && h.cabin[c] === from) h.cabin[c] = 0;
    } else if (msg.on === 1 && h.gunner === 0) h.gunner = from;
    else if (msg.on !== 1 && h.gunner === from) h.gunner = 0;
    return;
  }
  if (msg.t !== 'hx-s' || (flying && h === heli)) return;
  const s = msg as unknown as HeliSync;
  h.follow(s, from);
  // Someone else got the gunner's seat first.
  const seatOf = cabinSeat < 0 ? s.g : s.b?.[cabinSeat];
  if (gunner && h === heli && seatOf && seatOf !== coop.me) {
    gunner = false;
    cabinSeat = -1;
    const at = heli.local(2.3, 1.4, -2.55, new Vector3());
    if (heli.landed) landOnFoot(at, -heli.yaw, new Vector3(), new Vector3(1, 0, 0));
    else {
      setWalking(true);
      walker.placeAir(at, -heli.yaw, heli.vel.clone());
    }
    osd.flash('SEAT TAKEN', 2);
  }
}

/**
 * The gunner's view: sat behind the door gun, looking down its top through the
 * ring sight with your hands on the grips. The right stick swings it round
 * (out of the right-hand side, from nearly the nose to nearly the tail) and
 * tips it up and down; the view turns with the helicopter.
 */
function gunnerCamera(dt: number, lookX: number, lookY: number): void {
  const k = settings.input.lookSpeed;
  if (cabinSeat >= 0) {
    // On the bench in the back: look round the cabin and out over the ramp.
    walker.yaw += lookX * 2 * k * dt;
    walker.pitch = MathUtils.clamp(walker.pitch + lookY * 1.4 * k * dt, -1.1, 1.1);
    const [x, y, z] = CABIN[cabinSeat]!;
    heli.group.updateMatrixWorld(true);
    heli.local(x * 0.82, y + 0.68, z, heliCam);
    const cp = Math.cos(walker.pitch);
    heliAt.copy(heliCam).add(carFrom.set(Math.sin(walker.yaw) * cp, Math.sin(walker.pitch), -Math.cos(walker.yaw) * cp));
    heliCamReady = false;
    rig.look(heliCam, heliAt, 74);
    return;
  }
  gunYaw = MathUtils.clamp(gunYaw - lookX * 1.6 * k * dt, -DOOR_YAW_LIMIT, DOOR_YAW_LIMIT);
  gunPitch = MathUtils.clamp(gunPitch + lookY * 1.1 * k * dt, DOOR_PITCH_MIN, DOOR_PITCH_MAX);
  heli.doorGun.setAim(gunYaw, gunPitch);
  heli.doorGun.showHands(true);
  heli.group.updateMatrixWorld(true);
  heli.doorGun.eye(heliCam);
  heli.doorGun.ahead(40, heliAt);
  heliCamReady = false;
  rig.look(heliCam, heliAt, 62);
}

/** The door gun every frame: aimed by you (gunner), by the gunner as they last said (co-op), or swung back to rest. */
function updateDoorGun(dt: number, h: StolenHeli): void {
  const g = h.doorGun;
  if (gunner && cabinSeat < 0 && h === heli) {
    g.update(dt, doorFiring);
    if (coop.active && (doorSendFor -= dt) <= 0) {
      doorSendFor = 0.1;
      coop.sendGame({ t: 'hx-a', n: helis.indexOf(heli), y: Math.round(gunYaw * 100) / 100, p: Math.round(gunPitch * 100) / 100, f: doorFiring ? 1 : 0 });
    }
    return;
  }
  h.aimed.heard += dt;
  if (h.gunner && h.gunner !== coop.me && h.aimed.heard < 1.5) {
    g.setAim(h.aimed.yaw, h.aimed.pitch);
    g.update(dt, h.aimed.firing);
  } else {
    g.rest(dt);
    g.update(dt, false);
  }
}

/**
 * The helicopter's guns, for the pilot (chain gun and rockets) or the
 * gunner (the chain gun): both fire at whatever's in the middle of the
 * screen. The chain gun hits hard (it kills anyone on foot and chews through
 * vehicles); the rockets fly straight and explode like the launcher's
 * missiles, 16 to a load, reloading on their own when they're gone.
 */
function heliWeapons(dt: number, input: ControlState): void {
  if (rocketReload > 0 && (rocketReload -= dt) <= 0) {
    rocketsLeft = ROCKETS;
    if (flying) osd.flash('ROCKETS RELOADED', 1);
  }
  chainFor -= dt;
  rocketFor -= dt;
  doorFiring = false;
  if (!(flying || gunner) || uiOpen() || heli.wrecked || (flying && !heliArmed) || (gunner && cabinSeat >= 0)) return;
  const cam = rig.camera;
  cam.updateMatrixWorld();
  cam.getWorldDirection(aimDir);
  crosshair.update(dt, true, 6, false);
  const gunOn = gunner ? input.foot.fire : input.heli.gun;
  doorFiring = gunner && gunOn && heli.spool > 0.5;
  if (gunOn && chainFor <= 0 && heli.spool > 0.5) {
    chainFor = 1 / CHAIN_RATE;
    chainRound(input.pad);
  }
  if (!gunner && input.heli.rockets && rocketFor <= 0 && rocketsLeft > 0 && rocketReload <= 0 && heli.spool > 0.5) {
    rocketFor = ROCKET_GAP;
    fireRocket(input.pad);
  }
}

/** Where the middle of the screen points at, from the camera (past the helicopter itself), into `shotEnd`. */
function heliAim(dir: Vector3, range: number, ignore = heli.handle): ReturnType<CollisionWorld['rayHit']> {
  const hit = ownRay(rig.camera.position, dir, range, ignore);
  shotEnd.copy(rig.camera.position).addScaledVector(dir, hit ? hit.toi : range);
  return hit;
}

/** One chain gun round from under the chin, to the middle of the screen. */
interface MountedGun {
  ignore: number;
  muzzle: (out: Vector3) => void;
  label: string;
  /** Against a vehicle, next to the chain gun's round (1), and against something flying. */
  power?: number;
  air?: number;
  /** The shot's sound: calibre and loudness. */
  boom?: readonly [heavy: number, level: number];
  spread?: number;
}
function chainRound(pad: Gamepad | null, from?: MountedGun): void {
  const ignore = from?.ignore ?? heli.handle;
  const spread = (from?.spread ?? 0.007) * Math.sqrt(Math.random());
  const a = Math.random() * Math.PI * 2;
  gunRight.set(1, 0, 0).applyQuaternion(rig.camera.quaternion);
  const up = footDir.set(0, 1, 0).applyQuaternion(rig.camera.quaternion);
  shotDir.copy(aimDir).addScaledVector(gunRight, Math.cos(a) * spread).addScaledVector(up, Math.sin(a) * spread).normalize();
  let hit = heliAim(shotDir, HELI_RANGE, ignore);
  // From the door gun for the gunner, the chin gun for the pilot (or the tank's machine gun).
  if (from) from.muzzle(muzzleAt);
  else if (gunner) heli.doorGun.muzzle(muzzleAt);
  else heli.local(0, 0.82, -4.6, muzzleAt);
  // The round really comes from the gun: anything between it and the aim point stops it.
  const d = muzzleAt.distanceTo(shotEnd);
  shotDir.copy(shotEnd).sub(muzzleAt).divideScalar(d || 1);
  const block = ownRay(muzzleAt, shotDir, Math.max(0, d - 0.3), ignore);
  if (block) {
    hit = block;
    shotEnd.copy(muzzleAt).addScaledVector(shotDir, block.toi);
  }
  shotsFired(muzzleAt, shotEnd);
  if (shootLamp(muzzleAt, shotDir, shotEnd)) hit = null;
  if (hit && !hitPolice(hit.handle, 45, 200, muzzleAt, 'lmg', 0.05)) {
    const person = strike.personByHandle(hit.handle);
    const struck = person < 0 && coop.active ? playerStruck(hit.handle, shotEnd, shotDir) : null;
    const player = struck?.player ?? 0;
    const dist = muzzleAt.distanceTo(shotEnd);
    if (person >= 0) {
      const head = strike.headshot(person, hit.handle);
      lastHit = { dist, head, t: performance.now() };
      const result = coop.punch(person, footFist.copy(shotEnd).addScaledVector(shotDir, -0.6), true, head, { point: shotEnd.clone(), dir: shotDir.clone(), weapon: 'lmg' });
      if (result) punchLanded(result, true, head, [from?.label ?? (gunner ? 'DOOR GUN' : 'CHAIN GUN'), `${Math.round(dist)} M`]);
      else crosshair.hit(true);
    } else if (player) {
      const head = !!struck?.head;
      coop.shootPlayer(player, head ? HEAD_DAMAGE : CHAIN_PLAYER_DAMAGE, footFist.copy(shotEnd).addScaledVector(shotDir, -0.6), head, struck?.vehicle, { point: shotEnd.clone(), dir: shotDir.clone(), weapon: 'lmg' });
      crosshair.hit(head);
    } else {
      // A round through a shop window shatters it.
      const pane = map.shopGlass.byCollider(hit.handle);
      if (pane >= 0) smashGlass(pane, true);
      // A round into a bin knocks it over.
      const bin = map.bins.byCollider(hit.handle);
      if (bin >= 0) knockBin(bin, shotDir.x, shotDir.z, 5, true);
      shootPump(hit.handle, 1.2);
      if (!shootSign(hit.handle, 1.5, shotDir, shotEnd)) grazePole(1.5, muzzleAt, shotDir, shotEnd);
      strike.bulletHit(shotEnd, hit.normal);
      const machine = strike.shotAt(hit.handle, CHAIN_VEHICLE_POWER * (from?.power ?? 1));
      if (machine?.m === 'h') machine.d *= from?.air ?? 1;
      if (machine) {
        crosshair.hit(false);
        lastHit = { dist, head: false, t: performance.now() };
        const { result } = coop.detonate(shotEnd, 'rounds', machine);
        if (result) weaponStrike(result, false);
      }
    }
  }
  gunFx.shot(muzzleAt, shotEnd, 1.3, true);
  // Ten rounds a second overlap: each one quieter, so together they don't overload the speakers.
  sound.rifleShot(0, false, from?.boom?.[0] ?? 1.7, from?.boom?.[1] ?? 0.42);
  if (coop.active) coop.gunfire(muzzleAt, shotEnd, false, 2);
  rumble(pad, 0.35, 0.5, 40);
}

// ---- The army's vehicles: the driver drives; on one with a gun, a second player can take the gunner's seat (seat 1) and the guns with it ----

const COAX_GAP = 0.1;
/** The turret of the vehicle you're in, turned from the front (rad, + = left), and how far up its gun is (rad). */
let tankTurret = 0;
let gunUp = 0;
/** Till the main gun can fire again: a reload (cannonWait), or just the next round (mainWait). */
let cannonWait = 0;
let mainWait = 0;
let coaxWait = 0;
let cannonHeld = false;
/** Rounds (or rockets) left before it has to stop, and which barrel's next. */
let belt = Infinity;
let barrel = 0;
/** The car you had before you took the tank (you get it back when you respawn). */
let beforeTank: CarId = 'supercar';
let beforeTankColour: number | null = null;
/** In a vehicle that's only yours until you respawn. */
function borrowed(): boolean {
  return !!traits(config.cars[carId()].kind).borrowed;
}
/** The other player's tank you're the gunner of (to hand its turret back when you get out). */
let gunnerOf: RemoteCar | null = null;
let tankSeatWas: 'driver' | 'gunner' | null = null;
const tankFrame = new Matrix4();
const barrelDir = new Vector3();
const tankCamAt = new Vector3();
const tankCamEye = new Vector3();
let tankCamReady = false;
/** The gun's recoil (m back) and the camera's shake from the last shot, dying away; time to the next puff of track dust. */
let tankKick = 0;
let tankShake = 0;
const dustAt = new Vector3();

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** On a vehicle's gun: at the wheel of your own, or the gunner in someone else's. */
function inTank(): 'driver' | 'gunner' | null {
  if (driving && car.isTank && !race.active) return 'driver';
  const r = rideCar();
  return r && r.isTank && riding?.seat === 1 ? 'gunner' : null;
}

function tankBody(): GunCar | null {
  const s = inTank();
  return s === 'driver' ? car : s === 'gunner' ? rideCar() : null;
}

function armsOf(t: GunCar): Arms {
  return traits(t.kind).arms ?? traits('tank').arms!;
}

/** Which way the hull points (rad, world, same sense as walker.yaw). */
function hullYaw(t: GunCar): number {
  t.frame(tankFrame);
  const f = barrelDir.set(0, 0, -1).transformDirection(tankFrame);
  return Math.atan2(f.x, -f.z);
}

/** A point `ahead` m along the barrel from its hinge (and `side` m across, `up` m above it), in the world. */
function barrelPoint(t: GunCar, ahead: number, side: number, out: Vector3, up = 0): Vector3 {
  const arms = armsOf(t);
  t.frame(tankFrame);
  const s = Math.sin(tankTurret);
  const c = Math.cos(tankTurret);
  const z = arms.hinge[1] - arms.ring[1] - Math.cos(gunUp) * ahead + Math.sin(gunUp) * up;
  return out.set(side * c + z * s, arms.hinge[0] + Math.sin(gunUp) * ahead + Math.cos(gunUp) * up, arms.ring[1] + z * c - side * s).applyMatrix4(tankFrame);
}

/** The gun's status, for the corner of the screen. */
function armsLine(t: GunCar): string {
  const m = armsOf(t).main;
  if (m.kind === 'none') return nightVision.on ? 'NIGHT CAMERA' : 'CAMERA';
  if (cannonWait > 0) return `${m.name}  RELOADING ${cannonWait.toFixed(1)}s`;
  if (m.kind === 'rockets' && trickPart < 0.98) return trickOn ? 'LAUNCHER RAISING' : 'LAUNCHER DOWN  ·  X / E';
  return m.kind === 'cannon' ? `${m.name}  READY` : Number.isFinite(m.belt) ? `${m.name}  ${belt}` : m.name;
}

/**
 * The turret follows the camera round (slowly, as a turret does), whoever is
 * turning it: the gunner if there is one, else the driver. The guns are the
 * gunner's when someone's in that seat: RB/RT the main gun, LB/LT the second.
 */
function updateTank(dt: number, input: ControlState): void {
  const seat = inTank();
  const waiting = cannonWait > 0;
  cannonWait = Math.max(0, cannonWait - dt);
  if (seat !== tankSeatWas) {
    if (gunnerOf && seat !== 'gunner') {
      gunnerOf.turretAim = null;
      gunnerOf.gunUp = null;
    }
    gunnerOf = seat === 'gunner' ? rideCar() : null;
    tankCamReady = false;
    if (seat === 'gunner') {
      const a = armsOf(gunnerOf!);
      belt = a.main.belt;
      osd.flash(`${a.title}  ·  RT ${a.main.name}${a.coax ? '  ·  LT MACHINE GUN' : ''}  ·  RIGHT STICK AIMS`, 4);
    }
    tankSeatWas = seat;
  }
  if (!seat) {
    gunUp = 0;
    return;
  }
  const t = tankBody()!;
  const arms = armsOf(t);
  if (waiting && cannonWait === 0) belt = arms.main.belt;
  const live = !uiOpen() && crashedFor === null && aftermath === null && walkerDeadFor === null;
  if (seat === 'driver' && live) rideAim(dt, car, { lookX: input.drive.lookX, lookY: input.drive.lookY });
  if (t.kind !== 'robot') rideYaw = null;
  const crew = seat === 'driver' && coop.active ? coop.gunnerAim() : null;
  const want = wrapAngle(hullYaw(t) - (crew?.yaw ?? walker.yaw));
  const d = wrapAngle(want - tankTurret);
  tankTurret = wrapAngle(tankTurret + Math.sign(d) * Math.min(Math.abs(d), arms.turn * dt));
  // The barrel comes up (or down) onto what's in the middle of the screen; a rocket launcher only with its rams.
  let up = arms.main.kind === 'rockets' ? launcherUp(t) * arms.lift[1] : (crew?.pitch ?? walker.pitch);
  if (!crew && arms.main.kind !== 'rockets' && arms.main.kind !== 'none') {
    aimDir.set(0, 0, -1).applyQuaternion(rig.camera.quaternion);
    heliAim(aimDir, 400, t.colliderHandle);
    barrelPoint(t, 0, 0, tankCamAt);
    up = Math.atan2(shotEnd.y - tankCamAt.y, Math.hypot(shotEnd.x - tankCamAt.x, shotEnd.z - tankCamAt.z));
  }
  up = Math.max(arms.lift[0], Math.min(arms.lift[1], up));
  gunUp += Math.sign(up - gunUp) * Math.min(Math.abs(up - gunUp), arms.turn * 0.8 * dt);
  tankKick = Math.max(0, tankKick - dt * (arms.main.kind === 'cannon' ? 1.4 : 1));
  tankShake = Math.max(0, tankShake - dt * 1.8);
  if (seat === 'driver') car.setTurret(tankTurret, tankKick, gunUp);
  else {
    const r = t as RemoteCar;
    r.turretAim = tankTurret;
    r.turretKick = tankKick;
    r.gunUp = gunUp;
  }
  if (!live || crew !== null) {
    cannonHeld = false;
    return;
  }
  const fire = seat === 'driver' ? input.drive.fire : input.foot.fire;
  const coax = seat === 'driver' ? input.drive.aim : input.foot.aim;
  aimDir.set(0, 0, -1).applyQuaternion(rig.camera.quaternion);
  mainFire(dt, t, arms, fire, input.pad);
  cannonHeld = fire;
  coaxWait -= dt;
  if (coax && arms.coax) {
    const from: MountedGun = { ignore: t.colliderHandle, muzzle: (out) => barrelPoint(t, 2.9, 0.42, out), label: arms.coax };
    while (coaxWait <= 0) {
      chainRound(input.pad, from);
      coaxWait += COAX_GAP;
    }
  } else coaxWait = Math.max(0, coaxWait);
}

/** How far up the launcher is (0–1): yours, or that of the truck you're the gunner of. */
function launcherUp(t: GunCar): number {
  return t === car ? trickPart : (t as RemoteCar).special;
}

function mainFire(dt: number, t: GunCar, arms: Arms, fire: boolean, pad: Gamepad | null): void {
  const m = arms.main;
  mainWait -= dt;
  if (m.kind === 'none') return;
  if (m.kind === 'cannon') {
    if (!fire || cannonHeld) return;
    if (cannonWait > 0) osd.flash('CANNON RELOADING', 0.8);
    else fireCannon(t, pad);
    return;
  }
  if (!fire || cannonWait > 0) {
    if (fire && !cannonHeld) osd.flash(m.kind === 'flak' ? 'GUNS COOLING' : `${m.name} RELOADING`, 0.8);
    mainWait = Math.max(0, mainWait);
    // Left alone, the barrels cool and the belt's topped up.
    if (!fire && cannonWait <= 0 && m.kind === 'flak' && belt < m.belt) belt = Math.min(m.belt, belt + Math.ceil(dt * 20));
    return;
  }
  if (m.kind === 'rockets') {
    const up = launcherUp(t);
    if (up < 0.98) {
      if (!cannonHeld) osd.flash(up > 0 ? 'LAUNCHER STILL RISING' : t === car ? 'RAISE THE LAUNCHER FIRST  ·  X / E' : 'THE DRIVER HAS TO RAISE THE LAUNCHER', 1.5);
      return;
    }
    if (Math.abs(t.forwardSpeed) > 1.5) {
      if (!cannonHeld) osd.flash('STOP BEFORE YOU FIRE', 1.5);
      return;
    }
    while (mainWait <= 0 && belt > 0) {
      fireArtillery(t, arms, pad);
      mainWait += m.gap;
    }
  } else {
    const flying = m.kind === 'flak' && radarAt ? radarAt : null;
    // The radar's laid the guns: near enough on an aircraft, the rounds burst on it.
    if (flying && aimDir.angleTo(footAt.copy(flying).sub(rig.camera.position)) < 0.07) aimDir.copy(footAt).normalize();
    const from: MountedGun = {
      ignore: t.colliderHandle,
      muzzle: (out) => barrelPoint(t, arms.long, arms.sides[barrel % arms.sides.length]!, out),
      label: m.name,
      power: m.power,
      air: m.air,
      boom: m.kind === 'auto' ? [2.2, 0.75] : m.kind === 'flak' ? [1.9, 0.34] : [1.6, 0.42],
      spread: m.kind === 'auto' ? 0.003 : m.kind === 'flak' ? 0.006 : 0.007,
    };
    while (mainWait <= 0 && belt > 0) {
      chainRound(pad, from);
      barrel++;
      belt--;
      mainWait += m.gap;
      tankKick = m.kick;
      if (m.kind === 'auto') tankShake = Math.max(tankShake, 0.06);
    }
  }
  if (belt <= 0) {
    cannonWait = m.reload;
    osd.flash(m.kind === 'flak' ? 'GUNS TOO HOT' : `${m.name} RELOADING`, 1.5);
  }
}

const rocketTo = new Vector3();
/** The nearest a rocket can come down (m): closer in, they'd still be climbing. */
const ROCKET_MIN = 55;
/** One rocket out of the next tube, up and over onto the spot in the middle of the screen (give or take). False: too close. */
function fireArtillery(t: GunCar, arms: Arms, pad: Gamepad | null): void {
  heliAim(aimDir, 900, t.colliderHandle);
  rocketTo.copy(shotEnd);
  if (rocketTo.y > terrainHeight(rocketTo.x, rocketTo.z) + 60) rocketTo.y = terrainHeight(rocketTo.x, rocketTo.z);
  barrelPoint(t, arms.long, arms.sides[barrel % arms.sides.length]!, muzzleAt, barrel % 12 < 6 ? 0.35 : 0.79);
  // Closer in than that they'd still be climbing: they come down at the nearest they can.
  const out = Math.hypot(rocketTo.x - muzzleAt.x, rocketTo.z - muzzleAt.z);
  if (out < ROCKET_MIN) {
    if (!cannonHeld) osd.flash(`AT THEIR SHORTEST  ·  ${ROCKET_MIN} M`, 1.2);
    rocketTo.x = muzzleAt.x + Math.sin(walker.yaw) * ROCKET_MIN;
    rocketTo.z = muzzleAt.z - Math.cos(walker.yaw) * ROCKET_MIN;
    rocketTo.y = terrainHeight(rocketTo.x, rocketTo.z);
  }
  const a = Math.random() * Math.PI * 2;
  const r = 8 * Math.sqrt(Math.random());
  rocketTo.x += Math.cos(a) * r;
  rocketTo.z += Math.sin(a) * r;
  barrelPoint(t, arms.long + 1, 0, shotDir, barrel % 12 < 6 ? 0.35 : 0.79);
  shotDir.sub(barrelPoint(t, arms.long, 0, footFist, barrel % 12 < 6 ? 0.35 : 0.79)).normalize();
  missiles.launch(muzzleAt, shotDir, null, t.colliderHandle, false, rocketTo);
  // The flame out of the back of the tubes.
  for (let i = 0; i < 3; i++) missiles.dust(barrelPoint(t, -1.2 - i, 0, dustAt).setY(Math.max(dustAt.y, terrainHeight(dustAt.x, dustAt.z) + 0.4)), 1.6);
  sound.missileLaunch(0);
  tankShake = 0.18;
  if (coop.active) coop.gunfire(muzzleAt, footFist.copy(muzzleAt).addScaledVector(shotDir, 30), false, 2);
  rumble(pad, 0.7, 0.9, 140);
  barrel++;
  belt--;
}

/** The main gun: one shell along the barrel to where the camera's looking (if the turret's round that far). */
function fireCannon(t: GunCar, pad: Gamepad | null): void {
  heliAim(aimDir, 900, t.colliderHandle);
  barrelPoint(t, 6.8, 0, muzzleAt);
  shotDir.copy(shotEnd).sub(muzzleAt).normalize();
  t.frame(tankFrame);
  barrelDir.set(-Math.sin(tankTurret), 0, -Math.cos(tankTurret)).transformDirection(tankFrame);
  const flat = Math.hypot(shotDir.x, shotDir.z);
  if (flat < 1e-3 || (shotDir.x * barrelDir.x + shotDir.z * barrelDir.z) / flat < 0.97) {
    // Still turning: it goes where the barrel points.
    const y = Math.max(-0.2, Math.min(0.35, shotDir.y));
    shotDir.set(barrelDir.x, 0, barrelDir.z).normalize().multiplyScalar(Math.sqrt(1 - y * y)).setY(y);
  }
  missiles.launch(muzzleAt.clone(), shotDir, null, t.colliderHandle, true);
  sound.explosion(0.5, 0.9);
  sound.rifleShot(0, false, 2.6, 1);
  gunFx.shot(muzzleAt, footFist.copy(muzzleAt).addScaledVector(shotDir, 1.2), 4, false);
  tankKick = 0.45;
  tankShake = 0.35;
  // The blast kicks up the dust round the tank.
  t.frame(tankFrame);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    missiles.dust(dustAt.set(Math.cos(a) * 2.4, 0.3, Math.sin(a) * 4).applyMatrix4(tankFrame), 1.4);
  }
  if (coop.active) coop.gunfire(muzzleAt, shotEnd, false, 3);
  rumble(pad, 1, 1, 220);
  cannonWait = armsOf(t).main.reload;
  osd.flash('CANNON RELOADING', 1.2);
}

/** Behind and above it, looking the way the turret's being turned (free all round on the right stick); or, in the other view, over the gun itself. */
function tankCamera(dt: number, t: GunCar): void {
  const arms = armsOf(t);
  const robot = t.kind === 'robot';
  t.showBody(!robot);
  t.showInterior(false, 0);
  const cp = Math.cos(walker.pitch);
  const fwd = carAt.set(Math.sin(walker.yaw) * cp, Math.sin(walker.pitch), -Math.cos(walker.yaw) * cp);
  if (robot || (carView === 'bonnet' && arms.main.kind !== 'rockets')) {
    // Through the robot's camera, or the gunner's sight just above the gun.
    if (robot) barrelPoint(t, 0.1, 0, carCam);
    else barrelPoint(t, t.kind === 'tank' ? 1.5 : t.kind === 'flak' ? 1.15 : 0.1, t.kind === 'flak' ? 0 : 0.02, carCam, t.kind === 'tank' ? 0.85 : t.kind === 'flak' ? 0.6 : t.kind === 'apc' ? 0.62 : 0.34);
    tankCamReady = false;
    if (tankShake > 0) carCam.add(dustAt.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(tankShake * 0.25));
    rig.look(carCam, carFrom.copy(carCam).addScaledVector(fwd, 40), robot ? 78 : 58);
    return;
  }
  t.local(0, t.height + 0.9, tankCamAt);
  tankCamEye.copy(tankCamAt).addScaledVector(fwd, -arms.camera[0]);
  tankCamEye.y += arms.camera[1];
  tankCamEye.y = Math.max(tankCamEye.y, terrainHeight(tankCamEye.x, tankCamEye.z) + 1.2);
  const back = camRay.copy(tankCamEye).sub(tankCamAt);
  const reach = back.length();
  const wall = collision.rayStatic(tankCamAt, back.divideScalar(reach), reach);
  if (wall !== null) tankCamEye.copy(tankCamAt).addScaledVector(back, Math.max(3, wall - 0.5));
  if (!tankCamReady) carCam.copy(tankCamEye);
  else carCam.lerp(tankCamEye, Math.min(1, dt * 10));
  tankCamReady = true;
  if (tankShake > 0) carCam.add(dustAt.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(tankShake));
  rig.look(carCam, carFrom.copy(tankCamAt).addScaledVector(fwd, 40), 70);
}

// ---- Each one's trick (X / E at the wheel; see physics/traits.ts) ----

/** Switched on, how far its moving part has got (0–1), and how long before it works again. */
let trickOn = false;
let trickPart = 0;
let trickWait = 0;
let trickFor = 0;
/** The parked (or passing) vehicle on the end of the winch, -1 none, and when to give it its next tug. */
let winched = -1;
let winchTug = 0;
let bladeTug = 0;
const smokeScreens = new SmokeScreens(scene);
setSmoke(smokeScreens);
/** Winch ropes, by whose (player number). */
const ropes = new Map<number, { rope: Rope; to: number }>();
const hookAt = new Vector3();
const towAt = new Vector3();
const towVel = new Vector3();
/** What the anti-aircraft radar's following, if anything. */
let radarAt: Vector3 | null = null;
const radarStore = new Vector3();
const radarBox = new LockBox();
const SMOKE_WAIT = 18;
const BOOST_WAIT = 8;

function resetTrick(): void {
  if (winched >= 0) letGo();
  if (nightVision.on && car.kind === 'robot') nightVision.on = false;
  trickOn = false;
  trickPart = 0;
  trickWait = 0;
  trickFor = 0;
  car.boost = 1;
  car.wheelie = 0;
}

/** What to say as you get into one you've taken. */
function takenLine(id: CarId): string {
  if (id === 'bus') return 'YOU HAVE THE BUS';
  // (What its buttons do comes up below, in the driving help.)
  return `${config.cars[id].label.toUpperCase()}${id === 'robot' ? ' ONLINE' : ' TAKEN'}`;
}

function horn(at: Vector3, kind: string): void {
  sound.horn(1 / (1 + at.distanceTo(rig.camera.position) / 35), kind === 'truck');
}

/** X / E at the wheel. */
function useTrick(): void {
  const trick = traits(car.kind).trick;
  if (!trick || uiOpen()) return;
  if (trickWait > 0) {
    osd.flash(`${TRICK_LABEL[trick][1]}  ${Math.ceil(trickWait)}s`, 1);
    sound.beep('error');
    return;
  }
  const label = () => osd.flash(trick === 'radar' ? (trickOn ? 'RADAR ON' : 'RADAR OFF') : trick === 'launcher' ? (trickOn ? 'LAUNCHER RISING' : 'LAUNCHER LOWERING') : trickOn ? 'BLADE UP' : 'BLADE DOWN', 1.4);
  if (trick === 'horn') {
    horn(car.pos, car.kind);
    coop.sendGame({ t: 'mv-horn', k: car.kind });
    // People in the road get out of it.
    strike.scatter(car.local(9, 0, hookAt), 13);
    trickWait = 0.6;
  } else if (trick === 'smoke') {
    launchSmoke(car.pos, car.heading);
    coop.sendGame({ t: 'mv-smoke', h: car.heading });
    trickWait = SMOKE_WAIT;
  } else if (trick === 'boost') {
    trickFor = 2.6;
    trickWait = BOOST_WAIT;
    sound.missileLaunch(12);
  } else if (trick === 'wheelie') {
    if (car.speed < 3) {
      osd.flash('GET MOVING FIRST', 1.2);
      return;
    }
    trickFor = 1.9;
    trickWait = 2.6;
  } else if (trick === 'winch') {
    if (winched >= 0) letGo();
    else hookUp();
  } else if (trick === 'nightEye') {
    trickOn = nightVision.on = !nightVision.on;
    sound.beep(trickOn ? 'arm' : 'disarm');
  } else {
    trickOn = !trickOn;
    sound.beep(trickOn ? 'arm' : 'disarm');
    if (trick !== 'radar') sound.door(0.6, trickOn, true);
    label();
  }
}

function launchSmoke(at: Vector3, heading: number): void {
  smokeScreens.launch(at, heading);
  const level = 1 / (1 + at.distanceTo(rig.camera.position) / 30);
  sound.explosion(0.25, level * 0.6);
}

const hookables: MissileTarget[] = [];
/** The winch cable's end on the vehicle: out over whichever bumper faces the load. */
function winchHook(c: Pick<Car, 'local'>, load: Vector3, out: Vector3): Vector3 {
  const front = c.local(2.6, 0.7, out).distanceToSquared(load);
  if (c.local(-2.6, 0.7, out).distanceToSquared(load) > front) c.local(2.6, 0.7, out);
  return out;
}

function hookUp(): void {
  let best = 13;
  for (const t of strike.lockables(hookables)) {
    if (t.m !== 'v') continue;
    const d = strike.vehicleCentre(t.i, towAt).distanceTo(winchHook(car, towAt, hookAt));
    if (d < best) {
      best = d;
      winched = t.i;
    }
  }
  if (winched < 0) {
    osd.flash('NOTHING IN REACH OF THE WINCH', 1.4);
    sound.beep('error');
    return;
  }
  coop.sendGame({ t: 'mv-rope', i: winched });
  setRope(coop.me, winched);
  sound.door(0.5, true, false);
  trickOn = true;
  osd.flash('WINCH ON  ·  DRIVE AWAY TO DRAG IT', 2);
}

function letGo(): void {
  winched = -1;
  trickOn = false;
  coop.sendGame({ t: 'mv-rope', i: -1 });
  setRope(coop.me, -1);
}

function setRope(player: number, to: number): void {
  const r = ropes.get(player);
  if (to < 0) {
    r?.rope.hide();
    if (r) r.to = -1;
  } else if (r) r.to = to;
  else ropes.set(player, { rope: new Rope(scene), to });
}

/** From the room: another player's horn, smoke or winch. */
function trickFromRoom(msg: { t: string; [k: string]: unknown }, from: number): void {
  const c = coop.carOf(from);
  if (!c) return;
  if (msg.t === 'mv-horn') horn(c.pos, String(msg.k));
  else if (msg.t === 'mv-smoke') launchSmoke(c.pos, Number(msg.h) || 0);
  else if (msg.t === 'mv-rope') setRope(from, Number.isInteger(msg.i) ? Number(msg.i) : -1);
}

/** Towards the winch at up to a jog, or as fast as you're backing away. */
const ownVel = new Vector3();
function pullTow(dt: number): void {
  strike.vehicleCentre(winched, towAt);
  winchHook(car, towAt, hookAt);
  const x = hookAt.x - towAt.x;
  const z = hookAt.z - towAt.z;
  const d = Math.hypot(x, z);
  if (!strike.lockables(hookables).some((t) => t.m === 'v' && t.i === winched) || d > 22) {
    letGo();
    osd.flash('THE WINCH HAS LET GO', 1.4);
    return;
  }
  winchTug -= dt;
  if (winchTug > 0) return;
  winchTug = 0.12;
  strike.vehicleVelocity(winched, towVel);
  if (d < 4.6) {
    // Close up behind you: it slows down with you instead of rolling into you.
    const closing = (towVel.x * x + towVel.z * z) / d;
    car.velocity(ownVel);
    const mine = (ownVel.x * x + ownVel.z * z) / d;
    const over = closing - Math.max(0, mine);
    if (over > 0.2) coop.knockVehicle(winched, (-x / d) * over, (-z / d) * over, 0);
    return;
  }
  // A bigger vehicle comes slower.
  const strength = Math.min(1, 4200 / strike.vehicleMass(winched));
  const v = Math.max(0, Math.min(12, (d - 4.6) * 2.4)) * (0.35 + 0.65 * strength);
  const dx = (x / d) * v - towVel.x;
  const dz = (z / d) * v - towVel.z;
  if (Math.hypot(dx, dz) > 0.25) coop.knockVehicle(winched, dx, dz, 0);
}

/** A bulldozer's blade down: whatever's in front of it goes along with it. */
function pushBlade(dt: number): void {
  bladeTug -= dt;
  if (trickPart > 0.3 || car.speed < 0.4 || bladeTug > 0) return;
  bladeTug = 0.1;
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  for (const t of strike.lockables(hookables)) {
    if (t.m !== 'v') continue;
    strike.vehicleCentre(t.i, towAt);
    const x = towAt.x - car.pos.x;
    const z = towAt.z - car.pos.z;
    const ahead = x * sin - z * cos;
    const across = x * cos + z * sin;
    const reach = strike.vehicleReach(t.i, car.heading);
    if (ahead < 0 || ahead - reach > 3.7 || Math.abs(across) > 2.6) continue;
    strike.vehicleVelocity(t.i, towVel);
    const v = Math.max(1.2, car.speed + 0.5);
    const dx = sin * v - towVel.x;
    const dz = -cos * v - towVel.z;
    if (Math.hypot(dx, dz) > 0.3) coop.knockVehicle(t.i, dx, dz, -across * 4);
  }
}

/** The nearest thing in the air, for the anti-aircraft radar: a helicopter, or another player's drone or helicopter. */
function findAircraft(from: Vector3): Vector3 | null {
  let best = 700;
  let found: Vector3 | null = null;
  const consider = (at: Vector3 | null) => {
    if (!at) return;
    const d = at.distanceTo(from);
    if (d < best && at.y > terrainHeight(at.x, at.z) + 4) {
      best = d;
      found = radarStore.copy(at);
    }
  };
  for (const t of strike.lockables(hookables)) if (t.m === 'h') consider(strike.machineCentre('h', t.i, towAt));
  for (const h of helis) if (h.holder && h.holder !== coop.me && h.occupied) consider(towAt.copy(h.pos).setY(h.pos.y + 1.5));
  if (coop.active) for (const at of coop.dronesUp(towVel)) consider(at);
  return found;
}

function updateRadar(): void {
  const t = tankBody();
  const on = t && t.kind === 'flak' && (t === car ? trickOn : (t as RemoteCar).special > 0.5) && !uiOpen();
  radarAt = on ? findAircraft(rig.camera.position) : null;
  if (!radarAt) {
    radarBox.hide();
    return;
  }
  const p = towAt.copy(radarAt).project(rig.camera);
  const on2 = aimDir.angleTo(footAt.copy(radarAt).sub(rig.camera.position)) < 0.07;
  if (p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) radarBox.hide();
  else radarBox.mark(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight, on2, `${Math.round(radarAt.distanceTo(rig.camera.position))} M`);
}

let smokeTick = 0;
/** What the buttons do on this one's gun, and its trick, for the help line. */
function armsHelp(t: GunCar): string {
  const a = traits(t.kind).arms;
  return !a ? '' : a.main.kind === 'none' ? 'R-STICK / MOUSE: LOOK' : `R-STICK / MOUSE: AIM · RB / L-CLICK: ${a.main.name}${a.coax ? ' · LB / R-CLICK: MACHINE GUN' : ''}`;
}
function trickHelp(): string {
  const t = traits(car.kind).trick;
  return t ? TRICK_LABEL[t][trickOn ? 1 : 0] : '';
}

/** Every frame: tricks running down, moving parts moving, exhaust, dust and damage smoke. */
function updateTricks(dt: number): void {
  trickWait = Math.max(0, trickWait - dt);
  trickFor = Math.max(0, trickFor - dt);
  const kit = traits(car.kind);
  const trick = kit.trick;
  const moves = trick === 'launcher' || trick === 'blade' || trick === 'radar';
  const goal = moves && trickOn ? 1 : 0;
  trickPart += Math.sign(goal - trickPart) * Math.min(Math.abs(goal - trickPart), dt * (trick === 'launcher' ? 0.45 : 1.1));
  if (trick === 'blade') {
    car.raise(trickPart);
    if (driving) pushBlade(dt);
  }
  if (trick === 'launcher' && car.isTank && !driving) car.setTurret(tankTurret, 0, trickPart * (kit.arms?.lift[1] ?? 0));
  // With the launcher up, it's top-heavy: it crawls.
  car.boost = trick === 'boost' && trickFor > 0 && driving ? 1.9 : trick === 'launcher' && trickPart > 0.1 ? 0.35 : 1;
  car.wheelie = trick === 'wheelie' && trickFor > 0 && driving ? 1 : 0;
  if (winched >= 0) pullTow(dt);
  for (const [who, r] of ropes) {
    if (r.to < 0) continue;
    const c = who === coop.me ? car : coop.carOf(who);
    if (!c) {
      setRope(who, -1);
      continue;
    }
    strike.vehicleCentre(r.to, towAt);
    winchHook(c, towAt, hookAt);
    const d = Math.hypot(towAt.x - hookAt.x, towAt.z - hookAt.z) || 1;
    const reach = Math.min(d * 0.8, strike.vehicleReach(r.to, Math.atan2(towAt.x - hookAt.x, hookAt.z - towAt.z)));
    towAt.set(towAt.x + ((hookAt.x - towAt.x) / d) * reach, towAt.y + 0.65, towAt.z + ((hookAt.z - towAt.z) / d) * reach);
    r.rope.show(hookAt, towAt, 0.12);
  }
  smokeScreens.update(dt);
  car.showDamage(carWear);
  smokeTick -= dt;
  if (smokeTick <= 0 && !race.active && !uiOpen()) {
    smokeTick = 0.09;
    if (driving || carWear > 0.4) trail(car, car.kind, driving ? car.load : 0, carWear, car.boost > 1.2);
    if (coop.active) for (const c of coop.carsAbout()) trail(c, c.kind, Math.min(1, Math.abs(c.forwardSpeed) / 15), c.damage, false);
  }
}

/** The dust, exhaust and (knocked about) smoke one of the army's vehicles leaves behind it. */
function trail(c: Pick<GunCar, 'frame' | 'forwardSpeed' | 'tracked'>, kind: string, load: number, damage: number, boosting: boolean): void {
  const kit = traits(kind);
  if (!kit.borrowed || kind === 'bus' || isPoliceCar(kind)) return;
  c.frame(tankFrame);
  if (dustAt.setFromMatrixPosition(tankFrame).distanceTo(rig.camera.position) > 140) return;
  const v = Math.abs(c.forwardSpeed);
  const [hx, , hz] = KINDS[kind as KindId].half;
  const loose = c.tracked || !onTarmac(dustAt.x, dustAt.z);
  if (loose && v > 1.5 && Math.random() < v / 9) {
    const size = Math.min(1.5, hx * (0.5 + v / 24));
    for (const s of [-1, 1]) missiles.dust(dustAt.set(s * hx * 0.85, 0.3, c.forwardSpeed > 0 ? hz : -hz).applyMatrix4(tankFrame), size);
  }
  if (kit.exhaust && (boosting || Math.random() < 0.12 + load * 0.5)) {
    missiles.puff(dustAt.set(...kit.exhaust).applyMatrix4(tankFrame), boosting ? 0.5 : 0.16 + load * 0.22, 0.5 + load * 0.5, 0.9, boosting ? 0xffa050 : load > 0.6 ? 0x4a4844 : 0x8b8984);
  }
  if (damage > 0.45 && Math.random() < damage) {
    missiles.puff(dustAt.set((Math.random() - 0.5) * hx, KINDS[kind as KindId].half[1] * 1.7, -hz * 0.55).applyMatrix4(tankFrame), 0.5 + damage * 0.7, 1.8, 2, damage > 0.75 ? 0x1d1b1a : 0x6a6763);
    if (damage > 0.75) missiles.puff(dustAt, 0.4, 0.3, 1.5, 0xff8a30);
  }
}

// ---- The scout robot: you stand where you are, and see through its camera ----

/** Where you're stood while the robot's out, and which way you're facing. */
let robotHome: { at: Vector3; yaw: number } | null = null;
/** How far its radio carries (m). */
const ROBOT_RANGE = 260;

function sendRobot(): void {
  const at = walking ? walker.pos.clone() : new Vector3(drone.state.pos.x, 0, drone.state.pos.z);
  if (!walking) at.y = strike.floorBelow(new Vector3(at.x, drone.state.pos.y, at.z));
  robotHome = { at, yaw: walker.yaw };
}

/** Put the controller away: you're back in your own boots, and the robot stays where it's got to. */
function leaveRobot(why: string): void {
  const home = robotHome;
  if (!home) return;
  robotHome = null;
  resetTrick();
  car.showBody(true);
  driving = false;
  controls.zeroThrottle();
  rideYaw = null;
  walker.place(home.at.clone().add(new Vector3(0, 0.05, 0)), home.yaw);
  setWalking(true);
  osd.flash(why, 1.6);
}

/** One rocket, from the left and right pods in turn, straight at the middle of the screen. */
function fireRocket(pad: Gamepad | null): void {
  heliAim(aimDir, 700);
  heli.local(rocketSide * 1.35, 1.2, -1.1, muzzleAt);
  rocketSide = -rocketSide;
  shotDir.copy(shotEnd).sub(muzzleAt).normalize();
  if (shotDir.dot(aimDir) < 0.5) shotDir.copy(aimDir);
  missiles.launch(muzzleAt.clone(), shotDir, null, heli.handle);
  sound.missileLaunch(0);
  gunFx.shot(muzzleAt, footFist.copy(muzzleAt).addScaledVector(shotDir, 0.5), 1.2, false);
  if (coop.active) coop.gunfire(muzzleAt, shotEnd, false, 2);
  rumble(pad, 0.7, 0.8, 120);
  if (--rocketsLeft <= 0) {
    rocketReload = ROCKET_RELOAD;
    osd.flash('ROCKETS RELOADING', 1.5);
  }
}

/** Behind and above the helicopter, looking ahead of it; on a pad, the right stick tilts the view up and down. */
function heliCamera(dt: number, lookY: number): void {
  heliFwd.set(-Math.sin(heli.yaw), 0, -Math.cos(heli.yaw));
  const centre = carCentre.copy(heli.pos);
  centre.y += 2.6;
  heliEye.copy(centre).addScaledVector(heliFwd, heli.kind === 'lifter' ? -25 : -21);
  heliEye.y += heli.kind === 'lifter' ? 7.5 : 5;
  heliEye.y = Math.max(heliEye.y, terrainHeight(heliEye.x, heliEye.z) + 1.5);
  // Never behind a wall: pulled in if something's between the camera and the helicopter.
  const back = camRay.copy(heliEye).sub(centre);
  const reach = back.length();
  const wall = collision.rayStatic(centre, back.divideScalar(reach), reach);
  if (wall !== null) heliEye.copy(centre).addScaledVector(back, Math.max(2, wall - 0.5));
  if (!heliCamReady) heliCam.copy(heliEye);
  else heliCam.lerp(heliEye, Math.min(1, dt * 4));
  heliCamReady = true;
  heliLook += (lookY * 0.9 - heliLook) * Math.min(1, dt * 5);
  heliAt.copy(centre).addScaledVector(heliFwd, 14);
  heliAt.y += heliLook * 14 - 1;
  rig.look(heliCam, heliAt, 70);
}

/** Cash you've robbed from Boss, kept between visits. */
let cash = Number(localStorage.getItem('propwash.cash') ?? 0) || 0;
/** When Boss's till has filled up again (performance.now() ms). */
let tillBackAt = 0;
const robFrom = new Vector3();
const robTo = new Vector3();
const robDir = new Vector3();

/** Boss, if you're on foot within `reach` m of him with nothing in between. */
function bossNear(reach = 5): NonNullable<StrikeWorld['boss']> | null {
  if (!walking || driving || riding || flying || gunner || walkerDeadFor !== null || tumble) return null;
  const boss = strike.boss;
  if (!boss) return null;
  walker.pilot.chest(robFrom);
  boss.chest(robTo);
  const d = robFrom.distanceTo(robTo);
  if (d > reach) return null;
  robDir.copy(robTo).sub(robFrom).divideScalar(d);
  // Start just in front of you, so your own body doesn't count as in the way.
  robFrom.addScaledVector(robDir, 0.5);
  return d < 4.5 || collision.rayStatic(robFrom, robDir, d - 0.85) === null ? boss : null;
}

/** When you started holding your gun on Boss (performance.now() ms, null if you aren't), and whether he's handed over the till this time. */
let robSince: number | null = null;
let robLost = 0;
let robDone = false;
const robLook = new Vector3();
const DEG_TO_RAD = Math.PI / 180;

/** Aim your gun at Boss: his hands go up, and after a moment he hands over what's in the till. */
function robTick(): void {
  const now = performance.now();
  const boss = gun.ads > 0.5 ? bossNear(10) : null;
  let onHim = false;
  if (boss) {
    rig.camera.getWorldDirection(robLook);
    boss.chest(robTo);
    onHim = robLook.dot(robTo.sub(rig.camera.position).normalize()) > Math.cos(12 * DEG_TO_RAD);
  }
  if (!boss || !onHim) {
    // A moment's wobble off him doesn't count; lower the gun for a couple of seconds and it starts again.
    if (robSince !== null && now - robLost > 2000) {
      robSince = null;
      robDone = false;
    }
    return;
  }
  robLost = now;
  boss.handsUp = Math.max(boss.handsUp, 2.5);
  if (robSince === null) {
    robSince = now;
    if (!robDone) osd.flash("BOSS: ALRIGHT, ALRIGHT! DON'T SHOOT!", 1.5);
  }
  if (now - robSince >= 1200 && !robDone) {
    robDone = true;
    robBoss(boss);
  }
}

/** Boss empties the till into your pockets (once every couple of minutes). */
function robBoss(boss: NonNullable<StrikeWorld['boss']>): void {
  boss.handsUp = 5;
  const now = performance.now();
  if (now < tillBackAt) {
    osd.flash(`BOSS: THE TILL'S EMPTY, MATE\nBACK IN ${Math.ceil((tillBackAt - now) / 1000)} S`, 2);
    sound.beep('error');
    return;
  }
  policeCrime('robbery');
  const take = 5 * Math.round((80 + Math.random() * 320) / 5);
  cash += take;
  localStorage.setItem('propwash.cash', String(cash));
  tillBackAt = now + 120_000;
  sound.beep('lap');
  rumble(controls.state.pad, 0.5, 0.5, 150);
  osd.flash(`ROBBED BOSS  +£${take}\n£${cash.toLocaleString()} IN YOUR POCKET`, 3);
}

/** From the drone into the car: only when it's close by. */
/** The engine starting, as you get into a car that was standing there. */
function startUp(): void {
  if (car.tracked || traits(car.kind).voice?.electric) return;
  const v = traits(car.kind).voice;
  sound.startCar(car.kind === 'supercar', car.kind === 'bus' || car.kind === 'mrap' || car.kind === 'policeTruck' || (!!v && v.span < 2600));
}

function getInCar(): void {
  if (heliGap() < HELI_REACH) {
    if (heliSeat() !== 'pilot') enterGunner();
    else enterHeli();
    return;
  }
  const me = walking ? walker.pilot.chest(footAt) : drone.state.pos;
  const gap = me.distanceTo(car.local(0, car.height / 2, carAim));
  // Another player's car closer than yours: ride with them.
  const other = rideNear();
  if (other && coop.nearestCar(me)!.distance < gap) {
    rideWith(other);
    return;
  }
  const off = offroaderGap();
  if (off < config.driving.enterDistance && off < gap) {
    takeOffroader();
    return;
  }
  // A vehicle on the road (or parked) nearer than your own car: take it.
  const road = takeableNear();
  if (road && (gap >= config.driving.enterDistance || road.gap + 1.5 < gap)) {
    takeVehicle(road);
    return;
  }
  if (gap >= config.driving.enterDistance) {
    osd.flash(`CAR TOO FAR (${Math.round(gap)} M)`);
    sound.beep('error');
    return;
  }
  drone.disarm();
  setWalking(false);
  driving = true;
  carCamReady = false;
  if (Math.abs(car.speed) < 1) startUp();
}

/**
 * Out of the car on foot, by the driver's door (or the other side if that's
 * against a wall). You can bail out on the move: a little over walking pace
 * you stumble out; faster, you're thrown down and tumble (carried on the way
 * the car was going, but only a few metres), take a knock, and get back up.
 * The empty car brakes itself to a stop.
 */
function getOutOnFoot(): void {
  const moving = car.velocity(new Vector3());
  const right = new Vector3(Math.cos(car.heading), 0, Math.sin(car.heading));
  // The bus: out of its own doors, at the front on the pavement side.
  const bus = car.kind === 'bus';
  const centre = car.local(bus ? 4.14 : 0, 0.9, new Vector3());
  const out = car.width / 2 + 0.55;
  // Out of the driver's door (the side the wheel is on); the other side if there's a wall there.
  let side = bus || (carSeats(car.kind)[0]?.hip[0] ?? -1) < 0 ? -1 : 1;
  const blocked = (s: number) => (collision.rayStatic(centre, footDir.copy(right).multiplyScalar(s), out + 0.4) ?? Infinity) < out + 0.4;
  if (blocked(side) && !blocked(-side)) side = -side;
  const at = centre.addScaledVector(right, side * out);
  at.y = car.pos.y + 0.5;
  driving = false;
  drone.disarm();
  // The drone rides along on the car roof until you want it back.
  car.local(0, car.height + config.models[modelId()].half.y + 0.05, carAim);
  drone.reset({ x: carAim.x, y: carAim.y, z: carAim.z, headingDeg: (car.heading * 180) / Math.PI });
  prev.copy(drone.state);
  accumulator = 0;
  // Standing by the door, looking the way the car faces.
  landOnFoot(at, car.heading, moving, right.multiplyScalar(side));
}

/**
 * Out of a car at `at`, facing `heading`: `moving` is the car's velocity and
 * `outward` the way out of the door. Slow, you just step out; a little over
 * walking pace you stagger; fast, you're thrown down and tumble.
 */
function landOnFoot(at: Vector3, heading: number, moving: Vector3, outward: Vector3): void {
  const v = Math.hypot(moving.x, moving.z);
  walker.place(at, heading);
  setWalking(true);
  if (v < STUMBLE_SPEED) {
    osd.flash('ON FOOT', 1.5);
    return;
  }
  const pad = controls.state.pad;
  const along = moving.multiplyScalar(1 / v);
  if (v < TUMBLE_SPEED) {
    // Jumped out a bit fast: you land running and stagger on a step or two.
    walker.knock(along, Math.min(4, v * 0.6));
    rumble(pad, 0.4, 0.5, 120);
    osd.flash('ON FOOT', 1.5);
    return;
  }
  // Thrown out at speed: the body tumbles on, slowed right down (you don't keep the car's speed),
  // with a little push away from the door.
  const carry = Math.min(6.5, 2 + v * 0.22);
  tumbleVel.set(along.x * carry + outward.x * 1.2, 1.2, along.z * carry + outward.z * 1.2);
  walker.pilot.gait = 0;
  walker.pilot.air = true;
  walker.pilot.hideHead = false;
  walker.pilot.solve();
  strike.figures.delete(walker.pilot);
  tumble = strike.tumble(walker.pilot.frames, walker.pilot.paint, walker.pilot.figure, tumbleVel);
  tumbleFor = 0;
  tumbleCam.copy(rig.camera.position);
  const damage = Math.round(Math.min(45, 5 + (v - TUMBLE_SPEED) * 2.2));
  walkerHp = 100 - damage;
  walkerSafeFor = 0;
  sound.impact(Math.min(1, 0.4 + v / 40));
  rumble(pad, 1, 1, 350);
  osd.flash(`BAILED OUT AT ${Math.round(v * 3.6)} KM/H  −${damage}`, 2);
}

/** The tumble's over: you get up where your body came to rest, facing the way you were looking. */
function getUp(): void {
  if (!tumble) return;
  const at = tumble.torso(new Vector3());
  strike.endTumble(tumble);
  tumble = null;
  walker.place(at, walker.yaw);
  strike.figures.add(walker.pilot);
}

/** Back to the drone: it's put down in front of you, disarmed, and you fly it. */
function backToDrone(): void {
  const p = walker.pos;
  const fwd = footDir.set(Math.sin(walker.yaw), 0, -Math.cos(walker.yaw));
  const half = config.models[modelId()].half.y;
  // A metre and a half ahead, unless something's in the way.
  const eye = footAt.copy(p);
  eye.y += 0.5;
  const ahead = Math.min(1.5, (collision.rayStatic(eye, fwd, 1.9) ?? 2.3) - 0.4);
  const x = p.x + fwd.x * Math.max(0, ahead);
  const z = p.z + fwd.z * Math.max(0, ahead);
  setWalking(false);
  controls.zeroThrottle();
  drone.reset({ x, y: p.y + half + 0.05, z, headingDeg: (walker.yaw * 180) / Math.PI });
  drone.disarm();
  prev.copy(drone.state);
  accumulator = 0;
  rig.snap();
}

/** When you'll next be told your gun's under your coat (ms). */
let gunTipAt = 0;
/** On foot or not; your pilot is drawn (and a target) only while on foot and alive. */
function setWalking(on: boolean): void {
  endRide();
  if (tumble) strike.endTumble(tumble);
  tumble = null;
  walking = on;
  gun.reset();
  walkerDeadFor = null;
  zDowned = false;
  walkerHp = horde.active ? zMaxHp : 100;
  if (horde.active) gun.reserve = Math.max(gun.reserve, ECONOMY.startReserve);
  walkerSafeFor = 0;
  if (on) strike.figures.add(walker.pilot);
  else strike.figures.delete(walker.pilot);
}

/** Your punch has landed: see who it caught. */
function throwPunch(pad: Gamepad | null): void {
  const p = walker.pilot;
  p.fist(footFist);
  footDir.set(Math.sin(p.heading), 0, -Math.cos(p.heading));
  // Start the check from the shoulder side, so someone pressed right up against you still counts.
  footFist.addScaledVector(footDir, -0.3);
  const reach = PUNCH_REACH + 0.3;
  const player = coop.active ? coop.punchPlayer(footFist, footDir, reach) : 0;
  if (player) {
    rumble(pad, 0.7, 0.9, 140);
    sound.impact(0.45);
    osd.flash(`P${player} KNOCKED OUT`, 2);
    return;
  }
  const cop = police.within(footFist, footDir, reach);
  if (cop) {
    rumble(pad, 0.7, 0.9, 140);
    sound.impact(0.45);
    if (police.hit(cop, 40, false, footFist.clone()) === 'down') osd.flash(`${UNIT_NAMES[cop.kind]} KNOCKED OUT`, 2);
    return;
  }
  const i = strike.punchTarget(footFist, footDir, reach);
  if (i < 0) return;
  rumble(pad, 0.7, 0.9, 140);
  sound.impact(0.45);
  const result = coop.punch(i, footFist);
  if (result) punchLanded(result);
}

/** What's in your hands, for the kill cards. */
const weaponName = (): string => (bladeOut() ? 'Katana' : gun.weapon.label);

/** What your punch (or round) got, on the OSD (and the radio for the special targets). */
function punchLanded(r: StrikeResult, shot = false, head = false, card?: [weapon: string, line: string]): void {
  // (Run down or blown up: already reported, by roadkill or weaponStrike.)
  if (r.civilians + r.specials.length && (shot || !card)) policeCrime(shot ? 'murder' : 'assault');
  if (shot) crosshair.hit(true);
  // A kill with a round: how far it was, and a bonus for a long shot at an enemy.
  const hit = shot ? recentHit() : null;
  if (hit) head ||= hit.head;
  const range = hit ? shotLine(hit.dist, head, r.hostiles + r.vips + r.specials.length > 0) : '';
  if (shot && hitAnything(r)) myKill(r.specials[0] ?? (r.charvas ? 'CHARVA' : r.vips ? 'VIP' : r.hostiles ? 'HOSTILE' : 'CIVILIAN'), head, [card?.[0] ?? weaponName(), hit ? `${Math.round(hit.dist)} M` : ''].filter(Boolean).join(' · '));
  if (r.specials[0]) {
    // A special target gets their own kill card, as with a bomb, for a few seconds.
    if (card) aftermathUi.show(r, card[0], card[1]);
    else aftermathUi.show(r, shot ? weaponName() : 'Bare hands', shot ? (head ? 'HEADSHOT CONFIRMED' : 'KILL CONFIRMED') : 'KNOCKOUT CONFIRMED');
    if (range) osd.flash(range, 3);
    if (knockoutCard) clearTimeout(knockoutCard);
    knockoutCard = setTimeout(() => {
      knockoutCard = 0;
      if (!aftermath) aftermathUi.hide();
    }, 4000);
    voice.say(`${r.specials[0].toLowerCase()} eliminated.`);
  } else if (shot) osd.flash(`${r.charvas ? 'CHARVA ELIMINATED' : r.vips ? 'VIP DOWN' : r.hostiles ? 'HOSTILE DOWN' : r.civilians ? 'CIVILIAN DOWN' : 'KILL'}${head ? '  HEADSHOT' : ''}${range ? `\n${range}` : ''}`, range.includes('LONG') ? 3 : 1.8);
  else osd.flash(r.vips ? 'VIP KNOCKED OUT' : r.hostiles ? 'KNOCKOUT' : 'CIVILIAN DOWN', 2);
}

/** Your last round (or missile) that hit something: how far away (m), whether in the head, and when (ms). */
let lastHit: { dist: number; head: boolean; t: number } | null = null;

/** The last hit, if it was in the last few seconds (a co-op guest hears what it got a moment later); used up once read. */
function recentHit(): { dist: number; head: boolean } | null {
  const h = lastHit && performance.now() - lastHit.t < 3000 ? lastHit : null;
  lastHit = null;
  return h;
}

/** Kills of enemies from this far (m) or more are long shots, worth a bonus. */
const LONG_SHOT = 100;
const LONGEST_KEY = 'propwash.longestShot.v1';

/** The bonus for a kill `dist` m away: none under LONG_SHOT, then 2 points a metre past 50 m (half as much again for a headshot), in tens. */
function longShotBonus(dist: number, head: boolean): number {
  if (dist < LONG_SHOT) return 0;
  const base = (dist - 50) * 2;
  return Math.round((head ? base * 1.5 : base) / 10) * 10;
}

function longestShot(): number {
  try {
    return Number(localStorage.getItem(LONGEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

/**
 * The line under a gun kill: how far it was ("212 M"), and for an enemy at
 * long range the bonus ("LONG SHOT +320", added to the score, the team's in
 * co-op) and "NEW LONGEST" when it beats your longest kill yet (kept in
 * the browser).
 */
function shotLine(dist: number, head: boolean, enemy: boolean): string {
  const d = Math.round(dist);
  const bonus = enemy ? longShotBonus(d, head) : 0;
  let line = `${d} M`;
  if (bonus) {
    coop.addPoints(bonus);
    line += `  LONG SHOT +${bonus}`;
  }
  if (enemy && d >= LONG_SHOT && d > longestShot()) {
    try {
      localStorage.setItem(LONGEST_KEY, String(d));
    } catch {
      // Storage blocked: no record this time.
    }
    line += '  NEW LONGEST';
  }
  return line;
}

/**
 * Change guns on foot: `step` through the list (+1 next, -1 back, wrapping
 * round), or straight to number `pick` (0-based) when that's 0 or more. The
 * old gun goes away as it is (set-up and rounds left) and the new one comes
 * up as you last had it; the gun list pops up on the right.
 */
function switchGun(step: number, pick: number): void {
  const now = myLoadout().gun;
  // The katana sits after the last gun (key 8). On foot only, and never in the gun arenas.
  const N = WEAPON_IDS.length;
  const canBlade = bladeAllowed();
  const slots = canBlade ? N + 1 : N;
  const i = bladeOut() ? N : WEAPON_IDS.indexOf(now);
  const slot = pick >= 0 ? pick : (i + step + slots) % slots;
  if (slot === N && !sniper.fighting) {
    if (!canBlade) return osd.flash('NO KATANA IN HERE', 1.5);
    weaponBar.show('katana');
    if (!bladeOut()) drawBlade(true);
    return;
  }
  const id = WEAPON_IDS[slot];
  if (!id) return;
  if (sniper.fighting) {
    osd.flash('BOLT RIFLE ONLY IN A SNIPER ROUND', 1.5);
    return;
  }
  weaponBar.show(id);
  const away = bladeOut();
  if (away) drawBlade(false);
  if (id === now) return away ? sound.reload('seat') : undefined;
  selectGun(id);
  gun.setLoadout(rifleLoadout());
  sound.reload('seat');
}

// ---- The katana ------------------------------------------------------------

const viewKatana = new ViewKatana();
viewPass.holder.add(viewKatana.group);
const bodyKatana = new BodyKatana();
scene.add(bodyKatana.group);
/** How far the blade reaches from your chest to theirs (m). */
const BLADE_REACH = 2.35;
/** Damage to a zombie too big to go down in one cut, and to another player. */
const BLADE_DAMAGE = 420;
/** A cut asked for while the last one's still going: starts as soon as it can. */
let bladeWant = 0;
let bladeWasHeld = false;
const cutWay = new Vector3();
const cutFrom = new Vector3();
const UP_Y = new Vector3(0, 1, 0);

const bladeOut = (): boolean => walker.pilot.bladeOut;
const bladeAllowed = (): boolean => walking && !inArena && !warehouse.active && !duel.active && !sniper.fighting;

/** Draw the katana, or put it away. */
function drawBlade(on: boolean): void {
  const p = walker.pilot;
  if (p.bladeOut === on) return;
  p.bladeOut = on;
  bladeWant = 0;
  if (!on) return;
  p.blade.draw();
  viewKatana.motion.draw();
  sound.bladeRing(0.5);
}

/** Said it's the edge, till you're well back in. */
let edgeTold = false;
/** The edge of the map: on foot or driving you can't go past it; flying, you're blown back in. */
function mapEdge(dt: number): void {
  const pos = flying ? heli.pos : driving ? car.pos : walking ? walker.pos : drone.armed ? drone.state.pos : null;
  if (!pos || gunner) return;
  const out = Math.max(Math.abs(pos.x), Math.abs(pos.z)) - EDGE;
  if (out < -15) edgeTold = false;
  if (out < -2) return;
  if (!edgeTold) {
    edgeTold = true;
    osd.flash('EDGE OF THE MAP  TURN BACK', 2.2);
  }
  if (out <= 0) return;
  for (const k of ['x', 'z'] as const) {
    const side = Math.sign(pos[k]);
    const over = Math.abs(pos[k]) - EDGE;
    if (over <= 0) continue;
    if (flying || !(driving || walking)) {
      const vel = flying ? heli.vel : drone.state.vel;
      if (vel[k] * side > 0) vel[k] *= Math.max(0, 1 - 2.5 * dt);
      vel[k] -= side * Math.min(150, 6 + over * over * 0.4) * dt;
      continue;
    }
    pos[k] = EDGE * side;
    if (!driving) continue;
    const v = car.velocity(edgePush)[k];
    if (v * side > 0) car.shove(edgePush.set(0, 0, 0).setComponent(k === 'x' ? 0 : 2, -v * 1.15), 0);
  }
}
const edgePush = new Vector3();

/** The katana, before your body moves: start and run its cuts, and land them. */
function bladeInput(dt: number, f: ControlState['foot'], pad: Gamepad | null): void {
  const p = walker.pilot;
  if (!p.bladeOut) return;
  if (!bladeAllowed()) return drawBlade(false);
  if (uiOpen() || zDowned) return;
  const pressed = f.fire && !bladeWasHeld;
  bladeWasHeld = f.fire;
  // No fists with a sword in them: the punch button swings it too.
  if (pressed || f.punch) bladeWant = 0.3;
  else bladeWant = f.fire ? 0.05 : Math.max(0, bladeWant - dt);
  f.punch = false;
  const m = p.blade;
  if (bladeWant > 0 && m.canSwing && p.vault < 0) {
    const next = (m.swing + 1) % SWINGS.length;
    m.start(next);
    viewKatana.motion.start(next);
    bladeWant = 0;
    sound.bladeSwing();
  }
  const running = p.gait === 2 && !p.air;
  viewKatana.motion.advance(dt, running);
  if (m.advance(dt, running)) slash(pad);
}

/** The blade is passing in front of you: cut whoever it reaches, along the angle it's really travelling. */
function slash(pad: Gamepad | null): void {
  const p = walker.pilot;
  const swing = SWINGS[p.blade.swing]!;
  const fwd = footDir.set(Math.sin(walker.yaw), 0, -Math.cos(walker.yaw));
  const side = lightSide.set(-fwd.z, 0, fwd.x);
  const way = cutWay.copy(side).multiplyScalar(swing.way.x).addScaledVector(UP_Y, swing.way.y).normalize();
  const from = p.chest(cutFrom);
  from.y += 0.1;
  /** The cut through someone whose chest is here: the plane the blade swept, just off centre so no two are the same. */
  const cutAt = (chest: Vector3): Shot => {
    const point = chest.clone();
    point.y += swing.high + (Math.random() - 0.5) * 0.06;
    if (Math.abs(way.y) > 0.9) point.addScaledVector(side, (Math.random() - 0.5) * 0.1);
    const plane = new Vector3().crossVectors(way, fwd).normalize();
    // Never dead level: the top half needs a slope to slide off.
    if (Math.abs(plane.y) > 0.97) plane.addScaledVector(side, 0.16).normalize();
    return { point, dir: way.clone().multiplyScalar(0.9).addScaledVector(fwd, 0.45).normalize(), weapon: 'katana', cut: plane };
  };
  let hits = 0;
  if (horde.active) {
    for (const { z, chest } of horde.slashTargets(from, fwd, BLADE_REACH)) {
      hits++;
      const shot = cutAt(chest);
      if (horde.shoot(z, BLADE_DAMAGE * zDamageMul, false, from.clone(), shot.point, shot)) myKill(z.type.name.toUpperCase(), false, 'KATANA');
    }
  }
  const cop = police.within(from, fwd, BLADE_REACH);
  if (cop) {
    hits++;
    if (police.hit(cop, 150, false, from.clone(), cutAt(cop.chest(new Vector3()))) === 'down') {
      osd.flash(`${UNIT_NAMES[cop.kind]} CUT DOWN`, 1.6);
      myKill(UNIT_NAMES[cop.kind], false, 'KATANA');
    }
  }
  for (const { i, chest } of strike.slashTargets(from, fwd, BLADE_REACH)) {
    hits++;
    lastHit = null;
    const result = coop.punch(i, from.clone(), true, false, cutAt(chest));
    if (result) punchLanded(result, true, false, ['Katana', 'CUT DOWN']);
  }
  if (coop.active) {
    for (const { player, chest } of coop.slashPlayers(from, fwd, BLADE_REACH)) {
      if (collision.rayStatic(from, footAt.copy(chest).sub(from).normalize(), Math.max(0.05, from.distanceTo(chest) - 0.25)) !== null) continue;
      hits++;
      coop.shootPlayer(player, 100, from.clone(), false, false, cutAt(chest));
      osd.flash(`P${player} CUT DOWN`, 1.5);
    }
  }
  if (hits) {
    sound.bladeCut();
    crosshair.hit(true);
    rumble(pad, 0.5, 0.9, 110);
    return;
  }
  // Nobody there: a bin, a shop window or a wall may be.
  const hit = ownRay(from, fwd, 1.7, -1);
  if (!hit) return;
  footAt.copy(from).addScaledVector(fwd, hit.toi);
  const pane = map.shopGlass.byCollider(hit.handle);
  const bin = map.bins.byCollider(hit.handle);
  if (pane >= 0) smashGlass(pane, true);
  else if (bin >= 0) knockBin(bin, way.x + fwd.x, way.z + fwd.z, 4, true);
  else {
    strike.sparksAt(footAt);
    sound.bladeRing(1);
    shootSign(hit.handle, 2.5, fwd, footAt);
  }
  rumble(pad, 0.4, 0.4, 70);
}

/** Draw the katana for this frame: over the view in first person, in your hands otherwise. */
function placeBlade(dt: number, first: boolean, lookX: number): void {
  viewKatana.group.visible = first && walker.pilot.vault < 0;
  bodyKatana.group.visible = !first && walker.pilot.vault < 0;
  if (first) viewKatana.update(dt, gunSpeed(), lookX);
  else bodyKatana.update(walker.pilot.blade, walker.pilot.torsoFrame, walker.pilot.bladeHeld);
}

/**
 * The rifle, every frame: trigger, recoil into the view, the first-person
 * rifle or the one in the pilot's hands, rounds fired, the aiming laser and
 * the crosshair. Everything's put away when you're not on foot (or dead).
 */
function footGun(dt: number, f: ControlState['foot'], pad: Gamepad | null): void {
  // On foot, or riding in someone's car with the rifle out of the window.
  const ride = gunCar();
  const alive = (walking && walkerDeadFor === null && !tumble) || !!ride;
  const p = walker.pilot;
  const first = ride ? carView === 'bonnet' : walker.firstPerson;
  weaponLight.intensity = 0;
  walker.pilot.torch = false;
  const hidden = walker.concealed;
  walker.concealed = false;
  viewKatana.group.visible = bodyKatana.group.visible = false;
  if (ride && p.bladeOut) drawBlade(false);
  if (!alive) {
    gun.view.group.visible = false;
    gun.body.group.visible = false;
    scopeView.update(null, 0);
    p.hideArms = false;
    gunFx.laser(null, laserEnd);
    crosshair.update(dt, false, 0, false);
    return;
  }
  if (!uiOpen() && (f.gunStep !== 0 || f.gunPick >= 0)) switchGun(f.gunStep, f.gunPick);
  if (p.bladeOut) {
    gun.update(dt, NO_TRIGGER, false);
    gun.view.group.visible = false;
    gun.body.group.visible = false;
    scopeView.update(null, 0);
    gunFx.laser(null, laserEnd);
    seek(dt, false);
    rig.camera.updateMatrixWorld();
    viewPass.sync(rig.camera, VIEW_FOV + 8);
    p.hideArms = first;
    placeBlade(dt, first, f.lookX);
    crosshair.update(dt, !uiOpen() && !walker.sprinting, 5, false);
    return;
  }
  // In the bank as a customer: the gun's under your coat till you go for it.
  walker.concealed = !ride && heist.conceals(hidden) && gun.ads < 0.15 && !f.fire && !f.aim;
  if (walker.concealed && !hidden && performance.now() > gunTipAt) {
    osd.flash('GUN HIDDEN · AIM TO DRAW IT', 2.5);
    gunTipAt = performance.now() + 30000;
  }
  const canShoot = !uiOpen() && !walker.sprinting && p.punch < 0 && !sniper.holdFire && !duel.holdFire && !duelFrozen;
  const shots = gun.update(dt, uiOpen() ? NO_TRIGGER : f, canShoot);
  walker.pitch = Math.min(1.1, walker.pitch + gun.recoil.pitch);
  p.rifleKey = loadoutKey(gun.loadout);
  walker.yaw += gun.recoil.yaw;

  const cam = rig.camera;
  cam.updateMatrixWorld();
  cam.getWorldDirection(aimDir);
  // The weapon light: H (or hold X) switches it; it shines from the gun's right side where you look.
  const torch = TORCHES[gun.loadout.torch];
  if (f.light && !uiOpen()) {
    if (torch.power > 0) {
      weaponLightOn = !weaponLightOn;
      if (!weaponLight.parent) scene.add(weaponLight, weaponLight.target);
      sound.gunClick(1.5, 0.3);
    } else osd.flash('NO FLASHLIGHT FITTED · ARMOURY', 1.5);
  }
  if (weaponLightOn && torch.power > 0) {
    const from = first ? cam.position : footEye;
    lightSide.set(-aimDir.z, 0, aimDir.x).normalize();
    weaponLight.position.copy(from).addScaledVector(lightSide, 0.16).addScaledVector(aimDir, first ? 0.45 : 0.9);
    weaponLight.position.y -= 0.1;
    weaponLight.target.position.copy(from).addScaledVector(aimDir, 20);
    weaponLight.target.updateMatrixWorld();
    weaponLight.color.set(torch.colour);
    weaponLight.distance = torch.range;
    weaponLight.angle = torch.cone;
    weaponLight.intensity = 70 * torch.power;
    walker.pilot.torch = !ride;
  }
  const room = first ? (collision.rayStatic(cam.position, aimDir, 1.2) ?? 1.2) : 1.2;
  // The rifle's own lens: narrower than the world's at the hip, about the sight's when aimed.
  viewFov = MathUtils.lerp(VIEW_FOV, MathUtils.clamp(gun.adsFov, 40, 62), gun.ads);
  viewPass.sync(cam, viewFov);
  gun.placeView(dt, first && !walker.concealed, gunSpeed(), f.lookX, room, walker.sprinting);
  p.hideArms = first && !walker.concealed;
  const body = gun.body.group;
  // In a closed cab (see carSeats) your pilot isn't drawn, so neither is the rifle.
  body.visible = !first && !walker.concealed && !(ride && carSeats(ride.kind)[riding ? riding.seat : 0]?.closed);
  if (!first) {
    p.placeRifle(body);
    body.updateMatrixWorld();
  } else gun.view.group.updateMatrixWorld(true);
  // Third person: the light sits on the rifle and shines down its barrel, wherever it points.
  if (!first && weaponLightOn && torch.power > 0) {
    weaponLight.position.copy(gun.body.laser).applyMatrix4(body.matrixWorld);
    lightSide.set(0, 0, -1).transformDirection(body.matrixWorld);
    weaponLight.target.position.copy(weaponLight.position).addScaledVector(lightSide, 20);
    weaponLight.target.updateMatrixWorld();
  }
  const ret = RETICLES[gun.loadout.reticle];
  scopeView.update(first && gun.scoped && !uiOpen() ? gun.loadout.optic : null, gun.ads, ret.css, ret.glow);

  const launcher = gun.loadout.gun === 'launcher';
  // (Firing starts the reload, which stops the seeker: take the lock first.)
  const lock = seeking && seeking.k >= LOCK_SEC ? { ...seeking.t } : null;
  seek(dt, launcher && canShoot && (gun.reloading === 0 || shots > 0) && gun.ads > 0.5 && !uiOpen());
  if (launcher) for (let i = 0; i < shots; i++) fireMissile(first, pad, lock);
  else for (let i = 0; i < shots; i++) for (let k = 0; k < gun.pellets; k++) fireRound(first, pad, k === 0);

  // The laser, zeroed on whatever's in the middle of the screen.
  if (gun.laserOn && gun.ads > 0.5 && !walker.sprinting && gun.reloading === 0 && !uiOpen() && !(first && gun.scoped && gun.ads > 0.9)) {
    const hit = ownRay(cam.position, aimDir, RANGE, shotIgnore());
    laserEnd.copy(cam.position).addScaledVector(aimDir, hit ? hit.toi : RANGE);
    if (first) viewPass.toMain(gun.view.laser.getWorldPosition(muzzleAt), cam);
    else muzzleAt.copy(gun.body.laser).applyMatrix4(body.matrixWorld);
    const beam = LASERS[gun.loadout.laser];
    gunFx.setLaserColour(beam.colour, beam.dot);
    gunFx.laser(muzzleAt, laserEnd);
  } else gunFx.laser(null, laserEnd);

  // Crosshair: the spread across the screen, in pixels.
  const half = Math.tan(MathUtils.degToRad(cam.fov / 2));
  const gap = (Math.tan(gun.spread(gunSpeed())) / half) * (window.innerHeight / 2);
  const show = !uiOpen() && !walker.concealed && !walker.sprinting && !(first && gun.ads > 0.6);
  crosshair.update(dt, show, gap, !first && gun.ads > 0.6);
}

/** What the launcher's seeker is tracking, and how far its lock has built (s). */
let seeking: { t: MissileTarget; k: number } | null = null;
const lockables: MissileTarget[] = [];
const seekAt = new Vector3();
/** Half-angle of the seeker's view (rad). It only looks while you're aiming. */
const SEEK_CONE = 0.075;
const SEEK_RANGE = 550;
/** Seconds on target to lock. */
const LOCK_SEC = 1.1;

/**
 * The homing launcher's seeker, every frame while it's out: the vehicle or
 * helicopter nearest the middle of the view (within its cone and range, in
 * plain sight) is tracked, and held on for LOCK_SEC it's locked. Looking
 * away, or losing sight of it, starts over. Draws the box and plays the tone.
 */
function seek(dt: number, active: boolean): void {
  if (!active) {
    seeking = null;
    lockBox.hide();
    sound.lockTone('off');
    return;
  }
  const cam = rig.camera;
  const cone = SEEK_CONE;
  let best: MissileTarget | null = null;
  let bestAngle = cone;
  for (const t of strike.lockables(lockables)) {
    const at = strike.machineCentre(t.m, t.i, seekAt);
    if (!at) continue;
    const d = at.distanceTo(cam.position);
    if (d > SEEK_RANGE || d < 8) continue;
    const angle = aimDir.angleTo(footAt.copy(at).sub(cam.position));
    if (angle >= bestAngle) continue;
    best = t;
    bestAngle = angle;
  }
  // Nothing solid (the terrain, a building) in the way of the one it's after.
  if (best) {
    const at = strike.machineCentre(best.m, best.i, seekAt)!;
    const d = at.distanceTo(cam.position);
    footAt.copy(at).sub(cam.position).divideScalar(d);
    if (collision.rayStatic(cam.position, footAt, d - 4) !== null) best = null;
  }
  const half = Math.tan(MathUtils.degToRad(cam.fov / 2));
  const ringPx = (Math.tan(cone) / half) * (window.innerHeight / 2);
  if (!best) {
    seeking = null;
    lockBox.searching(ringPx);
    sound.lockTone('off');
    return;
  }
  if (seeking && seeking.t.m === best.m && seeking.t.i === best.i) seeking.k += dt;
  else seeking = { t: best, k: 0 };
  const k = Math.min(1, seeking.k / LOCK_SEC);
  const p = strike.machineCentre(best.m, best.i, seekAt)!.project(cam);
  lockBox.show(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight, k, ringPx);
  sound.lockTone(k >= 1 ? 'lock' : 'seek');
}

/** Fire the launcher: a missile from the tube, homing on the target if it's locked, otherwise straight where you're aiming. */
function fireMissile(first: boolean, pad: Gamepad | null, locked: MissileTarget | null): void {
  const cam = rig.camera;
  if (first) viewPass.toMain(gun.view.muzzle.getWorldPosition(muzzleAt), cam);
  else muzzleAt.copy(gun.body.muzzle).applyMatrix4(gun.body.group.matrixWorld);
  // Aim at what's in the middle of the screen, from the front of the tube (clear of the pilot).
  const hit = ownRay(cam.position, aimDir, RANGE, shotIgnore());
  shotEnd.copy(cam.position).addScaledVector(aimDir, hit ? hit.toi : RANGE);
  shotDir.copy(shotEnd).sub(muzzleAt).normalize();
  if (shotDir.dot(aimDir) < 0.5) shotDir.copy(aimDir);
  const from = footFist.copy(muzzleAt).addScaledVector(shotDir, 0.4);
  missiles.launch(from, shotDir, locked, shotIgnore());
  sound.missileLaunch(0);
  seeking = null;
  // The backblast out of the back of the tube.
  gunFx.shot(muzzleAt, from, first ? 0.9 : 1.4, false);
  if (coop.active) coop.gunfire(muzzleAt, shotEnd, false, gun.weapon.heavy);
  osd.flash(locked ? 'MISSILE AWAY  LOCKED' : 'MISSILE AWAY', 1.5);
  rumble(pad, 1, 1, 160);
}

/**
 * One round (or one pellet of a shotgun shot: `lead` is the first, which
 * brings the flash, the case and the noise for other players): where it goes
 * (spread from the middle of the screen), what it hits, and the show.
 */
function fireRound(first: boolean, pad: Gamepad | null, lead = true): void {
  const cam = rig.camera;
  const range = gun.range;
  const p = walker.pilot;
  // A random direction inside the spread cone.
  const spread = gun.spread(gunSpeed()) * Math.sqrt(Math.random());
  const a = Math.random() * Math.PI * 2;
  gunRight.set(1, 0, 0).applyQuaternion(cam.quaternion);
  const up = footDir.set(0, 1, 0).applyQuaternion(cam.quaternion);
  shotDir.copy(aimDir).addScaledVector(gunRight, Math.cos(a) * spread).addScaledVector(up, Math.sin(a) * spread).normalize();

  // From the camera, starting level with the pilot in third person (so no one behind you is hit).
  shotFrom.copy(cam.position);
  if (!first) {
    p.chest(footFist);
    shotFrom.addScaledVector(shotDir, Math.max(0, footFist.sub(cam.position).dot(shotDir) + 0.35));
  }
  let hit = ownRay(shotFrom, shotDir, range, shotIgnore());
  shotEnd.copy(shotFrom).addScaledVector(shotDir, hit ? hit.toi : range);
  if (!first) {
    // In third person the round really leaves the rifle: something between it and the aim point stops it.
    p.chest(footFist).y += 0.2;
    const d = footFist.distanceTo(shotEnd);
    const dir = footAt.copy(shotEnd).sub(footFist).divideScalar(d || 1);
    const block = ownRay(footFist, dir, Math.max(0, d - 0.3), shotIgnore());
    if (block) {
      hit = block;
      shotFrom.copy(footFist);
      shotDir.copy(dir);
      shotEnd.copy(footFist).addScaledVector(dir, block.toi);
    }
  }

  // Another player's drone in the way?
  const travelled = shotFrom.distanceTo(shotEnd);
  const drone = coop.active ? coop.droneAlong(shotFrom, shotDir, travelled) : null;
  // Sniper practice: the steel targets down the deck.
  if (lead) sniper.fired();
  if (lead && warehouse.active) warehouse.fired(shotFrom);
  if (lead) heist.noise(p.chest(footFist), gun.suppressed);
  const lens = heist.shot(shotFrom, shotDir, travelled);
  if (lens) {
    strike.bulletHit(lens, footDir.copy(shotDir).negate());
    sound.glassSmash(0.35);
    osd.flash('CAMERA OUT', 1.2);
  }
  const steel = sniper.practice ? sniper.steelAlong(shotFrom, shotDir, travelled) : null;
  if (steel !== null) {
    shotEnd.copy(shotFrom).addScaledVector(shotDir, steel);
    crosshair.hit(false);
    strike.bulletHit(shotEnd, footDir.copy(shotDir).negate());
  } else if (!drone && shootLamp(shotFrom, shotDir, shotEnd)) {
    // A lamp's glass: that's where the round went.
  } else if (drone) {
    shotEnd.copy(shotFrom).addScaledVector(shotDir, drone.dist);
    coop.shootDrone(drone.player);
    crosshair.hit(true);
    osd.flash(`P${drone.player}'S DRONE SHOT DOWN`, 2);
    strike.bulletHit(shotEnd, footDir.copy(shotDir).negate());
  } else if (hit && warehouse.active && warehouse.byHandle(hit.handle)) {
    const bot = warehouse.byHandle(hit.handle)!;
    const head = warehouse.isHead(bot, hit.handle);
    lastHit = { dist: shotFrom.distanceTo(shotEnd), head, t: performance.now() };
    warehouse.shoot(bot, head, p.chest(footFist).clone());
  } else if (hit && hitPolice(hit.handle, BODY_DAMAGE * gun.weapon.damage * gun.rounds.player, HEAD_DAMAGE * gun.weapon.damage * gun.rounds.player, p.chest(footFist), gun.loadout.gun, 0.02 * gun.weapon.damage)) {
    // An officer: that's all been seen to.
  } else if (hit && horde.active && horde.byHandle(hit.handle)) {
    // A zombie: the host keeps its health; blood and the hit marker here at once.
    const z = horde.byHandle(hit.handle)!;
    const head = z.hitbox.isHead(hit.handle);
    const damage = (head ? HEAD_DAMAGE : BODY_DAMAGE) * gun.weapon.damage * gun.rounds.player * zDamageMul;
    const killed = horde.shoot(z, damage, head, p.chest(footFist).clone(), shotEnd);
    lastHit = { dist: p.chest(footFist).distanceTo(shotEnd), head, t: performance.now() };
    crosshair.hit(head || killed);
    if (killed) {
      osd.flash(head ? 'HEADSHOT' : 'ZOMBIE DOWN', 0.8);
      myKill(z.type.name.toUpperCase(), head, `${gun.weapon.label} · ${Math.round(p.chest(footFist).distanceTo(shotEnd))} M`);
    }
  } else if (hit) {
    const person = strike.personByHandle(hit.handle);
    const struck = person < 0 && coop.active ? playerStruck(hit.handle, shotEnd, shotDir) : null;
    const player = struck?.player ?? 0;
    if (person >= 0) {
      const head = strike.headshot(person, hit.handle);
      lastHit = { dist: p.chest(footFist).distanceTo(shotEnd), head, t: performance.now() };
      const result = coop.punch(person, footFist.copy(shotEnd).addScaledVector(shotDir, -0.6), true, head, { point: shotEnd.clone(), dir: shotDir.clone(), weapon: gun.loadout.gun });
      if (result) punchLanded(result, true, head);
      else crosshair.hit(true);
    } else if (player) {
      const head = !!struck?.head;
      const dmg = inArena ? rifleDamage(head, shotFrom.distanceTo(shotEnd)) : Math.round((head ? HEAD_DAMAGE : BODY_DAMAGE) * gun.weapon.damage * gun.rounds.player);
      // Rifle 1v1: the host referees the hit and works out the damage.
      if (duel.fighting) duel.reportHit(player, head, shotFrom, shotEnd);
      else coop.shootPlayer(player, dmg, footFist.copy(shotEnd).addScaledVector(shotDir, -0.6), head, struck?.vehicle, { point: shotEnd.clone(), dir: shotDir.clone(), weapon: gun.loadout.gun });
      crosshair.hit(head);
      if (head) osd.flash(`P${player} HEADSHOT  ${Math.round(p.chest(footFist).distanceTo(shotEnd))} M`, 1.5);
    } else {
      // A round through a shop window shatters it.
      const pane = map.shopGlass.byCollider(hit.handle);
      if (pane >= 0) smashGlass(pane, true);
      // A round into a bin knocks it over.
      const bin = map.bins.byCollider(hit.handle);
      if (bin >= 0) knockBin(bin, shotDir.x, shotDir.z, 5, true);
      shootPump(hit.handle, gun.weapon.damage * gun.rounds.vehicle);
      if (!shootSign(hit.handle, gun.weapon.damage, shotDir, shotEnd)) grazePole(gun.weapon.damage, shotFrom, shotDir, shotEnd);
      strike.bulletHit(shotEnd, hit.normal);
      // A vehicle or helicopter: the round takes a little off it (see StrikeWorld.shotAt).
      const machine = strike.shotAt(hit.handle, gun.weapon.damage * gun.rounds.vehicle);
      if (machine) {
        crosshair.hit(false);
        lastHit = { dist: p.chest(footFist).distanceTo(shotEnd), head: false, t: performance.now() };
        const { result } = coop.detonate(shotEnd, 'rounds', machine);
        if (result) weaponStrike(result, false);
      }
    }
  }

  if (!hit && !drone && steel === null) grazePole(gun.weapon.damage, shotFrom, shotDir, shotEnd);

  // Flash, tracer and brass from the rifle itself.
  if (first) {
    viewPass.toMain(gun.view.muzzle.getWorldPosition(muzzleAt), cam);
    viewPass.toMain(gun.view.port.getWorldPosition(portAt), cam);
    gunRight.set(1, 0, 0).applyQuaternion(cam.quaternion);
  } else {
    muzzleAt.copy(gun.body.muzzle).applyMatrix4(gun.body.group.matrixWorld);
    portAt.copy(gun.body.port).applyMatrix4(gun.body.group.matrixWorld);
    gunRight.set(Math.cos(p.heading), 0, Math.sin(p.heading));
  }
  gunFx.shot(muzzleAt, shotEnd, lead ? (first ? 0.75 : 1) * gun.flash : 0, lead && !gun.suppressed && gun.rounds.tracer);
  if (!lead) return;
  if (!gun.suppressed) shotsFired(muzzleAt, shotEnd);
  if (!gun.weapon.bolt) gunFx.eject(portAt, gunRight, walker.pos.y);
  if (coop.active) coop.gunfire(muzzleAt, shotEnd, gun.suppressed, gun.weapon.heavy);
  rumble(pad, Math.min(1, 0.35 * gun.weapon.kick), 0.6, 45);
}

/** Another player shot you on foot. */
function shotByPlayer(by: number, damage: number, from: Vector3, head: boolean, vehicle = false, hit: Shot | null = null): void {
  if (race.active) return; // racers can't be touched from outside the race
  if (heist.mates(by)) return; // you're on the same side
  // In a Rifle 1v1 only the referee's word counts (see modes/rifleDuel.ts).
  if (duel.fighting) return;
  const seated = driving || !!riding || flying || gunner;
  if ((!walking && !seated) || walkerDeadFor !== null || tumble) return;
  walkerHp -= damage;
  dmgUi.hit(damage, from);
  walkerSafeFor = 0;
  rumble(controls.state.pad, 0.8, 1, 120);
  if (seated && !vehicle) {
    // Shot through a window (or in an open vehicle): it's you that's hit.
    if (walkerHp <= 0) {
      dieInVehicle(head ? `HEADSHOT BY P${by}` : `SHOT BY P${by}`, from, 2, by, head, false);
      return;
    }
    sound.impact(0.35);
    osd.flash(`HIT BY P${by}  −${damage}`, 1.2);
    return;
  }
  if (seated) {
    // The round hit the vehicle, not you: you die only when it's destroyed.
    walkerHp += damage;
    vehicleHp -= damage;
    if (vehicleHp > 0) {
      sound.impact(0.25);
      osd.flash(`VEHICLE HIT BY P${by}  ${Math.max(0, Math.round((vehicleHp / vehicleMax()) * 100))}%`, 1.2);
      return;
    }
    vehicleHp = vehicleMax();
    if (flying) {
      heli.wreck(); // the crash takes the pilot (and the gunner) with it next frame
      return;
    }
    if (gunner) {
      heliCrashed();
      return;
    }
    const at = driving ? car.pos.clone() : (rideCar()?.pos.clone() ?? from);
    strike.wreckBlast(at.setY(at.y + 1), 2.2);
    sound.explosion(2.2, 1);
    dieInVehicle(`VEHICLE DESTROYED BY P${by}`, at, config.strike.throwSpeed, by, false, true);
    return;
  }
  if (walkerHp <= 0) {
    walkerKilled(hit?.cut ? `CUT DOWN BY P${by}` : head ? `HEADSHOT BY P${by}` : `SHOT BY P${by}`, from, 4.5, by, head, hit);
    return;
  }
  sound.impact(0.35);
  osd.flash(`HIT BY P${by}  −${damage}`, 1.2);
}

/** Another player sat in the car or helicopter whose collider `handle` a round hit (0 if none): they take the round through the bodywork. */
function inVehicleHit(handle: number): number {
  for (const h of helis) if ((handle === h.handle || h.extra.has(handle)) && h.holder && h.holder !== coop.me && h.occupied) return h.holder;
  return coop.occupantOfCar(handle);
}

/** Who a round that hit collider `handle` at `at` (going along `dir`) hit: a player directly (through a window too), or the vehicle a player's in. */
function playerStruck(handle: number, at: Vector3, dir: Vector3): { player: number; head: boolean; vehicle: boolean } {
  const direct = coop.playerByHandle(handle);
  if (direct) return { player: direct, head: coop.headshot(direct, handle), vehicle: false };
  const occupant = inVehicleHit(handle);
  if (!occupant) return { player: 0, head: false, vehicle: false };
  const through = throughVehicle(at, dir, handle);
  return through ? { ...through, vehicle: false } : { player: occupant, head: false, vehicle: true };
}

/**
 * A round from `from` along `dir` hit vehicle collider `hit` with a player in
 * it: carry on through the bodywork, and if a player sat in it is right
 * behind (seen through a window, or in an open vehicle), it's them that's hit.
 */
function throughVehicle(at: Vector3, dir: Vector3, handle: number): { player: number; head: boolean } | null {
  const start = rayFrom.copy(at).addScaledVector(dir, 0.02);
  const behind = collision.rayHit(start, dir, 5, handle);
  const player = behind ? coop.playerByHandle(behind.handle) : 0;
  return player ? { player, head: coop.headshot(player, behind!.handle) } : null;
}

/** What the vehicle you're in can take from other players' rounds before it's destroyed. */
let vehicleHp = 0;
/** Which one that is ('' none), and how worn your own is (0 as new): it doesn't mend itself while you're out of it. */
let hpFor = '';
let carWear = 0;
/** Got into (or out of) something: how much is left of it. */
function trackVehicleHp(): void {
  const now = flying || gunner ? 'heli' : driving ? 'car' : riding ? `ride${riding.car}` : '';
  if (now !== hpFor) {
    hpFor = now;
    if (now === 'car' && carWear >= 2) carWear = 0;
    vehicleHp = vehicleMax() * (now === 'car' ? 1 - carWear : 1);
  }
  if (now === 'car') carWear = Math.max(0, Math.min(1, 1 - vehicleHp / vehicleMax()));
}
function vehicleMax(): number {
  return flying || gunner ? 1500 : traits(driving ? car.kind : (rideCar()?.kind ?? '')).hp;
}

/** A soldier in the woodland combat zone shot you on foot. */
/** An achievement pops up at the top of the screen: icon, name, and what it gave you. */
function achievement(name: string, line: string, how: string): void {
  const el = document.createElement('div');
  el.className = 'achievement';
  el.innerHTML = `<div class="ach-icon"><svg viewBox="0 0 40 40" width="40" height="40"><circle cx="20" cy="13" r="7" fill="#f4f4f0"/><circle cx="20" cy="14" r="5" fill="#e0ab8a"/><path d="M8 38c0-8 5-13 12-13s12 5 12 13z" fill="#f0f0ea"/><path d="M18 26h4l-2 5z" fill="#b5162a"/><circle cx="17.5" cy="14" r="1.8" fill="none" stroke="#b08a3a" stroke-width=".9"/><circle cx="22.5" cy="14" r="1.8" fill="none" stroke="#b08a3a" stroke-width=".9"/><path d="M11 9l-3-3M29 9l3-3M13 6l-1-4M27 6l1-4" stroke="#f4f4f0" stroke-width="2" stroke-linecap="round"/></svg><span>UNLOCKED</span></div>
    <div class="ach-text"><div class="ach-tag">ACHIEVEMENT</div><div class="ach-name"></div><div class="ach-line"></div><div class="ach-how"></div></div>`;
  el.querySelector('.ach-name')!.textContent = name;
  el.querySelector('.ach-line')!.textContent = line;
  el.querySelector('.ach-how')!.textContent = how;
  document.body.append(el);
  sound.zombieCue('powerup');
  setTimeout(() => el.classList.add('out'), 7000);
  setTimeout(() => el.remove(), 8000);
}

/** A Charva's knife: you don't die, you go down in a heap for a moment and get back up. */
function stabbedByCharva(from: Vector3): void {
  if (!walking || driving || riding || flying || gunner || walkerDeadFor !== null || tumble) return;
  const away = footDir.set(walker.pos.x - from.x, 0, walker.pos.z - from.z);
  if (away.lengthSq() < 1e-4) away.set(Math.sin(walker.yaw), 0, -Math.cos(walker.yaw));
  away.normalize();
  knockFlat(tumbleVel.set(away.x * 2.2, 1.4, away.z * 2.2), 0.6);
  osd.flash('STABBED BY A CHARVA', 2);
}

/** Thrown down in a heap (a ragdoll) at `vel`, then back up on your feet: not dead. */
function knockFlat(vel: Vector3, loud: number): void {
  if (vel !== tumbleVel) tumbleVel.copy(vel);
  walker.pilot.gait = 0;
  walker.pilot.air = true;
  walker.pilot.hideHead = false;
  walker.pilot.solve();
  strike.figures.delete(walker.pilot);
  tumble = strike.tumble(walker.pilot.frames, walker.pilot.paint, walker.pilot.figure, tumbleVel);
  tumbleFor = 0;
  tumbleCam.copy(rig.camera.position);
  walkerSafeFor = 0;
  sound.impact(loud);
  rumble(controls.state.pad, 1, 1, 300);
}

function shotBySoldier(damage: number, from: Vector3): void {
  if (!walking || walkerDeadFor !== null || tumble) return;
  walkerHp -= damage;
  dmgUi.hit(damage, from);
  walkerSafeFor = 0;
  rumble(controls.state.pad, 0.6, 0.9, 90);
  if (walkerHp <= 0) {
    walkerKilled('SHOT BY A SOLDIER', from, 4);
    return;
  }
  sound.impact(0.3);
  osd.flash(`HIT  −${damage}`, 1);
}

/** Another player shot your drone out of the sky (with a bomb aboard, it goes off). */
function droneShotDown(by: number): void {
  if (walking || driving || crashedFor !== null || aftermath !== null || !drone.armed) return;
  osd.flash(`SHOT DOWN BY P${by}`, 3);
  if (bombId() !== 'none' && !tutorial.active) detonate(controls.state.pad);
  else crash(controls.state.pad);
}

/**
 * Another player's car running into you on foot: below walking pace it just
 * nudges you; faster, it knocks you flying and takes health off (about 15
 * a metre per second over 1.5 m/s), and over about 30 km/h it kills you.
 */
const trafficVel = new Vector3();
function hurtByCars(dt: number, pad: Gamepad | null): void {
  walkerSafeFor += dt;
  if (walkerSafeFor > 5 && !zDowned && !inArena) walkerHp = Math.min(horde.active ? zMaxHp : 100, walkerHp + 8 * dt);
  carHitWait -= dt;
  if (carHitWait > 0 || walker.vaulting) return;
  const hip = footAt.copy(walker.pos);
  hip.y += 0.9;
  let hit = coop.active ? coop.carAt(hip, 0.3) : null;
  // Road traffic and the computer's vehicles run you down too.
  if (!hit) {
    const v = strike.vehicleHitting(hip, 0.25, trafficVel);
    if (v) hit = { player: 0, velocity: v };
  }
  if (!hit) return;
  const v = Math.hypot(hit.velocity.x, hit.velocity.z);
  if (v < 1.5) return;
  const dir = footDir.set(hit.velocity.x / v, 0, hit.velocity.z / v);
  // A car hit never kills you: it hurts, and anything quicker than a crawl
  // throws you over the bonnet in a heap, then you get back up.
  const damage = Math.min(Math.round((v - 1.5) * 6), Math.max(0, Math.floor(walkerHp) - 10));
  walkerHp -= damage;
  if (damage > 0) dmgUi.hit(damage, footDir.clone().multiplyScalar(-4).add(walker.pos));
  walkerSafeFor = 0;
  carHitWait = 0.8;
  rumble(pad, 1, 1, 300);
  if (v >= 4 && !tumble && walkerDeadFor === null) {
    const up = Math.min(5, 1.2 + v * 0.18);
    const fling = Math.min(14, v * 0.75 + 1.5);
    knockFlat(tumbleVel.set(dir.x * fling, up, dir.z * fling), Math.min(1, 0.3 + v / 15));
    carHitWait = 2.5;
    osd.flash(hit.player ? `HIT BY P${hit.player}'S CAR  −${damage}` : `HIT BY A CAR  −${damage}`, 1.5);
    return;
  }
  walker.knock(dir, v * 0.8 + 1);
  sound.impact(Math.min(1, 0.3 + v / 15));
  osd.flash(hit.player ? `HIT BY P${hit.player}'S CAR  −${damage}` : `HIT BY A CAR  −${damage}`, 1.5);
}

/** Inside the Warehouse arena: its lights on, the hum, indoor echo, and your own footsteps (steel up top, concrete below). */
let inArena = false;
let stepAcc = 0;
const lastStep = new Vector3();
function arenaTick(dt: number): void {
  const here = walking && inRifleArena(walker.pos.x, walker.pos.z, 1) && walker.pos.y > rifleFloorY() - 2;
  if (here !== inArena) {
    inArena = here;
    showRifleArenaLights(here);
    // Walk in: the warehouse rifle with a full magazine and 90 spare. Walk out: your own kit back.
    gun.setLoadout(rifleLoadout());
    gun.reserve = here ? RIFLE.reserve : horde.active ? ECONOMY.startReserve : Infinity;
    if (here) gun.mag = gun.magSize;
    sound.indoor = here;
    // Under the warehouse roof the sun's shadows never change what you see: draw the
    // shadow map once on the way in and then stop redrawing it every frame.
    renderer.shadowMap.autoUpdate = !here;
    renderer.shadowMap.needsUpdate = true;
    lastStep.copy(walker.pos);
    stepAcc = 0;
  }
  sound.arenaHum(here ? 1 : 0);
  if (!here || walkerDeadFor !== null) return;
  const moved = Math.hypot(walker.pos.x - lastStep.x, walker.pos.z - lastStep.z);
  lastStep.copy(walker.pos);
  if (!walker.onGround || moved > 2) return;
  // On the beat of his feet: one lands every half turn of his stride.
  const step = Math.floor(walker.pilot.phase / Math.PI);
  if (step !== stepAcc && walker.speed > 0.4) {
    sound.footstep(walker.pos.y - rifleFloorY() > 0.35, 0, 0, walker.sprinting ? 0.75 : 0.45);
  }
  stepAcc = step;
  void dt;
}

/** You've been killed on foot: your body falls, everyone sees it, and you're back at the pad in a few seconds. */
function walkerKilled(message: string, from: Vector3, speed: number, by = 0, head = false, hit: Shot | null = null): void {
  if (!walking || walkerDeadFor !== null || tumble) return;
  walkerHp = 0;
  killFeed.push(by ? `P${by}` : '✖', 'YOU', message, head, 'against');
  walkerKiller = by;
  walkerHeadshot = head;
  walker.pilot.solve();
  // A round, punch or bite (not a blast): the body collapses where you stood, carrying your speed.
  let shot: Shot | null = null;
  if (speed < 10) {
    shot = hit && hit.point.distanceTo(walker.pos) < 3 ? hit : strike.shotFrom(walker.pilot.frames, from, head, speed >= 6 ? 'punch' : speed <= 3 ? 'bite' : 'rifle');
    shot.carry = walker.velocity(new Vector3());
  }
  strike.bodyDown(walker.pilot.frames, walker.pilot.paint, walker.pilot.figure, from, speed, head, shot);
  strike.figures.delete(walker.pilot);
  walkerDeadFor = 0;
  police.forget(coop.me || 1);
  walkerDied = from.clone();
  walkerDiedShot = shot ? packShot(shot) : null;
  osd.flash(message, WALKER_RESPAWN_SEC);
  sound.impact(0.8);
  sniper.died(head);
  warehouse.playerDied();
}

/** Out of the car: the drone sits on its roof, disarmed, ready to launch. Only when (nearly) stopped. */
function getOutOfCar(): void {
  if (Math.abs(car.speed) > 3) {
    osd.flash('SLOW DOWN TO GET OUT');
    sound.beep('error');
    return;
  }
  driving = false;
  controls.zeroThrottle();
  car.local(0, car.height + config.models[modelId()].half.y + 0.05, carAim);
  drone.reset({ x: carAim.x, y: carAim.y, z: carAim.z, headingDeg: (car.heading * 180) / Math.PI });
  prev.copy(drone.state);
  accumulator = 0;
  rig.snap();
}

/** Hangar preview: the car while a car row is highlighted (or the car is the chosen vehicle), else the drone. */
function previewVehicle(): void {
  const item = menu.page?.items[menu.selected];
  const group = item?.kind === 'choice' ? item.group : undefined;
  const rifle = menu.page?.title === 'ARMOURY' || (item?.kind === 'page' && item.label === 'Armoury');
  const want = rifle ? `rifle:${loadoutKey(myLoadout())}` : group === 'car' || (group === 'vehicle' && settings.car.startInCar) ? 'car' : 'drone';
  if (want === hangarShows) return;
  hangarShows = want;
  if (rifle) hangar.setModel(showRifle(myLoadout()), false, true);
  else if (want === 'car') hangar.setModel(vehicleModel(config.cars[carId()].kind, paint(settings.car.colour)), true);
  else hangar.setModel(createDroneModel({ ...currentLook(), spin: false }));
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

/** Render resolution: the preset's (never more than the screen's), scaled down by auto resolution when it's on. */
function pixelRatio(): number {
  const cap = Math.min(window.devicePixelRatio, graphicsPreset().pixelRatio);
  if (testScale !== null) return cap * testScale;
  return settings.graphics.autoRes ? cap * autoRes.scale : cap;
}

/** Apply the Graphics quality preset: render resolution and sun shadows. */
function applyGraphics(): void {
  const g = graphicsPreset();
  autoRes.reset();
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  map.setShadows(g.shadows, g.shadowMapSize);
  setBankQuality(g.pixelRatio < 1.2);
  map.setNight(settings.graphics.night || zombieNight);
  gunLight();
  race.on?.light();
  bloom.on = settings.graphics.bloom;
  // Another quality's another cost: a moment's pause in the menu while it's timed again.
  if (bloom.on && bloomFor !== settings.graphics.quality) void judgeBloom(async () => undefined);
}

const DOWN = new Vector3(0, -1, 0);

/** Is the drone resting on something (the ground, a roof, the pad)? */
function grounded(): boolean {
  const d = collision.rayStatic(drone.state.pos, DOWN, 2);
  return d !== null && d < config.models[modelId()].half.y + 0.15;
}

/** Your drone's looks, as sent to other co-op pilots. */
function netLook(): [string, number, number, string, number] {
  return [modelId(), settings.drone.frameColour, settings.drone.accentColour, bombId(), settings.drone.propColour];
}

function currentLook(): DroneLook {
  return { model: currentModel(), frame: paint(settings.drone.frameColour), accent: paint(settings.drone.accentColour), prop: paint(settings.drone.propColour), bomb: bombId(), spin: true };
}

/** Rebuild the drone (world and Hangar models, collision box) for the current Hangar choices. */
function applyLoadout(): void {
  scene.remove(model);
  model = createDroneModel(currentLook());
  scene.add(model);
  hangar.setModel(createDroneModel({ ...currentLook(), spin: false }));
  hangarShows = 'drone';
  collision.setDroneSize(config.models[modelId()].half);
  car.setLook();
}

// Compile every shader now, behind the boot screen, so the first seconds of flight don't stutter.
await loadScreen.step('SHADER WARM-UP');
await warmUp();
if (settings.graphics.bloom) await judgeBloom(nextPaint);
await loadScreen.ready();
menu.open(titlePage);
last = performance.now();
startOnFoot();
// Dev only (npm run dev): F9 opens the death test (see dev/ragdollTest.ts). Never in the website build.
const ragdollTest = import.meta.env.DEV ? new RagdollTest(strike, () => ({ pos: walker.pos, heading: walker.pilot.heading })) : null;

/**
 * Everything the graphics chip will need, sent and prepared while the boot
 * screen is up: the whole map's models and pictures, the shaders for day and
 * for night (the street lamps' lights need a set of their own; zombie mode is
 * always at night) and every gun. Left until they're first seen, each of
 * these is a freeze. It really draws them, into a corner behind the boot
 * screen: shaders aren't finished until they're used.
 */
async function warmUp(): Promise<void> {
  const view = renderer.getViewport(new Vector4());
  renderer.setViewport(0, 0, 16, 16);
  viewPass.sync(rig.camera, VIEW_FOV);
  // A gun light joins the scene for good the first time one's used: have it there from the start if any gun wears one.
  const mine = myLoadout();
  const setups: Loadout[] = [...WEAPON_IDS.map(loadoutFor), { ...mine, gun: 'sniper', optic: 'sniper', mag: 'std', laser: 'off' }, RIFLE.loadout, mine];
  if (setups.some((l) => l.torch !== 'none')) scene.add(weaponLight, weaponLight.target);
  const bodies: Object3D[] = [];
  viewKatana.group.visible = true;
  for (const l of setups) {
    gun.setLoadout(l);
    bodies.push(gun.body.group);
    gun.view.group.visible = true;
    renderer.render(viewPass.scene, viewPass.camera);
  }
  scene.add(...bodies);
  // One tick with you standing in it, so your soldier's body, everyone's parts and the grass exist.
  strike.figures.add(walker.pilot);
  strike.update(0, performance.now() / 1000);
  const lawn = new Vector3(BANJOS_HOUSE.x, terrainHeight(BANJOS_HOUSE.x, BANJOS_HOUSE.z) + 2, BANJOS_HOUSE.z);
  for (let i = 0; i < 4; i++) map.update(performance.now() / 1000, 0, lawn, lawn);
  strike.figures.delete(walker.pilot);
  // The sets of lights the game is ever drawn with: zombie night, night with headlights, the rifle arena, day.
  // Asked for all together first (browsers make them side by side), then each set drawn once.
  const sets = [[true, false, false], [true, true, false], [false, false, true], [false, false, false]] as const;
  for (const [i, [night, headlights, arena]] of [...sets, ...sets].entries()) {
    if (i) await nextPaint();
    map.setNight(night);
    car.setHeadlights(false, headlights);
    showRifleArenaLights(arena);
    // Everything shows itself except the lights: which of those are lit decides which shaders are made.
    const hidden: Object3D[] = [];
    const culled: Object3D[] = [];
    const off: Object3D[] = [];
    scene.traverse((o) => {
      if ((o as unknown as Light).isLight) {
        for (let a = o.parent; a && o.visible; a = a.parent) if (!a.visible) {
          off.push(o);
          break;
        }
      } else if (!o.visible) hidden.push(o);
      if (o.frustumCulled) culled.push(o);
    });
    for (const o of off) o.visible = false;
    for (const o of hidden) o.visible = true;
    for (const o of culled) o.frustumCulled = false;
    if (i < sets.length) renderer.compile(scene, rig.camera);
    else renderer.render(scene, rig.camera);
    for (const o of off) o.visible = true;
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
  }
  scene.remove(...bodies.filter((o) => o !== gun.body.group));
  viewKatana.group.visible = false;
  gun.view.group.visible = false;
  gun.reset();
  map.setNight(settings.graphics.night);
  renderer.setViewport(view);
}

/** See whether the bloom's free on this computer (world/bloom.ts), on the main street of the city at night. */
async function judgeBloom(breathe: () => Promise<unknown>): Promise<void> {
  bloomFor = settings.graphics.quality;
  const eye = rig.camera.clone();
  eye.position.set(DOWNTOWN.mid - 7, terrainHeight(DOWNTOWN.mid - 7, -199) + 2, -199);
  eye.lookAt(DOWNTOWN.mid + 55, eye.position.y + 5, -203);
  eye.updateMatrixWorld();
  const shown = gun.view.group.visible;
  map.setNight(true);
  map.update(performance.now() / 1000, 0, eye.position, eye.position);
  viewPass.sync(eye, VIEW_FOV);
  gun.view.group.visible = true;
  await bloom.judge('town', settings.graphics.quality, () => {
    renderer.render(scene, eye);
    viewPass.render(renderer);
  }, breathe);
  gun.view.group.visible = shown;
  map.setNight(settings.graphics.night || zombieNight);
}

/** The performance test (dev/perf.ts) has the resolution: a share of the preset's, or null when it isn't running. */
let testScale: number | null = null;
/** Left out by the switching-off test. */
const skip = { world: false, gun: false };
const perf = new PerfMonitor({
  renderer,
  scene,
  scenes: perfScenes(),
  bank: bankScenes(),
  spot: perfScenes()[0]!,
  cuts: perfCuts(),
  people: () => {
    let active = 0;
    let near = 0;
    for (const s of strike.people) {
      if (!s.alive || s.reserve) continue;
      active++;
      if (s.at.distanceToSquared(rig.camera.position) < 3600) near++;
    }
    return { active, near, zombies: horde.active ? horde.zombies.size : 0, vehicles: strike.vehicles.length };
  },
  traffic: () => coop.traffic(),
  resolution: (scale) => {
    testScale = scale;
    renderer.setPixelRatio(pixelRatio());
    frozenDrawn = false;
  },
  about: () => {
    const size = renderer.getDrawingBufferSize(new Vector2());
    return `Quality ${graphicsPreset().label}, ${size.x} x ${size.y} pixels, ${settings.graphics.night ? 'night' : 'day'}, ${coop.active ? `${coop.players.length} players` : 'solo'}, ${navigator.userAgent.includes('Chrome') ? 'Chrome' : navigator.userAgent.includes('Safari') ? 'Safari' : 'other browser'}${settings.graphics.night ? `, ${bloom.about('town')}` : ''}`;
  },
  finished: () => respawn(),
});

/** What the switching-off test leaves out, one at a time ('Everything on' is measured three times, to show how steady it is). */
function perfCuts(): PerfCut[] {
  const all: PerfCut = { name: 'Everything on' };
  const hide = (name: string, things: () => Object3D[]): PerfCut => {
    const hidden = new Set<Object3D>();
    return {
      name,
      hold: () => {
        for (const o of things()) if (o.visible) {
          hidden.add(o);
          o.visible = false;
        }
      },
      end: () => {
        for (const o of hidden) o.visible = true;
        hidden.clear();
      },
    };
  };
  const flag = (name: string, set: (on: boolean) => void): PerfCut => ({ name, begin: () => set(true), end: () => set(false) });
  const pixels = (name: string, scale: number): PerfCut => {
    const set = (s: number) => {
      testScale = s;
      renderer.setPixelRatio(pixelRatio());
    };
    return { name, begin: () => set(scale), end: () => set(1) };
  };
  return [
    all,
    flag('Nothing drawn at all', (on) => (skip.world = skip.gun = on)),
    flag('No gun in hand drawn', (on) => (skip.gun = on)),
    flag('No bloom (night only)', (on) => (bloom.skip = on)),
    { name: 'No mini map', begin: () => document.body.classList.add('perf-nomap'), end: () => document.body.classList.remove('perf-nomap') },
    { name: 'No text or mini map', begin: () => document.body.classList.add('perf-bare'), end: () => document.body.classList.remove('perf-bare') },
    flag('Shadows not redrawn', (on) => (renderer.shadowMap.autoUpdate = !on)),
    hide('No sky or clouds', () => [map.pieces.sky]),
    all,
    hide('No grass', () => [map.pieces.grass]),
    hide('No people', () => strike.peopleMeshes),
    hide('No sculpted soldiers', () => strike.peopleMeshes.slice(-1)),
    hide('No buildings', () => [map.pieces.buildings]),
    hide('No land or roads', () => [map.pieces.land, map.pieces.roads]),
    hide('No vehicles', () => strike.vehicles.map((v) => v.group)),
    pixels('Quarter of the pixels', 0.5),
    pixels('1/16 of the pixels', 0.25),
    all,
  ];
}

/** ...and round the bank (Shift+B): from over the road, in the hall, in the vault, and in the hall with the police coming in. */
function bankScenes(): PerfScene[] {
  const stand = (x: number, y: number, z: number) => {
    menu.close();
    if (sniper.active) sniper.endRound();
    respawn();
    walker.view = 'third';
    const p = bankPoint(x, z);
    putOnFoot(p.x, terrainHeight(BANK.x, BANK.z) + y + 0.1, p.z, 0);
  };
  const turn = (t: number) => {
    walker.yaw = t * Math.PI * 2;
    walker.pitch = -0.05;
  };
  const at = (name: string, x: number, y: number, z: number, hold = turn): PerfScene => ({
    name,
    begin: () => {
      stand(x, y, z);
      return true;
    },
    hold,
  });
  return [
    at('Bank, over the road', 0, 0.2, -27, (t) => {
      walker.yaw = 0.45 * Math.sin(t * Math.PI * 2);
      walker.pitch = 0.08;
    }),
    at('Bank hall', 0, 0.9, -5),
    at('Bank vault', -7, -3.3, 1),
    {
      name: 'Bank, police inside',
      settle: 16,
      begin: () => {
        if (coop.active) return false;
        heist.stop();
        heist.cooldown = 0;
        heist.prepare('normal');
        stand(0, 0.9, -5);
        return true;
      },
      hold: (t) => {
        turn(t);
        walkerHp = 100;
        if (heist.job === 'ready' || heist.job === 'quiet') heist.noise(walker.pos, false);
        heist.rush();
      },
      end: () => {
        heist.stop();
        heist.cooldown = 0;
        police.setStars(1, 0);
      },
    },
  ];
}

/** Where the performance test goes: the same spots every time, the view turning once round in each. */
function perfScenes(): PerfScene[] {
  const at = new Vector3();
  const onFoot = (x: number, z: number, up: number) => {
    menu.close();
    if (sniper.active) sniper.endRound();
    respawn();
    walker.view = 'third';
    putOnFoot(x, terrainHeight(x, z) + up, z, 0);
  };
  const turn = (t: number) => {
    walker.yaw = t * Math.PI * 2;
    walker.pitch = -0.1;
  };
  const stand = (name: string, x: number, z: number, up = 0.5): PerfScene => ({
    name,
    begin: () => {
      onFoot(x, z, up);
      return true;
    },
    hold: turn,
  });
  const road = roadCurve(ROADS[13]!);
  const street = stand('Multiplayer street', -198.5, -95);
  return [
    stand('Pub street', -198.5, -95),
    stand('City centre', DOWNTOWN.mid, DOWNTOWN.south - 6),
    stand('Inside Spoons', SPOONS.x, SPOONS.z, SPOONS_UP + 0.3),
    {
      // Everyone in view at once: back along the pub street, looking down it.
      name: 'Crowd in view',
      begin: () => {
        onFoot(-205.4, -58, 0.5);
        return true;
      },
      hold: (t) => {
        walker.yaw = 0 + 0.25 * Math.sin(t * Math.PI * 2);
        walker.pitch = -0.05;
      },
    },
    {
      // 25 m/s down the town's road: new things coming into view all the time.
      name: 'Fast through town',
      begin: () => {
        onFoot(-180, -92, 0.5);
        return true;
      },
      hold: (t) => {
        road.getPointAt(0.05 + 0.9 * t, at);
        at.y = terrainHeight(at.x, at.z) + 0.5;
        const ahead = road.getTangentAt(0.05 + 0.9 * t);
        const h = Math.atan2(ahead.x, -ahead.z);
        walker.place(at, h);
      },
    },
    {
      name: 'Sniper 1v1',
      begin: () => {
        menu.close();
        if (coop.isGuest) return false;
        if (coop.active && coop.players.length > 1) sniper.startRoom(coop.players);
        else sniper.startSolo();
        return true;
      },
      hold: turn,
      end: () => sniper.endRound(),
    },
    { ...street, begin: () => coop.active && coop.players.length > 1 && street.begin() },
  ];
}

requestAnimationFrame(frame);
