import { CanvasTexture, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type Object3D } from 'three';
import type { StaticBuilder } from '../builder';
import { makeSign } from '../sign';
import { PARADE_LEN, type GlassSink } from './parade';

/*
 * The Coach and Horses: a big white-rendered three-storey pub with a slate roof, next to
 * the shopping parade. Built in the parade's frame, moved along to the pub's
 * centre: the front faces local −Z, ground at y = 0.
 *
 * Inside, a corridor runs straight from the brown front door to the back door
 * and out through a stone archway to the beer garden. Walking in, the bar is on your right (−X): a long bar
 * along the far wall with stools, a few tables, and the pool table further
 * down. On your left (+X) is the lounge: tables and chairs, sofas facing a
 * big TV with the football on, and a big front window with two tables in it.
 * The front: four bays of six-over-six sash windows (window boxes of flowers
 * on the first floor), the name painted big in black, an iron lantern bracket
 * over the main door, black side doors, glazed doors into the lounge and the
 * bar's big window, with bollards, bistro tables and smokers out front.
 */

export const PUB_W = 18;
/** The pub's centre along the parade's frame (local X): joined on to Family Shopper's end, on its left from the street. */
export const PUB_AT = PARADE_LEN / 2 + PUB_W / 2;
const FRONT = -5.5;
const BACK = 8.5;
const H = 3.4;
const TOP = 10;
const T = 0.25;
const GARDEN = 6.5;
const nc = { collide: false } as const;

const WHITE = 0xf2f0ea;
const SLATE = 0x3a3e44;
const BROWN = 0x5a3418;
const WOOD = 0x4a2c1a;
const WOOD_DARK = 0x2e1b10;
const GLASS = 0x2a3e4c;
const FRAME = 0xf8f8f4;
const CARPET = 0x6a1e26;
const BOARDS = 0x7a5232;
const FELT = 0x1e6a34;
const GREY = 0x8a9094;
const STONE = 0xa89272;
const IRON = 0x161718;

/** Where the people inside and out are posted, in this frame (x, z, facing in degrees from local −Z, and seated or not). */
export const PUB_FOLK: { x: number; z: number; face: number; act: 'sit' | 'stool' | 'smokeDrink' | 'chat' | 'lean' | 'stand' }[] = [
  // Behind the bar, and three on stools at it.
  { x: -8.0, z: -0.5, face: 90, act: 'stand' },
  { x: -6.0, z: -2.6, face: -90, act: 'stool' },
  { x: -6.0, z: -0.8, face: -90, act: 'stool' },
  { x: -6.0, z: 1.2, face: -90, act: 'stool' },
  // A game of pool.
  { x: -4.6, z: 3.4, face: 180, act: 'lean' },
  { x: -3.0, z: 6.6, face: -30, act: 'stand' },
  // At a table in the bar.
  { x: -3.6, z: -3.9, face: 180, act: 'sit' },
  // On the sofas watching the match, and at the window tables.
  { x: 4.6, z: 1.3, face: 90, act: 'sit' },
  { x: 4.6, z: 2.6, face: 90, act: 'sit' },
  { x: 3.8, z: -3.6, face: 180, act: 'sit' },
  { x: 6.8, z: -4.6, face: 0, act: 'sit' },
  // Out the front by the door, smoking with their pints, and two at the bistro tables.
  { x: 4.82, z: -6.5, face: -90, act: 'sit' },
  { x: -6.02, z: -6.5, face: 90, act: 'sit' },
  { x: -1.2, z: -6.6, face: 140, act: 'smokeDrink' },
  { x: 1.2, z: -6.8, face: -150, act: 'smokeDrink' },
  { x: 0.1, z: -7.6, face: 0, act: 'smokeDrink' },
  // In the beer garden.
  { x: -5.5, z: 11.2, face: 90, act: 'sit' },
  { x: 3.0, z: 9.95, face: 0, act: 'smokeDrink' },
  { x: 4.4, z: 10.1, face: -20, act: 'chat' },
  { x: 8.3, z: 11.0, face: -60, act: 'smokeDrink' },
];

/**
 * The football on the big telly, live: a pitch seen from the stand, two teams of
 * eleven chasing the ball about, passes, shots and the odd goal, with the score in
 * the corner. It's a small picture (256 × 144) redrawn only a dozen times a second,
 * and only while you're close enough to see it; the rest of the time it costs nothing.
 */
const TV_W = 256;
const TV_H = 144;
/** The pitch on screen: left, top, right, bottom (px). */
const PL = 10, PT = 26, PR = 246, PB = 138;

interface Footballer { x: number; y: number; hx: number; hy: number; team: 0 | 1 }

class FootballTv {
  readonly material: MeshBasicMaterial;
  private readonly g: CanvasRenderingContext2D;
  private readonly tex: CanvasTexture;
  private readonly back: ImageData;
  private readonly players: Footballer[] = [];
  private ball = { x: 128, y: 82, vx: 0, vy: 0 };
  private owner = -1;
  private hold = 0;
  private score = [2, 1];
  private minute = 67;
  private clock = 0;
  private goalFor = 0;
  private goalTeam = 0;
  /** Where the screen is (world), for deciding whether it's worth drawing. */
  readonly at = new Vector3();
  mesh: Mesh | null = null;

  constructor() {
    const cv = document.createElement('canvas');
    cv.width = TV_W;
    cv.height = TV_H;
    this.g = cv.getContext('2d')!;
    this.tex = new CanvasTexture(cv);
    this.tex.colorSpace = SRGBColorSpace;
    this.material = new MeshBasicMaterial({ map: this.tex, toneMapped: false });
    this.back = this.drawBack();
    // Two 4-4-2s plus keepers, each with a home spot they drift back to.
    const shape: [number, number][] = [[0.04, 0.5], [0.2, 0.18], [0.2, 0.39], [0.2, 0.61], [0.2, 0.82], [0.36, 0.15], [0.36, 0.38], [0.36, 0.62], [0.36, 0.85], [0.46, 0.4], [0.46, 0.6]];
    for (const team of [0, 1] as const) {
      for (const [fx, fy] of shape) {
        const hx = PL + (team ? 1 - fx : fx) * (PR - PL);
        const hy = PT + fy * (PB - PT);
        this.players.push({ x: hx, y: hy, hx, hy, team });
      }
    }
    this.owner = 9;
    this.draw();
  }

