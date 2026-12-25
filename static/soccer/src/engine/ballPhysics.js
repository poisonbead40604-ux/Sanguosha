import * as THREE from 'three';
import { GOAL_DEPTH, GOAL_H, GOAL_HALF_W, GOAL_Z, POST_RADIUS } from './netPhysics.js';

export const BALL_RADIUS = 0.22;
const GRAVITY = 9.81;
const AIR_DRAG = 0.0145;      // Quadratic aerodynamic drag
const MAGNUS_COEFF = 0.0112;  // Strong, physically grounded Magnus bend/dip!
const SPIN_DECAY = 0.32;      // Gentle spin decay per second

// Compute launch velocity vector & angular velocity vector from aim, power, contact point, dominant foot & volley timing.
// aimYawRad: 0 points straight along -Z (toward goal); negative aims left (-X), positive aims right (+X).
// power: 0.15 .. 1.0
// contactX: -1 (left edge of ball -> curves right) .. +1 (right edge of ball -> curves left)
// contactY: -1 (bottom of ball -> high loft/lob) .. +1 (top of ball -> low dipping/bouncing shot)
export function computeShotKinematics({
  aimYawRad,
  power,
  contactX,
  contactY,
  dominantFoot = 'right',
  volleyQuality = 'stationary', // 'stationary' | 'perfect' | 'good' | 'poor'
}) {
  // Clamp contact point inside unit circle
  let cx = Math.max(-1, Math.min(1, contactX));
  let cy = Math.max(-1, Math.min(1, contactY));
  const cLen = Math.hypot(cx, cy);
  if (cLen > 1) {
    cx /= cLen;
    cy /= cLen;
  }

  // Volley timing effects
  let powerMult = 1.0;
  let yawError = 0;
  let pitchError = 0;
  if (volleyQuality === 'perfect') {
    powerMult = 1.07;
  } else if (volleyQuality === 'good') {
    powerMult = 0.90;
    yawError = (Math.random() - 0.5) * 0.09;
    pitchError = (Math.random() - 0.5) * 0.06;
  } else if (volleyQuality === 'poor') {
    powerMult = 0.64;
    yawError = (Math.random() - 0.5) * 0.28;
    pitchError = (Math.random() - 0.5) * 0.22;
  }

  const effPower = Math.max(0.18, Math.min(1.08, power * powerMult));

  // Forward speed: 12 m/s (soft pass/chip) up to 34 m/s (thunderbolt!)
  // Hitting extreme top/bottom transfers slightly more energy into spin & loft rather than raw forward velocity
  const offCenterPenalty = 1 - 0.14 * (cx * cx + cy * cy * 0.6);
  const speed = (11.5 + effPower * 22.8) * offCenterPenalty;

  // Continuous Contact-Y -> Launch Elevation Angle mapping:
  // cy = -1.0 (bottom) -> ~37° lofted lob
  // cy = -0.5 (lower-mid) -> ~21° rising curler
  // cy =  0.0 (center) -> ~11.5° driven strike
  // cy = +0.5 (upper-mid) -> ~5.5° low stinger/dipper
  // cy = +1.0 (top) -> ~1.5° ground-hugging dipping/bouncing daisy-cutter
  const tLoft = (1 - cy) * 0.5; // 0 (top) -> 1 (bottom)
  const basePitchDeg = 1.5 + Math.pow(tLoft, 1.48) * 35.5;
  // Slightly higher loft on lower power when chipping, flatter on full-power center strikes
  const powerPitchAdj = cy < -0.25 ? (1 - effPower) * 4.5 : effPower * 1.8;
  const pitchRad = THREE.MathUtils.degToRad(Math.max(0.5, basePitchDeg + powerPitchAdj)) + pitchError;

  const yaw = aimYawRad + yawError;
  // Forward unit vector in world XZ: yaw=0 -> (0, 0, -1), positive yaw -> +X (right)
  const dirX = Math.sin(yaw);
  const dirZ = -Math.cos(yaw);
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  const velocity = new THREE.Vector3(
    dirX * cosP * speed,
    sinP * speed,
    dirZ * cosP * speed
  );

  // Dominant foot finesse bonus:
  // Right foot natural instep curler strikes right side (cx > 0 -> curves left)
  // Left foot natural instep curler strikes left side (cx < 0 -> curves right)
  const isNaturalCurve =
    (dominantFoot === 'right' && cx > 0.1) ||
    (dominantFoot === 'left' && cx < -0.1);
  const footSpinBonus = isNaturalCurve ? 1.15 : 0.96;

  // Sidespin (omegaY): striking right (+cx) => CCW (+omegaY) => Magnus curves LEFT (-X in shot frame)
  // Striking left (-cx) => CW (-omegaY) => Magnus curves RIGHT (+X in shot frame)
  const omegaY = cx * (16 + effPower * 30) * footSpinBonus;

  // Topspin / Backspin along the shot's local right axis:
  // Local right axis = (cos(yaw), 0, sin(yaw))
  // Striking top (+cy) => forward rolling topspin (negative rotation around local right axis => downward Magnus dip!)
  // Striking bottom (-cy) => backspin (positive rotation around local right axis => upward float!)
  const localTopBack = -cy * (14 + effPower * 24);
  const rightAxisX = Math.cos(yaw);
  const rightAxisZ = Math.sin(yaw);

  const spin = new THREE.Vector3(
    rightAxisX * localTopBack,
    omegaY,
    rightAxisZ * localTopBack
  );

  return {
    velocity,
    spin,
    speedKmh: Math.round(speed * 3.6),
    curveLabel: describeShotType(cx, cy),
  };
}

