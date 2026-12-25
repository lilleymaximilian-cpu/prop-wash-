import { padText } from '../input/padStyle';
import { config } from '../config';
import type { PursuitRole } from '../modes/pursuit';
import { HEIST, type HeistDifficulty } from '../heist/config';
import { BANK_ROOMS, type BankRoom } from '../world/structures/bank';
import { drawBaseMap, MAP_PX } from './dossier';
import { SNIPER_FIRST_TO } from '../modes/sniperBattle';
import { ARCHES, COVER, POD_FRONT, SNIPER_ARENA } from '../world/structures/sniperArena';

/** What the briefing needs to know. */
export interface BriefingInfo {
  role: PursuitRole;
  /** e.g. "SOLO VS COMPUTER" or "ROOM GDMF · 3 PLAYERS". */
  mode: string;
  /** Who drives, in a room (e.g. "P2"), or null solo. */
  runner: string | null;
  /** Fastest catch (s), or null. */
  best: number | null;
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/**
 * Hot Pursuit's mission briefing: a military file card to the right of the
 * Hot Pursuit menu (like the target dossier), with the objective and rules
 * for the role you've chosen, and the area of operations.
 */
export class Briefing {
  private readonly el: HTMLDivElement;
  private shownKey = '';
  private map: HTMLCanvasElement | null = null;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'ds-panel briefing';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  show(info: BriefingInfo): void {
    this.el.hidden = false;
    const key = JSON.stringify(info);
    if (key === this.shownKey) return;
    this.shownKey = key;
    const p = config.pursuit;
    const hunter = info.role === 'hunter';
    const objective = hunter
      ? 'LOCATE AND DESTROY THE GETAWAY VEHICLE BEFORE IT ESCAPES.'
      : 'EVADE THE HUNTER DRONES UNTIL THE CLOCK RUNS OUT.';
    const orders = hunter
      ? [
          'The vehicle runs the road network and turns away from you.',
          `Hold on the ground for its ${p.headStartSec}-second head start, then arm and launch.`,
          'A red arrow marks the vehicle; the OSD gives its range.',
          'Fly straight into it to destroy it. No bomb needed.',
          'Crash and you are redeployed on the road behind it.',
        ]
      : [
          `You get a ${p.headStartSec}-second head start. Use it.`,
          'RT gas · LT brake · B handbrake for tight turns.',
          'A red arrow shows where the nearest drone is coming from.',
          'Right stick looks around. Keep moving: a stopped car is a dead car.',
          'Tunnels, tight streets and sharp turns shake a drone off.',
        ];
    const asset = hunter ? 'FPV STRIKE DRONE' : 'GETAWAY VEHICLE';
    const opposition = info.runner ? (hunter ? `${info.runner} AT THE WHEEL` : 'HUNTER PILOTS') : hunter ? 'COMPUTER DRIVER' : 'COMPUTER-FLOWN DRONE';
    this.el.innerHTML = padText(`
      <div class="ds-card">
        <div class="ds-band">CLASSIFIED // OPERATION HOT PURSUIT // EYES ONLY</div>
        <div class="ds-head">
          <div class="ds-wanted">BRIEFING</div>
          <div class="ds-ref">ROLE: ${hunter ? 'HUNTER' : 'RUNNER'}<br>${info.mode}</div>
        </div>
        <div class="bf-objective">
          <div class="ds-label">OBJECTIVE</div>
          <div class="bf-goal">${objective}</div>
        </div>
        <div class="ds-where">
          <canvas class="ds-map" width="${MAP_PX}" height="${MAP_PX}"></canvas>
          <div class="ds-loc">
            <div class="ds-label">ORDERS</div>
            ${orders.map((o) => `<div class="ds-line">▸ ${o}</div>`).join('')}
            <div class="ds-row">
              <div><div class="ds-label">YOUR ASSET</div><div class="ds-val">${asset}</div></div>
              <div><div class="ds-label">OPPOSITION</div><div class="ds-val ds-alive">${opposition}</div></div>
            </div>
            <div class="ds-row">
              <div><div class="ds-label">TIME LIMIT</div><div class="ds-val">${clock(p.roundSec)}</div></div>
              <div><div class="ds-label">HEAD START</div><div class="ds-val">${p.headStartSec} S</div></div>
              <div><div class="ds-label">BEST CATCH</div><div class="ds-val ds-reward">${info.best === null ? '—' : clock(info.best)}</div></div>
            </div>
          </div>
        </div>
      </div>`);
    this.map ??= drawBaseMap();
    const canvas = this.el.querySelector<HTMLCanvasElement>('.ds-map');
    const g = canvas?.getContext('2d');
    if (g && canvas) {
      g.drawImage(this.map, 0, 0);
      g.fillStyle = '#ff3b30';
      g.font = 'bold 10px monospace';
      g.fillText('AREA OF OPERATIONS', 8, MAP_PX - 10);
    }
  }

