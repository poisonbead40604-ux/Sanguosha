// Procedural WebAudio Heavy Inline-6 Turbo-Diesel Engine, Pneumatic Air Brakes,
// Pneumatic Doors, Turn-Signal Relay, Bus Horn & Rain Ambience!

export class BusAudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    this.engineGain = null;
    this.osc1 = null;
    this.osc2 = null;
    this.subOsc = null;
    this.turboOsc = null;
    this.turboGain = null;
    this.filter = null;
    this.rainGain = null;
    this._noiseBuf = null;
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.started = true;

    // Pre-build 2s white noise buffer for air brakes, pneumatic doors & rain
    const sr = this.ctx.sampleRate;
    this._noiseBuf = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this._noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Master engine bus through warm low-pass cabinet filter
    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 180;
    this.filter.Q.value = 2.4;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.001;

    // Inline-6 Diesel Fundamental + Combustion Harmonic + Deep Chassis Sub-Rumble
    this.osc1 = this.ctx.createOscillator();
    this.osc1.type = "sawtooth";
    this.osc1.frequency.value = 34;

    this.osc2 = this.ctx.createOscillator();
    this.osc2.type = "triangle";
    this.osc2.frequency.value = 68;

    this.subOsc = this.ctx.createOscillator();
    this.subOsc.type = "sine";
    this.subOsc.frequency.value = 28;

    const g1 = this.ctx.createGain(); g1.gain.value = 0.45;
    const g2 = this.ctx.createGain(); g2.gain.value = 0.35;
    const gSub = this.ctx.createGain(); gSub.gain.value = 0.55;

    this.osc1.connect(g1).connect(this.filter);
    this.osc2.connect(g2).connect(this.filter);
    this.subOsc.connect(gSub).connect(this.filter);
    this.filter.connect(this.engineGain).connect(this.ctx.destination);

    // Subtle Turbocharger Whine under throttle
    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = "sine";
    this.turboOsc.frequency.value = 900;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0.0;
    this.turboOsc.connect(this.turboGain).connect(this.ctx.destination);

    // Ambient gentle rain patter
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this._noiseBuf;
    rainSrc.loop = true;
    const rainFilt = this.ctx.createBiquadFilter();
    rainFilt.type = "bandpass";
    rainFilt.frequency.value = 1150;
    rainFilt.Q.value = 0.7;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.0;
    rainSrc.connect(rainFilt).connect(this.rainGain).connect(this.ctx.destination);

    this.osc1.start();
    this.osc2.start();
    this.subOsc.start();
    this.turboOsc.start();
    rainSrc.start();
  }

  update(rpm, throttle, speedKmh, isRaining, interiorCam) {
    if (!this.started || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.muted) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.turboGain.gain.setTargetAtTime(0, t, 0.08);
      this.rainGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    const rNorm = Math.max(0, Math.min(1, (rpm - 580) / 1800));
    // Heavy diesel fires 3x per rev (inline-6 4-stroke): ~32Hz idle -> ~118Hz redline
    const baseHz = 30 + rNorm * 82;
    this.osc1.frequency.setTargetAtTime(baseHz, t, 0.05);
    this.osc2.frequency.setTargetAtTime(baseHz * 1.98, t, 0.05);
    this.subOsc.frequency.setTargetAtTime(baseHz * 0.52, t, 0.06);

    // Muffled inside modern acoustic bus cockpit; louder outside!
    const cabMult = interiorCam ? 0.65 : 1.0;
    const cutoff = (interiorCam ? 165 : 290) + rNorm * 420 + throttle * 180;
    this.filter.frequency.setTargetAtTime(cutoff, t, 0.06);
    this.engineGain.gain.setTargetAtTime((0.055 + throttle * 0.045 + rNorm * 0.03) * cabMult, t, 0.08);

    // Turbo whine
    this.turboOsc.frequency.setTargetAtTime(850 + rNorm * 1650 + throttle * 350, t, 0.08);
    this.turboGain.gain.setTargetAtTime(throttle * rNorm * 0.011 * cabMult, t, 0.12);

    // Rain ambience
    this.rainGain.gain.setTargetAtTime(isRaining ? (interiorCam ? 0.022 : 0.042) : 0.0, t, 0.25);
  }

  playAirHiss(duration = 0.42, gainLevel = 0.065) {
    if (!this.started || this.muted || !this._noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2600, t);
    bp.frequency.exponentialRampToValueAtTime(1100, t + duration);
    bp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gainLevel, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    src.connect(bp).connect(g).connect(this.ctx.destination);
    src.start(t);
    src.stop(t + duration + 0.04);
  }

  playDoorChime() {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    // Authentic European transit 2-tone door closing chime + pneumatic hiss!
    [880, 660].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + idx * 0.14);
      g.gain.linearRampToValueAtTime(0.055, t + idx * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, t + idx * 0.14 + 0.24);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t + idx * 0.14);
      osc.stop(t + idx * 0.14 + 0.26);
    });
    this.playAirHiss(0.55, 0.05);
  }

  playRelayClick(high = true) {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "square";
    osc.frequency.value = high ? 1350 : 980;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.028, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.024);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.028);
  }

  playHorn(active) {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    if (active && !this._hornNodes) {
      // Dual-tone European bus air-horn (311Hz Eb4 + 392Hz G4)
      const o1 = this.ctx.createOscillator(); o1.type = "sawtooth"; o1.frequency.value = 311;
      const o2 = this.ctx.createOscillator(); o2.type = "sawtooth"; o2.frequency.value = 392;
      const flt = this.ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = 1150;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.085, t + 0.04);
      o1.connect(flt); o2.connect(flt); flt.connect(g).connect(this.ctx.destination);
      o1.start(t); o2.start(t);
      this._hornNodes = { o1, o2, g };
    } else if (!active && this._hornNodes) {
      const { o1, o2, g } = this._hornNodes;
      g.gain.setTargetAtTime(0.0001, t, 0.03);
      setTimeout(() => { try { o1.stop(); o2.stop(); } catch (_) {} }, 120);
      this._hornNodes = null;
    }
  }
}
