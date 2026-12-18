import { BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace } from 'three';

/**
 * A framed credit on the warehouse wall for the supercar's model
 * (CC BY 4.0 asks for the artist to be credited).
 */
export function makeCreditFrame(): Group {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 384;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#efe8d6';
  g.fillRect(0, 0, cv.width, cv.height);
  g.strokeStyle = '#b9ad8f';
  g.lineWidth = 3;
  g.strokeRect(22, 22, cv.width - 44, cv.height - 44);
  g.textAlign = 'center';
  g.fillStyle = '#6d6146';
  g.font = 'italic 26px Georgia, serif';
  g.fillText('The supercar', 256, 92);
  g.fillStyle = '#2a2418';
  g.font = 'bold 46px Georgia, serif';
  g.fillText('Eric Chadwick', 256, 168);
  g.fillStyle = '#4a4232';
  g.font = '22px Georgia, serif';
  g.fillText('"Car Concept" model and textures', 256, 222);
  g.fillText('© 2024 Darmstadt Graphics Group GmbH', 256, 260);
  g.fillText('CC BY 4.0 · Khronos glTF Sample Assets', 256, 296);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;

  const frame = new Group();
  const W = 1.2;
  const H = 0.9;
  const wood = new MeshLambertMaterial({ color: 0x5a3a1e });
  const rail = (w: number, h: number, x: number, y: number) => {
    const m = new Mesh(new BoxGeometry(w, h, 0.06), wood);
    m.position.set(x, y, 0.03);
    frame.add(m);
  };
  const b = 0.08;
  rail(W + 2 * b, b, 0, H / 2 + b / 2);
  rail(W + 2 * b, b, 0, -H / 2 - b / 2);
  rail(b, H, -W / 2 - b / 2, 0);
  rail(b, H, W / 2 + b / 2, 0);
  const pic = new Mesh(new PlaneGeometry(W, H), new MeshBasicMaterial({ map: tex, toneMapped: false }));
  pic.position.z = 0.02;
  frame.add(pic);
  const back = new Mesh(new BoxGeometry(W, H, 0.02), wood);
  back.position.z = 0.005;
  frame.add(back);
  return frame;
}
