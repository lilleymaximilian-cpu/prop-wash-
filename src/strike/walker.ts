import { settings } from '../settings';
import { MathUtils, Vector3 } from 'three';
import type { ControlState } from '../input/controls';
import type { CollisionWorld } from '../physics/collision';
import { terrainHeight } from '../world/terrain';
import { Pilot } from './pilot';

/** Walking and sprinting speeds (m/s). */
const WALK = 2.4;
const SPRINT = 6.8;
/** How far your head goes out sideways leaning (m). */
const LEAN_OUT = 0.38;
/** The slide: how long it lasts (s) and how fast it starts (m/s). */
const SLIDE_TIME = 0.75;
const SLIDE_SPEED = 11;
/** Longest a slide can be kept going down a slope (s). */
const SLIDE_MAX = 1.6;
/** Crouched, you move at this much of walking pace. */
const CROUCH_PACE = 0.55;
/** Crawling, and crawling with the gun aimed (m/s). */
const CRAWL = 0.85;
const CRAWL_AIM = 0.4;
/** Lying down: how far his head reaches ahead of the middle of him, and his boots behind (m). */
const LIE_AHEAD = 0.75;
const LIE_BEHIND = 1.15;
/** Take-off speed of a jump (m/s): about 0.8 m up. */
const JUMP = 4.0;
/** Highest kerb or step you walk straight up (m). */
const STEP = 0.45;
/** Look speed with the stick fully over (rad/s). */
const TURN = 2.8;
const PITCH = 1.9;
/** The body for bumping into things: a box from just above step height to the top of the head. */
const HALF = new Vector3(0.24, 0.66, 0.24);
const BODY_Y = STEP + 0.02 + HALF.y;
/** The same, lying down: he fits under anything 0.8 m up. */
const LOW = new Vector3(0.24, 0.16, 0.24);
const LOW_Y = STEP + 0.02 + LOW.y;
const UPWARD = new Vector3(0, 1, 0);
/** Third-person camera: behind, above, and over the right shoulder (m). */
const BACK = 3.0;
const SHOULDER = 0.5;
const HEIGHT = 1.75;

const DOWN = new Vector3(0, -1, 0);
/** Vaulting: the lowest and highest tops you can vault (m above your feet), and how close you must be to it (m). */
const VAULT_MIN = 0.45;
const VAULT_MAX = 2.3;
const VAULT_REACH = 1.0;
const vaultDir = new Vector3();
const wish = new Vector3();
const from = new Vector3();
const to = new Vector3();
const step = new Vector3();
const fwd = new Vector3();
const right = new Vector3();
const pivot = new Vector3();
const offset = new Vector3();
const at = new Vector3();

export type FootView = 'third' | 'first';

/**
 * You, on foot: a fighter pilot walking at street level. The left stick walks
 * (relative to where you're looking), the right stick looks round, clicking
 * the left stick (or holding LB / Shift) sprints, and the right trigger throws
 * a punch. Walls, vehicles and parked cars stop you; kerbs and steps don't.
 *
 * Third person: the camera follows over your right shoulder, the body turns
 * to face the way you walk. First person: the camera is at your eyes.
 */
export class Walker {
  readonly pilot = new Pilot();
  view: FootView = 'third';
  /** Where you're looking (rad): yaw 0 = −Z, pitch + = up. */
  yaw = 0;
  pitch = 0;
  /** How far the rifle is up on the sights, 0..1 (set from the gun each frame). */
  /** The gun's under your coat: arms by your sides. */
  concealed = false;
  /** How fast you can go with what you're carrying (1 = nothing). */
  load = 1;
  ads = 0;
  /** The view's field of view now over the plain one (below 1 while zoomed in through a sight). */
  zoom = 1;
  /** Fired in the last moment: the body squares up to where you're looking. */
  shooting = false;
  /**
   * Looking through a magnifying scope (set from the gun each frame): the
   * view goes to your eye while it's up, even in third person, so you see
   * the scope picture and its full zoom.
   */
  scoping = false;
  /** Aim held this frame: it beats sprinting (you slow to a walk and bring the rifle up). */
  private aimHeld = false;
  private readonly vel = new Vector3();
  private vy = 0;
  /** On the ground (not jumping or falling). */
  get onGround(): boolean {
    return this.vy === 0;
  }
  /** The middle of the third-person view, eased along behind you. */
  private readonly follow = new Vector3();
  readonly cam = new Vector3();
  private camReady = false;

