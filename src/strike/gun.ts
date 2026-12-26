import { MathUtils, Vector3, type Object3D } from 'three';
import type { DroneSound } from '../audio/droneSound';
import { AMMO, BARRELS, GRIPS, MAGS, MUZZLES, OPTICS, STOCKS, WEAPONS, loadoutKey, magRounds, type Loadout } from './loadout';
import { bakedRifle, disposeRifle, viewRifle, type RifleBody, type RifleParts } from './rifle';

/*
 * The pilot's gun (the carbine, SMG, shotgun, battle rifle, machine gun or
 * bolt-action rifle: strike/loadout.ts WEAPONS): magazine, rate of fire,
 * reloading, spread and recoil, working the bolt, and the first-person
 * viewmodel (the gun with gloved hands, held at the hip or up to the eye on
 * the sight), all set up from the Armoury loadout. What a round hits is worked
 * out in main.ts; this is the weapon itself.
 */

/** Spread (rad, half-angle): from the hip, aimed, and extra while moving / per round of sustained fire. */
const HIP_SPREAD = 0.026;
const ADS_SPREAD = 0.0015;
const MOVE_SPREAD = 0.018;
const BLOOM_PER_SHOT = 0.004;
const MAX_BLOOM = 0.03;
/** Crouched: a steadier stance, so a tighter cone. */
const CROUCH_SPREAD = 0.7;
/** Lying down: spread, and kick. */
const PRONE_SPREAD = 0.45;
const PRONE_KICK = 0.6;
/** View climb per round (rad), aimed and from the hip. */
const KICK_ADS = 0.009;
const KICK_HIP = 0.014;

/** Where the viewmodel sits in front of the camera at the hip. */
const HIP = new Vector3(0.185, -0.15, -0.55);
/** How long bringing a newly chosen gun up takes (s). */
const EQUIP_SEC = 0.45;
/** Field of view (deg) when not aiming. */
export const FOV = 75;

/** The foregrip hand position the reload moves are laid out from, relative to where the magazine seats. */
const GRIP_FROM_MAG = new Vector3(-0.004, -0.015, -0.28);
const tmp = new Vector3();
const tmp3 = new Vector3();
const tmp2 = new Vector3();
const smooth = (t: number) => t * t * (3 - 2 * t);

/** A keyframed track of positions: [time 0..1, x, y, z]. */
type Track = readonly (readonly [number, number, number, number])[];

function sample(track: Track, t: number, out: Vector3): Vector3 {
  if (t <= track[0]![0]) return out.set(track[0]![1], track[0]![2], track[0]![3]);
  for (let i = 1; i < track.length; i++) {
    const b = track[i]!;
    if (t <= b[0]) {
      const a = track[i - 1]!;
      const k = smooth((t - a[0]) / Math.max(1e-6, b[0] - a[0]));
      return out.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k);
    }
  }
  const z = track[track.length - 1]!;
  return out.set(z[1], z[2], z[3]);
}

/*
 * The reload, as fractions of its length. The rifle rolls over to show the
 * magwell; the left hand leaves the foregrip, thumbs the release and the old
 * magazine drops away; the hand goes down to the pouch and comes back up with
 * a fresh one, rocks it into the well, slaps it home, then (from empty) hits
 * the bolt catch, and goes back to the foregrip as the rifle comes level.
 * Hand and magazine offsets are from their rest positions (m, model space).
 */
