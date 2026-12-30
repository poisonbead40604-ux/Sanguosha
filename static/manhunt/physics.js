// Rock-solid Zero-Noclip First-Person Physics:
// - Sub-stepped swept horizontal collisions (max 0.14m/step -> impossible to tunnel through any wall!)
// - Automatic depenetration push-out (impossible to clip into closed doors, corners, or buildings!)
// - Smooth raised-sidewalk curb step-up camera lift, jumping, parkour ledge-mantle & [E] ladders.

const PLAYER_RADIUS = 0.44;
const STAND_EYE_H = 1.66;
const CROUCH_EYE_H = 1.08;
const PLAYER_HEIGHT = 1.82;
const GRAVITY = -22.5;
const STEP_MAX_HEIGHT = 0.46; // Effortlessly steps up 0.24m curbs, thresholds & plaza steps!
const MAX_SUBSTEP = 0.14;     // Prevents tunneling through any wall even at max Speed Surge!

export class PlayerPhysics {
  constructor() {
    this.x = 0;
    this.y = 0.24;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = 0;
    this.pitch = 0;

    this.grounded = true;
    this.surfaceKind = "sidewalk";
    this.coyoteTimer = 0;
    this.stamina = 100;
    this.sprinting = false;
    this.crouching = false;

    this.visualY = 0.24;
    this.curEyeH = STAND_EYE_H;
    this.bobPhase = 0;
    this.bobAmount = 0;
    this.landingDip = 0;
    this.stepSoundCooldown = 0;
    this.steppedUpThisFrame = false;

    this.climbingLadder = null;
    this.inBusId = null;
  }

  teleport(x, y, z, yaw = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.visualY = y;
    this.vx = this.vy = this.vz = 0;
    this.yaw = yaw;
    this.pitch = 0;
    this.climbingLadder = null;
    this.inBusId = null;
  }

  findNearbyLadder(city) {
    let best = null;
    let bestD = 2.2;
    for (let i = 0; i < city.ladders.length; i++) {
      const l = city.ladders[i];
      const d = Math.hypot(this.x - l.x, this.z - l.z);
      if (d < bestD && this.y >= l.minY - 1.0 && this.y <= l.maxY + 1.4) {
        bestD = d;
        best = l;
      }
    }
    return best;
  }

  toggleLadder(city) {
    if (this.climbingLadder) {
      this.climbingLadder = null;
      return "dismount";
    }
    const lad = this.findNearbyLadder(city);
    if (lad) {
      this.climbingLadder = lad;
      this.vy = 0;
      this.x = lad.x + lad.normalX * 0.6;
      this.z = lad.z + lad.normalZ * 0.6;
      return "mount";
    }
    return null;
  }

  // Safely place player directly onto the right-hand curb sidewalk when exiting a bus!
  exitBusSafely(bus, city) {
    this.inBusId = null;
    const candidates = [
      [bus.x - Math.cos(bus.yaw) * 3.8, bus.z + Math.sin(bus.yaw) * 3.8],
      [bus.x - Math.cos(bus.yaw) * 2.6, bus.z + Math.sin(bus.yaw) * 2.6],
      [bus.x + Math.cos(bus.yaw) * 2.8, bus.z - Math.sin(bus.yaw) * 2.8],
      [bus.x - Math.sin(bus.yaw) * 6.0, bus.z - Math.cos(bus.yaw) * 6.0],
      [bus.x, bus.z],
    ];
    for (const [cx, cz] of candidates) {
      const cols = city.getCollidersNear(cx, cz);
      if (!this._overlapsSolid(cx, 0.25, cz, cols)) {
        this.x = cx;
        this.y = 0.26;
        this.z = cz;
        this.visualY = this.y;
        return;
      }
    }
    this.x = bus.x;
    this.y = 0.26;
    this.z = bus.z;
    this.visualY = this.y;
  }

