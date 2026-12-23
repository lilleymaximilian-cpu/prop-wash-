import { connectedPads, padText } from '../input/padStyle';
import type { SoloResults } from '../modes/warehouseSolo';

/**
 * Warehouse solo results: waves cleared, kills, accuracy, headshots and time,
 * over a dark veil. Any key, click or controller button closes it (after a
 * moment, so a held trigger doesn't skip it).
 */
export function showWarehouseResults(r: SoloResults, done: () => void): void {
  const el = document.createElement('div');
  el.className = 'wh-results';
  const shots = Math.max(r.shots, r.hits);
  const acc = shots ? Math.round((100 * r.hits) / shots) : 0;
  const mins = Math.floor(r.seconds / 60);
  const secs = String(Math.floor(r.seconds % 60)).padStart(2, '0');
  const row = (k: string, v: string) => `<div class="wh-row"><span>${k}</span><b>${v}</b></div>`;
  el.innerHTML = `
    <div class="wh-card">
      <div class="wh-tag">WAREHOUSE · ${r.difficulty.toUpperCase()}</div>
      <h1 class="${r.won ? 'won' : 'lost'}">${r.won ? 'WAREHOUSE CLEARED' : 'MISSION FAILED'}</h1>
      ${row('Waves cleared', `${r.waves} / 5`)}
      ${row('Kills', String(r.kills))}
      ${row('Accuracy', `${acc}%  <small>(${r.hits} of ${shots})</small>`)}
      ${row('Headshots', String(r.headshots))}
      ${row('Time', `${mins}:${secs}`)}
      <div class="wh-go">PRESS ANY BUTTON TO CONTINUE</div>
    </div>`;
  document.body.appendChild(el);
  const opened = performance.now();
  let closed = false;
  const close = () => {
    if (closed || performance.now() - opened < 1200) return;
    closed = true;
    removeEventListener('keydown', close);
    removeEventListener('pointerdown', close);
    el.remove();
    done();
  };
  addEventListener('keydown', close);
  addEventListener('pointerdown', close);
  const poll = () => {
    if (closed) return;
    for (const pad of connectedPads()) if (pad.buttons.some((b) => b.pressed)) close();
    requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
}

/** Rifle 1v1 final result, with a rematch or leave choice (A / Enter: rematch, B / Esc: leave). */
export function showDuelResult(text: string, won: boolean, rematch: () => void, leave: () => void): () => void {
  const el = document.createElement('div');
  el.className = 'wh-results';
  el.innerHTML = `
    <div class="wh-card">
      <div class="wh-tag">RIFLE 1V1 · WAREHOUSE</div>
      <h1 class="${won ? 'won' : 'lost'}">${won ? 'VICTORY' : 'DEFEAT'}</h1>
      <div class="wh-row"><span>Result</span><b>${text}</b></div>
      <div class="wh-go">${padText('A / ENTER: REMATCH  ·  B / ESC: LEAVE')}</div>
    </div>`;
  document.body.appendChild(el);
  const opened = performance.now();
  let closed = false;
  let asked = false;
  const close = () => {
    if (closed) return;
    closed = true;
    removeEventListener('keydown', key);
    el.remove();
  };
  const pick = (yes: boolean) => {
    if (closed || performance.now() - opened < 1200) return;
    if (yes) {
      if (asked) return;
      asked = true;
      el.querySelector('.wh-go')!.textContent = padText('REMATCH ASKED  ·  WAITING FOR YOUR OPPONENT  ·  B / ESC: LEAVE');
      rematch();
      return;
    }
    close();
    leave();
  };
  const key = (e: KeyboardEvent) => {
    if (e.code === 'Enter' || e.code === 'Space') pick(true);
    else if (e.code === 'Escape' || e.code === 'Backspace') pick(false);
  };
  addEventListener('keydown', key);
  const poll = () => {
    if (closed) return;
    for (const pad of connectedPads()) {
      if (pad.buttons[0]?.pressed) pick(true);
      if (pad.buttons[1]?.pressed) pick(false);
    }
    requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
  return close;
}
