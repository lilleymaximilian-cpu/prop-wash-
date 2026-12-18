import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';

import type { CollisionWorld } from '../physics/collision';
import { mulberry32 } from './builder';
import { distanceToRoad } from './roads';
import { FLAT_ZONES, FOREST, GATES, POWER_LINE, TUNNEL, type Spot } from './layout';
import { terrainHeight } from './terrain';
import { SHADOW_LAYER } from './sky';

const FOREST_TREES = 520;
const SCATTERED_TREES = 180;
/** No trees within this distance of the straight line between consecutive gates (m). */
const RACE_CORRIDOR = 7;
const MIN_SPACING = 4.2;

interface Tree {
  x: number;
  z: number;
  y: number;
  scale: number;
  pine: boolean;
}

/**
 * Trees as instanced meshes: one draw call each for trunks, pine canopies and
 * broadleaf canopies. Trunks and canopies all get colliders (cylinder + cone or ball).
 */
/** Size (m) of the squares the tree shadows are split into. */
const SHADOW_CELL = 60;

export function buildTrees(collision: CollisionWorld): Group {
  const trees = placeTrees();
  const pines = trees.filter((t) => t.pine);
  const broad = trees.filter((t) => !t.pine);

  const trunkGeo = new CylinderGeometry(0.18, 0.28, 1, 6).translate(0, 0.5, 0);
  const pineGeo = new ConeGeometry(1, 1, 8).translate(0, 0.5, 0);
  const broadGeo = new IcosahedronGeometry(1, 1);
  const trunks = new InstancedMesh(trunkGeo, new MeshLambertMaterial({ color: 0x5b4330 }), trees.length);
  const pineMesh = new InstancedMesh(pineGeo, new MeshLambertMaterial({ flatShading: true }), pines.length);
  const broadMesh = new InstancedMesh(broadGeo, new MeshLambertMaterial({ flatShading: true }), broad.length);

  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const rand = mulberry32(99);
  const c = new Color();

  trees.forEach((t, i) => {
    const trunkH = (t.pine ? 2.5 : 3.2) * t.scale;
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    m.compose(new Vector3(t.x, t.y - 0.3, t.z), q, new Vector3(t.scale, trunkH + 0.3, t.scale));
    trunks.setMatrixAt(i, m);
    collision.addCylinder(new Vector3(t.x, t.y, t.z), trunkH, 0.25 * t.scale);
  });

  pines.forEach((t, i) => {
    const base = 2.5 * t.scale;
    const h = 8 * t.scale;
    const r = 2.4 * t.scale;
    m.compose(new Vector3(t.x, t.y + base * 0.6, t.z), q.setFromAxisAngle(up, rand() * 6), new Vector3(r, h, r));
    pineMesh.setMatrixAt(i, m);
    pineMesh.setColorAt(i, c.setHSL(0.31 + rand() * 0.05, 0.45, 0.2 + rand() * 0.08));
    collision.addCone(new Vector3(t.x, t.y + base * 0.6, t.z), h, r * 0.85);
  });

  broad.forEach((t, i) => {
    const r = 3 * t.scale;
    const cy = t.y + 3.2 * t.scale + r * 0.7;
    m.compose(new Vector3(t.x, cy, t.z), q.setFromAxisAngle(up, rand() * 6), new Vector3(r, r * 0.85, r));
    broadMesh.setMatrixAt(i, m);
    broadMesh.setColorAt(i, c.setHSL(0.22 + rand() * 0.08, 0.45, 0.26 + rand() * 0.1));
    collision.addBall(new Vector3(t.x, cy, t.z), r * 0.85);
  });

  // Canopies cast shadows; trunks are thin enough to skip. The canopies drawn on
  // screen are one batch each for the whole map, but drawn into the shadow map
  // that way every tree on the map would be redrawn for shadows each frame. So
  // the shadows come from copies split into SHADOW_CELL squares, on a layer only
  // the sun's shadow camera sees: it skips the squares outside its 70 m reach.
  const group = new Group();
  group.add(trunks, pineMesh, broadMesh);
  for (const [mesh, list] of [[pineMesh, pines], [broadMesh, broad]] as const) {
    const cells = new Map<string, number[]>();
    list.forEach((t, i) => {
      const key = `${Math.floor(t.x / SHADOW_CELL)},${Math.floor(t.z / SHADOW_CELL)}`;
      const ids = cells.get(key);
      if (ids) ids.push(i);
      else cells.set(key, [i]);
    });
    for (const ids of cells.values()) {
      const caster = new InstancedMesh(mesh.geometry, mesh.material, ids.length);
      ids.forEach((id, k) => {
        mesh.getMatrixAt(id, m);
        caster.setMatrixAt(k, m);
      });
      caster.computeBoundingSphere();
      caster.castShadow = true;
      caster.layers.set(SHADOW_LAYER);
      group.add(caster);
    }
  }
  return group;
}

/** Deterministic placement: a dense forest disc plus scattered trees, with clearances. */
function placeTrees(): Tree[] {
  const rand = mulberry32(1234);
  const out: Tree[] = [];
  const tryPlace = (x: number, z: number) => {
    if (!isClear(x, z) || out.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < MIN_SPACING ** 2)) return;
    out.push({ x, z, y: terrainHeight(x, z), scale: 0.8 + rand() * 0.6, pine: rand() < 0.6 });
  };
  for (let i = 0; i < FOREST_TREES * 3 && out.length < FOREST_TREES; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * FOREST.radius;
    tryPlace(FOREST.x + Math.cos(a) * r, FOREST.z + Math.sin(a) * r);
  }
  const target = out.length + SCATTERED_TREES;
  for (let i = 0; i < SCATTERED_TREES * 4 && out.length < target; i++) {
    const a = rand() * Math.PI * 2;
    const r = 60 + rand() * 380;
    tryPlace(Math.cos(a) * r, Math.sin(a) * r);
  }
  return out;
}

function isClear(x: number, z: number): boolean {
  for (const zone of FLAT_ZONES) if (Math.hypot(x - zone.x, z - zone.z) < zone.radius + 6) return false;
  if (Math.abs(x - POWER_LINE.x) < 9) return false;
  if (distanceToRoad(x, z) < 4) return false;
  const [ax, az] = TUNNEL.a;
  const [bx, bz] = TUNNEL.b;
  if (distToSegment(x, z, { x: ax, z: az }, { x: bx, z: bz }) < 30) return false; // the tunnel embankment
  for (let i = 0; i < GATES.length; i++) {
    const a = GATES[i];
    const b = GATES[(i + 1) % GATES.length];
    if (a && b && distToSegment(x, z, a, b) < RACE_CORRIDOR) return false;
  }
  return true;
}

function distToSegment(x: number, z: number, a: Spot, b: Spot): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
}
