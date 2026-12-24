import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import type { CollisionWorld } from '../physics/collision';
import { graphicsPreset } from '../settings';
import { distanceToRoad, onLaidYard } from './roads';
import { onYard } from './countryside';
import { groundColour, surfaceHeight, terrainHeight } from './terrain';

/*
 * Grass you can see blades of, close round the camera: tufts of a few bent
 * blades each, dark at the root and lighter at the tip, coloured to match
 * the ground under them, swaying in a gusting breeze (in the vertex shader).
 * They're laid out in TILE-metre tiles, each worked out once (none on roads
 * and pavements, or where a floor, a slab or a building stands over the
 * ground) and kept as its own small instanced mesh, so tiles off screen
 * aren't drawn. Tiles come and go as the camera moves (a couple of new ones
 * worked out per frame, nearest first, so moving fast doesn't stall a
 * frame). Tufts thin out and shrink towards the edge of the quality preset's
 * `grass` radius, worked out on the graphics card, so there's no hard line.
 * Off on Low quality, and up high where it can't be seen.
 */

const TILE = 12;
/** Tufts per tile (at full density). */
const PER_TILE = 400;
/** Above this height over the ground, the camera can't make out blades. */
const SHOW_BELOW = 45;
/** Time (ms) a frame may spend working out new tiles (a tile can be spread over several frames). */
const NEW_BUDGET_MS = 1.5;

interface Tile {
  /** x, y, z, yaw, scale, r, g, b per tuft. */
  data: Float32Array;
  n: number;
  /** Its tufts, ready to draw (null when it has none). */
  mesh: InstancedMesh | null;
}

const m = new Matrix4();
const q = new Quaternion();
const pos = new Vector3();
const scl = new Vector3();
const UP = new Vector3(0, 1, 0);
const col = new Color();
const probe = new Vector3();
const DOWN = new Vector3(0, -1, 0);

