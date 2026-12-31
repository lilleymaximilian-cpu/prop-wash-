import { TARGET_NAMES } from './targetNames';

/**
 * Every tunable value in the sim lives here.
 * These are the defaults. Anything the player can change in-game is copied
 * into `settings.ts` and saved to localStorage, overriding the value here.
 */
export const config = {
  input: {
    /** Radial deadzone per stick, 0..1 of full deflection. */
    deadzoneLeft: 0.05,
    deadzoneRight: 0.05,
    /** Where throttle comes from on a gamepad (see settings.ts ThrottleSource). */
    throttleSource: 'rightTrigger' as 'rightTrigger' | 'leftStickY' | 'leftStickUpper',
    /** A device counts as "active" if it saw input within this many seconds; the most recent one drives the drone. */
    deviceSwitchHoldSec: 1.0,
    keyboard: {
      /** Throttle change per second while W/S is held (keyboard throttle stays where you leave it). */
      throttleRatePerSec: 0.7,
      /** How fast yaw/pitch/roll ramp toward full deflection (and back to centre) per second. */
      stickRampPerSec: 9,
    },
  },

  /** Synthesized drone sound. See audio/droneSound.ts. */
  audio: {
    /** Default volumes, 0..1: everything, the motors on their own, and the radio callouts. */
    volume: 0.7,
    motorVolume: 0.6,
    voiceVolume: 1,
    /** Soundtrack (audio/music.ts): volume 0..1, and whether it keeps playing after launch. */
    musicVolume: 0.5,
    musicInFlight: false,
    /** Motor rotation frequency (Hz) at zero and full motor output. Real 5-inch motors: ~60 Hz idle to ~500 Hz flat out. */
    rotHzMin: 40,
    rotHzMax: 520,
    /** Props have 3 blades, so the dominant buzz is 3× the rotation frequency. */
    blades: 3,
    /** Speed (m/s) at which wind noise is at full level. */
    windFullSpeed: 45,
  },

  /** Fixed-timestep simulation. Physics runs at `hz` regardless of the display refresh rate. */
  sim: {
    hz: 500,
    /** Longest frame we try to catch up on (s). Beyond this the sim slows down rather than spiralling. */
    maxFrameTime: 0.1,
  },

  /**
   * Physical model of a 5-inch freestyle quad. See physics/drone.ts for how each value is used.
   * Values marked [menu] are defaults for the in-game Physics page; the player's saved values override them.
   */
  drone: {
    /** [menu] */
    massKg: 0.8,
    gravity: 9.81,
    /** Max static thrust divided by weight. 8:1 at 0.8 kg → about 63 N total (a 6S freestyle build carrying an action camera). */
    /** [menu] */
    thrustToWeight: 8,
    /**
     * Thrust = maxThrust · motor^thrustExponent. Prop thrust grows faster than linearly
     * with motor command, which keeps fine control low down and puts hover around 26% throttle.
     */
    thrustExponent: 1.7,
    /** Motor output with throttle at zero while armed (Betaflight "idle"), 0..1. Keeps authority at zero throttle. */
    motorIdle: 0.05,
    /** [menu] Motor spool-up time constant (s): how fast thrust follows the throttle. */
    spoolUpTau: 0.02,
    /** Spooling down is slower than up by this factor (props aren't actively braked). */
    spoolDownFactor: 1.5,
    /**
     * Air speed through the props (m/s) at which they stop producing thrust.
     * Climbing or diving into the props reduces thrust linearly toward this,
     * which is what caps top speed and makes punch-outs taper off.
     */
    propPitchSpeed: 85,
    /**
     * Quadratic drag, F = −k · v · |v| on each body axis (N per (m/s)²).
     * Forward is the slipperiest; side has the arms and camera; vertical has the prop disks.
     */
    drag: { forward: 0.008, side: 0.02, vertical: 0.013 },
    /** Aerodynamic angular damping (1/s): rotation decays by this fraction per second with no control input. */
    angularDamping: 1.5,
    /** Max angular acceleration the motors can produce per axis (deg/s²). Yaw is weaker: it only uses prop drag. */
    maxAngularAccel: { pitch: 16000, roll: 20000, yaw: 6000 },
    /** [menu] Time constant (s) for torque to follow the controller: motors can't change speed instantly. Higher feels heavier. */
    torqueTau: 0.015,
    /** How far each motor's speed moves with full roll/pitch/yaw demand, as a fraction of full speed (sound only). */
    mixShare: 0.25,
    /** Throttle must be below this to arm. */
    armThrottleMax: 0.03,
  },

  /** Collisions and crashes. See physics/impact.ts. */
  crash: {
    /** Impact speed into a surface (m/s) at or above which it's a crash. Below it, the drone bounces. */
    speed: 6,
    /** How long the crash static lasts before respawning (s). */
    respawnDelay: 1,
    /** Gap kept between the drone and surfaces (m), so it never starts a step inside geometry. */
    skin: 0.002,
    /** Fraction of impact speed returned as bounce. */
    restitution: 0.3,
    /** Below this impact speed (m/s) there's no bounce or tumble, so the drone can rest. */
    restSpeed: 0.6,
    /** Coulomb friction coefficient against surfaces. */
    friction: 0.6,
    /** Tumble added by a bump (rad/s per m/s of impact). */
    spinKick: 1.2,
    /** Spin damping while disarmed and touching something (1/s). */
    contactSpinDamping: 8,
  },

  /**
   * Drone frames to choose from in the Hangar. Each scales the Physics-page
   * values (which describe the 5-inch): `massScale` × frame weight,
   * `thrustScale` × power (thrust-to-weight of the bare frame), `agility` ×
   * how fast it can start and stop rotating, `dragScale` × air drag.
   * Sizes are for the 3D model and the collision box.
   */
  /**
   * Cars you can drive (Hangar → Car). `kind` is the strike vehicle whose body
   * it uses. Handling (see physics/car.ts):
   *   topSpeed   m/s flat out on level ground
   *   accel      m/s² from rest at full throttle (tapers to 0 at top speed)
   *   brake      m/s² at full brake
   *   grip       most sideways acceleration the tyres hold (m/s²); turning
   *              harder than this just runs wide
   *   maxSteerDeg front-wheel angle at full lock (less at speed)
   */
  cars: {
    supercar: { label: 'Supercar', kind: 'supercar', topSpeed: 72, accel: 11, brake: 13, grip: 12, maxSteerDeg: 30 },
    hatch: { label: 'Hatchback', kind: 'car', topSpeed: 50, accel: 6.5, brake: 10, grip: 8.5, maxSteerDeg: 34 },
    van: { label: 'Van', kind: 'van', topSpeed: 42, accel: 5, brake: 9, grip: 7.6, maxSteerDeg: 35 },
    offroader: { label: 'Off-roader (black)', kind: 'offroader', topSpeed: 44, accel: 7.5, brake: 10, grip: 8.5, maxSteerDeg: 33 },
    jeep: { label: 'Jeep', kind: 'jeep', topSpeed: 40, accel: 7, brake: 10, grip: 8, maxSteerDeg: 34 },
    technical: { label: 'Technical (pickup)', kind: 'technical', topSpeed: 38, accel: 6, brake: 9, grip: 7.5, maxSteerDeg: 32 },
    mrap: { label: 'MRAP', kind: 'mrap', topSpeed: 30, accel: 4, brake: 8, grip: 6.5, maxSteerDeg: 30 },
    // Only ever taken from the road, like the tank.
    police: { label: 'Police car', kind: 'police', topSpeed: 58, accel: 8.5, brake: 12, grip: 10, maxSteerDeg: 33 },
    armedCar: { label: 'Armed response car', kind: 'armedCar', topSpeed: 54, accel: 7.6, brake: 11, grip: 9, maxSteerDeg: 32 },
    policeTruck: { label: 'Armoured police truck', kind: 'policeTruck', topSpeed: 36, accel: 4.6, brake: 8.5, grip: 7, maxSteerDeg: 31 },
    bus: { label: 'Bus', kind: 'bus', topSpeed: 21, accel: 2, brake: 6.5, grip: 5.5, maxSteerDeg: 40 },
    // The army's: only by taking one where it stands (see physics/traits.ts for what each is good at).
    humvee: { label: 'Humvee (roof gun)', kind: 'humvee', topSpeed: 36, accel: 5.6, brake: 9, grip: 7.8, maxSteerDeg: 33 },
    humveeBed: { label: 'Humvee pickup', kind: 'humveeBed', topSpeed: 38, accel: 6.2, brake: 9.2, grip: 8, maxSteerDeg: 33 },
    humveeArmour: { label: 'Armoured Humvee', kind: 'humveeArmour', topSpeed: 30, accel: 4.2, brake: 8, grip: 7, maxSteerDeg: 32 },
    apc: { label: 'Troop carrier', kind: 'apc', topSpeed: 27, accel: 3.6, brake: 7.5, grip: 7.2, maxSteerDeg: 33 },
    buggy: { label: 'Desert buggy', kind: 'buggy', topSpeed: 47, accel: 9.4, brake: 10.5, grip: 8.8, maxSteerDeg: 37 },
    truck: { label: 'Cargo truck', kind: 'truck', topSpeed: 25, accel: 3, brake: 7, grip: 6, maxSteerDeg: 35 },
    mlrs: { label: 'Rocket artillery truck', kind: 'mlrs', topSpeed: 24, accel: 2.8, brake: 7, grip: 6, maxSteerDeg: 34 },
    flak: { label: 'Anti-aircraft tank', kind: 'flak', topSpeed: 21, accel: 4.4, brake: 7.5, grip: 10.5, maxSteerDeg: 44 },
    moto: { label: 'Army motorbike', kind: 'moto', topSpeed: 52, accel: 10.2, brake: 10.5, grip: 9, maxSteerDeg: 34 },
    dozer: { label: 'Armoured bulldozer', kind: 'dozer', topSpeed: 10, accel: 3.4, brake: 6.5, grip: 11, maxSteerDeg: 46 },
    robot: { label: 'Scout robot', kind: 'robot', topSpeed: 7, accel: 6, brake: 8, grip: 9, maxSteerDeg: 44 },
    /** Only by stealing the one at the base (not in the Hangar). */
    tank: { label: 'Tank', kind: 'tank', topSpeed: 19, accel: 4, brake: 7, grip: 11, maxSteerDeg: 44 },
  },

  /** Driving: camera, getting in and out. */
  driving: {
    /** How close (m) the drone must be to the car to get in. */
    enterDistance: 7,
    /** Chase camera: distance behind and height above the car (m), and how quickly it follows (1/s). */
    chaseBack: 7.5,
    chaseUp: 2.6,
    chaseFollow: 6,
    /** Speed into a wall (m/s) above which it's a big hit: rumble and a bang. */
    hardHit: 9,
  },

  models: {
    freestyle5: {
      label: '5-inch freestyle',
      massScale: 1, thrustScale: 1, agility: 1, dragScale: 1,
      /** Motor distance from centre, prop radius, centre-body size (m). */
      arm: 0.11, prop: 0.0635, body: [0.05, 0.035, 0.12],
      /** Collision box half-size (m): props, frame and the slung payload. */
      half: { x: 0.12, y: 0.075, z: 0.12 },
    },
    longRange7: {
      label: '7-inch long range',
      massScale: 1.5, thrustScale: 0.8, agility: 0.65, dragScale: 1.25,
      arm: 0.16, prop: 0.089, body: [0.06, 0.04, 0.15],
      half: { x: 0.17, y: 0.08, z: 0.17 },
    },
    heavy10: {
      label: '10-inch heavy lifter',
      massScale: 3, thrustScale: 0.6, agility: 0.4, dragScale: 1.6,
      arm: 0.23, prop: 0.127, body: [0.09, 0.06, 0.22],
      half: { x: 0.24, y: 0.1, z: 0.24 },
    },
  },

  /**
   * Payloads. The bomb's weight is carried on top of the frame (thrust doesn't
   * grow with it, so a heavy bomb makes any drone slower and more sluggish).
   *   radius     blast radius (m): nothing beyond it is hurt
   *   personnel  0..1 lethality against people (scales the kill radius)
   *   armour     0..1 damage against vehicles
   *   cover      damage multiplier for targets behind walls
   *   fireball   fireball size (m)
   */
  bombs: {
    none: { label: 'None', massKg: 0, radius: 0, personnel: 0, armour: 0, cover: 0, fireball: 0 },
    frag: { label: 'Fragmentation', massKg: 0.25, radius: 9, personnel: 1, armour: 0.35, cover: 0.25, fireball: 2.5 },
    antiArmour: { label: 'Anti-armour', massKg: 0.4, radius: 5, personnel: 0.7, armour: 1, cover: 0.2, fireball: 2 },
    thermobaric: { label: 'Thermobaric', massKg: 0.55, radius: 14, personnel: 1, armour: 0.6, cover: 0.7, fireball: 6 },
    // Not drone payloads (left out of the Hangar's list): rounds from a gun on foot, and the launcher's missile.
    rounds: { label: 'Rounds', massKg: 0, radius: 0, personnel: 0, armour: 0, cover: 0, fireball: 0 },
    missile: { label: 'Missile', massKg: 0, radius: 7, personnel: 1, armour: 1.2, cover: 0.3, fireball: 3.2 },
    // One artillery rocket: smaller, but they come in dozens.
    rocket: { label: 'Rocket', massKg: 0, radius: 6, personnel: 1, armour: 0.7, cover: 0.3, fireball: 2.6 },
    // A petrol pump going up (world/pumps.ts).
    pump: { label: 'Petrol pump', massKg: 0, radius: 10, personnel: 1, armour: 0.9, cover: 0.35, fireball: 4.2 },
  },

  /** Paint choices for the frame and the accent parts (front arms, camera). */
  colours: [
    { name: 'Olive', hex: 0x3b4122 },
    { name: 'Orange', hex: 0xff5a1f },
    { name: 'Black', hex: 0x1b1d20 },
    { name: 'Sand', hex: 0xb59b6a },
    { name: 'Grey', hex: 0x6c737a },
    { name: 'White', hex: 0xe8e8e4 },
    { name: 'Red', hex: 0xc81e1e },
    { name: 'Blue', hex: 0x2457c5 },
    { name: 'Green', hex: 0x2fb34a },
    { name: 'Pink', hex: 0xff3df2 },
  ],

  /** Strike mode: enemies, vehicles, blasts and the aftermath camera. See strike/. */
  strike: {
    /** Dead enemies and destroyed vehicles come back after this long (s). */
    respawnSec: 30,
    /** Charvas take a lot longer to turn back up (s). */
    charvaRespawnSec: 150,
    /** The blimp takes longer to come back (s). */
    blimpRespawnSec: 60,
    /** A soldier dies when blast damage (lethality × (1 − distance / radius), less behind cover) reaches this. */
    killThreshold: 0.3,
    /** Vehicle damage = armour × (1 − distance / radius) × this, against hit points of 0.4 (jeep) to 1.4 (tank). */
    vehicleDamageScale: 2.2,
    /**
     * Rounds from a gun on foot: hit points a round of `damage` 1 (the
     * carbine's) takes off a vehicle (×armourResist for an MRAP, APC,
     * launcher or tank) or a helicopter (×heliResist). A jeep takes about 20.
     */
    roundDamage: 0.02,
    armourResist: 0.2,
    heliResist: 0.55,
    /** Speed bodies are thrown at by a blast right next to them (m/s). */
    throwSpeed: 16,
    /** Closer than this fraction of the kill radius, limbs can come off. */
    gibFraction: 0.3,
    /** Walking speed (m/s): soldiers on patrol, and civilians strolling. */
    walkSpeed: 1.4,
    civilianWalkSpeed: 1.1,
    /** Score per kill. Civilians (and their cars, vans and bikes) score nothing; they're counted as civilian casualties. */
    points: {
      hostile: 100, vip: 500, special: 1000, gremlin: 750, hoodie: 750, scrangini: 750, glutton: 750, charva: 500, boss: 0, civilian: 0,
      bus: 0, jeep: 150, offroader: 150, technical: 250, truck: 200, tanker: 300, mrap: 350, apc: 400, sam: 500, tank: 600, helicopter: 800,
      humvee: 250, humveeBed: 200, humveeArmour: 350, buggy: 200, mlrs: 450, flak: 500, moto: 100, dozer: 400, robot: 100,
      car: 0, van: 0, supercar: 0, bike: 0, police: 0, armedCar: 0, policeTruck: 0,
      /** The blimp: a hit that holes it, and bringing it down (on the ground, or burst by a second hit). */
      blimpHit: 200, blimp: 1200,
    },
    /**
     * Soldiers fire at the drone but never hit it. Within `range` (m) with a
     * clear line of sight they shoot bursts of burstMin..burstMax rounds,
     * `shotGap` s apart, then pause pauseMin..pauseMax s. A `tracerChance`
     * of shots show a tracer, aimed `missBy` m or more off the drone.
     */
    gunfire: { range: 140, burstMin: 3, burstMax: 5, shotGap: 0.11, pauseMin: 2, pauseMax: 5, tracerChance: 0.3, missBy: 3 },
    /**
     * Names on the special targets' kill screens ("<name> ELIMINATED XD"):
     * these defaults, replaced by any set in src/targetNames.ts (the file to
     * edit: updates never touch it).
     */
    specialNames: {
      operative: 'THE OFF-LICENCE OPERATIVE',
      gremlin: 'THE DELIVERY GREMLIN',
      hoodie: 'DAX PUMBLETON',
      scrangini: 'SCRANGINI BANJO',
      glutton: 'THE GLUTTON',
      ...TARGET_NAMES,
    },
    /** Ragdolls stay this long before clearing (s), and at most this many at once. */
    ragdollLifeSec: 45,
    maxRagdolls: 12,
    /**
     * How a shot person collapses (strike/ragdoll.ts). Gravity does the work:
     * at death every part keeps only the speed the living body had, then the
     * round adds ONE small push to the part it hit, at the hit point, along its
     * path with any upward part removed. Blasts (bombs, missiles, cars) still
     * throw bodies; this is for rounds, punches and bites.
     */
    ragdoll: {
      /** Mass of each body part (kg): about 80 in all, heavy hips and chest, light head and limbs. */
      mass: { pelvis: 13, torso: 27, head: 5, helmet: 1.2, upperArm: 2.2, lowerArm: 1.7, upperLeg: 8.6, lowerLeg: 4.3, rifle: 3.4 },
      /** Grip on the ground (high: no sliding) and bounce (none). */
      friction: 1.3,
      restitution: 0,
      /** Drag while falling (low: it drops at full weight)... */
      linearDamping: 0.1,
      angularDamping: 0.6,
      /** ...and once the torso is moving slower than settleSpeed (m/s), so it settles without sliding or twitching. */
      settleSpeed: 0.7,
      settleLinearDamping: 3,
      settleAngularDamping: 5,
      /** Put to sleep (frozen, costs nothing) once every part is slower than sleepSpeed (m/s) for sleepAfter (s). */
      sleepSpeed: 0.1,
      sleepAfter: 0.5,
      /** The round's push at the hit point (N·s) by gun. A 5 kg head takes ~2 m/s from 10; a 27 kg chest ~0.4. */
      impulse: { katana: 4, smg: 6, carbine: 9, battle: 12, lmg: 11, shotgun: 14, sniper: 16, launcher: 9, rifle: 9, punch: 7, bite: 3, other: 8 } as Record<string, number>,
      /** Push multiplier by where it hit. */
      zone: { head: 1, neck: 0.6, chest: 1, stomach: 0.9, arm: 0.8, leg: 0.8 },
      /** How long the legs keep a little strength after the hit (s, random in range): none for head and neck. */
      hold: { head: [0, 0], neck: [0, 0], chest: [0.1, 0.3], stomach: [0, 0.1], arm: [0.1, 0.2], leg: [0.12, 0.25] } as Record<string, [number, number]>,
      /** How hard that last strength holds the legs and waist to their pose (1/s). */
      holdStrength: 14,
      /** The knees start to give (rad/s) so the body folds down instead of tipping over stiff like a plank. */
      buckle: 5,
      /** Stomach hit: the waist starts to fold (rad/s). */
      fold: 1.2,
      /** Random spread on pushes and timings (±, as a fraction), so no two deaths look the same. */
      vary: 0.2,
    },
    /** Analogue static when the drone goes up, before the aftermath camera (s). */
    feedLossSec: 0.35,
    /** Aftermath camera: total length, then slow motion for the first part at this speed. */
    aftermathSec: 7,
    slowMoSec: 1.8,
    slowMo: 0.3,
  },

  /**
   * Betaflight "actual-style" rates per axis. Degrees per second at full stick =
   * 200 · rcRate / (1 − superRate). Defaults: 200 · 1.0 / 0.3 ≈ 667 deg/s.
   */
  rates: {
    roll: { rcRate: 1.0, superRate: 0.7, expo: 0.0 },
    pitch: { rcRate: 1.0, superRate: 0.7, expo: 0.0 },
    yaw: { rcRate: 1.0, superRate: 0.7, expo: 0.0 },
  },

  /**
   * Rate controller gains. Output is angular acceleration, so:
   *   kp [1/s]  — how hard it chases the target rate (higher = more locked-in)
   *   ki [1/s²] — removes steady error (e.g. a held turn drifting off)
   *   kd [–]    — damps overshoot when the rate changes quickly
   */
  pid: {
    roll: { kp: 45, ki: 40, kd: 0.3 },
    pitch: { kp: 45, ki: 40, kd: 0.3 },
    yaw: { kp: 35, ki: 30, kd: 0 },
    /** Integral term is clamped to this fraction of the axis's max angular acceleration. */
    iLimit: 0.15,
  },

  /** Self-level mode. */
  angleMode: {
    maxTiltDeg: 55,
    /** How quickly it levels: target rotation rate (rad/s) per radian of tilt error. */
    levelGain: 8,
  },

  graphics: {
    /**
     * Quality presets (Graphics menu page):
     *   pixelRatio     cap on device pixel ratio (Retina screens are 2; lower renders fewer pixels)
     *   shadows        sun shadows on or off
     *   shadowMapSize  shadow texture resolution: bigger = sharper shadows, more GPU work
     */
    quality: {
      // `grass`: how far out (m) blades of grass are drawn round the camera (0 = none).
      potato: { label: 'Very low', pixelRatio: 0.75, shadows: false, shadowMapSize: 1024, grass: 0 },
      low: { label: 'Low', pixelRatio: 1, shadows: false, shadowMapSize: 1024, grass: 0 },
      medium: { label: 'Medium', pixelRatio: 1.25, shadows: true, shadowMapSize: 1024, grass: 34 },
      high: { label: 'High', pixelRatio: 1.5, shadows: true, shadowMapSize: 2048, grass: 52 },
    },
    defaultQuality: 'high' as 'potato' | 'low' | 'medium' | 'high',
    /**
     * Automatic resolution (Graphics → Auto resolution; see world/autoResolution.ts).
     * Below `lowFps` for `slowSec` it draws `stepDown` as many pixels across
     * (never under `minScale` of the preset); at `highFps` or more for `fastSec`
     * it steps back up. `settleSec` is the wait after a change before judging
     * it; `giveUpSec` how long it leaves things alone when a change didn't work.
     */
    autoRes: { lowFps: 50, highFps: 57, slowSec: 1.5, fastSec: 6, stepDown: 0.85, minScale: 0.6, settleSec: 2, giveUpSec: 45 },
    /** Sky colour at the horizon (also the fog colour) and straight up. */
    horizonColor: 0xc9dcea,
    /** Zombie mode: the sky, fog and light are pulled toward these sickly greens. */
    zombieSky: { horizon: 0x3d6a30, zenith: 0x0e2e14, fog: 0x3a5e30, light: 0x9fe07a },
    zenithColor: 0x4f86c6,
    /** Sun direction: elevation above the horizon and compass bearing (deg, same convention as map headings). */
    sunElevationDeg: 38,
    sunBearingDeg: 220,
    fogNear: 120,
    fogFar: 750,
    /** Night (Graphics → Time of day, or D-pad ← / L in flight). */
    night: {
      horizonColor: 0x101a2e,
      zenithColor: 0x02040b,
      fogColor: 0x0b1222,
      fogFar: 520,
      moonElevationDeg: 34,
      moonBearingDeg: 60,
      moonColor: 0x9fb6ff,
      /** Moonlight and sky fill: just enough to make out shapes. */
      moonIntensity: 0.35,
      skyFill: 0x4a5f8f,
      groundFill: 0x141a22,
      fillIntensity: 0.22,
      /** Warm sodium-ish street lamps. */
      lampColor: 0xffc98a,
      /** How many lamps nearest the camera cast real light (the rest just glow and paint a pool on the ground). */
      litLamps: 6,
      lampIntensity: 70,
      lampRange: 24,
      /** Light pool painted under every lamp (m across). */
      poolSize: 15,
      /** The car's headlights. */
      headlightIntensity: 260,
      headlightRange: 70,
    },
    /** Shadows are drawn only within this distance of the drone (m); smaller = sharper. */
    shadowRange: 70,
  },

  /** Race gates. Opening size in metres; colours for each state. */
  gates: {
    width: 5,
    height: 3.8,
    /** Height of the bottom of the opening above the ground. */
    bottom: 0.6,
    /** Thickness of the frame bars. */
    bar: 0.2,
    idleColor: 0x3a6ea5,
    nextColor: 0xffa21a,
    passedColor: 0x39e75f,
  },

  camera: {
    /** FPV camera tilt above the drone's horizontal plane (deg). */
    fpvUptiltDeg: 25,
    /** Horizontal field of view (deg), like an FPV camera spec. Converted to three.js vertical FOV for the window aspect. */
    fpvFovDeg: 110,
    near: 0.05,
    far: 1500,
    chase: {
      /** Distance behind the drone and height above it (m). */
      distance: 1.4,
      height: 0.45,
      /** How quickly the chase camera catches up (1/s). */
      followRate: 14,
      fovDeg: 75,
    },
  },
} as const;