  constructor(private readonly collision: CollisionWorld) {}

  /** Your velocity now (m/s), including falling. */
  velocity(out: Vector3): Vector3 {
    return out.set(this.vel.x, this.vy, this.vel.z);
  }

  get pos(): Vector3 {
    return this.pilot.pos;
  }

  /** Stand at `p` (dropped onto whatever is below), facing `heading` (rad). */
  place(p: Vector3, heading: number): void {
    this.pilot.pos.copy(p);
    this.pilot.pos.y = this.ground(p.x, p.z, p.y + 1);
    this.pilot.heading = heading;
    this.pilot.gait = 0;
    this.pilot.punch = -1;
    this.yaw = heading;
    this.pitch = -0.1;
    this.vel.set(0, 0, 0);
    this.vy = 0;
    this.stagger = 0;
    this.camReady = false;
    this.chute = null;
    this.pilot.chute = false;
    this.pilot.crouched = false;
    this.pilot.crouch = 0;
    this.pilot.proned = false;
    this.pilot.prone = 0;
    this.pilot.slopeF = this.pilot.slopeR = 0;
    this.pressed = 'up';
    this.vaultT = -1;
    this.pilot.vault = -1;
    this.pilot.solve();
  }

  /** The camera is at your eyes: first person, or looking through a scope. */
  get firstPerson(): boolean {
    return this.view === 'first' || this.scoping;
  }

  get crouched(): boolean {
    return this.pilot.crouched;
  }

  /** Lying on your front (or going down to it). */
  get proned(): boolean {
    return this.pilot.proned;
  }

  /** How he was when crouch was last pressed: what letting go, or holding it, then does. */
  private pressed: 'up' | 'low' | 'flat' = 'up';

  /** Get up: right up, or only to a crouch. Not under something too low (returns false). */
  private rise(crouched: boolean): boolean {
    const p = this.pilot;
    if (p.proned) {
      for (const [x, z] of [[0, 0], [0.2, 0.2], [-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2]] as const) {
        from.set(p.pos.x + x, p.pos.y + 0.55, p.pos.z + z);
        if (this.collision.raySolid(from, UPWARD, 1.25) !== null) return false;
      }
    }
    p.proned = false;
    p.crouched = crouched;
    return true;
  }

  /** Crouch pressed, tapped (let go quickly) or held: down on a knee, back up, or flat on your front. */
  private posture(f: ControlState['foot']): void {
    const p = this.pilot;
    if (f.crouch) {
      this.pressed = p.proned ? 'flat' : p.crouched ? 'low' : 'up';
      // From standing it's at once: it's on the way down to lying as well.
      if (this.pressed === 'up') p.crouched = true;
    }
    if (f.crouchTap && this.pressed !== 'up') this.rise(this.pressed === 'flat');
    if (!f.prone || !this.canLie) return;
    if (this.pressed === 'flat') this.rise(false);
    else if (this.vy === 0 && this.stagger <= 0 && !this.chute && !p.bladeOut && p.punch < 0) {
      this.slideLeft = 0;
      p.crouched = p.proned = true;
    }
  }

  /** Allowed to lie down (not while you're down and waiting for a revive). */
  canLie = true;

  /** Seconds left of being knocked about (no control). */
  private stagger = 0;
  /**
   * Bailed out of the helicopter: 'free' falling for a moment, then 'open'
   * under the canopy, gliding down and steered with the left stick and the
   * look; null on your feet.
   */
  chute: 'free' | 'open' | null = null;
  private freeFor = 0;
  /** Leaning out (-1 left .. 1 right), eased; only while aiming. */
  lean = 0;
  /** Sliding (crouch pressed mid-sprint): seconds left, and the direction you're going. */
  private slideLeft = 0;
  private readonly slideDir = new Vector3();
  private slideTotal = 0;
  /** Vaulting or climbing over something: progress (s), how long it takes, and where it goes. */
  private vaultT = -1;
  private vaultLen = 0.6;
  private readonly vaultFrom = new Vector3();
  private readonly vaultMid = new Vector3();
  private readonly vaultTo = new Vector3();

