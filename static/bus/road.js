// 1:1 BEIJING TONGZHOU (北京通州 · 城市副中心) — Xinhua Street, Dongguan Bridge over the North Grand Canal,
// Protected Green Bike Lanes w/ Beijing Guardrails (京式护栏), Tight Live Beijing Traffic (Cars, Taxis, E-Bikes & Oncoming Bus),
// Real 3D Non-Cardboard Sculpted Tongzhou Buildings, Fresnel Wet Reflections & Volumetric Streetlamp Halos!
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import {
  createAsphaltPBR,
  createBeijingBikeLanePBR,
  createSidewalkPBR,
  createBeijingShelterMapTexture,
  createBeijingStopSignTexture,
  createBeijingEVPlateTexture,
  createMetalScratchesNormal,
  createWoodGrainPBR,
  createBrickConcreteNormal,
  createContactShadowTexture,
} from "./textures.js?v=bj2";

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class BoxBatcher {
  constructor() { this.buckets = new Map(); }
  add(matKey, x, y, z, sx, sy, sz, rotY = 0, rotX = 0) {
    let arr = this.buckets.get(matKey);
    if (!arr) { arr = []; this.buckets.set(matKey, arr); }
    arr.push({ x, y, z, sx, sy, sz, rotY, rotX });
  }
  build(mats, parent, castSet = new Set(), recvSet = new Set()) {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const dummy = new THREE.Object3D();
    for (const [key, list] of this.buckets.entries()) {
      const mat = mats[key];
      if (!mat || !list.length) continue;
      const inst = new THREE.InstancedMesh(unitBox, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(b.rotX || 0, b.rotY || 0, 0);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.matrixAutoUpdate = false;
      inst.castShadow = castSet.has(key);
      inst.receiveShadow = recvSet.has(key);
      parent.add(inst);
    }
  }
}

export const ROAD_LENGTH = 1360;
export const ROAD_HALF = ROAD_LENGTH / 2;

// =========================================================================
// DONGGUAN BRIDGE (东关大桥) OVER NORTH GRAND CANAL (北运河) — SMOOTH ELEVATION PROFILE!
// Canal water cuts across z = -66m .. +66m at y = -1.6m; Bridge climbs cleanly z = -125 .. +125 to y = 4.4m!
// =========================================================================
export const BRIDGE_HALF_LEN = 128.0;
export const BRIDGE_HEIGHT = 4.4;
export const CANAL_HALF_W = 64.0;

export function getRoadElevation(z) {
  const az = Math.abs(z);
  if (az >= BRIDGE_HALF_LEN) return 0.0;
  // Smooth C1 cosine arch deck climbing from 0m to 4.4m over the Grand Canal!
  return BRIDGE_HEIGHT * 0.5 * (1.0 + Math.cos((az / BRIDGE_HALF_LEN) * Math.PI));
}

export function getRoadSlopeDZ(z) {
  // Derivative dy/dz of getRoadElevation(z)
  const az = Math.abs(z);
  if (az >= BRIDGE_HALF_LEN) return 0.0;
  const sgn = z >= 0 ? 1.0 : -1.0;
  return -BRIDGE_HEIGHT * 0.5 * (Math.PI / BRIDGE_HALF_LEN) * Math.sin((az / BRIDGE_HALF_LEN) * Math.PI) * sgn;
}

// Authentic Tongzhou Route 322 Stops along Xinhua Street & Canal Business District!
export const BUS_STOPS = [
  { id: 0, name: "通州北苑 · Beiyuan",       side: 1,  x: 7.45,  z:  360, dir: -1 },
  { id: 1, name: "新华大街 · Xinhua St",     side: 1,  x: 7.45,  z:  180, dir: -1 },
  { id: 2, name: "运河商务区 · Canal CBD",   side: 1,  x: 7.45,  z: -240, dir: -1 },
  { id: 3, name: "东关大桥 · Dongguan Br",   side: -1, x: -7.45, z: -240, dir:  1 },
  { id: 4, name: "西门路口 · Ximen Rd",      side: -1, x: -7.45, z:  180, dir:  1 },
  { id: 5, name: "玉带河西 · Yudaihe W",     side: -1, x: -7.45, z:  360, dir:  1 },
];

export class RoadWorld {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.reflector = null;
    this.reflectorUniforms = null;
    this.canalReflector = null;
    this.trafficLights = [];
    this.lampZs = [];
    this.lampHaloMesh = null;
    this.lampHaloMat = null;
    this.lampPointLights = [];
    this.precipPoints = null;
    this.starPoints = null;
    this.contactSpots = [];

    // Live Tight Beijing Traffic (Cars, Taxis, SUVs, E-Bikes!)
    this.aiCars = [];    // { mesh, x, z, dir, speed, baseSpeed, laneX, halfW, halfL }
    this.aiEBikes = [];  // { mesh, x, z, dir, speed }

    this._buildCalibratedPBRMaterials();
    this._buildTongzhouRoadAndGrandCanalBridge();
    this._buildBeijingBikeLanesAndMarkings();
    this._buildFresnelPlanarWetReflection();
    this._buildTreesAndWillows();
    this._buildPrecipAndStars();
    this._buildDynamicStreetlampPools();

    this.loadPromise = this._loadAllBeijingGLBAssets();
  }

  _buildCalibratedPBRMaterials() {
    this.asphaltPBR = createAsphaltPBR(3, 120);
    const bikePBR = createBeijingBikeLanePBR(48);
    const sidewalkPBR = createSidewalkPBR(2, 140);
    const metalNormal = createMetalScratchesNormal(2, 2);
    const woodPBR = createWoodGrainPBR();
    const brickNormal = createBrickConcreteNormal(3, 4);

    this.asphaltMat = new THREE.MeshPhysicalMaterial({
      map: this.asphaltPBR.map, normalMap: this.asphaltPBR.normalMap, normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: this.asphaltPBR.roughnessMap, roughness: 0.72, metalness: 0.04,
      clearcoat: 0.90, clearcoatRoughness: 0.10, clearcoatRoughnessMap: this.asphaltPBR.roughnessMap,
    });

    this.bikeLaneMat = new THREE.MeshPhysicalMaterial({
      map: bikePBR.map, normalMap: bikePBR.normalMap, normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.62, metalness: 0.04, clearcoat: 0.55, clearcoatRoughness: 0.22,
    });

    this.sidewalkMat = new THREE.MeshPhysicalMaterial({
      map: sidewalkPBR.map, normalMap: sidewalkPBR.normalMap, normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: sidewalkPBR.roughnessMap, roughness: 0.84, metalness: 0.0, clearcoat: 0.28, clearcoatRoughness: 0.34,
    });

    this.mats = {
      graniteCurb:     new THREE.MeshStandardMaterial({ color: 0xa2a6ad, normalMap: sidewalkPBR.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.86, metalness: 0.0 }),
      darkSteel:       new THREE.MeshPhysicalMaterial({ color: 0x1c2532, normalMap: metalNormal, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.31, metalness: 1.0, clearcoat: 0.45, clearcoatRoughness: 0.18, envMapIntensity: 1.35 }),
      galvSteel:       new THREE.MeshPhysicalMaterial({ color: 0xa6b2c0, normalMap: metalNormal, normalScale: new THREE.Vector2(0.42, 0.42), roughness: 0.27, metalness: 1.0, clearcoat: 0.40, clearcoatRoughness: 0.16, envMapIntensity: 1.4 }),
      guardWhite:      new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.24, metalness: 0.24, clearcoat: 0.90, clearcoatRoughness: 0.10 }),
      bptRed:          new THREE.MeshPhysicalMaterial({ color: 0xc8102e, roughness: 0.22, metalness: 0.22, clearcoat: 0.95, clearcoatRoughness: 0.08 }),
      bptBlue:         new THREE.MeshPhysicalMaterial({ color: 0x0b4ea2, roughness: 0.24, metalness: 0.20, clearcoat: 0.90, clearcoatRoughness: 0.10 }),
      bptGold:         new THREE.MeshPhysicalMaterial({ color: 0xd9a844, normalMap: metalNormal, roughness: 0.26, metalness: 0.80, clearcoat: 0.75, clearcoatRoughness: 0.12 }),
      evGreen:         new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 2.2, 0.95), toneMapped: false }),
      woodBench:       new THREE.MeshStandardMaterial({ map: woodPBR.map, normalMap: woodPBR.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.78, metalness: 0.0 }),
      grass:           new THREE.MeshStandardMaterial({ color: 0x2c4e2a, roughness: 0.95, metalness: 0.0 }),
      bark:            new THREE.MeshStandardMaterial({ color: 0x45382e, roughness: 0.93, metalness: 0.0 }),
      shelterGlass:    new THREE.MeshPhysicalMaterial({ color: 0xcbe5ff, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.42, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.5, depthWrite: false }),
      paintWhite:      new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.62, metalness: 0.0 }),
      paintYellow:     new THREE.MeshStandardMaterial({ color: 0xf4b810, roughness: 0.56, metalness: 0.0 }),
      tactileYel:      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.77, metalness: 0.0 }),
      drainIron:       new THREE.MeshStandardMaterial({ color: 0x2a2d33, normalMap: metalNormal, roughness: 0.52, metalness: 0.95 }),
      matteTrim:       new THREE.MeshStandardMaterial({ color: 0x20252d, roughness: 0.85, metalness: 0.05 }),
      beijingStopSign: new THREE.MeshStandardMaterial({ map: createBeijingStopSignTexture(), roughness: 0.34, metalness: 0.12 }),
      beijingPlate:    new THREE.MeshStandardMaterial({ map: createBeijingEVPlateTexture(), roughness: 0.32, metalness: 0.14 }),

      // Real 3D Non-Cardboard Building Materials!
      archConcrete:    new THREE.MeshStandardMaterial({ color: 0xc6c3bc, normalMap: brickNormal, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.84, metalness: 0.0 }),
      archWarmStone:   new THREE.MeshStandardMaterial({ color: 0xc9b498, normalMap: brickNormal, normalScale: new THREE.Vector2(0.65, 0.65), roughness: 0.81, metalness: 0.0 }),
      archBrick:       new THREE.MeshStandardMaterial({ color: 0x945242, normalMap: brickNormal, normalScale: new THREE.Vector2(1.15, 1.15), roughness: 0.88, metalness: 0.0 }),
      archGlassDark:   new THREE.MeshPhysicalMaterial({ color: 0x1a324c, roughness: 0.10, metalness: 0.42, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.5 }),
      archGlassWarm:   new THREE.MeshBasicMaterial({ color: new THREE.Color(1.42, 1.12, 0.68), toneMapped: false }),
      archAlumFin:     new THREE.MeshPhysicalMaterial({ color: 0xb8c2cc, normalMap: metalNormal, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.26, metalness: 1.0, clearcoat: 0.45, envMapIntensity: 1.4 }),
      roofTileGrey:    new THREE.MeshStandardMaterial({ color: 0x3b414c, normalMap: brickNormal, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.74, metalness: 0.06 }),
      heritageCrimson: new THREE.MeshPhysicalMaterial({ color: 0xa61c1e, roughness: 0.30, metalness: 0.10, clearcoat: 0.88, clearcoatRoughness: 0.12 }),
      marbleWhite:     new THREE.MeshPhysicalMaterial({ color: 0xeae7e1, roughness: 0.46, metalness: 0.0, clearcoat: 0.35, clearcoatRoughness: 0.26 }),

      // Emissives (HDR Bloom!)
      lampBulb:        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.2, 1.55), toneMapped: false }),
      mapLightbox:     new THREE.MeshBasicMaterial({ map: createBeijingShelterMapTexture(), color: new THREE.Color(1.08, 1.08, 1.08), toneMapped: false }),
      shopSignRed:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 0.35, 0.30), toneMapped: false }),
      shopSignCyan:    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 1.85, 2.45), toneMapped: false }),
      shopSignGold:    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 1.55, 0.38), toneMapped: false }),
      headlightLens:   new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 2.8, 2.3), toneMapped: false }),
      tailLight:       new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.16, 0.12), toneMapped: false }),

      // AI Vehicle Clearcoat PBR Materials!
      carBodyWhite:    new THREE.MeshPhysicalMaterial({ color: 0xf0f4f8, roughness: 0.19, metalness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.05 }),
      carBodySilver:   new THREE.MeshPhysicalMaterial({ color: 0xadb6c2, roughness: 0.22, metalness: 0.72, clearcoat: 1.0, clearcoatRoughness: 0.06 }),
      carBodyBlack:    new THREE.MeshPhysicalMaterial({ color: 0x141820, roughness: 0.16, metalness: 0.36, clearcoat: 1.0, clearcoatRoughness: 0.05 }),
      taxiYellow:      new THREE.MeshPhysicalMaterial({ color: 0xf0b818, roughness: 0.20, metalness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.06 }),
      taxiGreen:       new THREE.MeshPhysicalMaterial({ color: 0x116b46, roughness: 0.22, metalness: 0.20, clearcoat: 1.0, clearcoatRoughness: 0.06 }),
      ebikeYellow:     new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.26, metalness: 0.14, clearcoat: 0.85, clearcoatRoughness: 0.10 }),
      riderJacket:     new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.86, metalness: 0.0 }),
      sideGlass:       new THREE.MeshPhysicalMaterial({ color: 0x263c52, roughness: 0.05, metalness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.03 }),
      tireRubber:      new THREE.MeshStandardMaterial({ color: 0x191b1f, roughness: 0.90, metalness: 0.0 }),
      alloyRim:        new THREE.MeshPhysicalMaterial({ color: 0xc2cbd6, roughness: 0.24, metalness: 1.0 }),
    };
  }

  // Helper: Builds a continuous deformed ribbon plane along Z following getRoadElevation(z)!
  _makeDeformedRibbon(width, zStart, zEnd, segs, xCenter, yOffset, mat) {
    const len = zEnd - zStart;
    const geo = new THREE.PlaneGeometry(width, len, 1, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = (zStart + zEnd) * 0.5 + pos.getZ(i);
      pos.setY(i, getRoadElevation(z) + yOffset);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(xCenter, 0, (zStart + zEnd) * 0.5);
    mesh.receiveShadow = true;
    return mesh;
  }

  _buildTongzhouRoadAndGrandCanalBridge() {
    // 1. Urban Ground Banks on North & South Sides of the North Grand Canal (gap at z = -66..+66 for the river!)
    const bankMat = new THREE.MeshStandardMaterial({ color: 0x171b22, roughness: 0.96, metalness: 0.0 });
    for (const [z0, z1] of [[-ROAD_HALF - 160, -CANAL_HALF_W], [CANAL_HALF_W, ROAD_HALF + 160]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(420, z1 - z0), bankMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, -0.05, (z0 + z1) * 0.5);
      m.receiveShadow = true;
      this.group.add(m);
    }

    // 2. NORTH GRAND CANAL (北运河 — 132m wide reflective river flowing RIGHT under Dongguan Bridge!)
    const waterBase = new THREE.Mesh(
      new THREE.PlaneGeometry(460, CANAL_HALF_W * 2 + 12),
      new THREE.MeshPhysicalMaterial({ color: 0x0c2438, roughness: 0.14, metalness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.06 })
    );
    waterBase.rotation.x = -Math.PI / 2;
    waterBase.position.set(0, -1.65, 0);
    this.group.add(waterBase);

    // Real-time Planar Water Reflection on the Grand Canal!
    this.canalReflector = new Reflector(new THREE.PlaneGeometry(340, CANAL_HALF_W * 2), {
      clipBias: 0.005, textureWidth: 512, textureHeight: 512, color: 0x5c7fa3,
    });
    this.canalReflector.rotation.x = -Math.PI / 2;
    this.canalReflector.position.set(0, -1.58, 0);
    this.canalReflector.material.transparent = true;
    this.canalReflector.material.opacity = 0.42;
    this.canalReflector.material.depthWrite = false;
    this.group.add(this.canalReflector);

    // Stone Canal Embankment Retaining Walls & Scenic Riverside Promenades + White Marble Railings!
    const bankBatch = new BoxBatcher();
    for (const s of [-1, 1]) {
      const bz = s * (CANAL_HALF_W + 2.0);
      bankBatch.add("graniteCurb", 0, -0.85, bz, 360, 2.1, 4.0);
      bankBatch.add("marbleWhite", 0,  0.55, s * (CANAL_HALF_W + 0.4), 360, 0.95, 0.35);
      // Warm riverside promenade LED strips glowing over the canal!
      bankBatch.add("shopSignGold", 0, 0.12, s * (CANAL_HALF_W + 0.1), 320, 0.14, 0.18);
    }

    // 3. CONTINUOUS DEFORMED 4-LANE MOTOR ROADWAY (climbs seamlessly over Dongguan Bridge!)
    this.group.add(this._makeDeformedRibbon(20.0, -ROAD_HALF - 40, ROAD_HALF + 40, 140, 0, 0.0, this.asphaltMat));

    // 4. PROTECTED EMERALD-GREEN BEIJING BIKE LANES (非机动车道, x = ±11.6, 3.2m wide on BOTH sides, ALSO crossing the bridge!)
    for (const s of [-1, 1]) {
      this.group.add(this._makeDeformedRibbon(3.2, -ROAD_HALF, ROAD_HALF, 140, s * 11.6, 0.014, this.bikeLaneMat));
      // Raised Beijing Sidewalks outside the green bike lanes (x = ±13.3 .. ±21.8)!
      this.group.add(this._makeDeformedRibbon(8.6, -ROAD_HALF, ROAD_HALF, 140, s * 17.6, 0.16, this.sidewalkMat));
      // Raised Granite Curbs flanking the bike lane & sidewalk
      this.group.add(this._makeDeformedRibbon(0.32, -ROAD_HALF, ROAD_HALF, 140, s * 13.35, 0.165, this.mats.graniteCurb));
    }

    // 5. DONGGUAN BRIDGE (东关大桥) ARCHITECTURAL STRUCTURE — Sweeping Illuminated White Steel Arch Ribs, Cables, Piers & Deck Beams!
    // Solid concrete bridge deck underside & pier columns standing in the Grand Canal
    for (let bz = -112; bz <= 112; bz += 16) {
      const yDeck = getRoadElevation(bz);
      const slope = -Math.atan(getRoadSlopeDZ(bz));
      // Tilted along the exact bridge slope & seated cleanly below the asphalt ribbon so ZERO concrete pokes through!
      bankBatch.add("archConcrete", 0, yDeck - 0.72, bz, 36.5, 1.05, 16.4, 0, slope);
      // Glowing cyan/gold Tongzhou bridge deck edge accent strip!
      for (const s of [-1, 1]) {
        bankBatch.add("shopSignGold", s * 18.35, yDeck - 0.28, bz, 0.18, 0.22, 15.8, 0, slope);
        bankBatch.add("marbleWhite",  s * 18.10, yDeck + 0.62, bz, 0.36, 1.15, 16.2, 0, slope); // Bridge outer stone/steel balustrade!
      }
      if (Math.abs(bz) < 62 && Math.abs(bz) % 32 === 0) {
        for (const px of [-14, -5, 5, 14]) {
          bankBatch.add("archConcrete", px, (yDeck - 2.2) * 0.5 - 0.3, bz, 2.2, yDeck + 2.2, 3.2);
        }
      }
    }

    // Iconic Twin Sweeping Steel Arch Ribs Rising 19m Over Dongguan Bridge + Vertical Suspension Hanger Cables!
    const bridgeArchGeo = new THREE.TorusGeometry(58.0, 0.85, 14, 48, Math.PI);
    bridgeArchGeo.rotateY(Math.PI / 2); // Spans along Z from -58 to +58!
    for (const ax of [-13.6, 13.6]) {
      const arch = new THREE.Mesh(bridgeArchGeo, this.mats.guardWhite);
      arch.position.set(ax, 1.8, 0);
      arch.scale.set(1, 0.34, 1); // Graceful 20m tall parabolic sweep!
      arch.castShadow = true;
      this.group.add(arch);

      // Vertical tension cables dropping cleanly from arch rib down to the bridge deck!
      for (let cz = -48; cz <= 48; cz += 8) {
        const archY = 1.8 + Math.sqrt(Math.max(0, 58 * 58 - cz * cz)) * 0.34;
        const deckY = getRoadElevation(cz);
        const h = Math.max(0.5, archY - deckY);
        bankBatch.add("galvSteel", ax, deckY + h * 0.5, cz, 0.14, h, 0.14);
      }
    }
    // Overhead cross-bracing struts tying the twin bridge arches together!
    for (const cz of [-28, -14, 0, 14, 28]) {
      const archY = 1.8 + Math.sqrt(Math.max(0, 58 * 58 - cz * cz)) * 0.34;
      bankBatch.add("guardWhite", 0, archY, cz, 27.6, 0.55, 0.65);
      bankBatch.add("shopSignCyan", 0, archY - 0.35, cz, 24.0, 0.14, 0.18);
    }

    // Scenic Qianhe Xielu Lotus Pedestrian Bridge (千荷泻露桥) visible across the Grand Canal at x = +82m!
    const lotusArch = new THREE.TorusGeometry(62.0, 1.1, 14, 44, Math.PI);
    lotusArch.rotateY(Math.PI / 2);
    for (const tilt of [-0.28, 0.28]) {
      const m = new THREE.Mesh(lotusArch, this.mats.guardWhite);
      m.position.set(86, -0.5, 0);
      m.scale.set(1, 0.28, 1);
      m.rotation.z = tilt;
      this.group.add(m);
    }
    bankBatch.add("shopSignCyan", 86, 1.6, 0, 6.5, 0.35, 130);

    // 6. North & South Tongzhou Roundabout Turnarounds (with Traditional Beijing Archway / Canal Monument!)
    for (const rz of [-ROAD_HALF - 26, ROAD_HALF + 26]) {
      const plaza = new THREE.Mesh(new THREE.CircleGeometry(40, 48), this.asphaltMat);
      plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.002, rz); plaza.receiveShadow = true;
      this.group.add(plaza);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(16.6, 16.8, 0.22, 40), this.mats.graniteCurb);
      rim.position.set(0, 0.11, rz); this.group.add(rim);
      const gr = new THREE.Mesh(new THREE.CylinderGeometry(15.6, 15.6, 0.26, 40), this.mats.grass);
      gr.position.set(0, 0.13, rz); this.group.add(gr);
      // Illuminated Tongzhou Grand Canal Sculptural Ring Monument!
      const mon = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.65, 14, 36), this.mats.bptRed);
      mon.position.set(0, 8.2, rz); this.group.add(mon);
      const mon2 = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.24, 12, 32), this.mats.bptGold);
      mon2.position.set(0, 8.2, rz); mon2.rotation.y = Math.PI / 4; this.group.add(mon2);
      const outer = new THREE.Mesh(new THREE.RingGeometry(39.0, 48.0, 48), this.sidewalkMat);
      outer.rotation.x = -Math.PI / 2; outer.position.set(0, 0.16, rz); this.group.add(outer);
    }

    // Cross-streets at z = -340, +280, +480 (away from the Grand Canal!)
    for (const iz of [-340, 280, 480]) {
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(110, 18.0), this.asphaltMat);
      cross.rotation.x = -Math.PI / 2; cross.position.set(0, 0.004, iz); cross.receiveShadow = true;
      this.group.add(cross);
    }

    bankBatch.build(this.mats, this.group, new Set(["archConcrete", "guardWhite"]), new Set(["archConcrete", "graniteCurb"]));
  }

  _buildBeijingBikeLanesAndMarkings() {
    const batch = new BoxBatcher();
    const isCross = (z) => Math.abs(z + 340) < 18 || Math.abs(z - 280) < 18 || Math.abs(z - 480) < 18;

    // Follow bridge elevation seamlessly for every road marking!
    for (let z = -ROAD_HALF + 16; z <= ROAD_HALF - 16; z += 8.0) {
      if (isCross(z)) continue;
      const y = getRoadElevation(z) + 0.022;
      const slope = -Math.atan(getRoadSlopeDZ(z));

      // Double Yellow Center Divider Lines (Chinese arterial road standard!)
      batch.add("paintYellow", -0.22, y, z, 0.14, 0.005, 8.05, 0, slope);
      batch.add("paintYellow",  0.22, y, z, 0.14, 0.005, 8.05, 0, slope);

      // Dashed White Motor Lane Dividers (separating fast lane & bus/right lane on BOTH sides!)
      if (Math.abs(Math.round(z)) % 16 === 0) {
        batch.add("paintWhite", -5.0, y, z, 0.15, 0.005, 4.0, 0, slope);
        batch.add("paintWhite",  5.0, y, z, 0.15, 0.005, 4.0, 0, slope);
      }
      // Solid White Edge Line separating motor road from green bike lane
      batch.add("paintWhite", -9.75, y, z, 0.16, 0.005, 8.05, 0, slope);
      batch.add("paintWhite",  9.75, y, z, 0.16, 0.005, 8.05, 0, slope);
    }

    // Intersection Crosswalks & Stop Bars (z = -340, +280, +480)
    for (const iz of [-340, 280, 480]) {
      for (const sideZ of [-11.5, 11.5]) {
        for (let x = -9.0; x <= 9.0; x += 1.2) {
          if (Math.abs(x) < 1.0) continue;
          batch.add("paintWhite", x, 0.022, iz + sideZ, 0.55, 0.005, 3.6);
        }
      }
      batch.add("paintWhite",  5.0, 0.022, iz + 15.8, 8.6, 0.005, 0.55);
      batch.add("paintWhite", -5.0, 0.022, iz - 15.8, 8.6, 0.005, 0.55);
    }

    // Beijing Bus Bay Markings + Blue/White 公交站牌 Bus Stop Totems!
    for (const stop of BUS_STOPS) {
      const bx = stop.side * 7.45;
      batch.add("paintYellow", bx - stop.side * 1.9, 0.022, stop.z, 0.20, 0.005, 22.0);
      batch.add("paintYellow", bx, 0.022, stop.z - 11.0, 3.6, 0.005, 0.22);
      batch.add("paintYellow", bx, 0.022, stop.z + 11.0, 3.6, 0.005, 0.22);
      batch.add("tactileYel",  stop.side * 13.75, 0.175, stop.z, 0.42, 0.012, 18.0);

      // Authentic Blue/White Beijing 公交站牌 Bus Stop Sign on the sidewalk!
      const px = stop.side * 14.1;
      const pz = stop.z + (stop.dir < 0 ? -5.8 : 5.8);
      batch.add("galvSteel",       px, 1.82, pz, 0.09, 3.3, 0.09);
      batch.add("beijingStopSign", px, 3.12, pz, 0.48, 0.72, 0.05);
      batch.add("bptRed",          px, 1.72, pz, 0.34, 0.56, 0.08);
      this.contactSpots.push({ x: px, y: 0.17, z: pz, sx: 0.55, sz: 0.55 });
    }

    batch.build(this.mats, this.group);
  }

  // Roughness-Blurred & Schlick-Fresnel Weighted Planar Wet Road Reflection (on the level Xinhua Street banks!)
  _buildFresnelPlanarWetReflection() {
    const wetShader = {
      uniforms: {
        color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
        tRoughness: { value: this.asphaltPBR.roughnessMap }, uWetness: { value: 0.56 },
      },
      vertexShader: `
        uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorldPos;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 color; uniform sampler2D tDiffuse; uniform sampler2D tRoughness; uniform float uWetness;
        varying vec4 vUv; varying vec3 vWorldPos;
        void main() {
          // Fade out smoothly before Dongguan Bridge approach ramp (|z| < 130) so it never clips under the elevated ramp!
          float rampMask = smoothstep(126.0, 142.0, abs(vWorldPos.z));
          if (rampMask <= 0.01) discard;
          vec2 projUv = vUv.xy / max(vUv.w, 0.0001);
          vec2 roadUv = vec2(vWorldPos.x * 0.14, vWorldPos.z * 0.085);
          float rSample = texture2D(tRoughness, roadUv).r;
          float macroWave = 0.5 + 0.5 * sin(vWorldPos.z * 0.043 + sin(vWorldPos.x * 0.27) * 1.4);
          float puddleRough = clamp(rSample * (0.72 + 0.45 * macroWave), 0.06, 0.95);
          float blur = (puddleRough - 0.06) * 0.011;
          vec3 refl = texture2D(tDiffuse, projUv).rgb * 0.40;
          refl += texture2D(tDiffuse, projUv + vec2( blur,  blur * 0.5)).rgb * 0.15;
          refl += texture2D(tDiffuse, projUv + vec2(-blur,  blur * 0.5)).rgb * 0.15;
          refl += texture2D(tDiffuse, projUv + vec2( blur, -blur * 0.5)).rgb * 0.15;
          refl += texture2D(tDiffuse, projUv + vec2(-blur, -blur * 0.5)).rgb * 0.15;
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = 0.14 + 0.86 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.6);
          float wetMask = smoothstep(0.88, 0.14, puddleRough);
          float alpha = clamp(fresnel * (0.18 + 0.82 * wetMask) * uWetness * rampMask, 0.0, 0.60);
          gl_FragColor = vec4(refl * color, alpha);
        }
      `,
    };
    this.reflector = new Reflector(new THREE.PlaneGeometry(20.0, 420), {
      clipBias: 0.004, textureWidth: 512, textureHeight: 512, color: 0x9bb0c8, shader: wetShader,
    });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.set(0, 0.009, 260);
    this.reflector.material.transparent = true;
    this.reflector.material.depthWrite = false;
    this.reflectorUniforms = this.reflector.material.uniforms;
    this.group.add(this.reflector);
  }

  _buildTreesAndWillows() {
    const rng = mulberry32(101100);
    const trunkList = [], shrubList = [];
    for (let z = -625; z <= 625; z += 36) {
      const inCross = Math.abs(z + 340) < 22 || Math.abs(z - 280) < 22 || Math.abs(z - 480) < 22;
      const onBridge = Math.abs(z) < 130;
      if (!inCross && !onBridge) this.lampZs.push(z);
      if (onBridge) continue;

      for (const s of [-1, 1]) {
        const nearStop = BUS_STOPS.some((st) => st.side === s && Math.abs(st.z - z) < 18);
        if (!inCross && !nearStop && rng() < 0.82) {
          // Beijing Chinese Scholar Trees (国槐) & Golden Ginkgo Trees (银杏) lining Xinhua Street!
          const tx = s * (15.4 + rng() * 1.4);
          const tz = z + (rng() - 0.5) * 9.0;
          trunkList.push({ x: tx, z: tz, h: 4.8 + rng() * 2.4, leanX: (rng() - 0.5) * 0.07, leanZ: (rng() - 0.5) * 0.07, isGinkgo: rng() < 0.45 });
          this.contactSpots.push({ x: tx, y: 0.17, z: tz, sx: 3.0, sz: 3.0 });
          for (let sh = 0; sh < 2; sh++) shrubList.push({ x: tx + (rng() - 0.5) * 1.5, y: 0.16, z: tz + (rng() - 0.5) * 4.5, s: 0.55 + rng() * 0.55, rot: rng() * Math.PI * 2 });
        }
      }
    }

    // Scenic Weeping Willows lining BOTH Grand Canal Riverbanks!
    for (const s of [-1, 1]) {
      for (let x = -125; x <= 125; x += 18) {
        if (Math.abs(x) < 24) continue;
        trunkList.push({ x: x + (rng() - 0.5) * 4, z: s * (CANAL_HALF_W + 6.5), h: 5.5 + rng() * 2.0, leanX: 0, leanZ: -s * 0.12, isGinkgo: false });
      }
    }

    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.23, 1, 7);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, this.mats.bark, trunkList.length * 4);
    const leafGeo = new THREE.PlaneGeometry(0.46, 0.34);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, side: THREE.DoubleSide });
    const leavesPerTree = 50;
    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, trunkList.length * leavesPerTree);

    const dummy = new THREE.Object3D(), col = new THREE.Color();
    const ginkgoPal = [0xeab308, 0xf59e0b, 0xca8a04, 0x84cc16, 0xd97706]; // Iconic Beijing Golden Autumn Ginkgo!
    const willowPal = [0x2f6b3a, 0x3b7d42, 0x4a8f48, 0x265c32];
    let tIdx = 0, lIdx = 0;

    for (let i = 0; i < trunkList.length; i++) {
      const tr = trunkList[i];
      dummy.position.set(tr.x, 0.16 + tr.h * 0.5, tr.z);
      dummy.rotation.set(tr.leanX, i * 0.7, tr.leanZ);
      dummy.scale.set(1, tr.h, 1); dummy.updateMatrix();
      trunkInst.setMatrixAt(tIdx++, dummy.matrix);
      for (let b = 0; b < 3; b++) {
        const ang = (b / 3) * Math.PI * 2 + i * 0.5;
        dummy.position.set(tr.x + Math.cos(ang) * 0.65, tr.h * 0.82, tr.z + Math.sin(ang) * 0.65);
        dummy.rotation.set(Math.sin(ang) * 0.55, ang, -Math.cos(ang) * 0.55);
        dummy.scale.set(0.44, 2.0, 0.44); dummy.updateMatrix();
        trunkInst.setMatrixAt(tIdx++, dummy.matrix);
      }
      const pal = tr.isGinkgo ? ginkgoPal : willowPal;
      for (let lf = 0; lf < leavesPerTree; lf++) {
        const a = (lf * 2.39996) + i, r = 0.5 + ((lf * 17 + i * 13) % 100) / 100 * 2.3, yOff = ((lf * 31 + i * 7) % 100) / 100 * 2.8;
        dummy.position.set(tr.x + Math.cos(a) * r, tr.h * 0.78 + yOff, tr.z + Math.sin(a) * r);
        dummy.rotation.set(((lf * 19) % 10) * 0.25, a, ((lf * 23) % 10) * 0.22);
        const sc = 0.88 + ((lf * 7) % 10) * 0.08;
        dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
        leafInst.setMatrixAt(lIdx, dummy.matrix);
        col.setHex(pal[(lf + i) % pal.length]); leafInst.setColorAt(lIdx, col); lIdx++;
      }
    }
    trunkInst.instanceMatrix.needsUpdate = true; trunkInst.castShadow = true;
    leafInst.instanceMatrix.needsUpdate = true; if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true; leafInst.castShadow = true;
    this.group.add(trunkInst); this.group.add(leafInst);

    const bushGeo = new THREE.DodecahedronGeometry(0.42, 1);
    const bushInst = new THREE.InstancedMesh(bushGeo, new THREE.MeshStandardMaterial({ color: 0x2f6338, roughness: 0.88 }), shrubList.length);
    shrubList.forEach((sh, i) => {
      dummy.position.set(sh.x, sh.y + 0.28 * sh.s, sh.z); dummy.rotation.set(0, sh.rot, 0);
      dummy.scale.set(sh.s * 1.25, sh.s * 0.82, sh.s * 1.15); dummy.updateMatrix();
      bushInst.setMatrixAt(i, dummy.matrix);
    });
    bushInst.instanceMatrix.needsUpdate = true; bushInst.castShadow = true;
    this.group.add(bushInst);
  }

  // LOAD ALL 6 BEIJING ENVIRONMENT & TRAFFIC GLB PACKS!
  async _loadAllBeijingGLBAssets() {
    const loader = new GLTFLoader();
    const rng = mulberry32(20260322);

    const [bldgGltf, shelterGltf, lampGltf, signalGltf, propsGltf, vehGltf] = await Promise.all([
      loader.loadAsync("/static/models/beijing_buildings.glb"),
      loader.loadAsync("/static/models/beijing_shelter.glb"),
      loader.loadAsync("/static/models/beijing_streetlamp.glb"),
      loader.loadAsync("/static/models/beijing_signal.glb"),
      loader.loadAsync("/static/models/beijing_props.glb"),
      loader.loadAsync("/static/models/beijing_vehicles.glb"),
    ]);

    const instanceGLBNode = (node, transforms, castSet = new Set(["darkSteel", "galvSteel", "guardWhite", "bptRed", "archConcrete", "archWarmStone", "archBrick", "archAlumFin", "roofTileGrey", "heritageCrimson", "marbleWhite"])) => {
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
        inst.receiveShadow = mName !== "lampBulb" && mName !== "mapLightbox" && mName !== "shelterGlass" && mName !== "archGlassWarm";
        this.group.add(inst);
      });
    };

    // 1. REAL 3D NON-CARDBOARD TONGZHOU BEIJING BUILDINGS LINING XINHUA STREET & CANAL CBD!
    const tfsCBD = [], tfsResi = [], tfsMall = [], tfsHeritage = [];
    for (let z = -620; z <= 620; z += 27) {
      if (Math.abs(z) < CANAL_HALF_W + 24) continue; // Keep North Grand Canal banks wide open & scenic!
      if (Math.abs(z + 340) < 24 || Math.abs(z - 280) < 24 || Math.abs(z - 480) < 24) continue;

      for (const side of [-1, 1]) {
        const bx = side * 31.5; // Right behind the wide Beijing sidewalk (13.3..21.8)!
        const ry = side < 0 ? Math.PI : 0; // Buildings face -X in GLB, so side=+1 faces street, side=-1 rotates PI!
        const sy = 0.88 + rng() * 0.28;
        const tf = { x: bx, y: 0.16, z, ry, sx: 1.0, sy, sz: 1.0 };

        // North bank of Grand Canal (z < -70) = Futuristic Tongzhou Canal Business District (运河商务区)!
        // South bank (z > +70) = Classic Xinhua Street Residential Highrises + Malls + Canal Heritage Pavilions!
        if (Math.abs(z) < CANAL_HALF_W + 52 && side > 0) {
          tfsHeritage.push({ ...tf, sy: 1.0 }); // Iconic Traditional Beijing Canal Pavilion right by the water!
        } else if (z < -80) {
          if (rng() < 0.65) tfsCBD.push(tf);
          else tfsMall.push(tf);
        } else {
          const r = rng();
          if (r < 0.45) tfsResi.push(tf);
          else if (r < 0.78) tfsMall.push(tf);
          else tfsCBD.push(tf);
        }
      }
    }
    instanceGLBNode(bldgGltf.scene.getObjectByName("CanalTower_CBD"),         tfsCBD);
    instanceGLBNode(bldgGltf.scene.getObjectByName("TongzhouResi_Highrise"),  tfsResi);
    instanceGLBNode(bldgGltf.scene.getObjectByName("XinhuaMall_Plaza"),       tfsMall);
    instanceGLBNode(bldgGltf.scene.getObjectByName("CanalHeritage_Pavilion"), tfsHeritage);

    // 2. 6 Beveled Beijing Glass Bus Shelters (placed outside the green bike lane so cyclists pass smoothly!)
    const shelterTfs = BUS_STOPS.map((st) => {
      const x = st.side * 15.6;
      this.contactSpots.push({ x, y: 0.17, z: st.z, sx: 2.6, sz: 6.4 });
      return { x, y: 0.16, z: st.z, ry: st.side < 0 ? Math.PI : 0 };
    });
    instanceGLBNode(shelterGltf.scene, shelterTfs);

    // 3. Beveled Beijing Twin-Arm Streetlamps + Volumetric Halos
    const lampTfs = this.lampZs.map((z) => {
      this.contactSpots.push({ x: 0, y: 0.025, z, sx: 0.9, sz: 0.9 });
      return { x: 0, y: 0.0, z };
    });
    instanceGLBNode(lampGltf.scene, lampTfs);
    this._buildStreetlampVolumetricHalos();

    // 4. 6 Chinese Horizontal Overhead Traffic Signals (z = -340, +280, +480)
    const signalTfs = [];
    [-340, 280, 480].forEach((iz, idx) => {
      const rMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.04, 0.04), toneMapped: false });
      const yMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.16, 0.03), toneMapped: false });
      const gMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.04, 0.22, 0.08), toneMapped: false });
      this.trafficLights.push({ z: iz, phaseOffset: idx * 7.5, rMat, yMat, gMat, isRed: false });

      for (const side of [-1, 1]) {
        const px = side * 13.8;
        const pz = iz - side * 13.0;
        signalTfs.push({ x: px, y: 0.16, z: pz, ry: side < 0 ? Math.PI : 0 });
        const faceZ = pz + side * 0.19;
        const lensGeo = new THREE.CircleGeometry(0.13, 14);
        // Horizontal overhead Chinese signal lenses!
        [{ dx: -0.42, mat: rMat }, { dx: 0.0, mat: yMat }, { dx: 0.42, mat: gMat }].forEach((ln) => {
          const m = new THREE.Mesh(lensGeo, ln.mat);
          m.position.set(px - side * (4.4 + ln.dx), 5.98, faceZ);
          if (side < 0) m.rotation.y = Math.PI;
          this.group.add(m);
        });
      }
    });
    instanceGLBNode(signalGltf.scene, signalTfs);

    // 5. CONTINUOUS ICONIC BEIJING WHITE STEEL GUARDRAILS (京式护栏) SEPARATING BIKE LANES & CENTER MEDIAN + HUNDREDS OF PROPS!
    const guardrails = [], bollards = [], bins = [], bikeRacks = [], planters = [], planterShrubs = [];
    for (let z = -630; z <= 630; z += 3.0) {
      const inCross = Math.abs(z + 340) < 18 || Math.abs(z - 280) < 18 || Math.abs(z - 480) < 18;
      if (inCross) continue;
      const y = getRoadElevation(z);
      const slope = -Math.atan(getRoadSlopeDZ(z));

      // Center median Beijing white-and-gold divider fence (even across the bridge!)
      guardrails.push({ x: 0, y, z, rx: slope });
      // Bike-lane isolation guardrails at x = ±9.95 (opening cleanly at bus stops so buses pull smoothly into bays!)
      for (const s of [-1, 1]) {
        const atBusStop = BUS_STOPS.some((st) => st.side === s && Math.abs(st.z - z) < 14);
        if (!atBusStop) guardrails.push({ x: s * 9.95, y, z, rx: slope });
      }
    }

    for (let z = -610; z <= 610; z += 20) {
      const inCross = Math.abs(z + 340) < 22 || Math.abs(z - 280) < 22 || Math.abs(z - 480) < 22;
      if (inCross || Math.abs(z) < 132) continue;
      for (const s of [-1, 1]) {
        const nearStop = BUS_STOPS.some((st) => st.side === s && Math.abs(st.z - z) < 14);
        if (!nearStop && rng() < 0.70) {
          const bx = s * 13.7;
          bollards.push({ x: bx, y: 0.16, z: z + (rng() - 0.5) * 3, ry: rng() * 6.28 });
          this.contactSpots.push({ x: bx, y: 0.17, z, sx: 0.42, sz: 0.42 });
        }
        if (rng() < (nearStop ? 0.85 : 0.34)) {
          const tx = s * (nearStop ? 14.8 : (17.2 + rng() * 2.0));
          const tz = z + (nearStop ? 4.4 : (rng() - 0.5) * 6);
          bins.push({ x: tx, y: 0.16, z: tz, ry: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
          this.contactSpots.push({ x: tx, y: 0.17, z: tz, sx: 1.0, sz: 0.65 });
        }
        if (!nearStop && rng() < 0.32) {
          const rx = s * (16.6 + rng() * 1.4), rz = z + (rng() - 0.5) * 5;
          for (let k = 0; k < 2; k++) bikeRacks.push({ x: rx, y: 0.16, z: rz + k * 1.15, ry: Math.PI / 2 });
        }
        if (!nearStop && rng() < 0.44) {
          const px = s * (18.4 + rng() * 1.6), pz = z + (rng() - 0.5) * 6, sc = 0.86 + rng() * 0.25;
          planters.push({ x: px, y: 0.16, z: pz, ry: (rng() - 0.5) * 0.12, sx: sc, sy: sc, sz: sc });
          this.contactSpots.push({ x: px, y: 0.17, z: pz, sx: 1.9 * sc, sz: 1.9 * sc });
          planterShrubs.push({ x: px, y: 0.16 + 0.72 * sc, z: pz, s: sc * 1.15 });
        }
      }
    }
    instanceGLBNode(propsGltf.scene.getObjectByName("BeijingGuardrail"), guardrails);
    instanceGLBNode(propsGltf.scene.getObjectByName("SidewalkBollard"),  bollards);
    instanceGLBNode(propsGltf.scene.getObjectByName("SortingBin"),       bins);
    instanceGLBNode(propsGltf.scene.getObjectByName("BikeRack"),         bikeRacks);
    instanceGLBNode(propsGltf.scene.getObjectByName("StonePlanter"),     planters);

    if (planterShrubs.length) {
      const dummy = new THREE.Object3D();
      const pInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.46, 1), new THREE.MeshStandardMaterial({ color: 0x2f6338, roughness: 0.88 }), planterShrubs.length);
      planterShrubs.forEach((ps, i) => {
        dummy.position.set(ps.x, ps.y + 0.24 * ps.s, ps.z); dummy.rotation.set(0, i * 1.3, 0);
        dummy.scale.set(ps.s * 1.1, ps.s * 0.85, ps.s * 1.1); dummy.updateMatrix();
        pInst.setMatrixAt(i, dummy.matrix);
      });
      pInst.instanceMatrix.needsUpdate = true; pInst.castShadow = true;
      this.group.add(pInst);
    }

    // 6. SPAWN TIGHT LIVE BEIJING TRAFFIC (20 Cars/Taxis/SUVs across all 4 lanes + 18 E-Bikes in BOTH green bike lanes!)
    const rebindVeh = (node) => {
      const clone = node.clone(true);
      clone.traverse((obj) => {
        if (obj.isMesh) {
          const mn = obj.material && obj.material.name;
          if (mn && this.mats[mn]) obj.material = this.mats[mn];
          obj.castShadow = mn !== "sideGlass"; obj.receiveShadow = true;
        }
      });
      return clone;
    };

    const carTypes = ["BeijingTaxi", "SedanWhite", "CitySUV", "SedanBlack", "BeijingTaxi"];
    // 4 tight motor lanes: northbound fast (x=+2.6), northbound slow/bus (x=+7.3), southbound fast (x=-2.6), southbound slow (x=-7.3)
    const carSpecs = [
      // Northbound (dir = -1, moving toward -Z along with the player!)
      { laneX: 2.6,  z:  340, dir: -1, spd: 11.5 },
      { laneX: 2.6,  z:  255, dir: -1, spd: 12.2 },
      { laneX: 2.6,  z:  160, dir: -1, spd: 11.8 },
      { laneX: 2.6,  z:   45, dir: -1, spd: 12.5 },
      { laneX: 2.6,  z:  -75, dir: -1, spd: 11.0 },
      { laneX: 2.6,  z: -210, dir: -1, spd: 12.0 },
      { laneX: 2.6,  z: -395, dir: -1, spd: 11.5 },
      { laneX: 7.3,  z:  295, dir: -1, spd: 9.8  },
      { laneX: 7.3,  z:  115, dir: -1, spd: 10.2 },
      { laneX: 7.3,  z: -125, dir: -1, spd: 9.5  },
      { laneX: 7.3,  z: -310, dir: -1, spd: 10.0 },
      // Southbound (dir = +1, oncoming tight Beijing traffic!)
      { laneX: -2.6, z: -480, dir: 1, spd: 12.0 },
      { laneX: -2.6, z: -320, dir: 1, spd: 11.4 },
      { laneX: -2.6, z: -155, dir: 1, spd: 12.2 },
      { laneX: -2.6, z:  -15, dir: 1, spd: 11.8 },
      { laneX: -2.6, z:  140, dir: 1, spd: 12.0 },
      { laneX: -2.6, z:  310, dir: 1, spd: 11.5 },
      { laneX: -7.3, z: -230, dir: 1, spd: 10.2 },
      { laneX: -7.3, z:   55, dir: 1, spd: 9.8  },
      { laneX: -7.3, z:  360, dir: 1, spd: 10.4 },
    ];
    carSpecs.forEach((sp, i) => {
      const src = vehGltf.scene.getObjectByName(carTypes[i % carTypes.length]);
      if (!src) return;
      const mesh = rebindVeh(src);
      this.group.add(mesh);
      this.aiCars.push({ mesh, x: sp.laneX, z: sp.z, dir: sp.dir, speed: sp.spd, baseSpeed: sp.spd, laneX: sp.laneX, halfW: 0.96, halfL: 2.35 });
    });

    // 18 Live Moving Beijing E-Bikes / Delivery Scooters in BOTH Protected Green Bike Lanes (x = ±11.6)!
    const ebikeSrc = vehGltf.scene.getObjectByName("EBike");
    if (ebikeSrc) {
      for (let i = 0; i < 18; i++) {
        const side = i < 9 ? 1 : -1;
        const dir = side > 0 ? -1 : 1;
        const z = -560 + (i % 9) * 135 + (rng() - 0.5) * 28;
        const mesh = rebindVeh(ebikeSrc);
        this.group.add(mesh);
        this.aiEBikes.push({ mesh, x: side * (11.55 + (rng() - 0.5) * 0.8), z, dir, speed: 5.5 + rng() * 2.8 });
      }
    }

    this._buildBatchedContactShadows();
  }

  _buildBatchedContactShadows() {
    if (!this.contactSpots.length) return;
    const mat = new THREE.MeshBasicMaterial({ map: createContactShadowTexture(), transparent: true, opacity: 0.56, depthWrite: false });
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const inst = new THREE.InstancedMesh(geo, mat, this.contactSpots.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.contactSpots.length; i++) {
      const c = this.contactSpots[i];
      dummy.position.set(c.x, c.y, c.z); dummy.scale.set(c.sx, 1, c.sz); dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true; inst.matrixAutoUpdate = false;
    this.group.add(inst);
  }

  _buildStreetlampVolumetricHalos() {
    const h = 7.8, coneGeo = new THREE.CylinderGeometry(0.22, 3.1, h, 16, 1, true);
    coneGeo.translate(0, -h * 0.5, 0);
    this.lampHaloMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
      uniforms: { uColor: { value: new THREE.Color(1.0, 0.88, 0.66) }, uOpacity: { value: 0.08 } },
      vertexShader: `
        varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDirW;
        void main() {
          vUv = uv; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          vViewDirW = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor; uniform float uOpacity;
        varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDirW;
        void main() {
          float fres = pow(max(0.0, abs(dot(normalize(vNormalW), normalize(vViewDirW)))), 1.9);
          float fade = smoothstep(0.0, 0.88, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
          float a = fres * fade * uOpacity;
          gl_FragColor = vec4(uColor * a * 1.4, a);
        }
      `,
    });
    const inst = new THREE.InstancedMesh(coneGeo, this.lampHaloMat, this.lampZs.length * 2);
    const dummy = new THREE.Object3D();
    let k = 0;
    for (const z of this.lampZs) {
      for (const s of [-1, 1]) {
        dummy.position.set(s * 2.55, 8.26, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        inst.setMatrixAt(k++, dummy.matrix);
      }
    }
    inst.instanceMatrix.needsUpdate = true; inst.matrixAutoUpdate = false;
    this.lampHaloMesh = inst; this.group.add(inst);
  }

  _buildDynamicStreetlampPools() {
    for (let i = 0; i < 2; i++) {
      const pt = new THREE.PointLight(0xffdca6, 16, 28, 1.6);
      pt.position.set(2.55, 8.0, 360 - i * 36);
      this.scene.add(pt); this.lampPointLights.push(pt);
    }
  }

  _buildPrecipAndStars() {
    const count = 1500, pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { pos[i * 3] = (Math.random() - 0.5) * 46; pos[i * 3 + 1] = Math.random() * 24; pos[i * 3 + 2] = (Math.random() - 0.5) * 60; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.precipPoints = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xdce7f5, size: 0.11, transparent: true, opacity: 0.42, depthWrite: false }));
    this.precipPoints.frustumCulled = false; this.scene.add(this.precipPoints);

    const starN = 700, sPos = new Float32Array(starN * 3);
    for (let i = 0; i < starN; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.44, R = 310;
      sPos[i * 3] = Math.sin(ph) * Math.cos(th) * R; sPos[i * 3 + 1] = Math.cos(ph) * R; sPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * R;
    }
    const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
    this.starPoints = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: 0xe2eeff, size: 1.4, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
    this.scene.add(this.starPoints);
  }

  setWeatherVisuals(preset, quality) {
    const isWet = preset === "beijing_dusk" || preset === "beijing_night" || preset === "overcast_rain";
    const isNightish = preset === "beijing_night" || preset === "beijing_dusk";
    const isRain = preset === "beijing_dusk" || preset === "overcast_rain";
    if (this.asphaltMat) {
      this.asphaltMat.clearcoat = isWet ? 0.92 : 0.24;
      this.asphaltMat.clearcoatRoughness = isWet ? 0.09 : 0.28;
      this.asphaltMat.roughness = isWet ? 0.56 : 0.80;
    }
    if (this.reflector && this.reflectorUniforms) {
      this.reflector.visible = quality !== "performance" && isWet;
      this.reflectorUniforms.uWetness.value = preset === "beijing_night" ? 0.66 : (preset === "beijing_dusk" ? 0.56 : 0.28);
    }
    if (this.canalReflector) this.canalReflector.visible = quality !== "performance";
    if (this.precipPoints) this.precipPoints.visible = isRain && quality !== "performance";
    if (this.starPoints) { this.starPoints.visible = isNightish; this.starPoints.material.opacity = preset === "beijing_night" ? 0.92 : 0.35; }
    if (this.lampHaloMesh && this.lampHaloMat) { this.lampHaloMesh.visible = isNightish && quality !== "performance"; this.lampHaloMat.uniforms.uOpacity.value = preset === "beijing_night" ? 0.095 : 0.068; }
    for (const pt of this.lampPointLights) pt.intensity = isNightish ? (preset === "beijing_night" ? 22 : 16) : 0;
  }

  update(dt, elapsed, busPos) {
    if (this.reflector && this.reflector.visible) {
      // Snap reflector cleanly onto the bank the bus is currently on!
      this.reflector.position.z = busPos.z >= 0 ? Math.max(145, Math.min(ROAD_HALF - 210, busPos.z)) : Math.min(-145, Math.max(-ROAD_HALF + 210, busPos.z));
    }
    if (this.starPoints) this.starPoints.position.set(busPos.x, 0, busPos.z);

    if (this.lampZs.length && this.lampPointLights.length >= 2) {
      let best0 = this.lampZs[0], best1 = this.lampZs[1], d0 = Infinity, d1 = Infinity;
      for (const lz of this.lampZs) {
        const d = Math.abs(lz - busPos.z);
        if (d < d0) { d1 = d0; best1 = best0; d0 = d; best0 = lz; }
        else if (d < d1) { d1 = d; best1 = lz; }
      }
      const laneSide = busPos.x >= 0 ? 2.55 : -2.55;
      this.lampPointLights[0].position.set(laneSide, 8.0, best0);
      this.lampPointLights[1].position.set(laneSide, 8.0, best1);
    }

    // Cycle Traffic Lights
    const CYCLE = 26.0;
    for (const tl of this.trafficLights) {
      const t = (elapsed + tl.phaseOffset) % CYCLE;
      const isGreen = t < 13.0, isAmber = t >= 13.0 && t < 16.0, isRed = t >= 16.0;
      tl.isRed = isRed || isAmber;
      tl.rMat.color.setRGB(isRed ? 3.2 : 0.16, isRed ? 0.25 : 0.03, isRed ? 0.20 : 0.03);
      tl.yMat.color.setRGB(isAmber ? 3.0 : 0.16, isAmber ? 2.1 : 0.12, isAmber ? 0.18 : 0.02);
      tl.gMat.color.setRGB(isGreen ? 0.22 : 0.03, isGreen ? 3.1 : 0.16, isGreen ? 0.85 : 0.05);
    }

    // UPDATE LIVE TIGHT BEIJING MOTOR TRAFFIC (obeys red lights, yields to player bus & cars ahead, climbs Dongguan Bridge!)
    for (let i = 0; i < this.aiCars.length; i++) {
      const car = this.aiCars[i];
      let targetSpd = car.baseSpeed;

      // Check red traffic lights ahead
      for (const tl of this.trafficLights) {
        if (!tl.isRed) continue;
        const stopZ = tl.z - car.dir * 16.5;
        const distToStop = (stopZ - car.z) * car.dir;
        if (distToStop > 0.5 && distToStop < 18.0) { targetSpd = Math.min(targetSpd, Math.max(0, (distToStop - 2.0) * 0.65)); }
      }
      // Check player bus directly ahead in same lane!
      if (Math.abs(busPos.x - car.x) < 2.35) {
        const distToBus = (busPos.z - car.z) * car.dir - 8.8;
        if (distToBus > -1.0 && distToBus < 18.0) targetSpd = Math.min(targetSpd, Math.max(0, distToBus * 0.75));
      }
      // Check other AI cars ahead in same lane
      for (let j = 0; j < this.aiCars.length; j++) {
        if (i === j) continue;
        const o = this.aiCars[j];
        if (o.dir !== car.dir || Math.abs(o.x - car.x) > 1.5) continue;
        const gap = (o.z - car.z) * car.dir - 6.8;
        if (gap > -1.0 && gap < 14.0) targetSpd = Math.min(targetSpd, Math.max(0, gap * 0.85));
      }

      car.speed += (targetSpd - car.speed) * Math.min(1, dt * 4.5);
      car.z += car.dir * car.speed * dt;
      if (car.dir < 0 && car.z < -ROAD_HALF + 20) car.z = ROAD_HALF - 20;
      if (car.dir > 0 && car.z >  ROAD_HALF - 20) car.z = -ROAD_HALF + 20;

      const y = getRoadElevation(car.z);
      const pitch = Math.atan(getRoadSlopeDZ(car.z)) * (car.dir < 0 ? -1 : 1);
      car.mesh.position.set(car.x, y, car.z);
      car.mesh.rotation.order = "YXZ";
      car.mesh.rotation.y = car.dir < 0 ? 0 : Math.PI;
      car.mesh.rotation.x = pitch;
    }

    // UPDATE 18 LIVE BEIJING E-BIKES IN BOTH PROTECTED GREEN BIKE LANES (crossing Dongguan Bridge too!)
    for (const eb of this.aiEBikes) {
      eb.z += eb.dir * eb.speed * dt;
      if (eb.dir < 0 && eb.z < -ROAD_HALF + 20) eb.z = ROAD_HALF - 20;
      if (eb.dir > 0 && eb.z >  ROAD_HALF - 20) eb.z = -ROAD_HALF + 20;
      const y = getRoadElevation(eb.z);
      const pitch = Math.atan(getRoadSlopeDZ(eb.z)) * (eb.dir < 0 ? -1 : 1);
      eb.mesh.position.set(eb.x, y, eb.z);
      eb.mesh.rotation.order = "YXZ";
      eb.mesh.rotation.y = eb.dir < 0 ? 0 : Math.PI;
      eb.mesh.rotation.x = pitch;
    }

    if (this.precipPoints && this.precipPoints.visible) {
      this.precipPoints.position.set(busPos.x, busPos.y || 0, busPos.z);
      const pos = this.precipPoints.geometry.attributes.position.array;
      for (let i = 0; i < pos.length; i += 3) { pos[i + 1] -= dt * 22.0; if (pos[i + 1] < 0) pos[i + 1] = 24.0; }
      this.precipPoints.geometry.attributes.position.needsUpdate = true;
    }
  }
}
