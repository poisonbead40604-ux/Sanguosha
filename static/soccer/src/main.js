import * as THREE from 'three';
import { COMPETITIONS, getClubById, LEAGUES } from './data/clubs.js';
import {
  clearCareerState,
  deleteReplay,
  getAllReplaysOldestFirst,
  loadCareerState,
  renameReplay,
  saveCareerState,
  saveReplay,
} from './storage/db.js';
import { sfx } from './audio/sfx.js';
import { createBlockyPlayer, defaultAppearance, updatePlayerRig } from './engine/character.js';
import { GOAL_H, GOAL_HALF_W, GOAL_Z } from './engine/netPhysics.js';
import {
  BALL_RADIUS,
  BallPhysics,
  computeShotKinematics,
  simulatePreviewPoints,
} from './engine/ballPhysics.js';
import { StadiumScene } from './engine/scene.js';
import { buildScenario, evalMovingBallPos, generateMatchScenarios } from './game/scenarios.js';
import {
  acceptContractOffer,
  createNewCareer,
  formatMoney,
  recordMatchOutcome,
} from './game/career.js';
import { ShotControls } from './ui/controls.js';
import {
  CharacterPreview3D,
  initCreatorForm,
  renderCareerHub,
  renderReplayGallery,
  renderTransfersScreen,
} from './ui/screens.js';

// Main Application Orchestrator

const gameCanvas = document.getElementById('game-canvas');
const previewCanvas = document.getElementById('preview-canvas');

const stadium = new StadiumScene(gameCanvas);
const ballPhys = new BallPhysics();
const preview3D = new CharacterPreview3D(previewCanvas);

const appState = {
  mode: 'loading', // 'creator' | 'hub' | 'match' | 'practice' | 'transfers' | 'replays' | 'theater'
  career: null,
  replays: [],

  // Active Match / Practice context
  match: null,
  scenario: null,
  // Two-step flow: 'aim_pull' (high cam + live dribble!) -> 'strike_focus' (low grassy ball close-up) -> 'pre_strike_exit' (high cam + smooth run-up!) -> 'flight' -> 'resolved'
  scenarioPhase: 'aim_pull',
  lockedShot: null,
  pendingStrike: null,
  preStrikeTimer: 0,
  preStrikeDuration: 0.48,
  playerRunStart: new THREE.Vector3(),
  playerStrikeSpot: new THREE.Vector3(),
  dribbleTarget: null,       // THREE.Vector3 when player clicks grass to dribble
  isDribbling: false,
  hasStartedDribble: false,
  dribbleVelX: 0,
  dribbleVelZ: 0,
  dribbleCooldown: 0,
  activeCarrierIdx: 0,       // Index in appState.actors.team who currently holds possession (0 = user's Career Superstar!)
  lastPasserIdx: -1,         // Index of player who passed the ball (for Assist credit!)
  passChainCount: 0,
  physicsAccum: 0,
  movingBallElapsed: 0,
  volleyTimingScore: 'stationary',
  shotSpeedKmh: 0,
  shotLabel: '',
  pendingGoalOutcome: null,

  // Active 3D Entities in current scenario
  actors: {
    team: [],      // Array of { rig, isUser, role, targetX, targetZ, kickTimer } — team[0] is ALWAYS user's player!
    gk: null,
    defenders: [],
  },
  gkDiveState: null,
  kickAnimTimer: 0,
  resolveTimer: 0,

  // Lightweight 60Hz Replay Recorder
  recording: {
    active: false,
    frames: [],
    netImpulse: null,
    kitInfo: null,
  },

  // Replay Theater Player (Single or Oldest -> Newest Playlist)
  theater: {
    active: false,
    playlist: [],
    index: 0,
    frameCursor: 0,
    playing: true,
    speed: 0.5,
    netTriggered: false,
    returnMode: 'replays',
  },
};

// Two-Step Shooting + Smooth Dribbling Controls
const shotControls = new ShotControls({
  canvas: gameCanvas,
  strikeOverlayEl: document.getElementById('strike-focus-overlay'),
  strikeOverlayCanvas: document.getElementById('strike-overlay-canvas'),
  powerFillEl: document.getElementById('power-fill'),
  powerTextEl: document.getElementById('power-text'),
  shotTypeEl: document.getElementById('shot-type-label'),
  strikeLiveLabelEl: document.getElementById('strike-live-label'),
  strikeLockedPowerEl: document.getElementById('strike-locked-power'),
  volleyHudEl: document.getElementById('volley-hud'),
  onUpdateAim: handleAimPreviewUpdate,
  onLockAim: handleLockAimEnterStrikeFocus,
  onConfirmStrike: handleConfirmStrikeOnBall,
  onReAim: handleReAimBackToStep1,
  onDribbleTap: handleDribbleTapOnGrass,
});

// Character Creator Controller
const creatorCtrl = initCreatorForm({
  preview: preview3D,
  onSubmit: async ({ appearance, leagueId, division, clubId, isEditMode }) => {
    if (isEditMode && appState.career) {
      appState.career.appearance = appearance;
      await saveCareerState(appState.career);
      shotControls.setDominantFoot(appearance.dominantFoot);
      showScreen('hub');
    } else {
      appState.career = createNewCareer(appearance, leagueId, division, clubId);
      await saveCareerState(appState.career);
      shotControls.setDominantFoot(appearance.dominantFoot);
      showScreen('hub');
    }
  },
  onCancel: () => {
    if (appState.career) showScreen('hub');
  },
});

// Navigation Wiring
document.querySelectorAll('.nav-btn[data-nav]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.nav;
    if (target === 'hub') showScreen(appState.career?.phase === 'transfers' ? 'transfers' : 'hub');
    else if (target === 'creator') openCreator(appState.career);
    else if (target === 'replays') openReplayGallery();
    else if (target === 'practice') startCurveLabPractice();
  });
});

document.getElementById('btn-mute').addEventListener('click', (e) => {
  sfx.muted = !sfx.muted;
  e.target.textContent = sfx.muted ? '🔇' : '🔊';
});

document.getElementById('btn-exit-match').addEventListener('click', () => {
  appState.match = null;
  appState.scenario = null;
  shotControls.disable();
  shotControls.updateVolleyMeter(false, 0);
  stadium.updatePreviewArc([]);
  stadium.updateTeammateRings([]);
  stadium.setTargetRing(0, 0, 0x4ade80, false);
  stadium.clearBallTrail();
  showScreen(appState.career?.phase === 'transfers' ? 'transfers' : 'hub');
});

document.getElementById('btn-close-replays').addEventListener('click', () => {
  showScreen(appState.career?.phase === 'transfers' ? 'transfers' : 'hub');
});

// Practice Curve Lab toolbar
document.querySelectorAll('#practice-toolbar .chip-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#practice-toolbar .chip-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    if (appState.mode === 'practice') {
      loadScenario(buildScenario(btn.dataset.practice, 45, 76));
    }
  });
});

// Replay Theater Controls
document.getElementById('btn-exit-theater').addEventListener('click', () => {
  appState.theater.active = false;
  document.getElementById('replay-theater-hud').classList.add('hidden');
  if (appState.theater.returnMode === 'match_continue') {
    document.getElementById('match-hud').classList.remove('hidden');
    advanceAfterScenario();
  } else {
    openReplayGallery();
  }
});

document.getElementById('btn-rep-play').addEventListener('click', (e) => {
  appState.theater.playing = !appState.theater.playing;
  e.target.textContent = appState.theater.playing ? '⏸ Pause' : '▶ Play';
});

document.getElementById('btn-rep-prev').addEventListener('click', () => {
  if (appState.theater.index > 0) {
    loadReplayIntoTheater(appState.theater.index - 1);
  }
});

document.getElementById('btn-rep-next').addEventListener('click', () => {
  if (appState.theater.index + 1 < appState.theater.playlist.length) {
    loadReplayIntoTheater(appState.theater.index + 1);
  }
});

document.getElementById('theater-scrubber').addEventListener('input', (e) => {
  const rep = appState.theater.playlist[appState.theater.index];
  if (!rep || !rep.frames.length) return;
  const pct = parseFloat(e.target.value) / 100;
  appState.theater.frameCursor = pct * (rep.frames.length - 1);
  applyReplayFrame(rep, Math.floor(appState.theater.frameCursor));
});

document.querySelectorAll('.speed-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.speed-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    appState.theater.speed = parseFloat(btn.dataset.speed);
  });
});

document.querySelectorAll('.cam-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    stadium.replayCamAngle = btn.dataset.cam;
  });
});

// Post-Goal Replay Save Modal Wiring
const modalSaveReplay = document.getElementById('modal-save-replay');
const inpReplayName = document.getElementById('inp-replay-name');

document.getElementById('btn-save-replay-confirm').addEventListener('click', async () => {
  await persistCurrentGoalReplay();
  modalSaveReplay.classList.add('hidden');
  advanceAfterScenario();
});

document.getElementById('btn-save-replay-watch').addEventListener('click', async () => {
  const saved = await persistCurrentGoalReplay();
  modalSaveReplay.classList.add('hidden');
  startReplayTheater([saved], 0, 'match_continue');
});

document.getElementById('btn-save-replay-skip').addEventListener('click', () => {
  modalSaveReplay.classList.add('hidden');
  advanceAfterScenario();
});

// Full-Time Modal Wiring
document.getElementById('btn-ft-continue').addEventListener('click', () => {
  document.getElementById('modal-fulltime').classList.add('hidden');
  if (appState.career.phase === 'transfers') {
    showScreen('transfers');
  } else {
    showScreen('hub');
  }
});

