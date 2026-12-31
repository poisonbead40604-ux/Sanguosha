// Authentic 12m Foton AUV Pure-Electric Beijing City Bus Dynamics + Dongguan Bridge Elevation & Tight Traffic Collisions!
import { ROAD_HALF, BUS_STOPS, getRoadElevation, getRoadSlopeDZ } from "./road.js?v=bj2";

export class BusPhysics {
  constructor(audio) {
    this.audio = audio;
    this.state = {
      // Spawn cleanly in the right northbound bus lane on Xinhua Street heading straight toward Dongguan Bridge!
      x: 7.35,
      y: 0.0,
      z: 365.0,
      heading: 0.0,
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

      nextStopIdx: 1,
      nextStopName: BUS_STOPS[0].name,
      nextStopDist: 5,
      clockStr: "18:15",
      statusHint: "",
      _hintTimer: 0,
      _lastBlinkTick: -1,
    };

    this.WHEELBASE = 6.0;
    this.MAX_STEER = 0.62;
    this.MAX_SPEED = 20.8; // 75 km/h Beijing urban electric bus limit
    this.MAX_REV   = -6.0;
  }

  showHint(msg) {
    this.state.statusHint = msg;
    this.state._hintTimer = 2.6;
  }

  toggleSystem(id) {
    const s = this.state;
    const stopped = Math.abs(s.speed) < 0.8;
    if (id === "doorF") {
      if (!stopped && !s.doorF) { this.showHint("请停车后再开前门 · Stop before opening Front Door"); return; }
      s.doorF = !s.doorF; this.audio.playDoorChime();
    } else if (id === "doorR") {
      if (!stopped && !s.doorR) { this.showHint("请停车后再开后门 · Stop before opening Rear Door"); return; }
      s.doorR = !s.doorR; this.audio.playDoorChime();
    } else if (id === "kneel") {
      if (!stopped && !s.kneeling) { this.showHint("请停车后再开启侧跪 · Stop to activate Kneeling"); return; }
      s.kneeling = !s.kneeling; this.audio.playAirHiss(0.65, 0.075); s.airBar = Math.max(6.2, s.airBar - 0.35);
    } else if (id === "park") {
      s.parkBrake = !s.parkBrake; this.audio.playAirHiss(0.35, 0.07);
      this.showHint(s.parkBrake ? "驻车制动已拉起 · Park Brake ON (P)" : "驻车制动已松开 · Park Brake OFF");
    } else if (id === "lights") {
      if (!s.lights) { s.lights = true; s.highBeam = false; this.showHint("近光灯开 · Low Beams ON"); }
      else if (!s.highBeam) { s.highBeam = true; this.showHint("远光灯开 · High Beams ON"); }
      else { s.lights = false; s.highBeam = false; this.showHint("前照灯关 · Headlights OFF"); }
      this.audio.playRelayClick(true);
    } else if (id === "cabin") {
      s.cabinLights = !s.cabinLights; this.audio.playRelayClick(true);
      this.showHint(s.cabinLights ? "车厢照明开 · Cabin LEDs ON" : "车厢照明关 · Cabin LEDs OFF");
    } else if (id === "wipers") {
      s.wipers = !s.wipers; this.audio.playRelayClick(true);
      this.showHint(s.wipers ? "雨刮器开 · Wipers ACTIVE" : "雨刮器关 · Wipers OFF");
    } else if (id === "blinkL") {
      s.blinkL = !s.blinkL; if (s.blinkL) s.blinkR = false; this.audio.playRelayClick(true);
    } else if (id === "blinkR") {
      s.blinkR = !s.blinkR; if (s.blinkR) s.blinkL = false; this.audio.playRelayClick(true);
    } else if (id === "hazards") {
      s.hazards = !s.hazards; this.audio.playRelayClick(true);
    }
  }

