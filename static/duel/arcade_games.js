// =========================================================================
// 4 ADDITIONAL 2-PLAYER ARCADE GAMES WITH SENSIBLE PHYSICS:
//   1. AirHockeyGame  — Real striker-velocity elastic impulse & fast neon table
//   2. PingPongGame   — 3D-arc ball physics, bounce shadow, paddle sidespin curve
//   3. TennisGame     — Full court movement, 1-bounce rule, swing timing, volley & lob
//   4. Connect4Game   — Gravity-bounce disc drops + smart alpha-beta minimax AI
// =========================================================================
import { sfx } from './sfx.js';

const W = 960;
const H = 560;

// =========================================================================
// 1. AIR HOCKEY (First to 7 Goals)
// =========================================================================
export class AirHockeyGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.width = W;
    this.height = H;
    this.scores = [0, 0];
    this.winTarget = 7;
    this.state = 'play'; // 'play' | 'pause' | 'over'
    this.pauseTimer = 0;

    this.L = 44; this.R = W - 44; this.T = 34; this.B = H - 34;
    this.goalH = 176;
    this.goalT = H / 2 - this.goalH / 2;
    this.goalB = H / 2 + this.goalH / 2;

    this.malletR = 32;
    this.puckR = 18;
    this.mallets = [
      { x: 165, y: H / 2, vx: 0, vy: 0, tx: 165, ty: H / 2 },
      { x: W - 165, y: H / 2, vx: 0, vy: 0, tx: W - 165, ty: H / 2 },
    ];
    this.puck = { x: W / 2, y: H / 2, vx: 0, vy: 0 };
    this.trail = [];
    this.keys = {};
    this.syncAccum = 0;
    this._resetRound(-1);
  }

  getControlsHint() {
    if (this.ctx.playMode === 'local') {
      return 'P1 Blue: WASD (or drag left half) • P2 Red: Arrow Keys (or drag right half) • First to 7 goals!';
    }
    return 'Move your mouse or finger inside your half to slam the puck! Fast swipes hit harder. First to 7 goals!';
  }

  _isAuthoritative() {
    return this.ctx.playMode !== 'online' || this.ctx.mySeat === 0;
  }

  _resetRound(serveSide = 0) {
    this.puck.x = serveSide < 0 ? W / 2 : (serveSide === 0 ? W / 2 - 75 : W / 2 + 75);
    this.puck.y = H / 2;
    this.puck.vx = 0;
    this.puck.vy = 0;
    this.mallets[0].x = this.mallets[0].tx = 160;
    this.mallets[0].y = this.mallets[0].ty = H / 2;
    this.mallets[1].x = this.mallets[1].tx = W - 160;
    this.mallets[1].y = this.mallets[1].ty = H / 2;
    this.trail = [];
    this.ctx.onScore(this.scores[0], this.scores[1]);
    this.ctx.onStatus('First to 7 Goals!');
  }

  _clampMalletTarget(seat, x, y) {
    const r = this.malletR;
    const minX = seat === 0 ? this.L + r : W / 2 + r + 4;
    const maxX = seat === 0 ? W / 2 - r - 4 : this.R - r;
    const cx = Math.max(minX, Math.min(maxX, x));
    const cy = Math.max(this.T + r, Math.min(this.B - r, y));
    this.mallets[seat].tx = cx;
    this.mallets[seat].ty = cy;
  }

  onPointerMove(x, y) {
    if (this.ctx.playMode === 'ai') {
      this._clampMalletTarget(0, x, y);
    } else if (this.ctx.playMode === 'local') {
      const seat = x < W / 2 ? 0 : 1;
      this._clampMalletTarget(seat, x, y);
    } else {
      const seat = this.ctx.mySeat;
      this._clampMalletTarget(seat, x, y);
    }
  }
  onPointerDown(x, y) { this.onPointerMove(x, y); }
  onPointerUp() {}
  onKeyChange(key, down) { this.keys[key.toLowerCase()] = down; }

  onNetEvent(kind, data) {
    if (kind === 'ah_in' && this._isAuthoritative()) {
      this._clampMalletTarget(1, data.tx, data.ty);
    } else if (kind === 'ah_snap' && !this._isAuthoritative()) {
      this.puck.x = data.px; this.puck.y = data.py;
      this.puck.vx = data.pvx; this.puck.vy = data.pvy;
      this.mallets[0].x = data.m0x; this.mallets[0].y = data.m0y;
      if (data.s0 !== this.scores[0] || data.s1 !== this.scores[1]) {
        this.scores = [data.s0, data.s1];
        this.ctx.onScore(data.s0, data.s1);
        sfx.goal();
      }
    }
  }

  update(dt) {
    if (this.state === 'over') return;

    // Keyboard controls for Local 2P (or P1 convenience)
    const kSpd = 680 * dt;
    if (this.ctx.playMode === 'local' || (this.ctx.playMode === 'ai')) {
      let mx0 = (this.keys['d'] ? 1 : 0) - (this.keys['a'] ? 1 : 0);
      let my0 = (this.keys['s'] ? 1 : 0) - (this.keys['w'] ? 1 : 0);
      if (mx0 || my0) this._clampMalletTarget(0, this.mallets[0].tx + mx0 * kSpd, this.mallets[0].ty + my0 * kSpd);
    }
    if (this.ctx.playMode === 'local') {
      let mx1 = (this.keys['arrowright'] ? 1 : 0) - (this.keys['arrowleft'] ? 1 : 0);
      let my1 = (this.keys['arrowdown'] ? 1 : 0) - (this.keys['arrowup'] ? 1 : 0);
      if (mx1 || my1) this._clampMalletTarget(1, this.mallets[1].tx + mx1 * kSpd, this.mallets[1].ty + my1 * kSpd);
    }

    // Online guest sends target position at ~35Hz
    if (this.ctx.playMode === 'online' && !this._isAuthoritative()) {
      const m = this.mallets[1];
      m.x += (m.tx - m.x) * Math.min(1, dt * 26);
      m.y += (m.ty - m.y) * Math.min(1, dt * 26);
      this.syncAccum += dt;
      if (this.syncAccum >= 0.028) {
        this.syncAccum = 0;
        this.ctx.sendEvent('ah_in', { tx: Math.round(m.tx), ty: Math.round(m.ty) }, false);
      }
      // Client-side smooth extrapolation between snaps
      this.puck.x += this.puck.vx * dt;
      this.puck.y += this.puck.vy * dt;
      return;
    }

    if (this.state === 'pause') {
      this.pauseTimer -= dt;
      if (this.pauseTimer <= 0) {
        if (this.scores[0] >= this.winTarget || this.scores[1] >= this.winTarget) {
          this.state = 'over';
          const winner = this.scores[0] >= this.winTarget ? 0 : 1;
          sfx.win();
          this.ctx.onGameOver(winner, `Final Score: ${this.scores[0]} — ${this.scores[1]}`);
          return;
        }
        this.state = 'play';
        this._resetRound(this.lastConceded);
      }
      return;
    }

    // Easy / Medium / Hard AI mallet (Seat 1)
    if (this.ctx.playMode === 'ai') {
      const diff = this.ctx.botDifficulty || 'medium';
      const m = this.mallets[1];
      const p = this.puck;
      const predT = diff === 'extreme' ? 0.19 : diff === 'hard' ? 0.14 : diff === 'medium' ? 0.06 : 0.0;
      const px = p.x + p.vx * predT;
      const py = p.y + p.vy * predT;
      let aimX = W - 135;
      let aimY = H / 2;
      const attackLine = diff === 'extreme' ? W / 2 - 90 : diff === 'hard' ? W / 2 - 75 : diff === 'easy' ? W / 2 + 45 : W / 2 - 40;
      if (px > attackLine) {
        if (px < m.x + 14) {
          aimX = px + (diff === 'hard' || diff === 'extreme' ? 4 : 10);
          aimY = py;
        } else {
          aimX = Math.min(this.R - this.malletR, px + 44);
          aimY = py < H / 2 ? py + 54 : py - 54;
        }
      } else {
        aimX = W - (diff === 'hard' || diff === 'extreme' ? 125 : 148);
        aimY = H / 2 + (py - H / 2) * (diff === 'easy' ? 0.42 : 0.62);
      }
      const dx = aimX - m.tx;
      const dy = aimY - m.ty;
      const d = Math.hypot(dx, dy);
      const aiMaxSpd = (diff === 'extreme' ? 960 : diff === 'hard' ? 760 : diff === 'easy' ? 330 : 520) * dt;
      if (d > 1) {
        this._clampMalletTarget(1, m.tx + (dx / d) * Math.min(d, aiMaxSpd), m.ty + (dy / d) * Math.min(d, aiMaxSpd));
      }
    }

    // 6-substep physics for rock-solid zero-tunneling striker hits!
    const subSteps = 6;
    const subDt = Math.min(dt, 0.035) / subSteps;

    for (let s = 0; s < subSteps; s++) {
      // Smooth mallet motion with real velocity tracking
      for (const m of this.mallets) {
        const prevX = m.x, prevY = m.y;
        const maxStep = 1380 * subDt;
        const dx = (m.tx - m.x) * Math.min(1, subDt * 28);
        const dy = (m.ty - m.y) * Math.min(1, subDt * 28);
        const len = Math.hypot(dx, dy);
        if (len > maxStep) {
          m.x += (dx / len) * maxStep;
          m.y += (dy / len) * maxStep;
        } else {
          m.x += dx;
          m.y += dy;
        }
        m.vx = (m.x - prevX) / Math.max(1e-4, subDt);
        m.vy = (m.y - prevY) / Math.max(1e-4, subDt);
      }

      // Move puck on air cushion
      const p = this.puck;
      p.x += p.vx * subDt;
      p.y += p.vy * subDt;
      const drag = Math.exp(-0.22 * subDt);
      p.vx *= drag;
      p.vy *= drag;

      // Clamp top speed so gameplay stays crisp and readable
      const pSpd = Math.hypot(p.vx, p.vy);
      if (pSpd > 1350) {
        p.vx = (p.vx / pSpd) * 1350;
        p.vy = (p.vy / pSpd) * 1350;
      }

      // Mallet-Puck Elastic Impulse Collisions
      for (const m of this.mallets) {
        const dx = p.x - m.x;
        const dy = p.y - m.y;
        const minD = this.malletR + this.puckR;
        const dSq = dx * dx + dy * dy;
        if (dSq < minD * minD && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          p.x = m.x + nx * (minD + 0.5);
          p.y = m.y + ny * (minD + 0.5);

          const rvx = p.vx - m.vx;
          const rvy = p.vy - m.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const e = 0.88;
            const j = -(1 + e) * vn;
            p.vx += j * nx * 0.92 + m.vx * 0.18;
            p.vy += j * ny * 0.92 + m.vy * 0.18;
            sfx.paddleHit(Math.min(1, Math.abs(vn) / 800));
          }
        }
      }

      // Walls & Goals
      const inGoalY = p.y > this.goalT + this.puckR * 0.4 && p.y < this.goalB - this.puckR * 0.4;
      if (p.y - this.puckR < this.T) {
        p.y = this.T + this.puckR; p.vy = Math.abs(p.vy) * 0.91; sfx.wall(0.45);
      } else if (p.y + this.puckR > this.B) {
        p.y = this.B - this.puckR; p.vy = -Math.abs(p.vy) * 0.91; sfx.wall(0.45);
      }

      if (inGoalY && p.x < this.L - this.puckR * 0.5) {
        this._scoreGoal(1);
        break;
      } else if (inGoalY && p.x > this.R + this.puckR * 0.5) {
        this._scoreGoal(0);
        break;
      } else {
        if (p.x - this.puckR < this.L) {
          p.x = this.L + this.puckR; p.vx = Math.abs(p.vx) * 0.91; sfx.wall(0.45);
        } else if (p.x + this.puckR > this.R) {
          p.x = this.R - this.puckR; p.vx = -Math.abs(p.vx) * 0.91; sfx.wall(0.45);
        }
      }
    }

    this.trail.push({ x: this.puck.x, y: this.puck.y, a: 0.7 });
    if (this.trail.length > 10) this.trail.shift();
    for (const tr of this.trail) tr.a *= 0.84;

    if (this.ctx.playMode === 'online' && this._isAuthoritative()) {
      this.syncAccum += dt;
      if (this.syncAccum >= 0.03) {
        this.syncAccum = 0;
        this.ctx.sendEvent('ah_snap', {
          px: Math.round(this.puck.x), py: Math.round(this.puck.y),
          pvx: Math.round(this.puck.vx), pvy: Math.round(this.puck.vy),
          m0x: Math.round(this.mallets[0].x), m0y: Math.round(this.mallets[0].y),
          s0: this.scores[0], s1: this.scores[1],
        }, false);
      }
    }
  }

  _scoreGoal(scoringTeam) {
    this.scores[scoringTeam]++;
    this.lastConceded = 1 - scoringTeam;
    this.state = 'pause';
    this.pauseTimer = 1.25;
    this.ctx.onScore(this.scores[0], this.scores[1]);
    sfx.goal();
    const who = scoringTeam === 0 ? this.ctx.p1Name : this.ctx.p2Name;
    this.ctx.onBanner('GOAL!', `${who} scores!`, 1100);
    if (this.ctx.playMode === 'online') {
      this.ctx.sendEvent('ah_snap', {
        px: W / 2, py: H / 2, pvx: 0, pvy: 0,
        m0x: Math.round(this.mallets[0].x), m0y: Math.round(this.mallets[0].y),
        s0: this.scores[0], s1: this.scores[1],
      }, false);
    }
  }

  render(g) {
    g.fillStyle = '#070b14';
    g.fillRect(0, 0, W, H);

    // Glossy rink surface
    const rGrad = g.createLinearGradient(0, this.T, 0, this.B);
    rGrad.addColorStop(0, '#0f172a');
    rGrad.addColorStop(0.5, '#13203b');
    rGrad.addColorStop(1, '#0f172a');
    g.fillStyle = rGrad;
    g.fillRect(this.L, this.T, this.R - this.L, this.B - this.T);

    // Rink markings
    g.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(W / 2, this.T); g.lineTo(W / 2, this.B); g.stroke();
    g.beginPath(); g.arc(W / 2, H / 2, 74, 0, Math.PI * 2); g.stroke();

    // Goal creases
    g.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    g.beginPath(); g.arc(this.L, H / 2, this.goalH / 2, -Math.PI / 2, Math.PI / 2); g.stroke();
    g.strokeStyle = 'rgba(251, 113, 133, 0.5)';
    g.beginPath(); g.arc(this.R, H / 2, this.goalH / 2, Math.PI / 2, -Math.PI / 2); g.stroke();

    // Outer glowing rails
    g.strokeStyle = '#38bdf8';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(this.L, this.goalT); g.lineTo(this.L, this.T); g.lineTo(W / 2, this.T);
    g.moveTo(this.L, this.goalB); g.lineTo(this.L, this.B); g.lineTo(W / 2, this.B);
    g.stroke();

    g.strokeStyle = '#fb7185';
    g.beginPath();
    g.moveTo(this.R, this.goalT); g.lineTo(this.R, this.T); g.lineTo(W / 2, this.T);
    g.moveTo(this.R, this.goalB); g.lineTo(this.R, this.B); g.lineTo(W / 2, this.B);
    g.stroke();

    // Goal mouths
    g.fillStyle = 'rgba(56, 189, 248, 0.16)';
    g.fillRect(this.L - 22, this.goalT, 22, this.goalH);
    g.fillStyle = 'rgba(251, 113, 133, 0.16)';
    g.fillRect(this.R, this.goalT, 22, this.goalH);

    // Puck trail
    for (const tr of this.trail) {
      g.fillStyle = `rgba(250, 204, 21, ${tr.a * 0.3})`;
      g.beginPath(); g.arc(tr.x, tr.y, this.puckR * 0.82, 0, Math.PI * 2); g.fill();
    }

    // Puck
    g.fillStyle = '#fde047';
    g.shadowColor = '#facc15';
    g.shadowBlur = 16;
    g.beginPath(); g.arc(this.puck.x, this.puck.y, this.puckR, 0, Math.PI * 2); g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = '#fef9c3';
    g.lineWidth = 2.5;
    g.beginPath(); g.arc(this.puck.x, this.puck.y, this.puckR - 5, 0, Math.PI * 2); g.stroke();

    // Striker Mallets
    this.mallets.forEach((m, idx) => {
      const col = idx === 0 ? '#38bdf8' : '#fb7185';
      const dark = idx === 0 ? '#0369a1' : '#be123c';
      g.fillStyle = dark;
      g.shadowColor = col;
      g.shadowBlur = 14;
      g.beginPath(); g.arc(m.x, m.y, this.malletR, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;

      g.strokeStyle = col;
      g.lineWidth = 4;
      g.beginPath(); g.arc(m.x, m.y, this.malletR - 2, 0, Math.PI * 2); g.stroke();

      g.fillStyle = '#f8fafc';
      g.beginPath(); g.arc(m.x, m.y, 12, 0, Math.PI * 2); g.fill();
    });
  }
}

