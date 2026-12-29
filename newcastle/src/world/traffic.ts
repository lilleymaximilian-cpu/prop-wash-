import RAPIER from '@dimforge/rapier3d-compat';
import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, Vector3, type Scene } from 'three';
import type { Net } from './data';
import { PAINTS, propMaterial, smallCar } from './props';

interface Seg { p: Float32Array; s: Float32Array; L: number; lanes: number; two: boolean; w: number; v: number; from: number; to: number; stops: number[] }
interface Car { seg: Seg; d: number; lane: number; v: number; next: Seg | null; pos: Vector3; dir: Vector3; body: RAPIER.RigidBody; kind: number; col: Color; hit: number; wait: number; live: boolean }

/** Everyday traffic: follows the real road network on the left, stops at reds and behind whatever's in front. */
export class Traffic {
  readonly cars: Car[] = []; private readonly segs: Seg[] = []; private readonly out = new Map<number, Seg[]>(); private readonly mesh: InstancedMesh[]; private t = 0; private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  constructor(net: Net, private readonly world: RAPIER.World, scene: Scene, readonly n: number) {
    const uses = new Map<number, number>(); for (const r of net.roads) if (r.c !== 'rail' && r.a === 'all' && r.c !== 'service') r.k.forEach((k, i) => uses.set(k, (uses.get(k) ?? 0) + (i === 0 || i === r.k.length - 1 ? 1 : 2)));
    net.roads.forEach((r, ri) => {
      if (r.c === 'rail' || r.a !== 'all' || r.c === 'service') return; const stops = net.signals.filter((s) => s.r === ri); let a = 0;
      let base = 0; const m = r.k.length, len = [0]; for (let i = 1; i < m; i++) len.push(len[i - 1]! + Math.hypot(r.p[i * 3]! - r.p[i * 3 - 3]!, r.p[i * 3 + 1]! - r.p[i * 3 - 2]!));
      for (let b = 1; b < m; b++) { if (b < m - 1 && uses.get(r.k[b]!)! < 3) continue; const q = r.p.slice(a * 3, b * 3 + 3); base = len[a]!; const L = len[b]! - base;
        if (r.o >= 0) this.add(q, r, r.k[a]!, r.k[b]!, stops.filter((s) => s.f > 0 && s.s >= base && s.s <= base + L).map((s) => s.s - base)); if (r.o <= 0) { const rev: number[] = []; for (let i = q.length - 3; i >= 0; i -= 3) rev.push(q[i]!, q[i + 1]!, q[i + 2]!); this.add(rev, r, r.k[b]!, r.k[a]!, stops.filter((s) => s.f < 0 && s.s >= base && s.s <= base + L).map((s) => base + L - s.s)); } a = b; }
    });
    const mat = propMaterial(0.28, 0.25); this.mesh = [0, 1, 2].map((k) => { const m = new InstancedMesh(smallCar(k), mat, Math.max(n, 1)); m.instanceMatrix.setUsage(DynamicDrawUsage); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; scene.add(m); return m; });
  }
  private add(q: number[], r: { w: number; l: number; o: number; v: number }, from: number, to: number, stops: number[]): void {
    const n = q.length / 3, p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { p[i * 3] = q[i * 3]!; p[i * 3 + 1] = q[i * 3 + 2]!; p[i * 3 + 2] = -q[i * 3 + 1]!; if (i) s[i] = s[i - 1]! + Math.hypot(p[i * 3]! - p[i * 3 - 3]!, p[i * 3 + 2]! - p[i * 3 - 1]!); }
    if (s[n - 1]! < 0.5) return; const g: Seg = { p, s, L: s[n - 1]!, two: r.o === 0, lanes: r.o === 0 ? Math.max(1, Math.floor((r.l || 2) / 2)) : Math.max(1, r.l || 1), w: r.w, v: Math.min(r.v, 40) * 0.447 * 0.82, from, to, stops }; this.segs.push(g); (this.out.get(from) ?? this.out.set(from, []).get(from)!).push(g);
  }
  private place(g: Seg, d: number, lane: number, pos: Vector3, dir: Vector3): void {
    let i = 1; while (i < g.s.length - 1 && g.s[i]! < d) i++; const a = (i - 1) * 3, b = i * 3, t = Math.min(1, Math.max(0, (d - g.s[i - 1]!) / Math.max(1e-3, g.s[i]! - g.s[i - 1]!))); dir.set(g.p[b]! - g.p[a]!, g.p[b + 1]! - g.p[a + 1]!, g.p[b + 2]! - g.p[a + 2]!).normalize();
    const lw = g.w / (g.two ? g.lanes * 2 : g.lanes), off = g.two ? lw * (g.lanes - lane - 0.5) : g.w / 2 - lw * (lane + 0.5);      // + is to the left
    pos.set(g.p[a]! + (g.p[b]! - g.p[a]!) * t + dir.z * off, g.p[a + 1]! + (g.p[b + 1]! - g.p[a + 1]!) * t, g.p[a + 2]! + (g.p[b + 2]! - g.p[a + 2]!) * t - dir.x * off);
  }
  /** Which way does the light at a junction show? All directions share one clock; neighbours are out of step. */
  static green(seg: { from: number; to: number }, t: number): boolean { return (t + ((seg.from * 7) % 26)) % 26 < 13; }
  private spawn(at: Vector3, near: number, far: number): void {
    for (let k = 0; k < 30; k++) { const g = this.segs[(Math.random() * this.segs.length) | 0]!, d = Math.random() * g.L, x = g.p[0]! - at.x, z = g.p[2]! - at.z, r = Math.hypot(x, z); if (r < near || r > far || g.L < 12) continue;
      const pos = new Vector3(), dir = new Vector3(), lane = (Math.random() * g.lanes) | 0; this.place(g, d, lane, pos, dir); if (pos.distanceTo(at) < near || this.cars.some((c) => c.pos.distanceTo(pos) < 14)) continue;
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + 0.75, pos.z)); this.world.createCollider(RAPIER.ColliderDesc.cuboid(2.1, 0.5, 0.86).setTranslation(0, 0.05, 0).setDensity(200).setCollisionGroups(0x0004ffff).setFriction(0.4), body);
      this.cars.push({ seg: g, d, lane, v: g.v * 0.7, next: null, pos, dir: dir.clone(), body, kind: Math.random() < 0.5 ? 0 : Math.random() < 0.75 ? 1 : 2, col: new Color(PAINTS[(Math.random() * PAINTS.length) | 0]!), hit: 0, wait: 0, live: true }); return; }
  }
  clear(): void { for (const c of this.cars) this.world.removeRigidBody(c.body); this.cars.length = 0; }
  update(dt: number, me: Vector3, myVel: Vector3, impact: number): void {
    this.t += dt; for (let i = this.cars.length - 1; i >= 0; i--) { const c = this.cars[i]!; if (c.pos.distanceTo(me) > 430 || !c.live || (c.hit > 25 && c.pos.distanceTo(me) > 90)) { this.world.removeRigidBody(c.body); this.cars.splice(i, 1); } }
    if (this.cars.length < this.n && Math.random() < 0.3) this.spawn(me, this.t < 3 ? 40 : 150, 360);
    const p = new Vector3(), dir = new Vector3(), q = new Quaternion(), X = new Vector3(1, 0, 0);
    for (const c of this.cars) {
      if (c.hit > 0) { c.hit += dt; const t = c.body.translation(), r = c.body.rotation(); c.pos.set(t.x, t.y - 0.75, t.z); q.set(r.x, r.y, r.z, r.w); c.dir.copy(X).applyQuaternion(q); continue; }
      if (impact > 0.9 && c.pos.distanceTo(me) < 5) { c.hit = 0.01; c.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); c.body.setLinvel(c.dir.clone().multiplyScalar(c.v).lerp(myVel, 0.45), true); c.body.setLinearDamping(0.9); c.body.setAngularDamping(1.6); continue; }
      let gap = 60; const g = c.seg; if (!c.next) { const o = (this.out.get(g.to) ?? []).filter((s) => s.to !== g.from || s.L > 400); c.next = o.length ? o[(Math.random() * o.length) | 0]! : null; if (!c.next && c.d > g.L - 3) { c.live = false; continue; } }
      for (const s of g.stops) if (s > c.d + 1 && s - c.d < 40 && !Traffic.green(g, this.t)) gap = Math.min(gap, s - c.d - 3.4);
      for (const o of this.cars) { if (o === c) continue; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, f = dx * c.dir.x + dz * c.dir.z; if (f > 0 && f < 30 && Math.abs(o.pos.y - c.pos.y) < 2 && Math.abs(dx * c.dir.z - dz * c.dir.x) < 1.5 + f * 0.02 && (o.dir.dot(c.dir) > -0.3 || f < 7)) gap = Math.min(gap, f - 6.2); }
      { const dx = me.x - c.pos.x, dz = me.z - c.pos.z, f = dx * c.dir.x + dz * c.dir.z; if (f > 0 && f < 34 && Math.abs(me.y - c.pos.y) < 2.5 && Math.abs(dx * c.dir.z - dz * c.dir.x) < 1.9) gap = Math.min(gap, f - 7); }
      if (c.v < 0.2) { c.wait += dt; if (c.wait > 40) c.live = false; } else c.wait = 0;
      const turn = c.next && g.L - c.d < 14 ? Math.max(0.35, this.bend(g, c.next)) : 1, want = Math.min(g.v * turn, Math.sqrt(Math.max(0, gap) * 5)); c.v += Math.max(-7 * dt, Math.min(2.2 * dt, want - c.v)); c.d += Math.max(0, c.v) * dt;
      if (c.d >= g.L) { if (!c.next) { c.live = false; continue; } c.d -= g.L; c.seg = c.next; c.lane = Math.min(c.lane, c.seg.lanes - 1); c.next = null; }
      this.place(c.seg, Math.min(c.d, c.seg.L), c.lane, p, dir); if (c.pos.distanceTo(me) < 130) { this.ray.origin = { x: c.pos.x, y: p.y + 1.3, z: c.pos.z }; const h = this.world.castRay(this.ray, 2.6, true, undefined, 0x00020001, undefined, c.body); if (h) p.y = this.ray.origin.y - h.timeOfImpact; } c.pos.x += (p.x - c.pos.x) * Math.min(1, dt * 5) + dir.x * 0; c.pos.z += (p.z - c.pos.z) * Math.min(1, dt * 5); c.pos.y += (p.y - c.pos.y) * Math.min(1, dt * 14); c.dir.lerp(dir, Math.min(1, dt * 4.5)).normalize(); q.setFromUnitVectors(X, c.dir); 
      const yaw = Math.atan2(-c.dir.z, c.dir.x), pitch = Math.asin(c.dir.y); q.setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), pitch)); c.body.setNextKinematicTranslation({ x: c.pos.x, y: c.pos.y + 0.75, z: c.pos.z }); c.body.setNextKinematicRotation(q);
    }
    const n = [0, 0, 0], m = new Matrix4(), one = new Vector3(1, 1, 1); for (const c of this.cars) { const k = c.kind, i = n[k]!++; if (c.hit > 0) { const r = c.body.rotation(); q.set(r.x, r.y, r.z, r.w); m.compose(p.copy(c.pos).add(new Vector3(0, 0.75, 0)).sub(new Vector3(0, 0.75, 0).applyQuaternion(q)), q, one); } else { q.setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-c.dir.z, c.dir.x)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.asin(Math.max(-1, Math.min(1, c.dir.y))))); m.compose(c.pos, q, one); } this.mesh[k]!.setMatrixAt(i, m); this.mesh[k]!.setColorAt(i, c.col); }
    this.mesh.forEach((o, k) => { o.count = n[k]!; o.visible = n[k]! > 0; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; });
  }
  private bend(a: Seg, b: Seg): number { const n = a.p.length, ax = a.p[n - 3]! - a.p[n - 6]!, az = a.p[n - 1]! - a.p[n - 4]!, bx = b.p[3]! - b.p[0]!, bz = b.p[5]! - b.p[2]!; return (1 + (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1)) / 2; }
}