  /** The stand, the pitch stripes and its markings: drawn once. */
  private drawBack(): ImageData {
    // Drawn straight onto the screen's own canvas and kept as pixels: copying
    // one canvas onto another failed on some Macs (Safari), leaving a black
    // screen with the players smearing trails across it.
    const g = this.g;
    g.fillStyle = '#2a2a3a';
    g.fillRect(0, 0, TV_W, PT - 4);
    for (let i = 0; i < 420; i++) {
      g.fillStyle = ['#c83a3a', '#e8e8e8', '#3a5ac8', '#d8b040', '#444455'][i % 5]!;
      g.fillRect((i * 37) % TV_W, 2 + ((i * 13) % (PT - 8)), 2, 2);
    }
    g.fillStyle = '#1a1a22';
    g.fillRect(0, PT - 4, TV_W, 3); // advertising boards
    g.fillStyle = '#e8c840';
    for (let x = 4; x < TV_W; x += 40) g.fillRect(x, PT - 4, 24, 2);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i % 2 ? '#2f8f3c' : '#29813a';
      g.fillRect(PL - 8 + i * 21, PT - 1, 21, TV_H - PT + 1);
    }
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.5;
    g.strokeRect(PL, PT, PR - PL, PB - PT);
    g.beginPath();
    g.moveTo((PL + PR) / 2, PT);
    g.lineTo((PL + PR) / 2, PB);
    g.stroke();
    g.beginPath();
    g.arc((PL + PR) / 2, (PT + PB) / 2, 16, 0, Math.PI * 2);
    g.stroke();
    const my = (PT + PB) / 2;
    g.strokeRect(PL, my - 26, 30, 52);
    g.strokeRect(PR - 30, my - 26, 30, 52);
    g.strokeRect(PL, my - 11, 10, 22);
    g.strokeRect(PR - 10, my - 11, 10, 22);
    g.fillStyle = '#f4f4f4';
    g.fillRect(PL - 4, my - 8, 3, 16); // goals
    g.fillRect(PR + 1, my - 8, 3, 16);
    return g.getImageData(0, 0, TV_W, TV_H);
  }

  /** Move the match on and redraw, if the screen is shown and you're near enough to watch it. */
  update(dt: number, cameraPos: Vector3): void {
    if (!this.mesh?.visible || this.at.distanceToSquared(cameraPos) > 30 * 30) return;
    this.clock += dt;
    if (this.clock < 1 / 12) return;
    const step = Math.min(0.25, this.clock);
    this.clock = 0;
    this.simulate(step);
    this.draw();
  }

  private simulate(dt: number): void {
    const b = this.ball;
    this.minute += dt / 6; // a match minute every six seconds
    if (this.minute >= 90) {
      this.minute = 1;
      this.score = [0, 0];
    }
    if (this.goalFor > 0) {
      this.goalFor -= dt;
      if (this.goalFor <= 0) {
        // Kick off again from the middle, to the side that conceded.
        b.x = (PL + PR) / 2;
        b.y = (PT + PB) / 2;
        b.vx = b.vy = 0;
        this.owner = this.goalTeam ? 9 : 20;
        for (const p of this.players) {
          p.x = p.hx;
          p.y = p.hy;
        }
      }
      return;
    }
    // Everyone drifts to their spot, shifted towards the ball; the nearest two of each side chase it.
    const near: number[][] = [[], []];
    for (const team of [0, 1]) {
      near[team] = this.players.map((p, i) => [i, (p.x - b.x) ** 2 + (p.y - b.y) ** 2] as const).filter(([i]) => this.players[i]!.team === team && i % 11 !== 0).sort((a, c) => a[1] - c[1]).slice(0, 2).map(([i]) => i);
    }
    this.players.forEach((p, i) => {
      const chase = near[p.team]!.includes(i) && i !== this.owner;
      const tx = chase ? b.x : p.hx + (b.x - (PL + PR) / 2) * (i % 11 === 0 ? 0.04 : 0.45);
      const ty = chase ? b.y : p.hy + (b.y - (PT + PB) / 2) * (i % 11 === 0 ? 0.3 : 0.35);
      const dx = tx - p.x;
      const dy = ty - p.y;
      const d = Math.hypot(dx, dy);
      const speed = (chase ? 34 : 18) * dt;
      if (d > 0.5) {
        p.x += (dx / d) * Math.min(d, speed);
        p.y += (dy / d) * Math.min(d, speed);
      }
    });
    if (this.owner >= 0) {
      // Dribbling towards the other goal, then a pass or a shot.
      const p = this.players[this.owner]!;
      const goalX = p.team ? PL : PR;
      const dir = Math.sign(goalX - p.x);
      p.x += dir * 22 * dt;
      p.y += Math.sin(this.minute * 9 + this.owner) * 10 * dt;
      b.x = p.x + dir * 3;
      b.y = p.y + 1;
      this.hold -= dt;
      if (this.hold <= 0) {
        const toGoal = Math.abs(goalX - p.x);
        if (toGoal < 60 && Math.random() < 0.5) {
          // A shot: at the goal, a little either side.
          const ty = (PT + PB) / 2 + (Math.random() - 0.5) * 30;
          this.kick(goalX - b.x, ty - b.y, 150);
        } else {
          // A pass to a team-mate, mostly forwards.
          const mates = this.players.map((q, i) => [q, i] as const).filter(([q, i]) => q.team === p.team && i !== this.owner && (q.x - p.x) * dir > -20);
          const [q] = mates[Math.floor(Math.random() * mates.length)] ?? [p];
          this.kick(q.x - b.x, q.y - b.y, 90);
        }
      }
      return;
    }
    // The ball rolling free, slowing down; whoever reaches it first has it.
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vx *= Math.pow(0.35, dt);
    b.vy *= Math.pow(0.35, dt);
    if (b.y < PT + 1 || b.y > PB - 1) b.vy = -b.vy;
    b.y = Math.max(PT + 1, Math.min(PB - 1, b.y));
    const my = (PT + PB) / 2;
    if (b.x < PL || b.x > PR) {
      if (Math.abs(b.y - my) < 8) {
        // In the net!
        this.goalTeam = b.x > PR ? 0 : 1;
        this.score[this.goalTeam]!++;
        this.goalFor = 3;
        return;
      }
      // Wide: a goal kick to the keeper.
      this.owner = b.x < PL ? 0 : 11;
      this.hold = 0.8;
      return;
    }
    let best = -1;
    let bestD = 25;
    this.players.forEach((p, i) => {
      const d = (p.x - b.x) ** 2 + (p.y - b.y) ** 2;
      if (d < bestD) {
        best = i;
        bestD = d;
      }
    });
    if (best >= 0 && Math.hypot(b.vx, b.vy) < 120) {
      this.owner = best;
      this.hold = 0.6 + Math.random() * 1.4;
    }
  }

  private kick(dx: number, dy: number, speed: number): void {
    const d = Math.hypot(dx, dy) || 1;
    const b = this.ball;
    const owner = this.players[this.owner]!;
    b.vx = (dx / d) * speed;
    b.vy = (dy / d) * speed;
    // Clear of the kicker's feet so they don't trap it again at once.
    b.x = owner.x + (dx / d) * 6;
    b.y = owner.y + (dy / d) * 6;
    this.owner = -1;
  }

  private draw(): void {
    const g = this.g;
    g.putImageData(this.back, 0, 0);
    for (const p of this.players) {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(p.x - 2, p.y + 1, 5, 2);
      g.fillStyle = p.team ? '#f4f4f4' : '#d81c1c';
      g.fillRect(p.x - 2, p.y - 6, 4, 5);
      g.fillStyle = p.team ? '#1a2a6a' : '#ffffff';
      g.fillRect(p.x - 2, p.y - 1, 4, 2);
      g.fillStyle = '#222';
      g.fillRect(p.x - 2, p.y + 1, 1, 2);
      g.fillRect(p.x + 1, p.y + 1, 1, 2);
    }
    for (const i of [0, 11]) {
      const k = this.players[i]!;
      g.fillStyle = i ? '#3ac83a' : '#e8d020'; // keepers in their own colours
      g.fillRect(k.x - 2, k.y - 6, 4, 5);
    }
    g.fillStyle = '#ffffff';
    g.fillRect(this.ball.x - 1, this.ball.y - 1, 3, 3);
    g.fillStyle = 'rgba(10,10,30,0.85)';
    g.fillRect(6, 4, 98, 15);
    g.fillStyle = '#ffffff';
    g.font = 'bold 10px sans-serif';
    g.fillText(`RED ${this.score[0]} - ${this.score[1]} WHI  ${Math.floor(this.minute)}′`, 10, 15);
    if (this.goalFor > 0 && Math.floor(this.goalFor * 4) % 2 === 0) {
      g.fillStyle = 'rgba(10,10,30,0.8)';
      g.fillRect(78, 60, 100, 26);
      g.fillStyle = '#ffe040';
      g.font = 'bold 20px sans-serif';
      g.fillText('GOAL!', 98, 80);
    }
    this.tex.needsUpdate = true;
  }
}

