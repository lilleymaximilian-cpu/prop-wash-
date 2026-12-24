import { LATE } from './drawOrder';
import { setBankSky } from './structures/bankSkin';
import {
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Scene,
} from 'three';
import { config } from '../config';
import { graphicsPreset, settings } from '../settings';

/** Sky dome radius (m): inside the nearest the camera's far plane ever comes (night fog + a margin). */
export const SKY_RADIUS = 450;
/** A layer only the sun's shadow camera draws: for shadow-casting copies of things drawn on screen some other way (see trees.ts). */
export const SHADOW_LAYER = 1;

const DEG = Math.PI / 180;

/**
 * Gradient sky dome with a sun disc, the sun's directional light (with
 * shadows), and soft sky/ground fill light.
 *
 * At night (setNight) the same pieces become a dark blue sky with stars and a
 * moon: the directional light turns into dim, cold moonlight from the other
 * side of the sky, the fill light drops right down and the fog goes dark.
 *
 * The shadow camera covers only `shadowRange` metres around the drone and
 * moves with it, snapped to whole shadow-map texels so shadows don't shimmer.
 */
const tint = new Color();

/**
 * The day skies you can pick in Settings → Graphics → Sky (or one at random
 * each visit). Each sets the sky's colours and cloud, the sun's height,
 * colour and strength, the fill light and the haze.
 */
export const SKY_MOODS = [
  { id: 'clear', label: 'Clear summer', zen: 0x2a5cc6, hor: 0xb8d0ea, sunCol: 0xfff5e0, cover: 0.08, cirrus: 0.6, dark: 0, puff: 0.6, haze: 0.5, el: 50, sun: 2.4, fill: 1.1, fillCol: 0xcfe3ff, fog: 0xb8d0ea, fogMul: 1 },
  { id: 'cumulus', label: 'Fair-weather clouds', zen: 0x346bcc, hor: 0xbfd6ed, sunCol: 0xfff2dc, cover: 0.55, cirrus: 0.2, dark: 0, puff: 1, haze: 0.4, el: 45, sun: 2.2, fill: 1.15, fillCol: 0xd3e4f8, fog: 0xbfd6ed, fogMul: 1 },
  { id: 'overcast', label: 'Grey overcast', zen: 0x8c949e, hor: 0xb8bcc2, sunCol: 0xe6e6e6, cover: 0.9, cirrus: 0, dark: 0.45, puff: 0.5, haze: 0.8, el: 40, sun: 0.9, fill: 1.35, fillCol: 0xd4d8dc, fog: 0xb3b8bd, fogMul: 0.85 },
  { id: 'golden', label: 'Golden hour', zen: 0x3d5c9e, hor: 0xfabd7a, sunCol: 0xffb261, cover: 0.35, cirrus: 0.5, dark: 0.1, puff: 0.9, haze: 0.7, el: 9, sun: 2.0, fill: 0.85, fillCol: 0xf2c9a0, fog: 0xe6b88c, fogMul: 0.95 },
  { id: 'storm', label: 'Storm brewing', zen: 0x4d5461, hor: 0x8c9499, sunCol: 0xf2ebd9, cover: 0.72, cirrus: 0, dark: 1, puff: 1.2, haze: 0.6, el: 30, sun: 0.7, fill: 1.0, fillCol: 0xaab2ba, fog: 0x80878f, fogMul: 0.75 },
  { id: 'hazy', label: 'Hazy, high cloud', zen: 0x618cc9, hor: 0xdbe0e0, sunCol: 0xfff2d9, cover: 0.12, cirrus: 1, dark: 0, puff: 0.6, haze: 1, el: 35, sun: 1.9, fill: 1.2, fillCol: 0xdde6ee, fog: 0xd6dbdb, fogMul: 0.85 },
] as const;
export type SkyMood = (typeof SKY_MOODS)[number];


export class Sky {
  readonly dome: Mesh;
  private readonly sun: DirectionalLight;
  private readonly sunDir: Vector3;
  private readonly moonDir: Vector3;
  private readonly fill: HemisphereLight;
  /** The fill light as the sky has it, and how far it's been swapped for lamplight. */
  private readonly open = { color: new Color(), ground: new Color(), intensity: 1 };
  private lamplit = 0;
  private readonly uniforms: Record<string, { value: unknown }>;
  private texel = 1;

