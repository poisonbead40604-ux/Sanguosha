// Authentic Beijing Tongzhou Bus Physics:
// - Real Spring-Damper Air-Suspension Bounce & Interior Cabin Shake (Bridge Expansion Joints + Road Undulation + Braking Dive!)
// - USB Steering Wheel & Gamepad API Support + Adjustable Steering Sensitivity & Deadzone
// - Multi-Road Tongzhou Containment, 3 Named Canal Bridge Elevation/Slope Tracking & Tight Beijing Traffic Collisions!
import { BUS_ROUTES, I18N } from "./routes.js?v=bj4";
import { getRoadElevation, getRoadSlope, getActiveBridge, clampToRoadNetwork } from "./road.js?v=bj4";

export class BusPhysics {
  constructor(audio, initialRouteId = "322", getLang = () => "en") {
    this.audio = audio;
    this.getLang = getLang;
    this.route = BUS_ROUTES[initialRouteId] || BUS_ROUTES["322"];

    this.settings = {
      steerSensitivity: 1.0,  // 0.4 .. 2.5
      steerDeadzone: 0.05,    // 0.0 .. 0.25
      bounceIntensity: 1.0,   // 0.0 .. 2.0
    };

    this.gamepadInfo = { connected: false, id: "", steerAxis: 0, throttleAxis: 0, brakeAxis: 0 };
    this._prevGpButtons = {};

    this.state = {
      routeId: this.route.id,
      x: this.route.spawn.x,
      y: 0.0,
      z: this.route.spawn.z,
      heading: this.route.spawn.heading,
      roadPitch: 0.0,
      speed: 0.0,
      steerAngle: 0.0,
      wheelSpinDelta: 0.0,
      throttle: 0.0,
      brake: 0.0,
      rpm: 640,
      gear: "D",
      gearMode: "D",
      airBar: 8.5,
      pitch: 0.0,
      roll: 0.0,

      // Real Spring-Damper Suspension Bounce & Interior Shake State!
      bounceY: 0.0,
      bounceVel: 0.0,
      shakeX: 0.0,
      shakeY: 0.0,
      shakeRoll: 0.0,
      _distAccum: 0.0,
      _lastJointBucket: -999,

      parkBrake: false,
      lights: true,
      highBeam: false,
      cabinLights: true,
      wipers: true,
      blinkL: false,
      blinkR: false,
      hazards: false,
      doorF: false,
      doorR: false,
      kneeling: false,

      nextStopName: this.route.stops[0].en,
      nextStopDist: 10,
      activeBridgeName: "",
      _lastBridgeId: null,
      clockStr: "18:15",
      statusHint: "",
      _hintTimer: 0,
      _lastBlinkTick: -1,
    };

    this._applyRouteParams();
  }

  _t() {
    return I18N[this.getLang()] || I18N.en;
  }

  _applyRouteParams() {
    this.WHEELBASE = this.route.wheelbase || 6.0;
    this.MAX_STEER = 0.64;
    this.MAX_SPEED = this.route.maxSpeed || 20.8;
    this.MAX_REV   = -6.0;
    this.state.routeId = this.route.id;
  }

  setRoute(routeId, teleportToSpawn = true) {
    const r = BUS_ROUTES[routeId];
    if (!r) return;
    this.route = r;
    this._applyRouteParams();
    if (teleportToSpawn) {
      this.teleportTo(r.spawn.x, r.spawn.z, r.spawn.heading);
    }
    this.state.doorF = false;
    this.state.doorR = false;
    this.state.kneeling = false;
  }

  teleportTo(x, z, heading) {
    const s = this.state;
    s.x = x; s.z = z; s.heading = heading;
    s.y = getRoadElevation(x, z);
    s.speed = 0; s.throttle = 0; s.brake = 0; s.steerAngle = 0;
    s.bounceY = 0; s.bounceVel = 0; s.pitch = 0; s.roll = 0;
    s._lastBridgeId = null;
  }

  showHint(msg) {
    this.state.statusHint = msg;
    this.state._hintTimer = 2.8;
  }

