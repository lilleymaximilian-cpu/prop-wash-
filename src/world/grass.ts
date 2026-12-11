import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import type { CollisionWorld } from '../physics/collision';
import { graphicsPreset } from '../settings';
import { distanceToRoad } from './roads';
import { groundColour, terrainHeight } from './terrain';

/*
 * Grass you can see blades of, close round the camera: tufts of a few bent
 * blades each, dark at the root and lighter at the tip, coloured to match
 * the ground under them, swaying in a gusting breeze (in the vertex shader).
 * They're laid out in TILE-metre tiles, each worked out once (none on roads
 * and pavements, or where a floor, a slab or a building stands over the
 * ground) and kept, and the tiles within the quality preset's `grass`
 * radius are drawn as one instanced mesh, rebuilt when the camera moves
 * into a new tile. Tufts thin out and shrink towards the edge of the radius,
 * so there's no hard line. Off on Low quality, and up high where it can't be seen.
 */

const TILE = 12;
/** Tufts per tile (at full density). */
const PER_TILE = 400;
/** Above this height over the ground, the camera can't make out blades. */
const SHOW_BELOW = 45;
const CAPACITY = 70000;

interface Tile {
  /** x, y, z, yaw, scale, r, g, b per tuft. */
  data: Float32Array;
  n: number;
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
  private readonly mesh: InstancedMesh;
  private readonly tiles = new Map<string, Tile>();
  private centre = '';
  private radius = -1;
  private readonly time = { value: 0 };

  constructor(
    scene: Scene,
    private readonly collision: CollisionWorld,
  ) {
    const mat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            // Sway: more at the tip (local y), in gusts rolling across the field; shrink away at the edge.
            vec3 root = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float gust = 0.6 + 0.4 * sin(uTime * 0.7 + root.x * 0.05 + root.z * 0.03);
            float bend = transformed.y * transformed.y * gust;
            float phase = uTime * 2.1 + root.x * 0.37 + root.z * 0.23;
            vec3 local = vec3(sin(phase) * 0.9 + 0.6, 0.0, cos(phase * 0.8) * 0.5 + 0.3) * bend * 0.35;
            transformed += (inverse(mat3(instanceMatrix)) * local);
          }`,
        );
    };
    this.mesh = new InstancedMesh(tuftGeometry(), mat, CAPACITY);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.receiveShadow = true;
    this.mesh.setColorAt(0, new Color());
    scene.add(this.mesh);
  }

  update(time: number, camera: Vector3): void {
    this.time.value = time;
    const radius = graphicsPreset().grass;
    const high = camera.y - terrainHeight(camera.x, camera.z) > SHOW_BELOW;
    this.mesh.visible = radius > 0 && !high;
    if (!this.mesh.visible) return;
    const cx = Math.floor(camera.x / TILE);
    const cz = Math.floor(camera.z / TILE);
    const key = `${cx},${cz}`;
    if (key === this.centre && radius === this.radius) return;
    this.centre = key;
    this.radius = radius;
    this.rebuild(camera, radius);
  }

  private rebuild(camera: Vector3, radius: number): void {
    const reach = Math.ceil(radius / TILE);
    const cx = Math.floor(camera.x / TILE);
    const cz = Math.floor(camera.z / TILE);
    let n = 0;
    for (let ix = cx - reach; ix <= cx + reach; ix++) {
      for (let iz = cz - reach; iz <= cz + reach; iz++) {
        // Tile centre within the radius (plus half a tile).
        const tx = (ix + 0.5) * TILE;
        const tz = (iz + 0.5) * TILE;
        if (Math.hypot(tx - camera.x, tz - camera.z) > radius + TILE * 0.7) continue;
        const tile = this.tile(ix, iz);
        const d = tile.data;
        for (let k = 0; k < tile.n && n < CAPACITY; k++) {
          const o = k * 8;
          const x = d[o]!;
          const z = d[o + 2]!;
          const dist = Math.hypot(x - camera.x, z - camera.z);
          // Thin out towards the edge (each tuft has its own cut-off), and shrink a little.
          const edge = dist / radius;
          if (edge > 1 || (edge > 0.6 && (k * 0.618) % 1 < (edge - 0.6) * 2.5)) continue;
          const s = d[o + 4]! * (1 - 0.4 * Math.max(0, edge - 0.5));
          pos.set(x, d[o + 1]!, z);
          q.setFromAxisAngle(UP, d[o + 3]!);
          m.compose(pos, q, scl.set(s, s * (0.8 + ((k * 0.37) % 0.4)), s));
          this.mesh.setMatrixAt(n, m);
          this.mesh.setColorAt(n, col.setRGB(d[o + 5]!, d[o + 6]!, d[o + 7]!));
          n++;
        }
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    // Forget tiles well out of reach.
    if (this.tiles.size > 900) {
      for (const [k, _] of this.tiles) {
        const [x, z] = k.split(',').map(Number) as [number, number];
        if (Math.abs(x - cx) > reach + 4 || Math.abs(z - cz) > reach + 4) this.tiles.delete(k);
      }
    }
  }

  /** The tufts in tile (ix, iz), worked out the first time it's needed. */
  private tile(ix: number, iz: number): Tile {
    const key = `${ix},${iz}`;
    const have = this.tiles.get(key);
    if (have) return have;
    const data = new Float32Array(PER_TILE * 8);
    let n = 0;
    // A cheap check first: the whole tile well clear of any road?
    const cx = (ix + 0.5) * TILE;
    const cz = (iz + 0.5) * TILE;
    const clear = distanceToRoad(cx, cz) > TILE;
    let seed = (ix * 73856093) ^ (iz * 19349663);
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) | 0;
      return ((seed >>> 0) % 100000) / 100000;
    };
    for (let k = 0; k < PER_TILE; k++) {
      const x = ix * TILE + rand() * TILE;
      const z = iz * TILE + rand() * TILE;
      const yaw = rand() * Math.PI * 2;
      const size = 0.55 + rand() * 0.45;
      const tint = rand();
      if (!clear && distanceToRoad(x, z) < 0.4) continue;
      const y = terrainHeight(x, z);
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
    const tile = { data, n };
    this.tiles.set(key, tile);
    return tile;
  }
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
