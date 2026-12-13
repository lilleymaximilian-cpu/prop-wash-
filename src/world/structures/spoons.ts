import { AdditiveBlending, CanvasTexture, DoubleSide, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, Vector3, type Object3D } from 'three';
import type { StaticBuilder } from '../builder';
import { makePint } from '../pint';
import { makeSign } from '../sign';

/*
 * Spoons: an art deco former picture house in the city centre, now a pub.
 * Built in its own frame: the front (the street) faces local −Z, ground at
 * y = 0, 22 m wide (x −11…11) by 20 m deep (z −10…10). Walking in, local −X
 * is on your right.
 *
 * Split level. The ground can't be dug into, so the lower dining hall sits at
 * ground level and the street level (the front 12 m) is raised 1.2 m on a
 * solid plinth, reached by four wide steps up to the doors outside:
 *  - Facade: cream render, stepped parapet, "The FORUM" panel, CI / NE / MA
 *    windows, flower troughs, the SPOONS · FREE HOUSE fascia, three open
 *    double doors.
 *  - Front bar (street level, right): a curved mahogany bar with a granite top,
 *    brass foot rail, brass glass rack overhead, back bar and stools.
 *  - Seating (street level, left): four claret booths on the wall and three
 *    rows of four square tables.
 *  - Stairs: 6 m wide, 8 steps down 1.2 m into the hall, a brass handrail down
 *    the middle, mahogany side walls with step lights; a balustrade along the
 *    edge of the street level with high tables either side, and a lift.
 *  - Hall (back 8 m, 7 m high): mahogany dado, teal ziggurat feature wall with
 *    the SPOONS plaque, teal pillars with gold capitals, a glowing chandelier,
 *    wall lights, ~30 round tables, toilets on the left, kitchen hatch on the right.
 */

export const SPOONS_W = 22;
export const SPOONS_D = 20;
/** Height of the street level above the ground (the hall's floor). */
export const SPOONS_UP = 1.2;

const X0 = -SPOONS_W / 2;
const X1 = SPOONS_W / 2;
const ZF = -SPOONS_D / 2;
const ZB = SPOONS_D / 2;
/** Where the street level ends and the hall begins. */
const ZS = 2;
const L1 = SPOONS_UP;
/** Street-level ceiling, the top of the front block, the hall's ceiling. */
const CEIL1 = L1 + 3.6;
const ROOF1 = 12.0; // the front block stands tall over the street, as in the photos
const HALL_H = 7;
const T = 0.3;
/** Inner faces of the walls. */
const IX0 = X0 + T;
const IX1 = X1 - T;
const IZF = ZF + T / 2;
const IZB = ZB - T / 2;
const nc = { collide: false } as const;

// The palette.
const CREAM = 0xede4cf;
const CREAM_LIGHT = 0xf4eedf;
const MAHOGANY = 0x4a2a1e;
const MAHOGANY_DARK = 0x33190f;
const BRASS = 0xd9b45a;
const CLARET = 0x7a2e2e;
const TEAL_DEEP = 0x3e716b;
const TEAL_LIGHT = 0x8cc3ba;
const TEAL_MID = 0x5e948c;
const GRANITE = 0x26262a;
const TIMBER = 0x8a5a34;
const DOOR = 0x3a2418;
const GLOW = 0xffdca0;

/** The stairs: 8 steps from the street level down to the hall, 6 m wide. */
const STEPS = 8;
const RISE = L1 / STEPS;
const TREAD = 0.36;
const STAIR_W = 6;
const STAIR_END = ZS + STEPS * TREAD;

/** The curved bar: centre and radius of its curve (it opens to the right-hand wall). */
const BAR_C = { x: -7.0, z: -3.2 };
const BAR_R = 3.1;

/** Where the people are posted, in this frame: level 'up' (street level) or 'hall', facing in degrees from local −Z. */
export const SPOONS_FOLK: { x: number; z: number; face: number; level: 'up' | 'hall' | 'street'; act: 'sit' | 'stool' | 'stand' | 'lean' | 'chat' | 'smokeDrink' }[] = [];

/** The hall's round tables (x, z), laid out round the stairs. */
function hallTables(): [number, number][] {
  const out: [number, number][] = [];
  for (const z of [3.1, 4.6, 6.1, 7.6, 9.0]) {
    for (const x of [-6.2, -4.3, -2.4, 2.4, 4.3, 6.2]) {
      if (Math.abs(x) < 3.6 && z < STAIR_END + 1.0) continue; // the stairs and their landing; the middle stays open as an aisle
      out.push([x, z]);
    }
  }
  return out;
}

/** The Glutton's seat: at the back corner table on the left, facing the street, his pints in front of him. */
const GLUTTON_TABLE = { x: 7.3, z: -3.35 };
export const GLUTTON_SEAT = { x: GLUTTON_TABLE.x, z: GLUTTON_TABLE.z + 0.92, face: 0 };

// People: staff, drinkers and diners.
{
  const F = SPOONS_FOLK;
  F.push({ x: -9.2, z: BAR_C.z - 0.6, face: 90, level: 'up', act: 'stand' }); // behind the bar
  for (const deg of [-48, 0, 48]) {
    const a = (deg * Math.PI) / 180;
    // On a stool, facing in towards the bar.
    F.push({ x: BAR_C.x + (BAR_R + 0.75) * Math.cos(a), z: BAR_C.z + (BAR_R + 0.75) * Math.sin(a), face: (Math.atan2(-Math.cos(a), Math.sin(a)) * 180) / Math.PI, level: 'up', act: 'stool' });
  }
  F.push({ x: 9.4, z: -7.85 + 0.78, face: 0, level: 'up', act: 'sit' }); // in a booth
  F.push({ x: 9.4, z: -3.35 - 0.78, face: 180, level: 'up', act: 'sit' });
  F.push({ x: 5.5, z: -5.6 + 0.62, face: 0, level: 'up', act: 'sit' }); // at the tables
  F.push({ x: 3.7, z: -1.1 - 0.62, face: 180, level: 'up', act: 'sit' });
  F.push({ x: 7.2, z: 1.0, face: 180, level: 'up', act: 'lean' }); // at the balustrade, looking over the hall
  F.push({ x: 5.0, z: 0.9, face: 160, level: 'up', act: 'chat' });
  const t = hallTables();
  [2, 7, 11, 16, 20, 24].forEach((i, k) => {
    const [x, z] = t[i % t.length]!;
    F.push({ x: x + (k % 2 ? 0.62 : -0.62), z, face: k % 2 ? -90 : 90, level: 'hall', act: 'sit' });
  });
  F.push({ x: -10.4, z: ZF - 2.6, face: 30, level: 'street', act: 'smokeDrink' }); // smokers out front
  F.push({ x: -9.3, z: ZF - 2.9, face: -60, level: 'street', act: 'smokeDrink' });
}

