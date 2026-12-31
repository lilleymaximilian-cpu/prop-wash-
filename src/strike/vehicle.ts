import { ArmyVehicle, armyOf, armyPaint, armyReady, wearsLivery } from './army';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  AdditiveBlending,
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  Matrix4,
  type Object3D,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import { BUS, busParts, busWhole, charBus, openDoors, type BusParts } from './busModel';
import { doorsOpen, DWELL } from './busTimes';
import { BUS_STOPS, busRoute, newPose } from '../world/busRoute';
import { LIGHT_BAR, policeCar } from '../world/structures/policeCar';
import { charPoliceCar, isPoliceCar, policeCarFlash, policeCarLive, policeCarParts, policeCarWhole } from './policeCars';
import { charEveryday, everydayParts, everydayWheels, everydayWhole, isEveryday } from './everydayCars';
import { charTownCar, townCarParts, townCarWhole } from './townCar';
import { supercarProto } from '../world/structures/supercars';
import { GROUP } from '../physics/collision';
import { StaticBuilder } from '../world/builder';
import { ROADS } from '../world/layout';
import { roadNet, type Exit } from '../world/roadLinks';
import {
  apcHull, apcTurret, bicycle, car, collectWheels, jeep, mrap, offroader, placeWheel, samHull, samLauncher, tankHull, tankTurret, tanker, technical, truck, van,
} from '../world/structures/vehicles';
import { pavedHeight } from '../world/roads';
import { terrainHeight } from '../world/terrain';
import type { PoseKind } from './humanoid';
import type { Person } from './person';

type Vec3 = [number, number, number];
type VehicleDraw = (b: StaticBuilder, paint: number) => void;

/**
 * A seat: hip point in vehicle coordinates. `exposed` riders (open jeep,
 * standing gunner, cyclist) can be hit by a blast directly; `pose` is how
 * they ride (default: sitting armed).
 */
export interface Seat {
  hip: Vec3;
  exposed: boolean;
  pose?: PoseKind;
}

export interface VehicleKind {
  name: string;
  /** Hit points: 1 is roughly what an APC can take. */
  hp: number;
  /** Collision box half-size; the box sits on the ground. */
  half: Vec3;
  hull: VehicleDraw;
  /** Paint colours to pick from (civilian vehicles); military ones have their own colours. */
  paints?: number[];
  turret?: { draw: VehicleDraw; centre: Vec3; half: Vec3 };
  seats: Seat[];
  /** Driving speed on roads (m/s). */
  speed: number;
  /** Where flames come from when it burns (vehicle coordinates). */
  fireAt: Vec3;
  /** Wheel centres and radius (vehicle coordinates): a couple of them come off when it's destroyed. */
  wheels: { at: Vec3[]; r: number; w: number };
  /** Ammunition aboard: after the fuel goes up, it keeps popping for a few seconds. */
  cookOff?: boolean;
  /** Size of the fuel explosion a moment after it's destroyed (fireball radius, m). */
  secondary: number;
  /** A civilian vehicle: no points, its occupants count as civilians. */
  civilian?: boolean;
  /** An LED light bar facing forward (its face's middle, width and height): it glows when the headlights are on. */
  lightBar?: { at: Vec3; w: number; h: number };
  /**
   * Lamp faces that come on with the headlights on the player's car, looking
   * forwards. (Everything at the back, and other cars': carLamps.ts.)
   */
  lamps?: { at: Vec3; w: number; h: number; round?: boolean }[];
}

const wheelsAt = (xs: number[], zs: number[], y: number): Vec3[] => zs.flatMap((z) => xs.map((x): Vec3 => [x, y, z]));
const CAR_PAINTS = [0xb02a2a, 0x2a4f8c, 0xd8d8d2, 0x1d1d1f, 0x6f7a80, 0x2f6b4a, 0xd8b04a, 0x7a2a4a, 0x9aa3a8];
const VAN_PAINTS = [0xe8e8e2, 0xd8d8d2, 0x2a4f8c, 0xb02a2a, 0x3d3d3d];
const SUPERCAR_PAINTS = [0x8fd400, 0xff6a00, 0xc8102e, 0xf2c200, 0x1a1a1c, 0xe8e8ea, 0x5a2a9a];
const BIKE_PAINTS = [0xd83030, 0x2a7ad8, 0x30a050, 0x1d1d1f, 0xe8c040];

