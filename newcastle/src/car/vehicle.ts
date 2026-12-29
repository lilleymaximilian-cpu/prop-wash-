import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { SPEC as S, torqueAt } from './spec';

export interface Controls { throttle: number; brake: number; steer: number; handbrake: number; /** steering comes from a stick, so follow it closely */ analog: boolean }
export interface Wheel { x: number; z: number; front: boolean; r: number; comp: number; vel: number; load: number; spin: number; angle: number; steer: number; ground: boolean; slip: number; slide: number; contact: Vector3; normal: Vector3; Fx: number; Fy: number }

const RPM = 60 / (2 * Math.PI), clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Forward is +x, up +y, right +z. Suspension and tyres are worked out here; Rapier moves the body and handles crashes. */
export class Vehicle {
  readonly body: RAPIER.RigidBody; readonly wheels: Wheel[];
  readonly pos = new Vector3(); readonly rot = new Quaternion(); readonly vel = new Vector3(); readonly prevPos = new Vector3(); readonly prevRot = new Quaternion();
  gear = 1; rpm = S.idle; auto = true; tc = true; abs = true; steer = 0; speed = 0; load = 0; shifting = 0; tcOn = 0; absOn = 0; gripScale = 1; impact = 0; accel = new Vector3();
  private torqueScale = 1; private sinceShift = 1; private wantRev = 0; private readonly ctl: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: 0, analog: false };
  /** what the pedals are doing once reverse is sorted out: for the lights and sound */
  pedal = { gas: 0, brake: 0 };

  constructor(private readonly world: RAPIER.World, x: number, y: number, z: number, heading: number) {
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), heading), m = S.mass + S.driver;
    // Moments of inertia for a car this size and layout.
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y + S.cg + 0.03, z).setRotation(q).setCanSleep(false).setCcdEnabled(true)
      .setAdditionalMassProperties(m, { x: 0, y: 0, z: 0 }, { x: 520, y: 2150, z: 1900 }, { x: 0, y: 0, z: 0, w: 1 }));
    const shape = (hx: number, hy: number, hz: number, cx: number, cy: number) => world.createCollider(RAPIER.ColliderDesc.roundCuboid(hx - 0.08, hy - 0.08, hz - 0.08, 0.08).setTranslation(cx, cy - S.cg, 0).setDensity(0).setFriction(0.25).setRestitution(0.12).setCollisionGroups(0x0002ffff), this.body);
    shape(2.2, 0.26, 0.93, 0.18, 0.52); shape(1.05, 0.24, 0.62, -0.25, 0.98);
    const w = (x_: number, z_: number, front: boolean): Wheel => ({ x: x_, z: z_, front, r: front ? S.rF : S.rR, comp: 0, vel: 0, load: 0, spin: 0, angle: 0, steer: 0, ground: false, slip: 0, slide: 0, contact: new Vector3(), normal: new Vector3(0, 1, 0), Fx: 0, Fy: 0 });
    this.wheels = [w(S.front, -S.trackF / 2, true), w(S.front, S.trackF / 2, true), w(-S.rear, -S.trackR / 2, false), w(-S.rear, S.trackR / 2, false)];
    this.sync(); this.prevPos.copy(this.pos); this.prevRot.copy(this.rot);
  }

  place(x: number, y: number, z: number, heading: number): void {
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), heading);
    this.body.setTranslation({ x, y: y + S.cg + 0.03, z }, true); this.body.setRotation(q, true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of this.wheels) { w.spin = 0; w.comp = 0; } this.gear = 1; this.rpm = S.idle; this.steer = 0; this.wantRev = 0; this.sync(); this.prevPos.copy(this.pos); this.prevRot.copy(this.rot);
  }

  private sync(): void { const t = this.body.translation(), r = this.body.rotation(), v = this.body.linvel(); this.pos.set(t.x, t.y, t.z); this.rot.set(r.x, r.y, r.z, r.w); this.vel.set(v.x, v.y, v.z); }

  shift(d: number): void {
    const g = this.gear + d; if (g < -1 || g > 7 || this.shifting > 0) return;
    if (g > 0 && d < 0 && Math.abs(this.speed) / S.rR * S.gears[g - 1]! * S.final * RPM > S.limit + 150) return;    // would over-rev
    if (g === -1 && this.speed > 2) return; if (this.gear === -1 && this.speed < -2) return;
    this.gear = g; this.shifting = 0.07; this.sinceShift = 0;
  }
  ratio(g = this.gear): number { return g === 0 ? 0 : g < 0 ? -S.reverse * S.final : S.gears[g - 1]! * S.final; }

  /** Work out the forces for one step of dt. Call before world.step(). */
  update(c: Controls, dt: number): void {
    this.sync(); this.prevPos.copy(this.pos); this.prevRot.copy(this.rot);
    const q = this.rot, F = new Vector3(1, 0, 0).applyQuaternion(q), U = new Vector3(0, 1, 0).applyQuaternion(q), R = new Vector3(0, 0, 1).applyQuaternion(q), b = this.body, av = b.angvel(), W = new Vector3(av.x, av.y, av.z), v = this.speed = this.vel.dot(F), spd = Math.abs(v);
    b.resetForces(true); b.resetTorques(true);
    // --- driver: in automatic, the brake becomes reverse once you've stopped
    let gas = c.throttle, brk = c.brake;
    if (this.auto) {
      if (this.gear >= 0 && brk > 0.3 && gas < 0.1 && v < 0.4) { this.wantRev += dt; if (this.wantRev > 0.18) { this.gear = -1; this.wantRev = 0; } } else if (this.gear < 0 && gas > 0.1 && v > -0.6) { this.gear = 1; this.wantRev = 0; } else if (brk < 0.1) this.wantRev = 0;
      if (this.gear < 0) { gas = c.brake; brk = c.throttle; }
      if (this.gear === 0) this.gear = 1;
    }
    this.pedal.gas = gas; this.pedal.brake = brk; this.ctl.throttle = gas;
    // Steering: how far the wheels turn is limited to what the tyres can use at this speed.
    const lim = Math.min(S.maxSteer, S.wheelbase * S.mu * this.gripScale * 9.81 * 1.05 / Math.max(v * v, 1) + 0.085), want = clamp(c.steer, -1, 1) * lim, rate = (c.analog ? 5.5 : Math.sign(want - this.steer) === Math.sign(this.steer) || this.steer === 0 ? 1.5 : 3.4) * dt * (c.analog ? 1 : clamp(1.25 - spd / 90, 0.45, 1));
    this.steer += clamp(want - this.steer, -rate, rate);
    // --- gearbox
    this.sinceShift += dt; if (this.shifting > 0) this.shifting -= dt;
    const drive = (this.wheels[2]!.spin + this.wheels[3]!.spin) / 2, geared = Math.abs(drive * this.ratio()) * RPM, road = (g: number) => spd / S.rR * S.gears[g - 1]! * S.final * RPM;
    if (this.auto && this.gear > 0 && this.shifting <= 0 && this.sinceShift > 0.35) {
      const up = 3000 + 5850 * gas ** 1.6, down = 1500 + 3900 * gas ** 2 + brk * 2300;
      if (this.gear < 7 && road(this.gear) > up && Math.max(geared, road(this.gear)) > up && road(this.gear + 1) > 1250) this.shift(1);
      else if (this.gear > 1 && road(this.gear) < down && road(this.gear - 1) < up * 0.93 && road(this.gear - 1) < 8300) this.shift(-1);
    }
    // Below walking pace the clutch slips: revs sit where the driver's foot puts them.
    const launch = S.idle + 5300 * gas ** 0.8, target = this.gear === 0 ? S.idle + (S.limit - S.idle) * gas : Math.max(geared, Math.min(launch, S.limit));
    this.rpm += clamp(target - this.rpm, -26000 * dt, 26000 * dt); if (this.gear !== 0 && geared > launch) this.rpm = geared;
    let T = this.rpm >= S.limit ? -60 : torqueAt(this.rpm) * gas - (1 - gas) * (geared > S.idle + 120 ? 26 + this.rpm * 0.0072 : 0); if (this.shifting > 0) T *= 0.35;
    if (this.gear > 0 && gas < 0.02 && brk < 0.02 && c.handbrake < 0.1 && spd < 1.6 && this.auto) T = 18;     // creep
    this.load = gas * (this.rpm >= S.limit ? 0 : 1);
    // Traction control eases the torque off as the driven wheels start to spin.
    const over = Math.max(this.wheels[2]!.slip, this.wheels[3]!.slip) * (this.gear < 0 ? -1 : 1); this.tcOn = Math.max(0, this.tcOn - dt * 5);
    if (this.tc && T > 0) { const t = clamp(1 - (over - S.slipPeak * 0.92) * 9, 0.08, 1); this.torqueScale += clamp(t - this.torqueScale, -45 * dt, 9 * dt); if (this.torqueScale < 0.9) this.tcOn = 1; T *= this.torqueScale; } else this.torqueScale = 1;
    const axle = T * this.ratio() * S.eff, lockD = clamp((this.wheels[2]!.spin - this.wheels[3]!.spin) * 160, -900, 900);
    // --- suspension: three feelers under each tyre, so it climbs a kerb instead of jumping it
    const top = S.travel + 0.12, filter = 0x00020001; let n = 0;
    for (const w of this.wheels) {
      w.steer = w.front ? -this.steer : 0;
      const hub = new Vector3(w.x, w.r - S.cg + top, w.z).applyQuaternion(q).add(this.pos); let best = -1; w.ground = false;
      for (const d of [0, 0.2, -0.2]) {
        const o = hub.clone().addScaledVector(F, d), reach = Math.sqrt(w.r * w.r - d * d), ray = new RAPIER.Ray(o, U.clone().negate()), hit = this.world.castRayAndGetNormal(ray, top + reach + 0.12, true, undefined, filter, undefined, b);
        if (!hit) continue; const c_ = top + reach - hit.timeOfImpact;            // how far the wheel is pushed up from its resting place
        const N = new Vector3(hit.normal.x, hit.normal.y, hit.normal.z); if (N.dot(U) < 0) N.negate(); if (N.y < 0.35 && d !== 0) continue;
        if (!w.ground || c_ > best) { best = c_; w.ground = true; w.normal.copy(N.y < 0.6 ? U : N); w.contact.copy(o).addScaledVector(U, -hit.timeOfImpact); }
      }
      const comp = w.ground ? Math.min(best, S.travel) : -0.12; w.vel = clamp((comp - w.comp) / dt, -4, 4); w.comp = comp; if (w.ground) n++;
    }
    const aeroF = Math.min(S.down * v * v, S.downMax), m = S.mass + S.driver, L = S.wheelbase;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]!, o = this.wheels[i ^ 1]!, k = w.front ? S.kF : S.kR, cd = w.front ? S.cF : S.cR, stat = m * 9.81 * (w.front ? S.rear : S.front) / L / 2;
      if (!w.ground) { w.load = 0; continue; }
      let f = stat + k * w.comp + cd * w.vel * (w.vel > 0 ? 0.75 : 1.25) + (w.front ? S.barF : S.barR) * (w.comp - (o.ground ? o.comp : -0.08)); if (w.comp > S.travel * 0.6) f += (w.comp - S.travel * 0.6) * 420000;
      w.load = clamp(f, 0, 42000);
      const p = new Vector3(w.x, 0, w.z).applyQuaternion(q).add(this.pos); b.addForceAtPoint(U.clone().multiplyScalar(w.load), p, true);
    }
    // --- tyres
    this.absOn = Math.max(0, this.absOn - dt * 5);
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]!, I = w.front ? S.inertiaF : S.inertiaR + (this.gear && this.shifting <= 0 ? 0.11 * this.ratio() ** 2 / 2 * (geared > launch ? 1 : 0.15) : 0), half = w.front ? S.brakeFront / 2 : (1 - S.brakeFront) / 2;
      let Tb = S.brake * half * brk; if (!w.front) Tb += 3600 * c.handbrake;
      const Td = w.front ? 0 : axle / 2 + (i === 2 ? -lockD : lockD);
      if (!w.ground) { w.spin += (Td / I) * dt; const db = (Tb / I) * dt; w.spin = Math.abs(w.spin) < db ? 0 : w.spin - Math.sign(w.spin) * db; w.slip = w.slide = w.Fx = w.Fy = 0; w.angle += w.spin * dt; continue; }
      const f = F.clone().applyAxisAngle(U, w.steer); f.addScaledVector(w.normal, -f.dot(w.normal)).normalize(); const r = new Vector3().crossVectors(f, w.normal).normalize();
      const rel = w.contact.clone().sub(this.pos), pv = this.vel.clone().add(new Vector3().crossVectors(W, rel)), vx = pv.dot(f), vy = pv.dot(r), den = Math.max(Math.abs(vx), 1.6);
      const stat = m * 9.81 / 4, mu = S.mu * this.gripScale * (w.front ? 0.985 : 1.03) * clamp(1 - S.muFall * (w.load / stat - 1), 0.72, 1.12), peak = mu * w.load;
      const sy = vy / den / S.anglePeak, C = peak * 1.55 / S.slipPeak / den;       // slope of the grip curve, used to keep the wheel's spin stable
      if (this.abs && c.handbrake < 0.1 && spd > 1.5) { const s = -(w.spin * w.r - vx) / den * Math.sign(vx); if (s > S.slipPeak * 1.05) { Tb *= clamp(1 - (s - S.slipPeak * 1.05) * 14, 0.05, 1); this.absOn = 1; } }
      const sx = (w.spin * w.r - vx) / den / S.slipPeak, rho = Math.hypot(sx, sy), g = rho < 1e-6 ? 1.55 : Math.sin(1.42 * Math.atan(1.09 * rho * (rho < 1 ? 1 : 1 + 0.12 * Math.min(1, rho - 1)))) * 1.0 / rho;
      let Fx = peak * g * sx, Fy = -peak * g * sy;
      const roll = (0.0125 + 0.00006 * spd) * w.load * clamp(vx * 2, -1, 1);
      // Spin the wheel up or down against the road, allowing for the grip changing as it does.
      const a = I + dt * w.r * w.r * C; let sp = w.spin + dt * (Td - Fx * w.r) / a; const db = dt * Tb / a; sp = Math.abs(sp) < db ? 0 : sp - Math.sign(sp) * db;
      Fx += C * w.r * (sp - w.spin) * (rho < 1 ? 1 : 0.15); const tot = Math.hypot(Fx, Fy); if (tot > peak) { Fx *= peak / tot; Fy *= peak / tot; }
      w.spin = sp; w.angle += sp * dt; w.slip = (sp * w.r - vx) / den; w.slide = Math.hypot(sp * w.r - vx, vy) * Math.min(1, rho * 0.7) * (rho > 0.95 ? 1 : 0); w.Fx = Fx; w.Fy = Fy;
      const at = w.contact.clone().addScaledVector(U, w.front ? 0.06 : 0.08);
      b.addForceAtPoint(f.multiplyScalar(Fx - roll).addScaledVector(r, Fy), at, true);
    }
    // --- air
    const sp2 = this.vel.length(), drag = 0.5 * 1.2 * S.cda * sp2; b.addForce(this.vel.clone().multiplyScalar(-drag), true);
    if (n > 1) for (const [x, k] of [[S.front, S.downFront], [-S.rear, 1 - S.downFront]] as const) b.addForceAtPoint(U.clone().multiplyScalar(-aeroF * k), new Vector3(x, 0, 0).applyQuaternion(q).add(this.pos), true);
    // Stability control, on the same switch as traction control: leans against a slide the driver didn't ask for.
    if (this.tc && spd > 6 && n > 2 && v > 0) { const yaw = W.dot(U), ask = clamp(-v * Math.tan(this.steer) / (L + 0.0032 * v * v), -S.mu * this.gripScale * 9.81 / v, S.mu * this.gripScale * 9.81 / v), e = yaw - ask, slide = Math.atan2(this.vel.dot(R), spd); if (Math.abs(e) > 0.06 || Math.abs(slide) > 0.09) b.addTorque(U.clone().multiplyScalar(clamp(-e * 7500 - (Math.abs(slide) > 0.07 ? slide * 9000 : 0), -7000, 7000) * (c.handbrake > 0.1 ? 0.15 : 1)), true); }
    if (n === 0) b.addTorque(W.clone().multiplyScalar(-900), true);
  }
  after(dt: number): void { const old = this.vel.clone(); this.sync(); this.accel.lerp(this.vel.clone().sub(old).divideScalar(dt), 0.12); const hit = this.vel.distanceTo(old); this.impact = hit > 0.9 ? hit : 0; }
}
