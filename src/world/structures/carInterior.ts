import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, TorusGeometry, Vector3 } from 'three';
import { carSeats } from '../../physics/carSeats';
import { KINDS } from '../../strike/vehicle';

/**
 * The inside of a car, for the seat view: the dashboard with its gauges, the
 * steering wheel, the door cards up to the window line, the seats, and on a
 * closed car the roof lining, the pillars round the windscreen and side
 * windows, and the mirror. The windows are open gaps, so you can look out of
 * them (and shoot through them) all the way round.
 *
 * The bodywork is hidden in seat view (its outside would be in the way), so
 * this is what you see round you instead. Built in the car's own frame: x
 * right, y up from the ground, −z forward; sized from the car's body and its
 * seats (physics/carSeats.ts).
 */

const TRIM = 0x2a2c30;
const DASH = 0x18191b;
const SEAT = 0x1f2124;
const STEEL = 0x3a3d42;
const GAUGE = 0x4f7f99;

const mats = {
  trim: new MeshLambertMaterial({ color: TRIM }),
  dash: new MeshLambertMaterial({ color: DASH }),
  seat: new MeshLambertMaterial({ color: SEAT }),
  steel: new MeshLambertMaterial({ color: STEEL }),
  gauge: new MeshBasicMaterial({ color: GAUGE }),
};

const a = new Vector3();
const b = new Vector3();

export function buildInterior(kind: string): Group {
  const g = new Group();
  const k = (KINDS as Record<string, { half: readonly number[] }>)[kind] ?? KINDS.car;
  const W = k.half[0]!;
  const H = k.half[1]! * 2;
  const seats = carSeats(kind);
  const driver = seats[0]!;
  const sat = seats.filter((s) => s.pose !== 'stand');
  const closed = !!driver.closed;
  const hipY = driver.hip[1];
  const eye = driver.eye ?? hipY + 0.72;
  const z0 = Math.min(...sat.map((s) => s.hip[2]));
  const zBack = Math.max(...sat.map((s) => s.hip[2]));
  const sill = eye - 0.3;
  const roof = Math.min(H - 0.05, eye + 0.24);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: MeshLambertMaterial | MeshBasicMaterial) => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  /** A bar from `a` to `b`, `t` thick. */
  const bar = (from: Vector3, to: Vector3, t: number, m: MeshLambertMaterial) => {
    const len = from.distanceTo(to);
    const mesh = new Mesh(new BoxGeometry(t, t, len), m);
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.lookAt(to.clone().applyMatrix4(g.matrixWorld));
    g.add(mesh);
  };

  // Dashboard across the front, its top cowl, and the gauges in front of the driver.
  const dashZ = z0 - 0.95;
  box(W * 1.88, 0.34, 0.55, 0, sill - 0.12, dashZ, mats.dash);
  box(W * 1.88, 0.05, 0.38, 0, sill + 0.06, dashZ + 0.06, mats.trim);
  const dx = driver.hip[0];
  box(0.36, 0.14, 0.1, dx, sill + 0.13, dashZ + 0.18, mats.dash);
  for (const s of [-0.08, 0.08]) {
    const ring = new Mesh(new TorusGeometry(0.035, 0.005, 6, 16), mats.gauge);
    ring.position.set(dx + s, sill + 0.13, dashZ + 0.235);
    g.add(ring);
  }
  // A screen in the middle of the dash.
  box(0.2, 0.12, 0.02, 0, sill - 0.02, dashZ + 0.28, mats.gauge);
  // Steering wheel on its column, tipped towards the driver.
  const wheel = new Mesh(new TorusGeometry(0.18, 0.024, 8, 24), mats.dash);
  wheel.position.set(dx, sill - 0.04, z0 - 0.52);
  wheel.rotation.x = -0.35;
  g.add(wheel);
  box(0.05, 0.05, 0.36, dx, sill - 0.1, z0 - 0.7, mats.steel).rotation.x = -0.35;
  box(0.32, 0.03, 0.03, dx, sill - 0.04, z0 - 0.52, mats.dash).rotation.x = -0.35;
  // Centre console between the front seats.
  if (sat.length > 1) box(0.22, 0.22, 0.9, 0, hipY - 0.05, z0 - 0.3, mats.trim);

  // Door cards up to the window line, each side, with an armrest along the top.
  const doorFront = dashZ - 0.1;
  const doorBack = zBack + 0.55;
  const doorLen = doorBack - doorFront;
  for (const s of [-1, 1]) {
    box(0.05, sill - (hipY - 0.35), doorLen, s * W * 0.95, (sill + hipY - 0.35) / 2, (doorFront + doorBack) / 2, mats.trim);
    box(0.1, 0.04, doorLen, s * W * 0.92, sill + 0.01, (doorFront + doorBack) / 2, mats.steel);
  }

  // Seats: a cushion and a back each, in their own groups (the one you sit in isn't drawn: it'd fill the view looking back).
  seats.forEach((s, i) => {
    if (s.pose === 'stand') return;
    const [x, y, z] = s.hip;
    const seat = new Group();
    seat.name = `seat-${i}`;
    const add = (m: Mesh) => {
      g.remove(m);
      seat.add(m);
      return m;
    };
    add(box(0.5, 0.12, 0.5, x, y - 0.1, z - 0.05, mats.seat));
    add(box(0.5, 0.7, 0.12, x, y + 0.28, z + 0.27, mats.seat)).rotation.x = 0.18;
    add(box(0.26, 0.16, 0.1, x, y + 0.72, z + 0.33, mats.seat));
    g.add(seat);
  });

  if (closed) {
    // Roof lining, the header over the windscreen and the rear window's frame.
    const roofFront = z0 - 0.55;
    const roofBack = zBack + 0.6;
    box(W * 1.84, 0.05, roofBack - roofFront, 0, roof, (roofFront + roofBack) / 2, mats.trim);
    box(W * 1.84, 0.08, 0.08, 0, roof - 0.04, roofFront, mats.trim);
    box(W * 1.84, 0.1, 0.08, 0, roof - 0.05, roofBack, mats.trim);
    // A-pillars from the dash up to the roof, round the windscreen.
    g.updateMatrixWorld(true);
    for (const s of [-1, 1]) {
      bar(a.set(s * W * 0.9, sill + 0.06, dashZ + 0.1), b.set(s * W * 0.88, roof - 0.02, roofFront), 0.07, mats.trim);
      // B-pillar behind the front seats and C-pillar at the back.
      bar(a.set(s * W * 0.93, sill, z0 + 0.42), b.set(s * W * 0.9, roof, z0 + 0.42), 0.08, mats.trim);
      bar(a.set(s * W * 0.93, sill, roofBack), b.set(s * W * 0.88, roof, roofBack - 0.05), 0.12, mats.trim);
    }
    // The mirror, hanging from the header.
    box(0.22, 0.06, 0.03, 0, roof - 0.12, roofFront + 0.08, mats.dash);
    box(0.02, 0.07, 0.02, 0, roof - 0.06, roofFront + 0.08, mats.dash);
  } else {
    // Open: just a windscreen frame over the dash.
    g.updateMatrixWorld(true);
    for (const s of [-1, 1]) bar(a.set(s * W * 0.9, sill + 0.06, dashZ + 0.1), b.set(s * W * 0.88, sill + 0.5, dashZ + 0.05), 0.05, mats.steel);
    box(W * 1.8, 0.05, 0.05, 0, sill + 0.5, dashZ + 0.05, mats.steel);
  }
  return g;
}
