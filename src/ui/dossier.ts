import './dossier.css';
import { config } from '../config';
import { renderPortraits } from '../strike/portraits';
import { SPECIAL_SIDES, type SpecialSide, type SpecialStatus } from '../strike/strikeWorld';
import { BANJOS_HOUSE, BASE, DOWNTOWN, OFF_LICENCE, ROADS, SPAWN, WAREHOUSE } from '../world/layout';
import { roadCurve } from '../world/roads';

/** What the file says about each special target. */
interface File {
  /** File number. */
  ref: string;
  name: () => string;
  points: number;
  description: string[];
  location: string;
  /** Best spawn point to start from. */
  spawn: string;
}

const FILES: Record<SpecialSide, File> = {
  special: {
    ref: 'HVT-01',
    name: () => config.strike.specialNames.operative,
    points: config.strike.points.special,
    description: ['Female, short, heavy build, older', 'Long black coat, black hair going grey', 'Smokes; drinks canned beer'],
    location: 'House street, outside the off-licence (blue sign), across the road from Banjo’s house. Stands by the shop door.',
    spawn: 'Banjo’s garden',
  },
  gremlin: {
    ref: 'HVT-02',
    name: () => config.strike.specialNames.gremlin,
    points: config.strike.points.gremlin,
    description: ['Male, blond', 'Green jumper, jeans, white trainers', 'Carries a small white dog'],
    location: 'Downtown, east plaza, beside the building site with the tower crane. Walks north–south.',
    spawn: 'Tower roof',
  },
  hoodie: {
    ref: 'HVT-03',
    name: () => config.strike.specialNames.hoodie,
    points: config.strike.points.hoodie,
    description: ['Male', 'Blue and grey rain jacket, grey hoodie, hood up', 'Black headphones, black rucksack', 'Eyes on his phone'],
    location: 'Downtown, north end of the east plaza. Wanders east–west.',
    spawn: 'Tower roof',
  },
  scrangini: {
    ref: 'HVT-04',
    name: () => config.strike.specialNames.scrangini,
    points: config.strike.points.scrangini,
    description: ['Male, light blue skin', 'Red mohawk with glowing tips, black aviators', 'Black hoodie (car print), hood down', 'Cargo trousers, green wellies'],
    location: 'Banjo’s house, out front. Paces up and down the drive behind the parked supercars, on the road side.',
    spawn: 'Banjo’s garden',
  },
  glutton: {
    ref: 'HVT-05',
    name: () => config.strike.specialNames.glutton,
    points: config.strike.points.glutton,
    description: ['Male, very heavy build, blond', 'Blue and black puffer jacket, jeans', 'Never far from a pint'],
    location: 'Spoons, downtown on the south avenue. Sits at the corner table on the left as you walk in, two pints in front of him.',
    spawn: 'Spoons',
  },
};

/** The mini-map's extent in world (x, z); north (−z) is up. */
const MAP = { x0: -330, x1: 320, z0: -380, z1: 270 };
export const MAP_PX = 260;
/** Landmarks labelled on the mini-map. */
const LANDMARKS: { label: string; x: number; z: number }[] = [
  { label: 'DOWNTOWN', x: DOWNTOWN.x, z: DOWNTOWN.z },
  { label: 'BASE', x: BASE.x, z: BASE.z },
  { label: 'WAREHOUSE', x: WAREHOUSE.x, z: WAREHOUSE.z },
  { label: 'BANJO’S', x: BANJOS_HOUSE.x, z: BANJOS_HOUSE.z },
  { label: 'OFF-LIC', x: OFF_LICENCE.x, z: OFF_LICENCE.z },
  { label: 'START', x: SPAWN.x, z: SPAWN.z },
];

const toMap = (x: number, z: number): [number, number] => [
  ((x - MAP.x0) / (MAP.x1 - MAP.x0)) * MAP_PX,
  ((z - MAP.z0) / (MAP.z1 - MAP.z0)) * MAP_PX,
];

/**
 * The target dossier: a military "wanted" file card for the special target
 * selected in the pause menu's Target dossier page, shown to the right of
 * the menu. Photo, description, reward, live status and a mini-map with
 * where they are now.
 */
