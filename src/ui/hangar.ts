import { dropEveryday } from '../strike/everydayCars';
import { dropTownCar } from '../strike/townCar';
import { DEFAULT_LOADOUT, type FinishId, type Loadout, type OpticId, type WeaponId } from '../strike/loadout';
import { bakedRifle, lit, looseMag, mergeByMaterial } from '../strike/rifle';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  DoubleSide,
  Fog,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  SpotLight,
  Box3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  Group as GroupClass,
  type Group,
  type Material,
  type WebGLRenderer,
} from 'three';

/** How big the drone is drawn in the Hangar, across its widest side (m in the preview scene). */
const SHOW_SIZE = 1.15;
/** The same for a car, which is parked on the turntable rather than hovering. */
const PARKED_SIZE = 1.6;
/** The rifle in the Armoury, end to end. */
const RIFLE_SIZE = 2.3;
/** Height of the turntable's top surface. */
const PLINTH_TOP = -0.44;

/**
 * The drone on a turntable, drawn full-screen behind the Hangar menu page
 * (the menu sits on the left; the camera's view is shifted so the drone sits
 * on the right).
 */
export class Hangar {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(32, 1, 0.05, 50);
  private model: Group | null = null;
  private spin = 0.6;
  /** Height a parked car sits at, or null for a hovering drone. */
  private parkedY: number | null = null;
  private readonly size = new Vector3();
  /** Showing the rifle (Armoury): bigger, turning slowly side-on to side-on. */
  private rifle = false;
  private readonly dust: Points;
  private readonly armoury = new GroupClass();
  private readonly bay = new GroupClass();
  private readonly plinth: Mesh;
  private readonly shaft: Mesh;

