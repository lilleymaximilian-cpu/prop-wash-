import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Mesh, MeshLambertMaterial, SRGBColorSpace, Sprite, SpriteMaterial, Vector3, type Scene, type Texture } from 'three';
import { terrainHeight } from '../world/terrain';

/*
 * The army vehicles' tricks that leave something in the world: a wall of
 * smoke nobody can see through, and a winch's rope.
 */

/** How long a smoke screen hangs about (s), and how far out it lands (m). */
const SMOKE_SEC = 14;
const SMOKE_REACH = 11;
const CLOUDS = 7;
const PUFFS = 3;
const CLOUD_R = 3.4;

interface Cloud {
  at: Vector3;
  age: number;
  /** When it lands and opens (s after launch). */
  wait: number;
  size: number;
  puffs: Sprite[];
}

const ab = new Vector3();
const ac = new Vector3();

/** Smoke grenades thrown out in a fan ahead of a vehicle: nobody sees (or aims) through it. */
export class SmokeScreens {
  private readonly clouds: Cloud[] = [];
  private textures: Texture[] = [];

  constructor(private readonly scene: Scene) {}

  /** A salvo from `at`, facing `heading` (rad, clockwise from north). */
  launch(at: Vector3, heading: number): void {
    if (!this.textures.length) this.textures = [0, 1, 2].map(() => cloudTexture());
    for (let i = 0; i < CLOUDS; i++) {
      const a = heading + (i / (CLOUDS - 1) - 0.5) * 2.3;
      const d = SMOKE_REACH * (0.9 + 0.2 * Math.random());
      const x = at.x + Math.sin(a) * d;
      const z = at.z - Math.cos(a) * d;
      const y = Math.max(terrainHeight(x, z), at.y - 1.5);
      const c = this.clouds.find((k) => k.age > SMOKE_SEC) ?? (this.clouds.length < CLOUDS * 3 ? this.add() : this.clouds.reduce((o, k) => (k.age > o.age ? k : o)));
      c.at.set(x, y + 1.7, z);
      c.size = 0.85 + Math.random() * 0.35;
      c.age = 0;
      c.wait = 0.25 + Math.random() * 0.3;
    }
  }

  private add(): Cloud {
    const puffs = Array.from({ length: PUFFS }, (_, i) => {
      const s = new Sprite(new SpriteMaterial({ map: this.textures[i % this.textures.length], color: [0xc9c8c3, 0xbdbcb8, 0xd6d5d0][i % 3], transparent: true, depthWrite: false, opacity: 0 }));
      // It stands on its thin lower edge, so the ground never cuts a line across it.
      s.center.set(0.5, 0.2);
      s.visible = false;
      this.scene.add(s);
      return s;
    });
    const c = { at: new Vector3(), age: Infinity, wait: 0, size: 1, puffs };
    this.clouds.push(c);
    return c;
  }

  update(dt: number): void {
    for (const c of this.clouds) {
      if (c.age > SMOKE_SEC) continue;
      c.age += dt;
      const t = c.age - c.wait;
      const thick = thickness(t);
      c.puffs.forEach((s, i) => {
        s.visible = thick > 0.01;
        if (!s.visible) return;
        const a = (i / PUFFS) * Math.PI * 2 + c.wait * 20;
        const open = Math.min(1, t * 1.4);
        const r = CLOUD_R * 0.45 * open;
        s.position.set(c.at.x + Math.cos(a) * r, c.at.y - 1.9 + (i % 2) * 0.35 + t * 0.05, c.at.z + Math.sin(a) * r);
        const size = CLOUD_R * 2.5 * c.size * (0.2 + 0.8 * open) * (1 + t * 0.025);
        s.scale.set(size * (i % 2 ? -1.15 : 1.15), size, 1);
        s.material.opacity = 0.72 * thick;
      });
    }
  }

  /** Is there enough smoke between two points that one can't be seen from the other? */
  between(a: Vector3, b: Vector3): boolean {
    for (const c of this.clouds) {
      if (thickness(c.age - c.wait) < 0.4) continue;
      ab.copy(b).sub(a);
      const k = Math.max(0, Math.min(1, ac.copy(c.at).sub(a).dot(ab) / (ab.lengthSq() || 1)));
      if (ac.copy(a).addScaledVector(ab, k).distanceToSquared(c.at) < CLOUD_R * CLOUD_R) return true;
    }
    return false;
  }
}

