import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry } from 'three';
import type { BombId, ModelSpec } from '../loadout';

export interface DroneLook {
  model: ModelSpec;
  frame: number;
  accent: number;
  bomb: BombId;
}

/**
 * The quad as seen from the chase camera and in the Hangar. X-frame sized by
 * the model, four prop disks, accent-coloured front arms and camera so you can
 * tell which way it faces (−Z), and the chosen bomb slung underneath.
 * Heavier frames get landing legs.
 */
export function createDroneModel(look: DroneLook): Group {
  const g = new Group();
  const { model } = look;
  const frame = new MeshLambertMaterial({ color: look.frame });
  const accent = new MeshLambertMaterial({ color: look.accent });
  const dark = new MeshLambertMaterial({ color: 0x1a1a1a });
  const motorMat = new MeshLambertMaterial({ color: 0x8a8f96 });
  const prop = new MeshBasicMaterial({ color: 0x9aa4b0, transparent: true, opacity: 0.35, depthWrite: false });

  const [bw, bh, bd] = model.body;
  g.add(new Mesh(new BoxGeometry(bw, bh, bd), frame));
  const top = new Mesh(new BoxGeometry(bw * 0.8, bh * 0.4, bd * 0.7), dark); // battery
  top.position.y = bh * 0.7;
  g.add(top);

  const r = model.arm;
  const armGeo = new BoxGeometry(r * 0.16, r * 0.07, r);
  const propGeo = new CylinderGeometry(model.prop, model.prop, 0.004, 28);
  const motorGeo = new CylinderGeometry(r * 0.13, r * 0.13, r * 0.14, 12);
  const d = r * Math.SQRT1_2; // motor x/z offset on the diagonals
  for (const [sx, sz] of [[1, -1], [-1, -1], [1, 1], [-1, 1]] as const) {
    const arm = new Mesh(armGeo, sz < 0 ? accent : frame);
    arm.position.set((sx * d) / 2, 0, (sz * d) / 2);
    arm.rotation.y = Math.atan2(sx, sz); // turns the arm's long (Z) axis toward the motor
    g.add(arm);
    const motor = new Mesh(motorGeo, motorMat);
    motor.position.set(sx * d, r * 0.07, sz * d);
    g.add(motor);
    const disk = new Mesh(propGeo, prop);
    disk.position.set(sx * d, r * 0.15, sz * d);
    g.add(disk);
  }

  const camBox = new Mesh(new BoxGeometry(bw * 0.4, bw * 0.4, bw * 0.4), accent);
  camBox.position.set(0, bh * 0.3, -bd / 2 - bw * 0.15);
  g.add(camBox);

  if (model.massScale > 2) {
    // Landing legs on the heavy lifter.
    for (const sx of [-1, 1]) {
      const leg = new Mesh(new BoxGeometry(0.012, 0.14, 0.012), dark);
      leg.position.set(sx * bw * 0.9, -0.07, 0);
      g.add(leg);
      const skid = new Mesh(new BoxGeometry(0.014, 0.012, bd * 1.2), dark);
      skid.position.set(sx * bw * 0.9, -0.14, 0);
      g.add(skid);
    }
  }

  const bomb = bombModel(look.bomb);
  if (bomb) {
    // Hang it just below the frame, however fat it is.
    bomb.group.position.y = -bh / 2 - bomb.radius - 0.004;
    g.add(bomb.group);
  }
  return g;
}

/**
 * The payload, nose forward (−Z), held by two straps:
 *   frag         short finned canister
 *   antiArmour   slim shaped-charge round with a long standoff nose
 *   thermobaric  fat rounded canister with a hazard band
 */
function bombModel(id: BombId): { group: Group; radius: number } | null {
  if (id === 'none' || id === 'rounds' || id === 'missile') return null;
  const g = new Group();
  const strap = new MeshLambertMaterial({ color: 0x1a1a1a });
  const spec = {
    frag: { r: 0.028, len: 0.15, colour: 0x55603a },
    antiArmour: { r: 0.032, len: 0.2, colour: 0x6b6f5a },
    thermobaric: { r: 0.045, len: 0.2, colour: 0x7a7b72 },
  }[id];
  const body = new MeshLambertMaterial({ color: spec.colour });
  const tube = new Mesh(new CylinderGeometry(spec.r, spec.r, spec.len, 14), body);
  tube.rotation.x = Math.PI / 2;
  g.add(tube);
  if (id === 'antiArmour') {
    const cone = new Mesh(new CylinderGeometry(0.008, spec.r, 0.07, 14), body);
    cone.rotation.x = -Math.PI / 2;
    cone.position.z = -spec.len / 2 - 0.035;
    g.add(cone);
    const probe = new Mesh(new CylinderGeometry(0.005, 0.005, 0.06, 8), strap);
    probe.rotation.x = Math.PI / 2;
    probe.position.z = -spec.len / 2 - 0.09;
    g.add(probe);
  } else if (id === 'thermobaric') {
    const nose = new Mesh(new SphereGeometry(spec.r, 14, 10), body);
    nose.position.z = -spec.len / 2;
    g.add(nose);
    const band = new Mesh(new CylinderGeometry(spec.r * 1.02, spec.r * 1.02, 0.025, 14), new MeshLambertMaterial({ color: 0xd8b21e }));
    band.rotation.x = Math.PI / 2;
    band.position.z = -spec.len * 0.2;
    g.add(band);
  } else {
    const nose = new Mesh(new CylinderGeometry(0.004, spec.r, 0.04, 14), body);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -spec.len / 2 - 0.02;
    g.add(nose);
  }
  for (const rot of [0, Math.PI / 2]) {
    const fin = new Mesh(new BoxGeometry(spec.r * 2.6, 0.003, 0.03), strap);
    fin.rotation.z = rot;
    fin.position.z = spec.len / 2 - 0.01;
    g.add(fin);
  }
  for (const z of [-spec.len * 0.2, spec.len * 0.2]) {
    const band = new Mesh(new BoxGeometry(spec.r * 2.2, 0.02, 0.008), strap);
    band.position.set(0, spec.r * 0.5, z);
    g.add(band);
  }
  return { group: g, radius: spec.r };
}