  /** Mid-vault (no control). */
  get vaulting(): boolean {
    return this.vaultT >= 0;
  }

  /**
   * Jump pressed close to something too high to just jump (a fence, wall, car
   * or crate, up to about 2.3 m): find its top and whether there's room to go
   * over it (dropping down the far side) or up onto it, and start the climb.
   * Returns false if there's nothing to vault here.
   */
  private tryVault(dir: Vector3, airborne: boolean): boolean {
    const pos = this.pilot.pos;
    let d = Infinity;
    for (const h of [0.4, 0.9, 1.4]) {
      from.set(pos.x, pos.y + h, pos.z);
      const hit = this.collision.raySolid(from, dir, VAULT_REACH);
      if (hit !== null) d = Math.min(d, hit);
    }
    if (d === Infinity) return false;
    // The top of it: feel up its face until nothing's in the way (works for a thin fence as well as a wall).
    let top = NaN;
    for (let h = 0.45; h <= VAULT_MAX + 0.15; h += 0.08) {
      from.set(pos.x, pos.y + h, pos.z);
      if (this.collision.raySolid(from, dir, d + 0.35) === null) {
        top = pos.y + h - 0.04;
        break;
      }
    }
    if (Number.isNaN(top)) return false;
    const rise = top - pos.y;
    if (rise > VAULT_MAX || rise < (airborne ? 0.2 : VAULT_MIN)) return false;
    // Room above it for the body to go over.
    for (const h of [0.35, 0.85]) {
      from.set(pos.x, top + h, pos.z);
      if (this.collision.raySolid(from, dir, d + 1.0) !== null) return false;
    }
    // Onto it (a wide top: a car roof, a container, a wall top) or over it (a fence: drop down the far side).
    let landX = 0;
    let landZ = 0;
    let landY = top;
    let over = false;
    for (let k = d + 0.45; k <= d + 2.2; k += 0.25) {
      from.set(pos.x + dir.x * k, top + 0.6, pos.z + dir.z * k);
      const g = this.collision.raySolid(from, DOWN, 60);
      const y = g === null ? terrainHeight(from.x, from.z) : from.y - g;
      if (y < top - 0.3) {
        // Wide enough to stand on (a car roof, a wall top): climb up onto it instead.
        if (k - d > 1.25) break;
        over = true;
        landX = pos.x + dir.x * (k + 0.35);
        landZ = pos.z + dir.z * (k + 0.35);
        break;
      }
      if (k <= d + 0.75) {
        landX = from.x;
        landZ = from.z;
        landY = Math.max(top, y);
      }
    }
    if (!over && landX === 0 && landZ === 0) return false;
    this.vaultFrom.copy(pos);
    // Up to the edge first (feet just clear of the top), then over or on.
    this.vaultMid.set(pos.x + dir.x * Math.max(0, d - 0.25), top + 0.12, pos.z + dir.z * Math.max(0, d - 0.25));
    this.vaultTo.set(landX, over ? top + 0.08 : landY, landZ);
    this.vaultLen = 0.32 + rise * 0.2;
    this.vaultT = 0;
    vaultDir.copy(dir);
    this.slideLeft = 0;
    this.pilot.crouched = false;
    this.pilot.heading = Math.atan2(dir.x, -dir.z);
    return true;
  }

  /** One step of a vault: the body follows its path, and lets go (falling, if it went over) at the end. */
  private vaultStep(dt: number): void {
    this.vaultT += dt;
    const t = Math.min(1, this.vaultT / this.vaultLen);
    const pos = this.pilot.pos;
    const ease = (x: number) => x * x * (3 - 2 * x);
    if (t < 0.5) {
      const u = ease(t / 0.5);
      pos.lerpVectors(this.vaultFrom, this.vaultMid, u);
      // Up faster than across: hands on top, then the legs come up.
      pos.y = this.vaultFrom.y + (this.vaultMid.y - this.vaultFrom.y) * Math.sin((t / 0.5) * Math.PI * 0.5);
    } else {
      const u = ease((t - 0.5) / 0.5);
      pos.lerpVectors(this.vaultMid, this.vaultTo, u);
      pos.y += Math.sin(u * Math.PI) * 0.12;
    }
    this.pilot.vault = t;
    if (t >= 1) {
      this.vaultT = -1;
      this.pilot.vault = -1;
      // Carry on the way you went; if it went over, gravity takes you down the far side.
      this.vel.copy(vaultDir).multiplyScalar(2.5);
      this.vy = 0;
    }
  }

