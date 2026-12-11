import { CatmullRomCurve3, Mesh, MeshLambertMaterial, TubeGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CollisionWorld } from '../../physics/collision';
import type { StaticBuilder } from '../builder';
import { POWER_LINE } from '../layout';
import { distanceToRoad } from '../roads';
import { terrainHeight } from '../terrain';

const POLE_H = 11;
const ARM_Y = 10.2;
/** Cable offsets across the crossarm (m). */
const CABLES = [-1.3, 0, 1.3];
/** How far each cable dips at mid-span (m). */
const SAG = 1.8;
/** Points per span used to model the sag (render and collision). */
const SEGMENTS = 10;
const CABLE_RADIUS = 0.03;
/** Collision radius is a bit fatter than the visible cable, so brushing one counts. */
const CABLE_HIT_RADIUS = 0.06;

/**
 * A run of wooden power poles along Z, with three sagging cables between each
 * pair. Poles and crossarms go into the shared builder; cables are their own
 * mesh, with a chain of thin capsule colliders following the sag.
 */
export function buildPowerLines(b: StaticBuilder, collision: CollisionWorld): Mesh {
  const tops: Vector3[] = [];
  for (let z0 = POWER_LINE.zStart; z0 <= POWER_LINE.zEnd; z0 += POWER_LINE.span) {
    // A pole that would stand in a road or on its pavement moves along the line until it's clear.
    let z = z0;
    for (let k = 1; k < 16 && distanceToRoad(POWER_LINE.x, z) < 1.5; k++) z = z0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.5;
    const y = terrainHeight(POWER_LINE.x, z);
    b.setFrame(POWER_LINE.x, y, z);
    b.cylinder(0, -0.5, 0, 0.16, POLE_H + 0.5, 0x6b4f35, { jitter: 0.15 });
    b.box(0, ARM_Y, 0, 3.2, 0.18, 0.18, 0x5b4330);
    for (const x of CABLES) b.box(x, ARM_Y + 0.15, 0, 0.1, 0.25, 0.1, 0x8fa3ad, { collide: false });
    tops.push(new Vector3(POWER_LINE.x, y + ARM_Y + 0.28, z));
  }

  const tubes: BufferGeometry[] = [];
  for (let i = 0; i < tops.length - 1; i++) {
    const a = tops[i];
    const c = tops[i + 1];
    if (!a || !c) continue;
    for (const dx of CABLES) {
      // Parabolic sag between the two attachment points.
      const pts: Vector3[] = [];
      for (let k = 0; k <= SEGMENTS; k++) {
        const t = k / SEGMENTS;
        const p = new Vector3().lerpVectors(a, c, t);
        p.x += dx;
        p.y -= SAG * 4 * t * (1 - t);
        pts.push(p);
      }
      tubes.push(new TubeGeometry(new CatmullRomCurve3(pts), SEGMENTS * 2, CABLE_RADIUS, 4, false));
      for (let k = 0; k < SEGMENTS; k++) {
        const p0 = pts[k];
        const p1 = pts[k + 1];
        if (p0 && p1) collision.addCapsule(p0, p1, CABLE_HIT_RADIUS);
      }
    }
  }
  const merged = mergeGeometries(tubes);
  if (!merged) throw new Error('power lines: no cables');
  return new Mesh(merged, new MeshLambertMaterial({ color: 0x23262a }));
}
