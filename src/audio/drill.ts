/*
 * A magnetic-base drill cutting into a vault door, as you'd hear it across a
 * room: a low, breathy motor that slows as it's leaned on, chips breaking off
 * the steel in little runs, and now and then the bit backing out to clear.
 * All of it's shaped noise, so there's no note to buzz or whine at you.
 */

/** `secs` of it, seamless end to end, the same for the same `seed`. */
export function drillSound(rate: number, secs: number, seed: number): Float32Array<ArrayBuffer> {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  const n = Math.floor(rate * secs);
  const fade = Math.floor(rate * 0.4);
  const out = new Float32Array(n + fade);
  // How hard it's being leaned on: a few seconds in the steel, then eased off for a moment.
  const load = new Float32Array(out.length);
  let at = 0;
  let from = 0.7;
  while (at < out.length) {
    const back = rnd() < 0.3;
    const to = back ? 0.12 + 0.1 * rnd() : 0.55 + 0.45 * rnd();
    const len = Math.floor(rate * (back ? 0.5 + 0.5 * rnd() : 0.9 + 1.8 * rnd()));
    for (let i = 0; i < len && at < out.length; i++, at++) {
      const k = Math.min(1, i / (rate * 0.35));
      load[at] = from + (to - from) * k * k * (3 - 2 * k);
    }
    from = to;
  }
  // Two-pole band-passes: the motor's body, the gearbox's breath, and steel being scraped.
  const band = (f: number, q: number) => {
    const w = (2 * Math.PI * f) / rate;
    const a = Math.sin(w) / (2 * q);
    const c = Math.cos(w);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return (x: number) => {
      const y = (a * (x - x2) + 2 * c * y1 - (1 - a) * y2) / (1 + a);
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      return y;
    };
  };
  const body = band(92, 2.2);
  const box = band(310, 1.1);
  const breath = band(900, 0.7);
  const steel = band(2100, 1.2);
  let turn = 0;
  let uneven = 0;
  for (let i = 0; i < out.length; i++) {
    const l = load[i]!;
    const w = rnd() * 2 - 1;
    // Round about five times a second, never quite evenly.
    uneven += (rnd() - 0.5) * 0.004 - uneven * 0.0004;
    turn += ((6.2 - 2.1 * l) * (1 + uneven)) / rate;
    const beat = 0.5 + 0.5 * Math.sin(turn * 2 * Math.PI);
    out[i] = body(w) * (2.6 - 0.5 * l) + box(w) * (0.9 + 0.3 * beat * l) + breath(w) * (0.34 - 0.12 * l) + steel(w) * 0.42 * l * (0.35 + 0.65 * beat * beat);
  }
  // Chips: tiny ticks in bunches while it's cutting, each its own size and pitch.
  for (let i = Math.floor(rate * 0.05); i < out.length; i += Math.floor(rate * (0.012 + 0.11 * rnd() ** 2))) {
    const l = load[i]!;
    if (rnd() > l * 0.8) continue;
    const f = band(900 + 2300 * rnd(), 3 + 4 * rnd());
    const a = (0.25 + 0.75 * rnd() ** 2) * l;
    const len = Math.min(out.length - i, Math.floor(rate * (0.006 + 0.02 * rnd())));
    for (let k = 0; k < len; k++) out[i + k] = out[i + k]! + f((rnd() * 2 - 1) * Math.exp((-5 * k) / len)) * a * 1.5;
  }
  // The end runs into the beginning.
  const loop = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const k = i < fade ? i / fade : 1;
    loop[i] = out[i]! * Math.sqrt(k) + (i < fade ? out[n + i]! * Math.sqrt(1 - k) : 0);
    peak = Math.max(peak, Math.abs(loop[i]!));
  }
  for (let i = 0; i < n; i++) loop[i] = (loop[i]! / peak) * 0.9;
  return loop;
}
