// Tactile Web Audio API sound synthesizer for Sanguosha (zero external audio files)

window.SFX = (() => {
  let ctx = null;
  let enabled = localStorage.getItem("pk_sfx") !== "0";

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = "sine", vol = 0.08, delay = 0, freqEnd = null) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    isEnabled() {
      return enabled;
    },
    toggle() {
      enabled = !enabled;
      localStorage.setItem("pk_sfx", enabled ? "1" : "0");
      if (enabled) this.click();
      return enabled;
    },
    // Crisp tactile click for buttons
    click() {
      tone(520, 0.035, "triangle", 0.06, 0, 260);
    },
    // Warm rising wooden chime for placing a bid
    bid() {
      tone(440, 0.09, "sine", 0.08, 0, 520);
      tone(660, 0.12, "triangle", 0.06, 0.045);
    },
    // Soft muted thud for passing
    pass() {
      tone(220, 0.07, "sine", 0.06, 0, 140);
    },
    // Crisp card select / snap
    card() {
      tone(680, 0.04, "triangle", 0.055, 0, 380);
    },
    // Ability activation resonance
    ability() {
      tone(523.25, 0.14, "sine", 0.08, 0);
      tone(783.99, 0.22, "triangle", 0.07, 0.06);
    },
    // Sold / auction won chord
    sold() {
      tone(523.25, 0.16, "sine", 0.08, 0);
      tone(659.25, 0.18, "sine", 0.07, 0.07);
      tone(783.99, 0.24, "triangle", 0.07, 0.14);
    },
  };
})();

// Global tactile click sound for any button press
document.addEventListener("pointerdown", (e) => {
  const btn = e.target.closest("button, .sgs-card, .squad-card, .opp-card");
  if (!btn || btn.disabled) return;
  if (btn.classList.contains("sgs-card")) {
    window.SFX.card();
  } else {
    window.SFX.click();
  }
}, true);
