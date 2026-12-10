import type { Music } from './music';
import { POWER } from './music';

/**
 * The soundtrack's tracks. Each is a tempo, an arrangement (sections, in
 * bars), the bar it loops back to, and `play`: what sounds on each sixteenth
 * note, using the instruments in music.ts. All original.
 */
export interface Track {
  name: string;
  bpm: number;
  /** Length of the whole arrangement, and the bar it loops back to. */
  bars: number;
  loopTo: number;
  play(m: Music, step: number, t: number): void;
}

interface Section<N extends string> {
  name: N;
  bars: number;
}

/** Where `bar` falls in an arrangement: its section, the bar within it, and the section's length. */
function locate<N extends string>(song: Section<N>[], bar: number): { name: N; at: number; length: number } {
  let start = 0;
  for (const sec of song) {
    if (bar < start + sec.bars) return { name: sec.name, at: bar - start, length: sec.bars };
    start += sec.bars;
  }
  const last = song[song.length - 1]!;
  return { name: last.name, at: 0, length: last.bars };
}

const total = (song: Section<string>[]) => song.reduce((n, s) => n + s.bars, 0);

// ---- 1. SHIFTER: 140 BPM, F minor -----------------------------------------
//   intro 8  filtered arpeggio opening up, pads, hats, then a four-to-the-floor kick
//   build 4  snare roll speeding up, a noise riser, the kick dropping out
//   drop  8  half-time drums, wobble bass (filter swept by a tempo-synced LFO), sub
//   break 4  pads and arpeggio, no kick
//   build 4
//   drop2 8  heavier: faster wobbles, offbeat chord stabs, busier kick

const SHIFTER_SONG: Section<'intro' | 'build' | 'drop' | 'break' | 'drop2'>[] = [
  { name: 'intro', bars: 8 },
  { name: 'build', bars: 4 },
  { name: 'drop', bars: 8 },
  { name: 'break', bars: 4 },
  { name: 'build', bars: 4 },
  { name: 'drop2', bars: 8 },
];
/** Chords, one per bar in a 4-bar cycle: Fm, D♭, A♭, E♭ (MIDI notes). */
const F_CHORDS = [
  [53, 56, 60],
  [49, 53, 56],
  [56, 60, 63],
  [51, 55, 58],
];
const F_ROOTS = [29, 25, 32, 27];
/** Wobble bass, one bar per pattern: [step, length in steps, semitones above the root, wobbles per beat]. */
const WOBBLE: [number, number, number, number][][] = [
  [[0, 6, 0, 2], [6, 2, 12, 4], [8, 4, 0, 1], [12, 4, 7, 3]],
  [[0, 4, 0, 4], [4, 4, 0, 2], [8, 8, 3, 3]],
  [[0, 3, 0, 4], [3, 3, 12, 4], [6, 2, 0, 2], [8, 6, 5, 3], [14, 2, 12, 8]],
  [[0, 8, 0, 1], [8, 4, 10, 4], [12, 4, 12, 6]],
];

