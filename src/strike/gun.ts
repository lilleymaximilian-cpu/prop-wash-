import { MathUtils, Vector3, type Camera, type Group, type Object3D } from 'three';
import type { DroneSound } from '../audio/droneSound';
import { bakedRifle, buildRifle, EYE_BEHIND, mergeByMaterial, SIGHT_Y, type RifleParts } from './rifle';

/*
 * The pilot's AR-15: magazine, rate of fire, reloading, spread and recoil, and
 * the first-person viewmodel (the rifle with gloved hands, held at the hip or
 * up to the eye on the holographic sight). What a round hits is worked out in
 * main.ts; this is the weapon itself.
 */

/** Rounds in a magazine (spare magazines are unlimited). */
export const MAG = 30;
/** Seconds between rounds on full auto (~700 rounds a minute). */
const RATE = 0.086;
const RELOAD_SEC = 2.1;
/** Spread (rad, half-angle): from the hip, aimed, and extra while moving / per round of sustained fire. */
const HIP_SPREAD = 0.026;
const ADS_SPREAD = 0.0025;
const MOVE_SPREAD = 0.018;
const BLOOM_PER_SHOT = 0.004;
const MAX_BLOOM = 0.03;
/** View climb per round (rad), aimed and from the hip. */
const KICK_ADS = 0.009;
const KICK_HIP = 0.014;

/** Where the viewmodel sits in front of the camera: at the hip, and with the eye on the sight. */
const HIP = new Vector3(0.16, -0.19, -0.44);
const ADS = new Vector3(0, -SIGHT_Y, -EYE_BEHIND);
/** Field of view (deg): normal and aimed. */
export const FOV = 72;
export const ADS_FOV = 48;

const at = new Vector3();

export interface Trigger {
  fire: boolean;
  aim: boolean;
  reload: boolean;
}

export class Gun {
  mag = MAG;
  /** Seconds of reload left, or 0. */
  reloading = 0;
  /** 0 at the hip, 1 fully aimed down the sight. */
  ads = 0;
  /** Time since the last round (s). */
  sinceShot = 10;
  /** Recoil to put into the view this frame (rad): the caller adds it to pitch / yaw. */
  readonly recoil = { pitch: 0, yaw: 0 };
  /** First-person rifle with hands, a child of the camera. */
  readonly view: RifleParts;
  /** Third-person rifle, placed on the pilot's hands. */
  readonly body: Group;
  private cool = 0;
  /** Climb still to come back down once you ease off the trigger (rad). */
  private settle = 0;
  private bloom = 0;
  private kick = 0;
  private wasFiring = false;
  private swayT = 0;
  private readonly sway = new Vector3();

  constructor(
    camera: Camera,
    private readonly sound: DroneSound,
  ) {
    this.view = buildRifle(true);
    mergeByMaterial(this.view.group, this.view.mag);
    mergeByMaterial(this.view.mag);
    this.view.group.traverse((o) => (o.frustumCulled = false));
    this.view.group.visible = false;
    camera.add(this.view.group);
    this.body = bakedRifle();
    this.body.visible = false;
  }

  /** Ready to go again with a full magazine (respawn). */
  reset(): void {
    this.mag = MAG;
    this.reloading = 0;
    this.ads = 0;
    this.cool = 0;
    this.bloom = 0;
    this.kick = 0;
    this.settle = 0;
  }

  get aiming(): boolean {
    return this.ads > 0.5;
  }

  /** Half-angle of the cone a round leaves in (rad). */
  spread(moving: number): number {
    return MathUtils.lerp(HIP_SPREAD, ADS_SPREAD, this.ads) + MOVE_SPREAD * Math.min(1, moving / 4) * (1 - 0.6 * this.ads) + this.bloom;
  }