  /** In the air at `p` (not put down on the ground), facing `heading`, moving at `vel`: falling, about to open the parachute. */
  placeAir(p: Vector3, heading: number, vel: Vector3): void {
    this.place(p, heading);
    this.pilot.pos.copy(p);
    this.vel.set(vel.x, 0, vel.z);
    this.vy = vel.y === 0 ? -0.01 : vel.y;
    this.chute = 'free';
    this.freeFor = 0;
  }

  /** Knocked by something hitting you at `speed` (m/s) going along `dir` (flat, unit): thrown that way and up off your feet. */
  knock(dir: Vector3, speed: number): void {
    this.vel.set(dir.x, 0, dir.z).multiplyScalar(speed);
    this.vy = Math.min(5, 1.5 + speed * 0.3);
    this.stagger = 0.6;
    this.pilot.punch = -1;
  }

  /** Current speed over the ground (m/s). */
  /** Running flat out (the rifle can't be fired or aimed). */
  get sprinting(): boolean {
    return this.pilot.gait === 2 && !this.aimHeld;
  }

  get speed(): number {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  /** Just look round (riding in a car with the rifle): the view turns as it does on foot. */
  turnView(dt: number, lookX: number, lookY: number): void {
    this.look(dt, lookX, lookY);
  }

  /**
   * Turn the view by the right stick. Aimed, it turns slower the more the
   * sight zooms in (so an 8× scope sweeps across the screen no faster than
   * the plain view does), scaled by the Scope look speed setting, and small
   * stick movements count for less, for fine corrections on a far target.
   */
  private look(dt: number, lookX: number, lookY: number): void {
    const ads = this.ads;
    const fine = Math.min(1 - 0.55 * ads, this.zoom) * (1 + (settings.input.scopeSpeed - 1) * ads) * settings.input.lookSpeed;
    const k = 0.6 * ads;
    const curve = (v: number) => v * (1 - k) + v * v * v * k;
    this.yaw += curve(lookX) * TURN * fine * dt;
    this.pitch = Math.max(-1.2, Math.min(1.1, this.pitch + curve(lookY) * PITCH * fine * dt));
  }

  /** Walk, look and punch for one frame. Returns true on the frame a punch lands. */
  update(dt: number, f: ControlState['foot']): boolean {
    const p = this.pilot;
    // Slower, finer look while aimed down the sight.
    this.look(dt, f.lookX, f.lookY);
    fwd.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    right.set(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    if (this.vaultT >= 0) {
      this.vaultStep(dt);
      p.gait = 0;
      p.air = false;
      p.sliding = false;
      p.armed = true;
      p.aiming = false;
      p.look = this.firstPerson ? this.pitch : this.pitch * 0.5;
      p.advance(dt, 0);
      p.solve();
      return false;
    }

    wish.copy(right).multiplyScalar(f.moveX).addScaledVector(fwd, f.moveY);
    const amount = Math.min(1, wish.length());
    if (amount > 0.01) wish.normalize();
    // Crouch (a toggle): sprinting or jumping stands you back up.
    this.aimHeld = f.aim;
    const leanTo = f.aim && !this.chute ? MathUtils.clamp(f.lean ?? 0, -1, 1) : 0;
    this.lean += (leanTo - this.lean) * Math.min(1, dt * 10);
    const running = f.sprint && !f.aim && amount > 0.5;
    // Crouch at a sprint on the ground: a slide, low on one knee, that carries you on and slows to a crouch.
    if (f.crouch && this.slideLeft <= 0 && this.sprinting && this.vy === 0 && !this.chute && this.speed > SPRINT * 0.8) {
      this.slideLeft = SLIDE_TIME;
      this.slideTotal = 0;
      this.slideDir.set(this.vel.x, 0, this.vel.z).normalize();
      p.crouched = true;
      this.pressed = 'up';
    } else this.posture(f);
    if (running && this.slideLeft <= 0) this.rise(false);
    if (p.proned && (this.stagger > 0 || p.bladeOut || !this.canLie)) this.rise(true);
    let jump = f.jump;
    if (jump && this.slideLeft > 0) {
      // Jump out of a slide: up and away at speed.
      this.slideLeft = 0;
      p.crouched = false;
    } else if (jump && p.crouched) {
      this.rise(false);
      jump = false;
    }
    // Punching plants your feet: you can shuffle, not run, mid-punch. Aiming beats sprinting.
    const gunUp = this.ads > 0.3 || this.shooting;
    const pace = p.crouched ? CROUCH_PACE : 1;
    const top = p.proned
      ? this.load * (gunUp ? CRAWL_AIM : CRAWL)
      : this.load * (running && !gunUp ? SPRINT : WALK * pace * (1 - 0.4 * this.ads)) * (p.punch >= 0 ? 0.35 : 1) * (p.prone > 0.05 ? 0.4 : 1);
    wish.multiplyScalar(amount * top);
    // Under the canopy it glides forward the way you're looking (faster with the stick forward, a crawl
    // with it back) and slips sideways; falling before it opens you can only lean a little.
    if (this.chute === 'open') wish.copy(fwd).multiplyScalar(4.5 + 3.5 * f.moveY).addScaledVector(right, 3 * f.moveX);
    else if (this.chute === 'free') {
      wish.copy(fwd).multiplyScalar(3 * f.moveY).addScaledVector(right, 3 * f.moveX);
      // The canopy opens a second into the fall.
      if ((this.freeFor += dt) > 1) {
        this.chute = 'open';
        p.chute = true;
      }
    }
    if (this.chute) {
      p.crouched = p.proned = false;
      jump = false;
    }
    const grounded = this.vy === 0;
    // A knock (a car hitting you) carries you off your feet for a moment before you can steer again.
    this.stagger = Math.max(0, this.stagger - dt);
    if (this.slideLeft > 0) {
      // The slide: fast at first, easing off; you can steer it a little.
      this.slideLeft -= dt;
      // Downhill keeps it going: the steeper the slope ahead, the less it slows (and it can even speed up).
      const here = this.pilot.pos;
      const ahead = this.ground(here.x + this.slideDir.x * 0.8, here.z + this.slideDir.z * 0.8, here.y + 1);
      const slope = (here.y - ahead) / 0.8;
      if (slope > 0.04) {
        this.slideTotal += dt;
        if (this.slideTotal < SLIDE_MAX) this.slideLeft = Math.min(SLIDE_TIME, this.slideLeft + dt * Math.min(1.6, slope * 6));
      }
      const k = Math.max(0, this.slideLeft / SLIDE_TIME);
      this.slideDir.addScaledVector(right, f.moveX * dt * 0.8).normalize();
      this.vel.copy(this.slideDir).multiplyScalar(CROUCH_PACE * WALK + (SLIDE_SPEED - CROUCH_PACE * WALK) * Math.sqrt(k));
      if (!grounded || this.stagger > 0) this.slideLeft = 0;
    } else if (this.stagger <= 0) this.vel.lerp(wish, Math.min(1, dt * (grounded ? 10 : 1.5)));
    // Jump (A): next to something too high to jump, vault it (also pressed again in mid-air);
    // otherwise jump, only from the ground and not mid-punch.
    if (jump && p.punch < 0 && this.stagger <= 0 && !this.chute) {
      // The way you're going (or, standing still, the way you're looking or facing).
      if (this.speed > 0.5) vaultDir.set(this.vel.x, 0, this.vel.z).normalize();
      else if (this.firstPerson || gunUp) vaultDir.copy(fwd);
      else vaultDir.set(Math.sin(p.heading), 0, -Math.cos(p.heading));
      if (this.tryVault(vaultDir, !grounded)) {
        this.vaultStep(0);
        p.solve();
        return false;
      }
      if (grounded) this.vy = JUMP;
    }

    this.move(dt);
    this.lie(dt);

    const sliding = this.slideLeft > 0;
    const speed = this.speed;
    // Sliding, the body takes the still crouch: down on one knee, the other leg out in front.
    p.gait = sliding || speed < 0.25 ? 0 : speed > 4 ? 2 : 1;
    p.sliding = sliding;
    p.air = this.vy !== 0;
    if (f.punch && !p.proned && p.throwPunch()) p.heading = this.yaw;
    // Turn the body: in first person with your view, in third person towards where you're walking.
    const square = this.firstPerson || p.punch >= 0 || gunUp || p.proned;
    const face = square || speed < 0.25 ? this.yaw : Math.atan2(this.vel.x, -this.vel.z);
    if (p.proned) p.heading += wrap(face - p.heading) * Math.min(1, dt * 9);
    else if (square) p.heading = face;
    else if (speed >= 0.25) p.heading += wrap(face - p.heading) * Math.min(1, dt * 10);
    p.look = this.firstPerson ? this.pitch : this.pitch * 0.5;
    p.armed = !this.concealed;
    p.aiming = gunUp;
    p.aimPitch = this.pitch;
    const hit = p.advance(dt, sliding ? 0 : speed, speed > 0.1 ? wrap(Math.atan2(this.vel.x, -this.vel.z) - p.heading) : 0);
    p.solve();
    return hit;
  }

  /** Feel how the ground slopes under him, and lying down keep his head and boots out of the walls. */
  private lie(dt: number): void {
    const p = this.pilot;
    const pos = p.pos;
    if (this.vy !== 0) return;
    fwd.set(Math.sin(p.heading), 0, -Math.cos(p.heading));
    const flat = p.prone > 0;
    if (flat) {
      from.copy(pos).y += 0.35;
      const ahead = this.collision.raySolid(from, fwd, LIE_AHEAD);
      const behind = this.collision.raySolid(from, offset.copy(fwd).negate(), LIE_BEHIND);
      const push = (behind === null ? 0 : LIE_BEHIND - behind) - (ahead === null ? 0 : LIE_AHEAD - ahead);
      if (push !== 0 && (ahead === null || behind === null)) pos.addScaledVector(fwd, push * Math.min(1, dt * 12));
    }
    const reach = flat ? 0.7 : 0.4;
    const feel = (dx: number, dz: number) => {
      const y = this.ground(pos.x + dx * reach, pos.z + dz * reach, pos.y) - pos.y;
      return Math.abs(y) > reach * 0.9 ? 0 : y;
    };
    const f = (feel(fwd.x, fwd.z) - feel(-fwd.x, -fwd.z)) / (2 * reach);
    const r = (feel(-fwd.z, fwd.x) - feel(fwd.z, -fwd.x)) / (2 * reach);
    const k = 1 - Math.exp(-dt * 10);
    p.slopeF += (f - p.slopeF) * k;
    p.slopeR += (r - p.slopeR) * k;
  }

  /** Move by the velocity, sliding along anything in the way, then stand on the ground (or fall). */
  private move(dt: number): void {
    const pos = this.pilot.pos;
    step.copy(this.vel).multiplyScalar(dt);
    for (let i = 0; i < 3 && step.lengthSq() > 1e-8; i++) {
      const flat = this.pilot.proned;
      from.copy(pos).y += flat ? LOW_Y : BODY_Y;
      to.copy(from).add(step);
      const hit = this.collision.sweepWalker(flat ? LOW : HALF, from, to);
      if (!hit) {
        pos.add(step);
        break;
      }
      const toi = Math.max(0, hit.toi - 0.02);
      pos.addScaledVector(step, toi);
      step.multiplyScalar(1 - toi);
      // Slide along the wall: take away the part of the move into it (flat, so you don't climb walls).
      const n = hit.normal;
      const len = Math.hypot(n.x, n.z);
      if (len < 1e-3) break;
      const nx = n.x / len;
      const nz = n.z / len;
      const into = step.x * nx + step.z * nz;
      if (into < 0) {
        step.x -= into * nx;
        step.z -= into * nz;
        const v = this.vel.x * nx + this.vel.z * nz;
        this.vel.x -= v * nx;
        this.vel.z -= v * nz;
      }
      step.y = 0;
    }

    const ground = this.ground(pos.x, pos.z, pos.y);
    if (this.vy === 0 && pos.y - ground <= STEP && ground - pos.y <= STEP) {
      // On the ground: follow it up kerbs and down steps.
      pos.y = ground;
    } else {
      this.vy -= 9.81 * dt;
      // The open canopy brakes the fall to a steady sink.
      if (this.chute === 'open' && this.vy < -4.5) this.vy += (-4.5 - this.vy) * Math.min(1, dt * 3);
      pos.y += this.vy * dt;
      if (pos.y <= ground) {
        pos.y = ground;
        this.vy = 0;
        if (this.chute) {
          // Down: the canopy collapses behind you and you're on your feet, a step or two to steady yourself.
          this.chute = null;
          this.pilot.chute = false;
          this.stagger = 0.35;
        }
      }
    }
  }

  /** Height of whatever you'd be standing on at (x, z), looking down from a little above `y`. */
  private ground(x: number, z: number, y: number): number {
    from.set(x, y + STEP + 0.05, z);
    const d = this.collision.raySolid(from, DOWN, 60);
    return d === null ? terrainHeight(x, z) : from.y - d;
  }

  /** Stood inside something that moves (a transport's cabin): how far along `dir` its walls are from `from`, or null. */
  within: ((from: Vector3, dir: Vector3, max: number) => number | null) | null = null;

  /** Where the camera should be and what it looks at. */
  camera(dt: number, eye: Vector3, target: Vector3): void {
    const p = this.pilot;
    p.hideHead = this.firstPerson;
    const cp = Math.cos(this.pitch);
    fwd.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    // Leaning: the head goes out sideways and a little down (not through a wall).
    right.set(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    let leanOut = 0;
    if (Math.abs(this.lean) > 0.01) {
      p.eye(at);
      const dir = Math.sign(this.lean);
      const wall = this.collision.rayStatic(at, offset.copy(right).multiplyScalar(dir), LEAN_OUT + 0.2);
      leanOut = this.lean * (wall === null ? LEAN_OUT : Math.max(0, wall - 0.2));
    }
    if (this.firstPerson) {
      p.eye(eye);
      eye.addScaledVector(right, leanOut);
      eye.y -= Math.abs(leanOut) * 0.15;
      target.copy(eye).add(fwd);
      this.cam.copy(eye);
      this.camReady = false;
      return;
    }
    right.set(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    pivot.copy(p.pos);
    pivot.y += HEIGHT - p.drop;
    // Steps, kerbs and your own movement are eased a little; where you look is not, so the view turns the instant you do.
    if (!this.camReady || pivot.distanceToSquared(this.follow) > 4) this.follow.copy(pivot);
    else pivot.copy(this.follow.lerp(pivot, 1 - Math.exp(-dt * 24)));
    this.camReady = true;
    pivot.addScaledVector(right, leanOut);
    // Back along the view, out over the shoulder; pulled in if a wall is behind you.
    // Aiming in third person: in tight over the shoulder.
    pivot.y -= 0.12 * this.ads;
    offset.copy(fwd).multiplyScalar(-(BACK - 1.6 * this.ads)).addScaledVector(right, SHOULDER + 0.1 * this.ads);
    offset.y += 0.25 - 0.1 * this.ads;
    const len = offset.length();
    offset.divideScalar(len);
    const solid = this.collision.rayStatic(pivot, offset, len + 0.3);
    const inside = this.within?.(pivot, offset, len + 0.3) ?? null;
    const wall = inside === null ? solid : Math.min(inside, solid ?? Infinity);
    const dist = wall === null ? len : Math.max(0.3, wall - 0.3);
    at.copy(pivot).addScaledVector(offset, dist);
    this.cam.copy(at);
    eye.copy(this.cam);
    target.copy(pivot).addScaledVector(right, SHOULDER + 0.1 * this.ads).addScaledVector(fwd, 12);
  }
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