  constructor() {
    // The room both pages share: a dark concrete floor and one hard white light from above.
    const BG = 0x090a0c;
    this.scene.background = new Color(BG);
    this.scene.fog = new Fog(BG, 5, 17);
    this.scene.add(new HemisphereLight(0xb8c4d0, 0x0c0d10, 0.9));
    const floorY = PLINTH_TOP - 0.08;
    const floor = new Mesh(new PlaneGeometry(40, 60), new MeshLambertMaterial({ color: 0x1a1c1f }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, floorY, -12);
    this.bay.add(floor);
    const COLD = 0xcfe0ee;
    const lamp = new MeshBasicMaterial({ color: COLD });
    const metal = new MeshLambertMaterial({ color: 0x24272b });
    const dark = new MeshLambertMaterial({ color: 0x15171a });
    const armoury = this.armoury;
    // The Hangar: a big aircraft hangar instead, with arched roof ribs, high-bay
    // lamps, a painted pad under the turntable, tool chests along the walls and
    // the bay door open on the night airfield.
    const bay = this.bay;
    const rib = new BoxGeometry(0.25, 0.25, 0.25);
    for (let k = 0; k < 7; k++) {
      const z = 2 - k * 3.4;
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI;
        const r = new Mesh(rib, metal);
        r.position.set(Math.cos(a) * 6, floorY + Math.sin(a) * 5.5, z);
        r.scale.set(2.8, 1, 1);
        r.rotation.z = a + Math.PI / 2;
        bay.add(r);
      }
      const hb = new Mesh(new CylinderGeometry(0.28, 0.4, 0.18, 16), dark);
      hb.position.set(0, floorY + 5.1, z);
      const glowDisc = new Mesh(new CylinderGeometry(0.26, 0.26, 0.02, 16), lamp);
      glowDisc.position.set(0, floorY + 5.0, z);
      bay.add(hb, glowDisc);
    }
    for (const sx of [-1, 1]) {
      const side = new Mesh(new BoxGeometry(0.2, 5, 26), new MeshLambertMaterial({ color: 0x1c1f23 }));
      side.position.set(sx * 6, floorY + 2.5, -9);
      bay.add(side);
      for (let k = 0; k < 5; k++) {
        const chest = new Mesh(new BoxGeometry(0.6, 1 + (k % 2) * 0.3, 1.1), new MeshLambertMaterial({ color: k % 2 ? 0x5a1616 : 0x2a2d31 }));
        chest.position.set(sx * 5.4, floorY + chest.geometry.parameters.height / 2, 0.5 - k * 3.2);
        bay.add(chest);
      }
    }
    // Pad markings: a yellow ring and centre lines.
    const yel = new MeshBasicMaterial({ color: 0x8a7420 });
    const padRing = new Mesh(new CylinderGeometry(2.3, 2.3, 0.004, 64, 1, true), yel);
    padRing.position.y = floorY + 0.004;
    bay.add(padRing);
    for (const sx of [-1, 1]) {
      const ln = new Mesh(new BoxGeometry(0.12, 0.004, 20), yel);
      ln.position.set(sx * 3.2, floorY + 0.004, -8);
      bay.add(ln);
    }
    // The open bay door: night sky and a line of runway lights.
    const sky = new Mesh(new PlaneGeometry(12, 5.5), new MeshBasicMaterial({ color: 0x0d1724, fog: false }));
    sky.position.set(0, floorY + 2.75, -21);
    bay.add(sky);
    const rl = new BoxGeometry(0.08, 0.08, 0.08);
    for (let i = 0; i < 14; i++) for (const sx of [-1, 1]) {
      const l = new Mesh(rl, new MeshBasicMaterial({ color: i % 2 ? 0xffb24a : 0xdfe9f2, fog: false }));
      l.position.set(sx * (0.6 + i * 0.35), floorY + 0.4, -20.9);
      bay.add(l);
    }
    this.scene.add(armoury, bay);
    // A hard white light from above on the bench, with a faint shaft and pool.
    const shaft = this.shaft = new Mesh(
      new ConeGeometry(1.4, 5, 48, 1, true),
      new MeshBasicMaterial({ color: 0xdfe9f2, transparent: true, opacity: 0.035, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }),
    );
    shaft.position.set(0, PLINTH_TOP + 2.5, 0);
    this.scene.add(shaft);
    const spot = new SpotLight(0xf2f6fa, 45, 12, 0.42, 0.55, 1.2);
    spot.position.set(0, 4.5, 0.5);
    spot.target.position.set(0, 0, 0);
    this.scene.add(spot, spot.target);
    const dust = new BufferGeometry();
    const pts = new Float32Array(160 * 3);
    for (let i = 0; i < 160; i++) {
      pts[i * 3] = (Math.random() - 0.5) * 2.6;
      pts[i * 3 + 1] = PLINTH_TOP + Math.random() * 3.5;
      pts[i * 3 + 2] = (Math.random() - 0.5) * 2.6;
    }
    dust.setAttribute('position', new BufferAttribute(pts, 3));
    this.dust = new Points(dust, new PointsMaterial({ color: 0xe8eef4, size: 0.008, transparent: true, opacity: 0.45, blending: AdditiveBlending, depthWrite: false }));
    this.scene.add(this.dust);
    const key = new DirectionalLight(0xffffff, 2.6);
    key.position.set(-2, 3, 3);
    const rim = new DirectionalLight(0x9fb8cc, 1.2);
    rim.position.set(2, 1.5, -3);
    this.scene.add(key, rim);
    this.plinth = new Mesh(new CylinderGeometry(1.25, 1.35, 0.08, 64), new MeshLambertMaterial({ color: 0x1d1f22 }));
    this.plinth.position.y = PLINTH_TOP - 0.04;
    this.scene.add(this.plinth);
    this.camera.position.set(0, 0.85, 4.2);
    this.camera.lookAt(0, -0.1, 0);
  }

