import {
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';

/**
 * Bloom: bright lights spill a soft glow over what's round them, at night, in
 * zombie mode and in the race (never by day, when nothing here runs at all).
 *
 * The picture is drawn exactly as it would be on the screen, only into a
 * texture. Its bright parts are taken out at a quarter of the size, spread out
 * down a chain of ever smaller pictures, and laid back over it as it's copied
 * to the screen.
 *
 * It mustn't cost any frame rate, so it has to prove that on the computer it's
 * running on (judge()): behind the loading screen, the same view is drawn over
 * and over with and without it, and timed until the graphics chip has
 * finished. It's used only if it's no slower. To pay its way it may draw the
 * picture with slightly fewer pixels and sharpen it (SIZES); if even that
 * doesn't do it, there's no bloom.
 */
export type BloomPlace = 'town' | 'zombies' | 'race';

/** How strong the glow is, and how bright (0…1) something has to be to give one. */
const LOOKS: Record<BloomPlace, { strength: number; from: number }> = {
  town: { strength: 0.3, from: 0.58 },
  zombies: { strength: 0.46, from: 0.42 },
  race: { strength: 0.34, from: 0.58 },
};
/** Sizes of picture to try, as a share across: the largest that's no slower than no bloom is used. */
const SIZES = [1, 0.96, 0.92, 0.88];
/** Timed pictures of each. */
const ROUNDS = 9;
/** Smaller and smaller pictures the glow is spread through: the first is a quarter of the size across. */
const STEPS = 4;
/** A computer that needs longer than this for one picture (ms) has nothing to spare; and the timing stops after this long all told, with at least so many rounds to go on. */
const TOO_SLOW = 90;
const PATIENCE = 3500;
const LEAST = 5;
const FADE_SEC = 0.7;
/** Where what was found is kept, so it's only done once: change the number when the bloom's cost changes. */
const STORE = 'shifter-bloom-1';

const VERTEX = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LINEAR = 'vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }\n';

function pass(fragment: string, uniforms: Record<string, unknown>, defines: Record<string, string> = {}): ShaderMaterial {
  return new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    vertexShader: VERTEX,
    fragmentShader: `varying vec2 vUv;\n${fragment}`,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
    defines,
  });
}

/** What was found for one place: the size of picture to use (0 = no bloom), and the times it's based on (ms). */
interface Verdict {
  size: number;
  without: number;
  times: number[];
}

export class Bloom {
  /** Switched off in the menu, or by the performance test. */
  on = true;
  skip = false;
  private renderer: WebGLRenderer | null = null;
  private readonly verdicts = new Map<string, Verdict>();
  private target: WebGLRenderTarget | null = null;
  private down: WebGLRenderTarget[] = [];
  private up: WebGLRenderTarget[] = [];
  private readonly screen = new Vector2();
  private readonly scene = new Scene();
  private readonly empty = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh;
  /** Drawing into the texture, and not to finish it (smoothing its edges) until everything's in it. */
  private holding = false;
  private glow = 0;
  private last = 0;

  /** The bright parts, at a quarter of the size: four readings of four, the brightest speckles held down. */
  private readonly pick = pass(
    `uniform sampler2D image; uniform vec2 texel; uniform float from;
    ${LINEAR}
    vec3 bright(vec2 o) {
      vec3 c = linear(texture2D(image, vUv + o * texel).rgb);
      return c * smoothstep(from * 0.75, from * 1.25, max(c.r, max(c.g, c.b)));
    }
    void main() { gl_FragColor = vec4((bright(vec2(-1.0)) + bright(vec2(1.0)) + bright(vec2(-1.0, 1.0)) + bright(vec2(1.0, -1.0))) * 0.25, 1.0); }`,
    { image: null, texel: new Vector2(), from: 0.6 },
  );
  private readonly shrink = pass(
    `uniform sampler2D image; uniform vec2 texel;
    void main() {
      vec3 s = texture2D(image, vUv).rgb * 4.0;
      s += texture2D(image, vUv + texel).rgb + texture2D(image, vUv - texel).rgb;
      s += texture2D(image, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(image, vUv + vec2(-texel.x, texel.y)).rgb;
      gl_FragColor = vec4(s * 0.125, 1.0);
    }`,
    { image: null, texel: new Vector2() },
  );
  private readonly grow = pass(
    `uniform sampler2D image; uniform sampler2D over; uniform vec2 texel;
    void main() {
      vec3 s = texture2D(image, vUv + vec2(-texel.x, 0.0) * 2.0).rgb + texture2D(image, vUv + vec2(texel.x, 0.0) * 2.0).rgb;
      s += texture2D(image, vUv + vec2(0.0, texel.y) * 2.0).rgb + texture2D(image, vUv - vec2(0.0, texel.y) * 2.0).rgb;
      s += 2.0 * (texture2D(image, vUv + texel).rgb + texture2D(image, vUv - texel).rgb);
      s += 2.0 * (texture2D(image, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(image, vUv + vec2(-texel.x, texel.y)).rgb);
      gl_FragColor = vec4(texture2D(over, vUv).rgb + s / 12.0, 1.0);
    }`,
    { image: null, over: null, texel: new Vector2() },
  );
  /** To the screen, the glow laid over: the brighter what's there already, the less it adds, so nothing goes flat white. */
  private readonly plain = this.finish(false);
  private readonly sharp = this.finish(true);