const HAND_FULL: Track = [
  [0, 0, 0, 0],
  [0.1, 0.03, -0.05, 0.28],
  [0.16, 0.03, -0.06, 0.28],
  [0.3, 0.06, -0.38, 0.3],
  [0.4, 0.06, -0.38, 0.3],
  [0.56, 0.03, -0.12, 0.28],
  [0.64, 0.03, -0.08, 0.28],
  [0.7, 0.03, -0.11, 0.28],
  [0.74, 0.03, -0.07, 0.28],
  [0.8, -0.02, 0.03, 0.31],
  [0.84, -0.015, 0.035, 0.31],
  [1, 0, 0, 0],
];
const HAND_TACTICAL: Track = [
  [0, 0, 0, 0],
  [0.12, 0.03, -0.05, 0.28],
  [0.18, 0.03, -0.06, 0.28],
  [0.34, 0.06, -0.38, 0.3],
  [0.42, 0.06, -0.38, 0.3],
  [0.62, 0.03, -0.12, 0.28],
  [0.72, 0.03, -0.08, 0.28],
  [0.78, 0.03, -0.11, 0.28],
  [0.83, 0.03, -0.07, 0.28],
  [1, 0, 0, 0],
];
/** The magazine: out and falling, gone, then in the hand on its way up and seated. */
const MAG_OUT: Track = [
  [0, 0, 0, 0],
  [0.12, 0, 0, 0],
  [0.16, 0, -0.04, 0.005],
  [0.3, 0.02, -0.45, 0.03],
];

interface Cue {
  at: number;
  run: (g: Gun) => void;
}

/** How long a weapon inspect takes (s). */
const INSPECT_SEC = 4.2;

/** Inspect key poses: [time, x, y, z, yaw, pitch, roll]; smoothly blended between. */
const INSPECT_KEYS: number[][] = [
  [0.0, 0, 0, 0, 0, 0, 0],
  [0.12, -0.08, 0.05, -0.03, 0.8, 0.1, -0.35], // up, turned to show the left side
  [0.3, -0.07, 0.06, -0.03, 0.7, 0.18, -0.3], // a slow drift while you look it over
  [0.42, -0.05, 0.09, 0.0, 0.2, -0.55, 0.05], // tipped up to look down the rail and sight
  [0.58, -0.09, 0.05, -0.02, -0.35, 0.05, 1.05], // rolled right over: the other side
  [0.66, -0.08, 0.04, -0.02, -0.3, 0.0, 0.95],
  [0.74, -0.06, 0.02, -0.01, 0.15, 0.25, -0.25], // canted to check the magazine
  [0.88, -0.05, 0.03, -0.01, 0.12, 0.2, -0.2],
  [1.0, 0, 0, 0, 0, 0, 0],
];

function inspectPose(t: number): [number, number, number, number, number, number] {
  let i = 0;
  while (i < INSPECT_KEYS.length - 2 && t > INSPECT_KEYS[i + 1]![0]!) i++;
  const a = INSPECT_KEYS[i]!, b = INSPECT_KEYS[i + 1]!;
  const u = smooth(MathUtils.clamp((t - a[0]!) / (b[0]! - a[0]!), 0, 1));
  return [1, 2, 3, 4, 5, 6].map((j) => a[j]! + (b[j]! - a[j]!) * u) as [number, number, number, number, number, number];
}

export interface Trigger {
  fire: boolean;
  aim: boolean;
  reload: boolean;
  inspect?: boolean;
}

/** Built guns kept ready: one of each, the two arenas' set-ups, and a few Armoury changes. */
const KEEP_BUILT = 14;

