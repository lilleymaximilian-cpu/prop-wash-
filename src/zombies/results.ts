/** The end of a zombie run, as everyone sees it (sent by the host as 'zb-res'). */
export interface RunResults {
  won: boolean;
  reason: string;
  rounds: number;
  seconds: number;
  /** [player, kills, points] for each player. */
  players: [number, number, number][];
  saved: number;
  lost: number;
}

/**
 * The results screen at the end of a zombie run: won or lost, why, how long
 * it took, each player's kills and points, and the townspeople saved and lost.
 * A plain overlay over the game; it goes when the run ends.
 */
export class ResultsScreen {
  private readonly el: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.hidden = true;
    Object.assign(this.el.style, {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      pointerEvents: 'none',
      zIndex: '30',
      fontFamily: 'inherit',
    } as CSSStyleDeclaration);
    parent.appendChild(this.el);
  }

  show(r: RunResults, me: number): void {
    const mins = Math.floor(r.seconds / 60);
    const secs = String(Math.floor(r.seconds % 60)).padStart(2, '0');
    const colour = r.won ? '#9dff3a' : '#ff4d4d';
    const rows = r.players
      .map(
        ([p, k, pts]) =>
          `<tr style="${p === me ? 'color:#fff' : 'color:#bbb'}"><td style="padding:2px 18px 2px 0">P${p}${p === me ? ' (YOU)' : ''}</td><td style="padding:2px 18px;text-align:right">${k} KILLS</td><td style="padding:2px 0 2px 18px;text-align:right">${pts} PTS</td></tr>`,
      )
      .join('');
    this.el.innerHTML = `
      <div style="background:rgba(6,10,8,0.82);border:2px solid ${colour};padding:26px 40px;min-width:360px;text-align:center;color:#ddd;letter-spacing:0.06em;box-shadow:0 0 40px ${colour}55">
        <div style="font-size:34px;font-weight:bold;color:${colour};margin-bottom:6px">${r.won ? 'OUTBREAK ENDED' : 'THE TOWN HAS FALLEN'}</div>
        <div style="font-size:15px;margin-bottom:16px">${escape(r.reason)}</div>
        <div style="font-size:14px;margin-bottom:14px">ROUNDS ${r.rounds} · TIME ${mins}:${secs}</div>
        <table style="margin:0 auto 14px;font-size:15px;border-collapse:collapse">${rows}</table>
        <div style="font-size:14px"><span style="color:#9dff3a">${r.saved} TOWNSPEOPLE SAVED</span> · <span style="color:#ff6d6d">${r.lost} LOST</span></div>
      </div>`;
    this.el.hidden = false;
  }

  hide(): void {
    this.el.hidden = true;
  }
}

function escape(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
