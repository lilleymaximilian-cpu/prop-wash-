import { Color, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, type MeshLambertMaterial, type Object3D } from 'three';
import { StaticBuilder } from '../world/builder';
import { ArmyVehicle, armyPaint, armyReady } from './army';

export function build(draw: (b: StaticBuilder) => void): Mesh {
  const b = new StaticBuilder(null, 17);
  b.setFrame(0, 0, 0);
  draw(b);
  const mesh = b.build();
  mesh.castShadow = true;
  return mesh;
}

/** How a helicopter's drawn when its detailed model isn't there (or it hasn't one: the police's). */
export interface PlainHeli {
  body: (b: StaticBuilder) => void;
  rotor: (b: StaticBuilder) => void;
  tail: (b: StaticBuilder) => void;
  mast: readonly [number, number, number];
  tailAt: readonly [number, number, number];
}

const CHARRED = new Color(0x2a2724);
const WHITE = new Color(0xffffff);
/** The smear a rotor makes at full speed: one faint disc each, shared. */
const discs = new Map<number, RingGeometry>();
const smear = new MeshBasicMaterial({ color: 0x15171a, transparent: true, opacity: 0.13, depthWrite: false, side: DoubleSide });

/**
 * A helicopter's body and everything on it that turns: the army's from their
 * detailed models (strike/army.ts), or plain boxes and rods. `rotor` goes round
 * its mast; `tail` is the tail rotor or, on the big one, the second main rotor
 * turning the other way.
 */
export class HeliModel {
  readonly group = new Group();
  readonly army: ArmyVehicle | null;
  readonly body: Object3D;
  readonly rotor: Object3D;
  readonly tail: Object3D;
  private readonly disc: Mesh[] = [];

  constructor(id: string | null, plain: PlainHeli, seed = 0, /** The rotor's radius (m), and the second main one's. */ radius = 7, private readonly twin = false) {
    this.army = id && armyReady(id) ? new ArmyVehicle(id, armyPaint(id, seed)) : null;
    const a = this.army;
    this.body = a?.body ?? build(plain.body);
    if (a) {
      this.rotor = a.pieces.get('rotor')!;
      this.tail = a.pieces.get('tail')!;
    } else {
      this.rotor = build(plain.rotor);
      this.rotor.position.set(...plain.mast);
      this.tail = build(plain.tail);
      this.tail.position.set(...plain.tailAt);
    }
    this.group.add(this.body, this.rotor, this.tail);
    for (const at of [this.rotor, ...(twin ? [this.tail] : [])]) {
      if (!discs.has(radius)) discs.set(radius, new RingGeometry(radius * 0.18, radius, 40).rotateX(-Math.PI / 2) as RingGeometry);
      const m = new Mesh(discs.get(radius)!, smear);
      m.position.copy(at.position);
      m.position.y += 0.02;
      m.visible = false;
      m.renderOrder = 3;
      this.disc.push(m);
      this.group.add(m);
    }
  }

  /** The rotors where they've turned to (rad); `spool` 0 stopped to 1 at speed. */
  spin(main: number, tail: number, spool: number): void {
    this.rotor.rotation.set(0, main, 0);
    if (this.twin) this.tail.rotation.set(0, -main + Math.PI / 3, 0);
    else this.tail.rotation.set(tail, 0, 0);
    for (const d of this.disc) d.visible = spool > 0.55 && this.tail.visible;
  }

  /** Whole, or a burnt-out wreck with its tail rotor gone. */
  wreck(on: boolean): void {
    this.tail.visible = !on;
    if (this.army) this.army.hurt(on ? 2 : 0);
    else ((this.body as Mesh).material as MeshLambertMaterial).color.copy(on ? CHARRED : WHITE);
  }

  /** Hit but still flying: scorched, up to 1. */
  hurt(k: number): void {
    this.army?.hurt(k);
  }
}
