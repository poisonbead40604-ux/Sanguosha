// Sanguosha (三国杀) Auction Edition — Multiplayer Client
const CLIENT_VERSION = "v48";

function checkVersionAndReload(serverVer) {
  if (!serverVer || serverVer === CLIENT_VERSION) return;
  const u = new URL(location.href);
  if (u.searchParams.get("_v") === serverVer) return;
  u.searchParams.set("_v", serverVer);
  location.replace(u.toString());
}

const SHIRT_COLORS = [
  "#dc2626",
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#7c3aed",
  "#db2777",
  "#0891b2",
  "#ea580c",
  "#f8fafc",
  "#1e293b",
];

const state = {
  lang: localStorage.getItem("pk_lang") || "en",
  name: localStorage.getItem("pk_name") || "",
  gender: localStorage.getItem("pk_gender") || "male",
  shirtColor: localStorage.getItem("pk_shirt") || "#2563eb",

  // Account & Friends state
  authToken: localStorage.getItem("pk_auth_token") || "",
  user: null,
  authTab: "login", // login | register | guest
  userWs: null,
  friendsData: { friends: [], incoming: [], outgoing: [] },
  pendingInvite: null, // { room_code, from_user }

  ws: null,
  connected: false,
  roomCode: (Date.now() - Number(localStorage.getItem("pk_room_ts") || 0) <= 300000) ? (localStorage.getItem("pk_room") || "") : "",
  playerId: (Date.now() - Number(localStorage.getItem("pk_room_ts") || 0) <= 300000) ? (localStorage.getItem("pk_pid") || "") : "",
  token: (Date.now() - Number(localStorage.getItem("pk_room_ts") || 0) <= 300000) ? (localStorage.getItem("pk_token") || "") : "",
  game: null,
  serverInfo: null,

  // Local UI state
  roleCardHidden: false,
  selectedCards: [],
  selectedTargetId: null,
  selectedGeneralId: null, // for Universal Ability Button
  subBenchId: null,
  benchOpen: false,
  chatExpanded: false,
  lastSeenChatSeq: 0,
  chatMounted: false,
  bidDraft: "",
  lastLotKey: "",
  lastPlayedSeq: 0,
  lastEventSeq: 0,
  lastNotifiedTurnKey: "",
  lastNotifiedBidKey: "",
  lastNotifiedPendingKey: "",
  narratorHistory: [],
  keybinds: null,
  capturingKeybind: null,
  activeModalType: "",
  prevHpByPlayer: {},
  uiMoveMode: false,
  uiOffsets: (() => {
    try {
      const s = JSON.parse(localStorage.getItem("pk_ui_offsets") || "{}");
      return s && typeof s === "object" ? s : {};
    } catch (_) {
      return {};
    }
  })(),
};

function saveUiOffsets() {
  try { localStorage.setItem("pk_ui_offsets", JSON.stringify(state.uiOffsets)); } catch (_) {}
}

function applyUiOffsets() {
  document.querySelectorAll("[data-move-id]").forEach((el) => {
    const id = el.dataset.moveId;
    const off = state.uiOffsets[id];
    if (off && (off.x || off.y)) {
      el.style.translate = `${off.x}px ${off.y}px`;
    } else {
      el.style.translate = "";
    }
  });
}

function setUiMoveMode(on) {
  state.uiMoveMode = Boolean(on);
  document.body.classList.toggle("ui-move-mode", state.uiMoveMode);
  const btn = document.getElementById("btn-move-ui");
  if (btn) {
    btn.classList.toggle("move-active", state.uiMoveMode);
    btn.textContent = state.uiMoveMode
      ? (state.lang === "zh" ? "锁定界面" : "Lock UI")
      : (state.lang === "zh" ? "移动界面" : "Move UI");
  }
}

function resetUiLayout() {
  state.uiOffsets = {};
  try { localStorage.removeItem("pk_ui_offsets"); } catch (_) {}
  applyUiOffsets();
  showToast(state.lang === "zh" ? "界面位置已重置！" : "UI layout reset!", true);
}

// Smooth zero-snap free-dragging for EVERY singular [data-move-id] element when Move UI is enabled!
(() => {
  let activeDrag = null;
  document.addEventListener("pointerdown", (e) => {
    if (!state.uiMoveMode) return;
    if (e.target.closest(".topbar") || e.target.closest(".modal-backdrop")) return;
    const el = e.target.closest("[data-move-id]");
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    const id = el.dataset.moveId;
    const cur = state.uiOffsets[id] || { x: 0, y: 0 };
    activeDrag = {
      el,
      id,
      startX: e.clientX,
      startY: e.clientY,
      baseX: cur.x || 0,
      baseY: cur.y || 0,
    };
    el.classList.add("ui-dragging-now");
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
  }, true);

  document.addEventListener("pointermove", (e) => {
    if (!activeDrag) return;
    const nx = Math.round(activeDrag.baseX + (e.clientX - activeDrag.startX));
    const ny = Math.round(activeDrag.baseY + (e.clientY - activeDrag.startY));
    state.uiOffsets[activeDrag.id] = { x: nx, y: ny };
    activeDrag.el.style.translate = `${nx}px ${ny}px`;
  }, true);

  const endDrag = () => {
    if (!activeDrag) return;
    activeDrag.el.classList.remove("ui-dragging-now");
    saveUiOffsets();
    activeDrag = null;
  };
  document.addEventListener("pointerup", endDrag, true);
  document.addEventListener("pointercancel", endDrag, true);
  document.addEventListener("dragstart", (e) => {
    if (state.uiMoveMode && e.target.closest("[data-move-id]")) e.preventDefault();
  }, true);
  document.addEventListener("click", (e) => {
    if (state.uiMoveMode && !e.target.closest(".topbar") && !e.target.closest(".modal-backdrop") && e.target.closest("[data-move-id]")) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
})();

const DEFAULT_KEYBINDS = {
  char1: "1",
  char2: "2",
  char3: "3",
  char4: "4",
  char5: "5",
  ability: "r",
  swapBench: "e",
  drawCards: " ",
  endTurn: "",
  narratorHistory: "/",
  cardHistory: "h",
  toggleBench: "b",
};

function loadKeybinds() {
  try {
    const saved = JSON.parse(localStorage.getItem("pk_keybinds") || "{}");
    const merged = { ...DEFAULT_KEYBINDS, ...(saved && typeof saved === "object" ? saved : {}) };
    // Migrate old default where E was End Turn -> E is now Swap Bench!
    if (saved && saved.endTurn === "e" && !saved.swapBench) {
      merged.endTurn = "";
      merged.swapBench = "e";
    }
    return merged;
  } catch (_) {
    return { ...DEFAULT_KEYBINDS };
  }
}
function saveKeybinds() {
  localStorage.setItem("pk_keybinds", JSON.stringify(state.keybinds));
}
function normalizeKey(k) {
  if (!k) return "";
  return k.length === 1 ? k.toLowerCase() : k.toLowerCase();
}
function formatKeyLabel(k) {
  if (!k) return "—";
  if (k === " ") return "SPACE";
  return k.length === 1 ? k.toUpperCase() : k;
}
state.keybinds = loadKeybinds();

function spawnHpFloat(playerId, delta) {
  if (!delta) return;
  const isMe = playerId === state.playerId;
  const anchor = isMe
    ? document.querySelector(".my-hp-pill") || document.querySelector(".board-my-area")
    : document.querySelector(`[data-opp-id="${playerId}"]`);
  if (!anchor) return;
  const rect = anchor.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + Math.min(34, rect.height * 0.35);

  const el = document.createElement("div");
  const isDmg = delta < 0;
  const absVal = Math.abs(delta);
  el.className = `hp-float-popup ${isDmg ? "dmg" : "heal"}${isDmg && absVal >= 2 ? " big" : ""}`;
  el.style.left = `${cx}px`;
  el.style.top = `${cy}px`;
  const hearts = isDmg ? "💔".repeat(Math.min(4, absVal)) : "💚";
  el.innerHTML = `<span>${hearts}</span><span>${isDmg ? `-${absVal}` : `+${absVal}`}</span>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 960);

  if (isDmg) {
    anchor.classList.remove("hp-hit-flash");
    void anchor.offsetWidth;
    anchor.classList.add("hp-hit-flash");
  }
}

function pushNarratorHistory(kind, en, zh) {
  const now = new Date();
  const ts = now.toTimeString().slice(0, 8);
  state.narratorHistory.push({ kind: kind || "info", en: en || zh || "", zh: zh || en || "", ts });
  if (state.narratorHistory.length > 100) state.narratorHistory = state.narratorHistory.slice(-100);
}

const $app = document.getElementById("app");
const $toast = document.getElementById("toast");
const $inviteBanner = document.getElementById("invite-banner");
const $ctxPopover = document.getElementById("ctx-popover");
const $chatDock = document.getElementById("chat-dock");
const $modalBackdrop = document.getElementById("modal-backdrop");
const $modalTitle = document.getElementById("modal-title");
const $modalBody = document.getElementById("modal-body");

function showCtxPopover(x, y, title, badgeText, desc) {
  $ctxPopover.innerHTML = `
    <div class="ctx-title">
      <span>${escapeHtml(title)}</span>
      ${badgeText ? `<span class="badge badge-active">${escapeHtml(badgeText)}</span>` : ""}
    </div>
    <div class="ctx-desc">${escapeHtml(desc)}</div>
  `;
  $ctxPopover.classList.remove("hidden");
  const w = $ctxPopover.offsetWidth || 260;
  const h = $ctxPopover.offsetHeight || 100;
  const left = Math.min(window.innerWidth - w - 12, Math.max(12, x + 8));
  const top = Math.min(window.innerHeight - h - 12, Math.max(12, y + 8));
  $ctxPopover.style.left = `${left}px`;
  $ctxPopover.style.top = `${top}px`;
}

function hideCtxPopover() {
  $ctxPopover.classList.add("hidden");
}
document.addEventListener("click", hideCtxPopover);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") hideCtxPopover();
});

function t(key, vars = {}) {
  const dict = window.I18N[state.lang] || window.I18N.en;
  let str = dict[key] ?? window.I18N.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) {
    str = str.replace(`{${k}}`, v);
  }
  return str;
}

function localized(obj, field) {
  if (!obj) return "";
  return obj[`${field}_${state.lang}`] || obj[`${field}_en`] || "";
}

function showToast(msg, ok = false) {
  $toast.textContent = msg;
  $toast.className = "toast" + (ok ? " ok" : "");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => $toast.classList.add("hidden"), 1850);
}

function openModal(title, html) {
  $modalTitle.textContent = title;
  $modalBody.innerHTML = html;
  $modalBackdrop.classList.remove("hidden");
}

function closeModal() {
  state.capturingKeybind = null;
  state.activeModalType = "";
  $modalBackdrop.classList.add("hidden");
}
window.openModal = openModal;
window.closeModal = closeModal;

document.getElementById("modal-close").onclick = closeModal;
$modalBackdrop.onclick = (e) => {
  if (e.target === $modalBackdrop) closeModal();
};

document.getElementById("btn-rules").onclick = () => {
  openModal(t("rulesTitle"), t("rulesBody"));
};

document.getElementById("btn-friends").onclick = () => {
  openFriendsModal();
};

document.getElementById("btn-leaderboard").onclick = () => {
  openLeaderboardModal();
};

document.getElementById("btn-sfx").onclick = () => {
  openAudioModal();
};

const btnKeybindsTop = document.getElementById("btn-keybinds");
if (btnKeybindsTop) {
  btnKeybindsTop.onclick = () => openKeybindsModal();
}
const btnMoveUi = document.getElementById("btn-move-ui");
if (btnMoveUi) {
  btnMoveUi.onclick = () => setUiMoveMode(!state.uiMoveMode);
}
const btnResetUi = document.getElementById("btn-reset-ui");
if (btnResetUi) {
  btnResetUi.onclick = () => resetUiLayout();
}

function openNarratorHistoryModal() {
  if (!$modalBackdrop.classList.contains("hidden") && state.activeModalType === "narrator") {
    closeModal();
    return;
  }
  state.activeModalType = "narrator";
  const list = [...state.narratorHistory].reverse();
  const html = list.length
    ? `
      <div class="history-list">
        ${list
          .map(
            (h) => `
          <div class="history-row" style="justify-content:space-between; align-items:flex-start;">
            <div style="font-size:13px; font-weight:600; color:#f8fafc; line-height:1.35;">${escapeHtml(state.lang === "zh" ? h.zh : h.en)}</div>
            <span style="font-size:10.5px; color:var(--muted); white-space:nowrap; margin-left:10px;">${h.ts}</span>
          </div>
        `
          )
          .join("")}
      </div>
    `
    : `<p style="color:var(--muted); font-size:13px;">${state.lang === "zh" ? "还没有旁白记录。" : "No narrator lines yet."}</p>`;
  openModal(
    state.lang === "zh"
      ? `旁白历史 (${list.length}) · 按 ${formatKeyLabel(state.keybinds.narratorHistory)} 开关`
      : `Narrator History (${list.length}) · Press ${formatKeyLabel(state.keybinds.narratorHistory)}`,
    html
  );
}

function openKeybindsModal() {
  state.activeModalType = "keybinds";
  const rows = [
    ["char1", "Character 1", "选择武将 1"],
    ["char2", "Character 2", "选择武将 2"],
    ["char3", "Character 3", "选择武将 3"],
    ["char4", "Character 4", "选择武将 4"],
    ["char5", "Character 5", "选择武将 5"],
    ["ability", "Use Ability", "发动技能"],
    ["swapBench", "Swap Bench", "替补换人"],
    ["drawCards", "Draw Cards", "摸牌"],
    ["endTurn", "End Turn", "结束回合"],
    ["narratorHistory", "Narrator History", "旁白历史"],
    ["cardHistory", "Card History", "出牌记录"],
    ["toggleBench", "Toggle Bench", "开关替补席"],
  ];
  const html = `
    <p style="font-size:12.5px; color:var(--muted); margin:0 0 12px;">
      ${state.lang === "zh" ? "点击任意快捷键按钮，然后按键盘上任意键即可修改（按 Esc 取消）：" : "Click any keybind button, then press any key on your keyboard to rebind (Esc to cancel):"}
    </p>
    <div style="display:flex; flex-direction:column; gap:7px; max-height:56dvh; overflow-y:auto; padding-right:2px;">
      ${rows
        .map(([id, en, zh]) => {
          const isCap = state.capturingKeybind === id;
          return `
            <div class="friend-row" style="padding:7px 10px; border-radius:5px; background:rgba(255,255,255,0.04); border:1px solid ${isCap ? "#eab308" : "var(--border)"};">
              <span style="font-size:13px; font-weight:700;">${state.lang === "zh" ? zh : en}</span>
              <button type="button" class="btn btn-sm ${isCap ? "btn-primary" : "btn-outline"}" data-rebind="${id}" style="min-width:86px;">
                ${isCap ? (state.lang === "zh" ? "请按键..." : "Press key...") : formatKeyLabel(state.keybinds[id])}
              </button>
            </div>
          `;
        })
        .join("")}
    </div>
    <button type="button" class="btn btn-outline btn-block" id="btn-reset-keybinds" style="margin-top:12px;">
      ${state.lang === "zh" ? "恢复默认快捷键" : "Reset to Defaults"}
    </button>
  `;
  openModal(state.lang === "zh" ? "快捷键设置" : "Keybinds", html);
  document.querySelectorAll("[data-rebind]").forEach((btn) => {
    btn.onclick = () => {
      state.capturingKeybind = btn.dataset.rebind;
      openKeybindsModal();
    };
  });
  const resetBtn = document.getElementById("btn-reset-keybinds");
  if (resetBtn) {
    resetBtn.onclick = () => {
      state.keybinds = { ...DEFAULT_KEYBINDS };
      state.capturingKeybind = null;
      saveKeybinds();
      openKeybindsModal();
      render();
    };
  }
}

function openAudioModal() {
  if (!window.SFX) return;
  const s = window.SFX.getSettings();
  const html = `
    <div style="display:flex; flex-direction:column; gap:14px;">
      <div>
        <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:700; margin-bottom:6px;">
          <span>${t("voiceVolume")}</span>
          <span id="lbl-voice-vol">${Math.round(s.voiceVol * 100)}%</span>
        </div>
        <input id="rng-voice-vol" type="range" min="0" max="100" value="${Math.round(s.voiceVol * 100)}" style="width:100%;" />
      </div>

      <div>
        <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:700; margin-bottom:6px;">
          <span>${t("sfxVolume")}</span>
          <span id="lbl-sfx-vol">${Math.round(s.sfxVol * 100)}%</span>
        </div>
        <input id="rng-sfx-vol" type="range" min="0" max="100" value="${Math.round(s.sfxVol * 100)}" style="width:100%;" />
      </div>

      <div>
        <label style="display:block; font-size:13px; font-weight:700; margin-bottom:6px;">${t("narrationVoice")}</label>
        <div class="gender-pills" style="margin-bottom:0;">
          <button type="button" class="gender-pill ${s.voiceGender === "male" ? "active" : ""}" data-voice-gender="male">${t("male")}</button>
          <button type="button" class="gender-pill ${s.voiceGender === "female" ? "active" : ""}" data-voice-gender="female">${t("female")}</button>
          <button type="button" class="gender-pill ${s.voiceGender === "auto" ? "active" : ""}" data-voice-gender="auto">${t("autoVoice")}</button>
        </div>
      </div>

      <button class="btn btn-primary btn-block" id="btn-test-voice">${t("testVoice")}</button>
    </div>
  `;
  openModal(t("audioTitle"), html);

  const rVoice = document.getElementById("rng-voice-vol");
  const rSfx = document.getElementById("rng-sfx-vol");

  rVoice.oninput = () => {
    document.getElementById("lbl-voice-vol").textContent = `${rVoice.value}%`;
    window.SFX.setVoiceVol(rVoice.value / 100);
  };
  rSfx.oninput = () => {
    document.getElementById("lbl-sfx-vol").textContent = `${rSfx.value}%`;
    window.SFX.setSfxVol(rSfx.value / 100);
  };
  document.querySelectorAll("[data-voice-gender]").forEach((btn) => {
    btn.onclick = () => {
      window.SFX.setVoiceGender(btn.dataset.voiceGender);
      openAudioModal();
      window.SFX.speak(t("testVoiceSample"), state.lang, true);
    };
  });
  document.getElementById("btn-test-voice").onclick = () => {
    window.SFX.speak(t("testVoiceSample"), state.lang, true);
  };
}

document.getElementById("btn-leave-top").onclick = () => {
  leaveRoom();
};

document.getElementById("btn-lang").onclick = () => {
  state.lang = state.lang === "en" ? "zh" : "en";
  localStorage.setItem("pk_lang", state.lang);
  updateTopbar();
  renderInviteBanner();
  render();
};

function updateTopbar() {
  document.getElementById("brand-title").textContent = t("title");
  document.getElementById("brand-sub").textContent = `${t("subtitle")} · ${CLIENT_VERSION}`;
  document.getElementById("btn-rules").textContent = t("rulesBtn");
  document.getElementById("btn-leaderboard").textContent = t("leaderboard");
  document.getElementById("btn-sfx").textContent = t("audioBtn");
  document.getElementById("btn-lang").textContent = state.lang === "en" ? "中文" : "EN";

  const lb = document.getElementById("btn-leave-top");
  if (lb) {
    lb.textContent = t("leaveRoom");
    if (state.game) lb.classList.remove("hidden");
    else lb.classList.add("hidden");
  }

  const fb = document.getElementById("btn-friends");
  if (state.user) {
    fb.classList.remove("hidden");
    const reqCount = state.friendsData.incoming.length;
    fb.innerHTML = `${t("friends")}${reqCount > 0 ? `<span class="notif-dot">${reqCount}</span>` : ""}`;
  } else {
    fb.classList.add("hidden");
  }
}

// ================= AUTH, FRIENDS & PRESENCE =================

async function apiFetch(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.authToken) headers["Authorization"] = `Bearer ${state.authToken}`;
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

async function refreshMeAndFriends() {
  if (!state.authToken) {
    state.user = null;
    updateTopbar();
    return;
  }
  try {
    const meData = await apiFetch("/api/auth/me");
    state.user = meData.user;
    state.name = state.user.username;
    state.gender = state.user.gender;
    state.shirtColor = state.user.shirt_color;
    await refreshFriends();
    connectUserWS();
  } catch (_) {
    state.authToken = "";
    state.user = null;
    localStorage.removeItem("pk_auth_token");
  }
  updateTopbar();
  render();
}

async function refreshFriends() {
  if (!state.authToken) return;
  try {
    state.friendsData = await apiFetch("/api/friends");
    updateTopbar();
    if (state.game && state.game.phase === "lobby") render();
  } catch (_) {}
}

function connectUserWS() {
  if (!state.authToken) return;
  if (state.userWs && (state.userWs.readyState === WebSocket.OPEN || state.userWs.readyState === WebSocket.CONNECTING)) return;
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws/user?token=${encodeURIComponent(state.authToken)}`);
  state.userWs = ws;

  ws.onmessage = (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.type === "friend_update") {
      refreshFriends().then(() => {
        if (!$modalBackdrop.classList.contains("hidden") && $modalTitle.textContent === t("friends")) {
          openFriendsModal();
        }
      });
    } else if (msg.type === "party_invite") {
      state.pendingInvite = { room_code: msg.room_code, from_user: msg.from_user };
      renderInviteBanner();
    }
  };

  ws.onclose = () => {
    state.userWs = null;
    if (state.authToken) setTimeout(connectUserWS, 2500);
  };
}

function signOut() {
  state.authToken = "";
  state.user = null;
  state.friendsData = { friends: [], incoming: [], outgoing: [] };
  state.pendingInvite = null;
  localStorage.removeItem("pk_auth_token");
  if (state.userWs) { state.userWs.close(); state.userWs = null; }
  renderInviteBanner();
  updateTopbar();
  render();
}

function renderInviteBanner() {
  if (!state.pendingInvite) {
    $inviteBanner.classList.add("hidden");
    return;
  }
  const inv = state.pendingInvite;
  $inviteBanner.classList.remove("hidden");
  $inviteBanner.innerHTML = `
    <div style="display:flex; align-items:center; gap:9px; min-width:0;">
      <div class="mini-person-wrap" style="width:34px; height:34px; border-color:${inv.from_user.shirt_color};">
        ${renderMiniPersonSVG(inv.from_user.gender, inv.from_user.shirt_color, 28)}
      </div>
      <div style="font-size:13px; font-weight:700;">
        ${t("invitedYou", { name: escapeHtml(inv.from_user.username), code: escapeHtml(inv.room_code) })}
      </div>
    </div>
    <div style="display:flex; gap:6px;">
      <button class="btn btn-sm btn-primary" id="btn-inv-accept">${t("acceptAndJoin")}</button>
      <button class="btn btn-sm btn-outline" id="btn-inv-decline">${t("decline")}</button>
    </div>
  `;

  document.getElementById("btn-inv-accept").onclick = () => {
    const code = inv.room_code;
    state.pendingInvite = null;
    renderInviteBanner();
    if (state.ws) { state.ws.close(); state.ws = null; }
    localStorage.removeItem("pk_room");
    localStorage.removeItem("pk_pid");
    localStorage.removeItem("pk_token");
    localStorage.removeItem("pk_room_ts");
    connectWS({
      action: "join_room",
      code,
      name: state.user ? state.user.username : state.name,
      gender: state.gender,
      shirt_color: state.shirtColor,
      auth_token: state.authToken || null,
    });
  };
  document.getElementById("btn-inv-decline").onclick = () => {
    state.pendingInvite = null;
    renderInviteBanner();
  };
}