export function describeShotType(cx, cy) {
  const absX = Math.abs(cx);
  let vert = 'Driven';
  if (cy <= -0.58) vert = 'Lofted Lob';
  else if (cy <= -0.22) vert = 'Rising';
  else if (cy >= 0.58) vert = 'Low Dipper';
  else if (cy >= 0.22) vert = 'Topspin Dip';

  if (absX >= 0.35) {
    const dir = cx > 0 ? 'Curl Left' : 'Curl Right';
    const mag = absX >= 0.72 ? 'Heavy ' : '';
    return `${mag}${dir} • ${vert}`;
  }
  return `${vert} Strike`;
}

// Predict a partial 3D trajectory preview (for aiming feedback without removing skill)
export function simulatePreviewPoints(startPos, kinematics, steps = 28, dt = 0.025) {
  const pos = startPos.clone();
  const vel = kinematics.velocity.clone();
  const spin = kinematics.spin.clone();
  const pts = [pos.clone()];
  const magnus = new THREE.Vector3();

  for (let i = 0; i < steps; i++) {
    const speed = vel.length();
    // Aerodynamic drag
    const dragFactor = 1 - AIR_DRAG * speed * dt;
    vel.multiplyScalar(Math.max(0.85, dragFactor));

    // Real Magnus acceleration: C_M * (spin x vel)
    magnus.crossVectors(spin, vel).multiplyScalar(MAGNUS_COEFF);
    vel.addScaledVector(magnus, dt);
    vel.y -= GRAVITY * dt;

    pos.addScaledVector(vel, dt);
    spin.multiplyScalar(Math.max(0, 1 - SPIN_DECAY * dt));

    if (pos.y < BALL_RADIUS) {
      pos.y = BALL_RADIUS;
      vel.y = Math.abs(vel.y) * 0.56;
      vel.x *= 0.82;
      vel.z *= 0.82;
    }
    pts.push(pos.clone());
  }
  return pts;
}

export class BallPhysics {
  constructor() {
    this.pos = new THREE.Vector3(0, BALL_RADIUS, -24);
    this.vel = new THREE.Vector3();
    this.spin = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.active = false;
    this.inGoal = false;
    this.hitPost = false;
    this.hitNet = false;
    this.bounces = 0;
    this.flightTime = 0;
    this.maxCurveDeviation = 0;
    this.launchPos = new THREE.Vector3();
    this.launchDirXZ = new THREE.Vector2(0, -1);
  }

  place(x, y, z) {
    this.pos.set(x, Math.max(BALL_RADIUS, y), z);
    this.vel.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.active = false;
    this.inGoal = false;
    this.hitPost = false;
    this.hitNet = false;
    this.bounces = 0;
    this.flightTime = 0;
    this.maxCurveDeviation = 0;
  }

