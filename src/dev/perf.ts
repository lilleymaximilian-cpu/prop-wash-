import { Mesh, type Material, type Object3D, type Scene, type Texture, type WebGLRenderer } from 'three';

/*
 * Performance overlay (P) and the hands-off performance test (Shift+P).
 *
 * The overlay shows the last few seconds: framerate, frame time (average and
 * the worst 1%), how long the game's own work took, draw calls, triangles,
 * memory, people and network traffic. The test stands the pilot in a fixed
 * list of places, turns the view once round in each, and prints a table to
 * copy. Each place is measured twice, the second time drawing a quarter of
 * the pixels: if that's quicker, the graphics chip was the limit; if not,
 * it's the processor. Costs nothing while it's switched off.
 *
 * Shift+B is the same test round the bank only. Its second pass draws more
 * pixels rather than fewer: a screen shows at most so many frames a second,
 * so a place that's already at that limit can get slower without it showing;
 * drawing 2.25 times the pixels brings it into the open.
 *
 * Shift+O finds out what the time goes on: it stands still in one busy place
 * and switches one thing off at a time.
 */

export interface Traffic {
  in: number;
  out: number;
}

/** A place to measure. `begin` puts the player there and returns false if it can't be measured now. */
export interface PerfScene {
  name: string;
  /** Seconds to let things get going before measuring (else SETTLE). */
  settle?: number;
  begin(): boolean;
  /** Each frame while it's measured: `t` runs 0 to 1. */
  hold(t: number): void;
  end?(): void;
}

/** One thing left out of the picture. `hold` is called just before each frame is drawn. */
export interface PerfCut {
  name: string;
  begin?(): void;
  hold?(): void;
  end?(): void;
}

export interface PerfHooks {
  /** Where the switching-off test stands, and what it switches off. */
  spot: PerfScene;
  cuts: PerfCut[];
  renderer: WebGLRenderer;
  scene: Scene;
  scenes: PerfScene[];
  /** ...and round the bank. */
  bank: PerfScene[];
  /** People being thought about, and those near enough to see. */
  people(): { active: number; near: number; zombies: number; vehicles: number };
  /** Total bytes over the room's connections so far, or null when playing alone. */
  traffic(): Promise<Traffic | null>;
  /** Draw at `scale` of the usual resolution across (null: back to normal). */
  resolution(scale: number | null): void;
  /** What the test ran on, for the top of the table. */
  about(): string;
  finished(): void;
}

interface Sample {
  /** Time since the frame before (ms), and this frame's own work: the game, then handing over the drawing. */
  ms: number;
  game: number;
  draw: number;
  calls: number;
  tris: number;
  near: number;
  /** New shaders, textures or models that turned up in this frame. */
  fresh: string;
}

const KEEP = 600;
const SETTLE = 2.5;
const FULL = 9;
const QUARTER = 4;
/** Each thing switched off: seconds to settle, then to measure. */
const CUT_SETTLE = 1.6;
const CUT_FULL = 3;

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
const mb = (b: number) => (b / 1048576).toFixed(0);

/** Average, the worst 1% and the longest of some frame times (ms). */
function times(a: number[]): { avg: number; worst: number; max: number; mid: number } {
  const s = [...a].sort((x, y) => y - x);
  return { avg: mean(s), worst: mean(s.slice(0, Math.max(1, Math.ceil(s.length / 100)))), max: s[0] ?? 0, mid: s[s.length >> 1] ?? 0 };
}

/** Rough video memory taken by the pictures on everything in the scene (bytes). */
function pictureBytes(scene: Object3D): number {
  const seen = new Set<Texture>();
  let bytes = 0;
  scene.traverse((o) => {
    const mats = (o as Mesh).material as Material | Material[] | undefined;
    if (!mats) return;
    for (const m of Array.isArray(mats) ? mats : [mats]) for (const v of Object.values(m)) {
      const t = v as Texture | null;
      if (!t || !(t as { isTexture?: boolean }).isTexture || seen.has(t)) continue;
      seen.add(t);
      const i = t.image as { width?: number; height?: number } | null;
      bytes += (i?.width ?? 0) * (i?.height ?? 0) * 4 * (t.generateMipmaps ? 4 / 3 : 1);
    }
  });
  return bytes;
}

