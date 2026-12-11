import { Color, PointLight, Vector3, type ColorRepresentation, type Scene } from 'three';

/**
 * One point light shared by every short flash of light in the world (muzzle
 * flashes, explosions, a missile's motor), instead of a light each.
 *
 * Every light in the scene costs every lit pixel on screen a little work
 * each frame, even when it's dark, and switching lights on and off makes
 * three.js rebuild its shaders, so a handful of always-there flash lights
 * made every frame slower. Now each effect offers its light each frame and
 * the brightest offer gets the one light (flashes rarely overlap, and when
 * they do the biggest one is the one you'd notice).
 */
class FlashLight {
  private readonly light = new PointLight(0xffffff, 0, 0, 2);
  private readonly best = { level: 0, at: new Vector3(), colour: new Color(), range: 0 };

  /** Put the light in `scene` (once; later calls do nothing). */
  addTo(scene: Scene): void {
    if (this.light.parent !== scene) scene.add(this.light);
  }

  /** This frame, light of `level` at `at` (reaching `range` m; 0 = no limit). */
  offer(at: Vector3, colour: ColorRepresentation, level: number, range: number): void {
    const b = this.best;
    if (level <= b.level) return;
    b.level = level;
    b.at.copy(at);
    b.colour.set(colour);
    b.range = range;
  }

  /** Show this frame's brightest offer (or nothing), ready for the next frame's. Call once a frame, before drawing. */
  apply(): void {
    const b = this.best;
    const l = this.light;
    l.intensity = b.level;
    if (b.level > 0) {
      l.position.copy(b.at);
      l.color.copy(b.colour);
      l.distance = b.range;
    }
    b.level = 0;
  }
}

export const flashLight = new FlashLight();