export const KINDS = {
  jeep: {
    name: 'JEEP', hp: 0.4, half: [0.95, 0.65, 2.3], hull: jeep, speed: 13, fireAt: [0, 1.2, -1.4], secondary: 2.4,
    wheels: { at: wheelsAt([-0.95, 0.95], [-1.5, 1.5], 0.42), r: 0.42, w: 0.3 },
    seats: [{ hip: [-0.45, 1.22, 0.25], exposed: true }, { hip: [0.45, 1.22, 0.25], exposed: true }, { hip: [0, 1.22, 1.45], exposed: true }],
  },
  offroader: {
    name: 'OFF-ROADER', hp: 0.45, half: [1.08, 0.85, 2.5], hull: offroader, speed: 13, fireAt: [0, 1.5, -1.6], secondary: 2.4,
    wheels: { at: wheelsAt([-0.93, 0.93], [-1.6, 1.55], 0.55), r: 0.55, w: 0.42 },
    seats: [{ hip: [0.48, 1.64, 0.25], exposed: true, pose: 'drive' }, { hip: [-0.48, 1.64, 0.25], exposed: true }, { hip: [0, 2.0, 1.98], exposed: true }],
    lightBar: { at: [0, 2.72, -0.98], w: 1.46, h: 0.08 },
    lamps: [
      ...[-1, 1].flatMap((s) => [
        { at: [s * 0.62, 1.36, -2.4] as Vec3, w: 0.24, h: 0.24, round: true }, // headlights
        { at: [s * 0.62, 0.92, -2.682] as Vec3, w: 0.12, h: 0.12, round: true }, // fog lights
        { at: [s * 0.82, 2.24, -1.055] as Vec3, w: 0.12, h: 0.09 }, // ditch lights
      ]),
    ],
  },
  technical: {
    name: 'TECHNICAL', hp: 0.45, half: [0.95, 0.8, 2.6], hull: technical, speed: 12, fireAt: [0, 1.3, -1.6], secondary: 2.6,
    wheels: { at: wheelsAt([-0.95, 0.95], [-1.7, 1.6], 0.42), r: 0.42, w: 0.3 },
    seats: [{ hip: [0.45, 1.05, -0.3], exposed: false }, { hip: [0, 2.12, 1.45], exposed: true, pose: 'stand' }],
  },
  truck: {
    name: 'TRUCK', hp: 0.6, half: [1.25, 1.7, 4.2], hull: truck, speed: 9, fireAt: [0, 2.6, -2.9], secondary: 3.2,
    wheels: { at: wheelsAt([-1.1, 1.1], [-3.1, 0.9, 2.5], 0.55), r: 0.55, w: 0.4 },
    seats: [{ hip: [-0.55, 1.85, -2.8], exposed: false }, { hip: [0.55, 1.85, -2.8], exposed: false }],
  },
  tanker: {
    name: 'FUEL TANKER', hp: 0.55, half: [1.25, 1.7, 4.4], hull: tanker, speed: 8, fireAt: [0, 3.0, 1.0], secondary: 7.5,
    wheels: { at: wheelsAt([-1.1, 1.1], [-3.4, 1.4, 3.0], 0.55), r: 0.55, w: 0.4 },
    seats: [{ hip: [-0.55, 1.85, -3.1], exposed: false }, { hip: [0.55, 1.85, -3.1], exposed: false }],
  },
  mrap: {
    name: 'MRAP', hp: 0.9, half: [1.3, 1.6, 3.3], hull: mrap, speed: 11, fireAt: [0, 2.6, -1.0], secondary: 3.2, cookOff: true,
    wheels: { at: wheelsAt([-1.12, 1.12], [-2.2, 1.9], 0.62), r: 0.62, w: 0.45 },
    seats: [{ hip: [-0.55, 1.85, -1.1], exposed: false }, { hip: [0.55, 1.85, -1.1], exposed: false }, { hip: [0, 3.55, 0.6], exposed: true, pose: 'stand' }],
  },
  apc: {
    name: 'APC', hp: 1.0, half: [1.45, 1.5, 3.9], hull: apcHull, speed: 8, fireAt: [0, 2.6, 0.5], secondary: 3.4, cookOff: true,
    wheels: { at: wheelsAt([-1.3, 1.3], [-2.6, -1.1, 1.0, 2.5], 0.6), r: 0.6, w: 0.45 },
    turret: { draw: apcTurret, centre: [0, 2.75, -0.4], half: [0.7, 0.3, 0.9] },
    seats: [{ hip: [-0.6, 1.35, -1.6], exposed: false }, { hip: [0.6, 1.35, 1.2], exposed: false }],
  },
  sam: {
    name: 'MISSILE LAUNCHER', hp: 0.7, half: [1.25, 2.4, 4.1], hull: samHull, speed: 7, fireAt: [0, 2.4, 1.0], secondary: 4.2, cookOff: true,
    wheels: { at: wheelsAt([-1.1, 1.1], [-3.2, 1.6, 3.0], 0.55), r: 0.55, w: 0.4 },
    turret: { draw: samLauncher, centre: [0, 3.4, 1.7], half: [0.75, 1.2, 1.4] },
    seats: [{ hip: [-0.55, 1.85, -3.0], exposed: false }, { hip: [0.55, 1.85, -3.0], exposed: false }],
  },
  // ---- The rest of the army's: drawn from their detailed models; the box-built ones here are only stand-ins if those can't be fetched.
  humvee: {
    name: 'HUMVEE', hp: 0.55, half: [1.09, 0.95, 2.5], hull: jeep, speed: 12, fireAt: [0, 1.4, -1.7], secondary: 2.8,
    wheels: { at: wheelsAt([-0.92, 0.92], [-1.65, 1.65], 0.47), r: 0.47, w: 0.32 },
    turret: { draw: apcTurret, centre: [0, 1.88, 0.3], half: [0.55, 0.35, 0.8] },
    seats: [{ hip: [-0.5, 0.95, -0.1], exposed: false }, { hip: [0, 2.05, 0.62], exposed: true, pose: 'stand' }],
  },
  humveeBed: {
    name: 'HUMVEE', hp: 0.5, half: [1.09, 0.95, 2.5], hull: jeep, speed: 12, fireAt: [0, 1.4, -1.7], secondary: 2.8,
    wheels: { at: wheelsAt([-0.92, 0.92], [-1.65, 1.65], 0.47), r: 0.47, w: 0.32 },
    seats: [{ hip: [-0.5, 0.95, -0.1], exposed: false }, { hip: [-0.78, 1.15, 0.9], exposed: true }],
  },
  humveeArmour: {
    name: 'ARMOURED HUMVEE', hp: 0.8, half: [1.12, 0.97, 2.5], hull: jeep, speed: 11, fireAt: [0, 1.4, -1.7], secondary: 2.8,
    wheels: { at: wheelsAt([-0.92, 0.92], [-1.65, 1.65], 0.47), r: 0.47, w: 0.32 },
    seats: [{ hip: [-0.5, 0.95, -0.1], exposed: false }, { hip: [0.5, 0.95, -0.1], exposed: false }],
  },
  buggy: {
    name: 'DESERT BUGGY', hp: 0.3, half: [0.98, 0.85, 1.95], hull: jeep, speed: 14, fireAt: [0, 0.9, 1.2], secondary: 2.2,
    wheels: { at: [...wheelsAt([-0.93, 0.93], [-1.42], 0.42), ...wheelsAt([-0.93, 0.93], [1.38], 0.45)], r: 0.44, w: 0.3 },
    turret: { draw: apcTurret, centre: [0, 1.72, 0.72], half: [0.4, 0.35, 0.8] },
    seats: [{ hip: [-0.32, 0.74, 0.1], exposed: true, pose: 'drive' }, { hip: [0.32, 0.74, 0.1], exposed: true }],
  },
  mlrs: {
    name: 'ROCKET LAUNCHER', hp: 0.65, half: [1.25, 1.5, 4.2], hull: truck, speed: 8, fireAt: [0, 2.2, 2.0], secondary: 6.5, cookOff: true,
    wheels: { at: wheelsAt([-1.09, 1.09], [-3.05, 1.55, 2.95], 0.55), r: 0.55, w: 0.4 },
    turret: { draw: samLauncher, centre: [0, 1.7, 2.35], half: [1.1, 0.6, 2.2] },
    seats: [{ hip: [-0.55, 1.75, -2.9], exposed: false }, { hip: [0.55, 1.75, -2.9], exposed: false }],
  },
  flak: {
    name: 'ANTI-AIRCRAFT TANK', hp: 1.05, half: [1.5, 1.25, 3.15], hull: tankHull, speed: 7, fireAt: [0, 1.6, 1.4], secondary: 3.6, cookOff: true,
    wheels: { at: [], r: 0, w: 0 },
    turret: { draw: tankTurret, centre: [0, 1.55, 0.35], half: [1.2, 0.5, 1.5] },
    seats: [{ hip: [-0.5, 1.1, -1.6], exposed: false }, { hip: [0, 1.6, 0.6], exposed: false }],
  },
  moto: {
    name: 'MOTORBIKE', hp: 0.2, half: [0.36, 0.55, 1.05], hull: bicycle, speed: 14, fireAt: [0, 0.6, 0.1], secondary: 0,
    wheels: { at: [[0, 0.34, -0.74], [0, 0.34, 0.74]], r: 0.34, w: 0.12 },
    seats: [{ hip: [0, 1.0, 0.3], exposed: true, pose: 'ride' }, { hip: [0, 1.04, 0.72], exposed: true, pose: 'ride' }],
  },
  dozer: {
    name: 'ARMOURED BULLDOZER', hp: 1.5, half: [1.65, 1.55, 2.9], hull: tankHull, speed: 4, fireAt: [0, 1.8, -0.8], secondary: 2.4,
    wheels: { at: [], r: 0, w: 0 },
    seats: [{ hip: [0, 1.75, 0.6], exposed: false }],
  },
  robot: {
    name: 'SCOUT ROBOT', hp: 0.12, half: [0.32, 0.26, 0.46], hull: () => {}, speed: 3, fireAt: [0, 0.3, 0], secondary: 0,
    wheels: { at: [], r: 0, w: 0 },
    turret: { draw: () => {}, centre: [0, 0.34, 0.02], half: [0.12, 0.2, 0.12] },
    seats: [],
  },
  tank: {
    name: 'TANK', hp: 1.4, half: [1.75, 1.35, 3.6], hull: tankHull, speed: 6, fireAt: [0, 2.0, 1.5], secondary: 3.6, cookOff: true,
    wheels: { at: [], r: 0, w: 0 },
    turret: { draw: tankTurret, centre: [0, 2.1, 0.4], half: [1.3, 0.45, 1.8] },
    seats: [{ hip: [-0.6, 1.3, -1.8], exposed: false }, { hip: [0.5, 1.4, 0.8], exposed: false }],
  },
  car: {
    name: 'CAR', hp: 0.3, half: [0.9, 0.8, 2.1], hull: car, paints: CAR_PAINTS, speed: 11, fireAt: [0, 1.0, -1.4], secondary: 2.2, civilian: true,
    wheels: { at: wheelsAt([-0.82, 0.82], [-1.3, 1.3], 0.33), r: 0.33, w: 0.22 },
    seats: [{ hip: [0.35, 0.36, 0.25], exposed: false, pose: 'drive' }, { hip: [-0.35, 0.36, 0.25], exposed: false, pose: 'drive' }],
  },
  police: {
    name: 'POLICE CAR', hp: 0.42, half: [0.95, 0.78, 2.25], hull: (b) => policeCar(b, placeWheel), paints: [0xeef0f1], speed: 12, fireAt: [0, 1.0, -1.5], secondary: 2.4, civilian: true,
    wheels: { at: wheelsAt([-0.82, 0.82], [-1.4, 1.4], 0.34), r: 0.34, w: 0.24 },
    seats: [{ hip: [0.36, 0.42, 0.1], exposed: false, pose: 'drive' }, { hip: [-0.36, 0.42, 0.1], exposed: false, pose: 'drive' }],
  },
  // The two that armed officers come in. (Drawn from their own models, policeCars.ts; the hulls here are only for if those don't load.)
  armedCar: {
    name: 'POLICE ARMED RESPONSE CAR', hp: 0.6, half: [1.0, 0.92, 2.42], hull: (b) => policeCar(b, placeWheel), paints: [0x23272d], speed: 12, fireAt: [0, 1.2, -1.6], secondary: 2.8, civilian: true,
    wheels: { at: wheelsAt([-0.83, 0.83], [-1.47, 1.47], 0.4), r: 0.4, w: 0.26 },
    seats: [{ hip: [0.37, 0.72, 0.05], exposed: false, pose: 'drive' }, { hip: [-0.37, 0.72, 0.05], exposed: false, pose: 'drive' }],
  },
  policeTruck: {
    name: 'POLICE ARMOURED TRUCK', hp: 1.0, half: [1.2, 1.35, 3.05], hull: mrap, paints: [0x1c2431], speed: 10, fireAt: [0, 1.8, -2.2], secondary: 3.2, civilian: true,
    wheels: { at: wheelsAt([-0.98, 0.98], [-1.95, 1.8], 0.52), r: 0.52, w: 0.36 },
    seats: [{ hip: [0.5, 1.25, -0.55], exposed: false, pose: 'drive' }, { hip: [-0.5, 1.25, -0.55], exposed: false, pose: 'drive' }],
  },
  van: {
    name: 'VAN', hp: 0.35, half: [1.0, 1.2, 2.65], hull: van, paints: VAN_PAINTS, speed: 10, fireAt: [0, 1.4, -2.0], secondary: 2.4, civilian: true,
    wheels: { at: wheelsAt([-0.88, 0.88], [-1.75, 1.6], 0.36), r: 0.36, w: 0.24 },
    seats: [{ hip: [0.45, 0.95, -1.2], exposed: false, pose: 'drive' }],
  },
  supercar: {
    name: 'SUPERCAR', hp: 0.3, half: [1.0, 0.58, 2.35], hull: (b, p) => supercarProto(b, p, placeWheel), paints: SUPERCAR_PAINTS, speed: 16, fireAt: [0, 0.9, 1.2], secondary: 2.6, civilian: true,
    wheels: { at: wheelsAt([-0.855, 0.855], [-1.45, 1.4], 0.36), r: 0.36, w: 0.28 },
    seats: [{ hip: [0.36, 0.08, 0.15], exposed: false, pose: 'drive' }, { hip: [-0.36, 0.08, 0.15], exposed: false, pose: 'drive' }],
  },
  // The town's double-decker. Drawn from its own model (busModel.ts), so there's no hull to build here.
  bus: {
    name: 'BUS', hp: 0.85, half: [1.28, 2.1, 5.45], hull: () => {}, speed: 10, fireAt: [0, 2.0, 3.6], secondary: 4.4, civilian: true,
    wheels: { at: wheelsAt([-1.05, 1.05], [...BUS.axles], BUS.wheelR), r: BUS.wheelR, w: 0.3 },
    seats: [{ hip: [0.5, 1.12, -4.0], exposed: false, pose: 'drive' }],
  },
  bike: {
    name: 'BICYCLE', hp: 0.05, half: [0.3, 0.9, 0.95], hull: bicycle, paints: BIKE_PAINTS, speed: 5, fireAt: [0, 0.5, 0], secondary: 0, civilian: true,
    wheels: { at: [[0, 0.35, -0.55], [0, 0.35, 0.55]], r: 0.35, w: 0.04 },
    seats: [{ hip: [0, 1.0, 0.18], exposed: true, pose: 'cycle' }],
  },
} satisfies Record<string, VehicleKind>;
export type KindId = keyof typeof KINDS;