export function buildSpoons(b: StaticBuilder): Object3D[] {
  const v = b.sibling(61);
  const glow = b.sibling(62);
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const decor: Object3D[] = [];
  /** An inside piece that is also solid. */
  const solid = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, col: number, opts: { yawDeg?: number } = {}) => {
    v.box(cx, cy, cz, sx, sy, sz, col, { ...nc, ...opts });
    b.collider(cx, cy, cz, sx, sy, sz, opts);
  };
  /** A sign facing local −Z (the street, or into the hall from its back wall). */
  const signFacingFront = (text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, neon = false) => {
    const s = makeSign(text, w, h, bg, fg, neon);
    s.position.copy(b.toWorld(x, y, z));
    s.quaternion.copy(b.rotation).multiply(turn);
    decor.push(s);
  };

  facade(b, signFacingFront);
  uplights(b, turn, decor);
  shell(b, v, glow);
  frontBar(b, v, glow, solid);
  seating(v, solid);
  stairs(b, v, glow, solid);
  hall(b, v, glow, solid, signFacingFront, decor);

  // Real-looking pints: the Glutton's on his table, and one in front of each drinker at the bar.
  const pint = (x: number, y: number, z: number) => {
    const p = makePint();
    p.position.copy(b.toWorld(x, y, z));
    p.quaternion.copy(b.rotation);
    p.updateMatrixWorld(true);
    decor.push(p);
  };
  pint(GLUTTON_TABLE.x + 0.1, L1 + 0.395, GLUTTON_TABLE.z + 0.2);
  pint(GLUTTON_TABLE.x - 0.2, L1 + 0.395, GLUTTON_TABLE.z + 0.05); // his next one, lined up
  for (const deg of [-48, 0, 48]) {
    const a = (deg * Math.PI) / 180;
    pint(BAR_C.x + (BAR_R + 0.3) * Math.cos(a) - 0.1 * Math.sin(a), L1 + 1.155, BAR_C.z + (BAR_R + 0.3) * Math.sin(a) + 0.1 * Math.cos(a));
  }

  // Lit like the other pubs: every inside surface glows warmly in its own colour, brightest facing up at the lights.
  const inside = v.build();
  const lit = new MeshLambertMaterial({ vertexColors: true, color: 0x808080, emissive: 0xffe6c8, emissiveIntensity: 0.7 });
  lit.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying float vUpW;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  vUpW = normalize(mat3(modelMatrix) * objectNormal).y;');
    sh.fragmentShader = 'varying float vUpW;\n' + sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb * (0.6 + 0.3 * vUpW);');
  };
  inside.material = lit;
  inside.castShadow = false;
  inside.receiveShadow = false;
  const lamps = glow.build();
  lamps.material = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false });
  lamps.castShadow = false;
  lamps.receiveShadow = false;
  return [inside, lamps, ...decor];
}

type SignFn = (text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, neon?: boolean) => void;
type SolidFn = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, col: number, opts?: { yawDeg?: number }) => void;

/** The three doorways (centres along X): the middle one into the lobby, one each side. */
const DOORS = [-6.4, 0, 6.4];
const DOOR_W = 2.4;
const DOOR_H = 2.75;

// ---------------------------------------------------------------------------
// Facade & entrance
// ---------------------------------------------------------------------------
/** The warm wash the uplights throw up the front; shown at night only. */
const uplightWash = new MeshBasicMaterial({
  map: uplightTexture(), color: 0xffd9a0, transparent: true, opacity: 0.9, depthWrite: false,
  blending: AdditiveBlending, side: DoubleSide, toneMapped: false, fog: false,
});
uplightWash.visible = false;

/** Turn the cinema's uplights on at night and off by day. */
export function setSpoonsNight(on: boolean): void {
  uplightWash.visible = on;
}

/** A soft cone of light: brightest at the lamp at the bottom, spreading and fading as it climbs. */
function uplightTexture(): CanvasTexture {
  const w = 64, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const up = 1 - y / (h - 1); // 0 at the lamp (bottom), 1 at the top
    const spread = 0.18 + 0.82 * Math.sqrt(up);
    const fade = Math.pow(1 - up, 1.6) * (0.35 + 0.65 * Math.min(1, up * 10));
    for (let x = 0; x < w; x++) {
      const across = Math.abs(x / (w - 1) - 0.5) * 2 / spread;
      const a = fade * Math.max(0, 1 - across * across);
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(255 * a);
    }
  }
  g.putImageData(img, 0, 0);
  return new CanvasTexture(c);
}

/** Small brass uplights on the sill under each CINEMA window, washing light up the glass and frame. */
function uplights(b: StaticBuilder, turn: Quaternion, decor: Object3D[]): void {
  const fz = ZF - T / 2;
  const geo = new PlaneGeometry(2.6, 4.8);
  const lens = new MeshBasicMaterial({ color: 0xfff0d0, toneMapped: false });
  const lensGeo = new PlaneGeometry(0.16, 0.05);
  for (const wx of [6.2, 0, -6.2]) {
    b.box(wx, 5.86, fz - 0.24, 4.6, 0.1, 0.36, 0xd8cba8, { collide: false }); // a ledge under the window
    for (const dx of [-1.15, 1.15]) {
      const x = wx + dx;
      b.box(x, 5.97, fz - 0.3, 0.26, 0.12, 0.18, 0x4a3a22, { collide: false }); // the lamp housing
      b.box(x, 6.04, fz - 0.3, 0.22, 0.02, 0.14, 0xb8902e, { collide: false }); // brass rim
      const l = new Mesh(lensGeo, lens);
      l.position.copy(b.toWorld(x, 6.056, fz - 0.3));
      l.quaternion.copy(b.rotation).multiply(turn);
      l.rotateX(-Math.PI / 2);
      decor.push(l);
      const wash = new Mesh(geo, uplightWash);
      wash.position.copy(b.toWorld(x, 6.05 + 2.4, fz - 0.22));
      wash.quaternion.copy(b.rotation).multiply(turn);
      wash.renderOrder = 2;
      decor.push(wash);
    }
  }
  for (const o of decor) o.updateMatrixWorld(true);
}