  constructor() {
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.pick);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  private finish(sharpen: boolean): ShaderMaterial {
    return pass(
      `uniform sampler2D image; uniform sampler2D glow; uniform vec2 texel; uniform float strength;
      ${LINEAR}
      void main() {
        vec3 c = texture2D(image, vUv).rgb;
        #ifdef SHARPEN
          vec3 n = texture2D(image, vUv + vec2(0.0, texel.y)).rgb;
          vec3 s = texture2D(image, vUv - vec2(0.0, texel.y)).rgb;
          vec3 e = texture2D(image, vUv + vec2(texel.x, 0.0)).rgb;
          vec3 w = texture2D(image, vUv - vec2(texel.x, 0.0)).rgb;
          // Never past what's either side, so edges don't grow a rim.
          c = clamp(c + (c - (n + s + e + w) * 0.25) * 0.6, min(c, min(min(n, s), min(e, w))), max(c, max(max(n, s), max(e, w))));
        #endif
        vec3 g = min(texture2D(glow, vUv).rgb * strength, 1.0);
        // A pinch of grain, or a wide faint glow shows as rings.
        float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
        c = linear(c);
        c += g * (1.0 - c);
        c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        gl_FragColor = vec4(c + grain * step(0.0005, max(g.r, max(g.g, g.b))), 1.0);
      }`,
      { image: null, glow: null, texel: new Vector2(), strength: 0 },
      sharpen ? { SHARPEN: '' } : {},
    );
  }

  /** Call once, before anything else. */
  use(renderer: WebGLRenderer): void {
    this.renderer = renderer;
    // three.js finishes a texture's edges after everything drawn into it. The
    // gun goes over the world, so that would be done twice, and on a Mac the
    // half-done picture put away and fetched again between the two. While
    // `holding`, it's told there's nothing to finish. (Only once the shadows
    // are drawn, after which it goes back to the texture.)
    const shadows = renderer.shadowMap.render;
    renderer.shadowMap.render = (lights, world, camera) => {
      if (this.target) this.target.samples = 4;
      shadows.call(renderer.shadowMap, lights, world, camera);
      if (this.holding && this.target) this.target.samples = 0;
    };
  }

  /** How large the picture is for `place`, as a share of the screen across: 0 if it does without. */
  size(place: BloomPlace): number {
    return this.on && !this.skip ? (this.verdicts.get(place === 'race' ? 'race' : 'town')?.size ?? 0) : 0;
  }

  /** What was found, for the performance test's table. */
  about(place: BloomPlace): string {
    const v = this.verdicts.get(place === 'race' ? 'race' : 'town');
    if (!this.on) return 'bloom off';
    if (!v) return 'bloom not tried';
    if (!v.without) return 'no bloom, this computer has no time to spare';
    const took = `${v.without.toFixed(1)} ms without, ${v.times.map((t, i) => `${t.toFixed(1)} at ${Math.round(SIZES[i]! * 100)}%`).join(', ')}`;
    return `${v.size ? `bloom at ${Math.round(v.size * 100)}% size` : 'no bloom, it would cost frames'} (${took})`;
  }

  /** Draw a picture for `place`: `paint` draws it all, as it would to the screen. `place` null: nothing glows here. */
  draw(place: BloomPlace | null, paint: () => void): void {
    const size = place ? this.size(place) : 0;
    const now = performance.now();
    if (!place || !size) {
      this.glow = 0;
      this.last = now;
      paint();
      return;
    }
    // Comes up softly rather than snapping on.
    this.glow = now - this.last > 500 ? Math.min(this.glow, 0.05) + 0.02 : Math.min(1, this.glow + (now - this.last) / 1000 / FADE_SEC);
    this.last = now;
    this.through(size, LOOKS[place].strength * this.glow, LOOKS[place].from, paint);
  }

