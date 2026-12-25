import { Box3, Matrix4, Vector3, Vector4, type Object3D, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import type { Doors } from './doors';
import { BANK } from './layout';
import { BANK_ROOMS, BANK_WAYS, bankPoint, inBank, type BankRoom } from './structures/bank';
import { terrainHeight } from './terrain';

/*
 * What can be seen of the bank, and from it.
 *
 * The bank is rooms joined by doorways and windows. Starting in the room the
 * camera's in, this goes through every opening that's on the screen (and not
 * shut), narrowing the view to that opening each time, to find which rooms can
 * be seen. If the outside can't, the whole town is left out of the picture; if
 * a room can't, nothing in it is drawn. Wherever it isn't sure, it draws.
 */

/** Room round each opening (share of the screen), so nothing's missing at its edge when you turn quickly. */
const SLACK = 0.12;
/** How far the camera sees when there's nothing but the bank to look at (m), and how far it can go before the sun's shadows need drawing again. */
const INDOORS = 46;
const SHADOWS_GOOD = 22;

interface Way {
  a: BankRoom;
  b: BankRoom;
  /** Corners, in the world. */
  corners: Vector3[];
  middle: Vector3;
  /** Which door's in it, if it's one you can't see through. */
  door: number;
  /** Closed off by the shutters. */
  shuttered: boolean;
}
type Rect = [number, number, number, number];

const eye = new Vector3();
const viewProj = new Matrix4();
const p4 = new Vector4();
const box = new Box3();
const mid = new Vector3();
const FULL: Rect = [-1 - SLACK, -1 - SLACK, 1 + SLACK, 1 + SLACK];

export class BankView {
  /** The town isn't being drawn (as of the last frame). */
  sealed = false;
  /** Rooms seen in the last frame. */
  readonly seen = new Set<BankRoom>();
  private readonly ways: Way[];
  /** Everything of the map's that isn't the bank's. */
  private readonly town: Object3D[] = [];
  /** ...and what's inside the bank, by the rooms it's in. */
  private readonly things: { o: Object3D; rooms: BankRoom[] }[] = [];
  private readonly hidden: Object3D[] = [];
  private readonly ground = terrainHeight(BANK.x, BANK.z);
  private readonly shadowAt = new Vector3(1e6, 0, 0);
  private far = 0;
  private auto = true;
  private here: BankRoom | null = null;
  /** From indoors: where on the screen the outside shows, and the four sides (planes) of each of those. */
  private readonly gaps: Rect[] = [];
  private readonly sides: number[] = [];
  private odd = false;

  /** Call once the map's built, before anything else goes in the scene. `inside`: what's only seen from indoors (or through the windows); `shell`: its outside; `leave`: things to keep out of. */
  constructor(scene: Scene, private readonly doors: Doors, inside: { o: Object3D; rooms?: BankRoom[] }[], shell: Object3D[], leave: Object3D[], private readonly shut: () => boolean) {
    const at = (x: number, y: number, z: number) => {
      const p = bankPoint(x, z);
      return new Vector3(p.x, this.ground + y, p.z);
    };
    this.ways = BANK_WAYS.map((w) => {
      const [[x0, x1], [y0, y1], [z0, z1]] = [w.x, w.y, w.z];
      const flat = y0 === y1 ? 1 : x0 === x1 ? 0 : 2;
      const c = flat === 0 ? [at(x0, y0, z0), at(x0, y1, z0), at(x0, y1, z1), at(x0, y0, z1)]
        : flat === 1 ? [at(x0, y0, z0), at(x1, y0, z0), at(x1, y0, z1), at(x0, y0, z1)]
          : [at(x0, y0, z0), at(x1, y0, z0), at(x1, y1, z0), at(x0, y1, z0)];
      const door = w.door ? doors.named(w.door) : -1;
      if (w.door && door < 0) throw new Error(`No door called ${w.door}`);
      return { a: w.a, b: w.b, corners: c, middle: c.reduce((m, v) => m.add(v), new Vector3()).multiplyScalar(0.25), door, shuttered: !!w.shuttered };
    });
    const mine = new Set<Object3D>([...shell, ...leave]);
    this.town.push(...shell);
    for (const { o, rooms } of inside) {
      mine.add(o);
      const where = rooms ?? this.roomsOf(o);
      if (where.length) this.things.push({ o, rooms: where }); // (else it's on the outside)
    }
    // (Lights have to stay: taking one away means new shaders for everything.)
    const lit = (o: Object3D): boolean => !!(o as { isLight?: boolean }).isLight || o.children.some(lit);
    for (const o of scene.children.flatMap((c) => (lit(c) ? c.children.filter((g) => !lit(g)) : [c]))) {
      if (mine.has(o)) continue;
      // (Its doors and window panes were put in the scene by themselves.)
      box.setFromObject(o);
      box.getCenter(mid);
      if (!box.isEmpty() && inBank(mid.x, mid.z, 1) && box.max.x - box.min.x < 32) {
        if (!inBank(mid.x, mid.z, -0.6)) continue; // in an outside wall: seen from both sides
        const rooms = this.roomsOf(o);
        if (rooms.length) this.things.push({ o, rooms }); // (else it's on the roof)
      } else this.town.push(o);
    }
  }

  /** Which rooms something's in, by its bounds with a bit to spare (in a doorway, both). */
  private roomsOf(o: Object3D): BankRoom[] {
    box.setFromObject(o);
    box.min.x -= 0.45;
    box.max.x += 0.45;
    box.min.z -= 0.45;
    box.max.z += 0.45;
    const [lo, hi] = [box.min, box.max];
    const out: BankRoom[] = [];
    for (const [name, r] of Object.entries(BANK_ROOMS) as [Exclude<BankRoom, 'out'>, (typeof BANK_ROOMS)['hall']][]) {
      const a = bankPoint(r.x[1], r.z[1]);
      const b = bankPoint(r.x[0], r.z[0]);
      if (hi.x > a.x && lo.x < b.x && hi.z > a.z && lo.z < b.z && hi.y > this.ground + r.y[0] && lo.y < this.ground + r.y[1]) out.push(name);
    }
    return out;
  }

  /** The room (x, y, z) is in: 'out' if it isn't in the building, null if it can't be told (in a wall, say). */
  private room(p: Vector3): BankRoom | null {
    if (!inBank(p.x, p.z, 0.4)) return 'out';
    const o = bankPoint(0, 0);
    const [x, y, z] = [o.x - p.x, p.y - this.ground, o.z - p.z];
    for (const [name, r] of Object.entries(BANK_ROOMS) as [Exclude<BankRoom, 'out'>, (typeof BANK_ROOMS)['hall']][]) {
      if (x > r.x[0] && x < r.x[1] && z > r.z[0] && z < r.z[1] && y > r.y[0] && y < r.y[1]) return name;
    }
    return null;
  }

  /** Where opening `w` is on the screen, inside `r`; null if it isn't. */
  private through(w: Way, r: Rect): Rect | null {
    // Right up against it, all bets are off.
    if (w.middle.distanceToSquared(eye) < 25 && this.gap(w) < 0.5) return r;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    const n = w.corners.length;
    const NEAR = 0.02;
    const add = (x: number, y: number, ww: number) => {
      x0 = Math.min(x0, x / ww);
      x1 = Math.max(x1, x / ww);
      y0 = Math.min(y0, y / ww);
      y1 = Math.max(y1, y / ww);
    };
    for (let i = 0; i < n; i++) {
      p4.set(w.corners[i]!.x, w.corners[i]!.y, w.corners[i]!.z, 1).applyMatrix4(viewProj);
      const [ax, ay, aw] = [p4.x, p4.y, p4.w];
      const q = w.corners[(i + 1) % n]!;
      p4.set(q.x, q.y, q.z, 1).applyMatrix4(viewProj);
      if (aw > NEAR) add(ax, ay, aw);
      if (aw > NEAR !== p4.w > NEAR) {
        const t = (NEAR - aw) / (p4.w - aw);
        add(ax + (p4.x - ax) * t, ay + (p4.y - ay) * t, NEAR);
      }
    }
    const out: Rect = [Math.max(r[0], x0 - SLACK), Math.max(r[1], y0 - SLACK), Math.min(r[2], x1 + SLACK), Math.min(r[3], y1 + SLACK)];
    return out[0] < out[2] && out[1] < out[3] ? out : null;
  }

  /** How far the camera is from an opening (m). */
  private gap(w: Way): number {
    box.setFromPoints(w.corners);
    return box.distanceToPoint(eye);
  }

  private closed(w: Way): boolean {
    return (w.door >= 0 && this.doors.shut(w.door)) || (w.shuttered && this.shut());
  }

  private look(from: BankRoom, r: Rect, came: Way | null, deep: number): void {
    this.seen.add(from);
    // (From one window straight out of another: the town's there already.)
    if (from === 'out' && came) {
      if (!this.gaps.some((g) => g[0] <= r[0] && g[1] <= r[1] && g[2] >= r[2] && g[3] >= r[3])) this.gaps.push(r);
      return;
    }
    if (deep > 7) return;
    for (const w of this.ways) {
      if (w === came || (w.a !== from && w.b !== from) || this.closed(w)) continue;
      const on = this.through(w, r);
      if (on) this.look(w.a === from ? w.b : w.a, on, w, deep + 1);
    }
  }

  /** Which rooms the camera can see, and what it can see of the outside through their doors and windows. */
  peek(camera: PerspectiveCamera): void {
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld);
    this.seen.clear();
    this.gaps.length = this.sides.length = 0;
    const here = (this.here = this.room(eye));
    if (!here) return;
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.look(here, FULL, null, 0);
    const e = viewProj.elements;
    for (const [x0, y0, x1, y1] of this.gaps) {
      for (const [row, edge, sign] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]] as const) {
        const [x, y, z, w] = [0, 4, 8, 12].map((c) => sign * (e[c + row]! - edge * e[c + 3]!)) as [number, number, number, number];
        const len = Math.hypot(x, y, z) || 1;
        this.sides.push(x / len, y / len, z / len, w / len);
      }
    }
  }

  /** From indoors, the sides (four planes each) of every gap the outside shows through; null when you're not indoors. */
  get openings(): readonly number[] | null {
    return this.here && this.here !== 'out' ? this.sides : null;
  }

  /** Might somebody at `p` be on show, as far as the bank's walls go (from the last picture)? */
  shows(p: Vector3): boolean {
    if (!this.here) return true;
    if (inBank(p.x, p.z, 0.8)) {
      const o = bankPoint(0, 0);
      const [x, y, z] = [o.x - p.x, p.y - this.ground, o.z - p.z];
      let any = false;
      for (const [name, r] of Object.entries(BANK_ROOMS) as [Exclude<BankRoom, 'out'>, (typeof BANK_ROOMS)['hall']][]) {
        if (x < r.x[0] - 0.8 || x > r.x[1] + 0.8 || z < r.z[0] - 0.8 || z > r.z[1] + 0.8 || y < r.y[0] - 1.5 || y > r.y[1] + 1.5) continue;
        if (this.seen.has(name)) return true;
        any = true;
      }
      if (any && inBank(p.x, p.z, -0.8)) return false;
    }
    if (this.here === 'out') return true;
    // Through a door or a window, with room round it for how far the view may have turned since.
    const s = this.sides;
    const slack = 1.5 + 0.12 * p.distanceTo(eye);
    for (let i = 0; i < s.length; i += 16) {
      let on = true;
      for (let k = i; k < i + 16 && on; k += 4) on = s[k]! * p.x + s[k + 1]! * p.y + s[k + 2]! * p.z + s[k + 3]! > -slack;
      if (on) return true;
    }
    return false;
  }

  /** Just before the picture's drawn (after peek): leave out what can't be seen. */
  begin(renderer: WebGLRenderer, camera: PerspectiveCamera, focus: Vector3): void {
    const { here } = this;
    const moved = this.shadowAt.distanceToSquared(focus) > SHADOWS_GOOD ** 2;
    this.sealed = !!here && !this.seen.has('out');
    this.far = camera.far;
    this.auto = renderer.shadowMap.autoUpdate;
    if (here) for (const t of this.things) if (t.o.visible && !t.rooms.some((r) => this.seen.has(r))) this.hide(t.o);
    if (!this.sealed || moved) {
      if (!this.sealed) {
        // Looking out from indoors, the sun's shadows only want drawing every other picture.
        this.odd = !this.odd;
        if (this.openings && !moved && this.odd) renderer.shadowMap.autoUpdate = false;
        else if (this.auto) this.shadowAt.copy(focus);
        return;
      }
      if (this.auto) this.shadowAt.copy(focus);
    } else renderer.shadowMap.autoUpdate = false; // (what's there already keeps the sun off everyone indoors)
    if (moved) return; // this once, with the building there to cast its shadow
    for (const o of this.town) if (o.visible) this.hide(o);
    if (camera.far > INDOORS) {
      camera.far = INDOORS;
      camera.updateProjectionMatrix();
    }
  }

  private hide(o: Object3D): void {
    o.visible = false;
    this.hidden.push(o);
  }

  /** ...and just after: put it all back. */
  end(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
    renderer.shadowMap.autoUpdate = this.auto;
    if (camera.far !== this.far) {
      camera.far = this.far;
      camera.updateProjectionMatrix();
    }
  }
}
