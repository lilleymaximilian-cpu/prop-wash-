/**
 * Radio callouts ("BOMB ARMED", "DOUBLE KILL") spoken by the browser's
 * built-in speech synthesiser: a low, steady male British voice if the
 * system has one, and an American one for the command net ("Copy that,
 * target destroyed"). Silent where speech synthesis isn't available.
 */

/** Preferred voices, best first (macOS, then Chrome's own). */
const PREFERRED_UK = ['Daniel', 'Google UK English Male', 'Alex', 'Fred', 'Aaron', 'Arthur'];
const PREFERRED_US = ['Alex', 'Aaron', 'Tom', 'Evan', 'Nathan', 'Fred', 'Microsoft David', 'Microsoft Guy'];

export type Accent = 'uk' | 'us';

export class Voice {
  private readonly voices: Record<Accent, SpeechSynthesisVoice | null> = { uk: null, us: null };
  private volume = 1;

  constructor() {
    if (!('speechSynthesis' in window)) return;
    const choose = () => {
      const all = speechSynthesis.getVoices();
      this.voices.uk = pickVoice(all, PREFERRED_UK, 'en-GB');
      this.voices.us = pickVoice(all, PREFERRED_US, 'en-US');
    };
    choose();
    speechSynthesis.addEventListener('voiceschanged', choose);
  }

  setVolume(v: number): void {
    this.volume = v;
  }

  /**
   * Say `text` in the British (default) or American voice, cutting off
   * anything still being said, or after it if `queue`.
   */
  say(text: string, accent: Accent = 'uk', queue = false): void {
    if (!('speechSynthesis' in window) || this.volume <= 0) return;
    if (!queue) speechSynthesis.cancel();
    const voice = this.voices[accent];
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? (accent === 'us' ? 'en-US' : 'en-GB');
    // The American net: clipped and a touch faster; the British callouts: low and steady.
    u.pitch = accent === 'us' ? 0.7 : 0.6;
    u.rate = accent === 'us' ? 1.05 : 0.95;
    u.volume = this.volume;
    speechSynthesis.speak(u);
  }
}

function pickVoice(all: SpeechSynthesisVoice[], preferred: string[], lang: string): SpeechSynthesisVoice | null {
  for (const name of preferred) {
    const v = all.find((x) => x.name.startsWith(name) && x.lang.startsWith(lang));
    if (v) return v;
  }
  for (const name of preferred) {
    const v = all.find((x) => x.name.startsWith(name));
    if (v) return v;
  }
  return all.find((x) => x.lang.startsWith(lang)) ?? all.find((x) => x.lang.startsWith('en')) ?? null;
}
