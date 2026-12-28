import { SoccerPoolGame } from './soccer_pool.js';
import { BladeBallGame } from './blade_ball.js';
import { AirHockeyGame, Connect4Game, PingPongGame, TennisGame } from './arcade_games.js';
import { sfx } from './sfx.js';

const GAME_META = {
  soccer_pool: { title: 'SOCCER POOL', ctor: SoccerPoolGame },
  blade_ball:  { title: 'BLADE BALL',  ctor: BladeBallGame },
  air_hockey:  { title: 'AIR HOCKEY',  ctor: AirHockeyGame },
  ping_pong:   { title: 'PING PONG',   ctor: PingPongGame },
  tennis:      { title: 'TENNIS',      ctor: TennisGame },
  connect4:    { title: 'CONNECT 4',   ctor: Connect4Game },
};

const DIFF_LABELS = {
  easy: { name: 'Easy Bot', bladeName: 'Easy Bot (4 CPS)' },
  medium: { name: 'Medium Bot', bladeName: 'Med Bot (7 CPS)' },
  hard: { name: 'Hard Bot', bladeName: 'Hard Bot (13 CPS)' },
  extreme: { name: 'Extreme Bot', bladeName: 'Extreme Bot' },
};

function getBotDisplayName(diff, gameId, extremeCps) {
  if (diff === 'extreme') {
    return gameId === 'blade_ball' ? `Extreme Bot (${extremeCps} CPS)` : 'Extreme Bot';
  }
  const dMeta = DIFF_LABELS[diff] || DIFF_LABELS.medium;
  return gameId === 'blade_ball' ? dMeta.bladeName : dMeta.name;
}

// DOM References
const lobbyView = document.getElementById('lobby-view');
const arenaView = document.getElementById('arena-view');
const onlinePanel = document.getElementById('online-panel');
const onlineJoinRow = document.getElementById('online-join-row');
const onlineRoomRow = document.getElementById('online-room-row');
const onlineErr = document.getElementById('online-error');
const modeHintText = document.getElementById('mode-hint-text');

const topbarSeries = document.getElementById('topbar-series');
const seriesP1Name = document.getElementById('series-p1-name');
const seriesP2Name = document.getElementById('series-p2-name');
const seriesScoreVal = document.getElementById('series-score-val');

const btnMute = document.getElementById('btn-mute');
const btnBackLobby = document.getElementById('btn-back-lobby');
const btnLeaveRoom = document.getElementById('btn-leave-room');
const lobbyDiffBar = document.getElementById('lobby-diff-bar');
const arenaDiffPills = document.getElementById('arena-diff-pills');
const lobbyCpsBox = document.getElementById('lobby-cps-box');
const lobbyCpsSlider = document.getElementById('lobby-cps-slider');
const lobbyCpsVal = document.getElementById('lobby-cps-val');
const lobbyExtTag = document.getElementById('lobby-ext-tag');
const arenaCpsBox = document.getElementById('arena-cps-box');
const arenaCpsSlider = document.getElementById('arena-cps-slider');
const arenaCpsVal = document.getElementById('arena-cps-val');
const btnCreateRoom = document.getElementById('btn-create-room');
const btnJoinRoom = document.getElementById('btn-join-room');
const btnCopyCode = document.getElementById('btn-copy-code');
const btnRematch = document.getElementById('btn-rematch');
const btnSwitchGame = document.getElementById('btn-switch-game');

const inpPlayerName = document.getElementById('inp-player-name');
const inpRoomCode = document.getElementById('inp-room-code');
const roomCodeDisplay = document.getElementById('room-code-display');
const seatPills = document.getElementById('seat-pills');
const roomStatusText = document.getElementById('room-status-text');

const hudP1Name = document.getElementById('hud-p1-name');
const hudP2Name = document.getElementById('hud-p2-name');
const hudP1Score = document.getElementById('hud-p1-score');
const hudP2Score = document.getElementById('hud-p2-score');
const hudGameTitle = document.getElementById('hud-game-title');
const hudStatusLine = document.getElementById('hud-status-line');
const arenaControlsBar = document.getElementById('arena-controls-bar');

