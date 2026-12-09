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
    /** Where throttle comes from on a gamepad: 'rightTrigger' (0..100%) or 'leftStickY' (centre = 50%). */
    throttleSource: 'rightTrigger' as 'rightTrigger' | 'leftStickY',
    /** A device counts as "active" if it saw input within this many seconds; the most recent one drives the drone. */
    deviceSwitchHoldSec: 1.0,
    keyboard: {
      /** Throttle change per second while W/S is held (keyboard throttle stays where you leave it). */
      throttleRatePerSec: 0.7,
      /** How fast yaw/pitch/roll ramp toward full deflection (and back to centre) per second. */
      stickRampPerSec: 5,
    },
  },
} as const;
