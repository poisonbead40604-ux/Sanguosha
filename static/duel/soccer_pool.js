// =========================================================================
// SOCCER POOL (Billiards-Style 5v5 Turn-Based Flick Soccer)
// Real 2D rigid-body momentum collisions, angled corner rails, circular
// goalpost collisions, cue-line + deflection aiming, smart tactical AI,
// and deterministic online turn sync.
// =========================================================================
import { sfx } from './sfx.js';

export const W = 960;
export const H = 560;

const FIELD_L = 56;
const FIELD_R = W - 56;
const FIELD_T = 36;
const FIELD_B = H - 36;
const GOAL_H = 166;
const GOAL_T = H / 2 - GOAL_H / 2;
const GOAL_B = H / 2 + GOAL_H / 2;
const GOAL_DEPTH = 44;
const CORNER_CUT = 36; // 45-degree corner bevels so ball NEVER gets trapped!

const DISC_R = 25;
const DISC_MASS = 2.65;
const BALL_R = 16;
const BALL_MASS = 1.0;
const POST_R = 7.5;
const MAX_LAUNCH_SPEED = 1120;
const MAX_PULL_PX = 135;
const GOALS_TO_WIN = 3;
const TURN_SECONDS = 16;

// Classic balanced 1-2-2 kickoff formation
function makeInitialBodies() {
  const bodies = [];
  const p1Coords = [
    [FIELD_L + 58, H / 2],       // #1 GK
    [FIELD_L + 178, H / 2 - 112],// #2 Def
    [FIELD_L + 178, H / 2 + 112],// #3 Def
    [FIELD_L + 318, H / 2 - 64], // #4 Fwd
    [FIELD_L + 318, H / 2 + 64], // #5 Fwd
  ];
  const p2Coords = p1Coords.map(([x, y]) => [W - x, y]);

  p1Coords.forEach(([x, y], i) => {
    bodies.push({
      id: i,
      type: 'disc',
      team: 0,
      num: i + 1,
      x, y, vx: 0, vy: 0,
      r: DISC_R,
      mass: DISC_MASS,
    });
  });
  p2Coords.forEach(([x, y], i) => {
    bodies.push({
      id: 5 + i,
      type: 'disc',
      team: 1,
      num: i + 1,
      x, y, vx: 0, vy: 0,
      r: DISC_R,
      mass: DISC_MASS,
    });
  });
  // Index 10 is ALWAYS the soccer ball!
  bodies.push({
    id: 10,
    type: 'ball',
    team: -1,
    num: 0,
    x: W / 2,
    y: H / 2,
    vx: 0,
    vy: 0,
    r: BALL_R,
    mass: BALL_MASS,
    rot: 0,
  });
  return bodies;
}

const GOAL_POSTS = [
  { x: FIELD_L, y: GOAL_T },
  { x: FIELD_L, y: GOAL_B },
  { x: FIELD_R, y: GOAL_T },
  { x: FIELD_R, y: GOAL_B },
];

// 4 corner bevel lines (inward normals pointing into pitch)
const CORNER_PLANES = [
  { x: FIELD_L + CORNER_CUT, y: FIELD_T, nx: Math.SQRT1_2, ny: Math.SQRT1_2 },
  { x: FIELD_R - CORNER_CUT, y: FIELD_T, nx: -Math.SQRT1_2, ny: Math.SQRT1_2 },
  { x: FIELD_L + CORNER_CUT, y: FIELD_B, nx: Math.SQRT1_2, ny: -Math.SQRT1_2 },
  { x: FIELD_R - CORNER_CUT, y: FIELD_B, nx: -Math.SQRT1_2, ny: -Math.SQRT1_2 },
];

export class SoccerPoolGame {
  constructor(ctx) {
    this.ctx = ctx; // { playMode, mySeat, p1Name, p2Name, sendEvent, onScore, onStatus, onBanner, onGameOver }
    this.width = W;
    this.height = H;
    this.scores = [0, 0];
    this.turn = 0; // 0 = Blue (Left), 1 = Red (Right)
    this.state = 'aim'; // 'aim' | 'moving' | 'goal_pause' | 'over'
    this.bodies = makeInitialBodies();
    this.turnTimer = TURN_SECONDS;
    this.goalPauseTimer = 0;
    this.aiThinkTimer = 0;
    this.lastScorer = 0;
    this.confetti = [];
    this.hitSparks = [];
    this.ballTrail = [];

    // Aim drag state
    this.dragDiscIdx = -1;
    this.dragCurX = 0;
    this.dragCurY = 0;
    this.hoverDiscIdx = -1;

    this._syncHUD();
  }

