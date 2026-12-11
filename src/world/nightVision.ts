import {
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from 'three';

/**
 * Night-vision goggles, as a full-screen effect. With it on, the scene is
 * drawn into an off-screen picture first, then redrawn through a shader that
 * does what an image intensifier tube does:
 *   - throws away colour and amplifies the brightness a lot (with a soft
 *     roll-off, so bright areas saturate instead of clipping hard),
 *   - tints it phosphor green,
 *   - blooms bright lights into fuzzy halos,
 *   - adds moving grain (worse in the dark parts, like a real tube),
 *     faint scanlines and a dark ring round the edge.
 * The amplification is much lower in daylight, like an auto-gain tube.
 * The OSD is HTML on top, so it stays sharp.
 */
export class NightVision {
  on = false;
  private target: WebGLRenderTarget | null = null;
  private readonly size = new Vector2();
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;

  constructor() {
    this.material = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        image: { value: null },
        texel: { value: new Vector2() },
        aspect: { value: 1 },
        time: { value: 0 },
        gain: { value: 6 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D image;
        uniform vec2 texel;
        uniform float aspect;
        uniform float time;
        uniform float gain;
        varying vec2 vUv;
        float lum(vec2 uv) { return dot(texture2D(image, uv).rgb, vec3(0.299, 0.587, 0.114)); }
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float l = lum(vUv);
          // Bloom: bright spots in a ring of samples round this pixel spill into it.
          float glow = 0.0;
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.7854;
            vec2 o = vec2(cos(a), sin(a)) * texel * 6.0;
            glow += max(lum(vUv + o) - 0.5, 0.0) + max(lum(vUv + o * 2.5) - 0.5, 0.0) * 0.6;
          }
          float v = 1.0 - exp(-(l + glow * 0.12) * gain);
          float grain = hash(vUv * 917.0 + fract(time * 13.7)) - 0.5;
          v += grain * (0.09 - 0.05 * v);
          v *= 0.92 + 0.08 * sin(vUv.y / texel.y * 1.8);
          vec2 c = (vUv - 0.5) * vec2(aspect, 1.0);
          v *= smoothstep(0.95, 0.45, length(c));
          vec3 col = vec3(0.18, 1.0, 0.32) * v + vec3(0.0, 0.03, 0.01);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /** Draw `scene` from `camera` (then `over`, drawn on top), through the goggles if they're on. `night` sets the gain. */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, night: boolean, time: number, over?: () => void): void {
    if (!this.on) {
      renderer.render(scene, camera);
      over?.();
      return;
    }
    renderer.getDrawingBufferSize(this.size);
    if (!this.target || this.target.width !== this.size.x || this.target.height !== this.size.y) {
      this.target?.dispose();
      this.target = new WebGLRenderTarget(this.size.x, this.size.y, { type: HalfFloatType, samples: 4 });
    }
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    over?.();
    renderer.setRenderTarget(null);
    const u = this.material.uniforms;
    u.image!.value = this.target.texture;
    u.texel!.value.set(1 / this.size.x, 1 / this.size.y);
    u.aspect!.value = this.size.x / this.size.y;
    u.time!.value = time;
    u.gain!.value = night ? 9 : 1.8;
    renderer.render(this.scene, this.camera);
  }
}