  step(dt, input, nowMs, weatherPreset, aiCars = []) {
    const s = this.state;
    if (s._hintTimer > 0) { s._hintTimer -= dt; if (s._hintTimer <= 0) s.statusHint = ""; }

    if (s.blinkL || s.blinkR || s.hazards) {
      const tick = Math.floor(nowMs / 420);
      if (tick !== s._lastBlinkTick) { s._lastBlinkTick = tick; this.audio.playRelayClick(tick % 2 === 0); }
    }

    const speedKmh = Math.abs(s.speed) * 3.6;
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const maxAllowedSteer = this.MAX_STEER / (1.0 + speedKmh * 0.016);
    const targetSteer = steerInput * maxAllowedSteer;
    const steerRate = steerInput !== 0 ? 1.85 : (2.4 + Math.min(3.5, Math.abs(s.speed) * 0.32));
    s.steerAngle += (targetSteer - s.steerAngle) * Math.min(1, dt * steerRate);

    if (Math.abs(s.speed) > 2.2) {
      if (s.blinkL && s.steerAngle < -0.14) s.blinkL = false;
      if (s.blinkR && s.steerAngle > 0.14) s.blinkR = false;
    }

    const doorBlocked = s.doorF || s.doorR || s.kneeling;
    const rawAccel = input.forward ? 1 : 0;
    const rawBrake = input.backward ? 1 : 0;
    const handbrake = input.handbrake;

    if (rawAccel > 0 && s.speed > -0.25) s.gearMode = "D";
    else if (rawBrake > 0 && s.speed <= 0.15) s.gearMode = "R";

    if ((rawAccel > 0 || (s.gearMode === "R" && rawBrake > 0)) && (doorBlocked || s.parkBrake)) {
      if (s._hintTimer <= 0.2) {
        if (s.parkBrake) this.showHint("松开驻车制动 [P] 起步 · Release Park Brake [P]");
        else if (s.doorF || s.doorR) this.showHint("关闭车门 [1]/[2] 起步 · Close Doors (Safety Interlock)");
        else if (s.kneeling) this.showHint("恢复车身高度 [K] 起步 · Raise Suspension [K]");
      }
    }

    const grip = (weatherPreset === "beijing_dusk" || weatherPreset === "overcast_rain") ? 0.90 : 1.0;
    let longAccel = 0;

    if (s.parkBrake || handbrake || doorBlocked) {
      s.throttle = 0; s.brake = 1.0;
      const decel = (s.parkBrake ? 9.5 : 8.0) * grip;
      if (Math.abs(s.speed) <= decel * dt) s.speed = 0;
      else longAccel = -Math.sign(s.speed) * decel;
    } else if (s.gearMode === "D") {
      if (rawAccel > 0) {
        s.throttle = Math.min(1, s.throttle + dt * 3.5); s.brake = 0;
        // Smooth instant electric-bus torque curve!
        const speedFrac = Math.max(0, s.speed / this.MAX_SPEED);
        longAccel = 3.35 * (1.0 - 0.68 * speedFrac * speedFrac) * s.throttle;
      } else {
        s.throttle = Math.max(0, s.throttle - dt * 5.0);
      }
      if (rawBrake > 0 && s.speed > 0.05) {
        s.brake = Math.min(1, s.brake + dt * 4.5);
        longAccel -= 7.6 * s.brake * grip;
      } else {
        if (s.brake > 0.35 && Math.abs(s.speed) < 0.8) this.audio.playAirHiss(0.32, 0.045);
        s.brake = Math.max(0, s.brake - dt * 6.0);
      }
    } else if (s.gearMode === "R") {
      if (rawBrake > 0) {
        s.throttle = Math.min(1, s.throttle + dt * 2.5); s.brake = 0;
        longAccel = -2.2 * (1.0 - 0.7 * Math.abs(s.speed / this.MAX_REV)) * s.throttle;
      } else if (rawAccel > 0 && s.speed < -0.05) {
        s.throttle = 0; s.brake = 1.0; longAccel = 7.4 * grip;
      } else { s.throttle = 0; s.brake = 0; }
    }

    const drag = -s.speed * 0.052 - Math.sign(s.speed) * s.speed * s.speed * 0.0022;
    const prevSpeed = s.speed;
    s.speed = Math.max(this.MAX_REV, Math.min(this.MAX_SPEED, s.speed + (longAccel + drag) * dt));
    if (rawAccel === 0 && rawBrake === 0 && Math.abs(s.speed) < 0.08) s.speed = 0;
    const actualAccel = (s.speed - prevSpeed) / Math.max(0.001, dt);

    if (Math.abs(s.speed) > 0.01 && Math.abs(s.steerAngle) > 0.001) {
      s.heading += ((s.speed / this.WHEELBASE) * Math.tan(s.steerAngle)) * dt;
    }

    const fwdX = -Math.sin(s.heading), fwdZ = -Math.cos(s.heading);
    s.x += fwdX * s.speed * dt;
    s.z += fwdZ * s.speed * dt;
    s.wheelSpinDelta = (s.speed * dt) / 0.50;

    // Physical Containment against Beijing Bike-Lane Guardrails (x = ±9.95) & Center Median Fence (x = ±1.4)!
    const inNorthLoop = s.z < -ROAD_HALF + 8;
    const inSouthLoop = s.z >  ROAD_HALF - 8;
    if (inNorthLoop || inSouthLoop) {
      const rz = inNorthLoop ? (-ROAD_HALF - 26) : (ROAD_HALF + 26);
      const dx = s.x, dz = s.z - rz, dist = Math.hypot(dx, dz) || 1;
      if (dist > 37.5) { s.x = (dx / dist) * 37.5; s.z = rz + (dz / dist) * 37.5; s.speed *= 0.88; }
      else if (dist < 18.0) { s.x = (dx / dist) * 18.0; s.z = rz + (dz / dist) * 18.0; s.speed *= 0.88; }
    } else {
      // Bike-lane isolation guardrail boundary at x = ±8.55 (protects the green bike lane!)
      if (Math.abs(s.x) > 8.55) { s.x = Math.sign(s.x) * 8.55; s.speed *= 0.90; }
      const inIntersection = Math.abs(s.z + 340) < 18 || Math.abs(s.z - 280) < 18 || Math.abs(s.z - 480) < 18 || Math.abs(s.z) > 635;
      if (!inIntersection && Math.abs(s.x) < 1.55) { s.x = (s.x >= 0 ? 1 : -1) * 1.55; s.speed *= 0.88; }
    }

    // Real Bumper Collision Check against Tight Beijing AI Traffic!
    for (const car of aiCars) {
      const dx = s.x - car.x;
      const dz = s.z - car.z;
      if (Math.abs(dx) < (1.28 + car.halfW) && Math.abs(dz) < (6.0 + car.halfL)) {
        // Gently separate & dampen speed without trapping the player
        if (Math.abs(dx) > Math.abs(dz) * 0.35) s.x += Math.sign(dx || 1) * 0.14;
        else s.z += Math.sign(dz || 1) * 0.25;
        s.speed *= 0.45;
        if (s._hintTimer <= 0.1) this.showHint("注意避让社会车辆 · Watch Tight Beijing Traffic!");
      }
    }

    // Smoothly track Dongguan Bridge Elevation & Pitch Slope!
    s.y = getRoadElevation(s.z);
    const slopeDZ = getRoadSlopeDZ(s.z);
    const targetRoadPitch = Math.atan(slopeDZ * fwdZ);
    s.roadPitch += (targetRoadPitch - s.roadPitch) * Math.min(1, dt * 8.0);

    // Pure-Electric Single-Speed Drive Display (D / N / R)
    s.gear = (s.parkBrake || doorBlocked) ? "N" : s.gearMode;
    s.rpm = 650 + Math.abs(s.speed) * 75;
    s.airBar = Math.min(9.0, s.airBar + dt * 0.14);

    const targetPitch = Math.max(-0.028, Math.min(0.028, actualAccel * 0.0038));
    const latG = (s.speed * s.speed / this.WHEELBASE) * Math.tan(s.steerAngle);
    const targetRoll = Math.max(-0.042, Math.min(0.042, -latG * 0.0065));
    s.pitch += (targetPitch - s.pitch) * Math.min(1, dt * 5.2);
    s.roll  += (targetRoll - s.roll) * Math.min(1, dt * 5.2);

    let bestStop = BUS_STOPS[0], bestDist = Infinity;
    for (const st of BUS_STOPS) {
      const d = Math.hypot(st.x - s.x, st.z - s.z);
      const sameSide = (s.x >= 0 && st.side > 0) || (s.x < 0 && st.side < 0);
      if (sameSide && d < bestDist) { bestDist = d; bestStop = st; }
    }
    s.nextStopName = bestStop.name;
    s.nextStopDist = bestDist;

    const d = new Date();
    s.clockStr = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
}
