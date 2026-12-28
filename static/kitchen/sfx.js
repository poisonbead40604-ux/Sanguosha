// Crisp Overcooked! 2-style Web Audio Kitchen Sound Effects

class KitchenSFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  tone(freq, dur = 0.08, type = 'sine', gain = 0.14, slideTo = null, delay = 0) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  pickup()    { this.tone(440, 0.06, 'triangle', 0.12, 680); }
  place()     { this.tone(310, 0.06, 'triangle', 0.12, 200); }
  throwItem() { this.tone(320, 0.10, 'sine', 0.12, 740); }
  catchItem() { this.tone(540, 0.07, 'triangle', 0.13, 880); }
  bounce(str = 0.6) {
    const s = Math.max(0.25, Math.min(1.0, str));
    this.tone(190 + s * 130, 0.048, 'triangle', 0.05 + s * 0.08, 110);
  }
  dash()      { this.tone(260, 0.08, 'triangle', 0.10, 520); }
  plop()      { this.tone(360, 0.09, 'sine', 0.14, 620); }
  pour()      { this.tone(460, 0.12, 'sine', 0.12, 340); }
  sizzle()    { this.tone(1200, 0.08, 'sawtooth', 0.04, 620); }
  chopTick()  { this.tone(520, 0.035, 'square', 0.06, 220); }
  chopDone()  { this.tone(587, 0.08, 'triangle', 0.13); this.tone(880, 0.11, 'triangle', 0.13, null, 0.06); }
  washDone()  { this.tone(660, 0.07, 'sine', 0.13); this.tone(990, 0.11, 'sine', 0.13, null, 0.06); }
  cookDone()  { this.tone(880, 0.10, 'triangle', 0.14); this.tone(1174, 0.14, 'triangle', 0.14, null, 0.09); }
  trash()     { this.tone(200, 0.10, 'sawtooth', 0.09, 100); }
  fireStart() { this.tone(540, 0.14, 'sawtooth', 0.14, 240); this.tone(760, 0.16, 'sawtooth', 0.12, 300, 0.12); }
  fireOut()   { this.tone(420, 0.10, 'sine', 0.12, 680); }
  burnBeep()  { this.tone(980, 0.06, 'square', 0.07); }
  hint()      { this.tone(280, 0.055, 'triangle', 0.09, 210); }
  tickWarn()  { this.tone(740, 0.05, 'triangle', 0.09); }

  serveOk(mult = 1) {
    const base = 523.25 * (1 + (mult - 1) * 0.08);
    [1, 1.25, 1.5, 2].forEach((m, i) => this.tone(base * m, 0.18, 'triangle', 0.15, null, i * 0.055));
  }

  serveBad() {
    this.tone(210, 0.16, 'sawtooth', 0.13, 130);
    this.tone(160, 0.22, 'sawtooth', 0.13, 95, 0.12);
  }

  newOrder() {
    this.tone(660, 0.07, 'sine', 0.09, 780);
  }

  shiftEnd(stars) {
    const notes = stars >= 2 ? [523, 659, 784, 1046, 1318] : [440, 523, 659];
    notes.forEach((f, i) => this.tone(f, 0.26, 'triangle', 0.15, null, i * 0.09));
  }
}

export const sfx = new KitchenSFX();