function facade(b: StaticBuilder, sign: SignFn): void {
  const fz = ZF - T / 2; // the outside face of the front wall
  // Four wide steps up from the pavement to a landing at the doors.
  for (let k = 0; k < 4; k++) {
    const top = L1 - k * 0.3;
    const out = 0.45 + k * 0.45;
    b.box(0, (top - 0.4) / 2, fz - out / 2, 20.4, top + 0.4, out, 0xcfc6b0);
    b.box(0, top - 0.01, fz - out + 0.03, 20.4, 0.03, 0.06, 0xb8a888, nc); // nosing
  }
  // Brass handrails at each end of the steps.
  for (const x of [-10.0, 10.0]) {
    b.box(x, L1 + 0.5, fz - 1.0, 0.06, 0.06, 2.1, BRASS, { collide: false, pitchDeg: 30 });
    b.rod(x, L1 * 0.5 + 0.45, fz - 1.9, 0.04, 0.9, BRASS, nc);
    b.rod(x, L1 + 0.45, fz - 0.25, 0.04, 0.9, BRASS, nc);
  }
  // Cream pilasters between and beside the doors.
  for (const x of [-9.75, -3.2, 3.2, 9.75]) {
    b.box(x, L1 + 1.6, fz - 0.1, 0.9, 3.2, 0.2, CREAM_LIGHT, nc);
    b.box(x, L1 + 3.25, fz - 0.15, 1.05, 0.14, 0.3, CREAM_LIGHT, nc);
  }
  // Poster frames on the outer pilasters.
  for (const x of [-9.75, 9.75]) {
    b.box(x, L1 + 1.5, fz - 0.22, 0.7, 1.0, 0.04, BRASS, nc);
    b.box(x, L1 + 1.5, fz - 0.24, 0.6, 0.9, 0.02, x < 0 ? 0x7a2e2e : 0x3e716b, nc);
  }
  // The doors: dark timber double doors standing open against the reveals, brass push plates, a brass threshold.
  for (const x of DOORS) {
    for (const s of [-1, 1]) {
      b.box(x + s * (DOOR_W / 2 + 0.05), L1 + DOOR_H / 2, fz - 0.06, 0.1, DOOR_H, 0.12, MAHOGANY_DARK, nc); // frame
      b.box(x + s * (DOOR_W / 2 - 0.05), L1 + DOOR_H / 2 - 0.05, ZF + 0.62, 0.07, DOOR_H - 0.1, 1.12, DOOR, nc); // leaf
      b.box(x + s * (DOOR_W / 2 - 0.1), L1 + 1.4, ZF + 0.7, 0.02, 0.4, 0.14, BRASS, nc); // push plate
      b.box(x + s * (DOOR_W / 2 - 0.1), L1 + 2.15, ZF + 0.62, 0.02, 0.5, 0.6, 0x2a3640, nc); // glazed panel
    }
    b.box(x, L1 + DOOR_H + 0.06, fz - 0.06, DOOR_W + 0.2, 0.12, 0.12, MAHOGANY_DARK, nc);
    b.box(x, L1 + 0.015, ZF, DOOR_W, 0.03, T + 0.1, BRASS, nc);
  }
  // The dark brown fascia with SPOONS · FREE HOUSE in gold capitals.
  b.box(0, L1 + 3.75, fz - 0.18, SPOONS_W + 0.1, 0.95, 0.36, MAHOGANY);
  b.box(0, L1 + 4.25, fz - 0.24, SPOONS_W + 0.2, 0.08, 0.48, BRASS, nc);
  sign('SPOONS · FREE HOUSE', 15, 0.66, '#4a2a1e', '#d9b45a', 0, L1 + 3.75, fz - 0.37);
  // A long strip of flower troughs above the fascia.
  b.box(0, L1 + 4.55, fz - 0.4, 20.6, 0.42, 0.55, 0x6a5a3a, nc);
  const flowers = [0xd85a8a, 0xe8c840, 0x5a9a3a, 0xc83a6a, 0xf0d860];
  for (let i = 0; i < 68; i++) {
    const x = -10.1 + i * 0.3;
    b.box(x, L1 + 4.82 + (i % 2) * 0.04, fz - 0.32 - (i % 3) * 0.1, 0.24, 0.16, 0.2, i % 3 ? 0x4a7a2e : 0x3e6a26, nc);
    b.box(x + 0.05, L1 + 4.95, fz - 0.4 - ((i * 7) % 3) * 0.06, 0.11, 0.1, 0.11, flowers[i % flowers.length]!, nc);
  }
  // Three tall upper windows spelling CI / NE / MA, in dark frames.
  const letters = ['CI', 'NE', 'MA'];
  [6.2, 0, -6.2].forEach((x, i) => { // the viewer's left is local +X
    b.box(x, 7.85, fz - 0.08, 4.4, 3.8, 0.16, MAHOGANY_DARK, nc);
    b.box(x, 7.85, fz - 0.12, 4.0, 3.4, 0.08, 0x3a2a20, nc);
    sign(letters[i]!.split('').join('  '), 3.6, 2.7, '#3a2a20', '#efe6d0', x, 7.85, fz - 0.17);
  });
  // The raised panel with The FORUM in gold.
  b.box(0, 10.95, fz - 0.15, 13.5, 1.6, 0.3, 0xe2d4b0, nc);
  b.box(0, 10.95, fz - 0.31, 13.0, 1.4, 0.02, 0xc8b88e, nc);
  sign('The  FORUM', 11.5, 1.25, '#e2d4b0', '#b8902e', 0, 10.95, fz - 0.33);
  // The stepped deco parapet: three tiers rising over the middle, with fins either side.
  const tiers: [number, number][] = [[16.0, 1.1], [10.0, 1.0], [5.0, 0.9]];
  let y = ROOF1;
  for (const [w, h] of tiers) {
    b.box(0, y + h / 2, ZF + 0.5, w, h, 1.0, CREAM);
    b.box(0, y + h + 0.05, ZF + 0.5, w + 0.2, 0.1, 1.1, CREAM_LIGHT, nc);
    y += h;
  }
  b.box(0, ROOF1 + 0.25, ZF + 0.5, SPOONS_W, 0.5, 1.0, CREAM);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) b.box(s * (2.6 + k * 0.5), 8.9, fz - 0.1, 0.12, 4.6 - k * 0.7, 0.2, CREAM_LIGHT, nc); // in the gaps between the windows // deco fins
  }
}