export class Gun {
  loadout!: Loadout;
  mag = 30;
  /** Spare rounds for reloading (shared by every gun). Infinite outside zombie mode. */
  reserve = Infinity;
  /** Reload time multiplier (a zombie-mode perk makes it quicker). */
  reloadMul = 1;
  magSize = 30;
  /** Seconds of reload left, or 0. */
  reloading = 0;
  /** Inspecting the gun: seconds left of the turn-it-over-in-your-hands move. */
  inspecting = 0;
  /** Seconds left of bringing a newly chosen gun up, or 0 (it can't fire until it's up). */
  equipping = 0;
  /** Rounds left in each gun you've put away, for when you switch back to it. */
  private readonly ammo = new Map<string, number>();
  /** 0 at the hip, 1 fully aimed down the sight. */
  ads = 0;
  /** Time since the last round (s). */
  sinceShot = 10;
  /** Recoil to put into the view this frame (rad): the caller adds it to pitch / yaw. */
  readonly recoil = { pitch: 0, yaw: 0 };
  /** First-person rifle with hands, hung off the camera (drawn in its own pass). */
  view!: RifleParts;
  /** Third-person rifle, placed on the pilot's hands. */
  body!: RifleBody;
  private key = '';
  /** Guns already built, oldest first. */
  private readonly made = new Map<string, { view: RifleParts; body: RifleBody }>();
  private reloadLen = 1;
  private reloadFull = false;
  private cues: Cue[] = [];
  private cool = 0;
  private bloom = 0;
  /** Crouched down (set by the game each frame): steadier aim. */
  crouched = false;
  /** Fired lying down: steadier still. */
  prone = false;
  private kick = 0;
  private wasFiring = false;
  private swayT = 0;
  private readonly sway = new Vector3();
  /** How far into the sprint carry the viewmodel is (0..1), eased. */
  private sprintK = 0;
  /** Climb still to come back down once you ease off the trigger (rad). */
  private settle = 0;
  private readonly adsAt = new Vector3();
  /** Working the bolt after a shot (bolt-action): seconds into it, or −1. */
  private boltT = -1;
  private readonly gripRest = new Vector3();

  constructor(
    /** What the first-person rifle hangs off: follows the camera (see ViewModelPass). */
    private readonly viewParent: Object3D,
    private readonly sound: DroneSound,
    private readonly bodyParent: Object3D,
    loadout: Loadout,
  ) {
    this.setLoadout(loadout);
  }

  /** Build the rifle for a set-up (from the Armoury). Keeps the rounds in the magazine where it can. */
  setLoadout(l: Loadout): void {
    const key = loadoutKey(l);
    if (key === this.key) return;
    const wasVisible = this.view?.group.visible ?? false;
    if (this.view) this.viewParent.remove(this.view.group);
    if (this.body) this.bodyParent.remove(this.body.group);
    this.key = key;
    // Building a gun takes long enough to drop frames, so the last few set-ups are kept ready.
    let made = this.made.get(key);
    if (made) this.made.delete(key);
    else made = { view: viewRifle(l), body: bakedRifle(l) };
    this.made.set(key, made);
    for (const [old, m] of this.made) {
      if (this.made.size <= KEEP_BUILT) break;
      this.made.delete(old);
      disposeRifle(m.view);
    }
    // Another gun: put this one away with what's left in it, and bring the new one up as you left it.
    const other = this.loadout && this.loadout.gun !== l.gun;
    if (other) {
      this.ammo.set(this.loadout.gun, this.mag);
      this.mag = this.ammo.get(l.gun) ?? Infinity;
      this.equipping = EQUIP_SEC;
      this.ads = 0;
    }
    this.loadout = l;
    this.view = made.view;
    this.view.group.visible = wasVisible;
    this.viewParent.add(this.view.group);
    this.body = made.body;
    this.body.group.visible = false;
    this.bodyParent.add(this.body.group);
    const o = OPTICS[l.optic];
    this.adsAt.set(0, -o.y, -o.eye);
    this.magSize = magRounds(l);
    this.gripRest.copy(this.view.magRest).add(GRIP_FROM_MAG);
    this.boltT = -1;
    this.mag = Math.min(this.mag, this.magSize);
    this.reloading = 0;
  }

  /** Ready to go again with a full magazine (respawn). */
  reset(): void {
    this.mag = this.magSize;
    this.ammo.clear();
    this.reloading = 0;
    this.equipping = 0;
    this.ads = 0;
    this.cool = 0;
    this.bloom = 0;
    this.kick = 0;
    this.settle = 0;
  }

