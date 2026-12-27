import { KitchenScene3D } from './scene3d.js';
import { sfx } from './sfx.js';
import { dishSVG, ingredientSVG, KITCHEN_CATALOG, METHOD_META, WORLDS } from './art.js';

// =========================================================================
// Adjustable Keybinds (persisted in localStorage!)
// =========================================================================
const KB_STORAGE_KEY = 'oc_keybinds_v1';

const DEFAULT_KEYBINDS = {
  p1: {
    up: 'KeyW',
    down: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    grab: 'Space',
    action: 'KeyF',
    dash: 'ShiftLeft',
    swap: 'Tab',
  },
  p2: {
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    grab: 'Enter',
    action: 'Period',
    dash: 'ShiftRight',
  },
};

const KB_LABELS_P1 = [
  ['up', 'Move Up'],
  ['down', 'Move Down'],
  ['left', 'Move Left'],
  ['right', 'Move Right'],
  ['grab', 'Pick Up / Place / Serve'],
  ['action', 'Chop / Wash / THROW / Spray'],
  ['dash', 'Dash'],
  ['swap', 'Swap Chef (Solo)'],
];

const KB_LABELS_P2 = [
  ['up', 'Move Up'],
  ['down', 'Move Down'],
  ['left', 'Move Left'],
  ['right', 'Move Right'],
  ['grab', 'Pick Up / Place / Serve'],
  ['action', 'Chop / Wash / THROW / Spray'],
  ['dash', 'Dash'],
];

function loadKeybinds() {
  try {
    const raw = JSON.parse(localStorage.getItem(KB_STORAGE_KEY) || '{}');
    return {
      p1: { ...DEFAULT_KEYBINDS.p1, ...(raw.p1 || {}) },
      p2: { ...DEFAULT_KEYBINDS.p2, ...(raw.p2 || {}) },
    };
  } catch {
    return {
      p1: { ...DEFAULT_KEYBINDS.p1 },
      p2: { ...DEFAULT_KEYBINDS.p2 },
    };
  }
}

function saveKeybinds(kb) {
  try { localStorage.setItem(KB_STORAGE_KEY, JSON.stringify(kb)); } catch {}
}

function prettyKey(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = {
    Space: 'Space',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Period: '.',
    Slash: '/',
    Comma: ',',
    Semicolon: ';',
    Enter: 'Enter',
    Tab: 'Tab',
  };
  return map[code] || code;
}

let keybinds = loadKeybinds();
let listeningBind = null; // { group: 'p1'|'p2', action: string, btnEl }

// DOM Elements
const canvas = document.getElementById('kitchen-canvas');
const worldOverlay = document.getElementById('world-overlay');
const lobbyOverlay = document.getElementById('lobby-overlay');
const shiftHud = document.getElementById('shift-hud');
const resultsOverlay = document.getElementById('results-overlay');
const keybindsModal = document.getElementById('keybinds-modal');

const onlineStrip = document.getElementById('online-strip');
const onlineJoinControls = document.getElementById('online-join-controls');
const onlineRoomStatus = document.getElementById('online-room-status');
const kitchenCodeVal = document.getElementById('kitchen-code-val');
const chefSeats = document.getElementById('chef-seats');
const kitchenError = document.getElementById('kitchen-error');
const worldTabsEl = document.getElementById('world-tabs');
const kitchenGridEl = document.getElementById('kitchen-grid');
const lobbyControlsCheat = document.getElementById('lobby-controls-cheat');

const inpChefName = document.getElementById('inp-chef-name');
const inpKitchenCode = document.getElementById('inp-kitchen-code');

const orderRail = document.getElementById('order-rail');
const hudModeBadge = document.getElementById('hud-mode-badge');
const hudScoreVal = document.getElementById('hud-score-val');
const hudStarFill = document.getElementById('hud-star-fill');
const tipFlameBadge = document.getElementById('tip-flame-badge');
const tipMultText = document.getElementById('tip-mult-text');
const clockPill = document.getElementById('clock-pill');
const hudClockVal = document.getElementById('hud-clock-val');
const hudControlsStrip = document.getElementById('hud-controls-strip');

const scene3d = new KitchenScene3D(canvas);

const state = {
  playerMode: 2,
  controlMode: 'online',
  kitchenId: 'bistro',
  selectedWorld: 'all',
  ws: null,
  pingTimer: null,
  snap: null,
  seenEvents: new Set(),
  lastSecondWarn: -1,
  lastChopTick: 0,
  lastBurnBeep: 0,
};