// =========================================================================
// 2. PING PONG (Table Tennis with 3D Height Arc, Table Bounce & Spin!)
// =========================================================================
export class PingPongGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.width = W;
    this.height = H;
    this.scores = [0, 0];
    this.winTarget = 7;
    this.state = 'play';
    this.pauseTimer = 0;

    this.L = 92; this.R = W - 92; this.T = 66; this.B = H - 66;
    this.padH = 92;
    this.padW = 16;
    this.paddles = [
      { x: this.L - 12, y: H / 2, ty: H / 2, vy: 0 },
      { x: this.R + 12, y: H / 2, ty: H / 2, vy: 0 },
    ];
    this.ball = { x: W / 2, y: H / 2, z: 36, vx: 0, vy: 0, vz: 0, spin: 0, lastHit: -1 };
    this.bounceMarks = [];
    this.keys = {};
    this.syncAccum = 0;
    this._serve(0);
  }

  getControlsHint() {
    if (this.ctx.playMode === 'local') {
      return 'P1 Blue: W / S (or left touch) • P2 Red: ↑ / ↓ (or right touch) • Move while hitting to add curve spin! First to 7.';
    }
    return 'Move your paddle up & down with mouse/touch (or W/S). Flick while hitting for sidespin curve! First to 7 points.';
  }

  _isAuthoritative() {
    return this.ctx.playMode !== 'online' || this.ctx.mySeat === 0;
  }

  _serve(toSeat) {
    const dir = toSeat === 0 ? -1 : 1;
    this.ball = {
      x: W / 2,
      y: H / 2 + (Math.random() - 0.5) * 140,
      z: 48,
      vx: dir * 420,
      vy: (Math.random() - 0.5) * 160,
      vz: 110,
      spin: 0,
      lastHit: 1 - toSeat,
    };
    this.ctx.onScore(this.scores[0], this.scores[1]);
    this.ctx.onStatus('Rally! First to 7 points');
  }

  onPointerMove(x, y) {
    const clampY = Math.max(this.T, Math.min(this.B, y));
    if (this.ctx.playMode === 'ai') this.paddles[0].ty = clampY;
    else if (this.ctx.playMode === 'local') this.paddles[x < W / 2 ? 0 : 1].ty = clampY;
    else this.paddles[this.ctx.mySeat].ty = clampY;
  }
  onPointerDown(x, y) { this.onPointerMove(x, y); }
  onPointerUp() {}
  onKeyChange(key, down) { this.keys[key.toLowerCase()] = down; }

  onNetEvent(kind, data) {
    if (kind === 'pp_in' && this._isAuthoritative()) {
      this.paddles[1].ty = Math.max(this.T, Math.min(this.B, data.ty));
    } else if (kind === 'pp_snap' && !this._isAuthoritative()) {
      Object.assign(this.ball, data.b);
      this.paddles[0].y = data.p0y;
      if (data.s0 !== this.scores[0] || data.s1 !== this.scores[1]) {
        this.scores = [data.s0, data.s1];
        this.ctx.onScore(data.s0, data.s1);
        sfx.point();
      }
    }
  }

  update(dt) {
    for (let i = this.bounceMarks.length - 1; i >= 0; i--) {
      this.bounceMarks[i].a -= dt * 1.4;
      if (this.bounceMarks[i].a <= 0) this.bounceMarks.splice(i, 1);
    }
    if (this.state === 'over') return;

    const kSpd = 640 * dt;
    if (this.keys['w']) this.paddles[0].ty = Math.max(this.T, this.paddles[0].ty - kSpd);
    if (this.keys['s']) this.paddles[0].ty = Math.min(this.B, this.paddles[0].ty + kSpd);
    if (this.ctx.playMode === 'local') {
      if (this.keys['arrowup']) this.paddles[1].ty = Math.max(this.T, this.paddles[1].ty - kSpd);
      if (this.keys['arrowdown']) this.paddles[1].ty = Math.min(this.B, this.paddles[1].ty + kSpd);
    }

    if (this.ctx.playMode === 'online' && !this._isAuthoritative()) {
      const p1 = this.paddles[1];
      p1.y += (p1.ty - p1.y) * Math.min(1, dt * 24);
      this.syncAccum += dt;
      if (this.syncAccum >= 0.028) {
        this.syncAccum = 0;
        this.ctx.sendEvent('pp_in', { ty: Math.round(p1.ty) }, false);
      }
      this.ball.x += this.ball.vx * dt;
      this.ball.y += this.ball.vy * dt;
      return;
    }

    if (this.state === 'pause') {
      this.pauseTimer -= dt;
      if (this.pauseTimer <= 0) {
        if (this.scores[0] >= this.winTarget || this.scores[1] >= this.winTarget) {
          this.state = 'over';
          const winner = this.scores[0] >= this.winTarget ? 0 : 1;
          sfx.win();
          this.ctx.onGameOver(winner, `Final Score: ${this.scores[0]} — ${this.scores[1]}`);
          return;
        }
        this.state = 'play';
        this._serve(this.nextServe);
      }
      return;
    }

    // Easy / Medium / Hard AI paddle tracking
    if (this.ctx.playMode === 'ai') {
      const diff = this.ctx.botDifficulty || 'medium';
      const pred = diff === 'extreme' ? 0.18 : diff === 'hard' ? 0.14 : diff === 'medium' ? 0.08 : 0.0;
      const target = this.ball.vx > 0
        ? this.ball.y + this.ball.vy * pred + this.ball.spin * (pred * 0.7)
        : H / 2;
      const diffY = target - this.paddles[1].ty;
      const aiSpd = diff === 'extreme' ? 860 : diff === 'hard' ? 670 : diff === 'easy' ? 275 : 440;
      const step = Math.sign(diffY) * Math.min(Math.abs(diffY), aiSpd * dt);
      this.paddles[1].ty = Math.max(this.T, Math.min(this.B, this.paddles[1].ty + step));
    }

    // Smooth paddle tracking + velocity
    for (const p of this.paddles) {
      const prev = p.y;
      p.y += (p.ty - p.y) * Math.min(1, dt * 22);
      p.vy = (p.y - prev) / Math.max(1e-4, dt);
    }

    // Ball 3D arc + Magnus sidespin physics!
    const b = this.ball;
    b.vy += b.spin * dt;
    b.spin *= Math.exp(-0.7 * dt);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vz -= 760 * dt; // Table-tennis gravity
    b.z += b.vz * dt;

    // Table bounce (when inside table bounds)
    const onTable = b.x >= this.L && b.x <= this.R && b.y >= this.T && b.y <= this.B;
    if (b.z <= 0) {
      if (onTable) {
        b.z = 0;
        b.vz = Math.max(185, Math.abs(b.vz) * 0.84);
        sfx.bounce();
        this.bounceMarks.push({ x: b.x, y: b.y, a: 0.9 });
      } else {
        b.z = 0;
        b.vz = Math.abs(b.vz) * 0.5;
      }
    }

    // Side boundaries (keep ping-pong rallies brisk and clean!)
    if (b.y < this.T + 8) {
      b.y = this.T + 8;
      b.vy = Math.abs(b.vy) * 0.92;
      sfx.wall(0.3);
    } else if (b.y > this.B - 8) {
      b.y = this.B - 8;
      b.vy = -Math.abs(b.vy) * 0.92;
      sfx.wall(0.3);
    }

    // Paddle collisions
    for (let i = 0; i < 2; i++) {
      const p = this.paddles[i];
      const hitX = i === 0 ? (b.vx < 0 && b.x <= p.x + 18 && b.x >= p.x - 16) : (b.vx > 0 && b.x >= p.x - 18 && b.x <= p.x + 16);
      if (hitX && Math.abs(b.y - p.y) <= this.padH * 0.56) {
        const offset = (b.y - p.y) / (this.padH * 0.5);
        const curSpd = Math.min(820, Math.abs(b.vx) * 1.06 + 24);
        b.vx = (i === 0 ? 1 : -1) * curSpd;
        b.vy = offset * 330 + p.vy * 0.25;
        b.spin = Math.max(-420, Math.min(420, p.vy * 0.55)); // Real paddle flick sidespin!
        b.vz = 235 + (curSpd - 420) * 0.14;
        b.z = Math.max(14, b.z);
        b.lastHit = i;
        sfx.paddleHit(0.75);
      }
    }

    // Point scored when ball passes past back edge
    if (b.x < this.L - 56) {
      this._awardPoint(1);
    } else if (b.x > this.R + 56) {
      this._awardPoint(0);
    }

    if (this.ctx.playMode === 'online' && this._isAuthoritative()) {
      this.syncAccum += dt;
      if (this.syncAccum >= 0.03) {
        this.syncAccum = 0;
        this.ctx.sendEvent('pp_snap', {
          b: { x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z), vx: Math.round(b.vx), vy: Math.round(b.vy) },
          p0y: Math.round(this.paddles[0].y),
          s0: this.scores[0], s1: this.scores[1],
        }, false);
      }
    }
  }

  _awardPoint(winner) {
    this.scores[winner]++;
    this.nextServe = 1 - winner;
    this.state = 'pause';
    this.pauseTimer = 0.95;
    this.ctx.onScore(this.scores[0], this.scores[1]);
    sfx.point();
    const who = winner === 0 ? this.ctx.p1Name : this.ctx.p2Name;
    this.ctx.onBanner('POINT!', `${who} (${this.scores[0]} — ${this.scores[1]})`, 850);
  }

  render(g) {
    g.fillStyle = '#0c101a';
    g.fillRect(0, 0, W, H);

    // Tournament royal blue table
    const tw = this.R - this.L;
    const th = this.B - this.T;
    g.fillStyle = '#0f2854';
    g.fillRect(this.L - 8, this.T - 8, tw + 16, th + 16);
    g.fillStyle = '#1d4ed8';
    g.fillRect(this.L, this.T, tw, th);

    // Table white lines
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    g.lineWidth = 3;
    g.strokeRect(this.L + 2, this.T + 2, tw - 4, th - 4);
    g.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(this.L, H / 2); g.lineTo(this.R, H / 2); g.stroke();

    // Central net with mesh shadow
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(W / 2 - 2, this.T - 10, 12, th + 20);
    g.fillStyle = '#e2e8f0';
    g.fillRect(W / 2 - 3, this.T - 14, 6, th + 28);

    // Bounce ring marks
    for (const m of this.bounceMarks) {
      g.strokeStyle = `rgba(255, 255, 255, ${m.a * 0.7})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(m.x, m.y, 12 * (1.2 - m.a * 0.6), 0, Math.PI * 2);
      g.stroke();
    }

    // Paddles (red/blue rubber blades!)
    this.paddles.forEach((p, idx) => {
      g.fillStyle = idx === 0 ? '#38bdf8' : '#fb7185';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2.5;
      g.beginPath();
      g.roundRect(p.x - this.padW / 2, p.y - this.padH / 2, this.padW, this.padH, 7);
      g.fill();
      g.stroke();
    });

    // Ball shadow on table
    const b = this.ball;
    const hScale = 1 + Math.max(0, b.z) * 0.008;
    g.fillStyle = 'rgba(0, 0, 0, 0.35)';
    g.beginPath();
    g.ellipse(b.x + b.z * 0.14, b.y + 8 + b.z * 0.2, 10, 6, 0, 0, Math.PI * 2);
    g.fill();

    // Orange-white 3D lifted ping-pong ball
    g.fillStyle = '#fffbeb';
    g.strokeStyle = '#f59e0b';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(b.x, b.y - b.z * 0.38, 10 * hScale, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
}

// =========================================================================
// 3. TENNIS (Full 2D Court Movement, 1-Bounce Rule, Groundstrokes, Volleys & Lobs!)
// =========================================================================
export class TennisGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.width = W;
    this.height = H;
    this.scores = [0, 0];
    this.winTarget = 7; // Tiebreak to 7!
    this.state = 'play';
    this.pauseTimer = 0;

    this.L = 86; this.R = W - 86; this.T = 62; this.B = H - 62;
    this.players = [
      { x: 155, y: H / 2, tx: 155, ty: H / 2, swing: 0, lob: false },
      { x: W - 155, y: H / 2, tx: W - 155, ty: H / 2, swing: 0, lob: false },
    ];
    this.ball = { x: W / 2, y: H / 2, z: 50, vx: 0, vy: 0, vz: 0, bouncesOnSide: 0, side: 0, lastHit: 0 };
    this.clayMarks = [];
    this.keys = {};
    this.syncAccum = 0;
    this._serve(0);
  }

  getControlsHint() {
    if (this.ctx.playMode === 'local') {
      return 'P1 Blue: WASD (Shift = Lob) • P2 Red: Arrow Keys (Enter = Lob) • Reach ball before 2nd bounce! Tiebreak to 7.';
    }
    return 'Move around your court with mouse/touch or WASD • Click / Space to SMASH, Right-Click / Shift to LOB! Don\'t let it bounce twice!';
  }

  _isAuthoritative() {
    return this.ctx.playMode !== 'online' || this.ctx.mySeat === 0;
  }

  _serve(serverSeat) {
    this.players[0].x = this.players[0].tx = 150;
    this.players[0].y = this.players[0].ty = H / 2;
    this.players[1].x = this.players[1].tx = W - 150;
    this.players[1].y = this.players[1].ty = H / 2;
    const dir = serverSeat === 0 ? 1 : -1;
    this.ball = {
      x: serverSeat === 0 ? 220 : W - 220,
      y: H / 2 + (Math.random() - 0.5) * 90,
      z: 62,
      vx: dir * 410,
      vy: (Math.random() - 0.5) * 120,
      vz: 145,
      bouncesOnSide: 0,
      side: serverSeat,
      lastHit: serverSeat,
    };
    this.ctx.onScore(this.scores[0], this.scores[1]);
    this.ctx.onStatus('Tiebreak to 7 • 1-Bounce Rule!');
  }

  _clampPlayer(seat, x, y) {
    const minX = seat === 0 ? 36 : W / 2 + 34;
    const maxX = seat === 0 ? W / 2 - 34 : W - 36;
    this.players[seat].tx = Math.max(minX, Math.min(maxX, x));
    this.players[seat].ty = Math.max(26, Math.min(H - 26, y));
  }

  onPointerMove(x, y) {
    if (this.ctx.playMode === 'ai') this._clampPlayer(0, x, y);
    else if (this.ctx.playMode === 'local') this._clampPlayer(x < W / 2 ? 0 : 1, x, y);
    else this._clampPlayer(this.ctx.mySeat, x, y);
  }
  onPointerDown(x, y, button = 0) {
    this.onPointerMove(x, y);
    const seat = this.ctx.playMode === 'local' ? (x < W / 2 ? 0 : 1) : (this.ctx.playMode === 'ai' ? 0 : this.ctx.mySeat);
    this.players[seat].lob = button === 2;
    this.players[seat].swing = 0.22;
  }
  onPointerUp() {}
  onKeyChange(key, down) {
    const k = key.toLowerCase();
    this.keys[k] = down;
    if (down && (k === ' ' || k === 'shift')) {
      const seat = this.ctx.playMode === 'online' ? this.ctx.mySeat : 0;
      this.players[seat].lob = k === 'shift';
      this.players[seat].swing = 0.24;
    }
    if (down && k === 'enter' && this.ctx.playMode === 'local') {
      this.players[1].lob = true;
      this.players[1].swing = 0.24;
    }
  }

  onNetEvent(kind, data) {
    if (kind === 'tn_in' && this._isAuthoritative()) {
      this._clampPlayer(1, data.tx, data.ty);
      if (data.lob) this.players[1].lob = true;
    } else if (kind === 'tn_snap' && !this._isAuthoritative()) {
      Object.assign(this.ball, data.b);
      this.players[0].x = data.p0x; this.players[0].y = data.p0y;
      if (data.s0 !== this.scores[0] || data.s1 !== this.scores[1]) {
        this.scores = [data.s0, data.s1];
        this.ctx.onScore(data.s0, data.s1);
        sfx.point();
      }
    }
  }

  update(dt) {
    for (let i = this.clayMarks.length - 1; i >= 0; i--) {
      this.clayMarks[i].a -= dt * 0.55;
      if (this.clayMarks[i].a <= 0) this.clayMarks.splice(i, 1);
    }
    if (this.state === 'over') return;

    const kSpd = 420 * dt;
    if (this.ctx.playMode !== 'online' || this.ctx.mySeat === 0) {
      let mx = (this.keys['d'] ? 1 : 0) - (this.keys['a'] ? 1 : 0);
      let my = (this.keys['s'] ? 1 : 0) - (this.keys['w'] ? 1 : 0);
      if (mx || my) this._clampPlayer(0, this.players[0].tx + mx * kSpd, this.players[0].ty + my * kSpd);
    }
    if (this.ctx.playMode === 'local') {
      let mx = (this.keys['arrowright'] ? 1 : 0) - (this.keys['arrowleft'] ? 1 : 0);
      let my = (this.keys['arrowdown'] ? 1 : 0) - (this.keys['arrowup'] ? 1 : 0);
      if (mx || my) this._clampPlayer(1, this.players[1].tx + mx * kSpd, this.players[1].ty + my * kSpd);
    }

    if (this.ctx.playMode === 'online' && !this._isAuthoritative()) {
      const p1 = this.players[1];
      p1.x += (p1.tx - p1.x) * Math.min(1, dt * 16);
      p1.y += (p1.ty - p1.y) * Math.min(1, dt * 16);
      this.syncAccum += dt;
      if (this.syncAccum >= 0.03) {
        this.syncAccum = 0;
        this.ctx.sendEvent('tn_in', { tx: Math.round(p1.tx), ty: Math.round(p1.ty), lob: p1.lob }, false);
        p1.lob = false;
      }
      this.ball.x += this.ball.vx * dt;
      this.ball.y += this.ball.vy * dt;
      return;
    }

    if (this.state === 'pause') {
      this.pauseTimer -= dt;
      if (this.pauseTimer <= 0) {
        if (this.scores[0] >= this.winTarget || this.scores[1] >= this.winTarget) {
          this.state = 'over';
          const winner = this.scores[0] >= this.winTarget ? 0 : 1;
          sfx.win();
          this.ctx.onGameOver(winner, `Tiebreak Final: ${this.scores[0]} — ${this.scores[1]}`);
          return;
        }
        this.state = 'play';
        this._serve((this.scores[0] + this.scores[1]) % 2);
      }
      return;
    }

    // Easy / Medium / Hard Tennis AI (scales court speed, anticipation & net-lob awareness!)
    if (this.ctx.playMode === 'ai') {
      const diff = this.ctx.botDifficulty || 'medium';
      const p = this.players[1];
      const b = this.ball;
      let gx = W - 165;
      let gy = H / 2;
      if (b.vx > 0) {
        const lead = diff === 'extreme' ? 0.34 : diff === 'hard' ? 0.28 : diff === 'easy' ? 0.05 : 0.18;
        gx = Math.max(W / 2 + 70, Math.min(W - 65, b.x + (diff === 'hard' || diff === 'extreme' ? 20 : 30)));
        gy = Math.max(this.T, Math.min(this.B, b.y + b.vy * lead));
      }
      const dx = gx - p.tx;
      const dy = gy - p.ty;
      const d = Math.hypot(dx, dy);
      const aiMove = diff === 'extreme' ? 580 : diff === 'hard' ? 475 : diff === 'easy' ? 245 : 355;
      if (d > 2) this._clampPlayer(1, p.tx + (dx / d) * Math.min(d, aiMove * dt), p.ty + (dy / d) * Math.min(d, aiMove * dt));
      const lobChance = diff === 'extreme' ? 0.11 : diff === 'hard' ? 0.07 : diff === 'easy' ? 0.005 : 0.03;
      p.lob = this.players[0].x > W / 2 - 145 && Math.random() < lobChance;
    }

    // Move players with realistic athletic running speed
    for (const p of this.players) {
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const d = Math.hypot(dx, dy);
      const maxMove = 430 * dt;
      if (d > 0.5) {
        p.x += (dx / d) * Math.min(d, maxMove);
        p.y += (dy / d) * Math.min(d, maxMove);
      }
      if (p.swing > 0) p.swing = Math.max(0, p.swing - dt);
    }

    // 3D Tennis Ball Physics
    const b = this.ball;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vz -= 640 * dt;
    b.z += b.vz * dt;

    // Track which side of the net the ball is on
    const curSide = b.x < W / 2 ? 0 : 1;
    if (curSide !== b.side) {
      b.side = curSide;
      b.bouncesOnSide = 0;
    }

    // Ground bounce & 1-Bounce Rule!
    if (b.z <= 0) {
      b.z = 0;
      const inCourt = b.x >= this.L && b.x <= this.R && b.y >= this.T && b.y <= this.B;
      b.bouncesOnSide++;
      this.clayMarks.push({ x: b.x, y: b.y, a: 1, inCourt });
      sfx.bounce();

      if (b.bouncesOnSide === 1 && !inCourt) {
        // Ball landed OUT! Point to the opponent of whoever hit it last!
        this._awardPoint(1 - b.lastHit, 'OUT!');
        return;
      }
      if (b.bouncesOnSide >= 2) {
        // Double bounce! Player on this side failed to reach it!
        this._awardPoint(1 - curSide, 'WINNER!');
        return;
      }
      b.vz = Math.max(195, Math.abs(b.vz) * 0.78);
      b.vx *= 0.88;
      b.vy *= 0.88;
    }

    // Auto/Timed Racket Strike when ball enters player's racket reach!
    for (let i = 0; i < 2; i++) {
      const p = this.players[i];
      const approaching = i === 0 ? b.vx < 0 : b.vx > 0;
      const dist = Math.hypot(b.x - p.x, b.y - p.y);
      if (approaching && dist < 46 && b.z < 110) {
        const isVolley = b.bouncesOnSide === 0 && (i === 0 ? p.x > W / 2 - 175 : p.x < W / 2 + 175);
        const isLob = p.lob;
        p.lob = false;
        p.swing = 0.28;

        const dir = i === 0 ? 1 : -1;
        const aimAngleY = (b.y - p.y) / 42; // Hit above/below center steers cross-court vs down-the-line!
        const targetY = Math.max(this.T + 26, Math.min(this.B - 26, H / 2 + aimAngleY * 210 + (Math.random() - 0.5) * 35));
        const targetX = i === 0 ? (isLob ? this.R - 55 : (isVolley ? W / 2 + 170 : this.R - 95))
                                : (isLob ? this.L + 55 : (isVolley ? W / 2 - 170 : this.L + 95));

        const flightT = isLob ? 1.28 : (isVolley ? 0.58 : 0.84);
        b.vx = (targetX - b.x) / flightT;
        b.vy = (targetY - b.y) / flightT;
        b.vz = (0 - b.z + 0.5 * 640 * flightT * flightT) / flightT;
        b.lastHit = i;
        b.bouncesOnSide = 0;
        b.side = i;
        sfx.tennisHit(isVolley ? 0.95 : 0.72);
        if (isLob) this.ctx.onStatus(`${i === 0 ? this.ctx.p1Name : this.ctx.p2Name} hits a HIGH LOB!`);
        else if (isVolley) this.ctx.onStatus(`${i === 0 ? this.ctx.p1Name : this.ctx.p2Name} crisp NET VOLLEY!`);
      }
    }

    // Far out-of-bounds fallback
    if (b.x < -30 || b.x > W + 30 || b.y < -30 || b.y > H + 30) {
      this._awardPoint(b.bouncesOnSide >= 1 ? b.lastHit : 1 - b.lastHit, b.bouncesOnSide >= 1 ? 'WINNER!' : 'OUT!');
    }

    if (this.ctx.playMode === 'online' && this._isAuthoritative()) {
      this.syncAccum += dt;
      if (this.syncAccum >= 0.03) {
        this.syncAccum = 0;
        this.ctx.sendEvent('tn_snap', {
          b: { x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z), vx: Math.round(b.vx), vy: Math.round(b.vy) },
          p0x: Math.round(this.players[0].x), p0y: Math.round(this.players[0].y),
          s0: this.scores[0], s1: this.scores[1],
        }, false);
      }
    }
  }

  _awardPoint(winner, callout) {
    this.scores[winner]++;
    this.state = 'pause';
    this.pauseTimer = 1.05;
    this.ctx.onScore(this.scores[0], this.scores[1]);
    sfx.point();
    const who = winner === 0 ? this.ctx.p1Name : this.ctx.p2Name;
    this.ctx.onBanner(callout, `Point ${who} (${this.scores[0]} — ${this.scores[1]})`, 950);
  }

  render(g) {
    // Roland Garros Clay Court surround
    g.fillStyle = '#7c2d12';
    g.fillRect(0, 0, W, H);

    // Main Clay Court
    const cw = this.R - this.L;
    const ch = this.B - this.T;
    g.fillStyle = '#c2410c';
    g.fillRect(this.L, this.T, cw, ch);

    // Crisp White Tennis Court Lines
    g.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    g.lineWidth = 3;
    g.strokeRect(this.L, this.T, cw, ch);

    // Doubles alleys
    g.beginPath();
    g.moveTo(this.L, this.T + 46); g.lineTo(this.R, this.T + 46);
    g.moveTo(this.L, this.B - 46); g.lineTo(this.R, this.B - 46);
    // Service lines
    const srvL = this.L + cw * 0.25;
    const srvR = this.R - cw * 0.25;
    g.moveTo(srvL, this.T + 46); g.lineTo(srvL, this.B - 46);
    g.moveTo(srvR, this.T + 46); g.lineTo(srvR, this.B - 46);
    // Center service line
    g.moveTo(srvL, H / 2); g.lineTo(srvR, H / 2);
    g.stroke();

    // Central Tennis Net
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(W / 2 - 2, this.T - 14, 12, ch + 28);
    g.fillStyle = '#f8fafc';
    g.fillRect(W / 2 - 3, this.T - 16, 6, ch + 32);

    // Clay bounce marks
    for (const m of this.clayMarks) {
      g.strokeStyle = m.inCourt ? `rgba(254, 240, 138, ${m.a})` : `rgba(248, 113, 113, ${m.a})`;
      g.lineWidth = 2.5;
      g.beginPath(); g.arc(m.x, m.y, 10, 0, Math.PI * 2); g.stroke();
    }

    // Overhead Tennis Players + Animated Swinging Rackets
    this.players.forEach((p, idx) => {
      const col = idx === 0 ? '#38bdf8' : '#fb7185';
      const dir = idx === 0 ? 1 : -1;
      // Racket swing arc
      const swingAng = p.swing > 0 ? (0.28 - p.swing) * 9 - 1.1 : -0.6;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(dir === 1 ? swingAng : Math.PI - swingAng);
      g.strokeStyle = '#e2e8f0';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(14, 0); g.lineTo(30, 0); g.stroke();
      g.strokeStyle = '#fde047';
      g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(38, 0, 12, 9, 0, 0, Math.PI * 2); g.stroke();
      g.restore();

      // Player shadow + shoulders + head
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath(); g.arc(p.x + 4, p.y + 5, 19, 0, Math.PI * 2); g.fill();
      g.fillStyle = col;
      g.beginPath(); g.arc(p.x, p.y, 18, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2.5;
      g.stroke();
      g.fillStyle = '#0f172a';
      g.beginPath(); g.arc(p.x + dir * 4, p.y, 7, 0, Math.PI * 2); g.fill();
    });

    // Tennis Ball shadow + 3D lifted neon yellow ball
    const b = this.ball;
    const hScale = 1 + Math.max(0, b.z) * 0.0085;
    g.fillStyle = 'rgba(0, 0, 0, 0.36)';
    g.beginPath();
    g.ellipse(b.x + b.z * 0.16, b.y + 7 + b.z * 0.22, 10, 6.5, 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#d9f99d';
    g.strokeStyle = '#65a30d';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(b.x, b.y - b.z * 0.48, 9.5 * hScale, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
}

// =========================================================================
// 4. CONNECT 4 (Gravity-Bounce Disc Physics + Smart Minimax AI!)
// =========================================================================
export class Connect4Game {
  constructor(ctx) {
    this.ctx = ctx;
    this.width = W;
    this.height = H;
    this.COLS = 7;
    this.ROWS = 6;
    this.grid = Array.from({ length: 6 }, () => Array(7).fill(-1));
    this.turn = 0; // 0 = Blue/Red? Let's use Blue (P1) vs Yellow/Red (P2) — Classic Red vs Yellow!
    this.hoverCol = 3;
    this.falling = null; // { col, targetRow, y, vy, team, bounces }
    this.winCells = [];
    this.state = 'play'; // 'play' | 'dropping' | 'over'
    this.aiTimer = 0;

    // Board geometry centered nicely inside 960x560
    this.cell = 74;
    this.boardW = this.COLS * this.cell;
    this.boardH = this.ROWS * this.cell;
    this.boardX = (W - this.boardW) / 2;
    this.boardY = H - this.boardH - 22;

    this.ctx.onScore(0, 0);
    this._syncStatus();
  }

  getControlsHint() {
    return 'Click any column to drop your disc! Connect 4 horizontally, vertically, or diagonally to win.';
  }

  _canPlay() {
    if (this.state !== 'play') return false;
    if (this.ctx.playMode === 'local') return true;
    if (this.ctx.playMode === 'ai') return this.turn === 0;
    return this.turn === this.ctx.mySeat;
  }

  _syncStatus() {
    if (this.state === 'over') return;
    const who = this.turn === 0 ? this.ctx.p1Name : this.ctx.p2Name;
    this.ctx.onStatus(`${who}'s Turn — Click a column to drop!`);
  }

  _colFromX(x) {
    const c = Math.floor((x - this.boardX) / this.cell);
    return Math.max(0, Math.min(this.COLS - 1, c));
  }

  onPointerMove(x) {
    this.hoverCol = this._colFromX(x);
  }

  onPointerDown(x) {
    if (!this._canPlay()) return;
    const col = this._colFromX(x);
    this._dropInColumn(col, true);
  }

  onPointerUp() {}

  _dropInColumn(col, broadcast = false) {
    if (this.state !== 'play') return false;
    let targetRow = -1;
    for (let r = this.ROWS - 1; r >= 0; r--) {
      if (this.grid[r][col] === -1) {
        targetRow = r;
        break;
      }
    }
    if (targetRow < 0) return false;

    this.falling = {
      col,
      targetRow,
      y: this.boardY - this.cell * 0.65,
      vy: 0,
      team: this.turn,
      bounces: 0,
    };
    this.state = 'dropping';

    if (broadcast && this.ctx.playMode === 'online') {
      this.ctx.sendEvent('c4_drop', { col, turn: this.turn }, false);
    }
    return true;
  }

  onNetEvent(kind, data) {
    if (kind === 'c4_drop' && typeof data.col === 'number') {
      this.turn = data.turn;
      this.state = 'play';
      this._dropInColumn(data.col, false);
    }
  }

  _findWin(board, team) {
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < this.ROWS; r++) {
      for (let c = 0; c < this.COLS; c++) {
        if (board[r][c] !== team) continue;
        for (const [dr, dc] of dirs) {
          const cells = [[r, c]];
          for (let k = 1; k < 4; k++) {
            const nr = r + dr * k, nc = c + dc * k;
            if (nr >= 0 && nr < this.ROWS && nc >= 0 && nc < this.COLS && board[nr][nc] === team) {
              cells.push([nr, nc]);
            } else break;
          }
          if (cells.length === 4) return cells;
        }
      }
    }
    return null;
  }

  // Smart Depth-4 Alpha-Beta Minimax AI
  _chooseAICol() {
    const valid = [];
    for (const c of [3, 2, 4, 1, 5, 0, 6]) {
      if (this.grid[0][c] === -1) valid.push(c);
    }
    if (!valid.length) return 0;

    const getRow = (b, c) => {
      for (let r = this.ROWS - 1; r >= 0; r--) if (b[r][c] === -1) return r;
      return -1;
    };

    const scoreWindow = (win) => {
      let ai = 0, hu = 0, emp = 0;
      for (const v of win) { if (v === 1) ai++; else if (v === 0) hu++; else emp++; }
      if (ai === 4) return 10000;
      if (hu === 4) return -10000;
      if (ai === 3 && emp === 1) return 18;
      if (ai === 2 && emp === 2) return 4;
      if (hu === 3 && emp === 1) return -22;
      return 0;
    };

    const evalBoard = (b) => {
      let sc = 0;
      for (let r = 0; r < this.ROWS; r++) if (b[r][3] === 1) sc += 5;
      for (let r = 0; r < this.ROWS; r++) {
        for (let c = 0; c < this.COLS - 3; c++) sc += scoreWindow([b[r][c], b[r][c+1], b[r][c+2], b[r][c+3]]);
      }
      for (let c = 0; c < this.COLS; c++) {
        for (let r = 0; r < this.ROWS - 3; r++) sc += scoreWindow([b[r][c], b[r+1][c], b[r+2][c], b[r+3][c]]);
      }
      for (let r = 0; r < this.ROWS - 3; r++) {
        for (let c = 0; c < this.COLS - 3; c++) {
          sc += scoreWindow([b[r][c], b[r+1][c+1], b[r+2][c+2], b[r+3][c+3]]);
          sc += scoreWindow([b[r+3][c], b[r+2][c+1], b[r+1][c+2], b[r][c+3]]);
        }
      }
      return sc;
    };

    const minimax = (b, depth, alpha, beta, maxing) => {
      if (this._findWin(b, 1)) return 9000 + depth;
      if (this._findWin(b, 0)) return -9000 - depth;
      const cols = [3, 2, 4, 1, 5, 0, 6].filter((c) => b[0][c] === -1);
      if (!cols.length || depth === 0) return evalBoard(b);

      if (maxing) {
        let best = -1e9;
        for (const c of cols) {
          const r = getRow(b, c);
          b[r][c] = 1;
          best = Math.max(best, minimax(b, depth - 1, alpha, beta, false));
          b[r][c] = -1;
          alpha = Math.max(alpha, best);
          if (alpha >= beta) break;
        }
        return best;
      } else {
        let best = 1e9;
        for (const c of cols) {
          const r = getRow(b, c);
          b[r][c] = 0;
          best = Math.min(best, minimax(b, depth - 1, alpha, beta, true));
          b[r][c] = -1;
          beta = Math.min(beta, best);
          if (alpha >= beta) break;
        }
        return best;
      }
    };

    const diff = this.ctx.botDifficulty || 'medium';
    const searchDepth = diff === 'extreme' ? 6 : diff === 'hard' ? 5 : diff === 'easy' ? 1 : 3;
    const blunderNoise = diff === 'extreme' ? 0.0 : diff === 'hard' ? 0.4 : diff === 'easy' ? 32 : 2.5;

    const copy = this.grid.map((row) => row.slice());
    // Easy bot occasionally picks a random valid column if no immediate win
    if (diff === 'easy' && Math.random() < 0.25) {
      return valid[Math.floor(Math.random() * valid.length)];
    }

    let bestCol = valid[0];
    let bestVal = -1e9;
    for (const c of valid) {
      const r = getRow(copy, c);
      copy[r][c] = 1;
      const val = minimax(copy, searchDepth, -1e9, 1e9, false) + (Math.random() - 0.5) * blunderNoise;
      copy[r][c] = -1;
      if (val > bestVal) { bestVal = val; bestCol = c; }
    }
    return bestCol;
  }

  update(dt) {
    if (this.state === 'over') return;

    if (this.state === 'dropping' && this.falling) {
      const f = this.falling;
      const targetY = this.boardY + (f.targetRow + 0.5) * this.cell;
      f.vy += 2600 * dt; // Crisp gravity!
      f.y += f.vy * dt;
      if (f.y >= targetY) {
        f.y = targetY;
        if (Math.abs(f.vy) > 190 && f.bounces < 2) {
          f.vy = -Math.abs(f.vy) * 0.28;
          f.bounces++;
          sfx.discDrop();
        } else {
          // Landed!
          sfx.discDrop();
          this.grid[f.targetRow][f.col] = f.team;
          const win = this._findWin(this.grid, f.team);
          this.falling = null;

          if (win) {
            this.winCells = win;
            this.state = 'over';
            sfx.win();
            const who = f.team === 0 ? this.ctx.p1Name : this.ctx.p2Name;
            this.ctx.onScore(f.team === 0 ? 1 : 0, f.team === 1 ? 1 : 0);
            this.ctx.onGameOver(f.team, `${who} connected 4 in a row!`);
            return;
          }

          // Check draw
          if (this.grid[0].every((v) => v !== -1)) {
            this.state = 'over';
            this.ctx.onGameOver(-1, 'Board is full — Draw!');
            return;
          }

          this.turn = 1 - this.turn;
          this.state = 'play';
          this.aiTimer = 0;
          this._syncStatus();
        }
      }
      return;
    }

    if (this.state === 'play' && this.ctx.playMode === 'ai' && this.turn === 1) {
      this.aiTimer += dt;
      if (this.aiTimer >= 0.42) {
        this.aiTimer = 0;
        this._dropInColumn(this._chooseAICol(), false);
      }
    }
  }

  _drawDisc(g, cx, cy, r, team, glow = false) {
    const grad = g.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.12, cx, cy, r);
    if (team === 0) {
      grad.addColorStop(0, '#7dd3fc');
      grad.addColorStop(0.6, '#0284c7');
      grad.addColorStop(1, '#075985');
    } else {
      grad.addColorStop(0, '#fda4af');
      grad.addColorStop(0.6, '#e11d48');
      grad.addColorStop(1, '#881337');
    }
    if (glow) {
      g.shadowColor = '#fde047';
      g.shadowBlur = 22;
    }
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;

    g.strokeStyle = glow ? '#fde047' : 'rgba(255,255,255,0.45)';
    g.lineWidth = glow ? 4 : 2;
    g.beginPath();
    g.arc(cx, cy, r * 0.74, 0, Math.PI * 2);
    g.stroke();
  }

  render(g) {
    g.fillStyle = '#090d16';
    g.fillRect(0, 0, W, H);

    const discR = this.cell * 0.39;

    // Hover preview disc above rack
    if (this._canPlay() && this.grid[0][this.hoverCol] === -1) {
      const hx = this.boardX + (this.hoverCol + 0.5) * this.cell;
      const hy = this.boardY - this.cell * 0.56;
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(this.boardX + this.hoverCol * this.cell, this.boardY, this.cell, this.boardH);
      this._drawDisc(g, hx, hy, discR, this.turn, false);
    }

    // Falling disc (drawn behind rack mask)
    if (this.falling) {
      const fx = this.boardX + (this.falling.col + 0.5) * this.cell;
      this._drawDisc(g, fx, this.falling.y, discR, this.falling.team, false);
    }

    // Placed discs
    for (let r = 0; r < this.ROWS; r++) {
      for (let c = 0; c < this.COLS; c++) {
        const val = this.grid[r][c];
        if (val === -1) continue;
        const cx = this.boardX + (c + 0.5) * this.cell;
        const cy = this.boardY + (r + 0.5) * this.cell;
        const isWin = this.winCells.some(([wr, wc]) => wr === r && wc === c);
        this._drawDisc(g, cx, cy, discR, val, isWin);
      }
    }

    // Classic Blue Connect 4 Rack Frame (with punched holes via even-odd fill!)
    g.save();
    g.beginPath();
    g.roundRect(this.boardX - 10, this.boardY - 8, this.boardW + 20, this.boardH + 18, 12);
    for (let r = 0; r < this.ROWS; r++) {
      for (let c = 0; c < this.COLS; c++) {
        const cx = this.boardX + (c + 0.5) * this.cell;
        const cy = this.boardY + (r + 0.5) * this.cell;
        g.moveTo(cx + discR, cy);
        g.arc(cx, cy, discR, 0, Math.PI * 2, true);
      }
    }
    const rackGrad = g.createLinearGradient(this.boardX, this.boardY, this.boardX, this.boardY + this.boardH);
    rackGrad.addColorStop(0, '#2563eb');
    rackGrad.addColorStop(1, '#1e3a8a');
    g.fillStyle = rackGrad;
    g.fill('evenodd');
    g.strokeStyle = '#60a5fa';
    g.lineWidth = 2.5;
    g.strokeRect(this.boardX - 10, this.boardY - 8, this.boardW + 20, this.boardH + 18);
    g.restore();

    // Winning 4-in-a-row laser highlight
    if (this.winCells.length === 4) {
      const a = this.winCells[0];
      const b = this.winCells[3];
      g.strokeStyle = '#fde047';
      g.lineWidth = 6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(this.boardX + (a[1] + 0.5) * this.cell, this.boardY + (a[0] + 0.5) * this.cell);
      g.lineTo(this.boardX + (b[1] + 0.5) * this.cell, this.boardY + (b[0] + 0.5) * this.cell);
      g.stroke();
    }
  }
}