async function openFriendsModal() {
  await refreshFriends();
  const fd = state.friendsData;
  const inLobby = state.game && state.game.phase === "lobby";

  const html = `
    <div class="form-row" style="margin-top:0; margin-bottom:14px;">
      <input id="inp-add-friend" class="input" placeholder="${t("addFriendPlaceholder")}" />
      <button class="btn btn-primary" id="btn-send-freq">${t("sendRequest")}</button>
    </div>

    ${
      fd.incoming.length
        ? `
      <div class="section-header"><span>${t("incomingRequests")} (${fd.incoming.length})</span></div>
      ${fd.incoming
        .map(
          (r) => `
        <div class="friend-row">
          <div style="display:flex; align-items:center; gap:8px;">
            ${renderMiniPersonSVG(r.gender, r.shirt_color, 26)}
            <strong>${escapeHtml(r.username)}</strong>
            <span style="font-size:11px; color:#fde047;">${r.wins}W</span>
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-sm btn-primary" data-freq-acc="${r.request_id}">${t("accept")}</button>
            <button class="btn btn-sm btn-outline" data-freq-dec="${r.request_id}">${t("decline")}</button>
          </div>
        </div>
      `
        )
        .join("")}
      <div style="height:10px;"></div>
    `
        : ""
    }

    <div class="section-header"><span>${t("friends")} (${fd.friends.length})</span></div>
    ${
      fd.friends.length
        ? fd.friends
            .map(
              (f) => `
          <div class="friend-row">
            <div style="display:flex; align-items:center; gap:8px;">
              ${renderMiniPersonSVG(f.gender, f.shirt_color, 26)}
              <div>
                <div style="font-weight:700; font-size:13px;">
                  <span class="status-dot ${f.online ? "on" : "off"}"></span>${escapeHtml(f.username)}
                </div>
                <div style="font-size:11px; color:var(--muted);">
                  ${f.online ? t("online") : t("offline")} · ${f.wins} ${t("wins")}
                </div>
              </div>
            </div>
            <div style="display:flex; gap:6px;">
              ${
                inLobby
                  ? `<button class="btn btn-sm btn-primary" data-modal-invite="${f.id}" ${!f.online ? "disabled" : ""}>${t("invite")}</button>`
                  : ""
              }
              <button class="btn btn-sm btn-outline" data-remove-friend="${f.id}">${t("remove")}</button>
            </div>
          </div>
        `
            )
            .join("")
        : `<p style="font-size:13px; color:var(--muted); margin:8px 0;">${t("noFriendsYet")}</p>`
    }
  `;

  openModal(t("friends"), html);

  document.getElementById("btn-send-freq").onclick = async () => {
    const uname = document.getElementById("inp-add-friend").value.trim();
    if (!uname) return;
    try {
      await apiFetch("/api/friends/request", { method: "POST", body: JSON.stringify({ username: uname }) });
      showToast(t("requestSent"), true);
      openFriendsModal();
    } catch (e) {
      showToast(e.message, false);
    }
  };

  document.querySelectorAll("[data-freq-acc]").forEach((b) => {
    b.onclick = async () => {
      await apiFetch("/api/friends/respond", { method: "POST", body: JSON.stringify({ request_id: +b.dataset.freqAcc, accept: true }) });
      openFriendsModal();
    };
  });
  document.querySelectorAll("[data-freq-dec]").forEach((b) => {
    b.onclick = async () => {
      await apiFetch("/api/friends/respond", { method: "POST", body: JSON.stringify({ request_id: +b.dataset.freqDec, accept: false }) });
      openFriendsModal();
    };
  });
  document.querySelectorAll("[data-remove-friend]").forEach((b) => {
    b.onclick = async () => {
      await apiFetch("/api/friends/remove", { method: "POST", body: JSON.stringify({ friend_id: +b.dataset.removeFriend }) });
      openFriendsModal();
    };
  });
  document.querySelectorAll("[data-modal-invite]").forEach((b) => {
    b.onclick = async () => {
      try {
        await apiFetch("/api/invite", { method: "POST", body: JSON.stringify({ friend_id: +b.dataset.modalInvite, room_code: state.game.code }) });
        showToast(t("inviteSent"), true);
      } catch (e) {
        showToast(e.message, false);
      }
    };
  });
}

async function openLeaderboardModal() {
  try {
    const data = await apiFetch("/api/leaderboard");
    const rows = data.leaderboard || [];
    const html = rows.length
      ? rows
          .map(
            (u, i) => `
          <div class="friend-row">
            <div style="display:flex; align-items:center; gap:9px;">
              <strong style="width:20px; color:#fde047;">#${i + 1}</strong>
              ${renderMiniPersonSVG(u.gender, u.shirt_color, 26)}
              <strong>${escapeHtml(u.username)}</strong>
            </div>
            <div style="font-size:12px; color:var(--muted);">
              <strong style="color:#fde047;">${u.wins} ${t("wins")}</strong> · ${u.games_played} ${t("games")}
            </div>
          </div>
        `
          )
          .join("")
      : `<p style="font-size:13px; color:var(--muted);">${t("noLeaderboard")}</p>`;
    openModal(t("leaderboard"), html);
  } catch (e) {
    showToast(e.message, false);
  }
}

function renderMiniPersonSVG(gender = "male", shirtColor = "#2563eb", size = 38) {
  const stroke = shirtColor.toLowerCase() === "#f8fafc" ? "#94a3b8" : "rgba(0,0,0,0.28)";
  let hair = "";
  if (gender === "female") {
    hair = `
      <path d="M18 22 C18 9, 46 9, 46 22 L48 34 C44 35, 42 32, 42 26 C40 16, 24 16, 22 26 C22 32, 20 35, 16 34 Z" fill="#3b2618"/>
      <circle cx="32" cy="14" r="10" fill="#3b2618"/>
    `;
  } else if (gender === "neutral") {
    hair = `
      <path d="M20 20 C20 10, 44 10, 44 20 C42 15, 22 15, 20 20 Z" fill="#475569"/>
      <ellipse cx="32" cy="13" rx="11" ry="6" fill="#475569"/>
    `;
  } else {
    hair = `<path d="M21 19 C21 10, 43 10, 43 19 C40 14, 24 14, 21 19 Z" fill="#271c19"/>`;
  }

  return `
    <svg width="${size}" height="${size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      ${gender === "female" ? hair : ""}
      <path d="M11 58 C12 42, 20 37, 32 37 C44 37, 52 42, 53 58 Z" fill="${shirtColor}" stroke="${stroke}" stroke-width="2"/>
      <path d="M26 37 L32 43 L38 37" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2.2" stroke-linecap="round"/>
      <rect x="28" y="31" width="8" height="7" rx="3" fill="#f1c29b"/>
      <circle cx="32" cy="22" r="11" fill="#f7cfa8"/>
      ${gender !== "female" ? hair : ""}
      <circle cx="28" cy="22" r="1.5" fill="#1e293b"/>
      <circle cx="36" cy="22" r="1.5" fill="#1e293b"/>
      <path d="M28.5 26.5 Q32 29.5 35.5 26.5" fill="none" stroke="#1e293b" stroke-width="1.6" stroke-linecap="round"/>
    </svg>
  `;
}

fetch("/api/server-info", { cache: "no-store" })
  .then((r) => r.json())
  .then((info) => {
    if (info && info.app_version) checkVersionAndReload(info.app_version);
    state.serverInfo = info;
    if (!state.game) render();
  })
  .catch(() => {});

function connectWS(onOpenAction = null) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    if (onOpenAction) sendAction(onOpenAction);
    return;
  }
  if (state.ws && state.ws.readyState === WebSocket.CONNECTING) {
    if (onOpenAction) {
      state._queuedActions = state._queuedActions || [];
      state._queuedActions.push(onOpenAction);
    }
    return;
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  state.ws = ws;
  if (onOpenAction) {
    state._queuedActions = state._queuedActions || [];
    state._queuedActions.push(onOpenAction);
  }

  ws.onopen = () => {
    state.connected = true;
    const queued = state._queuedActions || [];
    state._queuedActions = [];
    const needsRejoin =
      state.roomCode &&
      state.token &&
      !queued.some((q) => q.action === "create_room" || q.action === "join_room");
    if (needsRejoin) {
      ws.send(
        JSON.stringify({
          action: "join_room",
          code: state.roomCode,
          name: state.name || "Player",
          gender: state.gender,
          shirt_color: state.shirtColor,
          token: state.token,
        })
      );
    }
    for (const q of queued) {
      ws.send(JSON.stringify(q));
    }
  };

  ws.onmessage = (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.type === "error") {
      const m = msg.message || "";
      // If server restarted or room closed, cleanly exit stale room so buttons never get stuck!
      if (m.includes("Room not found") || m.includes("Not connected to a room")) {
        localStorage.removeItem("pk_room");
        localStorage.removeItem("pk_pid");
        localStorage.removeItem("pk_token");
        localStorage.removeItem("pk_room_ts");
        state.roomCode = "";
        state.playerId = "";
        state.token = "";
        state.game = null;
        showToast(t("sessionExpired"), false);
        render();
        return;
      }
      showToast(m, false);
      return;
    }
    if (msg.type === "joined") {
      state.roomCode = msg.room_code;
      state.playerId = msg.player_id;
      state.token = msg.token;
      localStorage.setItem("pk_room", state.roomCode);
      localStorage.setItem("pk_pid", state.playerId);
      localStorage.setItem("pk_token", state.token);
      localStorage.setItem("pk_room_ts", String(Date.now()));
      return;
    }
    if (msg.type === "state") {
      if (msg.state && msg.state.app_version) checkVersionAndReload(msg.state.app_version);
      if (state.roomCode) localStorage.setItem("pk_room_ts", String(Date.now()));
      const activeEl = document.activeElement;
      const wasBidInput = activeEl && activeEl.id === "inp-bid-amount";
      if (wasBidInput) state.bidDraft = activeEl.value;

      const prevPhase = state.game ? state.game.phase : null;
      const prevHpSnap = { ...state.prevHpByPlayer };
      state.game = msg.state;
      const hpDeltas = [];
      if (state.game.phase === "battle" && Array.isArray(state.game.players)) {
        for (const pl of state.game.players) {
          if (prevPhase === "battle" && prevHpSnap[pl.id] !== undefined) {
            const diff = pl.hp - prevHpSnap[pl.id];
            if (diff !== 0) hpDeltas.push({ id: pl.id, diff });
          }
          state.prevHpByPlayer[pl.id] = pl.hp;
        }
      } else {
        state.prevHpByPlayer = {};
      }
      if (state.game.phase === "gameover" && prevPhase !== "gameover" && state.authToken) {
        refreshMeAndFriends();
      }

      // Process new game events: log EVERY event to Narrator History, play SFX,
      // and speak ONLY the single most important / latest event (with interrupt=true so speech never backs up!)
      if (window.SFX && Array.isArray(state.game.events)) {
        const newEvts = state.game.events.filter((ev) => ev.seq > state.lastEventSeq);
        if (newEvts.length) {
          state.lastEventSeq = newEvts[newEvts.length - 1].seq;
          const PRIO = {
            kill: 10,
            lightning: 9,
            indulgence: 8,
            blade: 7,
            bagua: 7,
            damage: 6,
            skill: 5,
            sold: 5,
            card: 4,
            judgment: 3,
            discard: 2,
          };
          let bestEv = null;
          let bestScore = -1;
          for (const ev of newEvts) {
            const text = state.lang === "zh" ? ev.zh : ev.en;
            pushNarratorHistory(ev.kind, ev.en, ev.zh);
            if (ev.kind === "kill") { window.SFX.kill(); showToast(text, false); }
            else if (ev.kind === "lightning") { window.SFX.lightning(); showToast(text, false); }
            else if (ev.kind === "indulgence") { window.SFX.indulgence(); showToast(text, false); }
            else if (ev.kind === "bagua") { window.SFX.bagua(); showToast(text, true); }
            else if (ev.kind === "blade") { window.SFX.blade(); showToast(text, true); }
            else if (ev.kind === "sold") { window.SFX.sold(); }
            else if (ev.kind === "damage") { window.SFX.damage(); }
            else if (ev.kind === "judgment") { window.SFX.ability(); showToast(text, false); }
            else if (ev.kind === "skill") { window.SFX.ability(); showToast(text, true); }
            else if (ev.kind === "discard") { window.SFX.cardSlap(); }
            else if (ev.kind === "card") { window.SFX.cardSlap(); }
            const score = PRIO[ev.kind] || 1;
            if (text && score >= bestScore) {
              bestScore = score;
              bestEv = ev;
            }
          }
          if (bestEv) {
            const speakText = state.lang === "zh" ? bestEv.zh : bestEv.en;
            if (speakText) window.SFX.speak(speakText, state.lang, true);
          }
        }
      }

      // Voice + Chime announcements for turns and attack prompts
      if (window.SFX) {
        const g = state.game;
        if ((g.phase === "auction" || (g.phase === "transfer" && g.transfer_stage === "auction")) && g.auction && g.auction.bid_turn_id) {
          const bidKey = `${g.auction.lot_index}_${g.auction.current_bid}_${g.auction.bid_turn_id}`;
          if (bidKey !== state.lastNotifiedBidKey) {
            state.lastNotifiedBidKey = bidKey;
            if (g.auction.bid_turn_id === state.playerId) {
              window.SFX.yourTurn();
              window.SFX.speak(t("voiceYourBid"), state.lang, false);
            } else {
              const bidder = g.players.find((p) => p.id === g.auction.bid_turn_id);
              if (bidder) window.SFX.speak(t("voiceOtherBid", { name: bidder.name }), state.lang, false);
            }
          }
        }
        if (g.phase === "battle" && g.pending && g.pending.responder_id === state.playerId) {
          const pKey = `pid_${g.pending.pending_id || 0}_${g.pending.can_bagua ? 1 : 0}`;
          if (pKey !== state.lastNotifiedPendingKey) {
            state.lastNotifiedPendingKey = pKey;
            if (g.pending.type === "blade_followup") {
              window.SFX.blade();
            } else {
              window.SFX.warn();
              if (g.pending.type === "dodge" || g.pending.type === "archery") window.SFX.speak(t("voiceDodge"), state.lang, false);
              else if (g.pending.type === "duel" || g.pending.type === "barbarian") window.SFX.speak(t("voiceDuel"), state.lang, false);
              else if (g.pending.type === "dying") window.SFX.speak(t("voiceDying"), state.lang, false);
            }
          }
        }
        if (g.phase === "battle" && !g.pending && g.turn_player_id) {
          const tKey = `${g.round_num}_${g.turn_player_id}_${g.turn_phase}`;
          if (tKey !== state.lastNotifiedTurnKey) {
            state.lastNotifiedTurnKey = tKey;
            if (g.turn_player_id === state.playerId) {
              if (g.turn_phase === "draw") {
                window.SFX.yourTurn();
                window.SFX.speak(t("voiceYourTurn"), state.lang, false);
              } else if (g.turn_phase === "discard") {
                window.SFX.warn();
                window.SFX.speak(t("voiceDiscard"), state.lang, false);
              }
            } else if (g.turn_phase === "draw") {
              const tp = g.players.find((p) => p.id === g.turn_player_id);
              if (tp) window.SFX.speak(t("voiceOtherTurn", { name: tp.name }), state.lang, false);
            }
          }
        }
      }

      const lotKey = state.game.auction
        ? `${state.game.auction.mode}_${state.game.auction.lot_index}_${state.game.auction.player?.id}`
        : "";
      if (lotKey !== state.lastLotKey) {
        state.lastLotKey = lotKey;
        state.bidDraft = "";
      }

      const me = getMe();
      if (me) {
        const handUids = new Set(me.hand.map((c) => c.uid));
        state.selectedCards = state.selectedCards.filter((u) => handUids.has(u));
        // Auto-select an active general if none selected or selected general left squad
        const hasSel = me.squad.some((s) => s.id === state.selectedGeneralId);
        if (!hasSel) {
          const firstActive = me.squad.find((s) => s.skill_type === "active");
          state.selectedGeneralId = firstActive ? firstActive.id : (me.squad[0]?.id || null);
        }
      }
      if (state.selectedTargetId) {
        const tgt = state.game.players.find((p) => p.id === state.selectedTargetId);
        if (!tgt || !tgt.alive) state.selectedTargetId = null;
      }

      render();
      if (hpDeltas.length) {
        requestAnimationFrame(() => {
          for (const d of hpDeltas) spawnHpFloat(d.id, d.diff);
        });
      }

      if (wasBidInput) {
        const inp = document.getElementById("inp-bid-amount");
        if (inp) {
          inp.focus();
          const len = inp.value.length;
          try { inp.setSelectionRange(len, len); } catch (_) {}
        }
      }
    }
  };

  ws.onclose = () => {
    state.connected = false;
    if (state.roomCode && state.token) setTimeout(() => connectWS(), 1500);
  };
}

function sendAction(payload) {
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
    connectWS(payload);
    return;
  }
  state.ws.send(JSON.stringify(payload));
}

function getMe() {
  if (!state.game) return null;
  return state.game.players.find((p) => p.id === state.playerId) || null;
}

function getShareUrl(code) {
  const base =
    location.hostname === "localhost" || location.hostname === "127.0.0.1"
      ? state.serverInfo
        ? `http://${state.serverInfo.lan_ip}:${state.serverInfo.port}`
        : location.origin
      : location.origin;
  return code ? `${base}/sanguosha?room=${code}` : `${base}/sanguosha`;
}

function copyText(text) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => showToast(t("copied"), true));
  } else {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    showToast(t("copied"), true);
  }
}

function leaveRoom() {
  localStorage.removeItem("pk_room");
  localStorage.removeItem("pk_pid");
  localStorage.removeItem("pk_token");
  localStorage.removeItem("pk_room_ts");
  state.roomCode = "";
  state.playerId = "";
  state.token = "";
  state.game = null;
  if (state.ws) {
    state.ws.close();
    state.ws = null;
  }
  render();
}

// Smooth countdown bar every 500ms
setInterval(() => {
  if (!state.game) return;
  let dirty = false;
  if (state.game.auction && state.game.auction.seconds_left > 0) {
    state.game.auction.seconds_left = Math.max(0, +(state.game.auction.seconds_left - 0.5).toFixed(1));
    dirty = true;
  }
  if (state.game.phase === "transfer" && state.game.transfer_stage === "sell" && state.game.transfer_seconds_left > 0) {
    state.game.transfer_seconds_left = Math.max(0, +(state.game.transfer_seconds_left - 0.5).toFixed(1));
    dirty = true;
  }
  if (state.game.pending && state.game.pending.seconds_left > 0) {
    state.game.pending.seconds_left = Math.max(0, +(state.game.pending.seconds_left - 0.5).toFixed(1));
    dirty = true;
  }
  if (dirty) {
    const bar = document.getElementById("live-timer-bar");
    const txt = document.getElementById("live-timer-txt");
    if (bar && txt) {
      let cur = 0, max = 30;
      if (state.game.auction) { cur = state.game.auction.seconds_left; max = state.game.auction.lot_duration || 30; }
      else if (state.game.phase === "transfer") { cur = state.game.transfer_seconds_left; max = 25; }
      else if (state.game.pending) { cur = state.game.pending.seconds_left; max = 25; }
      bar.style.width = `${Math.min(100, (cur / max) * 100)}%`;
      txt.textContent = `${Math.ceil(cur)}s`;
    }
  }
}, 500);

function updateChatDock() {
  if (!$chatDock) return;
  const g = state.game;
  if (!g) {
    $chatDock.classList.add("hidden");
    return;
  }
  $chatDock.classList.remove("hidden");

  if (!state.chatMounted) {
    state.chatMounted = true;
    $chatDock.innerHTML = `
      <div class="chat-dock-head" id="chat-dock-head">
        <span id="chat-dock-title"></span>
        <span id="chat-dock-chevron">▲</span>
      </div>
      <div class="chat-dock-messages" id="chat-dock-messages"></div>
      <div class="chat-dock-input-row">
        <input id="chat-dock-input" class="chat-dock-input" maxlength="200" placeholder="" autocomplete="off" />
        <button type="button" class="btn btn-sm btn-primary" id="chat-dock-send" style="padding:4px 9px; font-size:11px;">Send</button>
      </div>
    `;
    const head = document.getElementById("chat-dock-head");
    const inp = document.getElementById("chat-dock-input");
    const btnSend = document.getElementById("chat-dock-send");

    const setExpanded = (val) => {
      state.chatExpanded = val;
      $chatDock.classList.toggle("expanded", state.chatExpanded);
      document.getElementById("chat-dock-chevron").textContent = state.chatExpanded ? "▼" : "▲";
      if (state.chatExpanded && state.game && Array.isArray(state.game.chat) && state.game.chat.length) {
        state.lastSeenChatSeq = state.game.chat[state.game.chat.length - 1].seq;
        const box = document.getElementById("chat-dock-messages");
        if (box) box.scrollTop = box.scrollHeight;
      }
      updateChatDock();
    };

    head.onclick = () => setExpanded(!state.chatExpanded);
    inp.onfocus = () => { if (!state.chatExpanded) setExpanded(true); };
    inp.oninput = () => { if (!state.chatExpanded) setExpanded(true); };

    const doSend = () => {
      const txt = inp.value.trim();
      if (!txt) return;
      inp.value = "";
      sendAction({ action: "chat", text: txt });
    };
    btnSend.onclick = doSend;
    inp.onkeydown = (e) => { if (e.key === "Enter") doSend(); };
  }

  const msgs = Array.isArray(g.chat) ? g.chat : [];
  if (state.chatExpanded && msgs.length) {
    state.lastSeenChatSeq = msgs[msgs.length - 1].seq;
  }
  const unread = msgs.filter((m) => m.seq > state.lastSeenChatSeq).length;
  const titleEl = document.getElementById("chat-dock-title");
  const inpEl = document.getElementById("chat-dock-input");
  const sendEl = document.getElementById("chat-dock-send");
  if (titleEl) {
    titleEl.innerHTML = `${state.lang === "zh" ? "聊天" : "Chat"}${unread > 0 ? `<span class="chat-unread-dot">${unread}</span>` : ""}`;
  }
  if (inpEl) inpEl.placeholder = state.lang === "zh" ? "输入聊天..." : "Type to chat...";
  if (sendEl) sendEl.textContent = state.lang === "zh" ? "发送" : "Send";

  const box = document.getElementById("chat-dock-messages");
  if (box) {
    const newHtml = msgs.length
      ? msgs
          .map(
            (m) => `
          <div class="chat-msg-row">
            <span class="chat-msg-author" style="color:${m.color === "#1e293b" ? "#94a3b8" : m.color};">${escapeHtml(m.name)}:</span>
            <span>${escapeHtml(m.text)}</span>
          </div>
        `
          )
          .join("")
      : `<div style="color:var(--muted); font-size:11.5px;">${state.lang === "zh" ? "暂无消息" : "No messages yet."}</div>`;
    if (box.innerHTML !== newHtml) {
      box.innerHTML = newHtml;
      box.scrollTop = box.scrollHeight;
    }
  }
}

