// BEIJING TONGZHOU BUS SIMULATOR (北京公交 322路 · 通州新华大街 & 东关大桥)
// Curved Foton AUV EV Bus + Real 3D Non-Cardboard Buildings + Grand Canal Bridge + Green Bike Lanes + Tight Beijing Traffic!
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { loadSkyHDRI, setMaxAnisotropy } from "./textures.js?v=bj2";
import { RoadWorld, BUS_STOPS } from "./road.js?v=bj2";
import { RealisticCityBus } from "./bus_model.js?v=bj2";
import { BusPhysics } from "./physics.js?v=bj2";
import { BusAudioEngine } from "./audio.js?v=bj2";

const $ = (id) => document.getElementById(id);

const WEATHER_PRESETS = {
  beijing_dusk: {
    label: "北京暮雨 · Rainy Dusk",
    fog: 0x1a263a, fogDensity: 0.0038,
    sunColor: 0xffb068, sunInt: 2.55, sunPos: [-98, 28, -118],
    hemiSky: 0x5c7ca6, hemiGnd: 0x1d2330, hemiInt: 0.92,
    exposure: 1.06, bloomStr: 0.50, envInt: 1.05, hasPrecip: true,
  },
  beijing_night: {
    label: "运河夜景 · Canal Night",
    fog: 0x0b1629, fogDensity: 0.0044,
    sunColor: 0x8cc2ff, sunInt: 1.20, sunPos: [82, 42, -96],
    hemiSky: 0x2a4a78, hemiGnd: 0x111824, hemiInt: 0.72,
    exposure: 1.06, bloomStr: 0.60, envInt: 0.82, hasPrecip: false,
  },
  golden_hour: {
    label: "晚霞落日 · Golden Sunset",
    fog: 0xc29e7e, fogDensity: 0.0022,
    sunColor: 0xffc878, sunInt: 3.45, sunPos: [125, 30, -115],
    hemiSky: 0x8db6e6, hemiGnd: 0x4c423a, hemiInt: 1.12,
    exposure: 0.98, bloomStr: 0.40, envInt: 1.12, hasPrecip: false,
  },
  overcast_rain: {
    label: "阴雨微雾 · Overcast Rain",
    fog: 0x8b99a8, fogDensity: 0.0032,
    sunColor: 0xdce6f2, sunInt: 1.90, sunPos: [-58, 72, 48],
    hemiSky: 0xb2c0cf, hemiGnd: 0x3b424d, hemiInt: 1.22,
    exposure: 0.96, bloomStr: 0.36, envInt: 1.00, hasPrecip: true,
  },
};

const CAM_NAMES = ["驾驶室 Cockpit", "追尾 Chase", "站台 Curb View", "360° 环视 Orbit"];

const MotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null }, uStrength: { value: 0.0 },
    uYawShift: { value: 0.0 }, uCockpitMode: { value: 1.0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uStrength; uniform float uYawShift; uniform float uCockpitMode;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uStrength <= 0.001) { gl_FragColor = base; return; }
      vec2 vanish = vec2(0.5 - uYawShift * 0.12, uCockpitMode > 0.5 ? 0.56 : 0.52);
      vec2 radial = vUv - vanish;
      float rDist = length(radial);
      float mask = uCockpitMode > 0.5
        ? smoothstep(0.36, 0.52, vUv.y) * smoothstep(0.06, 0.44, rDist)
        : smoothstep(0.16, 0.46, length((vUv - vec2(0.5, 0.44)) * vec2(1.15, 1.0)));
      vec2 vel = (radial * 0.055 + vec2(uYawShift * 0.022, 0.0)) * uStrength * mask;
      if (length(vel) < 0.0004) { gl_FragColor = base; return; }
      vec3 acc = base.rgb * 0.20;
      acc += texture2D(tDiffuse, clamp(vUv - vel * 0.25, 0.001, 0.999)).rgb * 0.16;
      acc += texture2D(tDiffuse, clamp(vUv - vel * 0.50, 0.001, 0.999)).rgb * 0.14;
      acc += texture2D(tDiffuse, clamp(vUv - vel * 0.75, 0.001, 0.999)).rgb * 0.12;
      acc += texture2D(tDiffuse, clamp(vUv - vel * 1.00, 0.001, 0.999)).rgb * 0.10;
      acc += texture2D(tDiffuse, clamp(vUv + vel * 0.25, 0.001, 0.999)).rgb * 0.12;
      acc += texture2D(tDiffuse, clamp(vUv + vel * 0.50, 0.001, 0.999)).rgb * 0.09;
      acc += texture2D(tDiffuse, clamp(vUv + vel * 0.75, 0.001, 0.999)).rgb * 0.07;
      gl_FragColor = vec4(acc, base.a);
    }
  `,
};

class BeijingTongzhouBusApp {
  constructor() {
    this.canvas = $("bus-canvas");
    this.weather = "beijing_dusk";
    this.quality = "ultra";
    this.camMode = 0;
    this.motionBlurEnabled = true;
    this.envTex = null; this.bgTex = null;

    this.lookYaw = 0; this.lookPitch = -0.15;
    this.orbitYaw = 0.58; this.orbitPitch = 0.24; this.orbitDist = 14.5;
    this.dragging = false; this.lastMouseX = 0; this.lastMouseY = 0;
    this._prevHeading = 0;

    this.input = { forward: false, backward: false, left: false, right: false, handbrake: false, lookLeft: false, lookRight: false };

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.info.autoReset = false;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.scene.backgroundBlurriness = 0.03;
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.10, 440);

    this.hemiLight = new THREE.HemisphereLight(0x5c7ca6, 0x1d2330, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb068, 2.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5; this.sunLight.shadow.camera.far = 260;
    const d = 56;
    this.sunLight.shadow.camera.left = -d; this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d; this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045; this.sunLight.shadow.normalBias = 0.032; this.sunLight.shadow.radius = 3.2;
    this.scene.add(this.sunLight); this.scene.add(this.sunLight.target);

    this._sunOffset = new THREE.Vector3(-98, 28, -118);
    this._tgtSunOffset = this._sunOffset.clone();
    this._tgtFogColor = new THREE.Color(0x1a263a);
    this._tgtSunColor = new THREE.Color(0xffb068);
    this._tgtHemiSky = new THREE.Color(0x5c7ca6);
    this._tgtHemiGnd = new THREE.Color(0x1d2330);
    this._tgt = { ...WEATHER_PRESETS.beijing_dusk };

    this.audio = new BusAudioEngine();
    this.road = new RoadWorld(this.scene);
    this.bus = new RealisticCityBus(this.scene);
    this.physics = new BusPhysics(this.audio);

    this._initPostProcessing();
    this._applyQuality();
    this._applyWeather(this.weather, true);

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this._bindEvents();
    this._bindUI();

    this._lastTs = performance.now();
    this._elapsed = 0; this._mirrorFrame = 0;
    this._fpsFrames = 0; this._fpsTimer = 0; this._fps = 60; this._drawCalls = 0;

    window.__BEIJING_BUS__ = this;
    this._animate(performance.now());
  }

  _initPostProcessing() {
    const w = window.innerWidth, h = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.50, 0.42, 0.90);
    this.outputPass = new OutputPass();
    this.motionBlurPass = new ShaderPass(MotionBlurShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.composer.addPass(this.motionBlurPass);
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

  async _applyWeather(presetKey, instant = false) {
    this.weather = presetKey;
    const p = WEATHER_PRESETS[presetKey] || WEATHER_PRESETS.beijing_dusk;
    this._tgt = p;
    this._tgtFogColor.setHex(p.fog); this._tgtSunColor.setHex(p.sunColor);
    this._tgtHemiSky.setHex(p.hemiSky); this._tgtHemiGnd.setHex(p.hemiGnd);
    this._tgtSunOffset.set(...p.sunPos);

    if (instant || !this.scene.fog) {
      this.scene.fog = new THREE.FogExp2(p.fog, p.fogDensity);
      this.sunLight.color.setHex(p.sunColor); this.sunLight.intensity = p.sunInt; this._sunOffset.set(...p.sunPos);
      this.hemiLight.color.setHex(p.hemiSky); this.hemiLight.groundColor.setHex(p.hemiGnd); this.hemiLight.intensity = p.hemiInt;
      this.renderer.toneMappingExposure = p.exposure; this.bloomPass.strength = p.bloomStr; this.scene.environmentIntensity = p.envInt;
    }

    const { background, environment } = await loadSkyHDRI(this.renderer, presetKey);
    if (this.weather !== presetKey) { background.dispose(); environment.dispose(); return; }
    if (this.envTex) this.envTex.dispose();
    if (this.bgTex) this.bgTex.dispose();
    this.bgTex = background; this.envTex = environment;
    this.scene.background = background; this.scene.environment = environment;

    this.road.setWeatherVisuals(presetKey, this.quality);
    if (p.hasPrecip && !this.physics.state.wipers) this.physics.state.wipers = true;
    if (!p.hasPrecip && this.physics.state.wipers) this.physics.state.wipers = false;
    const sel = $("select-weather"); if (sel) sel.value = presetKey;
  }

  _lerpWeather(dt) {
    const k = Math.min(1, dt * 2.2), t = this._tgt;
    if (this.scene.fog) { this.scene.fog.color.lerp(this._tgtFogColor, k); this.scene.fog.density += (t.fogDensity - this.scene.fog.density) * k; }
    this.sunLight.color.lerp(this._tgtSunColor, k);
    this.sunLight.intensity += (t.sunInt - this.sunLight.intensity) * k;
    this._sunOffset.lerp(this._tgtSunOffset, k);
    this.hemiLight.color.lerp(this._tgtHemiSky, k);
    this.hemiLight.groundColor.lerp(this._tgtHemiGnd, k);
    this.hemiLight.intensity += (t.hemiInt - this.hemiLight.intensity) * k;
    this.renderer.toneMappingExposure += (t.exposure - this.renderer.toneMappingExposure) * k;
    this.bloomPass.strength += (t.bloomStr - this.bloomPass.strength) * k;
    this.scene.environmentIntensity += (t.envInt - this.scene.environmentIntensity) * k;
  }

  _bindEvents() {
    const startAudio = () => this.audio.init();
    window.addEventListener("pointerdown", startAudio, { once: true });
    window.addEventListener("keydown", startAudio, { once: true });
    window.addEventListener("resize", () => {
      const w = window.innerWidth, h = window.innerHeight;
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h); this.composer.setSize(w, h); this.bloomPass.setSize(w, h);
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
          this.physics.showHint(`视角 Camera: ${CAM_NAMES[this.camMode]}`);
          this._updateCamBtn(); break;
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
        case "KeyM":   this.audio.muted = !this.audio.muted; $("btn-mute").textContent = this.audio.muted ? "🔇 Muted" : "🔊 Audio"; break;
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
      this.dragging = true; this.lastMouseX = e.clientX; this.lastMouseY = e.clientY;
      this._downX = e.clientX; this._downY = e.clientY;
    });
    window.addEventListener("mouseup", (e) => {
      if (this.dragging && Math.hypot(e.clientX - this._downX, e.clientY - this._downY) < 5 && this.camMode === 0) {
        const rect = this.canvas.getBoundingClientRect();
        this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNDC, this.camera);
        const hits = this.raycaster.intersectObjects(this.bus.clickables, false);
        if (hits.length && hits[0].object.userData.switchId) this.physics.toggleSystem(hits[0].object.userData.switchId);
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
    $("btn-cam").addEventListener("click", (e) => { this.camMode = (this.camMode + 1) % CAM_NAMES.length; this.lookYaw = 0; this.lookPitch = -0.15; this._updateCamBtn(); e.currentTarget.blur(); });
    const onW = (e) => { this._applyWeather(e.target.value); e.target.blur(); };
    $("select-weather").addEventListener("change", onW); $("select-weather").addEventListener("input", onW);
    $("btn-quality").addEventListener("click", (e) => { const ord = ["ultra", "high", "performance"]; this.quality = ord[(ord.indexOf(this.quality) + 1) % ord.length]; this._applyQuality(); e.currentTarget.blur(); });
    const blurBtn = $("btn-blur");
    if (blurBtn) blurBtn.addEventListener("click", (e) => { this.motionBlurEnabled = !this.motionBlurEnabled; blurBtn.textContent = this.motionBlurEnabled ? "💨 Blur: ON" : "💨 Blur: OFF"; blurBtn.classList.toggle("accent", this.motionBlurEnabled); e.currentTarget.blur(); });
    $("btn-mute").addEventListener("click", (e) => { this.audio.init(); this.audio.muted = !this.audio.muted; $("btn-mute").textContent = this.audio.muted ? "🔇 Muted" : "🔊 Audio"; e.currentTarget.blur(); });
    $("btn-help").addEventListener("click", (e) => { $("controls-panel").classList.toggle("hidden"); e.currentTarget.blur(); });
    document.querySelectorAll("[data-sys]").forEach((btn) => btn.addEventListener("click", (e) => { this.audio.init(); this.physics.toggleSystem(btn.dataset.sys); e.currentTarget.blur(); }));
  }

  _updateCamera(dt) {
    const s = this.physics.state;
    const body = this.bus.bodyGroup;
    this.bus.root.updateWorldMatrix(true, true);

    const speedKmh = Math.abs(s.speed) * 3.6;
    const speedFrac = Math.max(0, Math.min(1, (speedKmh - 12) / 62));
    const fovBoost = this.motionBlurEnabled ? speedFrac * 8.5 : 0.0;
    const shakeAmp = this.motionBlurEnabled ? speedFrac * speedFrac * 0.014 : 0.0;
    const shakeX = Math.sin(this._elapsed * 29.0) * shakeAmp;
    const shakeY = Math.cos(this._elapsed * 37.0) * shakeAmp * 0.7;

    if (this.camMode === 0) {
      if (this.input.lookLeft)       this.lookYaw += ( 1.05 - this.lookYaw) * Math.min(1, dt * 7);
      else if (this.input.lookRight) this.lookYaw += (-1.05 - this.lookYaw) * Math.min(1, dt * 7);
      else if (!this.dragging && Math.abs(s.speed) > 1.0) {
        this.lookYaw += (0 - this.lookYaw) * Math.min(1, dt * 2.5);
        this.lookPitch += (-0.15 - this.lookPitch) * Math.min(1, dt * 2.5);
      }
      const localEye = new THREE.Vector3(-0.68 + s.roll * 0.45 + shakeX, 1.92 + shakeY, -4.38 - s.pitch * 0.35);
      const worldEye = localEye.applyMatrix4(body.matrixWorld);
      this.camera.position.copy(worldEye);
      const totalYaw = s.heading + this.lookYaw;
      const totalPitch = this.lookPitch + (s.roadPitch || 0);
      const cosP = Math.cos(totalPitch);
      const dir = new THREE.Vector3(-Math.sin(totalYaw) * cosP, Math.sin(totalPitch), -Math.cos(totalYaw) * cosP);
      this.camera.lookAt(worldEye.clone().add(dir.multiplyScalar(20)));
      this.camera.fov = 72 + fovBoost;
      this.camera.updateProjectionMatrix();
    } else if (this.camMode === 1) {
      const yaw = s.heading + (this.dragging ? this.orbitYaw : 0), dist = 14.2;
      const camPos = new THREE.Vector3(s.x + Math.sin(yaw) * dist + shakeX * 2, s.y + 4.3 + Math.sin(this.orbitPitch) * 2.5 + shakeY * 2, s.z + Math.cos(yaw) * dist);
      this.camera.position.lerp(camPos, Math.min(1, dt * 8));
      this.camera.lookAt(s.x - Math.sin(s.heading) * 3.0, s.y + 1.8, s.z - Math.cos(s.heading) * 3.0);
      this.camera.fov = 56 + fovBoost;
      this.camera.updateProjectionMatrix();
    } else if (this.camMode === 2) {
      const worldPos = new THREE.Vector3(4.2, 1.45, -7.8).applyMatrix4(this.bus.root.matrixWorld);
      this.camera.position.lerp(worldPos, Math.min(1, dt * 7));
      const lookTgt = new THREE.Vector3(0.4, 1.35, -1.2).applyMatrix4(this.bus.root.matrixWorld);
      this.camera.lookAt(lookTgt);
      this.camera.fov = 50 + fovBoost * 0.6;
      this.camera.updateProjectionMatrix();
    } else {
      if (!this.dragging) this.orbitYaw += dt * 0.16;
      const r = this.orbitDist;
      this.camera.position.set(s.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * r, s.y + Math.max(0.8, 1.4 + Math.sin(this.orbitPitch) * r), s.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * r);
      this.camera.lookAt(s.x, s.y + 1.65, s.z);
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
    }

    const yawVel = (s.heading - this._prevHeading) / Math.max(0.001, dt);
    this._prevHeading = s.heading;
    const mbActive = this.motionBlurEnabled && this.camMode !== 3;
    this.motionBlurPass.uniforms.uStrength.value = mbActive ? (speedFrac * 1.15) : 0.0;
    this.motionBlurPass.uniforms.uYawShift.value = mbActive ? Math.max(-1.2, Math.min(1.2, yawVel * 0.9)) : 0.0;
    this.motionBlurPass.uniforms.uCockpitMode.value = this.camMode === 0 ? 1.0 : 0.0;
  }

  _updateHUD() {
    const s = this.physics.state;
    $("hud-speed").textContent = Math.round(Math.abs(s.speed) * 3.6);
    $("hud-gear").textContent = s.gear;
    $("hud-rpm-fill").style.width = `${Math.min(100, (Math.abs(s.speed) / 21) * 100)}%`;
    $("hud-stop-name").textContent = s.nextStopName;
    $("hud-stop-dist").textContent = `${Math.round(s.nextStopDist)} m`;
    $("hud-fps").textContent = `${this._fps} FPS · ${this._drawCalls} DC`;

    const hintEl = $("hud-hint");
    if (s.statusHint) { hintEl.textContent = s.statusHint; hintEl.classList.remove("hidden"); }
    else hintEl.classList.add("hidden");

    const activeMap = { doorF: s.doorF, doorR: s.doorR, kneel: s.kneeling, park: s.parkBrake, lights: s.lights, cabin: s.cabinLights, wipers: s.wipers, blinkL: s.blinkL, blinkR: s.blinkR, hazards: s.hazards };
    document.querySelectorAll("[data-sys]").forEach((btn) => btn.classList.toggle("active", !!activeMap[btn.dataset.sys]));
  }

  _animate(nowMs) {
    requestAnimationFrame((t) => this._animate(t));
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this._lastTs) / 1000));
    this._lastTs = nowMs;
    this._elapsed += dt;

    this._lerpWeather(dt);
    this.physics.step(dt, this.input, nowMs, this.weather, this.road.aiCars);
    const s = this.physics.state;
    this.bus.syncState(s, BUS_STOPS, nowMs, dt, this.weather);

    this.sunLight.position.set(s.x + this._sunOffset.x, s.y + this._sunOffset.y, s.z + this._sunOffset.z);
    this.sunLight.target.position.set(s.x, s.y, s.z);
    this.sunLight.target.updateMatrixWorld();

    this.road.update(dt, this._elapsed, { x: s.x, y: s.y, z: s.z });
    this._updateCamera(dt);
    const p = WEATHER_PRESETS[this.weather];
    this.audio.update(s.rpm, s.throttle, Math.abs(s.speed) * 3.6, p.hasPrecip, this.camMode === 0);

    this._mirrorFrame++;
    if (this.camMode === 0 && (this._mirrorFrame % 2 === 0)) {
      this.bus.renderMirrors(this.renderer, this.scene, this.quality);
      this.bus.syncState(s, BUS_STOPS, nowMs, 0.0001, this.weather);
    }

    this.renderer.info.reset();
    if (this.quality === "performance") this.renderer.render(this.scene, this.camera);
    else this.composer.render();
    this._drawCalls = this.renderer.info.render.calls;

    this._fpsFrames++; this._fpsTimer += dt;
    if (this._fpsTimer >= 0.45) { this._fps = Math.round(this._fpsFrames / this._fpsTimer); this._fpsFrames = 0; this._fpsTimer = 0; }
    this._updateHUD();
  }
}

window.addEventListener("DOMContentLoaded", () => { new BeijingTongzhouBusApp(); });
