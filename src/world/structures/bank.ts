import { AdditiveBlending, BoxGeometry, BufferAttribute, ConeGeometry, CylinderGeometry, Group, MeshBasicMaterial, MeshLambertMaterial, DoubleSide, Mesh, type BufferGeometry, Quaternion, RingGeometry, SphereGeometry, TorusGeometry, Vector3, type Object3D } from 'three';
import { solidRects, type Hole, type StaticBuilder } from '../builder';
import type { Doors } from '../doors';
import { BANK } from '../layout';
import { terrainHeight } from '../terrain';
import { makeSign } from '../sign';
import { bankMaterials, evenLight, type Skinned } from './bankSkin';
import { bevelled, ingot, leaves, plate, raised, tillGlass, trim } from './bankTrim';
import { put } from './park';
import { HW, HD, T, F, C, HALL, ROOF, B, BC, LIME, LIME_LIGHT, LIME_DARK, GRANITE, COPPER, BRONZE, BRASS, STEEL, DARK, FRAME, WALNUT, WALNUT_LIGHT, MARBLE, MARBLE_GREEN, CREAM, LEATHER, PAPER, NOTE, GOLD, KINDS, h, DOOR_H, FRONT, WIN_Y, WINDOWS, SIDE_WINDOWS, TO, DOWN, UP, SKYLIGHT, COUNTER_Z, COUNTER_END, TELLER_X } from './bankPlan';

/*
 * Vale & Thorne, the town's bank: a limestone front with a columned portico
 * and a copper dome, on the avenue downtown. All of it can be walked into: the
 * banking hall and its counter, the manager's office, the security room, the
 * staff corridor and staff room, the loading bay out to the back alley, the
 * stairs up to the roof, and the stairs down to the vault, which is in a real
 * hole in the ground (BANK_HOLE in layout.ts).
 *
 * Built in its own frame: the avenue is towards −Z, y = 0 is the ground.
 */

const nc = { collide: false } as const;
export const BANK_FLOOR = F;
export const BANK_BASEMENT = B;

/** A point in the bank's frame, in the world. */
export function bankPoint(x: number, z: number): { x: number; z: number } {
  return { x: BANK.x - x, z: BANK.z - z }; // (it faces +Z)
}
/** Is (x, z) in the building (or within `margin` of it)? */
export function inBank(x: number, z: number, margin = 0): boolean {
  return Math.abs(x - BANK.x) < HW + margin && Math.abs(z - BANK.z) < HD + margin;
}


/** The rooms, for working out what can be seen from where (see bankView.ts): middle of one wall to middle of the next. */
export type BankRoom = 'hall' | 'office' | 'security' | 'corridor' | 'staff' | 'bay' | 'stairs' | 'well' | 'lobby' | 'vault' | 'count' | 'out';
const UPSTAIRS: [number, number] = [0.7, ROOF];
const DOWNSTAIRS: [number, number] = [B - 0.6, 0.7];
export const BANK_ROOMS: Record<Exclude<BankRoom, 'out'>, { x: [number, number]; y: [number, number]; z: [number, number] }> = {
  hall: { x: [-15, 6.15], y: UPSTAIRS, z: [-10.5, 1.65] },
  office: { x: [6.15, 15], y: UPSTAIRS, z: [-10.5, -3.35] },
  security: { x: [6.15, 15], y: UPSTAIRS, z: [-3.35, 1.65] },
  corridor: { x: [-15, 15], y: UPSTAIRS, z: [1.65, 4.15] },
  staff: { x: [-15, -4.85], y: UPSTAIRS, z: [4.15, 10.5] },
  bay: { x: [-4.85, 4.75], y: UPSTAIRS, z: [4.15, 10.5] },
  stairs: { x: [4.75, 15], y: UPSTAIRS, z: [4.15, 10.5] },
  vault: { x: [-13, -3], y: DOWNSTAIRS, z: [-6.5, 8.5] },
  lobby: { x: [-3, 4.95], y: DOWNSTAIRS, z: [-6.5, 8.5] },
  count: { x: [4.95, 12], y: DOWNSTAIRS, z: [-6.5, 4.15] },
  well: { x: [4.95, 12], y: DOWNSTAIRS, z: [4.15, 8.5] },
};
interface BankWay { a: BankRoom; b: BankRoom; x: [number, number]; y: [number, number]; z: [number, number]; door?: string; shuttered?: boolean }
const across = (a: BankRoom, b: BankRoom, z: number, o: Hole, more: { door?: string; shuttered?: boolean } = {}): BankWay => ({ a, b, x: [o.a0, o.a1], y: [o.b0, o.b1], z: [z, z], ...more });
const along = (a: BankRoom, b: BankRoom, x: number, o: Hole, more: { door?: string; shuttered?: boolean } = {}): BankWay => ({ a, b, x: [x, x], y: [o.b0, o.b1], z: [o.a0, o.a1], ...more });
const over = (a: BankRoom, b: BankRoom, y: number, o: Hole): BankWay => ({ a, b, x: [o.a0, o.a1], y: [y, y], z: [o.b0, o.b1] });
/** ...and every opening between them. (The front doors are glazed: seen through even when they're shut.) */
export const BANK_WAYS: BankWay[] = [
  across('hall', 'out', -HD, FRONT),
  ...WINDOWS.map((o) => across(o.a0 < 6 ? 'hall' : 'office', 'out', -HD, o, { shuttered: true })),
  ...SIDE_WINDOWS.map((o) => along('hall', 'out', -HW, o, { shuttered: true })),
  along('office', 'out', HW, SIDE_WINDOWS[0]!, { shuttered: true }),
  over('hall', 'out', ROOF, SKYLIGHT),
  along('hall', 'office', 6.15, TO.manager, { door: "MANAGER'S DOOR" }),
  across('hall', 'corridor', 1.65, TO.staff, { door: 'STAFF DOOR' }),
  across('hall', 'corridor', 1.65, TO.tellers, { door: 'COUNTER DOOR' }),
  across('security', 'corridor', 1.65, TO.security, { door: 'SECURITY DOOR' }),
  across('corridor', 'staff', 4.15, TO.staffRoom, { door: 'STAFF ROOM DOOR' }),
  across('corridor', 'bay', 4.15, TO.loading, { door: 'LOADING BAY DOOR' }),
  across('corridor', 'stairs', 4.15, TO.stairs, { door: 'STAIR DOOR' }),
  across('bay', 'out', HD, TO.back, { door: 'BACK DOOR' }),
  over('stairs', 'out', ROOF, UP),
  over('stairs', 'well', 0.7, DOWN),
  along('well', 'lobby', 4.95, TO.down),
  along('lobby', 'count', 4.95, TO.count),
  along('vault', 'lobby', -3, TO.vault, { door: 'VAULT DOOR' }),
];
const ABOVE: BankRoom[] = ['hall', 'office', 'security', 'corridor', 'staff', 'bay', 'stairs', 'well'];
const BELOW: BankRoom[] = ['vault', 'lobby', 'count', 'well', 'stairs'];
/** Which rooms each of `interiors` is in. */
export const BANK_INTERIOR_ROOMS = [ABOVE, ABOVE, BELOW, BELOW];

/** Lamps outside that share the street lights' glow (offsets in the world from the bank's centre: x, height, z, pool). */
export const BANK_LIGHTS: [number, number, number, number][] = [
  [-3.6, 4.6, 11.4, 6], [3.6, 4.6, 11.4, 6], [1.6, 3.9, -11.3, 5], [-11, 3.9, -11.3, 5], [12, 3.9, -11.3, 5],
];

type Glass = (c: Vector3, size: Vector3, rot: Quaternion) => void;
type SignFn = (text: string, w: number, hh: number, bg: string, fg: string, x: number, y: number, z: number, faceDeg?: number, neon?: boolean) => Object3D;

/** Something in the bank that comes and goes: where to stand for it (bank frame), and what's drawn. */
export interface BankProp {
  at: [number, number, number];
  show: Object3D;
}
export interface BankProps {
  counted: BankProp[];
  cash: BankProp[];
  gold: BankProp[];
  /** Big deposit boxes: `show` marks one worth forcing, `after` is it hanging open. */
  boxes: (BankProp & { after: Object3D })[];
  drill: Object3D;
  drillRun: Object3D;
  drillJam: Object3D;
  /** The ring of light at the drop-off (moved to wherever that is). */
  drop: Object3D;
  cameras: BankCamera[];
  /** The manager's keycard, wherever it's been left (see BANK_CARDS). */
  card: Object3D;
  /** What everything indoors is lit by: the furniture and walls, and the lamps themselves. */
  light: MeshLambertMaterial;
  bulbs: MeshBasicMaterial[];
  /** The alarm's sweep over all that: how far round it is (radians), and how strong (0-1). */
  alarm: { uTurn: { value: number }; uRed: { value: number } };
  /** Steel shutters over the windows, drawn shut (all one mesh): each one's middle and half size in the world, and the height they roll up into. */
  shutters: { mesh: Mesh; boxes: { c: Vector3; half: Vector3 }[]; top: number; drop: number; shut: boolean };
  /** Alarm beacons (world), and how far from each you can still see it from. */
  beacons: { at: Vector3; out: Vector3 }[];
}
/** A security camera that looks about, and can be shot out or switched off. */
export interface BankCamera {
  /** Where it is, and the way it's set to look (both in the bank's frame). */
  at: [number, number, number];
  to: [number, number];
  /** Turns about its own middle. */
  head: Object3D;
  /** The little light on it. */
  led: MeshBasicMaterial;
  /** What it can see, faintly drawn (only during a quiet job). */
  beam: Mesh;
}
/** Where to stand: at the drill, at the keypad by the vault, and at the desk that runs the cameras. */
export const BANK_SPOTS = {
  drill: [-1.55, B, 1] as [number, number, number],
  keypad: [-1.95, B, -1.35] as [number, number, number],
  console: [10.3, F, -1.75] as [number, number, number],
};
/** Places the manager's keycard gets left: where it lies (turned so), where to stand for it, and what to call it. */
export const BANK_CARDS: { name: string; at: [number, number, number]; stand: [number, number, number]; hung: boolean }[] = [
  { name: 'on the manager’s desk', at: [10.42, F + 0.83, -6.05], stand: [9.55, F, -6.8], hung: false },
  { name: 'in the security room’s key cabinet', at: [6.53, F + 1.24, -0.9], stand: [7.2, F, -0.9], hung: true },
  { name: 'on the staff room table', at: [-10.95, F + 0.8, 6.55], stand: [-10.3, F, 6.7], hung: false },
];
/** Is this spot (bank frame) somewhere customers can go? */
export function bankPublic(x: number, y: number, z: number): boolean {
  if (y < F - 0.6) return Math.abs(z) > HD || Math.abs(x) > HW; // below ground
  if (Math.abs(x) > HW || Math.abs(z) > HD) return true;
  if (y > ROOF - 1) return false;
  return z < 1.5 && x < 6.15 && !(x < COUNTER_END + 0.1 && z > COUNTER_Z - 0.1);
}

export interface BankParts {
  /** The takings and the drill (see src/heist/). */
  props: BankProps;
  /** Upstairs, its lamps, the vault, its lamps: only drawn from close to. */
  interiors: Mesh[];
  /** ...and the parts of `props`, each in its own holder. */
  loose: Object3D[];
  /** Things that move about: only drawn from close to. */
  rigs: Object3D[];
  /** The front, the roof and the alley, and its fine trim. */
  outside: { main: Mesh; fine: Mesh | null };
  /** Everything the worked-out light goes on, in the order it was worked out. */
  skins: Skinned[];
  signs: Object3D[];
}

export function buildBank(b: StaticBuilder, lit: StaticBuilder, addGlass: Glass, doors: Doors): BankParts {
  const mark = b.mark;
  b.kinds = KINDS;
  const v = b.sibling(1201);
  const glow = b.sibling(1202);
  const low = b.sibling(1203);
  const lowGlow = b.sibling(1204);
  const signs: Object3D[] = [];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const sign: SignFn = (text, w, hh, bg, fg, x, y, z, faceDeg = 0, neon = false) => {
    const s = makeSign(text, w, hh, bg, fg, neon);
    s.position.copy(b.toWorld(x, y, z));
    s.quaternion.copy(b.rotation).multiply(turn).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (-faceDeg * Math.PI) / 180));
    signs.push(s);
    return s;
  };
  shell(b, addGlass);
  portico(b, lit, sign);
  roof(b, lit, addGlass);
  alley(b, lit, sign);
  structure(b);
  rooms(v, low);
  stairs(b, v, low);
  const up = new Fit(b, v, glow);
  const reds = beacons(b);
  const alarm = { uTurn: { value: 0 }, uRed: { value: 0 } };
  const { inside: light, outside } = bankMaterials(terrainHeight(BANK.x, BANK.z), sweep(reds, alarm));
  const skins: Skinned[] = [];
  const kit = new Kit(b, light, skins, reds, alarm);
  hall(up, sign, kit);
  managersOffice(up, sign, kit);
  securityRoom(up, sign);
  corridor(up, sign, kit);
  staffRoom(up, sign);
  loadingBay(up, sign, kit);
  const down = new Fit(b, low, lowGlow);
  basement(down, sign, kit);
  vault(down, kit);
  drill(kit);
  trim({ b, v, low, lit, glow, lowGlow, sign });
  signs.push(tillGlass(b));
  allDoors(b, v, low, doors, (m, out) => {
    m.material = out ? outside : light;
    m.castShadow = m.receiveShadow = out;
    evenLight(m.geometry);
    skins.push({ mesh: m, how: 'door' });
  });
  const lit2 = [lamps(glow), lamps(lowGlow, 16)] as const;
  kit.props.bulbs.push(...lit2.map((m) => m.material as MeshBasicMaterial));
  const up2 = indoors(v, light);
  const down2 = indoors(low, light, 16);
  const shellMeshes = b.takeSince(mark, outside);
  b.kinds = null;
  for (const m of [shellMeshes.main, shellMeshes.fine]) if (m) {
    evenLight(m.geometry);
    skins.push({ mesh: m, how: 'outside' });
  }
  skins.push({ mesh: up2, how: 'still' }, { mesh: down2, how: 'still' });
  return { props: kit.props, loose: kit.loose, rigs: kit.rigs, interiors: [up2, lit2[0], down2, lit2[1]], signs, outside: shellMeshes, skins };
}

/** How far round each beacon is ahead of the last (radians), so they don't all swing together. */
export const BEACON_STEP = 1.3;
/**
 * While the alarm's on (`uRed` above 0) each beacon sweeps two beams of red
 * round the walls and floor: worked out in the bank's own material rather than
 * with real lights, which would slow every other thing in the scene down.
 */
function sweep(reds: BankProps['beacons'], alarm: BankProps['alarm']): { uniforms: object; head: string; body: string } {
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const turn = reds.map((r) => q.setFromUnitVectors(up, r.out) && { x: new Vector3(1, 0, 0).applyQuaternion(q), z: new Vector3(0, 0, 1).applyQuaternion(q) });
  const N = reds.length;
  return {
    uniforms: {
      ...alarm,
      uBeacon: { value: reds.map((r) => r.at.clone().addScaledVector(r.out, 0.14)) },
      uTurnX: { value: turn.map((t) => t.x) },
      uTurnZ: { value: turn.map((t) => t.z) },
    },
    head: `
uniform float uTurn;
uniform float uRed;
uniform vec3 uBeacon[${N}];
uniform vec3 uTurnX[${N}];
uniform vec3 uTurnZ[${N}];`,
    body: `
if (uRed > 0.0) {
  float red = 0.0;
  for (int i = 0; i < ${N}; i++) {
    vec3 l = uBeacon[i] - vBw;
    float d2 = dot(l, l);
    if (d2 < 150.0) {
      float a = uTurn + float(i) * ${BEACON_STEP.toFixed(2)};
      vec3 dir = uTurnX[i] * cos(a) - uTurnZ[i] * sin(a);
      l /= sqrt(d2);
      float beam = dot(l, dir);
      beam *= beam;
      // The lit side, a soft edge to the beam, and a glow round the lamp whichever way it's pointing.
      red += max(0.0, dot(bn, l) * 0.85 + 0.15) * (beam * beam * beam * 7.0 + 0.7) * (1.0 - d2 / 150.0) / (2.2 + d2 * 0.55);
    }
  }
  totalEmissiveRadiance += (base * 0.8 + 0.2) * vec3(1.35, 0.05, 0.02) * min(red, 1.05) * uRed;
}`,
  };
}
function indoors(s: StaticBuilder, material: MeshLambertMaterial, view?: number): Mesh {
  const m = s.build();
  m.material = material;
  m.castShadow = m.receiveShadow = false;
  m.userData.view = view;
  evenLight(m.geometry);
  return m;
}
function lamps(s: StaticBuilder, view?: number): Mesh {
  const m = s.build();
  m.material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  m.castShadow = m.receiveShadow = false;
  m.userData.view = view;
  return m;
}

