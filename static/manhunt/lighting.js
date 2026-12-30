// =========================================================================
// NIGHTFALL — TRUE HDR LIGHTING, MULTI-STOP IBL & DUSK-TO-MIDNIGHT ATMOSPHERE
//   - HalfFloat HDR PMREM Environment (Golden Dusk HDR + Neon Midnight HDR!)
//   - Blooming HDR Sun Corona + Starfield + Physical Directional Sun/Moon
//   - Smooth Adaptive HDR Exposure (bright outdoor dusk <-> warm indoor floors!)
//   - Zero per-frame allocations & full Classic Fast Mode toggle!
// =========================================================================
import * as THREE from "three";

// Build a True High-Dynamic-Range (HDR) Procedural City Environment Map using PMREM!
// Intensity values > 1.0 (up to 7.5) give real HDR specular highlights on clear coat, glass & chrome!
function buildCityHDREnvMap(renderer, mode = "dusk") {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const isNight = mode === "midnight";
  envScene.background = new THREE.Color(isNight ? 0x050814 : 0x10142a);

  const addPanel = (color, intensity, w, h, x, y, z, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity),
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    envScene.add(m);
  };

  if (!isNight) {
    // HDR DUSK: Intense golden-orange sunset horizon + deep twilight cobalt zenith + urban neon bounce!
    addPanel(0x2d4882, 2.1,  32, 32,   0, 16,   0, Math.PI / 2, 0);       // Cool zenith sky
    addPanel(0xff8438, 6.8,  22,  6, -15,  4, -12, 0, Math.PI * 0.32);   // Blazing HDR sunset horizon!
    addPanel(0xffbe64, 4.4,  14,  4, -10,  7, -14, 0, Math.PI * 0.18);   // Upper golden cloud glow
    addPanel(0x38bdf8, 3.2,  14,  5,  15,  5,   8, 0, -Math.PI * 0.42);  // Urban cyan neon skyline bounce
    addPanel(0xf43f8e, 2.4,  10,  4,  12,  4, -12, 0, -Math.PI * 0.25);  // Magenta downtown neon bounce
    addPanel(0xffb44c, 2.6,  12,  4,   4,  3,  15, 0, Math.PI);          // Warm streetlamp bounce
    addPanel(0x1a2030, 0.75, 34, 34,   0,-12,   0, -Math.PI / 2, 0);     // Wet asphalt ground bounce
  } else {
    // HDR MIDNIGHT: Moonlit navy sky + vivid cyberpunk cyan/magenta/amber urban neon reflections!
    addPanel(0x142446, 1.4,  32, 32,   0, 16,   0, Math.PI / 2, 0);
    addPanel(0x6e98dc, 3.4,  14,  5,  10, 11,  12, 0, -Math.PI * 0.35);  // HDR moonlight dome
    addPanel(0x22d3ee, 4.2,  16,  5, -14,  4,  -8, 0, Math.PI * 0.35);   // Vivid cyan neon skyline
    addPanel(0xf43f8e, 3.6,  14,  4,  14,  4, -10, 0, -Math.PI * 0.38);  // Vivid magenta neon
    addPanel(0xffa828, 3.8,  14,  4,   0,  3,  15, 0, Math.PI);          // Amber streetlamp horizon
    addPanel(0x0b0f1a, 0.45, 34, 34,   0,-12,   0, -Math.PI / 2, 0);
  }

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return rt.texture;
}

