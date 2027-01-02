// =========================================================================
// AMONG US · THE SKELD — CLIENT APPLICATION (1:1 EDITION + SMART AI BOTS)
// =========================================================================
import { SkeldRenderer, GFX_PRESETS, getVentArrowLayout } from "./renderer.js";
import { mountTaskMiniGame, mountSabotageFixPanel } from "./tasks.js";
import { sfx } from "./sfx.js";
import {
  getLang, setLang, t, tRoom, tColor, tTaskTitle, tTaskStep, tSabKind, tSabStation, translateChatText,
} from "./i18n.js";

const $ = (id) => document.getElementById(id);

const CREW_COLORS = [
  { id: "red",    name: "Red",    hex: "#c51111" },
  { id: "blue",   name: "Blue",   hex: "#132ed1" },
  { id: "green",  name: "Green",  hex: "#117f2d" },
  { id: "pink",   name: "Pink",   hex: "#ed54ba" },
  { id: "orange", name: "Orange", hex: "#ef7d0d" },
  { id: "yellow", name: "Yellow", hex: "#f5f557" },
  { id: "black",  name: "Black",  hex: "#3f474e" },
  { id: "white",  name: "White",  hex: "#d6e0f0" },
  { id: "purple", name: "Purple", hex: "#6b2fbb" },
  { id: "brown",  name: "Brown",  hex: "#71491e" },
  { id: "cyan",   name: "Cyan",   hex: "#38fedc" },
  { id: "lime",   name: "Lime",   hex: "#50ef39" },
];
const COLOR_HEX = Object.fromEntries(CREW_COLORS.map((c) => [c.id, c.hex]));
const BOT_NAMES = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];

