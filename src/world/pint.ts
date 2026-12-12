import { CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshStandardMaterial, Vector2 } from 'three';

/**
 * A pint of lager in a nonic glass, about to scale (15 cm tall): clear glass
 * with the bulge near the rim, golden beer glowing slightly where the light
 * comes through, a creamy head on top, a ring of rising bubbles, and a
 * cardboard beer mat underneath. Stands on whatever it's placed on (y = 0 at
 * the bottom of the mat).
 */
const glassMat = new MeshStandardMaterial({ color: 0xdfeef2, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, side: DoubleSide });
const beerMat = new MeshStandardMaterial({ color: 0xd08a12, emissive: 0x6a3a00, emissiveIntensity: 0.55, roughness: 0.15, transparent: true, opacity: 0.9 });
const headMat = new MeshStandardMaterial({ color: 0xf6eedc, roughness: 0.9 });
const bubbleMat = new MeshStandardMaterial({ color: 0xffe9a8, emissive: 0x7a5a20, emissiveIntensity: 0.5, roughness: 0.3 });
const matMat = new MeshStandardMaterial({ color: 0xb2302a, roughness: 0.95 });

// The glass's outline, bottom to rim (radius, height), with the nonic bulge.
const OUTLINE: [number, number][] = [
  [0, 0], [0.03, 0], [0.032, 0.006], [0.031, 0.012], [0.034, 0.06], [0.037, 0.105], [0.041, 0.122], [0.042, 0.13], [0.04, 0.138], [0.041, 0.15],
];
const glassGeo = new LatheGeometry(OUTLINE.map(([r, y]) => new Vector2(r, y)), 28);
// The beer: the same shape a touch inside the glass, up to just below the head.
const BEER_TOP = 0.128;
const beerGeo = new LatheGeometry(
  [new Vector2(0, 0.011), ...OUTLINE.filter(([, y]) => y > 0.01 && y < BEER_TOP).map(([r, y]) => new Vector2(r - 0.003, y)), new Vector2(0.038, BEER_TOP), new Vector2(0, BEER_TOP)],
  24,
);
const headGeo = new CylinderGeometry(0.0375, 0.038, 0.016, 24);
const domeGeo = new CylinderGeometry(0.03, 0.0375, 0.006, 24);
const bubbleGeo = new CylinderGeometry(0.0012, 0.0012, 0.09, 4);
const matGeo = new CylinderGeometry(0.05, 0.05, 0.003, 24);

export function makePint(): Group {
  const g = new Group();
  const mat = new Mesh(matGeo, matMat);
  mat.position.y = 0.0015;
  const glass = new Mesh(glassGeo, glassMat);
  glass.position.y = 0.003;
  glass.renderOrder = 2;
  const beer = new Mesh(beerGeo, beerMat);
  beer.position.y = 0.003;
  beer.renderOrder = 1;
  const head = new Mesh(headGeo, headMat);
  head.position.y = 0.003 + BEER_TOP + 0.008;
  const dome = new Mesh(domeGeo, headMat);
  dome.position.y = 0.003 + BEER_TOP + 0.019;
  g.add(mat, beer, head, dome, glass);
  // Streams of bubbles rising from the bottom of the glass.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const r = 0.012 + (i % 3) * 0.007;
    const b = new Mesh(bubbleGeo, bubbleMat);
    b.position.set(Math.cos(a) * r, 0.06 + (i % 2) * 0.01, Math.sin(a) * r);
    g.add(b);
  }
  for (const m of g.children) {
    m.castShadow = false;
    m.receiveShadow = false;
  }
  return g;
}
