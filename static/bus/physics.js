// Authentic 12-Meter Low-Floor City Bus Dynamics (Scania Citywide / MAN ZF EcoLife 6-Speed)
import { ROAD_HALF, BUS_STOPS } from "./road.js";

export class BusPhysics {
  constructor(audio) {
    this.audio = audio;
    this.state = {
      // Spawn cleanly in the right northbound lane right by Pariser Platz bus bay!
      x: 7.4,
      z: 365.0,
      heading: 0.0, // 0 = facing -Z (northbound along the Berlin boulevard!)
      speed: 0.0,   // m/s (+ = forward along -Z local)
      steerAngle: 0.0,
      wheelSpinDelta: 0.0,
      throttle: 0.0,
      brake: 0.0,
      rpm: 640,
      gear: "D1",
      gearMode: "D", // "D" | "N" | "R"
      airBar: 9.4,
      pitch: 0.0,
      roll: 0.0,

      // Interactive Bus Systems (just like Steam's "The Bus"!)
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

      // Route telemetry
      nextStopIdx: 1,
      nextStopName: BUS_STOPS[1].name,
      nextStopDist: 320,
      clockStr: "17:42",
      statusHint: "",
      _hintTimer: 0,
      _lastBlinkTick: -1,
    };

    this.WHEELBASE = 6.0;    // 6.0m authentic 12m city bus wheelbase
    this.MAX_STEER = 0.62;   // ~35.5° front wheel lock (tight city turning radius!)
    this.MAX_SPEED = 23.6;   // 85 km/h governed city transit top speed
    this.MAX_REV   = -6.5;   // ~23 km/h reverse
  }

  showHint(msg) {
    this.state.statusHint = msg;
    this.state._hintTimer = 2.6;
  }

  toggleSystem(id) {
    const s = this.state;
    const stopped = Math.abs(s.speed) < 0.8;
    if (id === "doorF") {
      if (!stopped && !s.doorF) { this.showHint("Stop the bus before opening Front Door"); return; }
      s.doorF = !s.doorF;
      this.audio.playDoorChime();
    } else if (id === "doorR") {
      if (!stopped && !s.doorR) { this.showHint("Stop the bus before opening Rear Door"); return; }
      s.doorR = !s.doorR;
      this.audio.playDoorChime();
    } else if (id === "kneel") {
      if (!stopped && !s.kneeling) { this.showHint("Stop the bus to activate Kneeling Suspension"); return; }
      s.kneeling = !s.kneeling;
      this.audio.playAirHiss(0.65, 0.075);
      s.airBar = Math.max(6.2, s.airBar - 0.35);
    } else if (id === "park") {
      s.parkBrake = !s.parkBrake;
      this.audio.playAirHiss(0.35, 0.07);
      this.showHint(s.parkBrake ? "Parking Brake ENGAGED (P)" : "Parking Brake RELEASED");
    } else if (id === "lights") {
      if (!s.lights) { s.lights = true; s.highBeam = false; this.showHint("Low-Beam Headlights ON"); }
      else if (!s.highBeam) { s.highBeam = true; this.showHint("High-Beam Headlights ON"); }
      else { s.lights = false; s.highBeam = false; this.showHint("Headlights OFF"); }
      this.audio.playRelayClick(true);
    } else if (id === "cabin") {
      s.cabinLights = !s.cabinLights;
      this.audio.playRelayClick(true);
      this.showHint(s.cabinLights ? "Interior Cabin LEDs ON" : "Interior Cabin LEDs OFF");
    } else if (id === "wipers") {
      s.wipers = !s.wipers;
      this.audio.playRelayClick(true);
      this.showHint(s.wipers ? "Windshield Wipers ACTIVE" : "Windshield Wipers OFF");
    } else if (id === "blinkL") {
      s.blinkL = !s.blinkL;
      if (s.blinkL) s.blinkR = false;
      this.audio.playRelayClick(true);
    } else if (id === "blinkR") {
      s.blinkR = !s.blinkR;
      if (s.blinkR) s.blinkL = false;
      this.audio.playRelayClick(true);
    } else if (id === "hazards") {
      s.hazards = !s.hazards;
      this.audio.playRelayClick(true);
    }
  }