  /** Field of view (deg) fully aimed with this sight. */
  get adsFov(): number {
    return OPTICS[this.loadout.optic].fov;
  }

  /** A magnifying scope: looked through as a full-screen sight picture once aimed. */
  get scoped(): boolean {
    return OPTICS[this.loadout.optic].scope;
  }

  get suppressed(): boolean {
    return MUZZLES[this.loadout.muzzle].suppressed;
  }

  /** How big the muzzle flash is. */
  get flash(): number {
    return MUZZLES[this.loadout.muzzle].flash;
  }

  /** The gun's stats (WEAPONS). */
  get weapon(): (typeof WEAPONS)[keyof typeof WEAPONS] {
    return WEAPONS[this.loadout.gun];
  }

  /** Rounds (pellets) each shot sends downrange. */
  get pellets(): number {
    return this.weapon.pellets;
  }

  get laserOn(): boolean {
    return this.loadout.laser !== 'off';
  }

  /** What the barrel and stock together do to aiming, spread and recoil (the launcher has neither). */
  private get parts(): { aim: number; spread: number; recoil: number } {
    const l = this.loadout;
    if (l.gun === 'launcher') return { aim: 1, spread: 1, recoil: 1 };
    const b = BARRELS[l.barrel], s = STOCKS[l.stock];
    return { aim: b.aim * s.aim, spread: b.spread * s.spread, recoil: b.recoil * s.recoil };
  }

  /** How far a round carries (m): the gun's range, longer or shorter with the barrel. */
  get range(): number {
    return this.weapon.range * (this.loadout.gun === 'launcher' ? 1 : BARRELS[this.loadout.barrel].range);
  }

  /** The rounds loaded (damage to other players and to vehicles, tracers). */
  get rounds(): (typeof AMMO)[keyof typeof AMMO] {
    return AMMO[this.loadout.ammo];
  }

