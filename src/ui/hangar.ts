import {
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

  constructor() {
    this.scene.background = new Color(0x11151a);
    this.scene.add(new HemisphereLight(0xc8d6e5, 0x1a1c20, 1.6));
    const key = new DirectionalLight(0xffffff, 2.6);
    key.position.set(-2, 3, 3);
    const rim = new DirectionalLight(0x9fc4ff, 1.4);
    rim.position.set(2, 1.5, -3);
    this.scene.add(key, rim);
    const plinth = new Mesh(new CylinderGeometry(1.25, 1.35, 0.08, 64), new MeshLambertMaterial({ color: 0x232a33 }));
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
