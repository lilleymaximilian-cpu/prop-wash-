import { CanvasTexture, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';

/**
 * A flat sign: text on a coloured board, width × height in metres.
 * With `neon`, the lettering gets a bright glow halo, for lit signs.
 */
export function makeSign(text: string, width: number, height: number, bg: string, fg: string, neon = false, font = 'Georgia, serif'): Mesh {
  const px = 128;
  const cv = document.createElement('canvas');
  cv.width = Math.round((width / height) * px);
  cv.height = px;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = bg;
  g.fillRect(0, 0, cv.width, cv.height);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(6, 6, cv.width - 12, cv.height - 12);
  g.fillStyle = fg;
  if (neon) {
    g.shadowColor = fg;
    g.shadowBlur = px * 0.25;
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = px * 0.62;
  g.font = `bold ${size}px ${font}`;
  while (g.measureText(text).width > cv.width * 0.88 && size > 10) {
    size -= 2;
    g.font = `bold ${size}px ${font}`;
  }
  g.fillText(text, cv.width / 2, cv.height / 2 + 4);
  // A second pass brightens the core of neon letters on top of their halo.
  if (neon) {
    g.shadowBlur = px * 0.08;
    g.fillStyle = '#ffffff';
    g.globalAlpha = 0.55;
    g.fillText(text, cv.width / 2, cv.height / 2 + 4);
  }
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  // Unlit and unfogged-looking: signs read clearly, and neon ones look like they glow.
  return new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: tex, side: DoubleSide, toneMapped: false }));
}