const shifter: Track = {
  name: 'Shifter',
  bpm: 140,
  bars: total(SHIFTER_SONG),
  loopTo: 8,
  play(m, step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const { name, at, length } = locate(SHIFTER_SONG, bar);
    const chord = F_CHORDS[bar % 4]!;
    const root = F_ROOTS[bar % 4]!;
    const S = m.stepSec;
    switch (name) {
      case 'intro': {
        const open = (at + s / 16) / length;
        if (s === 0) m.pad(chord, t, 16 * S, 0.06 + open * 0.04);
        m.arp(chord, s, t, 500 + open * 3500, 0.05);
        if (at >= 2 && s % 4 === 2) m.hat(t, 0.05, false);
        if (at >= 4 && s % 4 === 0) m.kick(t, 0.8);
        if (at === length - 1 && s >= 12) m.snare(t, 0.2 + (s - 12) * 0.08, 0);
        break;
      }
      case 'build': {
        const k = (at * 16 + s) / (length * 16);
        if (s === 0) m.pad(chord, t, 16 * S, 0.07);
        m.arp(chord, s, t, 1500 + k * 5000, 0.04 + k * 0.03);
        if (at < 2 && s % 4 === 0) m.kick(t, 0.8);
        // Snare roll: quarters, eighths, sixteenths, then thirty-seconds, rising.
        const every = [4, 2, 1, 0.5][at] ?? 1;
        if (every >= 1 ? s % every === 0 : true) {
          m.snare(t, 0.15 + k * 0.45, k * 700);
          if (every < 1) m.snare(t + S / 2, 0.15 + k * 0.45, k * 700);
        }
        if (s === 0 && at === 0) m.riser(t, length * 16 * S);
        // A beat of silence before the drop.
        if (at === length - 1 && s === 15) m.bassOff(t);
        break;
      }
      case 'drop':
      case 'drop2': {
        const heavy = name === 'drop2';
        if (at === 0 && s === 0) m.impact(t);
        // Half-time: kick on 1 (and a pickup), snare on 3.
        if (s === 0 || s === 10 || (heavy && (s === 3 || s === 14))) m.kick(t, 1);
        if (s === 8) m.snare(t, 0.9, 0);
        if (heavy && s === 15 && bar % 2 === 1) m.snare(t, 0.4, 200);
        if (s % 2 === 0) m.hat(t, s % 4 === 2 ? 0.09 : 0.05, false);
        else if (Math.random() < 0.35) m.hat(t, 0.03, false);
        if (s === 14 && bar % 4 === 3) m.hat(t, 0.08, true);
        // Wobble bass, pattern by bar; drop2 doubles the wobble rate on the second half.
        for (const [on, len, semis, rate] of WOBBLE[bar % 4]!) {
          if (on !== s) continue;
          m.wobble(root + 12 + semis, t, len * S, heavy && s >= 8 ? rate * 2 : rate);
        }
        if (s === 0 || s === 8) m.sub(root, t, 8 * S);
        if (heavy && (s === 6 || s === 14)) m.stab(chord, t);
        break;
      }
      case 'break': {
        if (s === 0) m.pad(chord, t, 16 * S, 0.1);
        m.arp(chord, s, t, 2500, 0.05);
        if (s % 4 === 2) m.hat(t, 0.04, false);
        if (s === 0 && at === 0) m.bassOff(t);
        break;
      }
    }
  },
};

// ---- 2. BLACK OPS: 126 BPM, D minor, rumble techno -------------------------
//   intro   8  drone, radio beeps, offbeat hats; the kick comes in halfway
//   groove 16  deep kick and rumble, claps, squelchy low line, marching-snare drags
//   break   8  no kick: a marching cadence on the snare, steel clangs, a riser
//   groove2 16 as groove, with dub chord stabs and toms
// Loops back to the first groove.

const OPS_SONG: Section<'intro' | 'groove' | 'break' | 'groove2'>[] = [
  { name: 'intro', bars: 8 },
  { name: 'groove', bars: 16 },
  { name: 'break', bars: 8 },
  { name: 'groove2', bars: 16 },
];
/** Two bars of D, then B♭, then C (low roots), and their chords for stabs. */
const OPS_ROOTS = [26, 26, 22, 24];
const OPS_CHORDS = [
  [62, 65, 69],
  [62, 65, 69],
  [58, 62, 65],
  [60, 64, 67],
];
/** The low line over a bar: [step, steps long, semitones above the root, accent]. */
const OPS_LINE: [number, number, number, number][] = [
  [0, 1, 12, 1], [2, 1, 12, 0], [3, 1, 0, 0], [5, 1, 12, 0.6], [6, 1, 15, 0], [8, 2, 12, 0], [10, 1, 10, 1], [11, 1, 12, 0], [13, 1, 0, 0], [14, 2, 12, 0.5],
];
/** "-.-. --.-" as beeps: 1 = dot, 3 = dash, in sixteenths. */
const MORSE = [1, 0, 3, 0, 1, 0, 3, 0, 0, 0, 3, 0, 3, 0, 1, 0];

