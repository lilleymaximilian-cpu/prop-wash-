import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { ROADS, type Road } from './layout';
import { terrainHeight } from './terrain';

/** Distance between cross-sections along a road (m). Half the terrain cell, so roads hug the ground. */
const STEP = 2.5;
/** Texture repeats every this many metres along the road. */
const TILE = 10;
/** Height above the terrain, so the road never flickers into the ground. */
const LIFT = 0.1;

/**
 * Roads as textured ribbons laid over the terrain. They're visual only: the
 * terrain underneath does the colliding, so landing on a road just works.
 */
export function buildRoads(renderer: WebGLRenderer): Group {
  const asphalt = roadMaterial(renderer, false);
  const dirt = roadMaterial(renderer, true);
  const group = new Group();
  ROADS.forEach((road, i) => {
    const mesh = new Mesh(ribbon(road, LIFT + i * 0.01), road.dirt ? dirt : asphalt);
    mesh.receiveShadow = true;
    group.add(mesh);
  });
  return group;
}

/** Smooth the polyline, then build a strip: two vertices (left/right edge) per cross-section. */
function ribbon(road: Road, lift: number): BufferGeometry {
  const curve = new CatmullRomCurve3(road.points.map(([x, z]) => new Vector3(x, 0, z)));
  const n = Math.max(2, Math.ceil(curve.getLength() / STEP));
  const pts = curve.getSpacedPoints(n);
  const pos = new Float32Array((n + 1) * 6);
  const uv = new Float32Array((n + 1) * 4);
  const idx: number[] = [];
  let along = 0;
  for (let i = 0; i <= n; i++) {
    const p = pts[i] ?? new Vector3();
    const prev = pts[Math.max(0, i - 1)] ?? p;
    const next = pts[Math.min(n, i + 1)] ?? p;
    const dir = new Vector3().subVectors(next, prev).setY(0).normalize();
    const side = new Vector3(-dir.z, 0, dir.x).multiplyScalar(road.width / 2);
    if (i > 0) along += p.distanceTo(prev);
    for (const [k, s] of [[0, -1], [1, 1]] as const) {
      const x = p.x + side.x * s;
      const z = p.z + side.z * s;
      pos.set([x, terrainHeight(x, z) + lift, z], (i * 2 + k) * 3);
      uv.set([k, along / TILE], (i * 2 + k) * 2);
    }
    // Counter-clockwise seen from above, so the faces point up.
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function roadMaterial(renderer: WebGLRenderer, dirt: boolean): MeshLambertMaterial {
  const tex = new CanvasTexture(dirt ? dirtCanvas() : asphaltCanvas());
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // polygonOffset pulls the road towards the camera in the depth test, as a second guard against z-fighting.
  return new MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

/** One road tile: worn asphalt, faded edge lines, a dashed centre line. */
function asphaltCanvas(): HTMLCanvasElement {
  const [cv, g] = canvas(128, 512);
  g.fillStyle = '#4a4a48';
  g.fillRect(0, 0, 128, 512);
  speckle(g, 128, 512, 2200, 50, 100);
  g.fillStyle = 'rgba(220,220,210,0.75)';
  g.fillRect(6, 0, 4, 512);
  g.fillRect(118, 0, 4, 512);
  g.fillStyle = 'rgba(225,200,90,0.8)';
  g.fillRect(62, 0, 4, 250);
  return cv;
}

/** One dirt-track tile: packed earth with two tyre ruts. */
function dirtCanvas(): HTMLCanvasElement {
  const [cv, g] = canvas(128, 512);
  g.fillStyle = '#7a6347';
  g.fillRect(0, 0, 128, 512);
  speckle(g, 128, 512, 2500, 80, 140);
  g.fillStyle = 'rgba(70,55,38,0.55)';
  g.fillRect(24, 0, 18, 512);
  g.fillRect(86, 0, 18, 512);
  return cv;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return [cv, g];
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, count: number, lo: number, hi: number): void {
  for (let i = 0; i < count; i++) {
    const v = lo + Math.floor(Math.random() * (hi - lo));
    g.fillStyle = `rgb(${v},${v},${v - 6})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

/** Distance from (x, z) to the nearest road centreline, minus that road's half-width (≤ 0 = on the road). */
export function distanceToRoad(x: number, z: number): number {
  let best = Infinity;
  for (const road of ROADS) {
    for (let i = 0; i < road.points.length - 1; i++) {
      const [ax, az] = road.points[i] ?? [0, 0];
      const [bx, bz] = road.points[i + 1] ?? [0, 0];
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)) - road.width / 2);
    }
  }
  return best;
}
