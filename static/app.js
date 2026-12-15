// Sanguosha (三国杀) Auction Edition — Multiplayer Client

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
  roomCode: sessionStorage.getItem("pk_room") || "",
  playerId: sessionStorage.getItem("pk_pid") || "",
  token: sessionStorage.getItem("pk_token") || "",
  game: null,
  serverInfo: null,

  // Local UI state
  selectedCards: [],
  selectedTargetId: null,
  selectedGeneralId: null, // for Universal Ability Button
  subBenchId: null,
  bidDraft: "",
  lastLotKey: "",
};

const $app = document.getElementById("app");
const $toast = document.getElementById("toast");
const $inviteBanner = document.getElementById("invite-banner");
const $ctxPopover = document.getElementById("ctx-popover");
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
  showToast._timer = setTimeout(() => $toast.classList.add("hidden"), 2600);
}

function openModal(title, html) {
  $modalTitle.textContent = title;
  $modalBody.innerHTML = html;
  $modalBackdrop.classList.remove("hidden");
}

function closeModal() {
  $modalBackdrop.classList.add("hidden");
}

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
  if (window.SFX) {
    window.SFX.toggle();
    updateTopbar();
  }
};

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
  document.getElementById("brand-sub").textContent = t("subtitle");
  document.getElementById("btn-rules").textContent = t("rulesBtn");
  document.getElementById("btn-leaderboard").textContent = t("leaderboard");
  document.getElementById("btn-sfx").textContent = window.SFX && !window.SFX.isEnabled() ? "SFX Off" : "SFX";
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
    sessionStorage.removeItem("pk_room");
    sessionStorage.removeItem("pk_pid");
    sessionStorage.removeItem("pk_token");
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

fetch("/api/server-info")
  .then((r) => r.json())
  .then((info) => {
    state.serverInfo = info;
    if (!state.game) render();
  })
  .catch(() => {});