const blackOps: Track = {
  name: 'Black Ops',
  bpm: 126,
  bars: total(OPS_SONG),
  loopTo: 8,
  play(m, step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const { name, at, length } = locate(OPS_SONG, bar);
    const root = OPS_ROOTS[bar % 4]!;
    const S = m.stepSec;
    switch (name) {
      case 'intro': {
        if (s === 0 && at % 4 === 0) m.drone(root + 24, t, 64 * S, 0.06);
        if (at % 2 === 1 && MORSE[s]) m.blip(t, 1180, MORSE[s]! * S * 0.8, 0.035);
        if (at >= 2 && s % 4 === 2) m.hat(t, 0.05, true);
        if (at >= 4 && s % 4 === 0) m.kick(t, 0.9, 120, 38, 0.45);
        if (at >= 6 && s % 4 !== 0 && s % 2 === 0) m.rumble(root + 12, t, 0.18);
        if (at === length - 1 && s >= 8) m.snare(t, 0.15 + (s - 8) * 0.05, 300);
        break;
      }
      case 'groove':
      case 'groove2': {
        const late = name === 'groove2';
        if (s % 4 === 0) m.kick(t, 1, 120, 38, 0.45);
        // The rumble fills the two sixteenths after each kick but one.
        if (s % 4 === 2 || s % 4 === 3) m.rumble(root + 12, t, s % 4 === 2 ? 0.28 : 0.18);
        if (s % 4 === 2) m.hat(t, 0.07, true);
        else m.hat(t, s % 2 ? 0.025 : 0.035, false);
        if (s === 4 || s === 12) m.clap(t, 0.35);
        const open = 260 + 600 * ((at % 8) / 8) + (late ? 500 : 0);
        for (const [on, len, semis, acc] of OPS_LINE) if (on === s) m.acid(root + 12 + semis, t, len, open, acc, 0.11);
        if (bar % 4 === 3 && s === 14) m.drag(t, 0.35);
        if (late && (s === 3 || s === 10) && bar % 2 === 0) m.stab(OPS_CHORDS[bar % 4]!, t);
        if (late && bar % 8 === 7 && s >= 12) m.tom(t, 140 - (s - 12) * 18, 0.5);
        if (at === 0 && s === 0) m.impact(t);
        break;
      }
      case 'break': {
        if (s === 0 && at % 4 === 0) m.drone(root + 24, t, 64 * S, 0.08);
        // Marching cadence: hits with drags, sticking to the half-bar.
        if (s === 0 || s === 6 || s === 8 || s === 11) m.snare(t, 0.3, 300);
        if (s === 4 || s === 12) m.drag(t, 0.4);
        if (s === 0 && at % 2 === 0) m.metal(t, 0.08);
        if (at % 2 === 1 && MORSE[s]) m.blip(t, 1180, MORSE[s]! * S * 0.8, 0.03);
        if (at === length - 4 && s === 0) m.riser(t, 64 * S);
        if (at === length - 1 && s === 15) m.bassOff(t);
        break;
      }
    }
  },
};

// ---- 3. NIGHT PATROL: 110 BPM, C minor, slow and heavy ---------------------
//   intro  8  drone, steel clangs and distant war drums
//   march  8  marching snare and a kick on 1 and 3 under a sub bass
//   heavy 16  four-to-the-floor with a distorted rumble, toms, claps and clangs
//   radio  8  drone, radio beeps and the march again
// Loops back to the march.

const PATROL_SONG: Section<'intro' | 'march' | 'heavy' | 'radio'>[] = [
  { name: 'intro', bars: 8 },
  { name: 'march', bars: 8 },
  { name: 'heavy', bars: 16 },
  { name: 'radio', bars: 8 },
];
/** C, C, A♭, G (low roots). */
const PATROL_ROOTS = [24, 24, 20, 19];