/** Round things: a post, drum or dish by its foot. */
function round(s: StaticBuilder, x: number, y: number, z: number, r: number, hh: number, col: number, r2 = r, seg = 20): void {
  put(s, new CylinderGeometry(r2, r, hh, seg).translate(0, hh / 2, 0), x, y, z, col);
}

/** Things that come and go during a robbery, each drawn on its own. */
class Kit {
  readonly loose: Object3D[] = [];
  readonly rigs: Object3D[] = [];
  readonly props: BankProps;
  private n = 0;
  constructor(readonly b: StaticBuilder, private readonly light: MeshLambertMaterial, private readonly skins: Skinned[], reds: BankProps['beacons'], alarm: BankProps['alarm']) {
    const none = new Group();
    this.props = { counted: [], cash: [], gold: [], boxes: [], drill: none, drillRun: none, drillJam: none, drop: dropRing(), cameras: [], card: this.keycard(), light, alarm, bulbs: [], shutters: shutters(b, light), beacons: reds };
    this.loose.push(this.props.drop);
  }
  /** A security camera on the wall or ceiling, looking towards (cx, cz). */
  camera(f: Fit, x: number, y: number, z: number, cx = -4, cz = -5): void {
    const yaw = (Math.atan2(cx - x, -(cz - z)) * 180) / Math.PI;
    f.box(x, y + 0.14, z, 0.08, 0.2, 0.08, STEEL);
    const home = this.b.toWorld(x, y, z);
    const part = (draw: (v: StaticBuilder) => void): Mesh => {
      const v = this.b.sibling(1300 + this.n++);
      v.pushFrame(x, y, z, yaw);
      draw(v);
      v.popFrame();
      const m = v.build();
      m.geometry.translate(-home.x, -home.y, -home.z);
      m.castShadow = m.receiveShadow = false;
      return m;
    };
    const body = part((v) => {
      v.box(0, 0, -0.1, 0.13, 0.13, 0.34, 0xe6e8e8, { collide: false, pitchDeg: -14 });
      v.box(0, 0.075, -0.13, 0.16, 0.02, 0.42, 0xc9cdcf, { collide: false, pitchDeg: -14 });
      v.box(0, -0.045, -0.28, 0.09, 0.09, 0.04, DARK, nc);
    });
    body.material = this.light;
    evenLight(body.geometry);
    const led = part((v) => v.box(0.045, 0.02, -0.29, 0.028, 0.028, 0.02, 0xffffff, nc));
    const mat = new MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false });
    led.material = mat;
    const beam = wedge();
    // Down the way it looks: its own yaw, on top of the bank's.
    const way = this.b.toWorld(x + Math.sin((yaw * Math.PI) / 180), y - 0.32, z - Math.cos((yaw * Math.PI) / 180)).sub(home);
    beam.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), way.normalize());
    beam.visible = false;
    beam.renderOrder = 3;
    const head = new Group();
    head.position.copy(home);
    head.add(body, led, beam);
    head.userData = { at: home, view: 26 };
    this.rigs.push(head);
    this.props.cameras.push({ at: [x, y, z], to: [cx, cz], head, led: mat, beam });
  }

  /** A white card with a blue band and a gold chip, on a lanyard, with a glint to it so you can find it. */
  private keycard(): Object3D {
    const g = new Group();
    const flat = (w: number, d: number, col: number, x: number, z: number, y: number) => {
      const m = new Mesh(new BoxGeometry(w, 0.006, d), new MeshBasicMaterial({ color: col, toneMapped: false }));
      m.position.set(x, y, z);
      g.add(m);
    };
    flat(0.15, 0.1, 0xf4f6f8, 0, 0, 0.004);
    flat(0.15, 0.03, 0x2f6bd0, 0, -0.032, 0.007);
    flat(0.026, 0.022, 0xe2b33c, -0.045, 0.014, 0.007);
    const cord = new Mesh(new TorusGeometry(0.085, 0.006, 5, 24, 5).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: 0x2f6bd0 }));
    cord.position.set(0.15, 0.006, 0);
    const halo = new Mesh(new RingGeometry(0.15, 0.175, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, opacity: 0.75, side: DoubleSide, depthWrite: false, toneMapped: false }));
    halo.position.y = 0.012;
    g.add(cord, halo);
    g.visible = false;
    g.userData = { view: 24 };
    this.rigs.push(g);
    return g;
  }

  /** Draw something: `lit` glows by itself, `ghost` isn't there to start with. */
  make(draw: (v: StaticBuilder) => void, how: 'loose' | 'ghost' | 'lit' = 'loose'): Object3D {
    const v = this.b.sibling(1300 + this.n++);
    draw(v);
    const m = how === 'lit' ? lamps(v) : indoors(v, this.light);
    if (how !== 'lit') this.skins.push({ mesh: m, how });
    const g = new Group();
    g.add(m);
    this.loose.push(g);
    return g;
  }
}

/** Rolled-up steel shutters inside each window: slats, a bottom rail, and the box they come down out of. */
function shutters(b: StaticBuilder, light: MeshLambertMaterial): BankProps['shutters'] {
  const v = b.sibling(1290);
  const [y0, y1] = WIN_Y;
  const drop = y1 - y0 + 0.1;
  const boxes: { c: Vector3; half: Vector3 }[] = [];
  const one = (o: Hole, axis: 'x' | 'z', at: number, into: number) => {
    const m = (o.a0 + o.a1) / 2;
    const w = o.a1 - o.a0 + 0.1;
    const bit = (y: number, off: number, sa: number, sy: number, sd: number, col: number) =>
      axis === 'x' ? v.box(m, y, at + into * off, sa, sy, sd, col, nc) : v.box(at + into * off, y, m, sd, sy, sa, col, nc);
    const n = 17;
    for (let i = 0; i < n; i++) {
      const y = y0 + ((i + 0.5) * drop) / n;
      bit(y, 0.21, w, drop / n - 0.012, 0.03, i % 2 ? 0x8d969d : 0x7f888f);
      bit(y + 0.06, 0.235, w, 0.04, 0.03, 0x9aa2a8);
    }
    bit(y0 + 0.03, 0.225, w + 0.02, 0.09, 0.07, 0xd6a32a);
    const c = axis === 'x' ? b.toWorld(m, (y0 + y1) / 2, at + into * 0.21) : b.toWorld(at + into * 0.21, (y0 + y1) / 2, m);
    boxes.push({ c, half: axis === 'x' ? new Vector3(w / 2, drop / 2, 0.05) : new Vector3(0.05, drop / 2, w / 2) });
  };
  const wall = HD - T / 2;
  for (const o of WINDOWS) one(o, 'x', -wall, 1);
  for (const o of SIDE_WINDOWS) one(o, 'z', -(HW - T / 2), 1);
  one(SIDE_WINDOWS[0]!, 'z', HW - T / 2, -1);
  const mesh = indoors(v, light);
  mesh.visible = false;
  return { mesh, boxes, top: b.toWorld(0, y1 + 0.06, 0).y, drop, shut: false };
}

/** Where the red beacons are: over the doors in the hall, along the corridor, down by the vault and in it. */
function beacons(b: StaticBuilder): BankProps['beacons'] {
  const o = b.toWorld(0, 0, 0);
  return ([
    [4.25, 3.75, 1.46, 0, -1], [-8.05, 3.75, 1.46, 0, -1], [0, 4.75, -9.96, 0, 1],
    [2.4, 3.6, 3.98, 0, -1], [-6, 3.6, 3.98, 0, -1],
    [-2.36, 0.12, -1.35, 1, 0], [-12.2, 0.12, 1, 1, 0],
  ] as const).map(([x, y, z, ox, oz]) => ({ at: b.toWorld(x, y, z), out: b.toWorld(ox, 0, oz).sub(o) }));
}

