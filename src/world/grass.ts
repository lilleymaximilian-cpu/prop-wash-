import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshLambertMaterial,
  Sphere,
  Vector3,
  type Scene,
} from 'three';
import type { CollisionWorld } from '../physics/collision';
import { graphicsPreset } from '../settings';
import { mulberry32 } from './builder';
import { distanceToRoad, onLaidYard } from './roads';
import { onYard } from './countryside';
import { grassAt, underGrass } from './meadow';
import { drawnHeight, groundColour, lidHeight } from './terrain';

/*
 * Grass you can see blades of, close round the camera. Thick by your feet and
 * thinner further off, where the blades left get wider to make up for it, so
 * the ground's own picture takes over without a line where it does. The
 * blades take their colour, length and gaps from meadow.ts, the same as the
 * ground under them: short on the verges, long and pale out in the fields,
 * none on a worn path. They sway in a gusting breeze.
 *
 * It's laid in TILE-metre squares, each worked out once and kept (a bit per
 * frame, nearest first, so moving fast doesn't stall a frame). A square's
 * tufts are in no order, so drawing only the first so many of them is what
 * thins it out: far squares cost next to nothing. Beyond FEW metres a simpler
 * tuft is used. Wild flowers, broad weeds and stones come in bigger squares
 * of their own, close by only.
 * Off on Low quality, and up high where it can't be seen.
 */

const TILE = 12;
/** Tufts per tile where it's thickest. */
const PER_TILE = 860;
/** Far tiles are only worked out as far as this many: all they'll show. The rest comes when you're near. */
const SPARSE = Math.ceil(PER_TILE * 0.33);
/** Tiles further off than this (m) use the simple tuft. */
const FEW = 7;
/** Full thickness out to this share of the radius. */
const THICK = 0.13;
/** Squares of flowers, weeds and stones, and how far off (m) they're drawn. */
const WILD = 20;
const WILD_REACH = 30;
/** Above this height over the ground, the camera can't make out blades. */
const SHOW_BELOW = 45;
/** Time (ms) a frame may spend working out new tiles (a tile can be spread over several frames). */
const NEW_BUDGET_MS = 1.5;

interface Tile {
  /** Its middle. */
  x: number;
  y: number;
  z: number;
  n: number;
  /** Has it all its tufts, or only what shows from far off? */
  full: boolean;
  mesh: Mesh<InstancedBufferGeometry> | null;
  near: InstancedBufferGeometry | null;
  far: InstancedBufferGeometry | null;
}

interface Work {
  ix: number;
  iz: number;
  full: boolean;
  k: number;
  n: number;
  rand: () => number;
  /** Well clear of any road? */
  clear: boolean;
  /** Metre-and-a-half cells: 1 = something may be built here, so look before planting. */
  look: Uint8Array | null;
  base: Float32Array;
  at: Float32Array;
  tint: Uint8Array;
  /** How long it is there, and how well it's growing. */
  grows: Uint8Array;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const col = new Color();
const probe = new Vector3();
const DOWN = new Vector3(0, -1, 0);
const CELLS = 8;

/** The share of a tile's tufts drawn at `e` of the way out to the edge. */
const share = (e: number): number => (e <= THICK ? 1 : Math.pow(THICK / e, 1.45));

export class Grass {
  readonly group = new Group();
  private readonly tuft = tuftGeometry(4, true);
  private readonly simple = tuftGeometry(3, false);
  private readonly material: MeshLambertMaterial;
  private readonly wildMaterial = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  private readonly tiles = new Map<string, Tile>();
  private readonly shown = new Set<Tile>();
  private readonly wild = new Map<string, Mesh | null>();
  private readonly wildShown = new Set<Mesh>();
  private readonly want: { ix: number; iz: number; d: number }[] = [];
  private centre = '';
  private radius = -1;
  /** Still to be worked out round the current centre. */
  private pending = false;
  /** The tile being worked out, and how far it's got. */
  private work: Work | null = null;
  private readonly time = { value: 0 };
  private readonly reach = { value: 1 };