const arenaBanner = document.getElementById('arena-banner');
const arenaBannerBig = document.getElementById('arena-banner-big');
const arenaBannerSub = document.getElementById('arena-banner-sub');

const gameoverOverlay = document.getElementById('gameover-overlay');
const goKicker = document.getElementById('go-kicker');
const goTitle = document.getElementById('go-title');
const goReason = document.getElementById('go-reason');

const canvas = document.getElementById('duel-canvas');
const g = canvas.getContext('2d');

// App State
const state = {
  playMode: 'ai', // 'ai' | 'local' | 'online'
  botDifficulty: 'medium', // 'easy' | 'medium' | 'hard' | 'extreme'
  extremeCps: Math.max(1, Math.min(100, Number(localStorage.getItem('duel_extreme_cps')) || 25)),
  selectedGame: 'soccer_pool',
  activeGame: null,
  series: [0, 0],
  p1Name: 'Player 1',
  p2Name: 'Medium Bot',

  // Online room state
  ws: null,
  pingTimer: null,
  roomState: null,
  mySeat: 0,
  lastRoundSeq: 0,
};

// Pre-fill saved Wreavo / Sanguosha username if logged in
const savedName = localStorage.getItem('pk_name');
if (savedName) {
  inpPlayerName.value = savedName;
  state.p1Name = savedName;
}

// =========================================================================
// Helper UI Updaters
// =========================================================================
let bannerTimeout = null;
function showBanner(big, sub, durationMs = 1100) {
  arenaBannerBig.textContent = big;
  arenaBannerSub.textContent = sub || '';
  arenaBanner.classList.remove('hidden');
  clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => arenaBanner.classList.add('hidden'), durationMs);
}

function showOnlineError(msg) {
  if (!msg) {
    onlineErr.classList.add('hidden');
    return;
  }
  onlineErr.textContent = msg;
  onlineErr.classList.remove('hidden');
}

function updateSeriesHUD() {
  if (state.playMode === 'online' && state.roomState) {
    const p1 = state.roomState.players.find((p) => p.seat === 0);
    const p2 = state.roomState.players.find((p) => p.seat === 1);
    seriesP1Name.textContent = p1 ? p1.name : 'P1';
    seriesP2Name.textContent = p2 ? p2.name : 'Waiting...';
    seriesScoreVal.textContent = `${p1 ? p1.wins : 0} — ${p2 ? p2.wins : 0}`;
    topbarSeries.classList.remove('hidden');
    return;
  }
  seriesP1Name.textContent = state.p1Name;
  seriesP2Name.textContent = state.p2Name;
  seriesScoreVal.textContent = `${state.series[0]} — ${state.series[1]}`;
  topbarSeries.classList.toggle('hidden', state.series[0] === 0 && state.series[1] === 0);
}

function setPlayMode(mode) {
  if (state.playMode === 'online' && mode !== 'online' && state.ws) {
    leaveOnlineRoom();
  }
  state.playMode = mode;
  document.querySelectorAll('.mode-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.playmode === mode);
  });
  onlinePanel.classList.toggle('hidden', mode !== 'online');
  lobbyDiffBar.classList.toggle('hidden', mode !== 'ai');
  lobbyCpsBox.classList.toggle('hidden', mode !== 'ai' || state.botDifficulty !== 'extreme');
  showOnlineError('');

  if (mode === 'ai') {
    state.p1Name = inpPlayerName.value.trim() || savedName || 'You';
    state.p2Name = getBotDisplayName(state.botDifficulty, state.selectedGame, state.extremeCps);
    modeHintText.textContent = `Pick any game to play immediately against ${state.p2Name}`;
  } else if (mode === 'local') {
    state.p1Name = 'Player 1 (Blue)';
    state.p2Name = 'Player 2 (Red)';
    modeHintText.textContent = 'Pick any game to play 2-Player side-by-side on this device';
  } else {
    modeHintText.textContent = state.roomState
      ? 'Click any game to launch it for both players in the room!'
      : 'Create a Room or enter a 4-letter Room Code above first';
  }
  updateSeriesHUD();
}

