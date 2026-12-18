import { CanvasTexture, Group, Quaternion, Sprite, SpriteMaterial, Vector3, type Scene } from 'three';
import { config } from '../config';
import { BOMB_IDS, MODEL_IDS, paint, type BombId, type ModelId } from '../loadout';
import { createDroneModel } from '../world/droneModel';

/** A drone's looks as sent over the network: [model, frame colour, accent colour, bomb]. */
export type NetLook = [string, number, number, string, number?];

/** How far behind the newest update other players' drones are drawn (s), so there are two updates to blend between. */
const DELAY = 0.12;
/** Keep this many past updates. */
const HISTORY = 24;

interface Sample {
  t: number;
  pos: Vector3;
  quat: Quaternion;
}

/**
 * Another player's drone: their model and paint, with a "P2"-style tag that
 * stays the same size on screen so you can find them at a distance. Updates
 * arrive about 20 times a second; the drone is drawn a little in the past and
 * blended between the two updates either side of that moment, so it moves
 * smoothly whatever the network does.
 */
export class RemoteDrone {
  private readonly group = new Group();
  private model: Group | null = null;
  private lookKey = '';
  private readonly samples: Sample[] = [];
  private visible = false;

  constructor(
    private readonly scene: Scene,
    readonly player: number,
  ) {
    this.group.add(tag(`P${player}`));
    this.group.visible = false;
    scene.add(this.group);
  }

  /** A position update, received at `now` (s). */
  receive(now: number, pos: number[], quat: number[], visible: boolean, look: NetLook): void {
    this.setLook(look);
    const [x = 0, y = 0, z = 0] = pos;
    const [qx = 0, qy = 0, qz = 0, qw = 1] = quat;
    // Reappearing somewhere else (a respawn): don't sweep across the map from the old spot.
    if (visible && !this.visible) this.samples.length = 0;
    this.visible = visible;
    this.samples.push({ t: now, pos: new Vector3(x, y, z), quat: new Quaternion(qx, qy, qz, qw).normalize() });
    if (this.samples.length > HISTORY) this.samples.shift();
  }

  /** Place the drone for the moment just behind `now` (s). */
  update(now: number): void {
    const s = this.samples;
    this.group.visible = this.visible && s.length > 0;
    if (!this.group.visible) return;
    const t = now - DELAY;
    let i = s.length - 1;
    while (i > 0 && s[i - 1]!.t > t) i--;
    const b = s[i]!;
    const a = s[i - 1];
    if (!a || t >= b.t) {
      this.group.position.copy(b.pos);
      this.group.quaternion.copy(b.quat);
    } else {
      const k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
      this.group.position.lerpVectors(a.pos, b.pos, k);
      this.group.quaternion.slerpQuaternions(a.quat, b.quat, k);
    }
  }

  /** Where it's drawn now. */
  get position(): Vector3 {
    return this.group.position;
  }

  get shown(): boolean {
    return this.group.visible;
  }

  dispose(): void {
    this.scene.remove(this.group);
  }

  /** Rebuild the model when they change drone, paint or bomb in their Hangar. */
  private setLook(look: NetLook): void {
    const key = look.join('|');
    if (key === this.lookKey) return;
    this.lookKey = key;
    const [m, frame, accent, b, prop] = look;
    const modelId = (MODEL_IDS as string[]).includes(m) ? (m as ModelId) : MODEL_IDS[0]!;
    const bomb = (BOMB_IDS as string[]).includes(b) ? (b as BombId) : 'none';
    if (this.model) this.group.remove(this.model);
    this.model = createDroneModel({ model: config.models[modelId], frame: paint(frame), accent: paint(accent), prop: paint(typeof prop === 'number' ? prop : 2), bomb, spin: true });
    this.group.add(this.model);
  }
}

/** A player tag that floats above the drone and keeps its size on screen. */
export function tag(text: string): Sprite {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 64;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = 'rgba(0, 0, 0, 0.55)';
  g.fillRect(14, 10, 100, 44);
  g.strokeStyle = '#7dff9a';
  g.lineWidth = 3;
  g.strokeRect(14, 10, 100, 44);
  g.fillStyle = '#7dff9a';
  g.font = 'bold 34px ui-monospace, Menlo, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 33);
  const sprite = new Sprite(new SpriteMaterial({ map: new CanvasTexture(cv), sizeAttenuation: false, depthTest: false, transparent: true }));
  sprite.scale.set(0.1, 0.05, 1);
  sprite.position.y = 0.6;
  sprite.renderOrder = 10;
  return sprite;
}
