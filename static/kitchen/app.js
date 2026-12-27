import { KitchenScene3D } from './scene3d.js';
import { sfx } from './sfx.js';

const ICON_MAP = {
  onion: '🧅',
  onion_chopped: '🧅',
  onion_soup_cooked: '🍲',
  tomato: '🍅',
  tomato_chopped: '🍅',
  tomato_soup_cooked: '🍅🍲',
  mushroom: '🍄',
  mushroom_chopped: '🍄',
  mushroom_soup_cooked: '🍄🍲',
  lettuce: '🥬',
  lettuce_chopped: '🥬',
  bun: '🍞',
  meat: '🥩',
  meat_chopped: '🥩',
  meat_cooked: '🍔',
};

const DISH_ICON = {
  onion_soup: '🍲',
  tomato_soup: '🍅',
  mushroom_soup: '🍄',
  salad: '🥗',
  plain_burger: '🍔',
  deluxe_burger: '🍔',
};

const STAR_LABELS = {
  bistro:      { 2: '2P Stars: ⭐180 • ⭐⭐320 • ⭐⭐⭐480', 3: '3P Stars: ⭐240 • ⭐⭐420 • ⭐⭐⭐620' },
  split_throw: { 2: '2P Stars: ⭐180 • ⭐⭐320 • ⭐⭐⭐480', 3: '3P Stars: ⭐240 • ⭐⭐430 • ⭐⭐⭐640' },
  grand_rush:  { 2: '2P Stars: ⭐220 • ⭐⭐380 • ⭐⭐⭐560', 3: '3P Stars: ⭐300 • ⭐⭐500 • ⭐⭐⭐740' },
};

// DOM Elements
const canvas = document.getElementById('kitchen-canvas');
const worldOverlay = document.getElementById('world-overlay');
const lobbyOverlay = document.getElementById('lobby-overlay');
const shiftHud = document.getElementById('shift-hud');
const resultsOverlay = document.getElementById('results-overlay');

const onlineStrip = document.getElementById('online-strip');
const onlineJoinControls = document.getElementById('online-join-controls');
const onlineRoomStatus = document.getElementById('online-room-status');
const kitchenCodeVal = document.getElementById('kitchen-code-val');
const chefSeats = document.getElementById('chef-seats');
const kitchenError = document.getElementById('kitchen-error');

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
  playerMode: 2,          // 2 or 3!
  controlMode: 'online',  // 'online' | 'local2p' | 'solo'
  kitchenId: 'bistro',
  ws: null,
  pingTimer: null,
  snap: null,
  seenEvents: new Set(),
  lastSecondWarn: -1,
  lastChopTick: 0,
  lastBurnBeep: 0,
  popups: [],             // { id, x, z, text, bad, born }
};

const savedName = localStorage.getItem('pk_name');
if (savedName) inpChefName.value = savedName;

// =========================================================================
// Lobby UI Helpers
// =========================================================================
function showError(msg) {
  if (!msg) { kitchenError.classList.add('hidden'); return; }
  kitchenError.textContent = msg;
  kitchenError.classList.remove('hidden');
}

function refreshStarLabels() {
  for (const kid of ['bistro', 'split_throw', 'grand_rush']) {
    const el = document.getElementById(`stars-${kid}`);
    if (el) el.textContent = STAR_LABELS[kid][state.playerMode];
  }
}

function sendWS(payload) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(payload));
  }
}