  launch(vel, spin) {
    this.vel.copy(vel);
    this.spin.copy(spin);
    this.active = true;
    this.inGoal = false;
    this.hitPost = false;
    this.hitNet = false;
    this.bounces = 0;
    this.flightTime = 0;
    this.maxCurveDeviation = 0;
    this.launchPos.copy(this.pos);
    const len = Math.hypot(vel.x, vel.z) || 1;
    this.launchDirXZ.set(vel.x / len, vel.z / len);
  }

  // Step physics with sub-stepping for accurate goalpost/GK/net collisions
  step(dt, callbacks = {}) {
    if (!this.active) return;

    const subSteps = 3;
    const subDt = Math.min(dt, 0.05) / subSteps;
    const magnus = new THREE.Vector3();
    const rotAxis = new THREE.Vector3();
    const dq = new THREE.Quaternion();

    for (let s = 0; s < subSteps; s++) {
      this.flightTime += subDt;
      const speed = this.vel.length();

      // Drag
      if (speed > 0.001) {
        const drag = AIR_DRAG * speed * subDt;
        this.vel.multiplyScalar(Math.max(0, 1 - drag));
      }

      // Magnus effect: F_M = C_M * (omega x v)
      magnus.crossVectors(this.spin, this.vel).multiplyScalar(MAGNUS_COEFF);
      this.vel.addScaledVector(magnus, subDt);

      // Gravity
      this.vel.y -= GRAVITY * subDt;

      // Integrate position
      const prevZ = this.pos.z;
      this.pos.addScaledVector(this.vel, subDt);

      // Track visible lateral bend away from initial launch line (for HUD / replay telemetry!)
      const relX = this.pos.x - this.launchPos.x;
      const relZ = this.pos.z - this.launchPos.z;
      const perpDist = Math.abs(relX * (-this.launchDirXZ.y) + relZ * this.launchDirXZ.x);
      if (!this.inGoal && !this.hitPost && perpDist > this.maxCurveDeviation) {
        this.maxCurveDeviation = perpDist;
      }

      // Visual spin rotation of ball mesh
      const spinMag = this.spin.length();
      if (spinMag > 0.05) {
        rotAxis.copy(this.spin).divideScalar(spinMag);
        dq.setFromAxisAngle(rotAxis, spinMag * subDt);
        this.quat.premultiply(dq);
      } else if (speed > 0.2 && this.pos.y <= BALL_RADIUS + 0.04) {
        // Rolling rotation on grass
        rotAxis.set(this.vel.z, 0, -this.vel.x).normalize();
        dq.setFromAxisAngle(rotAxis, (speed / BALL_RADIUS) * subDt);
        this.quat.premultiply(dq);
      }

      // Spin decay
      this.spin.multiplyScalar(Math.max(0, 1 - SPIN_DECAY * subDt));

      // Ground / Turf bounce & grass friction
      if (this.pos.y < BALL_RADIUS) {
        this.pos.y = BALL_RADIUS;
        if (this.vel.y < -0.65) {
          this.bounces++;
          const impactSpeed = Math.abs(this.vel.y);
          // Topspin accelerates forward bounce slightly; backspin checks up!
          this.vel.y = impactSpeed * 0.56;
          this.vel.x *= 0.84;
          this.vel.z *= 0.84;
          this.spin.multiplyScalar(0.62);
          if (callbacks.onBounce) callbacks.onBounce(this.pos.clone(), impactSpeed);
        } else {
          this.vel.y = 0;
          // Grass rolling friction
          const fric = Math.max(0, 1 - 1.45 * subDt);
          this.vel.x *= fric;
          this.vel.z *= fric;
          this.spin.multiplyScalar(Math.max(0, 1 - 2.4 * subDt));
        }
      }

      // Goalposts & Crossbar exact cylinder collisions
      this._checkGoalFrameCollision(callbacks);

      // Goal Line Crossing Detection (ball crosses z < GOAL_Z inside frame!)
      if (
        !this.inGoal &&
        prevZ >= GOAL_Z &&
        this.pos.z < GOAL_Z &&
        Math.abs(this.pos.x) < GOAL_HALF_W - BALL_RADIUS * 0.35 &&
        this.pos.y < GOAL_H - BALL_RADIUS * 0.25
      ) {
        this.inGoal = true;
        if (callbacks.onGoalScored) callbacks.onGoalScored(this.pos.clone(), this.vel.clone());
      }

      // Net Containment & Real Momentum Transfer into Spring-Mass Net
      if (this.inGoal) {
        this._handleNetCollision(callbacks);
      }

      // External entity collisions (Goalkeeper, Defenders, Teammates)
      if (callbacks.onCheckEntities) {
        callbacks.onCheckEntities(this.pos, this.vel, this.spin);
      }

      // Stop if ball settles
      if (this.pos.y <= BALL_RADIUS + 0.01 && this.vel.lengthSq() < 0.04) {
        this.vel.set(0, 0, 0);
        this.spin.set(0, 0, 0);
      }
    }
  }

