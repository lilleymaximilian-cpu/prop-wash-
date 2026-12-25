import { CanvasTexture, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type Object3D } from 'three';
import type { StaticBuilder } from '../builder';
import { onTarmac } from '../roads';

/**
 * The street round Spoons, after a night-time photo of the real thing: built in
 * Spoons' own frame (its front faces local −Z, the avenue's kerb is at
 * z = −16.7, ground at y = 0).
 *
 *  - On the viewer's right (local −X): a three-storey sandstone building of
 *    big ashlar blocks, sash windows with pale stone sills, a dark door and a
 *    notice case at street level, a downpipe, and a bright LED lamp on a wall
 *    bracket high on its corner by Spoons.
 *  - On the viewer's left (local +X): a two-storey cream-rendered building
 *    with a round-arched doorway in a stone surround, sash windows, quoins up
 *    the corner, cornice bands and a slate roof with a chimney.
 *  - Out front: the pavement carried right up to the buildings, black
 *    bollards, a tall LED street lamp, a NO ENTRY sign on a pole at each end
 *    of the frontage, and double yellow lines along the kerb.
 */

const STONE = 0xb39a74;
const SILL = 0xd8ccb0;
const RENDER = 0xe9e2cf;
const RENDER_DARK = 0xcfc6b0;
const SLATE = 0x3e4148;
const SASH = 0xf0ece2;
const GLASS = 0x1c242c;
const LIT_GLASS = 0xe8b860;
const DOOR = 0x2e2018;
const IRON = 0x1c1d20;
const POLE = 0x8e9296;
const PAVE = 0x9c9a92;
const YELLOW = 0xf2c21a;
const nc = { collide: false };

const FRONT = -10.15; // the buildings' front faces, in line with Spoons
const KERB = -14.7; // the avenue's kerb (the road here is 11 m wide)
const PAVE_TOP = 0.29; // the pavement's surface

// The two neighbours' footprints (x0..x1, z from FRONT back to BACK).
const RIGHT = { x0: -19.9, x1: -11.45, h: 10.6 }; // (no wider: the side road's pavement comes round it)
const LEFT = { x0: 11.45, x1: 21.6, h: 7.2 };
const BACK = 6;

