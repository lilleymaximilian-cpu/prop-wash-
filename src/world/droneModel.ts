import {
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  Quaternion,
  RepeatWrapping,
  Shape,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BombId, ModelSpec } from '../loadout';

export interface DroneLook {
  model: ModelSpec;
  frame: number;
  accent: number;
  /** Prop colour (translucent polycarbonate). */
  prop: number;
  bomb: BombId;
  /** Spin the props (flying drones); the Hangar shows them still. */
  spin?: boolean;
}

/*
 * A true-X freestyle quad, modelled at real 5-inch sizes (metres) and scaled
 * for the 7- and 10-inch frames:
 *   carbon bottom plate with integrated arms, top plate on aluminium standoffs,
 *   FC/ESC stack, TPU camera cage with a tilted FPV camera, 2306 motors,
 *   tri-blade props, a 6S pack strapped on top with its XT60 lead, rear VTX
 *   antenna and receiver whips, and a release rail for the payload.
 * Static parts are merged into one mesh per material so a drone costs about a
 * dozen draw calls, whoever is flying it.
 */

const BASE_ARM = 0.11; // the 5-inch motor distance every part below is drawn for
const PLATE_LO = -0.014; // underside of the bottom plate
const PLATE_T = 0.005;
const TOP_Y = 0.018; // underside of the top plate
const TOP_T = 0.0025;

let carbonTex: CanvasTexture | null = null;
/** 2×2 twill carbon weave, tinted by the frame colour. */
function carbon(): CanvasTexture {
  if (carbonTex) return carbonTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const warp = (i + j) % 4 < 2;
      const g = x.createLinearGradient(i * 8, j * 8, i * 8 + (warp ? 8 : 0), j * 8 + (warp ? 0 : 8));
      g.addColorStop(0, warp ? '#8c8c8c' : '#5e5e5e');
      g.addColorStop(0.5, warp ? '#d6d6d6' : '#8a8a8a');
      g.addColorStop(1, warp ? '#8c8c8c' : '#5e5e5e');
      x.fillStyle = g;
      x.fillRect(i * 8, j * 8, 8, 8);
    }
  }
  carbonTex = new CanvasTexture(c);
  carbonTex.wrapS = carbonTex.wrapT = RepeatWrapping;
  carbonTex.repeat.set(70, 70);
  carbonTex.colorSpace = SRGBColorSpace;
  return carbonTex;
}

let blurTex: CanvasTexture | null = null;
/** Soft prop disc: faint, banded towards the tips like a real spinning prop. */
function blur(): CanvasTexture {
  if (blurTex) return blurTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.15, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  g.addColorStop(0.86, 'rgba(255,255,255,0.6)');
  g.addColorStop(0.93, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  blurTex = new CanvasTexture(c);
  blurTex.colorSpace = SRGBColorSpace;
  return blurTex;
}

const phong = (color: number, shininess: number, specular: number, extra: Partial<MeshPhongMaterial> = {}) =>
  Object.assign(new MeshPhongMaterial({ color, shininess, specular }), extra);

/** Collects transformed geometry per material, then merges each bucket into one mesh. */
class Parts {
  private readonly buckets = new Map<Material, BufferGeometry[]>();
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();

  add(geo: BufferGeometry, mat: Material, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]): void {
    this.q.setFromEuler(new Euler(rot[0], rot[1], rot[2], 'YXZ'));
    this.m.compose(new Vector3(...pos), this.q, new Vector3(...scale));
    this.addMatrix(geo, mat, this.m);
  }

  addMatrix(geo: BufferGeometry, mat: Material, m: Matrix4): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    g.clearGroups();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((g.getAttribute('position').count) * 2), 2));
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    let list = this.buckets.get(mat);
    if (!list) this.buckets.set(mat, (list = []));
    list.push(g);
  }

  build(into: Group): void {
    for (const [mat, geos] of this.buckets) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      into.add(new Mesh(merged, mat));
      for (const g of geos) g.dispose();
    }
    this.buckets.clear();
  }
}

