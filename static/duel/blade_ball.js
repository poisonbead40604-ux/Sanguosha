// =========================================================================
// BLADE BALL (Top-Down Roblox-Style Homing Deflect & High-CPS Clash Arena)
// Features:
//   - Top-down glowing neon circular arena with cyber-katana fighters
//   - Homing energy ball that locks onto a target & accelerates every deflect
//   - Parry timing + whiff cooldown + CLOSE-RANGE CLASH MODE (raw CPS duel!)
//   - Exact Bot CPS Tiers: Easy = 4 CPS, Medium = 7 CPS, Hard = 13 CPS!
//   - Dash (Shift/Q) + Curve Slash Ability (E / Right-Click)
//   - Supports vs AI, Local 2P Same Device, and Online Room Code!
// =========================================================================
import { sfx } from './sfx.js';

const W = 1560;
const H = 960;
const CX = W / 2;
const CY = H / 2;
const ARENA_R = 456;
const PLAYER_R = 20;
const BALL_R = 15;
const ROUNDS_TO_WIN = 5;

const BOT_PROFILES = {
  easy: {
    label: 'Easy · 4 CPS',
    cps: 4,
    moveSpeed: 235,
    missChanceBase: 0.12,
    highSpeedPenalty: 0.22,
    rushClash: false,
    useAbilityChance: 0.04,
    useDashChance: 0.008,
  },
  medium: {
    label: 'Medium · 7 CPS',
    cps: 7,
    moveSpeed: 305,
    missChanceBase: 0.035,
    highSpeedPenalty: 0.09,
    rushClash: true,
    useAbilityChance: 0.12,
    useDashChance: 0.02,
  },
  hard: {
    label: 'Hard · 13 CPS',
    cps: 13,
    moveSpeed: 380,
    missChanceBase: 0.005,
    highSpeedPenalty: 0.02,
    rushClash: true,
    useAbilityChance: 0.24,
    useDashChance: 0.045,
  },
  extreme: {
    label: 'Extreme · 25 CPS',
    cps: 25,
    moveSpeed: 445,
    missChanceBase: 0.0,
    highSpeedPenalty: 0.0,
    rushClash: true,
    useAbilityChance: 0.36,
    useDashChance: 0.08,
  },
};

