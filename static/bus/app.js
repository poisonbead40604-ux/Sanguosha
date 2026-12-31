// EDMONTON BUS SIMULATOR (ETS Route 4 · Jasper Ave) — Ultra-Realistic 3D Client
// Make-It-Real 4-Pillar Engine: Hard-Surface Modeling + Clear Coat + Planar Reflections + Selective HDR Bloom!
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { createSkyEnvironment } from "./textures.js";
import { RoadWorld, BUS_STOPS } from "./road.js";
import { RealisticCityBus } from "./bus_model.js";
import { BusPhysics } from "./physics.js";
import { BusAudioEngine } from "./audio.js";

const $ = (id) => document.getElementById(id);

const WEATHER_PRESETS = {
  rain_dusk: {
    label: "Edmonton Rainy Dusk",
    bg: 0x162235,
    fog: 0x1a263a,
    fogDensity: 0.0046,
    sunColor: 0xffb370,
    sunInt: 2.35,
    sunPos: [-95, 42, -120],
    hemiSky: 0x5c7ca6,
    hemiGnd: 0x1d2330,
    hemiInt: 0.95,
    exposure: 1.08,
    bloomStr: 0.54,
    hasPrecip: true,
  },
  winter_snow: {
    label: "Winter Snow Night",
    bg: 0x07101f,
    fog: 0x0b1629,
    fogDensity: 0.0052,
    sunColor: 0x8cc2ff,
    sunInt: 1.05,
    sunPos: [80, 65, -90],
    hemiSky: 0x2a4a78,
    hemiGnd: 0x111824,
    hemiInt: 0.72,
    exposure: 1.06,
    bloomStr: 0.64,
    hasPrecip: true,
  },
  golden: {
    label: "Alberta Golden Sunset",
    bg: 0x4b74a8,
    fog: 0xc29e7e,
    fogDensity: 0.0028,
    sunColor: 0xffcf88,
    sunInt: 3.35,
    sunPos: [120, 48, -110],
    hemiSky: 0x8db6e6,
    hemiGnd: 0x4c423a,
    hemiInt: 1.15,
    exposure: 1.02,
    bloomStr: 0.44,
    hasPrecip: false,
  },
  overcast: {
    label: "Prairie Overcast",
    bg: 0x7e8e9e,
    fog: 0x8b99a8,
    fogDensity: 0.0038,
    sunColor: 0xdce6f2,
    sunInt: 1.85,
    sunPos: [-60, 90, 40],
    hemiSky: 0xb2c0cf,
    hemiGnd: 0x3b424d,
    hemiInt: 1.25,
    exposure: 1.00,
    bloomStr: 0.38,
    hasPrecip: true,
  },
};

const CAM_NAMES = ["Driver Cockpit", "Exterior Chase", "Curb / Mirror View", "360° Showcase Orbit"];

class EdmontonBusApp {
  constructor() {
    this.canvas = $("bus-canvas");
    this.weather = "rain_dusk";
    this.quality = "ultra";
    this.camMode = 0;
    this.envTex = null;

    this.lookYaw = 0;
    this.lookPitch = -0.15;
    this.orbitYaw = 0.58;
    this.orbitPitch = 0.24;
    this.orbitDist = 14.5;
    this.dragging = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;

    this.input = { forward: false, backward: false, left: false, right: false, handbrake: false, lookLeft: false, lookRight: false };

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.10, 420);

    this.hemiLight = new THREE.HemisphereLight(0x5c7ca6, 0x1d2330, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb370, 2.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 260;
    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.audio = new BusAudioEngine();
    this.road = new RoadWorld(this.scene);
    this.bus = new RealisticCityBus(this.scene);
    this.physics = new BusPhysics(this.audio);

    this._initPostProcessing();
    this._applyQuality();
    this._applyWeather(this.weather);

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();

    this._bindEvents();
    this._bindUI();

    this._lastTs = performance.now();
    this._elapsed = 0;
    this._mirrorFrame = 0;
    this._fpsFrames = 0;
    this._fpsTimer = 0;
    this._fps = 60;

    window.__EDMONTON_BUS__ = this;
    this._animate(performance.now());
  }