const savedName = localStorage.getItem('pk_name');
if (savedName) inpChefName.value = savedName;

// =========================================================================
// Render 18-Level Picker, World Tabs & Keybind Labels
// =========================================================================
function renderWorldTabs() {
  worldTabsEl.innerHTML = WORLDS.map((w) => `
    <button type="button" class="world-tab${state.selectedWorld === w.id ? ' active' : ''}" data-world="${w.id}">
      ${w.icon} ${w.name}
    </button>
  `).join('');
  worldTabsEl.querySelectorAll('.world-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedWorld = btn.dataset.world;
      renderWorldTabs();
      renderKitchenGrid();
    });
  });
}

function renderKitchenGrid() {
  const list = state.selectedWorld === 'all'
    ? KITCHEN_CATALOG
    : KITCHEN_CATALOG.filter((k) => k.world === state.selectedWorld);

  kitchenGridEl.innerHTML = list.map((k) => {
    const st = state.playerMode === 3 ? k.s3 : k.s2;
    return `
      <button type="button" class="kitchen-tile${state.kitchenId === k.id ? ' active' : ''}" data-kid="${k.id}">
        <div class="kt-art">${dishSVG(k.recipePreview, 42)}</div>
        <div class="kt-body">
          <div class="kt-name"><span class="kt-code">${k.code}</span>${k.name}</div>
          <div class="kt-desc">${k.desc}</div>
          <div class="kt-stars">${state.playerMode}P Stars: ⭐${st[0]} • ⭐⭐${st[1]} • ⭐⭐⭐${st[2]}</div>
        </div>
      </button>
    `;
  }).join('');

  kitchenGridEl.querySelectorAll('.kitchen-tile').forEach((btn) => {
    btn.addEventListener('click', () => setKitchenId(btn.dataset.kid));
  });
}

function refreshControlHints() {
  const k1 = keybinds.p1;
  const k2 = keybinds.p2;
  const move1 = `${prettyKey(k1.up)}${prettyKey(k1.left)}${prettyKey(k1.down)}${prettyKey(k1.right)}`;
  const move2 = `${prettyKey(k2.up)}${prettyKey(k2.left)}${prettyKey(k2.down)}${prettyKey(k2.right)}`;

  lobbyControlsCheat.innerHTML = `
    <span><b>Move:</b> ${move1}</span>
    <span><b>Pick Up / Serve:</b> ${prettyKey(k1.grab)} / E</span>
    <span><b>Chop / Wash / THROW / Spray:</b> ${prettyKey(k1.action)} / Click</span>
    <span><b>Dash:</b> ${prettyKey(k1.dash)}</span>
    <span><b>Swap Chef:</b> ${prettyKey(k1.swap)}</span>
  `;

  if (!state.snap) return;
  if (state.snap.control_mode === 'local2p') {
    hudControlsStrip.innerHTML = `<b>P1 Blue:</b> ${move1} · ${prettyKey(k1.grab)} Grab · ${prettyKey(k1.action)} Chop/Throw · ${prettyKey(k1.dash)} Dash &nbsp;|&nbsp; <b>P2 Red:</b> ${move2} · ${prettyKey(k2.grab)} Grab · ${prettyKey(k2.action)} Chop/Throw · ${prettyKey(k2.dash)} Dash`;
  } else if (state.snap.players.length < state.snap.chefs.length) {
    hudControlsStrip.innerHTML = `<b>${move1}</b> Move · <b>${prettyKey(k1.grab)}/E</b> Grab/Serve · <b>${prettyKey(k1.action)}/Click</b> Chop/Wash/<b>THROW</b>/Spray · <b>${prettyKey(k1.dash)}</b> Dash · <b>${prettyKey(k1.swap)}</b> Swap Chef`;
  } else {
    hudControlsStrip.innerHTML = `<b>${move1}</b> Move · <b>${prettyKey(k1.grab)}/E</b> Grab/Serve · <b>${prettyKey(k1.action)}/Click</b> Chop/Wash/<b>THROW</b>/Spray · <b>${prettyKey(k1.dash)}</b> Dash`;
  }
}

