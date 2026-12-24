import {
  BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type Object3D,
} from 'three';
import { addBin } from '../bins';
import { mulberry32, type StaticBuilder } from '../builder';
import { PITCH } from '../layout';
import { makeSign } from '../sign';

/*
 * The estate's cage pitch: a floodlit seven-a-side artificial pitch inside a
 * high mesh fence, with netted goals, dugouts, a bank of bleachers and a
 * painted changing block. Drawn round the pitch's middle, long side along X.
 */

const nc = { collide: false } as const;
const GREEN = 0x1f5a3a;
const H = 3.4;
const { hx: HX, hz: HZ } = PITCH;
const EX = HX + 1.6;
const EZ = HZ + 1.6;

export function buildCagePitch(b: StaticBuilder, glow: StaticBuilder): Object3D[] {
  const out: Object3D[] = [turf(b), ...fence(b)];
  for (const s of [-1, 1]) out.push(goal(b, s));
  for (const x of [-6, 6]) dugout(b, x);
  bleachers(b);
  out.push(...changingRooms(b, glow));
  // Practice cones, a line of balls and a bag left by the touchline.
  for (let i = 0; i < 5; i++) b.rod(-14 + i * 1.3, 0.2, HZ + 0.7, 0.11, 0.22, 0xffffff, nc);
  for (let i = 0; i < 6; i++) b.box(3 + i * 0.9, 0.14, HZ - 2.2, 0.2, 0.1, 0.2, i % 2 ? 0xe8742b : 0xe8d52b, { ...nc, yawDeg: 45 });
  addBin(b, EX + 1.2, 0, 8.4, 'litter', 0x23262a, GREEN);
  return out;
}

/** The surface: two greens in bands, the lines painted on. */
function turf(b: StaticBuilder): Mesh {
  const K = 40; // pixels a metre
  const [w, h] = [EX * 2, EZ * 2];
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * K);
  cv.height = Math.round(h * K);
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.scale(K, K);
  g.translate(w / 2, h / 2);
  g.fillStyle = '#8a3f33';
  g.fillRect(-w / 2, -h / 2, w, h);
  const bands = 10;
  for (let i = 0; i < bands; i++) {
    g.fillStyle = i % 2 ? '#3f7d3a' : '#357032';
    g.fillRect(-HX - 0.5 + (i * (HX * 2 + 1)) / bands, -HZ - 0.5, (HX * 2 + 1) / bands + 0.02, HZ * 2 + 1);
  }
  const rand = mulberry32(90);
  for (let i = 0; i < 16000; i++) {
    g.fillStyle = rand() < 0.5 ? 'rgba(20,45,15,0.22)' : 'rgba(150,190,110,0.14)';
    g.fillRect((rand() - 0.5) * w, (rand() - 0.5) * h, 0.04 + rand() * 0.05, 0.04 + rand() * 0.12);
  }
  // Worn in front of the goals and round the centre spot.
  for (const [x, r] of [[-HX + 2, 3.2], [HX - 2, 3.2], [0, 2.2]] as const) {
    const fade = g.createRadialGradient(x, 0, 0, x, 0, r);
    fade.addColorStop(0, 'rgba(120,125,70,0.4)');
    fade.addColorStop(1, 'rgba(120,125,70,0)');
    g.fillStyle = fade;
    g.fillRect(x - r, -r, r * 2, r * 2);
  }
  g.strokeStyle = 'rgba(244,244,236,0.94)';
  g.fillStyle = g.strokeStyle;
  g.lineWidth = 0.11;
  g.strokeRect(-HX + 0.1, -HZ + 0.1, HX * 2 - 0.2, HZ * 2 - 0.2);
  g.beginPath();
  g.moveTo(0, -HZ + 0.1);
  g.lineTo(0, HZ - 0.1);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 3.6, 0, Math.PI * 2);
  g.stroke();
  const spot = (x: number) => {
    g.beginPath();
    g.arc(x, 0, 0.14, 0, Math.PI * 2);
    g.fill();
  };
  spot(0);
  for (const s of [-1, 1]) {
    spot(s * (HX - 6));
    g.beginPath();
    g.arc(s * (HX - 0.1), 0, 7.2, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2);
    g.stroke();
    for (const t of [-1, 1]) {
      g.beginPath();
      const from = s > 0 ? (t > 0 ? Math.PI : Math.PI / 2) : t > 0 ? Math.PI * 1.5 : 0;
      g.arc(s * (HX - 0.1), t * (HZ - 0.1), 0.8, from, from + Math.PI / 2);
      g.stroke();
    }
  }
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  // Under the floodlights at night the whole pitch is lit, not just the pools at the masts' feet.
  const mat = new MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 });
  const mesh = new Mesh(new PlaneGeometry(w, h).rotateX(-Math.PI / 2), mat);
  mesh.userData.night = (on: boolean) => mat.emissiveIntensity = on ? 0.62 : 0;
  mesh.position.copy(b.toWorld(0, 0.07, 0));
  mesh.receiveShadow = true;
  mesh.updateMatrixWorld(true);
  return mesh;
}