export class PerfMonitor {
  on = false;
  private readonly box = document.createElement('div');
  private readonly text = document.createElement('pre');
  private samples: Sample[] = [];
  private last = 0;
  private started = 0;
  private drawAt = 0;
  private drawnAt = 0;
  private known = { programs: 0, textures: 0, geometries: 0 };
  private shownAt = 0;
  private net: { at: number; total: Traffic; rate: Traffic } | null = null;
  private asking = false;
  /** The running test: which scene, seconds into it, and the lines so far. */
  private test: { scenes: PerfScene[]; second: number; i: number; t: number; begun: boolean; arrive: number; full: Sample[]; quarter: Sample[]; netFrom: Traffic | null; netAt: number; lines: string[]; notes: string[] } | null = null;

  /** The running switching-off test: which one, seconds into it. */
  private cut: { i: number; t: number; begun: boolean; from: Sample[]; rows: { name: string; avg: number; mid: number; game: number; draw: number }[] } | null = null;

  constructor(private readonly hooks: PerfHooks) {
    this.box.style.cssText = 'position:fixed;left:10px;top:64px;z-index:200;max-width:calc(100vw - 20px);max-height:80vh;overflow:auto;padding:10px 12px;background:rgba(6,12,9,.9);color:#d8f5e4;border:1px solid #3ddc84;font:12px/1.5 ui-monospace,Menlo,monospace;display:none;user-select:text;-webkit-user-select:text';
    this.text.style.cssText = 'margin:0;font:inherit;user-select:text;-webkit-user-select:text';
    this.box.append(this.text);
    document.body.append(this.box);
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyO' && e.shiftKey && !e.repeat && !this.test && !(e.target instanceof HTMLInputElement)) {
        if (this.cut) this.finishCuts('Stopped early.');
        else this.beginCuts();
        return;
      }
      if (this.cut) return;
      if (e.code === 'KeyB' && e.shiftKey && !e.repeat && !(e.target instanceof HTMLInputElement)) {
        if (this.test) this.finish('Stopped early.');
        else this.begin(this.hooks.bank, 1.5);
        return;
      }
      if (e.code !== 'KeyP' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (e.shiftKey) {
        if (this.test) this.finish('Stopped early.');
        else this.begin(this.hooks.scenes, 0.5);
      } else if (!this.test) this.show(!this.on);
    });
  }

  get testing(): boolean {
    return !!this.test || !!this.cut;
  }

  private show(on: boolean): void {
    this.on = on;
    this.box.style.display = on ? 'block' : 'none';
    // Count everything drawn in a frame (shadows, the gun and all), not just the last pass.
    this.hooks.renderer.info.autoReset = !on;
    this.hooks.renderer.info.reset();
    this.samples = [];
    this.last = 0;
    this.box.querySelectorAll('button').forEach((b) => b.remove());
    this.count();
  }

  private count(): string {
    const { memory, programs } = this.hooks.renderer.info;
    const now = { programs: programs?.length ?? 0, textures: memory.textures, geometries: memory.geometries };
    const out: string[] = [];
    if (now.programs > this.known.programs) out.push(`${now.programs - this.known.programs} shader`);
    if (now.textures > this.known.textures) out.push(`${now.textures - this.known.textures} picture`);
    if (now.geometries > this.known.geometries) out.push(`${now.geometries - this.known.geometries} model`);
    this.known = now;
    return out.join(' + ');
  }

  /** Top of the frame. */
  frame(now: number): void {
    if (!this.on) return;
    this.started = performance.now();
    const test = this.test;
    const dt = this.last ? now - this.last : 0;
    const s = this.samples[this.samples.length - 1];
    if (dt > 0 && s) s.ms = dt;
    this.last = now;
    if (test) this.step(test, Math.min(0.25, dt / 1000));
    if (this.cut) this.stepCut(this.cut, Math.min(0.25, dt / 1000));
  }

  /** Just before, and just after, the scene is drawn. */
  drawing(): void {
    if (!this.on) return;
    if (this.cut?.begun) this.hooks.cuts[this.cut.i]?.hold?.();
    this.drawAt = performance.now();
  }
  drawn(): void {
    if (this.on) this.drawnAt = performance.now();
  }

  /** Bottom of the frame. */
  end(): void {
    if (!this.on) return;
    const now = performance.now();
    const { render } = this.hooks.renderer.info;
    const people = this.hooks.people();
    const draw = this.drawnAt >= this.drawAt && this.drawAt >= this.started ? this.drawnAt - this.drawAt : 0;
    const s: Sample = { ms: 0, game: now - this.started - draw, draw, calls: render.calls, tris: render.triangles, near: people.near, fresh: this.count() };
    this.hooks.renderer.info.reset();
    this.samples.push(s);
    if (this.samples.length > KEEP) this.samples.shift();
    const test = this.test;
    if (test?.begun) {
      const settle = test.scenes[test.i]?.settle ?? SETTLE;
      if (test.t > settle + FULL + 0.5) test.quarter.push(s);
      else if (test.t > settle && test.t <= settle + FULL) test.full.push(s);
    }
    if (this.cut?.begun && this.cut.t > CUT_SETTLE) this.cut.from.push(s);
    if (now - this.shownAt > 500 && !this.cut) {
      this.shownAt = now;
      void this.ask();
      this.text.textContent = test ? this.progress(test) : this.live(people);
    }
  }

  private async ask(): Promise<void> {
    if (this.asking) return;
    this.asking = true;
    try {
      const total = await this.hooks.traffic();
      const at = performance.now();
      if (!total) this.net = null;
      else {
        const was = this.net;
        const dt = was ? (at - was.at) / 1000 : 0;
        this.net = { at, total, rate: was && dt > 0 ? { in: (total.in - was.total.in) / dt, out: (total.out - was.total.out) / dt } : { in: 0, out: 0 } };
      }
    } finally {
      this.asking = false;
    }
  }

  private memory(): string {
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const { memory } = this.hooks.renderer.info;
    return `${heap ? `${mb(heap.usedJSHeapSize)} MB heap, ` : ''}${memory.textures} pictures, ${memory.geometries} models`;
  }

  private live(p: ReturnType<PerfHooks['people']>): string {
    const all = this.samples.filter((s) => s.ms > 0);
    const s = all.slice(-300);
    if (!s.length) return 'Measuring...';
    const t = times(s.map((x) => x.ms));
    const l = s[s.length - 1]!;
    return [
      `FPS          ${(1000 / t.avg).toFixed(0)}`,
      `Frame        ${t.avg.toFixed(1)} ms average, ${t.worst.toFixed(1)} ms worst 1%`,
      `  game       ${mean(s.map((x) => x.game)).toFixed(1)} ms`,
      `  drawing    ${mean(s.map((x) => x.draw)).toFixed(1)} ms (processor's share)`,
      `Draw calls   ${l.calls}`,
      `Triangles    ${(l.tris / 1000).toFixed(0)}k`,
      `Memory       ${this.memory()}`,
      `People       ${p.near} near, ${p.active} active${p.zombies ? `, ${p.zombies} zombies` : ''}, ${p.vehicles} vehicles`,
      `Network      ${this.net ? `${(this.net.rate.in / 1024).toFixed(1)} KB/s in, ${(this.net.rate.out / 1024).toFixed(1)} KB/s out` : 'playing alone'}`,
      '',
      'P: hide    Shift+P: full test    Shift+B: bank test    Shift+O: what is slow',
    ].join('\n');
  }

  // ---- Switching things off, one at a time.

  private beginCuts(): void {
    this.show(true);
    this.text.textContent = 'WHAT IS SLOW?  Hands off the controls for about a minute. Shift+O stops it.';
    this.hooks.resolution(1);
    this.hooks.spot.begin();
    this.cut = { i: 0, t: -3, begun: false, from: [], rows: [] };
  }

  private stepCut(c: NonNullable<PerfMonitor['cut']>, dt: number): void {
    this.hooks.spot.hold(0);
    c.t += dt;
    if (c.t < 0) return; // arriving
    const cut = this.hooks.cuts[c.i];
    if (!cut) return this.finishCuts();
    if (!c.begun) {
      c.begun = true;
      c.t = 0;
      c.from = [];
      cut.begin?.();
      return;
    }
    if (c.t < CUT_SETTLE + CUT_FULL) return;
    const s = c.from.filter((x) => x.ms > 0);
    const t = times(s.map((x) => x.ms));
    c.rows.push({ name: cut.name, avg: t.avg, mid: t.mid, game: mean(s.map((x) => x.game)), draw: mean(s.map((x) => x.draw)) });
    cut.end?.();
    c.begun = false;
    c.i++;
  }

  private finishCuts(why = ''): void {
    const c = this.cut;
    if (!c) return;
    if (c.begun) this.hooks.cuts[c.i]?.end?.();
    this.cut = null;
    this.hooks.resolution(null);
    this.hooks.finished();
    const all = c.rows.filter((r) => r.name === 'Everything on');
    const usual = mean(all.map((r) => r.avg));
    const n = (v: number, w: number) => v.toFixed(1).padStart(w);
    this.present([
      `WHAT IS SLOW?  ${why}`,
      this.hooks.about(),
      '',
      'Times in ms              FPS    avg    mid   saves   game   draw',
      ...c.rows.map((r) => `${r.name.padEnd(24)}${(1000 / r.avg).toFixed(0).padStart(4)}${n(r.avg, 7)}${n(r.mid, 7)}${n(usual - r.avg, 8)}${n(r.game, 7)}${n(r.draw, 7)}`),
    ].join('\n'));
  }

  // ---- The test.

  private begin(scenes: PerfScene[], second: number): void {
    this.show(true);
    this.test = { scenes, second, i: 0, t: 0, begun: false, arrive: 0, full: [], quarter: [], netFrom: null, netAt: 0, lines: [], notes: [] };
  }

  private progress(t: NonNullable<PerfMonitor['test']>): string {
    return `PERFORMANCE TEST  ${t.i + 1} of ${t.scenes.length}: ${t.scenes[t.i]?.name ?? ''}\nHands off the controls. ${t.second > 1 ? 'Shift+B' : 'Shift+P'} stops it.`;
  }

  private step(t: NonNullable<PerfMonitor['test']>, dt: number): void {
    const scene = t.scenes[t.i];
    const SETTLED = scene?.settle ?? SETTLE;
    if (!scene) {
      this.finish();
      return;
    }
    if (!t.begun) {
      this.hooks.resolution(1);
      if (!scene.begin()) {
        t.lines.push(`${scene.name.padEnd(22)}not measured`);
        t.i++;
        return;
      }
      t.begun = true;
      t.t = 0;
      t.arrive = 0;
      t.full = [];
      t.quarter = [];
      t.netFrom = null;
      return;
    }
    const before = t.t;
    t.t += dt;
    const lastMs = this.samples[this.samples.length - 1]?.ms ?? 0;
    if (t.t <= SETTLED) t.arrive = Math.max(t.arrive, lastMs);
    else if (!t.netFrom && this.net) {
      t.netFrom = this.net.total;
      t.netAt = this.net.at;
    }
    if (before <= SETTLED + FULL && t.t > SETTLED + FULL) this.hooks.resolution(t.second);
    const through = t.t <= SETTLED ? 0 : t.t <= SETTLED + FULL ? (t.t - SETTLED) / FULL : (t.t - SETTLED - FULL) / QUARTER;
    scene.hold(Math.min(1, through));
    if (t.t < SETTLED + FULL + QUARTER) return;
    this.record(t, scene.name);
    scene.end?.();
    t.begun = false;
    t.i++;
  }

  private record(t: NonNullable<PerfMonitor['test']>, name: string): void {
    const full = t.full.filter((s) => s.ms > 0);
    const a = times(full.map((s) => s.ms));
    const q = times(t.quarter.filter((s) => s.ms > 0).map((s) => s.ms));
    const game = mean(full.map((s) => s.game));
    const draw = mean(full.map((s) => s.draw));
    const n = (v: number, w: number, d = 1) => v.toFixed(d).padStart(w);
    t.lines.push(
      `${name.padEnd(22)}${n(1000 / a.avg, 4, 0)}${n(a.avg, 7)}${n(a.worst, 7)}${n(a.max, 7, 0)}${n(q.avg, 9)}${n(game, 7)}${n(draw, 7)}${n(mean(full.map((s) => s.calls)), 7, 0)}${n(mean(full.map((s) => s.tris)) / 1000, 7, 0)}${n(mean(full.map((s) => s.near)), 6, 0)}${n(t.arrive, 8, 0)}`,
    );
    // The stutters: frames well over the usual, and what was going on in them.
    const slow = full.filter((s) => s.ms > Math.max(22, a.mid * 1.6));
    if (slow.length) {
      const own = slow.filter((s) => s.game + s.draw > s.ms * 0.6).length;
      const fresh = slow.filter((s) => s.fresh);
      const top = [...slow].sort((x, y) => y.ms - x.ms)[0]!;
      t.notes.push(`${name}: ${slow.length} stutters in ${full.length} frames, ${own} from the game's own work, ${fresh.length} loading something new${fresh[0] ? ` (${fresh[0].fresh})` : ''}; worst ${top.ms.toFixed(0)} ms = game ${top.game.toFixed(0)} + drawing ${top.draw.toFixed(0)} + waiting ${Math.max(0, top.ms - top.game - top.draw).toFixed(0)}`);
    }
    if (this.net && t.netFrom && this.net.at > t.netAt) {
      const sec = (this.net.at - t.netAt) / 1000;
      t.notes.push(`${name}: network ${((this.net.total.in - t.netFrom.in) / 1024 / sec).toFixed(1)} KB/s in, ${((this.net.total.out - t.netFrom.out) / 1024 / sec).toFixed(1)} KB/s out`);
    }
  }

  private finish(why = ''): void {
    const t = this.test;
    if (!t) return;
    if (t.begun) t.scenes[t.i]?.end?.();
    this.test = null;
    this.hooks.resolution(null);
    this.hooks.finished();
    const report = [
      `${t.second > 1 ? 'BANK' : 'PERFORMANCE'} TEST  ${why}`,
      this.hooks.about(),
      `Memory: ${this.memory()}, about ${mb(pictureBytes(this.hooks.scene))} MB of pictures`,
      '',
      `Times in ms          FPS    avg  worst1%  max  ${t.second > 1 ? '2.2x pix' : ' 1/4 pix'}  game   draw  calls  tris(k) near  arrive`,
      ...t.lines,
      ...(t.notes.length ? ['', ...t.notes] : []),
    ].join('\n');
    this.present(report);
  }

  /** Leave a finished report up, with a button to copy it. */
  private present(report: string): void {
    this.text.textContent = report;
    this.on = false; // the table stays up; measuring stops
    this.hooks.renderer.info.autoReset = true;
    console.log(report);
    document.exitPointerLock?.();
    const button = (label: string, click: (b: HTMLButtonElement) => void) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'margin:10px 8px 0 0;padding:6px 12px;font:inherit;background:#3ddc84;color:#04120a;border:0;cursor:pointer';
      b.addEventListener('click', () => click(b));
      this.box.append(b);
    };
    button('Copy results', (b) => void navigator.clipboard.writeText(report).then(() => (b.textContent = 'Copied'), () => (b.textContent = 'Select the text and copy it')));
    button('Close', () => this.show(false));
  }
}
