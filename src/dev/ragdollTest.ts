import { Vector3 } from 'three';
import { Pilot } from '../strike/pilot';
import { P } from '../strike/humanoid';
import type { Ragdoll, Shot } from '../strike/ragdoll';
import type { StrikeWorld } from '../strike/strikeWorld';

/**
 * Dev-only death test (npm run dev, then F9): spawns a dummy in front of you
 * and kills it with one round on the body part, from the side and with the
 * gun you pick, in the stance you pick. Slow motion to watch the fall.
 * Reports where the round counted as landing and how far the hips rose
 * (they never should).
 */
export class RagdollTest {
  /** Game speed for the strike world (1 normal, 0.2 in slow motion). */
  timeScale = 1;
  private readonly panel: HTMLDivElement;
  private readonly out: HTMLDivElement;
  private body: Ragdoll | null = null;
  private startHip = 0;
  private topHip = 0;

  constructor(
    private readonly strike: StrikeWorld,
    /** Where you stand and which way you face (heading, rad). */
    private readonly me: () => { pos: Vector3; heading: number },
  ) {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:12px;top:60px;z-index:99;background:rgba(10,14,12,.88);color:#dfe;font:13px monospace;padding:10px;border:1px solid #3ddc84;display:none;line-height:1.9';
    const select = (id: string, opts: string[]) => `<select id="rt-${id}">${opts.map((o) => `<option>${o}</option>`).join('')}</select>`;
    el.innerHTML = `<b>RAGDOLL TEST</b> (F9)<br>
      Part ${select('part', ['head', 'neck', 'chest left', 'chest right', 'stomach', 'arm left', 'arm right', 'leg left', 'leg right'])}<br>
      From ${select('dir', ['front', 'back', 'left', 'right'])}<br>
      Gun ${select('gun', ['carbine', 'smg', 'shotgun', 'battle', 'lmg', 'sniper', 'rifle'])}<br>
      Stance ${select('stance', ['standing', 'running', 'crouching', 'mid-air'])}<br>
      <button id="rt-fire">Spawn and shoot</button> <button id="rt-slow">Slow motion: off</button><div id="rt-out"></div>`;
    document.body.appendChild(el);
    this.panel = el;
    this.out = el.querySelector('#rt-out')!;
    el.querySelector('#rt-fire')!.addEventListener('click', () => this.fire());
    const slow = el.querySelector<HTMLButtonElement>('#rt-slow')!;
    slow.addEventListener('click', () => {
      this.timeScale = this.timeScale === 1 ? 0.2 : 1;
      slow.textContent = `Slow motion: ${this.timeScale === 1 ? 'off' : 'on'}`;
    });
    addEventListener('keydown', (e) => {
      if (e.code !== 'F9') return;
      e.preventDefault();
      el.style.display = el.style.display === 'none' ? 'block' : 'none';
    });
  }

  private value(id: string): string {
    return this.panel.querySelector<HTMLSelectElement>(`#rt-${id}`)!.value;
  }

  /** Spawn the dummy 3.5 m in front of you (and `side` m to the right), facing you, and shoot it. */
  fire(part = this.value('part'), from = this.value('dir'), gun = this.value('gun'), stance = this.value('stance'), side = 1.6): Ragdoll {
    const { pos, heading } = this.me();
    const fwd = new Vector3(Math.sin(heading), 0, -Math.cos(heading));
    const d = new Pilot();
    // A little to the right, so your own body doesn't hide it.
    d.pos.copy(pos).addScaledVector(fwd, 3.5).add(new Vector3(-fwd.z, 0, fwd.x).multiplyScalar(side));
    d.pos.y = this.strike.floorBelow(d.pos.clone().setY(pos.y + 1));
    d.heading = heading + Math.PI;
    d.armed = false;
    const carry = new Vector3();
    const facing = new Vector3(Math.sin(d.heading), 0, -Math.cos(d.heading));
    if (stance === 'running') {
      d.gait = 2;
      d.phase = 1.3;
      carry.copy(facing).multiplyScalar(5.5);
    } else if (stance === 'crouching') {
      d.crouched = true;
      d.crouch = 1;
    } else if (stance === 'mid-air') {
      d.air = true;
      d.pos.y += 1;
      carry.set(facing.x * 2, -2, facing.z * 2);
    }
    d.solve();
    const f = d.frames;
    const at = (i: number, up = 0, side = 0) => new Vector3().setFromMatrixPosition(f[i]!).add(new Vector3(0, up, 0)).addScaledVector(new Vector3().setFromMatrixColumn(f[P.pelvis]!, 0).normalize(), side);
    const point = {
      head: at(P.head, 0.13),
      neck: at(P.torso, 0.52),
      'chest left': at(P.torso, 0.36, -0.12),
      'chest right': at(P.torso, 0.36, 0.12),
      stomach: at(P.torso, 0.08),
      'arm left': at(P.armUL, -0.14),
      'arm right': at(P.armUR, -0.14),
      'leg left': at(P.legUL, -0.2),
      'leg right': at(P.legUR, -0.2),
    }[part] ?? at(P.torso, 0.3);
    const right = new Vector3().setFromMatrixColumn(f[P.pelvis]!, 0).setY(0).normalize();
    // The round's path: from the front it travels the way they face backwards, and so on.
    const dir = (from === 'front' ? facing.clone().negate() : from === 'back' ? facing.clone() : from === 'left' ? right.clone() : right.clone().negate()).setY(-0.03);
    const shot: Shot = { point, dir, weapon: gun, carry };
    const shooter = point.clone().addScaledVector(dir, -20);
    const body = this.strike.bodyDown(f, d.paint, d.figure, shooter, 4.5, part === 'head', shot);
    this.body = body;
    this.startHip = this.topHip = body.hip;
    return body;
  }

  /** Each frame: track how high the hips go, and show it. */
  update(): void {
    const b = this.body;
    if (!b?.alive) return;
    this.topHip = Math.max(this.topHip, b.hip);
    this.out.textContent = `Counted as: ${b.zone}  ·  hips rose ${Math.max(0, (this.topHip - this.startHip) * 100).toFixed(1)} cm`;
  }

  /** For automated checks: hips' rise so far (m). */
  get rise(): number {
    return this.topHip - this.startHip;
  }
}