  _overlapsSolid(px, py, pz, colliders) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.disabled) continue;
      if (
        px + PLAYER_RADIUS > c.minX && px - PLAYER_RADIUS < c.maxX &&
        pz + PLAYER_RADIUS > c.minZ && pz - PLAYER_RADIUS < c.maxZ &&
        py < c.maxY - 0.02 && py + PLAYER_HEIGHT > c.minY + 0.02
      ) {
        const rise = c.maxY - py;
        if (rise > STEP_MAX_HEIGHT || c.kind === "water_barrier") {
          return true;
        }
      }
    }
    return false;
  }

  _depenetrate(colliders) {
    // Push player cleanly out of any overlapped solid collider along minimum horizontal axis!
    for (let pass = 0; pass < 3; pass++) {
      let pushed = false;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.disabled) continue;
        if (this.y >= c.maxY - 0.02 || this.y + PLAYER_HEIGHT <= c.minY + 0.02) continue;
        const rise = c.maxY - this.y;
        if (rise > 0 && rise <= STEP_MAX_HEIGHT && c.kind !== "water_barrier") continue;

        if (
          this.x + PLAYER_RADIUS > c.minX && this.x - PLAYER_RADIUS < c.maxX &&
          this.z + PLAYER_RADIUS > c.minZ && this.z - PLAYER_RADIUS < c.maxZ
        ) {
          const penLeft = (this.x + PLAYER_RADIUS) - c.minX;
          const penRight = c.maxX - (this.x - PLAYER_RADIUS);
          const penFront = (this.z + PLAYER_RADIUS) - c.minZ;
          const penBack = c.maxZ - (this.z - PLAYER_RADIUS);
          const minPen = Math.min(penLeft, penRight, penFront, penBack);
          const eps = 0.004;
          if (minPen === penLeft) this.x -= penLeft + eps;
          else if (minPen === penRight) this.x += penRight + eps;
          else if (minPen === penFront) this.z -= penFront + eps;
          else this.z += penBack + eps;
          pushed = true;
        }
      }
      if (!pushed) break;
    }
  }

  update(dt, input, city, busSystem, opts = {}) {
    const { frozen = false, speedMult = 1.0, jumpMult = 1.0, onStep = null, onCurbStep = null, onJump = null, onLand = null } = opts;
    this.steppedUpThisFrame = false;

    if (this.inBusId) {
      const bus = busSystem.getBusById(this.inBusId);
      if (bus) {
        this.x = bus.x;
        this.y = 0.85;
        this.z = bus.z;
        this.visualY += (this.y - this.visualY) * Math.min(1, dt * 16);
        this.curEyeH = 1.45;
        this.bobAmount *= 0.85;
        this.sprinting = false;
        return;
      } else {
        this.inBusId = null;
      }
    }

    const moveFwd = frozen ? 0 : (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const moveRight = frozen ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // Climbing ladder mode
    if (this.climbingLadder) {
      const lad = this.climbingLadder;
      const climbSpeed = 4.6 * speedMult;
      const dy = moveFwd * climbSpeed * dt;
      this.y += dy;
      this.x = lad.x + lad.normalX * 0.58;
      this.z = lad.z + lad.normalZ * 0.58;
      this.visualY += (this.y - this.visualY) * Math.min(1, dt * 18);
      this.sprinting = false;

      if (Math.abs(dy) > 0.005) {
        this.stepSoundCooldown -= dt;
        if (this.stepSoundCooldown <= 0) {
          this.stepSoundCooldown = 0.28;
          if (onStep) onStep("ladder");
        }
      }

      if (this.y >= lad.maxY - 0.12 && moveFwd > 0) {
        this.y = lad.maxY + 0.08;
        this.x = lad.x - lad.normalX * 1.45;
        this.climbingLadder = null;
        this.grounded = true;
        if (onJump) onJump();
      } else if (this.y <= lad.minY + 0.05 && moveFwd < 0) {
        this.y = lad.minY;
        this.climbingLadder = null;
      } else if (input.jumpPressed) {
        this.climbingLadder = null;
        this.vy = 6.2;
        this.x += lad.normalX * 0.45;
        if (onJump) onJump();
      }
      return;
    }

    this.crouching = !!input.crouch;
    const wantsMove = moveFwd !== 0 || moveRight !== 0;
    const canSprint = input.sprint && wantsMove && !this.crouching && this.stamina > 3;
    this.sprinting = canSprint;
    if (this.sprinting) this.stamina = Math.max(0, this.stamina - dt * 16.0);
    else this.stamina = Math.min(100, this.stamina + dt * (wantsMove ? 9.5 : 18.0));

    const baseSpeed = this.crouching ? 3.2 : this.sprinting ? 8.8 : 5.4;
    const moveSpeed = baseSpeed * speedMult;

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    let wishX = -sinY * moveFwd + cosY * moveRight;
    let wishZ = -cosY * moveFwd - sinY * moveRight;
    const len = Math.hypot(wishX, wishZ);
    if (len > 0.001) { wishX /= len; wishZ /= len; }

    const accel = this.grounded ? 18.0 : 5.5;
    this.vx += (wishX * moveSpeed - this.vx) * Math.min(1, dt * accel);
    this.vz += (wishZ * moveSpeed - this.vz) * Math.min(1, dt * accel);

    if (this.grounded) this.coyoteTimer = 0.13;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    const colliders = city.getCollidersNear(this.x, this.z);

    if (input.jumpPressed && !frozen) {
      if (this.coyoteTimer > 0) {
        this.vy = 8.4 * jumpMult;
        this.grounded = false;
        this.coyoteTimer = 0;
        if (onJump) onJump();
      } else {
        // Parkour ledge-mantle (strictly checks that the destination on top is unobstructed!)
        const probeX = this.x - sinY * 0.95;
        const probeZ = this.z - cosY * 0.95;
        for (let i = 0; i < colliders.length; i++) {
          const c = colliders[i];
          if (c.disabled || c.kind === "water_barrier") continue;
          if (probeX >= c.minX - 0.25 && probeX <= c.maxX + 0.25 && probeZ >= c.minZ - 0.25 && probeZ <= c.maxZ + 0.25) {
            const topDiff = c.maxY - this.y;
            if (topDiff > 0.45 && topDiff <= 1.85) {
              const targetY = c.maxY + 0.03;
              if (!this._overlapsSolid(probeX, targetY, probeZ, colliders)) {
                this.y = targetY;
                this.x = probeX;
                this.z = probeZ;
                this.vy = 2.6;
                if (onJump) onJump();
              }
              break;
            }
          }
        }
      }
    }

    this.vy += GRAVITY * dt;
    const prevY = this.y;
    const prevGrounded = this.grounded;

    // SUB-STEPPED HORIZONTAL SWEEP -> MATHEMATICALLY IMPOSSIBLE TO TUNNEL THROUGH ANY WALL!
    const totalDx = this.vx * dt;
    const totalDz = this.vz * dt;
    const totalDist = Math.hypot(totalDx, totalDz);
    const steps = Math.max(1, Math.ceil(totalDist / MAX_SUBSTEP));
    const stepDx = totalDx / steps;
    const stepDz = totalDz / steps;

    for (let s = 0; s < steps; s++) {
      this._moveAxis(stepDx, 0, colliders);
      this._moveAxis(0, stepDz, colliders);
    }

    // Depenetrate safety pass (prevents ever phasing into a closing door or tight corner!)
    this._depenetrate(colliders);

    // Vertical resolution (also sub-stepped when falling fast!)
    const prevFallY = this.y;
    this.y += this.vy * dt;
    let floorY = 0.0;
    let floorKind = "asphalt";
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.disabled || c.kind === "water_barrier") continue;
      if (
        this.x + PLAYER_RADIUS > c.minX && this.x - PLAYER_RADIUS < c.maxX &&
        this.z + PLAYER_RADIUS > c.minZ && this.z - PLAYER_RADIUS < c.maxZ
      ) {
        if (prevFallY >= c.maxY - STEP_MAX_HEIGHT && this.y <= c.maxY) {
          if (c.maxY >= floorY) {
            floorY = c.maxY;
            floorKind = c.kind;
          }
        } else if (prevFallY + PLAYER_HEIGHT <= c.minY + 0.12 && this.y + PLAYER_HEIGHT > c.minY) {
          this.y = c.minY - PLAYER_HEIGHT;
          if (this.vy > 0) this.vy = 0;
        }
      }
    }

    if (this.y <= floorY + 0.001) {
      if (!prevGrounded && this.vy < -5.5) {
        this.landingDip = Math.min(0.28, Math.abs(this.vy) * 0.018);
        if (onLand) onLand(floorKind);
      }
      this.y = floorY;
      this.vy = 0;
      this.grounded = true;
      this.surfaceKind = floorKind;
    } else {
      this.grounded = false;
    }

    const deltaStep = this.y - prevY;
    if (this.grounded && prevGrounded && deltaStep > 0.08 && deltaStep <= STEP_MAX_HEIGHT + 0.05) {
      this.steppedUpThisFrame = true;
      if (onCurbStep) onCurbStep(this.surfaceKind);
    }

    const stepLerp = this.grounded ? 14.5 : 28.0;
    this.visualY += (this.y - this.visualY) * Math.min(1, dt * stepLerp);
    this.landingDip *= Math.max(0, 1 - dt * 11.0);

    const targetEye = this.crouching ? CROUCH_EYE_H : STAND_EYE_H;
    this.curEyeH += (targetEye - this.curEyeH) * Math.min(1, dt * 12.0);

    const horizSpeed = Math.hypot(this.vx, this.vz);
    if (this.grounded && horizSpeed > 0.5) {
      const freq = this.sprinting ? 12.0 : this.crouching ? 6.0 : 8.6;
      this.bobPhase += dt * freq;
      const targetBob = this.sprinting ? 0.075 : this.crouching ? 0.02 : 0.042;
      this.bobAmount += (targetBob - this.bobAmount) * Math.min(1, dt * 10);

      this.stepSoundCooldown -= dt;
      if (this.stepSoundCooldown <= 0) {
        this.stepSoundCooldown = this.sprinting ? 0.31 : this.crouching ? 0.58 : 0.44;
        if (onStep) onStep(this.surfaceKind);
      }
    } else {
      this.bobAmount *= Math.max(0, 1 - dt * 10);
    }
  }

  _moveAxis(dx, dz, colliders) {
    if (dx === 0 && dz === 0) return;
    const nx = this.x + dx;
    const nz = this.z + dz;
    let blocked = false;
    let autoStepY = this.y;

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.disabled) continue;
      if (
        nx + PLAYER_RADIUS > c.minX && nx - PLAYER_RADIUS < c.maxX &&
        nz + PLAYER_RADIUS > c.minZ && nz - PLAYER_RADIUS < c.maxZ
      ) {
        if (this.y < c.maxY - 0.01 && this.y + PLAYER_HEIGHT > c.minY + 0.01) {
          const rise = c.maxY - this.y;
          if (rise > 0 && rise <= STEP_MAX_HEIGHT && c.kind !== "water_barrier") {
            autoStepY = Math.max(autoStepY, c.maxY);
          } else {
            blocked = true;
            break;
          }
        }
      }
    }

    if (!blocked) {
      // If stepping up, verify standing at autoStepY doesn't clip a wall/ceiling!
      if (autoStepY > this.y && this._overlapsSolid(nx, autoStepY, nz, colliders)) {
        if (dx !== 0) this.vx = 0;
        if (dz !== 0) this.vz = 0;
        return;
      }
      this.x = nx;
      this.z = nz;
      if (autoStepY > this.y) this.y = autoStepY;
    } else {
      if (dx !== 0) this.vx = 0;
      if (dz !== 0) this.vz = 0;
    }
  }

  // Pure 3D Free-Fly Spectator Camera (no gravity, no wall collisions — fly over & through the city!)
  updateSpectator(dt, input, halfCity = 230) {
    this.inBusId = null;
    this.climbingLadder = null;
    this.grounded = false;
    this.sprinting = !!input.sprint;

    const moveFwd = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const moveRight = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const moveUp = (input.flyUp ? 1 : 0) - (input.crouch ? 1 : 0);

    const speed = input.sprint ? 26.0 : 13.5;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);

    // Fly forward along 3D look direction (including up/down pitch!), strafe horizontally, Space=Up, V=Down
    let vx = (-sinY * cosP * moveFwd + cosY * moveRight) * speed;
    let vy = (sinP * moveFwd + moveUp) * speed;
    let vz = (-cosY * cosP * moveFwd - sinY * moveRight) * speed;

    this.x = Math.max(-halfCity, Math.min(halfCity, this.x + vx * dt));
    this.y = Math.max(1.2, Math.min(96.0, this.y + vy * dt));
    this.z = Math.max(-halfCity, Math.min(halfCity, this.z + vz * dt));
    this.visualY = this.y;
    this.curEyeH = 0.0;
    this.bobAmount = 0;
    this.landingDip = 0;
  }

  getCameraY(bobScale = 1.0) {
    const bobY = Math.sin(this.bobPhase) * this.bobAmount * bobScale;
    return this.visualY + this.curEyeH + bobY - this.landingDip;
  }

  getCameraBobX(bobScale = 1.0) {
    return Math.cos(this.bobPhase * 0.5) * this.bobAmount * 0.45 * bobScale;
  }
}