const nightPatrol: Track = {
  name: 'Night Patrol',
  bpm: 110,
  bars: total(PATROL_SONG),
  loopTo: 8,
  play(m, step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const { name, at } = locate(PATROL_SONG, bar);
    const root = PATROL_ROOTS[bar % 4]!;
    const S = m.stepSec;
    const march = () => {
      if (s === 0 || s === 8) m.kick(t, 0.9, 110, 36, 0.5);
      if (s === 4 || s === 12) m.drag(t, 0.45);
      if (s === 10 || s === 14) m.snare(t, 0.22, 300);
      if (s % 2 === 0) m.hat(t, 0.025, false);
    };
    switch (name) {
      case 'intro': {
        if (s === 0 && at % 4 === 0) m.drone(root + 24, t, 64 * S, 0.08);
        if (s === 0 && at % 2 === 1) m.metal(t, 0.07);
        if (at >= 4 && (s === 0 || s === 6 || s === 10)) m.tom(t, 90, 0.35 + at * 0.03);
        break;
      }
      case 'march': {
        march();
        if (s === 0) m.sub(root, t, 16 * S);
        if (s === 0 && at % 4 === 0) m.drone(root + 24, t, 64 * S, 0.05);
        break;
      }
      case 'heavy': {
        if (at === 0 && s === 0) m.impact(t);
        if (s % 4 === 0) m.kick(t, 1, 110, 34, 0.55);
        if (s % 4 === 2) m.rumble(root + 12, t, 0.32);
        if (s % 4 === 3 && bar % 2) m.rumble(root + 12, t, 0.18);
        if (s === 4 || s === 12) m.clap(t, 0.4);
        if (s % 2 === 0) m.hat(t, s % 4 === 2 ? 0.06 : 0.03, s % 4 === 2);
        if (s === 0 && bar % 2 === 0) m.sub(root, t, 16 * S);
        if (s === 14 && bar % 2 === 1) m.metal(t, 0.06);
        if (bar % 4 === 3 && s >= 8 && s % 2 === 0) m.tom(t, 150 - (s - 8) * 10, 0.45);
        for (const [on, semis] of [[3, 12], [7, 15], [11, 12], [15, 10]] as const) {
          if (on === s && at >= 8) m.acid(root + 12 + semis, t, 1, 340 + at * 25, on === 7 ? 1 : 0.2, 0.09);
        }
        break;
      }
      case 'radio': {
        march();
        if (s === 0 && at % 4 === 0) m.drone(root + 24, t, 64 * S, 0.07);
        if (at % 2 === 0 && MORSE[s]) m.blip(t, 960, MORSE[s]! * S * 0.8, 0.035);
        break;
      }
    }
  },
};

// ---- 4. CONVOY: 130 BPM, E minor, hypnotic and driving ---------------------
//   intro  8  ticking hats, radio beeps, the low sequence fading in
//   drive 16  kick, offbeat bass, claps, rolling sixteenth sequence, dub stabs
//   halt   4  kick out: drone, beeps and a riser
//   drive2 16 as drive, the sequence opened up, toms on the turnarounds
// Loops back to the first drive.

const CONVOY_SONG: Section<'intro' | 'drive' | 'halt' | 'drive2'>[] = [
  { name: 'intro', bars: 8 },
  { name: 'drive', bars: 16 },
  { name: 'halt', bars: 4 },
  { name: 'drive2', bars: 16 },
];
/** E, E, C, D (low roots); chords for the stabs. */
const CONVOY_ROOTS = [28, 28, 24, 26];
const CONVOY_CHORDS = [
  [64, 67, 71],
  [64, 67, 71],
  [60, 64, 67],
  [62, 66, 69],
];
/** The rolling sequence: semitones above the root, one per sixteenth. */
const CONVOY_SEQ = [0, 12, 0, 7, 0, 12, 10, 0, 0, 12, 0, 7, 3, 12, 0, 10];

