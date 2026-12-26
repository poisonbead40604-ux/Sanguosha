// Crisp Web Audio synthesized sound effects for Duel Arena (zero external audio files needed!)

class DuelSFX {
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
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, dur = 0.08, type = 'sine', gainVal = 0.14, slideTo = null) {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  clack(intensity = 0.6) {
    // Billiard disc / puck crisp clack!
    const v = Math.min(1, Math.max(0.12, intensity));
    this.tone(420 + v * 360, 0.055, 'triangle', 0.18 * v, 140);
  }

  wall(intensity = 0.5) {
    const v = Math.min(1, Math.max(0.1, intensity));
    this.tone(240 + v * 120, 0.05, 'sine', 0.13 * v, 95);
  }

  postClang() {
    this.tone(920, 0.18, 'triangle', 0.18, 660);
    this.tone(1380, 0.14, 'sine', 0.10, 1020);
  }

  paddleHit(intensity = 0.7) {
    const v = Math.min(1, Math.max(0.18, intensity));
    this.tone(540 + v * 280, 0.06, 'triangle', 0.16 * v, 240);
  }

  tennisHit(power = 0.7) {
    this.tone(180 + power * 90, 0.09, 'sawtooth', 0.12 * Math.min(1, power + 0.2), 75);
    this.tone(420, 0.05, 'triangle', 0.10, 190);
  }

  bounce() {
    this.tone(280, 0.045, 'sine', 0.09, 130);
  }

  discDrop() {
    this.tone(360, 0.065, 'triangle', 0.16, 175);
  }

  goal() {
    const ctx = this._ensure();
    if (!ctx) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.22, 'triangle', 0.15), i * 65);
    });
  }

  point() {
    this.tone(587.3, 0.09, 'triangle', 0.13);
    setTimeout(() => this.tone(880, 0.14, 'triangle', 0.14), 70);
  }

  win() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.28, 'triangle', 0.16), i * 80);
    });
  }

  bladeParry(clashLevel = 0) {
    const pitch = Math.min(1.9, 1 + clashLevel * 0.06);
    this.tone(520 * pitch, 0.075, 'sawtooth', 0.13, 180 * pitch);
    this.tone(1180 * pitch, 0.06, 'triangle', 0.11, 720 * pitch);
  }

  bladeWhiff() {
    this.tone(175, 0.09, 'sine', 0.11, 95);
  }

  bladeCurve() {
    this.tone(360, 0.18, 'sawtooth', 0.12, 980);
    this.tone(720, 0.14, 'triangle', 0.10, 1420);
  }

  bladeDash() {
    this.tone(440, 0.07, 'triangle', 0.09, 190);
  }

  bladeElim() {
    this.tone(180, 0.28, 'sawtooth', 0.18, 42);
    this.tone(92, 0.34, 'square', 0.14, 34);
  }
}

export const sfx = new DuelSFX();
