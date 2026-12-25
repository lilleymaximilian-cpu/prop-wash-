import { Matrix4, type InstancedMesh } from 'three';
import type { CollisionWorld } from '../physics/collision';
import type { GameMap } from '../world/map';
import type { StrikeWorld } from '../strike/strikeWorld';
import type { Track } from './track';

/** What this needs to know of a lamp post or a bin (their own classes keep these to themselves). */
interface Standing {
  slot: number;
  handle: number;
  state: string;
}
interface Taken {
  what: string;
  thing: Standing;
  meshes: { mesh: InstancedMesh; was: Matrix4 }[];
  /** Its street light, to put out and back on. */
  light: number;
}

const GONE = new Matrix4().makeScale(0, 0, 0);

/**
 * Clears the road for a race, on this machine only: the few street lamps and
 * bins that stand between the barriers aren't drawn, and people and traffic
 * on the track aren't either. Nothing is moved or changed: it's all put back
 * exactly as it was by restore().
 */
export class RoadClear {
  private readonly taken: Taken[] = [];
  private readonly hiddenCars = new Set<{ visible: boolean }>();

  constructor(
    private readonly map: GameMap,
    private readonly strike: StrikeWorld,
    private readonly collision: CollisionWorld,
    private readonly track: Track,
  ) {
    const lamps = map.lampPosts as unknown as { posts: (Standing & { kind: object; light: number })[]; poles: Map<object, InstancedMesh>; glass: Map<object, InstancedMesh> };
    const bins = map.bins as unknown as { bins: (Standing & { spot: { x: number; z: number; kind: string } })[]; bodies: Map<string, InstancedMesh>; lids: Map<string, InstancedMesh> };
    const base = map.lampPosts as unknown as { posts: { base: { x: number; z: number } }[] };
    lamps.posts.forEach((p, i) => {
      const at = base.posts[i]!.base;
      if (p.state === 'up' && track.inside(at.x, at.z, 0.5)) this.take('street lamp', p, [lamps.poles.get(p.kind)!, lamps.glass.get(p.kind)!], p.light);
    });
    for (const b of bins.bins) if (b.state === 'up' && track.inside(b.spot.x, b.spot.z, 0.5)) this.take('bin', b, [bins.bodies.get(b.spot.kind)!, bins.lids.get(b.spot.kind)!], -1);
    strike.keepOff = (x, z) => track.covers(x, z);
  }

  /** What was hidden (for the tests). */
  get list(): { what: string; x: number; z: number }[] {
    return this.taken.map((t) => ({ what: t.what, x: t.meshes[0]!.was.elements[12]!, z: t.meshes[0]!.was.elements[14]! }));
  }

  private take(what: string, thing: Standing, meshes: InstancedMesh[], light: number): void {
    const t: Taken = { what, thing, light, meshes: meshes.map((mesh) => ({ mesh, was: new Matrix4() })) };
    for (const m of t.meshes) {
      m.mesh.getMatrixAt(thing.slot, m.was);
      m.mesh.setMatrixAt(thing.slot, GONE);
      m.mesh.instanceMatrix.needsUpdate = true;
    }
    this.collision.setColliderEnabled(thing.handle, false);
    if (light >= 0) this.map.lampPosts.onOut(light, true);
    this.taken.push(t);
  }

  /** Each frame: traffic that's on the track isn't drawn (it drives on, unseen). */
  traffic(): void {
    for (const v of this.strike.vehicles) {
      const g = v.group;
      const on = this.track.covers(g.position.x, g.position.z);
      if (on && g.visible) {
        g.visible = false;
        this.hiddenCars.add(g);
      } else if (!on && this.hiddenCars.delete(g)) g.visible = true;
    }
  }

  restore(): void {
    this.strike.keepOff = null;
    for (const g of this.hiddenCars) g.visible = true;
    this.hiddenCars.clear();
    for (const t of this.taken) {
      // (Knocked over by someone else in the room meanwhile: it's theirs to put back.)
      if (t.thing.state !== 'up') continue;
      for (const m of t.meshes) {
        m.mesh.setMatrixAt(t.thing.slot, m.was);
        m.mesh.instanceMatrix.needsUpdate = true;
      }
      this.collision.setColliderEnabled(t.thing.handle, true);
      if (t.light >= 0) this.map.lampPosts.onOut(t.light, false);
    }
    this.taken.length = 0;
  }
}
