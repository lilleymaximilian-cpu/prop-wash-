import { Fog, OrthographicCamera, SRGBColorSpace, WebGLRenderTarget } from 'three';
import type { Scene, WebGLRenderer } from 'three';

/** The picture covers this many metres either way of the middle of the map, at `px` pixels square. */
export const TOP_DOWN = { half: 700, px: 2048 };

/**
 * A picture of the whole map straight down from above, north at the top
 * (for the mini map). Drawn once at load, before anyone is out on the map.
 * `prepare` lights it for the picture (day, shadows over everything) and
 * returns what puts things back. The fog is pushed out of the way rather than
 * taken off, so no material has to be rebuilt for the one picture.
 */
export function bakeTopDown(renderer: WebGLRenderer, scene: Scene, prepare: () => () => void): HTMLCanvasElement {
  const { half, px } = TOP_DOWN;
  const cam = new OrthographicCamera(-half, half, half, -half, 10, 2400);
  cam.position.set(0, 1200, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();

  // Lit first (setting the time of day sets the fog), then the fog pushed out.
  const restore = prepare();
  const fog = scene.fog instanceof Fog ? scene.fog : null;
  const fogWas = fog ? [fog.near, fog.far] : null;
  if (fog) {
    fog.near = 1e6;
    fog.far = 2e6;
  }
  const was = renderer.getRenderTarget();
  let data: Uint8Array = new Uint8Array(px * px * 4);
  try {
    // Normally read back as sRGB. Some browsers (Safari) hand back nothing from an
    // sRGB picture: then draw it plain and convert the colours here instead.
    data = grab(renderer, scene, cam, px, true);
    if (blank(data)) {
      data = grab(renderer, scene, cam, px, false);
      for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) data[i + k] = TO_SRGB[data[i + k]!]!;
    }
  } finally {
    renderer.setRenderTarget(was);
    if (fog && fogWas) [fog.near, fog.far] = fogWas as [number, number];
    restore();
  }

  // WebGL reads the bottom row first: turn it the right way up.
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d')!;
  const img = g.createImageData(px, px);
  const row = px * 4;
  for (let y = 0; y < px; y++) img.data.set(data.subarray((px - 1 - y) * row, (px - y) * row), y * row);
  g.putImageData(img, 0, 0);
  return c;
}

/** Linear 0..255 to sRGB 0..255. */
const TO_SRGB = Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
});

function grab(renderer: WebGLRenderer, scene: Scene, cam: OrthographicCamera, px: number, srgb: boolean): Uint8Array<ArrayBuffer> {
  const target = new WebGLRenderTarget(px, px);
  if (srgb) target.texture.colorSpace = SRGBColorSpace;
  const data = new Uint8Array(px * px * 4);
  try {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(target, 0, 0, px, px, data);
  } catch {
    data.fill(0);
  } finally {
    target.dispose();
  }
  return data;
}

/** Nothing came back (every sampled pixel see-through). */
export function blank(data: Uint8ClampedArray | Uint8Array): boolean {
  for (let i = 3; i < data.length; i += 4 * 997) if (data[i]! > 0) return false;
  return true;
}

/** True if a baked map picture came out empty. */
export function blankCanvas(c: HTMLCanvasElement): boolean {
  return blank(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data);
}
