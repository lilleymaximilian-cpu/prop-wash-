import type { Camera, Vector3 } from 'three';

/**
 * Damage feedback on foot: a red flash at the screen edges when you're hurt
 * (stronger for bigger hits, and a lasting red tinge when you're low), and a
 * red arc around the middle of the screen pointing to where the hit came
 * from. The arcs stay pinned to that spot in the world as you turn, then fade.
 */
interface Arc {
  el: HTMLDivElement;
  x: number;
  z: number;
  age: number;
  life: number;
  strength: number;
}

const MAX_ARCS = 6;

export class DamageIndicator {
  private readonly root = document.createElement('div');
  private readonly edge = document.createElement('div');
  private readonly low = document.createElement('div');
  private readonly arcs: Arc[] = [];
  private flash = 0;

  constructor() {
    this.root.className = 'dmg-root';
    this.edge.className = 'dmg-edge';
    this.low.className = 'dmg-low';
    this.root.append(this.low, this.edge);
    document.body.append(this.root);
  }

  /** You took `amount` damage from `from` (omit it for damage with no direction). */
  hit(amount: number, from?: Vector3): void {
    this.flash = Math.min(1, this.flash + 0.35 + amount / 40);
    if (!from) return;
    // A fresh hit from about the same place refreshes that arc instead of stacking another.
    let a = this.arcs.find((q) => Math.hypot(q.x - from.x, q.z - from.z) < 3);
    if (!a) {
      if (this.arcs.length >= MAX_ARCS) {
        const old = this.arcs.shift()!;
        old.el.remove();
      }
      const el = document.createElement('div');
      el.className = 'dmg-arc';
      el.append(document.createElement('i'));
      this.root.append(el);
      a = { el, x: from.x, z: from.z, age: 0, life: 0, strength: 0 };
      this.arcs.push(a);
    }
    a.x = from.x;
    a.z = from.z;
    a.age = 0;
    a.life = 1.6 + Math.min(1, amount / 30);
    a.strength = Math.min(1, 0.55 + amount / 35);
  }

  /** Clear everything (death, respawn, leaving foot). */
  clear(): void {
    this.flash = 0;
    for (const a of this.arcs) a.el.remove();
    this.arcs.length = 0;
    this.edge.style.opacity = '0';
    this.low.style.opacity = '0';
  }

  /** Each frame: `hp` 0..1 of full health; `show` false hides it all (not on foot). */
  update(dt: number, camera: Camera, pos: Vector3, hp: number, show: boolean): void {
    this.root.style.display = show ? '' : 'none';
    if (!show) return;
    this.flash = Math.max(0, this.flash - dt * 1.6);
    this.edge.style.opacity = this.flash.toFixed(3);
    // Below 35% health the edges stay red and pulse slowly.
    const lowAmt = hp < 0.35 ? (0.35 - hp) / 0.35 : 0;
    this.low.style.opacity = (lowAmt * (0.55 + 0.25 * Math.sin(performance.now() / 260))).toFixed(3);
    const e = camera.matrixWorld.elements;
    // The camera looks down its −Z axis.
    let fx = -e[8]!;
    let fz = -e[10]!;
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl;
    fz /= fl;
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i]!;
      a.age += dt;
      if (a.age >= a.life) {
        a.el.remove();
        this.arcs.splice(i, 1);
        continue;
      }
      const dx = a.x - pos.x;
      const dz = a.z - pos.z;
      // Clockwise screen angle from straight up: ahead is 0, to your right is 90°.
      const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
      const fade = a.age < a.life - 0.6 ? 1 : (a.life - a.age) / 0.6;
      a.el.style.transform = `rotate(${ang.toFixed(3)}rad)`;
      a.el.style.opacity = (a.strength * fade).toFixed(3);
    }
  }
}
