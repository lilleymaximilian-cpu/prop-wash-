import { config } from '../config';
import type { PursuitRole } from '../modes/pursuit';
import { drawBaseMap, MAP_PX } from './dossier';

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
    this.el.innerHTML = `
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
      </div>`;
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

  hide(): void {
    this.el.hidden = true;
    this.shownKey = '';
  }
}