class AmongUsApp {
  constructor() {
    this.canvas = $("game-canvas");
    this.renderer = new SkeldRenderer(this.canvas);
    this.ws = null;
    this.keepalive = null;
    this.reconnectTimer = null;
    this.reconnectAttempt = 0;
    this.intentionalLeave = false;
    this.lastMsgAt = performance.now();
    this.state = null;
    this.mapData = null;

    this.myColor = localStorage.getItem("au_color") || "red";
    const savedName = localStorage.getItem("pk_name");
    if (savedName) $("inp-name").value = savedName;

    this.local = { x: 2470, y: 650, facing: 1, moving: false };
    this.keys = new Set();
    this.lastSendTs = 0;
    this.lastStepSfx = 0;
    this.lastMiniTs = 0;
    this.lastSyncReqTs = 0;
    this.seenEvents = new Set();
    this.lastChatCount = 0;
    this.lastChatDigest = "";
    this.spokenChatIds = new Set();
    this.ttsEnabled = localStorage.getItem("au_tts") === "1";
    this.customBotNames = {};
    try {
      const raw = localStorage.getItem("au_bot_names_v2");
      if (raw) this.customBotNames = JSON.parse(raw) || {};
    } catch (_) {}
    this.selectedVote = null;
    this.replyTarget = null; // { msg_id, sender_id, sender_name, color, text }
    this.toastUntil = 0;

    // Active modal controllers
    this.activeModal = null; // "task" | "sab_fix" | "map" | "sab_map" | "admin" | "cams" | "shift" | "meeting_map"
    this.taskCleanup = null;
    this.sabPanelCtrl = null;
    this.activeSabStation = null;
    this.lastPreMeetingPos = null;
    this._sabMapHitboxes = [];

    this._syncGfxSelectors();
    this._renderColorPicker();
    this._renderBotRenameGrid();
    this._syncTtsButtons();
    this._initAiBrainUI();
    this._wireUI();
    this._wireInput();
    this._applyLanguage();

    this.prevTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  // ==================== NETWORKING (BULLETPROOF AUTO-RECONNECT) ====================
  _connect(onOpen) {
    this.intentionalLeave = false;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) { onOpen(); return; }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      this.ws.addEventListener("open", () => onOpen(), { once: true });
      return;
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws/amongus`);
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempt = 0;
      this.lastMsgAt = performance.now();
      if (this.keepalive) clearInterval(this.keepalive);
      this.keepalive = setInterval(() => {
        if (!this.ws || this.ws !== ws) return;
        const idleMs = performance.now() - this.lastMsgAt;
        if (idleMs > 19000) {
          // Half-open dead Wi-Fi socket detected -> force clean reconnect!
          try { ws.close(); } catch (_) {}
          return;
        }
        if (ws.readyState === WebSocket.OPEN) {
          try { ws.send(JSON.stringify({ action: "ping" })); } catch (_) {}
        }
      }, 6500);
      onOpen();
    };
    ws.onmessage = (ev) => {
      this.lastMsgAt = performance.now();
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "pong") return;
        if (msg.type === "au_state") this._onFullState(msg);
        else if (msg.type === "au_pos") this._onFastPos(msg);
        else if (msg.type === "error") {
          this._toast(msg.message || "Error", true);
          if (msg.message === "Room expired.") {
            this.intentionalLeave = true;
            this.state = null;
            this._closeAllModals();
            $("lobby-join-box").classList.remove("hidden");
            $("lobby-room-box").classList.add("hidden");
            $("lobby-overlay").classList.remove("hidden");
            $("game-hud").classList.add("hidden");
            $("meeting-modal").classList.add("hidden");
            $("splash-overlay").classList.add("hidden");
          }
        }
      } catch (err) {
        console.error("[amongus ws message error]", err);
      }
    };
    ws.onerror = () => {
      try { ws.close(); } catch (_) {}
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.keepalive) { clearInterval(this.keepalive); this.keepalive = null; }
      if (!this.intentionalLeave && this.state && this.state.code && this.state.you_id) {
        const sc = this.state.code, sp = this.state.you_id;
        const delay = Math.min(3000, 450 * Math.pow(1.45, Math.min(this.reconnectAttempt, 6)));
        this.reconnectAttempt += 1;
        this._toast(t("toastReconn"), false, 1.8);
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (this.intentionalLeave || !this.state) return;
          this._connect(() => this._send({ action: "rejoin_room", code: sc, player_id: sp }));
        }, delay);
      }
    };
  }

  _send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try { this.ws.send(JSON.stringify(obj)); } catch (_) {}
    }
  }

  _onFullState(st) {
    const prevPhase = this.state?.phase;
    this.state = st;
    if (st.map) {
      this.mapData = st.map;
      this.renderer.setMapData(st.map);
    }
    // Snapshot pre-meeting position right before meeting spawns everyone back to Cafeteria!
    if (prevPhase === "playing" && st.phase === "meeting") {
      this.lastPreMeetingPos = { x: this.local.x, y: this.local.y };
    }
    const me = (st.players || []).find((p) => p.id === st.you_id);
    if (me && (prevPhase !== "playing" || Math.hypot(me.x - this.local.x, me.y - this.local.y) > 220 || st.you_in_vent)) {
      this.local.x = me.x;
      this.local.y = me.y;
    }

    this._handleEvents(st.events || []);

    // Close open gameplay modals when phase changes (but allow meeting_map to stay open during meeting!)
    if (st.phase !== "playing" && this.activeModal && !(st.phase === "meeting" && this.activeModal === "meeting_map")) {
      this._closeAllModals();
    }

    $("lobby-overlay").classList.toggle("hidden", st.phase !== "lobby");
    $("game-hud").classList.toggle("hidden", st.phase !== "playing");
    $("meeting-modal").classList.toggle("hidden", st.phase !== "meeting");

    if (st.phase === "lobby") {
      $("splash-overlay").classList.add("hidden");
      this._renderLobby(st);
    } else if (st.phase === "intro") {
      this._renderRoleIntro(st);
    } else if (st.phase === "playing") {
      $("splash-overlay").classList.add("hidden");
      this._renderTaskChecklist(st);
      if (this.activeModal === "sab_fix" && this.sabPanelCtrl) this.sabPanelCtrl.update(st.sabotage);
    } else if (st.phase === "meeting") {
      $("splash-overlay").classList.add("hidden");
      if (prevPhase !== "meeting") {
        this.selectedVote = null;
        this._clearReplyTarget();
        this.lastChatCount = 0;
        this.lastChatDigest = "";
        this.spokenChatIds.clear();
        sfx.meetingHorn();
      }
      this._renderMeeting(st);
    } else if (st.phase === "ejecting") {
      if (prevPhase !== "ejecting") {
        this._stopTts();
        sfx.eject();
      }
      this._renderEjection(st);
    } else if (st.phase === "gameover") {
      if (prevPhase !== "gameover") {
        const iWon = (st.winner === "crewmates" && st.you_role === "crewmate") || (st.winner === "impostors" && st.you_role === "impostor");
        sfx.victory(iWon);
      }
      this._renderGameOver(st);
    }
  }

  _onFastPos(msg) {
    if (!this.state) return;
    const nowMs = performance.now();
    if (msg.phase && msg.phase !== this.state.phase) {
      if (nowMs - this.lastSyncReqTs > 260) {
        this.lastSyncReqTs = nowMs;
        this._send({ action: "sync_state" });
      }
      return;
    }
    this.state.players = msg.players;
    this.state.bodies = msg.bodies;
    this.state.shift_evidence = msg.shift_evidence;
    this.state.closed_doors = msg.closed_doors;
    this.state.door_cds = msg.door_cds;
    this.state.sabotage = msg.sabotage;
    this.state.sabotage_cd = msg.sabotage_cd;
    this.state.cams_active = msg.cams_active;
    this.state.admin_counts = msg.admin_counts;
    this.state.task_done = msg.task_done;
    this.state.task_total = msg.task_total;
    this.state.my_kill_cd = msg.my_kill_cd;
    this.state.my_shift_cd = msg.my_shift_cd;
    this.state.my_shift_left = msg.my_shift_left;
    this.state.my_emerg_cd = msg.my_emerg_cd;
    this._handleEvents(msg.events || []);

    if (this.state.phase === "meeting" && this.state.meeting) {
      this.state.meeting.time_left = msg.meeting_time_left;
      this.state.meeting.voting_open = msg.voting_open;
      this.state.meeting.discussion_left = msg.discussion_left;
      this.state.meeting.typing_bot = msg.typing_bot || null;
      this._updateMeetingTimer();
      this._updateTypingIndicator();
      if (
        (msg.chat_count !== (this.state.meeting.chat || []).length || msg.votes_count !== (this.state.meeting.voted_ids || []).length)
        && nowMs - this.lastSyncReqTs > 320
      ) {
        this.lastSyncReqTs = nowMs;
        this._send({ action: "sync_state" });
      }
    }
    if (this.activeModal === "sab_fix" && this.sabPanelCtrl) {
      this.sabPanelCtrl.update(msg.sabotage);
    }
  }

  _handleEvents(evs) {
    for (const ev of evs) {
      if (this.seenEvents.has(ev.id)) continue;
      this.seenEvents.add(ev.id);
      if (ev.kind === "kill") sfx.kill();
      else if (ev.kind === "vent") sfx.vent();
      else if (ev.kind === "shift") sfx.shift();
      else if (ev.kind === "doors_closed") sfx.door();
      else if (ev.kind === "sabotage") {
        sfx.sabotageAlarm();
        this._toast(t("toastSab", tSabKind(ev.sab_kind)), true, 3.0);
      } else if (ev.kind === "sabotage_fixed") {
        sfx.taskDone();
        this._toast(t("toastSabFixed", tSabKind(ev.sab_kind)), false, 2.4);
      }
    }
  }

  // ==================== BILINGUAL EN / 中文 LANGUAGE ENGINE ====================
  _applyLanguage() {
    const lang = getLang();
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.title = t("pageTitle");

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key) el.textContent = t(key);
    });
    document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
      const key = el.getAttribute("data-i18n-ph");
      if (key) el.setAttribute("placeholder", t(key));
    });

    const toggleLbl = lang === "zh" ? "🌐 English" : "🌐 中文";
    if ($("btn-lang-lobby")) $("btn-lang-lobby").textContent = toggleLbl;
    if ($("btn-lang-hud")) $("btn-lang-hud").textContent = toggleLbl;
    if ($("btn-lang-meeting")) $("btn-lang-meeting").textContent = toggleLbl;
    if ($("btn-mute-lobby")) $("btn-mute-lobby").textContent = sfx.muted ? t("soundOff") : t("soundOn");
    if ($("btn-mute-hud")) $("btn-mute-hud").textContent = sfx.muted ? t("soundOff") : t("soundOn");
    this._syncTtsButtons();
    if ($("hud-controls-hint")) $("hud-controls-hint").innerHTML = t("controlsHint");

    // Update quick-chat chips!
    const qcBar = $("quick-chat-bar");
    if (qcBar) {
      const qcs = t("qc");
      qcBar.querySelectorAll(".qc-btn").forEach((btn, idx) => {
        if (qcs[idx]) {
          btn.textContent = qcs[idx].label;
          btn.dataset.qc = qcs[idx].text;
        }
      });
    }

    this._renderColorPicker();
    this._renderBotRenameGrid();
    this._populateImpostorPickers(this.state?.players || []);
    this.renderer.refreshLanguage();
    this.lastChatCount = -1; // Force immediate re-translation of every message in #chat-log!
    this.lastChatDigest = "";
    if (this.state) {
      if (this.state.phase === "lobby") this._renderLobby(this.state);
      else if (this.state.phase === "playing") {
        this._renderTaskChecklist(this.state);
        this._updateHUD(performance.now());
        if (this.activeModal === "map" || this.activeModal === "admin" || this.activeModal === "sab_map") {
          $("map-modal-title").textContent =
            this.activeModal === "sab_map" ? t("mapTitleSab")
            : this.activeModal === "admin" ? t("mapTitleAdmin")
            : t("mapTitleNormal");
          if (this.activeModal === "sab_map") this._renderSabotageButtons();
          this._drawSkeldMapOverlay();
        }
      } else if (this.state.phase === "meeting") this._renderMeeting(this.state);
      else if (this.state.phase === "intro") this._renderRoleIntro(this.state);
      else if (this.state.phase === "ejecting") this._renderEjection(this.state);
      else if (this.state.phase === "gameover") this._renderGameOver(this.state);
    }
  }

  // ==================== TEXT-TO-SPEECH (TTS) FOR MEETING CHAT ====================
  _syncTtsButtons() {
    const lbl = this.ttsEnabled ? t("ttsOn") : t("ttsOff");
    for (const id of ["btn-tts-lobby", "btn-tts-hud", "btn-tts-meeting"]) {
      const b = $(id);
      if (b) {
        b.textContent = lbl;
        b.classList.toggle("primary", this.ttsEnabled);
      }
    }
  }

  _stopTts() {
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_) {}
  }

  _speakChatMsg(senderName, colorId, text) {
    if (!this.ttsEnabled || !text || !window.speechSynthesis) return;
    try {
      const lang = getLang();
      const utter = new SpeechSynthesisUtterance(
        lang === "zh" ? `${senderName}说：${text}` : `${senderName} says: ${text}`
      );
      utter.lang = lang === "zh" ? "zh-CN" : "en-US";
      utter.rate = lang === "zh" ? 1.06 : 1.04;
      // Distinct natural voice pitch per suit color so bots sound like different players!
      const cIdx = Math.max(0, CREW_COLORS.findIndex((c) => c.id === colorId));
      utter.pitch = 0.86 + ((cIdx % 7) * 0.06);
      window.speechSynthesis.speak(utter);
    } catch (_) {}
  }

  // ==================== CUSTOM PRE-MATCH BOT COLOR RENAMER ====================
  _getBotSlots() {
    const totalP = Number($("cfg-total-p")?.value || this.state?.config?.total_players || 8);
    const humans = (this.state?.players || []).filter((p) => !p.is_bot);
    const humanCount = Math.max(1, humans.length);
    const botCount = Math.max(0, totalP - humanCount);
    const usedCols = new Set(humans.length ? humans.map((p) => p.color) : [this.myColor]);
    const availCols = CREW_COLORS.filter((c) => !usedCols.has(c.id));
    const slots = [];
    for (let i = 0; i < botCount && i < availCols.length; i++) {
      const col = availCols[i];
      const defName = String(i + 1);
      const hasSaved = Object.prototype.hasOwnProperty.call(this.customBotNames, col.id);
      const rawVal = hasSaved ? String(this.customBotNames[col.id] ?? "") : defName;
      const effectiveName = rawVal.trim() || defName;
      slots.push({ color: col.id, hex: col.hex, rawVal, name: effectiveName, defaultName: defName });
    }
    return slots;
  }

  _saveBotNamesLocal() {
    try { localStorage.setItem("au_bot_names_v2", JSON.stringify(this.customBotNames)); } catch (_) {}
  }

  _syncBotConfigToServer() {
    if (this.state && this.state.phase === "lobby" && this.state.host_id === this.state.you_id) {
      this._send({ action: "configure", ...this._collectConfig() });
    }
  }

  _renderBotRenameGrid(forceRebuild = false) {
    const grid = $("bot-rename-grid");
    if (!grid) return;
    const isHost = !this.state || this.state.host_id === this.state.you_id;
    const slots = this._getBotSlots();

    // NEVER destroy & recreate inputs if the same color slots are already mounted!
    // That way Backspace, selecting text, and emptying the box NEVER kicks you out!
    const existingInputs = Array.from(grid.querySelectorAll("input[data-bot-color]"));
    const sameSlots =
      !forceRebuild &&
      existingInputs.length === slots.length &&
      slots.every((s, idx) => existingInputs[idx].dataset.botColor === s.color);

    if (sameSlots) {
      for (let i = 0; i < slots.length; i++) {
        const inp = existingInputs[i];
        inp.disabled = !isHost;
        inp.placeholder = slots[i].defaultName;
        // Never overwrite what the user is actively typing in!
        if (document.activeElement !== inp) {
          inp.value = slots[i].rawVal;
        }
      }
      return;
    }

    grid.innerHTML = "";
    for (const s of slots) {
      const item = document.createElement("div");
      item.className = "bot-rename-item";
      const dot = document.createElement("span");
      dot.className = "seat-dot";
      dot.style.background = s.hex;
      dot.title = tColor(s.color, s.color);
      const inp = document.createElement("input");
      inp.type = "text";
      inp.maxLength = 14;
      inp.autocomplete = "off";
      inp.spellcheck = false;
      inp.value = s.rawVal;
      inp.placeholder = s.defaultName;
      inp.disabled = !isHost;
      inp.dataset.botColor = s.color;
      inp.addEventListener("input", () => {
        // Save exact text (including "" while erasing!) without rebuilding DOM or kicking focus!
        this.customBotNames[s.color] = inp.value;
        this._saveBotNamesLocal();
        this._populateImpostorPickers(this.state?.players || []);
      });
      inp.addEventListener("change", () => {
        this.customBotNames[s.color] = inp.value.trim();
        this._saveBotNamesLocal();
        this._syncBotConfigToServer();
      });
      inp.addEventListener("blur", () => {
        this._syncBotConfigToServer();
      });
      item.appendChild(dot);
      item.appendChild(inp);
      grid.appendChild(item);
    }
  }

  // ==================== LOBBY & SETTINGS UI ====================
  _syncGfxSelectors() {
    $("sel-gfx-lobby").value = this.renderer.quality;
    $("sel-gfx-hud").value = this.renderer.quality;
  }

  _renderColorPicker() {
    const el = $("color-grid");
    const taken = new Set((this.state?.players || []).filter((p) => p.id !== this.state?.you_id).map((p) => p.color));
    el.innerHTML = "";
    for (const c of CREW_COLORS) {
      const b = document.createElement("button");
      b.type = "button";
      const isMe = this.myColor === c.id;
      const isTaken = taken.has(c.id);
      b.className = `col-swatch${isMe ? " active" : ""}${isTaken ? " taken" : ""}`;
      b.style.background = c.hex;
      b.title = tColor(c.id, c.name);
      b.addEventListener("click", () => {
        if (isTaken) return;
        this.myColor = c.id;
        localStorage.setItem("au_color", c.id);
        this._renderColorPicker();
        this._renderBotRenameGrid();
        this._populateImpostorPickers(this.state?.players || []);
        if (this.state && this.state.phase === "lobby") {
          this._send({ action: "set_color", color: c.id });
          if (this.state.host_id === this.state.you_id) {
            this._send({ action: "configure", ...this._collectConfig() });
          }
        }
      });
      el.appendChild(b);
    }
  }

  _populateImpostorPickers(players = [], fromServer = false) {
    const pick1 = $("cfg-imp-pick");
    const pick2 = $("cfg-imp-pick-2");
    if (!pick1 || !pick2) return;
    const prev1 = fromServer
      ? (this.state?.config?.impostor_pick || pick1.value || "random")
      : (pick1.value || this.state?.config?.impostor_pick || "random");
    const prev2 = fromServer
      ? (this.state?.config?.impostor_pick_2 || pick2.value || "random")
      : (pick2.value || this.state?.config?.impostor_pick_2 || "random");

    const fillSel = (sel, allowCrew, curVal) => {
      sel.innerHTML = "";
      const add = (val, text) => {
        const o = document.createElement("option");
        o.value = val; o.textContent = text;
        sel.appendChild(o);
      };
      add("random", t("optRandom"));
      add("host_imp", t("optHostImp"));
      if (allowCrew) add("host_crew", t("optHostCrew"));
      for (const p of players) {
        if (!p.is_bot) add(p.id, t("optForcePlayer", p.name));
      }
      const activeBots = this._getBotSlots().map((s) => s.name);
      const botList = activeBots.length ? activeBots : BOT_NAMES;
      for (const bn of botList) {
        add(`bot:${bn}`, t("optForceBot", bn));
      }
      sel.value = curVal;
      if (sel.value !== curVal) sel.value = "random";
    };

    fillSel(pick1, true, prev1);
    fillSel(pick2, false, prev2);

    const isHost = !this.state || this.state.host_id === this.state.you_id;
    const twoImps = Number($("cfg-imp-cnt").value) >= 2;
    pick2.disabled = !isHost || !twoImps;
    const row2 = $("row-imp-pick-2");
    if (row2) row2.style.opacity = twoImps ? "1" : "0.48";
  }

  _collectConfig() {
    const aiProv = $("cfg-ai-provider")?.value || "auto";
    const aiKey = ($("cfg-ai-key")?.value || "").trim();
    const aiOllama = ($("cfg-ai-ollama")?.value || "http://127.0.0.1:11434").trim();
    return {
      total_players: Number($("cfg-total-p").value),
      impostor_count: Number($("cfg-imp-cnt").value),
      impostor_pick: $("cfg-imp-pick").value,
      impostor_pick_2: $("cfg-imp-pick-2").value,
      bot_intelligence: $("cfg-bot-intel").value,
      ai_provider: aiProv,
      ai_api_key: aiKey,
      ai_ollama_url: aiOllama,
      crew_vision: Number($("cfg-crew-vis").value),
      impostor_vision: Number($("cfg-imp-vis").value),
      kill_cooldown: Number($("cfg-kill-cd").value),
      kill_distance: $("cfg-kill-dist").value,
      player_speed: Number($("cfg-speed").value),
      num_tasks: Number($("cfg-tasks").value),
      shift_duration: Number($("cfg-sh-dur").value),
      shift_cooldown: Number($("cfg-sh-cd").value),
      discussion_time: Number($("cfg-disc").value),
      voting_time: Number($("cfg-vote").value),
      shapeshifter_enabled: $("cfg-shapeshifter").checked,
      confirm_ejects: $("cfg-confirm-ejects").checked,
      visual_tasks: $("cfg-visual-tasks").checked,
      lang: getLang(),
      bot_roster: this._getBotSlots().map((s) => ({ color: s.color, name: s.name })),
    };
  }

  _initAiBrainUI() {
    const sel = $("cfg-ai-provider");
    const keyInp = $("cfg-ai-key");
    const olInp = $("cfg-ai-ollama");
    const pill = $("ai-status-pill");
    const hint = $("ai-brain-hint");
    const btnTest = $("btn-test-ai");
    if (!sel) return;

    try {
      const savedProv = localStorage.getItem("au_ai_provider");
      const savedKey = localStorage.getItem("au_ai_key");
      const savedOl = localStorage.getItem("au_ai_ollama");
      if (savedProv && Array.from(sel.options).some((o) => o.value === savedProv)) sel.value = savedProv;
      if (savedKey) keyInp.value = savedKey;
      if (savedOl) olInp.value = savedOl;
    } catch (_) {}

    const syncVisibility = () => {
      const v = sel.value;
      keyInp.classList.toggle("hidden", v === "ollama" || v === "builtin");
      olInp.classList.toggle("hidden", v !== "ollama");
      try {
        localStorage.setItem("au_ai_provider", v);
        localStorage.setItem("au_ai_key", keyInp.value.trim());
        localStorage.setItem("au_ai_ollama", olInp.value.trim());
      } catch (_) {}
      if (this.state && this.state.phase === "lobby" && this.state.host_id === this.state.you_id) {
        this._send({ action: "configure", ...this._collectConfig() });
      }
    };
    sel.addEventListener("change", syncVisibility);
    keyInp.addEventListener("input", syncVisibility);
    keyInp.addEventListener("change", syncVisibility);
    olInp.addEventListener("input", syncVisibility);
    olInp.addEventListener("change", syncVisibility);
    syncVisibility();

    // Probe server AI capabilities (env keys / local Ollama) on startup
    fetch("/api/amongus/ai-status").then((r) => r.json()).then((cap) => {
      if (keyInp.value.trim()) {
        pill.textContent = "🔑 Custom API Key Ready";
        pill.className = "ai-status-pill live";
      } else if (cap.has_env_groq) {
        pill.textContent = "⚡ Server Groq Live";
        pill.className = "ai-status-pill live";
      } else if (cap.has_env_gemini) {
        pill.textContent = "✨ Server Gemini Live";
        pill.className = "ai-status-pill live";
      } else if (cap.has_env_openai) {
        pill.textContent = "🤖 Server OpenAI Live";
        pill.className = "ai-status-pill live";
      } else if (cap.ollama_available) {
        pill.textContent = `💻 Ollama Live (${cap.ollama_model})`;
        pill.className = "ai-status-pill live";
      } else {
        pill.textContent = "🧩 Built-In Smart AI";
        pill.className = "ai-status-pill";
      }
    }).catch(() => {});

    if (btnTest) {
      btnTest.addEventListener("click", async () => {
        syncVisibility();
        btnTest.disabled = true;
        pill.textContent = "⏳ Testing...";
        pill.className = "ai-status-pill";
        try {
          const resp = await fetch("/api/amongus/test-ai", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              provider: sel.value,
              api_key: keyInp.value.trim(),
              ollama_url: olInp.value.trim(),
            }),
          });
          const res = await resp.json();
          if (res.ok) {
            pill.textContent = `✅ ${res.provider.toUpperCase()} (${res.ms}ms)`;
            pill.className = "ai-status-pill live";
            hint.textContent = `Connected to ${res.model}! Bots will read live chat & private sightings and respond in real time.`;
          } else {
            pill.textContent = "❌ Not Connected";
            pill.className = "ai-status-pill err";
            hint.textContent = res.error || "Could not connect — falling back cleanly to Built-In Smart AI.";
          }
        } catch (err) {
          pill.textContent = "❌ Error";
          pill.className = "ai-status-pill err";
          hint.textContent = String(err);
        } finally {
          btnTest.disabled = false;
        }
      });
    }
  }

  _renderLobby(st) {
    $("lobby-join-box").classList.add("hidden");
    $("lobby-room-box").classList.remove("hidden");
    $("room-code-val").textContent = st.code;

    const isHost = st.host_id === st.you_id;
    $("btn-start-game").classList.toggle("hidden", !isHost);
    $("lobby-wait-msg").classList.toggle("hidden", isHost);

    const seats = $("lobby-seats");
    seats.innerHTML = "";
    for (const p of st.players || []) {
      const d = document.createElement("div");
      d.className = "seat-chip";
      d.innerHTML = `<span class="seat-dot" style="background:${COLOR_HEX[p.color] || "#ef4444"}"></span>${p.name}${p.id === st.host_id ? " ★" : ""}${p.id === st.you_id ? t("youSuffix") : ""}`;
      seats.appendChild(d);
    }
    const botFill = Math.max(0, (st.config?.total_players || 8) - (st.players || []).length);
    if (botFill > 0) {
      const b = document.createElement("div");
      b.className = "seat-chip";
      b.style.borderStyle = "dashed"; b.style.color = "#94a3b8";
      b.textContent = t("botFillText", botFill);
      seats.appendChild(b);
    }

