import type { Drone } from '../physics/drone';
import type { Race } from '../world/race';

export interface OsdInfo {
  drone: Drone;
  throttle: number;
  camera: 'fpv' | 'chase';
  fps: number;
  /** Fraction of full resolution being drawn (auto resolution), 1 when full. */
  resolution: number;
  race: Race;
  /** Current simulation time (s), for the running lap clock. */
  simTime: number;
  /** Time spent armed since the last reset (s), like Betaflight's flight timer. */
  flightTime: number;
  /** Height above the launch pad (m), like a real flight controller's baro altitude. */
  altitude: number;
  /** Browser hasn't allowed audio yet: show a hint to click. */
  soundOff: boolean;
  /** Carrying a bomb: strike tally instead of the race line. */
  strike: { bomb: string; score: number; hostiles: number; vips: number; vehicles: number; civilians: number } | null;
  /** Driving: speed and camera, in place of the drone's telemetry. */
  car: { kmh: number; view: string; canGetOut: boolean; tank?: boolean; passenger?: number; ammo?: string; hp?: number } | null;
  /** Flying the helicopter: ground speed, height above the ground and rotor speed (0–1). */
  heli?: { kmh: number; alt: number; rotor: number; gunner: boolean; weapons: string } | null;
  /** On foot: speed, camera, and whether you've just been killed. */
  foot: { kmh: number; view: string; dead: boolean; hp: number; ammo: string } | null;
  /** A prompt along the bottom, e.g. how to get in the car. */
  hint: string;
  /** In a Hot Pursuit round: its lines, in place of the race or strike lines. */
  pursuit: string | null;
  /** In a co-op room: the room line (scores are then the team's). */
  coop: string | null;
  /**
   * The switching panel on the left: what you are now, and the buttons that
   * take you to the drone, on foot or into a car, or change the view. `ok`
   * false greys a row out (e.g. too far from the car). Null hides it.
   */
  switches: { now: string; rows: { keys: string; label: string; ok: boolean }[] } | null;
}

const FLASH_SEC = 1.5;

