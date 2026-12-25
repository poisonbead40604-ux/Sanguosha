import { describeShotType } from '../engine/ballPhysics.js';

// Two-Step Shooting + Smooth Dribbling Controls:
// STEP 1 ('aim_pull' on High Camera):
//   - Quick Click/Tap on grass OR WASD/Arrow keys -> Smooth real-time Dribbling!
//   - Click & Pull Back -> Pool-style Aim & Power with INFINITE virtual screen charging
//     (pulling past/near the bottom or side edges keeps smoothly charging all the way to 100%!)
//   - Release -> Locks Aim & Power and enters Step 2 Close-Up Grassy Ball Focus!
// STEP 2 ('strike_focus' on Close-Up Grassy Ball Camera):
//   - Move pointer on the 3D ball and tap/click anywhere on the ball to choose Spin & Loft and STRIKE!

export class ShotControls {
  constructor({
    canvas,
    strikeOverlayEl,
    strikeOverlayCanvas,
    powerFillEl,
    powerTextEl,
    shotTypeEl,
    strikeLiveLabelEl,
    strikeLockedPowerEl,
    volleyHudEl,
    onUpdateAim,
    onLockAim,
    onConfirmStrike,
    onReAim,
    onDribbleTap,
  }) {
    this.canvas = canvas;
    this.strikeOverlayEl = strikeOverlayEl;
    this.strikeOverlayCanvas = strikeOverlayCanvas;
    this.powerFillEl = powerFillEl;
    this.powerTextEl = powerTextEl;
    this.shotTypeEl = shotTypeEl;
    this.strikeLiveLabelEl = strikeLiveLabelEl;
    this.strikeLockedPowerEl = strikeLockedPowerEl;
    this.volleyHudEl = volleyHudEl;
    this.onUpdateAim = onUpdateAim;
    this.onLockAim = onLockAim;
    this.onConfirmStrike = onConfirmStrike;
    this.onReAim = onReAim;
    this.onDribbleTap = onDribbleTap;

    this.mode = 'disabled'; // 'disabled' | 'aim_pull' | 'strike_focus'
    this.dominantFoot = 'right';

    // Step 1 drag & infinite virtual-pull state
    this.pointerDown = false;
    this.draggingShot = false;
    this.downTime = 0;
    this.dragStart = { x: 0, y: 0 };
    this.dragCurr = { x: 0, y: 0 };
    this.virtualExtraPull = 0; // Keeps growing infinitely when pulling near/past screen edge!
    this.virtualExtraYaw = 0;
    this.baseYaw = 0;
    this.aimYaw = 0;
    this.power = 0;

    // Live keyboard dribbling keys (WASD / Arrow Keys)
    this.keys = { up: false, down: false, left: false, right: false };

    // Step 2 state + Hold-to-Overcharge extra power!
    this.contactX = 0;
    this.contactY = 0.0;
    this.ballScreen = { cx: 400, cy: 300, radiusPx: 110, width: 800, height: 600 };
    this.strikePointerDown = false;
    this.lockedBasePower = 0.7;
    this.holdBonusPower = 0;
    this.maxHoldBonus = 0.45; // Hold left-click on ball to boost up to +45% OVERDRIVE power (145% total)!
    this.holdChargeRate = 0.42; // Full overdrive in ~1.07s of holding

    this._bindEvents();
  }

  setDominantFoot(foot) {
    this.dominantFoot = foot;
  }

  setStep1Aim(baseYaw = 0) {
    this.mode = 'aim_pull';
    this.baseYaw = baseYaw;
    this.aimYaw = baseYaw;
    this.power = 0;
    this.pointerDown = false;
    this.draggingShot = false;
    this.virtualExtraPull = 0;
    this.virtualExtraYaw = 0;
    this._updatePowerUI(0);
    if (this.strikeOverlayEl) this.strikeOverlayEl.classList.add('hidden');
  }