    // Sync sliders/selects & lock for non-hosts
    const c = st.config || {};
    $("cfg-total-p").value = c.total_players ?? 8; $("lbl-total-p").textContent = c.total_players ?? 8;
    $("cfg-imp-cnt").value = String(c.impostor_count ?? 1); $("lbl-imp-cnt").textContent = c.impostor_count ?? 1;
    this._populateImpostorPickers(st.players || [], true);
    $("cfg-bot-intel").value = c.bot_intelligence || "smart";
    const cv = Number(c.crew_vision ?? 1.10);
    const iv = Number(c.impostor_vision ?? 1.35);
    $("cfg-crew-vis").value = cv; $("lbl-crew-vis").textContent = `${cv.toFixed(2)}x`;
    $("cfg-imp-vis").value = iv; $("lbl-imp-vis").textContent = `${iv.toFixed(2)}x`;
    $("cfg-kill-cd").value = c.kill_cooldown ?? 22.5; $("lbl-kill-cd").textContent = `${c.kill_cooldown ?? 22.5}s`;
    $("cfg-kill-dist").value = c.kill_distance || "medium";
    $("cfg-speed").value = c.player_speed ?? 1.25; $("lbl-speed").textContent = `${c.player_speed ?? 1.25}x`;
    $("cfg-tasks").value = c.num_tasks ?? 5; $("lbl-tasks").textContent = c.num_tasks ?? 5;
    $("cfg-sh-dur").value = c.shift_duration ?? 25; $("lbl-sh-dur").textContent = `${c.shift_duration ?? 25}s`;
    $("cfg-sh-cd").value = c.shift_cooldown ?? 22; $("lbl-sh-cd").textContent = `${c.shift_cooldown ?? 22}s`;
    $("cfg-disc").value = c.discussion_time ?? 20; $("lbl-disc").textContent = `${c.discussion_time ?? 20}s`;
    $("cfg-vote").value = c.voting_time ?? 45; $("lbl-vote").textContent = `${c.voting_time ?? 45}s`;
    $("cfg-shapeshifter").checked = c.shapeshifter_enabled !== false;
    $("cfg-confirm-ejects").checked = c.confirm_ejects !== false;
    $("cfg-visual-tasks").checked = c.visual_tasks !== false;

