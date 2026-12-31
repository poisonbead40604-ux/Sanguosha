// Ultra-Realistic Downtown Edmonton — Jasper Avenue Boulevard
// Loads Real Beveled GLB Models (Shelters, Streetlamps, Signals, Urban Props) into GPU InstancedMeshes,
// Hundreds of Grouped Natural Props + Contact Shadows, Fresnel+Roughness-Blurred Wet Planar Reflections & Volumetric Lamp Halos!
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import {
  createAsphaltPBR,
  createSidewalkPBR,
  createMedianPaverPBR,
  createEdmontonFacadeTexture,
  createETSShelterMapTexture,
  createETSStopSignTexture,
  createMetalScratchesNormal,
  createWoodGrainPBR,
  createContactShadowTexture,
} from "./textures.js";

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class BoxBatcher {
  constructor() { this.buckets = new Map(); }
  add(matKey, x, y, z, sx, sy, sz, rotY = 0) {
    let arr = this.buckets.get(matKey);
    if (!arr) { arr = []; this.buckets.set(matKey, arr); }
    arr.push({ x, y, z, sx, sy, sz, rotY });
  }
  build(mats, parent, castShadowKeys = new Set(), receiveShadowKeys = new Set()) {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const dummy = new THREE.Object3D();
    for (const [key, list] of this.buckets.entries()) {
      const mat = mats[key];
      if (!mat || !list.length) continue;
      const inst = new THREE.InstancedMesh(unitBox, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.matrixAutoUpdate = false;
      inst.castShadow = castShadowKeys.has(key);
      inst.receiveShadow = receiveShadowKeys.has(key);
      parent.add(inst);
    }
  }
}

export const ROAD_LENGTH = 1360;
export const ROAD_HALF = ROAD_LENGTH / 2;

export const BUS_STOPS = [
  { id: 0, name: "Churchill Square",    side: 1,  x: 7.75,  z:  360, dir: -1 },
  { id: 1, name: "Jasper Ave & 104 St", side: 1,  x: 7.75,  z:   40, dir: -1 },
  { id: 2, name: "Jasper Ave & 109 St", side: 1,  x: 7.75,  z: -280, dir: -1 },
  { id: 3, name: "West Edmonton Mall",  side: -1, x: -7.75, z: -280, dir:  1 },
  { id: 4, name: "University / 114 St", side: -1, x: -7.75, z:   40, dir:  1 },
  { id: 5, name: "Government Centre",   side: -1, x: -7.75, z:  360, dir:  1 },
];

export class RoadWorld {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.reflector = null;
    this.reflectorUniforms = null;
    this.trafficLights = [];
    this.lampZs = [];
    this.lampHaloMesh = null;
    this.lampHaloMat = null;
    this.lampPointLights = [];
    this.precipPoints = null;
    this.precipMode = "rain";
    this.starPoints = null;
    this.asphaltPBR = null;
    this.asphaltMat = null;
    this.sidewalkMat = null;
    this.contactSpots = []; // { x, y, z, sx, sz } — all batched into ONE single InstancedMesh!

    this._buildCalibratedPBRMaterials();
    this._buildRoadAndRoundabouts();
    this._buildCanadianRoadMarkings();
    this._buildFresnelPlanarWetReflection();
    this._buildEdmontonTreesAndGreenery();
    this._buildEdmontonSkyline();
    this._buildPrecipAndStars();
    this._buildDynamicStreetlampPools();

    // Load all 4 beveled GLB asset packs asynchronously and instance hundreds of props in single draw calls!
    this.loadPromise = this._loadAndInstanceGLBAssets();
  }

  // EVERY WORLD MATERIAL CALIBRATED TO REAL-LIFE PBR (Metalness 1.0 on Raw Metals, Unique Roughness, Normal Maps!)
  _buildCalibratedPBRMaterials() {
    this.asphaltPBR = createAsphaltPBR(3, 120);
    const sidewalkPBR = createSidewalkPBR(2, 140);
    const medianPBR = createMedianPaverPBR(2, 130);
    const metalNormal = createMetalScratchesNormal(2, 2);
    const woodPBR = createWoodGrainPBR();

    this.asphaltMat = new THREE.MeshPhysicalMaterial({
      map: this.asphaltPBR.map,
      normalMap: this.asphaltPBR.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: this.asphaltPBR.roughnessMap,
      roughness: 0.72,
      metalness: 0.04,
      clearcoat: 0.90,
      clearcoatRoughness: 0.10,
      clearcoatRoughnessMap: this.asphaltPBR.roughnessMap,
    });

    this.sidewalkMat = new THREE.MeshPhysicalMaterial({
      map: sidewalkPBR.map,
      normalMap: sidewalkPBR.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: sidewalkPBR.roughnessMap,
      roughness: 0.84,
      metalness: 0.0,
      clearcoat: 0.30,
      clearcoatRoughness: 0.32,
    });

    this.medianMat = new THREE.MeshPhysicalMaterial({
      map: medianPBR.map,
      normalMap: medianPBR.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughness: 0.76,
      metalness: 0.0,
      clearcoat: 0.42,
      clearcoatRoughness: 0.26,
    });

    this.mats = {
      // Stone / Concrete (Matte, metalness = 0, unique roughness!)
      graniteCurb:  new THREE.MeshStandardMaterial({ color: 0xa0a6ae, normalMap: sidewalkPBR.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.86, metalness: 0.0 }),
      cornice:      new THREE.MeshStandardMaterial({ color: 0xd0d6de, roughness: 0.79, metalness: 0.0 }),
      roofSlate:    new THREE.MeshStandardMaterial({ color: 0x27303c, roughness: 0.74, metalness: 0.12 }),
      // Raw Metals (metalness = 1.0 + scratched metal normal maps + env reflections!)
      darkSteel:    new THREE.MeshPhysicalMaterial({ color: 0x1c2532, normalMap: metalNormal, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.31, metalness: 1.0, clearcoat: 0.45, clearcoatRoughness: 0.18, envMapIntensity: 1.35 }),
      galvSteel:    new THREE.MeshPhysicalMaterial({ color: 0xa6b2c0, normalMap: metalNormal, normalScale: new THREE.Vector2(0.42, 0.42), roughness: 0.27, metalness: 1.0, clearcoat: 0.40, clearcoatRoughness: 0.16, envMapIntensity: 1.4 }),
      // Clearcoat Painted Architectural Steel & Hydrants
      archWhite:    new THREE.MeshPhysicalMaterial({ color: 0xeaf0f6, roughness: 0.21, metalness: 0.20, clearcoat: 0.95, clearcoatRoughness: 0.08 }),
      etsBlue:      new THREE.MeshPhysicalMaterial({ color: 0x004b87, roughness: 0.25, metalness: 0.22, clearcoat: 0.92, clearcoatRoughness: 0.09 }),
      etsSky:       new THREE.MeshPhysicalMaterial({ color: 0x00a3e0, roughness: 0.23, metalness: 0.18, clearcoat: 0.92, clearcoatRoughness: 0.09 }),
      signalYellow: new THREE.MeshPhysicalMaterial({ color: 0xf4b414, roughness: 0.33, metalness: 0.14, clearcoat: 0.76, clearcoatRoughness: 0.14 }),
      hydrantRed:   new THREE.MeshPhysicalMaterial({ color: 0xb91c1c, roughness: 0.36, metalness: 0.18, clearcoat: 0.80, clearcoatRoughness: 0.15 }),
      // Organic Matte Wood / Bark / Grass / Cloth Awnings (metalness = 0!)
      woodBench:    new THREE.MeshStandardMaterial({ map: woodPBR.map, normalMap: woodPBR.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.78, metalness: 0.0 }),
      grass:        new THREE.MeshStandardMaterial({ color: 0x2c4a28, roughness: 0.95, metalness: 0.0 }),
      bark:         new THREE.MeshStandardMaterial({ color: 0x45382e, roughness: 0.93, metalness: 0.0 }),
      awningBlue:   new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.90, metalness: 0.0 }),
      awningRed:    new THREE.MeshStandardMaterial({ color: 0x881337, roughness: 0.89, metalness: 0.0 }),
      // Smooth Architectural Glass
      shelterGlass: new THREE.MeshPhysicalMaterial({
        color: 0xcbe5ff, roughness: 0.04, metalness: 0.0,
        transparent: true, opacity: 0.42, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.5, depthWrite: false,
      }),
      // Matte Road Thermoplastic Paint & Iron Drains
      paintWhite:   new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.62, metalness: 0.0 }),
      paintYellow:  new THREE.MeshStandardMaterial({ color: 0xf4b810, roughness: 0.56, metalness: 0.0 }),
      tactileYel:   new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.77, metalness: 0.0 }),
      drainIron:    new THREE.MeshStandardMaterial({ color: 0x2a2d33, normalMap: metalNormal, roughness: 0.52, metalness: 0.95 }),
      matteTrim:    new THREE.MeshStandardMaterial({ color: 0x20252d, roughness: 0.85, metalness: 0.05 }),
      etsStopSign:  new THREE.MeshStandardMaterial({ map: createETSStopSignTexture(), roughness: 0.34, metalness: 0.12 }),
      // HDR Emissives (Selective High-Threshold Bloom!)
      lampBulb:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.2, 1.55), toneMapped: false }),
      mapLightbox:  new THREE.MeshBasicMaterial({ map: createETSShelterMapTexture(), color: new THREE.Color(1.08, 1.08, 1.08), toneMapped: false }),
      neonCyan:     new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.95, 2.55), toneMapped: false }),
      neonWarm:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 1.40, 0.48), toneMapped: false }),
      neonBlue:     new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 1.45, 2.75), toneMapped: false }),
    };

    this.facadeMats = [0, 1, 2, 3].map((v) => {
      const f = createEdmontonFacadeTexture(v);
      const isGlass = v === 0 || v === 2;
      return new THREE.MeshPhysicalMaterial({
        map: f.map,
        normalMap: f.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        emissive: new THREE.Color(0xffe1a8),
        emissiveMap: f.emissiveMap,
        emissiveIntensity: 0.85,
        roughness: isGlass ? 0.18 : 0.78,
        metalness: isGlass ? 0.42 : 0.0,
        clearcoat: isGlass ? 0.92 : 0.14,
        clearcoatRoughness: isGlass ? 0.07 : 0.36,
        envMapIntensity: isGlass ? 1.35 : 0.65,
      });
    });
  }

  _buildRoadAndRoundabouts() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(360, ROAD_LENGTH + 280),
      new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.96, metalness: 0.0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.group.add(ground);

    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(22.0, ROAD_LENGTH + 110), this.asphaltMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    // North & South Edmonton Traffic Circles with Walterdale-Inspired Twin White Steel Arches!
    for (const rz of [-ROAD_HALF - 26, ROAD_HALF + 26]) {
      const plaza = new THREE.Mesh(new THREE.CircleGeometry(38, 48), this.asphaltMat);
      plaza.rotation.x = -Math.PI / 2;
      plaza.position.set(0, 0.002, rz);
      plaza.receiveShadow = true;
      this.group.add(plaza);

      const islandRim = new THREE.Mesh(new THREE.CylinderGeometry(16.6, 16.8, 0.20, 40), this.mats.graniteCurb);
      islandRim.position.set(0, 0.10, rz);
      this.group.add(islandRim);

      const islandGrass = new THREE.Mesh(new THREE.CylinderGeometry(15.6, 15.6, 0.24, 40), this.mats.grass);
      islandGrass.position.set(0, 0.12, rz);
      islandGrass.receiveShadow = true;
      this.group.add(islandGrass);

      const archGeo = new THREE.TorusGeometry(10.5, 0.45, 14, 36, Math.PI);
      for (const ang of [-0.22, 0.22]) {
        const arch = new THREE.Mesh(archGeo, this.mats.archWhite);
        arch.position.set(0, 0.4, rz);
        arch.rotation.set(ang, 0, 0);
        arch.castShadow = true;
        this.group.add(arch);
      }
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.85, 24), this.mats.etsBlue);
      ring.position.set(0, 0.65, rz);
      this.group.add(ring);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.3, 0.16, 24), this.mats.neonCyan);
      glow.position.set(0, 1.05, rz);
      this.group.add(glow);

      const outerRing = new THREE.Mesh(new THREE.RingGeometry(37.2, 46.0, 48), this.sidewalkMat);
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.set(0, 0.16, rz);
      outerRing.receiveShadow = true;
      this.group.add(outerRing);
    }

    // Raised Jasper Ave Sidewalks & Granite Curbs
    const swW = 11.2;
    for (const side of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(swW, 0.16, ROAD_LENGTH), this.sidewalkMat);
      sw.position.set(side * (9.85 + swW / 2), 0.08, 0);
      sw.receiveShadow = true;
      this.group.add(sw);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, ROAD_LENGTH), this.mats.graniteCurb);
      curb.position.set(side * 9.68, 0.09, 0);
      curb.receiveShadow = true;
      this.group.add(curb);
    }

    for (const [z0, z1] of [[-640, -264], [-216, 56], [104, 396], [444, 640]]) {
      const len = z1 - z0, zMid = (z0 + z1) * 0.5;
      const med = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, len), this.medianMat);
      med.position.set(0, 0.08, zMid);
      med.receiveShadow = true;
      this.group.add(med);
      for (const s of [-1, 1]) {
        const mc = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, len), this.mats.graniteCurb);
        mc.position.set(s * 1.76, 0.09, zMid);
        this.group.add(mc);
      }
      for (const nz of [z0, z1]) {
        const nose = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.88, 0.17, 16), this.mats.graniteCurb);
        nose.position.set(0, 0.085, nz);
        this.group.add(nose);
      }
    }

    for (const iz of [-240, 80, 420]) {
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(110, 18.0), this.asphaltMat);
      cross.rotation.x = -Math.PI / 2;
      cross.position.set(0, 0.004, iz);
      cross.receiveShadow = true;
      this.group.add(cross);
    }
  }

  _buildCanadianRoadMarkings() {
    const batch = new BoxBatcher();
    const y = 0.016;

    for (const [z0, z1] of [[-640, -264], [-216, 56], [104, 396], [444, 640]]) {
      const len = z1 - z0, zm = (z0 + z1) * 0.5;
      batch.add("paintYellow", -2.18, y, zm, 0.15, 0.004, len);
      batch.add("paintYellow",  2.18, y, zm, 0.15, 0.004, len);
    }
    for (let z = -ROAD_HALF + 20; z <= ROAD_HALF - 20; z += 9.5) {
      if (Math.abs(z + 240) < 16 || Math.abs(z - 80) < 16 || Math.abs(z - 420) < 16) continue;
      batch.add("paintWhite", -5.75, y, z, 0.15, 0.004, 3.8);
      batch.add("paintWhite",  5.75, y, z, 0.15, 0.004, 3.8);
    }
    batch.add("paintWhite", -9.22, y, 0, 0.14, 0.004, ROAD_LENGTH - 24);
    batch.add("paintWhite",  9.22, y, 0, 0.14, 0.004, ROAD_LENGTH - 24);

    for (const iz of [-240, 80, 420]) {
      for (const sideZ of [-11.5, 11.5]) {
        for (let x = -8.4; x <= 8.4; x += 1.2) {
          if (Math.abs(x) < 2.2) continue;
          batch.add("paintWhite", x, y, iz + sideZ, 0.55, 0.004, 3.4);
        }
      }
      batch.add("paintWhite",  5.75, y, iz + 15.8, 6.6, 0.004, 0.55);
      batch.add("paintWhite", -5.75, y, iz - 15.8, 6.6, 0.004, 0.55);
    }

    for (const stop of BUS_STOPS) {
      const bx = stop.side * 7.65;
      batch.add("paintWhite",  bx - stop.side * 1.55, y, stop.z, 0.18, 0.004, 22.0);
      batch.add("paintYellow", bx, y, stop.z - 11.0, 3.0, 0.004, 0.22);
      batch.add("paintYellow", bx, y, stop.z + 11.0, 3.0, 0.004, 0.22);
      batch.add("paintWhite",  bx, y, stop.z + (stop.dir < 0 ? 15.0 : -15.0), 1.15, 0.004, 1.15, Math.PI / 4);
      batch.add("tactileYel",  stop.side * 10.15, 0.165, stop.z, 0.42, 0.012, 18.0);

      // ETS Bus Stop Sign Pole (white & royal-blue ETS sign!)
      const px = stop.side * 10.6;
      const pz = stop.z + (stop.dir < 0 ? -5.8 : 5.8);
      batch.add("galvSteel",   px, 1.81, pz, 0.09, 3.3, 0.09);
      batch.add("etsStopSign", px, 3.11, pz, 0.46, 0.68, 0.05);
      batch.add("etsBlue",     px, 1.71, pz, 0.32, 0.56, 0.08);
      this.contactSpots.push({ x: px, y: 0.168, z: pz, sx: 0.55, sz: 0.55 });
    }

    for (let z = -620; z <= 620; z += 32) {
      batch.add("drainIron", -9.32, 0.012, z, 0.38, 0.01, 0.72);
      batch.add("drainIron",  9.32, 0.012, z, 0.38, 0.01, 0.72);
      if (Math.abs(z) % 64 === 0) batch.add("drainIron", 4.1, 0.011, z + 8, 0.78, 0.01, 0.78);
    }

    batch.build(this.mats, this.group);
  }

  // TRUE ROUGHNESS-BLURRED & SCHLICK-FRESNEL PLANAR WET ROAD REFLECTION!
  _buildFresnelPlanarWetReflection() {
    const wetShader = {
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        tRoughness: { value: this.asphaltPBR.roughnessMap },
        uWetness: { value: 0.58 },
        uWorldOffsetZ: { value: 0.0 },
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        uniform sampler2D tRoughness;
        uniform float uWetness;
        varying vec4 vUv;
        varying vec3 vWorldPos;

        void main() {
          vec2 projUv = vUv.xy / max(vUv.w, 0.0001);
          // Sample asphalt puddle/roughness mask in world space (zero tiling repeat!)
          vec2 roadUv = vec2(vWorldPos.x * 0.14, vWorldPos.z * 0.085);
          float rSample = texture2D(tRoughness, roadUv).r;
          // Secondary macro puddle wave so puddle shapes vary smoothly down the avenue!
          float macroWave = 0.5 + 0.5 * sin(vWorldPos.z * 0.043 + sin(vWorldPos.x * 0.27) * 1.4);
          float puddleRough = clamp(rSample * (0.72 + 0.45 * macroWave), 0.06, 0.95);

          // 5-Tap Roughness-Scaled Blur (sharp reflections in puddles, softly blurred on damp rough asphalt!)
          float blur = (puddleRough - 0.06) * 0.011;
          vec3 refl = texture2D(tDiffuse, projUv).rgb * 0.40;
          refl += texture2D(tDiffuse, projUv + vec2( blur,  blur * 0.5)).rgb * 0.15;
          refl += texture2D(tDiffuse, projUv + vec2(-blur,  blur * 0.5)).rgb * 0.15;
          refl += texture2D(tDiffuse, projUv + vec2( blur, -blur * 0.5)).rgb * 0.15;
          refl += texture2D(tDiffuse, projUv + vec2(-blur, -blur * 0.5)).rgb * 0.15;

          // Schlick Fresnel grazing-angle boost (stronger reflection when looking down the road!)
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndotv = clamp(V.y, 0.0, 1.0);
          float fresnel = 0.14 + 0.86 * pow(1.0 - ndotv, 3.6);

          // Wet puddles reflect strongly; dry high-roughness patches stay grounded
          float wetMask = smoothstep(0.88, 0.14, puddleRough);
          float alpha = clamp(fresnel * (0.18 + 0.82 * wetMask) * uWetness, 0.0, 0.62);
          gl_FragColor = vec4(refl * color, alpha);
        }
      `,
    };

    const reflGeo = new THREE.PlaneGeometry(20.5, 420);
    this.reflector = new Reflector(reflGeo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x9bb0c8,
      shader: wetShader,
    });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.set(0, 0.007, 0);
    this.reflector.material.transparent = true;
    this.reflector.material.depthWrite = false;
    this.reflectorUniforms = this.reflector.material.uniforms;
    this.group.add(this.reflector);
  }

  // HUNDREDS OF NATURALLY CLUSTERED TREES, SHRUBS & ORNAMENTAL GRASS TUFTS (InstancedMesh!)
  _buildEdmontonTreesAndGreenery() {
    const rng = mulberry32(403780);
    const trunkList = [];
    const shrubList = [];

    for (let z = -625; z <= 625; z += 36) {
      const inCross = Math.abs(z + 240) < 22 || Math.abs(z - 80) < 22 || Math.abs(z - 420) < 22;
      if (!inCross) {
        this.lampZs.push(z);
        const tz = z + 18;
        const treeInCross = Math.abs(tz + 240) < 24 || Math.abs(tz - 80) < 24 || Math.abs(tz - 420) < 24;
        if (!treeInCross && tz < 625) {
          // Natural cluster on median (1 tall tree + 2–3 varied shrubs around its base!)
          const jitterZ = (rng() - 0.5) * 3.5;
          const jitterX = (rng() - 0.5) * 0.45;
          trunkList.push({
            x: jitterX, z: tz + jitterZ,
            h: 4.5 + rng() * 2.2,
            leanX: (rng() - 0.5) * 0.07, leanZ: (rng() - 0.5) * 0.07,
            isSpruce: rng() < 0.42,
          });
          this.contactSpots.push({ x: jitterX, y: 0.168, z: tz + jitterZ, sx: 2.8, sz: 2.8 });
          for (let sh = 0; sh < 3; sh++) {
            shrubList.push({
              x: jitterX + (rng() - 0.5) * 1.4,
              y: 0.16,
              z: tz + jitterZ + (rng() - 0.5) * 5.2,
              s: 0.55 + rng() * 0.65,
              rot: rng() * Math.PI * 2,
            });
          }
        }
      }

      // Naturally grouped sidewalk trees & ornamental shrubs (well clear of road & bus stops!)
      if (!inCross) {
        for (const s of [-1, 1]) {
          const nearStop = BUS_STOPS.some((st) => st.side === s && Math.abs(st.z - z) < 18);
          if (!nearStop && rng() < 0.78) {
            const tx = s * (12.8 + rng() * 1.8);
            const tz = z + 4 + (rng() - 0.5) * 9.0;
            trunkList.push({
              x: tx, z: tz,
              h: 4.6 + rng() * 2.6,
              leanX: (rng() - 0.5) * 0.08, leanZ: (rng() - 0.5) * 0.08,
              isSpruce: rng() < 0.35,
            });
            this.contactSpots.push({ x: tx, y: 0.168, z: tz, sx: 3.1, sz: 3.1 });
          }
        }
      }
    }

    // Build Instanced Trunks + Branches + Individual Foliage Blades
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.23, 1, 7);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, this.mats.bark, trunkList.length * 4);
    const leafGeo = new THREE.PlaneGeometry(0.46, 0.34);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide });
    const leavesPerTree = 52;
    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, trunkList.length * leavesPerTree);

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const birchPal = [0x3d6b34, 0x4b7d3b, 0x8ea438, 0xd4a72c, 0x5d843c];
    const sprucePal = [0x1c4532, 0x22543d, 0x1a3e2e, 0x285e46];
    let tIdx = 0, lIdx = 0;

    for (let i = 0; i < trunkList.length; i++) {
      const tr = trunkList[i];
      dummy.position.set(tr.x, 0.16 + tr.h * 0.5, tr.z);
      dummy.rotation.set(tr.leanX, i * 0.7, tr.leanZ);
      dummy.scale.set(1, tr.h, 1);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(tIdx++, dummy.matrix);

      for (let b = 0; b < 3; b++) {
        const ang = (b / 3) * Math.PI * 2 + i * 0.5;
        dummy.position.set(tr.x + Math.cos(ang) * 0.65, tr.h * 0.82, tr.z + Math.sin(ang) * 0.65);
        dummy.rotation.set(Math.sin(ang) * 0.55, ang, -Math.cos(ang) * 0.55);
        dummy.scale.set(0.44, 2.0, 0.44);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(tIdx++, dummy.matrix);
      }

      const pal = tr.isSpruce ? sprucePal : birchPal;
      for (let lf = 0; lf < leavesPerTree; lf++) {
        const a = (lf * 2.39996) + i;
        const fracY = lf / leavesPerTree;
        const r = tr.isSpruce
          ? (1.0 - fracY * 0.78) * (0.6 + ((lf * 17) % 100) / 100 * 1.45)
          : 0.5 + ((lf * 17 + i * 13) % 100) / 100 * 2.2;
        const yOff = tr.isSpruce ? (-1.2 + fracY * 4.2) : ((lf * 31 + i * 7) % 100) / 100 * 2.7;
        dummy.position.set(tr.x + Math.cos(a) * r, tr.h * 0.78 + yOff, tr.z + Math.sin(a) * r);
        dummy.rotation.set(((lf * 19) % 10) * 0.25, a, ((lf * 23) % 10) * 0.22);
        const sc = 0.85 + ((lf * 7) % 10) * 0.08;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        leafInst.setMatrixAt(lIdx, dummy.matrix);
        col.setHex(pal[(lf + i) % pal.length]);
        leafInst.setColorAt(lIdx, col);
        lIdx++;
      }
    }
    trunkInst.instanceMatrix.needsUpdate = true; trunkInst.castShadow = true;
    leafInst.instanceMatrix.needsUpdate = true; if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
    leafInst.castShadow = true;
    this.group.add(trunkInst);
    this.group.add(leafInst);

    // Instanced Evergreen Shrubs & Ornamental Median Grass Bushes (350+ organic clusters in 1 draw call!)
    const bushGeo = new THREE.DodecahedronGeometry(0.42, 1);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0 });
    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, shrubList.length);
    for (let i = 0; i < shrubList.length; i++) {
      const sh = shrubList[i];
      dummy.position.set(sh.x, sh.y + 0.28 * sh.s, sh.z);
      dummy.rotation.set((rng() - 0.5) * 0.2, sh.rot, (rng() - 0.5) * 0.2);
      dummy.scale.set(sh.s * 1.25, sh.s * 0.82, sh.s * 1.15);
      dummy.updateMatrix();
      bushInst.setMatrixAt(i, dummy.matrix);
      col.setHex(i % 2 === 0 ? 0x2a5634 : 0x3b6e3c);
      bushInst.setColorAt(i, col);
    }
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    bushInst.castShadow = true;
    bushInst.receiveShadow = true;
    this.group.add(bushInst);
  }

  // LOAD ALL 4 REAL BEVELED GLB MODELS AND INSTANCE HUNDREDS OF PROPS IN SINGLE DRAW CALLS!
  async _loadAndInstanceGLBAssets() {
    const loader = new GLTFLoader();
    const rng = mulberry32(7802026);

    const [shelterGltf, lampGltf, signalGltf, propsGltf] = await Promise.all([
      loader.loadAsync("/static/models/ets_shelter.glb"),
      loader.loadAsync("/static/models/streetlamp.glb"),
      loader.loadAsync("/static/models/traffic_signal.glb"),
      loader.loadAsync("/static/models/urban_props.glb"),
    ]);

    // Helper: extracts all Mesh primitives from a glTF subtree and creates 1 InstancedMesh per primitive!
    const instanceGLBNode = (node, transforms, castSet = new Set(["darkSteel", "galvSteel", "etsBlue", "hydrantRed", "graniteCurb", "signalYellow"])) => {
      if (!node || !transforms.length) return;
      node.updateWorldMatrix(true, true);
      const dummy = new THREE.Object3D();
      node.traverse((obj) => {
        if (!obj.isMesh) return;
        const mName = obj.material && obj.material.name;
        const mat = (mName && this.mats[mName]) ? this.mats[mName] : obj.material;
        const inst = new THREE.InstancedMesh(obj.geometry, mat, transforms.length);
        for (let i = 0; i < transforms.length; i++) {
          const tf = transforms[i];
          dummy.position.set(tf.x, tf.y, tf.z);
          dummy.rotation.set(tf.rx || 0, tf.ry || 0, tf.rz || 0);
          dummy.scale.set(tf.sx || 1, tf.sy || 1, tf.sz || 1);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.matrixAutoUpdate = false;
        inst.castShadow = castSet.has(mName);
        inst.receiveShadow = mName !== "lampBulb" && mName !== "mapLightbox" && mName !== "shelterGlass";
        this.group.add(inst);
      });
    };

    // 1. 6 Beveled ETS Glass Bus Shelters
    const shelterTfs = BUS_STOPS.map((st) => {
      const x = st.side * 12.1;
      this.contactSpots.push({ x, y: 0.168, z: st.z, sx: 2.6, sz: 6.4 });
      return { x, y: 0.16, z: st.z, ry: st.side < 0 ? Math.PI : 0 };
    });
    instanceGLBNode(shelterGltf.scene, shelterTfs);

    // 2. 34 Beveled Tapered Octagonal Edmonton Streetlamps + Volumetric Soft Light Halos!
    const lampTfs = this.lampZs.map((z) => {
      this.contactSpots.push({ x: 0, y: 0.168, z, sx: 0.9, sz: 0.9 });
      return { x: 0, y: 0.16, z };
    });
    instanceGLBNode(lampGltf.scene, lampTfs);
    this._buildStreetlampVolumetricHalos();

    // 3. 6 Beveled Alberta Cantilevered Traffic Signals + Cycling HDR Lenses!
    const signalTfs = [];
    const intersectionZs = [-240, 80, 420];
    intersectionZs.forEach((iz, idx) => {
      const rMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.04, 0.04), toneMapped: false });
      const yMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.16, 0.03), toneMapped: false });
      const gMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.04, 0.22, 0.08), toneMapped: false });
      this.trafficLights.push({ z: iz, phaseOffset: idx * 7.5, rMat, yMat, gMat });

      for (const side of [-1, 1]) {
        const px = side * 10.35;
        const pz = iz - side * 13.0;
        signalTfs.push({ x: px, y: 0.16, z: pz, ry: side < 0 ? Math.PI : 0 });
        this.contactSpots.push({ x: px, y: 0.168, z: pz, sx: 0.9, sz: 0.9 });

        for (const hx of [px - side * 4.6, px - side * 0.45]) {
          const hy = 0.16 + (hx === px - side * 0.45 ? 3.55 : 5.82);
          const faceZ = pz + side * 0.19;
          const lensGeo = new THREE.CircleGeometry(0.13, 14);
          [{ dy: 0.35, mat: rMat }, { dy: 0.0, mat: yMat }, { dy: -0.35, mat: gMat }].forEach((ln) => {
            const m = new THREE.Mesh(lensGeo, ln.mat);
            m.position.set(hx, hy + ln.dy, faceZ);
            if (side < 0) m.rotation.y = Math.PI;
            this.group.add(m);
          });
        }
      }
    });
    instanceGLBNode(signalGltf.scene, signalTfs);

    // 4. HUNDREDS OF NATURALLY GROUPED BEVELED EDMONTON URBAN PROPS (Zero Grid! Varied Scale/Rotation/Tilt!)
    const bollards = [], hydrants = [], bins = [], bikeRacks = [], planters = [];
    const planterShrubs = [];

    for (let z = -620; z <= 620; z += 18) {
      const inCross = Math.abs(z + 240) < 20 || Math.abs(z - 80) < 20 || Math.abs(z - 420) < 20;
      if (inCross) continue;

      for (const s of [-1, 1]) {
        const nearStop = BUS_STOPS.some((st) => st.side === s && Math.abs(st.z - z) < 12);

        // Clustered sidewalk bollards protecting intersections & pedestrian curbs (~160+!)
        if (!nearStop && (rng() < 0.72 || Math.abs(z + 240) < 28 || Math.abs(z - 80) < 28)) {
          const bx = s * (10.18 + (rng() - 0.5) * 0.08);
          const bz = z + (rng() - 0.5) * 2.5;
          const sc = 0.92 + rng() * 0.16;
          bollards.push({ x: bx, y: 0.16, z: bz, ry: rng() * Math.PI * 2, rx: (rng() - 0.5) * 0.025, sx: sc, sy: sc, sz: sc });
          this.contactSpots.push({ x: bx, y: 0.168, z: bz, sx: 0.42, sz: 0.42 });
        }

        // Edmonton Red Fire Hydrants near corners & mid-blocks (~48!)
        if (!nearStop && rng() < 0.24) {
          const hx = s * (10.45 + rng() * 0.35);
          const hz = z + (rng() - 0.5) * 6.0;
          const sc = 0.94 + rng() * 0.14;
          hydrants.push({ x: hx, y: 0.16, z: hz, ry: (s > 0 ? -Math.PI / 2 : Math.PI / 2) + (rng() - 0.5) * 0.25, sx: sc, sy: sc, sz: sc });
          this.contactSpots.push({ x: hx, y: 0.168, z: hz, sx: 0.65, sz: 0.65 });
        }

        // Edmonton Steel Trash/Recycling Bins grouped near shelters & storefront entries (~65!)
        if (rng() < (nearStop ? 0.85 : 0.32)) {
          const tx = s * (nearStop ? 11.4 : (14.8 + rng() * 2.4));
          const tz = z + (nearStop ? 4.4 : (rng() - 0.5) * 7.0);
          const sc = 0.95 + rng() * 0.12;
          bins.push({ x: tx, y: 0.16, z: tz, ry: (s > 0 ? -Math.PI / 2 : Math.PI / 2) + (rng() - 0.5) * 0.18, sx: sc, sy: sc, sz: sc });
          this.contactSpots.push({ x: tx, y: 0.168, z: tz, sx: 0.95, sz: 0.95 });
        }

        // Galvanized Bike Racks grouped in pairs near shops (~55!)
        if (!nearStop && rng() < 0.26) {
          const rx = s * (14.2 + rng() * 1.6);
          const rz = z + (rng() - 0.5) * 6.0;
          for (let k = 0; k < 2; k++) {
            bikeRacks.push({ x: rx, y: 0.16, z: rz + k * 1.15, ry: Math.PI / 2 + (rng() - 0.5) * 0.12, sx: 1, sy: 1, sz: 1 });
          }
        }

        // Architectural Concrete Planter Boxes along Jasper Ave storefronts (~85!)
        if (!nearStop && rng() < 0.42) {
          const px = s * (15.8 + rng() * 2.2);
          const pz = z + (rng() - 0.5) * 6.5;
          const sc = 0.85 + rng() * 0.30;
          planters.push({ x: px, y: 0.16, z: pz, ry: (rng() - 0.5) * 0.14, sx: sc, sy: sc, sz: sc });
          this.contactSpots.push({ x: px, y: 0.168, z: pz, sx: 1.9 * sc, sz: 1.9 * sc });
          planterShrubs.push({ x: px, y: 0.16 + 0.72 * sc, z: pz, s: sc * 1.15 });
        }
      }
    }

    instanceGLBNode(propsGltf.scene.getObjectByName("SidewalkBollard"), bollards);
    instanceGLBNode(propsGltf.scene.getObjectByName("FireHydrant"),     hydrants);
    instanceGLBNode(propsGltf.scene.getObjectByName("TrashBin"),        bins);
    instanceGLBNode(propsGltf.scene.getObjectByName("BikeRack"),        bikeRacks);
    instanceGLBNode(propsGltf.scene.getObjectByName("PlanterBox"),      planters);

    // Ornamental bushes seated inside every Concrete Planter Box (1 InstancedMesh!)
    if (planterShrubs.length) {
      const dummy = new THREE.Object3D();
      const pGeo = new THREE.DodecahedronGeometry(0.46, 1);
      const pMat = new THREE.MeshStandardMaterial({ color: 0x2f6338, roughness: 0.88, metalness: 0.0 });
      const pInst = new THREE.InstancedMesh(pGeo, pMat, planterShrubs.length);
      planterShrubs.forEach((ps, i) => {
        dummy.position.set(ps.x, ps.y + 0.24 * ps.s, ps.z);
        dummy.rotation.set(0, i * 1.3, 0);
        dummy.scale.set(ps.s * 1.1, ps.s * 0.85, ps.s * 1.1);
        dummy.updateMatrix();
        pInst.setMatrixAt(i, dummy.matrix);
      });
      pInst.instanceMatrix.needsUpdate = true;
      pInst.castShadow = true;
      this.group.add(pInst);
    }

    // Finally batch ALL ~300+ Soft Ground Contact Shadows into ONE SINGLE InstancedMesh (1 draw call!)
    this._buildBatchedContactShadows();
  }

  _buildBatchedContactShadows() {
    if (!this.contactSpots.length) return;
    const tex = createContactShadowTexture();
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.58, depthWrite: false });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const inst = new THREE.InstancedMesh(geo, mat, this.contactSpots.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.contactSpots.length; i++) {
      const c = this.contactSpots[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.scale.set(c.sx, 1, c.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.matrixAutoUpdate = false;
    this.group.add(inst);
  }

  // Soft Volumetric Light Cones hanging beneath every Jasper Ave Streetlamp (1 InstancedMesh!)
  _buildStreetlampVolumetricHalos() {
    const h = 7.6;
    const coneGeo = new THREE.CylinderGeometry(0.22, 3.1, h, 16, 1, true);
    coneGeo.translate(0, -h * 0.5, 0);
    this.lampHaloMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uColor: { value: new THREE.Color(1.0, 0.88, 0.66) },
        uOpacity: { value: 0.085 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          vViewDirW = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        void main() {
          float fres = pow(max(0.0, abs(dot(normalize(vNormalW), normalize(vViewDirW)))), 1.9);
          float fade = smoothstep(0.0, 0.88, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
          float a = fres * fade * uOpacity;
          gl_FragColor = vec4(uColor * a * 1.4, a);
        }
      `,
    });

    const total = this.lampZs.length * 2;
    const inst = new THREE.InstancedMesh(coneGeo, this.lampHaloMat, total);
    const dummy = new THREE.Object3D();
    let k = 0;
    for (const z of this.lampZs) {
      for (const s of [-1, 1]) {
        dummy.position.set(s * 2.45, 8.12, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(k++, dummy.matrix);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.matrixAutoUpdate = false;
    this.lampHaloMesh = inst;
    this.group.add(inst);
  }

  // Two Local Dynamic Streetlamp PointLights that smoothly follow the 2 streetlamps nearest the bus!
  _buildDynamicStreetlampPools() {
    for (let i = 0; i < 2; i++) {
      const pt = new THREE.PointLight(0xffdca6, 16, 28, 1.6);
      pt.position.set(2.45, 7.8, 360 - i * 36);
      this.scene.add(pt);
      this.lampPointLights.push(pt);
    }
  }

  _buildEdmontonSkyline() {
    const batch = new BoxBatcher();
    const facades = [[], [], [], []];
    const dummy = new THREE.Object3D();
    const rng = mulberry32(99102);

    for (let z = -640; z <= 620; z += 26) {
      if (Math.abs(z + 240) < 22 || Math.abs(z - 80) < 22 || Math.abs(z - 420) < 22) continue;
      for (const side of [-1, 1]) {
        const seed = Math.abs(z * 13 + side * 37);
        const v = seed % 4;
        const isTower = v === 0 || v === 2;
        const bw = 18.5, bd = 23.5;
        const bh = isTower ? (26.0 + (seed % 5) * 4.5) : (14.5 + (seed % 3) * 3.0);
        const bx = side * (20.5 + bw / 2);
        facades[v].push({ x: bx, y: bh / 2 + 0.16, z, sx: bw, sy: bh, sz: bd });

        batch.add("cornice",   bx - side * 0.25, bh + 0.35, z, bw + 0.6, 0.52, bd + 0.3);
        batch.add("roofSlate", bx,               bh + 1.4,  z, bw - 2.0, 2.0,  bd - 1.4);
        // Rooftop HVAC & Penthouse Clutter (~140+ units across Edmonton's skyline!)
        batch.add("galvSteel", bx + (rng() - 0.5) * 6, bh + 2.9, z + (rng() - 0.5) * 8, 3.2, 1.3, 2.4);
        batch.add("darkSteel", bx + (rng() - 0.5) * 5, bh + 2.7, z - 4 + rng() * 6, 1.8, 1.0, 1.8);
        if (isTower && seed % 2 === 0) batch.add("neonBlue", bx - side * (bw / 2 + 0.08), bh + 0.15, z, 0.14, 0.24, bd - 0.6);
        batch.add(seed % 2 === 0 ? "awningBlue" : "awningRed", bx - side * (bw / 2 + 0.75), 4.25, z, 1.55, 0.22, bd * 0.72);
        if (seed % 3 === 0) {
          const neonKey = seed % 9 === 0 ? "neonCyan" : seed % 6 === 0 ? "neonBlue" : "neonWarm";
          batch.add(neonKey, bx - side * (bw / 2 + 0.12), 4.95, z, 0.12, 0.34, 4.6);
        }
      }
    }

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let v = 0; v < 4; v++) {
      const list = facades[v];
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(boxGeo, this.facadeMats[v], list.length);
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    }

    batch.build(this.mats, this.group, new Set(["roofSlate"]), new Set(["cornice"]));
  }

  _buildPrecipAndStars() {
    // 1. Rain / Snow Particle Field
    const count = 1600;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 46;
      pos[i * 3 + 1] = Math.random() * 24;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xdce7f5, size: 0.12, transparent: true, opacity: 0.48, depthWrite: false });
    this.precipPoints = new THREE.Points(geo, mat);
    this.precipPoints.frustumCulled = false;
    this.scene.add(this.precipPoints);

    // 2. Crisp Starry Alberta Sky Dome (visible during Winter Snow Night & Rainy Dusk!)
    const starN = 700;
    const sPos = new Float32Array(starN * 3);
    for (let i = 0; i < starN; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.random() * Math.PI * 0.44;
      const R = 310;
      sPos[i * 3]     = Math.sin(ph) * Math.cos(th) * R;
      sPos[i * 3 + 1] = Math.cos(ph) * R;
      sPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * R;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
    this.starPoints = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: 0xe2eeff, size: 1.4, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
    this.scene.add(this.starPoints);
  }

  setWeatherVisuals(preset, quality) {
    const isWet = preset === "rain_dusk" || preset === "winter_snow";
    const isNightish = preset === "winter_snow" || preset === "rain_dusk";
    this.precipMode = preset === "winter_snow" ? "snow" : (preset === "rain_dusk" || preset === "overcast" ? "rain" : "none");

    if (this.asphaltMat) {
      this.asphaltMat.clearcoat = isWet ? 0.94 : (preset === "overcast" ? 0.52 : 0.24);
      this.asphaltMat.clearcoatRoughness = isWet ? 0.08 : 0.28;
      this.asphaltMat.roughness = isWet ? 0.56 : 0.80;
    }
    if (this.reflector && this.reflectorUniforms) {
      const showRefl = quality !== "performance" && (isWet || preset === "overcast");
      this.reflector.visible = showRefl;
      this.reflectorUniforms.uWetness.value = preset === "winter_snow" ? 0.68 : (preset === "rain_dusk" ? 0.58 : 0.26);
    }
    if (this.precipPoints) {
      this.precipPoints.visible = this.precipMode !== "none" && quality !== "performance";
      this.precipPoints.material.size = this.precipMode === "snow" ? 0.20 : 0.11;
      this.precipPoints.material.opacity = this.precipMode === "snow" ? 0.78 : 0.42;
      this.precipPoints.material.color.setHex(this.precipMode === "snow" ? 0xf8fafc : 0xcbd5e1);
    }
    if (this.starPoints) {
      this.starPoints.visible = isNightish;
      this.starPoints.material.opacity = preset === "winter_snow" ? 0.92 : 0.35;
    }
    if (this.lampHaloMesh && this.lampHaloMat) {
      this.lampHaloMesh.visible = isNightish && quality !== "performance";
      this.lampHaloMat.uniforms.uOpacity.value = preset === "winter_snow" ? 0.095 : 0.070;
    }
    for (const pt of this.lampPointLights) {
      pt.intensity = isNightish ? (preset === "winter_snow" ? 22 : 16) : 0;
    }
    for (const fm of this.facadeMats) {
      fm.emissiveIntensity = preset === "winter_snow" ? 1.15 : (preset === "rain_dusk" ? 0.85 : 0.20);
    }
  }

  update(dt, elapsed, busPos) {
    if (this.reflector && this.reflector.visible) {
      this.reflector.position.z = Math.max(-ROAD_HALF + 210, Math.min(ROAD_HALF - 210, busPos.z));
    }
    if (this.starPoints) {
      this.starPoints.position.set(busPos.x, 0, busPos.z);
    }

    // Move our 2 real streetlamp PointLights smoothly to the 2 nearest streetlamps along Jasper Ave!
    if (this.lampZs.length && this.lampPointLights.length >= 2) {
      let best0 = this.lampZs[0], best1 = this.lampZs[1];
      let d0 = Infinity, d1 = Infinity;
      for (const lz of this.lampZs) {
        const d = Math.abs(lz - busPos.z);
        if (d < d0) { d1 = d0; best1 = best0; d0 = d; best0 = lz; }
        else if (d < d1) { d1 = d; best1 = lz; }
      }
      const laneSide = busPos.x >= 0 ? 2.45 : -2.45;
      this.lampPointLights[0].position.set(laneSide, 7.8, best0);
      this.lampPointLights[1].position.set(laneSide, 7.8, best1);
    }

    // Authentic Canadian Traffic Light Cycle (Green 13s -> Amber 3s -> Red 10s)
    const CYCLE = 26.0;
    for (const tl of this.trafficLights) {
      const t = (elapsed + tl.phaseOffset) % CYCLE;
      const isGreen = t < 13.0, isAmber = t >= 13.0 && t < 16.0, isRed = t >= 16.0;
      tl.rMat.color.setRGB(isRed ? 3.2 : 0.16, isRed ? 0.25 : 0.03, isRed ? 0.20 : 0.03);
      tl.yMat.color.setRGB(isAmber ? 3.0 : 0.16, isAmber ? 2.1 : 0.12, isAmber ? 0.18 : 0.02);
      tl.gMat.color.setRGB(isGreen ? 0.22 : 0.03, isGreen ? 3.1 : 0.16, isGreen ? 0.85 : 0.05);
    }

    if (this.precipPoints && this.precipPoints.visible) {
      this.precipPoints.position.set(busPos.x, 0, busPos.z);
      const pos = this.precipPoints.geometry.attributes.position.array;
      const fallSpeed = this.precipMode === "snow" ? 3.8 : 22.0;
      const drift = this.precipMode === "snow" ? Math.sin(elapsed * 1.4) * 1.2 * dt : 0;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] += drift;
        pos[i + 1] -= dt * fallSpeed;
        if (pos[i + 1] < 0) pos[i + 1] = 24.0;
      }
      this.precipPoints.geometry.attributes.position.needsUpdate = true;
    }
  }
}
