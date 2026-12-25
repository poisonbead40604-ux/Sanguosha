// Dynamic Dusk -> Twilight -> Deep Midnight lighting cycle
// + Realistic handheld 3D SpotLight Flashlight with battery flicker & drain!
import * as THREE from "three";

export class AtmosphereAndFlashlight {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;

    // Sky/Fog backdrop
    this.skyColor = new THREE.Color(0x282138);
    this.scene.background = this.skyColor;
    this.scene.fog = new THREE.FogExp2(0x282138, 0.0052);

    // Hemisphere ambient (dusk sky -> ground bounce)
    this.hemi = new THREE.HemisphereLight(0xd98a6c, 0x1e2230, 0.85);
    this.scene.add(this.hemi);

    // Low setting sun / moonlight directional key with fast crisp 1024x1024 shadows!
    this.sun = new THREE.DirectionalLight(0xff9c6b, 1.45);
    this.sun.position.set(-140, 78, -110);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 1024;
    this.sun.shadow.mapSize.height = 1024;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 280;
    const d = 78;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0008;
    this.sunTarget = new THREE.Object3D();
    this.scene.add(this.sun, this.sunTarget);
    this.sun.target = this.sunTarget;

    // Subtle sunset horizon glow sphere far away
    const sunOrbGeo = new THREE.SphereGeometry(28, 12, 12);
    this.sunOrbMat = new THREE.MeshBasicMaterial({ color: 0xff854d, fog: false });
    this.sunOrb = new THREE.Mesh(sunOrbGeo, this.sunOrbMat);
    this.sunOrb.position.set(-480, 120, -380);
    this.scene.add(this.sunOrb);

    // Fast 3D Handheld Flashlight (no heavy 2nd shadow pass -> silky 60 FPS on laptops!)
    this.flashlight = new THREE.SpotLight(0xfff5de, 0.0, 74, Math.PI * 0.23, 0.42, 1.32);
    this.flashlight.castShadow = false;
    this.flashlightTarget = new THREE.Object3D();
    this.scene.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Secondary soft close fill when flashlight is ON (illuminates dark building interiors crisply!)
    this.flashFill = new THREE.PointLight(0xffecc9, 0.0, 12, 1.8);
    this.scene.add(this.flashFill);

    this._curDir = new THREE.Vector3(0, 0, -1);
    this._flickerT = 0;

    // Reusable colors for smooth lerp
    this._duskSky = new THREE.Color(0x523b5e);      // Rich golden-violet Dusk sky
    this._twilightSky = new THREE.Color(0x1b2238);  // Deep indigo twilight
    this._midnightSky = new THREE.Color(0x05070e);  // Pitch midnight
    this._duskSun = new THREE.Color(0xffa975);
    this._moonCol = new THREE.Color(0x5b76a8);
  }

  update(dt, nightProgress, flashOn, batteryPct, isReloading, focusX = 0, focusZ = 0) {
    // nightProgress: 0.0 = Golden Dusk, 0.45 = Twilight, 1.0 = Deep Midnight
    const p = Math.max(0, Math.min(1, nightProgress));
    if (p < 0.5) {
      this.skyColor.copy(this._duskSky).lerp(this._twilightSky, p * 2);
    } else {
      this.skyColor.copy(this._twilightSky).lerp(this._midnightSky, (p - 0.5) * 2);
    }
    this.scene.background.copy(this.skyColor);
    this.scene.fog.color.copy(this.skyColor);
    // Clear dusk distance view -> thick mysterious midnight fog!
    this.scene.fog.density = 0.0029 + p * 0.0062;

    // Ambient & Sun -> Moonlight transition (follow player snapped to 2m for shimmer-free 3D shadows!)
    this.hemi.intensity = 1.18 - p * 0.92;
    this.hemi.color.copy(this._duskSun).lerp(this._moonCol, p);

    this.sun.intensity = 1.65 - p * 1.32;
    this.sun.color.copy(this._duskSun).lerp(this._moonCol, p);
    const snapX = Math.round(focusX / 2) * 2;
    const snapZ = Math.round(focusZ / 2) * 2;
    this.sunTarget.position.set(snapX, 0, snapZ);
    this.sun.position.set(
      snapX - 110 + p * 75,
      Math.max(24, 92 - p * 58),
      snapZ - 85 + p * 120
    );
    this.sunOrb.position.set(snapX - 420, 110 - p * 165, snapZ - 320);
    this.sunOrb.visible = p < 0.62;

    // Update 3D Handheld Flashlight with subtle wrist lag & low-battery flicker!
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    this._curDir.lerp(forward, Math.min(1, dt * 16.0)).normalize();

    // Hold flashlight in right hand (opposite of left-hand phone!)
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
      // Brighter perceived punch in the dark!
      this.flashlight.intensity = 42.0 * mult;
      this.flashFill.intensity = 2.6 * mult;
    } else {
      this.flashlight.intensity = 0;
      this.flashFill.intensity = 0;
    }
  }
}
