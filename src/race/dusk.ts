import {
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type MeshLambertMaterialParameters,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  Vector3,
  type WebGLRenderer,
  Vector4,
} from 'three';
import { SHADOW_LAYER } from '../world/sky';

/** The sun, low in the west-north-west: you race down the start straight at it. */
export const SUN = new Vector3(-0.93, 0.2, -0.2).normalize();

/**
 * The evening the race is run in: one sky, and the haze everything far away
 * melts into, worked out the same way for both so nothing ever pops into view.
 */
const SKY = /* glsl */ `
uniform vec3 uSun;
vec3 duskSky(vec3 d) {
  float h = max(d.y, 0.0);
  float to = dot(normalize(d.xz + vec2(1e-5)), normalize(uSun.xz)) * 0.5 + 0.5;
  vec3 low = mix(vec3(0.150, 0.110, 0.235), vec3(0.98, 0.33, 0.12), pow(to, 3.2));
  low = mix(low, vec3(1.0, 0.62, 0.30), pow(to, 22.0) * 0.7);
  vec3 mid = mix(vec3(0.085, 0.072, 0.205), vec3(0.42, 0.13, 0.24), pow(to, 1.6));
  vec3 top = vec3(0.018, 0.026, 0.088);
  vec3 c = mix(low, mid, smoothstep(0.0, 0.20, h));
  return mix(c, top, smoothstep(0.12, 0.75, h));
}`;

/** Things every one of the race's surfaces is told once a frame. */
export const live = {
  uSun: { value: SUN },
  uTime: { value: 0 },
  /** The heartbeat, 0…1: the pulse the lights keep. */
  uBeat: { value: 0 },
  /** How wild the crowd is, 0…1. */
  uCheer: { value: 0 },
  /** How far you can see (m) before the haze has it. */
  uFar: { value: 620 },
  /** Headlights: where each car is (x, z) and which way they point, as long as they're bright. */
  uBeams: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] },
  /** Brake lights on the road, the same way: where the car is, which way it points times how bright. */
  uStops: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] },
};

const HAZE = /* glsl */ `
  vec3 ray = vWorldAt - cameraPosition;
  float dist = length(ray);
  float haze = 1.0 - exp(-pow(dist / uFar, 1.7));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, duskSky(normalize(vec3(ray.x, max(ray.y, 0.0) * 0.6, ray.z))), haze);
`;

export interface Extra {
  /** Vertex shader: declarations, and lines run once the point is worked out (world place in `vWorldAt`). */
  vertexTop?: string;
  vertex?: string;
  /** Before the vertex is put in the world: may change `transformed`. */
  begin?: string;
  /** Fragment shader: declarations, lines that may change `diffuseColor`, and lines that may change the lit colour (`gl_FragColor`). */
  top?: string;
  colour?: string;
  lit?: string;
  uniforms?: Record<string, { value: unknown }>;
}

/** Give a stock material the race's haze, and whatever else it needs. */
export function hazy<T extends Material>(m: T, key: string, x: Extra = {}): T {
  (m as Material & { fog?: boolean }).fog = false;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, live, x.uniforms);
    sh.vertexShader = `varying vec3 vWorldAt;\nuniform float uTime;\nuniform float uBeat;\nuniform float uCheer;\n${x.vertexTop ?? ''}\n${sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${x.begin ?? ''}`)
      .replace(
        '#include <fog_vertex>',
        `vec4 wAt = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  wAt = instanceMatrix * wAt;
#endif
  vWorldAt = (modelMatrix * wAt).xyz;
${x.vertex ?? ''}`,
      )}`;
    sh.fragmentShader = `varying vec3 vWorldAt;\nuniform float uTime;\nuniform float uBeat;\nuniform float uFar;\n${SKY}\n${x.top ?? ''}\n${sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${x.colour ?? ''}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${x.lit ?? ''}\n${HAZE}`)}`;
  };
  m.customProgramCacheKey = () => `race-${key}`;
  return m;
}

export const matt = (key: string, p: MeshLambertMaterialParameters, x: Extra = {}): MeshLambertMaterial => hazy(new MeshLambertMaterial(p), key, x);

