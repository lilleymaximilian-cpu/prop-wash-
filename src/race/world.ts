import { type Material, Mesh, PerspectiveCamera, type Texture, Vector3, type WebGLRenderer } from 'three';
import { RacingLine } from './ai';
import { Dusk, live } from './dusk';
import { Fx } from './fx';
import { settings } from '../settings';
import { bloom } from '../world/bloom';
import { buildKit, glowTall, type Kit } from './kit';
import { buildRoad, Lamps } from './road';
import { gritTexture, groundTexture, wallSheet } from './textures';
import { Track } from './track';

/** A moment for the browser to draw (the loading card keeps moving). */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

const at = new Vector3();
const to = new Vector3();

/**
 * The race's own world: circuit, sky, crowds, effects and camera, in a scene
 * of their own. The open world isn't in it and isn't touched: it's just not
 * drawn or run while you race, and carries on as it was afterwards.
 */
export class RaceWorld {
  readonly camera = new PerspectiveCamera(60, 1, 0.3, 3000);

  /** Built in pieces, saying how far it's got (0–1). */
  static async build(renderer: WebGLRenderer, shadows: number, tell: (k: number) => void): Promise<RaceWorld> {
    await Promise.all([document.fonts.load("400 40px 'Bebas'"), document.fonts.load("700 40px 'Raj'")]).catch(() => undefined);
    const track = new Track();
    const line = new RacingLine(track);
    tell(0.15);
    await breathe();
    const grit = gritTexture();
    const grass = groundTexture();
    const sheet = wallSheet();
    tell(0.3);
    await breathe();
    const dusk = new Dusk(renderer, grit, shadows);
    const lamps = new Lamps();
    tell(0.4);
    await breathe();
    const kit = buildKit(track, lamps, grit);
    tell(0.6);
    await breathe();
    const road = buildRoad(track, lamps, (s) => line.offsetAt(s), grit, grass, sheet);
    dusk.scene.add(kit.group, road.group);
    tell(0.75);
    await breathe();
    return new RaceWorld(renderer, track, line, dusk, kit, road, [grit, grass, sheet]);
  }

  readonly fx: Fx;

  private constructor(
    private readonly renderer: WebGLRenderer,
    readonly track: Track,
    readonly line: RacingLine,
    readonly dusk: Dusk,
    readonly kit: Kit,
    private readonly road: { group: { traverse(f: (o: object) => void): void }; materials: Material[] },
    private readonly textures: Texture[],
  ) {
    this.fx = new Fx(dusk.scene);
    dusk.scene.add(this.camera);
    // What never moves needn't be placed again every frame.
    for (const o of [kit.group, road.group as unknown as typeof kit.group]) {
      o.updateMatrixWorld(true);
      o.traverse((c) => (c.matrixWorldAutoUpdate = false));
    }
  }

  /** Every shader made and every picture sent to the graphics card now, not at the first corner. */
  async warm(): Promise<void> {
    this.fit();
    const t = this.track;
    this.fx.warm(true);
    const look = (s: number, up: number) => {
      t.point(s, 0, at);
      t.point(s + 30, 0, to);
      at.y += up;
      to.y += 1;
      this.camera.position.copy(at);
      this.camera.lookAt(to);
    };
    look(0, 3);
    await this.renderer.compileAsync(this.dusk.scene, this.camera).catch(() => undefined);
    const small = this.renderer.getContext();
    for (let i = 0; i < 9; i++) {
      look((i * t.length) / 9, 3 + (i % 3) * 9);
      this.draw(at.x, at.y, at.z);
      await breathe();
    }
    small.finish();
    this.fx.warm(false);
    look(0, 3);
    this.dusk.follow(at.x, at.y, at.z);
    if (settings.graphics.bloom) await bloom.judge('race', settings.graphics.quality, () => this.renderer.render(this.dusk.scene, this.camera), breathe);
  }

  /** Fit the picture. */
  fit(): void {
    const c = this.renderer.domElement;
    const aspect = c.width / Math.max(1, c.height);
    glowTall.value = c.height * (bloom.size('race') || 1);
    if (Math.abs(aspect - this.camera.aspect) > 0.001) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Draw it, the shadows round (x, y, z). */
  draw(x: number, y: number, z: number): void {
    this.fit();
    this.dusk.follow(x, y, z);
    this.kit.near(this.camera.position.x, this.camera.position.z);
    bloom.draw('race', () => this.renderer.render(this.dusk.scene, this.camera));
  }

  tick(dt: number, beat: number, cheer: number): void {
    live.uTime.value += dt;
    live.uBeat.value = beat;
    live.uCheer.value += (cheer - live.uCheer.value) * Math.min(1, dt * 3);
  }

  dispose(): void {
    this.fx.dispose();
    this.kit.dispose();
    this.road.group.traverse((o) => {
      if (o instanceof Mesh) (o.geometry as { dispose(): void }).dispose();
    });
    for (const m of this.road.materials) m.dispose();
    for (const x of this.textures) x.dispose();
    this.dusk.dispose();
    this.dusk.scene.clear();
  }
}
