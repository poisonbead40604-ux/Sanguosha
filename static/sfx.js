// Tactile Web Audio API sounds + Configurable Voice Narration (Voice picker & Volume sliders)

window.SFX = (() => {
  let ctx = null;
  let sfxVol = parseFloat(localStorage.getItem("pk_sfx_vol") ?? "0.85");
  let voiceVol = parseFloat(localStorage.getItem("pk_voice_vol") ?? "0.85");
  let voiceGender = localStorage.getItem("pk_voice_gender") || "auto"; // auto | male | female

  if (isNaN(sfxVol)) sfxVol = 0.85;
  if (isNaN(voiceVol)) voiceVol = 0.85;

  function ensureCtx() {
    if (sfxVol <= 0.001) return null;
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

  function tone(freq, duration, type = "sine", vol = 0.09, delay = 0, freqEnd = null) {
    const c = ensureCtx();
    if (!c) return;
    const scaled = Math.max(0.0001, vol * sfxVol);
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(scaled, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function getVoices() {
    if (typeof window.speechSynthesis === "undefined") return [];
    return window.speechSynthesis.getVoices() || [];
  }

  const MALE_HINTS = ["david", "mark", "guy", "daniel", "alex", "aaron", "george", "james", "ryan", "male", "yunxi", "kangkang", "yunjian", "yunyang"];
  const FEMALE_HINTS = ["zira", "aria", "jenny", "samantha", "victoria", "susan", "hazel", "kate", "female", "xiaoxiao", "huihui", "yaoyao", "ting-ting", "meijia"];

  function pickVoiceByGender(lang, gender) {
    const voices = getVoices();
    const prefix = lang === "zh" ? "zh" : "en";
    const pool = voices.filter((v) => (v.lang || "").toLowerCase().startsWith(prefix));
    const list = pool.length ? pool : voices;
    if (gender === "male") {
      return list.find((v) => MALE_HINTS.some((h) => v.name.toLowerCase().includes(h))) || list[0] || null;
    }
    if (gender === "female") {
      return list.find((v) => FEMALE_HINTS.some((h) => v.name.toLowerCase().includes(h))) || list[0] || null;
    }
    return list[0] || null;
  }

  let _speakTimer = null;
  function speak(text, lang = "en", interrupt = true) {
    if (voiceVol <= 0.001 || !text || typeof window.speechSynthesis === "undefined") return;
    // Defer + debounce speech off the main render frame so Chrome's speechSynthesis.cancel() NEVER freezes popups!
    clearTimeout(_speakTimer);
    _speakTimer = setTimeout(() => {
      try {
        if (interrupt) window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const picked = pickVoiceByGender(lang, voiceGender);
        if (picked) {
          u.voice = picked;
          u.lang = picked.lang;
        } else {
          u.lang = lang === "zh" ? "zh-CN" : "en-US";
        }
        u.rate = lang === "zh" ? 1.38 : 1.32;
        u.pitch = voiceGender === "male" ? 0.88 : voiceGender === "female" ? 1.12 : 1.0;
        u.volume = Math.max(0, Math.min(1, voiceVol));
        window.speechSynthesis.speak(u);
      } catch (_) {}
    }, 35);
  }

  return {
    getSettings() {
      return { sfxVol, voiceVol, voiceGender };
    },
    setSfxVol(v) {
      sfxVol = Math.max(0, Math.min(1, parseFloat(v) || 0));
      localStorage.setItem("pk_sfx_vol", String(sfxVol));
    },
    setVoiceVol(v) {
      voiceVol = Math.max(0, Math.min(1, parseFloat(v) || 0));
      localStorage.setItem("pk_voice_vol", String(voiceVol));
      if (voiceVol <= 0.001 && typeof window.speechSynthesis !== "undefined") {
        try { window.speechSynthesis.cancel(); } catch (_) {}
      }
    },
    setVoiceGender(g) {
      voiceGender = g === "male" || g === "female" ? g : "auto";
      localStorage.setItem("pk_voice_gender", voiceGender);
    },
    getVoices,
    speak,
    click() {
      tone(520, 0.035, "triangle", 0.06, 0, 260);
    },
    bid() {
      tone(440, 0.09, "sine", 0.09, 0, 520);
      tone(660, 0.12, "triangle", 0.07, 0.045);
    },
    pass() {
      tone(220, 0.07, "sine", 0.06, 0, 140);
    },
    card() {
      tone(680, 0.04, "triangle", 0.055, 0, 380);
    },
    cardSlap() {
      tone(190, 0.075, "triangle", 0.14, 0, 75);
      tone(760, 0.045, "sine", 0.07, 0.01, 320);
    },
    yourTurn() {
      tone(587.33, 0.13, "sine", 0.10, 0);
      tone(880.0, 0.22, "triangle", 0.09, 0.09);
    },
    warn() {
      tone(620, 0.12, "sawtooth", 0.07, 0, 520);
      tone(620, 0.14, "sawtooth", 0.07, 0.15, 480);
    },
    ability() {
      tone(523.25, 0.14, "sine", 0.08, 0);
      tone(783.99, 0.22, "triangle", 0.07, 0.06);
    },
    sold() {
      tone(523.25, 0.16, "sine", 0.09, 0);
      tone(659.25, 0.18, "sine", 0.08, 0.07);
      tone(783.99, 0.24, "triangle", 0.08, 0.14);
    },
    kill() {
      tone(196, 0.35, "sawtooth", 0.11, 0, 98);
      tone(130.81, 0.55, "triangle", 0.14, 0.08, 65);
    },
    lightning() {
      tone(980, 0.08, "sawtooth", 0.10, 0, 220);
      tone(740, 0.11, "square", 0.09, 0.07, 140);
      tone(160, 0.35, "sawtooth", 0.12, 0.14, 55);
    },
    indulgence() {
      tone(440, 0.16, "sine", 0.09, 0, 392);
      tone(349.23, 0.24, "sine", 0.09, 0.16, 261.63);
    },
    bagua() {
      tone(659.25, 0.18, "sine", 0.09, 0);
      tone(987.77, 0.26, "sine", 0.08, 0.07);
    },
    blade() {
      tone(880, 0.09, "triangle", 0.10, 0, 1320);
      tone(1174.66, 0.18, "sine", 0.08, 0.06);
    },
    damage() {
      tone(150, 0.14, "sawtooth", 0.10, 0, 75);
    },
    drawCard() {
      tone(420, 0.05, "triangle", 0.07, 0, 620);
      tone(540, 0.06, "triangle", 0.06, 0.05, 740);
    },
  };
})();

document.addEventListener("pointerdown", (e) => {
  const btn = e.target.closest("button, .sgs-card, .squad-card, .opp-card");
  if (!btn || btn.disabled) return;
  if (btn.classList.contains("sgs-card")) {
    window.SFX.card();
  } else {
    window.SFX.click();
  }
}, true);