// ================= SANGUOSHA IDENTITY ROLE DEFINITIONS & FLIPPABLE CARD =================

const ROLE_META = {
  emperor: {
    emo: "👑",
    en: "Emperor",
    zh: "主公",
    goal_en: "Eliminate the Rebel and Spy to win! (Your Loyalist wins with you.)",
    goal_zh: "消灭所有反贼和内奸即可获胜！（忠臣与你共同获胜）",
    rule_en: "Public role — everyone knows you are the Emperor and you act FIRST. Penalty: if you accidentally kill your Loyalist, you discard all cards & gear!",
    rule_zh: "明置身份，全场可见且首回合先手。注意：若误杀忠臣，须弃置全部手牌与装备！",
  },
  loyalist: {
    emo: "🛡️",
    en: "Loyalist",
    zh: "忠臣",
    goal_en: "Protect the 👑 Emperor! Help eliminate the Rebel and Spy.",
    goal_zh: "保护【👑主公】！协助消灭反贼与内奸。",
    rule_en: "Secret role! You win together with the Emperor even if you fall in battle. Help the Emperor recognize you without getting killed by mistake!",
    rule_zh: "暗置身份！只要主公获胜，即使你阵亡也会一起赢得胜利。",
  },
  rebel: {
    emo: "🗡️",
    en: "Rebel",
    zh: "反贼",
    goal_en: "Eliminate the 👑 Emperor! You win the instant the Emperor dies (unless only the Spy survives).",
    goal_zh: "击杀【👑主公】！主公阵亡即刻获胜（除非场上只剩内奸一人）。",
    rule_en: "Secret role! Anyone who kills a Rebel draws +3 bonus cards and earns +6 gold.",
    rule_zh: "暗置身份！任何击杀反贼的玩家都会摸3张牌并获得+6赏金。",
  },
  spy: {
    emo: "🐍",
    en: "Spy",
    zh: "内奸",
    goal_en: "Be the LAST SURVIVOR standing! First eliminate the Rebel (& Loyalist), then defeat the 👑 Emperor 1-on-1.",
    goal_zh: "成为最后唯一的幸存者！先消灭反贼与忠臣，最后单挑击败【👑主公】。",
    rule_en: "Secret role! Careful: if the Emperor dies while the Rebel is still alive, the Rebel wins—not you!",
    rule_zh: "暗置身份！小心：若反贼还活着时主公先阵亡，则是反贼获胜！",
  },
};

function renderRoleBadge(p, g) {
  if (!g || !g.roles_enabled || !p || !p.role) return "";
  const zh = state.lang === "zh";
  if (p.role === "hidden") {
    const aliveUnrevealed = (g.players || []).filter((x) => x.alive && !x.role_revealed).length;
    const totalP = (g.players || []).length;
    const poolTxt =
      totalP >= 4
        ? (zh ? "未知身份（可能：忠臣 / 反贼 / 内奸）" : "Secret Role (Loyalist, Rebel, or Spy)")
        : totalP === 3
        ? (zh ? "未知身份（可能：反贼 / 内奸）" : "Secret Role (Rebel or Spy)")
        : (zh ? "未知身份" : "Secret Role");
    return `<span class="role-badge role-hidden" title="${escapeHtml(`${poolTxt} · ${aliveUnrevealed} ${zh ? "名暗置玩家存活" : "hidden alive"}`)}">❓ ${zh ? "暗置身份" : "Secret Role"}</span>`;
  }
  const m = ROLE_META[p.role];
  if (!m) return "";
  const tip = `${m.emo} ${zh ? m.zh : m.en}: ${zh ? m.goal_zh : m.goal_en} ${zh ? m.rule_zh : m.rule_en}`;
  return `<span class="role-badge role-${p.role}" title="${escapeHtml(tip)}">${m.emo} ${zh ? m.zh : m.en}</span>`;
}

function renderMyRoleCard(me, g, opts = {}) {
  if (!g || !g.roles_enabled || !me || !me.role || !ROLE_META[me.role]) return "";
  const m = ROLE_META[me.role];
  const zh = state.lang === "zh";
  const hidden = !!state.roleCardHidden;
  const compactCls = opts.compact ? "compact" : "";
  const tipPosCls = opts.tipDown ? "tip-down" : "";
  const moveAttr = opts.moveId ? `data-move-id="${opts.moveId}"` : "";

  const tipHtml = hidden
    ? `
      <div class="role-hover-tip">
        <div class="role-tip-title">🔒 ${zh ? "身份牌已翻面隐藏" : "Role Card Flipped Down"}</div>
        <div class="role-tip-goal">${zh ? "防止旁人偷看屏幕。点击卡片翻回正面查看身份与目标！" : "Hidden so nobody peeking at your screen can see your role. Click to flip face-up!"}</div>
      </div>
    `
    : `
      <div class="role-hover-tip">
        <div class="role-tip-title">${m.emo} ${m.en.toUpperCase()} · ${m.zh}</div>
        <div class="role-tip-goal">🎯 ${zh ? "胜利目标：" : "Goal: "}${zh ? m.goal_zh : m.goal_en}</div>
        <div class="role-tip-rule">${zh ? m.rule_zh : m.rule_en}</div>
      </div>
    `;

  return `
    <div class="role-card-wrap ${compactCls} ${tipPosCls} ${hidden ? "is-flipped" : ""}" data-flip-role-card="1" ${moveAttr} tabindex="0" aria-label="${escapeHtml(m.en)}">
      ${tipHtml}
      <div class="role-card-inner">
        <div class="role-card-face role-card-front role-${me.role}">
          <div class="role-card-top-tag">${zh ? "我的身份" : "YOUR ROLE"}</div>
          <div class="role-card-emo">${m.emo}</div>
          <div>
            <div class="role-card-title">${zh ? m.zh : m.en.toUpperCase()}</div>
            <div class="role-card-zh">${zh ? m.en : m.zh}</div>
          </div>
          <div class="role-card-hint">${zh ? "点击翻面隐藏" : "Click to hide"}</div>
        </div>
        <div class="role-card-face role-card-back">
          <div class="role-card-seal">身份</div>
          <div class="role-card-title" style="font-size:11px; color:#fef08a;">${zh ? "已隐藏" : "HIDDEN"}</div>
          <div class="role-card-hint">${zh ? "点击偷看" : "Click to peek"}</div>
        </div>
      </div>
    </div>
  `;
}

function wireRoleCardFlip() {
  document.querySelectorAll("[data-flip-role-card]").forEach((el) => {
    el.onclick = (e) => {
      if (state.uiMoveMode) return;
      e.stopPropagation();
      state.roleCardHidden = !state.roleCardHidden;
      if (window.SFX && window.SFX.click) window.SFX.click();
      render();
    };
  });
}

function render() {
  updateTopbar();
  updateChatDock();
  if (!state.game) {
    $app.classList.remove("battle-mode");
    renderHome();
    return;
  }
  const phase = state.game.phase;
  if (phase === "battle") $app.classList.add("battle-mode");
  else $app.classList.remove("battle-mode");

  if (phase === "lobby") renderLobby();
  else if (phase === "auction") renderAuction();
  else if (phase === "transfer") {
    if (state.game.transfer_stage === "sell") renderTransferSell();
    else renderAuction();
  } else if (phase === "battle") renderBattle();
  else if (phase === "gameover") renderGameOver();
  wireRoleCardFlip();
  applyUiOffsets();
}

function renderAvatarPickerHtml(gender, shirtColor) {
  return `
    <div class="avatar-picker-box">
      <div class="avatar-preview">${renderMiniPersonSVG(gender, shirtColor, 54)}</div>
      <div style="flex:1;">
        <div class="gender-pills">
          ${["male", "female", "neutral"]
            .map((g) => `<button type="button" class="gender-pill ${gender === g ? "active" : ""}" data-pick-gender="${g}">${t(g)}</button>`)
            .join("")}
        </div>
        <div class="color-swatches">
          ${SHIRT_COLORS.map((c) => `<button type="button" class="swatch ${shirtColor === c ? "active" : ""}" data-pick-color="${c}" style="background:${c};"></button>`).join("")}
        </div>
      </div>
    </div>
  `;
}

// ================= 1. HOME =================

function renderHome() {
  const urlRoom = new URLSearchParams(location.search).get("room") || "";
  const lanUrl = getShareUrl("");

  let authSectionHtml = "";
  if (state.user) {
    authSectionHtml = `
      <div class="account-bar">
        <div style="display:flex; align-items:center; gap:10px;">
          <div class="mini-person-wrap" style="width:40px; height:40px; border-color:${state.user.shirt_color};">
            ${renderMiniPersonSVG(state.user.gender, state.user.shirt_color, 34)}
          </div>
          <div style="text-align:left;">
            <div style="font-weight:700; font-size:14px;">${escapeHtml(state.user.username)}</div>
            <div style="font-size:12px; color:#fde047;">
              ${state.user.wins} ${t("wins")} · ${state.user.games_played} ${t("games")}
            </div>
          </div>
        </div>
        <button class="btn btn-sm btn-outline" id="btn-sign-out">${t("signOut")}</button>
      </div>
      ${renderAvatarPickerHtml(state.user.gender, state.user.shirt_color)}
    `;
  } else {
    authSectionHtml = `
      <div class="auth-tabs">
        <button type="button" class="auth-tab ${state.authTab === "login" ? "active" : ""}" data-auth-tab="login">${t("signIn")}</button>
        <button type="button" class="auth-tab ${state.authTab === "register" ? "active" : ""}" data-auth-tab="register">${t("createAccount")}</button>
        <button type="button" class="auth-tab ${state.authTab === "guest" ? "active" : ""}" data-auth-tab="guest">${t("guestMode")}</button>
      </div>
      ${
        state.authTab === "guest"
          ? `
        <div style="text-align:left;">
          <label style="font-size:12px; color:var(--muted); font-weight:600;">${t("yourName")}</label>
          <input id="inp-name" class="input" maxlength="18" placeholder="${t("namePlaceholder")}" value="${escapeHtml(state.name)}" style="margin-top:5px;" />
        </div>
        ${renderAvatarPickerHtml(state.gender, state.shirtColor)}
      `
          : `
        <div style="text-align:left; display:flex; flex-direction:column; gap:8px;">
          <input id="inp-auth-user" class="input" maxlength="18" placeholder="${t("username")}" value="${escapeHtml(state.name)}" />
          <div style="position:relative; display:flex; align-items:center;">
            <input id="inp-auth-pass" class="input" type="password" placeholder="${t("password")}" style="padding-right:58px;" />
            <button type="button" id="btn-toggle-pw" style="position:absolute; right:8px; background:none; border:none; color:var(--muted); font-size:11px; font-weight:700; cursor:pointer; padding:4px 6px;">${state.lang === "zh" ? "显示" : "Show"}</button>
          </div>
        </div>
        <div id="auth-error-msg" style="display:none; color:#fca5a5; font-size:12px; font-weight:700; margin-top:8px; text-align:left;"></div>
        ${state.authTab === "register" ? renderAvatarPickerHtml(state.gender, state.shirtColor) : ""}
        <button id="btn-auth-submit" class="btn btn-primary btn-block" style="margin-top:10px;">
          ${state.authTab === "login" ? t("signIn") : t("createAccount")}
        </button>
      `
      }
    `;
  }

  const showPlayButtons = Boolean(state.user) || state.authTab === "guest";

  $app.innerHTML = `
    <div class="home-grid">
      <div class="panel" style="text-align:center;">
        <div class="hero-title">${t("title")}</div>
        <div class="hero-sub">${t("tagline")}</div>

        ${authSectionHtml}

        ${
          showPlayButtons
            ? `
          <button id="btn-create" class="btn btn-primary btn-block" style="margin-top:14px;">
            ${t("createParty")}
          </button>

          <div class="cmd-bar" style="margin-top:10px;">
            <input id="inp-code" class="cmd-input" maxlength="5" placeholder="${t("roomCodePlaceholder")}" value="${escapeHtml(urlRoom.toUpperCase())}" style="text-transform:uppercase; letter-spacing:2px;" />
            <button id="btn-join" class="btn btn-sm btn-outline" style="white-space:nowrap;">${t("joinParty")}</button>
          </div>
          <div style="font-size:12px; color:var(--muted); margin-top:10px;">${t("joinHint")}</div>
        `
            : ""
        }
      </div>

      ${
        state.serverInfo
          ? `
        <div class="wifi-banner">
          <div>
            <div style="font-weight:600; color:#e2e8f0;">${t("wifiTitle")}</div>
            <div class="wifi-url">${lanUrl}</div>
          </div>
          <button class="btn btn-sm btn-outline" id="btn-copy-wifi">${t("copyLink")}</button>
        </div>
      `
          : ""
      }
    </div>
  `;

  document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.onclick = () => {
      state.authTab = btn.dataset.authTab;
      render();
    };
  });

  const signOutBtn = document.getElementById("btn-sign-out");
  if (signOutBtn) signOutBtn.onclick = signOut;

  const togglePwBtn = document.getElementById("btn-toggle-pw");
  if (togglePwBtn) {
    togglePwBtn.onclick = () => {
      const pw = document.getElementById("inp-auth-pass");
      if (!pw) return;
      const showing = pw.type === "text";
      pw.type = showing ? "password" : "text";
      togglePwBtn.textContent = showing
        ? (state.lang === "zh" ? "显示" : "Show")
        : (state.lang === "zh" ? "隐藏" : "Hide");
    };
  }

  const authSubmit = document.getElementById("btn-auth-submit");
  if (authSubmit) {
    const doAuth = async () => {
      const username = document.getElementById("inp-auth-user").value.trim();
      const password = document.getElementById("inp-auth-pass").value;
      const errEl = document.getElementById("auth-error-msg");
      if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
      authSubmit.disabled = true;
      try {
        const endpoint = state.authTab === "login" ? "/api/auth/login" : "/api/auth/register";
        const body =
          state.authTab === "login"
            ? { username, password }
            : { username, password, gender: state.gender, shirt_color: state.shirtColor };
        const data = await apiFetch(endpoint, { method: "POST", body: JSON.stringify(body) });
        state.authToken = data.token;
        state.user = data.user;
        state.name = data.user.username;
        state.gender = data.user.gender;
        state.shirtColor = data.user.shirt_color;
        localStorage.setItem("pk_auth_token", state.authToken);
        localStorage.setItem("pk_name", state.name);
        await refreshFriends();
        connectUserWS();
        updateTopbar();
        render();
      } catch (e) {
        authSubmit.disabled = false;
        if (errEl) { errEl.textContent = e.message; errEl.style.display = "block"; }
        showToast(e.message, false);
      }
    };
    authSubmit.onclick = doAuth;
    document.getElementById("inp-auth-pass").onkeydown = (e) => {
      if (e.key === "Enter") doAuth();
    };
  }

  document.querySelectorAll("[data-pick-gender]").forEach((btn) => {
    btn.onclick = async () => {
      const nameEl = document.getElementById("inp-name") || document.getElementById("inp-auth-user");
      if (nameEl) state.name = nameEl.value;
      state.gender = btn.dataset.pickGender;
      localStorage.setItem("pk_gender", state.gender);
      if (state.user) {
        const res = await apiFetch("/api/auth/avatar", { method: "POST", body: JSON.stringify({ gender: state.gender }) });
        state.user = res.user;
      }
      render();
    };
  });
  document.querySelectorAll("[data-pick-color]").forEach((btn) => {
    btn.onclick = async () => {
      const nameEl = document.getElementById("inp-name") || document.getElementById("inp-auth-user");
      if (nameEl) state.name = nameEl.value;
      state.shirtColor = btn.dataset.pickColor;
      localStorage.setItem("pk_shirt", state.shirtColor);
      if (state.user) {
        const res = await apiFetch("/api/auth/avatar", { method: "POST", body: JSON.stringify({ shirt_color: state.shirtColor }) });
        state.user = res.user;
      }
      render();
    };
  });

  const saveName = () => {
    if (state.user) return state.user.username;
    const val = (document.getElementById("inp-name")?.value || "").trim() || "Player";
    state.name = val;
    localStorage.setItem("pk_name", val);
    return val;
  };

  const btnCreate = document.getElementById("btn-create");
  if (btnCreate) {
    btnCreate.onclick = () => {
      const name = saveName();
      connectWS({
        action: "create_room",
        name,
        gender: state.gender,
        shirt_color: state.shirtColor,
        auth_token: state.authToken || null,
      });
    };
  }

  const btnJoin = document.getElementById("btn-join");
  if (btnJoin) {
    btnJoin.onclick = () => {
      const name = saveName();
      const code = document.getElementById("inp-code").value.trim().toUpperCase();
      if (!code) { showToast(t("roomCodePlaceholder")); return; }
      connectWS({
        action: "join_room",
        code,
        name,
        gender: state.gender,
        shirt_color: state.shirtColor,
        auth_token: state.authToken || null,
      });
    };
  }

  const copyBtn = document.getElementById("btn-copy-wifi");
  if (copyBtn) copyBtn.onclick = () => copyText(lanUrl);
}

// ================= 2. LOBBY =================

function renderLobby() {
  const g = state.game;
  const me = getMe();
  const isHost = g.host_id === state.playerId;
  const inviteUrl = getShareUrl(g.code);

  $app.innerHTML = `
    <div class="home-grid">
      <div class="panel">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <span style="font-size:12px; color:var(--muted); font-weight:600;">${t("roomCode")}</span>
          <button class="btn btn-sm btn-outline" id="btn-leave">${t("leaveRoom")}</button>
        </div>

        <div class="room-code-box">
          <div class="room-code-val">${g.code}</div>
          <button class="btn btn-sm btn-outline" id="btn-copy-invite">${t("copyLink")}</button>
        </div>

        <div style="font-size:11px; color:var(--muted); margin-bottom:10px; word-break:break-all;">${inviteUrl}</div>

        ${me ? renderAvatarPickerHtml(me.gender, me.shirt_color) : ""}

        <div class="lobby-mode-box">
          <div style="font-size:11.5px; color:var(--muted); font-weight:700; margin-bottom:6px;">
            ${state.lang === "zh" ? "身份模式（三国杀经典玩法）" : "Identity Roles"}
          </div>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn btn-sm ${g.roles_enabled !== false ? "btn-primary" : "btn-outline"}" style="flex:1;" data-lobby-roles="1" ${!isHost ? "disabled" : ""}>
              👑 ${state.lang === "zh" ? "身份模式" : "Roles Mode"}
            </button>
            <button type="button" class="btn btn-sm ${g.roles_enabled === false ? "btn-primary" : "btn-outline"}" style="flex:1;" data-lobby-roles="0" ${!isHost ? "disabled" : ""}>
              ⚔️ ${state.lang === "zh" ? "自由混战" : "Free-for-All"}
            </button>
          </div>
          ${
            g.roles_enabled !== false
              ? `<div class="role-preview-strip">
                  <span class="role-badge role-emperor" title="${escapeHtml(ROLE_META.emperor.goal_en)}">👑 ${state.lang === "zh" ? "主公" : "Emperor"}</span>
                  ${g.players.length >= 4 ? `<span class="role-badge role-loyalist" title="${escapeHtml(ROLE_META.loyalist.goal_en)}">🛡️ ${state.lang === "zh" ? "忠臣" : "Loyalist"}</span>` : ""}
                  <span class="role-badge role-rebel" title="${escapeHtml(ROLE_META.rebel.goal_en)}">🗡️ ${state.lang === "zh" ? "反贼" : "Rebel"}</span>
                  ${g.players.length >= 3 ? `<span class="role-badge role-spy" title="${escapeHtml(ROLE_META.spy.goal_en)}">🐍 ${state.lang === "zh" ? "内奸" : "Spy"}</span>` : ""}
                </div>
                <div style="font-size:11px; color:var(--muted); margin-top:6px;">
                  ${
                    state.lang === "zh"
                      ? (g.players.length >= 4 ? "4人局：主公、忠臣、反贼、内奸" : g.players.length === 3 ? "3人局：主公、反贼、内奸（4人自动加入忠臣）" : "3人局：主公/反贼/内奸 · 4人局自动加入忠臣")
                      : (g.players.length >= 4 ? "4 players: Emperor, Loyalist, Rebel & Spy" : g.players.length === 3 ? "3 players: Emperor, Rebel & Spy (+Loyalist at 4p)" : "3p: Emperor, Rebel & Spy · 4p adds Loyalist!")
                  }
                </div>`
              : `<div style="font-size:11px; color:var(--muted); margin-top:6px;">${state.lang === "zh" ? "无隐藏身份，最后存活者获胜。" : "No secret roles — last player standing wins."}</div>`
          }
        </div>

        <div class="section-header" style="margin-top:14px;">
          <span>${t("players")} (${g.players.length}/4)</span>
        </div>

        <div class="seat-list">
          ${g.players
            .map(
              (p) => `
            <div class="seat-item">
              <div style="display:flex; align-items:center; gap:10px;">
                <div class="mini-person-wrap" style="width:36px; height:36px; border-color:${p.shirt_color};">
                  ${renderMiniPersonSVG(p.gender, p.shirt_color, 32)}
                </div>
                <div>
                  <strong>${escapeHtml(p.name)}</strong>
                  ${p.user_id != null ? `<span style="font-size:11px; color:#fde047; margin-left:6px;">${p.wins}W</span>` : ""}
                  <div style="display:flex; gap:4px; margin-top:2px;">
                    ${p.id === g.host_id ? `<span class="badge badge-host">${t("host")}</span>` : ""}
                    ${p.is_bot ? `<span class="badge badge-bot">${t("bot")}</span>` : ""}
                  </div>
                </div>
              </div>
              ${
                isHost && p.is_bot
                  ? `<button class="btn btn-sm btn-outline" data-remove-bot="${p.id}">${t("remove")}</button>`
                  : `<span style="font-size:11px; color:${p.connected ? "#4ade80" : "#f87171"}">●</span>`
              }
            </div>
          `
            )
            .join("")}
        </div>

        ${
          isHost
            ? `
          <button class="btn btn-outline btn-block" id="btn-add-bot" ${g.players.length >= 4 ? "disabled" : ""}>${t("addBot")}</button>
          <button class="btn btn-primary btn-block" id="btn-start" style="margin-top:10px;" ${g.players.length < 2 ? "disabled" : ""}>
            ${t("startAuction")}
          </button>
          ${g.players.length < 2 ? `<div style="font-size:12px; color:#fde047; text-align:center; margin-top:8px;">${t("needTwoPlayers")}</div>` : ""}
        `
            : `<div style="text-align:center; color:var(--muted); padding:14px 0;">${t("waitingHost")}</div>`
        }

        ${
          state.user && state.friendsData.friends.length
            ? `
          <div style="margin-top:16px; padding-top:12px; border-top:1px solid var(--border);">
            <div class="section-header"><span>${t("inviteFriendsTitle")}</span></div>
            ${state.friendsData.friends
              .map(
                (f) => `
              <div class="friend-row">
                <div style="display:flex; align-items:center; gap:8px;">
                  ${renderMiniPersonSVG(f.gender, f.shirt_color, 24)}
                  <span style="font-size:13px; font-weight:600;">
                    <span class="status-dot ${f.online ? "on" : "off"}"></span>${escapeHtml(f.username)}
                  </span>
                </div>
                <button class="btn btn-sm btn-outline" data-lobby-invite="${f.id}" ${!f.online ? "disabled" : ""}>
                  ${f.online ? t("invite") : t("offline")}
                </button>
              </div>
            `
              )
              .join("")}
          </div>
        `
            : ""
        }
      </div>
    </div>
  `;

  document.getElementById("btn-leave").onclick = leaveRoom;
  document.getElementById("btn-copy-invite").onclick = () => copyText(inviteUrl);

  document.querySelectorAll("[data-lobby-invite]").forEach((btn) => {
    btn.onclick = async () => {
      try {
        await apiFetch("/api/invite", { method: "POST", body: JSON.stringify({ friend_id: +btn.dataset.lobbyInvite, room_code: g.code }) });
        btn.textContent = t("invited");
        btn.disabled = true;
        showToast(t("inviteSent"), true);
      } catch (e) {
        showToast(e.message, false);
      }
    };
  });

  document.querySelectorAll("[data-pick-gender]").forEach((btn) => {
    btn.onclick = () => {
      state.gender = btn.dataset.pickGender;
      localStorage.setItem("pk_gender", state.gender);
      sendAction({ action: "update_avatar", gender: state.gender });
    };
  });
  document.querySelectorAll("[data-pick-color]").forEach((btn) => {
    btn.onclick = () => {
      state.shirtColor = btn.dataset.pickColor;
      localStorage.setItem("pk_shirt", state.shirtColor);
      sendAction({ action: "update_avatar", shirt_color: state.shirtColor });
    };
  });

  if (isHost) {
    document.querySelectorAll("[data-lobby-roles]").forEach((btn) => {
      btn.onclick = () => sendAction({ action: "set_lobby_config", roles_enabled: btn.dataset.lobbyRoles === "1" });
    });
    document.getElementById("btn-add-bot").onclick = () => sendAction({ action: "add_bot" });
    document.getElementById("btn-start").onclick = () => sendAction({ action: "start_game" });
    document.querySelectorAll("[data-remove-bot]").forEach((btn) => {
      btn.onclick = () => sendAction({ action: "remove_bot", bot_id: btn.dataset.removeBot });
    });
  }
}