function syncCpsUI() {
  const v = state.extremeCps;
  if (lobbyCpsSlider) lobbyCpsSlider.value = String(v);
  if (arenaCpsSlider) arenaCpsSlider.value = String(v);
  if (lobbyCpsVal) lobbyCpsVal.textContent = `${v} CPS`;
  if (arenaCpsVal) arenaCpsVal.textContent = String(v);
  if (lobbyExtTag) lobbyExtTag.textContent = `(${v} CPS)`;
  const showLobby = state.playMode === 'ai' && state.botDifficulty === 'extreme';
  const showArena = Boolean(state.activeGame) && state.playMode === 'ai' && state.botDifficulty === 'extreme' && state.selectedGame === 'blade_ball';
  if (lobbyCpsBox) lobbyCpsBox.classList.toggle('hidden', !showLobby);
  if (arenaCpsBox) arenaCpsBox.classList.toggle('hidden', !showArena);
}

function setExtremeCps(cps) {
  const clamped = Math.max(1, Math.min(100, Math.round(Number(cps) || 25)));
  state.extremeCps = clamped;
  try { localStorage.setItem('duel_extreme_cps', String(clamped)); } catch {}
  syncCpsUI();
  if (state.playMode === 'ai' && state.botDifficulty === 'extreme') {
    state.p2Name = getBotDisplayName('extreme', state.selectedGame, clamped);
    hudP2Name.textContent = state.p2Name;
    modeHintText.textContent = `Pick any game to play immediately against Extreme Bot (${clamped} CPS)`;
    updateSeriesHUD();
    if (state.activeGame && typeof state.activeGame.setExtremeCps === 'function') {
      state.activeGame.setExtremeCps(clamped);
      arenaControlsBar.textContent = state.activeGame.getControlsHint();
    }
  }
}

function setBotDifficulty(diff, restartIfActive = false) {
  if (!DIFF_LABELS[diff]) return;
  state.botDifficulty = diff;
  document.querySelectorAll('.diff-btn, .diff-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.diff === diff);
  });
  syncCpsUI();
  if (state.playMode === 'ai') {
    state.p2Name = getBotDisplayName(diff, state.selectedGame, state.extremeCps);
    modeHintText.textContent = `Pick any game to play immediately against ${state.p2Name}`;
    updateSeriesHUD();
    if (restartIfActive && state.activeGame) {
      startGameInstance(state.selectedGame);
    }
  }
}

// =========================================================================
// Launch / Exit Match
// =========================================================================
function startGameInstance(gameId) {
  const meta = GAME_META[gameId] || GAME_META.soccer_pool;
  state.selectedGame = gameId;

  if (state.playMode === 'online' && state.roomState) {
    const p1 = state.roomState.players.find((p) => p.seat === 0);
    const p2 = state.roomState.players.find((p) => p.seat === 1);
    state.p1Name = p1 ? p1.name : 'Blue';
    state.p2Name = p2 ? p2.name : 'Red';
  } else if (state.playMode === 'ai') {
    state.p1Name = inpPlayerName.value.trim() || savedName || 'You';
    state.p2Name = getBotDisplayName(state.botDifficulty, gameId, state.extremeCps);
  }

  hudP1Name.textContent = state.p1Name;
  hudP2Name.textContent = state.p2Name;
  hudGameTitle.textContent = meta.title;
  gameoverOverlay.classList.add('hidden');
  arenaBanner.classList.add('hidden');

  const ctx = {
    playMode: state.playMode,
    botDifficulty: state.botDifficulty,
    extremeCps: state.extremeCps,
    mySeat: state.mySeat,
    p1Name: state.p1Name,
    p2Name: state.p2Name,
    sendEvent: (kind, data, echo = false) => {
      if (state.ws && state.ws.readyState === WebSocket.OPEN) {
        state.ws.send(JSON.stringify({ action: 'game_event', kind, data, echo }));
      }
    },
    onScore: (s0, s1) => {
      hudP1Score.textContent = String(s0);
      hudP2Score.textContent = String(s1);
    },
    onStatus: (txt) => {
      hudStatusLine.textContent = txt;
    },
    onBanner: (big, sub, ms) => showBanner(big, sub, ms),
    onGameOver: (winnerSeat, reason) => {
      if (state.playMode === 'online') {
        if (state.ws && state.ws.readyState === WebSocket.OPEN) {
          state.ws.send(JSON.stringify({ action: 'report_result', winner_seat: winnerSeat, reason }));
        }
        showGameOverUI(winnerSeat, reason);
      } else {
        if (winnerSeat === 0 || winnerSeat === 1) state.series[winnerSeat]++;
        updateSeriesHUD();
        showGameOverUI(winnerSeat, reason);
      }
    },
  };

  state.activeGame = new meta.ctor(ctx);
  canvas.width = state.activeGame.width;
  canvas.height = state.activeGame.height;
  canvas.style.aspectRatio = `${state.activeGame.width} / ${state.activeGame.height}`;
  arenaControlsBar.textContent = state.activeGame.getControlsHint();

  lobbyView.classList.add('hidden');
  arenaView.classList.remove('hidden');
  btnBackLobby.classList.remove('hidden');
  btnLeaveRoom.classList.toggle('hidden', state.playMode !== 'online');
  arenaDiffPills.classList.toggle('hidden', state.playMode !== 'ai');
  syncCpsUI();
  updateSeriesHUD();
}

