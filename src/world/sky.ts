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
import { graphicsPreset } from '../settings';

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
    };

    this.dome = new Mesh(
      new SphereGeometry(1200, 32, 16),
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
          varying vec3 vDir;
          float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          void main() {
            vec3 d = normalize(vDir);
            float up = max(d.y, 0.0);
            vec3 col = mix(horizon, zenith, pow(up, 0.6));
            float s = max(dot(d, sunDir), 0.0);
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
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    const preset = graphicsPreset();
    this.setShadows(preset.shadows, preset.shadowMapSize);
    scene.add(this.sun, this.sun.target);
  }

  /** Switch between the day sky and the night sky (see the class comment). */
  setNight(on: boolean): void {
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
      fog.far = on ? n.fogFar : g.fogFar;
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
    this.dome.position.copy(cameraPos);
    // Snap the focus to the shadow texel grid along the ground to avoid shimmering edges.
    const fx = Math.round(focus.x / this.texel) * this.texel;
    const fz = Math.round(focus.z / this.texel) * this.texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx, focus.y, fz).addScaledVector(this.uniforms.sunDir!.value as Vector3, 300);
  }
}