    for (const id of ["cfg-total-p", "cfg-imp-cnt", "cfg-imp-pick", "cfg-imp-pick-2", "cfg-bot-intel", "cfg-crew-vis", "cfg-imp-vis", "cfg-kill-cd", "cfg-kill-dist", "cfg-speed", "cfg-tasks", "cfg-sh-dur", "cfg-sh-cd", "cfg-disc", "cfg-vote", "cfg-shapeshifter", "cfg-confirm-ejects", "cfg-visual-tasks"]) {
      $(id).disabled = !isHost || (id === "cfg-imp-pick-2" && Number(c.impostor_count ?? 1) < 2);
    }
    this._renderColorPicker();
    if (Array.isArray(c.bot_roster) && c.bot_roster.length && !isHost) {
      for (const item of c.bot_roster) {
        if (item.color && item.name) this.customBotNames[item.color] = item.name;
      }
    }
    this._renderBotRenameGrid();
  }

  _wireUI() {
    const toggleLang = () => {
      const next = getLang() === "zh" ? "en" : "zh";
      setLang(next);
      this._applyLanguage();
      this._send({ action: "set_lang", lang: next });
    };
    $("btn-lang-lobby").addEventListener("click", toggleLang);
    $("btn-lang-hud").addEventListener("click", toggleLang);
    if ($("btn-lang-meeting")) $("btn-lang-meeting").addEventListener("click", toggleLang);

    const onGfxChange = (e) => {
      this.renderer.setQuality(e.target.value);
      this._syncGfxSelectors();
      this._toast(t("toastGfx", t(`gfx_${e.target.value}`)), false, 1.8);
    };
    $("sel-gfx-lobby").addEventListener("change", onGfxChange);
    $("sel-gfx-hud").addEventListener("change", onGfxChange);

    const toggleMute = () => {
      sfx.muted = !sfx.muted;
      if ($("btn-mute-lobby")) $("btn-mute-lobby").textContent = sfx.muted ? t("soundOff") : t("soundOn");
      if ($("btn-mute-hud")) $("btn-mute-hud").textContent = sfx.muted ? t("soundOff") : t("soundOn");
    };
    $("btn-mute-lobby").addEventListener("click", toggleMute);
    $("btn-mute-hud").addEventListener("click", toggleMute);

    const toggleTts = () => {
      this.ttsEnabled = !this.ttsEnabled;
      localStorage.setItem("au_tts", this.ttsEnabled ? "1" : "0");
      if (!this.ttsEnabled) this._stopTts();
      this._syncTtsButtons();
    };
    for (const id of ["btn-tts-lobby", "btn-tts-hud", "btn-tts-meeting"]) {
      if ($(id)) $(id).addEventListener("click", toggleTts);
    }

    // Authentic Left-Edge Collapsible "Tasks" Tab + Top-Right Settings Gear Popover!
    if ($("btn-tasks-tab")) {
      $("btn-tasks-tab").addEventListener("click", () => {
        $("au-tasks-drawer")?.classList.toggle("collapsed");
        sfx.click();
      });
    }
    if ($("btn-hud-settings")) {
      $("btn-hud-settings").addEventListener("click", () => {
        $("hud-settings-pop")?.classList.toggle("hidden");
        sfx.click();
      });
    }
    if ($("btn-toggle-radar")) {
      $("btn-toggle-radar").addEventListener("click", () => {
        $("hud-minimap-wrap")?.classList.toggle("hidden");
        sfx.click();
      });
    }

    // Pre-Match Bot Color Renamer Quick Buttons ("Use Colors" / "Reset")
    if ($("btn-bots-use-colors")) {
      $("btn-bots-use-colors").addEventListener("click", () => {
        const lang = getLang();
        for (const c of CREW_COLORS) {
          this.customBotNames[c.id] = lang === "zh" ? tColor(c.id, c.name) : c.name;
        }
        this._saveBotNamesLocal();
        this._renderBotRenameGrid(true);
        this._populateImpostorPickers(this.state?.players || []);
        this._syncBotConfigToServer();
      });
    }
    if ($("btn-bots-reset")) {
      $("btn-bots-reset").addEventListener("click", () => {
        this.customBotNames = {};
        try { localStorage.removeItem("au_bot_names_v2"); } catch (_) {}
        this._renderBotRenameGrid(true);
        this._populateImpostorPickers(this.state?.players || []);
        this._syncBotConfigToServer();
      });
    }

    // Live slider labels + sync to server when inside lobby
    const pushCfg = (ev) => {
      const srcId = ev?.target?.id || "";
      $("lbl-total-p").textContent = $("cfg-total-p").value;
      $("lbl-imp-cnt").textContent = $("cfg-imp-cnt").value;
      if (srcId === "cfg-total-p") {
        this._renderBotRenameGrid();
        this._populateImpostorPickers(this.state?.players || [], false);
      }
      const twoImps = Number($("cfg-imp-cnt").value) >= 2;
      const isHost = !this.state || this.state.host_id === this.state.you_id;
      $("cfg-imp-pick-2").disabled = !isHost || !twoImps;
      if ($("row-imp-pick-2")) $("row-imp-pick-2").style.opacity = twoImps ? "1" : "0.48";
      $("lbl-crew-vis").textContent = `${Number($("cfg-crew-vis").value).toFixed(2)}x`;
      $("lbl-imp-vis").textContent = `${Number($("cfg-imp-vis").value).toFixed(2)}x`;
      $("lbl-kill-cd").textContent = `${$("cfg-kill-cd").value}s`;
      $("lbl-speed").textContent = `${$("cfg-speed").value}x`;
      $("lbl-tasks").textContent = $("cfg-tasks").value;
      $("lbl-sh-dur").textContent = `${$("cfg-sh-dur").value}s`;
      $("lbl-sh-cd").textContent = `${$("cfg-sh-cd").value}s`;
      $("lbl-disc").textContent = `${$("cfg-disc").value}s`;
      $("lbl-vote").textContent = `${$("cfg-vote").value}s`;
      if (this.state && this.state.phase === "lobby" && this.state.host_id === this.state.you_id) {
        const cfg = this._collectConfig();
        if (this.state.config) Object.assign(this.state.config, cfg);
        this._send({ action: "configure", ...cfg });
      }
    };
    for (const id of ["cfg-total-p", "cfg-imp-cnt", "cfg-imp-pick", "cfg-imp-pick-2", "cfg-bot-intel", "cfg-crew-vis", "cfg-imp-vis", "cfg-kill-cd", "cfg-kill-dist", "cfg-speed", "cfg-tasks", "cfg-sh-dur", "cfg-sh-cd", "cfg-disc", "cfg-vote", "cfg-shapeshifter", "cfg-confirm-ejects", "cfg-visual-tasks"]) {
      $(id).addEventListener("input", pushCfg);
      $(id).addEventListener("change", pushCfg);
    }

    const myName = () => {
      const n = $("inp-name").value.trim() || "Wreavo";
      localStorage.setItem("pk_name", n);
      return n;
    };

    $("btn-quick-play").addEventListener("click", () => {
      this._connect(() => {
        this._send({ action: "create_room", name: myName(), color: this.myColor, config: this._collectConfig(), auto_start: true });
      });
    });
    $("btn-create-room").addEventListener("click", () => {
      this._connect(() => {
        this._send({ action: "create_room", name: myName(), color: this.myColor, config: this._collectConfig() });
      });
    });
    $("btn-join-room").addEventListener("click", () => {
      const code = $("inp-code").value.trim().toUpperCase();
      if (!code) return this._toast(t("toastEnterCode"), true);
      this._connect(() => this._send({ action: "join_room", code, name: myName(), color: this.myColor }));
    });
    $("btn-copy-code").addEventListener("click", async () => {
      if (!this.state) return;
      try { await navigator.clipboard.writeText(this.state.code); this._toast(t("toastCopied")); } catch (_) {}
    });
    $("btn-start-game").addEventListener("click", () => {
      // Push latest saved bot names right before launch so they always persist across every game!
      this._syncBotConfigToServer();
      this._send({ action: "start_match" });
    });
    const leaveAll = () => {
      this.intentionalLeave = true;
      if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
      this._send({ action: "leave_room" });
      if (this.ws) { try { this.ws.close(); } catch (_) {} this.ws = null; }
      if (this.keepalive) { clearInterval(this.keepalive); this.keepalive = null; }
      this.state = null;
      this._closeAllModals();
      $("lobby-join-box").classList.remove("hidden");
      $("lobby-room-box").classList.add("hidden");
      $("lobby-overlay").classList.remove("hidden");
      $("game-hud").classList.add("hidden");
      $("meeting-modal").classList.add("hidden");
      $("splash-overlay").classList.add("hidden");
    };
    // Instant sync / reconnect if user switches browser tabs or Wi-Fi comes back!
    window.addEventListener("online", () => {
      if (!this.intentionalLeave && this.state?.code && this.state?.you_id && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) {
        this._connect(() => this._send({ action: "rejoin_room", code: this.state.code, player_id: this.state.you_id }));
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && this.state?.code && this.state?.you_id) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this._send({ action: "sync_state" });
        } else if (!this.intentionalLeave) {
          this._connect(() => this._send({ action: "rejoin_room", code: this.state.code, player_id: this.state.you_id }));
        }
      }
    });
    $("btn-leave-lobby").addEventListener("click", leaveAll);
    $("btn-hud-leave").addEventListener("click", leaveAll);
    $("btn-play-again").addEventListener("click", () => this._send({ action: "return_lobby" }));

    // In-Game Action Buttons + Clickable Bottom Minimap + Meeting Map Button!
    $("btn-hud-map").addEventListener("click", () => this._toggleMapModal("map"));
    $("hud-minimap-wrap").addEventListener("click", () => this._toggleMapModal("map"));
    if ($("btn-meeting-map")) $("btn-meeting-map").addEventListener("click", () => this._toggleMapModal("meeting_map"));
    $("btn-act-sab").addEventListener("click", () => this._toggleMapModal("sab_map"));

    // Click DIRECTLY on rooms on the Transparent Sabotage Blueprint!
    // - Clicking Electrical, Reactor, or O2 opens the crisp 2-option menu (Close Doors vs Sabotage Lights/Reactor/O2)!
    // - Clicking any of the other 11 rooms (or any [✕] icon) immediately closes that room's doors!
    const SAB_DUAL_ROOMS = {
      Electrical: { sab: "lights",  ico: "⚡", en: "Sabotage Lights",  zh: "破坏照明 (停电)" },
      Reactor:    { sab: "reactor", ico: "☢️", en: "Sabotage Reactor", zh: "破坏反应堆" },
      O2:         { sab: "o2",      ico: "💨", en: "Sabotage O2",      zh: "破坏氧气" },
    };
    this._openSabRoomChoice = (roomName, stageX, stageY) => {
      const pop = $("sab-room-choice");
      if (!pop || !this.state) return;
      const spec = SAB_DUAL_ROOMS[roomName];
      if (!spec) return;
      const lang = getLang();
      const dcd = Math.ceil((this.state.door_cds || {})[roomName] || 0);
      const sabActive = Boolean(this.state.sabotage);
      const scd = Math.ceil(this.state.sabotage_cd || 0);
      const doorLbl = lang === "zh" ? "🚪 关闭房门" : "🚪 Close Doors";
      const sabLbl = `${spec.ico} ${lang === "zh" ? spec.zh : spec.en}`;
      pop.innerHTML = `
        <div class="sab-rc-head">
          <span>${tRoom(roomName).toUpperCase()}</span>
          <button type="button" class="sab-rc-x" id="btn-sab-rc-close">✕</button>
        </div>
        <button type="button" class="sab-rc-btn door" id="btn-sab-rc-door" ${dcd > 0 ? "disabled" : ""}>
          <span>${doorLbl}</span>
          <span>${dcd > 0 ? `${dcd}s` : ""}</span>
        </button>
        <button type="button" class="sab-rc-btn sab" id="btn-sab-rc-main" ${(sabActive || scd > 0) ? "disabled" : ""}>
          <span>${sabLbl}</span>
          <span>${sabActive ? (lang === "zh" ? "进行中" : "ACTIVE") : (scd > 0 ? `${scd}s` : "")}</span>
        </button>`;
      const stage = pop.parentElement;
      const sw = stage ? stage.clientWidth : 900;
      const sh = stage ? stage.clientHeight : 560;
      const px = Math.max(12, Math.min(sw - 235, stageX - 105));
      const py = Math.max(12, Math.min(sh - 135, stageY - 60));
      pop.style.left = `${px}px`;
      pop.style.top = `${py}px`;
      pop.classList.remove("hidden");
      $("btn-sab-rc-close").addEventListener("click", () => pop.classList.add("hidden"));
      $("btn-sab-rc-door").addEventListener("click", () => {
        if (((this.state?.door_cds || {})[roomName] || 0) <= 0) {
          this._send({ action: "close_doors", room: roomName });
          sfx.door();
        }
        pop.classList.add("hidden");
      });
      $("btn-sab-rc-main").addEventListener("click", () => {
        if (this.state && !this.state.sabotage && (this.state.sabotage_cd || 0) <= 0) {
          this._send({ action: "sabotage", kind: spec.sab });
          this._closeAllModals();
        }
        pop.classList.add("hidden");
      });
    };

    $("skeld-map-canvas").addEventListener("click", (e) => {
      if (this.activeModal !== "sab_map" || this.state?.you_role !== "impostor" || !this.mapData) return;
      const pop = $("sab-room-choice");
      const c = e.currentTarget, rect = c.getBoundingClientRect();
      const stageRect = c.parentElement ? c.parentElement.getBoundingClientRect() : rect;
      const stageX = e.clientX - stageRect.left;
      const stageY = e.clientY - stageRect.top;
      const cx = (e.clientX - rect.left) * (c.width / rect.width);
      const cy = (e.clientY - rect.top) * (c.height / rect.height);
      const wx = (cx / c.width) * this.mapData.w;
      const wy = (cy / c.height) * this.mapData.h;

      // 1. Check if clicked inside Electrical, Reactor, or O2 -> ALWAYS show the 2 options (Close Doors vs Sabotage)!
      for (const z of this.mapData.zones.slice(0, 14)) {
        if (wx >= z.x && wx <= z.x + z.w && wy >= z.y && wy <= z.y + z.h) {
          if (SAB_DUAL_ROOMS[z.room]) {
            this._openSabRoomChoice(z.room, stageX, stageY);
            return;
          }
          if (pop) pop.classList.add("hidden");
          if ((this.mapData.door_rooms || {})[z.room] && ((this.state.door_cds || {})[z.room] || 0) <= 0) {
            this._send({ action: "close_doors", room: z.room });
            sfx.door();
          }
          return;
        }
      }

      // 2. Check circular icon hitboxes (for icons near room edges)
      for (const hb of this._sabMapHitboxes || []) {
        if (Math.hypot(cx - hb.x, cy - hb.y) <= hb.r) {
          if (SAB_DUAL_ROOMS[hb.room]) {
            this._openSabRoomChoice(hb.room, stageX, stageY);
            return;
          }
          if (pop) pop.classList.add("hidden");
          if (hb.kind === "door" && ((this.state.door_cds || {})[hb.room] || 0) <= 0) {
            this._send({ action: "close_doors", room: hb.room });
            sfx.door();
          }
          return;
        }
      }
      if (pop) pop.classList.add("hidden");
    });
    $("btn-act-use").addEventListener("click", () => this._triggerUse());
    $("btn-act-report").addEventListener("click", () => this._send({ action: "report" }));
    $("btn-act-kill").addEventListener("click", () => this._send({ action: "kill" }));
    $("btn-act-vent").addEventListener("click", () => this._triggerVent());
    $("btn-act-shift").addEventListener("click", () => this._triggerShiftButton());

    $("btn-close-task").addEventListener("click", () => this._closeAllModals());
    $("btn-close-map").addEventListener("click", () => this._closeAllModals());
    $("btn-close-cams").addEventListener("click", () => this._closeAllModals());
    $("btn-close-shift").addEventListener("click", () => this._closeAllModals());

    // Meeting Chat, Click-to-Reply & Voting
    $("btn-cancel-reply")?.addEventListener("click", () => this._clearReplyTarget());
    $("chat-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = $("chat-input");
      const txt = inp.value.trim();
      if (!txt) return;
      const payload = { action: "chat", text: txt };
      if (this.replyTarget) {
        if (this.replyTarget.msg_id) payload.reply_to_id = this.replyTarget.msg_id;
        else if (this.replyTarget.sender_id) payload.reply_to_bot_id = this.replyTarget.sender_id;
      }
      this._send(payload);
      inp.value = "";
      this._clearReplyTarget();
      sfx.chat();
    });
    $("quick-chat-bar").querySelectorAll(".qc-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const payload = { action: "chat", text: btn.dataset.qc };
        if (this.replyTarget) {
          if (this.replyTarget.msg_id) payload.reply_to_id = this.replyTarget.msg_id;
          else if (this.replyTarget.sender_id) payload.reply_to_bot_id = this.replyTarget.sender_id;
        }
        this._send(payload);
        this._clearReplyTarget();
        sfx.chat();
      });
    });
    $("btn-skip-vote").addEventListener("click", () => {
      this.selectedVote = "skip";
      this._renderMeeting(this.state);
    });
    $("btn-confirm-vote").addEventListener("click", () => {
      if (!this.selectedVote) return;
      this._send({ action: "vote", target_id: this.selectedVote });
      sfx.voteLock();
    });

    // Click on Canvas when inside a Vent -> click directional vent arrow to travel!
    this.canvas.addEventListener("click", (e) => {
      if (this.state?.phase !== "playing" || !this.state.you_in_vent || !this.mapData) return;
      const rect = this.canvas.getBoundingClientRect();
      const wx = this.renderer.camX + (e.clientX - rect.left - this.renderer.vw * 0.5) / this.renderer.zoom;
      const wy = this.renderer.camY + (e.clientY - rect.top - this.renderer.vh * 0.5) / this.renderer.zoom;
      const curV = this.mapData.vents.find((v) => v.id === this.state.you_in_vent);
      if (!curV) return;
      for (const { dest, ax, ay } of getVentArrowLayout(curV, this.mapData.vents)) {
        if (Math.hypot(wx - ax, wy - ay) < 44) {
          this._send({ action: "vent", op: "move", vent_id: dest.id });
          sfx.vent();
          return;
        }
      }
    });
  }

  _wireInput() {
    window.addEventListener("keydown", (e) => {
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT")) return;
      if (e.code === "Escape" && this.activeModal) { e.preventDefault(); this._closeAllModals(); return; }
      if (this.state?.phase === "meeting") {
        if (e.code === "Tab") { e.preventDefault(); this._toggleMapModal("meeting_map"); }
        return;
      }
      if (this.state?.phase !== "playing") return;

      if (e.code === "Tab") { e.preventDefault(); this._toggleMapModal("map"); return; }
      if (e.code === "KeyM" && this.state.you_role === "impostor") { e.preventDefault(); this._toggleMapModal("sab_map"); return; }

      // ALLOW MOVING (WASD / Arrows) EVEN WHILE LOOKING AT THE MAP OR SABOTAGE OVERLAY!
      const isMoveKey = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code);
      const allowWalkModal = this.activeModal === "map" || this.activeModal === "sab_map";
      if (this.activeModal && !(allowWalkModal && isMoveKey)) return;

      this.keys.add(e.code);
      if (this.activeModal) return;
      if (!e.repeat) {
        if (e.code === "KeyE" || e.code === "Space") { e.preventDefault(); this._triggerUse(); }
        else if (e.code === "KeyR") { e.preventDefault(); this._send({ action: "report" }); }
        else if (e.code === "KeyQ" && this.state.you_role === "impostor") { e.preventDefault(); this._send({ action: "kill" }); }
        else if (e.code === "KeyV" && this.state.you_role === "impostor") { e.preventDefault(); this._triggerVent(); }
        else if (e.code === "KeyF" && this.state.you_role === "impostor") { e.preventDefault(); this._triggerShiftButton(); }
      }
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());
  }

  // ==================== INTERACTABLES & MODALS ====================
  _findNearestUseTarget() {
    const st = this.state;
    const m = this.mapData;
    if (!st || !m || st.you_in_vent) return null;
    const { x, y } = this.local;

    // 1. Active Sabotage Station (Reactor / O2 / Lights!)
    if (st.sabotage && st.you_alive) {
      const stations = m.sabotage_stations[st.sabotage.kind] || [];
      for (const s of stations) {
        if ((st.sabotage.fixed_ids || []).includes(s.id)) continue;
        if (Math.hypot(s.x - x, s.y - y) < 115) {
          return { kind: "sab_fix", label: t("useFixSab", tSabKind(st.sabotage.kind)), station: s };
        }
      }
    }

    // 2. Crewmate Task Console (works for living Crewmates AND Ghosts!)
    if (st.you_role === "crewmate" && st.you_tasks) {
      for (let i = 0; i < st.you_tasks.length; i++) {
        const tObj = st.you_tasks[i];
        if (tObj.done) continue;
        const step = tObj.steps[tObj.step_idx];
        if (step && Math.hypot(step.x - x, step.y - y) < 105) {
          return { kind: "task", label: tTaskTitle(tObj.title), taskIdx: i, step };
        }
      }
    }

    // 3. Security Cameras Console
    if (st.you_alive && Math.hypot(m.security_console.x - x, m.security_console.y - y) < 105) {
      return { kind: "cams", label: t("useCams") };
    }

    // 4. Admin Live Map Table
    if (st.you_alive && Math.hypot(m.admin_console.x - x, m.admin_console.y - y) < 115) {
      return { kind: "admin", label: t("useAdmin") };
    }

    // 5. Emergency Meeting Button in Cafeteria
    if (st.you_alive && Math.hypot(m.emergency.x - x, m.emergency.y - y) < 190) {
      return { kind: "emergency", label: t("useEmergency") };
    }
    return null;
  }

  _triggerUse() {
    if (this.activeModal) return;
    const tObj = this._findNearestUseTarget();
    if (!tObj) return;
    if (tObj.kind === "emergency") {
      this._send({ action: "emergency" });
    } else if (tObj.kind === "cams") {
      this._closeAllModals();
      this.activeModal = "cams";
      $("cams-modal").classList.remove("hidden");
      this._send({ action: "set_cams", active: true });
    } else if (tObj.kind === "admin") {
      this._toggleMapModal("admin");
    } else if (tObj.kind === "task") {
      this._closeAllModals();
      this.activeModal = "task";
      $("task-modal-title").textContent = tTaskStep(tObj.step) || tObj.label;
      $("task-modal").classList.remove("hidden");
      this.taskCleanup = mountTaskMiniGame(
        $("task-modal-body"),
        tObj.step,
        () => {
          this._send({ action: "complete_task", task_idx: tObj.taskIdx });
          this._closeAllModals();
        },
        (visKind) => this._send({ action: "visual_task", active: visKind })
      );
    } else if (tObj.kind === "sab_fix") {
      this._closeAllModals();
      this.activeModal = "sab_fix";
      this.activeSabStation = tObj.station;
      $("task-modal-title").textContent = tSabStation(tObj.station.label);
      $("task-modal").classList.remove("hidden");
      this.sabPanelCtrl = mountSabotageFixPanel(
        $("task-modal-body"),
        this.state.sabotage,
        tObj.station,
        (payload) => this._send(payload),
        () => this._closeAllModals()
      );
    }
  }

  _triggerVent() {
    if (!this.state || !this.mapData) return;
    if (this.state.you_in_vent) {
      this._send({ action: "vent", op: "exit" });
    } else {
      this._send({ action: "vent", op: "enter" });
    }
  }

  _triggerShiftButton() {
    if (!this.state) return;
    if (this.state.you_shifted_as) {
      this._send({ action: "shapeshift", target_id: null });
      return;
    }
    if ((this.state.my_shift_cd || 0) > 0) return;
    this._closeAllModals();
    this.activeModal = "shift";
    const wheel = $("shift-wheel");
    wheel.innerHTML = "";
    for (const p of this.state.roster || []) {
      if (!p.alive || p.id === this.state.you_id) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "shift-pick";
      b.innerHTML = `<span class="vc-avatar" style="background:${COLOR_HEX[p.color] || "#ef4444"}"></span><span>${p.name}</span>`;
      b.addEventListener("click", () => {
        this._send({ action: "shapeshift", target_id: p.id });
        this._closeAllModals();
      });
      wheel.appendChild(b);
    }
    $("shift-modal").classList.remove("hidden");
  }

  _toggleMapModal(mode) {
    if (this.activeModal === mode) { this._closeAllModals(); return; }
    this._closeAllModals();
    this.activeModal = mode;
    const modal = $("map-modal");
    modal.classList.remove("hidden");
    // Transparent over live gameplay (just like real Among Us!); subtly dimmed only during meetings/admin
    modal.classList.toggle("dim-bg", mode === "meeting_map" || mode === "admin");

    const titleEl = $("map-modal-title");
    const lang = getLang();
    if (mode === "meeting_map" || mode === "admin") {
      titleEl.classList.remove("hidden");
      titleEl.textContent = mode === "admin"
        ? t("mapTitleAdmin")
        : (lang === "zh" ? "🗺️ 骷髅飞船地图 — 你开会前最后所在位置" : "🗺️ THE SKELD — YOUR LAST LOCATION BEFORE MEETING");
    } else {
      // Pure authentic transparent Among Us map/sabotage HUD (no bulky title bar!)
      titleEl.classList.add("hidden");
    }

    const sabBox = $("sabotage-controls");
    if (mode === "sab_map" && this.state?.you_role === "impostor") {
      sabBox.classList.remove("hidden");
      this._renderSabotageButtons();
    } else {
      sabBox.classList.add("hidden");
    }
    this._drawSkeldMapOverlay();
  }

  _renderSabotageButtons() {
    const box = $("sabotage-controls");
    const lang = getLang();
    box.innerHTML = `<div class="sab-map-hint">${
      lang === "zh"
        ? "边走边破坏！点击任意房间关门 · 点击【电力室 / 反应堆 / 氧气室】可选择关门或破坏"
        : "Move freely while open! Click any room to close doors · Click Electrical / Reactor / O2 for Doors or Sabotage"
    }</div>`;
  }

  _drawSkeldMapOverlay() {
    if (!this.mapData) return;
    const c = $("skeld-map-canvas");
    const ctx = c.getContext("2d");
    const sx = c.width / this.mapData.w;
    const sy = c.height / this.mapData.h;
    const isSab = this.activeModal === "sab_map";

    // 100% TRANSPARENT REAL AMONG US BLUEPRINT CANVAS!
    ctx.clearRect(0, 0, c.width, c.height);

    const hallFill = isSab ? "rgba(252, 165, 165, 0.68)" : "rgba(196, 216, 255, 0.74)";
    const roomFill = isSab ? "rgba(185, 28, 28, 0.80)" : "rgba(26, 74, 232, 0.80)";
    const closedFill = "rgba(127, 29, 29, 0.92)";

    const traceRoomShape = (z) => {
      const x = z.x * sx, y = z.y * sy, w = z.w * sx, h = z.h * sy;
      const chamferRooms = new Set(["Cafeteria", "Reactor", "Shields", "Weapons", "Navigation", "O2", "Security", "MedBay"]);
      ctx.beginPath();
      if (chamferRooms.has(z.room)) {
        const ch = Math.min(w, h) * 0.16;
        ctx.moveTo(x + ch, y);
        ctx.lineTo(x + w - ch, y);
        ctx.lineTo(x + w, y + ch);
        ctx.lineTo(x + w, y + h - ch);
        ctx.lineTo(x + w - ch, y + h);
        ctx.lineTo(x + ch, y + h);
        ctx.lineTo(x, y + h - ch);
        ctx.lineTo(x, y + ch);
        ctx.closePath();
      } else {
        ctx.rect(x, y, w, h);
      }
    };

    // 1. Translucent Hallways with crisp white outer border
    ctx.lineJoin = "round";
    for (const z of this.mapData.zones.slice(14)) {
      const x = z.x * sx, y = z.y * sy, w = z.w * sx, h = z.h * sy;
      ctx.fillStyle = hallFill;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
      ctx.lineWidth = 3.2;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    }

    // 2. Translucent Royal-Blue (or Crimson Sabotage) Rooms with crisp white outlines!
    for (const z of this.mapData.zones.slice(0, 14)) {
      const isClosed = isSab && Boolean((this.state?.closed_doors || {})[z.room]);
      traceRoomShape(z);
      ctx.fillStyle = isClosed ? closedFill : roomFill;
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // 3. Authentic Bold White Black-Outlined Room Labels (EXACT match to real Among Us!)
    ctx.font = "900 17px 'Plus Jakarta Sans', 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const z of this.mapData.zones.slice(0, 14)) {
      const rx = (z.x + z.w * 0.5) * sx;
      const ry = (z.y + z.h * 0.5) * sy;
      const rLbl = tRoom(z.name);
      const labelY = isSab ? (ry - 16) : ry;
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 4.5;
      ctx.strokeText(rLbl, rx, labelY);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(rLbl, rx, labelY);

      // Admin Map Live Crew Blobs!
      if (this.activeModal === "admin" && this.state?.admin_counts) {
        const cnt = this.state.admin_counts[z.room] || 0;
        if (cnt > 0) {
          ctx.font = "900 15px 'JetBrains Mono', monospace";
          ctx.strokeStyle = "#000"; ctx.lineWidth = 4;
          ctx.strokeText(`👤 ×${cnt}`, rx, ry + 20);
          ctx.fillStyle = "#4ade80";
          ctx.fillText(`👤 ×${cnt}`, rx, ry + 20);
          ctx.font = "900 17px 'Plus Jakarta Sans', 'Microsoft YaHei', sans-serif";
        }
      }
    }

    // 4. SABOTAGE OVERLAY ICONS ON ROOMS (Door [✕] on all 14 rooms + Dual Badge on Electrical / Reactor / O2!)
    this._sabMapHitboxes = [];
    if (isSab && this.state?.you_role === "impostor") {
      const st = this.state;
      const sabDisabled = Boolean(st.sabotage) || (st.sabotage_cd || 0) > 0;
      const sabCd = Math.ceil(st.sabotage_cd || 0);
      const dualIcons = { Electrical: "⚡", Reactor: "☢️", O2: "💨" };

      const drawCircleBtn = (bx, by, r, bg, border, ico, cdNum, disabled) => {
        ctx.save();
        ctx.globalAlpha = disabled ? 0.50 : 1.0;
        ctx.fillStyle = bg;
        ctx.strokeStyle = border;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = `900 ${Math.round(r * 0.92)}px 'Plus Jakarta Sans', sans-serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(cdNum > 0 ? String(cdNum) : ico, bx, by + 1);
        ctx.restore();
      };

      for (const z of this.mapData.zones.slice(0, 14)) {
        if (!(this.mapData.door_rooms || {})[z.room]) continue;
        const cx = (z.x + z.w * 0.5) * sx;
        const cy = (z.y + z.h * 0.5) * sy + 12;
        const dcd = Math.ceil((st.door_cds || {})[z.room] || 0);
        const isClosed = Boolean((st.closed_doors || {})[z.room]);
        const dualIco = dualIcons[z.room];
        if (dualIco) {
          // Show BOTH Door [✕] and Sabotage icon side-by-side inside Electrical / Reactor / O2!
          drawCircleBtn(cx - 18, cy, 15, isClosed ? "#991b1b" : "#1e293b", "#fca5a5", "✕", dcd, dcd > 0);
          drawCircleBtn(cx + 18, cy, 16, z.room === "Electrical" ? "#b45309" : "#991b1b", "#fde047", dualIco, sabCd, sabDisabled);
          this._sabMapHitboxes.push({ kind: "dual", room: z.room, x: cx - 18, y: cy, r: 22 });
          this._sabMapHitboxes.push({ kind: "dual", room: z.room, x: cx + 18, y: cy, r: 22 });
        } else {
          drawCircleBtn(cx, cy, 15, isClosed ? "#991b1b" : "#1e293b", isClosed ? "#fca5a5" : "#ffffff", "✕", dcd, dcd > 0);
          this._sabMapHitboxes.push({ kind: "door", room: z.room, x: cx, y: cy, r: 22 });
        }
      }
    }

    // 5. Authentic Yellow (!) Exclamation Task Markers (EXACT match to real Among Us!)
    if (this.state?.you_role === "crewmate" && !isSab) {
      for (const tk of this.state.you_tasks || []) {
        if (tk.done) continue;
        const step = tk.steps[tk.step_idx];
        if (!step) continue;
        const tx = step.x * sx, ty = step.y * sy;
        ctx.save();
        ctx.fillStyle = "rgba(250, 204, 21, 0.88)";
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(tx, ty, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#fef08a";
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 2.5;
        ctx.font = "900 22px 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.strokeText("!", tx, ty + 1);
        ctx.fillText("!", tx, ty + 1);
        ctx.restore();
      }
    }

    // 6. Red Sabotage Alert Pins when Sabotage is active!
    if (this.state?.sabotage) {
      for (const s of this.mapData.sabotage_stations[this.state.sabotage.kind] || []) {
        if ((this.state.sabotage.fixed_ids || []).includes(s.id)) continue;
        const ax = s.x * sx, ay = s.y * sy;
        ctx.save();
        ctx.fillStyle = "rgba(239, 68, 68, 0.92)";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(ax, ay, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 18px 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("!", ax, ay + 1);
        ctx.restore();
      }
    }

    // 7. Cute Mini Crewmate Icon showing YOUR Live Position (or Last Pre-Meeting Position)!
    const meetLast = this.activeModal === "meeting_map"
      ? (this.state?.meeting?.my_last_pos || this.lastPreMeetingPos || this.local)
      : this.local;
    const px = meetLast.x * sx, py = meetLast.y * sy;
    const myHex = COLOR_HEX[this.myColor] || "#38bdf8";
    ctx.save();
    // Mini backpack
    ctx.fillStyle = myHex; ctx.strokeStyle = "#000000"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(px - 13, py - 7, 6, 12, 3); ctx.fill(); ctx.stroke();
    // Mini crewmate head/body
    ctx.beginPath(); ctx.roundRect(px - 9, py - 12, 18, 20, 7); ctx.fill(); ctx.stroke();
    // Mini light-blue visor
    ctx.fillStyle = "#bae6fd";
    ctx.beginPath(); ctx.roundRect(px - 1, py - 8, 11, 7, 3); ctx.fill(); ctx.stroke();
    ctx.restore();

    if (this.activeModal === "meeting_map") {
      const lbl = getLang() === "zh"
        ? `📍 上次位置${meetLast.room ? ` (${tRoom(meetLast.room)})` : ""}`
        : `📍 LAST LOCATION${meetLast.room ? ` (${tRoom(meetLast.room)})` : ""}`;
      ctx.font = "900 12px 'Plus Jakarta Sans', 'Microsoft YaHei', sans-serif";
      const tw = ctx.measureText(lbl).width + 14;
      const by = py + 16;
      ctx.fillStyle = "rgba(2, 132, 199, 0.95)";
      ctx.strokeStyle = "#e0f2fe"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(px - tw * 0.5, by, tw, 22, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(lbl, px, by + 11);
    }
  }

  _closeAllModals() {
    if (this.taskCleanup) { try { this.taskCleanup(); } catch (_) {} this.taskCleanup = null; }
    if (this.activeModal === "cams") this._send({ action: "set_cams", active: false });
    this.sabPanelCtrl = null;
    this.activeSabStation = null;
    this.activeModal = null;
    $("task-modal").classList.add("hidden");
    $("map-modal").classList.add("hidden");
    $("cams-modal").classList.add("hidden");
    $("shift-modal").classList.add("hidden");
    if ($("sab-room-choice")) $("sab-room-choice").classList.add("hidden");
    if ($("hud-settings-pop")) $("hud-settings-pop").classList.add("hidden");
  }

  // ==================== MEETINGS, ROLE INTRO, EJECTION & VICTORY ====================
  _renderRoleIntro(st) {
    const isImp = st.you_role === "impostor";
    const ssTag = isImp && st.config?.shapeshifter_enabled ? t("introSS") : "";
    $("splash-title").textContent = isImp ? `${t("introImp")}${ssTag}` : t("introCrew");
    $("splash-title").className = `splash-title ${isImp ? "imp" : "crew"}`;
    const nImps = st.config?.impostor_count || 1;
    $("splash-sub").textContent = isImp ? t("introSubImp") : t("introSubCrew", nImps);
    const extra = $("splash-extra");
    extra.innerHTML = "";
    if (isImp) {
      const partners = (st.roster || []).filter((p) => p.role === "impostor" && p.id !== st.you_id);
      for (const pt of partners) {
        const chip = document.createElement("div");
        chip.className = "seat-chip";
        chip.style.borderColor = "#ef4444";
        chip.innerHTML = `<span class="seat-dot" style="background:${COLOR_HEX[pt.color] || "#ef4444"}"></span>${t("partnerBanner")} <b style="color:#f87171">${pt.name}</b>`;
        extra.appendChild(chip);
      }
    }
    $("splash-actions").classList.add("hidden");
    $("splash-overlay").classList.remove("hidden");
  }

  _renderMeeting(st) {
    const m = st.meeting;
    if (!m) return;
    $("meeting-title").textContent = m.kind === "body"
      ? t("meetingBodyTitle", tRoom(m.body_room || "THE SKELD").toUpperCase(), m.victim_name)
      : t("meetingEmergTitle", m.reporter_name.toUpperCase());
    const aiBadge = $("meeting-ai-badge");
    if (aiBadge && st.ai_active) {
      if (st.ai_active.live) {
        const prov = String(st.ai_active.provider || "").toUpperCase();
        if (st.ai_active.error) {
          aiBadge.textContent = `⚠️ ${prov} ERR`;
          aiBadge.className = "ai-status-pill err";
          aiBadge.title = `Live AI error: ${st.ai_active.error}`;
        } else {
          const cnt = st.ai_active.count ? ` (${st.ai_active.count})` : "";
          aiBadge.textContent = `⚡ LIVE ${prov}${cnt}`;
          aiBadge.className = "ai-status-pill live";
          aiBadge.title = `Real-time LLM: ${st.ai_active.model || prov} (${st.ai_active.count || 0} live replies)`;
        }
      } else {
        aiBadge.textContent = "🧠 Built-In Smart AI";
        aiBadge.className = "ai-status-pill";
        aiBadge.title = "Built-in deduction engine (paste a free Groq/Gemini key in Lobby for Live LLM!)";
      }
    }
    this._updateMeetingTimer();

    const partnerBanner = $("meeting-partner-banner");
    if (partnerBanner) {
      if (st.you_role === "impostor") {
        const partners = (st.roster || []).filter((p) => p.role === "impostor" && p.id !== st.you_id);
        partnerBanner.classList.remove("hidden");
        if (partners.length > 0) {
          partnerBanner.innerHTML = `<span>${t("partnerBanner")}</span>` + partners.map((pt) =>
            `<span style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:4px;background:rgba(15,23,42,0.72);border:1px solid #ef4444;color:#f87171;">
              <span class="seat-dot" style="background:${COLOR_HEX[pt.color] || "#ef4444"}"></span>${pt.name}${!pt.alive ? ` (${t("tagDead")})` : ""}
            </span>`
          ).join("");
        } else {
          partnerBanner.innerHTML = `<span>${t("soloImpBanner")}</span>`;
        }
      } else {
        partnerBanner.classList.add("hidden");
      }
    }

    const votedSet = new Set(m.voted_ids || []);
    const grid = $("vote-grid");
    grid.innerHTML = "";
    for (const p of st.roster || []) {
      const card = document.createElement("div");
      const isSel = this.selectedVote === p.id || m.my_vote === p.id;
      const isImpMate = st.you_role === "impostor" && p.role === "impostor";
      const isPartner = isImpMate && p.id !== st.you_id;
      card.className = `vote-card${!p.alive ? " dead" : ""}${isImpMate ? " imp-partner" : ""}${isSel ? " selected" : ""}`;
      card.innerHTML = `
        <div class="vc-left">
          <div class="vc-avatar" style="background:${COLOR_HEX[p.color] || "#ef4444"}"></div>
          <div>
            <div class="vc-name" style="color:${isImpMate ? "#f87171" : "#f8fafc"}">${p.name}${p.id === st.you_id ? t("youSuffix") : ""}</div>
            ${!p.alive ? `<div style="font-size:10px;color:#ef4444;font-weight:800;">${t("tagDead")}</div>` : ""}
          </div>
        </div>
        <div style="display:flex; gap:4px; flex-wrap:wrap; justify-content:flex-end; align-items:center;">
          ${isPartner ? `<span class="vc-tag imp-partner">${t("tagPartner")}</span>` : (isImpMate ? `<span class="vc-tag imp-partner">${t("tagImp")}</span>` : "")}
          ${p.id === m.reporter_id ? '<span class="vc-tag reporter">📢</span>' : ""}
          ${votedSet.has(p.id) ? `<span class="vc-tag voted">${t("tagVoted")}</span>` : ""}
          ${p.alive && p.id !== st.you_id ? `<button type="button" class="vc-reply-ico" data-reply-pid="${p.id}" title="Reply directly to ${p.name}">↩</button>` : ""}
        </div>`;
      const repBtn = card.querySelector(".vc-reply-ico");
      if (repBtn) {
        repBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const lastFrom = [...(m.chat || [])].reverse().find((x) => x.sender_id === p.id);
          this._setReplyTarget({
            msg_id: lastFrom ? lastFrom.id : null,
            sender_id: p.id,
            sender_name: p.name,
            color: p.color,
            text: lastFrom ? (getLang() === "zh" ? (lastFrom.text_zh || lastFrom.text) : (lastFrom.text_en || lastFrom.text)) : "",
          });
        });
      }
      if (p.alive && st.you_alive && m.voting_open && !m.my_vote) {
        card.addEventListener("click", () => {
          this.selectedVote = p.id;
          sfx.click();
          this._renderMeeting(this.state);
        });
      }
      grid.appendChild(card);
    }

    const canVote = st.you_alive && m.voting_open && !m.my_vote;
    $("btn-skip-vote").disabled = !canVote;
    $("btn-skip-vote").style.outline = this.selectedVote === "skip" ? "3px solid #fff" : "none";
    $("btn-confirm-vote").classList.toggle("hidden", !canVote || !this.selectedVote);
    $("chat-input").disabled = !st.you_alive && false;

    // Render Live Bot & Human Chat (STRICT SINGLE-LANGUAGE EN / 中文 + LIVE TTS + TYPING INDICATOR!)
    const chat = m.chat || [];
    const lang = getLang();
    const resolveMsgText = (c) => {
      if (lang === "zh") return c.text_zh || translateChatText(c.text, "zh");
      return c.text_en || translateChatText(c.text, "en");
    };
    const digest = `${lang}|` + chat.map((c) => `${c.id}:${resolveMsgText(c)}`).join("||");
    if (digest !== this.lastChatDigest) {
      const hadMore = chat.length > this.lastChatCount && this.lastChatCount >= 0;
      if (hadMore) sfx.chat();
      this.lastChatCount = chat.length;
      this.lastChatDigest = digest;
      const log = $("chat-log");
      log.innerHTML = "";
      for (const c of chat) {
        const displayTxt = resolveMsgText(c);
        const div = document.createElement("div");
        const canReply = c.alive && c.sender_id !== st.you_id;
        div.className = `chat-msg${canReply ? " clickable-reply" : ""}`;
        div.style.borderLeftColor = COLOR_HEX[c.color] || "#64748b";

        const headRow = document.createElement("div");
        headRow.className = "cm-head-row";
        const nameDiv = document.createElement("div");
        nameDiv.className = "cm-name";
        nameDiv.style.color = COLOR_HEX[c.color] || "#f8fafc";
        nameDiv.textContent = `${c.sender_name}${!c.alive ? t("ghostTag") : ""}`;
        headRow.appendChild(nameDiv);
        if (canReply) {
          const rBtn = document.createElement("button");
          rBtn.type = "button";
          rBtn.className = "cm-reply-btn";
          rBtn.textContent = lang === "zh" ? "↩ 回复" : "↩ Reply";
          rBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            this._setReplyTarget({ msg_id: c.id, sender_id: c.sender_id, sender_name: c.sender_name, color: c.color, text: displayTxt });
          });
          headRow.appendChild(rBtn);
          div.addEventListener("click", () => {
            this._setReplyTarget({ msg_id: c.id, sender_id: c.sender_id, sender_name: c.sender_name, color: c.color, text: displayTxt });
          });
        }
        div.appendChild(headRow);

        // Quoted Reply Box rendered right behind/above your message text!
        if (c.reply_to && c.reply_to.sender_name) {
          const qt = document.createElement("div");
          qt.className = "cm-reply-quote";
          qt.style.borderLeftColor = COLOR_HEX[c.reply_to.color] || "#38bdf8";
          const qTxt = lang === "zh"
            ? (c.reply_to.text_zh || c.reply_to.text || "")
            : (c.reply_to.text_en || c.reply_to.text || "");
          const strong = document.createElement("strong");
          strong.style.color = COLOR_HEX[c.reply_to.color] || "#7dd3fc";
          strong.textContent = `↩ ${c.reply_to.sender_name}`;
          qt.appendChild(strong);
          if (qTxt) {
            const span = document.createElement("span");
            span.textContent = `: "${qTxt}"`;
            qt.appendChild(span);
          }
          div.appendChild(qt);
        }

        const bodyDiv = document.createElement("div");
        bodyDiv.textContent = displayTxt;
        div.appendChild(bodyDiv);
        log.appendChild(div);
        // Speak newly arrived messages aloud when TTS is enabled!
        if (c.id && !this.spokenChatIds.has(c.id)) {
          this.spokenChatIds.add(c.id);
          if (hadMore) this._speakChatMsg(c.sender_name, c.color, displayTxt);
        }
      }
      log.scrollTop = log.scrollHeight;
    }
    this._updateTypingIndicator();
  }

  _setReplyTarget(target) {
    this.replyTarget = target;
    const bar = $("chat-reply-bar");
    if (!bar) return;
    if (!target) {
      bar.classList.add("hidden");
      return;
    }
    const lang = getLang();
    bar.classList.remove("hidden");
    bar.style.borderLeftColor = COLOR_HEX[target.color] || "#38bdf8";
    const who = $("crb-who");
    const prev = $("crb-preview");
    if (who) {
      who.style.color = COLOR_HEX[target.color] || "#7dd3fc";
      who.textContent = lang === "zh" ? `↩ 回复 ${target.sender_name}` : `↩ Replying to ${target.sender_name}`;
    }
    if (prev) {
      prev.textContent = target.text ? `"${target.text.slice(0, 70)}"` : (lang === "zh" ? "(直接对话)" : "(direct message)");
    }
    $("chat-input")?.focus();
  }

  _clearReplyTarget() {
    this.replyTarget = null;
    $("chat-reply-bar")?.classList.add("hidden");
  }

  _updateTypingIndicator() {
    const bar = $("chat-typing-bar");
    if (!bar) return;
    const tb = this.state?.meeting?.typing_bot;
    if (tb && tb.name) {
      bar.classList.remove("hidden");
      bar.textContent = t("typingMsg", tb.name);
      bar.style.color = COLOR_HEX[tb.color] || "#94a3b8";
    } else {
      bar.classList.add("hidden");
    }
  }

  _updateMeetingTimer() {
    const m = this.state?.meeting;
    if (!m) return;
    $("meeting-timer").textContent = !m.voting_open
      ? t("discTimer", Math.ceil(m.discussion_left || 0))
      : t("voteTimer", Math.ceil(m.time_left || 0));
  }

  _renderEjection(st) {
    const ej = st.ejection || {};
    $("splash-title").textContent = t("ejectedTitle", ej.ejected_name);
    $("splash-title").className = `splash-title ${ej.was_impostor ? "imp" : "crew"}`;
    $("splash-sub").textContent = ej.text ? translateChatText(ej.text) : t("noOneEjected");
    const extra = $("splash-extra");
    extra.innerHTML = "";
    // Show crisp Vote Tally breakdown chips on the Ejection Screen!
    const rosterById = Object.fromEntries((st.roster || []).map((p) => [p.id, p]));
    const counts = ej.vote_counts || {};
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    for (const [tid, cnt] of entries) {
      const chip = document.createElement("div");
      chip.className = "seat-chip";
      if (tid === "skip") {
        chip.style.borderColor = "#f59e0b";
        chip.innerHTML = `⏭️ <b>${t("skipWord")}</b> · ${t("voteCountWord", cnt)}`;
      } else {
        const p = rosterById[tid];
        const col = p ? (COLOR_HEX[p.color] || "#94a3b8") : "#94a3b8";
        chip.style.borderColor = tid === ej.ejected_id ? "#ef4444" : "#475569";
        chip.innerHTML = `<span class="seat-dot" style="background:${col}"></span><b>${p ? p.name : tid}</b> · ${t("voteCountWord", cnt)}`;
      }
      extra.appendChild(chip);
    }
    $("splash-actions").classList.add("hidden");
    $("splash-overlay").classList.remove("hidden");
  }

  _renderGameOver(st) {
    const crewWin = st.winner === "crewmates";
    $("splash-title").textContent = crewWin ? t("crewWin") : t("impWin");
    $("splash-title").className = `splash-title ${crewWin ? "crew" : "imp"}`;
    $("splash-sub").textContent = st.win_reason ? translateChatText(st.win_reason) : "";
    const extra = $("splash-extra");
    extra.innerHTML = "";
    for (const p of st.roster || []) {
      const chip = document.createElement("div");
      chip.className = "seat-chip";
      chip.style.borderColor = p.role === "impostor" ? "#ef4444" : "#38bdf8";
      chip.innerHTML = `<span class="seat-dot" style="background:${COLOR_HEX[p.color]}"></span>${p.name} · <b style="color:${p.role === "impostor" ? "#f87171" : "#38bdf8"}">${p.role === "impostor" ? t("roleWordImp") : t("roleWordCrew")}</b>`;
      extra.appendChild(chip);
    }
    $("splash-actions").classList.remove("hidden");
    $("splash-overlay").classList.remove("hidden");
  }

  // ==================== HUD & MOVEMENT LOOP ====================
  _renderTaskChecklist(st) {
    const list = $("hud-task-list");
    list.innerHTML = "";
    if (st.you_role === "impostor") {
      const hdr = document.createElement("div");
      hdr.className = "task-item imp-fake";
      hdr.textContent = t("fakeTasksHdr");
      list.appendChild(hdr);
    }
    for (const task of st.you_tasks || []) {
      const stp = task.steps[Math.min(task.step_idx, task.steps.length - 1)];
      const div = document.createElement("div");
      div.className = `task-item${task.done ? " done" : ""}`;
      div.textContent = task.done
        ? `✅ ${tTaskTitle(task.title)}`
        : `▸ ${tTaskStep(stp)}`;
      list.appendChild(div);
    }
  }

  _isWalkableLocal(x, y) {
    if (!this.mapData) return true;
    if (!this.state?.you_alive) return x > 120 && x < 4440 && y > 120 && y < 2580;
    const r = 11.5;
    const pts = [[x, y], [x - r, y - r], [x + r, y - r], [x - r, y + r], [x + r, y + r]];
    const closed = this.state?.closed_doors || {};
    for (const [px, py] of pts) {
      let inside = false;
      for (const z of this.mapData.zones) {
        if (px >= z.x && px <= z.x + z.w && py >= z.y && py <= z.y + z.h) { inside = true; break; }
      }
      if (!inside) return false;
      for (const ob of this.mapData.obstacles) {
        if (px >= ob.x && px <= ob.x + ob.w && py >= ob.y && py <= ob.y + ob.h) return false;
      }
      for (const d of this.mapData.doors) {
        if (closed[d.room] && px >= d.x && px <= d.x + d.w && py >= d.y && py <= d.y + d.h) return false;
      }
    }
    return true;
  }

  _getCurrentLocationText(shortOnly = false) {
    if (!this.mapData) return tRoom("THE SKELD");
    for (let i = 0; i < this.mapData.zones.length; i++) {
      const z = this.mapData.zones[i];
      if (this.local.x >= z.x && this.local.x <= z.x + z.w && this.local.y >= z.y && this.local.y <= z.y + z.h) {
        const placeName = tRoom(z.name || z.room);
        if (shortOnly) return placeName;
        const isHall = z.style === "hall" || i >= 14;
        const kindTag = isHall ? t("locHallTag") : t("locRoomTag");
        return `${kindTag} · ${placeName.toUpperCase()}`;
      }
    }
    return shortOnly ? tRoom("CORRIDOR") : `${t("locHallTag")} · ${tRoom("CORRIDOR")}`;
  }

  _updateHUD(now) {
    const st = this.state;
    if (!st) return;

    const pct = Math.round(((st.task_done || 0) / Math.max(1, st.task_total || 1)) * 100);
    $("hud-task-pct").textContent = `${pct}%`;
    $("hud-task-fill").style.width = `${pct}%`;
    $("hud-room-pill").textContent = this._getCurrentLocationText(true);
    const miniLoc = $("hud-mini-loc");
    if (miniLoc) miniLoc.textContent = this._getCurrentLocationText(false);

    const sabEl = $("hud-sab-banner");
    if (st.sabotage) {
      sabEl.classList.remove("hidden");
      if (st.sabotage.kind === "reactor") sabEl.textContent = t("sabReactorBanner", Math.ceil(st.sabotage.time_left), st.sabotage.held_count);
      else if (st.sabotage.kind === "o2") sabEl.textContent = t("sabO2Banner", Math.ceil(st.sabotage.time_left), (st.sabotage.fixed_ids || []).length);
      else sabEl.textContent = t("sabLightsBanner");
    } else {
      sabEl.classList.add("hidden");
    }

    const chip = $("hud-role-chip");
    if (!st.you_alive) {
      chip.className = "role-chip ghost";
      chip.textContent = st.you_role === "impostor" ? t("roleGhostImp") : t("roleGhostCrew");
    } else if (st.you_role === "impostor") {
      chip.className = "role-chip imp";
      chip.textContent = st.you_shifted_as ? t("roleShifted", Math.ceil(st.my_shift_left || 0)) : t("roleImp");
    } else {
      chip.className = "role-chip crew";
      chip.textContent = t("roleCrew");
    }

    // Action button availability!
    const useT = this._findNearestUseTarget();
    const isImp = st.you_role === "impostor" && st.you_alive;
    $("btn-act-use").classList.toggle("hidden", isImp && !useT);
    $("btn-act-use").disabled = !useT;
    $("lbl-act-use").textContent = useT ? useT.label.slice(0, 10) : t("actUse");

    const canReport = st.you_alive && !st.you_in_vent && (st.bodies || []).some((b) => Math.hypot(b.x - this.local.x, b.y - this.local.y) < 175);
    $("btn-act-report").disabled = !canReport;

    $("btn-act-kill").classList.toggle("hidden", !isImp);
    $("btn-act-vent").classList.toggle("hidden", !isImp);
    $("btn-act-sab").classList.toggle("hidden", !isImp);
    $("btn-act-shift").classList.toggle("hidden", !(isImp && st.config?.shapeshifter_enabled));

    if (isImp) {
      const kcd = st.my_kill_cd || 0;
      const killR = { short: 115, medium: 150, long: 190 }[st.config?.kill_distance || "medium"] || 150;
      const hasPrey = !st.you_in_vent && (st.players || []).some((p) => p.alive && p.role !== "impostor" && Math.hypot(p.x - this.local.x, p.y - this.local.y) <= killR);
      $("btn-act-kill").disabled = kcd > 0 || !hasPrey;
      $("cd-act-kill").classList.toggle("hidden", kcd <= 0);
      $("cd-act-kill").textContent = String(Math.ceil(kcd));

      const nearVent = (this.mapData?.vents || []).some((v) => Math.hypot(v.x - this.local.x, v.y - this.local.y) < 105);
      $("btn-act-vent").disabled = !st.you_in_vent && !nearVent;
      $("lbl-act-vent").textContent = st.you_in_vent ? t("actExitVent") : t("actVent");

      const scd = st.my_shift_cd || 0;
      $("lbl-act-shift").textContent = st.you_shifted_as ? t("actUnshift") : t("actShift");
      $("btn-act-shift").disabled = !st.you_shifted_as && (scd > 0 || Boolean(st.you_in_vent));
      $("cd-act-shift").classList.toggle("hidden", scd <= 0 || Boolean(st.you_shifted_as));
      $("cd-act-shift").textContent = String(Math.ceil(scd));
    }

    if (this.toastUntil > 0 && now > this.toastUntil) {
      $("hud-toast").classList.add("hidden");
      this.toastUntil = 0;
    }
  }

  _toast(text, warn = false, secs = 2.6) {
    const el = $("hud-toast");
    el.textContent = text;
    el.className = `hud-toast${warn ? " warn" : ""}`;
    el.classList.remove("hidden");
    this.toastUntil = performance.now() + secs * 1000;
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, (now - this.prevTime) / 1000);
    this.prevTime = now;
    const timeSec = now * 0.001;

    if (this.state?.phase === "playing" && this.mapData) {
      // Smooth local movement — KEEP WALKING even while looking at the Map or Sabotage overlay!
      let dx = 0, dy = 0;
      const canWalkNow = (!this.activeModal || this.activeModal === "map" || this.activeModal === "sab_map") && !this.state.you_in_vent;
      if (canWalkNow) {
        if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) dy -= 1;
        if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) dy += 1;
        if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) dx -= 1;
        if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) dx += 1;
      }
      const mag = Math.hypot(dx, dy);
      this.local.moving = mag > 0.1;
      if (mag > 0.1) {
        dx /= mag; dy /= mag;
        if (Math.abs(dx) > 0.05) this.local.facing = dx > 0 ? 1 : -1;
        const spd = 285 * (this.state.config?.player_speed || 1.25);
        const nx = this.local.x + dx * spd * dt;
        const ny = this.local.y + dy * spd * dt;
        if (this._isWalkableLocal(nx, this.local.y)) this.local.x = nx;
        if (this._isWalkableLocal(this.local.x, ny)) this.local.y = ny;
        if (this.state.you_alive && now - this.lastStepSfx > 290) {
          this.lastStepSfx = now;
          sfx.step();
        }
      }

      if (now - this.lastSendTs > (this.local.moving ? 90 : 320)) {
        this.lastSendTs = now;
        this._send({
          action: "move",
          x: Math.round(this.local.x * 10) / 10,
          y: Math.round(this.local.y * 10) / 10,
          facing: this.local.facing,
        });
      }

      this._updateHUD(now);
      this.renderer.render(this.state, this.local, dt, timeSec);

      // Render Live Bottom-Center Minimap at ~18 Hz (zero FPS impact!)
      if (now - this.lastMiniTs > 55) {
        this.lastMiniTs = now;
        const miniCanvas = $("minimap-canvas");
        if (miniCanvas) {
          this.renderer.renderMinimap(miniCanvas, this.state, this.local, COLOR_HEX[this.myColor] || "#38bdf8", timeSec);
        }
      }

      if (this.activeModal === "cams") {
        this.renderer.renderSecurityCams($("cams-canvas"), this.state, timeSec);
      } else if (this.activeModal === "map" || this.activeModal === "admin" || this.activeModal === "sab_map") {
        this._drawSkeldMapOverlay();
      }
    } else if (this.state?.phase === "meeting" && this.activeModal === "meeting_map") {
      this._drawSkeldMapOverlay();
    }
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.__amongUs = new AmongUsApp();
});