  /** Half-angle of the cone a round leaves in (rad). */
  spread(moving: number): number {
    const w = this.weapon;
    // The sights line up well before the rifle is all the way up: most of the accuracy comes early.
    const settled = 1 - (1 - this.ads) ** 3;
    // Moving opens the cone, but creeping or a drifting stick while aimed doesn't, and a
    // settled scope shrugs most of it off: still means still, so a held headshot lands.
    const creep = MathUtils.lerp(0, 0.9, settled);
    const move = Math.min(1, Math.max(0, moving - creep) / 4) * (1 - (this.scoped ? 0.85 : 0.6) * settled);
    // Through a settled scope the last shot's bloom is gone by the time the bolt is worked.
    const bloom = this.scoped ? this.bloom * (1 - settled) : this.bloom;
    const base = MathUtils.lerp(HIP_SPREAD * w.hip, ADS_SPREAD * w.ads, settled) + MOVE_SPREAD * move + bloom;
    const l = this.loadout;
    return Math.max(w.cone, base * GRIPS[l.grip].spread * this.parts.spread * (this.prone ? PRONE_SPREAD : this.crouched ? CROUCH_SPREAD : 1));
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
    const l = this.loadout;
    const w = this.weapon;
    const aimRate = 6 / (OPTICS[l.optic].aimTime * MAGS[l.mag].aim * GRIPS[l.grip].aim * this.parts.aim * w.aim);
    if (this.equipping > 0) this.equipping = Math.max(0, this.equipping - dt);
    const wantAim = t.aim && canShoot && this.reloading === 0 && this.equipping === 0;
    // Bolt-action: lift, pull back (the case flies out), push forward and lock.
    if (this.boltT >= 0) {
      const before = this.boltT;
      this.boltT += dt;
      const at = (s: number) => before < s && this.boltT >= s;
      if (at(0.32)) this.sound.reload('boltOpen');
      if (at(0.62)) this.sound.reload('boltClose');
      if (this.boltT > w.rate) this.boltT = -1;
    }
    this.ads = MathUtils.clamp(this.ads + (wantAim ? dt * aimRate : -dt * 7), 0, 1);
    // Inspect: I, or reload with the magazine already full. Firing, aiming or reloading breaks it off.
    if (this.inspecting > 0) {
      const before = 1 - this.inspecting / INSPECT_SEC;
      this.inspecting = Math.max(0, this.inspecting - dt);
      const now = 1 - this.inspecting / INSPECT_SEC;
      const at = (x: number) => before < x && now >= x;
      if (at(0.06)) this.sound.gunClick(0.7, 0.18); // a hand shifting on the grip
      if (at(0.5)) this.sound.gunClick(1.2, 0.15); // a tap on the rail
      if (at(0.72)) this.sound.reload('release');
      if (at(0.84)) this.sound.reload('seat');
      if (t.fire || wantAim || (t.reload && this.mag < this.magSize)) this.inspecting = 0;
    } else if ((t.inspect || (t.reload && this.mag >= this.magSize)) && this.reloading === 0 && this.equipping === 0 && this.boltT < 0 && this.ads < 0.1) {
      this.inspecting = INSPECT_SEC;
    }

    if (this.reloading > 0) {
      const before = 1 - this.reloading / this.reloadLen;
      this.reloading = Math.max(0, this.reloading - dt);
      const now = 1 - this.reloading / this.reloadLen;
      for (const c of this.cues) if (c.at > before && c.at <= now) c.run(this);
      if (this.reloading === 0) {
        const take = Math.min(this.magSize - this.mag, this.reserve);
        this.mag += take;
        this.reserve -= take;
      }
      return 0;
    }
    // Still bringing a new gun up.
    if (this.equipping > 0) {
      this.wasFiring = t.fire;
      return 0;
    }
    if (t.reload && this.mag < this.magSize && this.reserve > 0) {
      this.startReload();
      return 0;
    }
    if (!t.fire || !canShoot) {
      this.wasFiring = false;
      return 0;
    }
    // Semi-auto and bolt guns: one shot per pull of the trigger.
    const pulled = !this.wasFiring;
    if (!w.auto && !pulled) return 0;
    if (this.mag === 0) {
      if (!this.wasFiring) this.sound.gunClick(1.6, 0.4);
      this.wasFiring = true;
      return 0;
    }
    this.wasFiring = true;
    const kickScale = MUZZLES[l.muzzle].recoil * GRIPS[l.grip].recoil * this.parts.recoil * w.kick * (this.prone ? PRONE_KICK : 1);
    let shots = 0;
    while (this.cool <= 0 && this.mag > 0 && shots < (w.auto ? 2 : 1)) {
      this.cool = (w.auto ? this.cool : 0) + w.rate;
      this.mag--;
      shots++;
      this.sinceShot = 0;
      this.bloom = Math.min(MAX_BLOOM, this.bloom + BLOOM_PER_SHOT * (1 - 0.7 * this.ads) * kickScale);
      this.kick = Math.min(1.6, this.kick + Math.min(1.5, Math.sqrt(w.kick)));
      const climb = MathUtils.lerp(KICK_HIP, KICK_ADS, this.ads) * (0.8 + Math.random() * 0.4) * kickScale;
      this.recoil.pitch += climb;
      this.settle += climb * 0.7;
      this.recoil.yaw += (Math.random() - 0.45) * MathUtils.lerp(0.012, 0.005, this.ads) * kickScale;
      // (The launcher's own sound is played with its missile.)
      if (l.gun !== 'launcher') this.sound.rifleShot(0, this.suppressed, w.heavy);
      if (w.bolt) this.boltT = 0;
    }
    if (this.mag === 0 && this.reserve > 0) this.startReload();
    return shots;
  }

