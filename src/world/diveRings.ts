import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import type { CollisionWorld } from '../physics/collision';
import { terrainHeight } from './terrain';

/*
 * The dive tower: a column of floating rings stacked high above the forest
 * for practising FPV dives. Each ring lies flat, so you drop straight down
 * through the middle of the stack; they glow red and turn green as you pass
 * through them. The bottom ring hangs well clear of the treetops, so there's
 * room to pull out of the dive underneath. A little launch pad floats beside
 * the top ring to start from. Rings don't collide: a clipped edge is a miss,
 * not a crash.
 */

/** Where the stack stands: over the western half of the forest, clear of the combat clearing. */
export const DIVE = { x: -128, z: 138 };
const RINGS = 9;
/** Ring radius to the middle of the tube, and the tube's radius (m). */
const R = 3.6;
const TUBE = 0.24;
/** Height of the bottom ring over the highest ground beneath it, and the gap between rings (m). */
const BOTTOM = 40;
const GAP = 13;
/** How long after the last ring passed the stack resets to red (s). */
const RESET_SEC = 6;

const RED = 0xff2a2a;
const GREEN = 0x2aff5a;

export interface DiveEvent {
  /** Rings passed so far this dive, and how many there are. */
  passed: number;
  total: number;
  /** Set when the bottom ring is passed: the time from the first ring (s), and the best. */
  time?: number;
  best?: number;
}

export class DiveRings {
  readonly group = new Group();
  /** Ring heights, top first. */
  private readonly heights: number[] = [];
  private readonly mats: MeshBasicMaterial[] = [];
  private readonly passed: boolean[] = [];
  private startAt: number | null = null;
  private lastAt = 0;
  best: number | null = null;
  /** The launch pad's top, for a spawn point. */
  readonly pad: Vector3;

  constructor(collision: CollisionWorld) {
    // The highest ground under the whole stack and its pull-out room.
    let ground = -Infinity;
    for (let dx = -30; dx <= 30; dx += 6) for (let dz = -30; dz <= 30; dz += 6) ground = Math.max(ground, terrainHeight(DIVE.x + dx, DIVE.z + dz));
    const bottom = ground + BOTTOM;
    const geo = new TorusGeometry(R, TUBE, 12, 56);
    const glowGeo = new TorusGeometry(R, TUBE * 2.4, 8, 56);
    for (let i = 0; i < RINGS; i++) {
      const y = bottom + (RINGS - 1 - i) * GAP;
      this.heights.push(y);
      const mat = new MeshBasicMaterial({ color: RED, toneMapped: false });
      const ring = new Mesh(geo, mat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(DIVE.x, y, DIVE.z);
      this.group.add(ring);
      // A soft halo so the stack reads from far off and at night.
      const glow = new Mesh(glowGeo, new MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false }));
      glow.rotation.x = Math.PI / 2;
      glow.position.copy(ring.position);
      glow.renderOrder = 1;
      this.group.add(glow);
      this.mats.push(mat, glow.material as MeshBasicMaterial);
      this.passed.push(false);
    }
    // The launch pad: a small floating deck off to one side of the top ring, lit round its edge.
    const top = this.heights[0]! + 8;
    this.pad = new Vector3(DIVE.x + 10, top, DIVE.z);
    const deck = new Mesh(new BoxGeometry(3.2, 0.3, 3.2), new MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.5, roughness: 0.5 }));
    deck.position.set(this.pad.x, top - 0.15, this.pad.z);
    deck.castShadow = true;
    this.group.add(deck);
    const edge = new Mesh(new CylinderGeometry(1.2, 1.2, 0.02, 32), new MeshBasicMaterial({ color: 0xffd23a, toneMapped: false }));
    edge.position.set(this.pad.x, top + 0.01, this.pad.z);
    this.group.add(edge);
    const inner = new Mesh(new CylinderGeometry(1.05, 1.05, 0.03, 32), new MeshStandardMaterial({ color: 0x2a2c30 }));
    inner.position.set(this.pad.x, top + 0.015, this.pad.z);
    this.group.add(inner);
    collision.addBox(new Vector3(this.pad.x, top - 0.15, this.pad.z), new Vector3(1.6, 0.15, 1.6));
  }

  private paint(i: number, colour: number): void {
    this.mats[i * 2]!.color.setHex(colour);
    this.mats[i * 2 + 1]!.color.setHex(colour);
  }

  private reset(): void {
    this.passed.fill(false);
    this.startAt = null;
    for (let i = 0; i < RINGS; i++) this.paint(i, RED);
  }

  /** Per physics step with the drone's move. Returns an event when it flies through a ring. */
  check(from: Vector3, to: Vector3, time: number): DiveEvent | null {
    if (this.passed.some(Boolean) && time - this.lastAt > RESET_SEC) this.reset();
    if (from.y === to.y) return null;
    for (let i = 0; i < RINGS; i++) {
      const h = this.heights[i]!;
      if ((from.y - h) * (to.y - h) > 0) continue;
      const t = (from.y - h) / (from.y - to.y);
      const x = from.x + (to.x - from.x) * t - DIVE.x;
      const z = from.z + (to.z - from.z) * t - DIVE.z;
      if (x * x + z * z > (R - TUBE) * (R - TUBE)) continue;
      // Through the top ring from above starts a new dive.
      if (i === 0 && to.y < from.y) {
        this.reset();
        this.startAt = time;
      }
      if (this.passed[i]) return null;
      this.passed[i] = true;
      this.lastAt = time;
      this.paint(i, GREEN);
      const passed = this.passed.filter(Boolean).length;
      const ev: DiveEvent = { passed, total: RINGS };
      if (i === RINGS - 1 && this.startAt !== null) {
        ev.time = time - this.startAt;
        if (passed === RINGS) this.best = this.best === null ? ev.time : Math.min(this.best, ev.time);
        ev.best = this.best ?? undefined;
      }
      return ev;
    }
    return null;
  }
}