  /** Sniper Battle 1v1's card: the rules, and a plan of the platform. `mode` as in show(). */
  showSniper(mode: string, room: boolean): void {
    this.el.hidden = false;
    const key = `sniper ${mode} ${room}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    const orders = room
      ? [
          'P1 (host) starts in the west pod, P2 in the east pod, 246 m apart.',
          'Bolt-action rifle with an 8× scope. Hold LT / right-click to aim.',
          'Fire through your pod’s slit, or take the side doors and use the cover.',
          'One body hit kills. A headshot drops them where they stand.',
          'Killed? Back in your pod in four seconds. R also takes you back.',
        ]
      : [
          'Practice range: seven steel targets stand down the deck.',
          'They ring and swing when hit; the orange disc is the head.',
          'The OSD counts hits, hit rate and headshots.',
          'Host a room in Multiplayer to fight a friend 1v1.',
        ];
    this.el.innerHTML = padText(`
      <div class="ds-card">
        <div class="ds-band">CLASSIFIED // OPERATION LONG SHOT // EYES ONLY</div>
        <div class="ds-head">
          <div class="ds-wanted">BRIEFING</div>
          <div class="ds-ref">SNIPER BATTLE 1V1<br>${room ? mode : 'SOLO PRACTICE'}</div>
        </div>
        <div class="bf-objective">
          <div class="ds-label">OBJECTIVE</div>
          <div class="bf-goal">${room ? `OUTSHOOT YOUR OPPONENT. FIRST TO ${SNIPER_FIRST_TO} KILLS WINS.` : 'ZERO IN ON THE STEEL. EVERY RANGE, EVERY TARGET.'}</div>
        </div>
        <div class="ds-where">
          <canvas class="ds-map" width="${MAP_PX}" height="${MAP_PX}"></canvas>
          <div class="ds-loc">
            <div class="ds-label">ORDERS</div>
            ${orders.map((o) => `<div class="ds-line">▸ ${o}</div>`).join('')}
            <div class="ds-row">
              <div><div class="ds-label">WEAPON</div><div class="ds-val">BOLT RIFLE · 8×</div></div>
              <div><div class="ds-label">OPPOSITION</div><div class="ds-val ds-alive">${room ? 'P2 · EAST POD' : 'STEEL TARGETS'}</div></div>
            </div>
            <div class="ds-row">
              <div><div class="ds-label">RANGE</div><div class="ds-val">246 M</div></div>
              <div><div class="ds-label">TO WIN</div><div class="ds-val ds-reward">${room ? `${SNIPER_FIRST_TO} KILLS` : '—'}</div></div>
            </div>
          </div>
        </div>
      </div>`);
    const canvas = this.el.querySelector<HTMLCanvasElement>('.ds-map');
    const g = canvas?.getContext('2d');
    if (g) drawPlatform(g);
  }

  /** The Warehouse briefing: five waves of soldiers, and who they are. */
  showWarehouse(difficulty: string): void {
    this.el.hidden = false;
    const key = `warehouse ${difficulty}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    const orders = [
      'You start at the west end. Five waves come in from wherever you can\'t see.',
      'Khaki riflemen hold range, maroon rushers push in close, black heavies soak rounds and pin you down.',
      'They hear your shots, take cover, flank and search where they last saw you.',
      'No health regeneration. Ammo and a med kit are dropped between waves.',
      'Everyone carries the same AR-15: 4 body hits or 2 headshots kill.',
    ];
    this.el.innerHTML = padText(`
      <div class="ds-card">
        <div class="ds-band">CLASSIFIED // OPERATION CLEAN SWEEP // EYES ONLY</div>
        <div class="ds-head">
          <div class="ds-wanted">BRIEFING</div>
          <div class="ds-ref">WAREHOUSE<br>SOLO · ${difficulty.toUpperCase()}</div>
        </div>
        <div class="bf-objective">
          <div class="ds-label">OBJECTIVE</div>
          <div class="bf-goal">CLEAR THE WAREHOUSE. SURVIVE ALL FIVE WAVES.</div>
        </div>
        <div class="ds-where">
          <canvas class="ds-map" width="${MAP_PX}" height="${MAP_PX}"></canvas>
          <div class="ds-loc">
            <div class="ds-label">ORDERS</div>
            ${orders.map((o) => `<div class="ds-line">▸ ${o}</div>`).join('')}
            <div class="ds-row">
              <div><div class="ds-label">WEAPON</div><div class="ds-val">AR-15 · HOLO</div></div>
              <div><div class="ds-label">OPPOSITION</div><div class="ds-val ds-alive">RIFLEMEN · RUSHERS · HEAVIES</div></div>
            </div>
            <div class="ds-row">
              <div><div class="ds-label">WAVES</div><div class="ds-val">5</div></div>
              <div><div class="ds-label">AMMO</div><div class="ds-val ds-reward">30 + 90</div></div>
            </div>
          </div>
        </div>
      </div>`);
    const canvas = this.el.querySelector<HTMLCanvasElement>('.ds-map');
    const g = canvas?.getContext('2d');
    if (g) drawWarehouse(g);
  }