function connectWS(onOpenAction = null) {
  if (state.ws && (state.ws.readyState === WebSocket.OPEN || state.ws.readyState === WebSocket.CONNECTING)) {
    if (state.ws.readyState === WebSocket.OPEN && onOpenAction) sendAction(onOpenAction);
    return;
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  state.ws = ws;

  ws.onopen = () => {
    state.connected = true;
    if (onOpenAction) {
      sendAction(onOpenAction);
    } else if (state.roomCode && state.token) {
      sendAction({
        action: "join_room",
        code: state.roomCode,
        name: state.name || "Player",
        gender: state.gender,
        shirt_color: state.shirtColor,
        token: state.token,
      });
    }
  };

  ws.onmessage = (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.type === "error") {
      showToast(msg.message, false);
      return;
    }
    if (msg.type === "joined") {
      state.roomCode = msg.room_code;
      state.playerId = msg.player_id;
      state.token = msg.token;
      sessionStorage.setItem("pk_room", state.roomCode);
      sessionStorage.setItem("pk_pid", state.playerId);
      sessionStorage.setItem("pk_token", state.token);
      return;
    }
    if (msg.type === "state") {
      const activeEl = document.activeElement;
      const wasBidInput = activeEl && activeEl.id === "inp-bid-amount";
      if (wasBidInput) state.bidDraft = activeEl.value;

      const prevPhase = state.game ? state.game.phase : null;
      const prevSaleKey = state.game?.last_sale ? `${state.game.last_sale.player_name_en}_${state.game.last_sale.price}` : "";
      state.game = msg.state;
      const newSaleKey = state.game?.last_sale ? `${state.game.last_sale.player_name_en}_${state.game.last_sale.price}` : "";
      if (newSaleKey && newSaleKey !== prevSaleKey && !state.game.last_sale.unsold && window.SFX) {
        window.SFX.sold();
      }
      if (state.game.phase === "gameover" && prevPhase !== "gameover" && state.authToken) {
        refreshMeAndFriends();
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
  return code ? `${base}/?room=${code}` : base;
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
  sessionStorage.removeItem("pk_room");
  sessionStorage.removeItem("pk_pid");
  sessionStorage.removeItem("pk_token");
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

function render() {
  updateTopbar();
  if (!state.game) {
    renderHome();
    return;
  }
  const phase = state.game.phase;
  if (phase === "lobby") renderLobby();
  else if (phase === "auction") renderAuction();
  else if (phase === "transfer") {
    if (state.game.transfer_stage === "sell") renderTransferSell();
    else renderAuction();
  } else if (phase === "battle") renderBattle();
  else if (phase === "gameover") renderGameOver();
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
          <input id="inp-auth-pass" class="input" type="password" placeholder="${t("password")}" />
        </div>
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

  const authSubmit = document.getElementById("btn-auth-submit");
  if (authSubmit) {
    const doAuth = async () => {
      const username = document.getElementById("inp-auth-user").value.trim();
      const password = document.getElementById("inp-auth-pass").value;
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
          <button class="btn btn-primary btn-block" id="btn-start" style="margin-top:10px;" ${g.players.length < 2 ? "disabled" : ""}>${t("startAuction")}</button>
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
          <div class="corner-name" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            ${escapeHtml(p.name)}
            ${isBidding ? `<span class="badge badge-host" style="margin-left:4px;">${t("biddingNow")}</span>` : ""}
          </div>
          <div class="corner-money">${p.budget} · ${p.squad.length}/5</div>
        </div>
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

  // Spatial 2x2 corner layout: YOU are Bottom-Right (br)!
  const others = g.players.filter((p) => p.id !== me.id);
  const corners = {
    tl: others[0] || null,
    tr: others[1] || null,
    bl: others[2] || null,
    br: me,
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
  const asDodge = id === "dodge" || (me.has_longdan && (id === "strike" || id === "fire_strike")) || (me.has_luoshen && !card.is_red);
  const asStrike = id === "strike" || id === "fire_strike" || (me.has_longdan && id === "dodge") || (me.squad.some((s) => s.skill_id === "wusheng") && card.is_red);
  if (ptype === "dodge") return asDodge;
  if (ptype === "duel") return asStrike;
  if (ptype === "barbarian") return asStrike || id === "nullification";
  if (ptype === "archery") return asDodge || id === "nullification";
  if (ptype === "trick_nullify") return id === "nullification";
  if (ptype === "dying") return id === "peach" || id === "wine" || (me.has_qingnang && card.is_red);
  return false;
}

function renderBattle() {
  const g = state.game;
  const me = getMe();
  if (!me) return;

  const isMyTurn = g.turn_player_id === me.id && !g.pending;
  const isPlay = isMyTurn && g.turn_phase === "play";
  const isDiscard = isMyTurn && g.turn_phase === "discard";
  const isResponder = g.pending && g.pending.responder_id === me.id;
  const turnPlayer = g.players.find((p) => p.id === g.turn_player_id);
  const opponents = g.players.filter((p) => p.id !== me.id);
  const selectedCardObj = state.selectedCards.length === 1 ? me.hand.find((c) => c.uid === state.selectedCards[0]) : null;
  const needDiscard = Math.max(0, me.hand.length - me.hand_limit);

  // Selected General for Universal Ability Button
  const selGen = me.squad.find((s) => s.id === state.selectedGeneralId) || null;
  const isRepeatable = selGen && ["wusheng", "longdan", "kurou"].includes(selGen.skill_id);
  const selGenUsed = selGen && !isRepeatable && me.skills_used.includes(selGen.id);
  const canUseUniversalAbility = isPlay && selGen && selGen.skill_type === "active" && !selGenUsed;

  let responseHtml = "";
  if (g.pending) {
    const respPlayer = g.players.find((p) => p.id === g.pending.responder_id);
    if (isResponder) {
      const msgKey = {
        dodge: "respDodge",
        duel: "respDuel",
        barbarian: "respBarbarian",
        archery: "respArchery",
        trick_nullify: "respNullify",
        dying: "respDying",
      }[g.pending.type];
      const validSelected = selectedCardObj && isValidResponseCard(selectedCardObj, g.pending.type, me) ? selectedCardObj : null;

      responseHtml = `
        <div class="response-banner">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>${t(msgKey, { d: g.pending.damage || 1 })}</strong>
            <span id="live-timer-txt" style="font-weight:700; color:#fde047;">${Math.ceil(g.pending.seconds_left)}s</span>
          </div>
          <div class="timer-bar-wrap" style="margin:6px 0 8px;">
            <div id="live-timer-bar" class="timer-bar-fill" style="width:${Math.min(100, (g.pending.seconds_left / 25) * 100)}%"></div>
          </div>
          <div class="form-row" style="margin-top:6px;">
            <button class="btn btn-primary btn-sm" id="btn-resp-play" ${!validSelected ? "disabled" : ""}>${t("playSelectedResponse")}</button>
            <button class="btn btn-danger btn-sm" id="btn-resp-decline">${g.pending.type === "dying" ? t("acceptElimination") : t("takeDamage")}</button>
          </div>
        </div>
      `;
    } else {
      responseHtml = `
        <div class="panel" style="padding:10px; font-size:13px; text-align:center;">
          ${t("waitingForPlayer", { name: escapeHtml(respPlayer ? respPlayer.name : "") })}
        </div>
      `;
    }
  }

  $app.innerHTML = `
    <div class="battle-status-bar">
      <div>
        <strong>${state.lang === "zh" ? `第 ${g.round_num} 轮` : `${t("round")} ${g.round_num}`}</strong>
        · <span style="color:#fde68a;">${state.lang === "zh" ? `第${g.next_transfer_round}轮后增援` : `${t("transferIn")} ${g.next_transfer_round}`}</span>
        · <span style="color:var(--muted);">${t("deck")}: ${g.deck_count}</span>
      </div>
      <div class="turn-pill ${isMyTurn ? "my-turn" : ""}">
        ${
          g.pending
            ? t("waitingResponse")
            : isDiscard
            ? t("discardPhase")
            : isMyTurn
            ? t("yourTurn")
            : `${escapeHtml(turnPlayer ? turnPlayer.name : "")}${t("turnOf")}`
        }
      </div>
    </div>

    ${responseHtml}

    <div class="opponents-row">
      ${opponents
        .map((op) => {
          const dist = g.distances[op.id];
          const isTgt = state.selectedTargetId === op.id;
          const isTurn = g.turn_player_id === op.id;
          const pct = op.max_hp ? Math.max(0, Math.min(100, (op.hp / op.max_hp) * 100)) : 0;
          const eqs = Object.values(op.equipment).filter(Boolean);
          return `
          <div class="opp-card ${isTurn ? "active-turn" : ""} ${isTgt ? "selected-target" : ""} ${!op.alive ? "dead" : ""}" data-opp-id="${op.id}" style="border-color:${isTgt ? "#ef4444" : isTurn ? "#fde047" : op.shirt_color};">
            <div class="opp-header">
              <div style="display:flex; align-items:center; gap:7px; min-width:0;">
                <div class="mini-person-wrap" style="width:30px; height:30px; border-color:${op.shirt_color};">
                  ${renderMiniPersonSVG(op.gender, op.shirt_color, 26)}
                </div>
                <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(op.name)}</span>
              </div>
              ${op.alive && dist != null ? `<span class="dist-tag">${t("distance")} ${dist}</span>` : ""}
            </div>
            ${
              op.alive
                ? `
              <div class="hp-bar-wrap"><div class="hp-bar-fill" style="width:${pct}%"></div></div>
              <div class="hp-text">
                <span>${op.hp}/${op.max_hp} ${t("hp")}</span>
                <span>${op.hand_count} ${t("cards")} · ${op.budget}</span>
              </div>
              <div class="opp-badges">
                ${op.squad.map((s) => `<span class="badge badge-${s.kingdom}">${localized(s, "name")}</span>`).join("")}
                ${op.judgments.length ? `<span class="eq-mini" style="color:#f87171;">乐</span>` : ""}
                ${eqs.map((e) => `<span class="eq-mini">${localized(e, "name")}</span>`).join("")}
              </div>
              <button class="btn btn-sm btn-outline" style="margin-top:6px; width:100%; padding:4px;" data-inspect-id="${op.id}">
                ${t("inspectSquad")}
              </button>
            `
                : `<div style="text-align:center; padding:12px 0; font-weight:700; color:#f87171;">${t("eliminated")}</div>`
            }
          </div>
        `;
        })
        .join("")}
    </div>

    ${renderLogBox(g.logs)}

    <div class="panel" style="padding:10px 12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
        <div style="display:flex; align-items:center; gap:8px; font-weight:700; font-size:14px;">
          <div class="mini-person-wrap" style="width:32px; height:32px; border-color:${me.shirt_color};">
            ${renderMiniPersonSVG(me.gender, me.shirt_color, 28)}
          </div>
          <span>${escapeHtml(me.name)}</span>
          <span style="color:#f87171;">${me.hp}/${me.max_hp} ${t("hp")}</span>
          <span style="color:#fde047;">${me.budget}</span>
        </div>
        <div style="font-size:12px; color:var(--muted);">
          ${t("range")}: <b>${me.attack_range}</b> · ${t("strikes")}: <b>${me.strikes_used}/${me.strike_limit > 10 ? "∞" : me.strike_limit}</b> · ${t("cards")}: <b>${me.hand.length}/${me.hand_limit}</b>
          ${me.wine_active ? ` · <span style="color:#fde047;">Wine +1</span>` : ""}
          ${me.luoyi_active ? ` · <span style="color:#fca5a5;">Bare Chest +1</span>` : ""}
        </div>
      </div>

      <div class="hp-bar-wrap" style="margin-bottom:8px;">
        <div class="hp-bar-fill" style="width:${me.max_hp ? Math.max(0, (me.hp / me.max_hp) * 100) : 0}%"></div>
      </div>

      <div class="equip-row">
        ${[
          ["weapon", t("weapon")],
          ["armor", t("armor")],
          ["plus_horse", t("plusHorse")],
          ["minus_horse", t("minusHorse")],
        ]
          .map(([slot, lbl]) => {
            const eq = me.equipment[slot];
            return `<div class="eq-slot ${eq ? "filled" : ""}"><span class="eq-slot-lbl">${lbl}</span>${eq ? localized(eq, "name") : t("empty")}</div>`;
          })
          .join("")}
      </div>

      <div class="section-header">
        <span>${state.subBenchId ? t("pickSubOut") : t("yourSquad")}</span>
        ${state.subBenchId ? `<button class="btn btn-sm btn-outline" id="btn-cancel-sub">${t("cancelSub")}</button>` : ""}
      </div>
      <div class="squad-strip">
        ${me.squad
          .map((s) => {
            const isRep = ["wusheng", "longdan", "kurou"].includes(s.skill_id);
            const used = !isRep && me.skills_used.includes(s.id);
            const isSel = state.selectedGeneralId === s.id;
            return `
            <div class="squad-card ${isSel ? "selected-general" : ""} ${state.subBenchId ? "sub-pick" : ""} ${used ? "used-general" : ""}" data-active-id="${s.id}">
              <div>
                <div class="sq-top">
                  <div class="sq-thumb" style="background:${s.color};">
                    <img src="/api/player-photo/${s.id}" alt="" onerror="this.style.display='none'; this.parentElement.textContent='${s.badge}';" />
                  </div>
                  <div>
                    <div class="sq-name">${localized(s, "name")}</div>
                    <div class="sq-hp">${s.hp} ${t("hp")} · ${t(s.kingdom)}</div>
                  </div>
                </div>
                <div class="sq-skill-name" style="margin-top:4px;">${localized(s, "skill_name")}</div>
              </div>
              <span class="badge badge-${s.skill_type}" style="text-align:center;">
                ${used ? t("used") : s.skill_type === "active" ? t("activeSkill") : t("passiveSkill")}
              </span>
            </div>
          `;
          })
          .join("")}
      </div>

      ${
        me.bench.length
          ? `
        <div class="section-header" style="margin-top:8px;"><span>${t("yourBench")}</span></div>
        <div class="squad-strip">
          ${me.bench
            .map(
              (s) => `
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
              <div class="sq-skill-desc">${localized(s, "skill_name")}</div>
              <button class="btn btn-sm btn-outline" data-sub-bench="${s.id}" ${!isPlay || me.sub_used ? "disabled" : ""}>${t("subIn")}</button>
            </div>
          `
            )
            .join("")}
        </div>
      `
          : ""
      }
    </div>

    <!-- Hand + Universal Ability & Action Bar -->
    <div class="hand-panel">
      <div class="section-header">
        <span>${t("cards")} (${me.hand.length})</span>
        <span>
          ${
            state.selectedTargetId
              ? `<span style="color:#fca5a5;">${t("targetSelected")}: ${escapeHtml((g.players.find((p) => p.id === state.selectedTargetId) || {}).name || "")}</span>`
              : `<span style="color:var(--muted);">${t("tapTarget")}</span>`
          }
        </span>
      </div>

      <div class="hand-cards">
        ${me.hand
          .map((c) => {
            const isSel = state.selectedCards.includes(c.uid);
            const hlResp = isResponder && isValidResponseCard(c, g.pending.type, me);
            const svg = (window.CARD_ART && window.CARD_ART[c.id]) || "";
            return `
            <div class="sgs-card ${c.category} ${isSel ? "selected" : ""} ${hlResp ? "highlight-resp" : ""}" data-card-uid="${c.uid}">
              <div class="card-corner ${c.is_red ? "red" : "black"}">${c.suit}${c.rank}</div>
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

      <div class="action-bar">
        <div class="selected-desc">
          ${
            isDiscard
              ? `<strong style="color:#fde047;">${t("selectToDiscard", { n: needDiscard })} (${state.selectedCards.length}/${needDiscard})</strong>`
              : selGen && selGen.skill_type === "active"
              ? `<strong>${localized(selGen, "name")} · ${localized(selGen, "skill_name")}</strong>${localized(selGen, "skill_hint") ? ` (${localized(selGen, "skill_hint")})` : ""}`
              : `<span>${t("rightClickHint")}</span>`
          }
        </div>

        <div class="action-buttons">
          ${
            isDiscard
              ? `<button class="btn btn-danger" id="btn-confirm-discard" ${state.selectedCards.length !== needDiscard ? "disabled" : ""}>${t("confirmDiscard")}</button>`
              : `
                <button class="btn btn-accent" id="btn-universal-ability" ${!canUseUniversalAbility ? "disabled" : ""}>
                  ${selGen && selGen.skill_type === "active" ? `${t("activateAbility")}: ${localized(selGen, "skill_name")}` : t("activateAbility")}
                </button>
                <button class="btn btn-primary" id="btn-play-card" ${!isPlay || !selectedCardObj ? "disabled" : ""}>${t("playCard")}</button>
                <button class="btn btn-outline" id="btn-end-turn" ${!isPlay ? "disabled" : ""}>${t("endTurn")}</button>
              `
          }
        </div>
      </div>
    </div>
  `;

  // Opponent target & inspect
  document.querySelectorAll("[data-opp-id]").forEach((el) => {
    el.onclick = (e) => {
      if (e.target.closest("[data-inspect-id]")) return;
      const oid = el.dataset.oppId;
      const op = g.players.find((p) => p.id === oid);
      if (!op || !op.alive) return;
      state.selectedTargetId = state.selectedTargetId === oid ? null : oid;
      render();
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

  // Select general (or swap if subbing) + Right-click for full skill description
  document.querySelectorAll("[data-active-id]").forEach((cardEl) => {
    cardEl.onclick = () => {
      const aid = cardEl.dataset.activeId;
      if (state.subBenchId) {
        sendAction({ action: "sub_player", bench_id: state.subBenchId, active_id: aid });
        state.subBenchId = null;
      } else {
        state.selectedGeneralId = aid;
        render();
      }
    };
    cardEl.oncontextmenu = (e) => {
      e.preventDefault();
      const s = me.squad.find((x) => x.id === cardEl.dataset.activeId);
      if (s) {
        showCtxPopover(
          e.clientX,
          e.clientY,
          `${localized(s, "name")} · ${localized(s, "skill_name")}`,
          s.skill_type === "active" ? t("activeSkill") : t("passiveSkill"),
          localized(s, "skill_desc")
        );
      }
    };
  });

  // Hand card selection + Right-click for card description
  document.querySelectorAll("[data-card-uid]").forEach((el) => {
    el.oncontextmenu = (e) => {
      e.preventDefault();
      const card = me.hand.find((c) => c.uid === el.dataset.cardUid);
      if (card) {
        showCtxPopover(
          e.clientX,
          e.clientY,
          `${localized(card, "name")} (${card.suit}${card.rank})`,
          card.category,
          localized(card, "desc")
        );
      }
    };
    el.onclick = () => {
      const uid = el.dataset.cardUid;
      if (isDiscard) {
        if (state.selectedCards.includes(uid)) state.selectedCards = state.selectedCards.filter((x) => x !== uid);
        else state.selectedCards.push(uid);
      } else if (isResponder) {
        state.selectedCards = state.selectedCards.includes(uid) ? [] : [uid];
      } else {
        const needsTwo = selGen && ["rende", "zhiheng", "xiaoji", "luanji"].includes(selGen.skill_id);
        if (state.selectedCards.includes(uid)) {
          state.selectedCards = state.selectedCards.filter((x) => x !== uid);
        } else if (needsTwo && state.selectedCards.length < 2) {
          state.selectedCards.push(uid);
        } else {
          state.selectedCards = [uid];
        }
      }
      render();
    };
  });

  // Universal Ability Button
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

  const btnDisc = document.getElementById("btn-confirm-discard");
  if (btnDisc) {
    btnDisc.onclick = () => {
      sendAction({ action: "discard_cards", card_uids: state.selectedCards });
      state.selectedCards = [];
    };
  }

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

  $app.innerHTML = `
    <div class="home-grid">
      <div class="panel" style="text-align:center;">
        <div class="hero-title">${t("victory")}</div>
        ${
          winner
            ? `
          <div style="display:flex; justify-content:center; margin:12px 0;">
            <div class="mini-person-wrap" style="width:60px; height:60px; border-color:${winner.shirt_color};">
              ${renderMiniPersonSVG(winner.gender, winner.shirt_color, 52)}
            </div>
          </div>
          <p style="font-size:17px; font-weight:700; margin:6px 0;">${escapeHtml(winner.name)} ${t("winsMatch")}</p>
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

updateTopbar();
refreshMeAndFriends();
if (state.roomCode && state.token) connectWS();
render();
