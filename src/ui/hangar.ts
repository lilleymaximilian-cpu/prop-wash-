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

  constructor() {
    // A dark vault that runs off into fog: purple light strips down both walls,
    // a lit floor, racks along the back, a shaft of light on the turntable and
    // dust drifting through it.
    const BG = 0x07060b;
    this.scene.background = new Color(BG);
    this.scene.fog = new Fog(BG, 6, 22);
    this.scene.add(new HemisphereLight(0xc8c0e5, 0x14101c, 1.3));
    const floorY = PLINTH_TOP - 0.08;
    const floor = new Mesh(new PlaneGeometry(40, 60), new MeshLambertMaterial({ color: 0x15131c }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, floorY, -12);
    this.scene.add(floor);
    const PURPLE = 0xa24dff;
    const glow = new MeshBasicMaterial({ color: PURPLE });
    const dim = new MeshBasicMaterial({ color: 0x5a2a99 });
    const strip = new BoxGeometry(0.06, 3.2, 0.06);
    const line = new BoxGeometry(0.04, 0.02, 1);
    for (let k = 0; k < 9; k++) {
      const z = 1.5 - k * 3.2;
      for (const sx of [-1, 1]) {
        const x = sx * (3.6 + k * 0.05);
        const post = new Mesh(strip, k % 2 ? dim : glow);
        post.position.set(x, floorY + 1.6, z);
        this.scene.add(post);
        // A glowing seam along the floor where it meets each wall.
        const seam = new Mesh(line, glow);
        seam.scale.z = 3.2;
        seam.position.set(sx * 3.4, floorY + 0.01, z - 1.6);
        this.scene.add(seam);
        // Dark wall panels between the light strips.
        const panel = new Mesh(new BoxGeometry(0.1, 3.4, 3), new MeshLambertMaterial({ color: 0x1b1824 }));
        panel.position.set(x + sx * 0.12, floorY + 1.7, z - 1.6);
        this.scene.add(panel);
      }
      // Racks of crates and cases down the hall, fading into the fog.
      if (k > 1) for (const sx of [-1, 1]) {
        const crate = new Mesh(new BoxGeometry(0.9, 0.5 + (k % 3) * 0.3, 0.7), new MeshLambertMaterial({ color: k % 2 ? 0x26232f : 0x2e2a36 }));
        crate.position.set(sx * 2.7, floorY + crate.geometry.parameters.height / 2, z - 0.8);
        crate.rotation.y = (k * 0.37) % 0.4;
        this.scene.add(crate);
      }
    }
    // A glowing doorway at the far end.
    const door = new Mesh(new PlaneGeometry(2.4, 2.8), new MeshBasicMaterial({ color: 0x3a1a66 }));
    door.position.set(0, floorY + 1.4, -26);
    this.scene.add(door);
    // The shaft of light on the turntable, and a pool of it on the floor.
    const shaft = new Mesh(
      new ConeGeometry(1.5, 5, 48, 1, true),
      new MeshBasicMaterial({ color: 0xc9a6ff, transparent: true, opacity: 0.07, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }),
    );
    shaft.position.set(0, PLINTH_TOP + 2.5, 0);
    this.scene.add(shaft);
    const pool = new Mesh(
      new CylinderGeometry(1.9, 1.9, 0.01, 48),
      new MeshBasicMaterial({ color: 0x7a3fd0, transparent: true, opacity: 0.25, blending: AdditiveBlending, depthWrite: false }),
    );
    pool.position.y = floorY + 0.015;
    this.scene.add(pool);
    const spot = new SpotLight(0xe6d6ff, 40, 12, 0.45, 0.6, 1.2);
    spot.position.set(0, 4.5, 0.5);
    spot.target.position.set(0, 0, 0);
    this.scene.add(spot, spot.target);
    const dust = new BufferGeometry();
    const pts = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      pts[i * 3] = (Math.random() - 0.5) * 3;
      pts[i * 3 + 1] = PLINTH_TOP + Math.random() * 3.5;
      pts[i * 3 + 2] = (Math.random() - 0.5) * 3;
    }
    dust.setAttribute('position', new BufferAttribute(pts, 3));
    this.dust = new Points(dust, new PointsMaterial({ color: 0xd9c6ff, size: 0.018, transparent: true, opacity: 0.7, blending: AdditiveBlending, depthWrite: false }));
    this.scene.add(this.dust);
    const key = new DirectionalLight(0xffffff, 2.6);
    key.position.set(-2, 3, 3);
    const rim = new DirectionalLight(PURPLE, 1.1);
    rim.position.set(2, 1.5, -3);
    this.scene.add(key, rim);
    const plinth = new Mesh(new CylinderGeometry(1.25, 1.35, 0.08, 64), new MeshLambertMaterial({ color: 0x1e1a26 }));
    const ring = new Mesh(new CylinderGeometry(1.36, 1.36, 0.02, 64, 1, true), glow);
    ring.position.y = PLINTH_TOP - 0.04;
    this.scene.add(ring);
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
