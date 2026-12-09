import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshLambertMaterial, MeshBasicMaterial } from 'three';

/**
 * Simple 5-inch quad model for the chase camera: X-frame, four prop disks,
 * front arms and camera coloured so you can tell which way it faces (−Z).
 */
export function createDroneModel(): Group {
  const g = new Group();
  const carbon = new MeshLambertMaterial({ color: 0x222428 });
  const front = new MeshLambertMaterial({ color: 0xff5a1f });
  const prop = new MeshBasicMaterial({ color: 0x9aa4b0, transparent: true, opacity: 0.35, depthWrite: false });

  g.add(new Mesh(new BoxGeometry(0.05, 0.035, 0.12), carbon));

  const r = 0.11; // motor distance from centre (≈ 220 mm wheelbase)
  const armGeo = new BoxGeometry(0.018, 0.008, r);
  const propGeo = new CylinderGeometry(0.0635, 0.0635, 0.004, 24);
  const d = r * Math.SQRT1_2; // motor x/z offset on the diagonals
  for (const [sx, sz] of [[1, -1], [-1, -1], [1, 1], [-1, 1]] as const) {
    const arm = new Mesh(armGeo, sz < 0 ? front : carbon);
    arm.position.set((sx * d) / 2, 0, (sz * d) / 2);
    arm.rotation.y = Math.atan2(sx, sz); // turns the arm's long (Z) axis toward the motor
    g.add(arm);
    const disk = new Mesh(propGeo, prop);
    disk.position.set(sx * d, 0.015, sz * d);
    g.add(disk);
  }

  const camBox = new Mesh(new BoxGeometry(0.02, 0.02, 0.02), front);
  camBox.position.set(0, 0.01, -0.065);
  g.add(camBox);
  return g;
}