// ---------------------------------------------------------------------------
// The shell: walls, floors, ceilings, roof, linings and lights
// ---------------------------------------------------------------------------
function shell(b: StaticBuilder, v: StaticBuilder, glow: StaticBuilder): void {
  const holes = DOORS.map((x) => ({ a0: x - DOOR_W / 2, a1: x + DOOR_W / 2, b0: L1, b1: L1 + DOOR_H }));
  b.wall('x', ZF, X0, X1, 0, ROOF1, T, CREAM, holes);
  b.wall('x', ZB, X0, X1, 0, HALL_H + 0.4, T, CREAM);
  for (const x of [X0 + T / 2, X1 - T / 2]) {
    b.wall('z', x, ZF, ZS, 0, ROOF1, T, CREAM);
    b.wall('z', x, ZS, ZB, 0, HALL_H + 0.4, T, CREAM);
  }
  // The raised street level: a solid plinth, and the upper block above its ceiling.
  b.box(0, (L1 - 1) / 2, (ZF + ZS) / 2, SPOONS_W - 2 * T, L1 + 1, ZS - ZF - T, 0x9a8a70, nc);
  b.collider(0, (L1 - 1) / 2, (ZF + ZS) / 2 + T / 4, SPOONS_W - 2 * T, L1 + 1, ZS - ZF - T / 2);
  b.box(0, (CEIL1 + ROOF1) / 2, (ZF + ZS) / 2, SPOONS_W, ROOF1 - CEIL1, ZS - ZF, CREAM);
  // The hall's roof, and a low parapet round it.
  b.box(0, HALL_H + 0.2, (ZS + ZB) / 2, SPOONS_W, 0.4, ZB - ZS, 0x8a8a84);
  b.box(0, ROOF1 + 0.05, (ZF + ZS) / 2, SPOONS_W + 0.1, 0.1, ZS - ZF + 0.1, 0x8a8a84, nc);

  // Floors: timber in front of the bar, claret carpet everywhere else at street level; the hall carpeted too.
  v.box(-6.6, L1 + 0.01, -3.6, 8.2, 0.02, 10.4, TIMBER, nc);
  for (let z = ZF + 1; z < ZS; z += 0.5) v.box(-6.6, L1 + 0.022, z, 8.2, 0.004, 0.02, 0x6a4024, nc); // boards
  v.box(4.1, L1 + 0.01, (IZF + ZS) / 2, 13.2, 0.02, ZS - IZF, CLARET, nc);
  for (let x = -1.9; x < IX1; x += 1.2) for (let z = IZF + 0.6; z < ZS; z += 1.2) v.box(x, L1 + 0.022, z, 0.3, 0.004, 0.3, 0xa8743a, { ...nc, yawDeg: 45 }); // deco carpet pattern
  // The hall floor is a solid 10 cm slab, which also keeps the grass from growing up through the carpet.
  b.collider(0, 0.05, (ZS + IZB) / 2, IX1 - IX0, 0.1, IZB - ZS);
  v.box(0, 0.09, (ZS + IZB) / 2, IX1 - IX0, 0.02, IZB - ZS, CLARET, nc);
  for (let x = IX0 + 0.8; x < IX1; x += 1.6) for (let z = ZS + 0.8; z < IZB; z += 1.6) v.box(x, 0.102, z, 0.34, 0.004, 0.34, 0xa8743a, { ...nc, yawDeg: 45 });
  // Ceilings.
  v.box(0, CEIL1 - 0.02, (IZF + ZS) / 2, IX1 - IX0, 0.04, ZS - IZF, 0xf2ead6, nc);
  v.box(0, HALL_H - 0.02, (ZS + IZB) / 2, IX1 - IX0, 0.04, IZB - ZS, 0xf2ead6, nc);
  v.box(0, CEIL1 - 0.25, ZS - 0.1, IX1 - IX0, 0.5, 0.2, CREAM, nc); // the bulkhead over the balustrade
  // Wall linings: mahogany panelling to 1.2 m above each floor, cream above, a brass-capped dado rail.
  const lineZ = (x: number, face: number, z0: number, z1: number, floor: number, top: number) => {
    const lx = x + face * 0.01;
    v.box(lx, floor + 0.6, (z0 + z1) / 2, 0.02, 1.2, z1 - z0, MAHOGANY, nc);
    v.box(lx, (floor + 1.2 + top) / 2, (z0 + z1) / 2, 0.02, top - floor - 1.2, z1 - z0, CREAM, nc);
    v.box(lx + face * 0.02, floor + 1.22, (z0 + z1) / 2, 0.04, 0.05, z1 - z0, BRASS, nc);
  };
  const lineX = (z: number, face: number, x0: number, x1: number, floor: number, top: number) => {
    const lz = z + face * 0.01;
    v.box((x0 + x1) / 2, floor + 0.6, lz, x1 - x0, 1.2, 0.02, MAHOGANY, nc);
    v.box((x0 + x1) / 2, (floor + 1.2 + top) / 2, lz, x1 - x0, top - floor - 1.2, 0.02, CREAM, nc);
    v.box((x0 + x1) / 2, floor + 1.22, lz + face * 0.02, x1 - x0, 0.05, 0.04, BRASS, nc);
  };
  lineZ(IX0, 1, IZF, ZS, L1, CEIL1);
  lineZ(IX1, -1, IZF, ZS, L1, CEIL1);
  lineZ(IX0, 1, ZS, IZB, 0, HALL_H);
  lineZ(IX1, -1, ZS, IZB, 0, HALL_H);
  lineX(IZB, -1, IX0, IX1, 0, HALL_H);
  // The front wall inside, round the doorways.
  for (const [a0, a1] of [[IX0, DOORS[0]! - DOOR_W / 2], [DOORS[0]! + DOOR_W / 2, -DOOR_W / 2], [DOOR_W / 2, DOORS[2]! - DOOR_W / 2], [DOORS[2]! + DOOR_W / 2, IX1]] as const) {
    lineX(IZF, 1, a0, a1, L1, CEIL1);
  }
  // The face of the street level seen from the hall, panelled.
  for (const [a0, a1] of [[IX0, -STAIR_W / 2], [STAIR_W / 2, IX1]] as const) v.box((a0 + a1) / 2, L1 / 2, ZS + 0.01, a1 - a0, L1, 0.02, MAHOGANY, nc);
  // Warm downlights at street level.
  for (let x = -8.5; x <= 8.5; x += 3.4) for (let z = ZF + 2; z < ZS - 0.5; z += 2.6) glow.box(x, CEIL1 - 0.05, z, 0.28, 0.03, 0.28, GLOW, nc);
}

