import { config } from '../config';
import type { Drone } from './drone';

/**
 * Flat ground at y = 0, for the test arena. Keeps the drone from falling
 * through the floor and lets it rest and slide; it does no crash detection.
 * (Stage 3 replaces this with Rapier collision against all world geometry.)
 */
export function resolveFlatGround(drone: Drone, dt: number): void {
  const s = drone.state;
  const floor = config.drone.groundClearance;
  if (s.pos.y > floor) return;
  s.pos.y = floor;
  if (s.vel.y < 0) s.vel.y = 0;
  // Friction: sliding and spinning die out while in contact.
  const k = Math.exp(-config.drone.groundFriction * dt);
  s.vel.x *= k;
  s.vel.z *= k;
  if (!drone.armed) s.omega.multiplyScalar(k);
}