/** A flat plate from a 2D outline (x right, y forward), lying flat with its underside at y0. */
function plate(shape: Shape, depth: number): BufferGeometry {
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.0004, bevelSize: 0.0004, bevelSegments: 1, curveSegments: 14 });
  g.rotateX(-Math.PI / 2);
  return g;
}

function roundedRect(w: number, l: number, r: number, cx = 0, cy = 0): Shape {
  const s = new Shape();
  const x0 = cx - w / 2;
  const y0 = cy - l / 2;
  s.moveTo(x0 + r, y0);
  s.lineTo(x0 + w - r, y0);
  s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  s.lineTo(x0 + w, y0 + l - r);
  s.quadraticCurveTo(x0 + w, y0 + l, x0 + w - r, y0 + l);
  s.lineTo(x0 + r, y0 + l);
  s.quadraticCurveTo(x0, y0 + l, x0, y0 + l - r);
  s.lineTo(x0, y0 + r);
  s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

function circle(r: number, cx = 0, cy = 0, hole = false): Shape {
  const s = new Shape();
  s.absarc(cx, cy, r, 0, Math.PI * 2, hole);
  return s;
}

/** One arm, root at the origin pointing along +x to the motor pad at `len`. */
function armShape(len: number, w0: number, w1: number): Shape {
  const s = new Shape();
  s.moveTo(0, -w0 / 2);
  s.lineTo(len * 0.55, -w0 * 0.42);
  s.lineTo(len, -w1 / 2);
  s.lineTo(len, w1 / 2);
  s.lineTo(len * 0.55, w0 * 0.42);
  s.lineTo(0, w0 / 2);
  s.closePath();
  // Lightening slot down the arm.
  const h = roundedRect(len * 0.42, w0 * 0.26, w0 * 0.12, len * 0.42, 0);
  s.holes.push(h);
  return s;
}

function motorPad(r: number): Shape {
  const s = circle(r);
  s.holes.push(circle(0.0042, 0, 0, true));
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    s.holes.push(circle(0.0011, Math.cos(a) * 0.0085, Math.sin(a) * 0.0085, true));
  }
  return s;
}

/**
 * One prop blade: swept, tapered and twisted to a real pitch, with a thin
 * cambered section. Spans `r0`..`R` along +x; `hand` = ±1 for CW / CCW props.
 */