export class BladeBallGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.width = W;
    this.height = H;
    this.scores = [0, 0];
    this.state = 'round_intro'; // 'round_intro' | 'play' | 'elim_pause' | 'over'
    this.stateTimer = 0.85;
    const baseDiff = BOT_PROFILES[ctx.botDifficulty] || BOT_PROFILES.medium;
    this.botDiff = { ...baseDiff };
    if (ctx.botDifficulty === 'extreme') {
      const customCps = Math.max(1, Math.min(100, Number(ctx.extremeCps) || 25));
      this.botDiff.cps = customCps;
      this.botDiff.label = `Extreme · ${customCps} CPS`;
    }

    this.players = [this._makeFighter(0), this._makeFighter(1)];
    this.ball = this._makeBall();
    this.keys = {};
    this.mouseX = CX;
    this.mouseY = CY;
    this.syncAccum = 0;

    // Juice & visual effects
    this.slashes = [];
    this.sparks = [];
    this.shockwaves = [];
    this.ballTrail = [];
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.hitStop = 0;
    this.clashCount = 0;
    this.inClash = false;
    this.lastDeflectTime = 0;
    this.roundNum = 1;

    this._resetRound(Math.random() < 0.5 ? 0 : 1);
  }

  _makeFighter(seat) {
    return {
      seat,
      x: seat === 0 ? CX - 280 : CX + 280,
      y: CY,
      vx: 0,
      vy: 0,
      facing: seat === 0 ? 0 : Math.PI,
      alive: true,
      parryCooldown: 0,
      parryWindow: 0, // Active parry glow frames
      slashAnim: 0,
      dashCooldown: 0,
      dashTimer: 0,
      dashDirX: 0,
      dashDirY: 0,
      abilityCooldown: 0,
      curveArmed: false,
      clickTimes: [], // Timestamps in sec for real live CPS readout!
      // Bot-only exact CPS timer
      botClickLock: 0,
      botStrafeDir: seat === 0 ? 1 : -1,
      botStrafeTimer: 0,
      // Online remote input cache
      remKeys: { u: 0, d: 0, l: 0, r: 0 },
    };
  }

  _makeBall() {
    return {
      x: CX,
      y: CY,
      vx: 0,
      vy: 0,
      speed: 315,
      target: 0,
      lastDeflector: -1,
      deflects: 0,
      curveSpin: 0,
      curveTimer: 0,
      glowColor: '#ef4444',
    };
  }

  setExtremeCps(cps) {
    if (this.ctx.botDifficulty !== 'extreme') return;
    const clamped = Math.max(1, Math.min(100, Number(cps) || 25));
    this.botDiff.cps = clamped;
    this.botDiff.label = `Extreme · ${clamped} CPS`;
    const bot = this.players[1];
    if (bot) bot.botClickLock = Math.min(bot.botClickLock, 1 / clamped);
  }

  getControlsHint() {
    if (this.ctx.playMode === 'local') {
      return 'P1 Blue: WASD + F/Space (Parry) + Q (Dash) + E (Curve)  |  P2 Red: Arrows + Enter (Parry) + Shift (Dash) + / (Curve)';
    }
    const botInfo = this.ctx.playMode === 'ai' ? ` vs ${this.botDiff.label}` : '';
    return `Move: WASD/Arrows • Parry: Left-Click or F/Space • Dash: Shift/Q • Curve Slash: Right-Click or E${botInfo} • First to ${ROUNDS_TO_WIN}!`;
  }

  _isAuthoritative() {
    return this.ctx.playMode !== 'online' || this.ctx.mySeat === 0;
  }

  _resetRound(firstTarget) {
    this.players[0] = this._makeFighter(0);
    this.players[1] = this._makeFighter(1);
    this.ball = this._makeBall();
    this.ball.target = firstTarget;
    const tgt = this.players[firstTarget];
    const ang = Math.atan2(tgt.y - CY, tgt.x - CX);
    this.ball.vx = Math.cos(ang) * this.ball.speed;
    this.ball.vy = Math.sin(ang) * this.ball.speed;
    this.ballTrail = [];
    this.slashes = [];
    this.shockwaves = [];
    this.clashCount = 0;
    this.inClash = false;
    this.state = 'round_intro';
    this.stateTimer = 0.72;
    this.ctx.onScore(this.scores[0], this.scores[1]);
    this.ctx.onStatus(`Round ${this.roundNum} — Get ready to parry!`);
  }

  _recordClick(p) {
    const now = performance.now() * 0.001;
    p.clickTimes.push(now);
    while (p.clickTimes.length && now - p.clickTimes[0] > 1.0) {
      p.clickTimes.shift();
    }
  }

  _getLiveCps(p) {
    const now = performance.now() * 0.001;
    while (p.clickTimes.length && now - p.clickTimes[0] > 1.0) {
      p.clickTimes.shift();
    }
    return p.clickTimes.length;
  }

  _getParryRadius() {
    // Generous Roblox Blade Ball parry hitbox (148px base -> up to 235px at blazing speeds!)
    return Math.min(235, 148 + Math.max(0, this.ball.speed - 315) * 0.068);
  }

  _attemptParry(seat, isBot = false) {
    if (this.state !== 'play') return;
    const p = this.players[seat];
    if (!p || !p.alive) return;

    this._recordClick(p);

    // If on whiff cooldown, ignore
    if (p.parryCooldown > 0) {
      if (!isBot) sfx.bladeWhiff();
      return;
    }

    const b = this.ball;
    const dist = Math.hypot(b.x - p.x, b.y - p.y);
    const parryR = this._getParryRadius();

    // Instant deflect if ball is already targeting this player inside the generous parry hitbox!
    if (b.target === seat && dist <= parryR) {
      this._executeDeflect(seat);
    } else {
      // Activate a forgiving 0.20s active parry shield window (like real Roblox Blade Ball!)
      // If the ball enters your hitbox during this swing, it STILL deflects cleanly!
      p.parryWindow = 0.20;
      p.slashAnim = 0.20;
      const aimAng = Math.atan2(b.y - p.y, b.x - p.x);
      p.facing = aimAng;
      this.slashes.push({
        x: p.x, y: p.y, ang: aimAng,
        color: seat === 0 ? 'rgba(56, 189, 248, 0.55)' : 'rgba(251, 113, 133, 0.55)',
        r: 68, life: 0.18, maxLife: 0.18,
      });
      if (!isBot) sfx.bladeDash();
    }
  }

  _executeDeflect(seat) {
    const p = this.players[seat];
    const opp = this.players[1 - seat];
    const b = this.ball;
    const now = performance.now() * 0.001;

    b.deflects++;
    b.lastDeflector = seat;
    b.target = 1 - seat;

    // Speed ramps up just like Roblox Blade Ball!
    const isCurve = p.curveArmed;
    p.curveArmed = false;

    const speedBoost = isCurve ? 1.13 : 1.078;
    const flatAdd = isCurve ? 48 : 26;
    b.speed = Math.min(1760, b.speed * speedBoost + flatAdd);

    // Detect close-range CLASH!
    const playerDist = Math.hypot(opp.x - p.x, opp.y - p.y);
    if (playerDist < 260 && now - this.lastDeflectTime < 0.48) {
      this.clashCount++;
      if (this.clashCount >= 2) this.inClash = true;
    } else {
      this.clashCount = Math.max(0, this.clashCount - 1);
      if (this.clashCount === 0) this.inClash = false;
    }
    this.lastDeflectTime = now;

    // Launch direction toward opponent (with optional sharp curve if Curve Slash armed!)
    const toOppAng = Math.atan2(opp.y - b.y, opp.x - b.x);
    let launchAng = toOppAng;
    if (isCurve) {
      const curveSign = Math.random() < 0.5 ? 1 : -1;
      launchAng += curveSign * 0.92;
      b.curveSpin = -curveSign * 5.2;
      b.curveTimer = 0.34;
      sfx.bladeCurve();
    } else {
      // Slight lateral angle from player movement so strafing curves shots subtly
      const moveAngBias = (p.vx * -Math.sin(toOppAng) + p.vy * Math.cos(toOppAng)) * 0.00075;
      launchAng += Math.max(-0.35, Math.min(0.35, moveAngBias));
      b.curveSpin = 0;
      b.curveTimer = 0;
      sfx.bladeParry(this.inClash ? this.clashCount : Math.min(8, b.deflects * 0.5));
    }

    b.vx = Math.cos(launchAng) * b.speed;
    b.vy = Math.sin(launchAng) * b.speed;

    // Push ball slightly out of player center so it visually clears the blade cleanly
    const clearDist = Math.max(PLAYER_R + BALL_R + 4, Math.hypot(b.x - p.x, b.y - p.y));
    if (Math.hypot(b.x - p.x, b.y - p.y) < PLAYER_R + BALL_R + 2) {
      b.x = p.x + Math.cos(toOppAng) * clearDist;
      b.y = p.y + Math.sin(toOppAng) * clearDist;
    }

    // Successful deflect resets parry cooldown & active window immediately (essential for clashes!)
    p.parryCooldown = 0;
    p.parryWindow = 0;
    p.slashAnim = 0.22;
    p.facing = toOppAng;

    // Visual slash crescent, shockwave, sparks & crisp micro hit-stop!
    const col = isCurve ? '#c084fc' : (seat === 0 ? '#38bdf8' : '#fb7185');
    this.slashes.push({
      x: p.x, y: p.y, ang: toOppAng,
      color: col,
      r: isCurve ? 66 : (this.inClash ? 62 : 54),
      life: 0.22, maxLife: 0.22,
    });
    this.shockwaves.push({
      x: b.x, y: b.y,
      r: 14, maxR: this.inClash ? 92 : 68,
      color: isCurve ? '#c084fc' : (this.inClash ? '#fde047' : col),
      life: 0.24, maxLife: 0.24,
    });
    this._spawnSparks(b.x, b.y, isCurve ? '#e879f9' : (this.inClash ? '#fde047' : col), this.inClash ? 14 : 9);

    this.shakeTime = this.inClash ? 0.11 : 0.07;
    this.shakeMag = Math.min(11, 3 + b.deflects * 0.45 + (this.inClash ? 3 : 0));
    this.hitStop = this.inClash ? 0.016 : 0.028;

    const spdKmh = Math.round(b.speed * 0.22);
    if (this.inClash) {
      this.ctx.onStatus(`⚡ CLASH x${this.clashCount}! (${spdKmh} km/h) — SPAM CLICK!`);
    } else {
      this.ctx.onStatus(`Deflects: ${b.deflects} • Ball Speed: ${spdKmh} km/h`);
    }
  }

  _triggerDash(seat) {
    if (this.state !== 'play') return;
    const p = this.players[seat];
    if (!p || !p.alive || p.dashCooldown > 0) return;

    let dx = p.vx;
    let dy = p.vy;
    const len = Math.hypot(dx, dy);
    if (len > 10) {
      dx /= len; dy /= len;
    } else {
      dx = Math.cos(p.facing);
      dy = Math.sin(p.facing);
    }
    p.dashDirX = dx;
    p.dashDirY = dy;
    p.dashTimer = 0.16;
    p.dashCooldown = 2.1;
    sfx.bladeDash();
    this._spawnSparks(p.x, p.y, seat === 0 ? '#7dd3fc' : '#fda4af', 6);
  }

  _triggerCurveAbility(seat) {
    if (this.state !== 'play') return;
    const p = this.players[seat];
    if (!p || !p.alive || p.abilityCooldown > 0) return;
    p.curveArmed = true;
    p.abilityCooldown = 6.5;
    sfx.bladeCurve();
    this.shockwaves.push({
      x: p.x, y: p.y, r: 16, maxR: 60, color: '#c084fc', life: 0.25, maxLife: 0.25,
    });
    // If ball is already inside parry radius, immediately fire Curve Parry!
    if (this.ball.target === seat && Math.hypot(this.ball.x - p.x, this.ball.y - p.y) <= this._getParryRadius()) {
      this._executeDeflect(seat);
    }
  }

  _spawnSparks(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 260;
      this.sparks.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        r: 2 + Math.random() * 2.5,
        life: 0.24 + Math.random() * 0.22,
      });
    }
  }

  // Inputs
  onPointerMove(x, y) {
    this.mouseX = x;
    this.mouseY = y;
  }

  onPointerDown(x, y, button = 0) {
    this.mouseX = x;
    this.mouseY = y;
    if (this.ctx.playMode === 'online' && !this._isAuthoritative()) {
      this.ctx.sendEvent('bb_act', { act: button === 2 ? 'curve' : 'parry' }, false);
      return;
    }
    const seat = this.ctx.playMode === 'local' ? 0 : (this.ctx.playMode === 'ai' ? 0 : this.ctx.mySeat);
    if (button === 2) this._triggerCurveAbility(seat);
    else this._attemptParry(seat, false);
  }

  onPointerUp() {}

  onKeyChange(key, down) {
    const k = key.toLowerCase();
    const wasDown = !!this.keys[k];
    this.keys[k] = down;
    if (!down || wasDown) return;

    if (this.ctx.playMode === 'online' && !this._isAuthoritative()) {
      if (k === ' ' || k === 'f') this.ctx.sendEvent('bb_act', { act: 'parry' }, false);
      else if (k === 'shift' || k === 'q') this.ctx.sendEvent('bb_act', { act: 'dash' }, false);
      else if (k === 'e') this.ctx.sendEvent('bb_act', { act: 'curve' }, false);
      return;
    }

    if (this.ctx.playMode === 'local') {
      if (k === 'f' || k === ' ') this._attemptParry(0, false);
      else if (k === 'q') this._triggerDash(0);
      else if (k === 'e') this._triggerCurveAbility(0);
      else if (k === 'enter' || k === '/') this._attemptParry(1, false);
      else if (k === 'shift') this._triggerDash(1);
      else if (k === '.') this._triggerCurveAbility(1);
    } else {
      if (k === ' ' || k === 'f') this._attemptParry(0, false);
      else if (k === 'shift' || k === 'q') this._triggerDash(0);
      else if (k === 'e') this._triggerCurveAbility(0);
    }
  }

  onNetEvent(kind, data) {
    if (kind === 'bb_in' && this._isAuthoritative()) {
      this.players[1].remKeys = data;
    } else if (kind === 'bb_act' && this._isAuthoritative()) {
      if (data.act === 'parry') this._attemptParry(1, false);
      else if (data.act === 'dash') this._triggerDash(1);
      else if (data.act === 'curve') this._triggerCurveAbility(1);
    } else if (kind === 'bb_snap' && !this._isAuthoritative()) {
      this.ball.x = data.bx; this.ball.y = data.by;
      this.ball.vx = data.bvx; this.ball.vy = data.bvy;
      this.ball.speed = data.bspd;
      this.ball.target = data.btgt;
      this.ball.deflects = data.bdef;
      this.inClash = !!data.clash;
      this.clashCount = data.cc || 0;
      for (let i = 0; i < 2; i++) {
        const ps = data.ps[i];
        this.players[i].x = ps[0];
        this.players[i].y = ps[1];
        this.players[i].alive = !!ps[2];
        this.players[i].parryCooldown = ps[3];
        this.players[i].curveArmed = !!ps[4];
      }
      if (data.s0 !== this.scores[0] || data.s1 !== this.scores[1]) {
        this.scores = [data.s0, data.s1];
        this.ctx.onScore(data.s0, data.s1);
        sfx.bladeElim();
      }
    }
  }

  _updateBotAI(dt) {
    const bot = this.players[1];
    const hu = this.players[0];
    const b = this.ball;
    const cfg = this.botDiff;
    if (!bot.alive) return;

    bot.botClickLock = Math.max(0, bot.botClickLock - dt);
    bot.botStrafeTimer -= dt;
    if (bot.botStrafeTimer <= 0) {
      bot.botStrafeTimer = 0.65 + Math.random() * 0.9;
      bot.botStrafeDir = Math.random() < 0.5 ? 1 : -1;
    }

    // 1. Movement strategy based on difficulty
    const dxHu = hu.x - bot.x;
    const dyHu = hu.y - bot.y;
    const distHu = Math.hypot(dxHu, dyHu) || 1;

    // Easy keeps wide open spacing; Medium/Hard/Extreme actively close in to pressure & force CPS clashes!
    let desiredDist = cfg.rushClash ? (cfg.cps >= 18 ? 92 : (cfg.cps >= 13 ? 130 : 210)) : 340;
    if (b.target === 1 && b.speed > 860 && cfg.cps < 10) desiredDist += 65;

    let moveX = 0;
    let moveY = 0;
    const nx = dxHu / distHu;
    const ny = dyHu / distHu;

    if (distHu > desiredDist + 24) {
      moveX += nx;
      moveY += ny;
    } else if (distHu < desiredDist - 24) {
      moveX -= nx * 0.8;
      moveY -= ny * 0.8;
    }
    // Orbit strafe around player for natural Roblox movement
    moveX += -ny * bot.botStrafeDir * 0.72;
    moveY += nx * bot.botStrafeDir * 0.72;

    // Pull gently away from arena outer edge
    const fromCenter = Math.hypot(bot.x - CX, bot.y - CY);
    if (fromCenter > ARENA_R - 72) {
      moveX += ((CX - bot.x) / fromCenter) * 1.1;
      moveY += ((CY - bot.y) / fromCenter) * 1.1;
    }

    const mLen = Math.hypot(moveX, moveY) || 1;
    bot.vx = (moveX / mLen) * cfg.moveSpeed;
    bot.vy = (moveY / mLen) * cfg.moveSpeed;

    // Occasional Dash to close gap into clash (Medium & Hard)
    if (bot.dashCooldown <= 0 && cfg.rushClash && distHu > 250 && Math.random() < cfg.useDashChance) {
      this._triggerDash(1);
    }

    // 2. Exact CPS-limited Parry & Clash Clicking (supports custom 1–100 CPS Extreme Bot!)
    const distBall = Math.hypot(b.x - bot.x, b.y - bot.y);
    const parryR = this._getParryRadius();
    const isExtreme = this.ctx.botDifficulty === 'extreme';
    const interval = 1 / Math.max(1, cfg.cps);

    // Allow multiple clicks per 60Hz frame when custom CPS > 60 so 80-100 CPS feels genuinely real!
    let clickBudget = isExtreme ? Math.min(4, Math.ceil(cfg.cps * dt) + 1) : 1;
    while (b.target === 1 && bot.botClickLock <= 0 && clickBudget-- > 0) {
      const curDist = Math.hypot(b.x - bot.x, b.y - bot.y);
      const timeToHit = Math.max(0, (curDist - PLAYER_R - BALL_R) / Math.max(120, b.speed));
      const inWindow = curDist <= parryR * (isExtreme ? 0.99 : 0.96) || timeToHit < (isExtreme ? 0.095 : 0.085);
      if (!inWindow) break;

      const jitter = isExtreme ? 1.0 : (0.94 + Math.random() * 0.12);
      bot.botClickLock += interval * jitter;

      if (bot.abilityCooldown <= 0 && !this.inClash && Math.random() < cfg.useAbilityChance) {
        this._triggerCurveAbility(1);
      }

      const speedFactor = Math.max(0, (b.speed - 520) / 700);
      const failProb = cfg.missChanceBase + speedFactor * cfg.highSpeedPenalty;
      if (failProb > 0 && Math.random() < failProb && curDist > PLAYER_R + BALL_R + 18) {
        bot.botClickLock = interval * 0.72;
      } else {
        this._attemptParry(1, true);
      }
    }
  }

  _applyFighterMove(p, mx, my, speed, dt) {
    if (!p.alive) return;
    p.parryCooldown = Math.max(0, p.parryCooldown - dt);
    if (p.parryWindow > 0) {
      p.parryWindow = Math.max(0, p.parryWindow - dt);
      // If active parry window expired without hitting the ball -> brief fair whiff cooldown!
      if (p.parryWindow === 0) {
        p.parryCooldown = 0.34;
        sfx.bladeWhiff();
      }
    }
    p.slashAnim = Math.max(0, p.slashAnim - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.abilityCooldown = Math.max(0, p.abilityCooldown - dt);

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = p.dashDirX * 820;
      p.vy = p.dashDirY * 820;
    } else if (mx !== null) {
      const len = Math.hypot(mx, my);
      if (len > 0) {
        p.vx = (mx / len) * speed;
        p.vy = (my / len) * speed;
      } else {
        p.vx *= Math.exp(-14 * dt);
        p.vy *= Math.exp(-14 * dt);
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Keep inside circular neon arena
    const dx = p.x - CX;
    const dy = p.y - CY;
    const d = Math.hypot(dx, dy);
    const maxR = ARENA_R - PLAYER_R - 4;
    if (d > maxR) {
      p.x = CX + (dx / d) * maxR;
      p.y = CY + (dy / d) * maxR;
    }

    // Face the ball smoothly when not mid-slash
    if (p.slashAnim <= 0) {
      p.facing = Math.atan2(this.ball.y - p.y, this.ball.x - p.x);
    }
  }

  update(dt) {
    // Update VFX
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].life -= dt;
      if (this.shockwaves[i].life <= 0) this.shockwaves.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.exp(-4.5 * dt);
      s.vy *= Math.exp(-4.5 * dt);
      s.life -= dt;
      if (s.life <= 0) this.sparks.splice(i, 1);
    }
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);

    if (this.state === 'over') return;

    // Online guest sends movement keys at 35Hz
    if (this.ctx.playMode === 'online' && !this._isAuthoritative()) {
      this.syncAccum += dt;
      if (this.syncAccum >= 0.028) {
        this.syncAccum = 0;
        this.ctx.sendEvent('bb_in', {
          u: this.keys['w'] || this.keys['arrowup'] ? 1 : 0,
          d: this.keys['s'] || this.keys['arrowdown'] ? 1 : 0,
          l: this.keys['a'] || this.keys['arrowleft'] ? 1 : 0,
          r: this.keys['d'] || this.keys['arrowright'] ? 1 : 0,
        }, false);
      }
      this.ball.x += this.ball.vx * dt;
      this.ball.y += this.ball.vy * dt;
      return;
    }

    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      return;
    }

    if (this.state === 'round_intro') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = 'play';
        const tgtName = this.ball.target === 0 ? this.ctx.p1Name : this.ctx.p2Name;
        this.ctx.onStatus(`Ball locked onto ${tgtName}! Click or press F/Space to parry!`);
      }
      return;
    }

    if (this.state === 'elim_pause') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (this.scores[0] >= ROUNDS_TO_WIN || this.scores[1] >= ROUNDS_TO_WIN) {
          this.state = 'over';
          const winner = this.scores[0] >= ROUNDS_TO_WIN ? 0 : 1;
          sfx.win();
          this.ctx.onGameOver(winner, `Final Rounds: ${this.scores[0]} — ${this.scores[1]}`);
          return;
        }
        this.roundNum++;
        this._resetRound(this.roundNum % 2);
      }
      return;
    }

    // 1. Fighter movement
    const p1Speed = 335;
    const p1mx = (this.keys['d'] || (this.ctx.playMode !== 'local' && this.keys['arrowright']) ? 1 : 0)
               - (this.keys['a'] || (this.ctx.playMode !== 'local' && this.keys['arrowleft']) ? 1 : 0);
    const p1my = (this.keys['s'] || (this.ctx.playMode !== 'local' && this.keys['arrowdown']) ? 1 : 0)
               - (this.keys['w'] || (this.ctx.playMode !== 'local' && this.keys['arrowup']) ? 1 : 0);
    this._applyFighterMove(this.players[0], p1mx, p1my, p1Speed, dt);

    if (this.ctx.playMode === 'ai') {
      this._updateBotAI(dt);
      this._applyFighterMove(this.players[1], null, null, this.botDiff.moveSpeed, dt);
    } else if (this.ctx.playMode === 'local') {
      const p2mx = (this.keys['arrowright'] ? 1 : 0) - (this.keys['arrowleft'] ? 1 : 0);
      const p2my = (this.keys['arrowdown'] ? 1 : 0) - (this.keys['arrowup'] ? 1 : 0);
      this._applyFighterMove(this.players[1], p2mx, p2my, p1Speed, dt);
    } else {
      const rk = this.players[1].remKeys;
      this._applyFighterMove(this.players[1], (rk.r || 0) - (rk.l || 0), (rk.d || 0) - (rk.u || 0), p1Speed, dt);
    }

    // Prevent fighters overlapping directly on top of each other (keeps clash spacing clean!)
    const dxP = this.players[1].x - this.players[0].x;
    const dyP = this.players[1].y - this.players[0].y;
    const dP = Math.hypot(dxP, dyP);
    const minPlayerSep = PLAYER_R * 2 + 24;
    if (dP < minPlayerSep && dP > 0.01) {
      const push = (minPlayerSep - dP) * 0.5;
      const nx = dxP / dP, ny = dyP / dP;
      this.players[0].x -= nx * push;
      this.players[0].y -= ny * push;
      this.players[1].x += nx * push;
      this.players[1].y += ny * push;
    }

    // 2. Sub-stepped Homing Energy Ball Physics (4 substeps so 1300px/s balls never tunnel!)
    const subSteps = 4;
    const subDt = Math.min(dt, 0.035) / subSteps;
    const b = this.ball;

    for (let s = 0; s < subSteps; s++) {
      const tgt = this.players[b.target];
      const desiredAng = Math.atan2(tgt.y - b.y, tgt.x - b.x);
      let curAng = Math.atan2(b.vy, b.vx);

      if (b.curveTimer > 0) {
        b.curveTimer = Math.max(0, b.curveTimer - subDt);
        curAng += b.curveSpin * subDt;
      } else {
        // Smooth homing turn toward locked target!
        let diff = Math.atan2(Math.sin(desiredAng - curAng), Math.cos(desiredAng - curAng));
        const turnRate = (6.8 + b.speed * 0.009) * subDt;
        curAng += Math.sign(diff) * Math.min(Math.abs(diff), turnRate);
      }

      // Gentle passive acceleration so nobody can kite forever
      b.speed = Math.min(1760, b.speed + 18 * subDt);
      b.vx = Math.cos(curAng) * b.speed;
      b.vy = Math.sin(curAng) * b.speed;
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;

      // Keep ball softly inside arena wall
      const bxD = b.x - CX, byD = b.y - CY;
      const bDist = Math.hypot(bxD, byD);
      if (bDist > ARENA_R - BALL_R) {
        b.x = CX + (bxD / bDist) * (ARENA_R - BALL_R);
        b.y = CY + (byD / bDist) * (ARENA_R - BALL_R);
      }

      // Check ACTIVE PARRY WINDOW first (forgiving Roblox-style swing window before elimination!)
      const hitDist = Math.hypot(b.x - tgt.x, b.y - tgt.y);
      if (tgt.parryWindow > 0 && hitDist <= this._getParryRadius()) {
        this._executeDeflect(b.target);
        break;
      }

      // Check ELIMINATION hit on locked target!
      if (hitDist <= PLAYER_R + BALL_R - 3) {
        this._eliminate(b.target);
        break;
      }
    }

    // Record plasma trail
    this.ballTrail.push({ x: b.x, y: b.y, a: 0.85, col: b.target === 0 ? '#ef4444' : '#38bdf8' });
    if (this.ballTrail.length > 16) this.ballTrail.shift();
    for (const tr of this.ballTrail) tr.a *= 0.84;

    // Broadcast online snapshot
    if (this.ctx.playMode === 'online' && this._isAuthoritative()) {
      this.syncAccum += dt;
      if (this.syncAccum >= 0.028) {
        this.syncAccum = 0;
        this.ctx.sendEvent('bb_snap', {
          bx: Math.round(b.x), by: Math.round(b.y),
          bvx: Math.round(b.vx), bvy: Math.round(b.vy),
          bspd: Math.round(b.speed), btgt: b.target, bdef: b.deflects,
          clash: this.inClash ? 1 : 0, cc: this.clashCount,
          ps: this.players.map((p) => [Math.round(p.x), Math.round(p.y), p.alive ? 1 : 0, Number(p.parryCooldown.toFixed(2)), p.curveArmed ? 1 : 0]),
          s0: this.scores[0], s1: this.scores[1],
        }, false);
      }
    }
  }

  _eliminate(loserSeat) {
    const loser = this.players[loserSeat];
    const winnerSeat = 1 - loserSeat;
    loser.alive = false;
    this.scores[winnerSeat]++;
    this.state = 'elim_pause';
    this.stateTimer = 1.45;
    this.shakeTime = 0.28;
    this.shakeMag = 14;
    sfx.bladeElim();
    this._spawnSparks(loser.x, loser.y, loserSeat === 0 ? '#38bdf8' : '#fb7185', 34);
    this.shockwaves.push({
      x: loser.x, y: loser.y, r: 16, maxR: 135,
      color: '#ef4444', life: 0.36, maxLife: 0.36,
    });
    this.ctx.onScore(this.scores[0], this.scores[1]);
    const winnerName = winnerSeat === 0 ? this.ctx.p1Name : this.ctx.p2Name;
    const loserName = loserSeat === 0 ? this.ctx.p1Name : this.ctx.p2Name;
    this.ctx.onBanner('ELIMINATED!', `${winnerName} eliminated ${loserName}! (${this.ball.deflects} deflects)`, 1250);
    this.ctx.onStatus(`${winnerName} wins Round ${this.roundNum}!`);
  }

  render(g) {
    g.save();
    if (this.shakeTime > 0) {
      g.translate((Math.random() - 0.5) * this.shakeMag * 2, (Math.random() - 0.5) * this.shakeMag * 2);
    }

    // 1. Cyber Void Background
    const bg = g.createRadialGradient(CX, CY, 60, CX, CY, 780);
    bg.addColorStop(0, '#141b2d');
    bg.addColorStop(1, '#06080f');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // 2. Top-Down Circular Roblox Blade Ball Arena Floor
    g.save();
    g.beginPath();
    g.arc(CX, CY, ARENA_R, 0, Math.PI * 2);
    g.clip();

    const floorGrad = g.createRadialGradient(CX, CY, 16, CX, CY, ARENA_R);
    floorGrad.addColorStop(0, '#1e293b');
    floorGrad.addColorStop(0.75, '#0f172a');
    floorGrad.addColorStop(1, '#090e1a');
    g.fillStyle = floorGrad;
    g.fillRect(CX - ARENA_R, CY - ARENA_R, ARENA_R * 2, ARENA_R * 2);

    // Subtle hexagonal/square cyber tile grid
    g.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    g.lineWidth = 1;
    for (let gx = CX - ARENA_R; gx <= CX + ARENA_R; gx += 44) {
      g.beginPath(); g.moveTo(gx, CY - ARENA_R); g.lineTo(gx, CY + ARENA_R); g.stroke();
    }
    for (let gy = CY - ARENA_R; gy <= CY + ARENA_R; gy += 44) {
      g.beginPath(); g.moveTo(CX - ARENA_R, gy); g.lineTo(CX + ARENA_R, gy); g.stroke();
    }

    // Concentric arena rings
    g.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    g.lineWidth = 2;
    for (const r of [125, 255, 385]) {
      g.beginPath(); g.arc(CX, CY, r, 0, Math.PI * 2); g.stroke();
    }
    g.restore();

    // Glowing Outer Arena Barrier Ring (pulses crimson when ball targets YOU or gold in CLASH!)
    const mySeat = this.ctx.playMode === 'online' ? this.ctx.mySeat : 0;
    const dangerMe = this.state === 'play' && this.ball.target === mySeat;
    g.strokeStyle = this.inClash ? '#facc15' : (dangerMe ? '#ef4444' : '#38bdf8');
    g.lineWidth = this.inClash ? 6 : 4;
    g.shadowColor = g.strokeStyle;
    g.shadowBlur = this.inClash ? 24 : 16;
    g.beginPath();
    g.arc(CX, CY, ARENA_R, 0, Math.PI * 2);
    g.stroke();
    g.shadowBlur = 0;

    // 3. Targeting Laser Tether (shows clearly who the ball is locked onto!)
    const b = this.ball;
    const tgt = this.players[b.target];
    if (this.state === 'play' && tgt && tgt.alive) {
      const lockColor = b.target === mySeat ? 'rgba(239, 68, 68, 0.35)' : 'rgba(56, 189, 248, 0.28)';
      g.save();
      g.setLineDash([7, 7]);
      g.strokeStyle = lockColor;
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(b.x, b.y);
      g.lineTo(tgt.x, tgt.y);
      g.stroke();
      g.restore();
    }

    // 4. Clash Lightning Arc between fighters during high-CPS clashes!
    if (this.inClash && this.players[0].alive && this.players[1].alive) {
      const p0 = this.players[0], p1 = this.players[1];
      g.strokeStyle = '#fde047';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(p0.x, p0.y);
      for (let i = 1; i <= 4; i++) {
        const t = i / 5;
        g.lineTo(
          p0.x + (p1.x - p0.x) * t + (Math.random() - 0.5) * 18,
          p0.y + (p1.y - p0.y) * t + (Math.random() - 0.5) * 18
        );
      }
      g.lineTo(p1.x, p1.y);
      g.stroke();
    }

    // 5. Shockwaves
    for (const sw of this.shockwaves) {
      const u = 1 - sw.life / sw.maxLife;
      g.strokeStyle = sw.color;
      g.globalAlpha = Math.max(0, 1 - u);
      g.lineWidth = 4 * (1 - u) + 1;
      g.beginPath();
      g.arc(sw.x, sw.y, sw.r + (sw.maxR - sw.r) * u, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;

    // 6. Katana Slash Crescents
    for (const sl of this.slashes) {
      const alpha = Math.max(0, sl.life / sl.maxLife);
      g.save();
      g.translate(sl.x, sl.y);
      g.rotate(sl.ang);
      g.strokeStyle = sl.color;
      g.globalAlpha = alpha;
      g.lineWidth = 8 * alpha + 2;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 0, sl.r, -1.15, 1.15);
      g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;

    // 7. Render Both Top-Down Roblox Cyber-Katana Fighters
    const parryR = this._getParryRadius();
    for (let i = 0; i < 2; i++) {
      const p = this.players[i];
      if (!p.alive) continue;
      const isTargeted = this.state === 'play' && b.target === i;
      const col = i === 0 ? '#38bdf8' : '#fb7185';
      const distBall = Math.hypot(b.x - p.x, b.y - p.y);
      const inParrySweet = isTargeted && distBall <= parryR;

      // Parry Range Ring (bright glowing shield when active or when ball enters deflect range!)
      g.beginPath();
      g.arc(p.x, p.y, parryR, 0, Math.PI * 2);
      if (p.parryWindow > 0) {
        g.fillStyle = i === 0 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(251, 113, 133, 0.14)';
        g.fill();
        g.strokeStyle = i === 0 ? '#7dd3fc' : '#fda4af';
        g.lineWidth = 3.5;
      } else {
        g.strokeStyle = p.parryCooldown > 0
          ? 'rgba(248, 113, 113, 0.35)'
          : (inParrySweet ? 'rgba(74, 222, 128, 0.85)' : (isTargeted ? 'rgba(239, 68, 68, 0.35)' : 'rgba(255,255,255,0.09)'));
        g.lineWidth = inParrySweet ? 3.5 : 1.8;
      }
      g.stroke();

      // Whiff cooldown warning arc around fighter
      if (p.parryCooldown > 0) {
        g.strokeStyle = '#ef4444';
        g.lineWidth = 4;
        g.beginPath();
        g.arc(p.x, p.y, PLAYER_R + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p.parryCooldown / 0.34));
        g.stroke();
      }

      // Curve Slash armed purple aura!
      if (p.curveArmed) {
        g.strokeStyle = '#c084fc';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(p.x, p.y, PLAYER_R + 11, 0, Math.PI * 2);
        g.stroke();
      }

      // Katana Blade + Blocky Top-Down Roblox Avatar
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.facing);

      // Glowing Katana held at side (swings across on parry!)
      const bladeSwing = p.slashAnim > 0 ? (0.22 - p.slashAnim) * 14 - 1.4 : 0.45;
      g.save();
      g.rotate(bladeSwing);
      g.strokeStyle = p.curveArmed ? '#e879f9' : '#f8fafc';
      g.shadowColor = p.curveArmed ? '#c084fc' : col;
      g.shadowBlur = 12;
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(10, 12);
      g.lineTo(44, 18);
      g.stroke();
      g.shadowBlur = 0;
      g.restore();

      // Blocky shoulders (classic Roblox top-down silhouette!)
      g.fillStyle = col;
      g.strokeStyle = '#0f172a';
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(-12, -21, 24, 42, 6);
      g.fill();
      g.stroke();

      // Head + visor pointing forward (+X)
      g.fillStyle = '#fde68a';
      g.beginPath();
      g.arc(1, 0, 12, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#0f172a';
      g.fillRect(7, -6, 5, 12);
      g.restore();
    }

    // 8. Ball Plasma Trail & Glowing Energy Ball
    for (const tr of this.ballTrail) {
      g.fillStyle = tr.col;
      g.globalAlpha = tr.a * 0.35;
      g.beginPath();
      g.arc(tr.x, tr.y, BALL_R * (0.4 + tr.a * 0.55), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    const ballMainCol = this.inClash ? '#facc15' : (b.target === mySeat ? '#ef4444' : '#38bdf8');
    g.fillStyle = ballMainCol;
    g.shadowColor = ballMainCol;
    g.shadowBlur = 24;
    g.beginPath();
    g.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;

    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(b.x, b.y, BALL_R * 0.48, 0, Math.PI * 2);
    g.fill();

    // 9. Sparks
    for (const s of this.sparks) {
      g.fillStyle = s.color;
      g.globalAlpha = Math.max(0, s.life * 2.5);
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    // 10. Clean Corner HUD Badges (Live CPS Meter + Ability Cooldowns + Ball Speed)
    this._renderCornerBadges(g);

    g.restore();
  }

  _renderCornerBadges(g) {
    const p0 = this.players[0];
    const p1 = this.players[1];
    const p0Cps = this._getLiveCps(p0);
    const p1Cps = this._getLiveCps(p1);

    // Bottom-Left: P1 Status (Dash + Curve + Live CPS)
    g.fillStyle = 'rgba(10, 14, 24, 0.84)';
    g.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    g.lineWidth = 2;
    g.beginPath(); g.roundRect(18, H - 96, 250, 78, 8); g.fill(); g.stroke();

    g.fillStyle = '#bae6fd';
    g.font = '800 15px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'left';
    g.fillText(`${this.ctx.p1Name} • ${p0Cps} CPS`, 32, H - 68);
    g.font = '700 13.5px "JetBrains Mono", monospace';
    g.fillStyle = p0.dashCooldown > 0 ? '#94a3b8' : '#4ade80';
    g.fillText(p0.dashCooldown > 0 ? `DASH ${p0.dashCooldown.toFixed(1)}s` : 'DASH [Q/Shift] RDY', 32, H - 46);
    g.fillStyle = p0.curveArmed ? '#e879f9' : (p0.abilityCooldown > 0 ? '#94a3b8' : '#c084fc');
    g.fillText(
      p0.curveArmed ? 'CURVE ARMED!' : (p0.abilityCooldown > 0 ? `CURVE ${p0.abilityCooldown.toFixed(1)}s` : 'CURVE [E/RClick] RDY'),
      32, H - 26
    );

    // Bottom-Right: P2 / Bot CPS Target Badge
    g.fillStyle = 'rgba(10, 14, 24, 0.84)';
    g.strokeStyle = 'rgba(251, 113, 133, 0.45)';
    g.beginPath(); g.roundRect(W - 268, H - 96, 250, 78, 8); g.fill(); g.stroke();

    g.fillStyle = '#fecdd3';
    g.font = '800 15px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'right';
    const botTag = this.ctx.playMode === 'ai' ? ` (Max ${this.botDiff.cps} CPS)` : '';
    g.fillText(`${this.ctx.p2Name}`, W - 32, H - 68);
    g.font = '700 13.5px "JetBrains Mono", monospace';
    g.fillStyle = '#fde047';
    g.fillText(`Live: ${p1Cps} CPS${botTag}`, W - 32, H - 46);
    g.fillStyle = '#94a3b8';
    g.fillText(`Speed: ${Math.round(this.ball.speed * 0.22)} km/h`, W - 32, H - 26);
    g.textAlign = 'left';

    // Top-Center: Clash Indicator when active!
    if (this.inClash) {
      g.fillStyle = 'rgba(250, 204, 21, 0.2)';
      g.strokeStyle = '#facc15';
      g.lineWidth = 2.5;
      g.beginPath(); g.roundRect(CX - 150, 18, 300, 40, 8); g.fill(); g.stroke();
      g.fillStyle = '#fef08a';
      g.font = '900 18px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'center';
      g.fillText(`⚡ CLASH x${this.clashCount} — SPAM CLICK!`, CX, 44);
      g.textAlign = 'left';
    }
  }
}
