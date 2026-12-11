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

  const target = new WebGLRenderTarget(px, px);
  target.texture.colorSpace = SRGBColorSpace;
  // Lit first (setting the time of day sets the fog), then the fog pushed out.
  const restore = prepare();
  const fog = scene.fog instanceof Fog ? scene.fog : null;
  const fogWas = fog ? [fog.near, fog.far] : null;
  if (fog) {
    fog.near = 1e6;
    fog.far = 2e6;
  }
  const was = renderer.getRenderTarget();
  const data = new Uint8Array(px * px * 4);
  try {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(target, 0, 0, px, px, data);
  } finally {
    renderer.setRenderTarget(was);
    if (fog && fogWas) [fog.near, fog.far] = fogWas as [number, number];
    restore();
    target.dispose();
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