  getControlsHint() {
    if (this.ctx.playMode === 'local') {
      return 'Click & drag any striker of the active team backward, aim your shot (bank shots work!), and release. First to 3 goals!';
    }
    return 'On your turn, drag any of your 5 strikers backward to aim & set power, then release to shoot! First to 3 goals wins.';
  }

  _canControlTurn() {
    if (this.state !== 'aim') return false;
    if (this.ctx.playMode === 'local') return true;
    if (this.ctx.playMode === 'ai') return this.turn === 0;
    return this.turn === this.ctx.mySeat;
  }

  _syncHUD() {
    this.ctx.onScore(this.scores[0], this.scores[1]);
    if (this.state === 'over') return;
    const teamName = this.turn === 0 ? this.ctx.p1Name : this.ctx.p2Name;
    if (this.state === 'goal_pause') {
      this.ctx.onStatus('GOAL! Resetting kickoff...');
    } else if (this.state === 'moving') {
      this.ctx.onStatus(`${teamName} shot!`);
    } else {
      const sec = Math.ceil(this.turnTimer);
      this.ctx.onStatus(`${teamName}'s Turn (${sec}s) — Drag a striker!`);
    }
  }

  onPointerDown(x, y) {
    if (!this._canControlTurn()) return;
    let bestIdx = -1;
    let bestDist = DISC_R + 14;
    for (let i = 0; i < 10; i++) {
      const b = this.bodies[i];
      if (b.team !== this.turn) continue;
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      this.dragDiscIdx = bestIdx;
      this.dragCurX = x;
      this.dragCurY = y;
    }
  }

  onPointerMove(x, y) {
    if (this.dragDiscIdx >= 0) {
      this.dragCurX = x;
      this.dragCurY = y;
      return;
    }
    this.hoverDiscIdx = -1;
    if (!this._canControlTurn()) return;
    for (let i = 0; i < 10; i++) {
      const b = this.bodies[i];
      if (b.team !== this.turn) continue;
      if (Math.hypot(x - b.x, y - b.y) <= DISC_R + 8) {
        this.hoverDiscIdx = i;
        break;
      }
    }
  }

  onPointerUp(x, y) {
    if (this.dragDiscIdx < 0) return;
    const idx = this.dragDiscIdx;
    this.dragDiscIdx = -1;
    const b = this.bodies[idx];
    const pullX = b.x - x;
    const pullY = b.y - y;
    const pullLen = Math.hypot(pullX, pullY);
    if (pullLen < 16) return; // Cancelled shot cleanly!

    const power = Math.min(1, pullLen / MAX_PULL_PX);
    // Smooth non-linear power curve gives fine control on soft touches + huge punch at max pull!
    const speed = (0.14 + Math.pow(power, 1.15) * 0.86) * MAX_LAUNCH_SPEED;
    const vx = (pullX / pullLen) * speed;
    const vy = (pullY / pullLen) * speed;

    this._launchShot(idx, vx, vy, true);
  }

  _launchShot(discIdx, vx, vy, broadcast = false) {
    const b = this.bodies[discIdx];
    if (!b || this.state !== 'aim') return;
    b.vx = vx;
    b.vy = vy;
    this.state = 'moving';
    this.dragDiscIdx = -1;
    this.ballTrail = [];
    sfx.clack(Math.min(1, Math.hypot(vx, vy) / MAX_LAUNCH_SPEED));
    this._syncHUD();

    if (broadcast && this.ctx.playMode === 'online') {
      this.ctx.sendEvent('sp_shot', { discIdx, vx, vy, turn: this.turn }, false);
    }
  }

