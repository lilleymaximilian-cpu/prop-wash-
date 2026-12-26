import './card.css';
import { RACE } from './config';

/** What you see while the race is built: the start line itself, with a heartbeat drawn across it as it loads. */
export class LoadingCard {
  private readonly el = document.createElement('div');
  constructor() {
    this.el.className = 'race-card';
    const beat = Array.from({ length: 5 }, (_, i) => `L${i * 200 + 60} 50 L${i * 200 + 75} 42 L${i * 200 + 88} 56 L${i * 200 + 100} 4 L${i * 200 + 112} 94 L${i * 200 + 124} 40 L${i * 200 + 138} 50`).join(' ');
    this.el.innerHTML = `<img src="${import.meta.env.BASE_URL}menu/brief/race.jpg" alt=""><div><b>RACE FOR <i>SLIPS</i></b><p>${RACE.laps} LAPS. DON’T LIFT.</p><svg viewBox="0 0 1000 100" preserveAspectRatio="none"><path d="M0 50 ${beat} L1000 50"/><path class="on" pathLength="1" d="M0 50 ${beat} L1000 50"/></svg></div>`;
    document.body.append(this.el);
  }
  tell(k: number): void {
    this.el.style.setProperty('--k', String(k));
  }
  gone(): void {
    this.el.classList.add('bye');
    setTimeout(() => this.el.remove(), 450);
  }
}
