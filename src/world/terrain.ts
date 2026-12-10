import {
  BufferAttribute,
  CanvasTexture,
  Color,
  LinearMipmapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  RepeatWrapping,
  type WebGLRenderer,
} from 'three';
import type { CollisionWorld } from '../physics/collision';
import { FLAT_ZONES, FOREST, TUNNEL, type FlatZone } from './layout';

/** Terrain spans ±SIZE/2 on X and Z. */
const SIZE = 1400;
/** Grid cells per side (5 m cells). */
const SEGMENTS = 280;
/** Width of the blend from a flat zone back to natural terrain (m). */
const ZONE_BLEND = 25;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Natural rolling hills, plus a ring of higher hills around the edge of the map. */
function naturalHeight(x: number, z: number): number {
  let h =
    5 * Math.sin(x / 95 + 1.3) * Math.cos(z / 80 + 0.4) +
    3 * Math.sin((x + z) / 55 + 2.1) +
    1.4 * Math.sin(x / 23 - z / 31) * Math.cos(z / 27);
  h += smoothstep(380, 620, Math.hypot(x, z)) * 65;
  return h;
}

/**
 * Each zone's level is the ground height at its centre after the zones before it
 * are applied, so a small zone inside a big one (a gate inside the spawn area or
 * the warehouse) sits at the big zone's level instead of making a bump.
 */
const zoneHeights = new Map<FlatZone, number>();
for (const zone of FLAT_ZONES) zoneHeights.set(zone, heightWithZones(zone.x, zone.z, zoneHeights));

function heightWithZones(x: number, z: number, levels: Map<FlatZone, number>): number {
  let h = naturalHeight(x, z);
  for (const [zone, level] of levels) {
    const w = 1 - smoothstep(zone.radius, zone.radius + ZONE_BLEND, Math.hypot(x - zone.x, z - zone.z));
    if (w > 0) h += (level - h) * w;
  }
  return h;
}

/**
 * The tunnel's strip: the ground between its portals is graded to a straight
 * line from the height at one portal to the height at the other, so the road
 * through it runs straight and even, blending back to the land around it.
 */
const STRIP_BLEND = 20;
const stripA = heightWithZones(TUNNEL.a[0], TUNNEL.a[1], zoneHeights);
const stripB = heightWithZones(TUNNEL.b[0], TUNNEL.b[1], zoneHeights);

/** Height of the graded tunnel line at fraction t (0 = west portal, 1 = east portal). */
export function tunnelLevel(t: number): number {
  return stripA + (stripB - stripA) * Math.min(1, Math.max(0, t));
}

/** Ground height at (x, z), including flattened zones. Use this to place anything on the ground. */
export function terrainHeight(x: number, z: number): number {
  const h = heightWithZones(x, z, zoneHeights);
  const [ax, az] = TUNNEL.a;
  const dx = TUNNEL.b[0] - ax;
  const dz = TUNNEL.b[1] - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz));
  const w = 1 - smoothstep(TUNNEL.halfWidth, TUNNEL.halfWidth + STRIP_BLEND, d);
  return w > 0 ? h + (tunnelLevel(t) - h) * w : h;
}

/** Builds the ground mesh and its matching triangle-mesh collider. */
export function buildTerrain(renderer: WebGLRenderer, collision: CollisionWorld): Mesh {
  const geo = new PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  // Muted, dry olive tones for a military-training-ground look.
  const grass = new Color(0x5f7038);
  const dry = new Color(0x948a5c);
  const dark = new Color(0x3d5129);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    // Patchy colour: drier on high ground, darker under the forest.
    const patch = 0.5 + 0.5 * Math.sin(x / 17 + Math.cos(z / 13)) * Math.cos(z / 19 - x / 29);
    c.copy(grass).lerp(dry, Math.min(1, Math.max(0, y / 40)) * 0.8 + patch * 0.2);
    const inForest = 1 - smoothstep(FOREST.radius * 0.6, FOREST.radius * 1.2, Math.hypot(x - FOREST.x, z - FOREST.z));
    c.lerp(dark, inForest * 0.7);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const tex = new CanvasTexture(grassCanvas());
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(SIZE / 6, SIZE / 6);
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const mesh = new Mesh(geo, new MeshLambertMaterial({ map: tex, vertexColors: true }));
  mesh.receiveShadow = true;

  const index = geo.getIndex();
  if (!index) throw new Error('terrain geometry has no index');
  collision.addTrimesh(new Float32Array(pos.array), new Uint32Array(index.array));
  return mesh;
}

/** Light speckled texture tile; the vertex colours supply the actual green. */
function grassCanvas(): HTMLCanvasElement {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 2500; i++) {
    const v = 150 + Math.floor(Math.random() * 105);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * size, Math.random() * size, 2, 3);
  }
  return cv;
}
