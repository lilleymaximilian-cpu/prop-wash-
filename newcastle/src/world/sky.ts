import { BackSide, BufferAttribute, BufferGeometry, Color, DirectionalLight, FogExp2, HemisphereLight, LineBasicMaterial, LineSegments, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type PerspectiveCamera, type WebGLRenderTarget, type WebGLRenderer } from 'three';
import { env } from './shading';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t, ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const C = (h: number) => new Color(h);

/** Sun, sky, haze, rain. The sun follows its real path for Newcastle (55° N) in mid-May. */
export class Sky {
  readonly sun = new DirectionalLight(0xffffff, 3);
  readonly fill = new HemisphereLight(0xffffff, 0x555555, 0.2);
  readonly dir = new Vector3(0, 1, 0);
  night = 0; hour = 11; wet = 0; private wetNow = 0;
  private readonly mat: ShaderMaterial;
  private readonly dome: Mesh; private readonly small = new Scene();
  private readonly pm: PMREMGenerator; private rt: WebGLRenderTarget | null = null; private last = '';
  private readonly rain: LineSegments; private readonly fog = new FogExp2(0xb8c4cc, 0.0006);

  constructor(private readonly scene: Scene, private readonly gl: WebGLRenderer, public shadow: number, drops = 5000) {
    this.mat = new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: C(0) }, mid: { value: C(0) }, low: { value: C(0) }, sun: { value: this.dir }, sunC: { value: C(0xffffff) }, cloud: { value: 0.4 }, cloudC: { value: C(0xffffff) }, dark: { value: C(0x888888) }, stars: { value: 0 }, t: env.uTime! },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }',
      fragmentShader: `varying vec3 d; uniform vec3 top, mid, low, sun, sunC, cloudC, dark; uniform float cloud, stars, t;
        float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fb(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
        void main(){ vec3 v = normalize(d); float y = max(v.y, 0.); vec3 c = mix(low, mid, smoothstep(0., .22, y)); c = mix(c, top, smoothstep(.12, .75, y));
          float s = max(dot(v, sun), 0.); c += sunC * (pow(s, 8.) * .10 + pow(s, 90.) * .28) + sunC * smoothstep(.99985, .99995, s) * 14. * (1. - cloud * .8);
          if (v.y > .015) { vec2 p = v.xz / (v.y + .12) * 1.25 + t * .0035; float f = fb(p * 1.3), g = fb(p * 1.3 + sun.xz * .25); float k = smoothstep(.82 - cloud * .62, 1.02 - cloud * .42, f + .22); float lit = clamp(.62 + (f - g) * 2.6, 0., 1.);
            vec3 cc = mix(dark, cloudC, lit) + sunC * pow(s, 14.) * .35; c = mix(c, cc, k * smoothstep(.015, .16, v.y) * .92); }
          if (stars > .01) { vec2 q = v.xz / (v.y + .35) * 160.; float r = h(floor(q)); c += stars * step(.9965, r) * smoothstep(.45, .0, length(fract(q) - .5)) * (.5 + .5 * h(floor(q) + 3.)); }
          gl_FragColor = vec4(c, 1.); 
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.dome = new Mesh(new SphereGeometry(100, 48, 24), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this.small.add(new Mesh(this.dome.geometry, this.mat));
    this.pm = new PMREMGenerator(gl);
    scene.fog = this.fog; scene.add(this.sun, this.sun.target, this.fill);
    this.sun.castShadow = shadow > 0; this.quality(shadow);
    const p = new Float32Array(drops * 6);
    for (let i = 0; i < drops; i++) { const x = (Math.random() - 0.5) * 40, z = (Math.random() - 0.5) * 40, y = Math.random() * 18; p.set([x, y, z, x, y + 0.55, z], i * 6); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3));
    const rm = new LineBasicMaterial({ color: 0xb9c6d2, transparent: true, opacity: 0.32, depthWrite: false });
    rm.onBeforeCompile = (s) => { s.uniforms.uTime = env.uTime!; s.uniforms.uC = this.rainAt; s.vertexShader = 'uniform float uTime; uniform vec3 uC;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.y = mod(position.y - uTime * 13., 18.) - 5.; transformed.xz = mod(position.xz - uC.xz, 40.) - 20.; transformed += uC;').replace('#include <project_vertex>', '#include <project_vertex>'); };
    this.rain = new LineSegments(g, rm); this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain);
  }
  private readonly rainAt = { value: new Vector3() };

  quality(shadow: number): void {
    this.shadow = shadow; this.sun.castShadow = shadow > 0;
    if (shadow > 0) { const c = this.sun.shadow; c.mapSize.set(shadow, shadow); c.map?.dispose(); c.map = null; const R = shadow >= 4096 ? 130 : 95; c.camera.left = c.camera.bottom = -R; c.camera.right = c.camera.top = R; c.camera.near = 1; c.camera.far = 620; c.bias = -0.0004; c.normalBias = 0.06; c.camera.updateProjectionMatrix(); }
  }

  /** hour 0..24, wet 0..1 */
  set(hour: number, wet: number): void { this.hour = ((hour % 24) + 24) % 24; this.wet = wet; }

  update(dt: number, cam: PerspectiveCamera, focus: Vector3): void {
    this.wetNow += (this.wet - this.wetNow) * Math.min(1, dt * 0.9 + (Math.abs(this.wet - this.wetNow) < 0.01 ? 1 : 0));
    const w = this.wetNow, ha = (this.hour - 13.1) / 24 * Math.PI * 2, dec = 0.33, lat = 0.9595;       // solar noon is about 13:06 BST
    const sy = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha), east = -Math.cos(dec) * Math.sin(ha), north = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(ha);
    this.dir.set(east, sy, -north).normalize();
    const day = ss(-0.10, 0.12, sy), gold = ss(-0.12, 0.02, sy) * (1 - ss(0.06, 0.34, sy)); this.night = 1 - ss(-0.07, 0.09, sy);
    env.uNight!.value = this.night; env.uWet!.value = w; env.uRain!.value = Math.max(0, w * 1.4 - 0.4);
    const u = this.mat.uniforms, mix = (a: number, b: number, t: number) => C(a).lerp(C(b), t);
    const top = mix(0x05070f, 0x2b62ad, day), mid = mix(0x0b1020, 0x7fa9d2, day), low = mix(0x1a1a22, 0xc3d4df, day);
    mid.lerp(C(0xd98a5a), gold * 0.55); low.lerp(C(0xf0a060), gold * 0.75);
    const grey = mix(0x101216, 0x8f989e, day); top.lerp(grey, w * 0.9); mid.lerp(grey, w * 0.9); low.lerp(mix(0x1a1a1d, 0xa9b0b3, day), w * 0.9);
    u.top!.value.copy(top); u.mid!.value.copy(mid); u.low!.value.copy(low);
    const sc = mix(0xff8a45, 0xfff1dc, ss(0.02, 0.35, sy)).multiplyScalar(ss(-0.05, 0.05, sy) * (1 - w * 0.93)); u.sunC!.value.copy(sc);
    u.cloud!.value = lerp(0.42, 1, w); u.cloudC!.value.copy(mix(0x1c1e26, 0xffffff, day).lerp(C(0xffb27a), gold * 0.6).lerp(grey, w * 0.7)); u.dark!.value.copy(mix(0x0c0d12, 0x8e99a5, day).lerp(C(0x7d5a5a), gold * 0.5).lerp(grey, w * 0.6)); u.stars!.value = this.night * (1 - w);
    this.sun.color.copy(mix(0xff9a55, 0xfff2e0, ss(0.02, 0.4, sy))); this.sun.intensity = lerp(3.5, 0.25, w) * ss(0.0, 0.14, sy);
    const moon = this.sun.intensity < 0.02; if (moon) { this.sun.color.set(0x8fa6d0); this.sun.intensity = 0.10 * (1 - w); }
    this.fill.intensity = lerp(0.05, 0.25, day); this.fill.color.copy(mid); this.fill.groundColor.set(0x6a655c);
    this.fog.color.copy(low).multiplyScalar(0.92); this.fog.density = lerp(lerp(0.00042, 0.0007, this.night), 0.0017, w);
    // Shadows: a square round the car, moved in whole texels so edges don't crawl.
    const d = moon ? new Vector3(0.4, 0.8, 0.3).normalize() : this.dir, R = this.shadow >= 4096 ? 130 : 95, tx = (R * 2) / Math.max(this.shadow, 512);
    const right = new Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(right), a = Math.round(focus.dot(right) / tx) * tx, b = Math.round(focus.dot(up) / tx) * tx, c = focus.dot(d);
    this.sun.target.position.copy(right.multiplyScalar(a)).add(up.multiplyScalar(b)).addScaledVector(d, c); this.sun.position.copy(this.sun.target.position).addScaledVector(d, 330); this.sun.target.updateMatrixWorld();
    this.dome.position.copy(cam.position); this.rain.visible = w > 0.45; this.rainAt.value.copy(cam.position);
    (this.rain.material as LineBasicMaterial).opacity = 0.1 + 0.3 * lerp(0.35, 1, day);
    // Reflections and ambient light come from the sky itself, redrawn when it changes.
    const k = `${(this.hour * 8) | 0}|${Math.round(w * 12)}`;
    if (k !== this.last) {
      this.last = k; const tm = this.gl.toneMapping; this.gl.toneMapping = 0; const old = this.rt; const r = this.pm.fromScene(this.small, 0, 1, 1000); this.gl.toneMapping = tm;
      this.rt = r; this.scene.environment = r.texture; old?.dispose(); 
    }
    this.scene.environmentIntensity = lerp(0.55, 0.95, day);
  }
}
