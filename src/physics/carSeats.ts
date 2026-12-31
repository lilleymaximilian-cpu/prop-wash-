import type { PoseKind } from '../strike/humanoid';

/** Where a player sits in a car: hip point in the car's own coordinates (x right, y up, −z forward), and how. */
export interface CarSeat {
  hip: readonly [number, number, number];
  pose: PoseKind;
  /**
   * Inside a closed cab. The cars are solid blocks with blacked-out windows
   * and hardly any room inside, so whoever sits here isn't drawn from outside
   * (they'd poke through the roof); with the bodywork hidden (seat view)
   * they are.
   */
  closed?: boolean;
  /** Eye height in seat view, where the seat's hip + 0.72 m would be above the roof. */
  eye?: number;
  /** What to call it when you move into it (default: front or back seat). */
  label?: string;
}

const DRIVE: PoseKind = 'drive';
const SIT: PoseKind = 'sit';
const STAND: PoseKind = 'stand';

/**
 * The seats of each kind of player car, driver first. Passengers sit with
 * their rifle across their lap; on the pickup and the MRAP the last place is
 * standing up in the bed or the roof hatch. The same layout everywhere, so
 * every player sees everyone in the same seat. The jeep is open, so everyone
 * in it is seen; in the others only whoever's standing in the back is.
 */
