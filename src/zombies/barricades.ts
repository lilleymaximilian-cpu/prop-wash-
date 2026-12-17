import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Scene, Vector3 } from 'three';
import { SAFE_HOUSES } from '../world/layout';
import { SAFE_AMMO, SAFE_D, SAFE_OPENINGS, SAFE_PERK, SAFE_W } from '../world/structures/safeHouse';
import { terrainHeight } from '../world/terrain';
import { BARRICADES, HOUSE_PERKS, type PerkId } from './config';

/** Something to buy: a house's ammo crate or its perk cabinet. */
export interface Station {
  house: number;
  kind: 'ammo' | PerkId;
  at: Vector3;
}

/** One boardable opening, worked out in world space. */
interface Opening {
  house: number;
  /** Centre of the opening at floor level. */
  at: Vector3;
  /** A step outside it and a step inside it (where zombies stand). */
  out: Vector3;
  in: Vector3;
  /** Outward normal and the direction along the wall. */
  nx: number;
  nz: number;
  /** Sill and head heights above the floor; half width. */
  y0: number;
  y1: number;
  half: number;
  door: boolean;
}

const DEG = Math.PI / 180;
const m = new Matrix4();
const q = new Quaternion();
const v = new Vector3();
const sc = new Vector3();
const UP = new Vector3(0, 1, 0);
const FWD = new Vector3(0, 0, 1);

/**
 * The boards over the safe houses' doors and windows in zombie mode. The
 * host owns the counts (zombies tear boards off, players nail them back) and
 * sends them with every horde snapshot; guests just draw what they're told.
 * Boards are drawn as one instanced mesh, so a full set costs one draw call.
 */
export class Barricades {
  readonly openings: Opening[] = [];
  readonly stations: Station[] = [];
  boards: Uint8Array;
  private readonly mesh: InstancedMesh;
  private readonly houseFloor: number[] = [];
  /** A barricade near a player was just smashed in. */
  onBreak: (o: Opening) => void = () => {};

  constructor(scene: Scene) {
    SAFE_HOUSES.forEach((h, hi) => {
      const a = -h.headingDeg * DEG;
      const ax = Math.cos(a), az = -Math.sin(a), bx = Math.sin(a), bz = Math.cos(a);
      const floor = terrainHeight(h.x, h.z) + 0.15;
      this.houseFloor.push(floor);
      const put = (l: { x: number; z: number }) => new Vector3(h.x + l.x * ax + l.z * bx, floor, h.z + l.x * az + l.z * bz);
      this.stations.push({ house: hi, kind: 'ammo', at: put(SAFE_AMMO) });
      this.stations.push({ house: hi, kind: HOUSE_PERKS[hi] ?? 'thickSkin', at: put(SAFE_PERK) });
      for (const o of SAFE_OPENINGS) {
        const wx = h.x + o.x * ax + o.z * bx;
        const wz = h.z + o.x * az + o.z * bz;
        const nx = o.nx * ax + o.nz * bx;
        const nz = o.nx * az + o.nz * bz;
        this.openings.push({
          house: hi,
          at: new Vector3(wx, floor, wz),
          out: new Vector3(wx + nx * 1.1, floor, wz + nz * 1.1),
          in: new Vector3(wx - nx * 1.1, floor, wz - nz * 1.1),
          nx, nz, y0: o.y0, y1: o.y1, half: o.half, door: o.door,
        });
      }
    });
    this.boards = new Uint8Array(this.openings.length).fill(BARRICADES.boards);
    this.mesh = new InstancedMesh(
      new BoxGeometry(1, 0.17, 0.05),
      new MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.9 }),
      this.openings.length * BARRICADES.boards,
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    for (let i = 0; i < this.openings.length; i++) this.draw(i);
  }

  /** Show the boards (zombie mode on) or hide them. */
  show(on: boolean): void {
    this.mesh.visible = on;
  }

  /** Every opening fully boarded again (a new run). */
  reset(): void {
    this.boards.fill(BARRICADES.boards);
    for (let i = 0; i < this.openings.length; i++) this.draw(i);
  }

  /** Which safe house `at` is inside, or −1. */
  inside(at: Vector3): number {
    for (let hi = 0; hi < SAFE_HOUSES.length; hi++) {
      const h = SAFE_HOUSES[hi]!;
      const dx = at.x - h.x, dz = at.z - h.z;
      if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
      const a = -h.headingDeg * DEG;
      const lx = dx * Math.cos(a) - dz * Math.sin(a);
      const lz = dx * Math.sin(a) + dz * Math.cos(a);
      if (Math.abs(lx) < SAFE_W - 0.15 && Math.abs(lz) < SAFE_D - 0.15 && at.y < this.houseFloor[hi]! + 3) return hi;
    }
    return -1;
  }

  /** The opening of house `house` nearest `at`. */
  nearest(house: number, at: Vector3): number {
    let best = -1, bd = Infinity;
    this.openings.forEach((o, i) => {
      if (o.house !== house) return;
      const d = Math.hypot(o.at.x - at.x, o.at.z - at.z);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  /** An opening within reach of `at` that has boards missing, or −1. */
  repairable(at: Vector3): number {
    let best = -1, bd = BARRICADES.repairDist;
    this.openings.forEach((o, i) => {
      if (this.boards[i]! >= BARRICADES.boards || Math.abs(at.y - o.at.y) > 2) return;
      const d = Math.hypot(o.at.x - at.x, o.at.z - at.z);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  /** Host: a zombie tears one board off. True if that broke it open. */
  tear(i: number): boolean {
    if (this.boards[i]! <= 0) return false;
    this.boards[i]!--;
    this.draw(i);
    if (this.boards[i] === 0) this.onBreak(this.openings[i]!);
    return this.boards[i] === 0;
  }

  /** Host: a player nails one board back. */
  repair(i: number): boolean {
    if (this.boards[i] === undefined || this.boards[i]! >= BARRICADES.boards) return false;
    this.boards[i]!++;
    this.draw(i);
    return true;
  }

  snapshot(): number[] {
    return Array.from(this.boards);
  }

  /** Guest: the host's counts. */
  apply(b: number[]): void {
    for (let i = 0; i < this.boards.length && i < b.length; i++) {
      const n = Math.max(0, Math.min(BARRICADES.boards, b[i]! | 0));
      if (n === this.boards[i]) continue;
      const broke = n === 0 && this.boards[i]! > 0;
      this.boards[i] = n;
      this.draw(i);
      if (broke) this.onBreak(this.openings[i]!);
    }
  }

  /** Place opening `i`'s boards: the first ones nailed lowest, each at a slight slant. */
  private draw(i: number): void {
    const o = this.openings[i]!;
    const n = this.boards[i]!;
    const yaw = Math.atan2(o.nx, o.nz);
    for (let k = 0; k < BARRICADES.boards; k++) {
      const idx = i * BARRICADES.boards + k;
      if (k >= n) {
        m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(idx, m);
        continue;
      }
      const y = o.at.y + o.y0 + ((k + 0.5) / BARRICADES.boards) * (o.y1 - o.y0);
      const tilt = (k % 2 ? 1 : -1) * (6 + ((i * 7 + k * 3) % 5)) * DEG;
      q.setFromAxisAngle(UP, yaw).multiply(new Quaternion().setFromAxisAngle(FWD, tilt));
      v.set(o.at.x + o.nx * 0.18, y, o.at.z + o.nz * 0.18);
      sc.set(o.half * 2 + 0.35, 1, 1);
      m.compose(v, q, sc);
      this.mesh.setMatrixAt(idx, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
