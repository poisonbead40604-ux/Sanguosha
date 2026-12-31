// Procedural WebAudio Foton AUV Pure-Electric Bus Traction Motor Whine, Regenerative Braking Hum,
// Pneumatic Air Brakes, Beijing Bus Door Chime, Air Horn & Rain Ambience!

export class BusAudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    this.motorGain = null;
    this.oscMain = null;
    this.oscHarm = null;
    this.invOsc = null;
    this.invGain = null;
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

    const sr = this.ctx.sampleRate;
    this._noiseBuf = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this._noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Smooth Foton AUV Pure-Electric Bus Inverter & Permanent-Magnet Motor Whine!
    const flt = this.ctx.createBiquadFilter();
    flt.type = "bandpass"; flt.frequency.value = 520; flt.Q.value = 1.4;
    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.value = 0.0001;

    this.oscMain = this.ctx.createOscillator();
    this.oscMain.type = "sine"; this.oscMain.frequency.value = 160;
    this.oscHarm = this.ctx.createOscillator();
    this.oscHarm.type = "triangle"; this.oscHarm.frequency.value = 320;
    const g1 = this.ctx.createGain(); g1.gain.value = 0.55;
    const g2 = this.ctx.createGain(); g2.gain.value = 0.25;
    this.oscMain.connect(g1).connect(flt);
    this.oscHarm.connect(g2).connect(flt);
    flt.connect(this.motorGain).connect(this.ctx.destination);

    // Subtle high-frequency IGBT EV inverter whistle
    this.invOsc = this.ctx.createOscillator();
    this.invOsc.type = "sine"; this.invOsc.frequency.value = 1450;
    this.invGain = this.ctx.createGain(); this.invGain.gain.value = 0.0;
    this.invOsc.connect(this.invGain).connect(this.ctx.destination);

    // Rain ambience
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this._noiseBuf; rainSrc.loop = true;
    const rainFilt = this.ctx.createBiquadFilter();
    rainFilt.type = "bandpass"; rainFilt.frequency.value = 1100; rainFilt.Q.value = 0.7;
    this.rainGain = this.ctx.createGain(); this.rainGain.gain.value = 0.0;
    rainSrc.connect(rainFilt).connect(this.rainGain).connect(this.ctx.destination);

    this.oscMain.start(); this.oscHarm.start(); this.invOsc.start(); rainSrc.start();
  }

  update(rpm, throttle, speedKmh, hasPrecip, interiorCam) {
    if (!this.started || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.muted) {
      this.motorGain.gain.setTargetAtTime(0, t, 0.08);
      this.invGain.gain.setTargetAtTime(0, t, 0.08);
      this.rainGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    const spdNorm = Math.max(0, Math.min(1, speedKmh / 75));
    const cab = interiorCam ? 0.65 : 1.0;
    // Authentic Chinese pure-electric city bus rising harmonic whine!
    this.oscMain.frequency.setTargetAtTime(140 + spdNorm * 480, t, 0.05);
    this.oscHarm.frequency.setTargetAtTime(280 + spdNorm * 960, t, 0.05);
    this.motorGain.gain.setTargetAtTime((0.008 + spdNorm * 0.032 + throttle * 0.022) * cab, t, 0.08);

    this.invOsc.frequency.setTargetAtTime(1250 + spdNorm * 1400, t, 0.06);
    this.invGain.gain.setTargetAtTime((throttle * 0.009 + spdNorm * 0.005) * cab, t, 0.1);
    this.rainGain.gain.setTargetAtTime(hasPrecip ? (interiorCam ? 0.02 : 0.04) : 0.0, t, 0.25);
  }

  playAirHiss(duration = 0.42, gainLevel = 0.065) {
    if (!this.started || this.muted || !this._noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this._noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.frequency.setValueAtTime(2600, t); bp.frequency.exponentialRampToValueAtTime(1100, t + duration); bp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(gainLevel, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    src.connect(bp).connect(g).connect(this.ctx.destination);
    src.start(t); src.stop(t + duration + 0.04);
  }

  playDoorChime() {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    // Iconic Beijing Public Transport 3-note ascending/descending door warning chime!
    [784, 988, 1175].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator(); osc.type = "sine"; osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + idx * 0.11);
      g.gain.linearRampToValueAtTime(0.048, t + idx * 0.11 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, t + idx * 0.11 + 0.20);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t + idx * 0.11); osc.stop(t + idx * 0.11 + 0.22);
    });
    this.playAirHiss(0.50, 0.045);
  }

  playRelayClick(high = true) {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); osc.type = "square"; osc.frequency.value = high ? 1350 : 980;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.025, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.024);
    osc.connect(g).connect(this.ctx.destination); osc.start(t); osc.stop(t + 0.028);
  }

  playHorn(active) {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    if (active && !this._hornNodes) {
      const o1 = this.ctx.createOscillator(); o1.type = "sawtooth"; o1.frequency.value = 330;
      const o2 = this.ctx.createOscillator(); o2.type = "sawtooth"; o2.frequency.value = 415;
      const flt = this.ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = 1200;
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.08, t + 0.04);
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