  private startReload(): void {
    this.reloadFull = this.mag === 0;
    this.reloadLen = MAGS[this.loadout.mag].reload * this.weapon.reload * (this.reloadFull ? 1 : 0.85) * this.reloadMul;
    this.boltT = -1;
    this.reloading = this.reloadLen;
    this.ads = Math.min(this.ads, 0.4);
    const s = this.sound;
    const drum = this.loadout.mag === 'drum' || this.loadout.gun === 'lmg';
    this.cues = this.reloadFull
      ? [
          { at: 0.13, run: () => s.reload('release') },
          { at: 0.33, run: () => s.reload(drum ? 'dropHeavy' : 'drop') },
          { at: 0.6, run: () => s.reload('insert') },
          { at: 0.66, run: () => s.reload('seat') },
          { at: 0.8, run: () => s.reload('bolt') },
        ]
      : [
          { at: 0.15, run: () => s.reload('release') },
          { at: 0.37, run: () => s.reload(drum ? 'dropHeavy' : 'drop') },
          { at: 0.66, run: () => s.reload('insert') },
          { at: 0.74, run: () => s.reload('seat') },
        ];
  }

  /**
   * Place the first-person rifle for this frame: bobbing with your stride,
   * swaying as you turn, punched back by each round, rolled over and the
   * magazine swapped by hand for a reload, and pulled in when you're up
   * against a wall (`room` = clear distance ahead, m).
   */
  placeView(dt: number, show: boolean, speed: number, turn: number, room: number, sprint: boolean): void {
    const v = this.view;
    const g = v.group;
    // Looking through a magnifying scope: the sight picture is drawn over the screen instead.
    g.visible = show && !(this.scoped && this.ads > 0.92);
    if (!show) return;
    this.swayT += dt * (1.5 + speed * 1.6);
    // Fully aimed, the sight stays dead on the line the rounds take: no bob, sway or kick tilt pulls it off.
    const free = 1 - this.ads;
    const bob = Math.min(1, speed / 3) * free;
    this.sway.lerp(tmp.set(-turn * 0.012, 0, 0), Math.min(1, dt * 8));
    const p = g.position.copy(HIP).lerp(this.adsAt, this.ads);
    p.x += Math.sin(this.swayT) * 0.008 * bob + this.sway.x * free;
    p.y += -Math.abs(Math.cos(this.swayT)) * 0.012 * bob;
    p.z += this.kick * (0.028 - 0.012 * this.ads);
    // Too close to a wall: draw the rifle back and down rather than through it.
    const tooClose = MathUtils.clamp(0.95 - room, 0, 0.6);
    p.z += tooClose * 0.5;
    p.y -= tooClose * 0.15;
    // Sprinting: ease the rifle over into the run carry, and swing it in time with the stride.
    this.sprintK += ((sprint ? 1 : 0) - this.sprintK) * Math.min(1, dt * 9);
    const sprintTilt = this.sprintK;
    const stride = Math.sin(this.swayT);
    const footfall = Math.abs(Math.cos(this.swayT));
    p.x += stride * 0.022 * sprintTilt;
    p.y += (0.012 - footfall * 0.03) * sprintTilt;

    // Reload: the roll-over and the hand and magazine moves.
    let roll = 0;
    let lift = 0;
    const hand = v.leftHand;
    if (this.reloading > 0) {
      const t = 1 - this.reloading / this.reloadLen;
      const inOut = smooth(Math.min(1, t / 0.12)) * (1 - smooth(MathUtils.clamp((t - 0.84) / 0.16, 0, 1)));
      roll = inOut;
      lift = inOut;
      // Brought up and in, so the magazine well is in view.
      p.x -= 0.07 * inOut;
      p.y += 0.075 * inOut;
      p.z += 0.05 * inOut;
      const handTrack = this.reloadFull ? HAND_FULL : HAND_TACTICAL;
      const handAt = sample(handTrack, t, tmp);
      // Other grips hold the hand elsewhere: blend over to the standard path while it's away.
      const away = smooth(Math.min(1, t / 0.1)) * (1 - smooth(MathUtils.clamp((t - 0.84) / 0.16, 0, 1)));
      if (hand) hand.position.copy(v.handRest).add(handAt).add(tmp3.copy(this.gripRest).sub(v.handRest).multiplyScalar(away));
      // Old magazine out and falling; new one comes up with the hand and goes in.
      const swapIn = this.reloadFull ? 0.4 : 0.42;
      const seated = this.reloadFull ? 0.66 : 0.74;
      if (t < swapIn) {
        const outAt = sample(MAG_OUT, this.reloadFull ? t : t * 0.92, tmp2);
        v.mag.position.copy(v.magRest).add(outAt);
        v.mag.rotation.set(-0.6 * MathUtils.clamp((t - 0.16) / 0.14, 0, 1), 0, 0.3 * MathUtils.clamp((t - 0.16) / 0.14, 0, 1));
        v.mag.visible = t < 0.3;
      } else {
        v.mag.visible = true;
        const k = MathUtils.clamp((t - (seated - 0.04)) / 0.04, 0, 1);
        // Carried in the hand (from its rest offset), then pushed home into the well.
        v.mag.position.copy(v.magRest).add(tmp2.copy(handAt).sub(tmp.set(0.03, -0.08, 0.28)).multiplyScalar(1 - k));
        v.mag.rotation.set(0.25 * (1 - k), 0, 0);
        if (t >= seated) v.mag.position.copy(v.magRest);
      }
    } else {
      if (hand) hand.position.copy(v.handRest);
      v.mag.position.copy(v.magRest);
      v.mag.rotation.set(0, 0, 0);
      v.mag.visible = true;
    }
    // A gun just chosen comes up from below, muzzle first.
    if (this.equipping > 0) {
      const k = smooth(this.equipping / EQUIP_SEC);
      p.y -= 0.22 * k;
      p.z += 0.06 * k;
      roll += 0.5 * k;
      lift -= 2.5 * k;
    }
    // Inspecting: a short routine read off key poses. Up and turned to show the left side, tipped to look down
    // the top rail and sight, rolled right over to show the other side, then the magazine is popped out a touch,
    // checked and slapped home before the gun drops back to the ready.
    let inspYaw = 0;
    let inspPitch = 0;
    if (this.inspecting > 0) {
      const t = 1 - this.inspecting / INSPECT_SEC;
      const k = inspectPose(t) as [number, number, number, number, number, number];
      p.x += k[0];
      p.y += k[1];
      p.z += k[2];
      inspYaw = k[3];
      inspPitch = k[4];
      roll += k[5];
      // The mag check: out a few centimetres, tilted, and back in with a slap.
      const out = Math.sin(Math.PI * MathUtils.clamp((t - 0.7) / 0.17, 0, 1));
      if (out > 0) {
        v.mag.position.copy(v.magRest).add(tmp.set(0, -0.05 * out, 0.01 * out));
        v.mag.rotation.set(-0.15 * out, 0, 0);
        if (hand) hand.position.copy(v.handRest).add(tmp.set(0, -0.06 * out, 0.04 * out));
      }
    }
    // Working the bolt: the gun dips and cants over while the hand cycles it.
    if (this.boltT >= 0) {
      const k = Math.sin(Math.PI * MathUtils.clamp((this.boltT - 0.15) / 0.65, 0, 1));
      roll -= k * 0.35;
      lift += k * 0.4;
      p.y -= 0.02 * k;
    }
    g.rotation.set(
      this.kick * 0.05 * free - tooClose * 0.8 - sprintTilt * (0.35 - footfall * 0.06) + lift * 0.12 + inspPitch,
      sprintTilt * (0.32 + stride * 0.06) + this.sway.x * 2 * free + 0.22 * free + lift * 0.1 + inspYaw,
      sprintTilt * (0.25 + stride * 0.1) - roll * 0.55,
    );
  }
}
