import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Quaternion, ShaderMaterial, Vector3, type Scene } from 'three';
import { footHeight } from '../world/roads';

const DOWN = new Vector3(0, -1, 0);
const along = new Vector3();
const q = new Quaternion();
const RINGS = 5;
const ROUND = 22;
/** Half-angle of the beam, as a slope. */
const WIDTH = 0.095;

/**
 * A helicopter's searchlight, for after dark: a soft shaft that fades out
 * towards its edges and the further it goes, and a pool of light that lies
 * along the ground (and up the kerbs) where it lands.
 */
export class SearchLight {
  private readonly group = new Group();
  private readonly beam: Mesh<CylinderGeometry, ShaderMaterial>;
  private readonly pool: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly spot = new Vector3();
  private power = 0;

  constructor(scene: Scene) {
    const cone = new CylinderGeometry(0.06, 1, 1, 40, 1, true).translate(0, -0.5, 0);
    this.beam = new Mesh(
      cone,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { power: { value: 0 } },
        vertexShader: `varying vec3 vN; varying vec3 vV; varying float vT;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * vec3(normal.x, 0.0, normal.z));
  vV = normalize(-p.xyz);
  vT = -position.y;
  gl_Position = projectionMatrix * p;
}`,
        fragmentShader: `uniform float power; varying vec3 vN; varying vec3 vV; varying float vT;
void main() {
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.6);
  float far = 1.0 - vT;
  float a = power * edge * (0.08 + 0.36 * far * far) * smoothstep(0.0, 0.03, vT) * smoothstep(0.0, 0.12, far);
  gl_FragColor = vec4(vec3(0.86, 0.93, 1.0) * a, 1.0);
}`,
      }),
    );
    const geo = new BufferGeometry();
    const n = 1 + RINGS * ROUND;
    const uv = new Float32Array(n * 2).fill(0.5);
    const index: number[] = [];
    for (let r = 1; r <= RINGS; r++) {
      for (let k = 0; k < ROUND; k++) {
        const i = 1 + (r - 1) * ROUND + k;
        const a = (k / ROUND) * Math.PI * 2;
        uv[i * 2] = 0.5 + (Math.sin(a) * 0.5 * r) / RINGS;
        uv[i * 2 + 1] = 0.5 + (Math.cos(a) * 0.5 * r) / RINGS;
        const next = 1 + (r - 1) * ROUND + ((k + 1) % ROUND);
        if (r === 1) index.push(0, i, next);
        else index.push(i - ROUND, i, next, i - ROUND, next, next - ROUND);
      }
    }
    geo.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('uv', new BufferAttribute(uv, 2));
    geo.setIndex(index);
    this.pool = new Mesh(geo, new MeshBasicMaterial({ map: glow(), transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.beam.frustumCulled = this.pool.frustumCulled = false;
    this.beam.renderOrder = this.pool.renderOrder = 8;
    this.group.userData.tracked = true;
    this.group.add(this.beam, this.pool);
    this.group.visible = false;
    scene.add(this.group);
  }

  /** Every frame: shine from `lamp` at `at` (null: off). It swings after whatever it's following rather than being stuck to it. */
  shine(dt: number, lamp: Vector3, at: Vector3 | null): void {
    this.power += ((at ? 1 : 0) - this.power) * Math.min(1, dt * 4);
    if (at) {
      if (this.power < 0.05 || this.spot.distanceTo(at) > 45) this.spot.copy(at);
      this.spot.lerp(at, Math.min(1, dt * 3.2));
    }
    this.group.visible = this.power > 0.02;
    if (!this.group.visible) return;
    along.copy(this.spot).sub(lamp);
    const len = Math.max(1, along.length());
    const r = Math.max(1.6, len * WIDTH);
    this.beam.position.copy(lamp);
    this.beam.scale.set(r, len, r);
    this.beam.quaternion.copy(q.setFromUnitVectors(DOWN, along.divideScalar(len)));
    this.beam.material.uniforms.power!.value = this.power;
    this.pool.material.opacity = this.power * 0.34;
    // The pool lies on whatever ground is there; on a roof (well above it) it's flat.
    const pos = this.pool.geometry.getAttribute('position') as BufferAttribute;
    const roof = this.spot.y > footHeight(this.spot.x, this.spot.z) + 1.5;
    const slant = Math.min(2.2, 1 / Math.max(0.3, -along.y));
    const flat = Math.hypot(along.x, along.z) || 1;
    const [ux, uz] = [along.x / flat, along.z / flat];
    const lay = (i: number, a: number, k: number) => {
      const s = Math.cos(a) * r * 1.25 * k * slant;
      const c = Math.sin(a) * r * 1.25 * k;
      const x = this.spot.x + ux * s - uz * c;
      const z = this.spot.z + uz * s + ux * c;
      pos.setXYZ(i, x, (roof ? this.spot.y : footHeight(x, z)) + 0.2, z);
    };
    lay(0, 0, 0);
    for (let g = 1; g <= RINGS; g++) for (let k = 0; k < ROUND; k++) lay(1 + (g - 1) * ROUND + k, (k / ROUND) * Math.PI * 2, g / RINGS);
    pos.needsUpdate = true;
  }
}

function glow(): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  f.addColorStop(0, 'rgb(230,238,248)');
  f.addColorStop(0.35, 'rgb(188,204,224)');
  f.addColorStop(0.62, 'rgb(104,118,136)');
  f.addColorStop(0.82, 'rgb(34,40,48)');
  f.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = f;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(cv);
}