  constructor(private readonly scene: Scene) {
    const g = config.graphics;
    const el = g.sunElevationDeg * DEG;
    const az = g.sunBearingDeg * DEG;
    this.sunDir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const mel = g.night.moonElevationDeg * DEG;
    const maz = g.night.moonBearingDeg * DEG;
    this.moonDir = new Vector3(Math.sin(maz) * Math.cos(mel), Math.sin(mel), -Math.cos(maz) * Math.cos(mel));
    this.uniforms = {
      sunCol: { value: new Color(0xfff2dc) },
      cirrus: { value: 0 },
      dark: { value: 0 },
      puff: { value: 1 },
      haze: { value: 0.5 },
      horizon: { value: new Color(g.horizonColor) },
      zenith: { value: new Color(g.zenithColor) },
      sunDir: { value: this.sunDir.clone() },
      night: { value: 0 },
      cover: { value: 0 },
      warm: { value: 0 },
      time: { value: 0 },
    };
    this.randomMood = SKY_MOODS[Math.floor(Math.random() * SKY_MOODS.length)]!;

    this.dome = new Mesh(
      // Small enough to sit inside the camera's far plane, which now stops just past
      // the fog (the sky is drawn first and behind everything, so its size doesn't show).
      new SphereGeometry(SKY_RADIUS, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: this.uniforms,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            // Right at the back, so it can be drawn last and skip every pixel something else covers.
            gl_Position.z = gl_Position.w * 0.999999;
          }`,
        fragmentShader: `
          uniform vec3 horizon;
          uniform vec3 zenith;
          uniform vec3 sunDir;
          uniform vec3 sunCol;
          uniform float night;
          uniform float cover;
          uniform float cirrus;
          uniform float dark;
          uniform float puff;
          uniform float haze;
          uniform float time;
          varying vec3 vDir;
          float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n2(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
          }
          // Layered noise. The shorter versions stop at bigger lumps (and add the average of what they leave out).
          float fbm6(vec2 p) {
            float v = 0.0, a = 0.5;
            for (int i = 0; i < 6; i++) { v += a * n2(p); p = p * 2.02 + vec2(13.1, 7.7); a *= 0.5; }
            return v;
          }
          float fbm4(vec2 p) {
            float v = 0.0234, a = 0.5;
            for (int i = 0; i < 4; i++) { v += a * n2(p); p = p * 2.02 + vec2(13.1, 7.7); a *= 0.5; }
            return v;
          }
          // Cloud cover at a point: noise bent by more noise, so clouds come out in puffy heaps.
          float thick(float n) { return smoothstep(1.0 - cover - 0.02, 1.0 - cover + 0.28, n); }
          void main() {
            vec3 d = normalize(vDir);
            float up = max(d.y, 0.0);
            float s = max(dot(d, sunDir), 0.0);
            float day = 1.0 - night;
            // Deep blue overhead, a pale milky haze at the horizon, brighter towards the sun.
            vec3 col = mix(horizon, zenith, pow(up, 0.45));
            col += sunCol * (pow(s, 6.0) * 0.25 + pow(s, 48.0) * 0.35) * (1.0 - 0.6 * up) * day;
            col = mix(col, horizon, haze * pow(1.0 - up, 6.0));
            if (d.y > 0.0) {
              vec2 uv = d.xz / (d.y + 0.08) * 1.3 + vec2(time * 0.003, time * 0.001);
              // High, wispy cirrus streaks.
              if (cirrus > 0.0) {
                float ci = fbm4(vec2(uv.x * 0.6, uv.y * 3.5) * 0.8 + 3.0);
                float cia = smoothstep(0.55, 0.85, ci) * cirrus * smoothstep(0.0, 0.25, d.y);
                col = mix(col, mix(vec3(1.0), sunCol, 0.25) * mix(1.0, 0.15, night), cia * 0.55);
              }
              // Heaped cloud: lit on the sun side, grey underneath, silver at thin edges near the sun.
              vec2 bent = uv + vec2(fbm4(uv * 0.7), fbm4(uv * 0.7 + 5.2)) * puff * 1.6;
              float a = thick(fbm6(bent));
              // (Clear sky between the clouds needs none of the shading.)
              if (a > 0.002) {
              float toward = thick(fbm6(bent + sunDir.xz * 0.07));
              float lightAmt = clamp(1.0 - (toward - a) * 1.6 - toward * 0.3 * (1.0 - dark), 0.0, 1.0);
              float lumps = fbm4(uv * 2.3 + 7.0);
              vec3 base = mix(vec3(0.42, 0.45, 0.52), vec3(0.2, 0.21, 0.25), dark);
              vec3 top = mix(vec3(1.0, 0.99, 0.97), vec3(0.62, 0.64, 0.68), dark) * mix(vec3(1.0), sunCol, 0.35);
              vec3 cl = mix(base, top, lightAmt * 0.6 + 0.4 * smoothstep(0.3, 0.75, lumps) * (1.0 - dark * 0.5));
              cl *= mix(1.0, 0.75 + 0.4 * lumps, dark);
              cl += sunCol * pow(s, 10.0) * (1.0 - a) * 1.4 * day;
              cl = mix(cl, vec3(0.09, 0.1, 0.14), night);
              float fade = smoothstep(0.0, 0.12, d.y);
              cl = mix(horizon, cl, 0.55 + 0.45 * fade);
              col = mix(col, cl, a * fade * (night > 0.5 ? 0.85 : 0.97));
              }
            } else {
              col = horizon;
            }
            if (night < 0.5) {
              col += sunCol * smoothstep(0.9993, 0.9997, s) * 4.0 * (1.0 - dark * 0.9) * (1.0 - cover * 0.6);
            } else {
              // A crisp moon disc with a faint halo, and stars that thin out towards the horizon.
              col += vec3(0.85, 0.9, 1.0) * (smoothstep(0.99955, 0.9997, s) * 1.6 + pow(s, 40.0) * 0.12);
              vec3 cell = floor(d * 420.0);
              float star = step(0.9965, hash(cell)) * smoothstep(0.02, 0.3, d.y);
              col += vec3(0.8, 0.85, 1.0) * star * (0.4 + 0.6 * hash(cell + 7.0));
            }
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    // After everything solid: the clouds are the dearest pixels in the game, so only the ones you see are worked out.
    this.dome.renderOrder = LATE.sky;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.fill = new HemisphereLight(0xcfe3ff, 0x5a6b44, 1.1);
    scene.add(this.fill);

    this.sun = new DirectionalLight(0xfff1d6, 2.2);
    const r = g.shadowRange;
    const cam = this.sun.shadow.camera;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = 1;
    cam.far = 600;
    cam.layers.enable(SHADOW_LAYER);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    const preset = graphicsPreset();
    this.setShadows(preset.shadows, preset.shadowMapSize);
    scene.add(this.sun, this.sun.target);
  }

  private night = false;
  private readonly randomMood: SkyMood;

  /** The day sky picked in Settings (or this visit's random one). */
  mood(): SkyMood {
    return SKY_MOODS.find((m) => m.id === settings.graphics.sky) ?? this.randomMood;
  }
  private infected = false;

  /** Zombie mode: a darker sky, fog and light, all tinted a sickly green. */
  setInfected(on: boolean): void {
    if (on === this.infected) return;
    this.infected = on;
    this.setNight(this.night);
  }

  /** Switch between the day sky and the night sky (see the class comment). */
  setNight(on: boolean): void {
    this.night = on;
    const g = config.graphics;
    const n = g.night;
    const u = this.uniforms;
    const m = this.mood();
    // The sun's height comes from the sky picked; its compass bearing stays the same.
    const el = m.el * DEG;
    const az = g.sunBearingDeg * DEG;
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    (u.horizon!.value as Color).set(on ? n.horizonColor : m.hor);
    (u.zenith!.value as Color).set(on ? n.zenithColor : m.zen);
    (u.sunCol!.value as Color).set(m.sunCol);
    (u.sunDir!.value as Vector3).copy(on ? this.moonDir : this.sunDir);
    u.night!.value = on ? 1 : 0;
    u.cover!.value = on ? Math.min(m.cover, 0.5) : m.cover;
    u.cirrus!.value = m.cirrus;
    u.dark!.value = m.dark;
    u.puff!.value = m.puff;
    u.haze!.value = on ? 0.3 : m.haze;
    this.fill.color.set(on ? n.skyFill : m.fillCol);
    this.fill.groundColor.set(on ? n.groundFill : 0x5a6b44);
    this.fill.intensity = on ? n.fillIntensity : m.fill;
    this.sun.color.set(on ? n.moonColor : m.sunCol);
    this.sun.intensity = on ? n.moonIntensity : m.sun;
    const fog = this.scene.fog;
    if (fog instanceof Fog) {
      fog.color.set(on ? n.fogColor : m.fog);
      fog.far = (on ? n.fogFar : g.fogFar * m.fogMul) * settings.graphics.view;
    }
    if (this.infected) {
      // Pulled toward dark greens (by day: an overcast, poisoned sky).
      const z = g.zombieSky;
      (u.horizon!.value as Color).lerp(tint.set(z.horizon), on ? 0.6 : 0.9);
      (u.zenith!.value as Color).lerp(tint.set(z.zenith), on ? 0.6 : 0.9);
      this.sun.color.lerp(tint.set(z.light), 0.55);
      this.sun.intensity *= on ? 1 : 0.5;
      this.fill.color.lerp(tint.set(z.light), 0.5);
      this.fill.intensity *= on ? 0.8 : 0.6;
      if (fog instanceof Fog) {
        fog.color.lerp(tint.set(z.fog), on ? 0.6 : 0.9);
        fog.far *= 0.8;
      }
    }
    setBankSky(this.fill.color, this.fill.intensity, this.sun.color, this.sun.intensity, on);
    this.open.color.copy(this.fill.color);
    this.open.ground.copy(this.fill.groundColor);
    this.open.intensity = this.fill.intensity;
    this.lamplit = 0;
  }

  /**
   * You're somewhere with the lights on after dark (0..1: how bright), so
   * people in there aren't shadows of themselves. The bank's own surfaces
   * don't go by this light; this is for whoever's standing about in it.
   */
  indoors(level: number, dt: number): void {
    const want = this.night ? level : 0;
    if (want === this.lamplit) return;
    const step = dt * 3;
    this.lamplit = Math.abs(want - this.lamplit) <= step ? want : this.lamplit + Math.sign(want - this.lamplit) * step;
    const k = this.lamplit;
    this.fill.color.copy(this.open.color).lerp(tint.set(0xfff0dc), Math.min(1, k * 1.5));
    this.fill.groundColor.copy(this.open.ground).lerp(tint.set(0x8d8072), Math.min(1, k * 1.5));
    this.fill.intensity = Math.max(this.open.intensity, this.open.intensity + (1.35 - this.open.intensity) * k);
  }

  /** Turn sun shadows on or off and set their resolution (Graphics quality). */
  setShadows(on: boolean, mapSize: number): void {
    this.sun.castShadow = on;
    if (this.sun.shadow.mapSize.x !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      // The old shadow texture is the wrong size: drop it and let three.js make a new one.
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.texel = (2 * config.graphics.shadowRange) / mapSize;
  }

  /**
   * For a picture of the whole map from above (the mini map): the sun's
   * shadows spread over `half` m either way of the middle, the dome out of
   * the way. Returns what puts it all back.
   */
  wholeMap(half: number): () => void {
    const cam = this.sun.shadow.camera;
    const was = [cam.left, cam.right, cam.top, cam.bottom, cam.far];
    const bias = [this.sun.shadow.bias, this.sun.shadow.normalBias];
    // Shadow texels the size of a car here: pushed off the surfaces further, or the ground comes out striped.
    this.sun.shadow.bias = -0.002;
    this.sun.shadow.normalBias = 1.2;
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.far = 2400;
    cam.updateProjectionMatrix();
    this.sun.target.position.set(0, 0, 0);
    this.sun.position.copy(this.uniforms.sunDir!.value as Vector3).multiplyScalar(1200);
    this.sun.target.updateMatrixWorld();
    this.dome.visible = false;
    return () => {
      [cam.left, cam.right, cam.top, cam.bottom, cam.far] = was as [number, number, number, number, number];
      [this.sun.shadow.bias, this.sun.shadow.normalBias] = bias as [number, number];
      cam.updateProjectionMatrix();
      this.dome.visible = true;
    };
  }

  /** Keep the dome around the camera and the shadow area around the drone. */
  update(cameraPos: Vector3, focus: Vector3): void {
    this.uniforms.time!.value = performance.now() / 1000;
    this.dome.position.copy(cameraPos);
    // The camera stops drawing just past the fog (main.ts): keep the dome inside that, or a short
    // view distance at night clips a black hole in the sky straight ahead.
    const fog = this.scene.fog;
    if (fog instanceof Fog) this.dome.scale.setScalar(Math.min(1, (fog.far + 40) / SKY_RADIUS));
    // Snap the focus to the shadow texel grid along the ground to avoid shimmering edges.
    const fx = Math.round(focus.x / this.texel) * this.texel;
    const fz = Math.round(focus.z / this.texel) * this.texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx, focus.y, fz).addScaledVector(this.uniforms.sunDir!.value as Vector3, 300);
  }
}
