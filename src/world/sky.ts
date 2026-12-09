import {
  BackSide,
  Color,
  DirectionalLight,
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
 * The shadow camera covers only `shadowRange` metres around the drone and
 * moves with it, snapped to whole shadow-map texels so shadows don't shimmer.
 */
export class Sky {
  private readonly dome: Mesh;
  private readonly sun: DirectionalLight;
  private readonly sunDir: Vector3;
  private texel = 1;

  constructor(scene: Scene) {
    const g = config.graphics;
    const el = g.sunElevationDeg * DEG;
    const az = g.sunBearingDeg * DEG;
    this.sunDir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));

    this.dome = new Mesh(
      new SphereGeometry(1200, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: {
          horizon: { value: new Color(g.horizonColor) },
          zenith: { value: new Color(g.zenithColor) },
          sunDir: { value: this.sunDir },
        },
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
          varying vec3 vDir;
          void main() {
            float up = max(vDir.y, 0.0);
            vec3 col = mix(horizon, zenith, pow(up, 0.6));
            float s = max(dot(normalize(vDir), sunDir), 0.0);
            col += vec3(1.0, 0.92, 0.75) * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.18);
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.dome.renderOrder = -1;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    scene.add(new HemisphereLight(0xcfe3ff, 0x5a6b44, 1.1));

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

  /** Keep the dome around the camera and the shadow area around the drone. */
  update(cameraPos: Vector3, focus: Vector3): void {
    this.dome.position.copy(cameraPos);
    // Snap the focus to the shadow texel grid along the ground to avoid shimmering edges.
    const fx = Math.round(focus.x / this.texel) * this.texel;
    const fz = Math.round(focus.z / this.texel) * this.texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx, focus.y, fz).addScaledVector(this.sunDir, 300);
  }
}