/** FPV-style on-screen display: corners of telemetry plus centred warnings. */
export class Osd {
  private readonly el: HTMLDivElement;
  private readonly parts: Record<'tl' | 'tc' | 'tr' | 'bl' | 'bc' | 'br' | 'centre', HTMLDivElement>;
  private readonly panel: HTMLDivElement;
  private lastPanel = '';
  private readonly last = { tl: '', tc: '', tr: '', bl: '', bc: '', br: '', centre: '' };
  private flashText = '';
  private flashUntil = 0;
  /** The health bar (bottom centre): the bar, the trail of health just lost, the number. */
  private readonly hp: { el: HTMLDivElement; fill: HTMLDivElement; lost: HTMLDivElement; num: HTMLSpanElement };
  private hpShown = -1;
  /** Where the lost-health trail has got to, and when it starts to catch up. */
  private hpTrail = 100;
  private hpTrailWait = 0;
  private lastTime = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'osd';
    const make = (cls: string) => {
      const d = document.createElement('div');
      d.className = cls;
      this.el.appendChild(d);
      return d;
    };
    this.parts = {
      tl: make('osd-tl'),
      tc: make('osd-tc'),
      tr: make('osd-tr'),
      bl: make('osd-bl'),
      bc: make('osd-bc osd-warn'),
      br: make('osd-br'),
      centre: make('osd-centre osd-warn'),
    };
    this.panel = make('osd-switch');
    // The health bar sits just above the bottom-right readout (gun and ammo), however many lines that has.
    const corner = make('osd-corner');
    const hp = document.createElement('div');
    hp.className = 'osd-hp';
    corner.append(hp, this.parts.br);
    hp.innerHTML = '<span class="osd-hp-label">HP</span><div class="osd-hp-bar"><div class="osd-hp-lost"></div><div class="osd-hp-fill"></div></div><span class="osd-hp-num"></span>';
    this.hp = {
      el: hp,
      fill: hp.querySelector('.osd-hp-fill')!,
      lost: hp.querySelector('.osd-hp-lost')!,
      num: hp.querySelector('.osd-hp-num')!,
    };
    parent.appendChild(this.el);
  }

  /**
   * The health bar: green, amber below 60, red and pulsing below 30. Health
   * just lost shows as a pale trail that catches up a moment later. Hidden
   * (null) when you're not on foot or riding.
   */
  private setHealth(hp: number | null, now: number): void {
    const dt = Math.min(0.1, Math.max(0, now - this.lastTime));
    this.lastTime = now;
    this.hp.el.hidden = hp === null;
    if (hp === null) {
      this.hpShown = -1;
      return;
    }
    if (hp < this.hpTrail && this.hpShown >= 0 && hp < this.hpShown) this.hpTrailWait = 0.5;
    if (hp >= this.hpTrail || this.hpShown < 0) this.hpTrail = hp;
    else if ((this.hpTrailWait -= dt) <= 0) this.hpTrail = Math.max(hp, this.hpTrail - dt * 60);
    this.hp.lost.style.width = `${this.hpTrail}%`;
    if (hp === this.hpShown) return;
    if (this.hpShown >= 0 && hp < this.hpShown) {
      // A hit: flash the bar.
      this.hp.el.classList.remove('hit');
      void this.hp.el.offsetWidth;
      this.hp.el.classList.add('hit');
    }
    this.hpShown = hp;
    this.hp.fill.style.width = `${hp}%`;
    this.hp.el.classList.toggle('mid', hp < 60 && hp >= 30);
    this.hp.el.classList.toggle('low', hp < 30);
    this.hp.num.textContent = String(hp);
  }

  /** Hidden behind full-screen pages such as the Hangar. */
  setVisible(v: boolean): void {
    this.el.hidden = !v;
  }

  /** Show a centred warning for a moment, e.g. "THROTTLE NOT ZERO". */
  /** Zombie mode: announcements in glowing green. */
  setZombie(on: boolean): void {
    this.el.classList.toggle('zombie', on);
  }

  flash(text: string, seconds = FLASH_SEC): void {
    this.flashText = text;
    this.flashUntil = performance.now() / 1000 + seconds;
  }

  update(i: OsdInfo): void {
    const s = i.drone.state;
    const kmh = s.vel.length() * 3.6;
    this.set('tl', i.heli ? (i.heli.gunner ? 'HELICOPTER\nDOOR GUNNER' : 'HELICOPTER\nPILOT') : i.car ? `${i.car.passenger ? 'PASSENGER' : 'DRIVING'}\n${i.car.view}` : i.foot ? `ON FOOT\n${i.foot.view}` : `${i.drone.angleMode ? 'ANGLE' : 'ACRO'}\n${i.camera.toUpperCase()}`);
    this.set('tr', `TIME ${formatTimer(i.flightTime)}\n${Math.round(i.fps)} FPS${i.resolution < 0.995 ? ` · ${Math.round(i.resolution * 100)}% RES` : ''}`);
    const top = i.pursuit ?? (i.strike ? strikeLine(i.strike) : raceLine(i.race, i.simTime));
    this.set('tc', i.coop ? `${top}\n${i.coop}` : top);
    this.set('bc', i.soundOff ? 'CLICK FOR SOUND' : i.hint);
    if (i.heli) {
      this.set(
        'bl',
        i.heli.gunner
          ? 'R STICK: SWING THE DOOR GUN · RT / L-CLICK: FIRE\nD-PAD ↑ / F: GET OUT (BAIL OUT IN THE AIR)'
          : `L STICK / WASD: TILT AND FLY · R STICK / ← →: TURN\nRT / ↑: UP · LT / ↓: DOWN · LET GO TO HOVER\n${i.heli.weapons === 'WEAPONS OFF' ? 'Y / C: WEAPONS ON' : 'Y / C: WEAPONS OFF · RB / L-CLICK: CHAIN GUN · LB / R-CLICK: ROCKETS · R STICK ↕ / Q E: AIM'}\nD-PAD ↑ / F: GET OUT (BAIL OUT IN THE AIR)`,
      );
      this.set('br', `${i.heli.weapons}\n${pad(Math.round(i.heli.kmh), 3)} KM/H\nALT ${Math.max(0, i.heli.alt).toFixed(0)} M`);
      this.setHealth(null, performance.now() / 1000);
    } else if (i.car) {
      if (i.car.passenger && i.car.tank) this.set('bl', `GUNNER IN P${i.car.passenger}'S TANK\nRT / L-CLICK: CANNON · LT / R-CLICK: MACHINE GUN\nR STICK / MOUSE: TURN THE TURRET\nD-PAD → / G: GET OUT`);
      else if (i.car.passenger) this.set('bl', `PASSENGER IN P${i.car.passenger}'S CAR\nRT / L-CLICK: FIRE · LT / R-CLICK: AIM · X / Q: RELOAD\nR STICK / MOUSE: LOOK · A / R: CHANGE SEAT · Y / C: ${i.car.view === 'CHASE' ? 'SEAT VIEW' : 'CHASE VIEW'}\nD-PAD → / G: GET OUT`);
      else this.set('bl', `RT GAS · LT BRAKE · B / SPACE HANDBRAKE · R3 LOOK BACK\n${i.car.tank ? 'R-STICK: TURRET · RB / L-CLICK: CANNON · LB / R-CLICK: MACHINE GUN' : 'LB / R-CLICK: AIM · RB / L-CLICK: FIRE'}${i.car.canGetOut ? '\nD-PAD ↑ / F: OUT TO DRONE\nD-PAD → / G: OUT ON FOOT' : ''}`);
      this.set('br', `${i.car.ammo ? `${i.car.ammo}\n` : ''}${pad(Math.round(i.car.kmh), 3)} KM/H`);
      this.setHealth(i.car.hp ?? null, performance.now() / 1000);
    } else if (i.foot) {
      this.set(
        'bl',
        i.foot.dead
          ? ''
          : 'RT / L-CLICK: FIRE · LT / R-CLICK: AIM · X / Q: RELOAD · HOLD X / H: LIGHT\nRB / 1–7 / WHEEL: SWITCH GUN · R3 / SPACE: PUNCH\nA / J: JUMP / VAULT · L3 / SHIFT: SPRINT · B / X: CROUCH · AIM + L3/R3: LEAN\nY / C: VIEW · D-PAD → / G: BACK TO DRONE',
      );
      this.set('br', `${i.foot.ammo}\n${pad(Math.round(i.foot.kmh), 3)} KM/H`);
      this.setHealth(i.foot.dead ? 0 : i.foot.hp, performance.now() / 1000);
    } else {
      this.set('bl', `THR ${pad(Math.round(i.throttle * 100), 3)}%`);
      this.set('br', `${pad(Math.round(kmh), 3)} KM/H\nALT ${(Math.abs(i.altitude) < 0.05 ? 0 : i.altitude).toFixed(1)} M`);
      this.setHealth(null, performance.now() / 1000);
    }

    this.setPanel(i.switches);

    let centre = '';
    if (performance.now() / 1000 < this.flashUntil) centre = this.flashText;
    else if (!i.drone.armed && !i.car && !i.foot && !i.heli) centre = 'DISARMED';
    this.set('centre', centre);
  }

  private setPanel(sw: OsdInfo['switches']): void {
    const key = sw ? `${sw.now}|${sw.rows.map((r) => `${r.keys}:${r.label}:${r.ok}`).join('|')}` : '';
    if (key === this.lastPanel) return;
    this.lastPanel = key;
    this.panel.hidden = !sw;
    this.panel.replaceChildren();
    if (!sw) return;
    const now = document.createElement('div');
    now.className = 'osd-switch-now';
    now.textContent = sw.now;
    this.panel.appendChild(now);
    for (const r of sw.rows) {
      const row = document.createElement('div');
      row.className = r.ok ? 'osd-switch-row' : 'osd-switch-row off';
      const k = document.createElement('span');
      k.className = 'osd-key';
      k.textContent = r.keys;
      row.append(k, r.label);
      this.panel.appendChild(row);
    }
  }

  private set(k: keyof Osd['last'], text: string): void {
    if (this.last[k] === text) return;
    this.last[k] = text;
    this.parts[k].textContent = text;
  }
}

const pad = (n: number, w: number) => String(n).padStart(w, ' ');

/** Lap time as m:ss.cc. */
export function formatLap(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** Flight timer as m:ss. */
function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  return `${m}:${String(Math.floor(sec - m * 60)).padStart(2, '0')}`;
}

function strikeLine(s: NonNullable<OsdInfo['strike']>): string {
  return `${s.bomb.toUpperCase()}  SCORE ${s.score}\nKIA ${s.hostiles}  VIP ${s.vips}  VEH ${s.vehicles}  CIV ${s.civilians}`;
}

function raceLine(r: Race, now: number): string {
  const best = r.bestLap === null ? '-:--.--' : formatLap(r.bestLap);
  if (r.lapStart === null) return `FLY THROUGH GATE 1 TO START\nBEST ${best}`;
  const last = r.lastLap === null ? '-:--.--' : formatLap(r.lastLap);
  return `LAP ${r.laps + 1}  ${formatLap(now - r.lapStart)}  GATE ${r.next + 1}/${r.gateCount}\nLAST ${last}  BEST ${best}`;
}