// =========================================================================
// Screen Routing
// =========================================================================
function hideAllOverlays() {
  document.getElementById('screen-creator').classList.add('hidden');
  document.getElementById('screen-hub').classList.add('hidden');
  document.getElementById('screen-transfers').classList.add('hidden');
  document.getElementById('screen-replays').classList.add('hidden');
  document.getElementById('match-hud').classList.add('hidden');
  document.getElementById('replay-theater-hud').classList.add('hidden');
  document.getElementById('top-nav').classList.add('hidden');
  preview3D.active = false;
}

function setActiveNav(navKey) {
  document.querySelectorAll('.nav-btn[data-nav]').forEach((b) => {
    b.classList.toggle('active', b.dataset.nav === navKey);
  });
}

function openCreator(existingCareer) {
  hideAllOverlays();
  appState.mode = 'creator';
  document.getElementById('screen-creator').classList.remove('hidden');
  preview3D.active = true;
  creatorCtrl.open(existingCareer);
}

async function openReplayGallery() {
  appState.replays = await getAllReplaysOldestFirst();
  hideAllOverlays();
  appState.mode = 'replays';
  document.getElementById('top-nav').classList.remove('hidden');
  document.getElementById('screen-replays').classList.remove('hidden');
  setActiveNav('replays');
  renderReplayGallery(appState.replays, {
    onPlaySingle: (rep) => startReplayTheater([rep], 0, 'replays'),
    onPlayAll: (all) => startReplayTheater(all, 0, 'replays'),
    onRename: async (id, name) => {
      await renameReplay(id, name);
      openReplayGallery();
    },
    onDelete: async (id) => {
      await deleteReplay(id);
      openReplayGallery();
    },
  });
}

function showScreen(screen) {
  hideAllOverlays();
  appState.mode = screen;

  if (screen === 'hub') {
    document.getElementById('top-nav').classList.remove('hidden');
    document.getElementById('screen-hub').classList.remove('hidden');
    setActiveNav('hub');
    renderCareerHub(appState.career, {
      onPlayMatch: (fixture) => startCareerMatch(fixture),
      onNewCareer: async () => {
        await clearCareerState();
        appState.career = null;
        openCreator(null);
      },
    });
    // Set scenic stadium camera behind the hub
    stadium.setTimeOfDay('sunset');
    stadium.setAimCamera(new THREE.Vector3(0, BALL_RADIUS, -22), true);
  } else if (screen === 'transfers') {
    document.getElementById('top-nav').classList.remove('hidden');
    document.getElementById('screen-transfers').classList.remove('hidden');
    setActiveNav('hub');
    renderTransfersScreen(appState.career, async (offerIdx) => {
      acceptContractOffer(appState.career, offerIdx);
      await saveCareerState(appState.career);
      showScreen('hub');
    });
  }
}

// =========================================================================
// Match & Practice Scenario Setup
// =========================================================================
function startCareerMatch(fixture) {
  const isWC = fixture.kind === 'worldcup';
  const playerClub = isWC ? getClubById(appState.career.appearance.nationalityId) : getClubById(appState.career.clubId);
  const oppClub = getClubById(fixture.opponentId);
  const compAccent = COMPETITIONS[fixture.competitionId]?.accent || '#16a34a';

  hideAllOverlays();
  appState.mode = 'match';
  document.getElementById('match-hud').classList.remove('hidden');
  document.getElementById('practice-toolbar').classList.add('hidden');

  stadium.setTimeOfDay(fixture.timeOfDay || 'afternoon', compAccent, fixture.competitionName);
  stadium.setHomeClubColor(playerClub.primary);

  const scenarios = generateMatchScenarios(oppClub.rating, 5);

  appState.match = {
    isPractice: false,
    fixture,
    playerClub,
    oppClub,
    scenarios,
    scenarioIndex: 0,
    teamScore: 0,
    oppScore: Math.random() < 0.45 ? 1 : 0, // Realistic rival pressure
    playerGoals: 0,
    playerAssists: 0,
  };

  document.getElementById('hud-comp-tag').textContent = COMPETITIONS[fixture.competitionId]?.short || 'LEAGUE';
  document.getElementById('hud-comp-tag').style.background = compAccent;
  document.getElementById('foot-badge').textContent =
    appState.career.appearance.dominantFoot === 'left' ? 'L-FOOT' : 'R-FOOT';

  sfx.playWhistle();
  loadScenario(scenarios[0]);
}

