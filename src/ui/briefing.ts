import './briefing.css';
import { padKey } from '../input/padStyle';
import { HEIST, type HeistDifficulty } from '../heist/config';

/** One way of playing a mode: its steps, and what goes with them. */
export interface BriefWay {
  name: string;
  /** Orange instead of green. */
  hot?: boolean;
  steps: string[];
  /** Said beside the heading. */
  note?: string;
  /** [label, value, 'hot' | undefined] in the top corner. */
  facts?: [string, string, string?][];
  /** The route through the bank (instead of a picture behind). */
  plan?: BankPlan;
}

/** What a mode's page shows round its options. */
export interface Brief {
  goal: string;
  /** Behind everything, and where its subject is (CSS background-position). */
  image?: string;
  at?: string;
  ways: BriefWay[];
  /** Solo, or the room you're in. */
  room: string;
  /** What's going on right now, if anything is (a round that's on). */
  state?: string;
}

type P3 = [x: number, z: number];
interface BankPlan {
  /** Where to walk, upstairs then downstairs (bank frame, m). */
  up: P3[][];
  down: P3[];
  /** The rooms that matter. */
  rooms: (keyof typeof OUTLINE)[];
  /** Numbered pins: where, how tall, and whether it's down in the vault. */
  pins: [x: number, z: number, tall: number, below?: boolean][];
}

/** Room outlines along the tops of the cut walls: [x0, x1, z0, z1, below]. */
const OUTLINE = {
  hall: [-15, 6.15, -10.5, 1.65, false],
  office: [6.15, 15, -10.5, -3.35, false],
  lobby: [-3, 4.95, -6.5, 8.2, true],
  vault: [-12.6, -3, -6.5, 8.05, true],
} as const;
const LABELS: [string, number, number, boolean, number?][] = [
  ['Banking hall', -6.5, -6.3, false],
  ['Manager', 12.6, -9.4, false, 0.1],
  ['Security', 10.6, -1.7, false],
  ['Staff room', -9.8, 8.6, false],
  ['Loading bay', 0, 8.9, false],
  ['Stairs', 9.4, 8.7, false],
  ['Front door', 3.4, -13.6, false, -0.9],
  ['Vault', -8, -3.6, true],
  ['Counting room', 8.4, -4.9, true, 0.1],
];

/** Pixels per metre of the drawing, and how far down and across the vault level is moved to be seen. */
const M = 16.4;
const DROP = 305;
const ACROSS = 118;
/** Bank frame (m) → the drawing, from above and to the front-left, as the two pictures were taken. */
function at(x: number, z: number, h: number, below: boolean): [number, number] {
  const [u, v] = [-x, z + 10.5];
  return [234 + (u + v) * 0.866 * M + (below ? ACROSS : 0), 351 + (u - v) * 0.5 * M - h * M + (below ? DROP : 0)];
}
const pts = (a: [number, number][]) => a.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L');

/**
 * The bank with its roof off and the vault pulled out from under it, with the
 * route drawn through. The two pictures are photographs of the bank in the game
 * (public/menu/brief), cut 3.5 m up; everything on them is drawn here.
 */
