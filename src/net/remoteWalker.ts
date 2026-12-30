import { terrainHeight } from '../world/terrain';
import { BodyKatana, SWINGS } from '../strike/katana';
import { Canopy } from '../strike/parachute';
import RAPIER from '@dimforge/rapier3d-compat';
import { CanvasTexture, Group, Matrix4, Quaternion, Sprite, SpriteMaterial, Vector3, type Scene, SpotLight } from 'three';
import { P } from '../strike/humanoid';
import { Pilot, type Gait } from '../strike/pilot';
import { parseLoadoutKey } from '../strike/loadout';
import { bakedRifle } from '../strike/rifle';
import { unpackShot, type Ragdoll } from '../strike/ragdoll';
import { HitBox } from '../strike/hitbox';
import type { StrikeWorld } from '../strike/strikeWorld';
import { carSeats } from '../physics/carSeats';
import { tag } from './remoteDrone';

const turn = new Quaternion();
const low = new Vector3();
const carFrame = new Matrix4();

/** A car's world matrix (into `out`), kind and whether its bodywork is drawn here, for the player whose car it is; null if it isn't shown. */
export type SeatFrame = (player: number, out: Matrix4) => { kind: string; body: boolean } | null;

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
  /** 1: they've just been killed. 2: thrown out of a moving car, tumbling. */
  d: number;
  /** Where the blow came from, when killed; the velocity they were thrown at, when tumbling. */
  f?: number[];
  /** Who killed them. */
  b?: number;
  /** 1: killed by a round through the head (the body crumples). */
  hs?: number;
  /** How they were killed (ragdoll.packShot): hit point, round's path, their speed, gun. */
  x?: unknown;
  /** 1 while the rifle is up at the shoulder. */
  w?: number;
  /** Where the rifle points up or down (rad). */
  e?: number;
  /** Their Armoury set-up (strike/loadout.ts loadoutKey). */
  l?: string;
  /** In a car: whose (player number; their own when driving). */
  r?: number;
  /** In a car: which seat (0 is the driver's). */
  st?: number;
  /** 1 while lying on their front. */
  pn?: number;
  /** 1 while crouched. */
  c?: number;
  /** Mid-vault: how far through the climb (0–1). */
  v?: number;
  /** 1 while sliding. */
  sl?: number;
  /** No gun to be seen (tucked away, casing the bank). */
  na?: number;
  /** 1 with the weapon light on. */
  tl?: number;
  /** 1: the mad scientist look, 2: arctic, 3: recon. */
  lk?: number;
  /** 1 under an open parachute. */
  pc?: number;
  /** The katana's out: which cut, and how far into it (s, −1 at guard). */
  kt?: number[];
  /** Health left, 0–100. */
  hp?: number;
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
  /** Riding in a car (driving or a passenger): whose and which seat; null when not. */
  private seat: { car: number; index: number } | null = null;
  /** Which way a passenger's aiming (rad, world), while `pilot.aiming`. */
  private aimHeading = 0;
  /** Their body tumbling after bailing out of a moving car. */
  private tumbling: Ragdoll | null = null;
  /** What bullets hit: body capsule and head ball. */
  readonly hitbox: HitBox;
  /** A small health bar under their P tag. */
  private readonly health = healthBar();
  private hp = -1;
  /** Their parachute, when they've bailed out of the helicopter. */
  private readonly canopy = new Canopy();
  private chuteOpen = 0;
  /** Their weapon light (made the first time they switch it on). */
  private torch: SpotLight | null = null;

  private placeTorch(on: boolean): void {
    if (!on) {
      if (this.torch) this.torch.intensity = 0;
      return;
    }
    if (!this.torch) {
      this.torch = new SpotLight(0xfff1dc, 0, 50, 0.32, 0.45, 1);
      this.group.parent?.add(this.torch, this.torch.target);
    }
    const p = this.pilot;
    const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    const pitch = p.aimPitch || 0;
    const t = this.torch;
    t.position.set(p.pos.x + fx * 0.7 - fz * 0.15, p.pos.y + 1.35, p.pos.z + fz * 0.7 + fx * 0.15);
    t.target.position.set(t.position.x + fx * 20 * Math.cos(pitch), t.position.y + 20 * Math.sin(pitch), t.position.z + fz * 20 * Math.cos(pitch));
    t.target.updateMatrixWorld();
    t.intensity = 70;
  }

  private readonly katana = new BodyKatana();

  /** The P tag over their head. */
  private readonly label: Sprite;

  /** Show or hide the P tag and health bar (hidden in Sniper Battle, so they don't give you away or block the view). */
  showTag(on: boolean): void {
    this.label.visible = on;
    this.health.sprite.visible = on;
  }

  constructor(
    private readonly scene: Scene,
    private readonly strike: StrikeWorld,
    private readonly world: RAPIER.World,
    readonly player: number,
  ) {
    const label = (this.label = tag(`P${player}`));
    label.position.y = 2.25;
    this.group.add(label);
    this.health.sprite.position.y = 2.25;
    this.group.add(this.health.sprite);
    this.group.add(this.canopy.group);
    this.group.visible = false;
    scene.add(this.group);
    this.rifle.visible = false;
    scene.add(this.rifle, this.katana.group);
    this.pilot.armed = true;
    this.hitbox = new HitBox(world);
    this.hitbox.setEnabled(false);
    strike.addTarget(this.hitbox.handle);
    strike.addTarget(this.hitbox.headHandle);
  }

  get shown(): boolean {
    return this.visible;
  }

  get position(): Vector3 {
    return this.pilot.pos;
  }

  receive(now: number, msg: WalkerMsg): void {
    const [x = 0, y = 0, z = 0] = msg.p;
    const hp = Number(msg.hp);
    if (Number.isFinite(hp) && Math.round(hp) !== this.hp) {
      this.hp = Math.max(0, Math.min(100, Math.round(hp)));
      this.health.set(this.hp);
    }
    if (msg.d === 2) {
      // Bailed out of a moving car: their body tumbles from where they got out (once), until they're up again.
      if (this.tumbling) return;
      this.hide();
      const f = msg.f ?? [];
      const clamp = (n: unknown) => (Number.isFinite(Number(n)) ? Math.max(-12, Math.min(12, Number(n))) : 0);
      const p = this.pilot;
      p.pos.set(x, y, z);
      p.heading = Number(msg.h) || 0;
      p.gait = 0;
      p.air = true;
      p.punch = -1;
      p.solve();
      this.tumbling = this.strike.tumble(p.frames, p.paint, p.figure, new Vector3(clamp(f[0]), clamp(f[1]), clamp(f[2])));
      return;
    }
    // Up again (or gone): the tumbling body goes and they're shown on their feet.
    this.endTumble();
    if (msg.r && msg.s === 1 && msg.d === 0) {
      // In a car: drawn in their seat, moved with the car (not a target there: rounds spark off cars).
      if (!this.seat) {
        this.hide();
        this.strike.figures.add(this.pilot);
      }
      this.seat = { car: msg.r, index: Math.max(0, Math.min(3, Math.round(msg.st ?? 0))) };
      this.setRifle(msg.l);
      // A passenger with the rifle up: which way they're aiming out of the car.
      this.pilot.aiming = msg.w === 1 && this.seat.index > 0;
      this.pilot.aimPitch = Math.max(-1.2, Math.min(1.1, Number(msg.e) || 0));
      this.aimHeading = Number(msg.h) || 0;
      return;
    }
    this.unseat();
    if (msg.d === 1 && this.visible) {
      // Killed: the body drops where it stood, thrown from the blow or the blast.
      const from = msg.f && msg.f.length === 3 ? new Vector3(msg.f[0], msg.f[1], msg.f[2]) : this.pilot.pos.clone().setY(this.pilot.pos.y + 0.5);
      this.pilot.solve();
      const shot = unpackShot(msg.x);
      // Only trust a hit point that's actually on them here.
      this.strike.bodyDown(this.pilot.frames, this.pilot.paint, this.pilot.figure, from, 4.5, msg.hs === 1, shot && shot.point.distanceTo(this.pilot.pos) < 3 ? shot : null);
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
      this.hitbox.setEnabled(true);
    }
    this.pilot.gait = (msg.k === 2 ? 2 : msg.k === 1 ? 1 : 0) as Gait;
    this.pilot.air = msg.k === 3;
    // Their stride plays on here between messages: ease it back in step with theirs, so the legs never jump.
    const off = msg.ph - this.pilot.phase;
    this.phaseOff = Math.atan2(Math.sin(off), Math.cos(off));
    if (Math.abs(this.phaseOff) > 1.5 || this.pilot.pace < 0.3) {
      this.pilot.phase = msg.ph;
      this.phaseOff = 0;
    }
    this.pilot.punch = msg.pu;
    this.pilot.aiming = msg.w === 1;
    this.setRifle(msg.l);
    this.setBlade(msg.kt);
    this.pilot.aimPitch = Number(msg.e) || 0;
    this.pilot.crouched = msg.c === 1;
    this.pilot.proned = msg.pn === 1;
    this.pilot.chute = msg.pc === 1;
    this.pilot.sliding = msg.sl === 1;
    this.pilot.armed = msg.na !== 1;
    this.pilot.torch = msg.tl === 1;
    this.pilot.setLook(msg.lk === 1 ? 'scientist' : msg.lk === 2 ? 'arctic' : msg.lk === 3 ? 'recon' : 'soldier');
    // Vaulting: where they are in the climb (carried on smoothly between messages in update).
    const v = Number(msg.v);
    this.pilot.vault = msg.v !== undefined && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : -1;
    this.samples.push({ t: now, pos: new Vector3(x, y, z), heading: msg.h });
    if (this.samples.length > HISTORY) this.samples.shift();
  }

  /** The katana: out or away, and any new cut they've started (played on from there here). */
  private setBlade(kt: unknown): void {
    const p = this.pilot;
    const out = Array.isArray(kt) && kt.length === 2;
    if (out && !p.bladeOut) p.blade.draw();
    p.bladeOut = out;
    if (!out) return;
    const i = Number(kt[0]);
    const t = Number(kt[1]);
    if (!Number.isInteger(i) || i < 0 || i >= SWINGS.length || !(t >= 0)) return;
    if (t < 0.45 && (i !== p.blade.swing || p.blade.t < 0)) {
      p.blade.start(i, t);
      this.swung = true;
    }
  }

  /** How far their stride is ahead of the one playing here (rad), still to be made up. */
  private phaseOff = 0;

  /** Just started a cut (read once, for the sound). */
  private swung = false;
  takeSwing(): boolean {
    const s = this.swung;
    this.swung = false;
    return s;
  }

  /** Their rifle, as set up in their Armoury (swapped when they change it). */
  private setRifle(key: string | undefined): void {
    if (typeof key !== 'string' || key === this.rifleKey || key.length >= 80) return;
    this.rifleKey = key;
    this.pilot.rifleKey = key;
    const visible = this.rifle.visible;
    this.scene.remove(this.rifle);
    this.rifle = bakedRifle(parseLoadoutKey(key)).group;
    this.rifle.visible = visible;
    this.scene.add(this.rifle);
  }

  /** Out of the car (or gone): no longer drawn in a seat. */
  private unseat(): void {
    if (!this.seat) return;
    this.seat = null;
    this.strike.figures.delete(this.pilot);
    this.group.visible = false;
    this.rifle.visible = false;
    this.katana.group.visible = false;
  }

  /** Which way they're looking (rad, world), seated or not. */
  /** ...and how far up or down (rad). */
  get aimPitch(): number {
    return this.pilot.aimPitch || 0;
  }

  get aimYaw(): number {
    return this.aimHeading;
  }

  /** In a car: whose and which seat (null when not). */
  get riding(): { car: number; index: number } | null {
    return this.seat;
  }

  update(now: number, dt: number, seatFrame: SeatFrame): void {
    if (this.seat) {
      // Sat in the car, wherever it's drawn; hidden while the car isn't.
      const car = seatFrame(this.seat.car, carFrame);
      const seats = car ? carSeats(car.kind) : [];
      const at = seats[this.seat.index] ?? seats[seats.length - 1];
      // Inside a closed cab they're only drawn with its bodywork hidden (you riding with them in seat view).
      const s = at && (!at.closed || !car?.body) ? at : undefined;
      this.group.visible = !!at;
      this.rifle.visible = !!s && s.pose !== 'drive' && s.pose !== 'ride';
      // The P tag goes over the seat even when they aren't drawn.
      if (at) this.group.position.set(at.hip[0], at.hip[1] - 0.95, at.hip[2]).applyMatrix4(carFrame);
      if (!s) {
        this.strike.figures.delete(this.pilot);
        return;
      }
      this.strike.figures.add(this.pilot);
      const p = this.pilot;
      p.sit(carFrame, s.hip, s.pose, p.aiming ? { heading: this.aimHeading, pitch: p.aimPitch } : null);
      if (this.rifle.visible) p.placeRifle(this.rifle);
      return;
    }
    this.group.visible = this.visible;
    this.rifle.visible = this.visible && !this.pilot.bladeOut && this.pilot.armed;
    this.katana.group.visible = false;
    this.placeTorch(false);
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
    // Mid-vault: keep the climb moving between messages (a vault lasts about 0.7 s).
    if (p.vault >= 0) p.vault = Math.min(1, p.vault + dt / 0.7);
    const way = a && speed > 0.1 ? Math.atan2(b.pos.x - a.pos.x, -(b.pos.z - a.pos.z)) - p.heading : 0;
    slopeUnder(p);
    p.advance(dt, p.vault >= 0 || p.sliding ? 0 : speed, way);
    const ease = this.phaseOff * (1 - Math.exp(-5 * dt));
    p.phase += ease;
    this.phaseOff -= ease;
    if (p.bladeOut) p.blade.advance(dt, p.gait === 2);
    p.solve();
    if (p.bladeOut && p.vault < 0) {
      this.katana.group.visible = true;
      this.katana.update(p.blade, p.torsoFrame, p.bladeHeld);
    }
    this.group.position.copy(p.pos);
    this.placeTorch(p.torch);
    this.chuteOpen = p.chute ? Math.min(1, this.chuteOpen + dt * 2.5) : 0;
    this.canopy.open(this.chuteOpen);
    this.canopy.group.rotation.y = -p.heading;
    p.placeRifle(this.rifle);
    // Crouched, the body capsule comes down with them (the head ball follows the head anyway).
    p.stance(low, turn);
    this.hitbox.place(low, turn, p.frames[P.head]!);
  }

  /** Middle of the chest (world). */
  /** The body collider bullets hit. */
  get handle(): number {
    return this.hitbox.handle;
  }

  chest(out: Vector3): Vector3 {
    return this.pilot.chest(out);
  }

  hide(): void {
    this.endTumble();
    this.unseat();
    if (!this.visible) return;
    this.visible = false;
    this.group.visible = false;
    this.rifle.visible = false;
    this.katana.group.visible = false;
    this.strike.figures.delete(this.pilot);
    this.hitbox.setEnabled(false);
    this.hitbox.away();
  }

  private endTumble(): void {
    if (!this.tumbling) return;
    this.strike.endTumble(this.tumbling);
    this.tumbling = null;
  }

  dispose(): void {
    this.hide();
    this.scene.remove(this.group, this.rifle);
    this.strike.removeTarget(this.hitbox.handle);
    this.strike.removeTarget(this.hitbox.headHandle);
    this.world.removeRigidBody(this.hitbox.body);
  }
}