/** The glimmer in front of a lens: bright at the point, gone in a metre. Along −Z. */
function wedge(): Mesh {
  const g = new ConeGeometry(0.42, 1, 18, 1, true).translate(0, -0.5, 0).rotateX(Math.PI / 2);
  const at = g.getAttribute('position');
  const col = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) col.fill(at.getZ(i) > -0.1 ? 1 : 0, i * 3, i * 3 + 3);
  g.setAttribute('color', new BufferAttribute(col, 3));
  return new Mesh(g, new MeshBasicMaterial({ color: 0xff4a38, vertexColors: true, transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
}

/** A ring of light on the ground with a soft column over it. */
function dropRing(): Object3D {
  const g = new Group();
  const mat = new MeshBasicMaterial({ color: 0x59f07a, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
  const ring = new Mesh(new TorusGeometry(4.6, 0.09, 6, 48).rotateX(Math.PI / 2), mat);
  ring.position.y = 0.12;
  const haze = new Mesh(new CylinderGeometry(4.6, 4.6, 3.2, 40, 1, true), new MeshBasicMaterial({ color: 0x59f07a, transparent: true, opacity: 0.13, depthWrite: false, side: DoubleSide, toneMapped: false }));
  haze.position.y = 1.6;
  g.add(ring, haze);
  return g;
}

/** Furniture: drawn indoors, solid if asked. */
class Fit {
  constructor(readonly b: StaticBuilder, readonly v: StaticBuilder, readonly glow: StaticBuilder) {}
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number, yawDeg = 0): void {
    this.v.box(x, y, z, sx, sy, sz, col, yawDeg ? { collide: false, yawDeg } : nc);
  }
  /** Standing on `y`, solid. */
  solid(x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number): void {
    this.v.box(x, y + sy / 2, z, sx, sy, sz, col, nc);
    this.b.collider(x, y + sy / 2, z, sx, sy, sz);
  }
  /** A top or a slab: its edges are taken off. */
  slab(x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number, c = 0.015): void {
    put(this.v, bevelled(sx, sy, sz, c), x, y, z, col);
  }
  lamp(x: number, y: number, z: number, sx: number, sy: number, sz: number, col = 0xfff2d8): void {
    this.glow.box(x, y, z, sx, sy, sz, col, nc);
  }
  round(x: number, y: number, z: number, r: number, hh: number, col: number, r2 = r, seg = 20): void {
    round(this.v, x, y, z, r, hh, col, r2, seg);
  }
  chair(x: number, y: number, z: number, faceDeg: number, col = LEATHER, frame = WALNUT): void {
    this.v.pushFrame(x, y, z, faceDeg);
    for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) this.v.box(a * 0.2, 0.22, c * 0.2, 0.05, 0.44, 0.05, frame, nc);
    put(this.v, bevelled(0.5, 0.1, 0.5, 0.03), 0, 0.47, 0, col);
    put(this.v, bevelled(0.5, 0.58, 0.08, 0.03), 0, 0.8, 0.22, col);
    for (const s of [-1, 1]) this.v.box(s * 0.26, 0.66, 0.02, 0.05, 0.05, 0.42, frame, nc);
    this.v.popFrame();
  }
  /** A monitor, screen towards `faceDeg`, with something on it. */
  screen(x: number, y: number, z: number, faceDeg: number, w = 0.52, hh = 0.32, tint = 0x2c6a8c): void {
    this.v.pushFrame(x, y, z, faceDeg);
    this.glow.pushFrame(x, y, z, faceDeg);
    this.v.box(0, 0.02, 0.05, 0.2, 0.03, 0.16, DARK, nc);
    this.v.box(0, 0.12, 0.05, 0.05, 0.2, 0.03, DARK, nc);
    this.v.box(0, 0.14 + hh / 2, 0.02, w, hh, 0.04, DARK, nc);
    this.glow.box(0, 0.14 + hh / 2, -0.004, w - 0.04, hh - 0.04, 0.012, tint, nc);
    this.glow.box(-w * 0.12, 0.14 + hh * 0.7, -0.013, w * 0.55, 0.02, 0.006, 0xd8ecf4, nc);
    this.glow.box(-w * 0.2, 0.14 + hh * 0.5, -0.013, w * 0.38, 0.02, 0.006, 0x9cc4d6, nc);
    this.glow.popFrame();
    this.v.popFrame();
  }
  plant(x: number, y: number, z: number): void {
    this.round(x, y, z, 0.24, 0.5, MARBLE_GREEN, 0.32);
    this.round(x, y + 0.46, z, 0.28, 0.05, 0x3a2a1c);
    put(this.v, leaves(17, x + z), x, y + 0.44, z, 0x3f7040);
    this.b.collider(x, y + 0.45, z, 0.5, 0.9, 0.5);
  }
}

// ---------------------------------------------------------------------------
// Outside
// ---------------------------------------------------------------------------
function shell(b: StaticBuilder, addGlass: Glass): void {
  const front = -(HD - T / 2);
  b.wall('x', front, -HW, HW, 0, ROOF, T, LIME, [FRONT, ...WINDOWS]);
  b.wall('x', -front, -HW, HW, 0, ROOF, T, LIME, [TO.back]);
  for (const s of [-1, 1]) b.wall('z', s * (HW - T / 2), -(HD - T), HD - T, 0, ROOF, T, LIME, s < 0 ? SIDE_WINDOWS : [SIDE_WINDOWS[0]!]);
  // Granite plinth, a string course, the cornice in two steps.
  const band = (y: number, hh: number, out: number, col: number, gaps: Hole[] = []) => {
    for (const s of [-1, 1]) {
      b.wall('x', s * (HD + out / 2), -HW - out, HW + out, y, y + hh, out, col, gaps.filter((g) => Math.sign(g.b0) === s).map((g) => h(g.a0, g.a1, y, y + hh)), nc);
      b.box(s * (HW + out / 2), y + hh / 2, 0, out, hh, HD * 2, col, nc);
    }
  };
  band(0, F - 0.05, 0.12, GRANITE, [h(-8, 8, -1, 0), h(-3, 1.6, 1, 1)]);
  band(F - 0.05, 0.12, 0.18, LIME_DARK, [h(-8, 8, -1, 0), h(-3, 1.6, 1, 1)]);
  band(6.85, 0.14, 0.12, LIME_LIGHT);
  band(7.5, 0.22, 0.2, LIME_LIGHT);
  band(7.72, 0.2, 0.36, LIME_LIGHT);
  band(7.92, 0.34, 0.5, LIME);
  // Dentils under the cornice.
  for (let x = -HW + 0.3; x < HW; x += 0.6) for (const s of [-1, 1]) if (s > 0 || Math.abs(x) > 8.2) b.box(x, 7.63, s * (HD + 0.27), 0.24, 0.18, 0.16, LIME_LIGHT, nc);
  for (let z = -HD + 0.3; z < HD; z += 0.6) for (const s of [-1, 1]) b.box(s * (HW + 0.27), 7.63, z, 0.16, 0.18, 0.24, LIME_LIGHT, nc);
  // Pilasters and rusticated corners.
  const pilaster = (x: number, z: number, along: boolean) => {
    const [w, d] = along ? [0.72, 0.16] : [0.16, 0.72];
    const o = along ? [0, Math.sign(z) * 0.08] : [Math.sign(x) * 0.08, 0];
    b.box(x + o[0]!, 4.0, z + o[1]!, w, 5.7, d, LIME_LIGHT, nc);
    b.box(x + o[0]! * 1.6, 1.12, z + o[1]! * 1.6, w + 0.16, 0.34, d + 0.1, LIME_LIGHT, nc);
    b.box(x + o[0]! * 1.6, 6.7, z + o[1]! * 1.6, w + 0.18, 0.3, d + 0.1, LIME_LIGHT, nc);
  };
  for (const s of [-1, 1]) {
    pilaster(s * 10.6, -HD, true);
    for (const x of [4.2, 9.4]) pilaster(s * x, HD, true);
    for (const z of [-5.4, -1.2, 3, 7]) pilaster(s * HW, z, false);
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    for (let i = 0; i < 9; i++) {
      const k = i % 2 ? 0.62 : 0.94;
      const y = F + 0.33 + i * 0.64;
      b.box(sx * (HW + 0.06 - k / 2), y, sz * (HD + 0.05), k, 0.58, 0.1, LIME_LIGHT, nc);
      b.box(sx * (HW + 0.05), y, sz * (HD + 0.06 - (1.5 - k) / 2), 0.1, 0.58, 1.5 - k, LIME_LIGHT, nc);
    }
  }
  // Tall windows: stone surrounds, bronze bars, plate glass that breaks.
  const window = (o: Hole, axis: 'x' | 'z', at: number, out: number) => {
    const m = (o.a0 + o.a1) / 2;
    const w = o.a1 - o.a0;
    const [y0, y1] = WIN_Y;
    const bit = (a: number, y: number, off: number, sa: number, sy: number, sd: number, col: number) =>
      axis === 'x' ? b.box(a, y, at + off, sa, sy, sd, col, nc) : b.box(at + off, y, a, sd, sy, sa, col, nc);
    const face = out * (T / 2 + 0.06);
    for (const s of [-1, 1]) bit(m + s * (w / 2 + 0.11), (y0 + y1) / 2, face, 0.22, y1 - y0, 0.14, LIME_LIGHT);
    bit(m, y0 - 0.1, face * 1.15, w + 0.7, 0.2, 0.24, LIME_LIGHT);
    bit(m, y1 + 0.14, face * 1.1, w + 0.56, 0.28, 0.18, LIME_LIGHT);
    bit(m, y1 + 0.2, face * 1.25, 0.34, 0.5, 0.2, LIME);
    for (const s of [-1, 0, 1]) bit(m + s * (w / 2 - 0.03), (y0 + y1) / 2, 0, 0.06, y1 - y0, 0.09, BRONZE);
    for (const y of [y0 + 0.03, y0 + 1.42, y0 + 2.82, y1 - 0.03]) bit(m, y, 0, w, 0.06, 0.09, BRONZE);
    const size = axis === 'x' ? new Vector3(w, y1 - y0, 0.04) : new Vector3(0.04, y1 - y0, w);
    addGlass(axis === 'x' ? b.toWorld(m, (y0 + y1) / 2, at) : b.toWorld(at, (y0 + y1) / 2, m), size, b.rotation);
  };
  for (const o of WINDOWS) window(o, 'x', front, -1);
  for (const o of SIDE_WINDOWS) window(o, 'z', -(HW - T / 2), -1);
  window(SIDE_WINDOWS[0]!, 'z', HW - T / 2, 1);
  // Back of house: small barred windows, dark.
  const barred = (x: number, z: number, axis: 'x' | 'z', s: number) => {
    const bit = (da: number, y: number, off: number, sa: number, sy: number, sd: number, col: number) =>
      axis === 'x' ? b.box(x + da, y, z + s * off, sa, sy, sd, col, nc) : b.box(x + s * off, y, z + da, sd, sy, sa, col, nc);
    bit(0, 3, 0.02, 1.2, 1.2, 0.05, 0x24333c);
    for (const q of [-1, 1]) bit(q * 0.67, 3, 0.05, 0.14, 1.4, 0.12, LIME_LIGHT);
    for (const q of [-1, 1]) bit(0, 3 + q * 0.68, 0.05, 1.5, 0.14, 0.14, LIME_LIGHT);
    for (let i = -3; i <= 3; i++) bit(i * 0.17, 3, 0.12, 0.03, 1.24, 0.03, DARK);
  };
  for (const x of [-12, -7, 7, 12]) barred(x, HD, 'x', 1);
  for (const z of [0.9, 5]) for (const s of [-1, 1]) barred(s * HW, z, 'z', s);
}

function portico(b: StaticBuilder, lit: StaticBuilder, sign: SignFn): void {
  // The landing and the steps up to it, across the whole front of the columns.
  b.box(0, F / 2, -11.75, 16, F, 2.5, LIME_DARK);
  for (let i = 0; i < 4; i++) b.box(0, (F * (4 - i)) / 10, -13.18 - i * 0.36, 16, (F * (4 - i)) / 5, 0.36, i % 2 ? 0xb9b09c : 0xc3baa6);
  for (const s of [-1, 1]) {
    // Cheek walls with a bronze lamp on each.
    b.box(s * 8.35, 0.62, -12.6, 0.7, 1.24, 4.2, LIME);
    b.box(s * 8.35, 1.29, -12.6, 0.86, 0.12, 4.36, LIME_LIGHT, nc);
    round(b, s * 8.35, 1.35, -14.1, 0.16, 0.3, BRONZE, 0.08);
    round(b, s * 8.35, 1.65, -14.1, 0.05, 1.2, BRONZE);
    put(lit, new SphereGeometry(0.24, 16, 12), s * 8.35, 3.02, -14.1, 0xffeecb);
    // A brass rail up the steps.
    b.rod(s * 3, F + 0.5, -13.6, 0.03, 2.0, BRASS, { collide: false, pitchDeg: 90 - 27 });
    for (const [z, y] of [[-12.75, F], [-14.45, 0.1]] as const) round(b, s * 3, y, z, 0.03, 0.95, BRASS);
  }
  // Six columns: two pairs outside, one either side of the way in.
  for (const x of [-7.1, -5.9, -2.4, 2.4, 5.9, 7.1]) {
    b.box(x, F + 0.1, -12.25, 1.02, 0.2, 1.02, LIME_LIGHT, nc);
    put(b, new TorusGeometry(0.42, 0.09, 8, 24).rotateX(Math.PI / 2), x, F + 0.28, -12.25, LIME_LIGHT);
    round(b, x, F + 0.2, -12.25, 0.43, 5.35, LIME_LIGHT, 0.36, 24);
    // Flutes: slim dark lines let into the shaft.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.box(x + Math.cos(a) * 0.392, F + 2.85, -12.25 + Math.sin(a) * 0.392, 0.05, 4.7, 0.05, LIME_DARK, { collide: false, yawDeg: (a * 180) / Math.PI });
    }
    put(b, new TorusGeometry(0.37, 0.05, 8, 24).rotateX(Math.PI / 2), x, 6.42, -12.25, LIME_LIGHT);
    for (const s of [-1, 1]) b.rod(x + s * 0.4, 6.62, -12.25, 0.16, 0.86, LIME_LIGHT, { collide: false, pitchDeg: 90 });
    b.box(x, 6.76, -12.25, 1.06, 0.18, 1.0, LIME_LIGHT, nc);
    b.collider(x, 3.9, -12.25, 0.72, 6, 0.72);
  }
  // What they hold up, and the pediment.
  b.box(0, 7.4, -11.75, 16, 1.1, 2.5, LIME);
  b.box(0, 7.02, -11.8, 16.16, 0.1, 2.62, LIME_LIGHT, nc);
  b.box(0, 8.06, -11.85, 16.8, 0.24, 2.9, LIME_LIGHT);
  b.prism(0, ROOF - 0.02, -11.75, 16.2, 2.5, 2.5, LIME);
  for (const s of [-1, 1]) b.box(s * 4.12, 9.5, -11.9, 8.75, 0.26, 3.0, LIME_LIGHT, { collide: false, rollDeg: -s * 17.1 });
  // The bank's device in the pediment: a wreath round a key.
  put(b, new TorusGeometry(0.62, 0.11, 10, 28), 0, 9.2, -13.06, BRASS);
  put(b, new TorusGeometry(0.17, 0.05, 8, 18), 0, 9.44, -13.08, BRASS);
  b.box(0, 9.06, -13.08, 0.08, 0.62, 0.07, BRASS, nc);
  b.box(0.11, 8.86, -13.08, 0.18, 0.07, 0.07, BRASS, nc);
  b.box(0.09, 8.98, -13.08, 0.14, 0.06, 0.07, BRASS, nc);
  sign('VALE & THORNE', 8.4, 0.72, '#d8cfba', '#3a2a18', 0, 7.5, -13.02);
  // Bronze surround to the front doors, with a clock over them.
  for (const s of [-1, 1]) b.box(s * 1.68, F + 1.6, -HD - 0.06, 0.36, 3.2, 0.24, BRONZE, nc);
  b.box(0, F + 3.36, -HD - 0.08, 3.9, 0.32, 0.3, BRONZE, nc);
  round(b, 0, F + 3.52, -HD - 0.12, 0.7, 0.12, BRONZE, 0.7, 4);
  put(b, new CylinderGeometry(0.56, 0.56, 0.1, 28).rotateX(Math.PI / 2), 0, 5.3, -HD - 0.1, BRASS);
  put(b, new CylinderGeometry(0.48, 0.48, 0.12, 28).rotateX(Math.PI / 2), 0, 5.3, -HD - 0.11, PAPER);
  b.box(0, 5.45, -HD - 0.19, 0.04, 0.34, 0.02, DARK, nc);
  b.box(0.1, 5.3, -HD - 0.19, 0.24, 0.045, 0.02, DARK, nc);
  // Lanterns beside the doors, a brass plate, two cash machines in the wall.
  for (const s of [-1, 1]) {
    b.box(s * 2.55, 4.4, -HD - 0.2, 0.08, 0.08, 0.4, BRONZE, nc);
    lit.box(s * 2.55, 4.1, -HD - 0.36, 0.26, 0.5, 0.26, 0xffe2a6, nc);
    b.box(s * 2.55, 4.38, -HD - 0.36, 0.36, 0.07, 0.36, BRONZE, nc);
    b.box(s * 2.55, 3.82, -HD - 0.36, 0.32, 0.07, 0.32, BRONZE, nc);
  }
  sign('VALE & THORNE  OPEN MON - SAT', 1.05, 0.26, '#7a5a20', '#f6e8c0', 2.6, 2.3, -HD - 0.03);
  for (const x of [-6.45, 6.45]) {
    b.box(x, F + 1.05, -HD - 0.05, 0.95, 1.5, 0.12, 0x2b4d72, nc);
    b.box(x, F + 1.35, -HD - 0.12, 0.6, 0.42, 0.04, 0x9fd4ec, nc);
    b.box(x, F + 0.95, -HD - 0.18, 0.7, 0.08, 0.2, STEEL, nc);
    b.box(x + 0.22, F + 1.0, -HD - 0.2, 0.2, 0.03, 0.14, DARK, nc);
    b.box(x, F + 1.72, -HD - 0.12, 0.86, 0.16, 0.04, 0xf2f4f6, nc);
  }
  // Flags either side of the pediment.
  for (const s of [-1, 1]) {
    round(b, s * 9.4, ROOF, -HD + 0.6, 0.06, 5.2, 0xe6e6e2, 0.04);
    put(b, new SphereGeometry(0.12, 12, 8), s * 9.4, 13.5, -HD + 0.6, BRASS);
    for (let i = 0; i < 6; i++) b.box(s * 9.4 + 0.2 + i * 0.32, 12.7 + Math.sin(i * 1.1) * 0.06, -HD + 0.6 + Math.sin(i * 1.3) * 0.08, 0.33, 1.1, 0.03, i % 2 ? 0x2b574a : 0x2f6153, nc);
  }
  // Planters at the foot of the flanks, and railings round the little area.
  for (const s of [-1, 1]) {
    b.box(s * 11.9, 0.35, -11.7, 4.6, 0.7, 1.1, LIME_DARK);
    b.box(s * 11.9, 0.72, -11.7, 4.3, 0.06, 0.8, 0x3a2a1c, nc);
    for (let i = 0; i < 9; i++) put(b, new SphereGeometry(0.34, 9, 7), s * 11.9 - 1.95 + i * 0.49, 0.92, -11.7 + (i % 2 ? 0.06 : -0.06), i % 3 ? 0x3d6b38 : 0x4c7f42, [1, 0.9 + (i % 4) * 0.08, 1]);
  }
}

function roof(b: StaticBuilder, lit: StaticBuilder, addGlass: Glass): void {
  b.slab(-HW, HW, -HD, HD, ROOF, 0.3, 0x77756f, [UP, SKYLIGHT]);
  // Parapet: a low wall and balusters under a stone rail.
  const run = (axis: 'x' | 'z', at: number, len: number, mid = 0) => {
    const bit = (a: number, y: number, sa: number, sy: number, sd: number, col: number) =>
      axis === 'x' ? b.box(mid + a, y, at, sa, sy, sd, col, nc) : b.box(at, y, mid + a, sd, sy, sa, col, nc);
    bit(0, ROOF + 0.15, len, 0.3, 0.36, LIME);
    bit(0, ROOF + 1.02, len, 0.16, 0.4, LIME_LIGHT);
    const n = Math.round(len / 0.36);
    for (let i = 0; i < n; i++) {
      const a = -len / 2 + ((i + 0.5) * len) / n;
      if (i % 12 === 0) bit(a, ROOF + 0.6, 0.5, 0.9, 0.42, LIME);
      else bit(a, ROOF + 0.62, 0.13, 0.66, 0.13, LIME_LIGHT);
    }
    if (axis === 'x') b.collider(mid, ROOF + 0.55, at, len, 1.1, 0.4);
    else b.collider(at, ROOF + 0.55, mid, 0.4, 1.1, len);
  };
  run('x', -(HD - 0.2), HW * 2);
  // (At the back there's a gap where the fire escape comes up.)
  run('x', HD - 0.2, HW + ESCAPE.gap[0], (ESCAPE.gap[0] - HW) / 2);
  run('x', HD - 0.2, HW - ESCAPE.gap[1], (ESCAPE.gap[1] + HW) / 2);
  for (const s of [-1, 1]) {
    run('z', s * (HW - 0.2), HD * 2 - 0.8);
  }
  // The dome: a drum of windows, a copper cap with ribs, a lantern and a spike.
  const dz = -4.6;
  round(b, 0, ROOF, dz, 3.5, 0.5, LIME, 3.4, 28);
  round(b, 0, ROOF + 0.5, dz, 3.05, 2.0, LIME_LIGHT, 3.05, 28);
  round(b, 0, ROOF + 2.4, dz, 3.4, 0.3, LIME, 3.4, 28);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const deg = (-a * 180) / Math.PI;
    lit.box(Math.cos(a) * 3.05, ROOF + 1.5, dz + Math.sin(a) * 3.05, 0.06, 1.3, 0.8, 0xffdf9c, { collide: false, yawDeg: -deg });
    b.box(Math.cos(a + 0.262) * 3.12, ROOF + 1.45, dz + Math.sin(a + 0.262) * 3.12, 0.22, 1.9, 0.3, LIME, { collide: false, yawDeg: -deg + 15 });
    b.box(Math.cos(a) * 3.09, ROOF + 1.5, dz + Math.sin(a) * 3.09, 0.05, 1.3, 0.05, BRONZE, { collide: false, yawDeg: -deg });
  }
  put(b, new SphereGeometry(3.2, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0, ROOF + 2.7, dz, COPPER, [1, 0.92, 1]);
  for (let i = 0; i < 6; i++) put(b, new TorusGeometry(3.21, 0.05, 6, 24, Math.PI), 0, ROOF + 2.7, dz, 0x4a8370, [1, 0.92, 1], (i / 6) * Math.PI);
  round(b, 0, ROOF + 5.55, dz, 0.62, 1.1, LIME_LIGHT, 0.62, 12);
  for (let i = 0; i < 6; i++) lit.box(Math.cos((i * Math.PI) / 3) * 0.6, ROOF + 6.1, dz + Math.sin((i * Math.PI) / 3) * 0.6, 0.06, 0.8, 0.26, 0xffdf9c, { collide: false, yawDeg: i * 60 });
  round(b, 0, ROOF + 6.65, dz, 0.78, 0.7, COPPER, 0.04, 16);
  round(b, 0, ROOF + 7.3, dz, 0.05, 1.5, BRASS, 0.015);
  put(b, new SphereGeometry(0.16, 12, 8), 0, ROOF + 7.5, dz, BRASS);
  b.collider(0, ROOF + 1.4, dz, 5.6, 2.8, 5.6);
  b.collider(0, ROOF + 1.4, dz, 5.6, 2.8, 5.6, { yawDeg: 45 });
  b.collider(0, ROOF + 4, dz, 4, 2.6, 4);
  // The skylight over the banking hall: plate glass in a steel frame.
  const [sx, sz] = [(SKYLIGHT.a0 + SKYLIGHT.a1) / 2, (SKYLIGHT.b0 + SKYLIGHT.b1) / 2];
  const sw = SKYLIGHT.a1 - SKYLIGHT.a0;
  for (const s of [-1, 1]) {
    b.box(sx + s * (sw / 2 + 0.08), ROOF + 0.14, sz, 0.16, 0.34, sw + 0.32, STEEL);
    b.box(sx, ROOF + 0.14, sz + s * (sw / 2 + 0.08), sw, 0.34, 0.16, STEEL);
    addGlass(b.toWorld(sx + (s * sw) / 4, ROOF + 0.2, sz), new Vector3(sw / 2 - 0.05, 0.05, sw), b.rotation);
  }
  b.box(sx, ROOF + 0.24, sz, 0.09, 0.08, sw, STEEL, nc);
  for (const k of [-0.25, 0.25]) b.box(sx, ROOF + 0.25, sz + k * sw, sw, 0.05, 0.05, STEEL, nc);
  // The stair hut, its door on the end the stairs come up at.
  const [hx0, hx1, hz0, hz1] = [4.4, 12.2, 6.2, 9.6];
  b.wall('z', hx0 + 0.1, hz0 + 0.2, hz1 - 0.2, ROOF, ROOF + 2.5, 0.2, LIME_DARK, [TO.roof]);
  b.box(hx1 - 0.1, ROOF + 1.25, (hz0 + hz1) / 2, 0.2, 2.5, hz1 - hz0 - 0.4, LIME_DARK);
  for (const z of [hz0 + 0.1, hz1 - 0.1]) b.box((hx0 + hx1) / 2, ROOF + 1.25, z, hx1 - hx0, 2.5, 0.2, LIME_DARK);
  b.box((hx0 + hx1) / 2, ROOF + 2.58, (hz0 + hz1) / 2, hx1 - hx0 + 0.3, 0.16, hz1 - hz0 + 0.3, 0x5d5b57);
  // Plant: chillers, ducts, vents, an aerial, a satellite dish.
  for (const [x, z] of [[-11.5, 5.5], [-8, 5.5]] as const) {
    b.box(x, ROOF + 0.75, z, 2.4, 1.3, 1.8, 0xb7bbbd);
    round(b, x, ROOF + 1.4, z, 0.65, 0.12, DARK);
    for (let i = 0; i < 8; i++) b.box(x, ROOF + 0.4 + i * 0.11, z - 0.92, 2.1, 0.05, 0.04, 0x83888b, nc);
  }
  b.box(-4.4, ROOF + 0.45, 5.5, 4.8, 0.5, 0.6, 0xa7abad);
  b.box(-2.2, ROOF + 0.45, 7.2, 0.6, 0.5, 2.9, 0xa7abad);
  for (const [x, z] of [[2.2, 4], [3.6, 7.6], [-13, -8], [12.6, -7]] as const) {
    b.cylinder(x, ROOF, z, 0.18, 0.7, 0x8d9294);
    b.cylinder(x, ROOF + 0.7, z, 0.3, 0.1, 0x6f7476, nc);
  }
  round(b, 13, ROOF, 2, 0.05, 4.2, 0xb8bcc0, 0.03);
  for (let i = 0; i < 5; i++) b.box(13, ROOF + 3 + i * 0.25, 2, 1.1 - i * 0.12, 0.03, 0.03, 0xb8bcc0, nc);
}

/** The fire escape up the back wall: its two ends, its two lanes (out from the wall), and the gap it comes through at the top. */
const ESCAPE = { x: [9.95, 13.75], inner: [HD + 0.52, HD + 1.42], outer: [HD + 1.48, HD + 2.38], gap: [13.8, 14.6] } as const;

function fireEscape(b: StaticBuilder): void {
  const [xa, xb] = ESCAPE.x;
  const [i0, i1] = ESCAPE.inner;
  const [o0, o1] = ESCAPE.outer;
  const [y1, y2, y3] = [2.86, 5.58, ROOF + 0.06];
  flight(b, b, xa, 0.14, xb, y1, o0, o1, [o0, o1], FRAME);
  flight(b, b, xb, y1, xa, y2, i0, i1, [i0, i1], FRAME);
  flight(b, b, xa, y2, xb, y3, o0, o1, [o0, o1], FRAME);
  // Landings: grated steel on brackets, railed round.
  const deck = (x0: number, x1: number, z0: number, z1: number, y: number) => {
    b.box((x0 + x1) / 2, y - 0.05, (z0 + z1) / 2, x1 - x0, 0.1, z1 - z0, 0x74787b);
    for (let x = x0 + 0.08; x < x1; x += 0.14) b.box(x, y + 0.004, (z0 + z1) / 2, 0.03, 0.01, z1 - z0, 0x53585c, nc);
  };
  deck(xb, xb + 0.95, i0, o1, y1);
  deck(xa - 0.95, xa, i0, o1, y2);
  deck(xb, xb + 0.95, HD - 0.4, o1, y3);
  for (const y of [y1, y3]) {
    rail(b, b, xb, o1, xb + 0.95, o1, y, FRAME);
    rail(b, b, xb + 0.95, y === y1 ? i0 : HD, xb + 0.95, o1, y, FRAME);
  }
  rail(b, b, xb, HD + 0.02, xb, o0, y3, FRAME);
  rail(b, b, xa - 0.95, o1, xa, o1, y2, FRAME);
  rail(b, b, xa - 0.95, i0, xa - 0.95, o1, y2, FRAME);
  // Posts, and ties back to the wall.
  for (const [x, top] of [[xb + 0.95, y3], [xb, y3], [xa - 0.95, y2], [xa, y2]] as const) {
    b.box(x, top / 2, o1, 0.09, top, 0.09, 0x3a3f44);
    for (const y of [y1, y2]) if (y < top + 0.1) b.box(x, y - 0.12, (HD + o1) / 2, 0.06, 0.08, o1 - HD, 0x3a3f44, nc);
  }
}

function alley(b: StaticBuilder, lit: StaticBuilder, sign: SignFn): void {
  fireEscape(b);
  // Worn tarmac down the length of it, with a gutter and drains.
  b.box(0, 0.05, HD + 3.9, 31, 0.18, 7.6, 0x55575a, { collide: false, jitter: 0.02 });
  b.box(0, 0.145, HD + 3.4, 31, 0.012, 0.35, 0x414346, nc);
  for (const x of [-9, 6]) b.box(x, 0.152, HD + 3.4, 0.5, 0.012, 0.4, 0x15161a, nc);
  for (let i = 0; i < 5; i++) b.box(-4.6 - i * 1.15, 0.15, HD + 5.6, 0.12, 0.012, 2.6, 0xd6b13a, { collide: false, yawDeg: 35 });
  // The loading dock at the back door, steps up one end, rubber buffers.
  b.box(-0.7, F / 2, HD + 0.95, 4.6, F, 1.9, 0x8b8880);
  b.box(-0.7, F - 0.04, HD + 1.88, 4.6, 0.1, 0.06, 0xd6b13a, nc);
  for (let i = 0; i < 4; i++) b.box(1.78 + i * 0.32, (F * (4 - i)) / 10, HD + 0.7, 0.32, (F * (4 - i)) / 5, 1.3, 0x99968d);
  for (const x of [-2.4, -0.7, 1]) b.box(x, 0.5, HD + 1.95, 0.24, 0.5, 0.12, DARK, nc);
  round(b, 1.6, F, HD + 1.7, 0.03, 1, 0xd6b13a);
  round(b, -2.9, F, HD + 1.7, 0.03, 1, 0xd6b13a);
  // Canopy and lamps on the back wall.
  b.box(-1.6, 3.55, HD + 0.8, 3, 0.1, 1.6, 0x4a4e52, { collide: false, pitchDeg: 6 });
  for (const x of [-1.6, 11, -12]) {
    b.box(x, 3.9, HD + 0.2, 0.36, 0.14, 0.4, FRAME, nc);
    lit.box(x, 3.82, HD + 0.24, 0.28, 0.03, 0.28, 0xffe6b0, nc);
  }
  sign('DELIVERIES', 1.5, 0.3, '#22303c', '#e8eef2', -1.6, 4.5, HD + 0.03, 180);
  sign('NO PARKING', 1.0, 0.4, '#c9382c', '#ffffff', 4.4, 2.2, HD + 0.03, 180);
  // Pipes, ducts and meter boxes.
  for (const x of [-14, -4.9, 9.9, 14.2]) {
    round(b, x, 0.1, HD + 0.14, 0.07, 7.4, 0x4c5052);
    for (const y of [1.6, 3.8, 6]) b.box(x, y, HD + 0.1, 0.24, 0.06, 0.2, 0x4c5052, nc);
  }
  b.box(8.4, 1.4, HD + 0.2, 0.7, 0.9, 0.36, 0x8f979a, nc);
  b.box(-10, 5.3, HD + 0.4, 1.6, 1, 0.7, 0xb7bbbd, nc);
  round(b, -10, 5.3, HD + 0.76, 0.36, 0.03, DARK);
  // Big wheeled bins, pallets, crates, cardboard.
  for (const [x, z, c] of [[5.6, 1.1, 0x2f5a3c], [7.9, 1.2, 0x2b4a6b], [-8.2, 1.1, 0x2f5a3c]] as const) {
    b.box(x, 0.85, HD + z, 1.9, 1.2, 1.1, c);
    b.box(x, 1.5, HD + z - 0.05, 1.96, 0.12, 1.2, 0x23282b, { collide: false, pitchDeg: -5 });
    for (const [a, d] of [[-0.8, -0.4], [0.8, -0.4], [-0.8, 0.4], [0.8, 0.4]] as const) b.cylinder(x + a, 0.1, HD + z + d, 0.09, 0.16, DARK, nc);
  }
  for (let i = 0; i < 4; i++) {
    const y = 0.24 + i * 0.15;
    for (let k = 0; k < 6; k++) b.box(-11.9 + k * 0.2, y + 0.05, HD + 1 + (i % 2) * 0.05, 0.15, 0.03, 1.2, 0xa98a5e, nc);
    for (const z of [0.5, 1, 1.5]) b.box(-11.4, y, HD + z + (i % 2) * 0.05, 1.2, 0.09, 0.1, 0x93764f, nc);
  }
  b.collider(-11.4, 0.45, HD + 1, 1.2, 0.8, 1.2);
  b.box(-13.3, 0.45, HD + 0.9, 0.9, 0.7, 0.8, 0xa87f4f, { yawDeg: 12 });
  b.box(-13.2, 1.02, HD + 0.9, 0.6, 0.44, 0.6, 0xb48b58, { yawDeg: -9 });
  b.box(3.9, 0.13, HD + 1.2, 1, 0.06, 0.7, 0xb48b58, { collide: false, yawDeg: 20 });
}

// ---------------------------------------------------------------------------
// Floors, partitions and stairs
// ---------------------------------------------------------------------------
/** Everything solid inside that isn't furniture (the rooms draw their own linings over it). */
function structure(b: StaticBuilder): void {
  const wall = (axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, y1: number, t: number, holes: Hole[] = []) => {
    for (const r of solidRects(a0, a1, y0, y1, holes)) {
      const [a, y, la, ly] = [(r.a0 + r.a1) / 2, (r.b0 + r.b1) / 2, r.a1 - r.a0, r.b1 - r.b0];
      if (axis === 'x') b.collider(a, y, at, la, ly, t);
      else b.collider(at, y, a, t, ly, la);
    }
  };
  const slab = (x0: number, x1: number, z0: number, z1: number, top: number, t: number, holes: Hole[] = []) => {
    for (const r of solidRects(x0, x1, z0, z1, holes)) b.collider((r.a0 + r.a1) / 2, top - t / 2, (r.b0 + r.b1) / 2, r.a1 - r.a0, t, r.b1 - r.b0);
  };
  slab(-HW + T, HW - T, -HD + T, HD - T, F, F - BC, [DOWN]);
  wall('x', 1.65, -14.5, 14.5, F, ROOF - 0.3, 0.3, [TO.tellers, TO.staff, TO.security]);
  wall('x', 4.15, -14.5, 14.5, F, ROOF - 0.3, 0.3, [TO.staffRoom, TO.loading, TO.stairs]);
  wall('z', 6.15, -10, 1.5, F, ROOF - 0.3, 0.3, [TO.manager]);
  wall('x', -3.35, 6.3, 14.5, F, ROOF - 0.3, 0.3);
  wall('z', -4.85, 4.3, 10, F, ROOF - 0.3, 0.3);
  wall('z', 4.75, 4.3, 10, F, ROOF - 0.3, 0.3);
  // Down below: retaining walls against the earth, and between the rooms.
  slab(-13, 12, -6.5, 8.5, B, 0.4);
  for (const [x, w] of [[-12.75, 0.5], [11.75, 0.5]] as const) b.collider(x, (B + BC) / 2, 1, w, BC - B, 15);
  for (const z of [-6.25, 8.25]) b.collider(-0.5, (B + BC) / 2, z, 25, BC - B, 0.5);
  wall('z', -3, -6, 8, B, BC, 0.6, [TO.vault]);
  wall('z', 4.95, -6, 8, B, BC, 0.3, [TO.count, TO.down]);
  wall('x', 4.15, 5.1, 11.5, B, BC, 0.5);
  wall('x', 7.1, 5.1, 11.5, B, BC, 2.2);
  b.collider(11.35, -1.2, 5.2, 0.3, 4.2, 1.6);
}

interface Room {
  x: [number, number];
  z: [number, number];
  y: [number, number];
  floor?: number;
  /** Tiles this big (m) in a second colour, laid chequered. */
  tile?: number;
  floorB?: number;
  wall: number;
  ceiling?: number;
  /** Panelling up to this height, in this colour. */
  dado?: [number, number];
  /** Openings in the wall towards −z, +z, −x, +x. */
  holes?: [Hole[]?, Hole[]?, Hole[]?, Hole[]?];
  floorHoles?: Hole[];
  ceilingHoles?: Hole[];
}

/** The linings of a room: floor, walls with a skirting, ceiling. Nothing here is solid. */
function room(v: StaticBuilder, r: Room): void {
  const [x0, x1] = r.x;
  const [z0, z1] = r.z;
  const [y0, y1] = r.y;
  const t = 0.03;
  if (r.floor !== undefined) {
    if (r.tile) {
      // One colour laid solid; the other let into it, a hair proud, so nothing shimmers.
      v.slab(x0, x1, z0, z1, y0 - 0.012, 0.04, r.floor, r.floorHoles, nc);
      const nx = Math.round((x1 - x0) / r.tile);
      const nz = Math.round((z1 - z0) / r.tile);
      const [w, d] = [(x1 - x0) / nx, (z1 - z0) / nz];
      for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
        const [cx, cz] = [x0 + (i + 0.5) * w, z0 + (k + 0.5) * d];
        if (r.floorHoles?.some((o) => cx + w / 2 > o.a0 && cx - w / 2 < o.a1 && cz + d / 2 > o.b0 && cz - d / 2 < o.b1)) continue;
        v.box(cx, y0 - 0.006, cz, w - 0.02, 0.016, d - 0.02, (i + k) % 2 ? r.floorB! : r.floor, { collide: false, jitter: 0.02 });
      }
    } else v.slab(x0, x1, z0, z1, y0, 0.04, r.floor, r.floorHoles, nc);
  }
  const H = r.holes ?? [];
  const sides: ['x' | 'z', number, number, number, Hole[] | undefined, number][] = [
    ['x', z0 + t / 2, x0, x1, H[0], 1], ['x', z1 - t / 2, x0, x1, H[1], -1],
    ['z', x0 + t / 2, z0, z1, H[2], 1], ['z', x1 - t / 2, z0, z1, H[3], -1],
  ];
  for (const [axis, at, a0, a1, holes, s] of sides) {
    v.wall(axis, at, a0, a1, y0, y1, t, r.wall, holes, nc);
    // The wall's in pieces round its openings: strips behind the joins, so no light shows through the cracks.
    for (const o of holes ?? []) for (const a of [o.a0, o.a1]) for (const [b0, b1] of [[y0, o.b0], [o.b1, y1]] as const) {
      if (b1 - b0 < 0.1) continue;
      if (axis === 'x') v.box(a, (b0 + b1) / 2, at - s * 0.002, 0.05, b1 - b0, t - 0.006, r.wall, nc);
      else v.box(at - s * 0.002, (b0 + b1) / 2, a, t - 0.006, b1 - b0, 0.05, r.wall, nc);
    }
    const foot = (holes ?? []).filter((o) => o.b0 < y0 + 0.2).map((o) => ({ ...o, a0: o.a0 - 0.08, a1: o.a1 + 0.08 }));
    v.wall(axis, at + s * 0.025, a0, a1, y0, y0 + 0.16, 0.03, r.dado ? r.dado[1] : 0xf4f0e6, foot, nc);
    if (r.dado) {
      const [dh, col] = r.dado;
      const near = foot.concat((holes ?? []).filter((o) => o.b0 >= y0 + 0.2 && o.b0 < y0 + dh));
      v.wall(axis, at + s * 0.02, a0, a1, y0, y0 + dh, 0.025, col, near, nc);
      v.wall(axis, at + s * 0.04, a0, a1, y0 + dh, y0 + dh + 0.06, 0.05, col, near.map((o) => ({ ...o, b1: Math.max(o.b1, y0 + dh + 0.06) })), nc);
    }
  }
  if (r.ceiling !== undefined) v.slab(x0, x1, z0, z1, y1 + 0.03, 0.03, r.ceiling, r.ceilingHoles, nc);
}

