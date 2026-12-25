import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, type Object3D } from 'three';

const N = 90;

/** Tyre smoke: one pool of soft puffs, used round and round, drawn in one go. */
export class TyreSmoke {
  private readonly geo = new BufferGeometry();
  private readonly pos = new BufferAttribute(new Float32Array(N * 3), 3);
  private readonly look = new BufferAttribute(new Float32Array(N * 2), 2);
  private readonly vel = new Float32Array(N * 3);
  private readonly age = new Float32Array(N).fill(9);
  private readonly points: Points;
  private readonly material: ShaderMaterial;
  private at = 0;
  private live = 0;

  constructor(parent: Object3D) {
    this.geo.setAttribute('position', this.pos);
    this.geo.setAttribute('look', this.look);
    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { tint: { value: new Color(0xc9c8c4) }, tall: { value: 800 } },
      vertexShader: `attribute vec2 look; varying float a; uniform float tall;
        void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); a = look.y; gl_Position = projectionMatrix * p; gl_PointSize = min(tall * 0.5, look.x * tall * projectionMatrix[1][1] * 0.5 / max(0.5, -p.z)); }`,
      fragmentShader: `uniform vec3 tint; varying float a;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float s = a * smoothstep(1.0, 0.1, r); if (s < 0.004) discard; gl_FragColor = vec4(tint, s); #include <colorspace_fragment>
        }`,
    });
    this.points = new Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    parent.add(this.points);
  }

  setNight(on: boolean): void {
    (this.material.uniforms.tint!.value as Color).setHex(on ? 0x3a3d42 : 0xc9c8c4);
  }

  puff(x: number, y: number, z: number, vx: number, vz: number): void {
    const i = this.at;
    this.at = (i + 1) % N;
    this.pos.setXYZ(i, x + (Math.random() - 0.5) * 0.3, y + 0.15, z + (Math.random() - 0.5) * 0.3);
    this.vel[i * 3] = vx * 0.22 + (Math.random() - 0.5);
    this.vel[i * 3 + 1] = 0.7 + Math.random() * 0.6;
    this.vel[i * 3 + 2] = vz * 0.22 + (Math.random() - 0.5);
    this.age[i] = 0;
    this.live = 1.2;
  }

  update(dt: number, screenTall: number): void {
    this.points.visible = this.live > 0;
    if (this.live <= 0) return;
    this.live -= dt;
    this.material.uniforms.tall!.value = screenTall;
    for (let i = 0; i < N; i++) {
      const a = (this.age[i]! += dt);
      const k = Math.min(1, a / 1.1);
      this.pos.setXYZ(i, this.pos.getX(i) + this.vel[i * 3]! * dt, this.pos.getY(i) + this.vel[i * 3 + 1]! * dt, this.pos.getZ(i) + this.vel[i * 3 + 2]! * dt);
      this.look.setXY(i, 0.5 + k * 2.2, k >= 1 ? 0 : 0.34 * (1 - k) * Math.min(1, a * 12));
    }
    this.pos.needsUpdate = this.look.needsUpdate = true;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geo.dispose();
    this.material.dispose();
  }
}