/** How the open ground slopes under someone (level indoors and on anything built). */
export function slopeUnder(p: Pilot): void {
  const { x, y, z } = p.pos;
  let f = 0;
  let r = 0;
  if (!p.air && Math.abs(terrainHeight(x, z) - y) < 0.2) {
    const dx = Math.sin(p.heading) * 0.5;
    const dz = -Math.cos(p.heading) * 0.5;
    f = terrainHeight(x + dx, z + dz) - terrainHeight(x - dx, z - dz);
    r = terrainHeight(x - dz, z + dx) - terrainHeight(x + dz, z - dx);
  }
  p.slopeF += (Math.max(-0.7, Math.min(0.7, f)) - p.slopeF) * 0.2;
  p.slopeR += (Math.max(-0.7, Math.min(0.7, r)) - p.slopeR) * 0.2;
}

/**
 * A small health bar drawn under a player's P tag (always on top, the same
 * size on screen however far away they are): green, amber below 60, red
 * below 30. Hidden until the first health reading arrives.
 */
function healthBar(): { sprite: Sprite; set: (hp: number) => void } {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 16;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  const texture = new CanvasTexture(cv);
  const sprite = new Sprite(new SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: false, transparent: true }));
  sprite.scale.set(0.1, 0.0125, 1);
  // Just under the tag (which sits 0.6 up, 0.05 tall): the sprite's centre is offset down the screen.
  sprite.center.set(0.5, 4.2);
  sprite.renderOrder = 10;
  sprite.visible = false;
  return {
    sprite,
    set: (hp) => {
      g.clearRect(0, 0, 128, 16);
      g.fillStyle = 'rgba(0, 0, 0, 0.6)';
      g.fillRect(14, 2, 100, 12);
      g.fillStyle = hp < 30 ? '#ff4a3a' : hp < 60 ? '#ffc23a' : '#5fe070';
      g.fillRect(16, 4, 96 * (hp / 100), 8);
      texture.needsUpdate = true;
      sprite.visible = true;
    },
  };
}