function rooms(v: StaticBuilder, low: StaticBuilder): void {
  const windowsIn = (x0: number, x1: number) => WINDOWS.filter((o) => o.a0 > x0 && o.a1 < x1);
  room(v, {
    x: [-14.5, 6], z: [-10, 1.5], y: [F, HALL], floor: MARBLE, floorB: 0x8fa399, tile: 1.15, wall: CREAM, ceiling: 0xf6f1e4, dado: [1.05, 0xcfc4ab],
    holes: [[FRONT, ...windowsIn(-15, 6)], [TO.tellers, TO.staff], SIDE_WINDOWS, [TO.manager]], ceilingHoles: [SKYLIGHT],
  });
  room(v, { x: [6.3, 14.5], z: [-10, -3.5], y: [F, HALL], floor: 0x2f4a40, wall: 0xdcd2b8, ceiling: 0xf6f1e4, dado: [1.9, WALNUT], holes: [windowsIn(6, 15), [], [TO.manager], [SIDE_WINDOWS[0]!]] });
  room(v, { x: [6.3, 14.5], z: [-3.2, 1.5], y: [F, C], floor: 0x3a3f46, wall: 0x9aa3ab, ceiling: 0xd6d9db, holes: [[], [TO.security]] });
  room(v, { x: [-14.5, 14.5], z: [1.8, 4], y: [F, 3.9], floor: 0x7d8488, wall: 0xdadcd6, ceiling: 0xeeeeea, dado: [1.1, 0x5d7a70], holes: [[TO.tellers, TO.staff, TO.security], [TO.staffRoom, TO.loading, TO.stairs]] });
  room(v, { x: [-14.5, -5], z: [4.3, 10], y: [F, C], floor: 0xa98a63, wall: 0xe4e2d6, ceiling: 0xf0efea, holes: [[TO.staffRoom]] });
  room(v, { x: [-4.7, 4.6], z: [4.3, 10], y: [F, C], floor: 0x6f7274, wall: 0xc3c5c0, ceiling: 0xd2d3cf, holes: [[TO.loading], [TO.back]] });
  room(v, { x: [4.9, 14.5], z: [4.3, 10], y: [F, HALL], floor: 0x84878a, wall: 0xd3d4ce, ceiling: 0xdedfda, holes: [[TO.stairs]], floorHoles: [DOWN], ceilingHoles: [UP] });
  // The edges of the holes in the floors.
  for (const z of [4.42, 5.98]) low.box(8, 0.7, z, 6.4, 0.4, 0.04, 0xc3c5c0, nc);
  for (const x of [4.82, 11.18]) low.box(x, 0.7, 5.2, 0.04, 0.4, 1.6, 0xc3c5c0, nc);
  for (const z of [6.42, 7.98]) v.box(8.4, 8.05, z, 4.4, 0.36, 0.04, 0xd3d4ce, nc);
  for (const x of [6.22, 10.58]) v.box(x, 8.05, 7.2, 0.04, 0.36, 1.6, 0xd3d4ce, nc);
  for (const s of [-1, 1]) {
    v.box((SKYLIGHT.a0 + SKYLIGHT.a1) / 2 + s * 1.78, 8.03, -5, 0.04, 0.38, 3.6, 0xf6f1e4, nc);
    v.box((SKYLIGHT.a0 + SKYLIGHT.a1) / 2, 8.03, -5 + s * 1.78, 3.6, 0.38, 0.04, 0xf6f1e4, nc);
  }
  const strip = { ceiling: 0xb9bcbb, wall: 0xb5b2a8 };
  room(low, { x: [-2.7, 4.8], z: [-6, 8], y: [B, BC], floor: 0x8b908f, floorB: 0x5c6664, tile: 1, ...strip, dado: [1.2, 0x4a5552], holes: [[], [], [TO.vault], [TO.count, TO.down]] });
  room(low, { x: [5.1, 11.5], z: [-6, 3.9], y: [B, BC], floor: 0x6d7375, ...strip, holes: [[], [], [TO.count]] });
  room(low, { x: [4.8, 11.2], z: [4.4, 6], y: [B, BC], wall: 0xb5b2a8, floor: 0x6d7375, holes: [[], [], [TO.down]] });
  room(low, { x: [-12.5, -3.3], z: [-6, 8], y: [B, BC], floor: 0x9aa0a3, floorB: 0x858c90, tile: 0.92, wall: 0x7d858b, ceiling: 0x8d959b, holes: [[], [], [], [TO.vault]] });
  // The thick jambs of the vault's doorway, and of the archway to the counting room.
  for (const z of [TO.vault.a0, TO.vault.a1]) low.box(-3, B + 1.2, z, 0.66, 2.4, 0.05, STEEL, nc);
  low.box(-3, TO.vault.b1, 1, 0.66, 0.05, 2.45, STEEL, nc);
  low.box(-3, B + 0.004, 1, 0.66, 0.012, 2.4, 0x6f777d, nc);
  for (const z of [TO.count.a0, TO.count.a1]) low.box(4.95, B + DOOR_H / 2, z, 0.4, DOOR_H, 0.08, 0x4a5552, nc);
  low.box(4.95, TO.count.b1, -1, 0.4, 0.08, 1.28, 0x4a5552, nc);
  low.box(4.95, B - 0.02, -1, 0.34, 0.04, 1.2, 0x6d7375, nc);
}