// ================= 3. 4-CORNER AUCTION TABLETOP =================

function renderCornerCard(p, auc, isMe) {
  if (!p) return "";
  const isLeading = auc.highest_bidder === p.id;
  const isBidding = auc.bid_turn_id === p.id;
  const hasPassed = auc.passed.includes(p.id);
  const myLatestBid = auc.player_bids ? auc.player_bids[p.id] : null;

  let bidStatusHtml = `<span>${t("latestBid")}</span><span>—</span>`;
  let bidCls = "";
  if (isLeading && myLatestBid) {
    bidStatusHtml = `<span>${t("leading")}</span><span>${myLatestBid}</span>`;
    bidCls = "leading";
  } else if (hasPassed) {
    bidStatusHtml = `<span>${t("passed")}</span><span>${myLatestBid ? `${myLatestBid}` : "—"}</span>`;
    bidCls = "passed";
  } else if (myLatestBid) {
    bidStatusHtml = `<span>${t("latestBid")}</span><span>${myLatestBid}</span>`;
  }

  return `
    <div class="corner-card ${isLeading ? "is-leading" : ""} ${isBidding ? "is-bidding" : ""} ${isMe ? "is-me" : ""}" style="border-color:${isBidding ? "#f8fafc" : isLeading ? "#eab308" : p.shirt_color};">
      <div class="corner-head">
        <div class="mini-person-wrap" style="border-color:${p.shirt_color};">
          ${renderMiniPersonSVG(p.gender, p.shirt_color, 34)}
        </div>
        <div style="min-width:0; flex:1;">
          <div class="corner-name" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
            <span>${escapeHtml(p.name)}</span>
            ${!isMe ? renderRoleBadge(p, state.game) : ""}
            ${isBidding ? `<span class="badge badge-host">${t("biddingNow")}</span>` : ""}
          </div>
          <div class="corner-money" style="display:flex; align-items:center; gap:6px; margin-top:2px;">
            <span style="background:rgba(234,179,8,0.22); border:1px solid rgba(234,179,8,0.65); color:#fde047; font-weight:900; padding:1px 7px; border-radius:3px; font-size:12.5px;">${p.budget}</span>
            <span>${p.squad.length + p.bench.length}/9 ${t("generalsOwned")}</span>
          </div>
        </div>
        ${isMe ? renderMyRoleCard(p, state.game, { compact: true }) : ""}
      </div>

      <div class="corner-bid-pill ${bidCls}">${bidStatusHtml}</div>

      <div class="corner-roster">
        ${
          p.squad.length || p.bench.length
            ? [
                ...p.squad.map((s) => `<span class="roster-chip">${localized(s, "name")}</span>`),
                ...p.bench.map((s) => `<span class="roster-chip" style="opacity:0.7;">[R] ${localized(s, "name")}</span>`),
              ].join("")
            : `<span style="font-size:11px; color:var(--muted);">${t("noPlayersYet")}</span>`
        }
      </div>
    </div>
  `;
}

function renderOpenBidChip(p, auc) {
  if (!p) return `<div class="open-bid-chip empty-corner"></div>`;
  const pLead = auc.highest_bidder === p.id;
  const pTurn = auc.bid_turn_id === p.id;
  const pPass = auc.passed.includes(p.id);
  const pBid = auc.player_bids ? auc.player_bids[p.id] : null;
  const valText = pLead && pBid ? `${pBid}` : pPass ? t("passed") : pBid ? `${pBid}` : pTurn ? t("biddingNow") : "—";
  return `
    <div class="open-bid-chip ${pLead ? "leading" : ""} ${pTurn ? "bidding-now" : ""} ${pPass ? "passed" : ""}" style="border-color:${pTurn ? "#f8fafc" : pLead ? "#fde047" : p.shirt_color};">
      <div style="display:flex; align-items:center; gap:4px; max-width:100%;">
        ${renderMiniPersonSVG(p.gender, p.shirt_color, 18)}
        <span class="open-bid-name">${escapeHtml(p.name)}</span>
        <span style="font-size:10.5px; font-weight:900; color:#fde047; background:rgba(234,179,8,0.18); border:1px solid rgba(234,179,8,0.45); padding:0 5px; border-radius:3px;">${p.budget}</span>
      </div>
      <div class="open-bid-val">${valText}</div>
    </div>
  `;
}

function renderAuction() {
  const g = state.game;
  const me = getMe();
  const auc = g.auction;
  if (!auc || !me) return;

  const star = auc.player;
  const isTransfer = auc.mode === "transfer";
  const minBid = auc.current_bid === 0 ? 1 : auc.current_bid + 1;
  const isMyBidTurn = auc.bid_turn_id === me.id;
  const isLeading = auc.highest_bidder === me.id;
  const hasPassed = auc.passed.includes(me.id);
  const canBid = isMyBidTurn && !hasPassed && me.alive && me.max_bid >= minBid;
  const maxDur = auc.lot_duration || 25;
  const currentBidder = g.players.find((p) => p.id === auc.bid_turn_id);

  // Spatial 2x2 corner layout: ONLY ALIVE players (fixes dead players reappearing in auction!)
  const aliveOthers = g.players.filter((p) => p.id !== me.id && p.alive);
  const corners = {
    tl: aliveOthers[0] || null,
    tr: aliveOthers[1] || null,
    bl: aliveOthers[2] || null,
    br: me.alive ? me : null,
  };

  let lastSaleHtml = "";
  if (g.last_sale) {
    const ls = g.last_sale;
    const pName = state.lang === "zh" ? ls.player_name_zh : ls.player_name_en;
    if (ls.unsold) {
      lastSaleHtml = `<div class="last-sale-banner unsold"><span>${escapeHtml(pName)} — ${t("unsoldLabel")}</span></div>`;
    } else {
      lastSaleHtml = `
        <div class="last-sale-banner" style="border-color:${ls.winner_color || "#86efac"};">
          <span>${t("soldTo")}:</span>
          <span><b>${escapeHtml(pName)}</b></span>
          <span>→</span>
          <span style="display:inline-flex; align-items:center; gap:5px; background:rgba(0,0,0,0.28); padding:2px 8px; border-radius:999px;">
            ${renderMiniPersonSVG(ls.winner_gender || "male", ls.winner_color || "#2563eb", 18)}
            ${escapeHtml(ls.winner_name)}
          </span>
          <span style="color:#fef08a;">${ls.price}</span>
          ${ls.reserve_triggered ? `<span class="badge badge-host">${t("reserveTag")}</span>` : ""}
        </div>
      `;
    }
  }

  // 2x2 grid matching the exact 4 corners: TL, TR on row 1; BL, BR (you!) on row 2
  const openBidsHtml = `
    <div class="open-bids-grid">
      ${renderOpenBidChip(corners.tl, auc)}
      ${renderOpenBidChip(corners.tr, auc)}
      ${renderOpenBidChip(corners.bl, auc)}
      ${renderOpenBidChip(corners.br, auc)}
    </div>
  `;

  $app.innerHTML = `
    <div class="auction-table">
      <div class="corner-slot corner-tl">${renderCornerCard(corners.tl, auc, false)}</div>
      <div class="corner-slot corner-tr">${renderCornerCard(corners.tr, auc, false)}</div>

      <div class="auction-center">
        ${lastSaleHtml}
        <div class="center-player-card">
          <div class="auction-top-meta">
            <span>${isTransfer ? t("transferAuctionTitle") : t("auctionTitle")} · ${auc.lot_index + 1}/${auc.total_lots}</span>
            <span id="live-timer-txt" style="font-size:15px;">${Math.ceil(auc.seconds_left)}s</span>
          </div>
          <div class="timer-bar-wrap">
            <div id="live-timer-bar" class="timer-bar-fill" style="width:${Math.min(100, (auc.seconds_left / maxDur) * 100)}%"></div>
          </div>

          <div class="player-portrait-row">
            <div class="player-photo-frame" style="border-color:${star.color}; background:${star.color};">
              <img src="/api/player-photo/${star.id}" alt="${escapeHtml(star.name_en)}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
              <div class="photo-fallback" style="display:none;">${star.badge}</div>
            </div>
            <div style="flex:1; min-width:0;">
              <div class="star-title">${localized(star, "name")}</div>
              <div class="star-meta">
                <span class="badge badge-${star.kingdom}">${t(star.kingdom)}</span>
                <span style="font-size:13px; color:#f87171; font-weight:700;">${star.hp} ${t("hp")}</span>
              </div>
              <div style="font-size:13px; color:var(--muted); margin-top:10px;">
                ${t("currentBid")}: <b style="color:#fde047; font-size:17px;">${auc.current_bid > 0 ? `${auc.current_bid}` : t("noBids")}</b>
              </div>
            </div>
          </div>

          <div class="ability-strip">
            <div class="ability-head">
              <span class="badge badge-${star.skill_type}">${star.skill_type === "active" ? t("activeSkill") : t("passiveSkill")}</span>
              <span>${localized(star, "skill_name")}</span>
            </div>
            <div style="color:#d1d5db; line-height:1.35;">${localized(star, "skill_desc")}</div>
          </div>

          <div class="bid-turn-pill ${isMyBidTurn ? "mine" : ""}">
            ${isMyBidTurn ? t("yourBidTurn") : t("waitingBidTurn", { name: escapeHtml(currentBidder ? currentBidder.name : "") })}
          </div>

          ${openBidsHtml}

          <div class="cmd-bar" style="margin-top:10px;">
            <input
              id="inp-bid-amount"
              class="cmd-input"
              type="number"
              inputmode="numeric"
              min="${minBid}"
              max="${me.max_bid}"
              placeholder="${t("typeBidPlaceholder", { min: minBid })}"
              value="${escapeHtml(state.bidDraft)}"
              ${!canBid ? "disabled" : ""}
            />
            <button class="btn btn-sm btn-primary" id="btn-submit-bid" ${!canBid ? "disabled" : ""}>${t("bid")}</button>
            <button class="btn btn-sm btn-outline" id="btn-pass" ${!isMyBidTurn || hasPassed ? "disabled" : ""}>${hasPassed ? t("passed") : t("pass")}</button>
          </div>

          ${
            g.host_id === me.id && !isTransfer
              ? `<button class="btn btn-sm btn-outline btn-block" id="btn-quick-fill" style="margin-top:10px;">${t("quickFill")}</button>`
              : ""
          }
        </div>
      </div>

      <div class="corner-slot corner-bl">${renderCornerCard(corners.bl, auc, false)}</div>
      <div class="corner-slot corner-br">${renderCornerCard(corners.br, auc, true)}</div>
    </div>
  `;

  const bidInput = document.getElementById("inp-bid-amount");
  const submitBid = () => {
    const val = parseInt((bidInput.value || "").trim(), 10);
    if (isNaN(val)) { showToast(t("typeBidPlaceholder", { min: minBid })); return; }
    if (window.SFX) window.SFX.bid();
    state.bidDraft = "";
    sendAction({ action: "bid", amount: val });
  };

  if (bidInput) {
    bidInput.oninput = () => { state.bidDraft = bidInput.value; };
    bidInput.onkeydown = (e) => { if (e.key === "Enter") submitBid(); };
  }
  document.getElementById("btn-submit-bid").onclick = submitBid;
  document.getElementById("btn-pass").onclick = () => {
    if (window.SFX) window.SFX.pass();
    sendAction({ action: "pass_auction" });
  };
  const qf = document.getElementById("btn-quick-fill");
  if (qf) qf.onclick = () => sendAction({ action: "quick_draft" });
}

// ================= 4. REINFORCEMENT PREP =================

function renderTransferSell() {
  const g = state.game;
  const me = getMe();
  if (!me) return;
  const totalClub = me.squad.length + me.bench.length;

  $app.innerHTML = `
    <div class="panel" style="max-width:760px; margin:0 auto;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <h3 style="margin:0;">${t("transferPrepTitle")}</h3>
        <span id="live-timer-txt" style="font-weight:700; color:#fde047;">${Math.ceil(g.transfer_seconds_left)}s</span>
      </div>
      <div class="timer-bar-wrap" style="margin-top:8px;">
        <div id="live-timer-bar" class="timer-bar-fill" style="width:${Math.min(100, (g.transfer_seconds_left / 25) * 100)}%"></div>
      </div>
      <p style="font-size:13px; color:var(--muted); margin:0 0 12px;">
        ${t("transferPrepDesc")} · <strong style="color:#fde047;">${me.budget}</strong>
      </p>

      <div class="section-header"><span>${t("yourSquad")}</span></div>
      <div class="squad-strip">
        ${me.squad
          .map((s) => {
            const refund = Math.max(1, Math.round((s.bought_price || 4) * 0.7));
            return `
            <div class="squad-card">
              <div class="sq-top">
                <div class="sq-thumb" style="background:${s.color};">
                  <img src="/api/player-photo/${s.id}" alt="" onerror="this.style.display='none'; this.parentElement.textContent='${s.badge}';" />
                </div>
                <div>
                  <div class="sq-name">${localized(s, "name")}</div>
                  <div class="sq-hp">${s.hp} ${t("hp")} · ${t(s.kingdom)}</div>
                </div>
              </div>
              <button class="btn btn-sm btn-danger" data-sell-id="${s.id}" data-bench="0" ${totalClub <= 3 ? "disabled" : ""}>
                ${t("sellFor")}${refund}
              </button>
            </div>
          `;
          })
          .join("")}
      </div>

      ${
        me.bench.length
          ? `
        <div class="section-header" style="margin-top:10px;"><span>${t("yourBench")}</span></div>
        <div class="squad-strip">
          ${me.bench
            .map((s) => {
              const refund = Math.max(1, Math.round((s.bought_price || 4) * 0.7));
              return `
              <div class="squad-card">
                <div class="sq-top">
                  <div class="sq-thumb" style="background:${s.color};">
                    <img src="/api/player-photo/${s.id}" alt="" onerror="this.style.display='none'; this.parentElement.textContent='${s.badge}';" />
                  </div>
                  <div>
                    <div class="sq-name">${localized(s, "name")}</div>
                    <div class="sq-hp">${s.hp} ${t("hp")} · ${t(s.kingdom)}</div>
                  </div>
                </div>
                <button class="btn btn-sm btn-danger" data-sell-id="${s.id}" data-bench="1" ${totalClub <= 3 ? "disabled" : ""}>
                  ${t("sellFor")}${refund}
                </button>
              </div>
            `;
            })
            .join("")}
        </div>
      `
          : ""
      }

      <button class="btn btn-primary btn-block" id="btn-transfer-ready" style="margin-top:14px;" ${me.ready_transfer ? "disabled" : ""}>
        ${me.ready_transfer ? t("waitingOthers") : t("readyForAuction")}
      </button>
    </div>
  `;

  document.querySelectorAll("[data-sell-id]").forEach((btn) => {
    btn.onclick = () => sendAction({ action: "sell_player", roster_id: btn.dataset.sellId, from_bench: btn.dataset.bench === "1" });
  });
  document.getElementById("btn-transfer-ready").onclick = () => sendAction({ action: "transfer_ready" });
}

// ================= 5. BATTLE ARENA WITH UNIVERSAL ABILITY BUTTON =================

function isValidResponseCard(card, ptype, me) {
  const id = card.id;
  const asDodge = id === "dodge" || (me.has_longdan && id === "strike") || (me.has_luoshen && !card.is_red);
  const asStrike = id === "strike" || (me.has_longdan && id === "dodge") || (me.squad.some((s) => s.skill_id === "wusheng") && card.is_red);
  if (ptype === "blade_followup") return asStrike;
  if (ptype === "dodge") return asDodge;
  if (ptype === "duel") return asStrike || id === "nullification";
  if (ptype === "barbarian") return asStrike || id === "nullification";
  if (ptype === "archery") return asDodge || id === "nullification";
  if (ptype === "trick_nullify") return id === "nullification";
  if (ptype === "dying") return id === "peach" || (me.has_qingnang && card.is_red);
  if (ptype === "ganglie_choice") return true;
  return false;
}

