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

export class Sky {
  private readonly dome: Mesh;
  private readonly sun: DirectionalLight;
  private readonly sunDir: Vector3;
  private readonly moonDir: Vector3;
  private readonly fill: HemisphereLight;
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
      horizon: { value: new Color(g.horizonColor) },
      zenith: { value: new Color(g.zenithColor) },
      sunDir: { value: this.sunDir.clone() },
      night: { value: 0 },
      cover: { value: 0 },
      warm: { value: 0 },
      time: { value: 0 },
    };
    // A different sky each visit: clear, scattered fair-weather cloud, a big
    // cloudy sky, or a golden late-afternoon one.
    const moods = [
      [0.15, 0.0],
      [0.45, 0.05],
      [0.7, 0.0],
      [0.4, 0.75],
    ] as const;
    const m = moods[Math.floor(Math.random() * moods.length)]!;
    this.uniforms.cover!.value = m[0];
    this.uniforms.warm!.value = m[1];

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
          }`,
        fragmentShader: `
          uniform vec3 horizon;
          uniform vec3 zenith;
          uniform vec3 sunDir;
          uniform float night;
          uniform float cover;
          uniform float warm;
          uniform float time;
          varying vec3 vDir;
          float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n2(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
          }
          float fbm(vec2 p) {
            float v = 0.0, a = 0.5;
            for (int i = 0; i < 5; i++) { v += a * n2(p); p = p * 2.03 + 17.1; a *= 0.5; }
            return v;
          }
          void main() {
            vec3 d = normalize(vDir);
            float up = max(d.y, 0.0);
            vec3 col = mix(horizon, zenith, pow(up, 0.6));
            float s = max(dot(d, sunDir), 0.0);
            // Golden-hour mood: a warm glow low in the sky, strongest towards the sun.
            col = mix(col, col * vec3(1.25, 0.95, 0.75) + vec3(0.18, 0.07, 0.0) * pow(1.0 - up, 3.0) * (0.4 + s), warm * (1.0 - night));
            // Clouds, projected onto a flat layer overhead and drifting slowly.
            if (d.y > 0.0) {
              vec2 uv = d.xz / (d.y + 0.12) * 1.6 + vec2(time * 0.004, time * 0.0015);
              float c = fbm(uv);
              float amt = smoothstep(1.0 - cover - 0.05, 1.0 - cover + 0.35, c) * smoothstep(0.0, 0.18, d.y);
              float shade = fbm(uv + sunDir.xz * 0.08);
              vec3 lit = mix(vec3(1.0, 0.98, 0.95), vec3(1.0, 0.82, 0.62), warm);
              vec3 cloud = mix(lit, lit * 0.62, smoothstep(0.35, 0.8, shade)) + vec3(1.0, 0.9, 0.7) * pow(s, 8.0) * 0.35;
              cloud = mix(cloud, vec3(0.09, 0.1, 0.14), night);
              col = mix(col, cloud, amt * (night > 0.5 ? 0.85 : 0.92));
            }
            if (night < 0.5) {
              col += vec3(1.0, 0.92, 0.75) * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.18);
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
    this.dome.renderOrder = -1;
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
    (u.horizon!.value as Color).set(on ? n.horizonColor : g.horizonColor);
    (u.zenith!.value as Color).set(on ? n.zenithColor : g.zenithColor);
    (u.sunDir!.value as Vector3).copy(on ? this.moonDir : this.sunDir);
    u.night!.value = on ? 1 : 0;
    this.fill.color.set(on ? n.skyFill : 0xcfe3ff);
    this.fill.groundColor.set(on ? n.groundFill : 0x5a6b44);
    this.fill.intensity = on ? n.fillIntensity : 1.1;
    this.sun.color.set(on ? n.moonColor : 0xfff1d6);
    this.sun.intensity = on ? n.moonIntensity : 2.2;
    const fog = this.scene.fog;
    if (fog instanceof Fog) {
      fog.color.set(on ? n.fogColor : g.horizonColor);
      fog.far = (on ? n.fogFar : g.fogFar) * settings.graphics.view;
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
