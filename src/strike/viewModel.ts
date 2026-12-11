import {
  AmbientLight,
  DirectionalLight,
  Group,
  HemisphereLight,
  type Light,
  MathUtils,
  PerspectiveCamera,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';

/** Field of view the first-person rifle is drawn with at the hip (deg). */
export const VIEW_FOV = 50;

const sunDir = new Vector3();

/**
 * The first-person rifle and hands, drawn in a pass of their own over the
 * world, as most shooters do. The world is seen through a wide lens (75°),
 * which up close stretches the gun badly: the stock balloons and the barrel
 * shrinks to a stub. Drawing the gun with a narrower lens keeps it in true
 * proportion, and drawing it last (on a cleared depth buffer) means it
 * never pokes into walls.
 *
 * The gun hangs off `holder`, which follows the main camera, so its world
 * position is where it's drawn; `toMain` turns a point on it into the world
 * point that lands at the same spot on screen through the wide lens (for the
 * muzzle flash, tracers, brass and the laser).
 */
export class ViewModelPass {
  readonly scene = new Scene();
  readonly holder = new Group();
  readonly camera = new PerspectiveCamera(VIEW_FOV, 1, 0.02, 10);
  /** The world's sky lights and their copies here, matched every frame. */
  private readonly lights: { from: Light; to: Light }[] = [];

  constructor(world: Scene) {
    this.scene.add(this.holder);
    world.traverse((o) => {
      let to: Light | null = null;
      if (o instanceof HemisphereLight) to = new HemisphereLight();
      else if (o instanceof DirectionalLight) {
        const d = new DirectionalLight();
        this.scene.add(d.target);
        to = d;
      } else if (o instanceof AmbientLight) to = new AmbientLight();
      if (!to) return;
      this.lights.push({ from: o as Light, to });
      this.scene.add(to);
    });
  }

  /** Follow the main camera, with the rifle's lens `fov` (deg). */
  sync(main: PerspectiveCamera, fov: number): void {
    main.updateMatrixWorld();
    main.matrixWorld.decompose(this.holder.position, this.holder.quaternion, this.holder.scale);
    this.camera.position.copy(this.holder.position);
    this.camera.quaternion.copy(this.holder.quaternion);
    if (this.camera.fov !== fov || this.camera.aspect !== main.aspect) {
      this.camera.fov = fov;
      this.camera.aspect = main.aspect;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
    this.holder.updateMatrixWorld(true);
    for (const { from, to } of this.lights) {
      to.color.copy(from.color);
      to.intensity = from.visible ? from.intensity : 0;
      if (from instanceof HemisphereLight) (to as HemisphereLight).groundColor.copy(from.groundColor);
      if (from instanceof DirectionalLight) {
        const d = to as DirectionalLight;
        from.updateMatrixWorld();
        from.target.updateMatrixWorld();
        sunDir.setFromMatrixPosition(from.matrixWorld).sub(sunDir.clone().setFromMatrixPosition(from.target.matrixWorld)).normalize();
        d.target.position.copy(this.holder.position);
        d.position.copy(this.holder.position).addScaledVector(sunDir, 5);
        d.target.updateMatrixWorld();
        d.updateMatrixWorld();
      }
    }
  }

  /** Draw the rifle over what's already drawn (call straight after the world). */
  render(renderer: WebGLRenderer): void {
    if (!this.holder.children.some((c) => c.visible)) return;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
  }

  /** A world point on the rifle → the world point at the same spot on screen through `main`'s lens. */
  toMain(p: Vector3, main: PerspectiveCamera): Vector3 {
    const k = Math.tan(MathUtils.degToRad(main.fov / 2)) / Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    p.applyMatrix4(main.matrixWorldInverse);
    p.x *= k;
    p.y *= k;
    return p.applyMatrix4(main.matrixWorld);
  }
}
