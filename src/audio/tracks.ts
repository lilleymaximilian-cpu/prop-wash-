import type { Music } from './music';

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
  /** A recorded track: the audio file it plays (looped), instead of notes. */
  file?: string;
  /** A recording played through once (not looped); when it ends the playlist moves on, or the music stops. */
  once?: boolean;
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

// ---- 5. OVERCLOCK: 145 BPM, A minor, hard techno ---------------------------
//   intro  8  ticking hats and zaps, the acid line fading in, the kick from bar 5
//   drive 16  distorted kick, rumble after every beat, offbeat hats, claps,
//             a sixteenth acid line whose filter slowly opens and closes
//   break  8  kick out: drone, chords, zaps; a riser and snare roll at the end
//   drive2 16 as drive, harder: chord stabs, metal hits, tom fills
// Loops back to the first drive.

const OC_SONG: Section<'intro' | 'drive' | 'break' | 'drive2'>[] = [
  { name: 'intro', bars: 8 },
  { name: 'drive', bars: 16 },
  { name: 'break', bars: 8 },
  { name: 'drive2', bars: 16 },
];
/** Root per four-bar phrase: A, A, F, G. */
const OC_ROOTS = [33, 33, 29, 31];
const OC_CHORDS = [
  [57, 60, 64],
  [57, 60, 64],
  [53, 57, 60],
  [55, 59, 62],
];
/** The acid line: semitones above the root, and which sixteenths are accented. */
const OC_SEQ = [0, 0, 12, 0, 3, 0, 15, 0, 0, 7, 0, 12, 10, 0, 3, 5];
const OC_ACCENT = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0];

const overclock: Track = {
  name: 'Overclock',
  bpm: 145,
  bars: total(OC_SONG),
  loopTo: 8,
  play(m, step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const { name, at, length } = locate(OC_SONG, bar);
    const phrase = Math.floor(bar / 4) % 4;
    const root = OC_ROOTS[phrase]!;
    const S = m.stepSec;
    // The filter breathes over 16 bars.
    const sweep = 0.5 - 0.5 * Math.cos(((step % 256) / 256) * Math.PI * 2);
    const acid = (cutoff: number, level: number) => m.acid(root + 12 + OC_SEQ[s]!, t, 1, cutoff, OC_ACCENT[s]!, level);
    switch (name) {
      case 'intro': {
        m.hat(t, s % 4 === 2 ? 0.05 : 0.018, false);
        if (s === 14 && at % 2 === 1) m.zap(t, 2400, 300, 0.18, 0.05);
        if (at >= 2) acid(250 + at * 90, 0.03 + at * 0.006);
        if (at >= 4 && s % 4 === 0) m.hardKick(t, 0.8);
        if (at === length - 1 && s >= 8 && s % 2 === 0) m.snare(t, 0.15 + (s - 8) * 0.04, 300);
        break;
      }
      case 'drive':
      case 'drive2': {
        const hard = name === 'drive2';
        if (at === 0 && s === 0) m.impact(t);
        if (s % 4 === 0) m.hardKick(t, 1);
        if (s % 4 === 2) m.rumble(root + 12, t, 0.2);
        if (s % 4 === 3) m.rumble(root + 12, t, 0.12);
        if (s === 4 || s === 12) m.clap(t, 0.32);
        m.hat(t, s % 4 === 2 ? 0.07 : 0.03, s % 4 === 2);
        acid(380 + 1500 * sweep + (hard ? 400 : 0), 0.065);
        if (s === 14 && bar % 2 === 1) m.metal(t, hard ? 0.09 : 0.06);
        if (hard && (s === 3 || s === 10) && bar % 2 === 0) m.stab(OC_CHORDS[phrase]!, t);
        if (hard && bar % 8 === 7 && s >= 12) m.tom(t, 170 - (s - 12) * 25, 0.45);
        if (!hard && bar % 4 === 3 && s === 15) m.zap(t, 3000, 200, 0.2, 0.05);
        break;
      }
      case 'break': {
        if (s === 0 && at === 0) {
          m.bassOff(t);
          m.drone(root + 24, t, 128 * S, 0.07);
        }
        if (s === 0 && at % 2 === 0) m.pad(OC_CHORDS[phrase]!, t, 32 * S, 0.035);
        if (s % 8 === 6) m.zap(t, 1800 + at * 200, 400, 0.15, 0.035);
        m.hat(t, s % 4 === 2 ? 0.035 : 0.012, false);
        if (at >= 4) acid(300 + (at - 4) * 300, 0.04);
        if (at === 4 && s === 0) m.riser(t, 64 * S);
        if (at === length - 1) {
          if (s % 2 === 0) m.snare(t, 0.15 + s * 0.025, 300);
          if (s >= 12) m.snare(t, 0.45, 300);
        }
        break;
      }
    }
  },
};

// ---- Recordings: the player's own songs, played from audio files and looped ----

// ---- THE VAULT: 122 BPM, D minor. Only for the bank heist ------------------
// No fixed arrangement: each bar plays as hot as the job is (Music.danger).
//   0  nobody knows: a low drone, a muted pulse, a clock ticking
//   1  somebody's looking (or you're away clean): a heartbeat and a quicker pulse
//   2  the alarm's gone: kick, rolling bass, a snare that crowds in as the next push gets close
//   3  they're in the building: everything, with war drums on the turnarounds
//   4  on the run: straight-ahead drive with the bass going flat out