function renderKeybindsModal() {
  const buildList = (group, labels, containerId) => {
    const el = document.getElementById(containerId);
    el.innerHTML = labels.map(([act, label]) => {
      const isList = listeningBind && listeningBind.group === group && listeningBind.action === act;
      return `
        <div class="kb-row">
          <span>${label}</span>
          <button type="button" class="kb-key-btn${isList ? ' listening' : ''}" data-group="${group}" data-act="${act}">
            ${isList ? 'Press key...' : prettyKey(keybinds[group][act])}
          </button>
        </div>
      `;
    }).join('');
    el.querySelectorAll('.kb-key-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        listeningBind = { group: btn.dataset.group, action: btn.dataset.act };
        renderKeybindsModal();
      });
    });
  };
  buildList('p1', KB_LABELS_P1, 'kb-list-p1');
  buildList('p2', KB_LABELS_P2, 'kb-list-p2');
}

function openKeybindsModal() {
  listeningBind = null;
  renderKeybindsModal();
  keybindsModal.classList.remove('hidden');
}

function closeKeybindsModal() {
  listeningBind = null;
  keybindsModal.classList.add('hidden');
  refreshControlHints();
}

// =========================================================================
// Lobby Helpers
// =========================================================================
function showError(msg) {
  if (!msg) { kitchenError.classList.add('hidden'); return; }
  kitchenError.textContent = msg;
  kitchenError.classList.remove('hidden');
}

function sendWS(payload) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(payload));
  }
}

