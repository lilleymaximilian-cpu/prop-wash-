import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshLambertMaterial, MeshBasicMaterial } from 'three';

/**
 * 5-inch quad model for the chase camera: olive X-frame, four prop disks,
 * orange front arms and camera so you can tell which way it faces (−Z),
 * and a finned payload strapped underneath. The payload is visual only.
 */
export function createDroneModel(): Group {
  const g = new Group();
  const carbon = new MeshLambertMaterial({ color: 0x3b4122 });
  const payload = new MeshLambertMaterial({ color: 0x55603a });
  const strap = new MeshLambertMaterial({ color: 0x1a1a1a });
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

  // Payload: a short finned canister under the frame, nose forward, held by two straps.
  const body = new Mesh(new CylinderGeometry(0.028, 0.028, 0.15, 12), payload);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, -0.045, 0);
  g.add(body);
  const nose = new Mesh(new CylinderGeometry(0.004, 0.028, 0.04, 12), payload);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, -0.045, -0.095);
  g.add(nose);
  for (const r of [0, Math.PI / 2]) {
    const fin = new Mesh(new BoxGeometry(0.07, 0.003, 0.03), strap);
    fin.rotation.z = r;
    fin.position.set(0, -0.045, 0.07);
    g.add(fin);
  }
  for (const z of [-0.03, 0.03]) {
    const band = new Mesh(new BoxGeometry(0.062, 0.02, 0.008), strap);
    band.position.set(0, -0.032, z);
    g.add(band);
  }
  return g;
}