function renderBattle() {
  const g = state.game;
  const me = getMe();
  if (!me) return;

  const isMyTurn = g.turn_player_id === me.id && !g.pending;
  const isDraw = isMyTurn && g.turn_phase === "draw";
  const isPlay = isMyTurn && g.turn_phase === "play";
  const isDiscard = isMyTurn && g.turn_phase === "discard";
  const isResponder = g.pending && g.pending.responder_id === me.id;
  const turnPlayer = g.players.find((p) => p.id === g.turn_player_id);
  const opponents = g.players.filter((p) => p.id !== me.id);
  const selectedCardObj = state.selectedCards.length === 1 ? me.hand.find((c) => c.uid === state.selectedCards[0]) : null;
  const needDiscard = Math.max(0, me.hand.length - me.hand_limit);

  const selGen = me.squad.find((s) => s.id === state.selectedGeneralId) || null;
  const selGenUsed = selGen && selGen.skill_type === "active" && selGen.skill_id !== "kurou" && me.skills_used.includes(selGen.id);
  const canUseActiveAbility = isPlay && selGen && selGen.skill_type === "active" && !selGenUsed && (selGen.skill_id !== "kurou" || me.hp > 1);

  // Auto-detect INFINITE Passive Ability based on selected hand card(s) + owned generals!
  const selCardObjs = state.selectedCards.map((u) => me.hand.find((c) => c.uid === u)).filter(Boolean);
  const hasGen = (eff) => me.squad.find((s) => s.skill_id === eff) || null;

  let detectedPassive = null; // { general, label, needsTarget, mode }
  if (isPlay) {
    // 1. Yuan Shao: 2 same-color cards -> Archery Attack (unlimited!)
    const gYuan = hasGen("luanji");
    if (gYuan && selCardObjs.length === 2 && selCardObjs[0].is_red === selCardObjs[1].is_red) {
      detectedPassive = { general: gYuan, needsTarget: false, mode: "luanji" };
    }
    // 2. Single-card conversions (Zhao Yun, Da Qiao, Guan Yu, Gan Ning)
    if (!detectedPassive && selCardObjs.length === 1) {
      const c0 = selCardObjs[0];
      const gZhao = hasGen("longdan");
      const gDaQiao = hasGen("guose");
      const gGuan = hasGen("wusheng");
      const gGan = hasGen("qixi");

      if (gZhao && c0.id === "dodge" && (!selGen || selGen.id === gZhao.id || !gGuan)) {
        detectedPassive = { general: gZhao, needsTarget: true, mode: "strike" };
      } else if (gDaQiao && c0.suit === "♦" && (selGen?.id === gDaQiao.id || !gGuan)) {
        detectedPassive = { general: gDaQiao, needsTarget: true, mode: "indulgence" };
      } else if (gGuan && c0.is_red) {
        detectedPassive = { general: gGuan, needsTarget: true, mode: "strike" };
      } else if (gGan && !c0.is_red) {
        detectedPassive = { general: gGan, needsTarget: true, mode: "dismantle" };
      }
    }
  }

  // FULL-SCREEN RESPONSE OVERLAY when YOU must react!
  let responseHtml = "";
  if (g.pending) {
    const respPlayer = g.players.find((p) => p.id === g.pending.responder_id);
    if (isResponder) {
      const ptype = g.pending.type;
      const msgKey = {
        dodge: "respDodge",
        duel: "respDuel",
        barbarian: "respBarbarian",
        archery: "respArchery",
        trick_nullify: "respNullify",
        dying: "respDying",
        blade_followup: "respBlade",
        ganglie_choice: "respGanglie",
      }[ptype];
      const validCards = me.hand.filter((c) => isValidResponseCard(c, ptype, me));
      const isAmber = ptype === "blade_followup" || ptype === "trick_nullify" || ptype === "kill_capture";

      if (ptype === "kill_capture" && g.pending.captured_general) {
        const cap = g.pending.captured_general;
        const myOwned = [...me.squad, ...me.bench];
        const hasOpenSlot = myOwned.length < 9;
        responseHtml = `
          <div class="fullscreen-prompt">
            <div class="fullscreen-prompt-box amber">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span class="badge badge-host">${state.lang === "zh" ? "击杀收降 · 免费替换" : "KILL CAPTURE · FREE REPLACE"}</span>
                <span id="live-timer-txt" style="font-weight:800; color:#fde047; font-size:15px;">${Math.ceil(g.pending.seconds_left)}s</span>
              </div>
              <div class="timer-bar-wrap" style="margin-bottom:12px;">
                <div id="live-timer-bar" class="timer-bar-fill" style="width:${Math.min(100, (g.pending.seconds_left / 25) * 100)}%"></div>
              </div>

              <div class="fs-title">
                ${state.lang === "zh" ? `你击败了 ${localized(cap, "name")}！卖掉己方1名武将并免费替换他？` : `You defeated ${localized(cap, "name")}! Sell 1 of your generals to replace them for FREE?`}
              </div>

              <div style="display:flex; justify-content:center; align-items:center; gap:12px; margin:10px 0; padding:10px; border-radius:4px; background:rgba(255,255,255,0.05); border:1px solid rgba(234,179,8,0.45); text-align:left;">
                <img src="/api/player-photo/${cap.id}" style="width:66px; height:90px; object-fit:cover; object-position:top; border-radius:4px; border:2px solid #eab308;" />
                <div>
                  <div style="font-weight:900; font-size:16px; color:#fde047;">${localized(cap, "name")} · ❤️ ${cap.hp}/${cap.hp}</div>
                  <div style="font-weight:700; font-size:12.5px; color:#fff; margin-top:2px;">${localized(cap, "skill_name")}</div>
                  <div style="font-size:12px; color:#cbd5e1; margin-top:3px; line-height:1.35;">${localized(cap, "skill_desc")}</div>
                </div>
              </div>

              <div style="font-size:12px; color:var(--muted); margin:8px 0 6px;">
                ${state.lang === "zh" ? "点击下方任意一名己方武将，立即卖掉（返还70%）并免费换上他：" : "Click any of your generals below to sell them (70% refund) & replace for FREE:"}
              </div>

              <div class="fs-cards-row" style="margin:8px 0 12px;">
                ${myOwned
                  .map(
                    (s) => `
                  <div class="my-char-card" data-fs-card="${s.id}" style="width:88px; height:124px; border-color:${s.color}; cursor:pointer;">
                    <span class="char-hp-badge">${s.cur_hp ?? s.hp}/${s.hp}</span>
                    <img src="/api/player-photo/${s.id}" alt="${escapeHtml(localized(s, "name"))}" />
                    <div class="my-char-footer">
                      <div class="my-char-name">${localized(s, "name")}</div>
                      <div class="my-char-skill">${state.lang === "zh" ? "卖掉替换" : "Sell & Swap"}</div>
                    </div>
                  </div>
                `
                  )
                  .join("")}
              </div>

              <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:8px;">
                ${
                  hasOpenSlot
                    ? `<button class="btn btn-primary" data-fs-card="__direct_recruit__">${state.lang === "zh" ? "直接免费招募（不卖人）" : "Recruit Directly (Free)"}</button>`
                    : ""
                }
                <button class="btn btn-outline" id="btn-resp-decline">${state.lang === "zh" ? "放弃（让他阵亡）" : "Pass (Let Fall)"}</button>
              </div>
            </div>
          </div>
        `;
      } else {
        responseHtml = `
        <div class="fullscreen-prompt">
          <div class="fullscreen-prompt-box ${isAmber ? "amber" : ""}">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <span class="badge badge-host">${t("waitingResponse")}</span>
              <span id="live-timer-txt" style="font-weight:800; color:#fde047; font-size:15px;">${Math.ceil(g.pending.seconds_left)}s</span>
            </div>
            <div class="timer-bar-wrap" style="margin-bottom:14px;">
              <div id="live-timer-bar" class="timer-bar-fill" style="width:${Math.min(100, (g.pending.seconds_left / 25) * 100)}%"></div>
            </div>

            <div class="fs-title">${t(msgKey, { d: g.pending.damage || 1 })}</div>

            <div class="fs-cards-row">
              ${
                ptype === "blade_followup"
                  ? `
                <div class="sgs-card basic highlight-resp" data-fs-card="__free_blade_strike__" style="width:124px; height:168px;">
                  <div class="card-corner black">⚔️</div>
                  <div class="card-art-box"><img src="/static/card_images/strike.png" alt="Free Strike" /></div>
                  <div class="card-name">${state.lang === "zh" ? "免费追杀！" : "FREE Strike!"}</div>
                </div>
              `
                  : `
                ${
                  g.pending.can_bagua
                    ? `
                  <div class="sgs-card equip highlight-resp" id="btn-fs-bagua" style="width:112px; height:156px;">
                    <div class="card-corner black">☯</div>
                    <div class="card-art-box"><img src="/static/card_images/bagua.png" alt="Eight Trigrams" /></div>
                    <div class="card-name">${t("flipBaguaBtn")}</div>
                  </div>
                `
                    : ""
                }
                ${
                  validCards.length
                    ? validCards
                        .map((c) => {
                          const isSel = state.selectedCards.includes(c.uid);
                          return `
                        <div class="sgs-card ${c.category} ${ptype === "ganglie_choice" ? (isSel ? "selected-discard" : "") : "highlight-resp"}" data-fs-card="${c.uid}" style="width:104px; height:146px;">
                          <div class="card-corner ${c.is_red ? "red" : "black"}">${c.suit}${c.rank}</div>
                          ${ptype === "ganglie_choice" && isSel ? `<div class="card-sel-badge discard">✕</div>` : ""}
                          <div class="card-art-box"><img src="/static/card_images/${c.id}.png" alt="${escapeHtml(localized(c, "name"))}" /></div>
                          <div class="card-name">${localized(c, "name")}</div>
                        </div>
                      `;
                        })
                        .join("")
                    : !g.pending.can_bagua
                    ? `<div style="color:var(--muted); font-size:14px; padding:12px 0;">—</div>`
                    : ""
                }
              `
              }
            </div>

            <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:10px;">
              ${
                ptype === "ganglie_choice"
                  ? `<button class="btn btn-primary" id="btn-fs-ganglie-discard" ${state.selectedCards.length !== 2 ? "disabled" : ""}>${t("discardTwoBtn")} (${state.selectedCards.length}/2)</button>`
                  : ""
              }
              <button class="btn btn-danger" id="btn-resp-decline">
                ${ptype === "dying" ? t("acceptElimination") : ptype === "blade_followup" ? t("passFollowup") : t("takeDamage")}
              </button>
            </div>
          </div>
        </div>
      `;
      }
    } else {
      responseHtml = `
        <div class="panel" style="padding:9px; font-size:13px; text-align:center;">
          ${t("waitingForPlayer", { name: escapeHtml(respPlayer ? respPlayer.name : "") })}
        </div>
      `;
    }
  }

  const cardNeedsTarget = (isPlay && selectedCardObj && selectedCardObj.needs_target) || (isPlay && detectedPassive && detectedPassive.needsTarget);
  const hasZhangLiaoSteal = isDraw && me.squad.some((s) => s.skill_id === "tuxi") && opponents.some((o) => o.alive && o.hand_count > 0);

  // Only show ALIVE opponents so the board auto-adjusts cleanly when someone is eliminated!
  const aliveOpponents = opponents.filter((o) => o.alive);

  // Build Center Real-Life Played Card Stack + Full Card History on open wooden table
  const cardHistory = Array.isArray(g.card_history) ? g.card_history : [];
  let playedCardHtml = "";
  const topHist = cardHistory.length ? cardHistory[cardHistory.length - 1] : null;
  const lp = topHist || g.last_played;
  if (lp && lp.card) {
    const lc = lp.card;
    const svg = (window.CARD_ART && window.CARD_ART[lc.id]) || "";
    const calloutText = state.lang === "zh" ? (lp.zh || `${lp.player} 打出了【${lc.name_zh}】`) : (lp.en || `${lp.player} played ${lc.name_en}`);
    const underCards = cardHistory.slice(-4, -1);
    const angles = [-9, 6, -4];
    const offsets = [[-10, 5], [9, 3], [-5, 2]];
    playedCardHtml = `
      <div class="table-pile-wrap">
        <div style="display:flex; flex-direction:column; align-items:center;">
          <div class="table-pile-stack" id="btn-open-card-history" title="${state.lang === "zh" ? "点击查看全部出牌记录" : "Click to view full card history"}">
            ${underCards
              .map(
                (u, idx) => `
              <div class="pile-under-card" style="transform: translate(${offsets[idx % 3][0]}px, ${offsets[idx % 3][1]}px) rotate(${angles[idx % 3]}deg); z-index:${idx + 1};">
                <img src="/static/card_images/${u.card.id}.png" alt="" />
              </div>
            `
              )
              .join("")}
            <div class="played-card-physical">
              <div class="card-corner ${lc.is_red ? "red" : "black"}">${lc.suit}${lc.rank}</div>
              <div class="card-art-box">
                <img src="/static/card_images/${lc.id}.png" alt="${escapeHtml(localized(lc, "name"))}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                <div style="display:none; align-items:center; justify-content:center; width:100%; height:100%;">${svg}</div>
              </div>
              <div class="card-name">${localized(lc, "name")}</div>
            </div>
          </div>
          <button type="button" class="pile-history-btn" id="btn-card-history-pill">
            ${state.lang === "zh" ? `牌堆记录 (${cardHistory.length})` : `Card History (${cardHistory.length})`}
          </button>
        </div>
        <div class="played-callout" style="text-shadow:0 2px 6px rgba(0,0,0,0.9);">
          <div class="played-callout-main">${escapeHtml(calloutText)}</div>
          <div class="played-callout-sub">${state.lang === "zh" ? `第 ${g.round_num} 轮` : `${t("round")} ${g.round_num}`}</div>
        </div>
      </div>
    `;
  }

  // Clean 1-line floating prompt
  let guidePillHtml = "";
  if (isDraw) {
    guidePillHtml = `<div class="board-callout-pill your-turn">${t("stepDrawCards")}</div>`;
  } else if (isDiscard) {
    guidePillHtml = `<div class="board-callout-pill warn-discard">${t("stepDiscard", { n: needDiscard })} (${state.selectedCards.length}/${needDiscard})</div>`;
  } else if (isPlay) {
    if (!selectedCardObj && !detectedPassive) guidePillHtml = `<div class="board-callout-pill your-turn">${t("stepPickCard")}</div>`;
    else if (cardNeedsTarget && !state.selectedTargetId) guidePillHtml = `<div class="board-callout-pill your-turn">${t("stepPickTarget")}</div>`;
    else guidePillHtml = `<div class="board-callout-pill your-turn">${t("stepReadyPlay")}</div>`;
  } else if (!isResponder) {
    guidePillHtml = `<div class="board-callout-pill">${escapeHtml(turnPlayer ? turnPlayer.name : "")}${t("turnOf")}</div>`;
  }

  // Right-edge vertical stack of 4 physical Equipment slots (Weapons / Armor / Horses)
  const myEquips = Object.values(me.equipment).filter(Boolean);
  const equipSlotDefs = [
    ["weapon", t("weapon")],
    ["armor", t("armor")],
    ["plus_horse", t("plusHorse")],
    ["minus_horse", t("minusHorse")],
  ];
  const canDropEquip = isPlay && selectedCardObj && selectedCardObj.category === "equip";
  const canDropCenter =
    isPlay &&
    selectedCardObj &&
    !selectedCardObj.needs_target &&
    selectedCardObj.category !== "equip" &&
    selectedCardObj.id !== "dodge" &&
    selectedCardObj.id !== "nullification";

  const rightEquipHtml = `
    <div class="my-right-equip ${canDropEquip ? "drop-zone-active" : ""}" id="my-right-equip">
      ${equipSlotDefs
        .map(([slot, lbl]) => {
          const eq = me.equipment[slot];
          if (eq) {
            return `
              <div class="equip-slot-card filled" data-equip-inspect="${eq.uid}" data-move-id="my_eq_${slot}">
                <div class="card-corner ${eq.is_red ? "red" : "black"}" style="font-size:9px; padding:1px 3px;">${eq.suit}${eq.rank}</div>
                <img src="/static/card_images/${eq.id}.png" alt="${escapeHtml(localized(eq, "name"))}" />
                <div class="equip-slot-name">${localized(eq, "name")}</div>
              </div>
            `;
          }
          return `<div class="equip-slot-card" data-move-id="my_eq_${slot}"><span class="equip-slot-empty-lbl">${lbl}</span></div>`;
        })
        .join("")}
    </div>
  `;

  // Active live Transfer Negotiations involving you:
  // If someone sent YOU an offer/counter-offer (awaiting_id === me.id), pop it up in the CENTER of your screen!
  const myTrades = (g.trades || []).filter((tr) => tr.from_id === me.id || tr.to_id === me.id);
  const incomingTrade = !isResponder ? myTrades.find((tr) => tr.awaiting_id === me.id && state._minimizedTradeId !== tr.id) : null;
  let incomingTradeModalHtml = "";
  if (incomingTrade) {
    const src = g.players.find((p) => p.id === incomingTrade.from_id);
    const dst = g.players.find((p) => p.id === incomingTrade.to_id);
    if (src && dst) {
      const findGen = (pl, gid) => [...pl.squad, ...pl.bench].find((s) => s.id === gid) || null;
      const wantStar = findGen(dst, incomingTrade.want_general_id);
      const offerStar = incomingTrade.offer_general_id ? findGen(src, incomingTrade.offer_general_id) : null;
      const srcOwned = [...src.squad, ...src.bench];
      incomingTradeModalHtml = `
        <div class="fullscreen-prompt" style="z-index:210;">
          <div class="fullscreen-prompt-box amber" style="max-width:460px; text-align:left;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <span class="badge badge-host">${state.lang === "zh" ? "收到转会报价" : "INCOMING TRANSFER OFFER"}</span>
              <button type="button" class="btn btn-sm btn-outline" id="btn-center-tr-min" style="padding:2px 8px;">—</button>
            </div>
            <div class="trade-box">
              <div class="trade-sides">
                <div>
                  <div style="font-size:11px; color:var(--muted); margin-bottom:3px;">${escapeHtml(src.name)} ${state.lang === "zh" ? "给出" : "offers"}:</div>
                  <div style="font-weight:800; font-size:14px;">
                    ${offerStar ? localized(offerStar, "name") : ""}
                    ${offerStar && incomingTrade.offer_cash > 0 ? " + " : ""}
                    ${incomingTrade.offer_cash > 0 ? `<span style="color:#fde047;">${incomingTrade.offer_cash}</span>` : (!offerStar ? "0" : "")}
                  </div>
                </div>
                <div style="font-weight:900; color:#eab308; font-size:16px;">⇄</div>
                <div style="text-align:right;">
                  <div style="font-size:11px; color:var(--muted); margin-bottom:3px;">${escapeHtml(dst.name)} ${state.lang === "zh" ? "给出" : "gives"}:</div>
                  <div style="font-weight:800; font-size:14px;">
                    ${wantStar ? localized(wantStar, "name") : "?"}
                    ${incomingTrade.request_cash > 0 ? ` + <span style="color:#fde047;">${incomingTrade.request_cash}</span>` : ""}
                  </div>
                </div>
              </div>
              <div class="trade-history-list">
                ${(incomingTrade.history || []).map((line) => `<div>• ${escapeHtml(line)}</div>`).join("")}
              </div>
              <div style="font-size:11px; color:var(--muted);">
                ${state.lang === "zh" ? "成交后新武将将在下个转会窗口后进入替补席。" : "Agreed signings arrive on your bench after the next Transfer Window."}
              </div>
              <div>
                <select id="ctr-c-gen" class="trade-select" style="margin-bottom:8px;">
                  <option value="">${state.lang === "zh" ? "— 纯现金 —" : "— Cash Only —"}</option>
                  ${srcOwned.map((s) => `<option value="${s.id}" ${s.id === incomingTrade.offer_general_id ? "selected" : ""}>${localized(s, "name")} (${escapeHtml(src.name)})</option>`).join("")}
                </select>
                <div class="trade-field-row">
                  <div>
                    <label style="font-size:11px; color:var(--muted);">${escapeHtml(src.name)} ${state.lang === "zh" ? "出钱" : "pays"}</label>
                    <input id="ctr-c-oc" type="number" min="0" max="${src.budget}" value="${incomingTrade.offer_cash}" class="trade-num-inp" />
                  </div>
                  <div>
                    <label style="font-size:11px; color:var(--muted);">${escapeHtml(dst.name)} ${state.lang === "zh" ? "出钱" : "pays"}</label>
                    <input id="ctr-c-rc" type="number" min="0" max="${dst.budget}" value="${incomingTrade.request_cash}" class="trade-num-inp" />
                  </div>
                </div>
              </div>
              <div style="display:flex; gap:8px;">
                <button type="button" class="btn btn-primary" style="flex:1;" id="btn-ctr-accept">${state.lang === "zh" ? "接受" : "Accept"}</button>
                <button type="button" class="btn btn-accent" style="flex:1;" id="btn-ctr-counter">${state.lang === "zh" ? "还价" : "Counter"}</button>
                <button type="button" class="btn btn-danger" id="btn-ctr-decline">${state.lang === "zh" ? "拒绝" : "Decline"}</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }
  }

  const barTrades = myTrades.filter((tr) => !incomingTrade || tr.id !== incomingTrade.id);
  const tradeBannerHtml = barTrades.length
    ? `
      <div class="trade-banner-strip">
        ${barTrades
          .map((tr) => {
            const awaitingMe = tr.awaiting_id === me.id;
            const latestLine = (tr.history && tr.history[tr.history.length - 1]) || "Transfer Offer";
            return `
              <div class="trade-alert-bar ${awaitingMe ? "" : "waiting"}">
                <span>${awaitingMe ? "⚡" : "⏳"} ${escapeHtml(latestLine)}</span>
                <button type="button" class="btn btn-sm ${awaitingMe ? "btn-primary" : "btn-outline"}" data-open-trade="${tr.id}">
                  ${awaitingMe ? (state.lang === "zh" ? "回应" : "Respond") : (state.lang === "zh" ? "查看" : "View")}
                </button>
              </div>
            `;
          })
          .join("")}
      </div>
    `
    : "";

  $app.innerHTML = `
    ${responseHtml}
    ${incomingTradeModalHtml}

    <div class="board-shell">
      ${tradeBannerHtml}
      <!-- TOP: Auto-Adjusting Alive Opponents -->
      <div class="board-opponents opp-count-${Math.max(1, Math.min(3, aliveOpponents.length))}">
        ${aliveOpponents
          .map((op) => {
            const dist = g.distances[op.id];
            const isTgt = state.selectedTargetId === op.id;
            const isTurn = g.turn_player_id === op.id;
            const targetMode =
              selectedCardObj && selectedCardObj.needs_target
                ? selectedCardObj.id
                : detectedPassive && detectedPassive.needsTarget
                ? detectedPassive.mode
                : null;
            const isValidTarget =
              cardNeedsTarget &&
              (targetMode === "strike"
                ? dist <= me.attack_range
                : targetMode === "steal"
                ? Object.values(op.equipment).some(Boolean) && (dist <= 1 || me.squad.some((s) => s.skill_id === "jizhi"))
                : targetMode === "dismantle"
                ? Object.values(op.equipment).some(Boolean)
                : true);
            const eqs = Object.values(op.equipment).filter(Boolean);
            const manyChars = op.squad.length >= 4;
            return `
            <div class="opp-zone ${manyChars ? "opp-many-chars" : ""} ${isTurn ? "active-turn" : ""} ${isValidTarget && !isTgt ? "valid-target" : ""} ${isTgt ? "selected-target" : ""}" data-opp-id="${op.id}" data-move-id="opp_zone_${op.id}">
              <div class="opp-zone-head" data-move-id="opp_head_${op.id}">
                <div style="display:flex; align-items:center; gap:7px; min-width:0;">
                  <div class="mini-person-wrap" style="width:30px; height:30px; border-color:${op.shirt_color};">
                    ${renderMiniPersonSVG(op.gender, op.shirt_color, 26)}
                  </div>
                  <strong style="font-size:13.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(op.name)}</strong>
                  ${renderRoleBadge(op, g)}
                  <span style="color:#fca5a5; font-weight:800; font-size:13px;">❤️ ${op.hp}/${op.max_hp}</span>
                  <span style="color:var(--muted); font-size:12px;">🃏 ${op.hand_count}</span>
                </div>
                <div>
                  ${
                    isTgt
                      ? `<span class="badge" style="background:#dc2626; color:#fff;">${t("targetBadge")}</span>`
                      : isValidTarget
                      ? `<span class="badge" style="background:#16a34a; color:#fff;">${t("attackableBadge")}</span>`
                      : dist != null
                      ? `<span class="dist-tag">${t("distance")} ${dist}</span>`
                      : ""
                  }
                </div>
              </div>

              <div class="opp-zone-cards">
                <!-- Opponent Characters (bigger high-res cards, auto-scaled by player count) -->
                <div class="opp-chars-row">
                  ${op.squad
                    .map(
                      (s, oidx) => {
                        const listedPrice = op.listed_generals ? op.listed_generals[s.id] : null;
                        const curHp = s.cur_hp != null ? s.cur_hp : s.hp;
                        return `
                    <div class="opp-char-card" data-opp-gen="${op.id}:${s.id}" data-move-id="opp_gen_${op.id}_${s.id}" style="border-color:${listedPrice ? "#eab308" : s.color};">
                      ${listedPrice ? `<span class="char-listed-tag">${listedPrice}</span>` : ""}
                      ${oidx === 0 ? `<span class="char-front-tag">FRONT</span>` : ""}
                      <span class="char-hp-badge">${curHp}/${s.hp}</span>
                      <img src="/api/player-photo/${s.id}" alt="${escapeHtml(localized(s, "name"))}" />
                      <div class="opp-char-footer">
                        <div class="opp-char-name">${localized(s, "name")}</div>
                        <div class="opp-char-skill">${localized(s, "skill_name")}</div>
                      </div>
                    </div>
                  `;
                      }
                    )
                    .join("")}
                </div>

                <!-- Opponent Weapons / Armor / Horses & Judgement (separate clean rack beside characters, same card style as player!) -->
                ${
                  eqs.length || op.judgments.length
                    ? `
                  <div class="opp-equip-rack">
                    ${eqs
                      .map(
                        (e) => `
                      <div class="opp-eq-card" data-opp-eq="${op.id}:${e.uid}" data-move-id="opp_eq_${op.id}_${e.slot || e.id}">
                        <div class="card-corner ${e.is_red ? "red" : "black"}" style="font-size:9px; padding:1px 3px;">${e.suit}${e.rank}</div>
                        <img src="/static/card_images/${e.id}.png" alt="${escapeHtml(localized(e, "name"))}" />
                        <div class="opp-eq-name">${localized(e, "name")}</div>
                      </div>
                    `
                      )
                      .join("")}
                    ${
                      op.judgments.length
                        ? `<div class="opp-eq-card" style="border-color:#ef4444;"><img src="/static/card_images/indulgence.png" alt="Indulgence" /><div class="opp-eq-name" style="color:#fca5a5;">${state.lang === "zh" ? "乐不思蜀" : "Indulgence"}</div></div>`
                        : ""
                    }
                  </div>
                `
                    : ""
                }
              </div>
            </div>
          `;
          })
          .join("")}
      </div>

      <!-- CENTER: Open Wooden Table ("Where cards go") -->
      <div class="board-center ${canDropCenter ? "drop-zone-active" : ""}" id="board-center-drop">
        ${
          g.roles_enabled && opponents.some((o) => !o.alive)
            ? `<div class="fallen-roles-strip">
                ${opponents
                  .filter((o) => !o.alive)
                  .map((dead) => `<div class="fallen-pill">💀 ${escapeHtml(dead.name)} ${renderRoleBadge(dead, g)}</div>`)
                  .join("")}
              </div>`
            : ""
        }
        <div class="center-play-row">
          <div class="deck-stack-wrap" data-move-id="center_deck">
            <div class="deck-stack-physical ${isDraw ? "can-draw" : ""}" id="physical-deck-stack">
              <div class="deck-seal">杀</div>
              <div class="deck-count-lbl">${g.deck_count}</div>
              ${isDraw ? `<div class="deck-tap-cta">${t("tapDeckDraw")}</div>` : ""}
            </div>
            ${hasZhangLiaoSteal ? `<button class="btn btn-sm btn-accent" id="btn-draw-tuxi">${t("drawTuxiBtn")}</button>` : ""}
          </div>
          <div data-move-id="center_pile">${playedCardHtml}</div>
        </div>
        <div data-move-id="center_callout">${guidePillHtml}</div>
      </div>

      <!-- BOTTOM: YOUR SIDE (Exact Wireframe: HP+Judgement above Cards, Characters next to Cards, Buttons next to Characters, Weapons/Horses vertically on Right!) -->
      <div class="board-my-area">
        <div class="my-left-main">
          <!-- Right ABOVE Cards: Click-to-Flip Role Card + Health Left + Judgement -->
          <div class="my-above-cards">
            ${renderMyRoleCard(me, g, { moveId: "my_role_card" })}
            <div class="my-hp-pill" data-move-id="my_hp_pill">
              <div class="mini-person-wrap" style="width:26px; height:26px; border-color:${me.shirt_color};">
                ${renderMiniPersonSVG(me.gender, me.shirt_color, 22)}
              </div>
              <span>${escapeHtml(me.name)}</span>
              <span style="color:#fca5a5;">❤️ ${me.hp} / ${me.max_hp}</span>
              <span style="color:#fde047;">${me.budget}</span>
              ${me.luoyi_active ? `<span class="badge" style="background:#dc2626; color:#fff;">🔥 2× DMG</span>` : ""}
              <span style="color:var(--muted); font-size:12px;">${t("range")} ${me.attack_range} · ${me.hand.length}/${me.hand_limit}</span>
            </div>

            ${
              me.judgments.length
                ? me.judgments
                    .map(
                      (j) => `
                <div class="my-judgement-card" data-move-id="my_judg_${j.id}" title="${escapeHtml(localized(j, "desc"))}">
                  <img src="/static/card_images/${j.id}.png" alt="${escapeHtml(localized(j, "name"))}" />
                  <span>${localized(j, "name")}</span>
                </div>
              `
                    )
                    .join("")
                : ""
            }

            ${
              me.bench.length
                ? `
              <button type="button" class="bench-pill-btn ${state.benchOpen || state.subBenchId ? "open" : ""}" id="btn-toggle-bench">
                ${state.lang === "zh" ? `替补席 (${me.bench.length})` : `Bench (${me.bench.length})`} ${state.benchOpen || state.subBenchId ? "▼" : "▲"}
              </button>
            `
                : ""
            }
            ${
              me.can_undo_sub && isPlay
                ? `<button type="button" class="btn btn-sm btn-outline" id="btn-undo-sub">${state.lang === "zh" ? "撤销换人" : "Undo Swap"}</button>`
                : ""
            }
          </div>

          ${
            me.bench.length && (state.benchOpen || state.subBenchId)
              ? `
            <div class="bench-drawer">
              <div style="font-size:11px; font-weight:800; color:#93c5fd; margin-right:4px;">
                ${state.lang === "zh" ? "选1名替补 + 1名场上点换人，或直接拖到场上:" : "Select 1 bench + 1 active & press Swap (E), or drag to slot:"}
              </div>
              ${me.bench
                .map(
                  (b) => {
                    const curHp = b.cur_hp != null ? b.cur_hp : b.hp;
                    const listedPrice = me.listed_generals ? me.listed_generals[b.id] : null;
                    return `
                <div class="bench-card ${state.subBenchId === b.id ? "sub-selected" : ""}" data-bench-id="${b.id}" data-move-id="my_bench_${b.id}" draggable="true" style="border-color:${listedPrice ? "#eab308" : b.color};">
                  ${listedPrice ? `<span class="char-listed-tag">${listedPrice}</span>` : ""}
                  <span class="char-hp-badge" style="bottom:22px;">${curHp}/${b.hp}</span>
                  <img src="/api/player-photo/${b.id}" alt="${escapeHtml(localized(b, "name"))}" />
                  <div class="my-char-footer">
                    <div class="my-char-name">${localized(b, "name")}</div>
                  </div>
                </div>
              `;
                  }
                )
                .join("")}
              <button type="button" class="btn btn-sm btn-primary" id="btn-do-swap" ${!(isPlay && !me.sub_used && state.subBenchId && (state.selectedGeneralId || me.squad.length < 5)) ? "disabled" : ""}>
                ${
                  state.selectedGeneralId === "__empty__" || (!state.selectedGeneralId && me.squad.length < 5)
                    ? (state.lang === "zh" ? "补位上场" : "Bring In")
                    : (state.lang === "zh" ? "换人" : "Swap")
                } (${formatKeyLabel(state.keybinds.swapBench)})
              </button>
              ${
                me.squad.length < 5 && state.subBenchId && isPlay && !me.sub_used
                  ? `<button type="button" class="btn btn-sm btn-accent" id="btn-sub-empty">${state.lang === "zh" ? "直接补空位" : "Fill Empty Slot"}</button>`
                  : ""
              }
              ${state.subBenchId ? `<button type="button" class="btn btn-sm btn-outline" id="btn-cancel-sub">${state.lang === "zh" ? "取消" : "Cancel"}</button>` : ""}
            </div>
          `
              : ""
          }

          <!-- Bottom Row: [Cards] [Characters] [Buttons] -->
          <div class="my-bottom-row">
            <!-- Hand Cards -->
            <div class="my-hand-strip">
              ${me.hand
                .map((c, cidx) => {
                  const isSel = state.selectedCards.includes(c.uid);
                  const hlResp = isResponder && isValidResponseCard(c, g.pending.type, me);
                  const dimCard = isResponder && !hlResp;
                  const svg = (window.CARD_ART && window.CARD_ART[c.id]) || "";
                  const selCls = isSel ? (isDiscard ? "selected-discard" : "selected") : "";
                  return `
                  <div class="sgs-card ${c.category} ${selCls} ${hlResp ? "highlight-resp" : ""} ${dimCard ? "dimmed" : ""}" data-card-uid="${c.uid}" data-move-id="my_hand_${cidx}" draggable="${isPlay ? "true" : "false"}">
                    <div class="card-corner ${c.is_red ? "red" : "black"}">${c.suit}${c.rank}</div>
                    ${isSel ? `<div class="card-sel-badge ${isDiscard ? "discard" : ""}">${isDiscard ? "✕" : "✓"}</div>` : ""}
                    <div class="card-art-box">
                      <img src="/static/card_images/${c.id}.png" alt="${escapeHtml(localized(c, "name"))}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                      <div style="display:none; align-items:center; justify-content:center; width:100%; height:100%;">${svg}</div>
                    </div>
                    <div class="card-name">${localized(c, "name")}</div>
                  </div>
                `;
                })
                .join("")}
            </div>

            <!-- Your Characters (right beside Cards! Drag to reorder left-to-right; leftmost dies first!) -->
            <div class="my-chars-strip chars-count-${Math.max(1, Math.min(5, me.squad.length))}">
              ${me.squad
                .map((s, idx) => {
                  const used = s.skill_type === "active" && s.skill_id !== "kurou" && me.skills_used.includes(s.id);
                  const isSel = state.selectedGeneralId === s.id;
                  const curHp = s.cur_hp != null ? s.cur_hp : s.hp;
                  const listedPrice = me.listed_generals ? me.listed_generals[s.id] : null;
                  const typeLbl = used
                    ? t("used")
                    : s.skill_id === "kurou"
                    ? "∞"
                    : s.skill_type === "active"
                    ? "1/T"
                    : s.skill_type === "passive_use"
                    ? "∞"
                    : "";
                  return `
                  <div class="my-char-card ${isSel ? "selected-general" : ""} ${state.subBenchId ? "sub-pick" : ""} ${used ? "used-general" : ""}" data-active-id="${s.id}" data-move-id="my_char_${s.id}" style="border-color:${isSel ? "#f59e0b" : listedPrice ? "#eab308" : s.color};">
                    <span class="my-char-hotkey">${escapeHtml(formatKeyLabel(state.keybinds["char" + (idx + 1)]))}</span>
                    ${typeLbl ? `<span class="my-char-tag badge-${s.skill_type}">${typeLbl}</span>` : ""}
                    ${listedPrice ? `<span class="char-listed-tag">${listedPrice}</span>` : ""}
                    ${idx === 0 ? `<span class="char-front-tag">FRONT</span>` : ""}
                    <span class="char-hp-badge">${curHp}/${s.hp}</span>
                    <img src="/api/player-photo/${s.id}" alt="${escapeHtml(localized(s, "name"))}" draggable="false" />
                    <div class="my-char-footer">
                      <div class="my-char-name">${localized(s, "name")}</div>
                      <div class="my-char-skill">${localized(s, "skill_name")}</div>
                    </div>
                  </div>
                `;
                })
                .join("")}
              ${
                me.squad.length < 5 && me.bench.length > 0
                  ? `
                <div class="empty-squad-slot ${state.selectedGeneralId === "__empty__" ? "selected-general" : ""}" id="empty-squad-slot" data-move-id="my_empty_slot">
                  <div style="font-size:20px; line-height:1;">+</div>
                  <div>${state.lang === "zh" ? "空位上场" : "Empty Slot"}</div>
                  <div style="font-size:9.5px; opacity:0.8;">${state.lang === "zh" ? "拖入或点击" : "Drop / Click"}</div>
                </div>
              `
                  : ""
              }
            </div>

            <!-- Minimalist Action Buttons right next to Characters (only show what's usable!) -->
            <div class="my-buttons-cluster" data-move-id="my_buttons">
              ${
                isDraw
                  ? `<button class="btn btn-primary" id="btn-draw-now">${t("tapDeckDraw")}</button>`
                  : isDiscard
                  ? `<button class="btn btn-danger" id="btn-confirm-discard" ${state.selectedCards.length !== needDiscard ? "disabled" : ""}>${t("confirmDiscard")} (${state.selectedCards.length}/${needDiscard})</button>`
                  : `
                    ${isPlay && selectedCardObj ? `<button class="btn btn-primary" id="btn-play-card">${t("playCard")}</button>` : ""}
                    ${
                      detectedPassive
                        ? `<button class="btn btn-sm btn-passive" id="btn-passive-ability">
                            ${t("passiveAbilityBtn")}: ${localized(detectedPassive.general, "skill_name")}
                          </button>`
                        : ""
                    }
                    ${
                      canUseActiveAbility
                        ? `<button class="btn btn-sm btn-accent" id="btn-universal-ability">
                            ${localized(selGen, "skill_name")}
                          </button>`
                        : ""
                    }
                    ${isPlay ? `<button class="btn btn-sm btn-outline" id="btn-end-turn">${t("endTurn")}</button>` : ""}
                  `
              }
            </div>
          </div>
        </div>

        <!-- FAR RIGHT: Vertical Stack of Weapons / Armor / Horses -->
        ${rightEquipHtml}
      </div>
    </div>
  `;

  // Physical Deck Stack + Draw Button manual draw!
  const doNormalDraw = () => {
    if (!isDraw) return;
    if (window.SFX) window.SFX.drawCard();
    sendAction({ action: "choose_draw", mode: "normal" });
  };
  const deckStack = document.getElementById("physical-deck-stack");
  if (deckStack && isDraw) deckStack.onclick = doNormalDraw;
  const btnDrawNow = document.getElementById("btn-draw-now");
  if (btnDrawNow && isDraw) btnDrawNow.onclick = doNormalDraw;
  const btnDrawTuxi = document.getElementById("btn-draw-tuxi");
  if (btnDrawTuxi) {
    btnDrawTuxi.onclick = () => {
      const targets = opponents.filter((o) => o.alive && o.hand_count > 0);
      if (!targets.length) return;
      const picked = [];
      const renderTuxiModal = () => {
        const html = `
          <p style="font-size:13px; color:var(--muted); margin:0 0 12px;">
            ${
              state.lang === "zh"
                ? "选择最多 2 张手牌偷取（可分别选2名对手，或对同一对手点2次偷2张）："
                : "Pick up to 2 cards to steal (1 each from 2 opponents, or click 1 opponent twice to steal 2):"
            }
          </p>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${targets
              .map((op) => {
                const cnt = picked.filter((x) => x === op.id).length;
                const canAddMore = picked.length < 2 && cnt < op.hand_count;
                return `
                  <div class="friend-row" style="padding:10px; border:1px solid ${cnt > 0 ? "#eab308" : "var(--border)"}; border-radius:6px; background:rgba(255,255,255,0.04);">
                    <div style="display:flex; align-items:center; gap:9px;">
                      <div class="mini-person-wrap" style="width:32px; height:32px; border-color:${op.shirt_color};">
                        ${renderMiniPersonSVG(op.gender, op.shirt_color, 26)}
                      </div>
                      <div>
                        <div style="font-weight:800; font-size:14px;">${escapeHtml(op.name)}</div>
                        <div style="font-size:12px; color:var(--muted);">🃏 ${op.hand_count} ${state.lang === "zh" ? "张手牌" : "cards"} · ${state.lang === "zh" ? `已选 ${cnt}` : `Picked ${cnt}`}</div>
                      </div>
                    </div>
                    <div style="display:flex; gap:6px;">
                      ${cnt > 0 ? `<button type="button" class="btn btn-sm btn-outline" data-tuxi-dec="${op.id}">−1</button>` : ""}
                      <button type="button" class="btn btn-sm btn-primary" data-tuxi-inc="${op.id}" ${!canAddMore ? "disabled" : ""}>+1</button>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
          <button type="button" class="btn btn-primary btn-block" id="btn-tuxi-confirm" style="margin-top:14px;" ${picked.length === 0 ? "disabled" : ""}>
            ${state.lang === "zh" ? `确认突袭偷取 (${picked.length}/2)` : `Confirm Sudden Strike (${picked.length}/2)`}
          </button>
        `;
        openModal(state.lang === "zh" ? "张辽 · 突袭" : "Zhang Liao · Sudden Strike", html);
        document.querySelectorAll("[data-tuxi-inc]").forEach((b) => {
          b.onclick = () => {
            if (picked.length < 2) {
              picked.push(b.dataset.tuxiInc);
              renderTuxiModal();
            }
          };
        });
        document.querySelectorAll("[data-tuxi-dec]").forEach((b) => {
          b.onclick = () => {
            const idx = picked.lastIndexOf(b.dataset.tuxiDec);
            if (idx >= 0) {
              picked.splice(idx, 1);
              renderTuxiModal();
            }
          };
        });
        const confirmBtn = document.getElementById("btn-tuxi-confirm");
        if (confirmBtn) {
          confirmBtn.onclick = () => {
            closeModal();
            if (window.SFX) window.SFX.ability();
            sendAction({ action: "choose_draw", mode: "tuxi", target_ids: picked });
          };
        }
      };
      renderTuxiModal();
    };
  }

  // Open Full Card History Modal (click center pile OR History pill)
  const openCardHistory = () => {
    const hist = [...cardHistory].reverse();
    const html = hist.length
      ? `
        <div class="history-list">
          ${hist
            .map(
              (h) => `
            <div class="history-row">
              <div class="history-mini-card">
                <div class="card-corner ${h.card.is_red ? "red" : "black"}" style="font-size:8px; padding:1px 2px;">${h.card.suit}${h.card.rank}</div>
                <img src="/static/card_images/${h.card.id}.png" alt="${escapeHtml(localized(h.card, "name"))}" />
                <span>${localized(h.card, "name")}</span>
              </div>
              <div style="flex:1; min-width:0;">
                <div style="font-size:13px; font-weight:700; color:#f8fafc;">${escapeHtml(state.lang === "zh" ? h.zh : h.en)}</div>
                <div style="font-size:11px; color:var(--muted); margin-top:2px;">${state.lang === "zh" ? `第 ${h.round || g.round_num} 轮` : `Round ${h.round || g.round_num}`} · ${h.card.suit}${h.card.rank}</div>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      `
      : `<p style="color:var(--muted); font-size:13px;">${state.lang === "zh" ? "还没有出牌记录。" : "No cards played yet."}</p>`;
    openModal(state.lang === "zh" ? `全部出牌记录 (${hist.length})` : `Card History (${hist.length})`, html);
  };
  const btnPileHist = document.getElementById("btn-open-card-history");
  if (btnPileHist) btnPileHist.onclick = openCardHistory;
  const btnPillHist = document.getElementById("btn-card-history-pill");
  if (btnPillHist) btnPillHist.onclick = openCardHistory;

  // Clean Bench toggle, explicit Swap (E), Undo Swap, Drag-from-Bench, and Transfer List!
  const btnBench = document.getElementById("btn-toggle-bench");
  if (btnBench) {
    btnBench.onclick = () => {
      state.benchOpen = !state.benchOpen;
      if (!state.benchOpen) state.subBenchId = null;
      render();
    };
  }
  const btnDoSwap = document.getElementById("btn-do-swap");
  if (btnDoSwap) {
    btnDoSwap.onclick = () => {
      if (!isPlay || me.sub_used || !state.subBenchId) return;
      const targetActive = state.selectedGeneralId || (me.squad.length < 5 ? "__empty__" : null);
      if (!targetActive) return;
      sendAction({ action: "sub_player", bench_id: state.subBenchId, active_id: targetActive });
      state.subBenchId = null;
      if (state.selectedGeneralId === "__empty__") state.selectedGeneralId = null;
    };
  }
  const btnSubEmpty = document.getElementById("btn-sub-empty");
  if (btnSubEmpty) {
    btnSubEmpty.onclick = () => {
      if (!isPlay || me.sub_used || !state.subBenchId || me.squad.length >= 5) return;
      sendAction({ action: "sub_player", bench_id: state.subBenchId, active_id: "__empty__" });
      state.subBenchId = null;
      if (state.selectedGeneralId === "__empty__") state.selectedGeneralId = null;
    };
  }
  const emptySlotEl = document.getElementById("empty-squad-slot");
  if (emptySlotEl) {
    emptySlotEl.onclick = () => {
      if (isPlay && !me.sub_used && state.subBenchId) {
        sendAction({ action: "sub_player", bench_id: state.subBenchId, active_id: "__empty__" });
        state.subBenchId = null;
        return;
      }
      state.selectedGeneralId = "__empty__";
      state.benchOpen = true;
      render();
    };
    emptySlotEl.ondragover = (e) => {
      if (state._dragBenchId) {
        e.preventDefault();
        emptySlotEl.classList.add("reorder-over");
      }
    };
    emptySlotEl.ondragleave = () => emptySlotEl.classList.remove("reorder-over");
    emptySlotEl.ondrop = (e) => {
      e.preventDefault();
      emptySlotEl.classList.remove("reorder-over");
      if (state._dragBenchId) {
        const bid = state._dragBenchId;
        state._dragBenchId = null;
        sendAction({ action: "sub_player", bench_id: bid, active_id: "__empty__" });
        state.subBenchId = null;
      }
    };
  }
  const btnUndoSub = document.getElementById("btn-undo-sub");
  if (btnUndoSub) {
    btnUndoSub.onclick = () => sendAction({ action: "undo_sub" });
  }
  const btnListGen = document.getElementById("btn-toggle-list-gen");
  if (btnListGen) {
    btnListGen.onclick = () => {
      const rid = btnListGen.dataset.listGen;
      if (!rid) return;
      sendAction({ action: "toggle_transfer_list", roster_id: rid });
    };
  }
  const moveSelectedSquad = (dir) => {
    if (!selGen) return;
    const ids = me.squad.map((s) => s.id);
    const i = ids.indexOf(selGen.id);
    const ni = i + dir;
    if (i < 0 || ni < 0 || ni >= ids.length) return;
    [ids[i], ids[ni]] = [ids[ni], ids[i]];
    sendAction({ action: "reorder_squad", order_ids: ids });
  };
  const btnMoveL = document.getElementById("btn-move-left");
  if (btnMoveL) btnMoveL.onclick = () => moveSelectedSquad(-1);
  const btnMoveR = document.getElementById("btn-move-right");
  if (btnMoveR) btnMoveR.onclick = () => moveSelectedSquad(1);

  const btnMarket = document.getElementById("btn-open-market");
  if (btnMarket) {
    btnMarket.onclick = () => {
      const listings = [];
      for (const pl of g.players) {
        if (!pl.alive || !pl.listed_generals) continue;
        for (const [gid, price] of Object.entries(pl.listed_generals)) {
          const st = [...pl.squad, ...pl.bench].find((x) => x.id === gid);
          if (st) listings.push({ owner: pl, star: st, price });
        }
      }
      const html = listings.length
        ? `
          <div style="display:flex; flex-direction:column; gap:8px; max-height:58dvh; overflow-y:auto;">
            ${listings
              .map(
                ({ owner, star, price }) => `
              <div class="friend-row" style="padding:8px 10px; border:1px solid rgba(234,179,8,0.4); border-radius:4px; background:rgba(255,255,255,0.04);">
                <div class="trade-gen-preview">
                  <img src="/api/player-photo/${star.id}" alt="" />
                  <div>
                    <div style="font-weight:800; font-size:13.5px;">${localized(star, "name")} · ❤️ ${star.cur_hp ?? star.hp}/${star.hp}</div>
                    <div style="font-size:11.5px; color:var(--muted);">${escapeHtml(owner.name)} · ${state.lang === "zh" ? "标价" : "Asking"} <strong style="color:#fde047;">${price}</strong></div>
                  </div>
                </div>
                ${
                  owner.id === me.id
                    ? `<button type="button" class="btn btn-sm btn-outline" data-mkt-unlist="${star.id}">${state.lang === "zh" ? "撤回" : "Unlist"}</button>`
                    : `<button type="button" class="btn btn-sm btn-primary" data-mkt-buy="${owner.id}:${star.id}">${state.lang === "zh" ? "谈判" : "Offer"}</button>`
                }
              </div>
            `
              )
              .join("")}
          </div>
        `
        : `<p style="font-size:13px; color:var(--muted); margin:4px 0;">${state.lang === "zh" ? "暂无挂牌武将。你可以选中己方武将点【挂牌转会】，或直接点击任意对手武将发起求购！" : "No generals listed yet. Select any of your generals to Transfer List them, or tap any opponent's general card directly to make an offer!"}</p>`;
      openModal(state.lang === "zh" ? "实时转会市场" : "Live Transfer Market", html);
      document.querySelectorAll("[data-mkt-unlist]").forEach((b) => {
        b.onclick = () => {
          closeModal();
          sendAction({ action: "toggle_transfer_list", roster_id: b.dataset.mktUnlist });
        };
      });
      document.querySelectorAll("[data-mkt-buy]").forEach((b) => {
        b.onclick = () => {
          const [oid, sid] = b.dataset.mktBuy.split(":");
          const op = g.players.find((p) => p.id === oid);
          const st = op ? [...op.squad, ...op.bench].find((x) => x.id === sid) : null;
          if (op && st) openProposeTradeModal(op, st);
        };
      });
    };
  }
  // Center-screen incoming transfer offer popup bindings
  if (incomingTrade) {
    const bMin = document.getElementById("btn-center-tr-min");
    if (bMin) bMin.onclick = () => { state._minimizedTradeId = incomingTrade.id; render(); };
    const bAcc = document.getElementById("btn-ctr-accept");
    if (bAcc) bAcc.onclick = () => { state._minimizedTradeId = null; sendAction({ action: "respond_trade", trade_id: incomingTrade.id, decision: "accept" }); };
    const bDec = document.getElementById("btn-ctr-decline");
    if (bDec) bDec.onclick = () => { state._minimizedTradeId = null; sendAction({ action: "respond_trade", trade_id: incomingTrade.id, decision: "decline" }); };
    const bCnt = document.getElementById("btn-ctr-counter");
    if (bCnt) {
      bCnt.onclick = () => {
        const og = document.getElementById("ctr-c-gen").value || "";
        const oc = Math.max(0, parseInt(document.getElementById("ctr-c-oc").value || "0", 10) || 0);
        const rc = Math.max(0, parseInt(document.getElementById("ctr-c-rc").value || "0", 10) || 0);
        state._minimizedTradeId = null;
        sendAction({ action: "respond_trade", trade_id: incomingTrade.id, decision: "counter", offer_general_id: og, offer_cash: oc, request_cash: rc });
      };
    }
  }

  // Universal Pointer-Based Drag for Bench -> Active/Empty Slot (works on MacBook, Windows & Touch!)
  document.querySelectorAll("[data-bench-id]").forEach((el) => {
    const bid = el.dataset.benchId;
    el.onpointerdown = (e) => {
      if (state.uiMoveMode || e.button === 2) return;
      const sx = e.clientX, sy = e.clientY;
      let dragging = false;
      const onMove = (mev) => {
        if (!dragging && Math.hypot(mev.clientX - sx, mev.clientY - sy) > 14) {
          dragging = true;
          el.classList.add("ptr-drag-active");
        }
        if (dragging) {
          el.style.transform = `translate(${mev.clientX - sx}px, ${mev.clientY - sy}px)`;
        }
      };
      const onUp = (uev) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        el.classList.remove("ptr-drag-active");
        el.style.transform = "";
        if (!dragging) {
          state.subBenchId = state.subBenchId === bid ? null : bid;
          state.benchOpen = true;
          render();
          return;
        }
        el.style.visibility = "hidden";
        const under = document.elementFromPoint(uev.clientX, uev.clientY);
        el.style.visibility = "";
        const activeTarget = under?.closest("[data-active-id]");
        const emptyTarget = under?.closest("#empty-squad-slot");
        if (activeTarget) {
          sendAction({ action: "sub_player", bench_id: bid, active_id: activeTarget.dataset.activeId });
          state.subBenchId = null;
        } else if (emptyTarget) {
          sendAction({ action: "sub_player", bench_id: bid, active_id: "__empty__" });
          state.subBenchId = null;
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };
    el.oncontextmenu = (e) => {
      e.preventDefault();
      const s = me.bench.find((x) => x.id === bid);
      if (s) {
        const isListed = Boolean(me.listed_generals && me.listed_generals[s.id]);
        const html = `
          <div style="margin-bottom:10px;">
            <div style="font-weight:800; font-size:15px;">${localized(s, "name")} · ${localized(s, "skill_name")}</div>
            <div style="color:#cbd5e1; font-size:12.5px; margin-top:4px;">${localized(s, "skill_desc")}</div>
          </div>
          <button type="button" class="btn ${isListed ? "btn-danger" : "btn-primary"} btn-block" id="btn-ctx-list-gen">
            ${isListed ? (state.lang === "zh" ? "撤出转会名单" : "Remove from Transfer List") : (state.lang === "zh" ? "加入转会名单" : "Put on Transfer List")}
          </button>
        `;
        openModal(localized(s, "name"), html);
        const lb = document.getElementById("btn-ctx-list-gen");
        if (lb) lb.onclick = () => { closeModal(); sendAction({ action: "toggle_transfer_list", roster_id: s.id }); };
      }
    };
  });

  // Live Transfer Market Modals (Propose Buy/Swap & Negotiate Counter/Accept/Decline)
  function openProposeTradeModal(targetPlayer, wantStar) {
    const myOwned = [...me.squad, ...me.bench];
    const askPrice = targetPlayer.listed_generals?.[wantStar.id] || wantStar.bought_price || 5;
    const html = `
      <div class="trade-box">
        <div class="trade-sides">
          <div class="trade-gen-preview">
            <img src="/api/player-photo/${wantStar.id}" alt="" />
            <div>
              <div style="font-weight:800; font-size:14px;">${localized(wantStar, "name")}</div>
              <div style="font-size:11.5px; color:var(--muted);">${escapeHtml(targetPlayer.name)} · ❤️ ${wantStar.cur_hp ?? wantStar.hp}/${wantStar.hp}</div>
            </div>
          </div>
          <div style="font-weight:900; color:#eab308; font-size:16px;">⇄</div>
          <div style="font-size:12px; color:var(--muted); text-align:right;">
            <div>${state.lang === "zh" ? "你的预算" : "Your Budget"}: <strong style="color:#fde047;">${me.budget}</strong></div>
            <div>${escapeHtml(targetPlayer.name)}: <strong style="color:#fde047;">${targetPlayer.budget}</strong></div>
          </div>
        </div>

        <div>
          <label style="font-size:11.5px; color:var(--muted); font-weight:700; display:block; margin-bottom:4px;">
            ${state.lang === "zh" ? "可选：用你的一名武将互换" : "Optional: Include 1 of your generals (Swap Deal)"}
          </label>
          <select id="tr-offer-gen" class="trade-select">
            <option value="">${state.lang === "zh" ? "— 纯现金购买 —" : "— Cash Only (No Swap) —"}</option>
            ${myOwned.map((s) => `<option value="${s.id}">${localized(s, "name")} (❤️ ${s.cur_hp ?? s.hp}/${s.hp})</option>`).join("")}
          </select>
        </div>

        <div class="trade-field-row">
          <div>
            <label style="font-size:11.5px; color:var(--muted); font-weight:700; display:block; margin-bottom:4px;">
              ${state.lang === "zh" ? "你出多少钱" : "Cash You Offer"}
            </label>
            <input id="tr-offer-cash" type="number" min="0" max="${me.budget}" value="${Math.min(me.budget, askPrice)}" class="trade-num-inp" />
          </div>
          <div>
            <label style="font-size:11.5px; color:var(--muted); font-weight:700; display:block; margin-bottom:4px;">
              ${state.lang === "zh" ? "要求对方补钱 (互换时)" : "Cash You Request"}
            </label>
            <input id="tr-req-cash" type="number" min="0" max="${targetPlayer.budget}" value="0" class="trade-num-inp" />
          </div>
        </div>

        <button type="button" class="btn btn-primary btn-block" id="btn-send-trade">
          ${state.lang === "zh" ? "发送转会报价" : "Send Transfer Offer"}
        </button>
      </div>
    `;
    openModal(state.lang === "zh" ? `向 ${targetPlayer.name} 发起谈判` : `Negotiate with ${targetPlayer.name}`, html);
    const sendBtn = document.getElementById("btn-send-trade");
    if (sendBtn) {
      sendBtn.onclick = () => {
        const og = document.getElementById("tr-offer-gen").value || null;
        const oc = Math.max(0, parseInt(document.getElementById("tr-offer-cash").value || "0", 10) || 0);
        const rc = Math.max(0, parseInt(document.getElementById("tr-req-cash").value || "0", 10) || 0);
        closeModal();
        sendAction({
          action: "propose_trade",
          to_pid: targetPlayer.id,
          want_general_id: wantStar.id,
          offer_general_id: og,
          offer_cash: oc,
          request_cash: rc,
        });
      };
    }
  }

  function openNegotiateTradeModal(tr) {
    const src = g.players.find((p) => p.id === tr.from_id);
    const dst = g.players.find((p) => p.id === tr.to_id);
    if (!src || !dst) return;
    const findGen = (pl, gid) => [...pl.squad, ...pl.bench].find((s) => s.id === gid) || null;
    const wantStar = findGen(dst, tr.want_general_id);
    const offerStar = tr.offer_general_id ? findGen(src, tr.offer_general_id) : null;
    const myTurnToRespond = tr.awaiting_id === me.id;
    const srcOwned = [...src.squad, ...src.bench];

    const html = `
      <div class="trade-box">
        <div class="trade-sides">
          <div>
            <div style="font-size:11px; color:var(--muted); margin-bottom:4px;">${escapeHtml(src.name)} ${state.lang === "zh" ? "给出" : "gives"}:</div>
            <div style="font-weight:800; font-size:13.5px;">
              ${offerStar ? localized(offerStar, "name") : ""}
              ${offerStar && tr.offer_cash > 0 ? " + " : ""}
              ${tr.offer_cash > 0 ? `<span style="color:#fde047;">${tr.offer_cash}</span>` : (!offerStar ? "0" : "")}
            </div>
          </div>
          <div style="font-weight:900; color:#eab308; font-size:16px;">⇄</div>
          <div style="text-align:right;">
            <div style="font-size:11px; color:var(--muted); margin-bottom:4px;">${escapeHtml(dst.name)} ${state.lang === "zh" ? "给出" : "gives"}:</div>
            <div style="font-weight:800; font-size:13.5px;">
              ${wantStar ? localized(wantStar, "name") : "?"}
              ${tr.request_cash > 0 ? ` + <span style="color:#fde047;">${tr.request_cash}</span>` : ""}
            </div>
          </div>
        </div>

        <div class="trade-history-list">
          ${(tr.history || []).map((line) => `<div>• ${escapeHtml(line)}</div>`).join("")}
        </div>

        ${
          myTurnToRespond
            ? `
          <div style="border-top:1px solid rgba(255,255,255,0.1); padding-top:10px;">
            <div style="font-size:11.5px; color:#93c5fd; font-weight:800; margin-bottom:6px;">
              ${state.lang === "zh" ? "调整报价并还价：" : "Adjust terms to Counter-Offer:"}
            </div>
            <div style="margin-bottom:8px;">
              <select id="tr-c-gen" class="trade-select">
                <option value="">${state.lang === "zh" ? "— 纯现金 —" : "— Cash Only —"}</option>
                ${srcOwned.map((s) => `<option value="${s.id}" ${s.id === tr.offer_general_id ? "selected" : ""}>${localized(s, "name")} (${escapeHtml(src.name)})</option>`).join("")}
              </select>
            </div>
            <div class="trade-field-row">
              <div>
                <label style="font-size:11px; color:var(--muted);">${escapeHtml(src.name)} ${state.lang === "zh" ? "出钱" : "pays"}</label>
                <input id="tr-c-oc" type="number" min="0" max="${src.budget}" value="${tr.offer_cash}" class="trade-num-inp" />
              </div>
              <div>
                <label style="font-size:11px; color:var(--muted);">${escapeHtml(dst.name)} ${state.lang === "zh" ? "出钱" : "pays"}</label>
                <input id="tr-c-rc" type="number" min="0" max="${dst.budget}" value="${tr.request_cash}" class="trade-num-inp" />
              </div>
            </div>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-primary" style="flex:1;" id="btn-tr-accept">${state.lang === "zh" ? "接受成交" : "Accept"}</button>
            <button type="button" class="btn btn-accent" style="flex:1;" id="btn-tr-counter">${state.lang === "zh" ? "还价" : "Counter"}</button>
            <button type="button" class="btn btn-danger" id="btn-tr-decline">${state.lang === "zh" ? "拒绝" : "Decline"}</button>
          </div>
        `
            : `
          <div style="font-size:12.5px; color:var(--muted); text-align:center;">
            ${state.lang === "zh" ? "等待对方回应..." : "Waiting for the other player to respond..."}
          </div>
          <button type="button" class="btn btn-outline btn-block" id="btn-tr-decline">${state.lang === "zh" ? "撤回报价" : "Cancel Offer"}</button>
        `
        }
      </div>
    `;
    openModal(state.lang === "zh" ? "转会谈判" : "Transfer Negotiation", html);
    const bAcc = document.getElementById("btn-tr-accept");
    if (bAcc) bAcc.onclick = () => { closeModal(); sendAction({ action: "respond_trade", trade_id: tr.id, decision: "accept" }); };
    const bDec = document.getElementById("btn-tr-decline");
    if (bDec) bDec.onclick = () => { closeModal(); sendAction({ action: "respond_trade", trade_id: tr.id, decision: "decline" }); };
    const bCnt = document.getElementById("btn-tr-counter");
    if (bCnt) {
      bCnt.onclick = () => {
        const og = document.getElementById("tr-c-gen").value || "";
        const oc = Math.max(0, parseInt(document.getElementById("tr-c-oc").value || "0", 10) || 0);
        const rc = Math.max(0, parseInt(document.getElementById("tr-c-rc").value || "0", 10) || 0);
        closeModal();
        sendAction({ action: "respond_trade", trade_id: tr.id, decision: "counter", offer_general_id: og, offer_cash: oc, request_cash: rc });
      };
    }
  }

  document.querySelectorAll("[data-open-trade]").forEach((btn) => {
    btn.onclick = () => {
      const tr = (g.trades || []).find((x) => x.id === btn.dataset.openTrade);
      if (tr) openNegotiateTradeModal(tr);
    };
  });

  // Full-Screen Response Overlay bindings (1-tap card play, Eight Trigrams flip, Xiahou Dun 2-card discard!)
  const btnFsBagua = document.getElementById("btn-fs-bagua");
  if (btnFsBagua) {
    btnFsBagua.onclick = () => {
      sendAction({ action: "respond", use_bagua: true });
    };
  }
  document.querySelectorAll("[data-fs-card]").forEach((el) => {
    el.onclick = () => {
      const uid = el.dataset.fsCard;
      if (g.pending && g.pending.type === "ganglie_choice") {
        if (state.selectedCards.includes(uid)) {
          state.selectedCards = state.selectedCards.filter((x) => x !== uid);
        } else {
          if (state.selectedCards.length >= 2) state.selectedCards.shift();
          state.selectedCards.push(uid);
        }
        render();
      } else {
        sendAction({ action: "respond", card_uid: uid });
        state.selectedCards = [];
      }
    };
  });
  const btnFsGanglieDisc = document.getElementById("btn-fs-ganglie-discard");
  if (btnFsGanglieDisc) {
    btnFsGanglieDisc.onclick = () => {
      if (state.selectedCards.length !== 2) return;
      sendAction({ action: "respond", discard_uids: state.selectedCards });
      state.selectedCards = [];
    };
  }

  // Unified helper: play a card directly to its destination (drag-drop OR click-card -> click-destination!)
  function playCardToDest(card, targetId = null) {
    if (!isPlay || !card) return false;
    if (card.category === "equip") {
      sendAction({ action: "play_card", card_uid: card.uid });
      state.selectedCards = [];
      return true;
    }
    if (card.id === "steal" || card.id === "dismantle") {
      const tgt = g.players.find((p) => p.id === targetId && p.alive);
      if (!tgt) { showToast(t("tapTarget"), false); return false; }
      openEquipPickerModal(tgt, card.id, (slot) => {
        sendAction({ action: "play_card", card_uid: card.uid, target_id: targetId, equip_slot: slot });
        state.selectedCards = [];
      });
      return true;
    }
    if (card.needs_target) {
      if (!targetId) { showToast(t("tapTarget"), false); return false; }
      sendAction({ action: "play_card", card_uid: card.uid, target_id: targetId });
      state.selectedCards = [];
      return true;
    }
    if (card.id === "dodge" || card.id === "nullification") return false;
    sendAction({ action: "play_card", card_uid: card.uid });
    state.selectedCards = [];
    return true;
  }

  // Right-click or tap physical equipment & opponent general cards for clear definitions!
  // (If you're holding an equipment card selected during Play phase, clicking the equipment stack equips it!)
  const rightEquipEl = document.getElementById("my-right-equip");
  if (rightEquipEl) {
    rightEquipEl.onclick = () => {
      if (isPlay && selectedCardObj && selectedCardObj.category === "equip") {
        playCardToDest(selectedCardObj, null);
      }
    };
    rightEquipEl.ondragover = (e) => {
      const dragCard = me.hand.find((c) => c.uid === state._dragCardUid);
      if (isPlay && dragCard && dragCard.category === "equip") {
        e.preventDefault();
        rightEquipEl.classList.add("drop-zone-hover");
      }
    };
    rightEquipEl.ondragleave = () => rightEquipEl.classList.remove("drop-zone-hover");
    rightEquipEl.ondrop = (e) => {
      e.preventDefault();
      rightEquipEl.classList.remove("drop-zone-hover");
      const uid = e.dataTransfer.getData("text/plain") || state._dragCardUid;
      const dragCard = me.hand.find((c) => c.uid === uid);
      if (isPlay && dragCard && dragCard.category === "equip") {
        playCardToDest(dragCard, null);
      }
    };
  }

  // Center table drop zone & click-to-play for untargeted cards (Peach, Ex Nihilo, Peach Garden, Barbarian, Archery)
  const centerDropEl = document.getElementById("board-center-drop");
  if (centerDropEl) {
    centerDropEl.onclick = (e) => {
      if (e.target.closest("#physical-deck-stack") || e.target.closest("#btn-draw-tuxi") || e.target.closest("#btn-open-card-history") || e.target.closest("#btn-card-history-pill")) {
        return;
      }
      if (canDropCenter && selectedCardObj) {
        playCardToDest(selectedCardObj, null);
      }
    };
    centerDropEl.ondragover = (e) => {
      const dragCard = me.hand.find((c) => c.uid === state._dragCardUid);
      const ok = isPlay && dragCard && !dragCard.needs_target && dragCard.category !== "equip" && dragCard.id !== "dodge" && dragCard.id !== "nullification";
      if (ok) {
        e.preventDefault();
        centerDropEl.classList.add("drop-zone-hover");
      }
    };
    centerDropEl.ondragleave = () => centerDropEl.classList.remove("drop-zone-hover");
    centerDropEl.ondrop = (e) => {
      e.preventDefault();
      centerDropEl.classList.remove("drop-zone-hover");
      const uid = e.dataTransfer.getData("text/plain") || state._dragCardUid;
      const dragCard = me.hand.find((c) => c.uid === uid);
      if (isPlay && dragCard && !dragCard.needs_target && dragCard.category !== "equip") {
        playCardToDest(dragCard, null);
      }
    };
  }

  document.querySelectorAll("[data-equip-inspect]").forEach((el) => {
    const showEq = (e) => {
      if (e.type === "click" && isPlay && selectedCardObj && selectedCardObj.category === "equip") {
        // Let click bubble to #my-right-equip to equip the selected gear!
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const eq = myEquips.find((x) => x.uid === el.dataset.equipInspect);
      if (eq) showCtxPopover(e.clientX, e.clientY, `${localized(eq, "name")} (${eq.suit}${eq.rank})`, "equip", localized(eq, "desc"));
    };
    el.oncontextmenu = showEq;
    el.onclick = showEq;
  });
  document.querySelectorAll("[data-opp-gen]").forEach((el) => {
    const showGen = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const [oid, sid] = el.dataset.oppGen.split(":");
      const op = g.players.find((p) => p.id === oid);
      const s = op?.squad.find((x) => x.id === sid);
      if (s && op) {
        if (e.type === "click") {
          const listedPrice = op.listed_generals ? op.listed_generals[s.id] : null;
          const html = `
            <div style="display:flex; gap:12px; align-items:flex-start; margin-bottom:12px;">
              <img src="/api/player-photo/${s.id}" style="width:62px; height:84px; object-fit:cover; object-position:top; border-radius:4px; border:1.5px solid ${s.color};" />
              <div style="flex:1;">
                <div style="font-weight:800; font-size:15px;">${localized(s, "name")} · ❤️ ${s.cur_hp ?? s.hp}/${s.hp}</div>
                <div style="color:#fde047; font-size:12.5px; font-weight:700; margin-top:2px;">${localized(s, "skill_name")}</div>
                <div style="color:#cbd5e1; font-size:12.5px; margin-top:4px; line-height:1.4;">${localized(s, "skill_desc")}</div>
                ${listedPrice ? `<div style="margin-top:6px; font-size:12px; color:#fde047; font-weight:800;">${state.lang === "zh" ? `转会挂牌价：${listedPrice}` : `Transfer Listed: ${listedPrice}`}</div>` : ""}
              </div>
            </div>
            ${
              me.alive && op.alive
                ? `<button type="button" class="btn btn-primary btn-block" id="btn-req-buy-gen">${state.lang === "zh" ? "求购 / 发起互换谈判" : "Request Buy / Swap"}</button>`
                : ""
            }
          `;
          openModal(`${escapeHtml(op.name)} — ${localized(s, "name")}`, html);
          const reqBtn = document.getElementById("btn-req-buy-gen");
          if (reqBtn) reqBtn.onclick = () => openProposeTradeModal(op, s);
          return;
        }
        showCtxPopover(
          e.clientX,
          e.clientY,
          `${localized(s, "name")} · ${localized(s, "skill_name")}`,
          s.skill_type === "active" ? t("activeSkill") : t("passiveSkill"),
          localized(s, "skill_desc")
        );
      }
    };
    el.oncontextmenu = showGen;
    el.onclick = showGen;
  });
  document.querySelectorAll("[data-opp-eq]").forEach((el) => {
    const showOppEq = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const [oid, uid] = el.dataset.oppEq.split(":");
      const op = g.players.find((p) => p.id === oid);
      const eq = op ? Object.values(op.equipment).find((x) => x && x.uid === uid) : null;
      if (eq) showCtxPopover(e.clientX, e.clientY, `${localized(eq, "name")} (${eq.suit}${eq.rank})`, "equip", localized(eq, "desc"));
    };
    el.oncontextmenu = showOppEq;
    el.onclick = showOppEq;
  });

  // Opponent target selection + Click-Card -> Click-Opponent instant play + Drag-and-Drop onto Opponent!
  document.querySelectorAll("[data-opp-id]").forEach((el) => {
    const oid = el.dataset.oppId;
    el.onclick = (e) => {
      if (e.target.closest("[data-opp-gen]") || e.target.closest("[data-opp-eq]")) return;
      const op = g.players.find((p) => p.id === oid);
      if (!op || !op.alive) return;
      // Click-twice-to-play: if a targeted card is selected during Play phase, clicking an opponent immediately plays it!
      if (isPlay && selectedCardObj && selectedCardObj.needs_target) {
        playCardToDest(selectedCardObj, oid);
        return;
      }
      state.selectedTargetId = state.selectedTargetId === oid ? null : oid;
      render();
    };
    el.ondragover = (e) => {
      const dragCard = me.hand.find((c) => c.uid === state._dragCardUid);
      if (isPlay && dragCard && dragCard.needs_target) {
        e.preventDefault();
        el.classList.add("drop-zone-hover");
      }
    };
    el.ondragleave = () => el.classList.remove("drop-zone-hover");
    el.ondrop = (e) => {
      e.preventDefault();
      el.classList.remove("drop-zone-hover");
      const uid = e.dataTransfer.getData("text/plain") || state._dragCardUid;
      const dragCard = me.hand.find((c) => c.uid === uid);
      if (isPlay && dragCard && dragCard.needs_target) {
        playCardToDest(dragCard, oid);
      }
    };
  });

  document.querySelectorAll("[data-inspect-id]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const op = g.players.find((p) => p.id === btn.dataset.inspectId);
      if (!op) return;
      const html = op.squad
        .map(
          (s) => `
        <div style="display:flex; gap:10px; align-items:center; padding:8px; border:1px solid var(--border); border-radius:9px; margin-bottom:8px; background:rgba(255,255,255,0.05);">
          <div class="sq-thumb" style="width:40px; height:40px; background:${s.color};">
            <img src="/api/player-photo/${s.id}" alt="" onerror="this.style.display='none'; this.parentElement.textContent='${s.badge}';" />
          </div>
          <div>
            <div style="font-weight:700;">${localized(s, "name")} (${t(s.kingdom)} · ${s.hp} ${t("hp")})</div>
            <div style="color:#fef08a; font-size:12px; font-weight:700;">${localized(s, "skill_name")}</div>
            <div style="color:#cbd5e1; font-size:12px;">${localized(s, "skill_desc")}</div>
          </div>
        </div>
      `
        )
        .join("");
      openModal(`${op.name} — ${t("inspectSquad")}`, html);
    };
  });

  // Universal Pointer-Based Drag-to-Reorder for Active Squad (unlimited on YOUR turn when not under attack!)
  document.querySelectorAll("[data-active-id]").forEach((cardEl) => {
    const aid = cardEl.dataset.activeId;
    cardEl.onpointerdown = (e) => {
      if (state.uiMoveMode || e.button === 2) return;
      if (!isMyTurn) {
        state.selectedGeneralId = aid;
        render();
        return;
      }
      const sx = e.clientX, sy = e.clientY;
      let dragging = false;
      const onMove = (mev) => {
        if (!dragging && Math.hypot(mev.clientX - sx, mev.clientY - sy) > 14) {
          dragging = true;
          cardEl.classList.add("ptr-drag-active");
        }
        if (dragging) {
          cardEl.style.transform = `translate(${mev.clientX - sx}px, ${mev.clientY - sy}px)`;
        }
      };
      const onUp = (uev) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        cardEl.classList.remove("ptr-drag-active");
        cardEl.style.transform = "";
        if (!dragging) {
          state.selectedGeneralId = aid;
          render();
          return;
        }
        cardEl.style.visibility = "hidden";
        const under = document.elementFromPoint(uev.clientX, uev.clientY);
        cardEl.style.visibility = "";
        const tgtCard = under?.closest("[data-active-id]");
        if (tgtCard && tgtCard.dataset.activeId !== aid) {
          const ids = me.squad.map((s) => s.id);
          const fi = ids.indexOf(aid);
          const ti = ids.indexOf(tgtCard.dataset.activeId);
          if (fi >= 0 && ti >= 0) {
            ids.splice(fi, 1);
            ids.splice(ti, 0, aid);
            sendAction({ action: "reorder_squad", order_ids: ids });
          }
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };
    cardEl.oncontextmenu = (e) => {
      e.preventDefault();
      const s = me.squad.find((x) => x.id === aid);
      if (s) {
        const isListed = Boolean(me.listed_generals && me.listed_generals[s.id]);
        const html = `
          <div style="margin-bottom:10px;">
            <div style="font-weight:800; font-size:15px;">${localized(s, "name")} · ${localized(s, "skill_name")}</div>
            <div style="color:#cbd5e1; font-size:12.5px; margin-top:4px;">${localized(s, "skill_desc")}</div>
          </div>
          <button type="button" class="btn ${isListed ? "btn-danger" : "btn-primary"} btn-block" id="btn-ctx-list-gen">
            ${isListed ? (state.lang === "zh" ? "撤出转会名单" : "Remove from Transfer List") : (state.lang === "zh" ? "加入转会名单" : "Put on Transfer List")}
          </button>
        `;
        openModal(localized(s, "name"), html);
        const lb = document.getElementById("btn-ctx-list-gen");
        if (lb) lb.onclick = () => { closeModal(); sendAction({ action: "toggle_transfer_list", roster_id: s.id }); };
      }
    };
  });

  // Hand card selection + Drag-and-Drop + Right-click for card description
  document.querySelectorAll("[data-card-uid]").forEach((el) => {
    const uid = el.dataset.cardUid;
    el.ondragstart = (e) => {
      if (!isPlay) { e.preventDefault(); return; }
      const card = me.hand.find((c) => c.uid === uid);
      if (!card) return;
      state._dragCardUid = uid;
      e.dataTransfer.setData("text/plain", uid);
      e.dataTransfer.effectAllowed = "move";
      el.classList.add("dragging");
      // Highlight valid drop zones for this card!
      if (card.category === "equip") {
        document.getElementById("my-right-equip")?.classList.add("drop-zone-active");
      } else if (card.needs_target) {
        document.querySelectorAll("[data-opp-id]").forEach((oz) => oz.classList.add("drop-zone-active"));
      } else if (card.id !== "dodge" && card.id !== "nullification") {
        document.getElementById("board-center-drop")?.classList.add("drop-zone-active");
      }
    };
    el.ondragend = () => {
      state._dragCardUid = null;
      el.classList.remove("dragging");
      document.querySelectorAll(".drop-zone-active, .drop-zone-hover").forEach((z) => {
        z.classList.remove("drop-zone-active", "drop-zone-hover");
      });
    };
    el.oncontextmenu = (e) => {
      e.preventDefault();
      const card = me.hand.find((c) => c.uid === el.dataset.cardUid);
      if (!card) return;
      // Right-click a card during Play phase to play it immediately! (Shift + Right-click inspects card description)
      if (isPlay && !e.shiftKey) {
        if (card.category === "equip" || (!card.needs_target && card.id !== "dodge" && card.id !== "nullification")) {
          playCardToDest(card, null);
          return;
        }
        if (card.needs_target) {
          playCardToDest(card, state.selectedTargetId);
          return;
        }
      }
      showCtxPopover(
        e.clientX,
        e.clientY,
        `${localized(card, "name")} (${card.suit}${card.rank})`,
        card.category,
        localized(card, "desc")
      );
    };
    el.onclick = () => {
      const uid = el.dataset.cardUid;
      const nowTs = Date.now();
      const prevClick = state._lastCardClick;
      const isDoubleClick = prevClick && prevClick.uid === uid && nowTs - prevClick.ts <= 380;
      state._lastCardClick = { uid, ts: nowTs };

      if (isPlay && isDoubleClick) {
        const card = me.hand.find((c) => c.uid === uid);
        if (card) {
          if (card.category === "equip" || (!card.needs_target && card.id !== "dodge" && card.id !== "nullification")) {
            state._lastCardClick = null;
            playCardToDest(card, null);
            return;
          }
          if (card.needs_target && state.selectedTargetId) {
            const tgt = g.players.find((p) => p.id === state.selectedTargetId && p.alive);
            if (tgt) {
              state._lastCardClick = null;
              playCardToDest(card, tgt.id);
              return;
            }
          }
        }
      }

      if (isDiscard) {
        if (state.selectedCards.includes(uid)) {
          state.selectedCards = state.selectedCards.filter((x) => x !== uid);
        } else {
          if (state.selectedCards.length >= needDiscard) {
            state.selectedCards.shift();
          }
          state.selectedCards.push(uid);
        }
      } else if (isResponder) {
        state.selectedCards = state.selectedCards.includes(uid) ? [] : [uid];
      } else {
        const hasYuan = me.squad.some((s) => s.skill_id === "luanji");
        const maxCards =
          selGen && selGen.skill_id === "zhiheng"
            ? 4
            : hasYuan || (selGen && ["rende", "xiaoji", "luanji"].includes(selGen.skill_id))
            ? 2
            : 1;
        if (state.selectedCards.includes(uid)) {
          state.selectedCards = state.selectedCards.filter((x) => x !== uid);
        } else if (maxCards > 1 && state.selectedCards.length < maxCards) {
          state.selectedCards.push(uid);
        } else {
          state.selectedCards = [uid];
        }
      }
      render();
    };
  });

  function openEquipPickerModal(targetPlayer, actionMode, onChooseSlot) {
    const entries = Object.entries(targetPlayer.equipment).filter(([, eq]) => Boolean(eq));
    if (!entries.length) {
      showToast(t("noEquipOnTarget", { name: targetPlayer.name }), false);
      return;
    }
    const title = t(actionMode === "steal" ? "pickEquipSteal" : "pickEquipDismantle", { name: targetPlayer.name });
    const html = `
      <div style="display:flex; flex-wrap:wrap; gap:12px; justify-content:center; padding:8px 0;">
        ${entries
          .map(([slot, eq]) => {
            const svg = (window.CARD_ART && window.CARD_ART[eq.id]) || "";
            return `
            <div class="sgs-card equip" data-pick-eq-slot="${slot}" style="width:108px; height:150px;">
              <div class="card-corner ${eq.is_red ? "red" : "black"}">${eq.suit}${eq.rank}</div>
              <div class="card-art-box">
                <img src="/static/card_images/${eq.id}.png" alt="${escapeHtml(localized(eq, "name"))}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                <div style="display:none; align-items:center; justify-content:center; width:100%; height:100%;">${svg}</div>
              </div>
              <div class="card-name">${localized(eq, "name")}</div>
            </div>
          `;
          })
          .join("")}
      </div>
    `;
    openModal(title, html);
    document.querySelectorAll("[data-pick-eq-slot]").forEach((el) => {
      el.onclick = () => {
        const slot = el.dataset.pickEqSlot;
        closeModal();
        onChooseSlot(slot);
      };
    });
  }

  // Infinite Passive Ability Button (auto-detected from selected card + owned generals!)
  const btnPassive = document.getElementById("btn-passive-ability");
  if (btnPassive) {
    btnPassive.onclick = () => {
      if (!detectedPassive) return;
      const pGen = detectedPassive.general;
      if (pGen.skill_id === "qixi") {
        const tgt = g.players.find((p) => p.id === state.selectedTargetId);
        if (!tgt) { showToast(t("tapTarget"), false); return; }
        openEquipPickerModal(tgt, "dismantle", (slot) => {
          if (window.SFX) window.SFX.ability();
          sendAction({
            action: "use_skill",
            roster_id: pGen.id,
            card_uids: state.selectedCards,
            target_id: state.selectedTargetId,
            equip_slot: slot,
          });
          state.selectedCards = [];
        });
        return;
      }
      if (window.SFX) window.SFX.ability();
      sendAction({
        action: "use_skill",
        roster_id: pGen.id,
        card_uids: state.selectedCards,
        target_id: state.selectedTargetId,
      });
      state.selectedCards = [];
    };
  }

  // Once-per-turn Active Ability Button
  const btnAbility = document.getElementById("btn-universal-ability");
  if (btnAbility) {
    btnAbility.onclick = () => {
      if (!selGen) return;
      if (window.SFX) window.SFX.ability();
      sendAction({
        action: "use_skill",
        roster_id: selGen.id,
        card_uids: state.selectedCards,
        target_id: state.selectedTargetId,
      });
      state.selectedCards = [];
    };
  }

  const btnPlay = document.getElementById("btn-play-card");
  if (btnPlay) {
    btnPlay.onclick = () => {
      if (!selectedCardObj) return;
      if (selectedCardObj.id === "steal" || selectedCardObj.id === "dismantle") {
        const tgt = g.players.find((p) => p.id === state.selectedTargetId);
        if (!tgt) { showToast(t("tapTarget"), false); return; }
        openEquipPickerModal(tgt, selectedCardObj.id, (slot) => {
          sendAction({
            action: "play_card",
            card_uid: selectedCardObj.uid,
            target_id: state.selectedTargetId,
            equip_slot: slot,
          });
          state.selectedCards = [];
        });
        return;
      }
      sendAction({ action: "play_card", card_uid: selectedCardObj.uid, target_id: state.selectedTargetId });
      state.selectedCards = [];
    };
  }

  const btnEnd = document.getElementById("btn-end-turn");
  if (btnEnd) {
    btnEnd.onclick = () => {
      state.selectedCards = [];
      sendAction({ action: "end_turn" });
    };
  }

  const doDiscard = () => {
    if (state.selectedCards.length !== needDiscard) return;
    sendAction({ action: "discard_cards", card_uids: state.selectedCards });
    state.selectedCards = [];
  };
  const btnDisc = document.getElementById("btn-confirm-discard");
  if (btnDisc) btnDisc.onclick = doDiscard;
  const btnBannerDisc = document.getElementById("btn-banner-discard");
  if (btnBannerDisc) btnBannerDisc.onclick = doDiscard;

  document.querySelectorAll("[data-sub-bench]").forEach((btn) => {
    btn.onclick = () => { state.subBenchId = btn.dataset.subBench; render(); };
  });
  const btnCancelSub = document.getElementById("btn-cancel-sub");
  if (btnCancelSub) btnCancelSub.onclick = () => { state.subBenchId = null; render(); };

  const btnRespPlay = document.getElementById("btn-resp-play");
  if (btnRespPlay) {
    btnRespPlay.onclick = () => {
      if (!selectedCardObj) return;
      sendAction({ action: "respond", card_uid: selectedCardObj.uid });
      state.selectedCards = [];
    };
  }
  const btnRespDec = document.getElementById("btn-resp-decline");
  if (btnRespDec) {
    btnRespDec.onclick = () => {
      sendAction({ action: "respond", card_uid: null });
      state.selectedCards = [];
    };
  }

  const lb = document.getElementById("battle-log-box");
  if (lb) lb.scrollTop = lb.scrollHeight;
}

// ================= 6. GAME OVER =================

function renderGameOver() {
  const g = state.game;
  const winner = g.players.find((p) => p.id === g.winner_id);
  const isHost = g.host_id === state.playerId;
  const zh = state.lang === "zh";
  const winIds = new Set(g.winner_ids && g.winner_ids.length ? g.winner_ids : winner ? [winner.id] : []);

  let headline = winner ? `${escapeHtml(winner.name)} ${t("winsMatch")}` : t("victory");
  if (g.roles_enabled && g.winning_role) {
    if (g.winning_role === "emperor") {
      const hasLoy = g.players.some((p) => p.role === "loyalist");
      headline = hasLoy
        ? (zh ? "👑 主公 & 🛡️ 忠臣 获胜！" : "👑 Emperor & 🛡️ Loyalist Win!")
        : (zh ? "👑 主公 获胜！" : "👑 Emperor Wins!");
    } else if (g.winning_role === "rebel") {
      headline = zh ? "🗡️ 反贼 推翻主公获胜！" : "🗡️ Rebel Overthrew the Emperor!";
    } else if (g.winning_role === "spy") {
      headline = zh ? "🐍 内奸 笑到最后获胜！" : "🐍 Spy Outlasted Everyone & Wins!";
    }
  }

  $app.innerHTML = `
    <div class="home-grid">
      <div class="panel" style="text-align:center;">
        <div class="hero-title">${t("victory")}</div>
        <p style="font-size:18px; font-weight:800; color:#fde047; margin:8px 0 12px;">${headline}</p>
        ${
          g.roles_enabled
            ? `
          <div style="font-size:12px; color:var(--muted); font-weight:700; margin-bottom:6px;">
            ${zh ? "全场身份揭晓" : "All Identities Revealed"}
          </div>
          <div class="gameover-roles-grid">
            ${g.players
              .map((p) => {
                const isWin = winIds.has(p.id);
                return `
                  <div class="gameover-role-item ${isWin ? "is-winner" : ""}">
                    <div class="mini-person-wrap" style="width:42px; height:42px; border-color:${p.shirt_color};">
                      ${renderMiniPersonSVG(p.gender, p.shirt_color, 36)}
                    </div>
                    <strong style="font-size:13px;">${escapeHtml(p.name)} ${isWin ? "🏆" : ""}</strong>
                    ${renderRoleBadge(p, g)}
                  </div>
                `;
              })
              .join("")}
          </div>
        `
            : winner
            ? `
          <div style="display:flex; justify-content:center; margin:12px 0;">
            <div class="mini-person-wrap" style="width:60px; height:60px; border-color:${winner.shirt_color};">
              ${renderMiniPersonSVG(winner.gender, winner.shirt_color, 52)}
            </div>
          </div>
          <div class="corner-roster" style="justify-content:center; margin:12px 0;">
            ${winner.squad.map((s) => `<span class="roster-chip">${localized(s, "name")}</span>`).join("")}
          </div>
        `
            : ""
        }
        ${isHost ? `<button class="btn btn-primary btn-block" id="btn-rematch" style="margin-top:14px;">${t("rematch")}</button>` : `<p style="color:var(--muted); font-size:13px;">${t("waitingHost")}</p>`}
        <button class="btn btn-outline btn-block" id="btn-leave-end" style="margin-top:8px;">${t("leaveRoom")}</button>
      </div>
    </div>
  `;

  const rm = document.getElementById("btn-rematch");
  if (rm) rm.onclick = () => sendAction({ action: "rematch" });
  document.getElementById("btn-leave-end").onclick = leaveRoom;
}

function renderLogBox(logs) {
  return `
    <div class="log-box" id="battle-log-box">
      ${(logs || [])
        .map((l) => `<div class="log-line ${l.kind || ""}">${escapeHtml(state.lang === "zh" ? l.zh : l.en)}</div>`)
        .join("")}
    </div>
  `;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Customizable Keyboard Shortcuts (rebindable via Topbar -> Keys!)
document.addEventListener("keydown", (e) => {
  // Capturing a new keybind inside the Keybinds modal
  if (state.capturingKeybind) {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") {
      state.capturingKeybind = null;
      openKeybindsModal();
      return;
    }
    if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    state.keybinds[state.capturingKeybind] = normalizeKey(e.key);
    state.capturingKeybind = null;
    saveKeybinds();
    openKeybindsModal();
    render();
    return;
  }

  const tag = (document.activeElement && document.activeElement.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

  const key = normalizeKey(e.key);
  const kb = state.keybinds || DEFAULT_KEYBINDS;

  // Escape exits Move UI mode or closes any open modal
  if (e.key === "Escape") {
    if (state.uiMoveMode) {
      setUiMoveMode(false);
      return;
    }
    if (!$modalBackdrop.classList.contains("hidden")) {
      closeModal();
      return;
    }
  }

  // Narrator History toggle (default: /) works anytime in a game (and toggles closed if already open!)
  if (key === kb.narratorHistory && state.game) {
    e.preventDefault();
    openNarratorHistoryModal();
    return;
  }

  if (!$modalBackdrop.classList.contains("hidden")) return;
  const g = state.game;
  if (!g || g.phase !== "battle") return;
  const me = getMe();
  if (!me || !me.alive) return;

  for (let i = 1; i <= 5; i++) {
    if (key === kb["char" + i]) {
      if (i - 1 < me.squad.length) {
        state.selectedGeneralId = me.squad[i - 1].id;
        if (window.SFX) window.SFX.click();
        render();
      }
      return;
    }
  }

  if (key === kb.ability) {
    const btnActive = document.getElementById("btn-universal-ability");
    if (btnActive && !btnActive.disabled) { btnActive.click(); return; }
    const btnPassive = document.getElementById("btn-passive-ability");
    if (btnPassive && !btnPassive.disabled) { btnPassive.click(); return; }
    return;
  }

  if (key === kb.drawCards) {
    const btnDraw = document.getElementById("btn-draw-now") || document.getElementById("physical-deck-stack");
    if (btnDraw && g.turn_player_id === me.id && g.turn_phase === "draw" && !g.pending) {
      e.preventDefault();
      btnDraw.click();
    }
    return;
  }

  if (key === kb.swapBench && kb.swapBench) {
    const btnSwap = document.getElementById("btn-do-swap");
    if (btnSwap && !btnSwap.disabled) {
      btnSwap.click();
    } else {
      const btnBench = document.getElementById("btn-toggle-bench");
      if (btnBench) btnBench.click();
    }
    return;
  }

  if (key === kb.endTurn && kb.endTurn) {
    const btnEnd = document.getElementById("btn-end-turn");
    if (btnEnd && !btnEnd.disabled) btnEnd.click();
    return;
  }

  if (key === kb.cardHistory) {
    const btnHist = document.getElementById("btn-card-history-pill") || document.getElementById("btn-open-card-history");
    if (btnHist) btnHist.click();
    return;
  }

  if (key === kb.toggleBench) {
    const btnBench = document.getElementById("btn-toggle-bench");
    if (btnBench) btnBench.click();
    return;
  }
});

updateTopbar();
refreshMeAndFriends();
if (state.roomCode && state.token) connectWS();
render();