function setPlayerMode(pm) {
  state.playerMode = pm;
  document.querySelectorAll('.pc-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.pm) === pm));
  refreshStarLabels();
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
  document.querySelectorAll('.kitchen-tile').forEach((b) => b.classList.toggle('active', b.dataset.kid === kid));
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
    if (msg.type === 'kitchen_state') {
      handleKitchenState(msg);
    }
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
// State Sync, Overcooked! 2 HUD Rendering & SFX Events
// =========================================================================
function handleKitchenState(snap) {
  const prevPhase = state.snap ? state.snap.phase : null;
  state.snap = snap;

  // Sync lobby selectors cleanly with room state
  if (snap.phase === 'lobby') {
    state.playerMode = snap.player_mode;
    state.kitchenId = snap.kitchen_id;
    document.querySelectorAll('.pc-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.pm) === snap.player_mode));
    document.querySelectorAll('.kitchen-tile').forEach((b) => b.classList.toggle('active', b.dataset.kid === snap.kitchen_id));
    refreshStarLabels();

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

  // Handle transient SFX & floating coin popups!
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
      hudModeBadge.textContent = `${snap.player_mode}P · ${snap.kitchen_name.toUpperCase()}`;
      if (snap.control_mode === 'local2p') {
        hudControlsStrip.innerHTML = '<b>P1 Blue:</b> WASD · E Grab · F Chop/Throw · LShift Dash &nbsp;|&nbsp; <b>P2 Red:</b> Arrows · Enter Grab · . Chop/Throw · RShift Dash';
      } else if (snap.players.length < snap.chefs.length) {
        hudControlsStrip.innerHTML = '<b>WASD/Arrows</b> Move · <b>Space/E</b> Grab/Place · <b>F/Click</b> Chop/Wash/<b>THROW</b>/Spray · <b>Shift</b> Dash · <b>Tab</b> Swap Chef';
      } else {
        hudControlsStrip.innerHTML = '<b>WASD/Arrows</b> Move · <b>Space/E</b> Grab/Place/Serve · <b>F/Click</b> Chop/Wash/<b>THROW</b>/Spray · <b>Shift</b> Dash';
      }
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
  // 1. Top-Left Order Tickets (Left -> Right with Green -> Yellow -> Red bars!)
  orderRail.innerHTML = snap.orders.map((o, idx) => {
    const pct = Math.max(0, Math.min(1, o.pct));
    const col = pct > 0.55 ? '#22c55e' : (pct > 0.25 ? '#eab308' : '#ef4444');
    const urgent = pct <= 0.22 ? ' urgent' : '';
    const first = idx === 0 ? ' first-order' : '';
    const methodTag = o.method === 'pot' ? 'POT' : (o.method === 'pan' ? 'PAN' : 'CHOP');
    const ingsHtml = o.icons.map((ic) => ICON_MAP[ic] || '🍽️').join('');
    return `
      <div class="order-ticket${first}${urgent}">
        <div class="ticket-timer-track"><div class="ticket-timer-bar" style="width:${Math.round(pct * 100)}%;background:${col}"></div></div>
        <div class="ticket-top">
          <div class="ticket-dish-icon">${DISH_ICON[o.recipe_id] || '🍽️'}</div>
          <div class="ticket-dish-name">${o.name}</div>
        </div>
        <div class="ticket-ings">${ingsHtml}<span class="ticket-method">${methodTag}</span></div>
      </div>
    `;
  }).join('');

  // 2. Bottom-Left Coin Score, Star Bar & Fiery Tip Multiplier!
  hudScoreVal.textContent = String(snap.score);
  const [t1, t2, t3] = snap.thresholds || [180, 320, 480];
  const fillPct = Math.min(100, (snap.score / Math.max(1, t3)) * 100);
  hudStarFill.style.width = `${fillPct}%`;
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

// =========================================================================
// World-Space Floating Overcooked! 2 Progress Bars & Ingredient Icons
// =========================================================================
let overlayTick = 0;
function renderWorldOverlay(snap, nowSec) {
  // Keep floating popups intact; refresh bars/icons cleanly at ~20 Hz
  overlayTick++;
  if (overlayTick % 2 !== 0) return;

  const existingPopups = Array.from(worldOverlay.querySelectorAll('.w-popup'));
  const frag = document.createDocumentFragment();

  let anyBurning = false;
  let anyChopping = false;

  for (const t of snap.tiles || []) {
    const cx = t.c + 0.5;
    const cz = t.r + 0.5;

    // Chopping Progress Bar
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

    // Dishwashing Sink Progress Bar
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

    // Pot / Pan Cooking + Burning Warning + Ingredient Icons!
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
          const b = document.createElement('div');
          b.className = `w-bubble${isReady ? ' ready' : ''}`;
          b.style.left = `${pt.x}px`; b.style.top = `${pt.y}px`;
          const maxSlots = it.kind === 'pot' ? 3 : 1;
          const icons = it.contents.map((x) => ICON_MAP[x] || '•').join('');
          const empties = '○'.repeat(Math.max(0, maxSlots - it.contents.length));
          b.textContent = isReady ? `✅ ${icons}` : `${icons}${empties}`;
          frag.appendChild(b);

          if (it.cook > 0 && it.cook < 1) {
            const bar = document.createElement('div');
            bar.className = 'w-progress';
            bar.style.left = `${pt.x}px`; bar.style.top = `${pt.y - 26}px`;
            bar.innerHTML = `<div class="w-progress-fill" style="width:${Math.round(it.cook * 100)}%"></div>`;
            frag.appendChild(bar);
          }
        }
      }
    }

    // Plate Ingredient Bubble (when food is on a plate!)
    if (t.item && t.item.kind === 'plate' && !t.item.dirty && t.item.items.length > 0) {
      const pt = scene3d.projectToScreen(cx, 1.5, cz);
      if (pt.visible) {
        const b = document.createElement('div');
        b.className = 'w-bubble ready';
        b.style.left = `${pt.x}px`; b.style.top = `${pt.y}px`;
        b.textContent = t.item.items.map((x) => ICON_MAP[x] || '🍽️').join('');
        frag.appendChild(b);
      }
    }
  }

  // Chef Nametags + Active Swap Highlight!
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
// Responsive Keyboard & Mouse Controls (1P Swap / Local 2P / Online 2P & 3P)
// =========================================================================
const keys = {};
let mouseActionHeld = false;

function computeAxis(up, down, left, right) {
  const dx = (keys[right] ? 1 : 0) - (keys[left] ? 1 : 0);
  const dz = (keys[down] ? 1 : 0) - (keys[up] ? 1 : 0);
  return { dx, dz };
}

function sendMovementTick() {
  if (!state.snap || state.snap.phase !== 'playing') return;
  if (state.snap.control_mode === 'local2p') {
    const p1 = computeAxis('w', 's', 'a', 'd');
    sendWS({ action: 'input', chef_idx: 0, dx: p1.dx, dz: p1.dz, action_held: !!(keys['f'] || mouseActionHeld) });
    const p2 = computeAxis('arrowup', 'arrowdown', 'arrowleft', 'arrowright');
    sendWS({ action: 'input', chef_idx: 1, dx: p2.dx, dz: p2.dz, action_held: !!(keys['.'] || keys['controlright']) });
  } else {
    const dx = ((keys['d'] || keys['arrowright']) ? 1 : 0) - ((keys['a'] || keys['arrowleft']) ? 1 : 0);
    const dz = ((keys['s'] || keys['arrowdown']) ? 1 : 0) - ((keys['w'] || keys['arrowup']) ? 1 : 0);
    const actHeld = !!(keys['f'] || keys['control'] || mouseActionHeld);
    sendWS({ action: 'input', dx, dz, action_held: actHeld });
  }
}

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  const k = e.key.toLowerCase();
  const code = e.code.toLowerCase();
  const wasDown = !!keys[k];
  keys[k] = true;
  keys[code] = true;

  if (!state.snap || state.snap.phase !== 'playing') return;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k)) e.preventDefault();
  if (wasDown) return;

  if (state.snap.control_mode === 'local2p') {
    // Chef 1 (Blue): E / Space = Grab, F = Throw/Chop/Wash/Spray, LShift = Dash
    if (k === 'e' || k === ' ') sendWS({ action: 'input', chef_idx: 0, grab: true });
    if (k === 'f') sendWS({ action: 'input', chef_idx: 0, throw: true, action_held: true });
    if (code === 'shiftleft') sendWS({ action: 'input', chef_idx: 0, dash: true });
    // Chef 2 (Red): Enter / / = Grab, . / RCtrl = Throw/Chop/Wash/Spray, RShift = Dash
    if (k === 'enter' || k === '/') sendWS({ action: 'input', chef_idx: 1, grab: true });
    if (k === '.' || code === 'controlright') sendWS({ action: 'input', chef_idx: 1, throw: true, action_held: true });
    if (code === 'shiftright') sendWS({ action: 'input', chef_idx: 1, dash: true });
  } else {
    if (k === ' ' || k === 'e') sendWS({ action: 'input', grab: true });
    if (k === 'f' || k === 'control') sendWS({ action: 'input', throw: true, action_held: true });
    if (k === 'shift') sendWS({ action: 'input', dash: true });
    if (k === 'tab') sendWS({ action: 'input', swap: true });
  }
  sendMovementTick();
});

window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
  keys[e.code.toLowerCase()] = false;
  sendMovementTick();
});

window.addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false;
  mouseActionHeld = false;
  sendMovementTick();
});

canvas.addEventListener('pointerdown', (e) => {
  if (!state.snap || state.snap.phase !== 'playing') return;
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
// Lobby & HUD Button Wiring
// =========================================================================
document.querySelectorAll('.pc-btn').forEach((b) => b.addEventListener('click', () => setPlayerMode(Number(b.dataset.pm))));
document.querySelectorAll('.style-btn').forEach((b) => b.addEventListener('click', () => setControlMode(b.dataset.cm)));
document.querySelectorAll('.kitchen-tile').forEach((b) => b.addEventListener('click', () => setKitchenId(b.dataset.kid)));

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
    // Instant auto-room + auto-start for Solo, Local 2P, or quick 1-click Online play!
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
