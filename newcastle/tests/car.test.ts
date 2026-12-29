import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { SPEC, torqueAt } from '../src/car/spec';
import { Vehicle, type Controls } from '../src/car/vehicle';

const DT = 1 / 240, none: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: 0, analog: false };
beforeAll(async () => { await RAPIER.init(); });
function rig() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(20000, 1, 20000).setTranslation(0, -1, 0).setCollisionGroups(0x0001ffff));
  const car = new Vehicle(world, 0, 0, 0, 0); const run = (c: Partial<Controls>, t: number, stop?: () => boolean) => { let s = 0; for (; s < t; s += DT) { car.update({ ...none, ...c }, DT); world.step(); car.after(DT); if (stop?.()) break; } return s; };
  run({}, 1.0); return { world, car, run };
}
const kmh = (c: Vehicle) => c.vel.length() * 3.6;

describe('911 GT3 RS', () => {
  it('makes the published power and torque', () => { expect(torqueAt(6300)).toBeCloseTo(465); expect(torqueAt(8500) * 8500 * Math.PI / 30 / 735.5).toBeCloseTo(525, 0); });
  it('sits level and still', () => { const { car, run } = rig(); run({}, 1); expect(car.pos.y).toBeGreaterThan(SPEC.cg - 0.02); expect(car.pos.y).toBeLessThan(SPEC.cg + 0.03); });
  it('0-100 km/h in 3.2 s, within 0.3', () => { const { car, run } = rig(); const t = run({ throttle: 1 }, 8, () => kmh(car) >= 100); console.log('0-100', t.toFixed(2), 's'); expect(Math.abs(t - 3.2)).toBeLessThan(0.3); });
  it('296 km/h flat out, within 5%', () => { const { car, run } = rig(); run({ throttle: 1 }, 75); console.log('top', kmh(car).toFixed(1), 'gear', car.gear, 'rpm', car.rpm.toFixed(0)); expect(Math.abs(kmh(car) - 296)).toBeLessThan(296 * 0.05); });
  it('presses down with 860 kg at 285 km/h', () => { expect(SPEC.down * (285 / 3.6) ** 2 / 9.81).toBeCloseTo(860, 0); });
  it('stops from 100 km/h in a sports-car distance, straight', () => { const { car, run } = rig(); run({ throttle: 1 }, 8, () => kmh(car) >= 100); const x = car.pos.x; run({ brake: 1 }, 6, () => kmh(car) < 1); const d = car.pos.x - x; console.log('100-0', d.toFixed(1), 'm'); expect(d).toBeGreaterThan(26); expect(d).toBeLessThan(36); expect(Math.abs(car.pos.z)).toBeLessThan(0.5); });
  it('corners at sports-car grip and stays the right way round on keys', () => {
    const { car, run } = rig(); run({ throttle: 1 }, 8, () => kmh(car) >= 80); run({ throttle: 0.35, steer: 1 }, 3); const w = car.body.angvel().y, g = Math.abs(w) * car.vel.length() / 9.81; console.log('cornering', g.toFixed(2), 'g at', kmh(car).toFixed(0)); expect(g).toBeGreaterThan(1.0); expect(g).toBeLessThan(1.8); expect(w).toBeLessThan(0);   // right turn
    expect(car.speed).toBeGreaterThan(car.vel.length() * 0.95);
  });
  it('survives lift-off, flicks and full throttle out of a bend with the aids on', () => { const { car, run } = rig(); run({ throttle: 1 }, 8, () => kmh(car) >= 130); for (const s of [1, -1, 1, -1]) { run({ steer: s }, 0.5); run({ steer: s, throttle: 1 }, 0.5); } run({ throttle: 0.3 }, 1); const a = car.vel.length(); expect(car.speed / a).toBeGreaterThan(0.97); });
  it('spins its wheels without traction control and hardly with it', () => { const go = (tc: boolean) => { const { car, run } = rig(); car.tc = tc; let m = 0; run({ throttle: 1 }, 1.2, () => { m = Math.max(m, car.wheels[2]!.slide); return false; }); return m; }; const on = go(true), off = go(false); console.log('wheelspin m/s', on.toFixed(1), off.toFixed(1)); expect(off).toBeGreaterThan(on * 1.5); });
  it('locks up without ABS and not with it', () => { const go = (abs: boolean) => { const { car, run } = rig(); car.abs = abs; run({ throttle: 1 }, 8, () => kmh(car) >= 100); let l = 0; run({ brake: 1 }, 1, () => { if (car.wheels[0]!.spin < 1) l++; return false; }); return l; }; expect(go(true)).toBe(0); expect(go(false)).toBeGreaterThan(50); });
  it('reverses on the brake key, and paddles shift by hand', () => { const { car, run } = rig(); run({ brake: 1 }, 2.5); expect(car.gear).toBe(-1); expect(car.speed).toBeLessThan(-2); const r = rig(); r.car.auto = false; r.run({ throttle: 0.6 }, 1.5); r.car.shift(1); r.run({ throttle: 0.6 }, 0.3); expect(r.car.gear).toBe(2); });
  it('holds still on a slope with the brake on', () => { const world = new RAPIER.World({ x: -9.81 * Math.sin(0.12), y: -9.81 * Math.cos(0.12), z: 0 }); world.timestep = DT; world.createCollider(RAPIER.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -1, 0).setCollisionGroups(0x0001ffff)); const car = new Vehicle(world, 0, 0, 0, 0); car.auto = false; for (let i = 0; i < 240 * 4; i++) { car.update({ ...none, brake: 1 }, DT); world.step(); } expect(Math.abs(car.pos.x)).toBeLessThan(0.25); });
});