/** One billow: soft lumps piled up, lit from above, thinning out towards the ground. */
function cloudTexture(): Texture {
  const N = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d')!;
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * 36;
    const x = N / 2 + Math.cos(a) * d * 1.05;
    const y = N * 0.52 + Math.sin(a) * d * 0.8;
    const r = 11 + Math.random() * 15 * (1 - d / 60);
    const light = Math.round(178 + 72 * (1 - y / N) + Math.random() * 14 - (i < 14 ? 30 : 0));
    const soft = g.createRadialGradient(x - r * 0.15, y - r * 0.25, 1, x, y, r);
    soft.addColorStop(0, `rgba(${light},${light},${light - 2},0.5)`);
    soft.addColorStop(0.55, `rgba(${light - 10},${light - 10},${light - 11},0.26)`);
    soft.addColorStop(1, `rgba(${light - 20},${light - 20},${light - 20},0)`);
    g.fillStyle = soft;
    g.fillRect(0, 0, N, N);
  }
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createLinearGradient(0, N * 0.55, 0, N * 0.86);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, N, N);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function thickness(t: number): number {
  return t < 0 || t > SMOKE_SEC - 1 ? 0 : Math.min(1, t * 1.6, (SMOKE_SEC - 1 - t) / 4);
}

/** Every smoke screen on the map (set up in main.ts), for whoever's looking for you. */
let screens: SmokeScreens | null = null;
export function setSmoke(s: SmokeScreens): void {
  screens = s;
}
export function smokeBetween(a: Vector3, b: Vector3): boolean {
  return screens?.between(a, b) ?? false;
}

const SEGMENTS = 14;
/** A winch's wire rope: slack it sags, and pulls straight as it takes the weight. */
const SIDES = 6;
const CABLE_R = 0.03;
export class Rope {
  private readonly cable: Mesh;
  private readonly at = new BufferAttribute(new Float32Array((SEGMENTS + 1) * SIDES * 3), 3);

  constructor(scene: Scene) {
    const normals = new Float32Array((SEGMENTS + 1) * SIDES * 3);
    const g = new BufferGeometry().setAttribute('position', this.at).setAttribute('normal', new BufferAttribute(normals, 3));
    const faces: number[] = [];
    for (let i = 0; i < SEGMENTS; i++)
      for (let k = 0; k < SIDES; k++) {
        const a = i * SIDES + k;
        const b = i * SIDES + ((k + 1) % SIDES);
        faces.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
      }
    g.setIndex(faces);
    this.cable = new Mesh(g, new MeshLambertMaterial({ color: 0x9a9da0, side: DoubleSide }));
    this.cable.frustumCulled = false;
    this.cable.visible = false;
    scene.add(this.cable);
  }

  /** A steel cable from `a` to `b`, hanging `sag` m in the middle. */
  show(a: Vector3, b: Vector3, sag: number): void {
    const n = this.cable.geometry.getAttribute('normal') as BufferAttribute;
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    // Square to the cable, on the flat.
    const sx = -(b.z - a.z) / len;
    const sz = (b.x - a.x) / len;
    for (let i = 0; i <= SEGMENTS; i++) {
      const k = i / SEGMENTS;
      const y = a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * sag;
      for (let j = 0; j < SIDES; j++) {
        const t = (j / SIDES) * Math.PI * 2;
        const c = Math.cos(t);
        const u = Math.sin(t);
        this.at.setXYZ(i * SIDES + j, a.x + (b.x - a.x) * k + sx * c * CABLE_R, y + u * CABLE_R, a.z + (b.z - a.z) * k + sz * c * CABLE_R);
        n.setXYZ(i * SIDES + j, sx * c, u, sz * c);
      }
    }
    this.at.needsUpdate = true;
    n.needsUpdate = true;
    this.cable.visible = true;
  }

  hide(): void {
    this.cable.visible = false;
  }
}
