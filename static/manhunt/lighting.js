// =========================================================================
// NIGHTFALL — ULTRA-OPTIMIZED DUSK-TO-MIDNIGHT PBR ATMOSPHERE & HDR GI
// Zero per-frame allocations, crisp tight-frustum soft shadows, HDR dusk
// reflections & full-punch handheld flashlight using minimal PBR lights!
// =========================================================================
import * as THREE from "three";

function buildCityDuskEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b1020);

  const addPanel = (color, intensity, w, h, x, y, z, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      })
    );
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    envScene.add(m);
  };

  addPanel(0x283a62, 1.35, 22, 22, 0, 14, 0, Math.PI / 2, 0);
  addPanel(0xff8e47, 2.8, 18, 5, -14, 4.5, -10, 0, Math.PI * 0.35);
  addPanel(0x38bdf8, 1.4, 12, 4, 14, 5, 6, 0, -Math.PI * 0.45);
  addPanel(0xffbd59, 1.6, 10, 3.5, 4, 3.5, -14, 0, 0);
  addPanel(0x181c26, 0.55, 26, 26, 0, -10, 0, -Math.PI / 2, 0);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function makeSkyGradientTex() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0.0, "#0b1124");
  gr.addColorStop(0.35, "#1e2342");
  gr.addColorStop(0.62, "#543252");
  gr.addColorStop(0.80, "#b85a3a");
  gr.addColorStop(0.92, "#e88f4c");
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
    if (renderer) {
      try {
        this.envTex = buildCityDuskEnvMap(renderer);
        this.scene.environment = this.envTex;
        this.scene.environmentIntensity = 0.78;
      } catch (e) {
        console.warn("Nightfall PMREM env fallback:", e);
      }
    }

    this.skyColor = new THREE.Color(0x282138);
    this.scene.background = this.skyColor;
    this.scene.fog = new THREE.FogExp2(0x282138, 0.0046);

    const domeGeo = new THREE.SphereGeometry(235, 16, 12);
    this.skyDomeMat = new THREE.MeshBasicMaterial({
      map: makeSkyGradientTex(),
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.92,
    });
    this.skyDome = new THREE.Mesh(domeGeo, this.skyDomeMat);
    this.scene.add(this.skyDome);

    const starPositions = [];
    for (let i = 0; i < 280; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(0.15 + Math.random() * 0.85);
      const r = 225;
      starPositions.push(
        r * Math.sin(ph) * Math.cos(th),
        r * Math.cos(ph),
        r * Math.sin(ph) * Math.sin(th)
      );
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 1.8,
      transparent: true,
      opacity: 0.0,
      fog: false,
      depthWrite: false,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.scene.add(this.stars);

    this.hemi = new THREE.HemisphereLight(0xd9926c, 0x161a26, 0.72);
    this.scene.add(this.hemi);

    // Tight 54m shadow frustum at 1024x1024 -> SAME crispness per meter, 2.25x faster shadow pass!
    this.sun = new THREE.DirectionalLight(0xffa46e, 1.55);
    this.sun.position.set(-120, 72, -95);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 1024;
    this.sun.shadow.mapSize.height = 1024;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 220;
    const d = 54;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0007;
    this.sun.shadow.normalBias = 0.03;
    this.sunTarget = new THREE.Object3D();
    this.scene.add(this.sun, this.sunTarget);
    this.sun.target = this.sunTarget;

    const sunOrbGeo = new THREE.SphereGeometry(13.5, 12, 10);
    this.sunOrbMat = new THREE.MeshBasicMaterial({ color: 0xff9452, fog: false });
    this.sunOrb = new THREE.Mesh(sunOrbGeo, this.sunOrbMat);
    this.sunOrb.position.set(-150, 50, -120);
    this.scene.add(this.sunOrb);

    // Single wide-beam punchy 3D SpotLight Flashlight (no extra PointLight fill shader cost!)
    this.flashlight = new THREE.SpotLight(0xfff5de, 0.0, 86, Math.PI * 0.28, 0.56, 1.18);
    this.flashlight.castShadow = false;
    this.flashlightTarget = new THREE.Object3D();
    this.scene.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Reusable scratch vectors (ZERO per-frame garbage collection!)
    this._curDir = new THREE.Vector3(0, 0, -1);
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._handPos = new THREE.Vector3();
    this._flickerT = 0;

    this._duskSky = new THREE.Color(0x42304d);
    this._twilightSky = new THREE.Color(0x161d32);
    this._midnightSky = new THREE.Color(0x060912);
    this._duskSun = new THREE.Color(0xffa975);
    this._moonCol = new THREE.Color(0x6d89bd);
  }

  setRealisticMode(enabled) {
    this.realisticMode = !!enabled;
    this.scene.environment = this.realisticMode ? (this.envTex || null) : null;
    this.skyDome.visible = this.realisticMode;
    this.stars.visible = this.realisticMode;
    if (!this.realisticMode) {
      this.sunOrb.visible = false;
      this.sun.castShadow = false;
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

  update(dt, nightProgress, flashOn, batteryPct, isReloading, focusX = 0, focusZ = 0) {
    const p = Math.max(0, Math.min(1, nightProgress));
    if (p < 0.5) {
      this.skyColor.copy(this._duskSky).lerp(this._twilightSky, p * 2);
    } else {
      this.skyColor.copy(this._twilightSky).lerp(this._midnightSky, (p - 0.5) * 2);
    }
    this.scene.background.copy(this.skyColor);
    this.scene.fog.color.copy(this.skyColor);
    this.scene.fog.density = 0.0028 + p * 0.0056;

    if (this.realisticMode) {
      this.skyDome.position.set(focusX, 0, focusZ);
      this.skyDomeMat.opacity = Math.max(0.08, 0.92 * (1 - p * 0.92));
      this.stars.position.set(focusX, 0, focusZ);
      this.starMat.opacity = Math.max(0, (p - 0.25) * 1.15);
      if (this.scene.environment) {
        this.scene.environmentIntensity = 0.84 - p * 0.42;
      }
      this.hemi.intensity = 0.85 - p * 0.62;
    } else {
      // Classic Fast Mode: zero sky dome/star/HDR env overdraw + clear readable dusk-to-midnight ambient!
      this.hemi.intensity = 1.05 - p * 0.66;
    }
    this.hemi.color.copy(this._duskSun).lerp(this._moonCol, p);

    this.sun.intensity = 1.62 - p * 1.24;
    this.sun.color.copy(this._duskSun).lerp(this._moonCol, p);
    const snapX = Math.round(focusX / 2) * 2;
    const snapZ = Math.round(focusZ / 2) * 2;
    this.sunTarget.position.set(snapX, 0, snapZ);
    this.sun.position.set(
      snapX - 95 + p * 65,
      Math.max(26, 86 - p * 52),
      snapZ - 75 + p * 105
    );
    this.sunOrb.position.set(snapX - 150, 50 - p * 90, snapZ - 120);
    this.sunOrb.visible = this.realisticMode && p < 0.62;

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
    this.flashlightTarget.position.copy(this._handPos).addScaledVector(this._curDir, 22);

    if (flashOn && batteryPct > 0.2 && !isReloading) {
      let mult = 1.0;
      if (batteryPct < 18) {
        this._flickerT += dt * 28;
        const n = Math.sin(this._flickerT) * Math.sin(this._flickerT * 2.7);
        mult = n > 0.35 ? 0.22 : (0.55 + (batteryPct / 18) * 0.45);
      }
      this.flashlight.intensity = 54.0 * mult;
    } else {
      this.flashlight.intensity = 0;
    }
  }
}