  setStep2StrikeFocus(lockedPower, defaultCx = 0, defaultCy = 0.0) {
    this.mode = 'strike_focus';
    this.pointerDown = false;
    this.draggingShot = false;
    this.strikePointerDown = false;
    this.lockedBasePower = lockedPower;
    this.holdBonusPower = 0;
    this.contactX = defaultCx;
    this.contactY = defaultCy;

    if (this.strikeOverlayEl) this.strikeOverlayEl.classList.remove('hidden');
    this._refreshStrikePowerLabel();
    if (this.strikeLiveLabelEl) this.strikeLiveLabelEl.textContent = `${describeShotType(this.contactX, this.contactY)} • Hold click for EXTRA power`;
  }

  _refreshStrikePowerLabel() {
    if (!this.strikeLockedPowerEl) return;
    const totalPct = Math.round((this.lockedBasePower + this.holdBonusPower) * 100);
    if (this.holdBonusPower > 0.01) {
      const bonusPct = Math.round(this.holdBonusPower * 100);
      this.strikeLockedPowerEl.textContent = `${totalPct}% (+${bonusPct}%)`;
      this.strikeLockedPowerEl.style.color = this.holdBonusPower > 0.25 ? '#fb7185' : '#facc15';
    } else {
      this.strikeLockedPowerEl.textContent = `${totalPct}%`;
      this.strikeLockedPowerEl.style.color = '';
    }
  }

  disable() {
    this.mode = 'disabled';
    this.pointerDown = false;
    this.draggingShot = false;
    this.strikePointerDown = false;
    this.virtualExtraPull = 0;
    this.virtualExtraYaw = 0;
    if (this.strikeOverlayEl) this.strikeOverlayEl.classList.add('hidden');
  }

  getAimState() {
    return {
      aimYawRad: this.aimYaw,
      power: this.power,
      contactX: this.contactX,
      contactY: this.contactY,
      isDragging: this.draggingShot,
    };
  }

  getKeyboardMoveVec() {
    let x = 0;
    let z = 0;
    if (this.keys.left) x -= 1;
    if (this.keys.right) x += 1;
    if (this.keys.up) z -= 1;
    if (this.keys.down) z += 1;
    const len = Math.hypot(x, z);
    if (len > 0) {
      x /= len;
      z /= len;
    }
    return { x, z, active: len > 0 };
  }

  // Called every animation frame: powers INFINITE screen-edge charging in Step 1 AND hold-to-overcharge in Step 2!
  update(dt) {
    if (this.mode === 'strike_focus' && this.strikePointerDown) {
      this.holdBonusPower = Math.min(this.maxHoldBonus, this.holdBonusPower + dt * this.holdChargeRate);
      this._refreshStrikePowerLabel();
      return;
    }
    if (this.mode !== 'aim_pull' || !this.draggingShot) return;

    const h = window.innerHeight;
    const w = window.innerWidth;
    const edgeMarginBottom = 72;
    const edgeMarginSide = 56;
    let changed = false;

    // If cursor approaches or passes bottom edge of screen while pulling back -> keep charging smoothly to 100%!
    const distFromBottom = h - this.dragCurr.y;
    if (distFromBottom < edgeMarginBottom && this.dragCurr.y > this.dragStart.y + 8) {
      const intensity = Math.max(0.45, Math.min(2.0, (edgeMarginBottom - distFromBottom) / edgeMarginBottom + 0.55));
      this.virtualExtraPull = Math.min(220, this.virtualExtraPull + dt * 135 * intensity);
      changed = true;
    }

    // If cursor pushes near/past left or right edge while aiming -> smoothly extend horizontal aim!
    if (this.dragCurr.x < edgeMarginSide) {
      this.virtualExtraYaw = Math.min(0.95, this.virtualExtraYaw + dt * 1.15);
      changed = true;
    } else if (this.dragCurr.x > w - edgeMarginSide) {
      this.virtualExtraYaw = Math.max(-0.95, this.virtualExtraYaw - dt * 1.15);
      changed = true;
    }

    if (changed) {
      this._recomputePullAim();
    }
  }

