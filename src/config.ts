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
      stickRampPerSec: 5,
    },
  },

  /** Synthesized drone sound. See audio/droneSound.ts. */
  audio: {
    /** Default master volume, 0..1. */
    volume: 0.7,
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
    /** Collision box half-size (m): props span about ±0.12; ±0.075 vertically covers the slung payload. */
    droneHalfExtents: { x: 0.12, y: 0.075, z: 0.12 },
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
    /** Cap on device pixel ratio. Retina screens are 2; rendering at 1.5 keeps the framerate steady. */
    maxPixelRatio: 1.5,
    /** Sky colour at the horizon (also the fog colour) and straight up. */
    horizonColor: 0xc9dcea,
    zenithColor: 0x4f86c6,
    /** Sun direction: elevation above the horizon and compass bearing (deg, same convention as map headings). */
    sunElevationDeg: 38,
    sunBearingDeg: 220,
    fogNear: 120,
    fogFar: 750,
    /** Shadows are drawn only within this distance of the drone (m); smaller = sharper. */
    shadowRange: 70,
    shadowMapSize: 2048,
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