// ---------------------------------------------------------------------------
// Front bar: the lobby, the curved bar, the back bar, stools
// ---------------------------------------------------------------------------
function frontBar(b: StaticBuilder, v: StaticBuilder, glow: StaticBuilder, solid: SolidFn): void {
  // The lobby: a small vestibule behind the middle doors, panelled sides with glazed tops.
  for (const s of [-1, 1]) {
    solid(s * 1.6, L1 + 0.6, IZF + 1.3, 0.12, 1.2, 2.6, MAHOGANY);
    v.box(s * 1.6, L1 + 1.9, IZF + 1.3, 0.06, 1.4, 2.6, 0x2a3640, nc);
    b.collider(s * 1.6, L1 + 1.9, IZF + 1.3, 0.06, 1.4, 2.6);
    v.box(s * 1.6, L1 + 2.65, IZF + 1.3, 0.14, 0.1, 2.6, MAHOGANY, nc);
    solid(s * 1.6, L1 + 1.3, IZF + 2.62, 0.16, 2.6, 0.16, MAHOGANY);
  }
  v.box(0, L1 + 0.025, IZF + 1.3, 3.1, 0.01, 2.5, 0x5a4a3e, nc); // door mat
  v.box(0, L1 + 2.75, IZF + 2.62, 3.36, 0.2, 0.16, MAHOGANY, nc);

  // The curved bar: a run of short segments round the curve, then straight legs back to the right-hand wall.
  const { x: cx, z: cz } = BAR_C;
  const r = BAR_R;
  const N = 14;
  for (let i = 0; i < N; i++) {
    const deg = -90 + (180 * (i + 0.5)) / N;
    const a = (deg * Math.PI) / 180;
    const len = ((Math.PI * r) / N) * 1.06;
    v.pushFrame(cx + r * Math.cos(a), 0, cz + r * Math.sin(a), deg);
    b.pushFrame(cx + r * Math.cos(a), 0, cz + r * Math.sin(a), deg);
    solid(0, L1 + 0.55, 0, 0.6, 1.1, len, MAHOGANY);
    v.box(0.31, L1 + 0.6, 0, 0.02, 0.8, len, MAHOGANY_DARK, nc); // fluted panel
    v.box(0.05, L1 + 1.13, 0, 0.82, 0.05, len, GRANITE, nc); // granite top
    v.box(0.48, L1 + 0.18, 0, 0.05, 0.05, len, BRASS, nc); // foot rail
    v.popFrame();
    b.popFrame();
  }
  for (const s of [-1, 1]) {
    const z = cz + s * r;
    solid((cx + IX0) / 2, L1 + 0.55, z, cx - IX0, 1.1, 0.6, MAHOGANY);
    v.box((cx + IX0) / 2, L1 + 1.13, z + s * 0.05, cx - IX0, 0.05, 0.82, GRANITE, nc);
    v.box((cx + IX0) / 2, L1 + 0.18, z + s * 0.48, cx - IX0, 0.05, 0.05, BRASS, nc);
  }
  // Hand pulls along the front of the counter.
  for (let k = 0; k < 6; k++) {
    const a = ((-55 + k * 22) * Math.PI) / 180;
    const px = cx + (r - 0.12) * Math.cos(a);
    const pz = cz + (r - 0.12) * Math.sin(a);
    v.box(px, L1 + 1.2, pz, 0.08, 0.1, 0.08, BRASS, nc);
    v.box(px, L1 + 1.42, pz, 0.05, 0.36, 0.05, k % 2 ? 0xeee4cc : MAHOGANY_DARK, nc);
  }
  // The brass glass rack overhead: a curved rail hung from the ceiling with glasses beneath.
  for (let i = 0; i < N; i++) {
    const deg = -90 + (180 * (i + 0.5)) / N;
    const a = (deg * Math.PI) / 180;
    v.pushFrame(cx + (r - 0.35) * Math.cos(a), 0, cz + (r - 0.35) * Math.sin(a), deg);
    v.box(0, L1 + 2.55, 0, 0.5, 0.05, ((Math.PI * (r - 0.35)) / N) * 1.06, BRASS, nc);
    for (const dz of [-0.15, 0.15]) v.box(0, L1 + 2.4, dz, 0.07, 0.18, 0.07, 0xd8e4e8, nc);
    v.popFrame();
  }
  for (const deg of [-80, 0, 80]) {
    const a = (deg * Math.PI) / 180;
    v.box(cx + (r - 0.35) * Math.cos(a), (L1 + 2.55 + CEIL1) / 2, cz + (r - 0.35) * Math.sin(a), 0.04, CEIL1 - L1 - 2.55, 0.04, BRASS, nc);
  }
  // Round stools along the counter.
  for (let k = 0; k < 7; k++) {
    const a = ((-72 + k * 24) * Math.PI) / 180;
    const sx = cx + (r + 0.75) * Math.cos(a);
    const sz = cz + (r + 0.75) * Math.sin(a);
    v.rod(sx, L1 + 0.38, sz, 0.04, 0.74, BRASS, nc);
    v.rod(sx, L1 + 0.04, sz, 0.2, 0.06, BRASS, nc);
    v.rod(sx, L1 + 0.78, sz, 0.21, 0.09, CLARET, nc);
    b.collider(sx, L1 + 0.4, sz, 0.36, 0.8, 0.36);
  }
  // The back bar against the right-hand wall: a low cabinet, a mirror, shelves of bottles, and a till.
  const bz = cz;
  solid(IX0 + 0.3, L1 + 0.5, bz, 0.6, 1.0, 2 * r - 0.8, MAHOGANY);
  v.box(IX0 + 0.33, L1 + 1.02, bz, 0.66, 0.05, 2 * r - 0.7, GRANITE, nc);
  v.box(IX0 + 0.03, L1 + 2.0, bz, 0.03, 1.6, 2 * r - 1.4, 0xb8c4c8, nc); // mirror
  for (const y of [1.55, 2.05, 2.55]) {
    v.box(IX0 + 0.18, L1 + y, bz, 0.3, 0.04, 2 * r - 1.2, MAHOGANY_DARK, nc);
    for (let k = 0; k < 14; k++) v.box(IX0 + 0.18, L1 + y + 0.15, bz - r + 0.9 + k * 0.33, 0.07, 0.26, 0.07, [0x2a5a2a, 0x8a5a1a, 0xd8d0b0, 0x5a1a1a, 0x1a3a5a][(k + Math.round(y * 3)) % 5]!, nc);
  }
  for (const s of [-1, 1]) v.box(IX0 + 0.2, L1 + 2.1, bz + s * (r - 0.55), 0.4, 2.1, 0.12, MAHOGANY, nc); // cabinet ends
  v.box(cx - 0.4, L1 + 1.25, cz + r - 0.2, 0.36, 0.2, 0.3, 0x2a2a2a, nc); // till
  v.box(-8.4, L1 + 0.01, cz, 3.3, 0.02, 2 * r - 0.6, 0x5a4030, nc); // behind-the-bar floor
  glow.box(cx + 0.2, CEIL1 - 0.05, cz, 1.6, 0.03, 0.3, GLOW, nc);
}

