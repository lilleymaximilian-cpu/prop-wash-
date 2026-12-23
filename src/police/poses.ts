import { P, pose, type Angles, type PoseKind } from '../strike/humanoid';

/** What an officer's body is doing. The ones after the bar are the police's own; the rest are everybody's. */
export type PolicePose = PoseKind | 'type' | 'guard' | 'pistol' | 'pistolKneel' | 'pistolWalk' | 'order' | 'cuff' | 'hit' | 'shield' | 'shieldRun' | 'strike' | 'getIn';

const put = (a: Angles, part: number, x: number, y = 0, z = 0): void => {
  a[part * 3] = x;
  a[part * 3 + 1] = y;
  a[part * 3 + 2] = z;
};

/** `amount` (0–1): how far through a one-off move (a baton swing, a flinch, getting in a car). */
export function policePose(a: Angles, kind: PolicePose, phase: number, look: number, elevation = 0, amount = 0): void {
  const up = Math.max(-0.6, Math.min(1.1, elevation));
  switch (kind) {
    case 'type': {
      // At a desk: sat, forearms out over the keys, fingers going.
      pose(a, 'drive', phase, look);
      const s = Math.sin(phase * 3);
      put(a, P.armUL, 0.62, 0, 0.08);
      put(a, P.armUR, 0.62, 0, -0.08);
      put(a, P.armLL, 0.95 + s * 0.05);
      put(a, P.armLR, 0.95 - s * 0.05);
      put(a, P.head, -0.2, look * 0.5);
      return;
    }
    case 'guard':
      // Feet apart, hands together in front of the belt.
      pose(a, 'idle', phase, look);
      put(a, P.legUL, 0, 0, -0.08);
      put(a, P.legUR, 0, 0, 0.08);
      put(a, P.armUL, 0.22, 0, -0.04);
      put(a, P.armUR, 0.22, 0, 0.04);
      put(a, P.armLL, 0.6, 0, 0.62);
      put(a, P.armLR, 0.6, 0, -0.62);
      return;
    case 'pistol':
    case 'pistolKneel':
    case 'pistolWalk':
      // Both arms straight out, sights at eye height.
      pose(a, kind === 'pistolKneel' ? 'kneel' : kind === 'pistolWalk' ? 'stroll' : 'idle', phase, 0);
      if (kind === 'pistolKneel') put(a, P.torso, -0.12);
      put(a, P.armUR, 1.42 + up, 0, -0.24);
      put(a, P.armLR, 0.12);
      put(a, P.armUL, 1.32 + up, 0, 0.42);
      put(a, P.armLL, 0.3);
      put(a, P.head, up * 0.5, 0);
      return;
    case 'order':
      // "Stop there!": a flat palm out, the other hand on the holster.
      pose(a, 'idle', phase, look);
      put(a, P.armUL, 1.45, 0, 0.1);
      put(a, P.armLL, 0.12);
      put(a, P.armUR, -0.12, 0, 0.16);
      put(a, P.armLR, 0.7);
      put(a, P.torso, -0.08, -0.15);
      return;
    case 'cuff':
      // Leaning in, both hands working at someone's wrists.
      pose(a, 'idle', phase, 0);
      put(a, P.torso, -0.35);
      put(a, P.armUL, 0.95, 0, 0.2);
      put(a, P.armUR, 0.95, 0, -0.2);
      put(a, P.armLL, 0.5 + Math.sin(phase * 2) * 0.12);
      put(a, P.armLR, 0.5 - Math.sin(phase * 2) * 0.12);
      put(a, P.legUL, 0.3);
      put(a, P.legLL, -0.35);
      put(a, P.head, -0.25);
      return;
    case 'hit': {
      // A round in the vest: folded round it, a step back, then up again.
      pose(a, 'idle', phase, 0);
      const k = Math.sin(Math.min(1, amount) * Math.PI);
      put(a, P.torso, -0.55 * k, 0.35 * k, 0.12 * k);
      put(a, P.head, -0.35 * k, -0.2 * k);
      put(a, P.armUL, 0.7 * k, 0, 0.1);
      put(a, P.armLL, 1.6 * k);
      put(a, P.armUR, 0.3 * k, 0, 0.5 * k);
      put(a, P.armLR, 0.8 * k);
      put(a, P.legUR, -0.35 * k);
      put(a, P.legLL, -0.4 * k);
      put(a, P.legUL, 0.35 * k);
      return;
    }
    case 'shield':
    case 'shieldRun':
      pose(a, kind === 'shieldRun' ? 'jog' : 'idle', phase, look * 0.3);
      if (kind === 'shield') {
        put(a, P.legUL, 0.35);
        put(a, P.legLL, -0.4);
        put(a, P.legUR, -0.15);
        put(a, P.legLR, -0.25);
      }
      put(a, P.torso, -0.16);
      put(a, P.armUL, 0.7, 0, 0.1);
      put(a, P.armLL, 1.05);
      put(a, P.armUR, -0.25, 0, 0.3);
      put(a, P.armLR, 1.5);
      return;
    case 'strike': {
      // The baton: back over the shoulder, then down hard past the shield.
      policePose(a, 'shield', phase, 0);
      const k = amount < 0.4 ? amount / 0.4 : 1 - (amount - 0.4) / 0.6;
      put(a, P.armUR, amount < 0.4 ? 2.5 * k : 0.6 + 1.9 * Math.max(0, k * 2 - 1), 0, 0.1);
      put(a, P.armLR, amount < 0.4 ? 1.5 : 0.35);
      put(a, P.torso, amount < 0.4 ? 0.1 : -0.35, amount < 0.4 ? -0.3 * k : 0.3 * k);
      return;
    }
    case 'getIn': {
      // Down into (or up out of) a car seat: from standing to sat, a hand up on the roof.
      pose(a, 'drive', phase, 0);
      const k = Math.min(1, Math.max(0, amount));
      for (let i = 0; i < a.length; i++) a[i]! *= k;
      put(a, P.torso, -0.55 * Math.sin(k * Math.PI));
      put(a, P.armUL, 1.9 * (1 - k) + 0.6 * k, 0, -0.3 * (1 - k));
      return;
    }
    default:
      pose(a, kind, phase, look, elevation);
  }
}