function setPlayerMode(pm) {
  state.playerMode = pm;
  document.querySelectorAll('.pc-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.pm) === pm));
  renderKitchenGrid();
  if (state.snap && state.snap.phase === 'lobby') {
    sendWS({ action: 'configure', player_mode: pm });
  }
}

function setControlMode(cm) {
  state.controlMode = cm;
  document.querySelectorAll('.style-btn').forEach((b) => b.classList.toggle('active', b.dataset.cm === cm));
  onlineStrip.classList.toggle('hidden', cm !== 'online');
  showError('');
  if (state.snap && state.snap.phase === 'lobby') {
    sendWS({ action: 'configure', control_mode: cm });
  }
}

function setKitchenId(kid) {
  state.kitchenId = kid;
  renderKitchenGrid();
  if (state.snap && state.snap.phase === 'lobby') {
    sendWS({ action: 'configure', kitchen_id: kid });
  }
}

// =========================================================================
// WebSocket Connection (/ws/kitchen)
// =========================================================================
function connectKitchen(initialPayload) {
  if (state.ws) {
    try { state.ws.close(); } catch {}
    state.ws = null;
  }
  clearInterval(state.pingTimer);
  showError('');

  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws/kitchen`);
  state.ws = ws;

  ws.onopen = () => {
    ws.send(JSON.stringify(initialPayload));
    state.pingTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ action: 'ping' }));
    }, 8000);
  };

  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.type === 'pong') return;
    if (msg.type === 'error') { showError(msg.message); return; }
    if (msg.type === 'kitchen_state') handleKitchenState(msg);
  };

  ws.onclose = () => {
    clearInterval(state.pingTimer);
    if (state.ws === ws) {
      state.ws = null;
      state.snap = null;
      onlineJoinControls.classList.remove('hidden');
      onlineRoomStatus.classList.add('hidden');
      lobbyOverlay.classList.remove('hidden');
      shiftHud.classList.add('hidden');
      resultsOverlay.classList.add('hidden');
    }
  };
}

function leaveKitchenRoom() {
  clearInterval(state.pingTimer);
  if (state.ws) {
    try {
      if (state.ws.readyState === WebSocket.OPEN) state.ws.send(JSON.stringify({ action: 'leave_room' }));
      state.ws.close();
    } catch {}
    state.ws = null;
  }
  state.snap = null;
  state.seenEvents.clear();
  onlineJoinControls.classList.remove('hidden');
  onlineRoomStatus.classList.add('hidden');
  lobbyOverlay.classList.remove('hidden');
  shiftHud.classList.add('hidden');
  resultsOverlay.classList.add('hidden');
  worldOverlay.innerHTML = '';
}

// =========================================================================
// State Sync, Overcooked! 2 Illustrated Order Tickets & World Bubbles
// =========================================================================
function handleKitchenState(snap) {
  const prevPhase = state.snap ? state.snap.phase : null;
  state.snap = snap;

  if (snap.phase === 'lobby') {
    state.playerMode = snap.player_mode;
    state.kitchenId = snap.kitchen_id;
    document.querySelectorAll('.pc-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.pm) === snap.player_mode));
    renderKitchenGrid();

    onlineJoinControls.classList.add('hidden');
    onlineRoomStatus.classList.remove('hidden');
    kitchenCodeVal.textContent = snap.code;
    const colors = ['#38bdf8', '#fb7185', '#4ade80'];
    chefSeats.innerHTML = Array.from({ length: snap.player_mode }, (_, i) => {
      const pl = snap.players.find((p) => p.seat === i);
      return `<span class="chef-seat-chip" style="border-color:${colors[i]}">${pl ? `👨‍🍳 ${pl.name}${pl.id === snap.you_id ? ' (You)' : ''}` : `Chef ${i + 1} (Open / Tab-Swap)`}</span>`;
    }).join('');

    lobbyOverlay.classList.remove('hidden');
    shiftHud.classList.add('hidden');
    resultsOverlay.classList.add('hidden');
    worldOverlay.innerHTML = '';
    return;
  }

  for (const ev of snap.events || []) {
    if (state.seenEvents.has(ev.id)) continue;
    state.seenEvents.add(ev.id);
    if (state.seenEvents.size > 120) {
      const first = state.seenEvents.values().next().value;
      state.seenEvents.delete(first);
    }
    switch (ev.kind) {
      case 'pickup':    sfx.pickup(); break;
      case 'place':     sfx.place(); break;
      case 'throw':     sfx.throwItem(); break;
      case 'catch':     sfx.catchItem(); break;
      case 'dash':      sfx.dash(); break;
      case 'plop':      sfx.plop(); break;
      case 'pour':      sfx.pour(); break;
      case 'sizzle':    sfx.sizzle(); break;
      case 'chop_done': sfx.chopDone(); break;
      case 'wash_done': sfx.washDone(); break;
      case 'cook_done': sfx.cookDone(); break;
      case 'trash':     sfx.trash(); break;
      case 'fire_start': sfx.fireStart(); break;
      case 'fire_out':  sfx.fireOut(); break;
      case 'new_order': sfx.newOrder(); break;
      case 'serve_ok':
        sfx.serveOk(ev.mult || 1);
        spawnPopup(ev.x, ev.z, `+${ev.points}${ev.mult > 1 ? ` 🔥×${ev.mult}` : ''}`, false);
        break;
      case 'serve_bad':
        sfx.serveBad();
        spawnPopup(ev.x, ev.z, 'WRONG DISH!', true);
        break;
      case 'order_expired':
        sfx.serveBad();
        spawnPopup(snap.cols / 2, 1.2, 'EXPIRED -10', true);
        break;
      case 'shift_end':
        sfx.shiftEnd(ev.stars || 0);
        break;
    }
  }

  if (snap.phase === 'playing') {
    lobbyOverlay.classList.add('hidden');
    resultsOverlay.classList.add('hidden');
    shiftHud.classList.remove('hidden');

    if (prevPhase !== 'playing') {
      hudModeBadge.textContent = `${snap.player_mode}P · ${snap.kitchen_code || ''} ${snap.kitchen_name.toUpperCase()}`;
      refreshControlHints();
    }
    renderShiftHUD(snap);
  } else if (snap.phase === 'gameover' && snap.summary) {
    lobbyOverlay.classList.add('hidden');
    shiftHud.classList.add('hidden');
    resultsOverlay.classList.remove('hidden');
    worldOverlay.innerHTML = '';

    const s = snap.summary;
    document.getElementById('res-kitchen-name').textContent = `${s.kitchen_name.toUpperCase()} · ${s.player_mode}P VERSION`;
    document.getElementById('res-stars').textContent = '★'.repeat(s.stars) + '☆'.repeat(3 - s.stars);
    document.getElementById('res-delivered').textContent = String(s.delivered);
    document.getElementById('res-tips').textContent = `+${s.tips}`;
    document.getElementById('res-failed').textContent = String(s.failed);
    document.getElementById('res-total').textContent = String(s.score);
    document.getElementById('res-thresholds').textContent = `⭐ ${s.thresholds[0]}   •   ⭐⭐ ${s.thresholds[1]}   •   ⭐⭐⭐ ${s.thresholds[2]}`;
  }
}

function renderShiftHUD(snap) {
  // 1. Top-Left Illustrated Paper Order Tickets!
  orderRail.innerHTML = snap.orders.map((o, idx) => {
    const pct = Math.max(0, Math.min(1, o.pct));
    const col = pct > 0.55 ? '#22c55e' : (pct > 0.25 ? '#eab308' : '#ef4444');
    const urgent = pct <= 0.22 ? ' urgent' : '';
    const first = idx === 0 ? ' first-order' : '';
    const mMeta = METHOD_META[o.method] || METHOD_META.pot;
    const ingsHtml = o.icons.map((ic) => `<span class="ing-pill">${ingredientSVG(ic, 18)}</span>`).join('');
    return `
      <div class="order-ticket${first}${urgent}">
        <div class="ticket-timer-track"><div class="ticket-timer-bar" style="width:${Math.round(pct * 100)}%;background:${col}"></div></div>
        <div class="ticket-top">
          <div class="ticket-dish-icon">${dishSVG(o.recipe_id, 46)}</div>
          <div class="ticket-dish-name">${o.name}</div>
        </div>
        <div class="ticket-ings">${ingsHtml}</div>
        <div class="ticket-method" style="background:${mMeta.color}">${mMeta.label}</div>
      </div>
    `;
  }).join('');

  // 2. Bottom-Left Coin Score, Star Bar & Fiery Tip Multiplier
  hudScoreVal.textContent = String(snap.score);
  const [t1, t2, t3] = snap.thresholds || [180, 320, 480];
  hudStarFill.style.width = `${Math.min(100, (snap.score / Math.max(1, t3)) * 100)}%`;
  document.getElementById('star-pip-1').classList.toggle('earned', snap.score >= t1);
  document.getElementById('star-pip-2').classList.toggle('earned', snap.score >= t2);
  document.getElementById('star-pip-3').classList.toggle('earned', snap.score >= t3);

  if (snap.tip_multiplier > 1) {
    tipFlameBadge.classList.remove('hidden');
    tipMultText.textContent = `×${snap.tip_multiplier}`;
  } else {
    tipFlameBadge.classList.add('hidden');
  }

  // 3. Bottom-Right Countdown Clock
  const secs = Math.ceil(snap.time_left);
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, '0');
  hudClockVal.textContent = `${mm}:${ss}`;
  const isDanger = secs <= 30 && secs > 0;
  clockPill.classList.toggle('danger', isDanger);
  if (isDanger && secs <= 10 && secs !== state.lastSecondWarn) {
    state.lastSecondWarn = secs;
    sfx.tickWarn();
  }
}

function spawnPopup(x, z, text, bad = false) {
  const pt = scene3d.projectToScreen(x, 1.75, z);
  const el = document.createElement('div');
  el.className = `w-popup${bad ? ' bad' : ''}`;
  el.textContent = text;
  el.style.left = `${pt.x}px`;
  el.style.top = `${pt.y}px`;
  worldOverlay.appendChild(el);
  setTimeout(() => el.remove(), 1180);
}

let overlayTick = 0;
function renderWorldOverlay(snap, nowSec) {
  overlayTick++;
  if (overlayTick % 2 !== 0) return;

  const existingPopups = Array.from(worldOverlay.querySelectorAll('.w-popup'));
  const frag = document.createDocumentFragment();
  let anyBurning = false;
  let anyChopping = false;

  for (const t of snap.tiles || []) {
    const cx = t.c + 0.5;
    const cz = t.r + 0.5;

    if (t.type === 'chop' && t.item && t.item.chop > 0 && t.item.chop < 1) {
      const pt = scene3d.projectToScreen(cx, 1.55, cz);
      if (pt.visible) {
        const bar = document.createElement('div');
        bar.className = 'w-progress';
        bar.style.left = `${pt.x}px`; bar.style.top = `${pt.y}px`;
        bar.innerHTML = `<div class="w-progress-fill" style="width:${Math.round(t.item.chop * 100)}%"></div>`;
        frag.appendChild(bar);
      }
    }

    if (t.type === 'sink' && t.wash > 0 && t.wash < 1) {
      const pt = scene3d.projectToScreen(cx, 1.55, cz);
      if (pt.visible) {
        const bar = document.createElement('div');
        bar.className = 'w-progress';
        bar.style.left = `${pt.x}px`; bar.style.top = `${pt.y}px`;
        bar.innerHTML = `<div class="w-progress-fill" style="width:${Math.round(t.wash * 100)}%;background:#38bdf8"></div>`;
        frag.appendChild(bar);
      }
    }

    if (t.item && (t.item.kind === 'pot' || t.item.kind === 'pan')) {
      const it = t.item;
      const pt = scene3d.projectToScreen(cx, 1.65, cz);
      if (pt.visible && (it.contents.length > 0 || it.burnt)) {
        if (it.burnt) {
          const b = document.createElement('div');
          b.className = 'w-bubble burn-warn';
          b.style.left = `${pt.x}px`; b.style.top = `${pt.y}px`;
          b.textContent = '🔥 BURNT!';
          frag.appendChild(b);
        } else if (it.burn > 0.2) {
          anyBurning = true;
          const b = document.createElement('div');
          b.className = 'w-bubble burn-warn';
          b.style.left = `${pt.x}px`; b.style.top = `${pt.y}px`;
          b.textContent = '⚠️ BURNING!';
          frag.appendChild(b);
        } else {
          const isReady = Boolean(it.cooked_soup || it.cooked_item);
          const isSolo = it.contents[0] === 'rice' || it.contents[0] === 'pasta';
          const maxSlots = (it.kind === 'pot' && !isSolo) ? 3 : 1;
          const b = document.createElement('div');
          b.className = `w-bubble${isReady ? ' ready' : ''}`;
          b.style.left = `${pt.x}px`; b.style.top = `${pt.y}px`;
          const icons = it.contents.map((x) => ingredientSVG(x, 18)).join('');
          const empties = '<span style="opacity:0.45;font-size:13px;">○</span>'.repeat(Math.max(0, maxSlots - it.contents.length));
          b.innerHTML = isReady ? `✅ ${icons}` : `${icons}${empties}`;
          frag.appendChild(b);

          if (it.cook > 0 && it.cook < 1) {
            const bar = document.createElement('div');
            bar.className = 'w-progress';
            bar.style.left = `${pt.x}px`; bar.style.top = `${pt.y - 28}px`;
            bar.innerHTML = `<div class="w-progress-fill" style="width:${Math.round(it.cook * 100)}%"></div>`;
            frag.appendChild(bar);
          }
        }
      }
    }

    if (t.item && t.item.kind === 'plate' && !t.item.dirty && t.item.items.length > 0) {
      const pt = scene3d.projectToScreen(cx, 1.5, cz);
      if (pt.visible) {
        const b = document.createElement('div');
        b.className = 'w-bubble ready';
        b.style.left = `${pt.x}px`; b.style.top = `${pt.y}px`;
        b.innerHTML = t.item.items.map((x) => ingredientSVG(x, 18)).join('');
        frag.appendChild(b);
      }
    }
  }

  for (const ch of snap.chefs || []) {
    if (ch.chopping) anyChopping = true;
    const cm = scene3d.chefMeshes.get(ch.idx);
    const x = cm ? cm.smoothX : ch.x;
    const z = cm ? cm.smoothZ : ch.z;
    const pt = scene3d.projectToScreen(x, 1.82, z);
    if (pt.visible) {
      const isActiveMine = snap.control_mode !== 'local2p' && snap.players.length < snap.chefs.length && ch.idx === snap.you_active_chef;
      const tag = document.createElement('div');
      tag.className = 'w-chef-tag';
      tag.style.left = `${pt.x}px`; tag.style.top = `${pt.y}px`;
      tag.style.borderColor = ch.color;
      tag.textContent = isActiveMine ? `▼ ${ch.name}` : ch.name;
      frag.appendChild(tag);
    }
  }

  if (anyChopping && nowSec - state.lastChopTick > 0.24) {
    state.lastChopTick = nowSec;
    sfx.chopTick();
  }
  if (anyBurning && nowSec - state.lastBurnBeep > 0.55) {
    state.lastBurnBeep = nowSec;
    sfx.burnBeep();
  }

  worldOverlay.innerHTML = '';
  for (const p of existingPopups) worldOverlay.appendChild(p);
  worldOverlay.appendChild(frag);
}

// =========================================================================
// Customizable Keyboard & Mouse Input Routing!
// =========================================================================
const downCodes = {};
let mouseActionHeld = false;

function isDown(code) { return !!downCodes[code]; }

function sendMovementTick() {
  if (!state.snap || state.snap.phase !== 'playing' || !keybindsModal.classList.contains('hidden')) return;
  const k1 = keybinds.p1;
  const k2 = keybinds.p2;

  if (state.snap.control_mode === 'local2p') {
    const dx1 = (isDown(k1.right) ? 1 : 0) - (isDown(k1.left) ? 1 : 0);
    const dz1 = (isDown(k1.down) ? 1 : 0) - (isDown(k1.up) ? 1 : 0);
    sendWS({ action: 'input', chef_idx: 0, dx: dx1, dz: dz1, action_held: !!(isDown(k1.action) || mouseActionHeld) });

    const dx2 = (isDown(k2.right) ? 1 : 0) - (isDown(k2.left) ? 1 : 0);
    const dz2 = (isDown(k2.down) ? 1 : 0) - (isDown(k2.up) ? 1 : 0);
    sendWS({ action: 'input', chef_idx: 1, dx: dx2, dz: dz2, action_held: !!(isDown(k2.action) || isDown('ControlRight')) });
  } else {
    // Online / Solo: custom P1 keys + Arrow Keys fallback if P1 didn't bind arrows elsewhere!
    const dx = ((isDown(k1.right) || isDown('ArrowRight')) ? 1 : 0) - ((isDown(k1.left) || isDown('ArrowLeft')) ? 1 : 0);
    const dz = ((isDown(k1.down) || isDown('ArrowDown')) ? 1 : 0) - ((isDown(k1.up) || isDown('ArrowUp')) ? 1 : 0);
    const actHeld = !!(isDown(k1.action) || isDown('ControlLeft') || mouseActionHeld);
    sendWS({ action: 'input', dx, dz, action_held: actHeld });
  }
}

window.addEventListener('keydown', (e) => {
  // Handle keybind rebinding capture first!
  if (listeningBind) {
    e.preventDefault();
    if (e.code === 'Escape') {
      listeningBind = null;
      renderKeybindsModal();
      return;
    }
    keybinds[listeningBind.group][listeningBind.action] = e.code;
    saveKeybinds(keybinds);
    listeningBind = null;
    renderKeybindsModal();
    refreshControlHints();
    return;
  }

  if (e.code === 'Escape' && !keybindsModal.classList.contains('hidden')) {
    closeKeybindsModal();
    return;
  }

  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  const code = e.code;
  const wasDown = !!downCodes[code];
  downCodes[code] = true;

  if (!state.snap || state.snap.phase !== 'playing' || !keybindsModal.classList.contains('hidden')) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) e.preventDefault();
  if (wasDown) return;

  const k1 = keybinds.p1;
  const k2 = keybinds.p2;

  if (state.snap.control_mode === 'local2p') {
    if (code === k1.grab || code === 'KeyE') sendWS({ action: 'input', chef_idx: 0, grab: true });
    if (code === k1.action) sendWS({ action: 'input', chef_idx: 0, throw: true, action_held: true });
    if (code === k1.dash) sendWS({ action: 'input', chef_idx: 0, dash: true });

    if (code === k2.grab || code === 'Slash') sendWS({ action: 'input', chef_idx: 1, grab: true });
    if (code === k2.action || code === 'ControlRight') sendWS({ action: 'input', chef_idx: 1, throw: true, action_held: true });
    if (code === k2.dash) sendWS({ action: 'input', chef_idx: 1, dash: true });
  } else {
    if (code === k1.grab || code === 'KeyE') sendWS({ action: 'input', grab: true });
    if (code === k1.action || code === 'ControlLeft') sendWS({ action: 'input', throw: true, action_held: true });
    if (code === k1.dash || code === 'ShiftRight') sendWS({ action: 'input', dash: true });
    if (code === k1.swap) sendWS({ action: 'input', swap: true });
  }
  sendMovementTick();
});

window.addEventListener('keyup', (e) => {
  downCodes[e.code] = false;
  sendMovementTick();
});

window.addEventListener('blur', () => {
  for (const c of Object.keys(downCodes)) downCodes[c] = false;
  mouseActionHeld = false;
  sendMovementTick();
});

canvas.addEventListener('pointerdown', (e) => {
  if (!state.snap || state.snap.phase !== 'playing' || !keybindsModal.classList.contains('hidden')) return;
  if (e.button === 0) {
    mouseActionHeld = true;
    sendWS({ action: 'input', throw: true, action_held: true });
  } else if (e.button === 2) {
    sendWS({ action: 'input', grab: true });
  }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('pointerup', () => {
  if (mouseActionHeld) {
    mouseActionHeld = false;
    sendMovementTick();
  }
});

// =========================================================================
// Lobby, Keybinds & Results Button Wiring
// =========================================================================
document.querySelectorAll('.pc-btn').forEach((b) => b.addEventListener('click', () => setPlayerMode(Number(b.dataset.pm))));
document.querySelectorAll('.style-btn').forEach((b) => b.addEventListener('click', () => setControlMode(b.dataset.cm)));

document.getElementById('btn-open-keybinds').addEventListener('click', openKeybindsModal);
document.getElementById('btn-hud-keybinds').addEventListener('click', openKeybindsModal);
document.getElementById('btn-close-keybinds').addEventListener('click', closeKeybindsModal);
document.getElementById('btn-done-keybinds').addEventListener('click', closeKeybindsModal);
document.getElementById('btn-reset-keybinds').addEventListener('click', () => {
  keybinds = {
    p1: { ...DEFAULT_KEYBINDS.p1 },
    p2: { ...DEFAULT_KEYBINDS.p2 },
  };
  saveKeybinds(keybinds);
  listeningBind = null;
  renderKeybindsModal();
  refreshControlHints();
});

document.getElementById('btn-create-kitchen').addEventListener('click', () => {
  const name = inpChefName.value.trim() || 'Chef 1';
  localStorage.setItem('pk_name', name);
  connectKitchen({
    action: 'create_room',
    name,
    auth_token: localStorage.getItem('pk_auth_token') || null,
    kitchen_id: state.kitchenId,
    player_mode: state.playerMode,
    control_mode: 'online',
  });
});

document.getElementById('btn-join-kitchen').addEventListener('click', () => {
  const code = inpKitchenCode.value.trim().toUpperCase();
  if (!code) { showError('Enter a 4-letter Kitchen Room Code!'); return; }
  const name = inpChefName.value.trim() || 'Chef';
  localStorage.setItem('pk_name', name);
  connectKitchen({
    action: 'join_room',
    code,
    name,
    auth_token: localStorage.getItem('pk_auth_token') || null,
  });
});

document.getElementById('btn-copy-code').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(kitchenCodeVal.textContent);
    document.getElementById('btn-copy-code').textContent = 'Copied!';
    setTimeout(() => (document.getElementById('btn-copy-code').textContent = 'Copy'), 1500);
  } catch {}
});

document.getElementById('btn-start-shift').addEventListener('click', () => {
  if (state.ws && state.ws.readyState === WebSocket.OPEN && state.snap) {
    sendWS({
      action: 'start_match',
      kitchen_id: state.kitchenId,
      player_mode: state.playerMode,
      control_mode: state.controlMode,
    });
  } else {
    const name = inpChefName.value.trim() || 'Chef 1';
    localStorage.setItem('pk_name', name);
    connectKitchen({
      action: 'create_room',
      name,
      auth_token: localStorage.getItem('pk_auth_token') || null,
      kitchen_id: state.kitchenId,
      player_mode: state.playerMode,
      control_mode: state.controlMode,
      auto_start: true,
    });
  }
});

document.getElementById('btn-replay-shift').addEventListener('click', () => {
  sendWS({ action: 'start_match', kitchen_id: state.kitchenId, player_mode: state.playerMode, control_mode: state.controlMode });
});

document.getElementById('btn-next-level').addEventListener('click', () => {
  const idx = KITCHEN_CATALOG.findIndex((k) => k.id === state.kitchenId);
  const next = KITCHEN_CATALOG[(idx + 1) % KITCHEN_CATALOG.length];
  state.kitchenId = next.id;
  sendWS({ action: 'start_match', kitchen_id: next.id, player_mode: state.playerMode, control_mode: state.controlMode });
});

const backToKitchens = () => {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    sendWS({ action: 'return_lobby' });
  } else {
    lobbyOverlay.classList.remove('hidden');
    shiftHud.classList.add('hidden');
    resultsOverlay.classList.add('hidden');
  }
};

document.getElementById('btn-results-lobby').addEventListener('click', backToKitchens);
document.getElementById('btn-hud-lobby').addEventListener('click', backToKitchens);
document.getElementById('btn-leave-kitchen').addEventListener('click', leaveKitchenRoom);
document.getElementById('btn-hud-leave').addEventListener('click', leaveKitchenRoom);

const toggleMute = () => {
  sfx.muted = !sfx.muted;
  document.getElementById('btn-mute').textContent = sfx.muted ? '🔇 Muted' : '🔊 Sound';
  document.getElementById('btn-hud-mute').textContent = sfx.muted ? '🔇' : '🔊';
};
document.getElementById('btn-mute').addEventListener('click', toggleMute);
document.getElementById('btn-hud-mute').addEventListener('click', toggleMute);

// Initial lobby render
renderWorldTabs();
renderKitchenGrid();
refreshControlHints();

// =========================================================================
// 60 FPS Render & Input Stream Loop
// =========================================================================
let lastT = performance.now();
let inputAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  const nowSec = now * 0.001;

  if (state.snap && state.snap.phase === 'playing') {
    inputAccum += dt;
    if (inputAccum >= 0.05) {
      inputAccum = 0;
      sendMovementTick();
    }
    scene3d.updateFromState(state.snap, dt, nowSec);
    renderWorldOverlay(state.snap, nowSec);
  }
  scene3d.render();
}
requestAnimationFrame(animate);