// ---------------------------------------------------------------------------
// Seating: booths on the left wall and three rows of square tables
// ---------------------------------------------------------------------------
function seating(v: StaticBuilder, solid: SolidFn): void {
  // Four claret booths against the left wall: high-backed benches facing a table.
  const BOOTHS = [-7.85, -5.6, -3.35, -1.1];
  const bx = IX1 - 1.05;
  for (const z of BOOTHS) {
    solid(bx, L1 + 0.37, z, 1.0, 0.06, 0.8, MAHOGANY);
    v.rod(bx, L1 + 0.18, z, 0.06, 0.36, MAHOGANY_DARK, nc);
    for (const s of [-1, 1]) {
      solid(bx + 0.05, L1 + 0.22, z + s * 0.78, 1.9, 0.44, 0.5, CLARET);
      solid(bx + 0.05, L1 + 0.75, z + s * 1.05, 1.9, 1.5, 0.12, CLARET);
      v.box(bx + 0.05, L1 + 1.52, z + s * 1.05, 1.95, 0.06, 0.16, MAHOGANY, { collide: false });
    }
    v.box(IX1 - 0.03, L1 + 2.1, z, 0.03, 0.6, 0.45, BRASS, { collide: false }); // a brass wall light per booth
  }
  // Three rows of four square tables, front to back, with a chair either side.
  for (const x of [3.7, 5.5, 7.3]) {
    for (const z of [-7.85, -5.6, -3.35, -1.1]) {
      solid(x, L1 + 0.37, z, 0.75, 0.05, 0.75, MAHOGANY);
      v.box(x, L1 + 0.18, z, 0.08, 0.36, 0.08, MAHOGANY_DARK, { collide: false });
      for (const s of [-1, 1]) {
        const glutton = s > 0 && x === GLUTTON_TABLE.x && z === GLUTTON_TABLE.z; // his chair pushed back to fit him in
        chair(v, solid, x, L1, z + s * (glutton ? 0.92 : 0.62), s > 0 ? 0 : 180);
      }
    }
  }
}

/** A dark-wood chair at (x, z) on a floor at `floor`, facing `face` degrees (0 = facing local −Z). */
function chair(v: StaticBuilder, solid: SolidFn, x: number, floor: number, z: number, face: number): void {
  // The back rest sits behind whoever is sat facing `face`.
  const bz = face === 180 ? -0.2 : face === 0 ? 0.2 : 0;
  const bx = face === 90 ? -0.2 : face === -90 ? 0.2 : 0;
  const nc = { collide: false };
  // Seat frame (solid), a claret cushion, and four legs down to the floor.
  solid(x, floor + 0.42, z, 0.42, 0.06, 0.42, MAHOGANY_DARK);
  v.box(x, floor + 0.47, z, 0.44, 0.04, 0.44, CLARET, nc);
  for (const lx of [-0.18, 0.18]) for (const lz of [-0.18, 0.18]) v.box(x + lx, floor + 0.195, z + lz, 0.045, 0.39, 0.045, MAHOGANY_DARK, nc);
  // Stretchers between the legs, low down.
  v.box(x, floor + 0.12, z - 0.18, 0.36, 0.025, 0.025, MAHOGANY_DARK, nc);
  v.box(x, floor + 0.12, z + 0.18, 0.36, 0.025, 0.025, MAHOGANY_DARK, nc);
  // The back: two posts carrying on up from the back legs, a padded claret panel and a top rail.
  const side = bx !== 0;
  for (const t of [-0.18, 0.18]) v.box(x + (side ? bx * 0.9 : t), floor + 0.72, z + (side ? t : bz * 0.9), 0.045, 0.5, 0.045, MAHOGANY_DARK, nc);
  v.box(x + bx * 0.9, floor + 0.7, z + bz * 0.9, side ? 0.03 : 0.32, 0.3, side ? 0.32 : 0.03, CLARET, nc);
  v.box(x + bx * 0.9, floor + 0.95, z + bz * 0.9, side ? 0.05 : 0.42, 0.05, side ? 0.42 : 0.05, MAHOGANY_DARK, nc);
}

// ---------------------------------------------------------------------------
// Stairs: the wide staircase down to the hall, balustrade, high tables, lift
// ---------------------------------------------------------------------------
function stairs(b: StaticBuilder, v: StaticBuilder, glow: StaticBuilder, solid: SolidFn): void {
  // Eight carpeted steps, each a solid block down to the ground, with a brass nosing.
  for (let i = 1; i < STEPS; i++) {
    const top = L1 - i * RISE;
    const z0 = ZS + (i - 1) * TREAD;
    v.box(0, top / 2, z0 + TREAD / 2, STAIR_W, top, TREAD, CLARET, nc); // just this step, so the flight steps down
    b.collider(0, top / 2, z0 + TREAD / 2, STAIR_W, top, TREAD);
    v.box(0, top + 0.005, z0 + 0.04, STAIR_W, 0.02, 0.08, BRASS, nc);
    // A small step light in each side wall.
    for (const s of [-1, 1]) glow.box(s * (STAIR_W / 2 - 0.02), top + 0.12, z0 + TREAD / 2, 0.03, 0.06, 0.18, 0xfff0d0, nc);
  }
  v.box(0, L1 - 0.005, ZS - 0.04, STAIR_W, 0.02, 0.08, BRASS, nc);
  // An invisible ramp over the steps' back edges, so you walk up and down smoothly instead of catching on each step.
  {
    const run = STEPS * TREAD;
    const pitch = (Math.atan2(L1, run) * 180) / Math.PI;
    const thick = 0.1;
    const drop = thick / 2 / Math.cos(Math.atan2(L1, run));
    b.collider(0, L1 / 2 - drop, ZS + run / 2, STAIR_W, thick, Math.hypot(L1, run), { pitchDeg: pitch });
  }
  // Mahogany side walls down the flight, stepping down with it.
  for (const s of [-1, 1]) {
    const x = s * (STAIR_W / 2 + 0.1);
    for (let i = 0; i < STEPS; i++) {
      const top = L1 + 1.0 - i * RISE;
      const z0 = ZS + i * TREAD;
      solid(x, top / 2, z0 + TREAD / 2, 0.2, top, TREAD, MAHOGANY);
    }
  }
  // The brass handrail down the middle: posts at the top, middle and bottom, and a sloping rail.
  const slope = Math.atan2(L1, STEPS * TREAD);
  const railLen = Math.hypot(L1, STEPS * TREAD);
  for (const s of [-1, 1]) v.box(s * (STAIR_W / 2 + 0.1), L1 / 2 + 1.0, ZS + (STEPS * TREAD) / 2, 0.26, 0.05, railLen, MAHOGANY_DARK, { collide: false, pitchDeg: (slope * 180) / Math.PI }); // capping
  for (const t of [0.04, 0.5, 0.96]) {
    const z = ZS + t * STEPS * TREAD;
    const floor = Math.max(0, L1 - Math.ceil((t * STEPS * TREAD) / TREAD) * RISE);
    v.rod(0, floor + 0.45, z, 0.03, 0.9, BRASS, nc);
    b.collider(0, floor + 0.45, z, 0.08, 0.9, 0.08);
  }
  v.box(0, L1 / 2 + 0.92, ZS + (STEPS * TREAD) / 2, 0.06, 0.06, railLen, BRASS, { collide: false, pitchDeg: (slope * 180) / Math.PI });

  // The mahogany balustrade along the edge of the street level, either side of the stairs.
  for (const [a0, a1] of [[IX0, -STAIR_W / 2 - 0.2], [STAIR_W / 2 + 0.2, IX1]] as const) {
    const mid = (a0 + a1) / 2;
    const len = a1 - a0;
    v.box(mid, L1 + 1.0, ZS - 0.1, len, 0.08, 0.16, MAHOGANY_DARK, nc); // handrail
    v.box(mid, L1 + 0.05, ZS - 0.1, len, 0.1, 0.14, MAHOGANY_DARK, nc); // base rail
    for (let x = a0 + 0.1; x < a1; x += 0.18) v.box(x, L1 + 0.52, ZS - 0.1, 0.05, 0.9, 0.05, MAHOGANY, nc); // balusters
    b.collider(mid, L1 + 0.55, ZS - 0.1, len, 1.1, 0.16);
  }
  // Raised high tables on the terraces either side, overlooking the hall.
  for (const x of [4.4, 6.2, 8.0, 9.8, -9.5]) {
    v.rod(x, L1 + 0.53, 0.9, 0.05, 1.05, BRASS, nc);
    v.rod(x, L1 + 1.07, 0.9, 0.36, 0.04, MAHOGANY, nc);
    v.rod(x, L1 + 0.03, 0.9, 0.22, 0.04, BRASS, nc);
    b.collider(x, L1 + 0.55, 0.9, 0.5, 1.1, 0.5);
  }
  // A small lift on the right, by the top of the stairs.
  const lx = -4.3;
  const lz = 0.6;
  solid(lx, L1 + 1.6, lz, 1.8, 3.2, 1.8, 0xb8bcc0);
  v.box(lx, L1 + 1.1, lz - 0.91, 1.0, 2.2, 0.02, 0x8a9096, nc);
  v.box(lx, L1 + 1.1, lz - 0.92, 0.02, 2.2, 0.01, 0x5a6066, nc);
  v.box(lx + 0.7, L1 + 1.2, lz - 0.92, 0.1, 0.2, 0.02, 0x2a2a2a, nc);
  glow.box(lx + 0.7, L1 + 1.24, lz - 0.935, 0.04, 0.04, 0.01, 0x7ad87a, nc);
  v.box(lx, L1 + 2.45, lz - 0.92, 0.5, 0.14, 0.02, 0x1a1a1a, nc);
}