  /** The Zombies briefing: what a run is and how to win it. */
  showZombies(mode: string): void {
    this.el.hidden = false;
    const key = `zombies ${mode}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    const orders = [
      'An outbreak starts in a random district. Rounds of zombies get bigger and faster.',
      'Bitten townspeople turn. Kill zombies to push each district’s infection back.',
      'Board up the windows of the safe houses; buy ammo and perks with your points.',
      'Find three clues, gather the cure parts, hold the lab while it brews.',
      'Kill Patient Zero to release the cure and save the town.',
    ];
    this.el.innerHTML = padText(`
      <div class="ds-card">
        <div class="ds-band">CLASSIFIED // OPERATION OUTBREAK // EYES ONLY</div>
        <div class="ds-head">
          <div class="ds-wanted">BRIEFING</div>
          <div class="ds-ref">ZOMBIES<br>${mode}</div>
        </div>
        <div class="bf-objective">
          <div class="ds-label">OBJECTIVE</div>
          <div class="bf-goal">CONTAIN THE OUTBREAK. FIND THE CURE. PUT DOWN PATIENT ZERO.</div>
        </div>
        <div class="ds-where">
          <canvas class="ds-map" width="${MAP_PX}" height="${MAP_PX}"></canvas>
          <div class="ds-loc">
            <div class="ds-label">ORDERS</div>
            ${orders.map((o) => `<div class="ds-line">▸ ${o}</div>`).join('')}
            <div class="ds-row">
              <div><div class="ds-label">THREAT</div><div class="ds-val ds-alive">EVERY ROUND HARDER</div></div>
              <div><div class="ds-label">TO WIN</div><div class="ds-val ds-reward">KILL PATIENT ZERO</div></div>
            </div>
            <div class="ds-row">
              <div><div class="ds-label">LOSE IF</div><div class="ds-val">EVERYONE IS DOWN</div></div>
              <div><div class="ds-label">REWARD</div><div class="ds-val">TOTAL MADNESS?</div></div>
            </div>
          </div>
        </div>
      </div>`);
    this.map ??= drawBaseMap();
    const canvas = this.el.querySelector<HTMLCanvasElement>('.ds-map');
    const g = canvas?.getContext('2d');
    if (g) {
      g.drawImage(this.map, 0, 0);
      g.fillStyle = '#b77bff';
      g.font = 'bold 10px monospace';
      g.fillText('OUTBREAK ZONE: WHOLE TOWN', 8, MAP_PX - 10);
    }
  }

  /** The Bank Heist briefing: the two ways to do it, side by side, and a plan of the place. */
  showHeist(mode: string, difficulty: HeistDifficulty): void {
    this.el.hidden = false;
    const key = `heist ${mode} ${difficulty}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    const r = HEIST.difficulty[difficulty];
    const list = (title: string, orders: string[]) => `<div class="bf-way"><div class="ds-val">${title}</div>${orders.map((o, i) => `<div class="ds-line">${i + 1}. ${o}</div>`).join('')}</div>`;
    this.el.innerHTML = padText(`
      <div class="ds-card">
        <div class="ds-band">CLASSIFIED // VALE &amp; THORNE // EYES ONLY</div>
        <div class="ds-head">
          <div class="ds-wanted">BRIEFING</div>
          <div class="ds-ref">BANK HEIST · ${r.label.toUpperCase()}<br>${mode}</div>
        </div>
        <div class="bf-objective">
          <div class="ds-label">OBJECTIVE</div>
          <div class="bf-goal">OPEN THE VAULT. FILL A BAG. GET IT TO THE DROP-OFF.</div>
        </div>
        <div class="ds-where">
          <canvas class="ds-map" width="${MAP_PX}" height="${MAP_PX}"></canvas>
          <div class="ds-loc">
            <div class="bf-ways">
              ${list('QUIET', ['Walk in like a customer, or sneak in the back or the roof.', 'Find the manager’s keycard.', 'Use it on the keypad by the vault.', 'Fill your bag and slip out.'])}
              ${list('LOUD', ['Aim at anyone inside. Alarm!', 'Get down to the vault and set up the drill.', `Hold off the police for ${r.drillSec} seconds.`, 'Fill your bag, fight your way out, lose them.'])}
            </div>
            <div class="ds-row">
              <div><div class="ds-label">NEVER SEEN</div><div class="ds-val ds-reward">+${Math.round(HEIST.pay.unseen * 100)}%</div></div>
              <div><div class="ds-label">NOBODY HURT</div><div class="ds-val ds-reward">+${Math.round(HEIST.pay.unharmed * 100)}%</div></div>
              <div><div class="ds-label">POLICE IN</div><div class="ds-val ds-alive">${r.policeSec} S</div></div>
              ${r.pay > 1 ? `<div><div class="ds-label">PAYS</div><div class="ds-val ds-reward">×${r.pay}</div></div>` : ''}
            </div>
          </div>
        </div>
      </div>`);
    const g = this.el.querySelector<HTMLCanvasElement>('.ds-map')?.getContext('2d');
    if (g) drawBank(g);
  }