  step(dt, input, nowMs, weatherPreset) {
    const s = this.state;
    if (s._hintTimer > 0) {
      s._hintTimer -= dt;
      if (s._hintTimer <= 0) s.statusHint = "";
    }

    // Turn-signal audible relay click-clack!
    if (s.blinkL || s.blinkR || s.hazards) {
      const tick = Math.floor(nowMs / 420);
      if (tick !== s._lastBlinkTick) {
        s._lastBlinkTick = tick;
        this.audio.playRelayClick(tick % 2 === 0);
      }
    }

    // Smooth steering wheel speed-sensitive response (heavy bus feel!)
    const speedKmh = Math.abs(s.speed) * 3.6;
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const maxAllowedSteer = this.MAX_STEER / (1.0 + speedKmh * 0.016);
    const targetSteer = steerInput * maxAllowedSteer;
    const steerRate = steerInput !== 0 ? 1.85 : (2.4 + Math.min(3.5, Math.abs(s.speed) * 0.32));
    s.steerAngle += (targetSteer - s.steerAngle) * Math.min(1, dt * steerRate);

    // Auto-cancel turn signals after completing a turn!
    if (Math.abs(s.speed) > 2.2) {
      if (s.blinkL && s.steerAngle < -0.14) s.blinkL = false;
      if (s.blinkR && s.steerAngle > 0.14) s.blinkR = false;
    }

    // Safety Interlock: real European city buses prevent throttle while doors are open or knelt!
    const doorBlocked = s.doorF || s.doorR || s.kneeling;
    let rawAccel = input.forward ? 1 : 0;
    let rawBrake = input.backward ? 1 : 0;
    const handbrake = input.handbrake;

    // Seamless auto-reverse when holding S while stopped!
    if (rawAccel > 0 && s.speed > -0.25) {
      s.gearMode = "D";
    } else if (rawBrake > 0 && s.speed <= 0.15) {
      s.gearMode = "R";
    }

    // Alert driver gently if they try to drive with doors open or parking brake on!
    if ((rawAccel > 0 || (s.gearMode === "R" && rawBrake > 0)) && (doorBlocked || s.parkBrake)) {
      if (s._hintTimer <= 0.2) {
        if (s.parkBrake) this.showHint("Release Parking Brake [P] to drive");
        else if (s.doorF || s.doorR) this.showHint("Close Doors [1]/[2] before departing (Safety Interlock)");
        else if (s.kneeling) this.showHint("Raise Suspension [K] before departing");
      }
    }

    const wetGrip = (weatherPreset === "rain_dusk" || weatherPreset === "midnight") ? 0.88 : 1.0;
    let longAccel = 0;

    if (s.parkBrake || handbrake || doorBlocked) {
      s.throttle = 0;
      s.brake = 1.0;
      const decel = (s.parkBrake ? 9.5 : 8.0) * wetGrip;
      if (Math.abs(s.speed) <= decel * dt) {
        s.speed = 0;
      } else {
        longAccel = -Math.sign(s.speed) * decel;
      }
    } else if (s.gearMode === "D") {
      if (rawAccel > 0) {
        s.throttle = Math.min(1, s.throttle + dt * 3.2);
        s.brake = 0;
        // Realistic heavy 320hp diesel torque curve (strong low-end pull, gentle top end!)
        const speedFrac = Math.max(0, s.speed / this.MAX_SPEED);
        const engineForce = 3.15 * (1.0 - 0.72 * speedFrac * speedFrac);
        longAccel = engineForce * s.throttle;
      } else {
        s.throttle = Math.max(0, s.throttle - dt * 5.0);
      }

      if (rawBrake > 0 && s.speed > 0.05) {
        s.brake = Math.min(1, s.brake + dt * 4.5);
        longAccel -= 7.4 * s.brake * wetGrip;
      } else {
        if (s.brake > 0.35 && Math.abs(s.speed) < 0.8) {
          this.audio.playAirHiss(0.32, 0.045); // Authentic pneumatic stop release hiss!
        }
        s.brake = Math.max(0, s.brake - dt * 6.0);
      }
    } else if (s.gearMode === "R") {
      if (rawBrake > 0) {
        s.throttle = Math.min(1, s.throttle + dt * 2.5);
        s.brake = 0;
        const revFrac = Math.abs(s.speed / this.MAX_REV);
        longAccel = -2.1 * (1.0 - 0.7 * revFrac) * s.throttle;
      } else if (rawAccel > 0 && s.speed < -0.05) {
        s.throttle = 0;
        s.brake = 1.0;
        longAccel = 7.4 * wetGrip;
      } else {
        s.throttle = 0;
        s.brake = 0;
      }
    }

    // Natural rolling resistance + aerodynamic drag of a 14-ton brick!
    const drag = -s.speed * 0.055 - Math.sign(s.speed) * s.speed * s.speed * 0.0022;
    const prevSpeed = s.speed;
    s.speed = Math.max(this.MAX_REV, Math.min(this.MAX_SPEED, s.speed + (longAccel + drag) * dt));
    if (rawAccel === 0 && rawBrake === 0 && Math.abs(s.speed) < 0.08) s.speed = 0;
    const actualAccel = (s.speed - prevSpeed) / Math.max(0.001, dt);

    // Ackermann Bicycle Kinematics (6.0m wheelbase — authentic long-bus cornering sweep!)
    if (Math.abs(s.speed) > 0.01 && Math.abs(s.steerAngle) > 0.001) {
      const angVel = (s.speed / this.WHEELBASE) * Math.tan(s.steerAngle);
      s.heading += angVel * dt;
    }

    // Move along local -Z forward vector!
    const fwdX = -Math.sin(s.heading);
    const fwdZ = -Math.cos(s.heading);
    s.x += fwdX * s.speed * dt;
    s.z += fwdZ * s.speed * dt;
    s.wheelSpinDelta = (s.speed * dt) / 0.50;

    // Soft Curb / Building-Line Boundary Containment (keeps bus on the boulevard + roundabouts!)
    const inNorthLoop = s.z < -ROAD_HALF + 8;
    const inSouthLoop = s.z >  ROAD_HALF - 8;
    if (inNorthLoop || inSouthLoop) {
      const rz = inNorthLoop ? (-ROAD_HALF - 26) : (ROAD_HALF + 26);
      const dx = s.x;
      const dz = s.z - rz;
      const dist = Math.hypot(dx, dz) || 1;
      // Outer roundabout wall (r = 35.8) & inner monument island (r = 18.0)
      if (dist > 35.8) {
        s.x = (dx / dist) * 35.8;
        s.z = rz + (dz / dist) * 35.8;
        s.speed *= 0.88;
      } else if (dist < 18.0) {
        s.x = (dx / dist) * 18.0;
        s.z = rz + (dz / dist) * 18.0;
        s.speed *= 0.88;
      }
    } else {
      // Keep out of building facades (x = ±10.2 max curb edge, allows gentle curb brush!)
      if (Math.abs(s.x) > 9.95) {
        s.x = Math.sign(s.x) * 9.95;
        s.speed *= 0.92;
      }
      // Keep off the raised center cobblestone median between intersections!
      const inIntersection = Math.abs(s.z + 240) < 22 || Math.abs(s.z - 80) < 22 || Math.abs(s.z - 420) < 22 || Math.abs(s.z) > 638;
      if (!inIntersection && Math.abs(s.x) < 2.95) {
        s.x = (s.x >= 0 ? 1 : -1) * 2.95;
        s.speed *= 0.90;
      }
    }

    // Realistic 6-Speed ZF EcoLife Transmission Gear & Diesel RPM Calculation!
    const absKmh = Math.abs(s.speed) * 3.6;
    if (s.parkBrake || doorBlocked) {
      s.gear = "N";
      s.rpm += (640 - s.rpm) * Math.min(1, dt * 5);
    } else if (s.gearMode === "R") {
      s.gear = "R";
      const targetRpm = 680 + absKmh * 48 + s.throttle * 260;
      s.rpm += (targetRpm - s.rpm) * Math.min(1, dt * 6);
    } else {
      const thresholds = [0, 14, 27, 42, 58, 74];
      let gNum = 1;
      for (let i = 1; i < thresholds.length; i++) {
        if (absKmh >= thresholds[i]) gNum = i + 1;
      }
      s.gear = `D${gNum}`;
      const gLow = thresholds[gNum - 1];
      const gHigh = thresholds[gNum] || 92;
      const gFrac = Math.max(0, Math.min(1, (absKmh - gLow) / (gHigh - gLow)));
      const targetRpm = 640 + gFrac * 1380 + s.throttle * 280;
      s.rpm += (targetRpm - s.rpm) * Math.min(1, dt * 6.5);
    }

    // Recharge pneumatic air tank slowly from engine compressor
    s.airBar = Math.min(9.8, s.airBar + dt * 0.14);

    // Authentic Pneumatic Air-Suspension Pitch (nose dives on braking!) & Lateral Body Roll in corners!
    const targetPitch = Math.max(-0.028, Math.min(0.028, actualAccel * 0.0038));
    const latG = (s.speed * s.speed / this.WHEELBASE) * Math.tan(s.steerAngle);
    const targetRoll = Math.max(-0.042, Math.min(0.042, -latG * 0.0065));
    s.pitch += (targetPitch - s.pitch) * Math.min(1, dt * 5.2);
    s.roll  += (targetRoll - s.roll) * Math.min(1, dt * 5.2);

    // Track nearest upcoming bus stop along travel direction!
    let bestStop = BUS_STOPS[0];
    let bestDist = Infinity;
    for (const st of BUS_STOPS) {
      const d = Math.hypot(st.x - s.x, st.z - s.z);
      const sameSide = (s.x >= 0 && st.side > 0) || (s.x < 0 && st.side < 0);
      if (sameSide && d < bestDist) {
        bestDist = d;
        bestStop = st;
      }
    }
    s.nextStopName = bestStop.name;
    s.nextStopDist = bestDist;

    // Live wall-clock time on the VDV dashboard
    const d = new Date();
    s.clockStr = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
}