/** A flight along x between z0 and z1, from (xa, ya) up to (xb, yb). */
export function flight(b: StaticBuilder, s: StaticBuilder, xa: number, ya: number, xb: number, yb: number, z0: number, z1: number, open: number[], bar = WALNUT): void {
  const n = Math.round((yb - ya) / 0.19);
  const rise = (yb - ya) / n;
  const dir = Math.sign(xb - xa);
  const run = Math.abs(xb - xa) / n;
  const z = (z0 + z1) / 2;
  const w = z1 - z0;
  for (let i = 0; i < n; i++) {
    const x = xa + dir * run * (i + 0.5);
    const y = ya + rise * (i + 1);
    s.box(x, y - 0.03, z, run + 0.03, 0.06, w, 0x8f9396, { collide: false, jitter: 0.02 });
    s.box(x - (dir * run) / 2, y - rise / 2 - 0.02, z, 0.03, rise, w, 0x6c7073, nc);
    s.box(x - dir * (run / 2 - 0.02), y + 0.003, z, 0.05, 0.012, w - 0.04, 0xd6b13a, nc);
  }
  const len = Math.hypot(xb - xa, yb - ya);
  const a = Math.atan2(yb - ya, Math.abs(xb - xa));
  const deg = (dir * a * 180) / Math.PI;
  const [mx, my] = [(xa + xb) / 2, (ya + yb) / 2];
  // What you walk on is one smooth slope; the steps are drawn over it.
  b.collider(mx + dir * Math.sin(a) * 0.15, my + 0.05 - Math.cos(a) * 0.15, z, len + 0.1, 0.3, w, { rollDeg: deg });
  s.box(mx + dir * Math.sin(a) * 0.12, my - Math.cos(a) * 0.14, z, len, 0.1, w - 0.02, 0x74787b, { collide: false, rollDeg: deg });
  for (const zz of open) {
    s.box(mx, my + 1, zz, len, 0.05, 0.06, bar, { collide: false, rollDeg: deg });
    s.box(mx, my + 0.12, zz, len, 0.04, 0.03, FRAME, { collide: false, rollDeg: deg });
    for (let i = 0; i < n; i++) s.box(xa + dir * run * (i + 0.5), ya + rise * (i + 1) + 0.46, zz, 0.025, 0.96, 0.025, FRAME, nc);
    // (Short of both ends, so it doesn't lean out over the landings.)
    b.collider(mx, my + 0.55, zz, len - 0.75, 0.95, 0.05, { rollDeg: deg, seeThrough: true });
  }
}
/** A banister from (x0, z0) to (x1, z1), standing on `y`. */
export function rail(b: StaticBuilder, s: StaticBuilder, x0: number, z0: number, x1: number, z1: number, y: number, bar = WALNUT): void {
  const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const L = Math.abs(along ? x1 - x0 : z1 - z0);
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  s.box(cx, y + 1.02, cz, along ? L : 0.06, 0.05, along ? 0.06 : L, bar, nc);
  s.box(cx, y + 0.1, cz, along ? L : 0.03, 0.03, along ? 0.03 : L, FRAME, nc);
  const k = Math.max(1, Math.round(L / 0.16));
  for (let i = 0; i <= k; i++) s.box(x0 + ((x1 - x0) * i) / k, y + 0.55, z0 + ((z1 - z0) * i) / k, 0.025, 0.95, 0.025, FRAME, nc);
  b.collider(cx, y + 0.53, cz, along ? L : 0.06, 1.06, along ? 0.06 : L, { seeThrough: true });
}
function stairs(b: StaticBuilder, v: StaticBuilder, low: StaticBuilder): void {
  flight(b, low, 4.9, B, 11.2, F, 4.42, 5.98, []);
  flight(b, v, 6.2, F, 11.8, 4.55, 8.3, 9.96, [8.3]);
  flight(b, v, 11.8, 4.55, 6.2, ROOF, 6.4, 8.0, [6.4, 8.0]);
  // The half landing, and a step across at the top into the hut.
  v.box(13.15, 4.47, 8.2, 2.7, 0.16, 3.56, 0x8f9396, nc);
  b.collider(13.15, 4.45, 8.2, 2.7, 0.2, 3.56);
  rail(b, v, 11.8, 6.42, 14.5, 6.42, 4.55);
  rail(b, v, 4.95, 6.08, 11.2, 6.08, F);
  rail(b, v, 4.95, 4.42, 4.95, 6.08, F);
  rail(b, v, 6.25, 8.06, 10.62, 8.06, ROOF);
}

// ---------------------------------------------------------------------------
// Upstairs, room by room
// ---------------------------------------------------------------------------
/** Where the counter's line is, and its five positions. */

function hall(f: Fit, sign: SignFn, kit: Kit): void {
  const { v } = f;
  // The counter: walnut panels, a marble top, brass rails, a glass screen at each position.
  const x0 = -14.47;
  const x1 = COUNTER_END;
  const mid = (x0 + x1) / 2;
  f.solid(mid, F, COUNTER_Z, x1 - x0, 1.08, 0.62, WALNUT);
  f.slab(mid, F + 1.11, COUNTER_Z, x1 - x0 + 0.06, 0.07, 0.86, MARBLE_GREEN);
  f.box(mid, F + 0.08, COUNTER_Z - 0.33, x1 - x0, 0.16, 0.06, DARK);
  f.box(mid, F + 0.22, COUNTER_Z - 0.4, x1 - x0, 0.04, 0.04, BRASS);
  for (let x = x0 + 0.62; x < x1 - 0.3; x += 1.03) {
    f.box(x, F + 0.62, COUNTER_Z - 0.32, 0.84, 0.66, 0.04, WALNUT_LIGHT);
    f.box(x, F + 0.62, COUNTER_Z - 0.345, 0.66, 0.48, 0.03, WALNUT);
  }
  // The end of it turns back to the wall, with a gate for the staff.
  f.solid(x1 - 0.12, F, (COUNTER_Z + 0.1) / 2 - 0.35, 0.24, 1.08, 1.5, WALNUT);
  f.slab(x1 - 0.12, F + 1.11, -0.9, 0.34, 0.07, 1.6, MARBLE_GREEN);
  const top = F + 1.15;
  for (const x of TELLER_X) {
    for (const s of [-1, 1]) {
      f.box(x + s * 1.05, top + 0.62, COUNTER_Z, 0.08, 1.24, 0.42, WALNUT);
      f.slab(x + s * 1.05, top + 1.28, COUNTER_Z, 0.16, 0.08, 0.5, WALNUT_LIGHT);
    }
    f.box(x, top + 1.24, COUNTER_Z, 2.1, 0.14, 0.12, WALNUT);
    // Brass bars with a gap to pass things through.
    for (let i = -4; i <= 4; i++) f.box(x + i * 0.22, top + 0.72, COUNTER_Z, 0.018, 0.9, 0.018, BRASS);
    f.box(x, top + 0.27, COUNTER_Z, 2.02, 0.025, 0.03, BRASS);
    f.b.collider(x, top + 0.75, COUNTER_Z, 2.05, 0.95, 0.06, { seeThrough: true });
    const n = TELLER_X.indexOf(x) + 1;
    sign(String(n), 0.3, 0.3, '#1f3a32', '#e6c874', x, top + 1.5, COUNTER_Z - 0.09);
    // Their side: a screen, a till, a tray of notes.
    f.screen(x + 0.6, F + 1.14, COUNTER_Z + 0.22, 150);
    f.box(x - 0.55, F + 1.22, COUNTER_Z + 0.2, 0.4, 0.16, 0.36, 0x3a3f45);
    for (let i = 0; i < 3; i++) f.box(x - 0.1 + i * 0.13, F + 1.18, COUNTER_Z + 0.24, 0.1, 0.06, 0.2, NOTE);
    f.round(x, F, COUNTER_Z + 1.35, 0.2, 0.55, DARK, 0.05);
    f.round(x, F + 0.55, COUNTER_Z + 1.35, 0.22, 0.08, LEATHER);
  }
  // Shelves of ledgers and pigeonholes along the wall behind them.
  for (const x of [-12.4, -5.0, -1.8]) {
    f.solid(x, F, 1.22, 2.4, 1.9, 0.44, WALNUT);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) f.box(x - 1.02 + i * 0.29, F + 0.42 + r * 0.6, 0.99, 0.2, 0.34 + ((i * 7 + r) % 3) * 0.05, 0.04, [0x7a2f2a, 0x2f4a6b, 0x3f5f45, 0xb08a4a][(i + r) % 4]!);
  }
  // Marble pillars down the room, on dark feet, with gilt collars.
  for (const [x, z] of [[-11.8, -8.6], [-11.8, -4.0], [-6.4, -8.6], [-6.4, -4.0], [2.6, -8.6], [2.6, -4.0]] as const) {
    f.slab(x, F + 0.16, z, 0.94, 0.32, 0.94, MARBLE_GREEN);
    f.round(x, F + 0.3, z, 0.34, HALL - F - 0.75, 0x9db3a6, 0.3, 22);
    f.round(x, F + 0.34, z, 0.4, 0.12, BRASS);
    f.round(x, HALL - 0.62, z, 0.36, 0.1, BRASS);
    f.box(x, HALL - 0.32, z, 0.86, 0.42, 0.86, LIME_LIGHT);
    f.b.collider(x, F + 3.4, z, 0.66, 6.8, 0.66);
  }
  // Coffered ceiling: beams between the pillars, gilded edges.
  for (const z of [-8.6, -4.0, 0.2]) f.box(-4.25, HALL - 0.16, z, 20.4, 0.3, 0.5, LIME_LIGHT);
  for (const x of [-13.4, -6.4, -1.9, 2.6]) f.box(x, HALL - 0.16, -4.25, 0.5, 0.31, 11.4, LIME_LIGHT);
  for (const [a, c] of [[-9.98, 1], [1.48, -1]] as const) f.box(-4.25, HALL - 0.16, a + c * 0.08, 20.4, 0.24, 0.16, BRASS);
  // Chandeliers: a ring of candle lamps on a brass stem.
  for (const [x, z] of [[-1.9, -6.3], [-1.9, -1.2], [-9.6, -1.2]] as const) {
    f.round(x, HALL - 1.7, z, 0.03, 1.6, BRASS);
    put(v, new TorusGeometry(0.75, 0.04, 8, 28).rotateX(Math.PI / 2), x, HALL - 1.75, z, BRASS);
    put(v, new SphereGeometry(0.15, 12, 8), x, HALL - 1.8, z, BRASS);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const [px, pz] = [x + Math.cos(a) * 0.75, z + Math.sin(a) * 0.75];
      f.box((x + px) / 2, HALL - 1.76, (z + pz) / 2, 0.75, 0.025, 0.025, BRASS, (a * 180) / Math.PI);
      f.lamp(px, HALL - 1.6, pz, 0.08, 0.2, 0.08);
    }
  }
  // Wall lamps.
  for (const z of [-9, -5.4, -1]) {
    f.box(-14.4, F + 2.9, z, 0.12, 0.5, 0.14, BRASS);
    f.lamp(-14.28, F + 3.1, z, 0.16, 0.24, 0.16);
  }
  // A runner from the doors to the counter, and brass posts with a rope for the queue.
  f.box(0, F + 0.012, -6.2, 2.2, 0.024, 7.2, 0x7a2430);
  for (const s of [-1, 1]) f.box(s * 0.98, F + 0.026, -6.2, 0.08, 0.008, 7.2, GOLD);
  for (const z of [-4.1, -5.7]) {
    for (let i = 0; i < 4; i++) {
      const x = -10.4 + i * 1.15;
      f.round(x, F, z, 0.16, 0.04, BRASS);
      f.round(x, F, z, 0.025, 0.95, BRASS);
      put(v, new SphereGeometry(0.05, 10, 8), x, F + 0.98, z, BRASS);
      if (i < 3) put(v, new TorusGeometry(0.62, 0.028, 6, 14, Math.PI * 0.72).rotateZ(Math.PI * 1.14), x + 0.575, F + 1.32, z, 0x8c2434);
    }
  }
  // Writing desks with pens on chains, benches, plants, the enquiries desk.
  for (const [x, z] of [[-3.6, -6.6], [-9, -7.6]] as const) {
    f.solid(x, F, z, 0.24, 1, 0.5, WALNUT);
    f.slab(x, F + 1.05, z, 1.7, 0.07, 0.8, MARBLE_GREEN);
    f.box(x, F + 1.2, z, 1.5, 0.24, 0.04, WALNUT);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) f.box(x - 0.5 + i * 0.5, F + 1.095, z + s * 0.2, 0.16, 0.015, 0.22, PAPER);
    f.b.collider(x, F + 1.05, z, 1.7, 0.2, 0.8);
  }
  for (const [x, z] of [[-14.0, -7.4], [-14.0, -3.8]] as const) {
    f.solid(x, F, z, 0.6, 0.46, 1.9, WALNUT);
    f.slab(x, F + 0.5, z, 0.62, 0.1, 1.86, LEATHER);
  }
  for (const [x, z] of [[-14, -9.5], [5.5, -9.5], [5.5, 1], [-2.9, -9.5]] as const) f.plant(x, F, z);
  f.solid(4.1, F, -2.4, 1.8, 0.76, 0.8, WALNUT);
  f.slab(4.1, F + 0.79, -2.4, 1.9, 0.05, 0.9, WALNUT_LIGHT);
  f.screen(3.7, F + 0.81, -2.3, 180);
  f.box(4.55, F + 0.84, -2.45, 0.24, 0.03, 0.32, PAPER);
  f.chair(4.1, F, -1.5, 0);
  f.chair(3.6, F, -3.5, 180);
  sign('ENQUIRIES', 0.9, 0.2, '#1f3a32', '#e6c874', 4.1, F + 0.55, -2.82);
  // On the walls: the name in gilt over the counter, notices, a portrait, cameras up in the corners.
  sign('VALE & THORNE', 6.4, 0.8, '#1f3a32', '#e6c874', -4.6, 6.1, 1.44);
  sign('TO THE VAULT: STAFF ONLY', 1.3, 0.22, '#7a2430', '#f4e6c8', 4.25, F + 2.5, 1.44);
  sign('SAVE WITH US  5%', 1.3, 0.85, '#2b4d72', '#ffffff', 5.95, F + 2.0, -8.3, 270);
  for (const [x, z] of [[-14.2, 1.2], [5.7, -9.7], [5.7, 1.2]] as const) kit.camera(f, x, 5.2, z);
}