function bladeGeometry(r0: number, R: number, hand: number): BufferGeometry {
  const NS = 16;
  const NC = 8;
  const pitch = 0.109; // 4.3" pitch at 5"
  const pos: number[] = [];
  const idx: number[] = [];
  const ring = (t: number) => {
    const r = r0 + (R - r0) * t;
    const sweep = hand * (0.32 * t * t); // tip trails back
    const chord = R * (0.14 + 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.3))) * (1 - 0.78 * Math.pow(t, 6));
    const beta = Math.atan(pitch / (2 * Math.PI * Math.max(r, 0.01)));
    return { r, sweep, chord, beta };
  };
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= NS; i++) {
      const { r, sweep, chord, beta } = ring(i / NS);
      for (let j = 0; j <= NC; j++) {
        const u = j / NC - 0.5; // −0.5 trailing … +0.5 leading
        const camber = 0.05 * chord * (1 - 4 * u * u);
        const th = 0.045 * chord * (1 - 4 * u * u) * (side === 0 ? 1 : -1);
        const along = u * chord + hand * 0.18 * chord; // leading edge slightly forward
        const lift = camber + th;
        // Section in the (tangent, up) plane, pitched by beta.
        const tang = along * Math.cos(beta) - lift * Math.sin(beta);
        const up = along * Math.sin(beta) + lift * Math.cos(beta);
        const a = sweep;
        // Radial direction (cos a, sin a) in XZ; tangent (−sin a, cos a) × hand.
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        pos.push(dx * r - dz * tang * hand, up, dz * r + dx * tang * hand);
      }
    }
  }
  const row = NC + 1;
  const sideSize = (NS + 1) * row;
  for (let side = 0; side < 2; side++) {
    const o = side * sideSize;
    for (let i = 0; i < NS; i++) {
      for (let j = 0; j < NC; j++) {
        const a = o + i * row + j;
        const b = a + row;
        if (side === 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * The quad. Front is −Z. Frame colour tints the carbon, accent colours the
 * printed TPU parts (camera cage, front arm guards, antenna mount).
 */
export function createDroneModel(look: DroneLook): Group {
  const g = new Group();
  const { model } = look;
  const s = model.arm / BASE_ARM;
  const body = new Group();
  body.scale.setScalar(s);
  g.add(body);

  const mat = {
    carbon: phong(look.frame, 40, 0x3a3a3a, { map: carbon() }),
    tpu: phong(look.accent, 8, 0x111111),
    bell: phong(0x2a2d31, 90, 0x9aa0a8),
    alu: phong(0xb9bdc3, 110, 0xffffff),
    dkalu: phong(0x55595f, 80, 0x8a8f96),
    copper: phong(0xb4622a, 60, 0x664422),
    black: phong(0x18191b, 22, 0x2a2a2a),
    pack: phong(0x23262a, 35, 0x3a3a3a),
    label: phong(0xd9dcd6, 20, 0x222222),
    pcb: phong(0x141c19, 50, 0x333333),
    gold: phong(0xcaa23c, 90, 0xffe9a0),
    glass: phong(0x07101f, 140, 0xaab8ff),
    yellow: phong(0xe0b51a, 40, 0x443300),
    red: phong(0xa31d1d, 30, 0x331111),
    white: phong(0xe4e4e0, 20, 0x222222),
    led: new MeshBasicMaterial({ color: 0xff2a2a }),
  };
  const p = new Parts();

  // ---------- Frame: bottom plate with integrated arms, top plate, standoffs
  const d = BASE_ARM * Math.SQRT1_2;
  const centre = roundedRect(0.036, 0.104, 0.007);
  centre.holes.push(roundedRect(0.012, 0.03, 0.005, 0, 0.022));
  centre.holes.push(roundedRect(0.012, 0.03, 0.005, 0, -0.022));
  p.add(plate(centre, PLATE_T), mat.carbon, [0, PLATE_LO, 0]);
  const arm = plate(armShape(BASE_ARM - 0.004, 0.017, 0.0125), PLATE_T);
  const pad = plate(motorPad(0.0135), PLATE_T);
  const corners = [
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  for (const [sx, sz] of corners) {
    const yaw = Math.atan2(-sz, sx);
    p.add(arm, mat.carbon, [0, PLATE_LO, 0], [0, yaw, 0]);
    p.add(pad, mat.carbon, [sx * d, PLATE_LO, sz * d]);
  }
  const top = roundedRect(0.032, 0.094, 0.006);
  top.holes.push(roundedRect(0.016, 0.026, 0.004, 0, -0.018));
  p.add(plate(top, TOP_T), mat.carbon, [0, TOP_Y, 0]);
  const stand = new CylinderGeometry(0.0026, 0.0026, TOP_Y - (PLATE_LO + PLATE_T), 10);
  for (const [x, z] of [[0.0125, -0.038], [-0.0125, -0.038], [0.0125, 0.038], [-0.0125, 0.038], [0.0125, 0], [-0.0125, 0]]) {
    p.add(stand, mat.alu, [x!, (TOP_Y + PLATE_LO + PLATE_T) / 2, z!]);
  }
  // Button-head screws on the top plate.
  const screw = new CylinderGeometry(0.0021, 0.0024, 0.0012, 10);
  for (const [x, z] of [[0.0125, -0.038], [-0.0125, -0.038], [0.0125, 0.038], [-0.0125, 0.038]]) {
    p.add(screw, mat.black, [x!, TOP_Y + TOP_T + 0.0009, z!]);
    p.add(screw, mat.black, [x!, PLATE_LO - 0.0005, z!]);
  }

  // ---------- Stack: ESC and flight controller, capacitor, rear LEDs
  const board = new RoundedBoxGeometry(0.03, 0.0016, 0.03, 1, 0.002);
  for (const y of [-0.0045, 0.0055]) {
    p.add(board, mat.pcb, [0, y, 0.002]);
    for (let i = 0; i < 4; i++) {
      p.add(new CylinderGeometry(0.002, 0.002, 0.0022, 6), mat.black, [(i % 2 ? 1 : -1) * 0.0105, y + 0.0018, 0.002 + (i < 2 ? -1 : 1) * 0.0105]);
    }
  }
  const chip = new RoundedBoxGeometry(0.008, 0.0012, 0.008, 1, 0.0004);
  p.add(chip, mat.black, [0, 0.0069, 0.002]);
  p.add(new RoundedBoxGeometry(0.005, 0.001, 0.005, 1, 0.0003), mat.black, [0.008, -0.0033, -0.004]);
  for (const [x, z] of [[-0.009, -0.008], [-0.009, 0.012], [0.009, 0.012]]) p.add(new RoundedBoxGeometry(0.004, 0.0013, 0.004, 1, 0.0003), mat.black, [x!, -0.0033, z!]);
  const pads = new RoundedBoxGeometry(0.0035, 0.0006, 0.0025, 1, 0.0002);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 3; k++) p.add(pads, mat.gold, [sx * 0.0128, -0.0036, 0.002 + sz * (0.006 + k * 0.0035)]);
  const cap = new CylinderGeometry(0.0052, 0.0052, 0.022, 14);
  p.add(cap, mat.black, [0, -0.0062, 0.06], [Math.PI / 2, 0, 0]);
  p.add(new CylinderGeometry(0.0053, 0.0053, 0.004, 14), mat.alu, [0, -0.0062, 0.0715], [Math.PI / 2, 0, 0]);
  for (const x of [-0.0025, 0.0025]) p.add(new CylinderGeometry(0.0009, 0.0009, 0.026, 6), x < 0 ? mat.black : mat.red, [x, -0.0055, 0.036], [Math.PI / 2, 0, 0]);
  const led = new RoundedBoxGeometry(0.003, 0.0018, 0.002, 1, 0.0005);
  for (let i = 0; i < 6; i++) p.add(led, mat.led, [-0.0125 + i * 0.005, TOP_Y - 0.0016, 0.0475]);

  // ---------- Camera cage and FPV camera (tilted up 25°)
  const side = new Shape();
  side.moveTo(0.031, -0.0105);
  side.lineTo(0.031, 0.0205);
  side.lineTo(0.058, 0.0205);
  side.lineTo(0.069, 0.006);
  side.lineTo(0.064, -0.0105);
  side.closePath();
  side.holes.push(circle(0.0016, 0.0505, 0.0045, true));
  const cage = new ExtrudeGeometry(side, { depth: 0.0028, bevelEnabled: true, bevelThickness: 0.0004, bevelSize: 0.0004, bevelSegments: 1 });
  cage.rotateY(Math.PI / 2); // outline x → −z (front), thickness → +x
  p.add(cage, mat.tpu, [0.0112, 0, 0]);
  p.add(cage, mat.tpu, [-0.0140, 0, 0]);
  const camTilt = 0.44;
  const camPos: [number, number, number] = [0, 0.0045, -0.0505];
  const cam = new Matrix4().compose(new Vector3(...camPos), new Quaternion().setFromEuler(new Euler(camTilt, 0, 0)), new Vector3(1, 1, 1));
  const local = (geo: BufferGeometry, m: Material, at: [number, number, number], rot: [number, number, number] = [0, 0, 0]) => {
    const l = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1));
    p.addMatrix(geo, m, cam.clone().multiply(l));
  };
  local(new RoundedBoxGeometry(0.0195, 0.0195, 0.017, 2, 0.002), mat.black, [0, 0, 0.001]);
  local(new CylinderGeometry(0.0068, 0.0072, 0.0075, 18), mat.black, [0, 0, -0.011], [Math.PI / 2, 0, 0]);
  local(new CylinderGeometry(0.0074, 0.0074, 0.0018, 18), mat.alu, [0, 0, -0.0085], [Math.PI / 2, 0, 0]);
  local(new CircleGeometry(0.0055, 20), mat.glass, [0, 0, -0.0149], [0, Math.PI, 0]);

  // ---------- Battery: 6S pack, two straps, XT60 and balance leads
  const packY = TOP_Y + TOP_T + 0.0018 + 0.015;
  p.add(new RoundedBoxGeometry(0.035, 0.03, 0.074, 3, 0.004), mat.pack, [0, packY, 0.004]);
  p.add(new RoundedBoxGeometry(0.0356, 0.0306, 0.022, 3, 0.004), mat.label, [0, packY, -0.006]);
  p.add(new RoundedBoxGeometry(0.0358, 0.0308, 0.0035, 2, 0.0012), mat.yellow, [0, packY, -0.0185]);
  p.add(new RoundedBoxGeometry(0.028, 0.0016, 0.082, 1, 0.0006), mat.black, [0, TOP_Y + TOP_T + 0.0008, 0.004]); // grip pad
  for (const z of [-0.014, 0.022]) {
    p.add(new RoundedBoxGeometry(0.0375, 0.0012, 0.012, 1, 0.0005), mat.black, [0, packY + 0.0156, z]);
    for (const sx of [-1, 1]) p.add(new RoundedBoxGeometry(0.0012, 0.034, 0.012, 1, 0.0005), mat.black, [sx * 0.0186, packY - 0.001, z]);
    p.add(new RoundedBoxGeometry(0.008, 0.0018, 0.0128, 1, 0.0006), mat.dkalu, [0.008, packY + 0.0165, z]);
  }
  for (const x of [-0.0028, 0.0028]) p.add(new CylinderGeometry(0.0016, 0.0016, 0.026, 8), x < 0 ? mat.black : mat.red, [x, packY - 0.004, 0.051], [1.15, 0, 0]);
  p.add(new RoundedBoxGeometry(0.0165, 0.0085, 0.016, 2, 0.0015), mat.yellow, [0, packY - 0.016, 0.062]);
  p.add(new RoundedBoxGeometry(0.0165, 0.0085, 0.016, 2, 0.0015), mat.yellow, [0, packY - 0.016, 0.0775]);
  p.add(new RoundedBoxGeometry(0.009, 0.004, 0.006, 1, 0.001), mat.white, [0.0215, packY + 0.004, 0.034]);
  for (let i = 0; i < 4; i++) p.add(new CylinderGeometry(0.0005, 0.0005, 0.012, 4), i % 2 ? mat.red : mat.black, [0.0205, packY + 0.003 - i * 0.0012, 0.0435], [Math.PI / 2, 0, 0]);

  // ---------- Antennas: rear VTX lollipop on a TPU mount, receiver whips
  p.add(new RoundedBoxGeometry(0.014, 0.008, 0.012, 2, 0.0015), mat.tpu, [0, TOP_Y + TOP_T + 0.003, 0.051]);
  const ant = new Matrix4().compose(new Vector3(0, TOP_Y + 0.009, 0.053), new Quaternion().setFromEuler(new Euler(0.75, 0, 0)), new Vector3(1, 1, 1));
  const antPart = (geo: BufferGeometry, m: Material, y: number) => p.addMatrix(geo, m, ant.clone().multiply(new Matrix4().makeTranslation(0, y, 0)));
  antPart(new CylinderGeometry(0.0013, 0.0016, 0.036, 8), mat.black, 0.018);
  antPart(new CylinderGeometry(0.0022, 0.0018, 0.006, 10), mat.alu, 0.003);
  const lolli = new Matrix4().compose(new Vector3(0, 0.041, 0), new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0)), new Vector3(1, 1, 0.45));
  p.addMatrix(new CylinderGeometry(0.0085, 0.0085, 0.009, 18), mat.black, ant.clone().multiply(lolli));
  for (const sx of [-1, 1]) {
    const whip = new Matrix4().compose(new Vector3(sx * 0.009, TOP_Y + 0.004, 0.046), new Quaternion().setFromEuler(new Euler(0.9, 0, -sx * 0.7)), new Vector3(1, 1, 1));
    p.addMatrix(new CylinderGeometry(0.0006, 0.0006, 0.03, 5), mat.black, whip.clone().multiply(new Matrix4().makeTranslation(0, 0.015, 0)));
    p.addMatrix(new CylinderGeometry(0.0009, 0.0009, 0.009, 6), mat.white, whip.clone().multiply(new Matrix4().makeTranslation(0, 0.031, 0)));
  }

  // ---------- Motors (2306), wires along the arms, front arm guards
  const motorY = PLATE_LO + PLATE_T;
  const base = new LatheGeometry([new Vector2(0, 0), new Vector2(0.0128, 0), new Vector2(0.0135, 0.0012), new Vector2(0.0128, 0.0034), new Vector2(0, 0.0034)], 24);
  const wind = new CylinderGeometry(0.0118, 0.0118, 0.0026, 24, 1, true);
  const bell = new LatheGeometry(
    [new Vector2(0.0138, 0), new Vector2(0.0141, 0.0006), new Vector2(0.0141, 0.0082), new Vector2(0.0132, 0.0098), new Vector2(0.0085, 0.0103), new Vector2(0.0045, 0.0106), new Vector2(0.0035, 0.0112), new Vector2(0, 0.0112)],
    28,
  );
  const vent = new RoundedBoxGeometry(0.0034, 0.0008, 0.0062, 1, 0.0003);
  const ring = new CylinderGeometry(0.0142, 0.0142, 0.0014, 28, 1, true);
  const wire = new CylinderGeometry(0.0007, 0.0007, 1, 5);
  const guard = plate(roundedRect(0.019, 0.012, 0.004), 0.0035);
  for (const [sx, sz] of corners) {
    const mx = sx * d;
    const mz = sz * d;
    p.add(base, mat.dkalu, [mx, motorY, mz]);
    p.add(wind, mat.copper, [mx, motorY + 0.0045, mz]);
    p.add(bell, mat.bell, [mx, motorY + 0.0058, mz]);
    p.add(ring, mat.dkalu, [mx, motorY + 0.0064, mz]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      p.add(vent, mat.black, [mx + Math.cos(a) * 0.0088, motorY + 0.0058 + 0.0103, mz + Math.sin(a) * 0.0088], [0, -a, 0]);
    }
    // Three phase wires from the motor back towards the stack.
    const len = BASE_ARM - 0.032;
    const yaw = Math.atan2(-sz, sx);
    for (let k = -1; k <= 1; k++) {
      const off = k * 0.0016 * Math.SQRT1_2;
      p.add(wire, mat.black, [mx * 0.57 - sz * off, PLATE_LO + PLATE_T + 0.0008, mz * 0.57 + sx * off], [Math.PI / 2, Math.atan2(sx, sz), 0], [1, len, 1]);
    }
    if (sz < 0) p.add(guard, mat.tpu, [mx * 1.03, PLATE_LO - 0.0035, mz * 1.03], [0, yaw, 0]);
  }

  if (model.massScale > 2) {
    // Landing legs on the heavy lifter.
    const leg = new CylinderGeometry(0.0028, 0.0028, 0.06, 8);
    const skid = new CylinderGeometry(0.0032, 0.0032, 0.1, 8);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) p.add(leg, mat.black, [sx * 0.03, PLATE_LO - 0.03, sz * 0.03], [0, 0, sx * 0.25]);
      p.add(skid, mat.black, [sx * 0.0375, PLATE_LO - 0.06, 0], [Math.PI / 2, 0, 0]);
    }
  }

  // ---------- Release rail under the frame (only with a payload)
  const bomb = bombModel(look.bomb);
  if (bomb) {
    p.add(new RoundedBoxGeometry(0.022, 0.003, 0.07, 1, 0.001), mat.black, [0, PLATE_LO - 0.0018, 0.004]);
    p.add(new RoundedBoxGeometry(0.012, 0.011, 0.023, 2, 0.0015), mat.black, [0, PLATE_LO - 0.008, 0.026]);
    p.add(new RoundedBoxGeometry(0.0128, 0.002, 0.012, 1, 0.0005), mat.alu, [0, PLATE_LO - 0.0138, 0.026]);
    p.add(new CylinderGeometry(0.0014, 0.0014, 0.016, 6), mat.alu, [0, PLATE_LO - 0.0095, 0.005], [Math.PI / 2, 0, 0]);
  }

  p.build(body);

  // ---------- Props: tri-blade, spun when flying
  const R = model.prop / s;
  const propMat = phong(look.prop, 70, 0x666666, { transparent: true, opacity: look.spin ? 0.42 : 0.9, side: DoubleSide });
  const hubMat = phong(look.prop, 50, 0x555555);
  const discMat = new MeshBasicMaterial({ color: look.prop, map: blur(), transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide });
  const disc = new CircleGeometry(R, 40).rotateX(-Math.PI / 2);
  const propSet: Record<string, Mesh[]> = {};
  for (const hand of [1, -1]) {
    const pp = new Parts();
    const blade = bladeGeometry(0.0055, R, hand);
    for (let i = 0; i < 3; i++) pp.add(blade, propMat, [0, 0, 0], [0, (i * Math.PI * 2) / 3, 0]);
    pp.add(new CylinderGeometry(0.0065, 0.0072, 0.0062, 18), hubMat);
    pp.add(new CylinderGeometry(0.0042, 0.0042, 0.0045, 6), mat.alu, [0, 0.005, 0]); // prop nut
    pp.add(new CylinderGeometry(0.0028, 0.0042, 0.0018, 6), mat.alu, [0, 0.0081, 0]);
    const tmp = new Group();
    pp.build(tmp);
    propSet[hand] = tmp.children as Mesh[];
  }
  const propY = motorY + 0.0058 + 0.0112 + 0.003;
  for (const [sx, sz] of corners) {
    const hand = sx * sz > 0 ? 1 : -1; // diagonal pairs spin opposite ways
    const prop = new Group();
    prop.position.set(sx * d, propY, sz * d);
    prop.rotation.y = (sx + sz * 2) * 0.7;
    for (const m of propSet[hand]!) prop.add(new Mesh(m.geometry, m.material));
    body.add(prop);
    if (look.spin) {
      const blurDisc = new Mesh(disc, discMat);
      blurDisc.position.set(sx * d, propY + 0.0005, sz * d);
      blurDisc.renderOrder = 2;
      const rate = hand * 15; // revolutions shown per second (the eye reads faster)
      const start = prop.rotation.y;
      blurDisc.onBeforeRender = () => {
        prop.rotation.y = start + ((performance.now() / 1000) * rate * Math.PI * 2) % (Math.PI * 2);
      };
      body.add(blurDisc);
    }
  }

  if (bomb) {
    bomb.group.position.y = (PLATE_LO - 0.0138) * s - bomb.radius - 0.001;
    bomb.group.position.z = 0.006 * s;
    g.add(bomb.group);
  }
  return g;
}

