/**
 * Radio callouts ("BOMB ARMED", "DOUBLE KILL") spoken by the browser's
 * built-in speech synthesiser: a low, steady male English voice if the
 * system has one. Silent where speech synthesis isn't available.
 */

/** Preferred voices, best first (macOS, then Chrome's own). */
const PREFERRED = ['Daniel', 'Google UK English Male', 'Alex', 'Fred', 'Aaron', 'Arthur'];

export class Voice {
  private voice: SpeechSynthesisVoice | null = null;
  private volume = 1;

  constructor() {
    if (!('speechSynthesis' in window)) return;
    const choose = () => (this.voice = pickVoice(speechSynthesis.getVoices()));
    choose();
    speechSynthesis.addEventListener('voiceschanged', choose);
  }

  setVolume(v: number): void {
    this.volume = v;
  }

  /** Say `text` now, cutting off anything still being said. */
  say(text: string): void {
    if (!('speechSynthesis' in window) || this.volume <= 0) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (this.voice) u.voice = this.voice;
    u.lang = this.voice?.lang ?? 'en-GB';
    u.pitch = 0.6;
    u.rate = 0.95;
    u.volume = this.volume;
    speechSynthesis.speak(u);
  }
}

function pickVoice(all: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  for (const name of PREFERRED) {
    const v = all.find((x) => x.name.startsWith(name));
    if (v) return v;
  }
  return all.find((x) => x.lang.startsWith('en-GB')) ?? all.find((x) => x.lang.startsWith('en')) ?? null;
}