  private through(size: number, strength: number, from: number, paint: () => void): void {
    const r = this.renderer!;
    r.getDrawingBufferSize(this.screen);
    const w = Math.round(this.screen.x * size);
    const h = Math.round(this.screen.y * size);
    this.fit(w, h);
    const target = this.target!;
    target.samples = 4;
    r.setRenderTarget(target);
    this.holding = true;
    paint();
    this.holding = false;
    // Drawing nothing at all finishes it.
    target.samples = 4;
    const auto = r.autoClear;
    r.autoClear = false;
    r.render(this.empty, this.camera);

    const { down, up } = this;
    const p = this.pick.uniforms;
    p.image!.value = target.texture;
    p.texel!.value.set(1 / w, 1 / h);
    p.from!.value = from;
    this.run(this.pick, down[0]!);
    for (let i = 1; i < STEPS; i++) this.run(this.from(this.shrink, down[i - 1]!), down[i]!);
    let spread = down[STEPS - 1]!;
    for (let i = STEPS - 2; i >= 0; i--) {
      this.grow.uniforms.over!.value = down[i]!.texture;
      this.run(this.from(this.grow, spread, 0.5), up[i]!);
      spread = up[i]!;
    }
    const last = size < 1 ? this.sharp : this.plain;
    const f = last.uniforms;
    f.image!.value = target.texture as Texture;
    f.glow!.value = spread.texture;
    f.texel!.value.set(1 / w, 1 / h);
    f.strength!.value = strength;
    this.run(last, null);
    r.autoClear = auto;
  }

  private from(m: ShaderMaterial, t: WebGLRenderTarget, step = 1): ShaderMaterial {
    m.uniforms.image!.value = t.texture;
    m.uniforms.texel!.value.set(step / t.width, step / t.height);
    return m;
  }

  private run(m: ShaderMaterial, to: WebGLRenderTarget | null): void {
    const r = this.renderer!;
    this.quad.material = m;
    r.setRenderTarget(to);
    // Every pixel's about to be drawn: saying so saves fetching the old picture.
    r.clear(true, to === null, false);
    r.render(this.scene, this.camera);
  }

  private fit(w: number, h: number): void {
    if (this.target?.width === w && this.target.height === h) return;
    this.release();
    // The same bytes the screen would get, so everything in it looks the same and needs no shaders of its own.
    const t = new WebGLRenderTarget(w, h, { samples: 4, colorSpace: SRGBColorSpace, resolveDepthBuffer: false, internalFormat: 'RGBA8' });
    (t as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.target = t;
    for (let i = 0; i < STEPS; i++) {
      const make = () => new WebGLRenderTarget(Math.max(2, Math.round(w / 4 / 2 ** i)), Math.max(2, Math.round(h / 4 / 2 ** i)), { type: HalfFloatType, depthBuffer: false });
      this.down.push(make());
      if (i < STEPS - 1) this.up.push(make());
    }
  }

  private release(): void {
    if (this.target) this.target.samples = 4;
    for (const t of [this.target, ...this.down, ...this.up]) t?.dispose();
    this.target = null;
    this.down = [];
    this.up = [];
  }

  /**
   * See what the bloom costs here, drawing the view `paint` draws, unless
   * that's known already for a screen like this at quality `quality`. Takes a
   * second or two: call it behind a loading screen.
   */
  async judge(kind: 'town' | 'race', quality: string, paint: () => void, breathe: () => Promise<unknown>): Promise<void> {
    const r = this.renderer!;
    r.getDrawingBufferSize(this.screen);
    const key = `${kind} ${quality} ${this.screen.x}x${this.screen.y}`;
    const known = this.recall();
    if (known[key]) {
      this.verdicts.set(kind, known[key]);
      // Its shaders and textures made now, not at nightfall.
      if (known[key].size) this.through(known[key].size, 0.2, 0.6, paint);
      return;
    }
    const gl = r.getContext();
    const pixel = new Uint8Array(4);
    const time = (size: number): number => {
      const t = performance.now();
      if (size) this.through(size, 0.2, 0.6, paint);
      else paint();
      // Asking for a pixel waits until the graphics chip has really finished.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - t;
    };
    const tries = [0, ...SIZES];
    const times = tries.map((): number[] => []);
    const began = performance.now();
    time(0);
    const slow = time(0) > TOO_SLOW;
    for (let i = 0; i < ROUNDS && !slow; i++) {
      if (i > LEAST && performance.now() - began > PATIENCE) break;
      // One of each a round, a different one first each time, so nothing that drifts favours any of them.
      for (let k = 0; k < tries.length; k++) {
        const at = (k + i) % tries.length;
        // (A new size has textures to make: that first picture doesn't count.)
        time(tries[at]!);
        const took = time(tries[at]!);
        if (i > 0) times[at]!.push(took);
      }
      await breathe();
    }
    const mid = times.map((t) => t.sort((a, b) => a - b)[t.length >> 1] ?? 0);
    const good = slow ? -1 : SIZES.findIndex((_, i) => mid[i + 1]! <= mid[0]!);
    const verdict: Verdict = { size: good < 0 ? 0 : SIZES[good]!, without: mid[0]!, times: mid.slice(1) };
    this.verdicts.set(kind, verdict);
    if (verdict.size) this.through(verdict.size, 0.2, 0.6, paint);
    else this.release();
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...known, [key]: verdict }));
    } catch {
      // Private window: it's found out again next time.
    }
  }

  private recall(): Record<string, Verdict> {
    try {
      return (JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {}) as Record<string, Verdict>;
    } catch {
      return {};
    }
  }
}

/** The one there is. */
export const bloom = new Bloom();