/**
 * A stretch of road to drive: fractions `from`..`to` of ROADS[road]'s length,
 * back and forth (turning round at each end). On a loop road it goes round
 * and round instead, clockwise or anticlockwise (`reverse`).
 */
export interface Route {
  road: number;
  from: number;
  to: number;
  reverse?: boolean;
  /**
   * Drive the whole road network from here instead: at every junction pick a
   * way on (the same pick on every co-op player's screen), and only turn
   * round at a dead end.
   */
  roam?: boolean;
}

const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const FORWARD = new Vector3(0, 0, 1);
const CHARRED = new Color(0x2a2724);
const WHITE = new Color(0xffffff);
const TURN_SEC = 3;
/** How long a turn into another road takes to blend round the corner (s). */
const CORNER_SEC = 1.1;
/** Repeatable 0–1 random number from two integers (so co-op players' traffic picks the same turns). */
function hash01(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
/** Traffic keeps left: this far left of the centreline (m), or less on narrow roads. */
const LANE = 1.8;
/** The wreck's jolt: how long it's in the air (s). */
const JOLT_SEC = 0.9;
/** Knocked by a car: how hard the tyres scrub a slide to a stop (m/s²), and how fast a spin dies (1/s). */
const SKID_STOP = 6.5;
const SKID_SPIN_DAMP = 2.4;
/** Stopped after being knocked: seconds before it pulls back into its lane. */
const SKID_REST = 3.5;
/** Road traffic waits for anything in its lane within this many metres ahead of its nose. */
const QUEUE_GAP = 6;
/** Held up this long (s) by other traffic, it gives up waiting for a moment (so two never block each other for good). */
const QUEUE_PATIENCE = 7;
const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
const tmp = new Vector3();
const pose = newPose();
const inverse = new Matrix4();
const FLASHER = new MeshBasicMaterial({ color: 0x5f9bff, toneMapped: false });
const HALO = new MeshBasicMaterial({ color: 0x1f5cff, transparent: true, opacity: 0.28, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
const qa = new Quaternion();
const qb = new Quaternion();

/** Rough mass (kg) of a vehicle of this kind, from its size: for who shoves whom in a crash. */
export function vehicleMass(id: KindId): number {
  const kind = KINDS[id] as VehicleKind | undefined;
  if (!kind) return 1400;
  if (id === 'bus') return 12500;
  const [hx, hy, hz] = kind.half;
  const dense = 100 + kind.hp * 230;
  return 8 * hx * hy * hz * dense;
}

/** Something on the road a vehicle might have to stop for: a point and how wide it is either side (m). */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
  /** A player's car (waited for however long it takes) rather than other traffic. */
  player: boolean;
  /** A player on foot: only the bus stops for them. */
  walker?: boolean;
  /** Part of vehicle `owner` (the bus is long: one circle isn't enough), never squeezed past. */
  owner?: number;
}

/** A loose bit flying off a wreck: a wheel or a torn panel. */
interface Debris {
  mesh: Mesh;
  body: RAPIER.RigidBody;
}

/** Where the player's looking from (kept by StrikeWorld), and how far off traffic can take the ground on trust (m). */
export const vehicleEye = new Vector3();
const FAR_ROAD = 130;

export class Vehicle {
  readonly group = new Group();
  readonly kind: VehicleKind;
  /** A ball this big (m) round where it stands holds all of it. */
  readonly radius: number;
  readonly handle: number;
  readonly crew: Person[] = [];
  hp: number;
  destroyed = false;
  deadFor = 0;
  /** Stopped where it is (its crew have got out to fight). */
  halted = false;
  /**
   * Driven by someone else's orders (the police: see src/police) rather than
   * its route: it's off the map (`taken`) until summoned, and nobody brings it
   * back on a timer.
   */
  service = false;
  /** Someone's at the wheel: no getting in. */
  locked = false;
  private served = 0;
  private flashers: [Mesh, Mesh] | null = null;
  /** Taken by a player (who now drives their own copy of it): gone from the road until it's restored. */
  taken = false;

  private readonly hull: Object3D;
  /** The bus: its doors and wheels, how fast it's going (m/s), and how far its wheels have turned (rad). */
  private readonly bus: BusParts | null = null;
  private busSpeed = 0;
  /** One of the army's, drawn from its detailed model (strike/army.ts). */
  private readonly army: ArmyVehicle | null = null;
  private roll = 0;
  private readonly turret: Object3D | null = null;
  private readonly body: RAPIER.RigidBody;
  private turretBody: RAPIER.RigidBody | null = null;
  private readonly debris: Debris[] = [];
  readonly paint: number;
  private heading: number;
  private curve: CatmullRomCurve3 | null = null;
  private loop = false;
  private lane = 0;
  private length = 1;
  /** The road it's on now (roaming traffic changes road at junctions). */
  private road = -1;
  /** Junctions passed (picks the way on at the next one). */
  private legs = 0;
  private readonly seed: number;
  /** The junction just taken, and how far it's driven since (so it isn't taken twice). */
  private lastNode = -1;
  private sinceNode = 0;
  /** Turning into a new road: where it was, eased away over CORNER_SEC. */
  private corner: { x: number; z: number; h: number; t: number } | null = null;
  private cornerFrom: { x: number; z: number; h: number } | null = null;
  private u = 0;
  private dir = 1;
  private turning = 0;
  /** Pedalling / wheel phase, advanced with distance driven. */
  private phase = 0;
  /** Seconds since it was wrecked (the jolt plays over the first JOLT_SEC). */
  private wreckAge = Infinity;
  private readonly restPos = new Vector3();
  private readonly restQuat = new Quaternion();
  private readonly wreckQuat = new Quaternion();
  private jolt = 0;
  /** Knocked by a car: sliding and spinning (m/s, deg/s) until it stops, then resting before it drives on. */
  private skid: { vx: number; vz: number; spin: number; rest: number } | null = null;
  /** Off its road where a car pushed it (a parked vehicle stays where it ends up). */
  private moved = false;
  /** Fraction of full speed it's driving at: eases down behind something in the way, and back up. */
  private pace = 1;
  /** Seconds it's been held up by other traffic. */
  private queued = 0;
  private impatient = 0;

  constructor(
    readonly kindId: KindId,
    private readonly scene: Scene,
    private readonly world: RAPIER.World,
    private readonly home: { x: number; z: number; heading: number; paint?: number },
    readonly route: Route | null,
  ) {
    this.group.userData.tracked = true;
    const kind: VehicleKind = KINDS[kindId];
    this.kind = kind;
    this.radius = Math.hypot(kind.half[0], kind.half[1] + 1, kind.half[2]) + 1.5;
    this.hp = kind.hp;
    this.heading = home.heading;
    const paints = kind.paints;
    this.paint = home.paint ?? (paints ? paints[Math.floor(Math.random() * paints.length)]! : wearsLivery(kindId) ? armyPaint(kindId, Math.abs(Math.round(home.x * 7 + home.z * 13 + (route?.road ?? 0) * 5))) : 0x4b5320);
    if (kindId === 'bus') this.bus = busWhole();
    if (armyReady(kindId)) this.army = new ArmyVehicle(kindId, this.paint);
    this.hull = this.bus?.body ?? this.army?.body ?? (kindId === 'supercar' ? townCarWhole(this.paint) : isPoliceCar(kindId) ? policeCarWhole(kindId) : isEveryday(kindId) ? everydayWhole(kindId, this.paint) : null) ?? build(kind.hull, this.paint);
    this.group.add(this.hull);
    if (kind.turret) {
      let t: Object3D | undefined = this.army?.pieces.get('turret');
      if (!t) {
        const m = build(kind.turret.draw, this.paint);
        // Re-centre the turret on its own middle so it can tumble when blown off.
        m.geometry.translate(-kind.turret.centre[0], -kind.turret.centre[1], -kind.turret.centre[2]);
        t = m;
      }
      t.position.set(...kind.turret.centre);
      this.turret = t;
      this.group.add(t);
    }
    scene.add(this.group);

    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(...kind.half).setTranslation(0, kind.half[1], 0).setCollisionGroups(kindId === 'bike' ? GROUP.bike : GROUP.vehicle),
      this.body,
    );
    this.handle = collider.handle;

    if (route && !ROADS[route.road]) throw new Error(`Vehicle route: no road ${route.road}`);
    this.seed = route ? route.road * 7919 + Math.round(route.from * 10007) + (route.reverse ? 1 : 0) + kindId.length * 131 : 0;
    this.restore();
  }

  get matrix(): Matrix4 {
    return this.group.matrixWorld;
  }

  /** Distance from `p` to the vehicle's box (0 inside it). */
  distanceTo(p: Vector3): number {
    tmp.copy(p).applyMatrix4(inverse.copy(this.group.matrixWorld).invert());
    const [hx, hy, hz] = this.kind.half;
    const dx = Math.max(0, Math.abs(tmp.x) - hx);
    const dy = Math.max(0, Math.abs(tmp.y - hy) - hy);
    const dz = Math.max(0, Math.abs(tmp.z) - hz);
    return Math.hypot(dx, dy, dz);
  }

  /** World position of a point in vehicle coordinates. */
  toWorld(local: Vec3, out: Vector3): Vector3 {
    return out.set(...local).applyMatrix4(this.group.matrixWorld);
  }

  /** Fresh from the depot: full health, back at its start, turret on, paint restored, debris cleared. */
  restore(): void {
    this.hp = this.kind.hp;
    this.destroyed = false;
    this.taken = false;
    this.busSpeed = 0;
    this.group.visible = true;
    this.deadFor = 0;
    this.wreckAge = Infinity;
    this.hull.visible = true;
    this.setTint(WHITE);
    if (this.turretBody) {
      this.world.removeRigidBody(this.turretBody);
      this.turretBody = null;
    }
    if (this.turret) {
      this.group.add(this.turret);
      this.turret.position.set(...(this.kind.turret?.centre ?? [0, 0, 0]));
      this.turret.quaternion.identity();
    }
    for (const d of this.debris) {
      this.scene.remove(d.mesh);
      d.mesh.geometry.dispose();
      (d.mesh.material as MeshLambertMaterial).dispose();
      this.world.removeRigidBody(d.body);
    }
    this.debris.length = 0;
    if (this.route) this.setRoad(this.route.road);
    this.u = this.route?.from ?? 0;
    this.dir = this.route?.reverse ? -1 : 1;
    this.turning = 0;
    this.legs = 0;
    this.lastNode = -1;
    this.corner = this.cornerFrom = null;
    this.skid = null;
    this.moved = false;
    this.pace = 1;
    this.queued = 0;
    this.heading = this.home.heading;
    if (this.curve) this.followRoad(0);
    else this.placeAt(this.home.x, this.home.z, this.heading);
    this.halted = false;
    for (const c of this.crew) c.revive();
  }

  /**
   * Destroyed: blacken, jolt up off the ground and come down tilted, throw
   * the turret (with a spin) and a couple of wheels and panels off. A bicycle
   * is simply flung away in bits.
   */
  wreck(from: Vector3): void {
    this.destroyed = true;
    this.deadFor = 0;
    this.setTint(CHARRED);
    // The jolt: light vehicles jump higher; it lands at a tilt, as if a wheel or track has gone.
    const light = this.kind.hp < 0.7;
    this.jolt = (light ? 1.0 : 0.45) + Math.random() * (light ? 0.9 : 0.3);
    this.restPos.copy(this.group.position);
    this.restQuat.copy(this.group.quaternion);
    this.wreckQuat
      .copy(this.restQuat)
      .multiply(qa.setFromAxisAngle(RIGHT, (Math.random() - 0.5) * (light ? 0.3 : 0.1)))
      .multiply(qb.setFromAxisAngle(FORWARD, (Math.random() - 0.5) * (light ? 0.5 : 0.14)))
      .multiply(qb.setFromAxisAngle(UP, (Math.random() - 0.5) * (light ? 0.6 : 0.1)));
    this.wreckAge = 0;

    // Away from the blast, mostly up.
    const away = this.group.position.clone().sub(from).setY(0);
    if (away.lengthSq() < 0.01) away.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    away.normalize();

    if (this.turret && this.kind.turret) {
      const t = this.turret;
      t.getWorldPosition(tmp);
      t.getWorldQuaternion(qa);
      this.scene.attach(t);
      const [hx, hy, hz] = this.kind.turret.half;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(tmp.x, tmp.y, tmp.z).setRotation(qa).setCcdEnabled(true).setAngularDamping(0.4),
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setDensity(400).setCollisionGroups(GROUP.debris), body);
      body.setLinvel({ x: away.x * 4 + (Math.random() - 0.5) * 5, y: 10 + Math.random() * 6, z: away.z * 4 + (Math.random() - 0.5) * 5 }, true);
      body.setAngvel({ x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 6 }, true);
      this.turretBody = body;
    }

    if (this.kindId === 'bike') {
      // The bike breaks up completely: both wheels and the frame go flying.
      this.hull.visible = false;
      for (const w of this.kind.wheels.at) this.throwPiece(new CylinderGeometry(0.35, 0.35, 0.05, 14).rotateZ(Math.PI / 2), w, 0x161616, away, 7);
      this.throwPiece(new BoxGeometry(0.06, 0.5, 1.0), [0, 0.6, 0], this.paint, away, 6);
      return;
    }
    // Two wheels off (random ones), and a few torn panels.
    const wheels = [...this.kind.wheels.at].sort(() => Math.random() - 0.5).slice(0, 2);
    const { r, w } = this.kind.wheels;
    for (const at of wheels) this.throwPiece(new CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2), at, 0x161616, away, 9);
    const [hx, hy, hz] = this.kind.half;
    const panels = this.kind.hp >= 1 ? 3 : 4;
    for (let i = 0; i < panels; i++) {
      const size = 0.4 + Math.random() * 0.8;
      const at: Vec3 = [(Math.random() - 0.5) * hx * 2, hy * (1 + Math.random()), (Math.random() - 0.5) * hz * 2];
      this.throwPiece(new BoxGeometry(size, 0.06 + Math.random() * 0.08, size * (0.6 + Math.random() * 0.8)), at, 0x2a2724, away, 11);
    }
  }

  /** Shot at or caught in a blast: scorched and dented by how much it's lost. */
  showDamage(): void {
    if (!this.destroyed) this.army?.hurt(Math.max(0, 1 - this.hp / this.kind.hp) * 0.85);
  }

  /** Launch one piece of debris from `local` (vehicle coordinates). */
  private throwPiece(geo: BoxGeometry | CylinderGeometry, local: Vec3, colour: number, away: Vector3, speed: number): void {
    const mesh = new Mesh(geo, new MeshLambertMaterial({ color: colour }));
    mesh.castShadow = true;
    this.toWorld(local, tmp);
    this.group.getWorldQuaternion(qa);
    mesh.position.copy(tmp);
    mesh.quaternion.copy(qa);
    this.scene.add(mesh);
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(tmp.x, tmp.y, tmp.z).setRotation(qa).setCcdEnabled(true).setLinearDamping(0.1).setAngularDamping(0.3),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(
        Math.max(0.02, (box.max.x - box.min.x) / 2),
        Math.max(0.02, (box.max.y - box.min.y) / 2),
        Math.max(0.02, (box.max.z - box.min.z) / 2),
      )
        .setDensity(300)
        .setCollisionGroups(GROUP.debris),
      body,
    );
    const out = tmp.set(local[0], 0, local[2]).applyQuaternion(qa).setY(0).normalize().multiplyScalar(0.6).add(away);
    body.setLinvel({ x: out.x * speed * (0.5 + Math.random()), y: speed * (0.6 + Math.random() * 0.6), z: out.z * speed * (0.5 + Math.random()) }, true);
    body.setAngvel({ x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 8, z: (Math.random() - 0.5) * 14 }, true);
    this.debris.push({ mesh, body });
  }

  /** A player has taken it: off the road (hidden, its collider out of the way) until restore(). */
  take(): void {
    this.taken = true;
    this.deadFor = 0;
    this.skid = null;
    this.group.visible = false;
    const p = this.group.position;
    this.body.setNextKinematicTranslation({ x: p.x, y: p.y - 400, z: p.z });
  }

  update(dt: number): void {
    if (this.taken) return;
    if (this.turretBody && this.turret) {
      const t = this.turretBody.translation();
      const r = this.turretBody.rotation();
      this.turret.position.set(t.x, t.y, t.z);
      this.turret.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const d of this.debris) {
      const t = d.body.translation();
      const r = d.body.rotation();
      d.mesh.position.set(t.x, t.y, t.z);
      d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    if (this.wreckAge < JOLT_SEC) this.animateJolt(dt);
    else if (!this.destroyed && this.skid) this.slide(dt);
    else if (!this.destroyed && this.curve && !this.halted) this.followRoad(dt);
    this.kind.seats.forEach((seat, i) => {
      const c = this.crew[i];
      if (c?.alive && !c.reserve) c.seat(this.group.matrixWorld, seat.hip, seat.pose ?? (c.armed ? 'sit' : 'drive'), this.phase);
    });
  }

  /** Up off the ground and back down, turning to the wreck's final tilt; settles slightly lower on burst tyres. */
  private animateJolt(dt: number): void {
    this.wreckAge = Math.min(JOLT_SEC, this.wreckAge + dt);
    const t = this.wreckAge / JOLT_SEC;
    const lift = this.jolt * 4 * t * (1 - t) - 0.12 * t;
    this.group.position.set(this.restPos.x, this.restPos.y + lift, this.restPos.z);
    this.group.quaternion.slerpQuaternions(this.restQuat, this.wreckQuat, Math.min(1, t * 1.6));
    this.group.updateMatrixWorld();
    this.body.setNextKinematicTranslation(this.group.position);
    this.body.setNextKinematicRotation(this.group.quaternion);
  }

  /** Knocked by a car: sent sliding at (vx, vz) m/s and spinning at `spin` deg/s (+ = clockwise from above). */
  knock(vx: number, vz: number, spin: number): void {
    if (this.destroyed || this.wreckAge < JOLT_SEC) return;
    // Knocked while driving along: it carries on with the speed it had, plus the shove.
    const v = this.skid ? null : this.velocity(tmp);
    const s = this.skid ?? { vx: v?.x ?? 0, vz: v?.z ?? 0, spin: 0, rest: 0 };
    s.vx += vx;
    s.vz += vz;
    s.spin += spin;
    s.rest = 0;
    this.skid = s;
    this.corner = this.cornerFrom = null;
    this.moved = true;
  }

  /** How fast it's moving over the ground (m/s, into `out`). */
  velocity(out: Vector3): Vector3 {
    if (this.destroyed) return out.set(0, 0, 0);
    if (this.skid) return out.set(this.skid.vx, 0, this.skid.vz);
    if (this.service) return out.set(Math.sin(this.heading * DEG) * this.served, 0, -Math.cos(this.heading * DEG) * this.served);
    if (!this.curve || this.turning > 0 || this.halted) return out.set(0, 0, 0);
    const h = this.heading * DEG;
    const v = this.bus ? this.busSpeed : this.kind.speed * this.pace;
    return out.set(Math.sin(h) * v, 0, -Math.cos(h) * v);
  }

  /** A service vehicle turns up at (x, z), good as new. */
  summon(x: number, z: number, heading: number): void {
    this.home.x = x;
    this.home.z = z;
    this.home.heading = heading;
    this.restore();
    this.served = 0;
    this.moved = true;
  }

  /** A service vehicle is now at (x, z) facing `heading` (deg), going at `speed` m/s. */
  serve(x: number, z: number, heading: number, speed: number): void {
    if (this.destroyed || this.taken) return;
    this.placeAt(x, z, heading);
    this.served = speed;
    this.moved = true;
  }

  /** Still sliding from a knock. */
  get sliding(): boolean {
    return !!this.skid && Math.hypot(this.skid.vx, this.skid.vz) > 0.3;
  }

  /** The blue lights: 0 off, else which half is lit (1 left, 2 right, 3 both). */
  setFlash(on: number): void {
    if (this.hull.userData.policeCar) return policeCarFlash(this.hull, this.destroyed ? 0 : on & 1, this.destroyed ? 0 : (on >> 1) & 1);
    if (!on && !this.flashers) return;
    if (!this.flashers) {
      const make = (s: number): Mesh => {
        const m = new Mesh(new BoxGeometry(0.4, 0.115, 0.27), FLASHER);
        m.position.set(s * LIGHT_BAR.x, LIGHT_BAR.y, LIGHT_BAR.z);
        const halo = new Mesh(new BoxGeometry(0.62, 0.3, 0.5), HALO);
        m.add(halo);
        this.group.add(m);
        return m;
      };
      this.flashers = [make(-1), make(1)];
    }
    this.flashers[0].visible = !this.destroyed && (on & 1) > 0;
    this.flashers[1].visible = !this.destroyed && (on & 2) > 0;
  }

  private rolled = 0;
  private steered = 0;
  /** It's moved `metres` on in `dt` s, turning at `rate` (deg/s, + right): its wheels go round and point the way it's going (police only). */
  turnWheels(metres: number, rate: number, dt: number): void {
    if (!this.hull.userData.policeCar || this.destroyed || dt <= 0) return;
    const v = metres / dt;
    this.rolled = (this.rolled - metres / this.kind.wheels.r) % (Math.PI * 2);
    const want = Math.abs(v) < 0.4 ? this.steered : Math.max(-0.6, Math.min(0.6, Math.atan((-rate * DEG * 2.9) / v)));
    this.steered += (want - this.steered) * (1 - Math.exp(-9 * dt));
    policeCarLive(this.hull, this.rolled, this.steered, 0, 0);
  }

  /** Sliding or spun out after a knock, or sat where it was pushed. */
  get displaced(): boolean {
    return this.moved;
  }

  /** Where it is and which way it faces (deg): for co-op, while it's off its road. */
  get pose(): [number, number, number] {
    return [this.group.position.x, this.group.position.z, this.heading];
  }

  /** Co-op: the host's copy has been knocked off its road and is at (x, z) facing `heading`: be there too. */
  followPose(x: number, z: number, heading: number, sliding: boolean): void {
    if (this.destroyed) return;
    this.moved = true;
    const p = this.group.position;
    if (!this.skid) this.skid = { vx: 0, vz: 0, spin: 0, rest: sliding ? 0 : SKID_REST * 0.5 };
    if (Math.hypot(p.x - x, p.z - z) > 0.6 || Math.abs(((((heading - this.heading) % 360) + 540) % 360) - 180) > 8) {
      this.placeAt(x, z, heading);
    }
  }

  /**
   * Knocked: slide and spin, the tyres scrubbing it all off, stopping dead
   * against a wall; then sit a moment and pull back into its lane (a parked
   * one just stays where it ended up).
   */
  private slide(dt: number): void {
    const s = this.skid!;
    const p = this.group.position;
    const v = Math.hypot(s.vx, s.vz);
    if (v > 0.05) {
      // Anything solid in the way stops it (and it bounces back a little).
      const reach = Math.max(this.kind.half[0], this.kind.half[2]) + v * dt;
      ray.origin = { x: p.x, y: p.y + this.kind.half[1], z: p.z };
      ray.dir = { x: s.vx / v, y: 0, z: s.vz / v };
      const hit = this.world.castRay(ray, reach, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
      if (hit) {
        s.vx *= -0.2;
        s.vz *= -0.2;
        s.spin *= 0.5;
      }
      const drop = Math.max(0, v - SKID_STOP * dt) / v;
      s.vx *= drop;
      s.vz *= drop;
    } else s.vx = s.vz = 0;
    s.spin *= Math.exp(-SKID_SPIN_DAMP * dt);
    if (Math.abs(s.spin) < 4) s.spin = 0;
    this.placeAt(p.x + s.vx * dt, p.z + s.vz * dt, this.heading + s.spin * dt);
    if (s.vx === 0 && s.vz === 0 && s.spin === 0) {
      s.rest += dt;
      // Parked vehicles stay put; traffic pulls back into its lane.
      if (s.rest >= SKID_REST && this.curve) {
        this.skid = null;
        this.moved = false;
        this.pace = 0;
        this.cornerFrom = { x: p.x, z: p.z, h: this.heading };
      }
    }
  }

  /**
   * Is anything in its lane just ahead of its nose? Other traffic only holds
   * it up so long (then it squeezes by), a player's car for as long as it's
   * there.
   */
  private held(obstacles: readonly Obstacle[], self: number): boolean {
    const h = this.heading * DEG;
    const fx = Math.sin(h);
    const fz = -Math.cos(h);
    const p = this.group.position;
    const [hx, , hz] = this.kind.half;
    for (let i = 0; i < obstacles.length; i++) {
      if (i === self) continue;
      const o = obstacles[i]!;
      if (o.owner === self || (o.walker && !this.bus)) continue;
      if (!o.player && this.impatient > 0 && o.owner === undefined) continue;
      const dx = o.x - p.x;
      const dz = o.z - p.z;
      const along = dx * fx + dz * fz;
      if (along < hz * 0.5 || along > hz + o.r + (this.bus ? 3 + this.busSpeed * 0.9 : QUEUE_GAP)) continue;
      if (Math.abs(dx * -fz + dz * fx) < hx + o.r * 0.6) return true;
    }
    return false;
  }

  /** The road traffic's speed for this frame: easing off behind something in the way, back up once it's clear. */
  queue(dt: number, obstacles: readonly Obstacle[], self: number): void {
    if (!this.curve || this.skid || this.destroyed || this.turning > 0) return;
    this.impatient = Math.max(0, this.impatient - dt);
    const held = this.held(obstacles, self);
    const want = held ? 0 : 1;
    this.pace += (want - this.pace) * Math.min(1, dt * (held ? 6 : 1.5));
    if (held && obstacles.every((o, i) => i === self || o.player === false || !this.heldBy(o))) {
      this.queued += dt;
      if (this.queued > QUEUE_PATIENCE) {
        this.impatient = 3;
        this.queued = 0;
      }
    } else this.queued = 0;
  }

  private heldBy(o: Obstacle): boolean {
    return this.held([o], -1);
  }

  /** Where it is in the world (x, z) and how far it reaches either side (m): as an obstacle for other traffic. */
  obstacle(out: Obstacle): Obstacle {
    out.x = this.group.position.x;
    out.z = this.group.position.z;
    out.r = this.kind.half[0];
    out.player = false;
    return out;
  }

  seatOf(c: Person): Vec3 {
    return this.kind.seats[this.crew.indexOf(c)]?.hip ?? [0, 1.2, 0];
  }

  /** Where it is on its route, for co-op sync: [position 0–1 along its road, direction, turning-round time left, road, junctions passed]. */
  driveState(): [number, number, number, number, number] {
    return [this.u, this.dir, this.turning, this.road, this.legs];
  }

  /** Put it on road `road` (curve, lane width). */
  private setRoad(road: number): void {
    const net = roadNet();
    const r = ROADS[road]!;
    this.road = road;
    this.curve = net.curves[road]!;
    this.length = this.bus ? busRoute().length : net.lengths[road]!;
    this.loop = !!r.loop || !!this.bus;
    // Bikes ride near the kerb; everything else in the middle of its lane.
    this.lane = Math.min(LANE, r.width / 4) * (this.kindId === 'bike' ? 1.6 : 1);
  }

  /**
   * Co-op: follow the host's copy of this vehicle. Both drive the same route
   * at the same speed, so it's only moved if it's more than a few metres out
   * or facing the other way (the host's copy is always a moment old).
   */
  followSync(u: number, dir: number, turning: number, road?: number, legs?: number): void {
    if (!this.curve) return;
    if (legs !== undefined) this.legs = legs;
    if (road !== undefined && road >= 0 && road !== this.road) {
      this.cornerFrom = { x: this.group.position.x, z: this.group.position.z, h: this.heading };
      this.setRoad(road);
      this.u = u;
      this.dir = dir;
      this.turning = turning;
      this.lastNode = -1;
      return;
    }
    let du = Math.abs(u - this.u);
    if (this.loop) du = Math.min(du, 1 - du);
    if (dir !== this.dir || (turning > 0) !== (this.turning > 0) || du * this.length > 5) {
      this.u = u;
      this.dir = dir;
      this.turning = turning;
    }
  }

  seatExposed(c: Person): boolean {
    return this.kind.seats[this.crew.indexOf(c)]?.exposed ?? false;
  }

  /**
   * Drive along the route, keeping left. Back-and-forth routes stop and turn
   * round at each end (swinging across to the other lane as they turn); loop
   * routes just keep going round.
   */
  private followRoad(dt: number): void {
    const curve = this.curve;
    const r = this.route;
    if (!curve || !r) return;
    if (this.bus) return this.driveBus(dt, this.bus);
    const step = (this.kind.speed * this.pace * dt) / this.length;
    let turnK = 0;
    if (r.roam && this.turning <= 0) {
      this.roam(step);
    } else if (this.loop) {
      this.u = (((this.u + this.dir * step) % 1) + 1) % 1;
    } else if (this.turning > 0) {
      this.turning -= dt;
      turnK = 1 - Math.max(0, this.turning) / TURN_SEC;
      if (this.turning <= 0) {
        this.dir = -this.dir;
        turnK = 0;
      }
    } else {
      this.u += this.dir * step;
      if (this.u >= r.to || this.u <= r.from) {
        this.u = Math.min(r.to, Math.max(r.from, this.u));
        this.turning = TURN_SEC;
      }
    }
    if (this.turning <= 0) this.phase += this.kind.speed * this.pace * dt * 2.2;
    const c = this.curve ?? curve;
    const p = c.getPointAt(this.u);
    const tan = c.getTangentAt(this.u);
    // Keep left of the direction of travel; while turning round, swing across to the other side.
    const side = -this.dir * (1 - 2 * turnK);
    const nx = -tan.z;
    const nz = tan.x;
    tmp.copy(tan).multiplyScalar(this.dir);
    let heading = Math.atan2(tmp.x, -tmp.z) / DEG;
    if (this.turning > 0) heading += 180 * turnK;
    let x = p.x + nx * side * this.lane;
    let z = p.z + nz * side * this.lane;
    [x, z, heading] = this.easeCorner(dt, x, z, heading);
    this.placeAt(x, z, heading);
  }

  /**
   * The bus: round its route at the speed the road ahead allows, standing at
   * each stop with its doors open (`turning` is the time left there, `legs`
   * the stops served), with its wheels turning and steering.
   */
  private driveBus(dt: number, bus: BusParts): void {
    const L = this.length;
    let s = this.u * L;
    busRoute().at(s, pose);
    if (this.turning > 0) {
      this.busSpeed = 0;
      this.turning -= dt;
      if (this.turning <= 0) {
        this.turning = 0;
        this.legs++;
      }
    } else {
      const want = pose.limit * (this.pace < 0.05 ? 0 : this.pace);
      this.busSpeed += Math.max(-4.5 * dt, Math.min(1.1 * dt, want - this.busSpeed));
      const step = Math.max(0, this.busSpeed) * dt;
      const to = BUS_STOPS[this.legs % BUS_STOPS.length]!.s;
      const ahead = (((to - s) % L) + L) % L;
      if (step > 0 && ahead <= step) {
        s = to;
        this.busSpeed = 0;
        this.turning = DWELL;
      } else s += step;
      this.roll += step / BUS.wheelR;
      this.u = (((s / L) % 1) + 1) % 1;
      busRoute().at(s, pose);
    }
    openDoors(bus, doorsOpen(this.turning));
    for (const w of bus.wheels) w.obj.rotation.set(-this.roll, w.z < 0 ? -pose.steer : 0, 0);
    const [x, z, heading] = this.easeCorner(dt, pose.x, pose.z, pose.h / DEG);
    this.placeAt(x, z, heading, pose.lift);
  }

  /** Just turned into another road (or been knocked off this one): start from where it was and ease round to where it should be. */
  private easeCorner(dt: number, x: number, z: number, heading: number): Vec3 {
    if (this.cornerFrom) {
      const f = this.cornerFrom;
      this.corner = { x: f.x - x, z: f.z - z, h: ((((f.h - heading) % 360) + 540) % 360) - 180, t: 0 };
      this.cornerFrom = null;
    }
    if (this.corner) {
      const k = this.corner;
      k.t += dt / CORNER_SEC;
      if (k.t >= 1 || Math.hypot(k.x, k.z) > 25) this.corner = null;
      else {
        const e = 1 - k.t * k.t * (3 - 2 * k.t);
        x += k.x * e;
        z += k.z * e;
        heading += k.h * e;
      }
    }
    return [x, z, heading];
  }

  /**
   * Roaming: drive on along the road, and at each junction pick a way on
   * (never straight back the way it came). With no way on, turn round.
   */
  private roam(step: number): void {
    const net = roadNet();
    const links = net.links[this.road]!;
    this.sinceNode += step * this.length;
    if (this.sinceNode > 15) this.lastNode = -1;
    // The first junction between here and where this step ends.
    let next: { u: number; node: number } | null = null;
    let nextDa = Infinity;
    for (const l of links) {
      if (l.node === this.lastNode) continue;
      let da = this.dir > 0 ? l.u - this.u : this.u - l.u;
      if (this.loop && da < 0) da += 1;
      if (da > 0 && da <= step && da < nextDa) {
        next = l;
        nextDa = da;
      }
    }
    if (next) {
      this.lastNode = next.node;
      this.sinceNode = 0;
      const exit = this.pickExit(net.exits[next.node]!);
      if (!exit) {
        this.u = next.u;
        this.turning = TURN_SEC;
      } else if (exit.road === this.road && exit.dir === this.dir) {
        this.u = this.wrapU(this.u + this.dir * step);
      } else {
        this.cornerFrom = { x: this.group.position.x, z: this.group.position.z, h: this.heading };
        this.setRoad(exit.road);
        this.u = exit.u;
        this.dir = exit.dir;
      }
      return;
    }
    if (this.loop) {
      this.u = this.wrapU(this.u + this.dir * step);
      return;
    }
    // A dead end (no junction there): stop a few metres short and turn round.
    const margin = 3 / this.length;
    const lo = links.some((l) => l.u < margin * 1.5) ? 0 : margin;
    const hi = links.some((l) => l.u > 1 - margin * 1.5) ? 1 : 1 - margin;
    const to = this.u + this.dir * step;
    if (to >= hi || to <= lo) {
      this.u = Math.min(hi, Math.max(lo, to));
      this.turning = TURN_SEC;
    } else this.u = to;
  }

  private wrapU(u: number): number {
    return this.loop ? ((u % 1) + 1) % 1 : Math.min(1, Math.max(0, u));
  }

  /** The way on at a junction: anything but straight back, a little more likely straight on. */
  private pickExit(exits: Exit[]): Exit | null {
    const ways = exits.filter((e) => !(e.road === this.road && e.dir === -this.dir));
    if (ways.length === 0) return null;
    const weight = (e: Exit) => (e.road === this.road ? 1.4 : 1);
    let total = 0;
    for (const e of ways) total += weight(e);
    let pick = hash01(this.seed, this.legs++) * total;
    for (const e of ways) {
      pick -= weight(e);
      if (pick <= 0) return e;
    }
    return ways[ways.length - 1]!;
  }

  /** How far above the bare ground it's riding (m). */
  private ride = 0.1;
  /** The slope it's on (rad), and how many frames since it last looked. */
  private slope = 0;
  private coast = 0;

  /** Put the vehicle on the ground at (x, z), nose pitched to the slope. */
  private placeAt(x: number, z: number, heading: number, lift = this.bus ? 0.2 : this.kindId === 'supercar' || this.army || this.hull.userData.policeCar || this.hull.userData.everyday ? 0.03 : 0.1): void {
    const gone = Math.hypot(x - this.group.position.x, z - this.group.position.z);
    // A hatchback or van near enough to see it: wheels going round, the front ones pointing into the bend.
    if ((this.hull.userData.everyday || this.army) && gone > 0.002 && gone < 3 && !this.destroyed && vehicleEye.distanceToSquared(this.group.position) < 1600) {
      const h0 = this.heading * DEG;
      const ahead = (x - this.group.position.x) * Math.sin(h0) - (z - this.group.position.z) * Math.cos(h0);
      this.rolled = (this.rolled - ahead / this.kind.wheels.r) % (Math.PI * 2);
      const bend = ((((heading - this.heading) % 360) + 540) % 360) - 180;
      const want = Math.max(-0.55, Math.min(0.55, Math.atan((-bend * DEG * 2.6) / (Math.abs(ahead) + 0.01))));
      this.steered += (want - this.steered) * Math.min(1, gone * 1.2);
      if (this.army) this.army.drive(ahead, this.kind.wheels.r, this.steered, bend * DEG, this.kind.half[0]);
      else everydayWheels(this.hull, this.rolled, this.steered);
    }
    // Across town, traffic carries on up or down the slope it's on, and only looks at the road again every few frames.
    if (gone < 1.5 && this.coast < 4 && vehicleEye.distanceToSquared(this.group.position) > FAR_ROAD ** 2) {
      this.coast++;
      this.heading = heading;
      const a = heading * DEG;
      const ahead = (x - this.group.position.x) * Math.sin(a) - (z - this.group.position.z) * Math.cos(a);
      this.group.position.set(x, this.group.position.y + Math.tan(this.slope) * ahead, z);
      this.group.quaternion.setFromAxisAngle(UP, -a).multiply(qa.setFromAxisAngle(RIGHT, this.slope));
      this.stand();
      return;
    }
    this.coast = 0;
    // Wheels on the tarmac, which lies a little above the ground (easing up onto a junction's patch).
    const want = Math.max(lift, pavedHeight(x, z));
    this.ride = gone > 3 ? want : this.ride + (want - this.ride) * Math.min(1, gone * 0.6);
    lift = this.ride;
    this.heading = heading;
    const h = heading * DEG;
    const base = this.bus ? 2.8 : 2;
    const fx = Math.sin(h) * base;
    const fz = -Math.cos(h) * base;
    const front = terrainHeight(x + fx, z + fz);
    const back = terrainHeight(x - fx, z - fz);
    const pitch = (this.slope = Math.atan2(front - back, base * 2));
    // The bus stands on its axles: its middle can be well off the ground over a dip.
    this.group.position.set(x, (this.bus ? (front + back) / 2 : terrainHeight(x, z)) + lift, z);
    this.group.quaternion.setFromAxisAngle(UP, -h).multiply(qa.setFromAxisAngle(RIGHT, pitch));
    this.stand();
  }

  /** Its parts and its solid body, where the vehicle now is. */
  private stand(): void {
    this.group.updateMatrixWorld();
    this.body.setNextKinematicTranslation(this.group.position);
    this.body.setNextKinematicRotation(this.group.quaternion);
  }

  private setTint(c: Color): void {
    if (this.bus) return charBus(this.bus, c === CHARRED);
    if (this.army) return this.army.hurt(c === CHARRED ? 2 : 0);
    if (this.hull.userData.townCar) return charTownCar(this.hull, c === CHARRED);
    if (this.hull.userData.policeCar) return charPoliceCar(this.hull, c === CHARRED);
    if (this.hull.userData.everyday) return charEveryday(this.hull, c === CHARRED);
    for (const mesh of [this.hull, this.turret]) if (mesh) ((mesh as Mesh).material as MeshLambertMaterial).color.copy(c);
  }
}

/** One vehicle part as a single merged, vertex-coloured mesh with its own material (so it can be charred). */
function build(draw: VehicleDraw, paint: number): Mesh {
  const b = new StaticBuilder(null, 11);
  b.setFrame(0, 0, 0);
  draw(b, paint);
  return b.build();
}

/** A wheel as its own part: the mesh (centred on its hub), where it sits on the vehicle, and its radius. */

export interface LooseWheel {
  /** On an axle that isn't the front or back one: does it steer with the front? */
  steers?: boolean;
  mesh: Object3D;
  x: number;
  y: number;
  z: number;
}

/**
 * The player's car: the body (and turret) without wheels, and each wheel as
 * its own part, to turn, steer and ride up and down on the suspension.
 */
export function vehicleWithWheels(kindId: KindId, paint: number, racing = false): { body: Group; wheels: LooseWheel[] } {
  const fancy = kindId === 'bus' ? busParts() : kindId === 'supercar' ? townCarParts(paint, racing ? 'race' : 'town') : isPoliceCar(kindId) ? policeCarParts(kindId) : isEveryday(kindId) ? everydayParts(kindId, paint) : null;
  if (armyReady(kindId)) {
    const v = new ArmyVehicle(kindId, paint, true);
    const wheels = v.wheels().map((w) => ({ mesh: w.obj, x: w.x, y: w.y, z: w.z, steers: w.steers }));
    for (const w of wheels) w.mesh.rotation.order = 'YXZ';
    return { body: assembled(v), wheels };
  }
  if (fancy) {
    for (const w of fancy.wheels) w.obj.rotation.order = 'YXZ';
    return { body: fancy.body, wheels: fancy.wheels.map((w) => ({ mesh: w.obj, x: w.x, y: w.y, z: w.z })) };
  }
  const wheels: LooseWheel[] = [];
  const body = collectWheels(
    () => vehicleModel(kindId, paint),
    (x, y, z, draw) => {
      const b = new StaticBuilder(null, 11);
      b.setFrame(0, 0, 0);
      draw(b, Math.sign(x) * 1e-4, 0, 0);
      const mesh = b.build();
      mesh.castShadow = true;
      mesh.rotation.order = 'YXZ';
      wheels.push({ mesh, x, y, z });
    },
  );
  return { body, wheels };
}

/** An army vehicle put together, its turret (if any) in a group named so that rigTurret finds it. */
function assembled(v: ArmyVehicle): Group {
  const g = new Group();
  g.userData.army = v;
  g.add(v.body);
  const t = v.pieces.get('turret');
  if (t) {
    const holder = new Group();
    holder.name = 'turret';
    t.name = 'turretShape';
    holder.add(t);
    g.add(holder);
  }
  return g;
}

/** A vehicle's body (and turret) as one group, front towards −Z: the player's car and its Hangar preview. */
export function vehicleModel(kindId: KindId, paint: number): Group {
  if (kindId === 'bus') return busWhole().body;
  if (armyReady(kindId)) return assembled(new ArmyVehicle(kindId, paint));
  const fancy = kindId === 'supercar' ? townCarWhole(paint) : isPoliceCar(kindId) ? policeCarWhole(kindId) : isEveryday(kindId) ? everydayWhole(kindId, paint) : null;
  if (fancy) return fancy;
  const kind: VehicleKind = KINDS[kindId];
  const g = new Group();
  g.add(build(kind.hull, paint));
  if (kind.turret) {
    const t = build(kind.turret.draw, paint);
    t.name = 'turret';
    g.add(t);
  }
  g.traverse((o) => {
    o.castShadow = true;
  });
  return g;
}

/**
 * Put a vehicle model's turret (see vehicleModel) on a pivot over its turret
 * ring, so it can be turned: returns the pivot (rotate it about y; 0 = facing
 * the front), or null for a vehicle without one.
 */
/** Slide a rigged turret `kick` m back along its gun (the recoil when it fires). */
export function kickTurret(pivot: Group, kick: number, up?: number): void {
  const t = pivot.children[0];
  const v = armyOf(t?.children[0]);
  if (v) return v.gun(kick, up ?? v.live.state.value.y);
  if (t) t.position.z = (t.userData.z0 as number ?? 0) + kick;
}

export function rigTurret(model: Group, kindId: KindId): Group | null {
  const kind: VehicleKind = KINDS[kindId];
  let turret: Object3D | undefined;
  model.traverse((o) => {
    if (o.name === 'turret') turret = o;
  });
  if (!kind.turret || !turret || !turret.parent) return null;
  const [cx, , cz] = kind.turret.centre;
  const pivot = new Group();
  pivot.name = 'turretPivot';
  pivot.position.set(cx, 0, cz);
  turret.parent.add(pivot);
  pivot.add(turret);
  turret.position.set(-cx, 0, -cz);
  turret.userData.z0 = -cz;
  return pivot;
}
