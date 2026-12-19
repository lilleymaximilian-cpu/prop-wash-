import type { SoloResults } from '../modes/warehouseSolo';

/**
 * Warehouse solo results: waves cleared, kills, accuracy, headshots and time,
 * over a dark veil. Any key, click or controller button closes it (after a
 * moment, so a held trigger doesn't skip it).
 */
export function showWarehouseResults(r: SoloResults, done: () => void): void {
  const el = document.createElement('div');
  el.className = 'wh-results';
  const acc = r.shots ? Math.round((r.hits / r.shots) * 100) : 0;
  const mins = Math.floor(r.seconds / 60);
  const secs = String(Math.floor(r.seconds % 60)).padStart(2, '0');
  const row = (k: string, v: string) => `<div class="wh-row"><span>${k}</span><b>${v}</b></div>`;
  el.innerHTML = `
    <div class="wh-card">
      <div class="wh-tag">WAREHOUSE · ${r.difficulty.toUpperCase()}</div>
      <h1 class="${r.won ? 'won' : 'lost'}">${r.won ? 'WAREHOUSE CLEARED' : 'MISSION FAILED'}</h1>
      ${row('Waves cleared', `${r.waves} / 5`)}
      ${row('Kills', String(r.kills))}
      ${row('Accuracy', `${acc}%  <small>(${r.hits} of ${r.shots})</small>`)}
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
    for (const pad of navigator.getGamepads?.() ?? []) if (pad?.buttons.some((b) => b.pressed)) close();
    requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
}