  hide(): void {
    this.el.hidden = true;
    this.shownKey = '';
  }
}

/** A plan of the bank: the ground floor with the street at the bottom, and the vault below it. */
function drawBank(g: CanvasRenderingContext2D): void {
  const S = 8;
  g.fillStyle = '#1e2419';
  g.fillRect(0, 0, MAP_PX, MAP_PX);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const plan = (rooms: [Exclude<BankRoom, 'out'>, string][], street: number, bright: string) => {
    const X = (x: number) => MAP_PX / 2 - x * S;
    const Y = (z: number) => street - (z + 10.5) * S;
    for (const [name, label] of rooms) {
      const r = BANK_ROOMS[name];
      const [x, y, w, h] = [X(r.x[1]), Y(r.z[1]), (r.x[1] - r.x[0]) * S, (r.z[1] - r.z[0]) * S];
      g.fillStyle = name === bright ? 'rgba(61, 220, 132, 0.28)' : 'rgba(220, 225, 210, 0.1)';
      g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(220, 225, 210, 0.75)';
      g.lineWidth = 1.5;
      g.strokeRect(x, y, w, h);
      g.fillStyle = name === bright ? '#7dffb4' : '#e6eadf';
      g.font = 'bold 9px monospace';
      label.split('\n').forEach((t, i, all) => g.fillText(t, x + w / 2, y + h / 2 + (i - (all.length - 1) / 2) * 10));
    }
    return { X, Y };
  };
  const { X, Y } = plan([['hall', 'HALL'], ['office', 'MANAGER'], ['security', 'SECURITY\nCAMERAS'], ['corridor', 'STAFF CORRIDOR'], ['staff', 'STAFF ROOM'], ['bay', 'LOADING'], ['stairs', 'STAIRS\nDOWN + UP']], 236, '');
  // The ways in.
  g.fillStyle = '#7dffb4';
  g.font = 'bold 9px monospace';
  const way = (x: number, y: number, up: number, text: string) => {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - 5, y + up * 8);
    g.lineTo(x + 5, y + up * 8);
    g.fill();
    g.fillText(text, x, y + up * 15);
  };
  way(X(0), Y(-10.5) + 1, 1, 'FRONT DOOR');
  way(X(-1.6), Y(10.5) - 1, -1, 'BACK DOOR');
  way(X(11.8), Y(10.5) - 1, -1, 'ROOF');
  g.fillText('VAULT: BELOW, DOWN THE STAIRS', MAP_PX / 2, 26);
}

/**
 * A plan of the sniper platform for the briefing: the deck runs top (west,
 * P1) to bottom (east, P2), drawn four times as wide as it really is so the
 * cover shows.
 */