/** D, D, B♭, A (low roots), and the chords over them. */
const VAULT_ROOTS = [26, 26, 22, 21];
const VAULT_CHORDS = [[50, 53, 57], [50, 53, 57], [46, 50, 53], [45, 49, 52]];
/** The pulse: which sixteenths, and how far above the root (the last leans on the flat second). */
const VAULT_PULSE: readonly (readonly [number, number])[] = [[0, 0], [3, 0], [6, 0], [8, 0], [11, 0], [14, 1]];
/** What the last bar was at, so a step up can be heard. */
let vaultWas = 0;
let vaultLevel = 0;

export const heistScore: Track = {
  name: 'The Vault',
  bpm: 122,
  bars: 16,
  loopTo: 0,
  play(m, step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const S = m.stepSec;
    if (s === 0) {
      vaultWas = vaultLevel;
      vaultLevel = m.danger.level;
      if (vaultLevel >= 2 && vaultLevel > vaultWas) m.impact(t);
    }
    const L = vaultLevel;
    const { near } = m.danger;
    const root = VAULT_ROOTS[bar % 4]!;
    const chord = VAULT_CHORDS[bar % 4]!;
    const pulse = VAULT_PULSE.find(([at]) => at === s);

    if (L <= 1) {
      if (s === 0 && bar % 4 === 0) m.drone(50, t, 64 * S, 0.055);
      if (pulse) m.roll(root + 12 + pulse[1], t, L ? 420 : 260, L ? 0.16 : 0.11);
      if (s === 0 && bar % 2 === 0) m.tom(t, 62, 0.4);
      if (s % 8 === 4) m.noiseHit(t, 0.001, 0.02, 5200, 'bandpass', 0.05, true); // the clock
      if (s % 8 === 0) m.noiseHit(t, 0.001, 0.02, 3900, 'bandpass', 0.04, true);
      if (bar % 4 === 3 && (s === 6 || s === 9)) m.blip(t, s === 6 ? 587 : 622, S * 1.4, 0.022);
      if (!L) return;
      if (s === 0 || s === 3) m.kick(t, s ? 0.4 : 0.55, 95, 38, 0.3);
      if (s % 4 === 2) m.hat(t, 0.02, false);
      if (s === 0 && bar % 2 === 0) m.pad(chord, t, 32 * S, 0.03);
      return;
    }

    const all = L >= 3;
    if (s % 4 === 0) m.kick(t, all ? 0.85 : 0.7, 130, 40, 0.32);
    if (s % 4 !== 0) m.roll(root + 12 + (s === 14 ? 1 : 0), t, L === 4 ? 760 : all ? 620 : 380, L === 4 ? 0.21 : 0.17);
    if (s === 0 && bar % 2 === 0) m.sub(root + 12, t, 14 * S);
    if (s === 4 || s === 12) m.clap(t, all ? 0.3 : 0.2);
    if (s % 4 === 2) m.hat(t, all ? 0.055 : 0.035, all);
    else if (all) m.hat(t, 0.022, false);
    // Strings of a sort, sawing away on the off beats.
    if (L === 2 && s === 0 && bar % 4 === 0) m.pad([50, 53, 57], t, 32 * S, 0.035);
    if (near > 0) {
      // They're nearly here: the snare crowds in.
      const every = near > 0.75 ? 1 : near > 0.4 ? 2 : 4;
      if (s % every === 0) m.snare(t, 0.05 + 0.15 * near, 200 + 900 * near);
    }
    if (!all) return;
    if (L === 3) {
      if (s === 6 || s === 14) m.stab(chord, t);
      m.arp(chord, s, t, 900 + 90 * (bar % 8), 0.035);
      if (bar % 4 === 3 && s >= 8 && s % 2 === 0) m.tom(t, 150 - (s - 8) * 9, 0.42);
    } else {
      if (s === 3 || s === 6 || s === 10) m.stab(chord, t);
      if (bar % 2 === 1 && (s === 7 || s === 15)) m.acid(root + 36, t, 1, 700, 0.4, 0.05);
      if (bar % 8 === 7 && s === 0) m.riser(t, 16 * S);
    }
  },
};

/** A recorded track: `file` in public/music, looped; the step clock only paces the playlist. */
function recorded(name: string, file: string, once = false): Track {
  const url = `${import.meta.env.BASE_URL}music/${file}`;
  return {
    name,
    bpm: 120,
    bars: 1,
    loopTo: 0,
    file: url,
    once,
    play(m, step, t) {
      if (step === 0) m.playFile(url, t);
    },
  };
}

const specialForces = recorded('Special Forces', 'special-forces.mp3', true);
/** The campaign theme: strings, brass and marching drums, played once. */
const firstLight = recorded('First Light', 'first-light.mp3', true);
const studioSession = recorded('Studio Session', 'studio-session.mp3');

/** The game's theme, by its maker: the loading screen and the main menu. */
const mainTheme = recorded('Main Theme', 'main-theme.mp3');

export const TRACKS: Track[] = [shifter, blackOps, nightPatrol, convoy, overclock, studioSession, specialForces, firstLight, mainTheme];

/** What plays on the loading screen and in the main menu, round and round (see Music.home). */
export const OPENING = mainTheme;