/** The pub's telly (one pub, one telly). */
export const pubTv = new FootballTv();

/**
 * The old stone back wall as one texture: courses of sandstone blocks in mixed buff, grey and brown,
 * with patches of red brick where it's been mended. Openings are cut out so the wall shows through.
 * `x0` is the wall's local X at its left edge seen from outside (facing −Z).
 */
function stoneFace(w: number, h: number, x0: number, holes: { a0: number; a1: number; b0: number; b1: number }[]): Mesh {
  const cv = document.createElement('canvas');
  const ppm = 56;
  cv.width = Math.round(w * ppm);
  cv.height = Math.round(h * ppm);
  const g = cv.getContext('2d')!;
  g.fillStyle = '#8c7c64';
  g.fillRect(0, 0, cv.width, cv.height);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tones = ['#b8a282', '#a99272', '#c2ae8c', '#9c8868', '#b09a7a', '#a08a6e', '#bca688', '#94826a'];
  for (let y = 0; y < cv.height; ) {
    const ch = Math.round((0.18 + rnd() * 0.16) * ppm);
    for (let x = -Math.round(rnd() * 20); x < cv.width; ) {
      const cw = Math.round((0.3 + rnd() * 0.6) * ppm);
      g.fillStyle = tones[Math.floor(rnd() * tones.length)]!;
      g.fillRect(x + 2, y + 2, cw - 3, ch - 3);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(x + 2, y + 2, cw - 3, 3);
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.fillRect(x + 2, y + ch - 4, cw - 3, 3);
      x += cw;
    }
    y += ch;
  }
  // Brick patches: beside the archway, and up behind the ivy on the right.
  const brick = (bx0: number, bx1: number, by0: number, by1: number) => {
    const px0 = (bx0 - x0) * ppm;
    const px1 = (bx1 - x0) * ppm;
    const top = cv.height - by1 * ppm;
    const bot = cv.height - by0 * ppm;
    g.fillStyle = '#7a6a5a';
    g.fillRect(px0, top, px1 - px0, bot - top);
    for (let y = top, row = 0; y < bot; y += 0.075 * ppm, row++) {
      for (let x = px0 - (row % 2) * 0.11 * ppm; x < px1; x += 0.225 * ppm) {
        g.fillStyle = ['#a4523a', '#9a4a34', '#b05c40', '#8e4632'][Math.floor(rnd() * 4)]!;
        g.fillRect(Math.max(px0, x + 1), y + 1, Math.min(0.225 * ppm - 2, px1 - x - 1), 0.075 * ppm - 2);
      }
    }
  };
  brick(-3.6, -1.4, 0, 2.7);
  brick(5.4, 7.4, 0.6, 3.6);
  // Cut the openings out.
  g.globalCompositeOperation = 'destination-out';
  for (const o of holes) g.fillRect((o.a0 - x0) * ppm, cv.height - o.b1 * ppm, (o.a1 - o.a0) * ppm, (o.b1 - o.b0) * ppm);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new Mesh(new PlaneGeometry(w, h), new MeshLambertMaterial({ map: tex, alphaTest: 0.5 }));
  mesh.receiveShadow = true;
  return mesh;
}

/** The pub's name in stacked serif lettering, painted on the wall: transparent round the letters. */
function paintedName(): Mesh {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#16171a';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = '600 34px Georgia, "Times New Roman", serif';
  g.fillText('THE', 200, 62);
  const big = (text: string, y: number, size: number) => {
    g.font = `bold ${size}px Georgia, "Times New Roman", serif`;
    let s = size;
    while (g.measureText(text).width > 470 && s > 20) g.font = `bold ${(s -= 4)}px Georgia, "Times New Roman", serif`;
    g.fillText(text, 256, y);
  };
  big('COACH', 168, 118);
  big('&', 290, 118);
  big('HORSES', 410, 118);
  // A fine flourish under the name.
  g.fillRect(150, 448, 212, 4);
  g.fillRect(226, 462, 60, 3);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new Mesh(new PlaneGeometry(3.1, 3.1), new MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.35 }));
  mesh.receiveShadow = true;
  return mesh;
}