const convoy: Track = {
  name: 'Convoy',
  bpm: 130,
  bars: total(CONVOY_SONG),
  loopTo: 8,
  play(m, step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const { name, at, length } = locate(CONVOY_SONG, bar);
    const root = CONVOY_ROOTS[bar % 4]!;
    const S = m.stepSec;
    const seq = (cutoff: number, level: number) => m.acid(root + 12 + CONVOY_SEQ[s]!, t, 1, cutoff, s % 4 === 2 ? 0.7 : 0, level);
    switch (name) {
      case 'intro': {
        m.hat(t, s % 4 === 2 ? 0.05 : 0.02, false);
        if (at < 4 && MORSE[s]) m.blip(t, 1320, MORSE[s]! * S * 0.8, 0.03);
        if (at >= 4) seq(200 + (at - 4) * 80, 0.06);
        if (at >= 6 && s % 4 === 0) m.kick(t, 0.85, 130, 40, 0.4);
        break;
      }
      case 'drive':
      case 'drive2': {
        const late = name === 'drive2';
        if (at === 0 && s === 0) m.impact(t);
        if (s % 4 === 0) m.kick(t, 1, 130, 40, 0.4);
        // Offbeat bass on every "and".
        if (s % 4 === 2) m.rumble(root + 12, t, 0.22);
        if (s % 4 === 2) m.sub(root, t, 2 * S);
        if (s === 4 || s === 12) m.clap(t, 0.3);
        m.hat(t, s % 4 === 2 ? 0.06 : 0.025, s % 8 === 6);
        seq(late ? 700 + 30 * at : 420, 0.07);
        if ((s === 3 || s === 11) && bar % 2 === 1) m.stab(CONVOY_CHORDS[bar % 4]!, t);
        if (late && bar % 4 === 3 && s >= 12) m.tom(t, 160 - (s - 12) * 20, 0.45);
        if (!late && bar % 8 === 7 && s === 14) m.drag(t, 0.35);
        break;
      }
      case 'halt': {
        if (s === 0 && at === 0) {
          m.bassOff(t);
          m.drone(root + 24, t, 64 * S, 0.08);
          m.riser(t, 64 * S);
        }
        if (MORSE[s]) m.blip(t, 1320, MORSE[s]! * S * 0.8, 0.035);
        if (s % 4 === 2) m.hat(t, 0.04, true);
        if (at === length - 1 && s >= 8 && s % 2 === 0) m.snare(t, 0.2 + (s - 8) * 0.04, 300);
        break;
      }
    }
  },
};

// ---- Guitar tracks ---------------------------------------------------------
// Parts are written bar by bar as lists of hits: [step, length in sixteenths,
// MIDI root, muted?] for rhythm guitar, [step, length, MIDI note, bend] for lead.

type Hit = readonly [number, number, number, number?];

/** Play the hits of `part` that start on sixteenth `s`. */
function strum(m: Music, part: readonly Hit[], s: number, t: number, level = 1, shape: readonly number[] = POWER): void {
  for (const [at, len, root, mute] of part) if (at === s) m.gtr(root, t, len, !!mute, level, shape);
}
function solo(m: Music, part: readonly Hit[], s: number, t: number, level = 1): void {
  for (const [at, len, note, bend] of part) if (at === s) m.lead(note, t, len, bend ?? 0, level);
}
/** A tom fill down the last two beats of a bar, ending on a snare. */
function fill(m: Music, s: number, t: number): void {
  if (s === 8 || s === 9) m.tom(t, 200, 0.5);
  if (s === 10 || s === 11) m.tom(t, 150, 0.5);
  if (s === 12 || s === 13) m.tom(t, 110, 0.55);
  if (s === 14) m.snare(t, 0.5, 200);
  if (s === 15) m.snare(t, 0.6, 200);
}

// ---- 5. REDLINE: 128 BPM, A, hard rock -------------------------------------
//   intro  4  the riff alone, crunchy, the drums counting in at the end
//   riff   4  whole band on the riff: straight-eighth hats, kick and backbeat
//   verse  8  chord stabs with space around them, bass walking the roots
//   chorus 8  big ringing chords, crashes, open hats
//   riff   4
//   solo   8  the riff under a lead guitar: bends, vibrato, a fast run
//   chorus 8
// Loops back to the first riff.