// ---------------------------------------------------------------------------
// The lower dining hall
// ---------------------------------------------------------------------------
function hall(b: StaticBuilder, v: StaticBuilder, glow: StaticBuilder, solid: SolidFn, sign: SignFn, decor: Object3D[]): void {
  const wz = IZB - 0.03; // just off the back wall's inside face
  // The stepped ziggurat feature wall: light teal outer tiers, darker teal tiers inside them.
  const light: [number, number][] = [[15.0, 2.0], [11.0, 3.6], [7.0, 5.2], [3.6, 6.3]];
  const dark: [number, number][] = [[12.6, 1.5], [8.6, 3.0], [5.0, 4.4]];
  for (const [w, top] of light) v.box(0, (1.2 + top + 1.2) / 2, wz - 0.05, w, top, 0.1, TEAL_LIGHT, nc);
  for (const [w, top] of dark) v.box(0, (1.2 + top + 1.2) / 2, wz - 0.14, w, top, 0.08, TEAL_MID, nc);
  for (const [w, top] of light) v.box(0, 1.2 + top + 0.02, wz - 0.1, w + 0.06, 0.04, 0.14, BRASS, nc);
  // The plaque in the middle: deep teal in a brass frame, SPOONS in gold.
  v.box(0, 3.7, wz - 0.22, 3.9, 1.3, 0.06, BRASS, nc);
  v.box(0, 3.7, wz - 0.25, 3.6, 1.05, 0.04, TEAL_DEEP, nc);
  sign('SPOONS', 3.3, 0.85, '#3e716b', '#d9b45a', 0, 3.7, wz - 0.28);
  // Teal pillars with gold capitals on the side walls, and flanking the feature wall.
  const pillar = (x: number, z: number) => {
    v.box(x, 3.1, z, 0.55, 6.2, 0.55, TEAL_DEEP, nc);
    v.box(x, 6.3, z, 0.75, 0.2, 0.75, BRASS, nc);
    v.box(x, 6.5, z, 0.62, 0.2, 0.62, BRASS, nc);
    v.box(x, 0.15, z, 0.7, 0.3, 0.7, BRASS, nc);
  };
  for (const s of [-1, 1]) {
    pillar(s * (IX1 - 0.28), ZS + 0.6);
    pillar(s * (IX1 - 0.28), 8.6);
    pillar(s * 7.9, wz - 0.3);
  }
  // Red and green deco panels high on the side walls, above the toilets and kitchen.
  for (const s of [-1, 1]) {
    for (const [z, col] of [[3.8, CLARET], [5.6, 0x3e6a4a]] as const) {
      v.box(s * (IX1 - 0.03), 4.8, z, 0.04, 2.2, 1.4, col, nc);
      v.box(s * (IX1 - 0.05), 4.8, z, 0.03, 2.3, 1.5, BRASS, nc);
    }
  }
  // The big glass bowl chandelier in the middle, on a brass rod from the ceiling.
  const chz = 6.4;
  v.rod(0, (5.6 + HALL_H) / 2, chz, 0.04, HALL_H - 5.6, BRASS, nc);
  v.rod(0, 5.6, chz, 1.35, 0.08, BRASS, nc);
  glow.rod(0, 5.35, chz, 1.25, 0.45, 0xfff0cc, nc);
  glow.rod(0, 5.0, chz, 0.95, 0.3, 0xffe8b8, nc);
  glow.rod(0, 4.76, chz, 0.55, 0.2, 0xffe0a8, nc);
  v.rod(0, 4.62, chz, 0.18, 0.1, BRASS, nc);
  // Shell-shaped uplighters on the walls.
  for (const s of [-1, 1]) {
    for (const z of [7.4, 9.4]) {
      v.box(s * (IX1 - 0.08), 3.0, z, 0.14, 0.12, 0.5, BRASS, nc);
      glow.box(s * (IX1 - 0.16), 3.25, z, 0.22, 0.35, 0.55, 0xffe4b0, { collide: false, rollDeg: s * 12 });
    }
    glow.box(s * 9.4, 3.25, wz - 0.1, 0.55, 0.35, 0.18, 0xffe4b0, nc);
  }
  // Recessed downlights over the tables.
  for (let x = -6; x <= 6; x += 3) for (const z of [4.0, 8.4]) glow.box(x, HALL_H - 0.05, z, 0.25, 0.03, 0.25, GLOW, nc);

  // About thirty round tables with a chair either side.
  for (const [x, z] of hallTables()) {
    v.rod(x, 0.74, z, 0.42, 0.05, MAHOGANY, nc);
    v.rod(x, 0.37, z, 0.05, 0.7, MAHOGANY_DARK, nc);
    v.rod(x, 0.03, z, 0.26, 0.05, MAHOGANY_DARK, nc);
    b.collider(x, 0.38, z, 0.7, 0.76, 0.7);
    chair(v, solid, x - 0.66, 0.1, z, 90);
    chair(v, solid, x + 0.66, 0.1, z, -90);
  }

  // Toilets on the left (+X) and the kitchen on the right (−X): rooms along the side walls with doors and a hatch.
  const ROOM_Z0 = 3.0;
  const ROOM_Z1 = 7.2;
  const ROOM_IN = 7.5; // the rooms' inner walls stand at x = ±7.5
  const ROOM_H = 3.0;
  for (const s of [-1, 1]) {
    const wx = s * ROOM_IN;
    const holes = s > 0 ? [{ a0: 3.6, a1: 4.5, b0: 0, b1: 2.1 }, { a0: 5.6, a1: 6.5, b0: 0, b1: 2.1 }] : [{ a0: 4.0, a1: 6.4, b0: 0.95, b1: 1.95 }];
    b.wall('z', wx, ROOM_Z0, ROOM_Z1, 0, ROOM_H, 0.15, CREAM, holes);
    b.wall('x', ROOM_Z0, Math.min(wx, s * IX1), Math.max(wx, s * IX1), 0, ROOM_H, 0.15, CREAM);
    b.wall('x', ROOM_Z1, Math.min(wx, s * IX1), Math.max(wx, s * IX1), 0, ROOM_H, 0.15, CREAM);
    v.box((wx + s * IX1) / 2, ROOM_H + 0.05, (ROOM_Z0 + ROOM_Z1) / 2, IX1 - ROOM_IN, 0.1, ROOM_Z1 - ROOM_Z0, CREAM, nc); // room ceiling
    b.collider((wx + s * IX1) / 2, ROOM_H + 0.05, (ROOM_Z0 + ROOM_Z1) / 2, IX1 - ROOM_IN, 0.1, ROOM_Z1 - ROOM_Z0);
    // The hall-side face of the room: mahogany dado and cream above.
    v.box(wx - s * 0.085, 0.6, (ROOM_Z0 + ROOM_Z1) / 2, 0.01, 1.2, ROOM_Z1 - ROOM_Z0, MAHOGANY, nc);
    v.box(wx - s * 0.085, 2.1, (ROOM_Z0 + ROOM_Z1) / 2, 0.01, 1.8, ROOM_Z1 - ROOM_Z0, CREAM, nc);
  }
  // Toilets: two doors with signs, cubicle partitions and basins inside.
  for (const [z, label] of [[4.05, 'LADIES'], [6.05, 'GENTS']] as const) {
    const s2 = makeSign(label, 0.8, 0.22, '#3e716b', '#d9b45a');
    s2.position.copy(b.toWorld(ROOM_IN - 0.12, 2.35, z));
    s2.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2));
    decor.push(s2);
  }
  // The toilet doorways stand open, with a partition between the two sides.
  solid((ROOM_IN + IX1) / 2, 1.5, 5.1, IX1 - ROOM_IN - 0.2, 3.0, 0.1, CREAM);
  for (const z of [3.5, 6.7]) {
    v.box(IX1 - 0.3, 0.85, z, 0.5, 0.12, 0.45, 0xf4f4f0, nc); // basins
    v.box(IX1 - 0.04, 1.6, z, 0.03, 0.6, 0.5, 0xb8c4c8, nc); // mirrors
  }
  // Kitchen: the serving hatch with a brass-edged shelf, steel worktops, a range and a hood inside.
  v.box(-ROOM_IN - 0.15, 0.95, 5.2, 0.5, 0.05, 2.4, GRANITE, nc);
  b.collider(-ROOM_IN - 0.15, 0.48, 5.2, 0.5, 0.95, 2.4);
  v.box(-ROOM_IN + 0.12, 0.92, 5.2, 0.05, 0.05, 2.4, BRASS, nc);
  for (let k = 0; k < 4; k++) v.box(-ROOM_IN - 0.15, 1.0, 4.4 + k * 0.5, 0.26, 0.03, 0.26, 0xf4f4f0, nc); // plates up
  glow.box(-ROOM_IN - 0.4, 1.9, 5.2, 0.3, 0.04, 2.0, 0xffb060, nc); // heat lamps
  v.box(-ROOM_IN + 0.12, 2.25, 5.2, 0.04, 0.35, 2.6, MAHOGANY, nc);
  solid(-IX1 + 0.4, 0.45, 5.0, 0.7, 0.9, 3.6, 0xb8bcc0);
  v.box(-IX1 + 0.35, 1.8, 5.0, 0.6, 0.5, 1.8, 0x9aa0a6, nc);
  v.box(-ROOM_IN - 0.09, 1.05, 6.8, 0.04, 2.1, 0.6, 0xb8bcc0, nc); // kitchen door (staff only)
  const ko = makeSign('KITCHEN', 1.6, 0.3, '#3e716b', '#d9b45a');
  ko.position.copy(b.toWorld(-ROOM_IN + 0.13, 2.75, 5.2));
  ko.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2));
  decor.push(ko);

  // Two green fire exits on the back wall, beyond the rooms.
  for (const s of [-1, 1]) {
    const x = s * 9.3;
    v.box(x, 1.05, wz - 0.04, 1.6, 2.1, 0.06, 0x6a7a6a, nc);
    v.box(x, 1.0, wz - 0.08, 1.3, 0.05, 0.04, 0xb8bcc0, nc); // push bar
    glow.box(x, 2.45, wz - 0.06, 1.0, 0.32, 0.04, 0x1d9a3a, nc);
    sign('FIRE EXIT', 0.9, 0.26, '#1d9a3a', '#ffffff', x, 2.45, wz - 0.09);
  }
  // Outside the fire exits: plain doors on the back of the building.
  for (const s of [-1, 1]) b.box(s * 9.3, 1.05, ZB + T / 2 + 0.03, 1.6, 2.1, 0.06, 0x6a7a6a, nc);
}
