import { KitchenScene3D } from './scene3d.js';
import { sfx } from './sfx.js';
import { dishSVG, ingredientSVG, KITCHEN_CATALOG, levelSceneSVG, METHOD_META, WORLDS } from './art.js';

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
  // Exact real Overcooked! 2 standard Gamepad mapping (Xbox / PlayStation / Switch Pro)
  pad: {
    grab: 0,    // A / Cross (✕) -> Pick Up / Place / Combine / Serve
    action: 2,  // X / Square (□) -> Chop / Wash / THROW / Spray
    dash: 1,    // B / Circle (○) -> Dash
    swap: 4,    // LB / L1 -> Swap Chef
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

const KB_LABELS_PAD = [
  ['grab', 'Pick Up / Place / Serve'],
  ['action', 'Chop / Wash / THROW / Spray'],
  ['dash', 'Dash'],
  ['swap', 'Swap Chef (Solo)'],
];

function prettyPadButton(idx) {
  const names = {
    0: 'A / ✕',
    1: 'B / ○',
    2: 'X / □',
    3: 'Y / △',
    4: 'LB / L1',
    5: 'RB / R1',
    6: 'LT / L2',
    7: 'RT / R2',
    8: 'Back / Share',
    9: 'Start / Opt',
    10: 'L3',
    11: 'R3',
    12: 'D-Up',
    13: 'D-Down',
    14: 'D-Left',
    15: 'D-Right',
  };
  return names[idx] ?? `Btn ${idx}`;
}

function loadKeybinds() {
  try {
    const raw = JSON.parse(localStorage.getItem(KB_STORAGE_KEY) || '{}');
    return {
      p1: { ...DEFAULT_KEYBINDS.p1, ...(raw.p1 || {}) },
      p2: { ...DEFAULT_KEYBINDS.p2, ...(raw.p2 || {}) },
      pad: { ...DEFAULT_KEYBINDS.pad, ...(raw.pad || {}) },
    };
  } catch {
    return {
      p1: { ...DEFAULT_KEYBINDS.p1 },
      p2: { ...DEFAULT_KEYBINDS.p2 },
      pad: { ...DEFAULT_KEYBINDS.pad },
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
let listeningBind = null; // { group: 'p1'|'p2'|'pad', action: string }
const prevPadButtons = new Map(); // gamepadIndex -> boolean[]
let activePadCount = 0;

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
const mapCounterBadge = document.getElementById('map-counter-badge');
const selectedMapSummary = document.getElementById('selected-map-summary');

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
      <span class="wt-code">${w.code}</span> ${w.name}
    </button>
  `).join('');
  worldTabsEl.querySelectorAll('.world-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedWorld = btn.dataset.world;
      renderWorldTabs();
      renderKitchenGrid(true);
    });
  });
}

function getVisibleKitchens() {
  return state.selectedWorld === 'all'
    ? KITCHEN_CATALOG
    : KITCHEN_CATALOG.filter((k) => k.world === state.selectedWorld);
}

function updateSelectedSummary() {
  const list = getVisibleKitchens();
  const idx = Math.max(0, list.findIndex((k) => k.id === state.kitchenId));
  const cur = KITCHEN_CATALOG.find((k) => k.id === state.kitchenId) || KITCHEN_CATALOG[0];
  if (mapCounterBadge) {
    mapCounterBadge.textContent = `${idx + 1} / ${list.length}`;
  }
  if (selectedMapSummary && cur) {
    const st = state.playerMode === 3 ? cur.s3 : cur.s2;
    selectedMapSummary.innerHTML = `
      <span class="sms-code">${cur.code}</span>
      <span class="sms-name">${cur.name.toUpperCase()}</span>
      <span class="sms-meta">${cur.gear} · ${state.playerMode}P ★${st[0]} / ★★${st[1]} / ★★★${st[2]}</span>
    `;
  }
}

function renderKitchenGrid(scrollToActive = false) {
  const list = getVisibleKitchens();

  kitchenGridEl.innerHTML = list.map((k) => {
    const st = state.playerMode === 3 ? k.s3 : k.s2;
    const isActive = state.kitchenId === k.id;
    const menuIcons = (k.recipes || [k.recipePreview]).map((r) => `<span class="kc-dish-chip">${dishSVG(r, 28)}</span>`).join('');
    return `
      <button type="button" class="kitchen-tile${isActive ? ' active' : ''}" data-kid="${k.id}">
        <div class="kt-preview">
          ${levelSceneSVG(k)}
          <span class="kt-code-stamp">${k.code}</span>
          <span class="kt-gear-stamp">${k.gear}</span>
          ${isActive ? '<span class="kt-selected-tag">SELECTED</span>' : ''}
          <div class="kt-dish-float">${dishSVG(k.recipePreview, 52)}</div>
        </div>
        <div class="kt-body">
          <div class="kt-title-row">
            <div class="kt-name">${k.name}</div>
          </div>
          <div class="kt-desc">${k.desc}</div>
          <div class="kt-menu-row">
            <span class="kt-menu-lbl">MENU</span>
            <div class="kt-menu-chips">${menuIcons}</div>
          </div>
          <div class="kt-stars">
            <span class="st-tier"><b>★</b> ${st[0]}</span>
            <span class="st-tier"><b>★★</b> ${st[1]}</span>
            <span class="st-tier gold"><b>★★★</b> ${st[2]}</span>
          </div>
        </div>
      </button>
    `;
  }).join('');

  kitchenGridEl.querySelectorAll('.kitchen-tile').forEach((btn) => {
    btn.addEventListener('click', () => {
      setKitchenId(btn.dataset.kid, true);
    });
  });

  updateSelectedSummary();

  if (scrollToActive) {
    const act = kitchenGridEl.querySelector('.kitchen-tile.active') || kitchenGridEl.firstElementChild;
    if (act) act.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
}

// Horizontal Side-to-Side Carousel Controls (Paddles + Mouse Wheel + Drag + Arrow Keys!)
document.getElementById('carousel-prev')?.addEventListener('click', () => {
  kitchenGridEl.scrollBy({ left: -370, behavior: 'smooth' });
});
document.getElementById('carousel-next')?.addEventListener('click', () => {
  kitchenGridEl.scrollBy({ left: 370, behavior: 'smooth' });
});
kitchenGridEl.addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    e.preventDefault();
    kitchenGridEl.scrollBy({ left: e.deltaY * 1.45, behavior: 'auto' });
  }
}, { passive: false });

function stepSelectedKitchen(delta) {
  const list = getVisibleKitchens();
  if (!list.length) return;
  let idx = list.findIndex((k) => k.id === state.kitchenId);
  if (idx < 0) idx = 0;
  const next = list[(idx + delta + list.length) % list.length];
  setKitchenId(next.id, true);
}

function refreshControlHints() {
  const k1 = keybinds.p1;
  const k2 = keybinds.p2;
  const move1 = `${prettyKey(k1.up)}${prettyKey(k1.left)}${prettyKey(k1.down)}${prettyKey(k1.right)}`;
  const move2 = `${prettyKey(k2.up)}${prettyKey(k2.left)}${prettyKey(k2.down)}${prettyKey(k2.right)}`;

  lobbyControlsCheat.innerHTML = `
    <span><b>Move:</b> ${move1} / Stick</span>
    <span><b>Grab / Serve:</b> ${prettyKey(k1.grab)} / ${prettyPadButton(keybinds.pad.grab)}</span>
    <span><b>Chop / Wash / THROW:</b> ${prettyKey(k1.action)} / ${prettyPadButton(keybinds.pad.action)}</span>
    <span><b>Dash:</b> ${prettyKey(k1.dash)} / ${prettyPadButton(keybinds.pad.dash)}</span>
    <span><b>Swap:</b> ${prettyKey(k1.swap)} / ${prettyPadButton(keybinds.pad.swap)}</span>
  `;

  if (!state.snap) return;
  const padTip = activePadCount > 0
    ? ` &nbsp;|&nbsp; <b>🎮 Pad:</b> ${prettyPadButton(keybinds.pad.grab)} Grab · ${prettyPadButton(keybinds.pad.action)} Chop/Throw · ${prettyPadButton(keybinds.pad.dash)} Dash`
    : '';
  if (state.snap.control_mode === 'local2p') {
    hudControlsStrip.innerHTML = `<b>P1 Blue:</b> ${move1} · ${prettyKey(k1.grab)} Grab · ${prettyKey(k1.action)} Chop/Throw · ${prettyKey(k1.dash)} Dash &nbsp;|&nbsp; <b>P2 Red:</b> ${move2} · ${prettyKey(k2.grab)} Grab · ${prettyKey(k2.action)} Chop/Throw · ${prettyKey(k2.dash)} Dash${padTip}`;
  } else if (state.snap.players.length < state.snap.chefs.length) {
    hudControlsStrip.innerHTML = `<b>${move1}</b> Move · <b>${prettyKey(k1.grab)}/E</b> Grab/Serve · <b>${prettyKey(k1.action)}/Click</b> Chop/Wash/<b>THROW</b>/Spray · <b>${prettyKey(k1.dash)}</b> Dash · <b>${prettyKey(k1.swap)}</b> Swap${padTip}`;
  } else {
    hudControlsStrip.innerHTML = `<b>${move1}</b> Move · <b>${prettyKey(k1.grab)}/E</b> Grab/Serve · <b>${prettyKey(k1.action)}/Click</b> Chop/Wash/<b>THROW</b>/Spray · <b>${prettyKey(k1.dash)}</b> Dash${padTip}`;
  }
}

function renderKeybindsModal() {
  const buildList = (group, labels, containerId) => {
    const el = document.getElementById(containerId);
    el.innerHTML = labels.map(([act, label]) => {
      const isList = listeningBind && listeningBind.group === group && listeningBind.action === act;
      const valText = group === 'pad' ? prettyPadButton(keybinds.pad[act]) : prettyKey(keybinds[group][act]);
      return `
        <div class="kb-row">
          <span>${label}</span>
          <button type="button" class="kb-key-btn${isList ? ' listening' : ''}" data-group="${group}" data-act="${act}">
            ${isList ? (group === 'pad' ? 'Press btn...' : 'Press key...') : valText}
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
  buildList('pad', KB_LABELS_PAD, 'kb-list-pad');
  refreshPadStatusPill();
}

function refreshPadStatusPill() {
  const pill = document.getElementById('pad-status-pill');
  if (!pill) return;
  const pads = (navigator.getGamepads ? Array.from(navigator.getGamepads()) : []).filter(Boolean);
  activePadCount = pads.length;
  if (pads.length > 0) {
    pill.textContent = `🟢 ${pads.length} Connected`;
    pill.classList.add('connected');
  } else {
    pill.textContent = '⚪ Press pad btn';
    pill.classList.remove('connected');
  }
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

function setKitchenId(kid, scrollIntoCenter = false) {
  state.kitchenId = kid;
  let activeEl = null;
  kitchenGridEl.querySelectorAll('.kitchen-tile').forEach((btn) => {
    const isAct = btn.dataset.kid === kid;
    btn.classList.toggle('active', isAct);
    const prev = btn.querySelector('.kt-preview');
    if (prev) {
      const tag = prev.querySelector('.kt-selected-tag');
      if (isAct && !tag) {
        const s = document.createElement('span');
        s.className = 'kt-selected-tag';
        s.textContent = 'SELECTED';
        prev.appendChild(s);
      } else if (!isAct && tag) {
        tag.remove();
      }
    }
    if (isAct) activeEl = btn;
  });
  updateSelectedSummary();
  if (scrollIntoCenter && activeEl) {
    activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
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
  clearWorldOverlay();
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
    clearWorldOverlay();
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
      case 'bounce':
        sfx.bounce(ev.strength || 0.5);
        scene3d.triggerBounceFX(ev.x, ev.y, ev.z, ev.strength || 0.5);
        break;
      case 'hint':
        sfx.hint();
        spawnPopup(ev.x, ev.z, ev.text || '!', true);
        break;
      case 'dash':      sfx.dash(); break;
      case 'plop':      sfx.plop(); break;
      case 'pour':      sfx.pour(); break;
      case 'plate_add': sfx.pickup(); break;
      case 'sizzle':    sfx.sizzle(); break;
      case 'chop_done': sfx.chopDone(); break;
      case 'wash_done': sfx.washDone(); break;
      case 'cook_done':
        sfx.cookDone();
        spawnPopup(ev.x, ev.z, '✅ DONE!', false);
        break;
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
    clearWorldOverlay();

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

let lastOrderIdsKey = '';
let lastScoreStr = '';
let lastClockStr = '';

function renderShiftHUD(snap) {
  // 1. Top-Left Illustrated Paper Order Tickets (DIFFED: only rebuilds SVGs when order list changes!)
  const idsKey = (snap.orders || []).map((o) => `${o.id}:${o.recipe_id}`).join('|');
  if (idsKey !== lastOrderIdsKey) {
    lastOrderIdsKey = idsKey;
    orderRail.innerHTML = (snap.orders || []).map((o, idx) => {
      const pct = Math.max(0, Math.min(1, o.pct));
      const col = pct > 0.55 ? '#22c55e' : (pct > 0.25 ? '#eab308' : '#ef4444');
      const urgent = pct <= 0.22 ? ' urgent' : '';
      const first = idx === 0 ? ' first-order' : '';
      const mMeta = METHOD_META[o.method] || METHOD_META.pot;
      const ingsHtml = o.icons.map((ic) => `<span class="ing-pill">${ingredientSVG(ic, 18)}</span>`).join('');
      return `
        <div class="order-ticket${first}${urgent}" data-oid="${o.id}">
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
  } else {
    // Fast in-place timer bar update — ZERO SVG reparsing!
    const cards = orderRail.children;
    for (let i = 0; i < (snap.orders || []).length; i++) {
      const o = snap.orders[i];
      const card = cards[i];
      if (!card) continue;
      const pct = Math.max(0, Math.min(1, o.pct));
      const col = pct > 0.55 ? '#22c55e' : (pct > 0.25 ? '#eab308' : '#ef4444');
      card.classList.toggle('urgent', pct <= 0.22);
      const bar = card.firstElementChild?.firstElementChild;
      if (bar) {
        bar.style.width = `${Math.round(pct * 100)}%`;
        bar.style.background = col;
      }
    }
  }

  // 2. Bottom-Left Coin Score, Star Bar & Fiery Tip Multiplier
  const scoreStr = String(snap.score);
  if (scoreStr !== lastScoreStr) {
    lastScoreStr = scoreStr;
    hudScoreVal.textContent = scoreStr;
    const [t1, t2, t3] = snap.thresholds || [180, 320, 480];
    hudStarFill.style.width = `${Math.min(100, (snap.score / Math.max(1, t3)) * 100)}%`;
    document.getElementById('star-pip-1').classList.toggle('earned', snap.score >= t1);
    document.getElementById('star-pip-2').classList.toggle('earned', snap.score >= t2);
    document.getElementById('star-pip-3').classList.toggle('earned', snap.score >= t3);
  }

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
  const clockStr = `${mm}:${ss}`;
  if (clockStr !== lastClockStr) {
    lastClockStr = clockStr;
    hudClockVal.textContent = clockStr;
  }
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

// =========================================================================
// Persistent Keyed World-Overlay Pool (ZERO innerHTML thrashing at 60 FPS!)
// =========================================================================
const overlayPool = new Map(); // key -> { el, sig, x, y }

function clearWorldOverlay() {
  for (const entry of overlayPool.values()) entry.el.remove();
  overlayPool.clear();
  worldOverlay.innerHTML = '';
  lastOrderIdsKey = '';
  lastScoreStr = '';
  lastClockStr = '';
  lastInputSig = '';
}

function upsertOverlayEl(seenKeys, key, className, x, y, sig, buildHtml, borderColor = null) {
  seenKeys.add(key);
  let entry = overlayPool.get(key);
  if (!entry) {
    const el = document.createElement('div');
    worldOverlay.appendChild(el);
    entry = { el, sig: '', cls: '', x: -9999, y: -9999, border: '' };
    overlayPool.set(key, entry);
  }
  if (entry.cls !== className) {
    entry.cls = className;
    entry.el.className = className;
  }
  if (borderColor && entry.border !== borderColor) {
    entry.border = borderColor;
    entry.el.style.borderColor = borderColor;
  }
  const rx = Math.round(x * 2) * 0.5;
  const ry = Math.round(y * 2) * 0.5;
  if (entry.x !== rx) { entry.x = rx; entry.el.style.left = `${rx}px`; }
  if (entry.y !== ry) { entry.y = ry; entry.el.style.top = `${ry}px`; }
  if (entry.sig !== sig) {
    entry.sig = sig;
    entry.el.innerHTML = buildHtml();
  }
}

function upsertCookwareOverlay(seenKeys, baseKey, it, pt, onStove, onFire = false) {
  if (!it || (it.kind !== 'pot' && it.kind !== 'pan') || !pt.visible) return false;
  let burningFlag = false;

  if (onFire) {
    upsertOverlayEl(seenKeys, `${baseKey}:b`, 'w-bubble fire-warn', pt.x, pt.y, 'fire', () => '🔥 FIRE! EXTINGUISH');
    return true;
  }
  if (it.burnt) {
    upsertOverlayEl(seenKeys, `${baseKey}:b`, 'w-bubble burnt-locked', pt.x, pt.y, 'burnt', () => '🚫 BURNT · TRASH!');
    return false;
  }
  if (!it.contents || it.contents.length === 0) {
    const sig = `open:${it.kind}`;
    upsertOverlayEl(seenKeys, `${baseKey}:b`, 'w-bubble open', pt.x, pt.y, sig, () => (it.kind === 'pot' ? '🍲 OPEN ○○○' : '🍳 OPEN ○'));
    return false;
  }

  const isSolo = it.contents[0] === 'rice' || it.contents[0] === 'pasta';
  const isReady = Boolean(it.cooked_soup || it.cooked_item);
  const extras = it.extra_items || [];
  const allDisplay = isReady
    ? [it.cooked_soup || it.cooked_item, ...extras]
    : it.contents;
  const contentsKey = allDisplay.join(',');
  const doneLabel = (it.cooked_soup && it.cooked_soup.endsWith('_soup_cooked')) || extras.length > 0
    ? 'DONE · SERVE!'
    : 'DONE!';

  // Only show BURN warning after 50% of the generous 16s grace window (~8 full seconds of pure green DONE!)
  if (it.burn > 0.50) {
    burningFlag = true;
    const bSig = `burn:${contentsKey}`;
    upsertOverlayEl(seenKeys, `${baseKey}:b`, 'w-bubble burn-warn', pt.x, pt.y, bSig, () => {
      const icons = allDisplay.map((x) => ingredientSVG(x, 18)).join('');
      return `⚠️ ${icons} <span class="w-tag-mini" style="background:#dc2626;color:#fff;">${doneLabel}</span>`;
    });
    const pct = Math.round(it.burn * 100);
    upsertOverlayEl(seenKeys, `${baseKey}:p`, 'w-progress warn', pt.x, pt.y - 28, `bp:${pct}`, () => `<div class="w-progress-fill" style="width:${pct}%"></div>`);
    return true;
  }

  const stateCls = isReady ? 'w-bubble ready' : (!onStove ? 'w-bubble no-heat' : 'w-bubble');
  const bSig = `${stateCls}:${contentsKey}:${isReady ? 1 : 0}`;
  upsertOverlayEl(seenKeys, `${baseKey}:b`, stateCls, pt.x, pt.y, bSig, () => {
    const icons = allDisplay.map((x) => ingredientSVG(x, 18)).join('');
    if (isReady) return `✅ ${icons} <span class="w-tag-mini ok">${doneLabel}</span>`;
    if (!onStove) return `${icons} <span class="w-tag-mini cold">STOVE!</span>`;
    return `${icons} <span class="w-tag-mini">COOKING</span>`;
  });

  if (it.cook > 0 && !isReady) {
    const pct = Math.min(99, Math.round(it.cook * 100));
    upsertOverlayEl(seenKeys, `${baseKey}:p`, 'w-progress', pt.x, pt.y - 28, `cp:${pct}`, () => `<div class="w-progress-fill" style="width:${pct}%"></div>`);
  }
  return burningFlag;
}

function renderWorldOverlay(snap, nowSec) {
  const seenKeys = new Set();
  let anyBurning = false;
  let anyChopping = false;

  for (const t of snap.tiles || []) {
    const cx = t.c + 0.5;
    const cz = t.r + 0.5;
    const tk = `t:${t.c},${t.r}`;

    if (t.fire > 0 && (!t.item || (t.item.kind !== 'pot' && t.item.kind !== 'pan'))) {
      const pt = scene3d.projectToScreen(cx, 1.65, cz);
      if (pt.visible) {
        upsertOverlayEl(seenKeys, `${tk}:fire`, 'w-bubble fire-warn', pt.x, pt.y, 'fire', () => '🔥 FIRE!');
      }
    }

    if (t.type === 'chop' && t.item && t.item.chop > 0 && t.item.chop < 1) {
      const pt = scene3d.projectToScreen(cx, 1.55, cz);
      if (pt.visible) {
        const pct = Math.round(t.item.chop * 100);
        upsertOverlayEl(seenKeys, `${tk}:chop`, 'w-progress', pt.x, pt.y, `ch:${pct}`, () => `<div class="w-progress-fill" style="width:${pct}%"></div>`);
      }
    }

    if (t.type === 'sink' && t.wash > 0 && t.wash < 1) {
      const pt = scene3d.projectToScreen(cx, 1.55, cz);
      if (pt.visible) {
        const pct = Math.round(t.wash * 100);
        upsertOverlayEl(seenKeys, `${tk}:wash`, 'w-progress', pt.x, pt.y, `ws:${pct}`, () => `<div class="w-progress-fill" style="width:${pct}%;background:#38bdf8"></div>`);
      }
    }

    if (t.item && (t.item.kind === 'pot' || t.item.kind === 'pan')) {
      const pt = scene3d.projectToScreen(cx, 1.65, cz);
      if (upsertCookwareOverlay(seenKeys, `${tk}:cw`, t.item, pt, t.type === 'stove', t.fire > 0)) {
        anyBurning = true;
      }
    }

    if (t.item && t.item.kind === 'plate' && !t.item.dirty && t.item.items.length > 0) {
      const pt = scene3d.projectToScreen(cx, 1.5, cz);
      if (pt.visible) {
        const pSig = t.item.items.join(',');
        upsertOverlayEl(seenKeys, `${tk}:pl`, 'w-bubble ready', pt.x, pt.y, pSig, () => t.item.items.map((x) => ingredientSVG(x, 18)).join(''));
      }
    }
  }

  for (const fi of snap.floor_items || []) {
    if (fi.item && (fi.item.kind === 'pot' || fi.item.kind === 'pan')) {
      const pt = scene3d.projectToScreen(fi.x, 0.95, fi.z);
      upsertCookwareOverlay(seenKeys, `fl:${fi.id}`, fi.item, pt, false, false);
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
      const label = isActiveMine ? `▼ ${ch.name}` : ch.name;
      upsertOverlayEl(seenKeys, `ch:${ch.idx}`, 'w-chef-tag', pt.x, pt.y, label, () => label, ch.color);
    }
    if (ch.holding && (ch.holding.kind === 'pot' || ch.holding.kind === 'pan')) {
      const ptPot = scene3d.projectToScreen(x, 2.25, z);
      upsertCookwareOverlay(seenKeys, `chh:${ch.idx}`, ch.holding, ptPot, false, false);
    }
  }

  // Prune any overlay element no longer active
  for (const [k, entry] of overlayPool.entries()) {
    if (!seenKeys.has(k)) {
      entry.el.remove();
      overlayPool.delete(k);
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
}

// =========================================================================
// Customizable Keyboard, Mouse & Gamepad (Controller) Input Routing!
// =========================================================================
const downCodes = {};
let mouseActionHeld = false;
const padMoveState = [
  { dx: 0, dz: 0, actHeld: false },
  { dx: 0, dz: 0, actHeld: false },
];

function isDown(code) { return !!downCodes[code]; }

function readPadAxes(gp) {
  let dx = gp.axes[0] || 0;
  let dz = gp.axes[1] || 0;
  if (Math.hypot(dx, dz) < 0.22) { dx = 0; dz = 0; }
  // Also support D-Pad (buttons 12-15 on W3C Standard Gamepad)
  if (gp.buttons[14]?.pressed) dx = -1;
  if (gp.buttons[15]?.pressed) dx = 1;
  if (gp.buttons[12]?.pressed) dz = -1;
  if (gp.buttons[13]?.pressed) dz = 1;
  return { dx, dz };
}

function pollGamepads() {
  if (!navigator.getGamepads) return;
  const raw = Array.from(navigator.getGamepads()).filter(Boolean);
  if (raw.length !== activePadCount) {
    activePadCount = raw.length;
    refreshPadStatusPill();
    refreshControlHints();
  }

  padMoveState[0].dx = 0; padMoveState[0].dz = 0; padMoveState[0].actHeld = false;
  padMoveState[1].dx = 0; padMoveState[1].dz = 0; padMoveState[1].actHeld = false;

  raw.forEach((gp, slotIdx) => {
    const prev = prevPadButtons.get(gp.index) || [];
    const cur = gp.buttons.map((b) => Boolean(b && b.pressed));
    const justPressed = (btnIdx) => Boolean(cur[btnIdx] && !prev[btnIdx]);

    // 1. If waiting to rebind a controller button in the Controls modal -> capture first rising edge!
    if (listeningBind && listeningBind.group === 'pad') {
      for (let bIdx = 0; bIdx < cur.length; bIdx++) {
        if (justPressed(bIdx)) {
          keybinds.pad[listeningBind.action] = bIdx;
          saveKeybinds(keybinds);
          listeningBind = null;
          renderKeybindsModal();
          refreshControlHints();
          break;
        }
      }
      prevPadButtons.set(gp.index, cur);
      return;
    }

    // 2. Gameplay input routing (Gamepad 0 -> Chef 1 / Active Chef; Gamepad 1 -> Local 2P Chef 2!)
    if (state.snap && state.snap.phase === 'playing' && keybindsModal.classList.contains('hidden')) {
      const targetSlot = state.snap.control_mode === 'local2p' ? Math.min(1, slotIdx) : 0;
      if (slotIdx === 0 || (slotIdx === 1 && state.snap.control_mode === 'local2p')) {
        const axes = readPadAxes(gp);
        padMoveState[targetSlot].dx = axes.dx;
        padMoveState[targetSlot].dz = axes.dz;
        padMoveState[targetSlot].actHeld = Boolean(cur[keybinds.pad.action]);

        const basePayload = state.snap.control_mode === 'local2p' ? { action: 'input', chef_idx: targetSlot } : { action: 'input' };
        if (justPressed(keybinds.pad.grab)) {
          sendWS({ ...basePayload, grab: true });
        }
        if (justPressed(keybinds.pad.action)) {
          sendWS({ ...basePayload, throw: true, action_held: true });
        }
        if (justPressed(keybinds.pad.dash)) {
          sendWS({ ...basePayload, dash: true });
        }
        if (justPressed(keybinds.pad.swap) && state.snap.control_mode !== 'local2p') {
          sendWS({ action: 'input', swap: true });
        }
      }
    }

    prevPadButtons.set(gp.index, cur);
  });
}

window.addEventListener('gamepadconnected', () => { pollGamepads(); refreshPadStatusPill(); refreshControlHints(); });
window.addEventListener('gamepaddisconnected', () => { pollGamepads(); refreshPadStatusPill(); refreshControlHints(); });

let lastInputSig = '';

function getLocalMoveVectors() {
  const k1 = keybinds.p1;
  const k2 = keybinds.p2;
  if (state.snap && state.snap.control_mode === 'local2p') {
    const kdx1 = (isDown(k1.right) ? 1 : 0) - (isDown(k1.left) ? 1 : 0);
    const kdz1 = (isDown(k1.down) ? 1 : 0) - (isDown(k1.up) ? 1 : 0);
    const dx1 = Math.abs(padMoveState[0].dx) > 0.1 ? padMoveState[0].dx : kdx1;
    const dz1 = Math.abs(padMoveState[0].dz) > 0.1 ? padMoveState[0].dz : kdz1;
    const act1 = !!(isDown(k1.action) || mouseActionHeld || padMoveState[0].actHeld);

    const kdx2 = (isDown(k2.right) ? 1 : 0) - (isDown(k2.left) ? 1 : 0);
    const kdz2 = (isDown(k2.down) ? 1 : 0) - (isDown(k2.up) ? 1 : 0);
    const dx2 = Math.abs(padMoveState[1].dx) > 0.1 ? padMoveState[1].dx : kdx2;
    const dz2 = Math.abs(padMoveState[1].dz) > 0.1 ? padMoveState[1].dz : kdz2;
    const act2 = !!(isDown(k2.action) || isDown('ControlRight') || padMoveState[1].actHeld);
    return { mode: 'local2p', dx1, dz1, act1, dx2, dz2, act2 };
  }
  const kdx = ((isDown(k1.right) || isDown('ArrowRight')) ? 1 : 0) - ((isDown(k1.left) || isDown('ArrowLeft')) ? 1 : 0);
  const kdz = ((isDown(k1.down) || isDown('ArrowDown')) ? 1 : 0) - ((isDown(k1.up) || isDown('ArrowUp')) ? 1 : 0);
  const dx = Math.abs(padMoveState[0].dx) > 0.1 ? padMoveState[0].dx : kdx;
  const dz = Math.abs(padMoveState[0].dz) > 0.1 ? padMoveState[0].dz : kdz;
  const act = !!(isDown(k1.action) || isDown('ControlLeft') || mouseActionHeld || padMoveState[0].actHeld);
  return { mode: 'single', dx, dz, act };
}

function updateClientPrediction() {
  scene3d.clearLocalInputs();
  if (!state.snap || state.snap.phase !== 'playing' || !keybindsModal.classList.contains('hidden')) return;
  const v = getLocalMoveVectors();
  if (v.mode === 'local2p') {
    scene3d.setLocalInput(0, v.dx1, v.dz1);
    scene3d.setLocalInput(1, v.dx2, v.dz2);
  } else {
    const myIdx = state.snap.players.length === 1
      ? state.snap.you_active_chef
      : (state.snap.chefs.find((c) => c.owner_seat === state.snap.you_seat)?.idx ?? state.snap.you_seat);
    scene3d.setLocalInput(myIdx, v.dx, v.dz);
  }
}

function sendMovementTick(force = false) {
  if (!state.snap || state.snap.phase !== 'playing' || !keybindsModal.classList.contains('hidden')) return;
  const v = getLocalMoveVectors();
  updateClientPrediction();

  if (v.mode === 'local2p') {
    const sig = `2:${v.dx1.toFixed(2)},${v.dz1.toFixed(2)},${v.act1 ? 1 : 0}|${v.dx2.toFixed(2)},${v.dz2.toFixed(2)},${v.act2 ? 1 : 0}`;
    if (!force && sig === lastInputSig) return;
    lastInputSig = sig;
    sendWS({ action: 'input', chef_idx: 0, dx: v.dx1, dz: v.dz1, action_held: v.act1 });
    sendWS({ action: 'input', chef_idx: 1, dx: v.dx2, dz: v.dz2, action_held: v.act2 });
  } else {
    const sig = `1:${v.dx.toFixed(2)},${v.dz.toFixed(2)},${v.act ? 1 : 0}`;
    if (!force && sig === lastInputSig) return;
    lastInputSig = sig;
    sendWS({ action: 'input', dx: v.dx, dz: v.dz, action_held: v.act });
  }
}

function sendAtomicAction(extra, chefIdx = null) {
  const v = getLocalMoveVectors();
  updateClientPrediction();
  if (v.mode === 'local2p') {
    const slot = chefIdx ?? 0;
    const dx = slot === 0 ? v.dx1 : v.dx2;
    const dz = slot === 0 ? v.dz1 : v.dz2;
    const act = slot === 0 ? v.act1 : v.act2;
    sendWS({ action: 'input', chef_idx: slot, dx, dz, action_held: act, ...extra });
  } else {
    sendWS({ action: 'input', dx: v.dx, dz: v.dz, action_held: v.act, ...extra });
  }
}

window.addEventListener('keydown', (e) => {
  // Handle keyboard keybind rebinding capture first!
  if (listeningBind && listeningBind.group !== 'pad') {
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
  if (listeningBind && listeningBind.group === 'pad' && e.code === 'Escape') {
    e.preventDefault();
    listeningBind = null;
    renderKeybindsModal();
    return;
  }

  if (e.code === 'Escape' && !keybindsModal.classList.contains('hidden')) {
    closeKeybindsModal();
    return;
  }

  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  const code = e.code;

  // Console-style Left/Right map browsing while in the lobby!
  if (!lobbyOverlay.classList.contains('hidden') && keybindsModal.classList.contains('hidden')) {
    if (code === 'ArrowLeft') { e.preventDefault(); stepSelectedKitchen(-1); return; }
    if (code === 'ArrowRight') { e.preventDefault(); stepSelectedKitchen(1); return; }
  }

  const wasDown = !!downCodes[code];
  downCodes[code] = true;

  if (!state.snap || state.snap.phase !== 'playing' || !keybindsModal.classList.contains('hidden')) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) e.preventDefault();
  if (wasDown) return;

  const k1 = keybinds.p1;
  const k2 = keybinds.p2;

  if (state.snap.control_mode === 'local2p') {
    if (code === k1.grab || code === 'KeyE') { sendAtomicAction({ grab: true }, 0); return; }
    if (code === k1.action) { sendAtomicAction({ throw: true, action_held: true }, 0); return; }
    if (code === k1.dash) { sendAtomicAction({ dash: true }, 0); return; }

    if (code === k2.grab || code === 'Slash') { sendAtomicAction({ grab: true }, 1); return; }
    if (code === k2.action || code === 'ControlRight') { sendAtomicAction({ throw: true, action_held: true }, 1); return; }
    if (code === k2.dash) { sendAtomicAction({ dash: true }, 1); return; }
  } else {
    if (code === k1.grab || code === 'KeyE') { sendAtomicAction({ grab: true }); return; }
    if (code === k1.action || code === 'ControlLeft') { sendAtomicAction({ throw: true, action_held: true }); return; }
    if (code === k1.dash || code === 'ShiftRight') { sendAtomicAction({ dash: true }); return; }
    if (code === k1.swap) { sendWS({ action: 'input', swap: true }); return; }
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
  sendMovementTick(true);
});

canvas.addEventListener('pointerdown', (e) => {
  if (!state.snap || state.snap.phase !== 'playing' || !keybindsModal.classList.contains('hidden')) return;
  if (e.button === 0) {
    mouseActionHeld = true;
    sendAtomicAction({ throw: true, action_held: true });
  } else if (e.button === 2) {
    sendAtomicAction({ grab: true });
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
    pad: { ...DEFAULT_KEYBINDS.pad },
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

const refreshGfxButtons = () => {
  const q = scene3d.quality;
  const lobbyLabel = q === 'ultra' ? '✨ Ultra GFX' : q === 'fast' ? '⚡ Fast GFX' : '⚖️ Balanced GFX';
  const hudLabel = q === 'ultra' ? '✨ Ultra' : q === 'fast' ? '⚡ Fast' : '⚖️ Bal';
  document.getElementById('btn-gfx-quality').textContent = lobbyLabel;
  document.getElementById('btn-hud-gfx').textContent = hudLabel;
};
const toggleGfx = () => {
  const order = ['fast', 'balanced', 'ultra'];
  const next = order[(order.indexOf(scene3d.quality) + 1) % order.length];
  scene3d.setQuality(next);
  refreshGfxButtons();
};
document.getElementById('btn-gfx-quality').addEventListener('click', toggleGfx);
document.getElementById('btn-hud-gfx').addEventListener('click', toggleGfx);
refreshGfxButtons();

// Initial lobby render
renderWorldTabs();
renderKitchenGrid();
refreshControlHints();

// =========================================================================
// 60 FPS Render & Input Stream Loop (Throttled 30Hz DOM World Overlays!)
// =========================================================================
let lastT = performance.now();
let inputAccum = 0;
let overlayAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  const nowSec = now * 0.001;

  if (activePadCount > 0 || (listeningBind && listeningBind.group === 'pad')) {
    pollGamepads();
  }

  if (state.snap && state.snap.phase === 'playing') {
    updateClientPrediction();
    inputAccum += dt;
    if (inputAccum >= 0.033) {
      inputAccum = 0;
      sendMovementTick();
    }
    scene3d.updateFromState(state.snap, dt, nowSec);
    overlayAccum += dt;
    if (overlayAccum >= 0.033) {
      overlayAccum = 0;
      renderWorldOverlay(state.snap, nowSec);
    }
    scene3d.render();
  }
}
requestAnimationFrame(animate);
