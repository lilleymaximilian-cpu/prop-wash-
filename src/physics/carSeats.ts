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