  onNetEvent(kind, data) {
    if (kind === 'sp_shot') {
      // Snap positions if provided, then run exact same physics locally!
      if (typeof data.discIdx === 'number') {
        this.turn = data.turn;
        this.state = 'aim';
        this._launchShot(data.discIdx, data.vx, data.vy, false);
      }
    } else if (kind === 'sp_sync') {
      if (Array.isArray(data.bodies) && data.bodies.length === this.bodies.length) {
        for (let i = 0; i < this.bodies.length; i++) {
          this.bodies[i].x = data.bodies[i][0];
          this.bodies[i].y = data.bodies[i][1];
          this.bodies[i].vx = 0;
          this.bodies[i].vy = 0;
        }
      }
      this.scores = data.scores || this.scores;
      this.turn = data.turn;
      if (this.state !== 'over') {
        this.state = 'aim';
        this.turnTimer = TURN_SECONDS;
        this._syncHUD();
      }
    }
  }

  // Smart tactical AI for Solo vs AI mode (Seat 1 / Red shoots toward Left Goal at x = FIELD_L)
  // Scales cleanly across Easy / Medium / Hard bot difficulty!
  _computeAIShot() {
    const diff = this.ctx.botDifficulty || 'medium';
    const ball = this.bodies[10];
    const targetGoalX = FIELD_L - 8;
    const goalSpread = diff === 'extreme' ? 18 : diff === 'hard' ? 42 : diff === 'easy' ? 118 : 76;
    const targetGoalY = H / 2 + (Math.random() - 0.5) * goalSpread;

    // Direction from target goal through ball -> ideal contact point behind the ball!
    const bgx = ball.x - targetGoalX;
    const bgy = ball.y - targetGoalY;
    const bgLen = Math.hypot(bgx, bgy) || 1;
    const idealHitX = ball.x + (bgx / bgLen) * (DISC_R + BALL_R - 2);
    const idealHitY = ball.y + (bgy / bgLen) * (DISC_R + BALL_R - 2);

    const aimNoise = diff === 'extreme' ? 0.004 : diff === 'hard' ? 0.015 : diff === 'easy' ? 0.16 : 0.055;
    const powerScale = diff === 'hard' || diff === 'extreme' ? 1.0 : diff === 'easy' ? 0.72 : 0.88;
    const evalNoise = diff === 'extreme' ? 0.5 : diff === 'hard' ? 4 : diff === 'easy' ? 48 : 14;

    let bestScore = -1e9;
    let bestShot = null;

    for (let i = 5; i < 10; i++) {
      const d = this.bodies[i];
      // Evaluate direct attack into ideal contact point
      const dx = idealHitX - d.x;
      const dy = idealHitY - d.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;

      // Alignment with goal direction (higher = cleaner straight shot into net!)
      const goalDirX = -bgx / bgLen;
      const goalDirY = -bgy / bgLen;
      const align = nx * goalDirX + ny * goalDirY;

      // Penalize if another disc blocks the path to the ball
      let blocked = 0;
      for (let j = 0; j < 10; j++) {
        if (j === i) continue;
        const o = this.bodies[j];
        const proj = (o.x - d.x) * nx + (o.y - d.y) * ny;
        if (proj > 0 && proj < dist) {
          const perp = Math.abs((o.x - d.x) * (-ny) + (o.y - d.y) * nx);
          if (perp < DISC_R * 1.92) blocked += 1;
        }
      }

      // Bonus for attacking from right side of ball (avoid own-goals!)
      const safeSideBonus = d.x > ball.x + 8 ? 38 : (diff === 'hard' || diff === 'extreme' ? -80 : -45);
      const score = align * 125 - dist * 0.13 - blocked * (diff === 'hard' || diff === 'extreme' ? 88 : 65) + safeSideBonus + (Math.random() - 0.5) * evalNoise;

      if (score > bestScore) {
        bestScore = score;
        const pwr = (align > 0.55 ? 0.90 : 0.66) * powerScale;
        const spd = (0.34 + pwr * 0.64) * MAX_LAUNCH_SPEED;
        const baseAng = Math.atan2(ny, nx) + (Math.random() - 0.5) * aimNoise;
        bestShot = { idx: i, vx: Math.cos(baseAng) * spd, vy: Math.sin(baseAng) * spd };
      }

      // Hard AI also considers crisp top/bottom wall bank shots if direct path is blocked!
      if ((diff === 'hard' || diff === 'extreme') && blocked > 0 && d.x > ball.x - 10) {
        for (const wallY of [FIELD_T + DISC_R, FIELD_B - DISC_R]) {
          const mirrorY = 2 * wallY - idealHitY;
          const bdx = idealHitX - d.x;
          const bdy = mirrorY - d.y;
          const bDist = Math.hypot(bdx, bdy) || 1;
          const bankScore = 58 - bDist * 0.12;
          if (bankScore > bestScore) {
            bestScore = bankScore;
            const spd = 0.92 * MAX_LAUNCH_SPEED;
            bestShot = { idx: i, vx: (bdx / bDist) * spd, vy: (bdy / bDist) * spd };
          }
        }
      }
    }

    // If all direct lines risk own-goal (ball far behind Red discs), bank/clear safely toward center!
    if (!bestShot || bestScore < -20) {
      let bestI = 5;
      let bestD = 1e9;
      for (let i = 5; i < 10; i++) {
        const d = this.bodies[i];
        const dist = Math.hypot(ball.x - d.x, ball.y - d.y);
        if (dist < bestD) { bestD = dist; bestI = i; }
      }
      const d = this.bodies[bestI];
      const ang = Math.atan2(ball.y - d.y, ball.x - d.x) + (Math.random() - 0.5) * (aimNoise + 0.1);
      const spd = 0.64 * powerScale * MAX_LAUNCH_SPEED;
      bestShot = { idx: bestI, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd };
    }

    this._launchShot(bestShot.idx, bestShot.vx, bestShot.vy, false);
  }

