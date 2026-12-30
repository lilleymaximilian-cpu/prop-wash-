import { padText } from '../input/padStyle';
import type { Drone } from '../physics/drone';
import type { Race } from '../world/race';

export interface OsdInfo {
  drone: Drone;
  throttle: number;
  camera: 'fpv' | 'chase';
  fps: number;
  /** Fraction of full resolution being drawn (auto resolution), 1 when full. */
  resolution: number;
  /** On a job, which has plenty of its own to say: the controls only while Tab's held. */
  job?: boolean;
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
  car: { kmh: number; view: string; canGetOut: boolean; tank?: boolean; arms?: string; trick?: string; name?: string; bus?: boolean; passenger?: number; ammo?: string; hp?: number } | null;
  /** Flying the helicopter: ground speed, height above the ground and rotor speed (0–1). */
  heli?: { kmh: number; alt: number; rotor: number; gunner: boolean; weapons: string } | null;
  /** On foot: speed, camera, and whether you've just been killed. */
  foot: { kmh: number; view: string; dead: boolean; hp: number; ammo: string; magSize?: number; blade?: boolean } | null;
  /** A prompt along the bottom, e.g. how to get in the car. */
  hint: string;
  /** In a round of some mode: its lines, in place of the race or strike lines. */
  round: string | null;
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
/** How long (s) the control list shows after you change what you're doing. */
const HELP_SEC = 12;

/**
 * The on-screen display, in the tactical style: a mode chip top left, score
 * chips top middle, health bottom left, the weapon (or speed) bottom right,
 * and the middle of the screen kept clear. The full control list shows for a
 * few seconds each time you change what you're doing (drone, on foot, car,
 * helicopter), and whenever you hold Tab.
 */
export class Osd {
  private readonly el: HTMLDivElement;
  private readonly parts: Record<'tl' | 'tc' | 'tr' | 'bc' | 'centre', HTMLDivElement>;
  private readonly panel: HTMLDivElement;
  private readonly help: HTMLDivElement;
  private readonly helpTip: HTMLDivElement;
  private readonly vit: { el: HTMLDivElement; num: HTMLSpanElement; label: HTMLSpanElement; bar: HTMLDivElement; segs: HTMLElement[] };
  private readonly wp: { el: HTMLDivElement; title: HTMLSpanElement; big: HTMLSpanElement; small: HTMLSpanElement; sub: HTMLDivElement; bar: HTMLDivElement };
  /** When the FPS readout last changed (twice a second is plenty). */
  private fpsAt = 0;
  private lastPanel = '';
  private readonly last: Record<string, string> = {};
  private flashText = '';
  private flashUntil = 0;
  private hpShown = -1;
  private ticksShown = '';
  private mode = '';
  private modeAt = -1e9;
  private readonly seenModes = new Set<string>();
  private tabHeld = false;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'osd';
    const make = (cls: string, to: HTMLElement = this.el) => {
      const d = document.createElement('div');
      d.className = cls;
      to.appendChild(d);
      return d;
    };
    this.parts = {
      tl: make('osd-tl osd-chip'),
      tc: make('osd-tc'),
      tr: make('osd-tr'),
      bc: make('osd-bc osd-warn'),
      centre: make('osd-centre osd-warn'),
    };
    this.panel = make('osd-switch');
    this.help = make('osd-help');
    this.helpTip = make('osd-help-tip');
    this.helpTip.innerHTML = 'Hold <kbd>Tab</kbd> for controls';
    const vit = make('osd-vit');
    vit.innerHTML = '<div class="osd-vit-top"><span class="osd-vit-num"></span><span class="osd-vit-label"></span></div><div class="osd-segs"></div>';
    const segBox = vit.querySelector<HTMLDivElement>('.osd-segs')!;
    const segs: HTMLElement[] = [];
    for (let i = 0; i < 10; i++) segs.push(segBox.appendChild(document.createElement('i')));
    this.vit = { el: vit, num: vit.querySelector('.osd-vit-num')!, label: vit.querySelector('.osd-vit-label')!, bar: segBox, segs };
    const wp = make('osd-wp');
    wp.innerHTML = '<div class="osd-wp-top"><span class="osd-wp-title"></span><span class="osd-wp-big"></span><span class="osd-wp-small"></span></div><div class="osd-ticks"></div><div class="osd-wp-sub"></div>';
    this.wp = { el: wp, title: wp.querySelector('.osd-wp-title')!, big: wp.querySelector('.osd-wp-big')!, small: wp.querySelector('.osd-wp-small')!, sub: wp.querySelector('.osd-wp-sub')!, bar: wp.querySelector('.osd-ticks')! };
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Tab') return;
      e.preventDefault();
      this.tabHeld = true;
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Tab') this.tabHeld = false;
    });
    window.addEventListener('blur', () => (this.tabHeld = false));
    parent.appendChild(this.el);
  }

  /** Health bottom left: ten segments, amber under 60, red and pulsing under 30; a hit flashes it. Null hides it. */
  private setHealth(hp: number | null): void {
    if (hp === null) {
      this.vit.el.hidden = true;
      this.hpShown = -1;
      return;
    }
    this.vit.el.hidden = false;
    this.vit.label.textContent = 'HEALTH';
    if (hp === this.hpShown) return;
    if (this.hpShown >= 0 && hp < this.hpShown) {
      this.vit.el.classList.remove('hit');
      void this.vit.el.offsetWidth;
      this.vit.el.classList.add('hit');
    }
    this.hpShown = hp;
    this.vit.num.textContent = String(hp);
    const lit = Math.ceil(hp / 10);
    this.vit.segs.forEach((s, i) => s.classList.toggle('e', i >= lit));
    this.vit.el.classList.toggle('mid', hp < 60 && hp >= 30);
    this.vit.el.classList.toggle('low', hp < 30);
  }

  /** The bottom-right block: a title line, a big number with a smaller one after it, ammo ticks, and a line under. */
  private setWeapon(title: string, big: string, small: string, sub: string, ticks: [left: number, size: number] | null): void {
    this.text(this.wp.title, 'wt', title);
    this.text(this.wp.big, 'wb', big);
    this.text(this.wp.small, 'ws', small);
    this.text(this.wp.sub, 'wu', sub);
    const key = ticks ? `${ticks[0]}/${ticks[1]}` : '';
    if (key === this.ticksShown) return;
    this.ticksShown = key;
    this.wp.bar.hidden = !ticks;
    if (!ticks) return;
    const n = Math.max(1, Math.min(40, ticks[1]));
    const lit = Math.round((Math.max(0, Math.min(ticks[0], ticks[1])) / ticks[1]) * n);
    if (this.wp.bar.childElementCount !== n) {
      this.wp.bar.replaceChildren();
      for (let i = 0; i < n; i++) this.wp.bar.appendChild(document.createElement('i'));
    }
    [...this.wp.bar.children].forEach((t, i) => t.classList.toggle('e', i >= lit));
  }

  private stars: { el: HTMLDivElement; row: HTMLElement[]; note: HTMLDivElement; bar: HTMLDivElement; shown: string } | null = null;
  /** How wanted you are: `hidden` while nobody can see you (the stars blink), `army` s till the army (−1 not coming, 0 here), `held` 0–1 of an arrest. */
  setWanted(stars: number, hidden: boolean, army: number, held: number, low = 0): void {
    const key = `${stars}${hidden ? 1 : 0}${low}${army}${Math.round(held * 20)}`;
    if (this.stars?.shown === key || (!this.stars && !stars)) return;
    if (!this.stars) {
      const el = document.createElement('div');
      el.className = 'osd-wanted';
      const row = document.createElement('div');
      const all = Array.from({ length: 5 }, () => {
        const s = document.createElement('i');
        row.appendChild(s);
        return s;
      });
      const note = document.createElement('div');
      const bar = document.createElement('div');
      bar.className = 'osd-held';
      bar.innerHTML = '<span>BEING ARRESTED: GET AWAY</span><b><u></u></b>';
      el.append(row, note);
      this.el.append(el, bar);
      this.stars = { el, row: all, note, bar, shown: '' };
    }
    const w = this.stars;
    w.shown = key;
    w.el.hidden = !stars;
    w.el.classList.toggle('lost', hidden);
    w.row.forEach((s, i) => s.classList.toggle('on', i < stars));
    const note = army > 0 ? `ARMY IN ${army} S` : army === 0 ? 'ARMY ON SCENE' : hidden ? (low ? 'LYING LOW: STARS DROP FASTER' : 'STAY HIDDEN') : '';
    w.note.textContent = note;
    w.note.classList.toggle('army', army >= 0);
    w.bar.hidden = held <= 0.02;
    (w.bar.querySelector('u') as HTMLElement).style.width = `${Math.round(held * 100)}%`;
  }

  /** Hidden behind full-screen pages such as the Hangar. */
  setVisible(v: boolean): void {
    this.el.hidden = !v;
  }

  /** Zombie mode: announcements in glowing green. */
  setZombie(on: boolean): void {
    this.el.classList.toggle('zombie', on);
  }

  /** Show a centred warning for a moment, e.g. "THROTTLE NOT ZERO". */
  flash(text: string, seconds = FLASH_SEC): void {
    this.flashText = text;
    this.flashUntil = performance.now() / 1000 + seconds;
  }

  update(i: OsdInfo): void {
    const now = performance.now() / 1000;
    const s = i.drone.state;
    const kmh = s.vel.length() * 3.6;
    const mode = i.heli ? (i.heli.gunner ? 'DOOR GUNNER' : 'HELICOPTER') : i.car ? `${i.car.passenger ? 'PASSENGER' : 'DRIVING'} · ${i.car.tank && i.car.view === 'BONNET' ? 'GUN SIGHT' : i.car.view}` : i.foot ? `ON FOOT · ${i.foot.view === 'FIRST PERSON' ? '1P' : '3P'}` : `DRONE · ${i.drone.angleMode ? 'ANGLE' : 'ACRO'} · ${i.camera.toUpperCase()}`;
    const kind = mode.split(' · ')[0]!;
    if (kind !== this.mode) {
      this.mode = kind;
      // Pop the controls up only the first time in each mode, not on every hop in and out of a car.
      if (!this.seenModes.has(kind)) {
        this.seenModes.add(kind);
        this.modeAt = now;
      }
    }
    this.set('tl', `${mode} · ${formatTimer(i.flightTime)}`);
    if (now - this.fpsAt > 0.5) {
      this.fpsAt = now;
      this.set('tr', `${Math.round(i.fps)} FPS${i.resolution < 0.995 ? ` · ${Math.round(i.resolution * 100)}% RES` : ''}`);
    }
    const top = i.round ?? (i.strike ? strikeLine(i.strike) : raceLine(i.race, i.simTime));
    this.chips(i.coop ? `${top}\n${i.coop}` : top);
    this.set('bc', i.soundOff ? 'CLICK FOR SOUND' : i.hint);
    let help = '';
    if (i.heli) {
      help = i.heli.gunner
        ? 'R STICK: SWING THE DOOR GUN · RT / L-CLICK: FIRE\nD-PAD ↑ / F: GET OUT (BAIL OUT IN THE AIR)'
        : `L STICK / WASD: TILT AND FLY · R STICK / ← →: TURN\nRT / ↑: UP · LT / ↓: DOWN · LET GO TO HOVER\n${i.heli.weapons.startsWith('RAMP') ? 'Y / C: RAMP UP OR DOWN' : i.heli.weapons.startsWith('SEARCHLIGHT') ? 'Y / C: SEARCHLIGHT' : i.heli.weapons === 'WEAPONS OFF' ? 'Y / C: WEAPONS ON' : 'Y / C: WEAPONS OFF · RB / L-CLICK: CHAIN GUN · LB / R-CLICK: ROCKETS · R STICK ↕ / Q E: AIM'}\nD-PAD ↑ / F: GET OUT (BAIL OUT IN THE AIR)`;
      this.setWeapon(i.heli.weapons, pad(Math.round(i.heli.kmh), 3), 'KM/H', `ALT ${Math.max(0, i.heli.alt).toFixed(0)} M`, null);
      this.setHealth(null);
    } else if (i.car) {
      if (i.car.passenger && i.car.tank) help = `GUNNER WITH P${i.car.passenger}\n${(i.car.arms ?? '').replace('RB /', 'RT /').replace('LB /', 'LT /')}\nA / R: CHANGE SEAT · Y / C: GUN SIGHT · D-PAD → / G: GET OUT`;
      else if (i.car.passenger) help = `PASSENGER IN P${i.car.passenger}'S CAR\nRT / L-CLICK: FIRE · LT / R-CLICK: AIM · X / Q: RELOAD\nR STICK / MOUSE: LOOK · A / R: CHANGE SEAT · Y / C: ${i.car.view === 'CHASE' ? 'SEAT VIEW' : 'CHASE VIEW'}\nD-PAD → / G: GET OUT`;
      else help = `${i.car.name ? `${i.car.name}\n` : ''}RT GAS · LT BRAKE · B / SPACE HANDBRAKE · R3 LOOK BACK\n${i.car.tank ? i.car.arms : 'LB / R-CLICK: AIM · RB / L-CLICK: FIRE'}${i.car.trick ? `\nX / E: ${i.car.trick}` : ''}${i.car.canGetOut ? '\nD-PAD ↑ / F: OUT TO DRONE\nD-PAD → / G: OUT ON FOOT' : ''}`;
      this.setWeapon(i.car.ammo ?? (i.car.name ? i.car.name : i.car.bus ? 'BUS' : 'CAR'), pad(Math.round(i.car.kmh), 3), 'KM/H', '', null);
      this.setHealth(i.car.hp ?? null);
    } else if (i.foot) {
      help = i.foot.dead
        ? ''
        : i.foot.blade
        ? 'RT / L-CLICK: SWING (HOLD TO CHAIN CUTS)\nRB / 1–8 / WHEEL: BACK TO A GUN\nA / J: JUMP / VAULT · L3 / SHIFT: SPRINT · B / X: CROUCH\nY / C: VIEW · D-PAD → / G: BACK TO DRONE'
        : 'RT / L-CLICK: FIRE · LT / R-CLICK: AIM · X / Q: RELOAD · HOLD X / H: LIGHT\nRB / 1–8 / WHEEL: SWITCH WEAPON · R3 / SPACE: PUNCH\nA / J: JUMP / VAULT · L3 / SHIFT: SPRINT · B / X: CROUCH (HOLD: PRONE) · AIM + L3/R3: LEAN\nY / C: VIEW · D-PAD → / G: BACK TO DRONE';
      // "AR-15  30 / 90" or "AR-15  RELOADING".
      const m = /^(.*?)\s{2,}(\d+) \/ (.+)$/.exec(i.foot.ammo);
      if (m) this.setWeapon(m[1]!, String(Number(m[2])), `/ ${m[3]}`, '', i.foot.magSize ? [Number(m[2]), i.foot.magSize] : null);
      else {
        const r = /^(.*?)\s{2,}(.+)$/.exec(i.foot.ammo);
        this.setWeapon(r ? r[1]! : i.foot.ammo, '', r ? r[2]! : '', '', i.foot.magSize ? [0, i.foot.magSize] : null);
      }
      this.setHealth(i.foot.dead ? 0 : i.foot.hp);
    } else {
      help = '';
      this.setWeapon(`ALT ${(Math.abs(i.altitude) < 0.05 ? 0 : i.altitude).toFixed(1)} M · THR ${Math.round(i.throttle * 100)}%`, pad(Math.round(kmh), 3), 'KM/H', '', null);
      this.setHealth(null);
    }
    // The control list: for a few seconds after you change what you're doing, and while Tab is held.
    const showHelp = this.tabHeld || (!i.job && now - this.modeAt < HELP_SEC);
    this.text(this.help, 'help', showHelp ? help : '');
    this.help.hidden = !showHelp || !help;
    this.helpTip.hidden = showHelp || !help;

    this.setPanel(showHelp ? i.switches : null);

    let centre = '';
    if (now < this.flashUntil) centre = this.flashText;
    else if (!i.drone.armed && !i.car && !i.foot && !i.heli) centre = 'DISARMED';
    this.set('centre', centre);
  }

  /** The top-middle lines, each as a chip. */
  private chips(text: string): void {
    if (this.last.tc === text) return;
    this.last.tc = text;
    this.parts.tc.replaceChildren(
      ...text
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const d = document.createElement('div');
          d.className = 'osd-chip';
          d.textContent = line;
          return d;
        }),
    );
  }

  private text(el: HTMLElement, key: string, t: string): void {
    if (this.last[key] === t) return;
    this.last[key] = t;
    el.textContent = padText(t);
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
      k.textContent = padText(r.keys);
      row.append(k, r.label);
      this.panel.appendChild(row);
    }
  }

  private set(k: keyof Osd['parts'], text: string): void {
    if (this.last[k] === text) return;
    this.last[k] = text;
    this.parts[k].textContent = padText(text);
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
  return `${s.bomb.toUpperCase()} · SCORE ${s.score} · KIA ${s.hostiles} · VIP ${s.vips} · VEH ${s.vehicles} · CIV ${s.civilians}`;
}

function raceLine(r: Race, now: number): string {
  const best = r.bestLap === null ? '-:--.--' : formatLap(r.bestLap);
  if (r.lapStart === null) return `FLY THROUGH GATE 1 TO START\nBEST ${best}`;
  const last = r.lastLap === null ? '-:--.--' : formatLap(r.lastLap);
  return `LAP ${r.laps + 1}  ${formatLap(now - r.lapStart)}  GATE ${r.next + 1}/${r.gateCount}\nLAST ${last}  BEST ${best}`;
}