export class Grass {
  readonly group = new Group();
  private readonly geometry = tuftGeometry();
  private readonly material: MeshLambertMaterial;
  private readonly tiles = new Map<string, Tile>();
  /** Tiles in the group now. */
  private readonly shown = new Set<Tile>();
  private centre = '';
  private radius = -1;
  /** Still to be worked out round the current centre. */
  private pending = false;
  /** The tile being worked out, and how far it's got. */
  private work: { ix: number; iz: number; k: number; n: number; seed: number; clear: boolean; data: Float32Array } | null = null;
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
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uRadius;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec3 root = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          // Thin out towards the edge of the radius (each tuft has its own cut-off) and shrink a little.
          float edge = length(root.xz - cameraPosition.xz) / uRadius;
          float cut = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
          if (edge > 1.0 || (edge > 0.6 && cut < (edge - 0.6) * 2.5)) transformed = vec3(0.0);
          transformed *= 1.0 - 0.4 * max(0.0, edge - 0.5);
          // Sway: more at the tip (local y), in gusts rolling across the field (added in world space below).
          float gust = 0.6 + 0.4 * sin(uTime * 0.7 + root.x * 0.05 + root.z * 0.03);
          float swayPhase = uTime * 2.1 + root.x * 0.37 + root.z * 0.23;
          vec3 sway = vec3(sin(swayPhase) * 0.9 + 0.6, 0.0, cos(swayPhase * 0.8) * 0.5 + 0.3) * transformed.y * transformed.y * gust * 0.35;`,
        )
        .replace('mvPosition = instanceMatrix * mvPosition;', 'mvPosition = instanceMatrix * mvPosition;\n\tmvPosition.xyz += sway;');
    };
    this.material = mat;
    this.group.matrixAutoUpdate = false;
    scene.add(this.group);
  }

  update(time: number, camera: Vector3): void {
    this.time.value = time;
    const radius = graphicsPreset().grass;
    const high = camera.y - terrainHeight(camera.x, camera.z) > SHOW_BELOW;
    this.group.visible = radius > 0 && !high;
    if (!this.group.visible) return;
    this.reach.value = radius;
    const cx = Math.floor(camera.x / TILE);
    const cz = Math.floor(camera.z / TILE);
    const key = `${cx},${cz}`;
    if (key === this.centre && radius === this.radius && !this.pending) return;
    this.centre = key;
    this.radius = radius;
    this.refresh(camera, radius);
  }

  /** Show the tiles within reach of the camera (working out a few new ones), hide the rest. */
  private refresh(camera: Vector3, radius: number): void {
    const reach = Math.ceil(radius / TILE);
    const cx = Math.floor(camera.x / TILE);
    const cz = Math.floor(camera.z / TILE);
    const want: { ix: number; iz: number; d: number }[] = [];
    for (let ix = cx - reach; ix <= cx + reach; ix++) {
      for (let iz = cz - reach; iz <= cz + reach; iz++) {
        // Tile centre within the radius (plus most of a tile).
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
      if (!tile) {
        // Out of time this frame: the rest (or the rest of this tile) next frame.
        tile = this.pending ? undefined : (this.tile(w.ix, w.iz, start + NEW_BUDGET_MS) ?? undefined);
        if (!tile) {
          this.pending = true;
          continue;
        }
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
    if (this.tiles.size > 900) {
      for (const [k, tile] of this.tiles) {
        const [x, z] = k.split(',').map(Number) as [number, number];
        if (Math.abs(x - cx) <= reach + 4 && Math.abs(z - cz) <= reach + 4) continue;
        tile.mesh?.dispose();
        this.tiles.delete(k);
      }
    }
  }

  /** A tile's tufts as an instanced mesh of its own, so it's skipped when off screen. */
  private meshFor(data: Float32Array, n: number): InstancedMesh | null {
    if (n === 0) return null;
    const mesh = new InstancedMesh(this.geometry, this.material, n);
    for (let k = 0; k < n; k++) {
      const o = k * 8;
      const s = data[o + 4]!;
      pos.set(data[o]!, data[o + 1]!, data[o + 2]!);
      q.setFromAxisAngle(UP, data[o + 3]!);
      m.compose(pos, q, scl.set(s, s * (0.8 + ((k * 0.37) % 0.4)), s));
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, col.setRGB(data[o + 5]!, data[o + 6]!, data[o + 7]!));
    }
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /** The tufts in tile (ix, iz), worked out the first time it's needed. Null when time ran out: it carries on where it stopped next time. */
  private tile(ix: number, iz: number, until: number): Tile | null {
    const key = `${ix},${iz}`;
    const have = this.tiles.get(key);
    if (have) return have;
    let w = this.work;
    if (!w || w.ix !== ix || w.iz !== iz) {
      // A cheap check first: the whole tile well clear of any road?
      const cx = (ix + 0.5) * TILE;
      const cz = (iz + 0.5) * TILE;
      const clear = distanceToRoad(cx, cz) > TILE;
      w = this.work = { ix, iz, k: 0, n: 0, seed: (ix * 73856093) ^ (iz * 19349663), clear, data: new Float32Array(PER_TILE * 8) };
    }
    const { clear, data } = w;
    let { n, seed } = w;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) | 0;
      return ((seed >>> 0) % 100000) / 100000;
    };
    for (let k = w.k; k < PER_TILE; k++) {
      if (k % 40 === 39 && k > w.k + 40 && performance.now() > until) {
        Object.assign(w, { k, n, seed });
        return null;
      }
      const x = ix * TILE + rand() * TILE;
      const z = iz * TILE + rand() * TILE;
      const yaw = rand() * Math.PI * 2;
      const size = 0.55 + rand() * 0.45;
      const tint = rand();
      if (!clear && distanceToRoad(x, z) < 0.4) continue;
      if (onYard(x, z) || onLaidYard(x, z) || onPlaza(x, z)) continue;
      const y = surfaceHeight(x, z);
      // Something built over the ground here (a floor, a slab, a wall)? No grass.
      probe.set(x, y + 3, z);
      const hit = this.collision.rayStatic(probe, DOWN, 3.5);
      if (hit !== null && probe.y - hit > y + 0.06) continue;
      groundColour(x, z, y, col);
      // A little lighter than the ground, some yellower, some greener.
      col.multiplyScalar(1.12 + tint * 0.3);
      if (tint < 0.15) col.lerp(new Color(0xa89a58), 0.35);
      const o = n * 8;
      data.set([x, y - 0.02, z, yaw, size, col.r, col.g, col.b], o);
      n++;
    }
    const tile = { data, n, mesh: this.meshFor(data, n) };
    this.tiles.set(key, tile);
    this.work = null;
    return tile;
  }
}

/** On the paving of the two blocks inside the downtown ring (the bank and its cellar stand on one of them). */
function onPlaza(x: number, z: number): boolean {
  return z > -258.4 && z < -201.8 && ((x > -103.4 && x < -51.8) || (x > -38.4 && x < 13.4));
}

/**
 * One tuft (about 0.3 m tall at scale 1): five narrow blades fanning out
 * from the root, each bending over a little, coloured dark at the root to
 * light at the tip (multiplied by each tuft's colour).
 */
function tuftGeometry(): BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  const blades = 5;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + b * 0.7;
    const lean = 0.25 + (b % 3) * 0.12;
    const h = 0.22 + ((b * 7) % 5) * 0.03;
    const w = 0.022;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    // Across the blade (perpendicular to its lean).
    const px = -dz * w;
    const pz = dx * w;
    const ox = dx * 0.03;
    const oz = dz * 0.03;
    const mid = [ox + dx * lean * h * 0.35, h * 0.55, oz + dz * lean * h * 0.35];
    const tip = [ox + dx * lean * h, h, oz + dz * lean * h];
    const root = [ox, 0, oz];
    // Two quads up to the middle, a point to the tip.
    const quad = (a0: number[], a1: number[], wa: number, wb: number, ca: number, cb: number) => {
      const v = [
        [a0[0]! - px * wa, a0[1]!, a0[2]! - pz * wa, ca],
        [a0[0]! + px * wa, a0[1]!, a0[2]! + pz * wa, ca],
        [a1[0]! + px * wb, a1[1]!, a1[2]! + pz * wb, cb],
        [a1[0]! - px * wb, a1[1]!, a1[2]! - pz * wb, cb],
      ];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const p = v[i]!;
        positions.push(p[0]!, p[1]!, p[2]!);
        colours.push(p[3]! * 0.92, p[3]!, p[3]! * 0.8);
      }
    };
    quad(root, mid, 1, 0.75, 0.7, 0.92);
    positions.push(mid[0]! - px * 0.75, mid[1]!, mid[2]! - pz * 0.75, mid[0]! + px * 0.75, mid[1]!, mid[2]! + pz * 0.75, tip[0]!, tip[1]!, tip[2]!);
    colours.push(0.85, 0.92, 0.74, 0.85, 0.92, 0.74, 1.12, 1.18, 0.92);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
  g.computeVertexNormals();
  // Blades lit as if facing up, so both sides look the same in the sun.
  const nrm = g.getAttribute('normal') as BufferAttribute;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
  return g;
}
