import { Vector3, type Scene } from 'three';
import { config } from '../config';
import type { BombSpec } from '../loadout';
import type { CollisionWorld } from '../physics/collision';
import { terrainHeight } from '../world/terrain';
import { Effects } from './effects';
import { PartRenderer } from './partRenderer';
import { CONVOYS, PARKED, SOLDIERS } from './placements';
import { Ragdoll } from './ragdoll';
import { Soldier } from './soldier';
import { Vehicle } from './vehicle';

/** What one detonation did. */
export interface StrikeResult {
  kills: number;
  /** Names of vehicles destroyed, e.g. ['TRUCK']. */
  vehicles: string[];
}

export interface StrikeSounds {
  /** An explosion at `at`; `size` is its fireball radius (m). */
  boom(at: Vector3, size: number): void;
}

const cfg = config.strike;
const DOWN = new Vector3(0, -1, 0);
const tmp = new Vector3();
const dir = new Vector3();
const chest = new Vector3();
const probe = new Vector3();

/**
 * Enemy soldiers and vehicles, and what happens when a bomb goes off near them.
 *
 * Blast model (per target, distance d from the blast, bomb radius R):
 *   people:   damage = lethality × (1 − d/R), × cover if a wall is in the way.
 *             At or above killThreshold they die and become a ragdoll thrown
 *             away from the blast; very close, limbs can come off.
 *   vehicles: damage = armour × (1 − d/R) × vehicleDamageScale, with d measured
 *             to the vehicle's surface, taken off its hit points. At zero it
 *             burns, its turret is blown off, its crew die and its fuel goes
 *             up in a second explosion. Below half it smokes.
 * The dead and the wrecked come back after `respawnSec`.
 */
export class StrikeWorld {
  kills = 0;
  vehiclesDestroyed = 0;

  private readonly soldiers: Soldier[] = [];
  private readonly vehicles: Vehicle[] = [];
  private readonly ragdolls: Ragdoll[] = [];
  private readonly targets = new Set<number>();
  private readonly parts = new PartRenderer(1400);
  private readonly fx: Effects;
  private readonly fires = new Map<Vehicle, { stop(): void }>();
  private readonly timers: { t: number; run: () => void }[] = [];

  constructor(
    scene: Scene,
    private readonly collision: CollisionWorld,
    private readonly sounds: StrikeSounds,
  ) {
    const world = collision.world;
    this.fx = new Effects(scene);
    scene.add(this.parts.mesh);

    for (const post of SOLDIERS) this.soldiers.push(new Soldier(world, post));
    for (const p of PARKED) this.vehicles.push(new Vehicle(p.kind, scene, world, p, null));
    for (const c of CONVOYS) {
      const v = new Vehicle(c.kind, scene, world, { x: 0, z: 0, heading: 0 }, c.route);
      for (let i = 0; i < v.kind.seats.length; i++) {
        const s = new Soldier(world, { kind: 'crew' });
        v.crew.push(s);
        this.soldiers.push(s);
      }
      this.vehicles.push(v);
    }
    for (const s of this.soldiers) if (s.handle >= 0) this.targets.add(s.handle);
    for (const v of this.vehicles) this.targets.add(v.handle);
  }

  /** Is this collider an enemy soldier or vehicle? (Touching one sets the bomb off.) */
  isTarget(handle: number): boolean {
    return this.targets.has(handle);
  }

  get hostilesLeft(): number {
    return this.soldiers.filter((s) => s.alive).length;
  }

  get vehiclesLeft(): number {
    return this.vehicles.filter((v) => !v.destroyed).length;
  }