const RED_SONG: Section<'intro' | 'riff' | 'verse' | 'chorus' | 'solo'>[] = [
  { name: 'intro', bars: 4 },
  { name: 'riff', bars: 4 },
  { name: 'verse', bars: 8 },
  { name: 'chorus', bars: 8 },
  { name: 'riff', bars: 4 },
  { name: 'solo', bars: 8 },
  { name: 'chorus', bars: 8 },
];
const A = 45, C = 48, D = 50, E = 52, G = 43, LE = 40;
/** The main riff: four bars, the last a turnaround onto low E. */
const RED_RIFF: Hit[][] = [
  [[0, 4, A], [6, 2, C], [8, 2, D], [11, 3, A], [14, 2, G]],
  [[0, 2, A], [2, 1, A, 1], [3, 1, A, 1], [4, 4, D], [8, 6, E], [14, 1, D], [15, 1, C]],
  [[0, 4, A], [6, 2, C], [8, 2, D], [11, 3, A], [14, 2, G]],
  [[0, 4, A], [6, 2, C], [8, 8, LE]],
];
/** Verse roots, one per bar. */
const RED_VERSE = [A, A, D, A, G, D, E, E];
/** Chorus: two chords a bar. */
const RED_CHORUS: [number, number][] = [[D, A], [G, D], [D, A], [E, E], [D, A], [G, D], [C, G], [E, E]];
/** Ringing open chords: root, fifth, octave and the fifth above. */
const RING = [0, 7, 12, 19] as const;
const RED_SOLO: Hit[][] = [
  [[0, 6, 76, 2], [6, 2, 74], [8, 2, 72], [10, 2, 69], [12, 4, 72, 1]],
  [[0, 2, 74], [2, 2, 76], [4, 8, 79, 2], [12, 2, 76], [14, 2, 74]],
  [[0, 4, 81, 2], [4, 2, 79], [6, 2, 76], [8, 2, 79], [10, 2, 76], [12, 2, 75], [14, 2, 74]],
  [[0, 8, 69], [8, 4, 72, 1], [12, 4, 76, 2]],
  [69, 72, 74, 76, 74, 72, 69, 72, 74, 76, 79, 76, 79, 81, 79, 76].map((n, i) => [i, 1, n] as Hit),
  [[0, 8, 81, 2], [8, 8, 81]],
  [[0, 2, 79], [2, 2, 76], [4, 2, 74], [6, 2, 72], [8, 2, 74], [10, 2, 72], [12, 4, 69]],
  [[0, 12, 69, 1]],
];

/** Root of whatever the rhythm part is playing at sixteenth `s` (for the bass to follow). */
function rootAt(part: readonly Hit[], s: number): number | null {
  let r: number | null = null;
  for (const [at, , root] of part) if (at <= s) r = root;
  return r;
}

const redline: Track = {
  name: 'Redline',
  bpm: 128,
  bars: total(RED_SONG),
  loopTo: 4,
  play(m, step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const { name, at, length } = locate(RED_SONG, bar);
    const riff = RED_RIFF[at % 4]!;
    const backbeat = (open: boolean) => {
      if (s === 0 || s === 8 || (s === 10 && bar % 2 === 1)) m.rockKick(t, 1);
      if (s === 4 || s === 12) m.snare(t, 0.55, 150);
      if (s % 2 === 0) m.hat(t, s % 4 === 0 ? 0.05 : 0.035, open && s % 4 === 2);
    };
    const riffBass = () => {
      const r = rootAt(riff, s);
      if (r !== null && s % 2 === 0) m.bassGtr(r - 12, t, 2, 0.9);
    };
    switch (name) {
      case 'intro': {
        strum(m, riff, s, t, 0.9);
        if (at === length - 1 && s % 4 === 0) m.hat(t, 0.06, false);
        if (at === length - 1 && s >= 12) m.snare(t, 0.3 + (s - 12) * 0.08, 150);
        break;
      }
      case 'riff': {
        if (at === 0 && s === 0) m.crash(t, 0.12);
        strum(m, riff, s, t);
        riffBass();
        backbeat(false);
        break;
      }
      case 'verse': {
        const r = RED_VERSE[at]!;
        if (at === 0 && s === 0) m.crash(t, 0.1);
        strum(m, [[0, 3, r], [6, 2, r], [12, 1, r, 1], [13, 1, r, 1]], s, t);
        if (s % 2 === 0) m.bassGtr(r - 12, t, 2, 0.85);
        if (at === length - 1) fill(m, s, t);
        else backbeat(false);
        break;
      }
      case 'chorus': {
        const [r1, r2] = RED_CHORUS[at]!;
        if (s === 0 && at % 4 === 0) m.crash(t, 0.14);
        strum(m, r1 === r2 ? [[0, 16, r1]] : [[0, 7, r1], [8, 8, r2]], s, t, 1, RING);
        if (s % 2 === 0) m.bassGtr((s < 8 ? r1 : r2) - 12, t, 2, 0.9);
        if (at === length - 1 && s >= 8) fill(m, s, t);
        else backbeat(true);
        break;
      }
      case 'solo': {
        if (at === 0 && s === 0) m.crash(t, 0.12);
        strum(m, riff, s, t, 0.85);
        riffBass();
        solo(m, RED_SOLO[at]!, s, t);
        if (s % 4 === 0) m.ride(t, 0.05);
        if (s === 0 || s === 8 || (s === 10 && bar % 2 === 1)) m.rockKick(t, 1);
        if (s === 4 || s === 12) m.snare(t, 0.55, 150);
        break;
      }
    }
  },
};