  _initPostProcessing() {
    const w = window.innerWidth, h = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.54, 0.42, 0.88);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
  }

  _applyQuality() {
    const dpr = this.quality === "ultra" ? Math.min(window.devicePixelRatio || 1, 2)
      : this.quality === "high" ? Math.min(window.devicePixelRatio || 1, 1.5) : 1.0;
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = this.quality !== "performance";
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.road.setWeatherVisuals(this.weather, this.quality);
    const btn = $("btn-quality");
    if (btn) btn.textContent = `GFX: ${this.quality.toUpperCase()}`;
  }

  _applyWeather(presetKey) {
    this.weather = presetKey;
    const p = WEATHER_PRESETS[presetKey] || WEATHER_PRESETS.rain_dusk;
    this.scene.background = new THREE.Color(p.bg);
    this.scene.fog = new THREE.FogExp2(p.fog, p.fogDensity);

    if (this.envTex) this.envTex.dispose();
    this.envTex = createSkyEnvironment(this.renderer, presetKey);
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = presetKey === "winter_snow" ? 0.78 : 1.05;

    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunInt;
    this._sunOffset = new THREE.Vector3(...p.sunPos);
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGnd);
    this.hemiLight.intensity = p.hemiInt;

    this.renderer.toneMappingExposure = p.exposure;
    this.bloomPass.strength = p.bloomStr;
    this.road.setWeatherVisuals(presetKey, this.quality);

    if (p.hasPrecip && !this.physics.state.wipers) this.physics.state.wipers = true;
    if (!p.hasPrecip && this.physics.state.wipers) this.physics.state.wipers = false;

    const sel = $("select-weather");
    if (sel) sel.value = presetKey;
  }

  _bindEvents() {
    const startAudio = () => this.audio.init();
    window.addEventListener("pointerdown", startAudio, { once: true });
    window.addEventListener("keydown", startAudio, { once: true });

    window.addEventListener("resize", () => {
      const w = window.innerWidth, h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
    });

    window.addEventListener("keydown", (e) => {
      const k = (e.key || "").toLowerCase();
      if (e.repeat && !["KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code) && !["w", "s", "a", "d"].includes(k)) return;
      if (e.code === "KeyW" || e.code === "ArrowUp" || k === "w") { this.input.forward = true; return; }
      if (e.code === "KeyS" || e.code === "ArrowDown" || k === "s") { this.input.backward = true; return; }
      if (e.code === "KeyA" || e.code === "ArrowLeft" || k === "a") { this.input.left = true; return; }
      if (e.code === "KeyD" || e.code === "ArrowRight" || k === "d") { this.input.right = true; return; }
      switch (e.code) {
        case "Space": this.input.handbrake = true; e.preventDefault(); break;
        case "KeyQ": this.input.lookLeft = true; break;
        case "KeyE": this.input.lookRight = true; break;
        case "KeyC": case "KeyV":
          this.camMode = (this.camMode + 1) % CAM_NAMES.length;
          this.lookYaw = 0; this.lookPitch = -0.15;
          this.physics.showHint(`Camera: ${CAM_NAMES[this.camMode]}`);
          this._updateCamBtn();
          break;
        case "Digit1": this.physics.toggleSystem("doorF"); break;
        case "Digit2": this.physics.toggleSystem("doorR"); break;
        case "KeyK":   this.physics.toggleSystem("kneel"); break;
        case "KeyP":   this.physics.toggleSystem("park"); break;
        case "KeyL":   this.physics.toggleSystem("lights"); break;
        case "KeyI":   this.physics.toggleSystem("cabin"); break;
        case "KeyR":   this.physics.toggleSystem("wipers"); break;
        case "KeyZ":   this.physics.toggleSystem("blinkL"); break;
        case "KeyX":   this.physics.toggleSystem("hazards"); break;
        case "KeyB":   this.physics.toggleSystem("blinkR"); break;
        case "KeyH":   this.audio.playHorn(true); break;
        case "KeyM":
          this.audio.muted = !this.audio.muted;
          $("btn-mute").textContent = this.audio.muted ? "🔇 Muted" : "🔊 Audio";
          break;
      }
    });

    window.addEventListener("keyup", (e) => {
      const k = (e.key || "").toLowerCase();
      if (e.code === "KeyW" || e.code === "ArrowUp" || k === "w") { this.input.forward = false; return; }
      if (e.code === "KeyS" || e.code === "ArrowDown" || k === "s") { this.input.backward = false; return; }
      if (e.code === "KeyA" || e.code === "ArrowLeft" || k === "a") { this.input.left = false; return; }
      if (e.code === "KeyD" || e.code === "ArrowRight" || k === "d") { this.input.right = false; return; }
      switch (e.code) {
        case "Space": this.input.handbrake = false; break;
        case "KeyQ": this.input.lookLeft = false; break;
        case "KeyE": this.input.lookRight = false; break;
        case "KeyH": this.audio.playHorn(false); break;
      }
    });

    this.canvas.addEventListener("mousedown", (e) => {
      this.dragging = true;
      this.lastMouseX = e.clientX; this.lastMouseY = e.clientY;
      this._downX = e.clientX; this._downY = e.clientY;
    });
    window.addEventListener("mouseup", (e) => {
      if (this.dragging && Math.hypot(e.clientX - this._downX, e.clientY - this._downY) < 5 && this.camMode === 0) {
        const rect = this.canvas.getBoundingClientRect();
        this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNDC, this.camera);
        const hits = this.raycaster.intersectObjects(this.bus.clickables, false);
        if (hits.length) {
          const sw = hits[0].object.userData.switchId;
          if (sw) this.physics.toggleSystem(sw);
        }
      }
      this.dragging = false;
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastMouseX, dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX; this.lastMouseY = e.clientY;
      if (this.camMode === 0) {
        this.lookYaw = Math.max(-1.45, Math.min(1.45, this.lookYaw - dx * 0.0042));
        this.lookPitch = Math.max(-0.52, Math.min(0.45, this.lookPitch - dy * 0.0036));
      } else {
        this.orbitYaw -= dx * 0.0055;
        this.orbitPitch = Math.max(0.06, Math.min(0.92, this.orbitPitch + dy * 0.0045));
      }
    });
    this.canvas.addEventListener("wheel", (e) => {
      if (this.camMode !== 0) this.orbitDist = Math.max(7.5, Math.min(26.0, this.orbitDist + e.deltaY * 0.01));
    }, { passive: true });
  }

  _updateCamBtn() {
    const btn = $("btn-cam");
    if (btn) btn.textContent = `🎥 ${CAM_NAMES[this.camMode]}`;
  }

  _bindUI() {
    $("btn-cam").addEventListener("click", (e) => {
      this.camMode = (this.camMode + 1) % CAM_NAMES.length;
      this.lookYaw = 0; this.lookPitch = -0.15;
      this._updateCamBtn();
      e.currentTarget.blur();
    });
    const onWeatherChange = (e) => { this._applyWeather(e.target.value); e.target.blur(); };
    $("select-weather").addEventListener("change", onWeatherChange);
    $("select-weather").addEventListener("input", onWeatherChange);
    $("btn-quality").addEventListener("click", (e) => {
      const order = ["ultra", "high", "performance"];
      this.quality = order[(order.indexOf(this.quality) + 1) % order.length];
      this._applyQuality();
      e.currentTarget.blur();
    });
    $("btn-mute").addEventListener("click", (e) => {
      this.audio.init();
      this.audio.muted = !this.audio.muted;
      $("btn-mute").textContent = this.audio.muted ? "🔇 Muted" : "🔊 Audio";
      e.currentTarget.blur();
    });
    $("btn-help").addEventListener("click", (e) => {
      $("controls-panel").classList.toggle("hidden");
      e.currentTarget.blur();
    });
    document.querySelectorAll("[data-sys]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        this.audio.init();
        this.physics.toggleSystem(btn.dataset.sys);
        e.currentTarget.blur();
      });
    });
  }

  _updateCamera(dt) {
    const s = this.physics.state;
    const body = this.bus.bodyGroup;
    body.updateWorldMatrix(true, false);

    if (this.camMode === 0) {
      if (this.input.lookLeft)  this.lookYaw += ( 1.05 - this.lookYaw) * Math.min(1, dt * 7);
      else if (this.input.lookRight) this.lookYaw += (-1.05 - this.lookYaw) * Math.min(1, dt * 7);
      else if (!this.dragging && Math.abs(s.speed) > 1.0) {
        this.lookYaw += (0 - this.lookYaw) * Math.min(1, dt * 2.5);
        this.lookPitch += (-0.15 - this.lookPitch) * Math.min(1, dt * 2.5);
      }
      const localEye = new THREE.Vector3(-0.68 + s.roll * 0.45, 1.92, -4.38 - s.pitch * 0.35);
      const worldEye = localEye.applyMatrix4(body.matrixWorld);
      this.camera.position.copy(worldEye);

      const totalYaw = s.heading + this.lookYaw;
      const cosP = Math.cos(this.lookPitch);
      const dir = new THREE.Vector3(-Math.sin(totalYaw) * cosP, Math.sin(this.lookPitch), -Math.cos(totalYaw) * cosP);
      this.camera.lookAt(worldEye.clone().add(dir.multiplyScalar(20)));
      this.camera.fov = 72;
      this.camera.updateProjectionMatrix();
    } else if (this.camMode === 1) {
      const yaw = s.heading + (this.dragging ? this.orbitYaw : 0);
      const dist = 14.2;
      const camPos = new THREE.Vector3(s.x + Math.sin(yaw) * dist, 4.3 + Math.sin(this.orbitPitch) * 2.5, s.z + Math.cos(yaw) * dist);
      this.camera.position.lerp(camPos, Math.min(1, dt * 8));
      this.camera.lookAt(s.x - Math.sin(s.heading) * 3.0, 1.8, s.z - Math.cos(s.heading) * 3.0);
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
    } else if (this.camMode === 2) {
      const localPos = new THREE.Vector3(4.2, 1.45, -7.8);
      const worldPos = localPos.applyMatrix4(this.bus.root.matrixWorld);
      this.camera.position.lerp(worldPos, Math.min(1, dt * 7));
      const lookTgt = new THREE.Vector3(0.4, 1.35, -1.2).applyMatrix4(this.bus.root.matrixWorld);
      this.camera.lookAt(lookTgt);
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
    } else {
      if (!this.dragging) this.orbitYaw += dt * 0.16;
      const r = this.orbitDist;
      const cx = s.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * r;
      const cy = Math.max(0.8, 1.4 + Math.sin(this.orbitPitch) * r);
      const cz = s.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * r;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(s.x, 1.65, s.z);
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
    }
  }

  _updateHUD() {
    const s = this.physics.state;
    $("hud-speed").textContent = Math.round(Math.abs(s.speed) * 3.6);
    $("hud-gear").textContent = s.gear;
    $("hud-rpm-fill").style.width = `${Math.min(100, (s.rpm / 2600) * 100)}%`;
    $("hud-stop-name").textContent = s.nextStopName;
    $("hud-stop-dist").textContent = `${Math.round(s.nextStopDist)} m`;
    $("hud-fps").textContent = `${this._fps} FPS`;

    const hintEl = $("hud-hint");
    if (s.statusHint) { hintEl.textContent = s.statusHint; hintEl.classList.remove("hidden"); }
    else hintEl.classList.add("hidden");

    const activeMap = {
      doorF: s.doorF, doorR: s.doorR, kneel: s.kneeling, park: s.parkBrake,
      lights: s.lights, cabin: s.cabinLights, wipers: s.wipers,
      blinkL: s.blinkL, blinkR: s.blinkR, hazards: s.hazards,
    };
    document.querySelectorAll("[data-sys]").forEach((btn) => {
      btn.classList.toggle("active", !!activeMap[btn.dataset.sys]);
    });
  }

  _animate(nowMs) {
    requestAnimationFrame((t) => this._animate(t));
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this._lastTs) / 1000));
    this._lastTs = nowMs;
    this._elapsed += dt;

    this.physics.step(dt, this.input, nowMs, this.weather);
    const s = this.physics.state;
    this.bus.syncState(s, BUS_STOPS, nowMs, dt);

    this.sunLight.position.set(s.x + this._sunOffset.x, this._sunOffset.y, s.z + this._sunOffset.z);
    this.sunLight.target.position.set(s.x, 0, s.z);
    this.sunLight.target.updateMatrixWorld();

    this.road.update(dt, this._elapsed, { x: s.x, z: s.z });
    this._updateCamera(dt);
    const p = WEATHER_PRESETS[this.weather];
    this.audio.update(s.rpm, s.throttle, Math.abs(s.speed) * 3.6, p.hasPrecip, this.camMode === 0);

    this._mirrorFrame++;
    if (this.camMode === 0 && (this._mirrorFrame % 2 === 0)) {
      this.bus.renderMirrors(this.renderer, this.scene, this.quality);
    }

    if (this.quality === "performance") this.renderer.render(this.scene, this.camera);
    else this.composer.render();

    this._fpsFrames++;
    this._fpsTimer += dt;
    if (this._fpsTimer >= 0.45) {
      this._fps = Math.round(this._fpsFrames / this._fpsTimer);
      this._fpsFrames = 0;
      this._fpsTimer = 0;
    }
    this._updateHUD();
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new EdmontonBusApp();
});