function managersOffice(f: Fit, sign: SignFn, kit: Kit): void {
  f.box(10.4, F + 0.012, -6.8, 4.6, 0.024, 3.6, 0x6d2a32);
  f.box(10.4, F + 0.02, -6.8, 4.2, 0.024, 3.2, 0x8a3a3f);
  // The partners' desk.
  for (const s of [-1, 1]) f.solid(10.6, F, -6.8 + s * 0.72, 0.9, 0.74, 0.5, WALNUT);
  f.slab(10.6, F + 0.77, -6.8, 1.05, 0.07, 2.2, WALNUT_LIGHT);
  f.box(10.6, F + 0.809, -6.8, 0.8, 0.01, 1.8, LEATHER);
  f.b.collider(10.6, F + 0.7, -6.8, 1.05, 0.24, 2.2);
  f.screen(10.8, F + 0.8, -7.4, 90);
  f.box(10.5, F + 0.83, -6.6, 0.32, 0.03, 0.24, PAPER);
  f.round(10.8, F + 0.8, -6.0, 0.08, 0.03, BRASS);
  f.round(10.8, F + 0.8, -6.0, 0.015, 0.34, BRASS);
  f.box(10.8, F + 1.16, -6.0, 0.14, 0.1, 0.34, 0x2f6b4a);
  f.lamp(10.8, F + 1.1, -6.0, 0.1, 0.02, 0.28);
  f.chair(11.7, F, -6.8, 270, 0x5a2a22);
  f.chair(9.1, F, -7.5, 90);
  f.chair(9.1, F, -6.1, 90);
  // Bookcases floor to picture rail, a wall safe standing open a crack, a drinks globe.
  for (const x of [8.4, 12.6]) {
    f.solid(x, F, -3.74, 2.6, 2.6, 0.42, WALNUT);
    for (let r = 0; r < 4; r++) {
      f.box(x, F + 0.28 + r * 0.6, -3.96, 2.4, 0.5, 0.02, 0x3a2416);
      for (let i = 0; i < 13; i++) f.box(x - 1.1 + i * 0.183, F + 0.26 + r * 0.6 + ((i * 5 + r * 3) % 4) * 0.015, -3.99, 0.13, 0.36 + ((i * 5 + r * 3) % 4) * 0.03, 0.08, [0x6b2b28, 0x2d4560, 0x38543f, 0xa6823f, 0x4a3a5c][(i * 3 + r) % 5]!);
    }
  }
  f.solid(10.5, F, -3.78, 1.1, 1.3, 0.5, 0x3f474d);
  f.box(10.5, F + 0.68, -4.06, 0.96, 1.12, 0.06, 0x535c63);
  f.v.rod(10.7, F + 0.72, -4.12, 0.12, 0.04, BRASS, { collide: false, pitchDeg: 90 });
  f.box(10.2, F + 0.72, -4.12, 0.05, 0.3, 0.05, STEEL);
  f.round(7.0, F, -9.3, 0.32, 0.5, WALNUT, 0.1);
  put(f.v, new SphereGeometry(0.4, 18, 12), 7.0, F + 0.88, -9.3, 0x3d6f86);
  put(f.v, new TorusGeometry(0.44, 0.03, 6, 26).rotateX(1.2), 7.0, F + 0.88, -9.3, BRASS);
  f.b.collider(7, F + 0.6, -9.3, 0.8, 1.2, 0.8);
  f.plant(13.9, F, -9.4);
  // Portrait of the founder, in a gilt frame, and the brass plate on the door side.
  f.box(10.5, 4.95, -3.55, 1.5, 1.9, 0.08, GOLD);
  f.box(10.5, 4.95, -3.6, 1.26, 1.66, 0.06, 0x2c2a26);
  put(f.v, new SphereGeometry(0.2, 14, 10), 10.5, 5.25, -3.64, 0xd0a586, [1, 1.2, 0.2]);
  f.box(10.5, 4.65, -3.64, 0.72, 0.7, 0.02, 0x1d2733);
  f.box(10.5, 4.85, -3.655, 0.14, 0.3, 0.02, PAPER);
  put(f.v, new SphereGeometry(0.22, 14, 10), 10.5, 5.36, -3.63, 0xb9b4aa, [1.02, 0.95, 0.15]);
  sign('MANAGER', 0.8, 0.2, '#7a5a20', '#f6e8c0', 5.95, F + 2.45, -5.85, 270);
  f.round(10.4, HALL - 1.6, -6.8, 0.03, 1.6, BRASS);
  f.box(10.4, HALL - 1.6, -6.8, 1.6, 0.06, 0.3, BRASS);
  f.lamp(10.4, HALL - 1.66, -6.8, 1.5, 0.06, 0.24);
  kit.camera(f, 14.2, 5.2, -9.7, 9, -5);
}

function securityRoom(f: Fit, sign: SignFn): void {
  // A wall of screens over a long desk.
  f.solid(10.4, F, -2.6, 5.4, 0.74, 0.8, 0x3a4047);
  f.slab(10.4, F + 0.77, -2.55, 5.5, 0.06, 0.95, 0x565e66);
  f.box(10.4, F + 1.95, -3.08, 5.2, 1.7, 0.12, DARK);
  const views = [0x3b5a4e, 0x40566b, 0x4e5a42, 0x5a5248, 0x3c4e60];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) {
    const [x, y] = [8.36 + i * 1.02, F + 1.55 + r * 0.8];
    f.lamp(x, y, -3.01, 0.94, 0.7, 0.03, views[(i + r * 2) % 5]!);
    // Something in each picture: a floor, a doorway, someone standing.
    f.lamp(x, y - 0.24, -2.985, 0.9, 0.2, 0.012, 0x6f7f78);
    f.lamp(x - 0.26 + ((i * 3 + r) % 4) * 0.14, y, -2.983, 0.14, 0.36, 0.012, 0x20282c);
    f.lamp(x + 0.3, y - 0.13, -2.98, 0.05, 0.2, 0.012, 0xc8d4cc);
    f.lamp(x + 0.38, y + 0.29, -2.98, 0.05, 0.03, 0.012, 0xff4030);
  }
  for (const x of [9.2, 11.4]) {
    f.screen(x, F + 0.8, -2.55, 180);
    f.box(x, F + 0.82, -2.2, 0.44, 0.03, 0.15, 0x20242a);
    f.chair(x, F, -1.55, 0, 0x2a2f36, 0x3a4047);
  }
  // Key cabinet, the alarm panel, lockers, a gun safe.
  f.box(6.42, F + 1.5, -0.9, 0.14, 0.8, 0.7, 0x5b6670);
  for (let i = 0; i < 12; i++) f.box(6.5, F + 1.75 - Math.floor(i / 4) * 0.22, -1.12 + (i % 4) * 0.15, 0.02, 0.12, 0.04, BRASS);
  f.box(6.42, F + 1.5, 0.5, 0.12, 0.7, 0.55, 0xc9ced1);
  f.lamp(6.49, F + 1.68, 0.36, 0.02, 0.08, 0.08, 0x46ff7a);
  f.lamp(6.49, F + 1.68, 0.62, 0.02, 0.08, 0.08, 0x9a2a20);
  f.box(6.5, F + 1.4, 0.5, 0.03, 0.26, 0.3, DARK);
  for (let i = 0; i < 3; i++) {
    f.solid(14.15, F, -1.9 + i * 0.75, 0.6, 1.9, 0.7, 0x47525c);
    f.box(13.83, F + 1, -1.68 + i * 0.75, 0.04, 0.2, 0.04, STEEL);
    for (const y of [1.6, 1.68, 1.76]) f.box(13.84, F + y, -1.9 + i * 0.75, 0.02, 0.03, 0.4, 0x2d353c);
  }
  sign('SECURITY', 0.8, 0.2, '#22303c', '#e8eef2', 9.95, F + 2.5, 1.84, 180);
  for (const x of [8.6, 12.2]) f.lamp(x, C - 0.02, -0.8, 1.2, 0.04, 0.3, 0xf2f7ff);
}

function corridor(f: Fit, sign: SignFn, kit: Kit): void {
  for (const x of [-12, -7, -2, 3, 8, 13]) f.lamp(x, 3.88, 2.9, 1.2, 0.04, 0.26, 0xf4f7fa);
  sign('STAFF ROOM', 0.8, 0.18, '#22303c', '#e8eef2', -9.65, F + 2.5, 3.96);
  sign('LOADING BAY', 0.8, 0.18, '#22303c', '#e8eef2', 0, F + 2.5, 3.96);
  sign('VAULT  /  ROOF', 0.9, 0.18, '#7a2430', '#f4e6c8', 12.95, F + 2.5, 3.96);
  sign('COUNTER', 0.8, 0.18, '#22303c', '#e8eef2', -8.05, F + 2.5, 1.84, 180);
  // Notice board, extinguishers, a water cooler, a trolley of paper.
  f.box(-4.6, F + 1.6, 3.95, 1.8, 1, 0.05, 0x9a7a4c);
  for (let i = 0; i < 9; i++) f.box(-5.3 + (i % 5) * 0.36, F + 1.8 - Math.floor(i / 5) * 0.42, 3.92, 0.24, 0.32, 0.01, [PAPER, 0xf2d98a, 0xbfe0ea][i % 3]!);
  for (const x of [2.3, 11.6]) {
    f.round(x, F + 0.5, 3.86, 0.08, 0.5, 0xc92a22);
    f.box(x, F + 1.05, 3.86, 0.05, 0.12, 0.05, DARK);
  }
  f.solid(-13.9, F, 3.7, 0.4, 1, 0.4, 0xe8ecee);
  f.round(-13.9, F + 1, 3.7, 0.16, 0.42, 0x8fc4dc);
  kit.camera(f, -14.2, 3.5, 2.9, 0, 2.9);
  kit.camera(f, 14.2, 3.5, 2.9, 0, 2.9);
}

function staffRoom(f: Fit, sign: SignFn): void {
  // Kitchen along the back, lockers down one side, a table in the middle, a sofa.
  f.solid(-12, F, 9.65, 4.2, 0.9, 0.62, 0xe6e4da);
  f.slab(-12, F + 0.93, 9.63, 4.3, 0.06, 0.7, 0x5a5f63);
  for (let i = 0; i < 5; i++) f.box(-13.7 + i * 0.85, F + 0.46, 9.32, 0.76, 0.72, 0.03, 0x4f7468);
  f.box(-12.4, F + 0.965, 9.62, 0.6, 0.02, 0.42, STEEL);
  f.round(-12.4, F + 0.96, 9.85, 0.02, 0.3, STEEL);
  f.box(-13.6, F + 1.12, 9.65, 0.5, 0.32, 0.4, 0xdfe2e4);
  f.box(-13.66, F + 1.12, 9.44, 0.32, 0.22, 0.02, DARK);
  f.round(-11.1, F + 0.96, 9.65, 0.1, 0.24, STEEL, 0.07);
  for (let i = 0; i < 4; i++) f.round(-10.7 + i * 0.16, F + 0.96, 9.72, 0.045, 0.1, [0xc9382c, 0x2b4d72, 0xf0f0ea, 0xe2b33c][i]!);
  f.box(-12, F + 1.95, 9.8, 4.1, 0.7, 0.34, 0x4f7468);
  f.solid(-9.3, F, 9.6, 0.72, 1.85, 0.7, 0xeef0f0);
  f.box(-9.3, F + 1.2, 9.24, 0.7, 0.02, 0.02, 0xa0a6a8);
  for (let i = 0; i < 6; i++) {
    f.solid(-5.35, F, 5.1 + i * 0.52, 0.5, 1.9, 0.5, i % 2 ? 0x55707c : 0x4d6772);
    f.box(-5.62, F + 1, 5.26 + i * 0.52, 0.03, 0.16, 0.03, STEEL);
    for (const y of [1.58, 1.66, 1.74]) f.box(-5.61, F + y, 5.1 + i * 0.52, 0.012, 0.025, 0.3, 0x2f424b);
  }
  f.solid(-11.6, F, 6.8, 0.16, 0.72, 0.16, STEEL);
  f.slab(-11.6, F + 0.75, 6.8, 1.9, 0.06, 1, 0xd9d4c6);
  f.b.collider(-11.6, F + 0.6, 6.8, 1.9, 0.36, 1);
  for (const s of [-1, 1]) {
    f.chair(-12.1, F, 6.8 + s * 0.85, s < 0 ? 180 : 0, 0xb5562e, STEEL);
    f.chair(-11.1, F, 6.8 + s * 0.85, s < 0 ? 180 : 0, 0xb5562e, STEEL);
  }
  f.round(-11.9, F + 0.78, 6.7, 0.05, 0.1, 0xf0f0ea);
  f.box(-11.2, F + 0.79, 6.95, 0.3, 0.02, 0.4, PAPER);
  f.b.collider(-7.2, F + 0.21, 9.55, 2.2, 0.42, 0.8);
  f.slab(-7.2, F + 0.16, 9.55, 2.2, 0.3, 0.8, 0x3f4c5c, 0.04);
  for (const s of [-1, 1]) {
    f.slab(-7.2 + s * 0.47, F + 0.38, 9.48, 0.9, 0.16, 0.66, 0x3f4c5c, 0.05);
    f.slab(-7.2 + s * 0.47, F + 0.72, 9.82, 0.9, 0.56, 0.2, 0x3f4c5c, 0.06);
    f.slab(-7.2 + s * 1.02, F + 0.36, 9.55, 0.18, 0.6, 0.82, 0x3f4c5c, 0.05);
  }
  sign('THINK SECURITY', 1.1, 0.6, '#22303c', '#e2b33c', -14.44, F + 1.9, 7, 90);
  for (const [x, z] of [[-11.6, 6.6], [-7.4, 7.6]] as const) f.lamp(x, C - 0.02, z, 1.2, 0.04, 0.3, 0xfff4e0);
}

