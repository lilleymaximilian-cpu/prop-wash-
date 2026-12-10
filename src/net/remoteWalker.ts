import RAPIER from '@dimforge/rapier3d-compat';
import { Group, Vector3, type Scene } from 'three';
import { GROUP } from '../physics/collision';
import { P } from '../strike/humanoid';
import { Pilot, type Gait } from '../strike/pilot';
import { parseLoadoutKey } from '../strike/loadout';
import { bakedRifle } from '../strike/rifle';
import type { StrikeWorld } from '../strike/strikeWorld';
import { tag } from './remoteDrone';

/** Drawn this far behind the newest update (s), as for the drones. */
const DELAY = 0.12;
const HISTORY = 24;

interface Sample {
  t: number;
  pos: Vector3;
  heading: number;
}

/** Another player's pilot on foot, as sent over the network. */
export interface WalkerMsg {
  p: number[];
  h: number;
  /** 0 standing, 1 walking, 2 running, 3 in the air. */
  k: number;
  /** Walk cycle (rad). */
  ph: number;
  /** Time into a punch (s), or −1. */
  pu: number;
  /** 1 while out on foot. */
  s: number;
  /** 1: they've just been killed. */
  d: number;
  /** Where the blow came from, when killed. */
  f?: number[];
  /** Who killed them. */
  b?: number;
  /** 1 while the rifle is up at the shoulder. */
  w?: number;
  /** Where the rifle points up or down (rad). */
  e?: number;
  /** Their Armoury set-up (strike/loadout.ts loadoutKey). */
  l?: string;
}

/**
 * Another player out of their car on foot: their pilot, walking and punching
 * as they do, with a player tag over their head. They carry a hit capsule, so
 * a drone flying into them sets its bomb off (it's how you take them out);
 * when they die, their body falls as a ragdoll.
 */
export class RemoteWalker {
  readonly pilot = new Pilot();
  private readonly group = new Group();
  private rifle = bakedRifle(parseLoadoutKey('')).group;
  private rifleKey = '';
  private readonly samples: Sample[] = [];
  private visible = false;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;

  constructor(
    private readonly scene: Scene,
    private readonly strike: StrikeWorld,
    private readonly world: RAPIER.World,
    readonly player: number,
  ) {
    const label = tag(`P${player}`);
    label.position.y = 2.25;
    this.group.add(label);
    this.group.visible = false;
    scene.add(this.group);
    this.rifle.visible = false;
    scene.add(this.rifle);
    this.pilot.armed = true;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -100, 0));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.3).setTranslation(0, 0.9, 0).setCollisionGroups(GROUP.soldier), this.body);
    this.collider.setEnabled(false);
    strike.addTarget(this.collider.handle);
  }

  get shown(): boolean {
    return this.visible;
  }

  get position(): Vector3 {
    return this.pilot.pos;
  }

  receive(now: number, msg: WalkerMsg): void {
    const [x = 0, y = 0, z = 0] = msg.p;
    if (msg.d === 1 && this.visible) {
      // Killed: the body drops where it stood, thrown from the blow or the blast.
      const from = msg.f && msg.f.length === 3 ? new Vector3(msg.f[0], msg.f[1], msg.f[2]) : this.pilot.pos.clone().setY(this.pilot.pos.y + 0.5);
      this.pilot.solve();
      this.strike.bodyDown(this.pilot.frames, this.pilot.paint, this.pilot.figure, from, 7);
      this.hide();
      return;
    }
    const on = msg.s === 1 && msg.d !== 1;
    if (!on) {
      this.hide();
      return;
    }
    if (!this.visible) {
      this.samples.length = 0;
      this.visible = true;
      this.strike.figures.add(this.pilot);
      this.collider.setEnabled(true);
    }
    this.pilot.gait = (msg.k === 2 ? 2 : msg.k === 1 ? 1 : 0) as Gait;
    this.pilot.air = msg.k === 3;
    this.pilot.phase = msg.ph;
    this.pilot.punch = msg.pu;
    this.pilot.aiming = msg.w === 1;
    if (typeof msg.l === 'string' && msg.l !== this.rifleKey && msg.l.length < 80) {
      // They've changed their rifle in the Armoury: swap the model.
      this.rifleKey = msg.l;
      const visible = this.rifle.visible;
      this.scene.remove(this.rifle);
      this.rifle = bakedRifle(parseLoadoutKey(msg.l)).group;
      this.rifle.visible = visible;
      this.scene.add(this.rifle);
    }
    this.pilot.aimPitch = Number(msg.e) || 0;
    this.samples.push({ t: now, pos: new Vector3(x, y, z), heading: msg.h });
    if (this.samples.length > HISTORY) this.samples.shift();
  }

  update(now: number, dt: number): void {
    this.group.visible = this.visible;
    this.rifle.visible = this.visible;
    if (!this.visible) return;
    const s = this.samples;
    if (!s.length) return;
    const t = now - DELAY;
    let i = s.length - 1;
    while (i > 0 && s[i - 1]!.t > t) i--;
    const b = s[i]!;
    const a = s[i - 1];
    const p = this.pilot;
    if (!a || t >= b.t) {
      p.pos.copy(b.pos);
      p.heading = b.heading;
    } else {
      const k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
      p.pos.lerpVectors(a.pos, b.pos, k);
      p.heading = a.heading + Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading)) * k;
    }
    // Keep the legs and the punch moving between updates.
    const speed = a ? a.pos.distanceTo(b.pos) / Math.max(0.01, b.t - a.t) : 0;
    p.advance(dt, speed);
    p.solve();
    this.group.position.copy(p.pos);
    p.placeRifle(this.rifle);
    this.body.setNextKinematicTranslation(p.pos);
  }

  /** Middle of the chest (world). */
  /** The collider bullets hit. */
  get handle(): number {
    return this.collider.handle;
  }

  /** Height of the neck (world y): a round above it is a headshot. */
  get neck(): number {
    return this.pilot.frames[P.head]!.elements[13]! - 0.03;
  }

  chest(out: Vector3): Vector3 {
    return this.pilot.chest(out);
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.group.visible = false;
    this.rifle.visible = false;
    this.strike.figures.delete(this.pilot);
    this.collider.setEnabled(false);
    this.body.setNextKinematicTranslation({ x: 0, y: -100, z: 0 });
  }

  dispose(): void {
    this.hide();
    this.scene.remove(this.group, this.rifle);
    this.strike.removeTarget(this.collider.handle);
    this.world.removeRigidBody(this.body);
  }
}
