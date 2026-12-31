// BEIJING TONGZHOU BUS SIMULATOR (北京通州实景公交模拟器 · 322/342/804/808/552路)
// Multi-Road North Grand Canal Map + 4 Named Bridges + K2 百合湾小区 + Tight 3.05m Lanes +
// 5 Distinct Bus GLBs + EN/中文 Toggle + Interactive Map + Bouncy Suspension + USB Wheel Support!
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { BUS_ROUTES, ROUTE_ORDER, BRIDGES, LANDMARKS, ROADS_META, ROAD_NET, I18N } from "./routes.js?v=bj3";
import { loadSkyHDRI, setMaxAnisotropy } from "./textures.js?v=bj3";
import { RoadWorld } from "./road.js?v=bj3";
import { RealisticCityBus } from "./bus_model.js?v=bj3";
import { BusPhysics } from "./physics.js?v=bj3";
import { BusAudioEngine } from "./audio.js?v=bj3";

const $ = (id) => document.getElementById(id);

const WEATHER_PRESETS = {
  beijing_dusk: {
    fog: 0x1a263a, fogDensity: 0.0026,
    sunColor: 0xffb068, sunInt: 2.55, sunPos: [-98, 28, -118],
    hemiSky: 0x5c7ca6, hemiGnd: 0x1d2330, hemiInt: 0.92,
    exposure: 1.06, bloomStr: 0.48, envInt: 1.05, hasPrecip: true,
  },
  beijing_night: {
    fog: 0x0b1629, fogDensity: 0.0030,
    sunColor: 0x8cc2ff, sunInt: 1.20, sunPos: [82, 42, -96],
    hemiSky: 0x2a4a78, hemiGnd: 0x111824, hemiInt: 0.72,
    exposure: 1.06, bloomStr: 0.58, envInt: 0.82, hasPrecip: false,
  },
  golden_hour: {
    fog: 0xc29e7e, fogDensity: 0.0016,
    sunColor: 0xffc878, sunInt: 3.45, sunPos: [125, 30, -115],
    hemiSky: 0x8db6e6, hemiGnd: 0x4c423a, hemiInt: 1.12,
    exposure: 0.98, bloomStr: 0.38, envInt: 1.12, hasPrecip: false,
  },
  overcast_rain: {
    fog: 0x8b99a8, fogDensity: 0.0024,
    sunColor: 0xdce6f2, sunInt: 1.90, sunPos: [-58, 72, 48],
    hemiSky: 0xb2c0cf, hemiGnd: 0x3b424d, hemiInt: 1.22,
    exposure: 0.96, bloomStr: 0.35, envInt: 1.00, hasPrecip: true,
  },
};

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
    this.lang = "en"; // Instantly togglable EN <-> 中文!
    this.routeId = "322";
    this.weather = "beijing_dusk";
    this.quality = "ultra";
    this.camMode = 0;
    this.motionBlurEnabled = true;
    this.envTex = null; this.bgTex = null;

    this.lookYaw = 0; this.lookPitch = -0.14;
    this.orbitYaw = 0.58; this.orbitPitch = 0.24; this.orbitDist = 15.2;
    this.dragging = false; this.lastMouseX = 0; this.lastMouseY = 0;
    this._prevHeading = 0;
    this._mapDrawTick = 0;
    this._fullMapStopHits = [];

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
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.10, 560);

    this.hemiLight = new THREE.HemisphereLight(0x5c7ca6, 0x1d2330, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb068, 2.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5; this.sunLight.shadow.camera.far = 280;
    const d = 62;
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
    this.bus = new RealisticCityBus(this.scene, BUS_ROUTES[this.routeId]);
    this.physics = new BusPhysics(this.audio, this.routeId, () => this.lang);

    this._initPostProcessing();
    this._applyQuality();
    this._applyWeather(this.weather, true);

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this._bindEvents();
    this._bindUI();
    this._renderFleetCards();
    this._applyLanguage();

    this._lastTs = performance.now();
    this._elapsed = 0; this._mirrorFrame = 0;
    this._fpsFrames = 0; this._fpsTimer = 0; this._fps = 60; this._drawCalls = 0;

    window.__BEIJING_BUS__ = this;
    this._animate(performance.now());
  }

  _t() {
    return I18N[this.lang] || I18N.en;
  }

  _initPostProcessing() {
    const w = window.innerWidth, h = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.48, 0.42, 0.90);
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
    if (btn) btn.textContent = `${this._t().gfxPrefix} ${this.quality.toUpperCase()}`;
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

  async selectRoute(routeId, teleportToSpawn = true) {
    const r = BUS_ROUTES[routeId];
    if (!r) return;
    this.routeId = routeId;
    this.physics.setRoute(routeId, teleportToSpawn);
    await this.bus.loadRouteBus(r);
    this._renderFleetCards();
    this._applyLanguage();
    const label = this.lang === "zh" ? r.nameZh : r.nameEn;
    this.physics.showHint(`${this._t().hints.switchedBus} ${label}`);
  }

  _applyLanguage() {
    const T = this._t();
    const r = BUS_ROUTES[this.routeId];
    $("btn-home").textContent = T.home;
    $("lbl-next-stop").textContent = T.nextStop;
    $("hud-line-num").textContent = this.lang === "zh" ? `京 ${r.id}路` : `BPT ${r.id}`;
    $("hud-line-num").style.background = r.badgeBg;
    $("hud-line-title").textContent = this.lang === "zh" ? r.nameZh : r.nameEn;
    $("btn-map").textContent = T.mapBtn;
    $("btn-fleet").textContent = T.fleetBtn;
    $("btn-lang").textContent = T.langBtn;
    $("btn-blur").textContent = this.motionBlurEnabled ? T.blurOn : T.blurOff;
    $("btn-quality").textContent = `${T.gfxPrefix} ${this.quality.toUpperCase()}`;
    $("btn-mute").textContent = this.audio.muted ? T.audioOff : T.audioOn;
    $("btn-help").textContent = T.keysBtn;
    $("btn-cam").textContent = `🎥 ${T.cams[this.camMode]}`;
    $("hud-unit").textContent = r.isElectric ? T.unitEv : T.unitCoach;

    const sel = $("select-weather");
    if (sel) {
      for (const opt of sel.options) {
        if (T.weather[opt.value]) opt.textContent = T.weather[opt.value];
      }
    }

    document.querySelectorAll("[data-sys]").forEach((btn) => {
      const k = btn.dataset.sys;
      if (T.sw[k]) btn.textContent = T.sw[k];
    });

    // Modals & Controls Panel
    $("map-title").textContent = T.mapTitle;
    $("map-sub").textContent = T.mapSub;
    $("lg-bridge").textContent = T.mapLegendBridge;
    $("lg-stop").textContent = T.mapLegendStop;
    $("lg-landmark").textContent = T.mapLegendLandmark;
    $("lg-you").textContent = T.mapYou;
    $("btn-close-map").textContent = T.close;
    $("btn-close-fleet").textContent = T.close;
    $("fleet-title").textContent = T.fleetTitle;
    $("fleet-choose-lbl").textContent = T.fleetChoose;
    $("wheel-sec-lbl").textContent = T.wheelSection;
    $("lbl-sens").textContent = T.sensLabel;
    $("lbl-dz").textContent = T.deadzoneLabel;
    $("lbl-bounce").textContent = T.bounceLabel;
    $("cp-title").textContent = T.keysTitle;
    $("minimap-tag").textContent = this.lang === "zh" ? "🗺 通州实景导航 [M]" : "🗺 TONGZHOU GPS [M]";

    const grid = $("cp-grid");
    if (grid) {
      grid.innerHTML = T.keys.map(([k, desc]) => `<span><kbd>${k}</kbd></span><span>${desc}</span>`).join("");
    }
    this._renderFleetCards();
  }

  _renderFleetCards() {
    const grid = $("fleet-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const id of ROUTE_ORDER) {
      const r = BUS_ROUTES[id];
      const card = document.createElement("button");
      card.type = "button";
      card.className = `fleet-item${id === this.routeId ? " active" : ""}`;
      card.innerHTML = `
        <div class="fi-top">
          <span class="fi-badge" style="background:${r.badgeBg}">${this.lang === "zh" ? `${r.id}路` : `Route ${r.id}`}</span>
          <span class="fi-plate">${r.plate}</span>
        </div>
        <div class="fi-name">${this.lang === "zh" ? r.nameZh : r.nameEn}</div>
        <div class="fi-spec">${this.lang === "zh" ? r.specZh : r.specEn}</div>
      `;
      card.addEventListener("click", () => {
        this.audio.init();
        this.selectRoute(id, true);
        $("fleet-modal").classList.add("hidden");
      });
      grid.appendChild(card);
    }
  }

  _toggleMapModal(forceState = null) {
    const el = $("map-modal");
    const willOpen = forceState !== null ? forceState : el.classList.contains("hidden");
    el.classList.toggle("hidden", !willOpen);
    if (willOpen) {
      $("fleet-modal").classList.add("hidden");
      this._drawTongzhouMap($("fullmap-canvas"), true);
    }
  }

  // =========================================================================
  // INTERACTIVE BEIJING TONGZHOU TRANSIT MAP RENDERER (Full Modal + Live Minimap!)
  // =========================================================================
  _drawTongzhouMap(canvas, isFull = false) {
    if (!canvas) return;
    const g = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const pad = isFull ? 44 : 12;
    const toX = (wx) => pad + ((wx + 560) / 1120) * (W - pad * 2);
    const toY = (wz) => pad + ((wz + 520) / 1040) * (H - pad * 2);

    // Background urban blocks
    g.fillStyle = "#081221"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#0d1b30";
    for (let gx = -480; gx <= 480; gx += 80) {
      for (let gz = -440; gz <= 440; gz += 80) {
        if (Math.abs(gx) < 75) continue;
        g.fillRect(toX(gx - 28), toY(gz - 28), (56 / 1120) * (W - pad * 2), (56 / 1040) * (H - pad * 2));
      }
    }

    // North Grand Canal (北运河) running North-South along x = 0 + green parks!
    const parkL = toX(-84), parkR = toX(84);
    g.fillStyle = "#112b22"; g.fillRect(parkL, 0, parkR - parkL, H);
    const canalL = toX(-54), canalR = toX(54);
    const wGrad = g.createLinearGradient(canalL, 0, canalR, 0);
    wGrad.addColorStop(0, "#1d4ed8"); wGrad.addColorStop(0.5, "#0284c7"); wGrad.addColorStop(1, "#1d4ed8");
    g.fillStyle = wGrad; g.fillRect(canalL, 0, canalR - canalL, H);

    if (isFull) {
      g.save();
      g.translate((canalL + canalR) * 0.5, toY(180));
      g.rotate(-Math.PI / 2);
      g.fillStyle = "rgba(224,242,254,0.65)";
      g.font = "800 15px 'Noto Sans SC', sans-serif";
      g.textAlign = "center";
      g.fillText(this.lang === "zh" ? "北 运 河 · NORTH GRAND CANAL" : "NORTH GRAND CANAL · 北运河", 0, 5);
      g.restore();
    }

    // Draw all 3 East-West & 2 North-South Roads
    g.strokeStyle = "#334155";
    g.lineWidth = isFull ? 11 : 4.5;
    g.lineCap = "round";
    for (const rz of ROAD_NET.EW_ZS) {
      g.beginPath(); g.moveTo(toX(ROAD_NET.EW_MIN_X), toY(rz)); g.lineTo(toX(ROAD_NET.EW_MAX_X), toY(rz)); g.stroke();
    }
    for (const rx of ROAD_NET.NS_XS) {
      g.beginPath(); g.moveTo(toX(rx), toY(ROAD_NET.NS_MIN_Z)); g.lineTo(toX(rx), toY(ROAD_NET.NS_MAX_Z)); g.stroke();
    }

    // Highlight active route polyline!
    const route = BUS_ROUTES[this.routeId];
    if (route && route.stops.length > 1) {
      g.strokeStyle = route.mapColor || "#38bdf8";
      g.lineWidth = isFull ? 4.5 : 2.5;
      g.setLineDash(isFull ? [10, 6] : [4, 3]);
      g.beginPath();
      route.stops.forEach((st, idx) => {
        const sx = toX(st.x), sy = toY(st.z);
        if (idx === 0) g.moveTo(sx, sy); else g.lineTo(sx, sy);
      });
      g.stroke();
      g.setLineDash([]);
    }

    // Draw Named Canal Bridges (with clear badges!)
    for (const br of BRIDGES) {
      const bx = toX(0), by = toY(br.z);
      g.fillStyle = br.pedestrianOnly ? "#a855f7" : "#0ea5e9";
      g.fillRect(toX(-64), by - (isFull ? 7 : 3), toX(64) - toX(-64), isFull ? 14 : 6);
      if (isFull) {
        const txt = this.lang === "zh" ? `${br.zh} (${br.en})` : `${br.en} · ${br.zh}`;
        g.font = "800 12px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
        const tw = g.measureText(txt).width + 14;
        g.fillStyle = "rgba(2, 62, 118, 0.94)";
        g.strokeStyle = "#38bdf8"; g.lineWidth = 1.5;
        g.beginPath(); g.roundRect(bx - tw * 0.5, by - 28, tw, 20, 5); g.fill(); g.stroke();
        g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(txt, bx, by - 18);
      }
    }

    // Draw Road Name labels on Full Map
    if (isFull) {
      g.font = "700 11px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
      g.fillStyle = "#94a3b8"; g.textAlign = "left";
      for (const rm of ROADS_META) {
        const lbl = this.lang === "zh" ? rm.zh : rm.en;
        if (rm.type === "ew") {
          g.fillText(lbl, toX(-505), toY(rm.pos) - 12);
        } else {
          g.save();
          g.translate(toX(rm.pos) - 12, toY(180));
          g.rotate(-Math.PI / 2);
          g.fillText(lbl, 0, 0);
          g.restore();
        }
      }
    }

    // Draw Communities & Landmarks (K2 百合湾小区, 武夷花园, 燃灯塔, 运河商务区, etc.)
    for (const lm of LANDMARKS) {
      const lx = toX(lm.x), ly = toY(lm.z);
      g.fillStyle = lm.color;
      g.beginPath(); g.arc(lx, ly, isFull ? 6.5 : 3.2, 0, Math.PI * 2); g.fill();
      if (isFull) {
        const txt = this.lang === "zh" ? lm.zh : `${lm.en} (${lm.zh})`;
        g.font = "800 11.5px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
        g.fillStyle = "#f8fafc"; g.textAlign = "center"; g.textBaseline = "bottom";
        g.fillText(txt, lx, ly - 9);
      }
    }

    // Draw Active Route Clickable Bus Stops!
    if (isFull) this._fullMapStopHits = [];
    if (route) {
      route.stops.forEach((st, idx) => {
        const sx = toX(st.x), sy = toY(st.z);
        g.fillStyle = "#f59e0b";
        g.strokeStyle = "#0f172a"; g.lineWidth = isFull ? 2.5 : 1.2;
        g.beginPath(); g.arc(sx, sy, isFull ? 8.5 : 3.5, 0, Math.PI * 2); g.fill(); g.stroke();
        if (isFull) {
          this._fullMapStopHits.push({ st, sx, sy });
          g.fillStyle = "#0f172a"; g.font = "900 10px 'JetBrains Mono', monospace";
          g.textAlign = "center"; g.textBaseline = "middle";
          g.fillText(String(idx + 1), sx, sy);

          g.fillStyle = "#fde68a"; g.font = "700 11px 'Noto Sans SC', sans-serif";
          g.textBaseline = "top";
          g.fillText(this.lang === "zh" ? st.zh : st.en, sx, sy + 11);
        }
      });
    }

    // Live AI traffic dots
    g.fillStyle = "rgba(148,163,184,0.55)";
    for (const c of this.road.aiCars) {
      g.beginPath(); g.arc(toX(c.x), toY(c.z), isFull ? 2.8 : 1.6, 0, Math.PI * 2); g.fill();
    }

    // Live Player Bus Position & Heading Arrow!
    const s = this.physics.state;
    const bx = toX(s.x), by = toY(s.z);
    g.save();
    g.translate(bx, by);
    g.rotate(-s.heading);
    g.fillStyle = "#38bdf8";
    g.strokeStyle = "#ffffff"; g.lineWidth = isFull ? 2.2 : 1.2;
    const sz = isFull ? 13 : 6.5;
    g.beginPath(); g.moveTo(0, -sz); g.lineTo(sz * 0.72, sz * 0.75); g.lineTo(0, sz * 0.35); g.lineTo(-sz * 0.72, sz * 0.75); g.closePath();
    g.fill(); g.stroke();
    g.restore();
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
      if (e.code === "Escape") {
        $("map-modal").classList.add("hidden");
        $("fleet-modal").classList.add("hidden");
        $("controls-panel").classList.add("hidden");
        return;
      }
      if (e.repeat && !["KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code) && !["w", "s", "a", "d"].includes(k)) return;
      if (e.code === "KeyW" || e.code === "ArrowUp" || k === "w") { this.input.forward = true; return; }
      if (e.code === "KeyS" || e.code === "ArrowDown" || k === "s") { this.input.backward = true; return; }
      if (e.code === "KeyA" || e.code === "ArrowLeft" || k === "a") { this.input.left = true; return; }
      if (e.code === "KeyD" || e.code === "ArrowRight" || k === "d") { this.input.right = true; return; }
      switch (e.code) {
        case "Space": this.input.handbrake = true; e.preventDefault(); break;
        case "KeyQ": this.input.lookLeft = true; break;
        case "KeyE": this.input.lookRight = true; break;
        case "KeyM": this._toggleMapModal(); break;
        case "KeyC": case "KeyV":
          this._cycleCamera(); break;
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
        case "KeyN":
          this.audio.muted = !this.audio.muted;
          $("btn-mute").textContent = this.audio.muted ? this._t().audioOff : this._t().audioOn;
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
      if (this.camMode !== 0) this.orbitDist = Math.max(7.5, Math.min(28.0, this.orbitDist + e.deltaY * 0.01));
    }, { passive: true });
  }

  _cycleCamera() {
    this.camMode = (this.camMode + 1) % 4;
    this.lookYaw = 0; this.lookPitch = -0.14;
    const cname = this._t().cams[this.camMode];
    $("btn-cam").textContent = `🎥 ${cname}`;
    this.physics.showHint(`${this._t().hints.camPrefix} ${cname}`);
  }

  _bindUI() {
    $("btn-cam").addEventListener("click", (e) => { this._cycleCamera(); e.currentTarget.blur(); });
    $("btn-lang").addEventListener("click", (e) => {
      this.lang = this.lang === "en" ? "zh" : "en";
      this._applyLanguage();
      if (!$("map-modal").classList.contains("hidden")) this._drawTongzhouMap($("fullmap-canvas"), true);
      e.currentTarget.blur();
    });
    $("btn-map").addEventListener("click", (e) => { this._toggleMapModal(); e.currentTarget.blur(); });
    $("minimap-wrap").addEventListener("click", () => this._toggleMapModal(true));
    $("btn-close-map").addEventListener("click", () => this._toggleMapModal(false));
    $("map-modal").addEventListener("click", (e) => { if (e.target.id === "map-modal") this._toggleMapModal(false); });

    // Click any stop on the Interactive Full Map to teleport your bus right to that stop!
    $("fullmap-canvas").addEventListener("click", (e) => {
      const c = e.currentTarget, rect = c.getBoundingClientRect();
      const cx = (e.clientX - rect.left) * (c.width / rect.width);
      const cy = (e.clientY - rect.top) * (c.height / rect.height);
      let best = null, bestD = 24;
      for (const h of this._fullMapStopHits) {
        const d = Math.hypot(cx - h.sx, cy - h.sy);
        if (d < bestD) { bestD = d; best = h.st; }
      }
      if (best) {
        this.physics.teleportTo(best.x, best.z, best.heading);
        this.physics.showHint(`${this._t().hints.jumpedStop} ${this.lang === "zh" ? best.zh : best.en}`);
        this._toggleMapModal(false);
      }
    });

    const openFleet = (e) => {
      $("fleet-modal").classList.toggle("hidden");
      $("map-modal").classList.add("hidden");
      if (e && e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
    };
    $("btn-fleet").addEventListener("click", openFleet);
    $("route-badge-click").addEventListener("click", openFleet);
    $("btn-close-fleet").addEventListener("click", () => $("fleet-modal").classList.add("hidden"));
    $("fleet-modal").addEventListener("click", (e) => { if (e.target.id === "fleet-modal") $("fleet-modal").classList.add("hidden"); });

    // Steering Sensitivity, Deadzone & Suspension Bounce Sliders!
    $("slider-sens").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      this.physics.settings.steerSensitivity = v;
      $("val-sens").textContent = `${v.toFixed(2)}x`;
    });
    $("slider-dz").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      this.physics.settings.steerDeadzone = v;
      $("val-dz").textContent = `${Math.round(v * 100)}%`;
    });
    $("slider-bounce").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      this.physics.settings.bounceIntensity = v;
      $("val-bounce").textContent = `${Math.round(v * 100)}%`;
    });

    const onW = (e) => { this._applyWeather(e.target.value); e.target.blur(); };
    $("select-weather").addEventListener("change", onW); $("select-weather").addEventListener("input", onW);
    $("btn-quality").addEventListener("click", (e) => { const ord = ["ultra", "high", "performance"]; this.quality = ord[(ord.indexOf(this.quality) + 1) % ord.length]; this._applyQuality(); e.currentTarget.blur(); });
    $("btn-blur").addEventListener("click", (e) => {
      this.motionBlurEnabled = !this.motionBlurEnabled;
      $("btn-blur").textContent = this.motionBlurEnabled ? this._t().blurOn : this._t().blurOff;
      e.currentTarget.blur();
    });
    $("btn-mute").addEventListener("click", (e) => {
      this.audio.init(); this.audio.muted = !this.audio.muted;
      $("btn-mute").textContent = this.audio.muted ? this._t().audioOff : this._t().audioOn;
      e.currentTarget.blur();
    });
    $("btn-help").addEventListener("click", (e) => { $("controls-panel").classList.toggle("hidden"); e.currentTarget.blur(); });
    document.querySelectorAll("[data-sys]").forEach((btn) => btn.addEventListener("click", (e) => { this.audio.init(); this.physics.toggleSystem(btn.dataset.sys); e.currentTarget.blur(); }));
  }

  _updateCamera(dt) {
    const s = this.physics.state;
    const r = BUS_ROUTES[this.routeId];
    const body = this.bus.bodyGroup;
    this.bus.root.updateWorldMatrix(true, true);

    const speedKmh = Math.abs(s.speed) * 3.6;
    const speedFrac = Math.max(0, Math.min(1, (speedKmh - 12) / 62));
    const fovBoost = this.motionBlurEnabled ? speedFrac * 8.5 : 0.0;

    if (this.camMode === 0) {
      if (this.input.lookLeft)       this.lookYaw += ( 1.05 - this.lookYaw) * Math.min(1, dt * 7);
      else if (this.input.lookRight) this.lookYaw += (-1.05 - this.lookYaw) * Math.min(1, dt * 7);
      else if (!this.dragging && Math.abs(s.speed) > 1.0) {
        this.lookYaw += (0 - this.lookYaw) * Math.min(1, dt * 2.5);
        this.lookPitch += (-0.14 - this.lookPitch) * Math.min(1, dt * 2.5);
      }
      // Satisfying First-Person Cockpit Camera with REAL suspension bounce & subtle cabin shake!
      const eyeY = (r && r.eyeY) || 1.92;
      const localEye = new THREE.Vector3(
        -0.68 + s.roll * 0.48 + s.shakeX,
        eyeY + s.shakeY + s.bounceY * 0.45,
        -4.38 - s.pitch * 0.35
      );
      const worldEye = localEye.applyMatrix4(body.matrixWorld);
      this.camera.position.copy(worldEye);

      // Subtle look-into-turn anticipation for super satisfying first-person steering!
      const steerLook = s.steerAngle * Math.min(0.18, Math.abs(s.speed) * 0.012);
      const totalYaw = s.heading + this.lookYaw + steerLook;
      const totalPitch = this.lookPitch + (s.roadPitch || 0) + s.pitch * 0.65;
      const cosP = Math.cos(totalPitch);
      const dir = new THREE.Vector3(-Math.sin(totalYaw) * cosP, Math.sin(totalPitch), -Math.cos(totalYaw) * cosP);
      this.camera.lookAt(worldEye.clone().add(dir.multiplyScalar(20)));
      this.camera.fov = 72 + fovBoost;
      this.camera.updateProjectionMatrix();
    } else if (this.camMode === 1) {
      const yaw = s.heading + (this.dragging ? this.orbitYaw : 0), dist = r.isSixWheel ? 15.6 : 14.2;
      const camPos = new THREE.Vector3(
        s.x + Math.sin(yaw) * dist + s.shakeX * 2,
        s.y + (r.isDoubleDecker ? 5.2 : 4.3) + Math.sin(this.orbitPitch) * 2.5 + s.shakeY * 2,
        s.z + Math.cos(yaw) * dist
      );
      this.camera.position.lerp(camPos, Math.min(1, dt * 8));
      this.camera.lookAt(s.x - Math.sin(s.heading) * 3.0, s.y + (r.isDoubleDecker ? 2.4 : 1.8), s.z - Math.cos(s.heading) * 3.0);
      this.camera.fov = 56 + fovBoost;
      this.camera.updateProjectionMatrix();
    } else if (this.camMode === 2) {
      const worldPos = new THREE.Vector3(4.5, 1.55, -8.2).applyMatrix4(this.bus.root.matrixWorld);
      this.camera.position.lerp(worldPos, Math.min(1, dt * 7));
      const lookTgt = new THREE.Vector3(0.4, r.isDoubleDecker ? 2.0 : 1.4, -0.8).applyMatrix4(this.bus.root.matrixWorld);
      this.camera.lookAt(lookTgt);
      this.camera.fov = 50 + fovBoost * 0.6;
      this.camera.updateProjectionMatrix();
    } else {
      if (!this.dragging) this.orbitYaw += dt * 0.16;
      const rad = this.orbitDist;
      this.camera.position.set(s.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * rad, s.y + Math.max(0.8, 1.5 + Math.sin(this.orbitPitch) * rad), s.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * rad);
      this.camera.lookAt(s.x, s.y + (r.isDoubleDecker ? 2.2 : 1.65), s.z);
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
    const T = this._t();
    $("hud-speed").textContent = Math.round(Math.abs(s.speed) * 3.6);
    $("hud-gear").textContent = s.gear;
    $("hud-rpm-fill").style.width = `${Math.min(100, (Math.abs(s.speed) / (this.physics.MAX_SPEED || 21)) * 100)}%`;
    $("hud-stop-name").textContent = s.nextStopName;
    $("hud-stop-dist").textContent = `${Math.round(s.nextStopDist)} m`;
    $("hud-fps").textContent = `${this._fps} FPS · ${this._drawCalls} DC`;

    const brChip = $("hud-bridge-chip");
    if (s.activeBridgeName) {
      brChip.textContent = `🌉 ${s.activeBridgeName}`;
      brChip.classList.remove("hidden");
    } else {
      brChip.classList.add("hidden");
    }

    const hintEl = $("hud-hint");
    if (s.statusHint) { hintEl.textContent = s.statusHint; hintEl.classList.remove("hidden"); }
    else hintEl.classList.add("hidden");

    const activeMap = { doorF: s.doorF, doorR: s.doorR, kneel: s.kneeling, park: s.parkBrake, lights: s.lights, cabin: s.cabinLights, wipers: s.wipers, blinkL: s.blinkL, blinkR: s.blinkR, hazards: s.hazards };
    document.querySelectorAll("[data-sys]").forEach((btn) => btn.classList.toggle("active", !!activeMap[btn.dataset.sys]));

    // Live Steering Wheel indicator in Fleet modal if open
    if (!$("fleet-modal").classList.contains("hidden")) {
      const gp = this.physics.gamepadInfo;
      const ws = $("wheel-status");
      if (gp.connected) {
        ws.textContent = `🟢 ${T.wheelConnected} ${gp.id}`;
        ws.classList.add("connected");
      } else {
        ws.textContent = `🎮 ${T.wheelNone}`;
        ws.classList.remove("connected");
      }
      const steerNorm = Math.max(-1, Math.min(1, -s.steerAngle / 0.64));
      $("wheel-meter-dot").style.left = `${50 + steerNorm * 46}%`;
    }
  }

  _animate(nowMs) {
    requestAnimationFrame((t) => this._animate(t));
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this._lastTs) / 1000));
    this._lastTs = nowMs;
    this._elapsed += dt;

    this._lerpWeather(dt);
    this.physics.step(dt, this.input, nowMs, this.weather, this.road.aiCars, (act) => {
      if (act === "camera") this._cycleCamera();
    });
    const s = this.physics.state;
    const stops = BUS_ROUTES[this.routeId].stops;
    this.bus.syncState(s, stops, nowMs, dt, this.weather);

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
      this.bus.syncState(s, stops, nowMs, 0.0001, this.weather);
    }

    this._mapDrawTick++;
    if (this._mapDrawTick % 5 === 0) {
      this._drawTongzhouMap($("minimap-canvas"), false);
      if (!$("map-modal").classList.contains("hidden")) {
        this._drawTongzhouMap($("fullmap-canvas"), true);
      }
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