// ---- 6. STREETLIGHT: 100 BPM, D minor, heavy alt-rock ----------------------
// Low D tuning. Clean, echoing verses over a laid-back groove; the chorus
// drops in with big chords and a singing lead line where a vocal would be.
//   intro   4  clean guitar alone
//   verse   8  clean guitar, bass and a loose, swung groove
//   pre     4  palm-muted chugs building, snare doubling up
//   chorus  8  heavy chords, chug fills, lead melody
//   verse2  8  as verse, with muted chugs underneath
//   pre     4
//   chorus  8
//   break   4  half-time breakdown on the low string
//   chorus  8
// Loops back to the first verse.

const SL_SONG: Section<'intro' | 'verse' | 'pre' | 'chorus' | 'verse2' | 'break'>[] = [
  { name: 'intro', bars: 4 },
  { name: 'verse', bars: 8 },
  { name: 'pre', bars: 4 },
  { name: 'chorus', bars: 8 },
  { name: 'verse2', bars: 8 },
  { name: 'pre', bars: 4 },
  { name: 'chorus', bars: 8 },
  { name: 'break', bars: 4 },
  { name: 'chorus', bars: 8 },
];
const LOW_D = 38;
/** Dm, B♭, Gm, A: chord roots for the heavy guitar, and voicings for the clean one. */
const SL_ROOTS = [38, 46, 43, 45];
const SL_CLEAN = [
  [50, 57, 62, 65, 69],
  [46, 53, 58, 62, 65],
  [43, 50, 55, 58, 62],
  [45, 52, 57, 61, 64],
];
/** Which voicing note the clean guitar picks on each sixteenth (-1: none). */
const SL_PICK = [0, -1, 2, -1, 3, -1, 2, 4, -1, 3, -1, 2, 1, -1, 2, -1];
const SL_MELODY: Hit[][] = [
  [[0, 4, 69], [4, 4, 72], [8, 6, 74], [14, 2, 72]],
  [[0, 4, 70], [4, 4, 69], [8, 8, 65, 2]],
  [[0, 4, 67], [4, 4, 70], [8, 4, 74], [12, 4, 72]],
  [[0, 8, 73, 1], [8, 8, 76, 2]],
];
const SL_BREAK: Hit[] = [
  [0, 3, LOW_D], [3, 1, LOW_D, 1], [6, 1, LOW_D, 1], [7, 1, LOW_D, 1], [8, 2, 44], [10, 1, LOW_D, 1], [11, 1, LOW_D, 1], [12, 4, 43],
];