  _checkGoalFrameCollision(callbacks) {
    const rSum = BALL_RADIUS + POST_RADIUS;

    // Left & Right Vertical Posts at x = ±GOAL_HALF_W, z = GOAL_Z, y in [0, GOAL_H]
    for (const postX of [-GOAL_HALF_W, GOAL_HALF_W]) {
      if (this.pos.y <= GOAL_H + BALL_RADIUS) {
        const dx = this.pos.x - postX;
        const dz = this.pos.z - GOAL_Z;
        const dist = Math.hypot(dx, dz);
        if (dist < rSum && dist > 0.0001) {
          const nx = dx / dist;
          const nz = dz / dist;
          this.pos.x = postX + nx * rSum;
          this.pos.z = GOAL_Z + nz * rSum;
          const vn = this.vel.x * nx + this.vel.z * nz;
          if (vn < 0) {
            const restitution = 0.72;
            this.vel.x -= (1 + restitution) * vn * nx;
            this.vel.z -= (1 + restitution) * vn * nz;
            this.hitPost = true;
            if (callbacks.onPostHit) callbacks.onPostHit(Math.min(1, Math.abs(vn) / 20));
          }
        }
      }
    }

    // Horizontal Crossbar at y = GOAL_H, z = GOAL_Z, x in [-GOAL_HALF_W, GOAL_HALF_W]
    if (Math.abs(this.pos.x) <= GOAL_HALF_W + BALL_RADIUS) {
      const dy = this.pos.y - GOAL_H;
      const dz = this.pos.z - GOAL_Z;
      const dist = Math.hypot(dy, dz);
      if (dist < rSum && dist > 0.0001) {
        const ny = dy / dist;
        const nz = dz / dist;
        this.pos.y = GOAL_H + ny * rSum;
        this.pos.z = GOAL_Z + nz * rSum;
        const vn = this.vel.y * ny + this.vel.z * nz;
        if (vn < 0) {
          const restitution = 0.72;
          this.vel.y -= (1 + restitution) * vn * ny;
          this.vel.z -= (1 + restitution) * vn * nz;
          this.hitPost = true;
          if (callbacks.onPostHit) callbacks.onPostHit(Math.min(1, Math.abs(vn) / 20));
        }
      }
    }
  }

  _handleNetCollision(callbacks) {
    const zBack = GOAL_Z - GOAL_DEPTH + BALL_RADIUS;
    const hw = GOAL_HALF_W - BALL_RADIUS;
    const hRoof = GOAL_H - 0.1 - BALL_RADIUS;

    let collided = false;
    const impactVel = this.vel.clone();

    // Back net
    if (this.pos.z < zBack) {
      this.pos.z = zBack;
      this.vel.z = -this.vel.z * 0.16;
      this.vel.x *= 0.45;
      this.vel.y *= 0.45;
      collided = true;
    }
    // Side nets
    if (this.pos.x < -hw) {
      this.pos.x = -hw;
      this.vel.x = -this.vel.x * 0.22;
      this.vel.z *= 0.55;
      collided = true;
    } else if (this.pos.x > hw) {
      this.pos.x = hw;
      this.vel.x = -this.vel.x * 0.22;
      this.vel.z *= 0.55;
      collided = true;
    }
    // Roof net
    if (this.pos.y > hRoof) {
      this.pos.y = hRoof;
      this.vel.y = -Math.abs(this.vel.y) * 0.22;
      this.vel.z *= 0.65;
      collided = true;
    }

    if (collided && impactVel.length() > 1.8) {
      this.hitNet = true;
      if (callbacks.onNetHit) callbacks.onNetHit(this.pos.clone(), impactVel);
    }
  }
}