  toggleSystem(id) {
    const s = this.state;
    const H = this._t().hints;
    const stopped = Math.abs(s.speed) < 0.8;
    if (id === "doorF") {
      if (!stopped && !s.doorF) { this.showHint(H.stopDoorF); return; }
      s.doorF = !s.doorF; this.audio.playDoorChime();
    } else if (id === "doorR") {
      if (this.route.isCoach) { this.showHint(H.noRearDoor); return; }
      if (!stopped && !s.doorR) { this.showHint(H.stopDoorR); return; }
      s.doorR = !s.doorR; this.audio.playDoorChime();
    } else if (id === "kneel") {
      if (!stopped && !s.kneeling) { this.showHint(H.stopKneel); return; }
      s.kneeling = !s.kneeling; this.audio.playAirHiss(0.65, 0.075); s.airBar = Math.max(6.2, s.airBar - 0.35);
    } else if (id === "park") {
      s.parkBrake = !s.parkBrake; this.audio.playAirHiss(0.35, 0.07);
      this.showHint(s.parkBrake ? H.parkOn : H.parkOff);
    } else if (id === "lights") {
      if (!s.lights) { s.lights = true; s.highBeam = false; this.showHint(H.lowBeam); }
      else if (!s.highBeam) { s.highBeam = true; this.showHint(H.highBeam); }
      else { s.lights = false; s.highBeam = false; this.showHint(H.lightsOff); }
      this.audio.playRelayClick(true);
    } else if (id === "cabin") {
      s.cabinLights = !s.cabinLights; this.audio.playRelayClick(true);
      this.showHint(s.cabinLights ? H.cabinOn : H.cabinOff);
    } else if (id === "wipers") {
      s.wipers = !s.wipers; this.audio.playRelayClick(true);
      this.showHint(s.wipers ? H.wipersOn : H.wipersOff);
    } else if (id === "blinkL") {
      s.blinkL = !s.blinkL; if (s.blinkL) s.blinkR = false; this.audio.playRelayClick(true);
    } else if (id === "blinkR") {
      s.blinkR = !s.blinkR; if (s.blinkR) s.blinkL = false; this.audio.playRelayClick(true);
    } else if (id === "hazards") {
      s.hazards = !s.hazards; this.audio.playRelayClick(true);
    }
  }

