// Synthesized WebAudio Sound Effects for AMONG US · THE SKELD (zero external audio files!)
class AmongUsSFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }
  _ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  _tone(freq, dur, type = "sine", vol = 0.14, delay = 0, freqEnd = null) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
  step() { this._tone(110 + Math.random() * 25, 0.045, "triangle", 0.035, 0, 60); }
  click() { this._tone(540, 0.05, "triangle", 0.09, 0, 420); }
  chat() { this._tone(660, 0.06, "sine", 0.07, 0, 820); }
  taskDone() {
    this._tone(523.25, 0.12, "triangle", 0.13, 0);
    this._tone(659.25, 0.12, "triangle", 0.13, 0.09);
    this._tone(783.99, 0.22, "triangle", 0.15, 0.18);
  }
  taskStep() {
    this._tone(480, 0.09, "triangle", 0.11, 0);
    this._tone(620, 0.12, "triangle", 0.12, 0.07);
  }
  kill() {
    this._tone(210, 0.18, "sawtooth", 0.20, 0, 48);
    this._tone(95, 0.28, "square", 0.16, 0.06, 32);
  }
  vent() { this._tone(180, 0.18, "sawtooth", 0.10, 0, 95); this._tone(320, 0.12, "triangle", 0.07, 0.05, 140); }
  shift() {
    this._tone(260, 0.28, "sine", 0.13, 0, 580);
    this._tone(520, 0.24, "triangle", 0.10, 0.15, 290);
  }
  door() { this._tone(150, 0.22, "sawtooth", 0.14, 0, 62); }
  sabotageAlarm() {
    this._tone(520, 0.24, "sawtooth", 0.12, 0, 390);
    this._tone(390, 0.24, "sawtooth", 0.12, 0.28, 520);
  }
  meetingHorn() {
    this._tone(220, 0.45, "sawtooth", 0.18, 0, 195);
    this._tone(330, 0.45, "sawtooth", 0.14, 0.04, 295);
    this._tone(440, 0.50, "triangle", 0.12, 0.08, 390);
  }
  voteLock() { this._tone(440, 0.08, "sine", 0.11, 0, 660); }
  eject() { this._tone(280, 0.9, "sine", 0.12, 0, 92); }
  victory(win) {
    const notes = win ? [523, 659, 784, 1046] : [330, 293, 246, 196];
    notes.forEach((f, i) => this._tone(f, 0.22, "triangle", 0.14, i * 0.13));
  }
}
export const sfx = new AmongUsSFX();