function startCurveLabPractice() {
  const playerClub = appState.career ? getClubById(appState.career.clubId) : LEAGUES.england.divisions[0].clubs[0];
  const oppClub = LEAGUES.spain.divisions[0].clubs[0];

  hideAllOverlays();
  appState.mode = 'practice';
  document.getElementById('match-hud').classList.remove('hidden');
  document.getElementById('practice-toolbar').classList.remove('hidden');

  stadium.setTimeOfDay('sunset', '#0ea5e9', 'CURVE & PHYSICS LAB');
  stadium.setHomeClubColor(playerClub.primary);

  appState.match = {
    isPractice: true,
    fixture: { competitionName: 'Curve Lab', roundLabel: 'Training' },
    playerClub,
    oppClub,
    scenarios: [],
    scenarioIndex: 0,
    teamScore: 0,
    oppScore: 0,
    playerGoals: 0,
    playerAssists: 0,
  };

  document.getElementById('hud-comp-tag').textContent = 'CURVE LAB';
  document.getElementById('hud-comp-tag').style.background = '#0ea5e9';
  document.getElementById('foot-badge').textContent =
    (appState.career?.appearance?.dominantFoot || 'right') === 'left' ? 'L-FOOT' : 'R-FOOT';

  document.querySelectorAll('#practice-toolbar .chip-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
  loadScenario(buildScenario('buildup_midfield', 45, 76));
}

function updateMatchScoreHUD() {
  const m = appState.match;
  if (!m) return;
  document.getElementById('hud-home-name').textContent = m.playerClub.short;
  document.getElementById('hud-away-name').textContent = m.oppClub.short;
  document.getElementById('hud-score').textContent = `${m.teamScore} - ${m.oppScore}`;
  const minText = appState.scenario ? `${appState.scenario.minute}'` : "00'";
  document.getElementById('hud-minute').textContent = minText;
  document.getElementById('hud-scenario-count').textContent = m.isPractice
    ? `Goals: ${m.playerGoals}`
    : `Chance ${m.scenarioIndex + 1} / ${m.scenarios.length}`;

  stadium.updateScoreboard(
    m.playerClub.short,
    m.teamScore,
    m.oppClub.short,
    m.oppScore,
    minText,
    m.fixture.competitionName || 'MATCHDAY'
  );
}

function getActiveCarrier() {
  return appState.actors.team[appState.activeCarrierIdx] || appState.actors.team[0] || null;
}

function positionCarrierForStrike(carrier, targetX, targetZ, distanceBehind = 1.85) {
  if (!carrier) return;
  const toDir = new THREE.Vector3(targetX - ballPhys.pos.x, 0, targetZ - ballPhys.pos.z).normalize();
  const faceAngle = Math.atan2(toDir.x, toDir.z);
  const isLeft = carrier.rig.dominantFoot === 'left';
  // Plant standing foot just beside the ball so the striking boot swings DIRECTLY through ball center!
  const strikeSide = isLeft ? 0.16 : -0.16;
  const runSide = isLeft ? 0.56 : -0.56;
  const rightPerpX = Math.cos(faceAngle + Math.PI);
  const rightPerpZ = -Math.sin(faceAngle + Math.PI);

  appState.playerStrikeSpot.set(
    ballPhys.pos.x - toDir.x * 0.42 + rightPerpX * strikeSide,
    0,
    ballPhys.pos.z - toDir.z * 0.42 + rightPerpZ * strikeSide
  );
  appState.playerRunStart.set(
    ballPhys.pos.x - toDir.x * distanceBehind + rightPerpX * runSide,
    0,
    ballPhys.pos.z - toDir.z * distanceBehind + rightPerpZ * runSide
  );
  carrier.rig.root.position.copy(appState.playerRunStart);
  carrier.rig.root.rotation.y = faceAngle + Math.PI;
}

function loadScenario(sc) {
  appState.scenario = sc;
  appState.scenarioPhase = 'aim_pull';
  appState.lockedShot = null;
  appState.pendingStrike = null;
  appState.preStrikeTimer = 0;
  appState.dribbleTarget = null;
  appState.isDribbling = false;
  appState.hasStartedDribble = false;
  appState.dribbleVelX = 0;
  appState.dribbleVelZ = 0;
  appState.dribbleCooldown = 0;
  appState.activeCarrierIdx = 0;
  appState.lastPasserIdx = -1;
  appState.passChainCount = 0;
  appState.movingBallElapsed = 0;
  appState.volleyTimingScore = sc.isMovingBall ? 'poor' : 'stationary';
  appState.gkDiveState = null;
  appState.kickAnimTimer = 0;
  appState.resolveTimer = 0;
  appState.pendingGoalOutcome = null;

  stadium.goalSystem.reset();
  stadium.clearEntities();
  stadium.clearBallTrail();
  stadium.setTargetRing(0, 0, 0x4ade80, false);
  document.getElementById('outcome-toast').classList.add('hidden');
  document.getElementById('hud-controls').classList.remove('hidden');

  const m = appState.match;
  const app = appState.career ? appState.career.appearance : defaultAppearance();

  // Place ball first so player stance lines up accurately
  ballPhys.place(sc.ballPos.x, sc.ballPos.y, sc.ballPos.z);
  stadium.syncBall(ballPhys.pos, ballPhys.quat);

  // Build Full Attacking Unit: team[0] = User's Superstar, team[1..N] = 3-4 Teammates!
  const team = [];
  const userRig = createBlockyPlayer(app, m.playerClub);
  stadium.addEntity(userRig.root);
  team.push({
    rig: userRig,
    isUser: true,
    role: 'YOU',
    targetX: 0,
    targetZ: GOAL_Z + 11.5,
    kickTimer: 0,
  });

  const skinPalette = ['#e5b895', '#885636', '#cfa078', '#553320', '#f4d2b8'];
  const hairPalette = ['short', 'spiky', 'afro', 'swept', 'mohawk'];
  const tmList = sc.teammates || [];
  tmList.forEach((tm, idx) => {
    const num = tm.number === app.jerseyNumber ? tm.number + 10 : tm.number;
    const tmApp = {
      ...defaultAppearance(),
      jerseyNumber: num,
      hairStyle: hairPalette[idx % hairPalette.length],
      skinTone: skinPalette[idx % skinPalette.length],
      facialHair: idx % 2 === 0 ? 'stubble' : 'none',
    };
    const rig = createBlockyPlayer(tmApp, m.playerClub);
    rig.root.position.set(tm.startX, 0, tm.startZ);
    rig.root.rotation.y = 0;
    stadium.addEntity(rig.root);
    team.push({
      rig,
      isUser: false,
      role: tm.role,
      targetX: tm.targetX,
      targetZ: tm.targetZ,
      kickTimer: 0,
    });
  });

  // Build Opponent Goalkeeper (with gloves & contrasting GK kit)
  const gkApp = {
    ...defaultAppearance(),
    jerseyNumber: 1,
    sleeveLength: 'long',
    gloves: true,
    hairStyle: 'short',
    skinTone: '#cfa078',
    facialHair: 'none',
  };
  const gkColor = m.oppClub.primary === '#10b981' ? '#facc15' : '#10b981';
  const gkRig = createBlockyPlayer(gkApp, m.oppClub, { isGK: true, gkColor });
  gkRig.root.position.copy(sc.gkPos);
  gkRig.root.rotation.y = Math.PI;
  stadium.addEntity(gkRig.root);

  // Build 4-6 Opponent Defenders (Backline + Pressing Midfielders / Wall)
  const defenders = sc.defenders.map((d, idx) => {
    const defApp = {
      ...defaultAppearance(),
      jerseyNumber: 2 + idx,
      hairStyle: hairPalette[(idx + 1) % hairPalette.length],
      skinTone: skinPalette[(idx + 2) % skinPalette.length],
      facialHair: idx % 3 === 1 ? 'beard' : 'none',
    };
    const rig = createBlockyPlayer(defApp, m.oppClub);
    rig.root.position.set(d.x, 0, d.z);
    rig.root.rotation.y = Math.PI;
    stadium.addEntity(rig.root);
    return { rig, data: d, homeX: d.x, homeZ: d.z, lungeTimer: 0 };
  });

  appState.actors = { team, gk: gkRig, defenders };

  // Line up carrier behind ball
  positionCarrierForStrike(team[0], 0, GOAL_Z, sc.allowDribble ? 1.15 : 1.95);

  // High Commanding Aim Camera & Step 1 Controls
  stadium.setAimCamera(ballPhys.pos, true);
  const baseYaw = Math.atan2(0 - ballPhys.pos.x, -(GOAL_Z - ballPhys.pos.z));

  shotControls.setDominantFoot(app.dominantFoot);
  shotControls.setStep1Aim(baseYaw);
  shotControls.updateVolleyMeter(false, 0);
  refreshTeammateRings();

  // Banner HUD (clean & short)
  document.getElementById('hud-scenario-title').textContent = `${sc.minute}' • ${sc.title}`;
  document.getElementById('hud-scenario-hint').textContent = sc.allowDribble
    ? 'Click grass / WASD to dribble • Pull back to pass or shoot'
    : 'Pull back to aim & set power';
  updateMatchScoreHUD();

  // Start Replay Recorder buffer
  appState.recording = {
    active: true,
    frames: [],
    netImpulse: null,
    kitInfo: {
      playerClub: m.playerClub,
      oppClub: m.oppClub,
      appearance: { ...app },
      gkColor,
      defenders: sc.defenders,
      teammateCount: tmList.length,
      timeOfDay: m.fixture.timeOfDay || 'afternoon',
      compName: m.fixture.competitionName || 'MATCHDAY',
    },
  };
}

function refreshTeammateRings(aimYawRad = null) {
  const rings = [];
  const carrier = getActiveCarrier();
  if (!carrier) {
    stadium.updateTeammateRings([]);
    return;
  }
  const dirX = aimYawRad !== null ? Math.sin(aimYawRad) : 0;
  const dirZ = aimYawRad !== null ? -Math.cos(aimYawRad) : -1;

  appState.actors.team.forEach((member, idx) => {
    if (idx === appState.activeCarrierIdx) return;
    const pos = member.rig.root.position;
    let isAimedAt = false;
    if (aimYawRad !== null) {
      const toX = pos.x - ballPhys.pos.x;
      const toZ = pos.z - ballPhys.pos.z;
      const len = Math.hypot(toX, toZ) || 1;
      const dot = (toX / len) * dirX + (toZ / len) * dirZ;
      if (dot > 0.92) isAimedAt = true;
    }
    // Gold ring for your Career Player when off-ball; bright cyan when aimed at; subtle cyan otherwise
    const colorHex = isAimedAt ? 0x4ade80 : member.isUser ? 0xfacc15 : 0x38bdf8;
    rings.push({ x: pos.x, z: pos.z, colorHex, opacity: isAimedAt ? 0.95 : member.isUser ? 0.8 : 0.48 });
  });
  stadium.updateTeammateRings(rings);
}

// =========================================================================
// Real-Time Dribbling + Two-Step Aim Preview, Ball Strike Focus & Exit
// =========================================================================
function handleDribbleTapOnGrass(clientX, clientY) {
  const sc = appState.scenario;
  if (!sc || appState.scenarioPhase !== 'aim_pull' || !sc.allowDribble) return;
  const pt = stadium.screenToPitchPoint(clientX, clientY);
  if (!pt) return;
  appState.dribbleTarget = pt;
  appState.isDribbling = true;
  stadium.setTargetRing(pt.x, pt.z, 0x4ade80, true);
}

function handleAimPreviewUpdate(aim) {
  if (!appState.scenario || appState.scenarioPhase !== 'aim_pull') return;

  if (!aim.isDragging || aim.power < 0.1) {
    stadium.updatePreviewArc([]);
    refreshTeammateRings(null);
    return;
  }

  // Pulling back pauses active click-to-dribble so aiming is rock steady
  appState.dribbleTarget = null;
  appState.isDribbling = false;
  stadium.setTargetRing(0, 0, 0x4ade80, false);

  const carrier = getActiveCarrier();
  const domFoot = carrier ? carrier.rig.dominantFoot : 'right';
  const kin = computeShotKinematics({
    aimYawRad: aim.aimYawRad,
    power: aim.power,
    contactX: 0,
    contactY: 0.0,
    dominantFoot: domFoot,
    volleyQuality: 'stationary',
  });

  const pts = simulatePreviewPoints(ballPhys.pos, kin, 22, 0.024);
  stadium.updatePreviewArc(pts, aim.power);
  refreshTeammateRings(aim.aimYawRad);
}

// End of Step 1 -> Enter Step 2 (Close-Up Grassy Ball-Focus Camera!)
function handleLockAimEnterStrikeFocus({ aimYawRad, power }) {
  const sc = appState.scenario;
  if (!sc || appState.scenarioPhase !== 'aim_pull') return;

  appState.dribbleTarget = null;
  appState.isDribbling = false;
  stadium.setTargetRing(0, 0, 0x4ade80, false);
  appState.lockedShot = { aimYawRad, power };
  appState.scenarioPhase = 'strike_focus';
  appState.movingBallElapsed = 0;

  stadium.updatePreviewArc([]);
  stadium.updateTeammateRings([]);
  document.getElementById('hud-controls').classList.add('hidden');

  const carrier = getActiveCarrier();
  if (carrier) {
    carrier.rig.root.visible = false;
  }

  // Zoom smoothly down into the close-up grassy ball-focus view!
  stadium.setStrikeFocusCamera(ballPhys.pos, aimYawRad);

  const defC = sc.suggestedContact || { cx: 0, cy: 0.0 };
  shotControls.setStep2StrikeFocus(power, defC.cx, defC.cy);

  if (sc.isMovingBall) {
    shotControls.updateVolleyMeter(true, 0, sc.movingPath.sweetMin, sc.movingPath.sweetMax);
    document.getElementById('hud-scenario-hint').textContent = 'Tap or hold ball in green Sweet Spot!';
  } else {
    document.getElementById('hud-scenario-hint').textContent = 'Click ball to strike • Hold left-click for OVERDRIVE power!';
  }
}

// Optional Back button from Step 2 -> Step 1 High Camera
function handleReAimBackToStep1() {
  const sc = appState.scenario;
  if (!sc || appState.scenarioPhase !== 'strike_focus') return;

  appState.scenarioPhase = 'aim_pull';
  appState.lockedShot = null;
  const carrier = getActiveCarrier();
  if (carrier) {
    carrier.rig.root.visible = true;
    positionCarrierForStrike(carrier, 0, GOAL_Z, 1.15);
  }
  stadium.setAimCamera(ballPhys.pos, false);

  const baseYaw = Math.atan2(0 - ballPhys.pos.x, -(GOAL_Z - ballPhys.pos.z));
  document.getElementById('hud-controls').classList.remove('hidden');
  shotControls.setStep1Aim(baseYaw);
  shotControls.updateVolleyMeter(false, 0);
  refreshTeammateRings(null);
  document.getElementById('hud-scenario-hint').textContent = sc.allowDribble
    ? 'Click grass / WASD to dribble • Pull back to pass or shoot'
    : 'Pull back to aim & set power';
}

// End of Step 2 -> Exit smoothly back to the High Camera, run up, and watch the player STRIKE the ball!
function handleConfirmStrikeOnBall({ contactX, contactY, extraPower = 0 }) {
  const sc = appState.scenario;
  if (!sc || appState.scenarioPhase !== 'strike_focus' || !appState.lockedShot) return;

  shotControls.disable();
  shotControls.updateVolleyMeter(false, 0);

  let volleyQuality = 'stationary';
  if (sc.isMovingBall) {
    const u = appState.movingBallElapsed / sc.movingPath.duration;
    const { sweetMin, sweetMax } = sc.movingPath;
    if (u >= sweetMin && u <= sweetMax) {
      volleyQuality = 'perfect';
      showQuickToast('PERFECT VOLLEY!', 'Clean sweet-spot contact', '#4ade80', 900);
    } else if (u >= sweetMin - 0.14 && u <= sweetMax + 0.14) {
      volleyQuality = 'good';
      showQuickToast('GOOD CONTACT', 'Slightly off sweet spot', '#facc15', 800);
    } else {
      volleyQuality = 'poor';
      showQuickToast('MISTIMED!', 'Reduced accuracy & power', '#f87171', 900);
    }
  }

  const totalPower = Math.min(1.48, appState.lockedShot.power + Math.max(0, extraPower));

  appState.pendingStrike = {
    aimYawRad: appState.lockedShot.aimYawRad,
    power: totalPower,
    contactX,
    contactY,
    volleyQuality,
  };

  // Position active carrier slightly behind ball along aim vector for crisp athletic run-up!
  const carrier = getActiveCarrier();
  if (carrier) {
    carrier.rig.root.visible = true;
    const dirX = Math.sin(appState.lockedShot.aimYawRad);
    const dirZ = -Math.cos(appState.lockedShot.aimYawRad);
    positionCarrierForStrike(carrier, ballPhys.pos.x + dirX * 10, ballPhys.pos.z + dirZ * 10, 1.92);
  }
  stadium.setAimCamera(ballPhys.pos, false);
  appState.scenarioPhase = 'pre_strike_exit';
  appState.preStrikeDuration = 0.54;
  appState.preStrikeTimer = appState.preStrikeDuration;
  document.getElementById('hud-scenario-hint').textContent = '';
}

// Actually connect boot to ball once camera has exited back up to the high angle!
function executeBallStrike() {
  const shot = appState.pendingStrike;
  if (!shot) return;
  appState.pendingStrike = null;

  const carrier = getActiveCarrier();
  const domFoot = carrier ? carrier.rig.dominantFoot : 'right';
  const kin = computeShotKinematics({
    aimYawRad: shot.aimYawRad,
    power: shot.power,
    contactX: shot.contactX,
    contactY: shot.contactY,
    dominantFoot: domFoot,
    volleyQuality: shot.volleyQuality,
  });

  appState.shotSpeedKmh = kin.speedKmh;
  appState.shotLabel = kin.curveLabel;
  appState.volleyTimingScore = shot.volleyQuality;
  appState.scenarioPhase = 'flight';
  appState.kickAnimTimer = 0.001;
  stadium.cameraMode = 'follow';
  stadium.clearBallTrail();

  ballPhys.launch(kin.velocity, kin.spin);
  sfx.playKick(shot.power, shot.volleyQuality);
  if (ballPhys.pos.y < 0.45) {
    stadium.spawnGrassSpray(ballPhys.pos, Math.round(8 + shot.power * 14), 0.7 + shot.power * 0.7);
  }
}

// =========================================================================
// Physics Collisions, Multi-Pass Build-Up Chains & Scenario Resolution
// =========================================================================
function checkEntityCollisions(bPos, bVel) {
  const sc = appState.scenario;
  if (!sc) return;

  // 1. ANY Teammate Reception (Build-Up Chain OR One-Touch Box Finish!)
  if (appState.scenarioPhase === 'flight' && ballPhys.flightTime > 0.16) {
    for (let idx = 0; idx < appState.actors.team.length; idx++) {
      if (idx === appState.activeCarrierIdx) continue;
      const member = appState.actors.team[idx];
      const tmPos = member.rig.root.position;
      const dist = Math.hypot(bPos.x - tmPos.x, bPos.z - tmPos.z);
      if (dist < 1.85 && bPos.y < 2.45) {
        const prevPasser = appState.activeCarrierIdx;
        appState.lastPasserIdx = prevPasser;
        appState.activeCarrierIdx = idx;
        appState.passChainCount++;

        // If an AI teammate receives a clean pass deep inside the penalty box from YOUR player -> first-time finish for Assist!
        const inPrimeFinishZone = !member.isUser && tmPos.z < GOAL_Z + 12.8 && Math.abs(tmPos.x) < 10.5 && prevPasser === 0;
        if (inPrimeFinishZone) {
          member.kickTimer = 0.001;
          appState.scenarioPhase = 'teammate_shot';
          stadium.updateTeammateRings([]);

          const targetX = tmPos.x > 0 ? -2.75 : 2.75;
          const targetY = 0.85 + Math.random() * 1.1;
          const goalAng = Math.atan2(targetX - tmPos.x, GOAL_Z - tmPos.z);
          member.rig.root.rotation.y = goalAng + Math.PI;

          const toGoal = new THREE.Vector3(targetX - bPos.x, targetY - bPos.y, GOAL_Z - bPos.z);
          const distGoal = Math.hypot(toGoal.x, toGoal.z);
          const flightT = Math.max(0.36, Math.min(0.72, distGoal / 25));
          const launchV = new THREE.Vector3(
            toGoal.x / flightT,
            (toGoal.y + 0.5 * 9.81 * flightT * flightT) / flightT,
            toGoal.z / flightT
          );
          ballPhys.launch(launchV, new THREE.Vector3(0, (tmPos.x > 0 ? 14 : -14), 0));
          sfx.playKick(0.88, 'perfect');
          stadium.spawnGrassSpray(bPos, 10, 0.9);
          showQuickToast('GREAT THROUGH BALL!', 'First-time finish!', '#38bdf8', 950);
          return;
        }

        // Otherwise: BUILD-UP CHAIN!! Control seamlessly transfers to the receiving teammate so you can dribble, pass again, or shoot!
        ballPhys.place(tmPos.x, BALL_RADIUS, tmPos.z - 0.55);
        stadium.syncBall(ballPhys.pos, ballPhys.quat);
        stadium.clearBallTrail();
        stadium.setAimCamera(ballPhys.pos, false);

        appState.scenarioPhase = 'aim_pull';
        appState.dribbleTarget = null;
        appState.isDribbling = false;
        sc.allowDribble = true;

        const baseYaw = Math.atan2(0 - ballPhys.pos.x, -(GOAL_Z - ballPhys.pos.z));
        document.getElementById('hud-controls').classList.remove('hidden');
        shotControls.setStep1Aim(baseYaw);
        refreshTeammateRings(null);

        sfx.playChime(member.isUser ? 780 : 620, 0.09, 0.09);
        showQuickToast(
          member.isUser ? 'BACK TO YOU!' : `${member.role} ON THE BALL`,
          `Build-up (${appState.passChainCount} ${appState.passChainCount === 1 ? 'pass' : 'passes'}) • Dribble, pass, or shoot!`,
          member.isUser ? '#4ade80' : '#38bdf8',
          1000
        );
        document.getElementById('hud-scenario-hint').textContent = 'Click grass / WASD to dribble • Pull back to pass or shoot';
        return;
      }
    }
  }

  // 2. Opponent Defenders / Free-Kick Wall blocking collision
  for (const def of appState.actors.defenders) {
    const dp = def.rig.root.position;
    const dx = bPos.x - dp.x;
    const dz = bPos.z - dp.z;
    const distXZ = Math.hypot(dx, dz);
    const blockH = def.data.isWall ? 2.02 : 1.85;
    if (distXZ < 0.48 && bPos.y < blockH && ballPhys.flightTime > 0.08) {
      bVel.z = -bVel.z * 0.42;
      bVel.x += (Math.random() - 0.5) * 6;
      bVel.y = Math.max(1.5, bVel.y * 0.5);
      sfx.playKick(0.5, 'normal');
      resolveScenarioOutcome('blocked');
      return;
    }
  }

  // 3. Goalkeeper Diving AI & Save Collision
  const gk = appState.actors.gk;
  if (gk && !ballPhys.inGoal && bVel.z < -2) {
    const gkPos = gk.root.position;
    if (!appState.gkDiveState && bPos.z < GOAL_Z + 17.5) {
      const tToGoal = Math.max(0.05, (GOAL_Z - bPos.z) / Math.min(-1, bVel.z));
      const predictedX = bPos.x + bVel.x * tToGoal * 0.92;
      const clampedTarget = Math.max(-GOAL_HALF_W + 0.4, Math.min(GOAL_HALF_W - 0.4, predictedX));
      const diveDir = clampedTarget >= gkPos.x ? 1 : -1;
      const reach = 1.65 + sc.gkSkill * 1.45;
      const targetX = gkPos.x + Math.sign(clampedTarget - gkPos.x) * Math.min(Math.abs(clampedTarget - gkPos.x), reach);

      appState.gkDiveState = {
        startX: gkPos.x,
        targetX,
        diveDir,
        progress: 0,
        duration: 0.48 + (1 - sc.gkSkill) * 0.22,
      };
    }

    const dx = Math.abs(bPos.x - gkPos.x);
    const dz = Math.abs(bPos.z - gkPos.z);
    const gkReachX = appState.gkDiveState ? 0.95 : 0.62;
    const gkReachY = appState.gkDiveState ? 2.15 : 2.02;
    if (dx < gkReachX && dz < 0.72 && bPos.y < gkReachY && bPos.y > 0.05) {
      bVel.z = Math.abs(bVel.z) * 0.48 + 3;
      bVel.x += (bPos.x >= gkPos.x ? 1 : -1) * 5.5;
      bVel.y = Math.max(2.2, bVel.y * 0.5);
      sfx.playKick(0.65, 'normal');
      sfx.playCrowdGroan();
      resolveScenarioOutcome('saved');
    }
  }
}

function resolveScenarioOutcome(resultType) {
  if (appState.scenarioPhase === 'resolved') return;
  appState.scenarioPhase = 'resolved';
  appState.resolveTimer = resultType === 'goal' || resultType === 'assist_goal' ? 1.55 : 1.35;

  const m = appState.match;
  const curveMeters = ballPhys.maxCurveDeviation.toFixed(1);

  if (resultType === 'goal' || resultType === 'assist_goal') {
    const isAssist = resultType === 'assist_goal';
    m.teamScore++;
    if (isAssist) m.playerAssists++;
    else m.playerGoals++;
    updateMatchScoreHUD();

    sfx.playCrowdRoar();
    stadium.triggerCrowdCelebration();

    const bonus = appState.career
      ? (isAssist ? appState.career.contract.assistBonus : appState.career.contract.goalBonus)
      : 0;
    const bonusStr = !m.isPractice && bonus > 0 ? ` • +${formatMoney(bonus)} Bonus!` : '';

    showQuickToast(
      isAssist ? 'ASSIST & GOAL!' : 'GOAL!',
      `${appState.shotSpeedKmh} km/h • ${curveMeters}m Curve${bonusStr}`,
      isAssist ? '#38bdf8' : '#4ade80',
      1700
    );

    appState.pendingGoalOutcome = {
      isAssist,
      speedKmh: appState.shotSpeedKmh,
      curveMeters,
      shotLabel: appState.shotLabel,
      bonus,
      minute: appState.scenario.minute,
      oppName: m.oppClub.name,
      compName: m.fixture.competitionName,
    };
  } else if (resultType === 'saved') {
    showQuickToast('SAVED!', 'Keeper got fingertips to it', '#facc15', 1300);
  } else if (resultType === 'blocked') {
    showQuickToast('BLOCKED!', 'Defender intercepted the ball', '#f87171', 1300);
  } else if (resultType === 'tackled') {
    sfx.playCrowdGroan();
    showQuickToast('TACKLED!', 'Defender won possession', '#f87171', 1300);
  } else {
    sfx.playCrowdGroan();
    showQuickToast('OFF TARGET', `Curve: ${curveMeters}m — Adjust your strike point!`, '#f87171', 1300);
  }
}

function showQuickToast(big, sub, color = '#4ade80', durationMs = 1300) {
  const toast = document.getElementById('outcome-toast');
  const bigEl = document.getElementById('outcome-big');
  const subEl = document.getElementById('outcome-sub');
  bigEl.textContent = big;
  bigEl.style.color = color;
  subEl.textContent = sub;
  toast.classList.remove('hidden');
  clearTimeout(showQuickToast._timer);
  showQuickToast._timer = setTimeout(() => {
    toast.classList.add('hidden');
  }, durationMs);
}

// Prompt user to save replay after EVERY goal!
function openPostGoalReplayPrompt() {
  const g = appState.pendingGoalOutcome;
  if (!g) {
    advanceAfterScenario();
    return;
  }
  appState.recording.active = false;

  document.getElementById('save-replay-headline').textContent = g.isAssist
    ? `Clinical Assist vs ${g.oppName}!`
    : `${g.shotLabel} vs ${g.oppName}!`;

  const statsHtml = [
    `<span class="stat-chip">⚡ ${g.speedKmh} km/h</span>`,
    `<span class="stat-chip">🌀 ${g.curveMeters}m Curve</span>`,
    `<span class="stat-chip">⏱ ${g.minute}'</span>`,
  ];
  if (!appState.match.isPractice && g.bonus > 0) {
    statsHtml.push(`<span class="stat-chip" style="color:#4ade80">+${formatMoney(g.bonus)} ${g.isAssist ? 'Assist' : 'Goal'} Bonus</span>`);
  }
  document.getElementById('save-replay-stats').innerHTML = statsHtml.join('');

  inpReplayName.value = g.isAssist
    ? `Assist vs ${g.oppName} (${g.minute}')`
    : `${g.shotLabel.split('•')[0].trim()} vs ${g.oppName} (${g.minute}')`;

  modalSaveReplay.classList.remove('hidden');
}

async function persistCurrentGoalReplay() {
  const g = appState.pendingGoalOutcome || {};
  const customName = inpReplayName.value.trim() || `Goal vs ${g.oppName || 'Rival'}`;
  const saved = await saveReplay({
    name: customName,
    createdAt: Date.now(),
    meta: {
      matchLabel: `${appState.match.playerClub.short} vs ${appState.match.oppClub.short} (${g.compName || 'Match'})`,
      minute: g.minute || 45,
      speedKmh: g.speedKmh || 95,
      curveMeters: g.curveMeters || '0.0',
      kitInfo: appState.recording.kitInfo,
    },
    frames: appState.recording.frames,
    netImpulse: appState.recording.netImpulse,
  });
  appState.replays = await getAllReplaysOldestFirst();
  document.getElementById('nav-replay-count').textContent = String(appState.replays.length);
  return saved;
}

async function advanceAfterScenario() {
  const m = appState.match;
  if (!m) return;

  if (m.isPractice) {
    // Reload same practice scenario type for endless curve lab fun!
    loadScenario(buildScenario(appState.scenario.type, 45, 76));
    return;
  }

  // Opponent might score a simulated goal between scenarios on tough matchups
  if (Math.random() < (m.oppClub.rating - 62) * 0.006) {
    m.oppScore++;
  }

  m.scenarioIndex++;
  if (m.scenarioIndex < m.scenarios.length) {
    loadScenario(m.scenarios[m.scenarioIndex]);
  } else {
    // Full-Time!
    sfx.playWhistle();
    const payInfo = recordMatchOutcome(appState.career, m.fixture, {
      playerGoals: m.playerGoals,
      playerAssists: m.playerAssists,
      teamScore: m.teamScore,
      oppScore: m.oppScore,
    });
    await saveCareerState(appState.career);

    document.getElementById('ft-comp-badge').textContent = `FULL TIME • ${m.fixture.competitionName.toUpperCase()}`;
    document.getElementById('ft-score-title').textContent = `${m.playerClub.name} ${m.teamScore} - ${m.oppScore} ${m.oppClub.name}`;
    const penStr = m.fixture.result?.penNote ? `<div class="stat-chip" style="grid-column:span 2;text-align:center;color:#facc15">${m.fixture.result.penNote}</div>` : '';
    document.getElementById('ft-details').innerHTML = `
      ${penStr}
      <div class="stat-box"><div class="stat-val">${m.playerGoals}</div><div class="stat-lbl">Your Goals</div></div>
      <div class="stat-box"><div class="stat-val">${m.playerAssists}</div><div class="stat-lbl">Your Assists</div></div>
      <div class="stat-box"><div class="stat-val" style="color:#4ade80">+${formatMoney(payInfo.goalPay + payInfo.assistPay)}</div><div class="stat-lbl">Goal/Assist Bonuses</div></div>
      <div class="stat-box"><div class="stat-val" style="color:#38bdf8">+${formatMoney(payInfo.matchPay)}</div><div class="stat-lbl">Total Match Pay</div></div>
    `;
    document.getElementById('btn-ft-continue').textContent = payInfo.seasonEnded
      ? 'View End-of-Season Transfer Offers →'
      : 'Return to Career Hub →';
    document.getElementById('modal-fulltime').classList.remove('hidden');
  }
}

// =========================================================================
// Replay Recording & Replay Theater Playback (Oldest -> Newest Playlist)
// =========================================================================
function captureReplayFrame() {
  if (!appState.recording.active) return;
  if (appState.recording.frames.length > 360) return;

  const carrier = getActiveCarrier();
  const p = carrier?.rig?.root;
  const g = appState.actors.gk?.root;

  appState.recording.frames.push({
    bx: Number(ballPhys.pos.x.toFixed(3)),
    by: Number(ballPhys.pos.y.toFixed(3)),
    bz: Number(ballPhys.pos.z.toFixed(3)),
    qx: Number(ballPhys.quat.x.toFixed(3)),
    qy: Number(ballPhys.quat.y.toFixed(3)),
    qz: Number(ballPhys.quat.z.toFixed(3)),
    qw: Number(ballPhys.quat.w.toFixed(3)),
    px: p ? Number(p.position.x.toFixed(2)) : 0,
    pz: p ? Number(p.position.z.toFixed(2)) : 0,
    pry: p ? Number(p.rotation.y.toFixed(2)) : 0,
    gx: g ? Number(g.position.x.toFixed(2)) : 0,
    gz: g ? Number(g.position.z.toFixed(2)) : 0,
    gDiveDir: appState.gkDiveState ? appState.gkDiveState.diveDir : 0,
    gDiveP: appState.gkDiveState ? Number(appState.gkDiveState.progress.toFixed(2)) : 0,
    kickP: Number(appState.kickAnimTimer.toFixed(2)),
    tmx: null,
    tmz: null,
    inGoal: ballPhys.inGoal ? 1 : 0,
  });
}

function startReplayTheater(playlist, startIndex = 0, returnMode = 'replays') {
  hideAllOverlays();
  appState.mode = 'theater';
  appState.theater.active = true;
  appState.theater.playlist = playlist;
  appState.theater.returnMode = returnMode;
  appState.theater.playing = true;
  document.getElementById('btn-rep-play').textContent = '⏸ Pause';
  document.getElementById('replay-theater-hud').classList.remove('hidden');

  stadium.cameraMode = 'replay';
  loadReplayIntoTheater(startIndex);
}

function loadReplayIntoTheater(idx) {
  const playlist = appState.theater.playlist;
  const rep = playlist[idx];
  if (!rep) return;

  appState.theater.index = idx;
  appState.theater.frameCursor = 0;
  appState.theater.netTriggered = false;

  document.getElementById('theater-playlist-label').textContent =
    playlist.length > 1
      ? `PLAYLIST (OLDEST → NEWEST) • GOAL ${idx + 1} OF ${playlist.length}`
      : 'SAVED REPLAY THEATER';
  document.getElementById('theater-goal-name').textContent = `${rep.name} (${rep.meta?.speedKmh || 95} km/h • ${rep.meta?.curveMeters || '0.0'}m Curve)`;

  // Rebuild stadium scene & actors from replay metadata
  stadium.goalSystem.reset();
  stadium.clearEntities();
  stadium.updatePreviewArc([]);
  stadium.updateTeammateRings([]);
  stadium.clearBallTrail();
  stadium.setTargetRing(0, 0, 0x38bdf8, false);

  const info = rep.meta?.kitInfo || {};
  const pClub = info.playerClub || LEAGUES.england.divisions[0].clubs[0];
  const oClub = info.oppClub || LEAGUES.spain.divisions[0].clubs[0];
  const app = info.appearance || defaultAppearance();

  stadium.setTimeOfDay(info.timeOfDay || 'night', '#38bdf8', info.compName || 'REPLAY');
  stadium.setHomeClubColor(pClub.primary);

  const pRig = createBlockyPlayer(app, pClub);
  stadium.addEntity(pRig.root);

  const gkRig = createBlockyPlayer({ ...defaultAppearance(), jerseyNumber: 1, gloves: true, sleeveLength: 'long' }, oClub, {
    isGK: true,
    gkColor: info.gkColor || '#10b981',
  });
  gkRig.root.rotation.y = Math.PI;
  stadium.addEntity(gkRig.root);

  const defenders = (info.defenders || []).map((d, i) => {
    const dr = createBlockyPlayer({ ...defaultAppearance(), jerseyNumber: 3 + i }, oClub);
    dr.root.position.set(d.x, 0, d.z);
    dr.root.rotation.y = Math.PI;
    stadium.addEntity(dr.root);
    return { rig: dr, data: d };
  });

  let tmObj = null;
  if (info.hasTeammate) {
    const tr = createBlockyPlayer({ ...defaultAppearance(), jerseyNumber: 9 }, pClub);
    stadium.addEntity(tr.root);
    tmObj = { rig: tr };
  }

  appState.actors = { player: pRig, gk: gkRig, defenders, teammate: tmObj };
  applyReplayFrame(rep, 0);
}

function applyReplayFrame(rep, frameIdx) {
  const frames = rep.frames;
  if (!frames || !frames.length) return;
  const f = frames[Math.max(0, Math.min(frames.length - 1, frameIdx))];

  const bPos = new THREE.Vector3(f.bx, f.by, f.bz);
  const bQuat = new THREE.Quaternion(f.qx, f.qy, f.qz, f.qw);
  stadium.syncBall(bPos, bQuat);

  if (appState.actors.player) {
    appState.actors.player.root.position.set(f.px, 0, f.pz);
    appState.actors.player.root.rotation.y = f.pry;
    if (f.inGoal) updatePlayerRig(appState.actors.player, 0.016, { mode: 'celebrate' });
    else if (f.kickP > 0 && f.kickP < 1) updatePlayerRig(appState.actors.player, 0.016, { mode: 'kick', progress: f.kickP });
    else updatePlayerRig(appState.actors.player, 0.016, { mode: 'idle' });
  }
  if (appState.actors.gk) {
    appState.actors.gk.root.position.set(f.gx, 0, f.gz);
    if (f.gDiveP > 0) updatePlayerRig(appState.actors.gk, 0.016, { mode: 'gk_dive', diveDir: f.gDiveDir, progress: f.gDiveP });
    else updatePlayerRig(appState.actors.gk, 0.016, { mode: 'gk_ready' });
  }
  if (appState.actors.teammate && f.tmx !== null) {
    appState.actors.teammate.rig.root.position.set(f.tmx, 0, f.tmz);
  }

  // Trigger dramatic net bulge impulse when replay reaches goal impact!
  if (f.inGoal && !appState.theater.netTriggered && rep.netImpulse) {
    appState.theater.netTriggered = true;
    stadium.goalSystem.applyBallImpact(
      new THREE.Vector3(...rep.netImpulse.point),
      new THREE.Vector3(...rep.netImpulse.vel)
    );
    stadium.triggerCrowdCelebration();
    sfx.playNetSwish(0.8);
  }

  document.getElementById('theater-scrubber').value = String(Math.round((frameIdx / Math.max(1, frames.length - 1)) * 100));
}

// =========================================================================
// Main 60 FPS Render & Physics Loop
// =========================================================================
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const timeSec = now * 0.001;

  // Update Character Creator 3D preview when active
  if (preview3D.active) {
    preview3D.update(dt);
  }

  // Replay Theater Loop
  if (appState.theater.active) {
    const rep = appState.theater.playlist[appState.theater.index];
    if (rep && rep.frames.length > 0) {
      if (appState.theater.playing) {
        appState.theater.frameCursor += dt * 60 * appState.theater.speed;
        if (appState.theater.frameCursor >= rep.frames.length - 1) {
          // Advance automatically in Oldest -> Newest playlist!
          if (appState.theater.index + 1 < appState.theater.playlist.length) {
            loadReplayIntoTheater(appState.theater.index + 1);
          } else {
            // Loop cleanly back to start of replay or playlist
            loadReplayIntoTheater(0);
          }
        } else {
          applyReplayFrame(rep, Math.floor(appState.theater.frameCursor));
        }
      }
      const f = rep.frames[Math.min(rep.frames.length - 1, Math.floor(appState.theater.frameCursor))];
      stadium.updateCamera(dt, new THREE.Vector3(f.bx, f.by, f.bz), timeSec);
    }
    stadium.updateEffects(dt, timeSec);
    stadium.render();
    return;
  }

  // Active Match / Practice Loop
  if ((appState.mode === 'match' || appState.mode === 'practice') && appState.scenario) {
    const sc = appState.scenario;
    shotControls.update(dt); // Infinite screen-edge power charging!

    const carrier = getActiveCarrier();

    // 1. Step 1: High-Camera Live Dribbling + Pull-Back Aim Phase
    if (appState.scenarioPhase === 'aim_pull') {
      const aim = shotControls.getAimState();
      const kb = shotControls.getKeyboardMoveVec();

      let moveX = 0;
      let moveZ = 0;
      let movingNow = false;

      // Real-time dribbling via WASD/Arrows OR Click-on-Grass!
      if (sc.allowDribble && !aim.isDragging && carrier) {
        if (kb.active) {
          appState.dribbleTarget = null;
          stadium.setTargetRing(0, 0, 0x4ade80, false);
          moveX = kb.x;
          moveZ = kb.z;
          movingNow = true;
        } else if (appState.dribbleTarget) {
          const cp = carrier.rig.root.position;
          const dx = appState.dribbleTarget.x - cp.x;
          const dz = appState.dribbleTarget.z - cp.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.35) {
            moveX = dx / dist;
            moveZ = dz / dist;
            movingNow = true;
          } else {
            appState.dribbleTarget = null;
            stadium.setTargetRing(0, 0, 0x4ade80, false);
          }
        }
      }

      if (movingNow && carrier) {
        appState.isDribbling = true;
        appState.hasStartedDribble = true;
        const maxDribbleSpeed = 5.65; // Realistic ball-at-feet speed (harder to just blow past defenders!)
        // Momentum & turning inertia: sharp direction changes briefly slow you like real footwork!
        const targetVx = moveX * maxDribbleSpeed;
        const targetVz = moveZ * maxDribbleSpeed;
        const accel = 1 - Math.exp(-6.4 * dt);
        appState.dribbleVelX = THREE.MathUtils.lerp(appState.dribbleVelX, targetVx, accel);
        appState.dribbleVelZ = THREE.MathUtils.lerp(appState.dribbleVelZ, targetVz, accel);
        const curSpd = Math.hypot(appState.dribbleVelX, appState.dribbleVelZ);

        const cp = carrier.rig.root.position;
        cp.x = Math.max(-32, Math.min(32, cp.x + appState.dribbleVelX * dt));
        cp.z = Math.max(GOAL_Z + 2.2, Math.min(20, cp.z + appState.dribbleVelZ * dt));

        // Smoothly rotate carrier along velocity vector
        const faceDirX = curSpd > 0.3 ? appState.dribbleVelX / curSpd : moveX;
        const faceDirZ = curSpd > 0.3 ? appState.dribbleVelZ / curSpd : moveZ;
        const runYaw = Math.atan2(faceDirX, faceDirZ) + Math.PI;
        const diff = Math.atan2(Math.sin(runYaw - carrier.rig.root.rotation.y), Math.cos(runYaw - carrier.rig.root.rotation.y));
        carrier.rig.root.rotation.y += diff * (1 - Math.exp(-10.5 * dt));
        updatePlayerRig(carrier.rig, dt, { mode: 'run', speed: 8.5 + curSpd * 0.85 });

        // Realistic foot-touch dribble spacing (ball pushes ahead on each touch so defenders can poke it if you run straight at them!)
        const tapCycle = Math.abs(Math.sin(timeSec * 9.5));
        const tapDist = 0.62 + tapCycle * 0.44;
        const targetBX = cp.x + faceDirX * tapDist;
        const targetBZ = cp.z + faceDirZ * tapDist;
        ballPhys.pos.x = THREE.MathUtils.lerp(ballPhys.pos.x, targetBX, 1 - Math.exp(-12 * dt));
        ballPhys.pos.z = THREE.MathUtils.lerp(ballPhys.pos.z, targetBZ, 1 - Math.exp(-12 * dt));
        ballPhys.pos.y = BALL_RADIUS;
        const rollAxis = new THREE.Vector3(faceDirZ, 0, -faceDirX).normalize();
        ballPhys.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(rollAxis, (curSpd / BALL_RADIUS) * dt));
        stadium.syncBall(ballPhys.pos, ballPhys.quat);

        // Glide high camera & baseYaw smoothly along with your dribble!
        stadium.setAimCamera(ballPhys.pos, false);
        shotControls.baseYaw = Math.atan2(0 - ballPhys.pos.x, -(GOAL_Z - ballPhys.pos.z));
      } else if (carrier) {
        appState.isDribbling = false;
        appState.dribbleVelX *= Math.exp(-9 * dt);
        appState.dribbleVelZ *= Math.exp(-9 * dt);
        updatePlayerRig(carrier.rig, dt, aim.isDragging ? { mode: 'windup', power: aim.power } : { mode: 'idle' });
      }

      // Off-the-ball teammates actively make smart attacking runs forward into open space!
      appState.actors.team.forEach((member, idx) => {
        if (idx === appState.activeCarrierIdx) return;
        const mp = member.rig.root.position;
        // Dynamically advance target Z slightly ahead of the ball into attacking space!
        const dynTargetZ = Math.max(GOAL_Z + 7.5, Math.min(member.targetZ, ballPhys.pos.z - 8.5));
        const dx = member.targetX - mp.x;
        const dz = dynTargetZ - mp.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.65) {
          const runSpd = appState.isDribbling ? 5.6 : 2.8;
          mp.x += (dx / d) * Math.min(d, runSpd * dt);
          mp.z += (dz / d) * Math.min(d, runSpd * dt);
          const yaw = Math.atan2(dx, dz) + Math.PI;
          const diff = Math.atan2(Math.sin(yaw - member.rig.root.rotation.y), Math.cos(yaw - member.rig.root.rotation.y));
          member.rig.root.rotation.y += diff * (1 - Math.exp(-9 * dt));
          updatePlayerRig(member.rig, dt, { mode: 'run', speed: appState.isDribbling ? 11.5 : 8.0 });
        } else {
          updatePlayerRig(member.rig, dt, { mode: 'idle' });
        }
      });

      // Aggressive, smart 2-man pressing & lunge-tackling defenders (dribbling actually takes real skill!)
      const defendersActive = sc.allowDribble && carrier && (appState.isDribbling || (appState.hasStartedDribble && !aim.isDragging));
      if (defendersActive) {
        const cp = carrier.rig.root.position;
        const predBallX = ballPhys.pos.x + appState.dribbleVelX * 0.26;
        const predBallZ = ballPhys.pos.z + appState.dribbleVelZ * 0.26;

        // Rank non-wall defenders by distance to pick Primary Presser + Secondary Cover Defender!
        const ranked = appState.actors.defenders
          .filter((def) => !def.data.isWall)
          .map((def) => ({
            def,
            dist: Math.hypot(cp.x - def.rig.root.position.x, cp.z - def.rig.root.position.z),
          }))
          .sort((a, b) => a.dist - b.dist);

        const primaryDef = ranked[0]?.def || null;
        const coverDef = ranked[1]?.def || null;

        for (const def of appState.actors.defenders) {
          if (def.data.isWall) continue;
          const dp = def.rig.root.position;
          const isPrimary = def === primaryDef;
          const isCover = def === coverDef;

          let tx, tz, spd;
          if (isPrimary) {
            // Primary presser anticipates your movement & closes down fast!
            tx = predBallX;
            tz = predBallZ;
            spd = 5.55;
          } else if (isCover) {
            // Cover defender aggressively shuts down the goal-side lane!
            tx = THREE.MathUtils.lerp(predBallX, 0, 0.28);
            tz = Math.max(GOAL_Z + 5.5, predBallZ - 3.0);
            spd = 4.75;
          } else {
            tx = THREE.MathUtils.lerp(def.homeX, cp.x, 0.42);
            tz = Math.max(GOAL_Z + 6.0, Math.min(def.homeZ, cp.z - 4.0));
            spd = 3.9;
          }

          const distToBall = Math.hypot(ballPhys.pos.x - dp.x, ballPhys.pos.z - dp.z);
          // Smart lunge tackle when defender closes inside 1.65m!
          if ((isPrimary || isCover) && distToBall < 1.65 && distToBall > 0.2) {
            const lx = (ballPhys.pos.x - dp.x) / distToBall;
            const lz = (ballPhys.pos.z - dp.z) / distToBall;
            dp.x += lx * Math.min(distToBall, 6.4 * dt);
            dp.z += lz * Math.min(distToBall, 6.4 * dt);
            const yaw = Math.atan2(lx, lz) + Math.PI;
            const diff = Math.atan2(Math.sin(yaw - def.rig.root.rotation.y), Math.cos(yaw - def.rig.root.rotation.y));
            def.rig.root.rotation.y += diff * (1 - Math.exp(-14 * dt));
            updatePlayerRig(def.rig, dt, { mode: 'tackle' });
          } else {
            const dx = tx - dp.x;
            const dz = tz - dp.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.35) {
              dp.x += (dx / d) * Math.min(d, spd * dt);
              dp.z += (dz / d) * Math.min(d, spd * dt);
              const yaw = Math.atan2(dx, dz) + Math.PI;
              const diff = Math.atan2(Math.sin(yaw - def.rig.root.rotation.y), Math.cos(yaw - def.rig.root.rotation.y));
              def.rig.root.rotation.y += diff * (1 - Math.exp(-10 * dt));
              updatePlayerRig(def.rig, dt, { mode: 'run', speed: isPrimary ? 12.2 : 9.8 });
            } else {
              updatePlayerRig(def.rig, dt, { mode: 'idle' });
            }
          }

          // Tighter, realistic tackle reach!
          const postDist = Math.hypot(ballPhys.pos.x - dp.x, ballPhys.pos.z - dp.z);
          if (postDist < 1.08) {
            shotControls.disable();
            appState.dribbleTarget = null;
            appState.isDribbling = false;
            stadium.setTargetRing(0, 0, 0x4ade80, false);
            stadium.updateTeammateRings([]);
            sfx.playKick(0.6, 'normal');
            stadium.spawnGrassSpray(ballPhys.pos, 10, 0.8);
            resolveScenarioOutcome('tackled');
            break;
          }
        }
      } else {
        for (const def of appState.actors.defenders) {
          updatePlayerRig(def.rig, dt, { mode: 'idle' });
        }
      }

      if (appState.actors.gk) {
        updatePlayerRig(appState.actors.gk, dt, { mode: 'gk_ready' });
      }
      refreshTeammateRings(aim.isDragging ? aim.aimYawRad : null);
    }

    // 2. Step 2: Close-Up Grassy Ball-Focus Strike Phase
    if (appState.scenarioPhase === 'strike_focus') {
      if (appState.actors.gk) {
        updatePlayerRig(appState.actors.gk, dt, { mode: 'gk_ready' });
      }
      if (sc.isMovingBall) {
        appState.movingBallElapsed += dt;
        const u = appState.movingBallElapsed / sc.movingPath.duration;
        const bobY = sc.ballPos.y + Math.sin(u * Math.PI) * 0.16;
        ballPhys.place(sc.ballPos.x, bobY, sc.ballPos.z);
        ballPhys.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dt * 6));
        stadium.syncBall(ballPhys.pos, ballPhys.quat);
        shotControls.updateVolleyMeter(true, u, sc.movingPath.sweetMin, sc.movingPath.sweetMax);

        if (u >= 0.99) {
          shotControls.disable();
          shotControls.updateVolleyMeter(false, 0);
          if (carrier) carrier.rig.root.visible = true;
          stadium.setAimCamera(ballPhys.pos, false);
          resolveScenarioOutcome('miss');
        }
      }
    }

    // 3. Athletic Run-Up -> Plant Foot & Cock Leg -> Explosive Boot-to-Ball Impact -> Launch on Exact Contact!
    if (appState.scenarioPhase === 'pre_strike_exit') {
      appState.preStrikeTimer -= dt;
      const elapsed = appState.preStrikeDuration - appState.preStrikeTimer;
      const u = Math.max(0, Math.min(1, elapsed / appState.preStrikeDuration));
      // Reach plant spot right around u = 0.78, then plant firmly while whipping boot through the ball!
      const moveU = Math.min(1, u / 0.82);
      const easeU = moveU * moveU * (3 - 2 * moveU);
      const pWind = appState.pendingStrike ? appState.pendingStrike.power : 0.75;

      if (carrier) {
        carrier.rig.root.position.lerpVectors(
          appState.playerRunStart,
          appState.playerStrikeSpot,
          easeU
        );
        if (u < 0.50) {
          updatePlayerRig(carrier.rig, dt, { mode: 'run', speed: 13.5 });
        } else if (u < 0.78) {
          updatePlayerRig(carrier.rig, dt, { mode: 'windup', power: pWind });
        } else {
          // Explosive downswing from u = 0.78 -> 1.00 so boot connects squarely with ball right at launch!
          const impactU = (u - 0.78) / 0.22;
          updatePlayerRig(carrier.rig, dt, { mode: 'kick_impact', progress: impactU });
        }
      }
      if (appState.actors.gk) {
        updatePlayerRig(appState.actors.gk, dt, { mode: 'gk_ready' });
      }
      if (appState.preStrikeTimer <= 0) {
        executeBallStrike();
      }
    }

    // 4. Fixed-Timestep 120Hz Ball Flight, Multi-Teammate Through-Ball Sprint AI & Smooth Motion
    if (appState.scenarioPhase === 'flight' || appState.scenarioPhase === 'teammate_shot' || appState.scenarioPhase === 'resolved') {
      const fixedStep = 1 / 120;
      appState.physicsAccum = Math.min(0.06, appState.physicsAccum + dt);
      while (appState.physicsAccum >= fixedStep) {
        ballPhys.step(fixedStep, {
          onBounce: (pos, spd) => {
            if (spd > 2.2) stadium.spawnGrassSpray(pos, 7, 0.5);
          },
          onPostHit: (intensity) => {
            sfx.playPostClang(intensity);
          },
          onGoalScored: (pos, vel) => {
            const scoredByUser = appState.activeCarrierIdx === 0;
            const assistedByUser = !scoredByUser && appState.lastPasserIdx === 0;
            resolveScenarioOutcome(assistedByUser ? 'assist_goal' : 'goal');
          },
          onNetHit: (pos, vel) => {
            stadium.goalSystem.applyBallImpact(pos, vel);
            sfx.playNetSwish(Math.min(1, vel.length() / 26));
            if (!appState.recording.netImpulse) {
              appState.recording.netImpulse = {
                point: [pos.x, pos.y, pos.z],
                vel: [vel.x, vel.y, vel.z],
              };
            }
          },
          onCheckEntities: checkEntityCollisions,
        });
        appState.physicsAccum -= fixedStep;
        if (appState.scenarioPhase === 'aim_pull') break; // Ball was received in a build-up pass!
      }

      stadium.syncBall(ballPhys.pos, ballPhys.quat);
      if (ballPhys.vel.length() > 3.5 && !ballPhys.inGoal && appState.scenarioPhase !== 'aim_pull') {
        stadium.pushBallTrail(ballPhys.pos);
      }

      // Dynamic Multi-Teammate Through-Ball Sprinting AI!!
      // The teammate closest to the ball's predicted landing/path sprints flat-out to intercept it!
      let bestChaserIdx = -1;
      let bestChaserScore = 999;
      if (appState.scenarioPhase === 'flight') {
        appState.actors.team.forEach((member, idx) => {
          if (idx === appState.activeCarrierIdx) return;
          const mp = member.rig.root.position;
          const predX = ballPhys.pos.x + ballPhys.vel.x * 0.55;
          const predZ = ballPhys.pos.z + ballPhys.vel.z * 0.55;
          const score = Math.hypot(predX - mp.x, predZ - mp.z);
          if (score < bestChaserScore) {
            bestChaserScore = score;
            bestChaserIdx = idx;
          }
        });
      }

      appState.actors.team.forEach((member, idx) => {
        const mp = member.rig.root.position;
        if (idx === appState.activeCarrierIdx) {
          if (ballPhys.inGoal) {
            updatePlayerRig(member.rig, dt, { mode: 'celebrate' });
          } else if (member.kickTimer > 0 && member.kickTimer < 1) {
            member.kickTimer = Math.min(1, member.kickTimer + dt * 2.6);
            updatePlayerRig(member.rig, dt, { mode: 'kick', progress: member.kickTimer });
          } else if (appState.kickAnimTimer > 0 && appState.kickAnimTimer < 1) {
            appState.kickAnimTimer = Math.min(1, appState.kickAnimTimer + dt * 2.1);
            updatePlayerRig(member.rig, dt, { mode: 'kick_follow', progress: appState.kickAnimTimer });
          } else {
            updatePlayerRig(member.rig, dt, { mode: 'idle' });
          }
          return;
        }

        if (ballPhys.inGoal) {
          updatePlayerRig(member.rig, dt, { mode: 'celebrate' });
          return;
        }

        if (idx === bestChaserIdx && appState.scenarioPhase === 'flight') {
          // Sprint flat-out to intercept the through ball!!
          const distNow = Math.hypot(ballPhys.pos.x - mp.x, ballPhys.pos.z - mp.z);
          const lookAhead = Math.min(0.75, distNow / 15.0);
          const tx = Math.max(-30, Math.min(30, ballPhys.pos.x + ballPhys.vel.x * lookAhead));
          const tz = Math.max(GOAL_Z + 1.5, Math.min(18, ballPhys.pos.z + ballPhys.vel.z * lookAhead));
          const dx = tx - mp.x;
          const dz = tz - mp.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.15) {
            const sprintSpeed = 9.5;
            mp.x += (dx / d) * Math.min(d, sprintSpeed * dt);
            mp.z += (dz / d) * Math.min(d, sprintSpeed * dt);
            const runYaw = Math.atan2(dx, dz) + Math.PI;
            const diff = Math.atan2(Math.sin(runYaw - member.rig.root.rotation.y), Math.cos(runYaw - member.rig.root.rotation.y));
            member.rig.root.rotation.y += diff * (1 - Math.exp(-12 * dt));
            updatePlayerRig(member.rig, dt, { mode: 'run', speed: 14.2 });
          }
        } else {
          // Supporting teammates make intelligent forward runs into space!
          const dx = member.targetX - mp.x;
          const dz = member.targetZ - mp.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.5) {
            mp.x += (dx / d) * Math.min(d, 5.2 * dt);
            mp.z += (dz / d) * Math.min(d, 5.2 * dt);
            const yaw = Math.atan2(dx, dz) + Math.PI;
            const diff = Math.atan2(Math.sin(yaw - member.rig.root.rotation.y), Math.cos(yaw - member.rig.root.rotation.y));
            member.rig.root.rotation.y += diff * (1 - Math.exp(-9 * dt));
            updatePlayerRig(member.rig, dt, { mode: 'run', speed: 10.5 });
          } else {
            updatePlayerRig(member.rig, dt, { mode: 'idle' });
          }
        }
      });

      // Non-wall Defenders actively track play
      for (const def of appState.actors.defenders) {
        if (def.data.isWall) {
          updatePlayerRig(def.rig, dt, { mode: 'idle' });
          continue;
        }
        const dp = def.rig.root.position;
        const dx = ballPhys.pos.x - dp.x;
        const dz = ballPhys.pos.z - dp.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.4 && !ballPhys.inGoal) {
          const defSpd = 3.8;
          dp.x += (dx / d) * defSpd * dt;
          dp.z += (dz / d) * defSpd * dt;
          const dyaw = Math.atan2(dx, dz) + Math.PI;
          const diff = Math.atan2(Math.sin(dyaw - def.rig.root.rotation.y), Math.cos(dyaw - def.rig.root.rotation.y));
          def.rig.root.rotation.y += diff * (1 - Math.exp(-8 * dt));
          updatePlayerRig(def.rig, dt, { mode: 'run', speed: 9.5 });
        } else {
          updatePlayerRig(def.rig, dt, { mode: 'idle' });
        }
      }

      // Goalkeeper smooth springy dive animation
      if (appState.actors.gk) {
        if (appState.gkDiveState) {
          const d = appState.gkDiveState;
          d.progress = Math.min(1, d.progress + dt / d.duration);
          const ease = 1 - Math.pow(1 - d.progress, 3);
          appState.actors.gk.root.position.x = THREE.MathUtils.lerp(d.startX, d.targetX, ease);
          updatePlayerRig(appState.actors.gk, dt, { mode: 'gk_dive', diveDir: d.diveDir, progress: d.progress });
        } else {
          updatePlayerRig(appState.actors.gk, dt, { mode: 'gk_ready' });
        }
      }

      // Record frame for Replay System!
      captureReplayFrame();

      // Detect Out-of-Bounds / Missed Shot (give chasing teammate time to sprint onto a weighted through ball!)
      if (appState.scenarioPhase === 'flight' || appState.scenarioPhase === 'teammate_shot') {
        const tmChasing = Boolean(
          bestChaserIdx !== -1 &&
          bestChaserScore < 16 &&
          ballPhys.pos.z > GOAL_Z &&
          Math.abs(ballPhys.pos.x) < 33 &&
          ballPhys.flightTime < 4.5
        );
        const outBack = ballPhys.pos.z < GOAL_Z - 3.8 && !ballPhys.inGoal;
        const outWide = Math.abs(ballPhys.pos.x) > 36;
        const stopped = !tmChasing && ballPhys.flightTime > 1.3 && ballPhys.vel.length() < 0.75;
        const tooLong = ballPhys.flightTime > (tmChasing ? 5.2 : 4.2);
        if (outBack || outWide || stopped || tooLong) {
          resolveScenarioOutcome('miss');
        }
      }

      // Countdown to next scenario or Post-Goal Replay Save prompt
      if (appState.scenarioPhase === 'resolved' && appState.resolveTimer > 0) {
        appState.resolveTimer -= dt;
        if (appState.resolveTimer <= 0) {
          if (appState.pendingGoalOutcome) {
            openPostGoalReplayPrompt();
          } else {
            advanceAfterScenario();
          }
        }
      }
    }

    stadium.updateCamera(dt, ballPhys.pos, timeSec);
    if (appState.scenarioPhase === 'strike_focus') {
      stadium.camera.updateMatrixWorld();
      const metrics = stadium.getBallScreenMetrics(ballPhys.pos);
      shotControls.renderStrikeOverlay(metrics);
    }
  } else {
    // Gentle scenic camera drift behind Hub/Menus
    stadium.cameraDesiredPos.set(Math.sin(timeSec * 0.14) * 14, 7.5, -18);
    stadium.cameraTarget.set(0, 1.5, GOAL_Z);
    stadium.updateCamera(dt, ballPhys.pos, timeSec);
  }

  stadium.updateEffects(dt, timeSec);
  stadium.render();
}

// =========================================================================
// Boot Application
// =========================================================================
window.addEventListener('resize', () => {
  stadium.resize();
  preview3D.resize();
});

async function boot() {
  appState.replays = await getAllReplaysOldestFirst();
  document.getElementById('nav-replay-count').textContent = String(appState.replays.length);

  const savedCareer = await loadCareerState();
  if (savedCareer) {
    appState.career = savedCareer;
    shotControls.setDominantFoot(savedCareer.appearance.dominantFoot);
    showScreen(savedCareer.phase === 'transfers' ? 'transfers' : 'hub');
  } else {
    openCreator(null);
  }

  requestAnimationFrame(animate);
}

boot();