const SEATS: Record<string, CarSeat[]> = {
  supercar: [
    { hip: [0.36, 0.62, -0.1], pose: DRIVE, closed: true, eye: 0.98 },
    { hip: [-0.36, 0.62, -0.1], pose: SIT, closed: true, eye: 0.98 },
  ],
  car: [
    { hip: [0.38, 0.95, 0.1], pose: DRIVE, closed: true, eye: 1.4 },
    { hip: [-0.38, 0.95, 0.1], pose: SIT, closed: true, eye: 1.4 },
    { hip: [0.38, 0.95, 0.95], pose: SIT, closed: true, eye: 1.4 },
    { hip: [-0.38, 0.95, 0.95], pose: SIT, closed: true, eye: 1.4 },
  ],
  armedCar: [
    { hip: [0.42, 1.08, -0.05], pose: DRIVE, closed: true, eye: 1.55 },
    { hip: [-0.42, 1.08, -0.05], pose: SIT, closed: true, eye: 1.55 },
    { hip: [0.42, 1.08, 0.95], pose: SIT, closed: true, eye: 1.55 },
    { hip: [-0.42, 1.08, 0.95], pose: SIT, closed: true, eye: 1.55 },
  ],
  van: [
    { hip: [0.42, 1.0, -1.0], pose: DRIVE, closed: true, eye: 1.68 },
    { hip: [-0.42, 1.0, -1.0], pose: SIT, closed: true, eye: 1.68 },
  ],
  policeTruck: [
    { hip: [0.55, 1.4, -1.15], pose: DRIVE, closed: true, eye: 2.0 },
    { hip: [-0.55, 1.4, -1.15], pose: SIT, closed: true, eye: 2.0 },
    { hip: [0.6, 1.4, 1.2], pose: SIT, closed: true, eye: 2.0 },
    { hip: [-0.6, 1.4, 1.2], pose: SIT, closed: true, eye: 2.0 },
  ],
  jeep: [
    { hip: [-0.45, 1.22, 0.25], pose: DRIVE },
    { hip: [0.45, 1.22, 0.25], pose: SIT },
    { hip: [-0.42, 1.22, 1.4], pose: SIT },
    { hip: [0.42, 1.22, 1.4], pose: SIT },
  ],
  // Open: right-hand drive; the first passenger sits up on the rear deck
  // behind the cage, the best place to shoot from; then the seat beside the
  // driver and two on the bench behind.
  offroader: [
    { hip: [0.48, 1.64, 0.25], pose: DRIVE },
    { hip: [0, 2.0, 1.98], pose: SIT, label: 'UP ON THE BACK' },
    { hip: [-0.48, 1.64, 0.25], pose: SIT },
    { hip: [-0.42, 1.64, 1.25], pose: SIT },
    { hip: [0.42, 1.64, 1.25], pose: SIT },
  ],
  technical: [
    { hip: [0.45, 0.85, -0.3], pose: DRIVE, closed: true },
    { hip: [-0.45, 0.85, -0.3], pose: SIT, closed: true },
    { hip: [0, 2.12, 1.45], pose: STAND, label: 'ON THE GUN IN THE BACK' },
  ],
  // Driver low in the hull up front; the gunner in the turret (both closed in).
  tank: [
    { hip: [-0.6, 1.3, -1.8], pose: DRIVE, closed: true, eye: 2.2 },
    { hip: [0, 1.9, 0.6], pose: SIT, closed: true, eye: 2.9, label: 'IN THE TURRET' },
  ],
  // The bus: the cab, then the best seats in town (top deck, right at the front), then downstairs.
  bus: [
    { hip: [0.5, 1.12, -4.0], pose: DRIVE },
    { hip: [-0.46, 2.95, -4.1], pose: SIT, label: 'TOP DECK, FRONT' },
    { hip: [0.46, 2.95, -4.1], pose: SIT, label: 'TOP DECK, FRONT' },
    { hip: [-0.9, 2.95, 3.9], pose: SIT, label: 'TOP DECK, BACK' },
    { hip: [-0.9, 1.0, 0.8], pose: SIT, label: 'DOWNSTAIRS' },
  ],
  // The army's, all left-hand drive; on the ones with a gun, seat 1 is the gunner's.
  humvee: [
    { hip: [-0.5, 0.95, -0.1], pose: DRIVE, closed: true, eye: 1.62 },
    { hip: [0, 2.05, 0.62], pose: STAND, label: 'ON THE ROOF GUN' },
    { hip: [0.5, 0.95, -0.1], pose: SIT, closed: true, eye: 1.62 },
    { hip: [-0.5, 0.95, 0.95], pose: SIT, closed: true, eye: 1.62 },
    { hip: [0.5, 0.95, 0.95], pose: SIT, closed: true, eye: 1.62 },
  ],
  humveeBed: [
    { hip: [-0.5, 0.95, -0.1], pose: DRIVE, closed: true, eye: 1.62 },
    { hip: [0.5, 0.95, -0.1], pose: SIT, closed: true, eye: 1.62 },
    { hip: [-0.78, 1.17, 0.9], pose: SIT, label: 'IN THE BACK' },
    { hip: [0.78, 1.17, 0.9], pose: SIT, label: 'IN THE BACK' },
    { hip: [-0.78, 1.17, 1.7], pose: SIT, label: 'IN THE BACK' },
    { hip: [0.78, 1.17, 1.7], pose: SIT, label: 'IN THE BACK' },
  ],
  humveeArmour: [
    { hip: [-0.5, 0.95, -0.1], pose: DRIVE, closed: true, eye: 1.62 },
    { hip: [0.5, 0.95, -0.1], pose: SIT, closed: true, eye: 1.62 },
    { hip: [-0.5, 0.95, 0.95], pose: SIT, closed: true, eye: 1.62 },
    { hip: [0.5, 0.95, 0.95], pose: SIT, closed: true, eye: 1.62 },
  ],
  apc: [
    { hip: [-0.6, 1.35, -1.6], pose: DRIVE, closed: true, eye: 2.3 },
    { hip: [0, 2.2, -0.2], pose: SIT, closed: true, eye: 3.1, label: 'IN THE TURRET' },
    { hip: [-0.8, 1.35, 1.0], pose: SIT, closed: true, eye: 2.3, label: 'TROOP BENCH' },
    { hip: [0.8, 1.35, 1.0], pose: SIT, closed: true, eye: 2.3, label: 'TROOP BENCH' },
    { hip: [-0.8, 1.35, 2.2], pose: SIT, closed: true, eye: 2.3, label: 'TROOP BENCH' },
    { hip: [0.8, 1.35, 2.2], pose: SIT, closed: true, eye: 2.3, label: 'TROOP BENCH' },
  ],
  buggy: [
    { hip: [-0.32, 0.74, 0.34], pose: DRIVE },
    { hip: [0.32, 0.74, 0.34], pose: SIT, label: 'ON THE GUN' },
  ],
  truck: [
    { hip: [-0.55, 1.6, -2.8], pose: DRIVE, closed: true, eye: 2.45 },
    { hip: [0.55, 1.6, -2.8], pose: SIT, closed: true, eye: 2.45 },
    { hip: [-0.92, 1.86, 3.3], pose: SIT, label: 'UNDER THE CANVAS' },
    { hip: [0.92, 1.86, 3.3], pose: SIT, label: 'UNDER THE CANVAS' },
    { hip: [-0.92, 1.86, 2.4], pose: SIT, label: 'UNDER THE CANVAS' },
    { hip: [0.92, 1.86, 2.4], pose: SIT, label: 'UNDER THE CANVAS' },
  ],
  mlrs: [
    { hip: [-0.55, 1.6, -2.9], pose: DRIVE, closed: true, eye: 2.45 },
    { hip: [0.55, 1.6, -2.9], pose: SIT, closed: true, eye: 2.45, label: 'ON THE ROCKETS' },
  ],
  flak: [
    { hip: [-0.5, 1.0, -1.6], pose: DRIVE, closed: true, eye: 1.8 },
    { hip: [0, 1.6, 0.6], pose: SIT, closed: true, eye: 2.4, label: 'ON THE GUNS' },
  ],
  moto: [
    { hip: [0, 1.0, 0.3], pose: 'ride' },
    { hip: [0, 1.05, 0.74], pose: 'pillion', label: 'ON THE BACK' },
  ],
  dozer: [{ hip: [0, 1.75, 0.6], pose: DRIVE, closed: true, eye: 2.6 }],
  robot: [{ hip: [0, 0.3, 0], pose: DRIVE, closed: true, eye: 0.72 }],
  mrap: [
    { hip: [-0.55, 1.75, -1.1], pose: DRIVE, closed: true },
    { hip: [0.55, 1.75, -1.1], pose: SIT, closed: true },
    { hip: [0, 3.55, 0.6], pose: STAND, label: 'UP IN THE ROOF HATCH' },
  ],
};

/** The seats of a car of `kind` (strike/vehicle.ts kind id), driver first. */
export function carSeats(kind: string): CarSeat[] {
  return SEATS[kind] ?? SEATS.car!;
}

/** What to call seat `index` of a car of `kind`. */
export function seatLabel(kind: string, index: number): string {
  const seat = carSeats(kind)[index];
  if (!seat) return 'SEAT';
  return seat.label ?? (index === 0 ? "DRIVER'S SEAT" : seat.hip[2] > 0.5 ? 'BACK SEAT' : 'FRONT SEAT');
}