  /** Set off `bomb` at `at`. Returns what it killed and destroyed. */
  detonate(at: Vector3, bomb: BombSpec): StrikeResult {
    const result: StrikeResult = { kills: 0, vehicles: [] };
    this.fx.explode(at, bomb.fireball, this.floorBelow(at));
    const R = bomb.radius;
    if (R <= 0) return result;

    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const vehicle = this.vehicleOf(s);
      // Crew inside an armoured vehicle are only hurt if the vehicle goes.
      if (vehicle && !vehicle.seatExposed(s)) continue;
      s.chest(chest);
      const d = chest.distanceTo(at);
      if (d >= R) continue;
      const falloff = 1 - d / R;
      const damage = bomb.personnel * falloff * (this.lineOfSight(at, chest) ? 1 : bomb.cover);
      if (damage < cfg.killThreshold) continue;
      this.killSoldier(s, at, cfg.throwSpeed * falloff + 2, d < R * cfg.gibFraction * bomb.personnel, falloff);
      result.kills++;
    }

    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      const d = v.distanceTo(at);
      if (d >= R) continue;
      v.hp -= bomb.armour * (1 - d / R) * cfg.vehicleDamageScale;
      if (v.hp <= 0) {
        result.kills += this.destroyVehicle(v);
        result.vehicles.push(v.kind.name);
      } else if (v.hp < v.kind.hp / 2 && !this.fires.has(v)) {
        this.fires.set(v, this.fx.fire(v.toWorld(v.kind.fireAt, new Vector3()), 1.2, true));
      }
    }

    // The dead get thrown about again.
    for (const r of this.ragdolls) {
      const d = r.torso(tmp).distanceTo(at);
      if (d < R) r.push(at, cfg.throwSpeed * 0.6 * (1 - d / R));
    }

    this.kills += result.kills;
    this.vehiclesDestroyed += result.vehicles.length;
    return result;
  }

  /**
   * Advance soldiers, vehicles, ragdolls and effects by `dt` (scaled for slow
   * motion by the caller), then step the physics world.
   */
  update(dt: number, time: number): void {
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const timer = this.timers[i]!;
      timer.t -= dt;
      if (timer.t <= 0) {
        this.timers.splice(i, 1);
        timer.run();
      }
    }
    for (const s of this.soldiers) {
      if (s.alive) s.update(dt, time);
      else if (!this.vehicleOf(s) && (s.deadFor += dt) >= cfg.respawnSec) s.revive();
    }
    for (const v of this.vehicles) {
      v.update(dt);
      if (v.destroyed && (v.deadFor += dt) >= cfg.respawnSec) {
        this.fires.get(v)?.stop();
        this.fires.delete(v);
        v.restore();
      }
    }
    // Crew killed in a vehicle that survived (an open jeep) return on the usual timer;
    // a wrecked vehicle brings its whole crew back when it respawns.
    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      for (const c of v.crew) if (!c.alive && (c.deadFor += dt) >= cfg.respawnSec) c.revive();
    }

    for (const r of this.ragdolls) r.age += dt;
    while (this.ragdolls.length > cfg.maxRagdolls || (this.ragdolls[0] && this.ragdolls[0].age > cfg.ragdollLifeSec)) {
      this.ragdolls.shift()?.dispose();
    }

    this.collision.step(dt);
    this.fx.update(dt);

    this.parts.begin();
    for (const s of this.soldiers) if (s.alive) s.draw(this.parts);
    for (const r of this.ragdolls) r.draw(this.parts);
    this.parts.end();
  }

  private vehicleOf(s: Soldier): Vehicle | undefined {
    return s.post.kind === 'crew' ? this.vehicles.find((v) => v.crew.includes(s)) : undefined;
  }

  private killSoldier(s: Soldier, from: Vector3, speed: number, gib: boolean, falloff: number): void {
    s.kill(gib ? 0.9 : falloff * 0.8);
    const ragdoll = new Ragdoll(this.collision.world, s.frames, s.colours, { origin: from, speed, gib });
    this.ragdolls.push(ragdoll);
    s.chest(chest);
    dir.copy(chest).sub(from).normalize();
    const floor = this.floorBelow(chest);
    this.fx.blood(chest, dir, floor, Math.round(20 + 50 * falloff + (gib ? 40 : 0)));
    // Once the body has come to rest, a pool spreads under it.
    this.timers.push({ t: 2.5, run: () => this.fx.pool(ragdoll.torso(tmp), this.floorBelow(tmp), 0.6 + Math.random() * 0.4) });
  }

  /** Wreck a vehicle, kill its crew and set off a secondary explosion. Returns crew killed. */
  private destroyVehicle(v: Vehicle): number {
    v.wreck();
    const centre = v.toWorld([0, v.kind.half[1], 0], new Vector3());
    let killed = 0;
    for (const c of v.crew) {
      if (!c.alive) continue;
      this.killSoldier(c, centre, cfg.throwSpeed * 0.7, false, 0.8);
      killed++;
    }
    this.fires.get(v)?.stop();
    this.fires.set(v, this.fx.fire(v.toWorld(v.kind.fireAt, new Vector3()), 1.8, false));
    // Fuel and ammunition go up a moment later.
    const boomAt = centre.clone().setY(centre.y + v.kind.half[1] * 0.5);
    this.timers.push({
      t: 0.35 + Math.random() * 0.5,
      run: () => {
        this.fx.explode(boomAt, 3.2, this.floorBelow(boomAt));
        this.sounds.boom(boomAt, 3.2);
      },
    });
    return killed;
  }

  /** Is there clear air (no walls or terrain) between two points? */
  private lineOfSight(a: Vector3, b: Vector3): boolean {
    dir.copy(b).sub(a);
    const len = dir.length();
    if (len < 0.3) return true;
    const hit = this.collision.rayStatic(a, dir.normalize(), len - 0.3);
    return hit === null;
  }

  /** Height of the first static surface below `p` (a floor, a roof, the ground). */
  private floorBelow(p: Vector3): number {
    probe.set(p.x, p.y + 0.3, p.z);
    const d = this.collision.rayStatic(probe, DOWN, 60);
    return d === null ? terrainHeight(p.x, p.z) : probe.y - d;
  }
}
