import { config } from './config';
import { settings, type PhysicsSettings } from './settings';

/** What the player is flying: frame model, bomb and paint, resolved from settings. */
export type ModelId = keyof typeof config.models;
export type BombId = keyof typeof config.bombs;
export type ModelSpec = (typeof config.models)[ModelId];
export type BombSpec = (typeof config.bombs)[BombId];

export const MODEL_IDS = Object.keys(config.models) as ModelId[];
/** Every payload id, including the on-foot weapons' (for co-op messages). */
export const ALL_BOMB_IDS = Object.keys(config.bombs) as BombId[];
/** What a drone can carry: the Hangar's list. */
export const BOMB_IDS: BombId[] = ALL_BOMB_IDS.filter((id) => id !== 'rounds' && id !== 'missile' && id !== 'rocket' && id !== 'pump');

const isModel = (id: string): id is ModelId => id in config.models;
const isBomb = (id: string): id is BombId => (BOMB_IDS as string[]).includes(id);

export function modelId(): ModelId {
  return isModel(settings.drone.model) ? settings.drone.model : 'freestyle5';
}

export function bombId(): BombId {
  return isBomb(settings.drone.bomb) ? settings.drone.bomb : 'none';
}

export const currentModel = (): ModelSpec => config.models[modelId()];
export const currentBomb = (): BombSpec => config.bombs[bombId()];

/** Colours from here up aren't in the list: they're an exact paint (the car you stole), kept as this plus its hex. */
const EXACT = 0x1000000;
export const exactPaint = (hex: number): number => EXACT + hex;
export const isExactPaint = (colour: number): boolean => colour >= EXACT;

export function paint(index: number): number {
  if (isExactPaint(index)) return index & 0xffffff;
  const n = config.colours.length;
  return config.colours[((index % n) + n) % n]?.hex ?? 0x808080;
}

/** Largest collision half-height of any model: spawn pads lift every drone by this much. */
export const MAX_HALF_HEIGHT = Math.max(...MODEL_IDS.map((id) => config.models[id].half.y));

/**
 * Masses and thrust for the current loadout.
 *   frame   = Physics-page weight × model mass scale
 *   total   = frame + bomb
 *   thrust  = Physics-page power × model thrust scale × frame weight
 * Thrust is sized for the bare frame, so the bomb eats into the power margin.
 */
export function massAndThrust(p: PhysicsSettings, model = currentModel(), bomb = currentBomb()): { total: number; maxThrust: number } {
  const frame = p.massKg * model.massScale;
  return { total: frame + bomb.massKg, maxThrust: p.thrustToWeight * model.thrustScale * frame * config.drone.gravity };
}