/**
 * The payload, nose forward (−Z), the way FPV strike drones carry them:
 * a munition with a 3D-printed ring-tail, clamped by two straps to the rail.
 *   frag         grooved fragmentation grenade with an impact fuze
 *   antiArmour   shaped-charge warhead with a long piezo standoff probe
 *   thermobaric  fat rounded canister with marking bands
 */
function bombModel(id: BombId): { group: Group; radius: number } | null {
  if (id === 'none' || id === 'rounds' || id === 'missile' || id === 'rocket' || id === 'pump') return null;
  const g = new Group();
  const p = new Parts();
  const olive = phong(0x4d5536, 28, 0x2a2a22);
  const drab = phong(0x5c6244, 24, 0x2a2a22);
  const grey = phong(0x6f716b, 30, 0x333333);
  const tan = phong(0xa8956a, 10, 0x111111);
  const steel = phong(0x9aa0a6, 110, 0xffffff);
  const brass = phong(0xb59134, 90, 0xffe6a0);
  const black = phong(0x18191b, 20, 0x222222);
  const yellow = phong(0xd6ad1c, 25, 0x332a00);
  const red = phong(0xb0201c, 20, 0x220000);

  // Lathe profiles are drawn along +y; turned so +y points forward (−Z).
  const lathe = (pts: [number, number][], m: Material, segs = 28) => p.add(new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), segs), m, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  const ringTail = (r: number, y0: number, hub: number) => {
    lathe([[r - 0.0022, y0], [r + 0.0008, y0], [r + 0.0008, y0 + 0.021], [r - 0.0022, y0 + 0.021], [r - 0.0022, y0]], tan, 30);
    lathe([[0, y0 - 0.002], [hub, y0 - 0.002], [hub, y0 + 0.03], [hub * 0.8, y0 + 0.034], [0, y0 + 0.034]], tan, 18);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const mid = (hub + r) / 2;
      p.add(new RoundedBoxGeometry(0.0022, r - hub, 0.022, 1, 0.0005), tan, [Math.cos(a) * mid, Math.sin(a) * mid, -(y0 + 0.011)], [0, 0, a - Math.PI / 2]);
    }
  };
  let r: number;
  if (id === 'frag') {
    r = 0.028;
    const pts: [number, number][] = [[0, -0.062], [0.013, -0.062], [0.016, -0.058], [0.026, -0.05], [0.028, -0.044]];
    for (let y = -0.04; y < 0.034; y += 0.008) pts.push([0.0282, y], [0.0266, y + 0.0035], [0.0282, y + 0.0045]);
    pts.push([0.027, 0.04], [0.021, 0.051], [0.0125, 0.0565], [0, 0.0565]);
    lathe(pts, olive, 32);
    lathe([[0, 0.055], [0.0112, 0.055], [0.0112, 0.069], [0.0085, 0.074], [0.0042, 0.0775], [0, 0.078]], steel, 20);
    lathe([[0.0115, 0.0585], [0.0118, 0.0585], [0.0118, 0.0615], [0.0115, 0.0615]], brass, 20);
    p.add(new TorusGeometry(0.0045, 0.0006, 6, 14), red, [0.012, 0, -0.064], [0, Math.PI / 2, 0]);
    p.add(new RoundedBoxGeometry(0.0012, 0.022, 0.006, 1, 0.0004), red, [0.0125, -0.012, -0.064]);
    ringTail(0.03, -0.09, 0.012);
  } else if (id === 'antiArmour') {
    r = 0.032;
    lathe(
      [[0, -0.075], [0.011, -0.075], [0.011, -0.06], [0.02, -0.058], [0.03, -0.048], [0.032, -0.042], [0.032, 0.03], [0.031, 0.036], [0.022, 0.062], [0.012, 0.086], [0.0085, 0.09], [0, 0.09]],
      drab,
      32,
    );
    lathe([[0.0326, -0.006], [0.0326, 0.002], [0.0322, 0.002], [0.0322, -0.006]], black, 32);
    lathe([[0.0326, 0.012], [0.0326, 0.019], [0.0322, 0.019], [0.0322, 0.012]], yellow, 32);
    lathe([[0, 0.088], [0.0046, 0.088], [0.0046, 0.134], [0.0062, 0.136], [0.0062, 0.142], [0.003, 0.146], [0, 0.147]], steel, 16);
    lathe([[0.0048, 0.1], [0.0052, 0.1], [0.0052, 0.104], [0.0048, 0.104]], black, 16);
    ringTail(0.032, -0.102, 0.011);
  } else {
    r = 0.045;
    lathe(
      [[0, -0.1], [0.015, -0.1], [0.018, -0.092], [0.034, -0.08], [0.043, -0.066], [0.045, -0.055], [0.045, 0.04], [0.043, 0.058], [0.036, 0.074], [0.025, 0.087], [0.012, 0.096], [0, 0.098]],
      grey,
      36,
    );
    lathe([[0.0455, -0.03], [0.0455, -0.018], [0.0451, -0.018], [0.0451, -0.03]], yellow, 36);
    lathe([[0.0455, 0.022], [0.0455, 0.03], [0.0451, 0.03], [0.0451, 0.022]], black, 36);
    lathe([[0, 0.094], [0.008, 0.094], [0.008, 0.103], [0.005, 0.107], [0, 0.108]], steel, 16);
    ringTail(0.044, -0.122, 0.015);
  }
  // Clamp straps and the lug that hooks onto the release rail.
  for (const z of [-0.025, 0.025]) {
    p.add(new TorusGeometry(r + 0.0009, 0.0013, 6, 32), black, [0, 0, z]);
    p.add(new RoundedBoxGeometry(0.008, 0.004, 0.006, 1, 0.0008), black, [0, r + 0.002, z]);
  }
  p.add(new RoundedBoxGeometry(0.01, 0.004, 0.014, 1, 0.0008), steel, [0, r + 0.0015, 0.006]);
  p.build(g);
  return { group: g, radius: r };
}