  _recomputePullAim() {
    const dx = this.dragCurr.x - this.dragStart.x;
    const dy = this.dragCurr.y - this.dragStart.y;
    // Ergonomic pull distance (135px) + infinite virtualExtraPull -> effortless 100% power anywhere on screen!
    const maxPullPx = Math.min(145, Math.max(95, window.innerHeight * 0.21));
    const effDy = Math.max(0, dy) + this.virtualExtraPull;
    const pullDist = Math.hypot(dx * 0.65, effDy);

    const rawPower = dy < -45 && this.virtualExtraPull <= 0
      ? 0
      : Math.min(1, Math.max(0.14, pullDist / maxPullPx));
    this.power = rawPower;

    // Wide aim sweep (-1.25 to +1.25 rad = ±72°) so you can easily switch wings & pass wide to any teammate!
    const rawYaw = (-dx / Math.max(120, maxPullPx * 1.15)) * 0.92 + this.virtualExtraYaw;
    const yawOffset = Math.max(-1.28, Math.min(1.28, rawYaw));
    this.aimYaw = this.baseYaw + yawOffset;

    this._updatePowerUI(this.power);
    if (this.onUpdateAim) this.onUpdateAim(this.getAimState());
  }

  _updatePowerUI(p) {
    const pct = Math.round(p * 100);
    if (this.powerFillEl) {
      this.powerFillEl.style.width = `${pct}%`;
      if (p < 0.45) this.powerFillEl.style.background = 'linear-gradient(90deg, #22c55e, #4ade80)';
      else if (p < 0.80) this.powerFillEl.style.background = 'linear-gradient(90deg, #eab308, #f97316)';
      else this.powerFillEl.style.background = 'linear-gradient(90deg, #f97316, #ef4444)';
    }
    if (this.powerTextEl) {
      this.powerTextEl.textContent = `${pct}%`;
    }
  }

  _mapClientToBallContact(clientX, clientY) {
    const rect = this.strikeOverlayCanvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const { cx, cy, radiusPx } = this.ballScreen;
    const rSafe = Math.max(40, radiusPx);

    const rx = (px - cx) / rSafe;
    const ry = -(py - cy) / rSafe;
    const len = Math.hypot(rx, ry);
    const maxR = 0.92;
    if (len > maxR) {
      this.contactX = (rx / len) * maxR;
      this.contactY = (ry / len) * maxR;
    } else {
      this.contactX = rx;
      this.contactY = ry;
    }
    if (this.strikeLiveLabelEl) {
      const shotText = describeShotType(this.contactX, this.contactY);
      this.strikeLiveLabelEl.textContent = this.strikePointerDown
        ? `⚡ CHARGING ${shotText}... Release to FIRE!`
        : `${shotText} • Hold click for EXTRA power`;
    }
  }

  _bindEvents() {
    // --- Keyboard Dribbling (WASD / Arrow Keys) ---
    const onKey = (e, down) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') this.keys.up = down;
      else if (k === 's' || k === 'arrowdown') this.keys.down = down;
      else if (k === 'a' || k === 'arrowleft') this.keys.left = down;
      else if (k === 'd' || k === 'arrowright') this.keys.right = down;
    };
    window.addEventListener('keydown', (e) => onKey(e, true));
    window.addEventListener('keyup', (e) => onKey(e, false));
    window.addEventListener('blur', () => {
      this.keys = { up: false, down: false, left: false, right: false };
    });