function loadingBay(f: Fit, sign: SignFn, kit: Kit): void {
  // Cages of coin bags, shelves of boxes, trolleys, a counting bench.
  const cage = (x: number, z: number) => {
    for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) f.box(x + a * 0.42, F + 0.85, z + c * 0.34, 0.04, 1.6, 0.04, STEEL);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) f.box(x, F + 0.35 + i * 0.32, z + s * 0.34, 0.84, 0.02, 0.02, STEEL);
    f.box(x, F + 0.16, z, 0.88, 0.06, 0.72, 0x59616a);
    for (let i = 0; i < 6; i++) put(f.v, new SphereGeometry(0.2, 10, 7), x - 0.2 + (i % 2) * 0.4, F + 0.36 + Math.floor(i / 2) * 0.26, z, [0xcbbd95, 0xb9ab84][i % 2]!, [1, 0.8, 1.2]);
    f.b.collider(x, F + 0.85, z, 0.9, 1.7, 0.74);
  };
  cage(-4.1, 5.1);
  cage(-3.0, 5.1);
  cage(3.9, 5.2);
  for (const y of [0.1, 0.75, 1.4]) {
    f.box(4.25, F + y, 7.8, 0.6, 0.05, 3, STEEL);
    for (let i = 0; i < 5; i++) f.box(4.25, F + y + 0.22, 6.6 + i * 0.58, 0.44, 0.36, 0.46, [0xb48b58, 0xa87f4f, 0xc09a68][(i + Math.round(y * 3)) % 3]!);
  }
  for (const z of [6.3, 9.3]) for (const s of [-1, 1]) f.box(4.25 + s * 0.27, F + 0.95, z, 0.05, 1.9, 0.05, STEEL);
  f.b.collider(4.25, F + 0.95, 7.8, 0.64, 1.9, 3.1);
  f.solid(-4.2, F, 7.9, 0.75, 0.84, 2.2, 0x59616a);
  f.box(-4.2, F + 0.87, 7.9, 0.82, 0.06, 2.3, 0x8d949a);
  for (let i = 0; i < 6; i++) f.box(-4.2, F + 0.95, 7.1 + i * 0.28, 0.34, 0.1 + (i % 3) * 0.05, 0.16, NOTE);
  // Yellow lines on the floor, a clock and a warning.
  for (const s of [-1, 1]) f.box(-1.6 + s * 1.1, F + 0.006, 7.2, 0.08, 0.012, 5.4, 0xd6b13a);
  sign('KEEP DOOR LOCKED', 1.1, 0.26, '#c9382c', '#ffffff', 0.6, F + 1.8, 9.95);
  for (const z of [5.8, 8.6]) f.lamp(0, C - 0.02, z, 1.4, 0.04, 0.26, 0xf2f7ff);
  // The stairwell's lamps, on its walls.
  f.lamp(13, 3.8, 4.36, 0.7, 0.14, 0.08, 0xf2f7ff);
  f.lamp(14.42, 6.9, 8.2, 0.08, 0.14, 0.9, 0xf2f7ff);
  f.lamp(8.4, HALL - 0.02, 9.2, 1.2, 0.04, 0.26, 0xf2f7ff);
  sign('VAULT', 0.7, 0.2, '#7a2430', '#f4e6c8', 14.44, F + 1.9, 5.2, 270);
  sign('ROOF', 0.6, 0.2, '#22303c', '#e8eef2', 14.44, F + 2.3, 7.8, 270);
  kit.camera(f, 4.3, 3.7, 9.7, -1, 7);
}

// ---------------------------------------------------------------------------
// Below ground
// ---------------------------------------------------------------------------
function basement(f: Fit, sign: SignFn, kit: Kit): void {
  // Pipes and trays along the ceiling, bulkhead lamps, a guard's desk facing the stairs.
  for (const z of [-5.4, -4.9]) f.v.rod(1, BC - 0.22, z, 0.09, 7.4, z < -5 ? 0x8d6a3a : 0x7d858b, { collide: false, rollDeg: 90 });
  f.box(4.45, BC - 0.16, 1, 0.3, 0.1, 13.9, 0x6c7378);
  for (const z of [-4, 1, 6]) f.lamp(1, BC - 0.03, z, 1.5, 0.05, 0.3, 0xf2f7ff);
  f.solid(1.9, B, -3.4, 2, 0.76, 0.8, 0x3a4047);
  f.slab(1.9, B + 0.79, -3.4, 2.1, 0.05, 0.9, 0x565e66);
  f.screen(2.3, B + 0.81, -3.4, 0);
  f.box(1.4, B + 0.84, -3.3, 0.3, 0.03, 0.24, PAPER);
  f.chair(1.9, B, -4.3, 180, 0x2a2f36, 0x3a4047);
  // Deposit-box viewing booths against the far wall.
  for (let i = 0; i < 3; i++) {
    const x = -1.9 + i * 1.35;
    f.box(x, B + 0.95, 7.6, 1.15, 0.06, 0.7, WALNUT_LIGHT);
    f.solid(x + 0.66, B, 7.45, 0.06, 1.9, 1.05, WALNUT);
    f.round(x, B, 7.0, 0.2, 0.5, STEEL, 0.06);
    f.round(x, B + 0.5, 7.0, 0.2, 0.07, LEATHER);
    f.lamp(x, B + 1.75, 7.9, 0.4, 0.07, 0.07);
  }
  sign('SAFE DEPOSIT', 1.6, 0.3, '#1f3a32', '#e6c874', -0.6, B + 2.5, 7.94);
  sign('VAULT', 1.6, 0.4, '#1d2024', '#e6c874', -2.64, B + 3.2, 1, 90);
  // The steel surround and the ring round the vault door, bolted to the wall.
  f.v.wall('z', -2.665, -0.85, 2.85, B, B + 2.95, 0.05, 0x8d959b, [TO.vault], nc);
  put(f.v, new TorusGeometry(1.62, 0.16, 10, 40).rotateY(Math.PI / 2), -2.66, B + 1.2, 1, 0xb4bbc1);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const y = B + 1.2 + Math.sin(a) * 1.62;
    if (y > B + 0.05) f.v.rod(-2.5, y, 1 + Math.cos(a) * 1.62, 0.05, 0.08, 0x6f777d, { collide: false, rollDeg: 90 });
  }
  // Steel across the corners of the opening, so the round door closes it right up.
  for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) f.v.box(-2.8, B + 1.2 + a * 1.2, 1 + c * 1.2, 0.2, 0.7, 0.7, STEEL, { collide: false, pitchDeg: 45 });
  // Keypad and card reader beside it.
  f.box(-2.62, B + 1.35, -1.35, 0.1, 0.46, 0.32, 0x2a2f34);
  f.lamp(-2.56, B + 1.48, -1.35, 0.02, 0.1, 0.22, 0x49d17a);
  for (let i = 0; i < 9; i++) f.box(-2.56, B + 1.36 - Math.floor(i / 3) * 0.07, -1.42 + (i % 3) * 0.07, 0.02, 0.045, 0.045, 0xc6ccd0);
  // The counting room: tables of notes, counting machines, a scale, shelves.
  for (const z of [-4.2, -1.4, 1.4]) {
    f.solid(8.3, B, z, 3, 0.78, 1, 0x59616a);
    f.slab(8.3, B + 0.81, z, 3.1, 0.06, 1.1, 0xc9cdcf);
    kit.props.counted.push({
      at: [8.0, B, z - 0.95],
      show: kit.make((v) => {
        for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) for (let y = 0; y < 1 + ((i * 3 + k) % 3); y++) wad(v, 7.15 + i * 0.36, B + 0.88 + y * 0.085, z - 0.25 + k * 0.34, 0.3, 0.15, (i + k + y) % 3 ? NOTE : 0x9bb793);
      }),
    });
    f.box(9.3, B + 0.98, z, 0.4, 0.3, 0.36, 0x33383e);
    f.lamp(9.3, B + 1.06, z - 0.19, 0.24, 0.07, 0.01, 0x7af0a4);
    f.round(8.4, B, z + 0.85, 0.2, 0.55, STEEL, 0.06);
    f.round(8.4, B + 0.55, z + 0.85, 0.2, 0.07, LEATHER);
    f.lamp(8.3, BC - 0.03, z, 1.4, 0.05, 0.26, 0xf2f7ff);
  }
  for (const y of [0.3, 0.95, 1.6]) {
    f.box(11.2, B + y, -1, 0.55, 0.05, 8, STEEL);
    for (let i = 0; i < 13; i++) if ((i + Math.round(y * 4)) % 5) f.box(11.2, B + y + 0.17, -4.6 + i * 0.6, 0.38, 0.28, 0.42, [0x6b7a5c, 0xb48b58, 0x8a97a0][i % 3]!);
  }
  f.b.collider(11.2, B + 1, -1, 0.6, 2, 8.1);
  kit.camera(f, 4.5, 0.1, 7.6, -2, 1);
  kit.camera(f, -2.4, 0.1, -5.7, 4, 5);
}

/** A bundle of notes with a paper band round it, shades of green showing at the edges. */
function wad(g: StaticBuilder, x: number, y: number, z: number, sx: number, sz: number, col: number): void {
  put(g, bevelled(sx, 0.076, sz, 0.007), x, y, z, col);
  g.box(x, y, z, 0.045, 0.08, sz + 0.004, PAPER, nc);
  put(g, plate(sx * 0.62, sz * 0.62).rotateX(-Math.PI / 2), x, y + 0.0385, z, 0x9bb793);
}

/** Things worth taking: gold on pallets, trolleys of notes, walls of deposit boxes. */
function vault(f: Fit, kit: Kit): void {
  const { v } = f;
  const boxes = (axis: 'x' | 'z', at: number, a0: number, a1: number, out: number) => {
    const bit = (a: number, y: number, off: number, sa: number, sy: number, sd: number, col: number) =>
      axis === 'x' ? v.box(a, y, at + out * off, sa, sy, sd, col, { collide: false, jitter: 0.03 }) : v.box(at + out * off, y, a, sd, sy, sa, col, { collide: false, jitter: 0.03 });
    const turn = axis === 'x' ? (out > 0 ? 0 : Math.PI) : (out * Math.PI) / 2;
    const face = (g: BufferGeometry, a: number, y: number, off: number, col: number) => put(v, g.rotateY(turn), axis === 'x' ? a : at + out * off, B + y, axis === 'x' ? at + out * off : a, col);
    const len = a1 - a0;
    bit((a0 + a1) / 2, B + 1.45, 0.2, len, 2.7, 0.4, 0x3a4046);
    f.b.collider(axis === 'x' ? (a0 + a1) / 2 : at + out * 0.2, B + 1.45, axis === 'x' ? at + out * 0.2 : (a0 + a1) / 2, axis === 'x' ? len : 0.44, 2.9, axis === 'x' ? 0.44 : len);
    const n = Math.round(len / 0.44);
    const w = len / n;
    // Small ones above, big ones at the foot.
    const rows: [number, number][] = [[0.36, 0.42], [0.8, 0.38], [1.14, 0.24], [1.4, 0.24], [1.66, 0.24], [1.92, 0.24], [2.18, 0.24], [2.44, 0.24]];
    for (let i = 0; i < n; i++) for (const [y, hh] of rows) {
      const a = a0 + (i + 0.5) * w;
      face(raised(w - 0.02, hh - 0.018, 0.026, 0.014), a, y, 0.4, 0xa9b0b5);
      // Its number, two locks, and on the big ones a handle.
      face(plate(0.085, 0.034), a - w * 0.24, y + hh * 0.22, 0.4275, BRASS);
      face(plate(0.03, 0.045), a + w * 0.22, y, 0.4275, DARK);
      face(plate(0.03, 0.045), a + w * 0.34, y, 0.4275, DARK);
      if (hh > 0.3) bit(a - w * 0.05, B + y - 0.02, 0.445, 0.16, 0.022, 0.03, 0xc2c9ce);
    }
    bit((a0 + a1) / 2, B + 2.86, 0.24, len, 0.1, 0.5, BRASS);
  };
  boxes('x', -5.97, -12.4, -3.6, 1);
  boxes('x', 7.97, -12.4, -3.6, -1);
  boxes('z', -12.47, -5.4, 7.4, 1);
  // The big boxes along the foot of the walls: any of them might be worth forcing.
  const big = (axis: 'x' | 'z', wall: number, a: number, out: number) => {
    const bit = (g: StaticBuilder, da: number, y: number, off: number, sa: number, sy: number, sd: number, col: number) =>
      axis === 'x' ? g.box(a + da, B + y, wall + out * off, sa, sy, sd, col, nc) : g.box(wall + out * off, B + y, a + da, sd, sy, sa, col, nc);
    kit.props.boxes.push({
      at: axis === 'x' ? [a, B, wall + out * 0.95] : [wall + out * 0.95, B, a],
      show: kit.make((g) => {
        for (const s of [-1, 1]) {
          bit(g, s * 0.22, 0.8, 0.44, 0.025, 0.42, 0.02, 0xffc84a);
          bit(g, 0, 0.8 + s * 0.2, 0.44, 0.44, 0.025, 0.02, 0xffc84a);
        }
        bit(g, 0.12, 0.8, 0.445, 0.05, 0.05, 0.03, 0xffe7a0);
      }, 'lit'),
      after: kit.make((g) => {
        bit(g, 0, 0.8, 0.43, 0.4, 0.35, 0.02, 0x0b0d0f); // the hole
        bit(g, 0, 0.66, 0.6, 0.36, 0.03, 0.4, 0x8b9399); // its drawer, pulled out and empty
        bit(g, -0.17, 0.74, 0.6, 0.02, 0.16, 0.4, 0x8b9399);
        bit(g, 0.17, 0.74, 0.6, 0.02, 0.16, 0.4, 0x8b9399);
        bit(g, 0, 0.74, 0.8, 0.36, 0.16, 0.02, 0x8b9399);
        bit(g, 0.1, 0.02, 0.85, 0.24, 0.01, 0.16, PAPER); // papers on the floor
        bit(g, -0.16, 0.02, 0.98, 0.18, 0.012, 0.22, PAPER);
      }, 'ghost'),
    });
  };
  for (const a of [-11, -9.7, -8.6, -5]) {
    big('x', -5.97, a, 1);
    big('x', 7.97, a, -1);
  }
  for (const a of [-3.4, -0.4, 1.0, 2.2, 5.6]) big('z', -12.47, a, 1);
  // Gold: bars stacked crosswise on two pallets.
  const bar = (g: StaticBuilder, x: number, y: number, z: number, along: boolean) => {
    const bar = ingot(0.275, 0.074, 0.112);
    if (!along) bar.rotateY(Math.PI / 2);
    put(g, bar, x, y - 0.037, z, GOLD);
  };
  for (const z of [-1.9, 3.9]) {
    f.box(-9.6, B + 0.08, z, 1.3, 0.14, 1.1, 0x9b7b50);
    const layer = (g: StaticBuilder, y: number) => {
      const along = y % 2 === 0;
      const shrink = y > 3 ? 1 : 0;
      for (let i = 0; i < (along ? 4 : 9) - shrink; i++) for (let k = 0; k < (along ? 8 : 3) - shrink; k++)
        bar(g, -9.6 - 0.45 + (along ? 0.05 + i * 0.29 : i * 0.122) + shrink * 0.1, B + 0.19 + y * 0.08, z - 0.4 + (along ? k * 0.122 : 0.08 + k * 0.29) + shrink * 0.08, along);
    };
    // The top half goes first.
    for (const from of [3, 0]) kit.props.gold.push({ at: [-8.5, B, z + (from ? 0.2 : -0.2)], show: kit.make((g) => [0, 1, 2].forEach((i) => layer(g, from + i))) });
    f.b.collider(-9.6, B + 0.33, z, 1.3, 0.66, 1.1);
  }
  // Notes: shrink-wrapped blocks on steel trolleys.
  for (const [x, z, k] of [[-6, -4.3, 0], [-7.6, -4.3, 1], [-6, 6.2, 2], [-7.8, 6.2, 3]] as const) {
    for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      f.box(x + a * 0.5, B + 0.55, z + c * 0.3, 0.04, 0.9, 0.04, STEEL);
      f.round(x + a * 0.46, B, z + c * 0.26, 0.05, 0.1, DARK);
    }
    for (const y of [0.18, 0.62]) f.box(x, B + y, z, 1.06, 0.04, 0.66, STEEL);
    const show = kit.make((g) => [0.18, 0.62].forEach((y) => {
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) for (let l = 0; l < 2 + ((i + j + k) % 2); l++)
        wad(g, x - 0.4 + i * 0.2, B + y + 0.07 + l * 0.085, z - 0.2 + j * 0.2, 0.17, 0.17, (i * 3 + j + l + k) % 4 ? NOTE : 0x9bb793);
    }));
    kit.props.cash.push({ at: [x, B, z + (z < 0 ? 0.85 : -0.85)], show });
    f.b.collider(x, B + 0.5, z, 1.1, 1, 0.7);
  }
  // A steel table in the middle, with a scale and a tray of stones on it.
  f.solid(-6.6, B, 1, 1.9, 0.86, 0.9, 0x5b636a);
  f.slab(-6.6, B + 0.89, 1, 2, 0.06, 1, 0xb9c0c5);
  f.box(-7.1, B + 0.95, 1, 0.5, 0.06, 0.4, 0x1a1c3a);
  for (let i = 0; i < 12; i++) f.lamp(-7.28 + (i % 4) * 0.12, B + 0.99, 0.88 + Math.floor(i / 4) * 0.12, 0.035, 0.03, 0.035, i % 3 ? 0xe8f6ff : 0xff9ab0);
  f.box(-6.1, B + 0.99, 1, 0.3, 0.14, 0.3, 0x33383e);
  f.round(-6.1, B + 1.06, 1, 0.16, 0.02, STEEL);
  for (const x of [-10.5, -5.5]) for (const z of [-3, 1, 5]) f.lamp(x, BC - 0.03, z, 1.1, 0.05, 0.3, 0xeaf3ff);
  kit.camera(f, -3.7, 0.1, -5.2, -9, 2);
}