  /**
   * Fit out the armoury, the first time it's opened: a strongroom with the
   * game's own guns hung on a slatted steel wall and standing in lit racks
   * down both sides, and a steel bench under the gun you're working on with
   * magazines and rounds laid out on it. Merged into a few pieces.
   */
  private fitArmoury(): void {
    const room = new GroupClass();
    const floorY = PLINTH_TOP - 0.95;
    const paint = (color: number, roughness: number, metalness: number): MeshStandardMaterial => {
      const m = new MeshStandardMaterial({ color, roughness, metalness });
      lit(m);
      return m;
    };
    const steel = paint(0x191b1f, 0.46, 0.6), black = paint(0x0e0f12, 0.6, 0.4), bare = paint(0x5b5f64, 0.36, 0.85);
    const mat = paint(0x17191b, 0.9, 0), olive = paint(0x3a3f2c, 0.75, 0);
    const lamp = new MeshBasicMaterial({ color: 0xe4eefa, toneMapped: false });
    const box = (m: Material, w: number, h: number, d: number, x: number, y: number, z: number): Mesh => {
      const b = new Mesh(new BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      room.add(b);
      return b;
    };
    // Light falling away below a strip: brightest at its top edge, gone by the bottom.
    const glows: { w: number; h: number; x: number; y: number; z: number; ry: number }[] = [];
    const KINDS: [WeaponId, OpticId][] = [['carbine', 'holo'], ['sniper', 'sniper'], ['battle', 'acog'], ['smg', 'reddot'], ['lmg', 'holo'], ['shotgun', 'reddot']];
    const FINISH: FinishId[] = ['black', 'silver', 'black', 'fde', 'black', 'od'];
    const gun = (n: number, x: number, y: number, z: number, scale: number, upright: number): void => {
      const [kind, sight] = KINDS[n % KINDS.length]!;
      const g = bakedRifle({ ...DEFAULT_LOADOUT, gun: kind, optic: sight, finish: FINISH[(n * 5 + (n >> 2)) % FINISH.length]!, muzzle: n % 3 ? 'brake' : 'suppressor', torch: 'none' }).group;
      for (const c of [...g.children]) if (c instanceof Mesh && c.castShadow) g.remove(c); // the plain copy that only casts a shadow
      const hold = new GroupClass();
      g.position.z = kind === 'smg' ? -0.02 : 0.22;
      hold.add(g);
      hold.scale.setScalar(scale);
      if (upright) hold.rotation.set(Math.PI / 2, 0, (upright * Math.PI) / 2, 'YXZ');
      else hold.rotation.y = Math.PI / 2;
      hold.position.set(x, y, z);
      room.add(hold);
    };
    // Back wall: slats with a shadow gap between, three rows of guns on pegs, a strip light over each.
    const back = -4.6;
    box(black, 11, 5.6, 0.1, 0, floorY + 2.8, back - 0.12);
    for (let k = 0; k < 15; k++) box(steel, 10.6, 0.31, 0.06, 0, floorY + 0.35 + k * 0.345, back);
    for (let row = 0; row < 3; row++) {
      const y = floorY + 1.3 + row * 0.98;
      box(black, 9.6, 0.05, 0.2, 0, y + 0.5, back + 0.12);
      box(lamp, 9.5, 0.014, 0.05, 0, y + 0.47, back + 0.17);
      glows.push({ w: 9.6, h: 0.86, x: 0, y: y + 0.03, z: back + 0.035, ry: 0 });
      for (let i = 0; i < 4; i++) {
        const x = -3.55 + i * 2.35;
        gun(row * 4 + i + row, x, y, back + 0.22, 1.5, 0);
        for (const s of [-0.3, 0.26]) box(bare, 0.025, 0.025, 0.2, x + s, y + 0.03, back + 0.12);
      }
    }
    // Down each side: open steel racks, a strip light up each post, rifles standing in them, drawers below and cases on top.
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) {
      const z = -3.6 + k * 1.62, x = sx * 3.9;
      box(black, 0.1, 3.5, 1.5, x + sx * 0.35, floorY + 1.75, z);
      for (const dz of [-0.77, 0.77]) box(steel, 0.75, 3.5, 0.07, x, floorY + 1.75, z + dz);
      for (const h of [0.9, 3.45]) box(steel, 0.75, 0.07, 1.5, x, floorY + h, z);
      for (let d = 0; d < 3; d++) {
        box(steel, 0.05, 0.25, 1.4, x - sx * 0.36, floorY + 0.16 + d * 0.27, z);
        box(bare, 0.03, 0.025, 0.36, x - sx * 0.4, floorY + 0.2 + d * 0.27, z);
      }
      box(mat, 0.12, 0.09, 1.4, x + sx * 0.12, floorY + 2.2, z);
      box(lamp, 0.03, 0.014, 1.36, x - sx * 0.28, floorY + 3.4, z);
      glows.push({ w: 1.45, h: 2.4, x: x + sx * 0.29, y: floorY + 2.2, z, ry: (-sx * Math.PI) / 2 });
      for (let r = 0; r < 4; r++) gun(k * 4 + r + (sx > 0 ? 3 : 0), x + sx * 0.02, floorY + 1.75, z - 0.54 + r * 0.36, 1.75, -sx);
      box(k % 2 ? olive : black, 0.6, 0.34, 1.1, x, floorY + 3.66, z);
    }
    // Ceiling: beams across, a duct, and two runs of strip lights.
    box(black, 11, 0.1, 12, 0, floorY + 5.15, 0);
    for (let k = 0; k < 6; k++) box(steel, 11, 0.2, 0.14, 0, floorY + 5.0, back + 0.6 + k * 1.3);
    for (const sx of [-2.2, 2.2]) for (let k = 0; k < 3; k++) {
      box(black, 0.24, 0.08, 1.7, sx, floorY + 4.84, back + 1.3 + k * 2.2);
      box(lamp, 0.12, 0.02, 1.6, sx, floorY + 4.795, back + 1.3 + k * 2.2);
    }
    // Floor plates with a seam between.
    const floor = paint(0x121316, 0.36, 0.3);
    for (let i = -3; i < 3; i++) for (let k = 0; k < 5; k++) box(floor, 1.86, 0.02, 1.86, i * 1.9 + 0.95, floorY + 0.004, back + 1 + k * 1.9);
    // The bench: a bare steel top on a frame, a rubber mat, and what you'd have out on it.
    const top = PLINTH_TOP - 0.06;
    box(bare, 3.7, 0.06, 1.5, 0, top - 0.03, 0);
    box(steel, 3.6, 0.2, 1.4, 0, top - 0.16, 0);
    for (let i = 0; i < 4; i++) {
      box(black, 0.84, 0.15, 0.02, -1.32 + i * 0.88, top - 0.155, 0.705);
      box(bare, 0.3, 0.018, 0.03, -1.32 + i * 0.88, top - 0.125, 0.725);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(steel, 0.1, 0.86, 0.1, sx * 1.72, top - 0.49, sz * 0.62);
    box(lamp, 3.5, 0.008, 0.012, 0, top - 0.064, 0.735);
    box(mat, 2.9, 0.014, 1.06, 0.1, top + 0.007, 0.02);
    const flat = (l: Loadout, x: number, z: number, turn: number): void => {
      const m = looseMag(l), h = new GroupClass();
      m.rotation.z = Math.PI / 2;
      h.add(m);
      h.scale.setScalar(2.1);
      h.rotation.y = turn;
      h.position.set(x, top + 0.052, z);
      room.add(h);
    };
    flat({ ...DEFAULT_LOADOUT, gun: 'carbine', finish: 'black', mag: 'std' }, -1.1, 0.2, 0.2);
    flat({ ...DEFAULT_LOADOUT, gun: 'carbine', finish: 'fde', mag: 'std' }, -0.68, 0.46, 0.3);
    flat({ ...DEFAULT_LOADOUT, gun: 'battle', finish: 'black', mag: 'std' }, 1.35, 0.3, -0.5);
    const brass = paint(0x8a6f3a, 0.34, 0.85), copper = paint(0x6b4632, 0.36, 0.8);
    for (let i = 0; i < 9; i++) {
      const x = 0.62 + (i % 5) * 0.036, z = 0.4 + (i > 4 ? 0.05 : 0) + (i % 2) * 0.004;
      const c = new Mesh(new CylinderGeometry(0.0125, 0.0135, 0.09, 12), brass), b = new Mesh(new CylinderGeometry(0.003, 0.0118, 0.05, 12), copper);
      c.position.set(x, top + 0.059, z);
      b.position.set(x, top + 0.129, z);
      room.add(c, b);
    }
    mergeByMaterial(room);
    this.armoury.add(room);
    const wash = new MeshBasicMaterial({ color: 0x9fb6d2, vertexColors: true, transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false });
    for (const g of glows) {
      const p = new PlaneGeometry(g.w, g.h, 1, 6);
      const col = new Float32Array(p.getAttribute('position').count * 3);
      for (let i = 0; i < col.length / 3; i++) col.fill(Math.pow(0.5 + p.getAttribute('position').getY(i) / g.h, 2.2), i * 3, i * 3 + 3);
      p.setAttribute('color', new BufferAttribute(col, 3));
      const m = new Mesh(p, wash);
      m.position.set(g.x, g.y, g.z);
      m.rotation.y = g.ry;
      this.armoury.add(m);
    }
  }

  /**
   * Show `model` (a separate instance from the one flying in the world). A drone
   * hovers above the turntable; a car (`parked`) is drawn bigger, sitting on it.
   */
  setModel(model: Group, parked = false, rifle = false): void {
    if (this.model) this.scene.remove(this.model);
    dropTownCar(this.model);
    dropEveryday(this.model);
    if (rifle) {
      // Turn about the rifle's middle, not its trigger.
      const wrap = new GroupClass();
      model.position.sub(new Box3().setFromObject(model).getCenter(new Vector3()));
      wrap.add(model);
      model = wrap;
    }
    const bounds = new Box3().setFromObject(model);
    bounds.getSize(this.size);
    this.rifle = rifle;
    if (rifle && !this.armoury.children.length) this.fitArmoury();
    this.armoury.visible = rifle;
    this.bay.visible = this.plinth.visible = this.shaft.visible = !rifle;
    // The Armoury is seen from bench height, level with the gun, so its racks stand behind it.
    this.camera.position.set(0, rifle ? 0.42 : 0.85, rifle ? 4.4 : 4.2);
    this.camera.lookAt(0, rifle ? 0.2 : -0.1, 0);
    const scale = (parked ? PARKED_SIZE : rifle ? RIFLE_SIZE : SHOW_SIZE) / Math.max(this.size.x, this.size.z);
    model.scale.setScalar(scale);
    this.parkedY = parked ? PLINTH_TOP - bounds.min.y * scale : null;
    this.model = model;
    this.scene.add(model);
  }

  render(renderer: WebGLRenderer, dt: number): void {
    this.spin += dt * 0.5;
    this.dust.rotation.y += dt * 0.03;
    this.dust.position.y = Math.sin(this.spin * 0.3) * 0.15;
    if (this.model) {
      if (this.rifle) {
        // Swing gently from one side to the other, so you mostly see it side-on.
        this.model.rotation.set(0.1, Math.PI / 2 + Math.sin(this.spin * 0.6) * 1.1, 0);
        this.model.position.y = 0.25 + 0.03 * Math.sin(this.spin * 1.7);
      } else {
        this.model.rotation.set(this.parkedY === null ? 0.12 : 0, this.spin, 0);
        this.model.position.y = this.parkedY ?? 0.04 * Math.sin(this.spin * 2.2);
      }
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    // Shift the picture right by a fifth of the screen, clear of the menu.
    this.camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
    renderer.render(this.scene, this.camera);
  }
}