  // =========================================================================
  // USB STEERING WHEEL & GAMEPAD API POLLING (Logitech G29/G920/Thrustmaster/Xbox/PS)
  // =========================================================================
  _pollGamepad(onAction) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) { gp = pads[i]; break; }
    }
    if (!gp) {
      this.gamepadInfo.connected = false;
      this.gamepadInfo.id = "";
      this.gamepadInfo.steerAxis = 0;
      this.gamepadInfo.throttleAxis = 0;
      this.gamepadInfo.brakeAxis = 0;
      return null;
    }

    const dz = this.settings.steerDeadzone;
    let rawSteer = gp.axes[0] || 0;
    if (Math.abs(rawSteer) < dz) rawSteer = 0;
    else rawSteer = Math.sign(rawSteer) * ((Math.abs(rawSteer) - dz) / Math.max(0.05, 1.0 - dz));

    // Standard Gamepad triggers (buttons 7 = RT gas, 6 = LT brake) OR Steering Wheel Pedal Axes!
    let gas = gp.buttons[7] ? gp.buttons[7].value : 0;
    let brk = gp.buttons[6] ? gp.buttons[6].value : 0;
    // Detect wheel-style pedal axes (many USB wheels report gas on axes[2] or axes[1] resting at +1 and pressed toward -1)
    if (gas < 0.02 && brk < 0.02 && gp.axes.length >= 2) {
      const a1 = gp.axes[1] || 0;
      if (a1 < -0.15) gas = Math.min(1, (-a1 - 0.15) / 0.85);
      else if (a1 > 0.15) brk = Math.min(1, (a1 - 0.15) / 0.85);
    }

    this.gamepadInfo.connected = true;
    this.gamepadInfo.id = gp.id || "USB Wheel / Gamepad";
    this.gamepadInfo.steerAxis = -rawSteer; // +left, -right
    this.gamepadInfo.throttleAxis = gas;
    this.gamepadInfo.brakeAxis = brk;

    // Edge-triggered wheel/gamepad buttons: 0=DoorF, 1=DoorR, 2=Park, 3=Camera, 4=BlinkL, 5=BlinkR, 8/9=Horn
    const edge = (idx) => {
      const down = !!(gp.buttons[idx] && gp.buttons[idx].pressed);
      const was = !!this._prevGpButtons[idx];
      this._prevGpButtons[idx] = down;
      return down && !was;
    };
    if (edge(0)) this.toggleSystem("doorF");
    if (edge(1)) this.toggleSystem("doorR");
    if (edge(2)) this.toggleSystem("park");
    if (edge(3) && onAction) onAction("camera");
    if (edge(4)) this.toggleSystem("blinkL");
    if (edge(5)) this.toggleSystem("blinkR");

    return {
      steer: -rawSteer,
      gas,
      brk,
      horn: !!(gp.buttons[10] && gp.buttons[10].pressed),
    };
  }

  step(dt, input, nowMs, weatherPreset, aiCars = [], onAction = null) {
    const s = this.state;
    const H = this._t().hints;
    if (s._hintTimer > 0) { s._hintTimer -= dt; if (s._hintTimer <= 0) s.statusHint = ""; }

    if (s.blinkL || s.blinkR || s.hazards) {
      const tick = Math.floor(nowMs / 420);
      if (tick !== s._lastBlinkTick) { s._lastBlinkTick = tick; this.audio.playRelayClick(tick % 2 === 0); }
    }

    const gp = this._pollGamepad(onAction);

    // 1. SATISFYING STEERING WITH ADJUSTABLE SENSITIVITY + USB WHEEL SUPPORT!
    const speedKmh = Math.abs(s.speed) * 3.6;
    const kbSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const sens = Math.max(0.4, Math.min(2.5, this.settings.steerSensitivity));
    const rawSteerInput = (gp && Math.abs(gp.steer) > 0.01)
      ? Math.max(-1, Math.min(1, gp.steer * sens))
      : kbSteer;

    const maxAllowedSteer = this.MAX_STEER / (1.0 + speedKmh * 0.015);
    const targetSteer = rawSteerInput * maxAllowedSteer;
    // Crisp, satisfying turn-in & natural caster self-centering when releasing steering!
    const steerRate = rawSteerInput !== 0
      ? (gp && Math.abs(gp.steer) > 0.01 ? 8.5 : 2.15 * sens)
      : (2.6 + Math.min(4.2, Math.abs(s.speed) * 0.38));
    s.steerAngle += (targetSteer - s.steerAngle) * Math.min(1, dt * steerRate);

    if (Math.abs(s.speed) > 2.2) {
      if (s.blinkL && s.steerAngle < -0.14) s.blinkL = false;
      if (s.blinkR && s.steerAngle > 0.14) s.blinkR = false;
    }

    // 2. THROTTLE, BRAKE, INTERLOCK & ELECTRIC / COACH TORQUE CURVE!
    const doorBlocked = s.doorF || s.doorR || s.kneeling;
    const rawAccel = Math.max(input.forward ? 1 : 0, gp ? gp.gas : 0);
    const rawBrake = Math.max(input.backward ? 1 : 0, gp ? gp.brk : 0);
    const handbrake = input.handbrake;

    if (rawAccel > 0.05 && s.speed > -0.25) s.gearMode = "D";
    else if (rawBrake > 0.05 && s.speed <= 0.15) s.gearMode = "R";

    if ((rawAccel > 0.05 || (s.gearMode === "R" && rawBrake > 0.05)) && (doorBlocked || s.parkBrake)) {
      if (s._hintTimer <= 0.2) {
        if (s.parkBrake) this.showHint(H.releasePark);
        else if (s.doorF || s.doorR) this.showHint(H.closeDoors);
        else if (s.kneeling) this.showHint(H.raiseKneel);
      }
    }

    const grip = (weatherPreset === "beijing_dusk" || weatherPreset === "overcast_rain") ? 0.90 : 1.0;
    let longAccel = 0;

    if (s.parkBrake || handbrake || doorBlocked) {
      s.throttle = 0; s.brake = 1.0;
      const decel = (s.parkBrake ? 9.5 : 8.2) * grip;
      if (Math.abs(s.speed) <= decel * dt) s.speed = 0;
      else longAccel = -Math.sign(s.speed) * decel;
    } else if (s.gearMode === "D") {
      if (rawAccel > 0.02) {
        s.throttle += (rawAccel - s.throttle) * Math.min(1, dt * 6.5);
        s.brake = 0;
        const speedFrac = Math.max(0, s.speed / this.MAX_SPEED);
        const basePull = this.route.isCoach ? 3.55 : 3.35;
        longAccel = basePull * (1.0 - 0.68 * speedFrac * speedFrac) * s.throttle;
      } else {
        s.throttle = Math.max(0, s.throttle - dt * 5.0);
      }
      if (rawBrake > 0.02 && s.speed > 0.05) {
        s.brake += (rawBrake - s.brake) * Math.min(1, dt * 6.5);
        longAccel -= 7.8 * s.brake * grip;
      } else {
        if (s.brake > 0.35 && Math.abs(s.speed) < 0.8) this.audio.playAirHiss(0.32, 0.045);
        s.brake = Math.max(0, s.brake - dt * 6.0);
      }
    } else if (s.gearMode === "R") {
      if (rawBrake > 0.02) {
        s.throttle += (rawBrake - s.throttle) * Math.min(1, dt * 4.0);
        s.brake = 0;
        longAccel = -2.2 * (1.0 - 0.7 * Math.abs(s.speed / this.MAX_REV)) * s.throttle;
      } else if (rawAccel > 0.02 && s.speed < -0.05) {
        s.throttle = 0; s.brake = 1.0; longAccel = 7.4 * grip;
      } else { s.throttle = 0; s.brake = 0; }
    }

    const drag = -s.speed * 0.052 - Math.sign(s.speed) * s.speed * s.speed * 0.0022;
    const prevSpeed = s.speed;
    s.speed = Math.max(this.MAX_REV, Math.min(this.MAX_SPEED, s.speed + (longAccel + drag) * dt));
    if (rawAccel < 0.02 && rawBrake < 0.02 && Math.abs(s.speed) < 0.08) s.speed = 0;
    const actualAccel = (s.speed - prevSpeed) / Math.max(0.001, dt);

    if (Math.abs(s.speed) > 0.01 && Math.abs(s.steerAngle) > 0.001) {
      s.heading += ((s.speed / this.WHEELBASE) * Math.tan(s.steerAngle)) * dt;
    }

    const fwdX = -Math.sin(s.heading), fwdZ = -Math.cos(s.heading);
    s.x += fwdX * s.speed * dt;
    s.z += fwdZ * s.speed * dt;
    s._distAccum += Math.abs(s.speed) * dt;
    s.wheelSpinDelta = (s.speed * dt) / 0.50;

    // 3. MULTI-ROAD CONTAINMENT AGAINST TIGHT 3.05M LANES & GUARDRAILS!
    let bumped = false;
    const clamped = clampToRoadNetwork(s.x, s.z);
    if (clamped.bumped) {
      s.x = clamped.x;
      s.z = clamped.z;
      s.speed *= 0.90;
      bumped = true;
    }

    // 4. COMPACT ORIENTED CAR HITBOX CHECK (Zero phantom crashes in adjacent 3.35m lanes!)
    const rightX = Math.cos(s.heading), rightZ = -Math.sin(s.heading);
    for (const car of aiCars) {
      const dx = car.x - s.x, dz = car.z - s.z;
      if (Math.abs(dx) > 9.0 || Math.abs(dz) > 9.0) continue;
      const longDist = dx * fwdX + dz * fwdZ;
      const latDist  = dx * rightX + dz * rightZ;
      // Tight forgiving car bounding box (1.76m lateral, 5.4m longitudinal — never clips neighboring lane cars!)
      if (Math.abs(latDist) < 1.76 && Math.abs(longDist) < 5.4) {
        if (Math.abs(latDist) > 1.1) {
          const pushLat = -Math.sign(latDist || 1) * 0.14;
          s.x += rightX * pushLat; s.z += rightZ * pushLat;
        } else {
          const pushLong = -Math.sign(longDist || 1) * 0.18;
          s.x += fwdX * pushLong; s.z += fwdZ * pushLong;
        }
        s.speed *= 0.72;
        bumped = true;
        if (s._hintTimer <= 0.1) this.showHint(H.trafficWarn);
      }
    }

    // 5. MULTI-BRIDGE ELEVATION, SLOPE & NAMED BRIDGE DETECTION!
    s.y = getRoadElevation(s.x, s.z);
    const slope = getRoadSlope(s.x, s.z);
    const targetRoadPitch = Math.atan(slope.dX * fwdX + slope.dZ * fwdZ);
    s.roadPitch += (targetRoadPitch - s.roadPitch) * Math.min(1, dt * 8.0);

    const activeBr = getActiveBridge(s.x, s.z);
    const lang = this.getLang();
    if (activeBr) {
      s.activeBridgeName = lang === "zh" ? activeBr.zh : activeBr.en;
      if (s._lastBridgeId !== activeBr.id) {
        s._lastBridgeId = activeBr.id;
        this.showHint(`${H.bridgePrefix} ${activeBr.zh} · ${activeBr.en}`);
      }
    } else {
      s.activeBridgeName = "";
      s._lastBridgeId = null;
    }

    // 6. SPRING-DAMPER AIR-SUSPENSION BOUNCE & INTERIOR SHAKE PHYSICS!
    const bScale = (this.settings.bounceIntensity ?? 1.0) * (this.route.bounceFactor || 1.0);
    const absSpd = Math.abs(s.speed);

    // Bridge expansion-joint impulse every 18m across bridges, plus subtle city road seams every 26m!
    const jointInterval = activeBr ? 18.0 : 28.0;
    const jointBucket = Math.floor(s._distAccum / jointInterval);
    if (jointBucket !== s._lastJointBucket && absSpd > 2.2) {
      s._lastJointBucket = jointBucket;
      const jointKick = (activeBr ? 0.42 : 0.18) * Math.min(1.3, absSpd / 12.0) * bScale;
      s.bounceVel += jointKick;
    }
    if (bumped && absSpd > 1.2) {
      s.bounceVel += 0.55 * bScale;
    }

    // Continuous asphalt undulation force + braking dive kick into spring-damper ODE!
    const roadRipple = absSpd > 0.3
      ? (Math.sin(s._distAccum * 0.72) * 0.55 + Math.sin(s._distAccum * 1.95) * 0.32) * Math.min(1.0, absSpd / 10.0) * 1.65 * bScale
      : 0.0;
    const brakeKick = -actualAccel * 0.08 * bScale;
    const springK = 52.0;   // Authentic heavy bus air-bag spring stiffness
    const damperC = 6.8;    // Plush air-suspension damping (lets the bus bounce 1.5–2 cycles realistically!)
    const accelY = -springK * s.bounceY - damperC * s.bounceVel + roadRipple + brakeKick;
    s.bounceVel += accelY * dt;
    s.bounceY = Math.max(-0.14, Math.min(0.14, s.bounceY + s.bounceVel * dt));

    // Tactile interior cockpit micro-shake (engine/motor rumble at idle + chassis vibration at speed!)
    const tSec = nowMs * 0.001;
    const idleVib = this.route.isElectric ? 0.0005 : 0.0018;
    const roadVib = Math.min(1.0, absSpd / 16.0) * 0.0075 * bScale;
    const bounceVib = Math.min(0.012, Math.abs(s.bounceVel) * 0.016);
    const vibAmp = (idleVib + roadVib + bounceVib) * Math.max(0.2, bScale);
    s.shakeX = (Math.sin(tSec * 27.0) * 0.6 + Math.cos(tSec * 43.0) * 0.4) * vibAmp;
    s.shakeY = (Math.cos(tSec * 33.0) * 0.65 + Math.sin(tSec * 51.0) * 0.35) * vibAmp * 1.15;
    s.shakeRoll = Math.sin(tSec * 19.0) * vibAmp * 0.45;

    // 7. PITCH, ROLL (AMPLIFIED ON TALL 342 DOUBLE-DECKER!) & GEAR/RPM!
    s.gear = (s.parkBrake || doorBlocked) ? "N" : s.gearMode;
    s.rpm = this.route.isElectric
      ? (650 + absSpd * 75)
      : (720 + ((absSpd * 3.6) % 24) * 78 + s.throttle * 420);
    s.airBar = Math.min(9.0, s.airBar + dt * 0.14);

    const rollMult = this.route.rollFactor || 1.0;
    const targetPitch = Math.max(-0.036, Math.min(0.036, actualAccel * 0.0046 * Math.max(0.5, bScale)));
    const latG = (s.speed * s.speed / this.WHEELBASE) * Math.tan(s.steerAngle);
    const targetRoll = Math.max(-0.068, Math.min(0.068, -latG * 0.0076 * rollMult));
    s.pitch += (targetPitch - s.pitch) * Math.min(1, dt * 5.6);
    s.roll  += (targetRoll - s.roll) * Math.min(1, dt * 4.8);

    // 8. NEAREST ROUTE STOP TRACKING!
    let bestStop = this.route.stops[0], bestDist = Infinity;
    for (const st of this.route.stops) {
      const d = Math.hypot(st.x - s.x, st.z - s.z);
      if (d < bestDist) { bestDist = d; bestStop = st; }
    }
    s.nextStopName = lang === "zh" ? bestStop.zh : `${bestStop.en} · ${bestStop.zh}`;
    s.nextStopDist = bestDist;

    const d = new Date();
    s.clockStr = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
}