function planSvg(plan: BankPlan, hot: boolean): string {
  const col = hot ? '#ffb547' : '#3ddc84';
  /** A picture whose middle (px 1350, 900 at 50 px/m) is at x, z, h; cut out from (cx, cy), w × h px. */
  const pic = (name: string, x: number, z: number, h: number, below: boolean, cx: number, cy: number, pw: number, ph: number) => {
    const [px, py] = at(x, z, h, below);
    const k = M / 50;
    return `<image href="menu/brief/${name}.webp" x="${(px + (cx - 1350) * k).toFixed(1)}" y="${(py + (cy - 900) * k).toFixed(1)}" width="${(pw * k).toFixed(1)}" height="${(ph * k).toFixed(1)}"/>`;
  };
  const outlines = (below: boolean) => plan.rooms.filter((r) => OUTLINE[r][4] === below).map((r) => {
    const [x0, x1, z0, z1] = OUTLINE[r];
    const p = ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as P3[]).map(([x, z]) => at(x, z, 2.57, below));
    return `<path class="bp-room" d="M${pts(p)}Z" fill="${col}" fill-opacity=".13" stroke="${col}" stroke-width="3" stroke-linejoin="round"/>`;
  }).join('');
  // The dashes are uncovered along the way by a line that draws itself (the mask).
  let n = 0;
  const route = (line: P3[], below: boolean) => {
    const d = `M${pts(line.map(([x, z]) => at(x, z, 0.12, below)))}`;
    const id = `bp-m${n}`;
    const delay = 0.35 + n++ * 0.55;
    const line2 = `fill="none" stroke-linejoin="round" stroke-linecap="round"`;
    return `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="840" height="760"><path class="bp-draw" style="animation-delay:${delay}s" d="${d}" pathLength="1" ${line2} stroke="#fff" stroke-width="14"/></mask>
      <g mask="url(#${id})"><path d="${d}" ${line2} stroke="#04110b" stroke-opacity=".7" stroke-width="9"/><path d="${d}" ${line2} stroke="${col}" stroke-width="4.5" stroke-dasharray="11 8"/></g>`;
  };
  const up = plan.up.map((l) => route(l, false)).join('');
  const down = route(plan.down, true);
  const [s0, s1] = [at(11.2, 5.2, 0, false), at(11.2, 5.2, 0, true)];
  const labels = LABELS.map(([t, x, z, below, h = 0.2]) => {
    const [a, b] = at(x, z, h, below);
    return `<text class="bp-label" x="${a.toFixed(1)}" y="${b.toFixed(1)}">${t}</text>`;
  }).join('');
  const pins = plan.pins.map(([x, z, tall, below = false], i) => {
    const [a, b] = [at(x, z, 0.12, below), at(x, z, tall, below)];
    return `<g class="bp-pin" style="animation-delay:${0.3 + i * 0.4}s"><path d="M${pts([a, b])}" stroke="${col}" stroke-width="2.5"/><circle cx="${b[0]}" cy="${b[1] - 16}" r="19" fill="${col}" stroke="#06120b" stroke-width="3"/><text x="${b[0]}" y="${b[1] - 7.5}">${i + 1}</text></g>`;
  }).join('');
  return `<svg class="br-plan" viewBox="0 0 840 760">
    ${pic('vault', -0.5, 1, -0.4, true, 522, 330, 1656, 1032)}${outlines(true)}${down}
    <path d="M${pts([s0, s1])}" stroke="#e9f1eb" stroke-opacity=".5" stroke-width="1.5" stroke-dasharray="3 6"/>
    ${pic('bank', 0, -1.6, -0.65, false, 270, 52, 2272, 1472)}${outlines(false)}${up}${labels}${pins}</svg>`;
}

const pct = (n: number) => `+${Math.round(n * 100)}%`;

/** The bank heist's two ways in. */
export function heistWays(difficulty: HeistDifficulty): BriefWay[] {
  const r = HEIST.difficulty[difficulty];
  const pays: [string, string][] = r.pay > 1 ? [['Hard pays', `×${r.pay}`]] : [];
  return [
    {
      name: 'Quiet',
      steps: ['Walk in like a customer, or sneak in the back or roof', 'Find the manager’s keycard', 'Use it on the keypad by the vault', 'Fill your bag and slip out unseen'],
      facts: [['Never seen', pct(HEIST.pay.unseen)], ['Nobody hurt', pct(HEIST.pay.unharmed)], ...pays],
      plan: {
        up: [[[0, -12.8], [0, -6.9], [2.4, -5.85], [8.7, -5.85]], [[4.25, -5.4], [4.25, 2.9], [12.95, 2.9], [12.95, 5.2], [11.2, 5.2]]],
        down: [[11, 5.2], [3.4, 5.2], [1.2, 1], [-6.2, 1]],
        rooms: ['office', 'lobby', 'vault'],
        pins: [[0, -12.6, 2], [10.4, -6.2, 3], [-1.4, 1, 3.1, true], [-9.4, 4.4, 3, true]],
      },
    },
    {
      name: 'Loud',
      hot: true,
      steps: ['Aim at anyone inside to set off the alarm', 'Set up the drill on the vault door', `Hold off the police for ${r.drillSec} seconds`, 'Fill your bag, fight out and lose them'],
      facts: [['Police arrive in', `${r.policeSec} seconds`, 'hot'], ['Nobody hurt', pct(HEIST.pay.unharmed)], ...pays],
      plan: {
        up: [[[0, -12.8], [0, -5], [4.25, -2.6], [4.25, 2.9], [12.95, 2.9], [12.95, 5.2], [11.2, 5.2]]],
        down: [[11, 5.2], [3.4, 5.2], [1.2, 1], [-6.2, 1]],
        rooms: ['hall', 'lobby', 'vault'],
        pins: [[0, -5, 3], [-1.8, 1, 3.1, true], [6.6, 5.2, 2.6, true], [-9.4, 4.4, 3, true]],
      },
    },
  ];
}

