import { AdditiveBlending, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Points, PointsMaterial, SRGBColorSpace } from 'three';
import type { StaticBuilder } from './builder';

/*
 * The town after dark: some of the windows are lit. Each building says where
 * its windows are as it's built (`pane`), a share of them get a lit room, and
 * they're all drawn as one mesh from one small picture of rooms, only at
 * night. Red lamps blink on top of the towers and the crane.
 */

/** What's behind the glass: a home, an office, or a closed shop with its lights left on. */
export type Room = 'home' | 'office' | 'shop';

/** The picture: 4 × 2 rooms. */
const COLS = 4;
const ROWS = 2;
const TILES: Record<Room, number[]> = { home: [0, 1, 2, 3, 4], office: [5, 6], shop: [7] };
/** Bulbs: mostly warm, the odd cooler one. */
const WARM = [0xffc070, 0xffb45e, 0xffcf8c, 0xffd9a4, 0xffbe78, 0xf4e2c0].map((c) => new Color(c));
const COOL = [0xe6f0ff, 0xf2f6ff, 0xfff2dc, 0xdfeaff].map((c) => new Color(c));

let pos: number[] = [];
let uv: number[] = [];
let col: number[] = [];
let idx: number[] = [];
let beacons: number[] = [];

/** The same for everyone, whatever order things are built in. */
export function chance(x: number, y: number, z: number, salt = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + salt * 11.17) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * A window that may be lit at night: centred at (x, y, z) in the builder's
 * frame, facing (fx, fz), `w` × `h`. `share` is how likely it's lit.
 */
export function pane(b: StaticBuilder, x: number, y: number, z: number, fx: number, fz: number, w: number, h: number, room: Room, share: number): void {
  const c = b.toWorld(x, y, z);
  if (chance(c.x, c.y, c.z) > share) return;
  const list = TILES[room];
  const tile = list[Math.floor(chance(c.x, c.y, c.z, 1) * list.length)]!;
  const flip = chance(c.x, c.y, c.z, 2) < 0.5;
  const tv = tile === 4;
  const tints = room === 'home' && !tv ? WARM : COOL;
  const k = 0.62 + 0.5 * chance(c.x, c.y, c.z, 4);
  const tint = tv ? new Color(0x9cc4ff) : tints[Math.floor(chance(c.x, c.y, c.z, 3) * tints.length)]!;
  const u0 = (tile % COLS) / COLS + 0.004;
  const u1 = u0 + 1 / COLS - 0.008;
  const v1 = 1 - Math.floor(tile / COLS) / ROWS - 0.006;
  const v0 = v1 - 1 / ROWS + 0.012;
  // Left to right as you look at it from outside.
  const rx = fz * (w / 2);
  const rz = -fx * (w / 2);
  const n = pos.length / 3;
  for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const p = b.toWorld(x + rx * s, y + (h / 2) * t, z + rz * s);
    pos.push(p.x, p.y, p.z);
    uv.push(s < 0 !== flip ? u0 : u1, t < 0 ? v0 : v1);
    col.push(tint.r * k, tint.g * k, tint.b * k);
  }
  idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
}

/** A red warning lamp up high, for aircraft. */
export function beacon(b: StaticBuilder, x: number, y: number, z: number): void {
  beacons.push(...b.toWorld(x, y, z).toArray());
}