function makeSkyGradientTex() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0.0, "#080e22");
  gr.addColorStop(0.32, "#1c2448");
  gr.addColorStop(0.58, "#5c3358");
  gr.addColorStop(0.78, "#cc623a");
  gr.addColorStop(0.91, "#ff9e4a");
  gr.addColorStop(1.0, "#241926");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class AtmosphereAndFlashlight {
  constructor(scene, camera, renderer = null) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;

    this.realisticMode = true;
    this._currentEnvMode = "dusk";
    this._curExposure = 1.02;

    if (renderer) {
      try {
        this.envDusk = buildCityHDREnvMap(renderer, "dusk");
        this.envNight = buildCityHDREnvMap(renderer, "midnight");
        this.envTex = this.envDusk;
        this.scene.environment = this.envDusk;
        this.scene.environmentIntensity = 1.08;
      } catch (e) {
        console.warn("Nightfall HDR PMREM env fallback:", e);
      }
    }

    this.skyColor = new THREE.Color(0x282138);
    this.scene.background = this.skyColor;
    this.scene.fog = new THREE.FogExp2(0x282138, 0.0040);

    const domeGeo = new THREE.SphereGeometry(238, 24, 16);
    this.skyDomeMat = new THREE.MeshBasicMaterial({
      map: makeSkyGradientTex(),
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.95,
    });
    this.skyDome = new THREE.Mesh(domeGeo, this.skyDomeMat);
    this.scene.add(this.skyDome);

    const starPositions = [];
    for (let i = 0; i < 360; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(0.14 + Math.random() * 0.86);
      const r = 228;
      starPositions.push(
        r * Math.sin(ph) * Math.cos(th),
        r * Math.cos(ph),
        r * Math.sin(ph) * Math.sin(th)
      );
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xe2ecff,
      size: 1.9,
      transparent: true,
      opacity: 0.0,
      fog: false,
      depthWrite: false,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.scene.add(this.stars);

    // Rich HDR Sky/Ground Hemisphere Fill
    this.hemi = new THREE.HemisphereLight(0xe69f78, 0x161d2e, 0.84);
    this.scene.add(this.hemi);

    // Crisp Tight-Frustum HDR Physical Sun/Moon Key Light + Soft Shadows
    this.sun = new THREE.DirectionalLight(0xffad72, 2.15);
    this.sun.position.set(-120, 72, -95);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 1024;
    this.sun.shadow.mapSize.height = 1024;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 230;
    const d = 56;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.028;
    this.sunTarget = new THREE.Object3D();
    this.scene.add(this.sun, this.sunTarget);
    this.sun.target = this.sunTarget;

    // HDR Sunset Corona Disc (exceeds bloom threshold -> warm golden horizon bloom!)
    const sunOrbGeo = new THREE.SphereGeometry(14.5, 20, 16);
    this.sunOrbMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff9c4c).multiplyScalar(2.6),
      fog: false,
      toneMapped: false,
    });
    this.sunOrb = new THREE.Mesh(sunOrbGeo, this.sunOrbMat);
    this.sunOrb.position.set(-150, 50, -120);
    this.scene.add(this.sunOrb);

    // Cool HDR Midnight Moon Disc (rises as nightProgress approaches 1!)
    const moonOrbGeo = new THREE.SphereGeometry(9.5, 18, 14);
    this.moonOrbMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xbad6ff).multiplyScalar(2.1),
      fog: false,
      toneMapped: false,
    });
    this.moonOrb = new THREE.Mesh(moonOrbGeo, this.moonOrbMat);
    this.moonOrb.position.set(140, 110, 120);
    this.moonOrb.visible = false;
    this.scene.add(this.moonOrb);

    // High-Power HDR Handheld Flashlight SpotLight
    this.flashlight = new THREE.SpotLight(0xfff6e0, 0.0, 92, Math.PI * 0.29, 0.54, 1.15);
    this.flashlight.castShadow = false;
    this.flashlightTarget = new THREE.Object3D();
    this.scene.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Reusable scratch vectors (ZERO per-frame GC!)
    this._curDir = new THREE.Vector3(0, 0, -1);
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._handPos = new THREE.Vector3();
    this._flickerT = 0;

    this._duskSky = new THREE.Color(0x463052);
    this._twilightSky = new THREE.Color(0x161f38);
    this._midnightSky = new THREE.Color(0x050814);
    this._duskSun = new THREE.Color(0xffac72);
    this._moonCol = new THREE.Color(0x7aa0de);
  }

  setRealisticMode(enabled) {
    this.realisticMode = !!enabled;
    this.scene.environment = this.realisticMode
      ? (this._currentEnvMode === "midnight" ? (this.envNight || this.envTex) : (this.envDusk || this.envTex))
      : null;
    this.skyDome.visible = this.realisticMode;
    this.stars.visible = this.realisticMode;
    if (!this.realisticMode) {
      this.sunOrb.visible = false;
      this.moonOrb.visible = false;
      this.sun.castShadow = false;
      if (this.renderer) this.renderer.toneMappingExposure = 0.96;
    }
  }

  setShadowResolution(sz) {
    if (this.sun.shadow.mapSize.width !== sz) {
      this.sun.shadow.mapSize.set(sz, sz);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
  }

  update(dt, nightProgress, flashOn, batteryPct, isReloading, focusX = 0, focusZ = 0, isIndoors = false) {
    const p = Math.max(0, Math.min(1, nightProgress));
    if (p < 0.5) {
      this.skyColor.copy(this._duskSky).lerp(this._twilightSky, p * 2);
    } else {
      this.skyColor.copy(this._twilightSky).lerp(this._midnightSky, (p - 0.5) * 2);
    }
    this.scene.background.copy(this.skyColor);
    this.scene.fog.color.copy(this.skyColor);
    this.scene.fog.density = 0.0024 + p * 0.0046;

    if (this.realisticMode) {
      // Seamlessly switch HDR IBL probe from Golden Dusk -> Neon Midnight past twilight!
      const wantMode = p > 0.58 ? "midnight" : "dusk";
      if (wantMode !== this._currentEnvMode) {
        this._currentEnvMode = wantMode;
        this.scene.environment = wantMode === "midnight" ? (this.envNight || this.envDusk) : this.envDusk;
      }
      this.skyDome.position.set(focusX, 0, focusZ);
      this.skyDomeMat.opacity = Math.max(0.08, 0.95 * (1 - p * 0.92));
      this.stars.position.set(focusX, 0, focusZ);
      this.starMat.opacity = Math.max(0, (p - 0.22) * 1.2);
      if (this.scene.environment) {
        this.scene.environmentIntensity = (wantMode === "midnight" ? 0.88 : 1.12) - p * 0.18;
      }
      this.hemi.intensity = 0.92 - p * 0.58;

      // Smooth Eye-Adaptation HDR Exposure (slightly brighter indoors & at midnight so multi-floor rooms stay crisp!)
      const targetExp = isIndoors ? (1.10 + p * 0.14) : (0.98 + p * 0.12);
      this._curExposure += (targetExp - this._curExposure) * Math.min(1, dt * 2.8);
      if (this.renderer) {
        this.renderer.toneMappingExposure = this._curExposure;
      }
    } else {
      this.hemi.intensity = 1.05 - p * 0.64;
    }
    this.hemi.color.copy(this._duskSun).lerp(this._moonCol, p);

    this.sun.intensity = 2.15 - p * 1.48;
    this.sun.color.copy(this._duskSun).lerp(this._moonCol, p);
    const snapX = Math.round(focusX / 2) * 2;
    const snapZ = Math.round(focusZ / 2) * 2;
    this.sunTarget.position.set(snapX, 0, snapZ);
    this.sun.position.set(
      snapX - 95 + p * 65,
      Math.max(28, 88 - p * 50),
      snapZ - 75 + p * 105
    );
    this.sunOrb.position.set(snapX - 155, 52 - p * 92, snapZ - 122);
    this.sunOrb.visible = this.realisticMode && p < 0.62;
    this.moonOrb.position.set(snapX + 135, 36 + p * 82, snapZ + 115);
    this.moonOrb.visible = this.realisticMode && p > 0.35;

    // Zero-allocation flashlight transform update!
    this._fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this._right.set(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    this._up.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    this._curDir.lerp(this._fwd, Math.min(1, dt * 16.0)).normalize();

    this._handPos.copy(this.camera.position)
      .addScaledVector(this._right, 0.28)
      .addScaledVector(this._up, -0.22)
      .addScaledVector(this._fwd, 0.2);

    this.flashlight.position.copy(this._handPos);
    this.flashlightTarget.position.copy(this._handPos).addScaledVector(this._curDir, 24);

    if (flashOn && batteryPct > 0.2 && !isReloading) {
      let mult = 1.0;
      if (batteryPct < 18) {
        this._flickerT += dt * 28;
        const n = Math.sin(this._flickerT) * Math.sin(this._flickerT * 2.7);
        mult = n > 0.35 ? 0.22 : (0.55 + (batteryPct / 18) * 0.45);
      }
      this.flashlight.intensity = 62.0 * mult;
    } else {
      this.flashlight.intensity = 0;
    }
  }
}