  constructor(
    scene: Scene,
    private readonly collision: CollisionWorld,
  ) {
    const mat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.uniforms.uRadius = this.reach;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 tuft;
          attribute vec4 tint;
          attribute vec2 grows;
          uniform float uTime;
          uniform float uRadius;`,
        )
        .replace(
          '#include <color_vertex>',
          `vec2 spot = tuft.xz + modelMatrix[3].xz;
          float tall = grows.x;
          vec3 under = tint.rgb;
          float turn = floor(tuft.w);
          float rank = fract(tuft.w);
          float bright = position.y * position.y;
          /* The root's the colour of the ground, so it grows out of it; the tips catch the light, and the odd one's gone to straw. */
          vColor = under * mix(0.58, 1.5 + tint.a * 0.5, position.y);
          vColor = mix(vColor, vec3(0.42, 0.36, 0.17), bright * (0.1 + 0.5 * step(0.82, tint.a) + 0.22 * tall));`,
        )
        .replace(
          '#include <begin_vertex>',
          `float e = length(spot - cameraPosition.xz) / uRadius;
          float thin = e <= ${THICK} ? 1.0 : pow(${THICK} / e, 1.45);
          thin *= 1.0 - smoothstep(0.86, 1.0, e);
          /* The last few to go shrink away rather than vanish. */
          float here = smoothstep(0.0, 0.22 * thin + 0.001, thin - rank) * grows.y;
          float high = (0.055 + 0.36 * tall * tall + 0.17 * tall) * (0.65 + 0.7 * fract(turn * 0.137)) * (1.0 + 0.25 * e);
          float ca = cos(turn * 0.0982), sa = sin(turn * 0.0982);
          vec2 out2 = position.xz * (0.55 + 0.9 * high * 2.0) + normal.xz * (0.0068 + 0.0045 * tall) * (1.0 + 4.6 * smoothstep(${(THICK * 0.6).toFixed(3)}, 0.8, e));
          vec3 transformed = vec3(out2.x * ca + out2.y * sa, position.y * high, out2.y * ca - out2.x * sa) * here;
          /* Gusts roll across the field. */
          float gust = 0.55 + 0.45 * sin(uTime * 0.7 + spot.x * 0.05 + spot.y * 0.03);
          float phase = uTime * 2.1 + spot.x * 0.37 + spot.y * 0.23;
          transformed.xz += vec2(sin(phase) * 0.9 + 0.6, cos(phase * 0.8) * 0.5 + 0.3) * bright * high * high * gust * 0.8;
          transformed += tuft.xyz;`,
        )
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
      // Both sides of a blade are lit as if it faced the sky, like the ground it stands on.
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\n  vec3 nonPerturbedNormal = normal;');
    };
    this.material = mat;
    this.wildMaterial.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\n  vec3 nonPerturbedNormal = normal;');
    };
    this.group.matrixAutoUpdate = false;
    scene.add(this.group);
  }

  update(time: number, camera: Vector3): void {
    this.time.value = time;
    const radius = graphicsPreset().grass;
    const high = camera.y - drawnHeight(camera.x, camera.z) > SHOW_BELOW;
    this.group.visible = radius > 0 && !high;
    if (!this.group.visible) return;
    this.reach.value = radius;
    const key = `${Math.floor(camera.x / 4)},${Math.floor(camera.z / 4)}`;
    if (key !== this.centre || radius !== this.radius || this.pending) {
      this.centre = key;
      this.radius = radius;
      this.refresh(camera, radius);
    }
    // How much of each to draw.
    for (const t of this.shown) {
      const mesh = t.mesh!;
      const dx = Math.max(0, Math.abs(camera.x - t.x) - TILE / 2);
      const dz = Math.max(0, Math.abs(camera.z - t.z) - TILE / 2);
      const d = Math.hypot(dx, dz, Math.max(0, camera.y - t.y - 3));
      const e = Math.hypot(dx, dz) / radius;
      const geo = d < FEW ? t.near! : t.far!;
      geo.instanceCount = e >= 1 ? 0 : Math.min(t.n, Math.ceil(PER_TILE * share(e)));
      mesh.geometry = geo;
      mesh.visible = geo.instanceCount > 0;
    }
  }

  /** Show the tiles within reach of the camera (working out a few new ones), hide the rest. */
  private refresh(camera: Vector3, radius: number): void {
    const reach = Math.ceil(radius / TILE);
    const cx = Math.floor(camera.x / TILE);
    const cz = Math.floor(camera.z / TILE);
    const want = this.want;
    want.length = 0;
    for (let ix = cx - reach; ix <= cx + reach; ix++) {
      for (let iz = cz - reach; iz <= cz + reach; iz++) {
        const d = Math.hypot((ix + 0.5) * TILE - camera.x, (iz + 0.5) * TILE - camera.z);
        if (d <= radius + TILE * 0.7) want.push({ ix, iz, d });
      }
    }
    want.sort((a, b) => a.d - b.d);
    const keep = new Set<Tile>();
    const start = performance.now();
    this.pending = false;
    for (const w of want) {
      let tile = this.tiles.get(`${w.ix},${w.iz}`);
      // (Its nearest edge within reach of the full tuft.)
      const full = w.d < FEW + TILE * 0.75;
      if (!tile || (full && !tile.full)) {
        // Out of time this frame: the rest (or the rest of this tile) next frame.
        const made = this.pending ? null : this.tile(w.ix, w.iz, full, start + NEW_BUDGET_MS);
        if (!made) this.pending = true;
        else {
          if (tile) this.drop(tile);
          tile = made;
        }
        if (!tile) continue;
      }
      keep.add(tile);
      if (tile.mesh && !this.shown.has(tile)) {
        this.group.add(tile.mesh);
        this.shown.add(tile);
      }
    }
    for (const tile of this.shown) {
      if (keep.has(tile) || !tile.mesh) continue;
      this.group.remove(tile.mesh);
      this.shown.delete(tile);
    }
    // Forget tiles well out of reach.
    if (this.tiles.size > 420) {
      for (const [k, tile] of this.tiles) {
        const [x, z] = k.split(',').map(Number) as [number, number];
        if (Math.abs(x - cx) <= reach + 3 && Math.abs(z - cz) <= reach + 3) continue;
        this.drop(tile);
        this.tiles.delete(k);
      }
    }
    this.refreshWild(camera, start);
  }

  private drop(tile: Tile): void {
    if (tile.mesh) this.group.remove(tile.mesh);
    this.shown.delete(tile);
    tile.near?.dispose();
    tile.far?.dispose();
  }

  private refreshWild(camera: Vector3, start: number): void {
    const keep = new Set<Mesh>();
    const r = Math.ceil(WILD_REACH / WILD);
    const cx = Math.floor(camera.x / WILD);
    const cz = Math.floor(camera.z / WILD);
    for (let ix = cx - r; ix <= cx + r; ix++) {
      for (let iz = cz - r; iz <= cz + r; iz++) {
        const dx = Math.max(0, Math.abs((ix + 0.5) * WILD - camera.x) - WILD / 2);
        const dz = Math.max(0, Math.abs((iz + 0.5) * WILD - camera.z) - WILD / 2);
        if (Math.hypot(dx, dz) > WILD_REACH - 8) continue;
        const key = `${ix},${iz}`;
        let mesh = this.wild.get(key);
        if (mesh === undefined) {
          if (performance.now() > start + NEW_BUDGET_MS * 0.6) {
            this.pending = true;
            continue;
          }
          this.wild.set(key, (mesh = this.wildPatch(ix, iz)));
        }
        if (!mesh) continue;
        keep.add(mesh);
        if (!this.wildShown.has(mesh)) {
          this.group.add(mesh);
          this.wildShown.add(mesh);
        }
      }
    }
    for (const mesh of this.wildShown) {
      if (keep.has(mesh)) continue;
      this.group.remove(mesh);
      this.wildShown.delete(mesh);
    }
    if (this.wild.size > 160) {
      for (const [k, mesh] of this.wild) {
        if (mesh && keep.has(mesh)) continue;
        mesh?.geometry.dispose();
        this.wild.delete(k);
      }
    }
  }

  /** Is anything built over the ground at (x, z)? */
  private built(x: number, y: number, z: number): boolean {
    probe.set(x, y + 3, z);
    const hit = this.collision.rayStatic(probe, DOWN, 3.5);
    return hit !== null && probe.y - hit > y + 0.06;
  }

  /** Can anything grow at (x, z)? */
  private grows(x: number, z: number, clear: boolean): boolean {
    if (!clear && distanceToRoad(x, z) < 0.15) return false;
    return !(onYard(x, z) || onLaidYard(x, z) || onPlaza(x, z));
  }

  /** The tufts in tile (ix, iz), worked out the first time it's needed. Null when time ran out: it carries on where it stopped next time. */
  private tile(ix: number, iz: number, full: boolean, until: number): Tile | null {
    const x0 = ix * TILE;
    const z0 = iz * TILE;
    let w = this.work;
    if (!w || w.ix !== ix || w.iz !== iz || w.full !== full) {
      w = this.work = {
        ix, iz, full, k: 0, n: 0, rand: mulberry32((ix * 73856093) ^ (iz * 19349663)), clear: distanceToRoad(x0 + TILE / 2, z0 + TILE / 2) > TILE,
        look: null, base: new Float32Array(5 * 5 * 3), at: new Float32Array(PER_TILE * 4), tint: new Uint8Array(PER_TILE * 4), grows: new Uint8Array(PER_TILE * 2),
      };
      // The ground's plain colour, every three metres.
      for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
        const x = x0 + i * 3;
        const z = z0 + j * 3;
        groundColour(x, z, drawnHeight(x, z), col).toArray(w.base, (j * 5 + i) * 3);
      }
      return null;
    }
    if (!w.look) {
      // One look down in each cell: only near something built is every tuft checked.
      const hits = new Uint8Array(CELLS * CELLS);
      const cell = TILE / CELLS;
      for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
        const x = x0 + (i + 0.5) * cell;
        const z = z0 + (j + 0.5) * cell;
        if (this.built(x, heightAt(x, z), z)) hits[j * CELLS + i] = 1;
      }
      w.look = new Uint8Array(CELLS * CELLS);
      for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          if (hits[Math.min(CELLS - 1, Math.max(0, j + b)) * CELLS + Math.min(CELLS - 1, Math.max(0, i + a))]) w.look[j * CELLS + i] = 1;
        }
      }
      return null;
    }
    const { rand, look, base, at, tint, grows, clear } = w;
    let n = w.n;
    const mx = x0 + TILE / 2;
    const mz = z0 + TILE / 2;
    const my = heightAt(mx, mz);
    const last = full ? PER_TILE : SPARSE;
    for (let k = w.k; k < last; k++) {
      if (k % 32 === 31 && k > w.k + 32 && performance.now() > until) {
        w.k = k;
        w.n = n;
        return null;
      }
      const u = rand();
      const v = rand();
      const x = x0 + u * TILE;
      const z = z0 + v * TILE;
      const turn = Math.floor(rand() * 64);
      const fleck = rand();
      if (!this.grows(x, z, clear)) continue;
      const alive = 1 - smooth(0.25, 0.6, grassAt(x, z).soil);
      if (alive < 0.02) continue;
      const y = heightAt(x, z);
      if (look[Math.floor(v * CELLS) * CELLS + Math.floor(u * CELLS)] && this.built(x, y, z)) continue;
      const b = (Math.min(3, Math.floor(v * 4 + rand() * 0.6)) * 5 + Math.min(3, Math.floor(u * 4 + rand() * 0.6))) * 3;
      at[n * 4] = x - mx;
      at[n * 4 + 1] = y - 0.012 - my;
      at[n * 4 + 2] = z - mz;
      at[n * 4 + 3] = turn + ((k + 0.5) / PER_TILE) * 0.998; // which way it's turned, and its place in the queue for thinning out
      const tall = underGrass(x, z, base[b]!, base[b + 1]!, base[b + 2]!, tint, n * 4);
      grows[n * 2] = tall * 255;
      grows[n * 2 + 1] = alive * 255;
      tint[n * 4 + 3] = fleck * 255;
      n++;
    }
    this.work = null;
    const tile: Tile = { x: mx, y: my, z: mz, n, full, mesh: null, near: null, far: null };
    if (n) {
      const a = new InstancedBufferAttribute(at.slice(0, n * 4), 4);
      const b = new InstancedBufferAttribute(tint.slice(0, n * 4), 4, true);
      const c = new InstancedBufferAttribute(grows.slice(0, n * 2), 2, true);
      let tallest = 0;
      for (let i = 0; i < n; i++) tallest = Math.max(tallest, Math.abs(at[i * 4 + 1]!));
      const sphere = new Sphere(new Vector3(), Math.hypot(TILE * 0.72, tallest + 0.8));
      const make = (from: BufferGeometry) => {
        const g = new InstancedBufferGeometry();
        g.index = from.index;
        g.setAttribute('position', from.getAttribute('position'));
        g.setAttribute('normal', from.getAttribute('normal'));
        g.setAttribute('color', from.getAttribute('color'));
        g.setAttribute('tuft', a);
        g.setAttribute('tint', b);
        g.setAttribute('grows', c);
        g.boundingSphere = sphere;
        return g;
      };
      tile.near = make(this.tuft);
      tile.far = make(this.simple);
      const mesh = new Mesh<InstancedBufferGeometry>(tile.near, this.material);
      mesh.position.set(mx, my, mz);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      tile.mesh = mesh;
    }
    this.tiles.set(`${ix},${iz}`, tile);
    return tile;
  }

  /** Wild flowers in drifts, broad-leaved weeds and stones, as one mesh. */
  private wildPatch(ix: number, iz: number): Mesh | null {
    const rand = mulberry32((ix * 83492791) ^ (iz * 29423173));
    const pos: number[] = [];
    const rgb: number[] = [];
    const mx = (ix + 0.5) * WILD;
    const mz = (iz + 0.5) * WILD;
    const my = heightAt(mx, mz);
    const clear = distanceToRoad(mx, mz) > WILD;
    const plant = (x: number, z: number, what: (y: number) => void) => {
      if (!this.grows(x, z, clear)) return;
      const y = heightAt(x, z);
      if (this.built(x, y, z)) return;
      what(y - my);
    };
    // Flowers keep to patches: a few drifts, each of one or two kinds.
    for (let d = 0; d < 5; d++) {
      const cx = ix * WILD + rand() * WILD;
      const cz = iz * WILD + rand() * WILD;
      const g = grassAt(cx, cz);
      if (g.soil > 0.4) continue;
      const lawn = g.long < 0.2;
      const kind = lawn ? (rand() < 0.6 ? 0 : 1) : Math.floor(rand() * FLOWERS.length);
      const many = lawn ? 9 : 5 + Math.floor(rand() * 12);
      const spread = 0.8 + rand() * 2.4;
      for (let i = 0; i < many; i++) {
        const a = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * spread;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        const long = grassAt(x, z).long;
        plant(x, z, (y) => flower(pos, rgb, x - mx, y, z - mz, FLOWERS[kind]!, 0.09 + long * (0.24 + rand() * 0.2), rand));
      }
    }
    for (let i = 0; i < 16; i++) {
      const x = ix * WILD + rand() * WILD;
      const z = iz * WILD + rand() * WILD;
      const g = grassAt(x, z);
      const stony = g.soil > 0.25;
      const roll = rand();
      if (stony ? roll < 0.75 : roll < 0.12) plant(x, z, (y) => stone(pos, rgb, x - mx, y, z - mz, 0.03 + rand() * rand() * 0.13, rand));
      else if (roll < 0.62) plant(x, z, (y) => weed(pos, rgb, x - mx, y, z - mz, 0.1 + rand() * 0.14, rand));
    }
    if (!pos.length) return null;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3));
    const up = new Float32Array(pos.length);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    geo.setAttribute('normal', new BufferAttribute(up, 3));
    geo.computeBoundingSphere();
    const mesh = new Mesh(geo, this.wildMaterial);
    mesh.position.set(mx, my, mz);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    return mesh;
  }
}

/** The ground as it's drawn, counting the hill over the tunnel. */
const heightAt = (x: number, z: number): number => lidHeight(x, z) ?? drawnHeight(x, z);

/** Petals and middle: daisy, buttercup, poppy, cornflower, cow parsley, clover. */
const FLOWERS: { petal: Color; eye: Color; size: number; petals: number }[] = [
  { petal: new Color(0xf1efe6), eye: new Color(0xd9a92a), size: 0.022, petals: 6 },
  { petal: new Color(0xe8c22c), eye: new Color(0xb98a18), size: 0.018, petals: 5 },
  { petal: new Color(0xc23a22), eye: new Color(0x1f1712), size: 0.034, petals: 4 },
  { petal: new Color(0x5a6fc4), eye: new Color(0x3b3d86), size: 0.024, petals: 6 },
  { petal: new Color(0xe6e4d4), eye: new Color(0xcfd0b4), size: 0.05, petals: 6 },
  { petal: new Color(0xb487a8), eye: new Color(0xc9a6bd), size: 0.02, petals: 5 },
];
const STEM = new Color(0x55702c);
const LEAF = new Color(0x4f7030);
const LEAF_LIGHT = new Color(0x7c9447);

type V = [number, number, number];
function tri(pos: number[], rgb: number[], a: V, b: V, c: V, ca: Color, cb: Color, cc: Color): void {
  pos.push(...a, ...b, ...c);
  rgb.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
}

function flower(pos: number[], rgb: number[], x: number, y: number, z: number, f: (typeof FLOWERS)[number], h: number, rand: () => number): void {
  const lx = (rand() - 0.5) * h * 0.4;
  const lz = (rand() - 0.5) * h * 0.4;
  const top: V = [x + lx, y + h, z + lz];
  tri(pos, rgb, [x - 0.003, y, z], [x + 0.003, y, z], top, STEM, STEM, STEM);
  const tilt = 0.25 + rand() * 0.4;
  const face = rand() * Math.PI * 2;
  const s = f.size * (0.8 + rand() * 0.5);
  for (let i = 0; i < f.petals; i++) {
    const a = face + (i / f.petals) * Math.PI * 2;
    const w = (Math.PI / f.petals) * 0.92;
    const rim = (b: number): V => [top[0] + Math.cos(b) * s, top[1] + 0.004 + Math.cos(b - face) * s * tilt, top[2] + Math.sin(b) * s];
    tri(pos, rgb, top, rim(a - w), rim(a + w), f.eye, f.petal, f.petal);
  }
}

/** A rosette of broad leaves: dock, plantain. */
function weed(pos: number[], rgb: number[], x: number, y: number, z: number, s: number, rand: () => number): void {
  const n = 5 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.5;
    const l = s * (0.7 + rand() * 0.6);
    const up = l * (0.3 + rand() * 0.5);
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const w = l * 0.2;
    const mid = (k: number): V => [x + dx * l * 0.55 - dz * w * k, y + up * 0.85, z + dz * l * 0.55 + dx * w * k];
    const root: V = [x, y, z];
    const tip: V = [x + dx * l, y + up * 0.7, z + dz * l];
    tri(pos, rgb, root, mid(-1), mid(1), LEAF, LEAF, LEAF_LIGHT);
    tri(pos, rgb, mid(-1), tip, mid(1), LEAF, LEAF_LIGHT, LEAF_LIGHT);
  }
}

/** A stone half sunk in the ground. */
function stone(pos: number[], rgb: number[], x: number, y: number, z: number, s: number, rand: () => number): void {
  const g = 0.2 + rand() * 0.16;
  const n = 6;
  const ring = (r: number, h: number): V[] => Array.from({ length: n }, (_, i): V => {
    const a = (i / n) * Math.PI * 2 + r;
    const k = s * r * (0.8 + rand() * 0.4);
    return [x + Math.cos(a) * k, y + h * s, z + Math.sin(a) * k * 0.8];
  });
  const low = ring(1, -0.1);
  const high = ring(0.62, 0.45 + rand() * 0.2);
  const top: V = [x, y + s * 0.62, z];
  const shade = (k: number) => new Color(g * k, g * 0.96 * k, g * 0.86 * k);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const side = shade(0.5 + 0.35 * Math.abs(Math.cos(i)));
    tri(pos, rgb, low[i]!, low[j]!, high[i]!, side, side, side);
    tri(pos, rgb, high[i]!, low[j]!, high[j]!, side, side, side);
    const lit = shade(1 + (i % 2) * 0.12);
    tri(pos, rgb, high[i]!, high[j]!, top, lit, lit, lit);
  }
}

/** On the paving of the two blocks inside the downtown ring (the bank and its cellar stand on one of them). */
function onPlaza(x: number, z: number): boolean {
  return z > -258.4 && z < -201.8 && ((x > -103.4 && x < -51.8) || (x > -38.4 && x < 13.4));
}

/**
 * One tuft, a metre tall (the shader sets its real height): narrow blades
 * fanning out from the root, each bending over. `normal` isn't a normal: it's
 * which way across the blade is at each point, so the shader can set how wide
 * it is. With `bent`, a blade has a joint in it; without, it's one triangle.
 */
function tuftGeometry(blades: number, bent: boolean): BufferGeometry {
  const pos: number[] = [];
  const side: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + ((b * 5) % 7) * 0.31;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const h = 0.62 + ((b * 7) % 5) * 0.095;
    const lean = 0.16 + ((b * 3) % 4) * 0.085;
    // Where it comes out of the ground: tufts spread, so they run together.
    const r = 0.035 + ((b * 4) % 5) * 0.016;
    const at = (f: number, w: number) => {
      const out = r + lean * f * f;
      pos.push(dx * out, h * f, dz * out, dx * out, h * f, dz * out);
      side.push(-dz * w, 0, dx * w, dz * w, 0, -dx * w);
    };
    const i = pos.length / 3;
    at(0, 1);
    if (bent) {
      at(0.55, 0.8);
      idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2, i + 2, i + 3, i + 4);
    } else idx.push(i, i + 1, i + 2);
    const out = r + lean;
    pos.push(dx * out, h, dz * out);
    side.push(0, 0, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(side), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(pos.length).fill(1), 3));
  g.setIndex(idx);
  return g;
}