/** Big sandstone blocks: courses of slightly different tones with thin dark joints, a little weathering low down. */
function ashlar(w: number, h: number): CanvasTexture {
  const ppm = 40;
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * ppm);
  cv.height = Math.round(h * ppm);
  const g = cv.getContext('2d')!;
  g.fillStyle = '#6e604c';
  g.fillRect(0, 0, cv.width, cv.height);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tones = ['#c2aa84', '#b49c76', '#bca27a', '#a89070', '#c8b08a', '#b09672', '#ac946e'];
  let row = 0;
  for (let y = 0; y < cv.height; row++) {
    const ch = Math.round((row % 3 === 0 ? 0.36 : 0.3) * ppm);
    for (let x = -Math.round(rnd() * 30); x < cv.width; ) {
      const cw = Math.round((0.7 + rnd() * 0.5) * ppm);
      g.fillStyle = tones[Math.floor(rnd() * tones.length)]!;
      g.fillRect(x + 1, y + 1, cw - 2, ch - 2);
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(x + 1, y + ch - 4, cw - 2, 3);
      x += cw;
    }
    y += ch;
  }
  // Grime: darker towards the pavement.
  const grime = g.createLinearGradient(0, cv.height, 0, cv.height - 1.6 * ppm);
  grime.addColorStop(0, 'rgba(40,32,22,0.35)');
  grime.addColorStop(1, 'rgba(40,32,22,0)');
  g.fillStyle = grime;
  g.fillRect(0, cv.height - 1.6 * ppm, cv.width, 1.6 * ppm);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export function buildForumStreet(b: StaticBuilder): Object3D[] {
  const out: Object3D[] = [];
  const glow = b.sibling(71);
  const yUp = new Vector3(0, 1, 0);
  /** A textured face: w × h, its middle at (x, y, z), turned `yaw` radians from facing +Z. */
  const face = (tex: CanvasTexture, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshLambertMaterial({ map: tex }));
    m.position.copy(b.toWorld(x, y, z));
    m.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(yUp, yaw));
    m.receiveShadow = true;
    m.updateMatrixWorld(true);
    out.push(m);
  };
  /** A sash window on a front face at `z`: frame, glazing bars, a sill below and a lintel above. */
  const sash = (x: number, y: number, z: number, w: number, h: number, lit: boolean, sill = SILL) => {
    b.box(x, y, z - 0.03, w + 0.14, h + 0.14, 0.06, SASH, nc);
    (lit ? glow : b).box(x, y, z - 0.065, w, h, 0.02, lit ? LIT_GLASS : GLASS, nc);
    b.box(x, y, z - 0.08, w, 0.05, 0.03, SASH, nc); // meeting rail
    b.box(x, y, z - 0.08, 0.04, h, 0.03, SASH, nc);
    b.box(x, y - h / 2 - 0.12, z - 0.09, w + 0.3, 0.1, 0.18, sill, nc); // sill
    b.box(x, y + h / 2 + 0.16, z - 0.04, w + 0.3, 0.2, 0.08, sill, nc); // lintel
  };

  // ---- The pavement, carried right up to the buildings ----
  const pz0 = KERB; // the pavement runs all the way out to the kerb
  // Towards each end the junction's corner cuts across it, and the road's own pavement takes over round the bend.
  const onRoad = (x: number, z: number, near = 0) => {
    const w = b.toWorld(x, 0, z);
    return onTarmac(w.x, w.z, near);
  };
  const inRoad = (x: number, z: number) => onRoad(x, z);
  let from = RIGHT.x0;
  let to = LEFT.x1;
  while (from < 0 && inRoad(from, pz0 + 0.06)) from += 0.1;
  while (to > 0 && inRoad(to, pz0 + 0.06)) to -= 0.1;
  b.box((from + to) / 2, PAVE_TOP / 2, (FRONT + pz0) / 2, to - from, PAVE_TOP, FRONT - pz0 + 0.02, PAVE);
  for (const [a, e] of [[RIGHT.x0, from], [to, LEFT.x1]] as const) {
    const n = Math.ceil((e - a) / 0.3);
    for (let i = 0; i < n; i++) {
      const x = a + ((i + 0.5) * (e - a)) / n;
      let z = pz0;
      while (z < FRONT && (inRoad(x - 0.16, z - 0.1) || inRoad(x + 0.16, z - 0.1))) z += 0.1;
      if (z < FRONT) b.box(x, PAVE_TOP / 2 - 0.01, (FRONT + z) / 2, (e - a) / n, PAVE_TOP - 0.02, FRONT - z, PAVE, nc);
    }
  }
  // And down the side of the end building, out to the back of the side road's pavement.
  for (let z = FRONT - 1.5; z < BACK; z += 0.5) {
    let x = RIGHT.x0;
    while (x > RIGHT.x0 - 5 && !onRoad(x, z + 0.25, 1.2)) x -= 0.1;
    if (x < RIGHT.x0) b.box((x + RIGHT.x0) / 2, PAVE_TOP / 2 - 0.015, z + 0.25, RIGHT.x0 - x, PAVE_TOP - 0.03, 0.5, PAVE, nc);
  }
  for (let x = from + 0.6; x < to; x += 0.9) b.box(x, PAVE_TOP + 0.002, (FRONT + pz0) / 2, 0.02, 0.004, FRONT - pz0, 0x7e7c76, nc);
  for (let z = pz0 + 0.6; z < FRONT; z += 0.6) b.box((from + to) / 2, PAVE_TOP + 0.002, z, to - from, 0.004, 0.02, 0x7e7c76, nc);
  // A granite kerb along the road edge.
  b.box((from + to) / 2, PAVE_TOP / 2, KERB + 0.1, to - from, PAVE_TOP + 0.01, 0.2, 0xb4b2aa, nc);
  // Double yellow lines in the road along the kerb.
  for (const z of [KERB - 0.2, KERB - 0.42]) b.box((from + to) / 2, 0.17, z, to - from, 0.07, 0.1, YELLOW, nc);

  // ---- Right of Spoons (−X): the sandstone building ----
  {
    const { x0, x1, h } = RIGHT;
    const w = x1 - x0;
    const cx = (x0 + x1) / 2;
    b.box(cx, h / 2, (FRONT + BACK) / 2, w, h, BACK - FRONT, STONE);
    face(ashlar(w, h), w, h, cx, h / 2, FRONT - 0.012, Math.PI);
    face(ashlar(BACK - FRONT, h), BACK - FRONT, h, x0 - 0.012, h / 2, (FRONT + BACK) / 2, -Math.PI / 2);
    // A plain coping along the top, and a string course between floors.
    b.box(cx, h + 0.15, FRONT + 0.1, w + 0.2, 0.3, 0.5, SILL, nc);
    b.box(cx, 3.35, FRONT - 0.05, w, 0.18, 0.12, SILL, nc);
    // Upper floors: three tall sash windows each, a couple lit.
    for (const [y, lit] of [[4.9, [false, true, false]], [8.1, [false, false, true]]] as const)
      [-13.35, -15.85, -18.35].forEach((x, i) => sash(x, y, FRONT, 1.15, 1.8, lit[i]!));
    // Street level: a dark panelled door by Spoons, a window, and a glass-fronted notice case.
    b.box(-12.75, 1.25, FRONT - 0.05, 1.3, 2.5, 0.1, SILL, nc);
    b.box(-12.75, 1.15, FRONT - 0.1, 1.05, 2.3, 0.04, DOOR, nc);
    for (const y of [0.6, 1.6]) b.box(-12.75, y, FRONT - 0.13, 0.8, 0.7, 0.02, 0x3a2a20, nc);
    b.box(-12.4, 1.15, FRONT - 0.15, 0.05, 0.05, 0.05, 0xc8a040, nc); // handle
    sash(-15.55, 1.75, FRONT, 1.8, 1.6, true);
    b.box(-18.35, 1.6, FRONT - 0.06, 1.2, 1.5, 0.12, IRON, nc); // notice case
    glow.box(-18.35, 1.6, FRONT - 0.13, 1.04, 1.34, 0.01, 0xd8d4c4, nc);
    // A black cast-iron downpipe down the corner by Spoons.
    b.rod(-11.65, h / 2, FRONT - 0.12, 0.05, h, IRON, nc);
    // The bright LED lamp on a wall bracket high on the corner, lighting the pavement.
    b.box(-11.95, 8.9, FRONT - 0.35, 0.08, 0.08, 0.7, IRON, nc);
    b.box(-11.95, 8.75, FRONT - 0.1, 0.2, 0.4, 0.06, IRON, nc);
    b.box(-11.95, 8.82, FRONT - 0.78, 0.34, 0.12, 0.42, 0x2a2c30, nc);
    glow.box(-11.95, 8.755, FRONT - 0.78, 0.28, 0.02, 0.34, 0xffffff, nc);
    // A small black sign plate under the lamp.
    b.box(-12.0, 6.4, FRONT - 0.04, 0.9, 0.5, 0.04, IRON, nc);
  }

  // ---- Left of Spoons (+X): the cream rendered building ----
  {
    const { x0, x1, h } = LEFT;
    const w = x1 - x0;
    const cx = (x0 + x1) / 2;
    const d = BACK - FRONT;
    b.box(cx, h / 2, (FRONT + BACK) / 2, w, h, d, RENDER);
    // Plinth, cornice bands and quoins up the outer corner.
    b.box(cx, 0.3, FRONT - 0.04, w, 0.6, 0.08, RENDER_DARK, nc);
    b.box(cx, 3.4, FRONT - 0.06, w, 0.2, 0.14, RENDER_DARK, nc);
    b.box(cx, h - 0.15, FRONT - 0.12, w + 0.1, 0.3, 0.26, RENDER_DARK, nc);
    for (let y = 0.6, i = 0; y < h - 0.4; y += 0.45, i++) {
      b.box(x1 - (i % 2 ? 0.3 : 0.2), y + 0.2, FRONT - 0.03, i % 2 ? 0.6 : 0.4, 0.4, 0.06, RENDER_DARK, nc);
      b.box(x1 + 0.03, y + 0.2, FRONT + (i % 2 ? 0.3 : 0.2), 0.06, 0.4, i % 2 ? 0.6 : 0.4, RENDER_DARK, nc);
    }
    // A round-arched doorway towards the outer corner: stone surround, keystone, dark recess, a lantern over it.
    const ax = 19.6;
    b.box(ax, 1.4, FRONT - 0.04, 2.2, 2.8, 0.08, RENDER_DARK, nc);
    b.rod(ax, 2.8, FRONT - 0.05, 1.1, 0.1, RENDER_DARK, { ...nc, pitchDeg: 90 });
    b.box(ax, 1.4, FRONT - 0.09, 1.6, 2.8, 0.04, 0x241c16, nc);
    b.rod(ax, 2.8, FRONT - 0.1, 0.8, 0.04, 0x241c16, { ...nc, pitchDeg: 90 });
    b.box(ax, 3.62, FRONT - 0.12, 0.26, 0.34, 0.1, SILL, nc); // keystone
    b.box(ax, 1.2, FRONT - 0.12, 1.3, 2.3, 0.03, DOOR, nc);
    glow.box(ax, 3.1, FRONT - 0.12, 0.9, 0.35, 0.01, LIT_GLASS, nc); // fanlight
    // Street-level windows and the first floor's sashes.
    sash(13.2, 1.8, FRONT, 1.5, 1.6, true, RENDER_DARK);
    sash(16.4, 1.8, FRONT, 1.5, 1.6, false, RENDER_DARK);
    [13.2, 16.4, 19.6].forEach((x, i) => sash(x, 5.2, FRONT, 1.1, 1.6, i === 1, RENDER_DARK));
    // A slate roof sloping up from the front, with a chimney stack on the party wall.
    const pitch = 34;
    const run = 4.2;
    const rise = Math.tan((pitch * Math.PI) / 180) * run;
    b.box(cx, h + rise / 2, FRONT + run / 2, w + 0.3, 0.16, run / Math.cos((pitch * Math.PI) / 180), SLATE, { pitchDeg: -pitch, collide: false });
    b.box(cx, h + rise / 2 - 0.4, FRONT + run / 2 + 0.1, w, rise - 0.4, run - 0.2, RENDER, nc); // filling under the roof
    b.box(cx, h + rise + 0.05, FRONT + run, w + 0.3, 0.12, 0.3, 0x2e3036, nc); // ridge
    b.box(cx, h + rise / 2, FRONT + run + 0.1 + (d - run) / 2, w, rise, d - run - 0.2, RENDER, nc); // flat roofed back
    b.box(x0 + 0.6, h + rise + 0.7, FRONT + run, 0.9, 1.6, 0.7, 0x8a5a44, nc);
    for (const dx of [-0.2, 0.2]) b.rod(x0 + 0.6 + dx, h + rise + 1.65, FRONT + run, 0.09, 0.3, 0xa0583a, nc);
    // A small hanging sign over the door.
    b.box(ax - 1.4, 3.0, FRONT - 0.5, 0.06, 0.06, 0.9, IRON, nc);
    b.box(ax - 1.4, 2.62, FRONT - 0.7, 0.04, 0.6, 0.5, 0x2a3e5a, nc);
  }

  // ---- Out front: bollards, a tall LED street lamp and the NO ENTRY signs ----
  for (const x of [-4.2, 4.2]) {
    b.rod(x, PAVE_TOP + 0.5, KERB + 0.35, 0.08, 1.0, IRON);
    b.rod(x, PAVE_TOP + 1.02, KERB + 0.35, 0.095, 0.05, 0xc8a040, nc);
  }
  {
    const lx = 13.0;
    const lz = KERB + 0.4;
    b.rod(lx, PAVE_TOP + 3.3, lz, 0.07, 6.6, POLE);
    b.rod(lx, PAVE_TOP + 0.4, lz, 0.11, 0.8, POLE, nc); // base
    b.box(lx, PAVE_TOP + 6.55, lz - 0.45, 0.07, 0.07, 0.9, POLE, nc); // arm out over the road
    b.box(lx, PAVE_TOP + 6.55, lz - 1.05, 0.32, 0.1, 0.62, 0x5a5e62, nc); // head
    glow.box(lx, PAVE_TOP + 6.495, lz - 1.05, 0.26, 0.02, 0.52, 0xffffff, nc);
  }
  for (const at of [-11.9, 11.9]) {
    let sx = at;
    while (Math.abs(sx) > 5 && inRoad(sx, KERB - 0.1)) sx -= Math.sign(sx) * 0.2;
    const sz = KERB + 0.3;
    const y = PAVE_TOP + 2.25;
    b.rod(sx, PAVE_TOP + 1.25, sz, 0.035, 2.5, POLE);
    b.rod(sx, y, sz, 0.32, 0.03, 0xe2e2e0, { ...nc, pitchDeg: 90 }); // white rim
    b.rod(sx, y, sz - 0.02, 0.3, 0.03, 0xd01a1a, { ...nc, pitchDeg: 90 }); // red disc
    b.box(sx, y, sz - 0.045, 0.42, 0.09, 0.02, 0xffffff, nc); // white bar
    b.rod(sx, y, sz + 0.025, 0.31, 0.02, 0x8a8e92, { ...nc, pitchDeg: 90 }); // plain back
    for (const dy of [-0.18, 0.18]) b.box(sx, y + dy, sz + 0.03, 0.09, 0.04, 0.05, POLE, nc); // clips
  }

  const lamps = glow.build();
  lamps.material = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false });
  lamps.castShadow = false;
  lamps.receiveShadow = false;
  out.push(lamps);
  return out;
}