export function buildPub(b: StaticBuilder, glass?: GlassSink): Object3D[] {
  const x0 = -PUB_W / 2;
  const x1 = PUB_W / 2;
  const v = b.sibling(53);
  const glow = b.sibling(54);
  const solid = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, col: number) => {
    v.box(cx, cy, cz, sx, sy, sz, col, nc);
    b.collider(cx, cy, cz, sx, sy, sz);
  };

  // A plinth under the pub and its garden, down into the ground wherever it falls away.
  b.box(0, -1.4, (FRONT + BACK + GARDEN) / 2, PUB_W + 0.4, 3, BACK - FRONT + GARDEN + 0.4, 0x8a8a84);

  // ---- The shell: a white rendered three-storey front with four bays of sash windows ----
  // From the street (local +X on your left): glazed double doors into the lounge, a black side door,
  // the main entrance under an iron lantern bracket, another black door, and the bar's big window.
  const door = { a0: -0.85, a1: 0.85, b0: 0, b1: 2.5 };
  const loungeDoors = { a0: 5.2, a1: 7.9, b0: 0.15, b1: 2.6 };
  const bigWin = { a0: -8.0, a1: -4.6, b0: 0.75, b1: 2.4 };
  b.wall('x', FRONT, x0, x1, 0, H, T, WHITE, [door, loungeDoors, bigWin]);
  // The back is old stone (see the beer garden below): an open archway at the end of the corridor and a small barred window.
  const backDoor = { a0: -1.1, a1: 1.1, b0: 0, b1: 2.55 };
  const backWin = { a0: -5.7, a1: -4.5, b0: 1.0, b1: 2.3 };
  b.wall('x', BACK, x0, x1, 0, H, T, STONE, [backDoor, backWin]);
  b.wall('z', x0 + T / 2, FRONT, BACK, 0, H, T, WHITE);
  b.wall('z', x1 - T / 2, FRONT, BACK, 0, H, T, WHITE);
  // The corridor: two walls from the front door straight through to the back door, each with a way into its room.
  const way = { a0: -4.6, a1: -2.2, b0: 0, b1: 2.4 };
  b.wall('z', -1.15, FRONT + T, BACK - T, 0, H, 0.15, WHITE, [way]);
  b.wall('z', 1.15, FRONT + T, BACK - T, 0, H, 0.15, WHITE, [way]);
  const mid = (FRONT + BACK) / 2;
  // The two floors upstairs: solid.
  b.box(0, (H + TOP) / 2, mid, PUB_W, TOP - H, BACK - FRONT, WHITE, { jitter: 0.02 });

  // Six-over-six sash windows: white frame, glass, glazing bars and a meeting rail. `s` is outwards (±Z).
  const sash = (x: number, y: number, z: number, s: number, w: number, h: number, frame = FRAME) => {
    const FRAME = frame;
    b.box(x, y, z + s * 0.03, w + 0.14, h + 0.14, 0.06, FRAME, nc);
    b.box(x, y, z + s * 0.055, w, h, 0.03, GLASS, nc);
    for (const dx of [-w / 6, w / 6]) b.box(x + dx, y, z + s * 0.08, 0.035, h, 0.025, FRAME, nc);
    for (const dy of [-h / 4, h / 4]) b.box(x, y + dy, z + s * 0.08, w, 0.03, 0.025, FRAME, nc);
    b.box(x, y, z + s * 0.085, w, 0.06, 0.035, FRAME, nc); // meeting rail
  };
  const BAYS = [6.75, 2.25, -2.25, -6.75];
  const F1 = 4.95; // first-floor window centre
  const F2 = 8.2; // second-floor window centre
  const FLOWERS = [0xd8285a, 0xe8487a, 0xa03cb0, 0xf06a8a, 0xffffff];
  BAYS.forEach((x, i) => {
    // First floor: grey lintel above, grey sill, and a window box spilling over with flowers.
    sash(x, F1, FRONT, -1, 1.15, 1.9);
    b.box(x, F1 + 1.2, FRONT - 0.07, 1.75, 0.3, 0.14, GREY, nc);
    b.box(x, F1 - 1.03, FRONT - 0.1, 1.45, 0.08, 0.2, GREY, nc);
    b.box(x, F1 - 0.9, FRONT - 0.28, 1.25, 0.24, 0.26, 0x2a2a2a, nc);
    for (let k = 0; k < 9; k++) {
      const fx = x - 0.56 + k * 0.14;
      b.box(fx, F1 - 0.7 + (k % 3) * 0.03, FRONT - 0.3 + ((k * 7) % 3) * 0.05 - 0.05, 0.17, 0.12, 0.17, k % 2 ? 0x3a7a2e : 0x2e6a26, nc);
      b.box(fx + 0.03, F1 - 0.62 + (k % 2) * 0.04, FRONT - 0.32 - (k % 3) * 0.04, 0.09, 0.08, 0.09, FLOWERS[(k + i) % FLOWERS.length]!, nc);
    }
    for (let k = 0; k < 4; k++) b.box(x - 0.45 + k * 0.3, F1 - 1.1, FRONT - 0.44, 0.1, 0.22, 0.06, 0x3a7a2e, nc); // trailing leaves
    // Second floor: a slightly shorter sash on a grey sill.
    sash(x, F2, FRONT, -1, 1.15, 1.75);
    b.box(x, F2 - 0.97, FRONT - 0.1, 1.45, 0.08, 0.2, GREY, nc);
  });
  // The back: plainer sashes on both floors.
  // The back: dark-framed sashes set in the stone, on dressed-stone sills and lintels.
  for (const x of [-6.6, -2.4, 5.6]) {
    for (const y of [F1, F2]) {
      sash(x, y, BACK + T / 2, 1, 1.0, 1.6, 0x1c2420);
      b.box(x, y - 0.92, BACK + T / 2 + 0.1, 1.4, 0.14, 0.2, 0xc8b898, nc);
      b.box(x, y + 0.95, BACK + T / 2 + 0.06, 1.4, 0.26, 0.12, 0xc8b898, nc);
    }
  }
  // The open end (+X, away from the shops) gets windows on all three floors, so it isn't a blank wall.
  for (let z = FRONT + 2.2; z < BACK - 1.5; z += 3.2) {
    for (const y of [1.7, F1, F2]) {
      b.box(x1 + 0.03, y, z, 0.06, 1.6, 1.2, FRAME, nc);
      b.box(x1 + 0.06, y, z, 0.04, 1.4, 1.0, GLASS, nc);
      b.box(x1 + 0.08, y, z, 0.03, 0.05, 1.0, FRAME, nc);
      b.box(x1 + 0.1, y - 0.85, z, 0.18, 0.08, 1.35, GREY, nc);
    }
  }

  // A low slate roof with dark eaves, a gutter and a downpipe, and three brick chimney stacks.
  const half = (BACK - FRONT) / 2 + 0.4;
  const PITCH = 22;
  const rise = Math.tan((PITCH * Math.PI) / 180) * half;
  for (const s of [-1, 1]) b.box(0, TOP + rise / 2 + 0.1, mid + s * half * 0.5, PUB_W + 0.4, 0.16, half / Math.cos((PITCH * Math.PI) / 180) + 0.1, SLATE, { pitchDeg: s * PITCH });
  b.box(0, TOP + rise + 0.12, mid, PUB_W + 0.4, 0.14, 0.3, 0x2a2e33, nc); // ridge
  // The gable ends under the roof, stepped to its slope.
  for (let k = 0; k < 8; k++) {
    const d = (BACK - FRONT) * (1 - (k + 0.5) / 8);
    b.box(0, TOP + (rise * (k + 0.5)) / 8, mid, PUB_W, rise / 8 + 0.01, d, WHITE, nc);
  }
  b.box(0, TOP - 0.05, FRONT - 0.22, PUB_W + 0.4, 0.3, 0.3, 0x1e2226, nc); // eaves
  b.box(0, TOP - 0.22, FRONT - 0.42, PUB_W + 0.4, 0.14, 0.16, 0x1e2226, nc); // gutter
  b.rod(x0 + 0.25, TOP / 2, FRONT - 0.4, 0.055, TOP, 0x1e2226, nc); // downpipe
  const BRICK = 0xa4583a;
  for (const [cx, w] of [[x1 - 0.8, 1.5], [3.4, 0.8], [x0 + 0.8, 1.2]] as const) {
    b.box(cx, TOP + rise + 0.9, mid, w, 2.2, 0.9, BRICK, { jitter: 0.05 });
    b.box(cx, TOP + rise + 2.05, mid, w + 0.12, 0.14, 1.02, 0x8a4a32, nc);
    for (let k = 0; k < Math.round(w / 0.4); k++) b.rod(cx - w / 2 + 0.25 + k * 0.4, TOP + rise + 2.3, mid, 0.1, 0.36, 0xb06038, nc);
  }
  // A satellite dish on the big stack, and a TV aerial on the middle one.
  b.rod(x1 - 1.65, TOP + rise + 1.2, mid - 0.2, 0.32, 0.06, 0xd8d8d4, { collide: false, rollDeg: 70 });
  b.box(x1 - 1.58, TOP + rise + 1.2, mid - 0.2, 0.12, 0.05, 0.05, 0x5a5a5a, nc);
  b.rod(3.4, TOP + rise + 3.2, mid, 0.025, 1.9, 0x8a8a8e, nc);
  for (let k = 0; k < 4; k++) b.box(3.4 + 0.2, TOP + rise + 3.7 - k * 0.12, mid, 0.9 - k * 0.12, 0.02, 0.02, 0x8a8a8e, nc);

  // ---- Ground floor: black skirting, doors, windows, lamps ----
  b.box(0, 0.25, FRONT - 0.14, PUB_W, 0.5, 0.04, 0x1a1a1a, nc);
  // The bar's big window, real glass (it smashes), in a black frame with net curtains behind.
  if (glass) glass(b.toWorld((bigWin.a0 + bigWin.a1) / 2, (bigWin.b0 + bigWin.b1) / 2, FRONT), new Vector3(bigWin.a1 - bigWin.a0, bigWin.b1 - bigWin.b0, 0.03), b.rotation);
  else b.box((bigWin.a0 + bigWin.a1) / 2, (bigWin.b0 + bigWin.b1) / 2, FRONT, bigWin.a1 - bigWin.a0, bigWin.b1 - bigWin.b0, 0.05, GLASS);
  const frameAround = (w: { a0: number; a1: number; b0: number; b1: number }, bars: number[], rails: number[]) => {
    const cx = (w.a0 + w.a1) / 2;
    const cy = (w.b0 + w.b1) / 2;
    b.box(cx, w.b1 + 0.05, FRONT - 0.1, w.a1 - w.a0 + 0.16, 0.12, 0.14, IRON, nc);
    b.box(cx, w.b0 - 0.04, FRONT - 0.12, w.a1 - w.a0 + 0.2, 0.1, 0.18, IRON, nc);
    for (const x of [w.a0 + 0.05, w.a1 - 0.05, ...bars]) b.box(x, cy, FRONT - 0.1, 0.1, w.b1 - w.b0, 0.12, IRON, nc);
    for (const y of rails) b.box(cx, y, FRONT - 0.1, w.a1 - w.a0, 0.08, 0.1, IRON, nc);
  };
  frameAround(bigWin, [], []);
  for (const s of [-1, 1]) v.box(bigWin.a0 + 0.45 + (s > 0 ? bigWin.a1 - bigWin.a0 - 0.9 : 0), 1.55, FRONT + T + 0.05, 0.7, 1.6, 0.03, 0xf0ece0, nc); // curtains
  // The lounge's glazed double doors: four glass leaves (they smash too) in black frames.
  if (glass) glass(b.toWorld((loungeDoors.a0 + loungeDoors.a1) / 2, (loungeDoors.b0 + loungeDoors.b1) / 2, FRONT), new Vector3(loungeDoors.a1 - loungeDoors.a0, loungeDoors.b1 - loungeDoors.b0, 0.03), b.rotation);
  else b.box((loungeDoors.a0 + loungeDoors.a1) / 2, (loungeDoors.b0 + loungeDoors.b1) / 2, FRONT, loungeDoors.a1 - loungeDoors.a0, loungeDoors.b1 - loungeDoors.b0, 0.05, GLASS);
  const q = (loungeDoors.a1 - loungeDoors.a0) / 4;
  frameAround(loungeDoors, [loungeDoors.a0 + q, loungeDoors.a0 + 2 * q, loungeDoors.a0 + 3 * q], [0.5, 2.15]);
  for (const k of [1, 2]) b.box(loungeDoors.a0 + k * q + (k === 1 ? 0.12 : -0.12), 1.15, FRONT - 0.2, 0.03, 0.4, 0.03, 0xb8b8b0, nc); // handles
  // Two black side doors, each with a little glazed panel and a notice in it.
  for (const x of [3.1, -3.1]) {
    b.box(x, 1.25, FRONT - 0.07, 1.25, 2.5, 0.08, IRON, nc);
    b.box(x, 1.25, FRONT - 0.1, 1.05, 2.35, 0.04, 0x141414, nc);
    b.box(x, 1.85, FRONT - 0.13, 0.7, 0.6, 0.02, 0x2a3640, nc);
    b.box(x - 0.15, 1.85, FRONT - 0.14, 0.22, 0.3, 0.01, 0xe8e0c8, nc);
    b.box(x + 0.18, 1.88, FRONT - 0.14, 0.2, 0.26, 0.01, 0xc83a3a, nc);
    b.box(x + 0.4, 1.15, FRONT - 0.15, 0.04, 0.12, 0.04, 0xb8b8b0, nc);
  }
  // The main entrance: a deep reveal and brown double doors standing open into the corridor.
  for (const x of [door.a0 + 0.05, door.a1 - 0.05]) b.box(x, 1.25, FRONT - 0.12, 0.12, 2.5, 0.16, BROWN, nc);
  b.box(0, 2.56, FRONT - 0.12, 1.94, 0.14, 0.16, BROWN, nc);
  for (const s of [-1, 1]) {
    b.box(s * 0.82, 1.2, FRONT + 0.45, 0.06, 2.3, 0.8, WOOD, nc); // the doors, swung back against the reveal
    b.box(s * 0.78, 1.1, FRONT + 0.7, 0.04, 0.05, 0.12, 0xc8a040, nc);
  }
  b.box(0, 0.11, FRONT - 0.3, 1.9, 0.06, 0.6, 0x6a6a64, nc); // step
  // A painted board for the real ales beside the door.
  b.box(-1.55, 1.7, FRONT - 0.06, 0.6, 0.75, 0.03, 0xf0e8d0, nc);
  b.box(-1.55, 1.85, FRONT - 0.08, 0.4, 0.1, 0.01, 0x3a2a1a, nc);
  b.box(-1.55, 1.6, FRONT - 0.08, 0.3, 0.06, 0.01, 0x7a2a1a, nc);
  // The iron lantern bracket over the door: a rail on two scrolled struts with a lantern hanging from it.
  b.box(0, 3.35, FRONT - 0.5, 3.6, 0.045, 0.045, IRON, nc);
  for (const s of [-1, 1]) {
    b.box(s * 1.85, 3.0, FRONT - 0.04, 0.12, 0.8, 0.04, IRON, nc); // wall plates
    b.box(s * 1.85, 3.35, FRONT - 0.27, 0.04, 0.04, 0.46, IRON, nc); // arms back to the wall
    b.box(s * 1.32, 3.06, FRONT - 0.5, 1.15, 0.035, 0.035, IRON, { collide: false, rollDeg: s * -28 }); // struts
    for (let k = 0; k < 3; k++) b.box(s * (0.55 + k * 0.42), 3.24 - k * 0.01, FRONT - 0.5, 0.16, 0.16, 0.025, IRON, { collide: false, rollDeg: 45 }); // scrollwork
  }
  b.box(0, 3.22, FRONT - 0.5, 0.025, 0.22, 0.025, IRON, nc);
  b.box(0, 3.08, FRONT - 0.5, 0.42, 0.07, 0.42, IRON, nc);
  b.box(0, 2.84, FRONT - 0.5, 0.3, 0.42, 0.3, IRON, nc);
  glow.box(0, 2.84, FRONT - 0.5, 0.33, 0.34, 0.33, 0xffe0a8, nc);
  b.box(0, 2.6, FRONT - 0.5, 0.2, 0.06, 0.2, IRON, nc);
  // Little black wall lamps down the front, and the alarm box.
  for (const x of [8.55, 4.55, -4.15, -8.55]) {
    b.box(x, 2.85, FRONT - 0.1, 0.12, 0.26, 0.14, IRON, nc);
    glow.box(x, 2.7, FRONT - 0.12, 0.08, 0.03, 0.08, 0xffe0a8, nc);
  }
  b.box(-4.5, F1 - 0.2, FRONT - 0.07, 0.38, 0.46, 0.12, 0xf4f4f0, nc);
  b.box(-4.5, F1 - 0.2, FRONT - 0.14, 0.14, 0.14, 0.04, 0x2a5ad8, nc);

  // ---- The name, painted big in black letters on the white front, up between the first two bays ----
  // (built further down with the other decor)

  // A paved forecourt of stone flags out to the road's pavement, with black bollards along the kerb,
  // a couple of bistro tables, and chalkboards out by the door.
  b.box(0, 0.06, FRONT - 1.1, PUB_W + 0.4, 0.12, 2.2, 0xb3ab98, nc);
  for (let x = x0 + 0.6; x <= x1 - 0.5; x += 1.8) b.box(x, 0.125, FRONT - 1.1, 0.03, 0.005, 2.2, 0x8a8478, nc);
  for (const x of [8.4, 5.6, 2.2, -2.2, -4.4, -7.0]) {
    b.rod(x, 0.55, FRONT - 1.95, 0.075, 0.9, IRON);
    b.box(x, 1.03, FRONT - 1.95, 0.17, 0.06, 0.17, IRON, nc);
  }
  const bistro = (tx: number, tz: number, chairs: [number, number, number][]) => {
    b.rod(tx, 0.4, tz, 0.035, 0.7, IRON, nc);
    b.rod(tx, 0.76, tz, 0.34, 0.03, IRON);
    b.rod(tx, 0.14, tz, 0.22, 0.03, IRON, nc);
    for (const [dx, dz, yaw] of chairs) {
      b.pushFrame(tx + dx, 0, tz + dz, yaw);
      b.box(0, 0.45, 0, 0.42, 0.04, 0.42, IRON, nc);
      b.box(0, 0.72, 0.19, 0.42, 0.5, 0.03, IRON, nc);
      for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]] as const) b.box(lx, 0.22, lz, 0.03, 0.45, 0.03, IRON, nc);
      b.popFrame();
    }
  };
  bistro(4.2, FRONT - 1.0, [[0.62, 0, -90], [-0.62, 0, 90]]);
  bistro(-5.4, FRONT - 1.0, [[-0.62, 0, 90], [0, -0.6, 0]]);
  bistro(-7.6, FRONT - 1.0, [[0.62, 0, -90], [-0.6, 0, 90]]);
  // Chalkboards: a black one with the menu pinned up, and a green one for the pool league.
  b.box(2.0, 0.55, FRONT - 1.5, 0.6, 1.0, 0.06, 0x1a1a1a, { collide: false, pitchDeg: 10 });
  b.box(2.0, 0.6, FRONT - 1.54, 0.45, 0.6, 0.01, 0xf0ece0, { collide: false, pitchDeg: 10 });
  b.box(-2.9, 0.55, FRONT - 1.5, 0.6, 1.0, 0.06, 0x1a1a1a, { collide: false, pitchDeg: 10 });
  b.box(-2.9, 0.6, FRONT - 1.54, 0.5, 0.75, 0.01, 0x3aa84a, { collide: false, pitchDeg: 10 });
  b.box(-2.9, 0.75, FRONT - 1.56, 0.4, 0.12, 0.01, 0xf4f4f0, { collide: false, pitchDeg: 10 });

  // ---- Inside: floors, ceilings, linings and lights ----
  solid(0, 0.075, (FRONT + BACK) / 2, PUB_W - 0.1, 0.15, BACK - FRONT - 0.1, BOARDS);
  v.box(-5, 0.16, (FRONT + BACK) / 2, 7.4, 0.02, BACK - FRONT - 0.6, 0x6e4628, nc); // bar boards
  v.box(5, 0.16, (FRONT + BACK) / 2, 7.4, 0.02, BACK - FRONT - 0.6, CARPET, nc); // lounge carpet
  for (let z = FRONT + 1; z < BACK - 0.5; z += 1.4) v.box(5, 0.175, z, 7.2, 0.005, 0.12, 0x8a6a2a, nc); // carpet pattern
  v.box(0, 0.165, (FRONT + BACK) / 2, 2.1, 0.02, BACK - FRONT - 0.4, 0x5a4a3e, nc); // corridor runner
  solid(0, H - 0.1, (FRONT + BACK) / 2, PUB_W, 0.2, BACK - FRONT, 0xe8e0d0);
  v.box(0, H - 0.21, (FRONT + BACK) / 2, PUB_W - 0.5, 0.02, BACK - FRONT - 0.5, 0xf0e8d8, nc);
  // Dark wood panelling up to the dado rail, cream above.
  for (const [x, sz] of [[x0 + T + 0.01, 1], [x1 - T - 0.01, 1]] as const) {
    v.box(x, 0.6, (FRONT + BACK) / 2, 0.02, 1.0, BACK - FRONT - 0.5, WOOD, nc);
    v.box(x, 2.2, (FRONT + BACK) / 2, 0.02, 2.0 * sz, BACK - FRONT - 0.5, 0xeee4cc, nc);
  }
  for (const s of [-1, 1]) {
    v.box(s * 5, 0.6, BACK - T - 0.01, 7.4, 1.0, 0.02, WOOD, nc);
    v.box(s * 5, 2.2, BACK - T - 0.01, 7.4, 2.0, 0.02, 0xeee4cc, nc);
  }
  // The corridor walls lined too (both faces, round the way into each room), with a dado rail.
  for (const s of [-1, 1]) for (const face of [-1, 1]) {
    const x = s * 1.15 + face * 0.12;
    for (const [z0, z1] of [[FRONT + T, way.a0], [way.a1, BACK - T]] as const) {
      v.box(x, 0.6, (z0 + z1) / 2, 0.01, 0.9, z1 - z0, WOOD, nc);
      v.box(x, 2.15, (z0 + z1) / 2, 0.01, 2.0, z1 - z0, 0xeee4cc, nc);
      v.box(x + face * 0.01, 1.06, (z0 + z1) / 2, 0.02, 0.05, z1 - z0, WOOD_DARK, nc);
    }
  }
  for (const x of [-6.5, -3.2, 3.2, 6.5]) for (const z of [-3, 1, 5]) glow.box(x, H - 0.24, z, 0.7, 0.05, 0.7, 0xffd9a0, nc);
  for (const z of [-3, 1, 5]) glow.box(0, H - 0.24, z, 0.4, 0.05, 0.4, 0xffd9a0, nc);

  // ---- The bar (on your right): a long bar along the far wall, stools, tables, and the pool table ----
  const barX = -7.0;
  solid(barX, 0.6, -0.4, 0.7, 1.2, 6.2, WOOD);
  v.box(barX, 1.22, -0.4, 0.85, 0.05, 6.3, WOOD_DARK, nc); // bar top
  v.box(barX + 0.36, 0.15, -0.4, 0.04, 0.06, 6.2, 0xc8a040, nc); // brass foot rail
  // Pumps along the bar.
  for (let k = 0; k < 5; k++) {
    const z = -2.6 + k * 0.9;
    v.box(barX, 1.4, z, 0.05, 0.32, 0.05, 0xd8d8d0, nc);
    v.box(barX + 0.06, 1.55, z, 0.03, 0.1, 0.08, [0xd81c1c, 0x1c5ad8, 0xe8c040, 0x1a1a1a, 0x2a8a3a][k]!, nc);
  }
  v.box(barX, 1.35, 2.1, 0.4, 0.22, 0.4, 0x1a1a1a, nc); // till
  // The back bar: optics, shelves of bottles, a mirror and fridges.
  v.box(x0 + 0.45, 1.8, -0.4, 0.3, 1.8, 6.0, WOOD_DARK, nc);
  v.box(x0 + 0.62, 2.3, -0.4, 0.02, 0.8, 5.0, 0x9aa8b4, nc); // mirror
  for (let r = 0; r < 2; r++) for (let k = 0; k < 16; k++) v.box(x0 + 0.62, 1.45 + r * 0.42, -3.1 + k * 0.36, 0.08, 0.26, 0.08, [0x5a3a1a, 0x2f6b3a, 0xd8b04a, 0x8a2a2a, 0xd8e8f0][(k + r * 3) % 5]!, nc);
  for (let k = 0; k < 3; k++) {
    solid(x0 + 0.55, 0.45, -2.4 + k * 1.1, 0.5, 0.9, 1.0, 0x2a2a2e);
    v.box(x0 + 0.81, 0.45, -2.4 + k * 1.1, 0.02, 0.7, 0.85, 0x9ac8d8, nc);
  }
  // Stools in front of the bar.
  for (const z of [-2.6, -0.8, 1.2, 2.6]) {
    v.rod(-6.0, 0.4, z, 0.04, 0.7, 0x1a1a1a, nc);
    v.box(-6.0, 0.76, z, 0.42, 0.08, 0.42, 0x6a1a1a, nc);
  }
  // Pints on the bar.
  for (const z of [-2.5, -0.7, 1.3]) v.box(barX + 0.25, 1.33, z, 0.08, 0.17, 0.08, 0xc8901a, nc);
  // Two tables with chairs in the middle of the bar.
  const table = (x: number, z: number, round = true) => {
    v.rod(x, 0.42, z, 0.05, 0.6, 0x1a1a1a, nc);
    solid(x, 0.75, z, round ? 0.8 : 1.2, 0.05, 0.8, WOOD);
    for (const [dx, dz] of [[0, -0.75], [0, 0.75]] as const) {
      v.box(x + dx, 0.5, z + dz, 0.45, 0.06, 0.45, WOOD_DARK, nc);
      v.box(x + dx, 0.85, z + dz + Math.sign(dz) * 0.21, 0.45, 0.65, 0.05, WOOD_DARK, nc);
      for (const lx of [-0.18, 0.18]) for (const lz of [-0.18, 0.18]) v.box(x + dx + lx, 0.32, z + dz + lz, 0.04, 0.32, 0.04, WOOD_DARK, nc);
    }
    v.box(x + 0.15, 0.86, z - 0.1, 0.08, 0.17, 0.08, 0xc8901a, nc); // a pint
  };
  table(-3.6, -3.1);
  table(-3.6, 0.2);
  // The pool table further down.
  const poolX = -4.4;
  const poolZ = 5.0;
  solid(poolX, 0.45, poolZ, 1.3, 0.75, 2.3, WOOD);
  v.box(poolX, 0.83, poolZ, 1.1, 0.02, 2.1, FELT, nc);
  for (const s of [-1, 1]) {
    v.box(poolX + s * 0.6, 0.86, poolZ, 0.1, 0.08, 2.3, WOOD_DARK, nc);
    v.box(poolX, 0.86, poolZ + s * 1.1, 1.3, 0.08, 0.1, WOOD_DARK, nc);
  }
  const balls = [0xffffff, 0xe8c040, 0xd81c1c, 0xe8c040, 0xd81c1c, 0x1a1a1a, 0xe8c040, 0xd81c1c];
  balls.forEach((c, i) => v.box(poolX - 0.25 + (i % 4) * 0.12, 0.88, poolZ + 0.3 + Math.floor(i / 4) * 0.12 - (i ? 0 : 1.2), 0.06, 0.06, 0.06, c, nc));
  v.rod(poolX + 0.4, 0.9, poolZ - 0.4, 0.015, 1.45, 0xc8a070, { collide: false, pitchDeg: 90, yawDeg: 20 }); // cue on the table
  v.box(poolX, 2.3, poolZ, 0.5, 0.12, 1.4, 0x1a5a2a, nc); // lamp over it
  glow.box(poolX, 2.22, poolZ, 0.44, 0.03, 1.3, 0xfff0c8, nc);
  v.rod(poolX, 2.85, poolZ, 0.01, 1.0, 0x1a1a1a, nc);
  for (let k = 0; k < 4; k++) v.rod(x0 + 0.32, 1.2, 4.2 + k * 0.2, 0.014, 1.45, 0xc8a070, nc); // cue rack
  v.box(-2.2, 1.7, BACK - T - 0.03, 0.45, 0.45, 0.04, 0x1a1a1a, nc); // dartboard
  v.box(-2.2, 1.7, BACK - T - 0.06, 0.36, 0.36, 0.03, 0xd8c890, nc);

  // ---- The lounge (on your left): tables, sofas, the big telly and the window tables ----
  const tv = new Mesh(new PlaneGeometry(2.2, 1.24), pubTv.material);
  pubTv.mesh = tv;
  v.box(x1 - T - 0.06, 1.95, 2.0, 0.08, 1.36, 2.36, 0x0a0a0a, nc); // the telly's frame
  tv.position.copy(b.toWorld(x1 - T - 0.115, 1.95, 2.0));
  pubTv.at.copy(tv.position);
  tv.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2));
  // Sofas facing it, and a low table between.
  const sofa = (x: number, z: number, len: number) => {
    solid(x, 0.3, z, 0.9, 0.45, len, 0x2a3a5a);
    v.box(x - 0.38, 0.75, z, 0.18, 0.55, len, 0x24324e, nc);
    for (const s of [-1, 1]) v.box(x, 0.6, z + s * (len / 2 - 0.1), 0.9, 0.3, 0.2, 0x24324e, nc);
    for (let k = 0; k < Math.round(len / 0.7); k++) v.box(x + 0.05, 0.56, z - len / 2 + 0.35 + k * 0.7, 0.7, 0.08, 0.62, 0x34466a, nc);
  };
  sofa(4.3, 2.0, 2.4);
  solid(6.2, 0.25, 2.0, 0.7, 0.4, 1.3, WOOD);
  v.box(6.2, 0.47, 2.3, 0.08, 0.17, 0.08, 0xc8901a, nc);
  v.box(6.2, 0.47, 1.6, 0.08, 0.17, 0.08, 0xc8901a, nc);
  // An armchair to the side.
  solid(5.0, 0.3, 4.6, 0.9, 0.45, 0.9, 0x6a2a2a);
  v.box(5.0, 0.75, 5.0, 0.9, 0.55, 0.18, 0x5a2222, nc);
  // Tables and chairs at the back of the lounge, and the two in the big window.
  table(3.4, 6.3);
  table(6.6, 6.3);
  table(3.8, -4.4, false);
  table(6.8, -4.4, false);
  // Pictures on the walls.
  for (const [z, c] of [[-2.5, 0x8a6a3a], [5.5, 0x3a5a7a]] as const) {
    v.box(x1 - T - 0.03, 2.1, z, 0.04, 0.7, 0.9, 0x2a1a10, nc);
    v.box(x1 - T - 0.05, 2.1, z, 0.03, 0.56, 0.76, c, nc);
  }

  // ---- Out the back: the old stone rear of the pub and the beer garden ----
  // The stone face: one textured skin over the whole back, clear where the archway and window are.
  const BK = BACK + T / 2; // the outside face of the back wall
  const skin = stoneFace(PUB_W, TOP, x0, [backDoor, backWin]);
  skin.position.copy(b.toWorld(0, TOP / 2, BK + 0.015));
  skin.quaternion.copy(b.rotation);
  const backDecor: Object3D[] = [skin];
  // The archway: a dark reveal through the wall, a flat canopy over it, the iron gate folded back and a carriage lamp.
  for (const x of [backDoor.a0 - 0.1, backDoor.a1 + 0.1]) b.box(x, 1.3, BK + 0.05, 0.2, 2.6, 0.12, 0xc8b898, nc);
  b.box(0, 2.62, BK + 0.05, 2.6, 0.18, 0.12, 0xc8b898, nc);
  b.box(0, 2.95, BK + 0.45, 2.9, 0.1, 0.9, 0x1e2226, nc); // canopy
  for (let k = 0; k < 7; k++) b.box(backDoor.a0 - 0.25 - k * 0.07, 1.2, BK + 0.3 + (k % 2) * 0.05, 0.02, 2.3, 0.02, IRON, nc); // folded gate
  b.box(backDoor.a0 - 0.45, 2.3, BK + 0.33, 0.5, 0.04, 0.04, IRON, nc);
  b.box(backDoor.a0 - 0.45, 0.25, BK + 0.33, 0.5, 0.04, 0.04, IRON, nc);
  b.box(-0.9, 3.3, BK + 0.25, 0.26, 0.36, 0.26, IRON, nc);
  glow.box(-0.9, 3.3, BK + 0.25, 0.2, 0.28, 0.2, 0xffe0a8, nc);
  // The small window, dark behind a black frame, and a black ledged door further along.
  b.box((backWin.a0 + backWin.a1) / 2, (backWin.b0 + backWin.b1) / 2, BACK, backWin.a1 - backWin.a0, backWin.b1 - backWin.b0, 0.05, 0x1a2228);
  b.box((backWin.a0 + backWin.a1) / 2, backWin.b0 - 0.06, BK + 0.1, 1.5, 0.12, 0.2, 0xc8b898, nc);
  for (const dx of [-0.2, 0.2]) b.box((backWin.a0 + backWin.a1) / 2 + dx, (backWin.b0 + backWin.b1) / 2, BK + 0.04, 0.04, 1.3, 0.04, IRON, nc);
  b.box(-7.6, 1.15, BK + 0.06, 1.0, 2.3, 0.08, 0x141414, nc);
  for (let k = 0; k < 5; k++) b.box(-7.6, 0.3 + k * 0.45, BK + 0.1, 1.0, 0.03, 0.02, 0x2a2a2a, nc);
  // Two black doors on the right (cellar and kitchen), with a barrel table in front of them.
  for (const x of [2.7, 4.5]) {
    b.box(x, 1.2, BK + 0.06, 1.25, 2.45, 0.08, 0x1a1c1c, nc);
    b.box(x, 1.2, BK + 0.1, 1.05, 2.3, 0.04, 0x101212, nc);
    b.box(x, 2.6, BK + 0.08, 1.45, 0.2, 0.14, 0xc8b898, nc);
  }
  for (const x of [2.6, 3.6, 4.6]) {
    b.rod(x, 0.5, BACK + 1.2, 0.36, 0.9, 0x6a4024, { collide: false });
    b.rod(x, 0.5, BACK + 1.2, 0.38, 0.12, 0x4a3a2a, nc);
    for (const y of [0.18, 0.82]) b.rod(x, y, BACK + 1.2, 0.335, 0.06, 0x3a3a3a, nc);
  }
  b.box(3.6, 0.98, BACK + 1.2, 3.4, 0.08, 0.7, 0x5a3c26);
  b.collider(3.6, 0.5, BACK + 1.2, 3.0, 1.0, 0.75);
  b.box(3.0, 1.06, BACK + 1.2, 0.18, 0.04, 0.18, 0x9a9a9a, nc); // ashtray
  // Wall lights over the garden, the hanging-board sign, the downpipe running down at an angle, and ivy.
  for (const x of [-3.6, 6.9]) {
    b.box(x, 3.7, BK + 0.12, 0.3, 0.22, 0.2, IRON, nc);
    glow.box(x, 3.6, BK + 0.2, 0.22, 0.04, 0.12, 0xfff0d0, nc);
  }
  b.box(-5.6, 7.0, BK + 0.05, 2.9, 1.0, 0.06, 0x3a1218, nc);
  const board = makeSign('THE COACH & HORSES', 2.7, 0.8, '#5a1a24', '#ead9a2');
  board.position.copy(b.toWorld(-5.6, 7.0, BK + 0.09));
  board.quaternion.copy(b.rotation);
  backDecor.push(board);
  b.box(-5.6, 7.65, BK + 0.07, 0.6, 0.35, 0.05, 0xc8a050, nc); // crest on top
  b.box(7.4, TOP / 2 + 0.2, BK + 0.14, 0.1, TOP / Math.cos(0.2) - 0.4, 0.1, IRON, { collide: false, rollDeg: -11.5 });
  b.box(8.35, TOP - 0.3, BK + 0.14, 0.1, 0.6, 0.1, IRON, nc);
  for (let k = 0; k < 70; k++) {
    const t = k / 70;
    const ix = 6.4 + Math.sin(k * 2.3) * (0.3 + t * 0.9) + Math.sin(k * 0.7) * 0.2;
    const iy = 0.2 + t * 4.4 + Math.cos(k * 1.7) * 0.15;
    b.box(ix, iy, BK + 0.08 + (k % 3) * 0.03, 0.22 + (k % 4) * 0.05, 0.18 + (k % 3) * 0.05, 0.06, k % 3 ? 0x4a7a2a : 0x3a6a22, nc);
  }

  // The garden: pink-red gravel with a flagstone path out from the archway, a low picket fence round it,
  // and dark wooden picnic benches.
  const g0 = BACK;
  const g1 = BACK + GARDEN;
  b.box(0, 0.1, (g0 + g1) / 2, PUB_W, 0.05, GARDEN, 0x9a6a5e, nc);
  for (let k = 0; k < 40; k++) b.box(x0 + 0.5 + ((k * 37) % 170) / 10, 0.13, g0 + 0.4 + ((k * 53) % 58) / 10, 0.06, 0.01, 0.06, k % 2 ? 0xb88a7a : 0x7a5048, nc);
  for (let k = 0; k < 4; k++) b.box(0, 0.14, g0 + 0.5 + k * 1.1, 1.8, 0.04, 1.0, k % 2 ? 0xb8b0a4 : 0xaaa296, nc);
  const fence = (axis: 'x' | 'z', at: number, a0: number, a1: number) => {
    const len = a1 - a0;
    const mid = (a0 + a1) / 2;
    for (const y of [0.35, 0.85]) {
      if (axis === 'x') b.box(mid, y, at, len, 0.08, 0.04, 0x5a3a24, nc);
      else b.box(at, y, mid, 0.04, 0.08, len, 0x5a3a24, nc);
    }
    for (let a = a0 + 0.06; a < a1; a += 0.16) {
      const h = 1.1 + 0.04 * Math.sin(a * 3);
      if (axis === 'x') b.box(a, h / 2, at + 0.03, 0.1, h, 0.025, 0x6a4428, nc);
      else b.box(at + 0.03, h / 2, a, 0.025, h, 0.1, 0x6a4428, nc);
    }
    if (axis === 'x') b.collider(mid, 0.55, at, len, 1.1, 0.1);
    else b.collider(at, 0.55, mid, 0.1, 1.1, len);
  };
  fence('x', g1, x0, -0.9);
  fence('x', g1, 0.9, x1);
  fence('z', x0 + 0.05, g0, g1);
  fence('z', x1 - 0.05, g0, g1);
  const picnic = (x: number, z: number, along = false) => {
    b.pushFrame(x, 0, z, along ? 90 : 0);
    b.box(0, 0.75, 0, 0.8, 0.06, 1.9, 0x5a3c26);
    for (const s of [-1, 1]) {
      b.box(s * 0.65, 0.45, 0, 0.3, 0.05, 1.9, 0x5a3c26, nc);
      b.box(s * 0.25, 0.38, 0, 0.06, 0.76, 1.5, 0x3e2818, { collide: false, rollDeg: s * 25 });
    }
    b.box(0.1, 0.8, 0.3, 0.14, 0.04, 0.14, 0x9a9a9a, nc); // ashtray
    b.popFrame();
  };
  picnic(-6.2, 11.2);
  picnic(-3.0, 12.8, true);
  picnic(1.9, 11.4, true);
  picnic(6.4, 12.9, true);

  // ---- Signs ----
  const out: Object3D[] = [tv, ...backDecor];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  // The name painted big in black letters on the white front, stacked up between the first two bays.
  const name = paintedName();
  name.position.copy(b.toWorld(4.5, 7.6, FRONT - 0.02));
  name.quaternion.copy(b.rotation).multiply(turn);
  out.push(name);

  // Lit like the shop: each surface glows in its own colour, brightest facing up at the lights.
  const inside = v.build();
  const lit = new MeshLambertMaterial({ vertexColors: true, color: 0x808080, emissive: 0xffe6c8, emissiveIntensity: 0.75 });
  lit.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying float vUpW;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  vUpW = normalize(mat3(modelMatrix) * objectNormal).y;');
    sh.fragmentShader = 'varying float vUpW;\n' + sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb * (0.6 + 0.3 * vUpW);');
  };
  inside.material = lit;
  inside.castShadow = false;
  inside.receiveShadow = false;
  const lamps = glow.build();
  lamps.material = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false });
  lamps.castShadow = false;
  lamps.receiveShadow = false;
  out.push(inside, lamps);
  return out;
}