/** Fetched while you're still on the main menu, so a page opens with its picture there. */
let fetched = false;
export function fetchBriefArt(): void {
  if (fetched) return;
  fetched = true;
  for (const f of ['bank.webp', 'vault.webp', 'pursuit.jpg', 'warehouse.jpg', 'sniper.jpg']) new Image().src = `menu/brief/${f}`;
}

/** The picture or plan: kept apart from the text, so it isn't redrawn (and doesn't start over) each time the cursor moves. */
export function briefArt(b: Brief, way: number): string {
  const w = b.ways[way] ?? b.ways[0];
  if (w?.plan) return `<div class="br-room${w.hot ? ' hot' : ''}"></div>${planSvg(w.plan, !!w.hot)}`;
  return `<div class="br-pic" style="background-image:url('${b.image ?? ''}');background-position:${b.at ?? '50% 50%'}"></div><div class="br-shade"></div>`;
}

/** Everything else on the page. `rows` are its options, already drawn; `adjust` is what left and right change. */
export function briefText(title: string, b: Brief, way: number, rows: string, hint: string, adjust: string): string {
  const w = b.ways[way] ?? b.ways[0]!;
  const steps = `<ol>${w.steps.map((s) => `<li><span>${s}</span></li>`).join('')}</ol>`;
  const tabs = b.ways.length > 1 ? `<div class="br-ways">${b.ways.map((x, i) => `<span class="${i === way ? 'on' : ''}" data-way="${i}">${x.name}</span>`).join('')}</div>` : '';
  const key = (k: string, what: string) => `<span><kbd>${k}</kbd>${what}</span>`;
  const foot = `<div class="br-foot">${key(padKey('B'), 'Back')}${b.ways.length > 1 ? `<span><kbd>${padKey('LB')}</kbd><kbd>${padKey('RB')}</kbd>${b.ways.map((x, i) => (i ? x.name.toLowerCase() : x.name)).join(' or ')} plan</span>` : ''}${adjust ? key('◂ ▸', adjust) : ''}<p>${hint}</p></div>`;
  const facts = `<div class="br-facts"><div class="br-where">${b.room}</div>${(w.facts ?? []).map(([k, v, c]) => `<div><em>${k}</em><b class="${c ?? ''}">${v}</b></div>`).join('')}</div>`;
  const head = `<h1>${title}</h1><p class="br-goal">${b.goal}</p>`;
  const state = b.state ? `<div class="br-state">${b.state}</div>` : '';
  const opts = `<div class="br-rows">${state}${rows}</div>`;
  if (w.plan) return `<div class="br-col plan${w.hot ? ' hot' : ''}">${head}${tabs}${steps}${opts}</div>${facts}${foot}`;
  return `<div class="br-col">${head}${opts}</div>${facts}
    <div class="br-strip"><h2>${w.name}<i>${w.note ?? ''}</i></h2>${steps}</div>${foot}`;
}
