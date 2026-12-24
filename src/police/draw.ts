import { Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { P, partMatrix, placeBox } from '../strike/humanoid';
import type { PartRenderer } from '../strike/partRenderer';
import type { Extra, Figure } from '../strike/figure';
import type { OfficerLook } from './look';

const m = new Matrix4();
const box = new Matrix4();
const q = new Quaternion();
const e3 = new Euler();
const at = new Vector3();
const size = new Vector3();

/** A turned extra needs its own matrix; worked out once per extra. */
const turned = new WeakMap<Extra, Matrix4>();

/** Draw an officer from their solved skeleton. `detail`: 2 close up, 1 further off, 0 far away. */
export function drawOfficer(r: PartRenderer, frames: readonly Matrix4[], look: OfficerLook, figure: Figure, detail: 0 | 1 | 2, paint: readonly Color[][] = look.paint): void {
  for (let i = 0; i < frames.length; i++) {
    if (i === P.rifle && !look.rifle) continue;
    const bands = paint[i]!;
    partMatrix(i, frames[i]!, m, figure.bulk[i]);
    if (detail > 0 || bands.length === 1) r.pushPart(i, m, bands);
    else r.push(m, bands[bands.length >> 1]!);
  }
  const smallest = detail === 2 ? 0 : detail === 1 ? 0.09 : 0.2;
  for (const x of figure.extras) {
    if (smallest > 0 && Math.max(x.size[0], x.size[1], x.size[2]) < smallest) continue;
    if (!x.rot) r.pushSmall(placeBox(frames[x.part]!, x.at, x.size[0], x.size[1], x.size[2], box), x.colour);
    else {
      let t = turned.get(x);
      if (!t) {
        t = new Matrix4().compose(at.set(...x.at), q.setFromEuler(e3.set(...x.rot)), size.set(...x.size));
        turned.set(x, t);
      }
      box.multiplyMatrices(frames[x.part]!, t);
      if (x.shape) r.pushShape(x.shape, box, x.colour);
      else r.pushSmall(box, x.colour);
    }
  }
}

/** The riot shield: its size, and how it stands in front of its officer (their own coordinates: feet at the origin, facing −Z). */
export const SHIELD = { w: 0.62, h: 1.25, x: -0.08, y: 0.98, z: -0.62 };
const EDGE = new Color(0x1b1f24);
const PANEL = new Color(0x123a7c);
const LETTER = new Color(0xf4f6f8);
/** The shield's solid parts (rim, handles, the POLICE strip); the clear sheet is drawn by the police system. */
export function drawShield(r: PartRenderer, root: Matrix4): void {
  const { w, h, x, y, z } = SHIELD;
  const put = (dx: number, dy: number, dz: number, sx: number, sy: number, sz: number, c: Color) =>
    r.pushSmall(placeBox(root, [x + dx, y + dy, z + dz], sx, sy, sz, box), c);
  for (const s of [-1, 1]) {
    put((s * w) / 2, 0, 0, 0.022, h, 0.022, EDGE);
    put(0, (s * h) / 2, 0, w, 0.022, 0.022, EDGE);
  }
  put(0, 0.2, -0.006, w - 0.05, 0.13, 0.008, PANEL);
  for (let i = 0; i < 6; i++) put(-0.19 + i * 0.076, 0.2, -0.012, 0.046, 0.075, 0.006, LETTER);
  put(0, -0.1, 0.05, 0.16, 0.03, 0.03, EDGE);
}
