// =========================================================================
// NIGHTFALL — NEXT-GEN DUSK-TO-MIDNIGHT PBR ATMOSPHERE & HDR GI REFLECTIONS
// Features:
//   - Procedural Dusk/Neon City HDR Environment Map (PMREMGenerator) for
//     real reflections on wet asphalt, glass towers, chrome buses & interiors!
//   - Sculpted Dusk -> Twilight -> Midnight Sky Gradient Dome + Emerging Stars
//   - Crisp 1536x1536 PCFSoftShadows (snapped to 2m -> zero shimmer!)
//   - Realistic Handheld 3D SpotLight Flashlight with low-battery flicker
// =========================================================================
import * as THREE from "three";

function buildCityDuskEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b1020); // Deep twilight cavity = crisp contrast!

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

  // Golden-amber dusk sunset horizon + cool twilight zenith + neon city reflection cards!
  addPanel(0x283a62, 1.35, 22, 22, 0, 14, 0, Math.PI / 2, 0);       // Twilight indigo sky overhead
  addPanel(0xff8e47, 2.8, 18, 5, -14, 4.5, -10, 0, Math.PI * 0.35); // Warm sunset horizon glow
  addPanel(0x38bdf8, 1.4, 12, 4, 14, 5, 6, 0, -Math.PI * 0.45);     // Cool downtown glass/neon cyan
  addPanel(0xffbd59, 1.6, 10, 3.5, 4, 3.5, -14, 0, 0);              // Warm sodium streetlamps
  addPanel(0x181c26, 0.55, 26, 26, 0, -10, 0, -Math.PI / 2, 0);     // Wet dark asphalt bounce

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

    // HDR Studio Dusk-City Reflection Environment!
    if (renderer) {
      try {
        this.envTex = buildCityDuskEnvMap(renderer);
        this.scene.environment = this.envTex;
        this.scene.environmentIntensity = 0.78;
      } catch (e) {
        console.warn("Nightfall PMREM env fallback:", e);
      }
    }

    // Sky/Fog backdrop
    this.skyColor = new THREE.Color(0x282138);
    this.scene.background = this.skyColor;
    this.scene.fog = new THREE.FogExp2(0x282138, 0.0046);

    // Rich Painted Dusk Sky Dome (blends seamlessly to midnight + stars!)
    const domeGeo = new THREE.SphereGeometry(320, 20, 14);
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

    // Subtle twinkling twilight/midnight starfield dome
    const starPositions = [];
    for (let i = 0; i < 360; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(0.15 + Math.random() * 0.85);
      const r = 295;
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

    // Sculpted Hemisphere Ambient (Dusk golden-violet sky -> deep dark street shadow bounce)
    this.hemi = new THREE.HemisphereLight(0xd9926c, 0x161a26, 0.72);
    this.scene.add(this.hemi);

    // Low Golden Setting Sun / Cool Moonlight Directional Key with Crisp Soft Shadows!
    this.sun = new THREE.DirectionalLight(0xffa46e, 1.55);
    this.sun.position.set(-140, 78, -110);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 1536;
    this.sun.shadow.mapSize.height = 1536;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 260;
    const d = 72;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0007;
    this.sun.shadow.normalBias = 0.03;
    this.sunTarget = new THREE.Object3D();
    this.scene.add(this.sun, this.sunTarget);
    this.sun.target = this.sunTarget;

    // Setting Sun / Rising Moon Horizon Disc
    const sunOrbGeo = new THREE.SphereGeometry(22, 14, 14);
    this.sunOrbMat = new THREE.MeshBasicMaterial({ color: 0xff9452, fog: false });
    this.sunOrb = new THREE.Mesh(sunOrbGeo, this.sunOrbMat);
    this.sunOrb.position.set(-280, 75, -210);
    this.scene.add(this.sunOrb);

    // Crisp Handheld 3D SpotLight Flashlight (illuminates dark furnished rooms & wet streets!)
    this.flashlight = new THREE.SpotLight(0xfff5de, 0.0, 82, Math.PI * 0.24, 0.45, 1.25);
    this.flashlight.castShadow = false;
    this.flashlightTarget = new THREE.Object3D();
    this.scene.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Close bounce fill when flashlight is ON
    this.flashFill = new THREE.PointLight(0xffecc9, 0.0, 14, 1.7);
    this.scene.add(this.flashFill);

    this._curDir = new THREE.Vector3(0, 0, -1);
    this._flickerT = 0;

    // Reusable colors for smooth lerp
    this._duskSky = new THREE.Color(0x42304d);      // Rich cinematic Dusk
    this._twilightSky = new THREE.Color(0x161d32);  // Deep indigo twilight
    this._midnightSky = new THREE.Color(0x060912);  // Pitch midnight
    this._duskSun = new THREE.Color(0xffa975);
    this._moonCol = new THREE.Color(0x6d89bd);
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
    this.scene.fog.density = 0.0026 + p * 0.0056;

    // Keep sky dome & starfield centered on player
    this.skyDome.position.set(focusX, 0, focusZ);
    this.skyDomeMat.opacity = Math.max(0.08, 0.92 * (1 - p * 0.92));
    this.stars.position.set(focusX, 0, focusZ);
    this.starMat.opacity = Math.max(0, (p - 0.25) * 1.15);

    // Smoothly scale HDR reflection intensity from vibrant Dusk -> moody Midnight
    if (this.scene.environment) {
      this.scene.environmentIntensity = 0.84 - p * 0.42;
    }

    // Balanced Dusk -> Moonlight lighting
    this.hemi.intensity = 0.85 - p * 0.62;
    this.hemi.color.copy(this._duskSun).lerp(this._moonCol, p);

    this.sun.intensity = 1.62 - p * 1.24;
    this.sun.color.copy(this._duskSun).lerp(this._moonCol, p);
    const snapX = Math.round(focusX / 2) * 2;
    const snapZ = Math.round(focusZ / 2) * 2;
    this.sunTarget.position.set(snapX, 0, snapZ);
    this.sun.position.set(
      snapX - 110 + p * 75,
      Math.max(26, 92 - p * 56),
      snapZ - 85 + p * 120
    );
    this.sunOrb.position.set(snapX - 270, 82 - p * 125, snapZ - 210);
    this.sunOrb.visible = p < 0.62;

    // Update 3D Handheld Flashlight with subtle wrist lag & low-battery flicker!
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    this._curDir.lerp(forward, Math.min(1, dt * 16.0)).normalize();

    const handPos = this.camera.position
      .clone()
      .addScaledVector(right, 0.28)
      .addScaledVector(up, -0.22)
      .addScaledVector(forward, 0.2);

    this.flashlight.position.copy(handPos);
    this.flashlightTarget.position.copy(handPos).addScaledVector(this._curDir, 22);
    this.flashFill.position.copy(handPos).addScaledVector(this._curDir, 0.6);

    if (flashOn && batteryPct > 0.2 && !isReloading) {
      let mult = 1.0;
      if (batteryPct < 18) {
        this._flickerT += dt * 28;
        const n = Math.sin(this._flickerT) * Math.sin(this._flickerT * 2.7);
        mult = n > 0.35 ? 0.22 : (0.55 + (batteryPct / 18) * 0.45);
      }
      this.flashlight.intensity = 46.0 * mult;
      this.flashFill.intensity = 3.0 * mult;
    } else {
      this.flashlight.intensity = 0;
      this.flashFill.intensity = 0;
    }
  }
}