/** One square of diamond mesh, see-through between the wires. */
function meshPicture(cell: number, line: number, color: string): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.strokeStyle = color;
  g.lineWidth = line;
  const n = 128 / cell;
  for (let i = -n; i <= n * 2; i++) {
    g.beginPath();
    g.moveTo(i * cell, 0);
    g.lineTo(i * cell + 128, 128);
    g.moveTo(i * cell, 0);
    g.lineTo(i * cell - 128, 128);
    g.stroke();
  }
  const tex = new CanvasTexture(cv);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}

const wire = (tex: CanvasTexture, w: number, h: number, size: number) => {
  const geo = new PlaneGeometry(w, h);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / size, (uv.getY(i) * h) / size);
  return new Mesh(geo, wireMat(tex));
};
const mats = new Map<CanvasTexture, MeshLambertMaterial>();
const wireMat = (tex: CanvasTexture) => {
  let m = mats.get(tex);
  if (!m) mats.set(tex, (m = new MeshLambertMaterial({ map: tex, transparent: true, side: DoubleSide, depthWrite: false })));
  return m;
};

function fence(b: StaticBuilder): Mesh[] {
  const tex = meshPicture(32, 3.4, '#2f6b4b');
  const out: Mesh[] = [];
  const panel = (x0: number, z0: number, x1: number, z1: number, y0 = 0.05, y1 = H) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const along = z0 === z1;
    const m = wire(tex, len, y1 - y0, 0.42);
    m.position.copy(b.toWorld((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
    if (!along) m.rotation.y = Math.PI / 2;
    m.updateMatrixWorld(true);
    out.push(m);
    b.collider((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, along ? len : 0.08, y1 - y0, along ? 0.08 : len, { seeThrough: true });
    for (const y of y0 > 1 ? [y0, y1] : [y0, 1.15, y1]) b.box((x0 + x1) / 2, y, (z0 + z1) / 2, along ? len : 0.05, 0.05, along ? 0.05 : len, GREEN, nc);
    const n = Math.max(1, Math.round(len / 2.6));
    for (let i = 0; i <= n; i++) b.cylinder(x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * i) / n, 0.045, y1 + 0.06, GREEN, nc);
    // Rebound boards along the foot.
    if (y0 < 1) for (let i = 0; i < n; i++) {
      const [cx, cz] = [x0 + ((x1 - x0) * (i + 0.5)) / n, z0 + ((z1 - z0) * (i + 0.5)) / n];
      b.box(cx, 0.5, cz, along ? len / n - 0.08 : 0.07, 0.8, along ? 0.07 : len / n - 0.08, i % 4 === 1 ? 0xe4e2da : i % 4 === 3 ? 0xc4252b : 0x2a5f45, nc);
    }
  };
  panel(-EX, -EZ, EX, -EZ);
  panel(-EX, EZ, EX, EZ);
  panel(-EX, -EZ, -EX, EZ);
  // The east end has the way in, by the changing rooms.
  panel(EX, -EZ, EX, 4.4);
  panel(EX, 6.4, EX, EZ);
  panel(EX, 4.4, EX, 6.4, 2.35, H);
  // Taller behind the goals.
  for (const s of [-1, 1]) {
    const m = wire(tex, 12, 2.2, 0.42);
    m.position.copy(b.toWorld(s * EX, H + 1.1, 0));
    m.rotation.y = Math.PI / 2;
    m.updateMatrixWorld(true);
    out.push(m);
    for (const z of [-6, -2, 2, 6]) b.cylinder(s * EX, H, z, 0.045, 2.25, GREEN, nc);
    b.box(s * EX, H + 2.2, 0, 0.05, 0.05, 12, GREEN, nc);
  }
  return out;
}

const netPic = () => (net ??= meshPicture(16, 1.6, '#f2f2ee'));
let net: CanvasTexture | null = null;

function goal(b: StaticBuilder, s: number): Mesh {
  const x = s * (HX - 0.1);
  const [hw, h, d] = [2.5, 2.1, 1.25];
  for (const z of [-hw, hw]) {
    b.cylinder(x, 0.05, z, 0.055, h, 0xf4f4f0);
    b.rod(x + s * d, 0.6, z, 0.03, 1.2, 0xd8d8d2, nc);
    b.rod(x + (s * d) / 2, (h + 1.2) / 2 + 0.03, z, 0.03, Math.hypot(d, h - 1.2), 0xd8d8d2, { ...nc, rollDeg: s * (Math.atan2(d, h - 1.2) * 180) / Math.PI });
    b.box(x + (s * d) / 2, 0.09, z, d, 0.05, 0.05, 0xd8d8d2, nc);
  }
  b.rod(x, h + 0.05, 0, 0.055, hw * 2 + 0.1, 0xf4f4f0, { pitchDeg: 90 });
  b.box(x + s * d, 1.2, 0, 0.05, 0.05, hw * 2, 0xd8d8d2, nc);
  // The net: back, sloping top and both sides as one sheet.
  const geo = new BufferGeometry();
  const at = (px: number, y: number, z: number) => b.toWorld(x + s * px, y, z).toArray();
  const quads: [number, number, number][][] = [
    [[d, 0.05, -hw], [d, 0.05, hw], [d, 1.2, hw], [d, 1.2, -hw]],
    [[d, 1.2, -hw], [d, 1.2, hw], [0, h, hw], [0, h, -hw]],
    ...[-hw, hw].map((z) => [[0, 0.05, z], [d, 0.05, z], [d, 1.2, z], [0, h, z]] as [number, number, number][]),
  ];
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (const q of quads) {
    const o = pos.length / 3;
    q.forEach(([px, y, z]) => {
      pos.push(...at(px, y, z));
      nor.push(0, 1, 0);
      const side = q.every((v) => v[2] === q[0]![2]);
      uv.push(side ? px / 0.9 : z / 0.9, (side ? y : y + (d - px)) / 0.9);
    });
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  geo.setIndex(idx);
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.computeBoundingSphere();
  b.collider(x + s * d, 0.6, 0, 0.06, 1.2, hw * 2, { seeThrough: true });
  return new Mesh(geo, wireMat(netPic()));
}

function dugout(b: StaticBuilder, x: number): void {
  b.pushFrame(x, 0, EZ + 1.1);
  b.box(0, 0.06, 0, 4.2, 0.12, 1.5, 0xa19c91);
  b.box(0, 1.1, 0.7, 4.2, 2.1, 0.06, 0x8fb8cc);
  for (const s of [-2.1, 0, 2.1]) b.box(s, 1.1, 0, 0.07, 2.1, 1.45, s ? 0x7fa8bc : GREEN, s ? {} : nc);
  b.box(0, 2.2, -0.05, 4.4, 0.07, 1.75, GREEN);
  for (let i = 0; i < 7; i++) {
    b.box(-1.74 + i * 0.58, 0.5, 0.32, 0.46, 0.06, 0.42, 0xc4252b, nc);
    b.box(-1.74 + i * 0.58, 0.78, 0.54, 0.46, 0.5, 0.06, 0xc4252b, nc);
  }
  b.box(0, 0.28, 0.35, 4, 0.4, 0.1, 0x3a3f44, nc);
  b.popFrame();
}

function bleachers(b: StaticBuilder): void {
  // Four stepped rows along the north side, looking in.
  b.pushFrame(0, 0, -EZ - 2.0);
  const W = 15;
  for (let r = 0; r < 4; r++) {
    const y = 0.42 + r * 0.38;
    const z = 0.9 - r * 0.72;
    b.box(0, y, z, W, 0.06, 0.34, 0xb9c0c4);
    b.box(0, y - 0.26, z + 0.36, W, 0.05, 0.36, 0x8f979c);
    for (let i = 0; i <= 6; i++) b.box(-W / 2 + (W * i) / 6, y / 2, z, 0.06, y, 0.06, 0x6d7579, nc);
    if (r === 2) for (let i = 0; i < 22; i++) b.box(-W / 2 + 0.5 + i * 0.667, y + 0.05, z, 0.42, 0.05, 0.32, 0x2a5f45, nc);
    if (r === 1) for (let i = 0; i < 22; i++) b.box(-W / 2 + 0.5 + i * 0.667, y + 0.05, z, 0.42, 0.05, 0.32, 0xc4252b, nc);
  }
  for (const y of [1.95, 2.5]) b.box(0, y, -1.5, W, 0.05, 0.05, GREEN, nc);
  for (let i = 0; i <= 8; i++) b.box(-W / 2 + (W * i) / 8, 1.3, -1.5, 0.05, 2.5, 0.05, GREEN, nc);
  b.collider(0, 1.3, -1.5, W, 2.5, 0.08, { seeThrough: true });
  b.popFrame();
}

function changingRooms(b: StaticBuilder, glow: StaticBuilder): Object3D[] {
  const out: Object3D[] = [];
  b.pushFrame(HX + 7.4, 0, -7.6);
  const [w, d, h] = [8.4, 5, 2.9];
  b.box(0, h / 2, 0, w, h, d, 0xb9a88e);
  // Brick courses picked out, a band of colour, doors and high windows.
  for (let i = 1; i < 9; i++) for (const s of [-1, 1]) b.box(0, i * 0.3, s * (d / 2 + 0.005), w, 0.015, 0.02, 0x9a8a72, nc);
  for (const s of [-1, 1]) b.box(0, 0.45, s * (d / 2 + 0.02), w + 0.06, 0.9, 0.05, GREEN, nc);
  for (const s of [-1, 1]) b.box(s * (w / 2 + 0.02), 0.45, 0, 0.05, 0.9, d, GREEN, nc);
  b.box(0, h + 0.1, 0, w + 0.7, 0.22, d + 0.7, 0x565c61);
  b.box(0, h + 0.02, 0, w + 0.8, 0.1, d + 0.8, 0xe4e2da, nc);
  ([[-2.7, 0x2c5fa8, 'HOME'], [0, 0xc4252b, 'AWAY'], [2.7, 0x3a3f44, 'REF']] as const).forEach(([x, c, t]) => {
    b.box(x, 1.08, d / 2 + 0.06, 0.95, 2.1, 0.08, c, nc);
    b.box(x + 0.34, 1.05, d / 2 + 0.12, 0.05, 0.25, 0.06, 0xc8cdd2, nc);
    glow.box(x + 1.25, 2.3, d / 2 + 0.03, 0.9, 0.35, 0.03, 0xf5e6b8, nc);
    const s = makeSign(t, 0.8, 0.2, '#f2f2ee', '#23262a', false, 'Arial, sans-serif');
    s.position.copy(b.toWorld(x, 2.32, d / 2 + 0.08));
    out.push(s);
  });
  // The end wall towards the pitch: the estate team's mural.
  const mural = makeSign('ESTATE FC', 3.8, 1.3, '#1f5a3a', '#ffd76a', false, 'Arial Black, Arial, sans-serif');
  mural.position.copy(b.toWorld(-w / 2 - 0.05, 1.85, 0));
  mural.rotation.y = -Math.PI / 2;
  out.push(mural);
  glow.box(0, 2.72, d / 2 + 0.25, 0.5, 0.12, 0.2, 0xfff0cc, nc);
  b.popFrame();
  // Bike hoops out front.
  for (let i = 0; i < 4; i++) {
    const [x, z] = [HX + 5 + i * 1.1, -3.4];
    for (const s of [-0.35, 0.35]) b.box(x, 0.4, z + s, 0.05, 0.8, 0.05, 0x9aa0a6, nc);
    b.box(x, 0.82, z, 0.05, 0.05, 0.75, 0x9aa0a6, nc);
  }
  return out;
}

/** The four floodlight masts, relative to the pitch. */
export const PITCH_FLOODS: [number, number][] = [[-14, -EZ - 0.9], [14, -EZ - 0.9], [-14, EZ + 0.9], [14, EZ + 0.9]];
