import { Vector3 } from 'three';
import { config } from '../config';
import type { CollisionWorld } from './collision';
import type { Drone } from './drone';

const tangent = new Vector3();
const kick = new Vector3();

/** What the drone touched this step. */
export interface Contact {
  /** Impact speed into the surface (m/s); 0 if nothing was hit or it was moving away. */
  impact: number;
  /** Collider handle touched, or −1 for none. */
  collider: number;
}
const contact: Contact = { impact: 0, collider: -1 };

/**
 * Run after each drone.step(): sweep the step's motion against the world and,
 * on contact, stop the drone at the surface and bounce it.
 *
 * Returns the impact speed into the surface and what was touched. Only the
 * normal component of velocity counts, so scraping along a wall is gentler
 * than hitting it head-on. The caller decides whether that's a crash (or,
 * carrying a bomb, a detonation). The returned object is reused each call.
 */
export function resolveCollisions(drone: Drone, prevPos: Vector3, world: CollisionWorld, dt: number): Contact {
  const c = config.crash;
  const s = drone.state;
  contact.impact = 0;
  contact.collider = -1;
  const hit = world.sweep(prevPos, s.pos, s.quat);
  if (!hit) return contact;
  contact.collider = hit.collider;

  // Move back to the point of contact. The rest of this 2 ms step's motion is dropped.
  s.pos.lerpVectors(prevPos, s.pos, hit.toi);

  const n = hit.normal;
  const vn = s.vel.dot(n);
  if (vn >= 0) return contact; // already moving away
  const impact = -vn;
  contact.impact = impact;

  // Normal: cancel the inward velocity and bounce back a fraction of it.
  // Below `restSpeed` there's no bounce, so the drone can sit still on the ground.
  const e = impact > c.restSpeed ? c.restitution : 0;
  s.vel.addScaledVector(n, impact * (1 + e));

  // Tangent: Coulomb friction. The sideways speed lost is proportional to how
  // hard we pressed into the surface, so resting on the ground decelerates
  // at μ·g and a hard hit scrubs off a lot of sideways speed.
  tangent.copy(s.vel).addScaledVector(n, -s.vel.dot(n));
  const vt = tangent.length();
  if (vt > 0) s.vel.addScaledVector(tangent, -Math.min(1, (c.friction * impact * (1 + e)) / vt));

  // A real bump knocks the quad off its attitude: add a tumble proportional to the hit.
  if (impact > c.restSpeed) {
    kick.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    s.omega.addScaledVector(kick, impact * c.spinKick);
  }

  // Disarmed and touching something: stop spinning so it settles.
  if (!drone.armed) s.omega.multiplyScalar(Math.exp(-c.contactSpinDamping * dt));
  return contact;
}