function rooms(): CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S * COLS;
  cv.height = S * ROWS;
  const g = cv.getContext('2d')!;
  const draw: ((g: CanvasRenderingContext2D) => void)[] = [
    // Curtains drawn, the light glowing through the folds.
    () => {
      for (let x = 0; x < S; x += 2) {
        const f = 0.62 + 0.2 * Math.sin(x * 0.42) + 0.1 * Math.sin(x * 0.17 + 1);
        g.fillStyle = `rgb(${255 * f},${205 * f},${150 * f})`;
        g.fillRect(x, 0, 2, S);
      }
      g.fillStyle = 'rgba(255,240,205,0.9)';
      g.fillRect(S / 2 - 2, 0, 3, S);
      const glow = g.createRadialGradient(S * 0.5, S * 0.3, 4, S * 0.5, S * 0.3, S * 0.75);
      glow.addColorStop(0, 'rgba(255,245,220,0.55)');
      glow.addColorStop(1, 'rgba(60,20,0,0.45)');
      g.fillStyle = glow;
      g.fillRect(0, 0, S, S);
    },
    // Curtains open: a room with a lampshade, a picture and the top of a settee.
    () => {
      const wall = g.createRadialGradient(S * 0.5, S * 0.22, 6, S * 0.5, S * 0.3, S * 0.8);
      wall.addColorStop(0, '#fff3d6');
      wall.addColorStop(0.5, '#d9b582');
      wall.addColorStop(1, '#7a5634');
      g.fillStyle = wall;
      g.fillRect(0, 0, S, S);
      g.fillStyle = '#5a4030';
      g.fillRect(S * 0.66, S * 0.32, 20, 15);
      g.fillStyle = '#a8b8a0';
      g.fillRect(S * 0.66 + 2, S * 0.32 + 2, 16, 11);
      g.fillStyle = '#fffdf0';
      g.beginPath();
      g.moveTo(S * 0.4, S * 0.24);
      g.lineTo(S * 0.6, S * 0.24);
      g.lineTo(S * 0.55, S * 0.12);
      g.lineTo(S * 0.45, S * 0.12);
      g.fill();
      g.fillStyle = '#4a2f24';
      g.fillRect(S * 0.2, S * 0.78, S * 0.5, S * 0.22);
      for (const x of [0, S * 0.84]) {
        g.fillStyle = '#8a4a34';
        g.fillRect(x, 0, S * 0.16, S);
        g.fillStyle = 'rgba(0,0,0,0.25)';
        for (let k = 3; k < S * 0.16; k += 6) g.fillRect(x + k, 0, 2, S);
      }
    },
    // A roller blind half down over a bright kitchen.
    () => {
      const wall = g.createLinearGradient(0, 0, 0, S);
      wall.addColorStop(0, '#fff6e0');
      wall.addColorStop(1, '#c9b48c');
      g.fillStyle = wall;
      g.fillRect(0, 0, S, S);
      g.fillStyle = '#8d7a5c';
      g.fillRect(S * 0.08, S * 0.52, S * 0.3, S * 0.2);
      g.fillStyle = '#e8e4d8';
      g.fillRect(S * 0.5, S * 0.6, 12, 18);
      g.fillStyle = '#6a7a50';
      g.beginPath();
      g.arc(S * 0.8, S * 0.8, 13, 0, 7);
      g.fill();
      g.fillStyle = '#e0b984';
      g.fillRect(0, 0, S, S * 0.42);
      g.fillStyle = '#a8814e';
      g.fillRect(0, S * 0.42, S, 3);
    },
    // Venetian blinds.
    () => {
      g.fillStyle = '#fff0cc';
      g.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 7) {
        g.fillStyle = '#b98f58';
        g.fillRect(0, y, S, 4);
        g.fillStyle = 'rgba(60,30,0,0.4)';
        g.fillRect(0, y + 4, S, 1);
      }
    },
    // Dark but for the telly.
    () => {
      const wall = g.createRadialGradient(S * 0.3, S * 0.7, 4, S * 0.3, S * 0.7, S * 0.9);
      wall.addColorStop(0, '#e4efff');
      wall.addColorStop(0.25, '#6f94c8');
      wall.addColorStop(1, '#0f1a2c');
      g.fillStyle = wall;
      g.fillRect(0, 0, S, S);
      g.fillStyle = '#0a0f18';
      g.fillRect(S * 0.5, S * 0.72, S * 0.42, S * 0.28);
    },
    // An office: ceiling lights running back, desks and screens.
    () => {
      const wall = g.createLinearGradient(0, 0, 0, S);
      wall.addColorStop(0, '#dfe6e8');
      wall.addColorStop(0.45, '#b9c2c2');
      wall.addColorStop(1, '#5c6464');
      g.fillStyle = wall;
      g.fillRect(0, 0, S, S);
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 4; i++) {
        const y = 6 + i * 9;
        const w = 30 - i * 5;
        for (const c of [0.22, 0.78]) g.fillRect(S * (0.5 + (c - 0.5) * (1 - i * 0.17)) - w / 2, y, w, 4 - i * 0.6);
      }
      g.fillStyle = '#39434a';
      for (const x of [8, 50, 92]) {
        g.fillRect(x, S * 0.76, 32, 4);
        g.fillRect(x + 8, S * 0.6, 17, 13);
        g.fillStyle = '#7fb4d8';
        g.fillRect(x + 9.5, S * 0.6 + 1.5, 14, 9);
        g.fillStyle = '#39434a';
      }
    },
    // The same, blinds part down.
    () => {
      const wall = g.createLinearGradient(0, 0, 0, S);
      wall.addColorStop(0, '#f4f1e4');
      wall.addColorStop(1, '#6d6a5e');
      g.fillStyle = wall;
      g.fillRect(0, 0, S, S);
      for (let y = 0; y < S * 0.55; y += 6) {
        g.fillStyle = '#9d998c';
        g.fillRect(0, y, S, 3);
      }
      g.fillStyle = '#3c3a34';
      g.fillRect(0, S * 0.8, S, S * 0.2);
      g.beginPath();
      g.arc(S * 0.7, S * 0.72, 9, 0, 7);
      g.fill();
    },
    // A shop, shut, with the lights left on over the shelves.
    () => {
      const wall = g.createLinearGradient(0, 0, 0, S);
      wall.addColorStop(0, '#fff8e8');
      wall.addColorStop(0.4, '#cdbb98');
      wall.addColorStop(1, '#5e5038');
      g.fillStyle = wall;
      g.fillRect(0, 0, S, S);
      const tins = ['#b8402e', '#3a6ea8', '#d8b040', '#4f8a4a', '#e8e0d0', '#7a4a8a'];
      for (let r = 0; r < 4; r++) {
        const y = S * (0.3 + r * 0.17);
        for (let x = 4, i = r; x < S - 8; x += 8, i++) {
          const h = 9 + ((i * 5 + r) % 4) * 2;
          g.fillStyle = tins[(i * 7 + r * 3) % tins.length]!;
          g.fillRect(x, y - h, 6, h);
        }
        g.fillStyle = '#6b5a3e';
        g.fillRect(0, y, S, 2.5);
      }
    },
  ];
  draw.forEach((d, i) => {
    g.save();
    g.beginPath();
    g.rect((i % COLS) * S, Math.floor(i / COLS) * S, S, S);
    g.clip();
    g.translate((i % COLS) * S, Math.floor(i / COLS) * S);
    d(g);
    // The window's own frame: a bar down the middle and one across, dark against the light.
    if (i < 5) {
      g.fillStyle = 'rgba(28,24,20,0.85)';
      g.fillRect(S / 2 - 3, 0, 6, S);
      g.fillRect(0, S * 0.3, S, 5);
      g.strokeStyle = 'rgba(28,24,20,0.7)';
      g.lineWidth = 6;
      g.strokeRect(0, 0, S, S);
    }
    g.restore();
  });
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function glowDot(): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,235,225,1)');
  r.addColorStop(0.1, 'rgba(255,90,70,1)');
  r.addColorStop(0.3, 'rgba(255,30,20,0.35)');
  r.addColorStop(1, 'rgba(255,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(cv);
}

export interface CityLights {
  group: Group;
  setNight(on: boolean): void;
  update(time: number): void;
}

/** Everything the buildings have asked for so far, ready to light up. */
export function buildCityLights(): CityLights {
  const group = new Group();
  group.name = 'city lights';
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const panes = new Mesh(geo, new MeshBasicMaterial({ map: rooms(), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  group.add(panes);
  const spots = new BufferGeometry();
  spots.setAttribute('position', new Float32BufferAttribute(beacons, 3));
  const red = new PointsMaterial({ map: glowDot(), size: 7, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, toneMapped: false });
  const lamps = new Points(spots, red);
  group.add(lamps);
  for (const o of [group, panes, lamps]) o.matrixAutoUpdate = false;
  pos = [];
  uv = [];
  col = [];
  idx = [];
  beacons = [];
  group.visible = false;
  return {
    group,
    setNight: (on) => (group.visible = on),
    update(time) {
      // On for a second or so, off for a second, softly.
      if (group.visible) red.opacity = 0.12 + 0.88 * Math.min(1, Math.max(0, 0.5 + 1.6 * Math.sin(time * 2.6)));
    },
  };
}