    // --- STEP 1: Infinite Pool-Style Pull-Back Aim/Power OR Quick-Click Dribble ---
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'aim_pull') return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.pointerDown = true;
      this.draggingShot = false;
      this.downTime = performance.now();
      this.dragStart = { x: e.clientX, y: e.clientY };
      this.dragCurr = { x: e.clientX, y: e.clientY };
      this.virtualExtraPull = 0;
      this.virtualExtraYaw = 0;
      try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    });

    // Listen on window too so pulling past the browser edge keeps tracking infinitely!
    window.addEventListener('pointermove', (e) => {
      if (this.mode !== 'aim_pull' || !this.pointerDown) return;

      const prevY = this.dragCurr.y;
      this.dragCurr = { x: e.clientX, y: e.clientY };

      // Also absorb raw pointer movementY when clamped at physical monitor bottom edge!
      if (typeof e.movementY === 'number' && e.movementY > 0 && window.innerHeight - e.clientY < 60) {
        this.virtualExtraPull = Math.min(220, this.virtualExtraPull + e.movementY * 1.15);
      } else if (this.dragCurr.y < prevY - 1.5 && this.virtualExtraPull > 0) {
        // Pushing back up smoothly releases extra edge power
        this.virtualExtraPull = Math.max(0, this.virtualExtraPull - (prevY - this.dragCurr.y) * 1.25);
      }

      const moved = Math.hypot(this.dragCurr.x - this.dragStart.x, this.dragCurr.y - this.dragStart.y);
      if (!this.draggingShot && (moved > 14 || this.virtualExtraPull > 6)) {
        this.draggingShot = true;
      }
      if (this.draggingShot) {
        this._recomputePullAim();
      }
    });

    const finishPullOrTap = (e) => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      try { this.canvas.releasePointerCapture(e.pointerId); } catch {}

      if (this.mode !== 'aim_pull') return;

      const elapsed = performance.now() - this.downTime;
      const moved = Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y);

      // Quick tap/click on grass without pulling back -> Dribble smoothly to that spot!
      if (!this.draggingShot && moved <= 14 && elapsed < 360) {
        if (this.onDribbleTap) {
          this.onDribbleTap(e.clientX, e.clientY);
        }
        return;
      }

      const wasDragging = this.draggingShot;
      this.draggingShot = false;
      if (wasDragging && this.power >= 0.14) {
        if (this.onLockAim) {
          this.onLockAim({
            aimYawRad: this.aimYaw,
            power: this.power,
          });
        }
      } else {
        this.power = 0;
        this._updatePowerUI(0);
        if (this.onUpdateAim) this.onUpdateAim(this.getAimState());
      }
    };

    window.addEventListener('pointerup', finishPullOrTap);
    window.addEventListener('pointercancel', finishPullOrTap);

    // --- STEP 2: Direct 3D Ball Strike Focus Overlay ---
    this.strikeOverlayCanvas.addEventListener('pointermove', (e) => {
      if (this.mode !== 'strike_focus') return;
      this._mapClientToBallContact(e.clientX, e.clientY);
    });

    this.strikeOverlayCanvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'strike_focus') return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.strikePointerDown = true;
      this.holdBonusPower = 0;
      this._mapClientToBallContact(e.clientX, e.clientY);
      this._refreshStrikePowerLabel();
      try { this.strikeOverlayCanvas.setPointerCapture(e.pointerId); } catch {}
    });

    const releaseStrike = (e) => {
      if (this.mode !== 'strike_focus' || !this.strikePointerDown) return;
      this.strikePointerDown = false;
      try { this.strikeOverlayCanvas.releasePointerCapture(e.pointerId); } catch {}
      this._mapClientToBallContact(e.clientX, e.clientY);
      const bonusPower = this.holdBonusPower;
      this.holdBonusPower = 0;

      if (this.onConfirmStrike) {
        this.onConfirmStrike({
          contactX: this.contactX,
          contactY: this.contactY,
          extraPower: bonusPower,
        });
      }
    };
    this.strikeOverlayCanvas.addEventListener('pointerup', releaseStrike);
    this.strikeOverlayCanvas.addEventListener('pointercancel', releaseStrike);

    const btnReAim = document.getElementById('btn-reaim');
    if (btnReAim) {
      btnReAim.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.mode === 'strike_focus' && this.onReAim) {
          this.onReAim();
        }
      });
    }
  }

  // Render minimal crisp targeting ring & red strike dot directly over the zoomed-in 3D soccer ball
  renderStrikeOverlay(ballScreenMetrics) {
    if (this.mode !== 'strike_focus') return;
    this.ballScreen = ballScreenMetrics;
    const c = this.strikeOverlayCanvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(ballScreenMetrics.width));
    const h = Math.max(1, Math.floor(ballScreenMetrics.height));

    if (c.width !== Math.floor(w * dpr) || c.height !== Math.floor(h * dpr)) {
      c.width = Math.floor(w * dpr);
      c.height = Math.floor(h * dpr);
    }

    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const { cx, cy, radiusPx } = ballScreenMetrics;
    const R = radiusPx;

    ctx.beginPath();
    ctx.arc(cx, cy, R + 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - R * 0.85, cy);
    ctx.lineTo(cx + R * 0.85, cy);
    ctx.moveTo(cx, cy - R * 0.85);
    ctx.lineTo(cx, cy + R * 0.85);
    ctx.stroke();

    ctx.font = '800 12px "Outfit", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
    ctx.fillText('DIP', cx, cy - R - 18);
    ctx.fillText('LOB', cx, cy + R + 18);
    ctx.fillText('→', cx - R - 18, cy);
    ctx.fillText('←', cx + R + 18, cy);

    if (Math.abs(this.contactX) > 0.22) {
      const curveLeft = this.contactX > 0;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const a0 = curveLeft ? -Math.PI * 0.25 : -Math.PI * 0.75;
      const a1 = curveLeft ? -Math.PI * 0.75 : -Math.PI * 0.25;
      ctx.arc(cx, cy, R + 11, a0, a1, curveLeft);
      ctx.stroke();
    }

    const dotX = cx + this.contactX * R;
    const dotY = cy - this.contactY * R;
    const chargeFrac = Math.min(1, this.holdBonusPower / this.maxHoldBonus);

    // Glowing Hold-to-Overcharge ring around the ball + reticle!
    if (this.strikePointerDown || chargeFrac > 0.01) {
      const startAng = -Math.PI / 2;
      const endAng = startAng + Math.PI * 2 * Math.max(0.03, chargeFrac);
      ctx.beginPath();
      ctx.arc(cx, cy, R + 16, startAng, endAng);
      ctx.strokeStyle = chargeFrac > 0.68 ? '#f43f5e' : '#facc15';
      ctx.lineWidth = 5 + chargeFrac * 3;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(dotX, dotY, 19 + chargeFrac * 14, 0, Math.PI * 2);
      ctx.strokeStyle = chargeFrac > 0.68 ? 'rgba(244, 63, 94, 0.85)' : 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    const jitter = this.strikePointerDown ? (Math.random() - 0.5) * (1.2 + chargeFrac * 4.2) : 0;
    const jitterY = this.strikePointerDown ? (Math.random() - 0.5) * (1.2 + chargeFrac * 4.2) : 0;

    ctx.beginPath();
    ctx.arc(dotX + jitter, dotY + jitterY, 17 + chargeFrac * 5, 0, Math.PI * 2);
    ctx.fillStyle = chargeFrac > 0.5 ? 'rgba(244, 63, 94, 0.35)' : 'rgba(239, 68, 68, 0.25)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(dotX + jitter, dotY + jitterY, 8.5 + chargeFrac * 2, 0, Math.PI * 2);
    ctx.fillStyle = chargeFrac > 0.68 ? '#f43f5e' : '#ef4444';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  updateVolleyMeter(visible, progress01, sweetMin = 0.42, sweetMax = 0.58) {
    if (!this.volleyHudEl) return;
    this.volleyHudEl.classList.toggle('hidden', !visible);
    if (!visible) return;

    const marker = this.volleyHudEl.querySelector('.volley-marker');
    const zone = this.volleyHudEl.querySelector('.volley-sweet-zone');
    const label = this.volleyHudEl.querySelector('.volley-status');
    if (zone) {
      zone.style.left = `${sweetMin * 100}%`;
      zone.style.width = `${(sweetMax - sweetMin) * 100}%`;
    }
    if (marker) {
      marker.style.left = `${Math.max(0, Math.min(100, progress01 * 100))}%`;
    }
    if (label) {
      const inSweet = progress01 >= sweetMin && progress01 <= sweetMax;
      const near = progress01 >= sweetMin - 0.14 && progress01 <= sweetMax + 0.14;
      label.textContent = inSweet ? '★ SWEET SPOT — TAP BALL NOW!' : near ? 'TIMING WINDOW...' : 'WAIT FOR BALL...';
      label.style.color = inSweet ? '#4ade80' : near ? '#facc15' : '#94a3b8';
    }
  }
}
