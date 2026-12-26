import { dropHatchback } from '../strike/hatchback';
import { dropTownCar } from '../strike/townCar';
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
  PerspectiveCamera,
  Scene,
  Vector3,
  Group as GroupClass,
  type Group,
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

  constructor() {
    // A serious, dark armoury: concrete floor, gun-metal walls with racked rifles,
    // cold overhead strip lights running off into the gloom, and one hard white
    // light on the bench.
    const BG = 0x090a0c;
    this.scene.background = new Color(BG);
    this.scene.fog = new Fog(BG, 5, 17);
    this.scene.add(new HemisphereLight(0xb8c4d0, 0x0c0d10, 0.9));
    const floorY = PLINTH_TOP - 0.08;
    const floor = new Mesh(new PlaneGeometry(40, 60), new MeshLambertMaterial({ color: 0x1a1c1f }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, floorY, -12);
    this.scene.add(floor);
    const COLD = 0xcfe0ee;
    const lamp = new MeshBasicMaterial({ color: COLD });
    const metal = new MeshLambertMaterial({ color: 0x24272b });
    const dark = new MeshLambertMaterial({ color: 0x15171a });
    const gunMat = new MeshLambertMaterial({ color: 0x0e0f11 });
    const armoury = this.armoury;
    // Overhead strip lights receding down the room.
    const tube = new BoxGeometry(0.05, 0.03, 1.6);
    for (let k = 0; k < 8; k++) for (const sx of [-1.6, 1.6]) {
      const t = new Mesh(tube, lamp);
      t.position.set(sx, floorY + 3.6, 1 - k * 3);
      armoury.add(t);
    }
    // Side walls of gun lockers: tall steel cabinets with rifles racked upright.
    const cab = new BoxGeometry(0.5, 2.6, 1.2);
    const rifle = new BoxGeometry(0.05, 1.0, 0.08);
    for (let k = 0; k < 8; k++) for (const sx of [-1, 1]) {
      const z = 0.5 - k * 1.35;
      const c = new Mesh(cab, k % 3 ? metal : dark);
      c.position.set(sx * 3.4, floorY + 1.3, z);
      armoury.add(c);
      for (let r = 0; r < 4; r++) {
        const g = new Mesh(rifle, gunMat);
        g.position.set(sx * 3.12, floorY + 1.35, z - 0.42 + r * 0.28);
        g.rotation.z = sx * 0.06;
        armoury.add(g);
      }
    }
    // The back wall: a steel panel with rifles hung in rows, lit from above.
    const wall = new Mesh(new BoxGeometry(6, 3.2, 0.1), metal);
    wall.position.set(0, floorY + 1.6, -5.5);
    armoury.add(wall);
    const hung = new BoxGeometry(1.1, 0.07, 0.05);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) {
      const g = new Mesh(hung, gunMat);
      g.position.set(-2.1 + i * 1.4, floorY + 1.0 + row * 0.65, -5.42);
      armoury.add(g);
    }
    const wallLamp = new Mesh(new BoxGeometry(5.6, 0.03, 0.04), lamp);
    wallLamp.position.set(0, floorY + 3.05, -5.4);
    armoury.add(wallLamp);
    // Hazard stripe on the floor in front of the lockers.
    for (const sx of [-1, 1]) {
      const stripe = new Mesh(new BoxGeometry(0.08, 0.005, 14), new MeshBasicMaterial({ color: 0x6b5a1e }));
      stripe.position.set(sx * 2.95, floorY + 0.005, -5);
      armoury.add(stripe);
    }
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
    const shaft = new Mesh(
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
    const plinth = new Mesh(new CylinderGeometry(1.25, 1.35, 0.08, 64), new MeshLambertMaterial({ color: 0x1d1f22 }));
    plinth.position.y = PLINTH_TOP - 0.04;
    this.scene.add(plinth);
    this.camera.position.set(0, 0.85, 4.2);
    this.camera.lookAt(0, -0.1, 0);
  }

  /**
   * Show `model` (a separate instance from the one flying in the world). A drone
   * hovers above the turntable; a car (`parked`) is drawn bigger, sitting on it.
   */
  setModel(model: Group, parked = false, rifle = false): void {
    if (this.model) this.scene.remove(this.model);
    dropTownCar(this.model);
    dropHatchback(this.model);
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
    this.armoury.visible = rifle;
    this.bay.visible = !rifle;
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