const streetlight: Track = {
  name: 'Streetlight',
  bpm: 100,
  bars: total(SL_SONG),
  loopTo: 4,
  play(m, step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const { name, at, length } = locate(SL_SONG, bar);
    const chord = at % 4;
    const root = SL_ROOTS[chord]!;
    const S = m.stepSec;
    // Laid back: the off-sixteenths land a little late.
    const tt = s % 2 === 1 ? t + S * 0.12 : t;
    const pickClean = (level: number) => {
      const i = SL_PICK[s]!;
      if (i >= 0) m.clean(SL_CLEAN[chord]![i]!, tt, 3, level);
    };
    const groove = () => {
      if (s === 0 || s === 7 || s === 10) m.rockKick(tt, 1);
      if (s === 4 || s === 12) m.snare(t, 0.5, 120);
      if (s % 2 === 0) m.hat(t, 0.04, false);
      if (s === 15) m.hat(tt, 0.02, false);
    };
    switch (name) {
      case 'intro': {
        pickClean(0.9);
        if (at >= 2 && s % 4 === 0) m.hat(t, 0.025, false);
        if (at === length - 1 && s >= 12) m.snare(t, 0.25 + (s - 12) * 0.07, 120);
        break;
      }
      case 'verse':
      case 'verse2': {
        pickClean(name === 'verse2' ? 0.75 : 0.9);
        if (s === 0 || s === 7 || s === 10) m.bassGtr(root - 12 + (root < 40 ? 12 : 0), tt, s === 0 ? 6 : 3, 0.9);
        if (name === 'verse2' && (s === 0 || s === 2 || s === 7 || s === 10)) m.gtr(root, tt, 1, true, 0.7);
        if (at === length - 1 && s >= 8) fill(m, s, t);
        else groove();
        break;
      }
      case 'pre': {
        // Muted eighths on the chord root, opening into a full chord on the last bar.
        if (at < length - 1) {
          if (s % 2 === 0) m.gtr(root, t, 2, true, 0.8 + 0.06 * at);
          if (s % 2 === 0) m.bassGtr(root - 12 + (root < 40 ? 12 : 0), t, 2, 0.8);
          if (s === 0 || s === 8) m.rockKick(t, 1);
          if (s === 4 || s === 12) m.snare(t, 0.45, 120);
          if (s % 2 === 0) m.hat(t, 0.04, false);
          if (at === length - 2 && s % 2 === 0) m.snare(t, 0.2 + s * 0.02, 120);
        } else {
          if (s === 0) m.gtr(root, t, 12, false);
          if (s === 0) m.bassGtr(root - 12 + (root < 40 ? 12 : 0), t, 12, 0.9);
          if (s === 0) m.crash(t, 0.1);
          if (s >= 12) m.snare(t, 0.45 + (s - 12) * 0.05, 120);
        }
        break;
      }
      case 'chorus': {
        if (s === 0 && at % 4 === 0) m.crash(t, 0.15);
        strum(m, [[0, 10, root], [10, 1, LOW_D, 1], [11, 1, LOW_D, 1], [12, 4, root]], s, t);
        solo(m, SL_MELODY[chord]!, s, t, 0.9);
        if (s === 0 || s === 6 || s === 10 || s === 12) m.bassGtr(s === 10 ? LOW_D : root - 12 + (root < 40 ? 12 : 0), t, s === 0 ? 6 : 2, 0.95);
        if (s === 0 || s === 3 || s === 8 || s === 10) m.rockKick(t, 1);
        if (s === 4 || s === 12) m.snare(t, 0.6, 120);
        if (s % 2 === 0) m.hat(t, 0.045, s % 4 === 2);
        break;
      }
      case 'break': {
        if (s === 0 && at === 0) m.crash(t, 0.15);
        strum(m, SL_BREAK, s, t, 1.05);
        for (const [h] of SL_BREAK) if (h === s) m.rockKick(t, 0.9);
        if (s === 0 || s === 8 || s === 12) m.bassGtr(s === 8 ? 32 : s === 12 ? 31 : LOW_D, t, s === 0 ? 3 : 4, 1);
        if (s === 8) m.snare(t, 0.65, 100);
        if (s % 4 === 0) m.ride(t, 0.05);
        if (at === length - 1 && s >= 12) m.snare(t, 0.5, 100);
        break;
      }
    }
  },
};

export const TRACKS: Track[] = [shifter, blackOps, nightPatrol, convoy, redline, streetlight];