export class Dossier {
  private readonly el: HTMLDivElement;
  private portraits: Record<string, string> | null = null;
  private base: HTMLCanvasElement | null = null;
  private shownKey = '';

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'ds-panel';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  /** Show the file for the `index`-th special target, with live `status`. */
  show(index: number, status: SpecialStatus[]): void {
    const s = status[index] ?? status[0];
    if (!s) return this.hide();
    this.portraits ??= renderPortraits(SPECIAL_SIDES);
    this.base ??= drawBaseMap();
    // Rebuild only when something visible changed (the marker moves in whole map pixels).
    const [mx, my] = toMap(s.at.x, s.at.z);
    const key = `${s.side}|${s.alive}|${s.eliminations}|${Math.round(mx)}|${Math.round(my)}|${FILES[s.side].name()}`;
    this.el.hidden = false;
    if (key === this.shownKey) return;
    this.shownKey = key;

    const f = FILES[s.side];
    const stamp = s.alive ? '<div class="ds-stamp ds-large">AT LARGE</div>' : '<div class="ds-stamp ds-dead">ELIMINATED</div>';
    this.el.innerHTML = `
      <div class="ds-card">
        <div class="ds-band">CLASSIFIED // TARGETING DIRECTORATE // EYES ONLY</div>
        <div class="ds-head">
          <div class="ds-wanted">WANTED</div>
          <div class="ds-ref">FILE ${f.ref}<br>HIGH VALUE TARGET</div>
        </div>
        <div class="ds-body">
          <div class="ds-photo">
            <img src="${this.portraits[s.side] ?? ''}" alt="">
            <span class="ds-cnr ds-tl"></span><span class="ds-cnr ds-tr"></span><span class="ds-cnr ds-bl"></span><span class="ds-cnr ds-br"></span>
            <div class="ds-cap">SURV-CAM ${f.ref.slice(-2)} · ID CONFIRMED</div>
            ${stamp}
          </div>
          <div class="ds-fields">
            <div class="ds-label">NAME</div>
            <div class="ds-name">${f.name()}</div>
            <div class="ds-label">DESCRIPTION</div>
            ${f.description.map((d) => `<div class="ds-line">▸ ${d}</div>`).join('')}
            <div class="ds-row">
              <div><div class="ds-label">REWARD</div><div class="ds-val ds-reward">${f.points} PTS</div></div>
              <div><div class="ds-label">STATUS</div><div class="ds-val ${s.alive ? 'ds-alive' : 'ds-killed'}">${s.alive ? 'AT LARGE' : 'ELIMINATED'}</div></div>
              <div><div class="ds-label">CONFIRMED KILLS</div><div class="ds-val">${s.eliminations}</div></div>
            </div>
          </div>
        </div>
        <div class="ds-where">
          <canvas class="ds-map" width="${MAP_PX}" height="${MAP_PX}"></canvas>
          <div class="ds-loc">
            <div class="ds-label">LAST KNOWN LOCATION</div>
            <div class="ds-line">${f.location}</div>
            <div class="ds-label">SUGGESTED INSERTION</div>
            <div class="ds-line">Spawn point: ${f.spawn}</div>
            <div class="ds-label">GRID</div>
            <div class="ds-line">${grid(s.at.x, s.at.z)}</div>
          </div>
        </div>
      </div>`;
    const canvas = this.el.querySelector<HTMLCanvasElement>('.ds-map');
    if (canvas) drawMarker(canvas, this.base, mx, my, s.alive);
  }

  hide(): void {
    this.el.hidden = true;
    this.shownKey = '';
  }
}

/** Roads, landmarks, a grid and a north arrow: drawn once. */
export function drawBaseMap(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = MAP_PX;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1e2419';
  g.fillRect(0, 0, MAP_PX, MAP_PX);
  g.strokeStyle = 'rgba(160, 200, 140, 0.12)';
  g.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const p = (i / 6) * MAP_PX;
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, MAP_PX);
    g.moveTo(0, p);
    g.lineTo(MAP_PX, p);
    g.stroke();
  }
  // Downtown's block, then the roads.
  const [dx0, dz0] = toMap(DOWNTOWN.west, DOWNTOWN.north);
  const [dx1, dz1] = toMap(DOWNTOWN.east, DOWNTOWN.south);
  g.fillStyle = 'rgba(200, 200, 190, 0.12)';
  g.fillRect(dx0, dz0, dx1 - dx0, dz1 - dz0);
  for (const road of ROADS) {
    const pts = roadCurve(road).getPoints(120);
    g.strokeStyle = road.dirt ? 'rgba(170, 140, 100, 0.6)' : 'rgba(205, 205, 195, 0.75)';
    g.lineWidth = road.dirt ? 1 : 1.6;
    g.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = toMap(p.x, p.z);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.stroke();
  }
  g.font = '8px monospace';
  g.fillStyle = 'rgba(200, 230, 190, 0.7)';
  for (const l of LANDMARKS) {
    const [x, y] = toMap(l.x, l.z);
    g.fillRect(x - 1, y - 1, 2, 2);
    g.fillText(l.label, x + 3, y - 3);
  }
  g.fillStyle = 'rgba(220, 240, 210, 0.85)';
  g.font = 'bold 10px monospace';
  g.fillText('N ▲', MAP_PX - 26, 14);
  return c;
}

/** The base map plus a pulsing-style ring and crosshair on the target. */
function drawMarker(canvas: HTMLCanvasElement, base: HTMLCanvasElement, x: number, y: number, alive: boolean): void {
  const g = canvas.getContext('2d')!;
  g.drawImage(base, 0, 0);
  const colour = alive ? '#ff3b30' : '#9a9a9a';
  g.strokeStyle = colour;
  g.lineWidth = 1.5;
  for (const r of [5, 11]) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(x - 16, y);
  g.lineTo(x - 7, y);
  g.moveTo(x + 7, y);
  g.lineTo(x + 16, y);
  g.moveTo(x, y - 16);
  g.lineTo(x, y - 7);
  g.moveTo(x, y + 7);
  g.lineTo(x, y + 16);
  g.stroke();
  g.fillStyle = colour;
  g.fillRect(x - 1.5, y - 1.5, 3, 3);
}

/** A military-style grid reference for a world position: lettered columns, numbered rows, 100 m squares. */
function grid(x: number, z: number): string {
  const col = String.fromCharCode(65 + Math.max(0, Math.min(25, Math.floor((x - MAP.x0) / 100))));
  const row = Math.max(0, Math.floor((z - MAP.z0) / 100)) + 1;
  const e = String(Math.round(((x - MAP.x0) % 100 + 100) % 100)).padStart(2, '0');
  const n = String(Math.round(((z - MAP.z0) % 100 + 100) % 100)).padStart(2, '0');
  return `${col}${row} · ${e}${n}`;
}
