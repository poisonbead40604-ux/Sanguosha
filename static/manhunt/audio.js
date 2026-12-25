// Zero-dependency procedural Web Audio SFX for footsteps, curb step-ups,
// doors, ladders, flashlight clicks, battery reloads, phone GPS chimes & spotting!

class SoundFX {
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
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  _tone(freq, dur, type = "sine", vol = 0.08, endFreq = null) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  step(surface = "asphalt") {
    if (surface === "ladder") {
      this._tone(420, 0.06, "triangle", 0.06, 260);
      return;
    }
    const base =
      surface === "indoor" ? 190 :
      surface === "sidewalk" ? 150 :
      surface === "roof" ? 125 : 110;
    this._tone(base + Math.random() * 25, 0.055, "triangle", 0.045, 55);
  }

  curbStep() {
    this._tone(165, 0.08, "sine", 0.07, 92);
  }

  jump() {
    this._tone(140, 0.11, "sine", 0.06, 240);
  }

  land() {
    this._tone(95, 0.12, "triangle", 0.085, 42);
  }

  door(open) {
    this._tone(open ? 260 : 210, 0.14, "sawtooth", 0.045, open ? 340 : 140);
  }

  flashlight(on) {
    this._tone(on ? 920 : 680, 0.035, "square", 0.05, on ? 1280 : 420);
  }

  batteryReloadStart() {
    this._tone(320, 0.08, "square", 0.04, 240);
  }

  batteryReloadDone() {
    this._tone(520, 0.06, "triangle", 0.07, 780);
    setTimeout(() => this._tone(860, 0.09, "triangle", 0.075, 1120), 65);
  }

  pickup(isPowerup = false) {
    if (isPowerup) {
      this._tone(440, 0.1, "sine", 0.08, 660);
      setTimeout(() => this._tone(660, 0.16, "sine", 0.08, 990), 80);
    } else {
      this._tone(540, 0.08, "triangle", 0.065, 760);
    }
  }

  phonePing() {
    // Crisp modern smartphone GPS notification double-chime
    this._tone(880, 0.11, "sine", 0.08, 920);
    setTimeout(() => this._tone(1318, 0.22, "sine", 0.085, 1320), 110);
  }

  phoneToggle(up) {
    this._tone(up ? 420 : 320, 0.05, "sine", 0.035, up ? 580 : 220);
  }

  busBoard() {
    this._tone(180, 0.16, "sawtooth", 0.04, 110);
  }

  spotTick(progress) {
    this._tone(520 + progress * 560, 0.05, "sine", 0.045);
  }

  spottedWin() {
    this._tone(587, 0.16, "sawtooth", 0.09, 880);
    setTimeout(() => this._tone(880, 0.38, "sawtooth", 0.09, 1175), 140);
  }
}

export const sfx = new SoundFX();