function drawPlatform(g: CanvasRenderingContext2D): void {
  const W = MAP_PX;
  g.fillStyle = '#1e2419';
  g.fillRect(0, 0, W, W);
  g.strokeStyle = 'rgba(160, 200, 140, 0.12)';
  for (let i = 1; i < 6; i++) {
    const p = (i / 6) * W;
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, W);
    g.moveTo(0, p);
    g.lineTo(W, p);
    g.stroke();
  }
  const scale = (W - 24) / SNIPER_ARENA.length;
  const wide = 1.6;
  // Deck x (along) → canvas y; deck z (across) → canvas x.
  const at = (x: number, z: number): [number, number] => [W / 2 + z * scale * wide, W / 2 + x * scale];
  const rect = (x: number, z: number, lx: number, lz: number, fill: string) => {
    const [cx, cy] = at(x, z);
    g.fillStyle = fill;
    g.fillRect(cx - (lz * scale * wide) / 2, cy - (lx * scale) / 2, lz * scale * wide, lx * scale);
  };
  rect(0, 0, SNIPER_ARENA.length, SNIPER_ARENA.width, '#8a8f93');
  rect(0, 0, SNIPER_ARENA.length, 4, '#2a2e32');
  // Arches and the monolith.
  for (const x of ARCHES) rect(x, 0, 0.8, SNIPER_ARENA.width, '#38e8ff');
  rect(0, 0, 1.6, 3.6, '#111417');
  // Cover, both halves.
  for (const c of COVER) {
    const big = c.kind === 'slab' || c.kind === 'cases' ? [2.6, 2.4] : c.kind === 'fin' ? [3.2, 0.9] : [1.4, 2.4];
    for (const s of [-1, 1]) rect(s * c.x, s * c.z, big[0]!, big[1]!, '#3a3f44');
  }
  // The pods: blue P1 at the top, red P2 at the bottom.
  const podLen = SNIPER_ARENA.length / 2 - POD_FRONT;
  rect(-(POD_FRONT + podLen / 2), 0, podLen, SNIPER_ARENA.width - 1, '#2f8cff');
  rect(POD_FRONT + podLen / 2, 0, podLen, SNIPER_ARENA.width - 1, '#ff3b3b');
  g.fillStyle = '#ffffff';
  g.font = 'bold 11px monospace';
  g.textAlign = 'center';
  const [p1x, p1y] = at(-(POD_FRONT + podLen / 2), 0);
  const [p2x, p2y] = at(POD_FRONT + podLen / 2, 0);
  g.fillText('P1', p1x, p1y + 4);
  g.fillText('P2', p2x, p2y + 4);
  g.textAlign = 'left';
  g.fillStyle = '#ff3b30';
  g.font = 'bold 10px monospace';
  g.fillText('SNIPER PLATFORM', 8, W - 10);
  g.fillText('W', 8, 14);
}

/** The warehouse floor plan: walls, racking in the north, the centre divider, offices and loading bay in the south, the mezzanine. */
function drawWarehouse(g: CanvasRenderingContext2D): void {
  const W = MAP_PX;
  g.fillStyle = '#141914';
  g.fillRect(0, 0, W, W);
  const sx = (W - 20) / 64;
  const ox = 10;
  const oy = W / 2 - 20 * sx;
  const X = (x: number) => ox + (x + 32) * sx;
  const Z = (z: number) => oy + (20 - z) * sx;
  const rect = (x0: number, z0: number, x1: number, z1: number, fill: string) => {
    g.fillStyle = fill;
    g.fillRect(X(x0), Z(z1), (x1 - x0) * sx, (z1 - z0) * sx);
  };
  g.strokeStyle = '#c8d0c0';
  g.lineWidth = 2;
  g.strokeRect(X(-32), Z(20), 64 * sx, 40 * sx);
  // Racking rows (north), the divider, offices strip (south), mezzanine.
  for (const z of [9, 13, 17]) for (const [a, b] of [[0, 9], [11.6, 17.6], [20.2, 26]] as const) {
    rect(a, z - 0.6, b, z + 0.6, '#5a6a8a');
    rect(-b, z - 0.6, -a, z + 0.6, '#5a6a8a');
  }
  rect(-4.1, -0.9, 4.1, 0.3, '#7a6a4a');
  rect(-32, -20, 32, -8, '#262d26');
  rect(-9, -20, 9, -5.4, 'rgba(216,178,28,0.25)');
  rect(-19.4, 18, 19.4, 20, 'rgba(216,178,28,0.35)');
  g.strokeStyle = '#8a948a';
  g.lineWidth = 1;
  for (const x of [-27, 27]) {
    g.beginPath();
    g.moveTo(X(x), Z(20));
    g.lineTo(X(x), Z(-20));
    g.stroke();
  }
  g.fillStyle = '#5ae08a';
  g.font = 'bold 11px monospace';
  g.fillText('YOU', X(-31.4), Z(1.2));
  g.fillStyle = '#e0463a';
  g.fillText('HOSTILES', X(4), Z(-2.2));
  g.fillStyle = '#9aa39a';
  g.fillText('RACKS', X(-4), Z(15.6));
  g.fillText('OFFICES · BAY', X(-11), Z(-17));
}
