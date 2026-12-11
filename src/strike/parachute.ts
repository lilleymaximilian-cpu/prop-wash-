import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshLambertMaterial, SphereGeometry } from 'three';

/**
 * A ram-air parachute canopy for someone who's bailed out of the helicopter:
 * a long, shallow arched wing in olive with a sand stripe, and the rigging
 * lines fanning down from its edges to the harness at the shoulders. Its
 * group stands at the jumper's feet, nose along local −Z: set its position
 * and heading (rotation.y = −heading) each frame. `open(k)` shows it part
 * way out (0 packed, 1 fully open), so it can be seen snapping open.
 */
const CANOPY_UP = 6.2;
const SHOULDER_UP = 1.45;

const panel = new MeshLambertMaterial({ color: 0x55603f, side: DoubleSide });
const stripe = new MeshLambertMaterial({ color: 0xb9a37a, side: DoubleSide });
const rigging = new LineBasicMaterial({ color: 0x1c1c1a, transparent: true, opacity: 0.7 });

export class Canopy {
  readonly group = new Group();
  private readonly wing = new Group();
  private readonly lines: LineSegments;

  constructor() {
    // The wing: a slice off the top of a squashed sphere, wide across, short front to back.
    const shell = new SphereGeometry(4.2, 20, 6, 0, Math.PI * 2, 0, 0.62);
    const main = new Mesh(shell, panel);
    main.scale.set(1, 0.42, 0.42);
    const band = new Mesh(new SphereGeometry(4.22, 20, 2, 0, Math.PI * 2, 0.0, 0.18), stripe);
    band.scale.set(1, 0.42, 0.42);
    this.wing.add(main, band);
    this.wing.position.y = CANOPY_UP - 1.75;
    for (const m of [main, band]) m.castShadow = true;
    // Rigging: from points round the canopy's rim down to two harness points.
    const pts: number[] = [];
    const rimY = CANOPY_UP - 1.75 + 4.2 * 0.42 * Math.cos(0.62);
    const rimR = 4.2 * Math.sin(0.62);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const x = Math.cos(a) * rimR;
      const z = Math.sin(a) * rimR * 0.42;
      pts.push(x, rimY, z, x < 0 ? -0.2 : 0.2, SHOULDER_UP, 0);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    this.lines = new LineSegments(g, rigging);
    this.group.add(this.wing, this.lines);
    this.group.visible = false;
  }

  /** How far out it is: 0 packed (hidden) to 1 fully open. */
  open(k: number): void {
    this.group.visible = k > 0.01;
    const s = Math.max(0.05, k);
    this.group.scale.set(s, 0.4 + 0.6 * s, s);
  }
}