/** The drill, clamped to the vault door: a magnetic plate, the motor on its slide, a box of tricks on legs, and the cable between. */
function drill(kit: Kit): void {
  const X = -2.45;
  const y = B + 1.25;
  const YELLOW = 0xe0a21a;
  kit.props.drill = kit.make((g) => {
    g.box(X - 0.12, y, 1, 0.08, 0.62, 0.5, DARK, nc);
    for (const s of [-1, 1]) {
      g.box(X + 0.12, y + s * 0.2, 1, 0.5, 0.05, 0.05, STEEL, nc);
      g.box(X - 0.06, y + s * 0.24, 1 + s * 0.17, 0.08, 0.09, 0.09, 0xb03a2a, nc);
    }
    g.box(X + 0.16, y, 1, 0.42, 0.24, 0.24, YELLOW, nc);
    g.box(X + 0.4, y, 1, 0.1, 0.2, 0.2, DARK, nc);
    for (let i = 0; i < 4; i++) g.box(X + 0.05 + i * 0.075, y + 0.125, 1, 0.03, 0.012, 0.18, DARK, nc);
    g.box(X + 0.16, y - 0.2, 1.1, 0.05, 0.2, 0.05, DARK, nc); // handle
    round(g, X + 0.46, y + 0.02, 1.0, 0.045, 0.16, STEEL);
    // The control box, on the floor to one side.
    g.box(X + 0.45, B + 0.42, 2.05, 0.4, 0.3, 0.5, YELLOW, nc);
    g.box(X + 0.45, B + 0.58, 2.05, 0.42, 0.03, 0.52, DARK, nc);
    for (const a of [-1, 1]) for (const c of [-1, 1]) g.box(X + 0.45 + a * 0.17, B + 0.14, 2.05 + c * 0.2, 0.03, 0.28, 0.03, STEEL, nc);
    // The cable: down off the back of the drill, along the floor and up into the box.
    const run: [number, number, number][] = [
      [X + 0.3, y - 0.1, 1.1], [X + 0.34, y - 0.45, 1.13], [X + 0.4, B + 0.4, 1.18], [X + 0.5, B + 0.12, 1.26],
      [X + 0.66, B + 0.03, 1.4], [X + 0.78, B + 0.03, 1.6], [X + 0.72, B + 0.08, 1.74], [X + 0.6, B + 0.24, 1.82],
    ];
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1]!;
      const c = run[i]!;
      const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
      const n = Math.ceil(Math.hypot(...d) / 0.028);
      for (let k = 0; k < n; k++) g.box(a[0] + (d[0] * k) / n, a[1] + (d[1] * k) / n, a[2] + (d[2] * k) / n, 0.034, 0.034, 0.034, DARK, nc);
    }
  }, 'ghost');
  const lights = (col: number) => kit.make((g) => {
    g.box(X + 0.66, B + 0.46, 2.05, 0.012, 0.09, 0.3, col, nc);
    g.box(X + 0.45, B + 0.61, 2.2, 0.06, 0.05, 0.06, col, nc);
    g.box(X + 0.16, y + 0.14, 1, 0.05, 0.03, 0.05, col, nc);
  }, 'lit');
  kit.props.drillRun = lights(0x5dff7a);
  kit.props.drillJam = lights(0xff3b2e);
}

// ---------------------------------------------------------------------------
// Doors. (The order matters: it's how the room says which door it means.)
// ---------------------------------------------------------------------------
function allDoors(b: StaticBuilder, v: StaticBuilder, low: StaticBuilder, doors: Doors, skin: (m: Mesh, outside: boolean) => void): void {
  const y = (FRONT.b0 + FRONT.b1) / 2;
  const w = 1.5;
  const front = -(HD - T / 2);
  doors.add(b, 'BANK DOORS', [0, y, front], [3, 3.2, 0.16], ([-1, 1] as const).map((s) => ({
    at: [s * w, y, front] as [number, number, number],
    motion: { swing: s * 95 },
    draw: (l: StaticBuilder) => {
      const cx = (s * w) / 2;
      for (const q of [-1, 1]) l.box(cx + (q * (w - 0.16)) / 2, y, front, 0.16, 3.14, 0.09, BRONZE, nc);
      for (const [yy, hh] of [[FRONT.b0 + 0.35, 0.66], [FRONT.b0 + 1.25, 0.14], [FRONT.b1 - 0.12, 0.2]] as const) l.box(cx, yy, front, w - 0.1, hh, 0.08, BRONZE, nc);
      l.box(cx, FRONT.b0 + 0.35, front - 0.05, w - 0.5, 0.4, 0.03, 0x80592f, nc);
      for (const d of [-1, 1]) l.box(s * 0.2, FRONT.b0 + 1.3, front + d * 0.1, 0.05, 0.9, 0.05, BRASS, nc);
    },
    glass: [{ c: [(s * w) / 2, F + 2.14, front] as [number, number, number], s: [w - 0.32, 1.66, 0.03] as [number, number, number] }],
  })), { dress: (m) => skin(m, true) });

  const inner = (s: StaticBuilder, name: string, axis: 'x' | 'z', at: number, o: Hole, col: number, swing: number, kind: 'wood' | 'steel', deep = 0.34) => {
    const a = (o.a0 + o.a1) / 2;
    const dw = o.a1 - o.a0;
    const dy = (o.b0 + o.b1) / 2;
    const dh = o.b1 - o.b0 - 0.03;
    const box = (l: StaticBuilder, da: number, yy: number, off: number, sa: number, sy: number, sd: number, c: number) =>
      axis === 'x' ? l.box(a + da, yy, at + off, sa, sy, sd, c, nc) : l.box(at + off, yy, a + da, sd, sy, sa, c, nc);
    const trim = kind === 'wood' ? WALNUT : 0x4b545b;
    for (const q of [-1, 1]) box(s, (q * (dw + 0.04)) / 2, dy, 0, 0.08, dh + 0.08, deep, trim);
    box(s, 0, o.b1 + 0.02, 0, dw + 0.12, 0.08, deep, trim);
    box(s, 0, o.b0 - 0.02, 0, dw, 0.044, deep, 0x6f7274);
    doors.add(b, name, axis === 'x' ? [a, dy, at] : [at, dy, a], axis === 'x' ? [dw, o.b1 - o.b0, 0.12] : [0.12, o.b1 - o.b0, dw], [{
      at: axis === 'x' ? [o.a0 + 0.03, dy, at] : [at, dy, o.a0 + 0.03],
      motion: { swing },
      draw: (l) => {
        box(l, 0, dy, 0, dw - 0.05, dh, 0.05, col);
        for (const q of [-1, 1]) {
          if (kind === 'wood') for (const [yy, hh] of [[0.55, 0.75], [1.55, 0.95]] as const) {
            box(l, 0, o.b0 + yy, q * 0.03, dw - 0.3, hh, 0.012, WALNUT);
            box(l, 0, o.b0 + yy, q * 0.037, dw - 0.42, hh - 0.12, 0.012, WALNUT_LIGHT);
          } else {
            box(l, 0, o.b0 + 0.18, q * 0.028, dw - 0.12, 0.26, 0.008, STEEL);
            box(l, 0, o.b0 + 1.05, q * 0.028, dw - 0.12, 0.05, 0.008, 0x59636b);
          }
          box(l, dw / 2 - 0.15, o.b0 + 1.02, q * 0.07, 0.14, 0.035, 0.035, kind === 'wood' ? BRASS : STEEL);
        }
      },
    }], { seconds: kind === 'steel' ? 0.7 : 0.55, dress: (m) => skin(m, s === b) });
  };
  inner(v, "MANAGER'S DOOR", 'z', 6.15, TO.manager, 0x6b4529, 95, 'wood');
  inner(v, 'STAFF DOOR', 'x', 1.65, TO.staff, 0x3f5a50, 95, 'steel');
  inner(v, 'COUNTER DOOR', 'x', 1.65, TO.tellers, 0x3f5a50, 95, 'steel');
  inner(v, 'SECURITY DOOR', 'x', 1.65, TO.security, 0x3c454d, 95, 'steel');
  inner(v, 'STAFF ROOM DOOR', 'x', 4.15, TO.staffRoom, 0x6b4529, -95, 'wood');
  inner(v, 'LOADING BAY DOOR', 'x', 4.15, TO.loading, 0x5b6570, -95, 'steel');
  inner(v, 'STAIR DOOR', 'x', 4.15, TO.stairs, 0x5b6570, -95, 'steel');
  inner(b, 'BACK DOOR', 'x', HD - T / 2, TO.back, 0x3a444b, -95, 'steel', 0.56);
  inner(b, 'ROOF DOOR', 'z', 4.5, TO.roof, 0x3a444b, -95, 'steel', 0.24);

  // The vault: a round steel plug half a metre thick, bolts all round it, a wheel in the middle.
  const o = TO.vault;
  const [vy, vz] = [B + 1.2, 1];
  const x = -2.42;
  low.box(-2.55, B + 1.2, o.a1 + 0.42, 0.3, 1.5, 0.3, 0x8b9399, nc);
  doors.add(b, 'VAULT DOOR', [-2.8, vy, vz], [0.5, 2.4, 2.4], [{
    at: [x, vy, o.a1 + 0.42],
    motion: { swing: -105 },
    draw: (l) => {
      // Every step of the plug has its edge turned off, back and front.
      const disc = (xx: number, r: number, t: number, col: number, c = 0.025) => {
        put(l, new CylinderGeometry(r, r, t - c * 2, 56, 1, true).rotateZ(Math.PI / 2), xx, vy, vz, col);
        for (const q of [-1, 1]) {
          put(l, new CylinderGeometry(q < 0 ? r : r - c, q < 0 ? r - c : r, c, 56, 1, true).rotateZ(-Math.PI / 2), xx + q * (t / 2 - c / 2), vy, vz, col);
          put(l, new CylinderGeometry(r - c, r - c, 0.002, 56).rotateZ(Math.PI / 2), xx + q * (t / 2 - 0.001), vy, vz, col);
        }
      };
      disc(x, 1.36, 0.2, 0xa7afb5, 0.035);
      disc(x - 0.16, 1.2, 0.2, 0x8d959b);
      disc(x - 0.32, 1.1, 0.14, 0x747c82);
      disc(x + 0.12, 1.1, 0.06, 0x8d959b, 0.015);
      disc(x + 0.16, 0.42, 0.06, 0xb9c1c7, 0.015);
      for (const r of [0.62, 0.7, 1.02]) put(l, new TorusGeometry(r, 0.008, 5, 48).rotateY(Math.PI / 2), x + 0.152, vy, vz, 0x5d656b);
      // The works on its back: rods out to the bolts, a gear in the middle.
      for (let i = 0; i < 16; i++) {
        const a = ((i + 0.5) / 16) * Math.PI * 2;
        l.box(x - 0.41, vy + Math.sin(a) * 0.68, vz + Math.cos(a) * 0.68, 0.035, 0.66, 0.045, 0xb9c1c7, { collide: false, pitchDeg: 90 - (a * 180) / Math.PI });
        l.box(x - 0.415, vy + Math.sin(a) * 0.86, vz + Math.cos(a) * 0.86, 0.07, 0.09, 0.12, BRASS, { collide: false, pitchDeg: 90 - (a * 180) / Math.PI });
        l.box(x - 0.42, vy + Math.sin(a) * 0.39, vz + Math.cos(a) * 0.39, 0.05, 0.07, 0.08, BRASS, { collide: false, pitchDeg: 90 - (a * 180) / Math.PI });
      }
      disc(x - 0.42, 0.37, 0.07, BRASS, 0.012);
      disc(x - 0.45, 0.14, 0.08, 0xd3d8dc, 0.012);
      put(l, new TorusGeometry(1.23, 0.06, 8, 40).rotateY(Math.PI / 2), x + 0.11, vy, vz, BRASS);
      for (let i = 0; i < 16; i++) {
        const a = ((i + 0.5) / 16) * Math.PI * 2;
        l.rod(x + 0.15, vy + Math.sin(a) * 0.86, vz + Math.cos(a) * 0.86, 0.055, 0.06, 0x5d656b, { collide: false, rollDeg: 90 });
      }
      // A dial above the wheel.
      l.rod(x + 0.2, vy + 0.68, vz, 0.13, 0.08, DARK, { collide: false, rollDeg: 90 });
      l.rod(x + 0.25, vy + 0.68, vz, 0.05, 0.06, 0xe6e9eb, { collide: false, rollDeg: 90 });
      // The hinge arm.
      l.box(x + 0.02, vy, o.a1 + 0.2, 0.22, 0.5, 0.6, 0x9aa2a8, nc);
      put(l, new CylinderGeometry(0.13, 0.13, 1.4, 20), x, vy, o.a1 + 0.42, 0xc2c9ce);
      for (const dy of [-0.62, -0.3, 0.3, 0.62]) put(l, new CylinderGeometry(0.165, 0.165, 0.16, 20), x, vy + dy, o.a1 + 0.42, 0x8d959b);
      for (const dy of [-0.17, 0.17]) for (const dz of [0.02, 0.3]) l.rod(x + 0.15, vy + dy, o.a1 + dz - 0.02, 0.04, 0.05, 0x5d656b, { collide: false, rollDeg: 90 });
    },
    works: {
      at: [x, vy, vz],
      // Five spokes with brass knobs.
      wheel: (l) => {
        put(l, new TorusGeometry(0.34, 0.03, 8, 28).rotateY(Math.PI / 2), x + 0.34, vy, vz, BRASS);
        l.rod(x + 0.27, vy, vz, 0.05, 0.2, BRASS, { collide: false, rollDeg: 90 });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          l.box(x + 0.34, vy + Math.sin(a) * 0.23, vz + Math.cos(a) * 0.23, 0.035, 0.46, 0.035, BRASS, { collide: false, pitchDeg: 90 - (a * 180) / Math.PI });
          put(l, new SphereGeometry(0.05, 10, 8), x + 0.34, vy + Math.sin(a) * 0.47, vz + Math.cos(a) * 0.47, BRASS);
        }
      },
      // The bolts, radiating out from the plug.
      bolts: (l) => {
        for (let i = 0; i < 16; i++) {
          const a = ((i + 0.5) / 16) * Math.PI * 2;
          const g = new CylinderGeometry(0.065, 0.065, 0.24, 12).rotateX(Math.PI / 2 - a).toNonIndexed();
          put(l, g, x - 0.32, vy + Math.sin(a) * 1.08, vz + Math.cos(a) * 1.08, 0xd3d8dc);
        }
      },
    },
  }], { seconds: 5.6, dress: (m) => skin(m, false) });
}

// ---------------------------------------------------------------------------
// Who's in: their places in the bank's frame (`face` in degrees from the avenue)
// ---------------------------------------------------------------------------
export const BANK_TELLERS = [TELLER_X[1]!, TELLER_X[2]!, TELLER_X[4]!].map((x) => ({ x, z: COUNTER_Z + 0.85, face: 0 }));