/** The sky itself: the glow, a band of lit cloud, the first stars. */
function dome(clouds: Texture | null): Mesh {
  const m = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { ...live, clouds: { value: clouds } },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vDir; uniform sampler2D clouds; uniform float uTime; ${SKY}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = duskSky(d);
        float s = max(dot(d, uSun), 0.0);
        c += vec3(1.0, 0.45, 0.16) * (pow(s, 40.0) * 0.22 + pow(s, 420.0) * 0.6) + vec3(1.0, 0.86, 0.62) * smoothstep(0.99935, 0.9996, s);
        if (d.y > 0.015) {
          vec2 u = d.xz / (d.y + 0.16);
          float a = texture2D(clouds, u * vec2(0.055, 0.16) + uTime * 0.0004).g;
          float b = texture2D(clouds, u * vec2(0.17, 0.44) - uTime * 0.0006).g;
          float k = smoothstep(0.50, 0.78, a * 0.68 + b * 0.36) * smoothstep(0.015, 0.09, d.y) * (1.0 - smoothstep(0.3, 0.72, d.y));
          float under = smoothstep(0.62, 0.42, texture2D(clouds, u * vec2(0.055, 0.16) + vec2(0.012, 0.02)).g);
          vec3 lit = mix(vec3(0.16, 0.10, 0.20), vec3(1.0, 0.40, 0.24), pow(dot(normalize(d.xz), normalize(uSun.xz)) * 0.5 + 0.5, 1.8));
          c = mix(c, lit * (0.62 + 0.55 * under), k * 0.72);
          vec2 g = floor(d.xz / (d.y + 0.4) * 150.0);
          float star = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453);
          c += vec3(0.75, 0.82, 1.0) * step(0.9972, star) * smoothstep(0.22, 0.7, d.y) * 0.6 * (1.0 - k);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(100, 40, 24), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** The race's own world: its sky, sun and air. Nothing of the open world is in it. */
export class Dusk {
  readonly scene = new Scene();
  /** What shiny things reflect. */
  readonly reflections: Texture;
  private readonly sun = new DirectionalLight(0xffa468, 2.5);
  private readonly sky: Mesh;
  private readonly pmrem: { dispose(): void };

  constructor(renderer: WebGLRenderer, clouds: Texture, shadows: number) {
    this.scene.matrixWorldAutoUpdate = true;
    const hemi = new HemisphereLight(0x8f8fd6, 0x4a3a40, 2.1);
    this.sun.castShadow = shadows > 0;
    this.sun.shadow.mapSize.set(shadows || 512, shadows || 512);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -34;
    c.right = c.top = 34;
    c.layers.enable(SHADOW_LAYER);
    c.near = 1;
    c.far = 170;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.scene.fog = new Fog(0x4a2f48, 200, 1500);
    this.sky = dome(clouds);
    this.scene.add(this.sky, hemi, this.sun, this.sun.target);
    // Reflections: the same sky over dark ground, with a row of floodlights.
    const around = new Scene();
    const sky = dome(clouds);
    const ground = new Mesh(new SphereGeometry(60, 24, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), new MeshBasicMaterial({ color: 0x17151a, side: BackSide }));
    around.add(sky, ground);
    const lamp = new MeshBasicMaterial({ color: new Color(9, 9.6, 11) });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const l = new Mesh(new SphereGeometry(2.4, 8, 6), lamp);
      l.scale.set(2.2, 0.6, 1);
      l.position.set(Math.cos(a) * 42, 24, Math.sin(a) * 42);
      l.lookAt(0, 24, 0);
      around.add(l);
    }
    const make = new PMREMGenerator(renderer);
    const target = make.fromScene(around, 0.012, 0.5, 120);
    this.reflections = target.texture;
    make.dispose();
    this.pmrem = target;
    around.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      (o.geometry as { dispose(): void }).dispose();
      (o.material as Material).dispose();
    });
  }

  /** Clear air for the shot from above, or the usual haze. */
  clear(on: boolean): void {
    live.uFar.value = on ? 1700 : 620;
  }

  /** The sun's shadows are only worked out round here. */
  follow(x: number, y: number, z: number): void {
    // Moved in whole texels, so edges don't crawl.
    const q = 68 / this.sun.shadow.mapSize.x;
    const s = this.sun;
    s.target.position.set(Math.round(x / q) * q, Math.round(y), Math.round(z / q) * q);
    s.position.copy(s.target.position).addScaledVector(SUN, 90);
  }

  dispose(): void {
    this.sky.geometry.dispose();
    (this.sky.material as Material).dispose();
    this.sun.shadow.dispose();
    this.sun.dispose();
    this.pmrem.dispose();
  }
}
