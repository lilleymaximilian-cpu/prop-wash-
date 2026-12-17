import {
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';

const UP = new Vector3(0, 1, 0);
const out = new Vector3();

/**
 * Zombie mode: the stranded mad scientist you rescue for a cure part. A
 * hunched old boffin in a stained lab coat over a shirt and skewed bow tie,
 * wild white hair sticking out round a bald crown, a bushy moustache and
 * eyebrows, round glasses with brass goggles pushed up on his forehead, a
 * glowing green flask in one hand and the other waving you over, with his
 * kit (an open bag, a rack of test tubes and scattered notes) at his feet.
 * Facing +Z (towards you, once turned); his feet at y = 0.
 */
/** `pint`: a pint of lager in his hand instead of the flask (the victory cutscene). */
export function buildScientist(pint = false): Group {
  const g = new Group();
  const mat = (color: number, roughness = 0.8, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
  const coat = mat(0xf3f3ee, 0.85);
  const coatShade = mat(0xd8d8d0, 0.9);
  const stain = mat(0x86b23e, 0.7);
  const scorch = mat(0x4a4036, 0.95);
  const shirt = mat(0x8fb0d4);
  const tie = mat(0xb5162a, 0.6);
  const trousers = mat(0x5d564c);
  const shoe = mat(0x3e2716, 0.5);
  const skin = mat(0xe2ad8c, 0.7);
  const hair = mat(0xf6f6f2, 0.95);
  const hairShade = mat(0xdedcd4, 0.95);
  const brass = mat(0xb8913e, 0.35, 0.8);
  const lens = new MeshStandardMaterial({ color: 0x9fe8ff, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.55 });
  const goggleLens = new MeshStandardMaterial({ color: 0x3aff6a, emissive: 0x1a8a30, emissiveIntensity: 0.6, roughness: 0.2 });
  const glow = new MeshBasicMaterial({ color: 0x8dff4a });
  const glass = new MeshStandardMaterial({ color: 0xdfffff, roughness: 0.05, transparent: true, opacity: 0.35 });
  const leather = mat(0x5a3a1a, 0.6);
  const paper = mat(0xf6f0dc, 0.95);
  const pen = mat(0x1e3fa0, 0.4);

  const add = (parent: Object3D, geo: ConstructorParameters<typeof Mesh>[0], m: MeshStandardMaterial | MeshBasicMaterial, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const mesh = new Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);

  // Legs: grey-brown trousers, knees a touch bent, scuffed brown shoes.
  for (const s of [-1, 1]) {
    add(g, new CapsuleGeometry(0.075, 0.5, 4, 10), trousers, s * 0.1, 0.42, -0.02, 0.06);
    add(g, new CylinderGeometry(0.058, 0.058, 0.09, 10), s < 0 ? mat(0xefe6cc) : mat(0x6a2c8a), s * 0.1, 0.12, -0.01);
    add(g, box(0.13, 0.09, 0.27), shoe, s * 0.1, 0.045, 0.05);
    add(g, box(0.135, 0.02, 0.28), mat(0x1e140c), s * 0.1, 0.01, 0.05);
    add(g, box(0.06, 0.008, 0.05), mat(0xd8cfb8), s * 0.1, 0.093, 0.1);
    add(g, new SphereGeometry(0.065, 10, 8), shoe, s * 0.1, 0.07, 0.15);
  }

  // Body, a little hunched forward.
  const body = new Group();
  body.position.set(0, 0.78, 0);
  body.rotation.x = 0.05;
  g.add(body);
  // Shirt and bow tie in the open front of the coat.
  add(body, box(0.3, 0.55, 0.22), shirt, 0, 0.32, 0.01);
  for (const s of [-1, 1]) add(body, new ConeGeometry(0.03, 0.06, 6), tie, s * 0.03, 0.55, 0.13, 0, 0, s * Math.PI / 2 + 0.3);
  add(body, new SphereGeometry(0.025, 8, 6), tie, 0, 0.55, 0.14);
  // The coat: two front panels with a gap, the back, lapels, and long tails down to the knees.
  for (const s of [-1, 1]) {
    add(body, box(0.15, 0.62, 0.26), coat, s * 0.16, 0.3, 0);
    add(body, box(0.06, 0.24, 0.02), coatShade, s * 0.08, 0.5, 0.135, 0, 0, s * -0.3);
    add(body, box(0.17, 0.45, 0.03), coat, s * 0.13, -0.2, 0.12, -0.06, 0, s * 0.08);
    add(body, box(0.13, 0.12, 0.02), coatShade, s * 0.16, -0.08, 0.142);
  }
  add(body, box(0.44, 0.6, 0.04), coat, 0, -0.18, -0.13, 0.08);
  add(body, box(0.46, 0.64, 0.04), coat, 0, 0.3, -0.12);
  add(body, box(0.44, 0.12, 0.27), coat, 0, 0.62, 0);
  for (let i = 0; i < 4; i++) add(body, new SphereGeometry(0.014, 8, 6), coatShade, -0.085, 0.4 - i * 0.16, 0.135);
  for (const s of [-1, 1]) add(body, box(0.008, 0.62, 0.01), coatShade, s * 0.075, 0.3, 0.132);
  // Pens in the breast pocket, a name badge, and the stains of a long career.
  add(body, box(0.1, 0.07, 0.02), coatShade, 0.16, 0.42, 0.14);
  for (const [x, m] of [[0.13, pen], [0.16, tie], [0.19, pen]] as const) add(body, new CylinderGeometry(0.008, 0.008, 0.1, 6), m, x, 0.47, 0.14);
  add(body, box(0.08, 0.04, 0.01), mat(0xe8d36a, 0.4, 0.5), -0.16, 0.42, 0.14);
  add(body, new SphereGeometry(0.05, 8, 6), stain, -0.17, 0.1, 0.13).scale.set(1.3, 0.8, 0.25);
  add(body, new SphereGeometry(0.04, 8, 6), stain, 0.12, -0.3, 0.135).scale.set(1, 1.4, 0.25);
  add(body, new SphereGeometry(0.06, 8, 6), scorch, 0.17, -0.45, 0.13).scale.set(1, 0.7, 0.2);

  // Left arm: down and forward, holding up a bubbling green flask.
  const armL = new Group();
  armL.position.set(-0.25, 0.58, 0);
  armL.rotation.set(-0.9, 0, 0.15);
  body.add(armL);
  add(armL, new CapsuleGeometry(0.06, 0.42, 4, 10), coat, 0, -0.25, 0);
  add(armL, new CylinderGeometry(0.07, 0.065, 0.06, 10), coatShade, 0, -0.47, 0);
  add(armL, new SphereGeometry(0.05, 10, 8), skin, 0, -0.53, 0);
  const flask = new Group();
  flask.position.set(0, -0.6, 0.02);
  flask.rotation.x = 0.9;
  armL.add(flask);
  const bubbles: Mesh[] = [];
  if (pint) {
    // A pint of golden lager with a creamy head.
    const lager = new MeshStandardMaterial({ color: 0xe0a024, emissive: 0x6a3a00, emissiveIntensity: 0.35, roughness: 0.2, transparent: true, opacity: 0.9 });
    const pintGlass = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.25 });
    add(flask, new CylinderGeometry(0.046, 0.038, 0.15, 16), lager, 0, 0.0, 0);
    add(flask, new CylinderGeometry(0.048, 0.046, 0.025, 16), mat(0xfff4dc, 0.9), 0, 0.085, 0);
    add(flask, new CylinderGeometry(0.052, 0.042, 0.17, 16, 1, true), pintGlass, 0, 0.01, 0);
  } else {
    add(flask, new SphereGeometry(0.07, 14, 10), glass, 0, 0.0, 0);
    add(flask, new SphereGeometry(0.06, 14, 10), glow, 0, -0.01, 0).scale.y = 0.75;
    add(flask, new CylinderGeometry(0.02, 0.025, 0.1, 10), glass, 0, 0.1, 0);
    add(flask, new CylinderGeometry(0.024, 0.024, 0.03, 10), mat(0x8a5a2a), 0, 0.16, 0);
    for (let i = 0; i < 4; i++) bubbles.push(add(flask, new SphereGeometry(0.012 + i * 0.004, 6, 5), glow, 0, 0.17, 0));
  }

  // Right arm: raised high, waving you over (a pivot at the shoulder, named for the game to swing).
  const wave = new Group();
  wave.name = 'wave';
  wave.position.set(0.25, 0.58, 0);
  body.add(wave);
  add(wave, new CapsuleGeometry(0.06, 0.42, 4, 10), coat, 0, 0.25, 0);
  add(wave, new CylinderGeometry(0.07, 0.065, 0.06, 10), coatShade, 0, 0.47, 0);
  add(wave, new SphereGeometry(0.05, 10, 8), skin, 0, 0.54, 0);
  for (let i = 0; i < 4; i++) add(wave, new CapsuleGeometry(0.012, 0.05, 3, 6), skin, -0.03 + i * 0.02, 0.6, 0);

  // Head: thin face, big nose, bald crown, wild white hair everywhere else.
  const head = new Group();
  head.position.set(0, 0.8, 0.03);
  head.rotation.x = -0.2;
  body.add(head);
  add(head, new CylinderGeometry(0.045, 0.05, 0.1, 10), skin, 0, -0.08, 0);
  add(head, new SphereGeometry(0.12, 18, 14), skin, 0, 0.06, 0).scale.set(0.92, 1.1, 1);
  add(head, new ConeGeometry(0.028, 0.08, 8), skin, 0, 0.05, 0.13, Math.PI / 2 + 0.25);
  for (const s of [-1, 1]) {
    add(head, new SphereGeometry(0.03, 8, 6), skin, s * 0.115, 0.05, 0).scale.set(0.5, 1, 0.8);
    // Round glasses, and bushy white brows above them.
    add(head, new TorusGeometry(0.032, 0.006, 6, 16), brass, s * 0.045, 0.08, 0.112);
    add(head, new SphereGeometry(0.03, 10, 8), lens, s * 0.045, 0.08, 0.11).scale.z = 0.25;
    add(head, new SphereGeometry(0.03, 8, 6), hair, s * 0.045, 0.123, 0.106, 0, 0, s * -0.35).scale.set(1.2, 0.45, 0.5);
    add(head, new ConeGeometry(0.012, 0.035, 5), hair, s * 0.078, 0.135, 0.1, 0, 0, s * -1.1);
  }
  add(head, box(0.03, 0.006, 0.006), brass, 0, 0.08, 0.115);
  // A bushy drooping moustache and a mouth open mid-shout.
  add(head, new SphereGeometry(0.05, 12, 8), hair, 0, 0.012, 0.108).scale.set(1.35, 0.5, 0.5);
  for (const s of [-1, 1]) {
    add(head, new SphereGeometry(0.025, 8, 6), hair, s * 0.055, -0.012, 0.1).scale.set(0.8, 1.4, 0.7);
    add(head, new ConeGeometry(0.014, 0.04, 6), hairShade, s * 0.062, -0.04, 0.098, Math.PI, 0, s * 0.2);
  }
  add(head, box(0.04, 0.015, 0.01), mat(0x5a1a1a), 0, -0.03, 0.11);
  // Brass goggles with green lenses pushed up on the forehead, on a leather strap.
  add(head, new TorusGeometry(0.123, 0.01, 6, 24), leather, 0, 0.15, 0, Math.PI / 2 - 0.3);
  for (const s of [-1, 1]) {
    add(head, new CylinderGeometry(0.035, 0.038, 0.04, 14), brass, s * 0.05, 0.17, 0.1, Math.PI / 2 - 0.5);
    add(head, new CylinderGeometry(0.03, 0.03, 0.01, 14), goggleLens, s * 0.05, 0.181, 0.118, Math.PI / 2 - 0.5);
  }
  // The hair: a soft wild halo of white clumps round the sides and back of the bald dome,
  // two layers deep, plus flyaway wisps. Each clump sits off a pivot so it jitters.
  const tufts: Mesh[] = [];
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const clump = (a: number, r: number, y: number, size: number, m: MeshStandardMaterial) => {
    const pivot = new Group();
    pivot.position.set(Math.cos(a) * r * 0.6, y, -Math.sin(a) * r * 0.6 - 0.01);
    head.add(pivot);
    const t = add(pivot, new SphereGeometry(size, 10, 8), m, Math.cos(a) * r * 0.4, 0, -Math.sin(a) * r * 0.4);
    t.scale.set(1, 0.85 + rand() * 0.4, 1);
    t.userData.base = rand() * 6;
    tufts.push(t);
  };
  // Side and back only: angles from just behind the temples round the back of the head.
  for (let i = 0; i < 9; i++) clump(-0.15 * Math.PI + (i / 8) * Math.PI * 1.3, 0.12, 0.05 + rand() * 0.08, 0.045 + rand() * 0.015, i % 3 ? hair : hairShade);
  for (let i = 0; i < 11; i++) clump(-0.2 * Math.PI + (i / 10) * Math.PI * 1.4 + (rand() - 0.5) * 0.15, 0.17, 0.03 + rand() * 0.14, 0.038 + rand() * 0.02, i % 4 ? hair : hairShade);
  for (let i = 0; i < 9; i++) {
    const a = -0.2 * Math.PI + rand() * Math.PI * 1.4;
    const len = 0.06 + rand() * 0.06;
    const pivot = new Group();
    pivot.position.set(Math.cos(a) * 0.15, 0.08 + rand() * 0.12, -Math.sin(a) * 0.15 - 0.01);
    pivot.quaternion.setFromUnitVectors(UP, out.set(Math.cos(a), 0.6 + rand(), -Math.sin(a)).normalize());
    head.add(pivot);
    const t = add(pivot, new CapsuleGeometry(0.008, len, 3, 5), hair, 0, len / 2, 0);
    t.userData.base = rand() * 6;
    tufts.push(t);
  }

  // His kit at his feet: an open doctor's bag, a rack of glowing test tubes, scattered notes.
  add(g, box(0.38, 0.22, 0.2), leather, -0.5, 0.11, 0.15, 0, 0.4);
  add(g, new TorusGeometry(0.07, 0.012, 6, 12, Math.PI), brass, -0.5, 0.23, 0.15, 0, 0.4);
  add(g, box(0.3, 0.04, 0.1), mat(0x6b4a2a), 0.45, 0.12, 0.25, 0, -0.3);
  for (let i = 0; i < 5; i++) {
    const x = 0.45 + (i - 2) * 0.055 * Math.cos(0.3);
    const z = 0.25 + (i - 2) * 0.055 * Math.sin(0.3);
    add(g, new CylinderGeometry(0.014, 0.014, 0.16, 8), glass, x, 0.17, z);
    add(g, new CylinderGeometry(0.012, 0.012, 0.07 + (i % 3) * 0.02, 8), i % 2 ? glow : mat(0xff5aa0), x, 0.12, z);
  }
  for (let i = 0; i < 4; i++) add(g, box(0.21, 0.004, 0.29), paper, -0.15 + i * 0.18, 0.004 + i * 0.001, 0.45 + (i % 2) * 0.12, 0, i * 0.7);

  g.userData.anim = { tufts, bubbles, body, wave };
  return g;
}

/** Bring the scientist to life: hair jittering, bubbles rising in the flask, a nervous bob, and the waving arm. */
export function animateScientist(g: Group, t: number): void {
  const a = g.userData.anim as { tufts: Mesh[]; bubbles: Mesh[]; body: Group; wave: Group } | undefined;
  if (!a) return;
  for (const tuft of a.tufts) {
    const ph = tuft.userData.base as number;
    tuft.rotation.x = Math.sin(t * 9 + ph) * 0.12;
    tuft.rotation.z = Math.cos(t * 7 + ph) * 0.12;
  }
  a.bubbles.forEach((b, i) => {
    const u = (t * 0.8 + i / a.bubbles.length) % 1;
    b.position.set(Math.sin(i * 2 + t * 3) * 0.015, 0.06 + u * 0.18, 0);
    b.visible = u < 0.9;
  });
  a.body.position.y = 0.78 + Math.abs(Math.sin(t * 4)) * 0.02;
  a.wave.rotation.z = -0.25 + Math.sin(t * 6) * 0.45;
}
