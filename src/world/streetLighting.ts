import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  type Mesh,
  type Vector3,
} from 'three';
import { config } from '../config';
import { terrainHeight } from './terrain';

/**
 * Street lamps after dark. Real lights are expensive, so a lamp is lit in
 * three layers:
 *   - its glass glows (an unlit mesh, so it shows at any distance),
 *   - a soft halo round the lamp head and a warm pool painted on the ground
 *     under it (additive sprites: cheap, so every lamp gets them),
 *   - and only the few lamps nearest the camera hold a real point light, which
 *     lights cars, people, walls and the drone as they pass.
 * In daylight the halos, pools and lights are off and the glass is just pale.
 */
export class StreetLighting {
  readonly group = new Group();
  private readonly lights: PointLight[] = [];
  private readonly glassMaterial: MeshBasicMaterial;
  private readonly halos: Points;
  private readonly pools: InstancedMesh;
  private night = false;
  private frame = 0;

  /**
   * `heads`: the lamp heads in world space; `glass`: the merged lamp glass.
   * `floors` / `pools` (optional, per head): the height its ground pool lies
   * at (default: the terrain) and the pool's size (default: config poolSize),
   * for lamps over a patio or a forecourt rather than the road.
   */
  constructor(
    private readonly heads: Vector3[],
    glass: Mesh,
    floors: (number | undefined)[] = [],
    pools: (number | undefined)[] = [],
  ) {
    const n = config.graphics.night;
    this.glassMaterial = new MeshBasicMaterial({ vertexColors: true });
    glass.material = this.glassMaterial;
    this.group.add(glass);

    const glow = glowTexture();
    const halo = new BufferGeometry();
    halo.setAttribute('position', new BufferAttribute(new Float32Array(heads.flatMap((h) => [h.x, h.y - 0.15, h.z])), 3));
    this.halos = new Points(
      halo,
      new PointsMaterial({ map: glow, color: n.lampColor, size: 3.2, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }),
    );
    this.group.add(this.halos);

    const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const poolMaterial = new MeshBasicMaterial({
      map: glow,
      color: new Color(n.lampColor).multiplyScalar(0.55),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.pools = new InstancedMesh(plane, poolMaterial, heads.length);
    const m = new Matrix4();
    heads.forEach((h, i) => {
      const size = pools[i] ?? n.poolSize;
      const ground = terrainHeight(h.x, h.z) + 0.12;
      const floor = floors[i];
      m.makeScale(size, 1, size).setPosition(h.x, floor === undefined ? ground : Math.max(ground, floor + 0.03), h.z);
      this.pools.setMatrixAt(i, m);
    });
    this.group.add(this.pools);

    // The few real lights that follow the drone around the lamps (see update).
    for (let i = 0; i < n.litLamps; i++) {
      const l = new PointLight(n.lampColor, 0, n.lampRange, 2);
      this.lights.push(l);
      this.group.add(l);
    }
    this.setNight(false);
  }

  setNight(on: boolean): void {
    this.night = on;
    this.glassMaterial.color.setScalar(on ? 1.6 : 0.85);
    this.halos.visible = on;
    this.pools.visible = on;
    // By day the lamps' lights are left out of the scene entirely: at zero
    // brightness they still cost every lit pixel a sum over six lights. (Switching
    // changes the light count, so materials recompile once on the first switch.)
    for (const l of this.lights) {
      l.intensity = 0;
      l.visible = on;
    }
    this.frame = 0;
  }

  /** At night, move the real lights to the lamps nearest `focus` (a few times a second is plenty). */
  update(focus: Vector3): void {
    if (!this.night || this.frame++ % 10 !== 0) return;
    const nearest = this.heads
      .map((h, i) => ({ i, d: h.distanceToSquared(focus) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.lights.length);
    nearest.forEach(({ i }, k) => {
      const l = this.lights[k]!;
      l.position.copy(this.heads[i]!);
      l.position.y -= 0.4;
      l.intensity = config.graphics.night.lampIntensity;
    });
  }
}

/** A soft round glow, white in the middle fading to nothing at the edge. */
function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}