  update(dt) {
    // Update visual sparks & confetti
    for (let i = this.hitSparks.length - 1; i >= 0; i--) {
      const s = this.hitSparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) this.hitSparks.splice(i, 1);
    }
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 260 * dt;
      c.rot += c.vr * dt;
      c.life -= dt;
      if (c.life <= 0) this.confetti.splice(i, 1);
    }

    if (this.state === 'over') return;

    if (this.state === 'goal_pause') {
      this.goalPauseTimer -= dt;
      if (this.goalPauseTimer <= 0) {
        if (this.scores[0] >= GOALS_TO_WIN || this.scores[1] >= GOALS_TO_WIN) {
          this.state = 'over';
          const winner = this.scores[0] >= GOALS_TO_WIN ? 0 : 1;
          sfx.win();
          this.ctx.onGameOver(winner, `Final Score: ${this.scores[0]} — ${this.scores[1]}`);
          return;
        }
        // Reset formation; conceded team kicks off!
        this.bodies = makeInitialBodies();
        this.turn = this.lastScorer === 0 ? 1 : 0;
        this.state = 'aim';
        this.turnTimer = TURN_SECONDS;
        this.ballTrail = [];
        this._syncHUD();
      }
      return;
    }

    if (this.state === 'aim') {
      // Turn countdown
      const prevSec = Math.ceil(this.turnTimer);
      this.turnTimer -= dt;
      if (Math.ceil(this.turnTimer) !== prevSec) {
        this._syncHUD();
      }
      if (this.turnTimer <= 0) {
        this.dragDiscIdx = -1;
        this.turn = 1 - this.turn;
        this.turnTimer = TURN_SECONDS;
        this._syncHUD();
        return;
      }
      // Solo AI turn trigger
      if (this.ctx.playMode === 'ai' && this.turn === 1) {
        this.aiThinkTimer += dt;
        if (this.aiThinkTimer >= 0.72) {
          this.aiThinkTimer = 0;
          this._computeAIShot();
        }
      }
      return;
    }

    // --- 6-SUBSTEP RIGID-BODY PHYSICS SIMULATION ---
    const subSteps = 6;
    const subDt = Math.min(dt, 0.035) / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this._physicsSubstep(subDt);
      if (this.state === 'goal_pause') break;
    }

    // Record ball trail
    const ball = this.bodies[10];
    if (Math.hypot(ball.vx, ball.vy) > 90) {
      this.ballTrail.push({ x: ball.x, y: ball.y, a: 0.65 });
      if (this.ballTrail.length > 14) this.ballTrail.shift();
    }
    for (const t of this.ballTrail) t.a *= 0.9;

    // Check if all bodies have cleanly settled
    if (this.state === 'moving') {
      let anyMoving = false;
      for (const b of this.bodies) {
        if (b.vx * b.vx + b.vy * b.vy > 28) {
          anyMoving = true;
          break;
        }
      }
      if (!anyMoving) {
        for (const b of this.bodies) { b.vx = 0; b.vy = 0; }
        const prevTurn = this.turn;
        this.turn = 1 - this.turn;
        this.state = 'aim';
        this.turnTimer = TURN_SECONDS;
        this.aiThinkTimer = 0;
        this._syncHUD();

        // In online mode, the player who just took the turn sends a tiny authoritative settled-position sync
        if (this.ctx.playMode === 'online' && prevTurn === this.ctx.mySeat) {
          this.ctx.sendEvent('sp_sync', {
            bodies: this.bodies.map((b) => [Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10]),
            scores: this.scores,
            turn: this.turn,
          }, false);
        }
      }
    }
  }

  _spawnSparks(x, y, color, count = 6) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 140;
      this.hitSparks.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, color, life: 0.22 + Math.random() * 0.12 });
    }
  }

  _triggerGoal(scoringTeam) {
    this.scores[scoringTeam]++;
    this.lastScorer = scoringTeam;
    this.state = 'goal_pause';
    this.goalPauseTimer = 1.9;
    this.ctx.onScore(this.scores[0], this.scores[1]);
    sfx.goal();

    const scorerName = scoringTeam === 0 ? this.ctx.p1Name : this.ctx.p2Name;
    this.ctx.onBanner('GOAL!', `${scorerName} scores! (${this.scores[0]} — ${this.scores[1]})`, 1600);
    this._syncHUD();

    // Confetti burst inside goal
    const gx = scoringTeam === 0 ? FIELD_R : FIELD_L;
    const cols = ['#fde047', '#38bdf8', '#fb7185', '#4ade80', '#ffffff'];
    for (let i = 0; i < 42; i++) {
      const ang = (scoringTeam === 0 ? Math.PI : 0) + (Math.random() - 0.5) * 1.9;
      const spd = 120 + Math.random() * 340;
      this.confetti.push({
        x: gx, y: H / 2 + (Math.random() - 0.5) * 80,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 90,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12,
        color: cols[i % cols.length],
        life: 1.1 + Math.random() * 0.7,
      });
    }
  }

  _physicsSubstep(dt) {
    const N = this.bodies.length;

    // 1. Integrate position & apply realistic felt/grass Coulomb + viscous friction
    for (let i = 0; i < N; i++) {
      const b = this.bodies[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const spd = Math.hypot(b.vx, b.vy);
      if (b.type === 'ball') b.rot += spd * dt * 0.055;

      if (spd > 0.001) {
        // Ball rolls slightly longer than heavy striker discs!
        const visc = b.type === 'ball' ? 1.18 : 1.72;
        const coulomb = b.type === 'ball' ? 28 : 54;
        const newSpd = Math.max(0, spd * Math.exp(-visc * dt) - coulomb * dt);
        const ratio = newSpd / spd;
        b.vx *= ratio;
        b.vy *= ratio;
      }
    }

    // 2. Pairwise elastic circle-circle collisions (exact 2D impulse + positional separation)
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const a = this.bodies[i];
        const b = this.bodies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.r + b.r;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist && distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;

          // Positional separation weighted by inverse mass
          const invA = 1 / a.mass;
          const invB = 1 / b.mass;
          const invSum = invA + invB;
          const overlap = minDist - dist;
          a.x -= nx * overlap * (invA / invSum);
          a.y -= ny * overlap * (invA / invSum);
          b.x += nx * overlap * (invB / invSum);
          b.y += ny * overlap * (invB / invSum);

          // Relative velocity along normal
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velNormal = rvx * nx + rvy * ny;
          if (velNormal < 0) {
            const isBallHit = a.type === 'ball' || b.type === 'ball';
            const e = isBallHit ? 0.91 : 0.85;
            const impulse = (-(1 + e) * velNormal) / invSum;
            a.vx -= impulse * invA * nx;
            a.vy -= impulse * invA * ny;
            b.vx += impulse * invB * nx;
            b.vy += impulse * invB * ny;

            if (Math.abs(velNormal) > 85) {
              sfx.clack(Math.min(1, Math.abs(velNormal) / 700));
              this._spawnSparks((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, isBallHit ? '#fde047' : '#e2e8f0', isBallHit ? 7 : 4);
            }
          }
        }
      }
    }

    // 3. Field Walls, Goal Mouths, Angled Corner Bevels & Goalposts
    for (let i = 0; i < N; i++) {
      const b = this.bodies[i];
      const eWall = b.type === 'ball' ? 0.84 : 0.76;
      const inGoalY = b.y > GOAL_T + b.r * 0.35 && b.y < GOAL_B - b.r * 0.35;

      // Top & bottom touchlines
      if (b.y - b.r < FIELD_T) {
        b.y = FIELD_T + b.r;
        if (b.vy < 0) {
          if (Math.abs(b.vy) > 90) sfx.wall(Math.abs(b.vy) / 600);
          b.vy = -b.vy * eWall;
        }
      } else if (b.y + b.r > FIELD_B) {
        b.y = FIELD_B - b.r;
        if (b.vy > 0) {
          if (Math.abs(b.vy) > 90) sfx.wall(Math.abs(b.vy) / 600);
          b.vy = -b.vy * eWall;
        }
      }

      // Left & right endlines (ball allowed inside goal mouth; discs bounce off endline or goal back!)
      if (b.type === 'ball' && inGoalY) {
        // Check GOAL SCORED! (ball fully crosses goal line!)
        if (b.x < FIELD_L - b.r * 0.45) {
          // Red (Seat 1) scored in Left goal!
          b.vx *= 0.25;
          b.vy *= 0.25;
          this._triggerGoal(1);
          return;
        }
        if (b.x > FIELD_R + b.r * 0.45) {
          // Blue (Seat 0) scored in Right goal!
          b.vx *= 0.25;
          b.vy *= 0.25;
          this._triggerGoal(0);
          return;
        }
      } else {
        if (b.x - b.r < FIELD_L) {
          b.x = FIELD_L + b.r;
          if (b.vx < 0) {
            if (Math.abs(b.vx) > 90) sfx.wall(Math.abs(b.vx) / 600);
            b.vx = -b.vx * eWall;
          }
        } else if (b.x + b.r > FIELD_R) {
          b.x = FIELD_R - b.r;
          if (b.vx > 0) {
            if (Math.abs(b.vx) > 90) sfx.wall(Math.abs(b.vx) / 600);
            b.vx = -b.vx * eWall;
          }
        }
      }

      // 45-degree corner bumpers (keep play flowing!)
      for (const pl of CORNER_PLANES) {
        const dist = (b.x - pl.x) * pl.nx + (b.y - pl.y) * pl.ny;
        if (dist < b.r) {
          const push = b.r - dist;
          b.x += pl.nx * push;
          b.y += pl.ny * push;
          const vn = b.vx * pl.nx + b.vy * pl.ny;
          if (vn < 0) {
            b.vx -= (1 + eWall) * vn * pl.nx;
            b.vy -= (1 + eWall) * vn * pl.ny;
          }
        }
      }

      // Circular Goalpost Collisions (authentic post clangs!)
      for (const post of GOAL_POSTS) {
        const dx = b.x - post.x;
        const dy = b.y - post.y;
        const rSum = b.r + POST_R;
        const dSq = dx * dx + dy * dy;
        if (dSq < rSum * rSum && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          b.x = post.x + nx * rSum;
          b.y = post.y + ny * rSum;
          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            b.vx -= 1.85 * vn * nx;
            b.vy -= 1.85 * vn * ny;
            if (Math.abs(vn) > 90) sfx.postClang();
          }
        }
      }
    }
  }

  render(g) {
    // 1. Stadium apron background
    g.fillStyle = '#0d1912';
    g.fillRect(0, 0, W, H);

    // 2. Striped emerald pitch
    const pitchW = FIELD_R - FIELD_L;
    const pitchH = FIELD_B - FIELD_T;
    const stripes = 10;
    const sw = pitchW / stripes;
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 === 0 ? '#1b6e3c' : '#176235';
      g.fillRect(FIELD_L + i * sw, FIELD_T, sw + 0.5, pitchH);
    }

    // 3. Chalk Pitch Markings
    g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    g.lineWidth = 2.5;
    g.strokeRect(FIELD_L, FIELD_T, pitchW, pitchH);

    // Center line & circle
    g.beginPath();
    g.moveTo(W / 2, FIELD_T);
    g.lineTo(W / 2, FIELD_B);
    g.stroke();

    g.beginPath();
    g.arc(W / 2, H / 2, 74, 0, Math.PI * 2);
    g.stroke();

    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.arc(W / 2, H / 2, 5, 0, Math.PI * 2);
    g.fill();

    // Penalty boxes
    g.strokeRect(FIELD_L, H / 2 - 125, 118, 250);
    g.strokeRect(FIELD_R - 118, H / 2 - 125, 118, 250);

    // 45-degree corner bumper cushions
    g.fillStyle = '#0f291c';
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 2;
    const drawCorner = (x1, y1, x2, y2, x3, y3) => {
      g.beginPath();
      g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.closePath();
      g.fill(); g.stroke();
    };
    drawCorner(FIELD_L, FIELD_T, FIELD_L + CORNER_CUT, FIELD_T, FIELD_L, FIELD_T + CORNER_CUT);
    drawCorner(FIELD_R, FIELD_T, FIELD_R - CORNER_CUT, FIELD_T, FIELD_R, FIELD_T + CORNER_CUT);
    drawCorner(FIELD_L, FIELD_B, FIELD_L + CORNER_CUT, FIELD_B, FIELD_L, FIELD_B - CORNER_CUT);
    drawCorner(FIELD_R, FIELD_B, FIELD_R - CORNER_CUT, FIELD_B, FIELD_R, FIELD_B - CORNER_CUT);

    // 4. Recessed Goal Nets (Left = Blue's goal, Right = Red's goal)
    const drawGoal = (x, w, accent) => {
      g.fillStyle = 'rgba(8, 12, 18, 0.72)';
      g.fillRect(x, GOAL_T, w, GOAL_H);
      g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      g.lineWidth = 1;
      for (let gx = x + 10; gx < x + w; gx += 11) {
        g.beginPath(); g.moveTo(gx, GOAL_T); g.lineTo(gx, GOAL_B); g.stroke();
      }
      for (let gy = GOAL_T + 11; gy < GOAL_B; gy += 12) {
        g.beginPath(); g.moveTo(x, gy); g.lineTo(x + w, gy); g.stroke();
      }
      g.strokeStyle = accent;
      g.lineWidth = 3.5;
      g.strokeRect(x, GOAL_T, w, GOAL_H);
    };
    drawGoal(FIELD_L - GOAL_DEPTH, GOAL_DEPTH, '#38bdf8');
    drawGoal(FIELD_R, GOAL_DEPTH, '#fb7185');

    // 5. Ball speed trail
    for (const tr of this.ballTrail) {
      g.fillStyle = `rgba(255, 255, 255, ${tr.a * 0.28})`;
      g.beginPath();
      g.arc(tr.x, tr.y, BALL_R * 0.72, 0, Math.PI * 2);
      g.fill();
    }

    // 6. Active Turn Selection Glow & Cue Aiming Trajectory!
    if (this.state === 'aim' && this._canControlTurn()) {
      const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.007);
      for (let i = 0; i < 10; i++) {
        const b = this.bodies[i];
        if (b.team !== this.turn) continue;
        g.beginPath();
        g.arc(b.x, b.y, b.r + 5 + (i === this.hoverDiscIdx ? 3 : 0), 0, Math.PI * 2);
        g.strokeStyle = b.team === 0
          ? `rgba(56, 189, 248, ${i === this.hoverDiscIdx ? 0.95 : 0.35 + pulse * 0.35})`
          : `rgba(251, 113, 133, ${i === this.hoverDiscIdx ? 0.95 : 0.35 + pulse * 0.35})`;
        g.lineWidth = i === this.hoverDiscIdx ? 3 : 2;
        g.stroke();
      }
    }

    // Cue pull-back arrow + billiard raycast preview!
    if (this.dragDiscIdx >= 0 && this.state === 'aim') {
      const b = this.bodies[this.dragDiscIdx];
      const pullX = b.x - this.dragCurX;
      const pullY = b.y - this.dragCurY;
      const pullLen = Math.hypot(pullX, pullY);
      if (pullLen >= 16) {
        const pwr = Math.min(1, pullLen / MAX_PULL_PX);
        const dx = pullX / pullLen;
        const dy = pullY / pullLen;
        const color = pwr < 0.45 ? '#4ade80' : pwr < 0.8 ? '#facc15' : '#f43f5e';

        // Power ring around striker
        g.beginPath();
        g.arc(b.x, b.y, b.r + 12 + pwr * 12, 0, Math.PI * 2);
        g.strokeStyle = color;
        g.lineWidth = 3.5;
        g.stroke();

        // Dotted forward aim line (shows length proportional to power)
        const lineLen = 90 + pwr * 220;
        g.save();
        g.setLineDash([8, 7]);
        g.strokeStyle = color;
        g.lineWidth = 3.5;
        g.beginPath();
        g.moveTo(b.x + dx * (b.r + 4), b.y + dy * (b.r + 4));
        g.lineTo(b.x + dx * lineLen, b.y + dy * lineLen);
        g.stroke();
        g.restore();

        // Arrow tip
        const tipX = b.x + dx * lineLen;
        const tipY = b.y + dy * lineLen;
        const ang = Math.atan2(dy, dx);
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(tipX + Math.cos(ang) * 10, tipY + Math.sin(ang) * 10);
        g.lineTo(tipX + Math.cos(ang + 2.4) * 11, tipY + Math.sin(ang + 2.4) * 11);
        g.lineTo(tipX + Math.cos(ang - 2.4) * 11, tipY + Math.sin(ang - 2.4) * 11);
        g.closePath();
        g.fill();
      }
    }

    // 7. Render 10 Striker Discs (glossy 3D billiard-puck look)
    for (let i = 0; i < 10; i++) {
      const b = this.bodies[i];
      // Shadow
      g.fillStyle = 'rgba(0, 0, 0, 0.36)';
      g.beginPath();
      g.arc(b.x + 3, b.y + 5, b.r, 0, Math.PI * 2);
      g.fill();

      // Metallic outer rim
      const grad = g.createRadialGradient(b.x - 7, b.y - 7, 3, b.x, b.y, b.r);
      if (b.team === 0) {
        grad.addColorStop(0, '#7dd3fc');
        grad.addColorStop(0.55, '#0284c7');
        grad.addColorStop(1, '#0c4a6e');
      } else {
        grad.addColorStop(0, '#fda4af');
        grad.addColorStop(0.55, '#e11d48');
        grad.addColorStop(1, '#881337');
      }
      g.fillStyle = grad;
      g.beginPath();
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      g.fill();

      // White inner ring
      g.strokeStyle = 'rgba(255, 255, 255, 0.82)';
      g.lineWidth = 2.6;
      g.beginPath();
      g.arc(b.x, b.y, b.r - 4.5, 0, Math.PI * 2);
      g.stroke();

      // Jersey number
      g.fillStyle = '#ffffff';
      g.font = '900 15px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(b.num), b.x, b.y + 0.5);
    }

    // 8. Render Soccer Ball (classic spinning pentagon panels!)
    const ball = this.bodies[10];
    g.fillStyle = 'rgba(0, 0, 0, 0.38)';
    g.beginPath();
    g.arc(ball.x + 3, ball.y + 4, ball.r, 0, Math.PI * 2);
    g.fill();

    g.save();
    g.translate(ball.x, ball.y);
    g.rotate(ball.rot);
    const bGrad = g.createRadialGradient(-4, -4, 2, 0, 0, ball.r);
    bGrad.addColorStop(0, '#ffffff');
    bGrad.addColorStop(0.8, '#e2e8f0');
    bGrad.addColorStop(1, '#94a3b8');
    g.fillStyle = bGrad;
    g.beginPath();
    g.arc(0, 0, ball.r, 0, Math.PI * 2);
    g.fill();

    // Classic black pentagons
    g.fillStyle = '#0f172a';
    g.beginPath();
    g.arc(0, 0, 5.2, 0, Math.PI * 2);
    g.fill();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      g.beginPath();
      g.arc(Math.cos(a) * 12.2, Math.sin(a) * 12.2, 3.8, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = '#0f172a';
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(0, 0, ball.r - 0.7, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    // 9. Goalposts on top
    for (const p of GOAL_POSTS) {
      g.fillStyle = '#f8fafc';
      g.strokeStyle = '#0f172a';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p.x, p.y, POST_R, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }

    // 10. Hit sparks & goal confetti
    for (const s of this.hitSparks) {
      g.fillStyle = s.color;
      g.globalAlpha = Math.max(0, s.life * 3.5);
      g.beginPath();
      g.arc(s.x, s.y, 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    for (const c of this.confetti) {
      g.save();
      g.translate(c.x, c.y);
      g.rotate(c.rot);
      g.fillStyle = c.color;
      g.fillRect(-4, -2.5, 8, 5);
      g.restore();
    }
  }
}
