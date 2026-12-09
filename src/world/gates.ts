import { BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { config } from '../config';
import type { CollisionWorld } from '../physics/collision';
import type { GateSpot } from './layout';
import { terrainHeight } from './terrain';

const DEG = Math.PI / 180;

export type GateLook = 'idle' | 'next' | 'passed';

/** One race gate: its frame mesh and the transform used to test fly-throughs. */
export class Gate {
  readonly mesh: Mesh;
  /** World → gate-local. In gate space the opening is centred on the origin and you fly along −Z. */
  private readonly toLocal: Matrix4;
  private readonly material: MeshBasicMaterial;
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  constructor(spot: GateSpot, collision: CollisionWorld) {
    const g = config.gates;
    const ground = terrainHeight(spot.x, spot.z);
    const rot = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -spot.headingDeg * DEG);
    const centreY = g.bottom + g.height / 2;
    const toWorld = new Matrix4().compose(new Vector3(spot.x, ground + centreY, spot.z), rot, new Vector3(1, 1, 1));
    this.toLocal = toWorld.clone().invert();

    // Frame: two posts from the ground, a top bar and a bottom bar (local coords, opening centred at 0).
    const t = g.bar;
    const hw = g.width / 2 + t / 2;
    const postH = g.bottom + g.height + t;
    const bars: [number, number, number, number, number, number][] = [
      [-hw, postH / 2 - centreY, 0, t, postH, t],
      [hw, postH / 2 - centreY, 0, t, postH, t],
      [0, g.height / 2 + t / 2, 0, g.width + 2 * t, t, t],
      [0, -g.height / 2 - t / 2, 0, g.width + 2 * t, t, t],
    ];
    const parts = bars.map(([x, y, z, sx, sy, sz]) => {
      const geo = new BoxGeometry(sx, sy, sz).translate(x, y, z);
      const worldCentre = new Vector3(x, y, z).applyMatrix4(toWorld);
      collision.addBox(worldCentre, new Vector3(sx / 2, sy / 2, sz / 2), rot);
      return geo;
    });
    const geo = mergeGeometries(parts);
    if (!geo) throw new Error('gate geometry');
    this.material = new MeshBasicMaterial({ color: config.gates.idleColor });
    this.mesh = new Mesh(geo, this.material);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrix.copy(toWorld);
  }

  /**
   * Did the straight move from `from` to `to` pass through the opening,
   * front to back? Checked every physics step, so even very fast passes register.
   */
  crossed(from: Vector3, to: Vector3): boolean {
    const a = this.a.copy(from).applyMatrix4(this.toLocal);
    const b = this.b.copy(to).applyMatrix4(this.toLocal);
    if (!(a.z > 0 && b.z <= 0)) return false;
    const t = a.z / (a.z - b.z);
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const g = config.gates;
    return Math.abs(x) <= g.width / 2 && Math.abs(y) <= g.height / 2;
  }

  setLook(look: GateLook, pulse: number): void {
    const g = config.gates;
    if (look === 'passed') this.material.color.set(g.passedColor);
    else if (look === 'next') this.material.color.set(g.nextColor).multiplyScalar(0.75 + 0.25 * pulse);
    else this.material.color.set(g.idleColor);
  }
}

export function buildGates(spots: GateSpot[], collision: CollisionWorld): { gates: Gate[]; group: Group } {
  const gates = spots.map((s) => new Gate(s, collision));
  const group = new Group();
  for (const g of gates) group.add(g.mesh);
  return { gates, group };
}
