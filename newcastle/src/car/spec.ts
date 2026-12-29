/** 911 GT3 RS (992). "PDF" = Porsche's technical data sheet S22_3515_en; "est" = my estimate, see DECISIONS.md. */
export const SPEC = {
  mass: 1450, driver: 75,                       // PDF, DIN kerb weight; driver est
  wheelbase: 2.457, front: 1.499, rear: 0.958,  // PDF; axle distances from the centre of mass, est from 39/61 balance
  cg: 0.46,                                     // est
  trackF: 1.63, trackR: 1.58,                   // est
  rF: 0.348, rR: 0.363,                         // loaded radius of 275/35 ZR20 and 335/30 ZR21
  gears: [3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84], reverse: 3.42, final: 4.27,   // PDF
  eff: 0.865,                                   // est, set by top speed
  cda: 0.862,                                   // PDF, m²
  down: 860 * 9.81 / (285 / 3.6) ** 2, downMax: 860 * 9.81, downFront: 0.40,       // PDF; balance est
  idle: 900, limit: 9000,
  // Nm at the crank: 465 at 6,300 rpm and 525 PS (386 kW) at 8,500 (PDF); the rest of the shape is est
  torque: [[0, 180], [1000, 262], [2000, 322], [3000, 372], [4000, 408], [5000, 438], [6300, 465], [7000, 460], [7800, 448], [8500, 433.7], [9000, 405]] as [number, number][],
  kF: 82000, kR: 125000, cF: 6400, cR: 9800, barF: 30000, barR: 22000, travel: 0.17, ride: 0.10,   // est
  mu: 1.40, muFall: 0.055, slipPeak: 0.095, anglePeak: 0.135,                      // est: track-biased road tyres
  brake: 11000, brakeFront: 0.62, maxSteer: 0.56, inertiaF: 1.25, inertiaR: 1.9,   // est
};
export function torqueAt(rpm: number): number {
  const t = SPEC.torque;
  for (let i = 1; i < t.length; i++) if (rpm <= t[i]![0]) { const [a, u] = t[i - 1]!, [b, v] = t[i]!; return u + (v - u) * (rpm - a) / (b - a); }
  return t[t.length - 1]![1];
}