  /**
   * Per frame. `canShoot` is false while sprinting, punching or staggered.
   * Returns how many rounds leave the barrel this frame (usually 0 or 1).
   */
  update(dt: number, t: Trigger, canShoot: boolean): number {
    this.recoil.pitch = 0;
    this.recoil.yaw = 0;
    this.sinceShot += dt;
    this.cool = Math.max(0, this.cool - dt);
    this.bloom = Math.max(0, this.bloom - dt * (this.sinceShot > 0.15 ? 0.12 : 0.02));
    this.kick *= Math.exp(-dt * 18);
    // Off the trigger, the muzzle settles most of the way back down.
    if (this.sinceShot > 0.1 && this.settle > 0) {
      const back = this.settle * (1 - Math.exp(-dt * 9));
      this.settle -= back;
      this.recoil.pitch -= back;
    }
    const wantAim = t.aim && canShoot && this.reloading === 0;
    this.ads = MathUtils.clamp(this.ads + (wantAim ? dt * 6 : -dt * 7), 0, 1);

    if (this.reloading > 0) {
      const before = this.reloading;
      this.reloading = Math.max(0, this.reloading - dt);
      const into = RELOAD_SEC - this.reloading;
      const was = RELOAD_SEC - before;
      // Mag out, new mag seated, then the charging handle (or bolt release) slapped home.
      if (was < 0.25 && into >= 0.25) this.sound.gunClick(0.7, 0.3);
      if (was < 1.25 && into >= 1.25) this.sound.gunClick(0.9, 0.45);
      if (was < 1.75 && into >= 1.75) this.sound.gunClick(1.25, 0.5);
      if (this.reloading === 0) this.mag = MAG;
      return 0;
    }
    if (t.reload && this.mag < MAG) {
      this.startReload();
      return 0;
    }
    if (!t.fire || !canShoot) {
      this.wasFiring = false;
      return 0;
    }
    if (this.mag === 0) {
      if (!this.wasFiring) this.sound.gunClick(1.6, 0.4);
      this.wasFiring = true;
      return 0;
    }
    this.wasFiring = true;
    let shots = 0;
    while (this.cool <= 0 && this.mag > 0 && shots < 2) {
      this.cool += RATE;
      this.mag--;
      shots++;
      this.sinceShot = 0;
      this.bloom = Math.min(MAX_BLOOM, this.bloom + BLOOM_PER_SHOT * (1 - 0.7 * this.ads));
      this.kick = Math.min(1.6, this.kick + 1);
      const climb = MathUtils.lerp(KICK_HIP, KICK_ADS, this.ads) * (0.8 + Math.random() * 0.4);
      this.recoil.pitch += climb;
      this.settle += climb * 0.7;
      this.recoil.yaw += (Math.random() - 0.45) * MathUtils.lerp(0.012, 0.005, this.ads);
      this.sound.rifleShot(0);
    }
    if (this.mag === 0) this.startReload();
    return shots;
  }

  private startReload(): void {
    this.reloading = RELOAD_SEC;
    this.ads = Math.min(this.ads, 0.4);
  }

  /**
   * Place the first-person rifle for this frame: bobbing with your stride,
   * swaying as you turn, punched back by each round, dipped for a reload, and
   * pulled in when you're up against a wall (`room` = clear distance ahead, m).
   */
  placeView(dt: number, show: boolean, speed: number, turn: number, room: number, sprint: boolean): void {
    const g = this.view.group;
    g.visible = show;
    if (!show) return;
    this.swayT += dt * (1.5 + speed * 1.6);
    const bob = Math.min(1, speed / 3) * (1 - 0.75 * this.ads);
    this.sway.lerp(at.set(-turn * 0.012, 0, 0), Math.min(1, dt * 8));
    const p = g.position.copy(HIP).lerp(ADS, this.ads);
    p.x += Math.sin(this.swayT) * 0.008 * bob + this.sway.x;
    p.y += -Math.abs(Math.cos(this.swayT)) * 0.012 * bob;
    p.z += this.kick * (0.028 - 0.012 * this.ads);
    // Too close to a wall: draw the rifle back and down rather than through it.
    const tooClose = MathUtils.clamp(0.95 - room, 0, 0.6);
    p.z += tooClose * 0.5;
    p.y -= tooClose * 0.15;
    const r = this.reloading > 0 ? Math.sin(Math.PI * Math.min(1, (RELOAD_SEC - this.reloading) / RELOAD_SEC)) : 0;
    p.y -= r * 0.08;
    const sprintTilt = sprint ? 1 : 0;
    g.rotation.set(
      this.kick * (0.05 - 0.03 * this.ads) - r * 0.35 - tooClose * 0.8 - sprintTilt * 0.35,
      sprintTilt * 0.6 + this.sway.x * 2 + 0.05 * (1 - this.ads),
      r * 0.55 + sprintTilt * 0.25,
    );
    // The magazine drops out and the new one rises into the well.
    const mag: Object3D = this.view.mag;
    if (this.reloading > 0) {
      const into = RELOAD_SEC - this.reloading;
      const out = into < 0.25 ? into / 0.25 : into < 1.0 ? 1 : into < 1.25 ? 1 - (into - 1.0) / 0.25 : 0;
      mag.position.y = -0.03 - out * 0.22;
      mag.visible = !(into > 0.6 && into < 0.8);
    } else {
      mag.position.y = -0.03;
      mag.visible = true;
    }
  }
}