function showGameOverUI(winnerSeat, reason) {
  if (winnerSeat === -1) {
    goKicker.textContent = 'DRAW';
    goTitle.textContent = "IT'S A TIE!";
    goTitle.style.color = '#fde047';
  } else {
    const winName = winnerSeat === 0 ? state.p1Name : state.p2Name;
    goKicker.textContent = 'MATCH COMPLETE';
    goTitle.textContent = `${winName.toUpperCase()} WINS!`;
    goTitle.style.color = winnerSeat === 0 ? '#38bdf8' : '#fb7185';
  }
  goReason.textContent = reason || '';
  gameoverOverlay.classList.remove('hidden');
}

function returnToLobbyUI() {
  state.activeGame = null;
  gameoverOverlay.classList.add('hidden');
  arenaBanner.classList.add('hidden');
  arenaView.classList.add('hidden');
  lobbyView.classList.remove('hidden');
  btnBackLobby.classList.add('hidden');
  arenaDiffPills.classList.add('hidden');
  if (arenaCpsBox) arenaCpsBox.classList.add('hidden');
  syncCpsUI();
  btnLeaveRoom.classList.toggle('hidden', !(state.playMode === 'online' && state.roomState));
  updateSeriesHUD();
}

// =========================================================================
// Online WebSocket Room Management (/ws/duel)
// =========================================================================
function connectOnline(initialActionPayload) {
  if (state.ws) {
    try { state.ws.close(); } catch {}
    state.ws = null;
  }
  clearInterval(state.pingTimer);
  showOnlineError('');

  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws/duel`);
  state.ws = ws;

  ws.onopen = () => {
    ws.send(JSON.stringify(initialActionPayload));
    state.pingTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ action: 'ping' }));
    }, 8000);
  };

  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }

    if (msg.type === 'pong') return;
    if (msg.type === 'error') {
      showOnlineError(msg.message);
      return;
    }
    if (msg.type === 'game_event') {
      if (state.activeGame && state.activeGame.onNetEvent) {
        state.activeGame.onNetEvent(msg.kind, msg.data, msg.from_seat);
      }
      return;
    }
    if (msg.type === 'duel_state') {
      handleRoomState(msg);
    }
  };

  ws.onclose = () => {
    clearInterval(state.pingTimer);
    if (state.ws === ws) {
      state.ws = null;
      state.roomState = null;
      onlineJoinRow.classList.remove('hidden');
      onlineRoomRow.classList.add('hidden');
      btnLeaveRoom.classList.add('hidden');
      if (state.playMode === 'online' && state.activeGame) {
        returnToLobbyUI();
        showOnlineError('Disconnected from room.');
      }
    }
  };
}

function handleRoomState(rs) {
  state.roomState = rs;
  state.mySeat = rs.you_seat;
  showOnlineError('');

  onlineJoinRow.classList.add('hidden');
  onlineRoomRow.classList.remove('hidden');
  btnLeaveRoom.classList.remove('hidden');
  roomCodeDisplay.textContent = rs.code;

  const p1 = rs.players.find((p) => p.seat === 0);
  const p2 = rs.players.find((p) => p.seat === 1);
  seatPills.innerHTML = `
    <span class="seat-pill ${p1 ? 'p1' : 'empty'}">🔵 ${p1 ? p1.name : 'Waiting...'}${p1 && p1.id === rs.you_id ? ' (You)' : ''}</span>
    <span class="seat-pill ${p2 ? 'p2' : 'empty'}">🔴 ${p2 ? p2.name : 'Waiting for P2...'}${p2 && p2.id === rs.you_id ? ' (You)' : ''}</span>
  `;

  if (rs.players.length < 2) {
    roomStatusText.textContent = 'Share code with Player 2 to start!';
    roomStatusText.style.color = '#facc15';
    modeHintText.textContent = 'Waiting for Player 2 to join the room...';
  } else {
    roomStatusText.textContent = 'Both players ready! Click any game below to start!';
    roomStatusText.style.color = '#4ade80';
    modeHintText.textContent = 'Click any game below to launch immediately for both players!';
  }

  updateSeriesHUD();

  if (rs.phase === 'playing') {
    if (!state.activeGame || state.lastRoundSeq !== rs.round_seq) {
      state.lastRoundSeq = rs.round_seq;
      startGameInstance(rs.game_id);
    }
  } else if (rs.phase === 'gameover') {
    if (state.activeGame) {
      showGameOverUI(rs.winner_seat, rs.win_reason);
    }
  } else if (rs.phase === 'lobby') {
    if (state.activeGame) returnToLobbyUI();
  }
}

function leaveOnlineRoom() {
  clearInterval(state.pingTimer);
  if (state.ws) {
    try {
      if (state.ws.readyState === WebSocket.OPEN) {
        state.ws.send(JSON.stringify({ action: 'leave_room' }));
      }
      state.ws.close();
    } catch {}
    state.ws = null;
  }
  state.roomState = null;
  state.lastRoundSeq = 0;
  onlineJoinRow.classList.remove('hidden');
  onlineRoomRow.classList.add('hidden');
  btnLeaveRoom.classList.add('hidden');
  if (state.playMode === 'online') {
    modeHintText.textContent = 'Create a Room or enter a 4-letter Room Code above first';
  }
  returnToLobbyUI();
}

// =========================================================================
// DOM Event Wiring
// =========================================================================
document.querySelectorAll('.mode-tab').forEach((btn) => {
  btn.addEventListener('click', () => setPlayMode(btn.dataset.playmode));
});

document.querySelectorAll('.diff-btn').forEach((btn) => {
  btn.addEventListener('click', () => setBotDifficulty(btn.dataset.diff, false));
});

document.querySelectorAll('.diff-pill').forEach((btn) => {
  btn.addEventListener('click', () => setBotDifficulty(btn.dataset.diff, true));
});

btnCreateRoom.addEventListener('click', () => {
  const name = inpPlayerName.value.trim() || 'Player 1';
  localStorage.setItem('pk_name', name);
  connectOnline({
    action: 'create_room',
    name,
    auth_token: localStorage.getItem('pk_auth_token') || null,
    game_id: state.selectedGame,
  });
});

btnJoinRoom.addEventListener('click', () => {
  const code = inpRoomCode.value.trim().toUpperCase();
  if (!code) { showOnlineError('Enter a 4-letter room code first.'); return; }
  const name = inpPlayerName.value.trim() || 'Player 2';
  localStorage.setItem('pk_name', name);
  connectOnline({
    action: 'join_room',
    code,
    name,
    auth_token: localStorage.getItem('pk_auth_token') || null,
  });
});

btnCopyCode.addEventListener('click', async () => {
  const code = roomCodeDisplay.textContent;
  try {
    await navigator.clipboard.writeText(code);
    btnCopyCode.textContent = 'Copied!';
    setTimeout(() => (btnCopyCode.textContent = 'Copy'), 1500);
  } catch {}
});

document.querySelectorAll('.game-card').forEach((card) => {
  card.addEventListener('click', () => {
    const gameId = card.dataset.game;
    if (state.playMode === 'online') {
      if (!state.roomState || !state.ws || state.ws.readyState !== WebSocket.OPEN) {
        showOnlineError('Create or join an Online Room first!');
        return;
      }
      if (state.roomState.players.length < 2) {
        showOnlineError('Wait for Player 2 to join the room first!');
        return;
      }
      state.ws.send(JSON.stringify({ action: 'start_match', game_id: gameId }));
    } else {
      startGameInstance(gameId);
    }
  });
});

btnRematch.addEventListener('click', () => {
  if (state.playMode === 'online' && state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify({ action: 'start_match', game_id: state.selectedGame }));
  } else {
    startGameInstance(state.selectedGame);
  }
});

const goBackToGames = () => {
  if (state.playMode === 'online' && state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify({ action: 'return_lobby' }));
  }
  returnToLobbyUI();
};

btnSwitchGame.addEventListener('click', goBackToGames);
btnBackLobby.addEventListener('click', goBackToGames);
btnLeaveRoom.addEventListener('click', leaveOnlineRoom);

btnMute.addEventListener('click', () => {
  sfx.muted = !sfx.muted;
  btnMute.textContent = sfx.muted ? '🔇 Muted' : '🔊 Sound';
});

// =========================================================================
// Canvas Pointer, Multi-Touch & Keyboard Routing
// =========================================================================
function clientToCanvas(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * canvas.width,
    y: ((clientY - rect.top) / rect.height) * canvas.height,
  };
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  if (!state.activeGame) return;
  const pt = clientToCanvas(e.clientX, e.clientY);
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  if (state.activeGame.onPointerDown) state.activeGame.onPointerDown(pt.x, pt.y, e.button);
});

canvas.addEventListener('pointermove', (e) => {
  if (!state.activeGame) return;
  const pt = clientToCanvas(e.clientX, e.clientY);
  if (state.activeGame.onPointerMove) state.activeGame.onPointerMove(pt.x, pt.y);
});

const finishPtr = (e) => {
  if (!state.activeGame) return;
  const pt = clientToCanvas(e.clientX, e.clientY);
  try { canvas.releasePointerCapture(e.pointerId); } catch {}
  if (state.activeGame.onPointerUp) state.activeGame.onPointerUp(pt.x, pt.y);
};
canvas.addEventListener('pointerup', finishPtr);
canvas.addEventListener('pointercancel', finishPtr);

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (state.activeGame && state.activeGame.onKeyChange) {
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) {
      e.preventDefault();
    }
    state.activeGame.onKeyChange(e.key, true);
  }
});

window.addEventListener('keyup', (e) => {
  if (state.activeGame && state.activeGame.onKeyChange) {
    state.activeGame.onKeyChange(e.key, false);
  }
});

// Auto-launch Blade Ball immediately if opened via /bladeball or ?game=<id>!
(() => {
  if (lobbyCpsSlider) lobbyCpsSlider.addEventListener('input', (e) => setExtremeCps(e.target.value));
  if (arenaCpsSlider) arenaCpsSlider.addEventListener('input', (e) => setExtremeCps(e.target.value));
  syncCpsUI();
  const params = new URLSearchParams(window.location.search);
  const qDiff = params.get('diff');
  if (qDiff && DIFF_LABELS[qDiff]) setBotDifficulty(qDiff, false);
  const qGame = params.get('game');
  if (window.location.pathname === '/bladeball') {
    startGameInstance('blade_ball');
  } else if (qGame && GAME_META[qGame]) {
    startGameInstance(qGame);
  }
})();

// =========================================================================
// 60 FPS Animation Loop
// =========================================================================
let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.04, (now - lastT) / 1000);
  lastT = now;

  if (state.activeGame) {
    state.activeGame.update(dt);
    state.activeGame.render(g);
  }
}
requestAnimationFrame(loop);
