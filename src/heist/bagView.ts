import { BoxGeometry, BufferGeometry, CapsuleGeometry, Color, Float32BufferAttribute, Matrix4, Mesh, MeshLambertMaterial, TorusGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The holdall on your back, fuller the more that's in it. */
export class BagView {
  readonly mesh: Mesh;
  private readonly fit = new Matrix4();
  private readonly turn = new Matrix4();

  constructor() {
    const bits: BufferGeometry[] = [];
    const add = (g: BufferGeometry, col: number) => {
      const p = g.index ? g.toNonIndexed() : g;
      p.deleteAttribute('uv');
      const c = new Color(col);
      p.setAttribute('color', new Float32BufferAttribute(Array.from({ length: p.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3));
      bits.push(p);
    };
    add(new CapsuleGeometry(0.16, 0.36, 6, 16).rotateZ(Math.PI / 2), 0x1b1d20);
    for (const x of [-0.13, 0.13]) add(new TorusGeometry(0.163, 0.014, 6, 24).rotateY(Math.PI / 2).translate(x, 0, 0), 0x34383d);
    add(new BoxGeometry(0.44, 0.012, 0.02).translate(0, 0.16, 0), 0x8b9094); // the zip
    for (const x of [-1, 1]) add(new BoxGeometry(0.02, 0.11, 0.11).translate(x * 0.342, 0, 0), 0x34383d);
    this.mesh = new Mesh(mergeGeometries(bits), new MeshLambertMaterial({ vertexColors: true }));
    this.mesh.castShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** On the back of whoever's chest is at `torso`; `full` 0–1. */
  update(torso: Matrix4 | null, full: number): void {
    this.mesh.visible = !!torso;
    if (!torso) return;
    const k = 0.75 + 0.35 * full;
    this.fit.makeScale(1, k, k).setPosition(0.02, 0.2, 0.24 + 0.1 * full);
    this.turn.makeRotationZ(0.38);
    this.mesh.matrix.copy(torso).multiply(this.fit).multiply(this.turn);
    this.mesh.matrixWorldNeedsUpdate = true;
  }
}
