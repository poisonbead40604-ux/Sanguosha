// MULTI-ROAD BEIJING TONGZHOU CITY MAP (1,160m × 1,100m · 北运河 3×2 City Network!)
// North Grand Canal (x = -54..+54) crossed by 3 Named Road Bridges (耿庄桥, 东关大桥, 玉带河大桥) + 千荷泻露桥,
// Connected by 2 North-South Boulevards (滨河西路 & 水仙西路/芙蓉路), Tight 3.05m Bus-Fit Lanes,
// Protected Green Bike Lanes + 京式护栏, K2 百合湾小区, 武夷花园, 燃灯塔, 运河商务区 & Multi-Road AI Traffic!
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import {
  ROAD_NET,
  BRIDGES,
  LANDMARKS,
  BUS_ROUTES,
} from "./routes.js?v=bj3";
import {
  createAsphaltPBR,
  createBeijingBikeLanePBR,
  createSidewalkPBR,
  createBeijingShelterMapTexture,
  createBeijingStopSignTexture,
  createBridgeGantrySignTexture,
  createCommunitySignTexture,
  createMetalScratchesNormal,
  createWoodGrainPBR,
  createBrickConcreteNormal,
  createContactShadowTexture,
} from "./textures.js?v=bj3";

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
  add(matKey, x, y, z, sx, sy, sz, rotY = 0, rotX = 0, rotZ = 0) {
    let arr = this.buckets.get(matKey);
    if (!arr) { arr = []; this.buckets.set(matKey, arr); }
    arr.push({ x, y, z, sx, sy, sz, rotY, rotX, rotZ });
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
        dummy.rotation.set(b.rotX || 0, b.rotY || 0, b.rotZ || 0);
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

// =========================================================================
// MULTI-BRIDGE ELEVATION, SLOPE & ROAD-NETWORK CONTAINMENT HELPERS
// =========================================================================
const ROAD_BRIDGES = BRIDGES.filter((b) => !b.pedestrianOnly);

export function getActiveBridge(x, z) {
  const ax = Math.abs(x);
  if (ax > ROAD_NET.BRIDGE_HALF_SPAN + 10) return null;
  for (const br of ROAD_BRIDGES) {
    if (Math.abs(z - br.z) < 16) return br;
  }
  return null;
}

export function getRoadElevation(x, z) {
  const ax = Math.abs(x);
  if (ax >= ROAD_NET.BRIDGE_HALF_SPAN) return 0.0;
  for (const br of ROAD_BRIDGES) {
    if (Math.abs(z - br.z) < 18) {
      return br.height * 0.5 * (1.0 + Math.cos((ax / ROAD_NET.BRIDGE_HALF_SPAN) * Math.PI));
    }
  }
  return 0.0;
}

export function getRoadSlope(x, z) {
  const ax = Math.abs(x);
  if (ax >= ROAD_NET.BRIDGE_HALF_SPAN) return { dX: 0.0, dZ: 0.0 };
  for (const br of ROAD_BRIDGES) {
    if (Math.abs(z - br.z) < 18) {
      const sgn = x >= 0 ? 1.0 : -1.0;
      const dX = -br.height * 0.5 * (Math.PI / ROAD_NET.BRIDGE_HALF_SPAN) * Math.sin((ax / ROAD_NET.BRIDGE_HALF_SPAN) * Math.PI) * sgn;
      return { dX, dZ: 0.0 };
    }
  }
  return { dX: 0.0, dZ: 0.0 };
}

// Keeps the bus cleanly inside the 3x2 Beijing Tongzhou road grid (tight 6.3m half-width carriageway!)
// while opening smoothly through all 6 4-way intersections and turnaround plazas at all 10 road ends!
export function clampToRoadNetwork(x, z) {
  // Check turnaround plazas at road ends
  for (const rz of ROAD_NET.EW_ZS) {
    for (const ex of [ROAD_NET.EW_MIN_X, ROAD_NET.EW_MAX_X]) {
      if (Math.hypot(x - ex, z - rz) <= 22.0) return { x, z, bumped: false };
    }
  }
  for (const rx of ROAD_NET.NS_XS) {
    for (const ez of [ROAD_NET.NS_MIN_Z, ROAD_NET.NS_MAX_Z]) {
      if (Math.hypot(x - rx, z - ez) <= 22.0) return { x, z, bumped: false };
    }
  }

  // Check if inside any of the 6 major 4-way intersections (open turning box!)
  for (const rx of ROAD_NET.NS_XS) {
    for (const rz of ROAD_NET.EW_ZS) {
      if (Math.abs(x - rx) <= 13.5 && Math.abs(z - rz) <= 13.5) {
        return { x, z, bumped: false };
      }
    }
  }

  // Tight Beijing guardrail half-limit (guardrail sits at 6.48m, bus half-width is 1.275m -> safe center limit = 5.15m!)
  const MAX_LAT = 5.15;

  // Find nearest EW road and nearest NS road
  let bestEW = ROAD_NET.EW_ZS[0], minEW = Infinity;
  for (const rz of ROAD_NET.EW_ZS) {
    const d = Math.abs(z - rz);
    if (d < minEW) { minEW = d; bestEW = rz; }
  }
  let bestNS = ROAD_NET.NS_XS[0], minNS = Infinity;
  for (const rx of ROAD_NET.NS_XS) {
    const d = Math.abs(x - rx);
    if (d < minNS) { minNS = d; bestNS = rx; }
  }

  const onEW = minEW <= MAX_LAT && x >= ROAD_NET.EW_MIN_X - 18 && x <= ROAD_NET.EW_MAX_X + 18;
  const onNS = minNS <= MAX_LAT && z >= ROAD_NET.NS_MIN_Z - 18 && z <= ROAD_NET.NS_MAX_Z + 18;
  if (onEW || onNS) return { x, z, bumped: false };

  // Gently clamp back onto the nearest road corridor
  let nx = x, nz = z;
  if (minEW <= minNS) {
    nz = bestEW + Math.sign(z - bestEW || 1) * MAX_LAT;
    nx = Math.max(ROAD_NET.EW_MIN_X - 16, Math.min(ROAD_NET.EW_MAX_X + 16, x));
  } else {
    nx = bestNS + Math.sign(x - bestNS || 1) * MAX_LAT;
    nz = Math.max(ROAD_NET.NS_MIN_Z - 16, Math.min(ROAD_NET.NS_MAX_Z + 16, z));
  }
  return { x: nx, z: nz, bumped: true };
}

export class RoadWorld {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.reflector = null;
    this.reflectorUniforms = null;
    this.canalReflector = null;
    this.trafficLights = [];
    this.lampSpots = [];
    this.lampHaloMesh = null;
    this.lampHaloMat = null;
    this.lampPointLights = [];
    this.precipPoints = null;
    this.starPoints = null;

    this.aiCars = [];   // Multi-road cars, taxis, SUVs & AI buses!
    this.aiEBikes = []; // Protected green bike-lane riders!

    this._buildCalibratedPBRMaterials();
    this._buildTongzhouRoadGridAndCanals();
    this._buildAllFourNamedBridges();
    this._buildWetReflectionsAndGrandCanalWater();
    this._buildWeatherParticlesAndStars();
    this._loadAndInstanceTongzhouCity();
  }

  _buildCalibratedPBRMaterials() {
    const asphaltEW = createAsphaltPBR(3, 62);
    const asphaltNS = createAsphaltPBR(3, 58);
    const asphaltSq = createAsphaltPBR(2, 2);
    const bikePBR   = createBeijingBikeLanePBR(34);
    const sidewalk  = createSidewalkPBR(2, 60);
    const metalNorm = createMetalScratchesNormal(2, 2);
    const woodPBR   = createWoodGrainPBR();
    const brickNorm = createBrickConcreteNormal(4, 4);
    const mapTex    = createBeijingShelterMapTexture();
    const stopTex   = createBeijingStopSignTexture();

    this.asphaltEWMat = new THREE.MeshStandardMaterial({
      map: asphaltEW.map, normalMap: asphaltEW.normalMap, normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: asphaltEW.roughnessMap, roughness: 0.72, metalness: 0.04, envMapIntensity: 1.05,
    });
    this.asphaltNSMat = new THREE.MeshStandardMaterial({
      map: asphaltNS.map, normalMap: asphaltNS.normalMap, normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: asphaltNS.roughnessMap, roughness: 0.72, metalness: 0.04, envMapIntensity: 1.05,
    });
    this.asphaltSqMat = new THREE.MeshStandardMaterial({
      map: asphaltSq.map, normalMap: asphaltSq.normalMap, normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: asphaltSq.roughnessMap, roughness: 0.74, metalness: 0.04, envMapIntensity: 1.0,
    });
    this.bikeLaneMat = new THREE.MeshStandardMaterial({
      map: bikePBR.map, normalMap: bikePBR.normalMap, normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.68, metalness: 0.04,
    });
    this.sidewalkMat = new THREE.MeshStandardMaterial({
      map: sidewalk.map, normalMap: sidewalk.normalMap, normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: sidewalk.roughnessMap, roughness: 0.84, metalness: 0.02,
    });
    this.contactShadowTex = createContactShadowTexture();

    this.m = {
      curb:           new THREE.MeshStandardMaterial({ color: 0xb0b8c2, normalMap: brickNorm, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.88, metalness: 0.02 }),
      ground:         new THREE.MeshStandardMaterial({ color: 0x1d2b24, roughness: 0.96, metalness: 0.0 }),
      canalBank:      new THREE.MeshStandardMaterial({ color: 0x767f8a, normalMap: brickNorm, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.86, metalness: 0.02 }),
      canalBed:       new THREE.MeshStandardMaterial({ color: 0x0a1c2e, roughness: 0.92, metalness: 0.0 }),
      lineYellow:     new THREE.MeshStandardMaterial({ color: 0xf4b41a, roughness: 0.62, metalness: 0.02 }),
      lineWhite:      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.60, metalness: 0.02 }),
      busLaneRed:     new THREE.MeshStandardMaterial({ color: 0x8a2430, roughness: 0.72, metalness: 0.02 }),
      beijingFence:   new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.24, metalness: 0.35, clearcoat: 0.75, clearcoatRoughness: 0.14 }),
      bridgeSteel:    new THREE.MeshPhysicalMaterial({ color: 0xeaf1f8, normalMap: metalNorm, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.22, metalness: 0.72, clearcoat: 0.85, clearcoatRoughness: 0.10 }),
      bridgeBlueSteel:new THREE.MeshPhysicalMaterial({ color: 0x0284c7, normalMap: metalNorm, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.26, metalness: 0.68, clearcoat: 0.85, clearcoatRoughness: 0.12 }),
      bridgeConcrete: new THREE.MeshStandardMaterial({ color: 0x8b95a3, normalMap: brickNorm, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.88, metalness: 0.04 }),
      bridgeCable:    new THREE.MeshStandardMaterial({ color: 0xdbe6f2, roughness: 0.35, metalness: 0.88 }),
      bridgeLedCyan:  new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.85, 2.85), toneMapped: false }),
      bridgeLedGold:  new THREE.MeshBasicMaterial({ color: new THREE.Color(2.75, 1.95, 0.65), toneMapped: false }),
      bridgeLedLotus: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.40, 1.45, 2.25), toneMapped: false }),

      darkSteel:      new THREE.MeshPhysicalMaterial({ color: 0x262e39, normalMap: metalNorm, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.34, metalness: 1.0, clearcoat: 0.32, clearcoatRoughness: 0.22 }),
      alumSilver:     new THREE.MeshPhysicalMaterial({ color: 0xc2ccd8, normalMap: metalNorm, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.24, metalness: 1.0, clearcoat: 0.45, clearcoatRoughness: 0.15 }),
      woodBench:      new THREE.MeshStandardMaterial({ map: woodPBR.map, normalMap: woodPBR.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.84, metalness: 0.0 }),
      shelterGlass:   new THREE.MeshPhysicalMaterial({ color: 0x99d0f2, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.34, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.45 }),
      shelterPoster:  new THREE.MeshBasicMaterial({ map: mapTex, color: new THREE.Color(1.12, 1.12, 1.12), toneMapped: false }),
      stopSignFace:   new THREE.MeshBasicMaterial({ map: stopTex, color: new THREE.Color(1.06, 1.06, 1.06), toneMapped: false }),
      bptRed:         new THREE.MeshPhysicalMaterial({ color: 0xc8102e, roughness: 0.20, metalness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.06 }),
      bptGold:        new THREE.MeshPhysicalMaterial({ color: 0xd9a844, normalMap: metalNorm, roughness: 0.24, metalness: 0.72, clearcoat: 0.85 }),
      lampGlow:       new THREE.MeshBasicMaterial({ color: new THREE.Color(3.1, 2.35, 1.25), toneMapped: false }),
      lampOff:        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.2 }),

      archConcrete:    new THREE.MeshStandardMaterial({ color: 0x9ca5b2, normalMap: brickNorm, normalScale: new THREE.Vector2(0.75, 0.75), roughness: 0.86, metalness: 0.04 }),
      archWarmStone:   new THREE.MeshStandardMaterial({ color: 0xc7bba9, normalMap: brickNorm, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.88, metalness: 0.02 }),
      archBrick:       new THREE.MeshStandardMaterial({ color: 0x9e634c, normalMap: brickNorm, normalScale: new THREE.Vector2(1.05, 1.05), roughness: 0.90, metalness: 0.02 }),
      archAlumFin:     new THREE.MeshPhysicalMaterial({ color: 0xbec9d6, normalMap: metalNorm, roughness: 0.28, metalness: 0.92, clearcoat: 0.4 }),
      archGlassDark:   new THREE.MeshPhysicalMaterial({ color: 0x162940, roughness: 0.06, metalness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.75 }),
      archGlassWarm:   new THREE.MeshBasicMaterial({ color: new THREE.Color(1.42, 1.16, 0.72), toneMapped: false }),
      heritageCrimson: new THREE.MeshPhysicalMaterial({ color: 0x9e1b22, roughness: 0.34, metalness: 0.14, clearcoat: 0.65, clearcoatRoughness: 0.18 }),
      roofTileGrey:    new THREE.MeshStandardMaterial({ color: 0x454d58, normalMap: brickNorm, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.88, metalness: 0.05 }),
      marbleWhite:     new THREE.MeshStandardMaterial({ color: 0xe6eaef, normalMap: brickNorm, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.58, metalness: 0.04 }),
      shopSignRed:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.35, 0.28), toneMapped: false }),
      shopSignGold:    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.85, 0.42), toneMapped: false }),
      shopSignCyan:    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 2.0, 2.4), toneMapped: false }),

      carTaxiGreen:   new THREE.MeshPhysicalMaterial({ color: 0x15803d, roughness: 0.18, metalness: 0.30, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.4 }),
      carTaxiGold:    new THREE.MeshPhysicalMaterial({ color: 0xeab308, roughness: 0.20, metalness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.05 }),
      carBodySilver:  new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, roughness: 0.20, metalness: 0.72, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.5 }),
      carBodyBlack:   new THREE.MeshPhysicalMaterial({ color: 0x141922, roughness: 0.16, metalness: 0.42, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.5 }),
      carBodyBlue:    new THREE.MeshPhysicalMaterial({ color: 0x1d4ed8, roughness: 0.18, metalness: 0.50, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.45 }),
      carBodyWhite:   new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.18, metalness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.3 }),
      carGlass:       new THREE.MeshPhysicalMaterial({ color: 0x1b2b3d, roughness: 0.05, metalness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.5 }),
      carHead:        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.6, 2.1), toneMapped: false }),
      carTail:        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.18, 0.12), toneMapped: false }),
      tireRubber:     new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.90, metalness: 0.0 }),
      alloyRim:       new THREE.MeshPhysicalMaterial({ color: 0xc2cbd6, roughness: 0.24, metalness: 1.0, clearcoat: 0.4 }),
      ebikeBlue:      new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.24, metalness: 0.22, clearcoat: 0.9 }),
      ebikeYellow:    new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.24, metalness: 0.18, clearcoat: 0.9 }),
      helmetGlow:     new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.8, 2.2), toneMapped: false }),
      parkGrass:      new THREE.MeshStandardMaterial({ color: 0x264430, roughness: 0.94, metalness: 0.0 }),
      bark:           new THREE.MeshStandardMaterial({ color: 0x4b3f35, roughness: 0.93, metalness: 0.0 }),
      foliage:        new THREE.MeshStandardMaterial({ color: 0x2f5a38, roughness: 0.85, metalness: 0.0 }),
      willow:         new THREE.MeshStandardMaterial({ color: 0x416e3a, roughness: 0.86, metalness: 0.0 }),
      binBody:        new THREE.MeshPhysicalMaterial({ color: 0x2563eb, roughness: 0.34, metalness: 0.45, clearcoat: 0.4 }),
      sigHousing:     new THREE.MeshStandardMaterial({ color: 0x161a21, roughness: 0.56, metalness: 0.42 }),
      sigLensOff:     new THREE.MeshStandardMaterial({ color: 0x12161c, roughness: 0.4, metalness: 0.1 }),
    };
  }

  _buildTongzhouRoadGridAndCanals() {
    const batch = new BoxBatcher();
    const RW = ROAD_NET.ROAD_HALF_W;      // 6.30m (2 tight 3.05m lanes per side + 0.20m center)
    const GW = ROAD_NET.GUARDRAIL_OFFSET; // 6.48m
    const BW = ROAD_NET.BIKE_LANE_W;      // 2.35m
    const SW_IN = ROAD_NET.SIDEWALK_INNER;
    const SW_OUT = ROAD_NET.SIDEWALK_OUTER;
    const CANAL_HW = ROAD_NET.CANAL_HALF_W; // 54m

    // 1. Wide City Ground Planes (West & East of the North Grand Canal so the canal channel sits recessed at y = -2.4!)
    const westGnd = new THREE.Mesh(new THREE.PlaneGeometry(720, 1450), this.m.ground);
    westGnd.rotation.x = -Math.PI / 2; westGnd.position.set(-CANAL_HW - 360, -0.06, 0); westGnd.receiveShadow = true;
    this.group.add(westGnd);

    const eastGnd = new THREE.Mesh(new THREE.PlaneGeometry(720, 1450), this.m.ground);
    eastGnd.rotation.x = -Math.PI / 2; eastGnd.position.set(CANAL_HW + 360, -0.06, 0); eastGnd.receiveShadow = true;
    this.group.add(eastGnd);

    // Canal Bed + Stone Embankments + Riverside Greenway Strips along x = ±54m!
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(CANAL_HW * 2 + 12, 1450), this.m.canalBed);
    bed.rotation.x = -Math.PI / 2; bed.position.set(0, -2.55, 0); this.group.add(bed);
    for (const s of [-1, 1]) {
      batch.add("canalBank", s * (CANAL_HW + 2.2), -1.0, 0, 4.4, 2.7, 1360);
      batch.add("marbleWhite", s * (CANAL_HW + 0.5), 0.72, 0, 0.35, 0.78, 1360);
      const park = new THREE.Mesh(new THREE.PlaneGeometry(36, 1320), this.m.parkGrass);
      park.rotation.x = -Math.PI / 2; park.position.set(s * (CANAL_HW + 22), -0.03, 0); park.receiveShadow = true;
      this.group.add(park);
    }

    // 2. THREE EAST-WEST ARTERIALS (z = -360, 0, +360) — flat West & East approaches outside bridge span!
    const addEWRoadSegment = (rz, x0, x1) => {
      const len = x1 - x0, cx = (x0 + x1) * 0.5;
      if (len <= 1) return;
      // Tight 12.6m motor carriageway
      const road = new THREE.Mesh(new THREE.PlaneGeometry(len, RW * 2), this.asphaltEWMat);
      road.rotation.x = -Math.PI / 2; road.position.set(cx, 0.0, rz); road.receiveShadow = true;
      this.group.add(road);

      // Emerald-Green Protected Bike Lanes + Granite Sidewalks + Curbs on North & South edges
      for (const s of [-1, 1]) {
        const bk = new THREE.Mesh(new THREE.PlaneGeometry(BW, len), this.bikeLaneMat);
        bk.rotation.x = -Math.PI / 2; bk.rotation.z = Math.PI / 2;
        bk.position.set(cx, 0.015, rz + s * (GW + BW * 0.5 + 0.12)); bk.receiveShadow = true;
        this.group.add(bk);

        const sw = new THREE.Mesh(new THREE.PlaneGeometry(SW_OUT - SW_IN, len), this.sidewalkMat);
        sw.rotation.x = -Math.PI / 2; sw.rotation.z = Math.PI / 2;
        sw.position.set(cx, 0.14, rz + s * ((SW_IN + SW_OUT) * 0.5)); sw.receiveShadow = true;
        this.group.add(sw);

        batch.add("curb", cx, 0.08, rz + s * (SW_IN + 0.10), len, 0.16, 0.24);

        // White Beijing Steel Bike-Lane Guardrail (京式护栏) — broken cleanly at intersections!
        for (let gx = x0 + 6; gx <= x1 - 6; gx += 12) {
          if (Math.abs(gx + 260) < 16 || Math.abs(gx - 260) < 16) continue;
          batch.add("beijingFence", gx, 0.44, rz + s * GW, 10.6, 0.07, 0.06);
          batch.add("beijingFence", gx, 0.78, rz + s * GW, 10.6, 0.06, 0.05);
          batch.add("beijingFence", gx - 4.8, 0.42, rz + s * GW, 0.08, 0.82, 0.08);
          batch.add("beijingFence", gx + 4.8, 0.42, rz + s * GW, 0.08, 0.82, 0.08);
        }
      }

      // Crisp Double-Yellow Centerline + Tight 3.05m Dashed Lane Dividers!
      for (let lx = x0 + 4; lx <= x1 - 4; lx += 8) {
        if (Math.abs(lx + 260) < 15 || Math.abs(lx - 260) < 15) continue;
        batch.add("lineYellow", lx, 0.016, rz - 0.11, 7.8, 0.008, 0.11);
        batch.add("lineYellow", lx, 0.016, rz + 0.11, 7.8, 0.008, 0.11);
        if (Math.floor((lx + 600) / 8) % 2 === 0) {
          batch.add("lineWhite", lx, 0.016, rz - 3.25, 3.6, 0.008, 0.12);
          batch.add("lineWhite", lx, 0.016, rz + 3.25, 3.6, 0.008, 0.12);
        }
      }
    };

    for (const rz of ROAD_NET.EW_ZS) {
      // West approach (-520 .. -114) and East approach (+114 .. +520); bridge spans -114 .. +114!
      addEWRoadSegment(rz, ROAD_NET.EW_MIN_X, -ROAD_NET.BRIDGE_HALF_SPAN);
      addEWRoadSegment(rz, ROAD_NET.BRIDGE_HALF_SPAN, ROAD_NET.EW_MAX_X);

      // Paved turnaround plazas at East & West ends
      for (const ex of [ROAD_NET.EW_MIN_X, ROAD_NET.EW_MAX_X]) {
        const plaza = new THREE.Mesh(new THREE.CircleGeometry(21, 32), this.asphaltSqMat);
        plaza.rotation.x = -Math.PI / 2; plaza.position.set(ex, 0.008, rz); plaza.receiveShadow = true;
        this.group.add(plaza);
      }
    }

    // 3. TWO NORTH-SOUTH BOULEVARDS (x = -260 Binhe W Rd & x = +260 Shuixian W Rd / Furong Rd!)
    const addNSRoad = (rx) => {
      const len = ROAD_NET.NS_MAX_Z - ROAD_NET.NS_MIN_Z;
      const road = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, len), this.asphaltNSMat);
      road.rotation.x = -Math.PI / 2; road.position.set(rx, 0.004, 0); road.receiveShadow = true;
      this.group.add(road);

      // Segmented bike lanes & sidewalks between the 3 EW intersections so crossings stay spotless!
      const zSpans = [
        [ROAD_NET.NS_MIN_Z, -360 - 15],
        [-360 + 15, -15],
        [15, 360 - 15],
        [360 + 15, ROAD_NET.NS_MAX_Z],
      ];
      for (const [z0, z1] of zSpans) {
        const slen = z1 - z0, cz = (z0 + z1) * 0.5;
        for (const s of [-1, 1]) {
          const bk = new THREE.Mesh(new THREE.PlaneGeometry(BW, slen), this.bikeLaneMat);
          bk.rotation.x = -Math.PI / 2; bk.position.set(rx + s * (GW + BW * 0.5 + 0.12), 0.015, cz); bk.receiveShadow = true;
          this.group.add(bk);

          const sw = new THREE.Mesh(new THREE.PlaneGeometry(SW_OUT - SW_IN, slen), this.sidewalkMat);
          sw.rotation.x = -Math.PI / 2; sw.position.set(rx + s * ((SW_IN + SW_OUT) * 0.5), 0.14, cz); sw.receiveShadow = true;
          this.group.add(sw);

          batch.add("curb", rx + s * (SW_IN + 0.10), 0.08, cz, 0.24, 0.16, slen);
          for (let gz = z0 + 6; gz <= z1 - 6; gz += 12) {
            batch.add("beijingFence", rx + s * GW, 0.44, gz, 0.06, 0.07, 10.6);
            batch.add("beijingFence", rx + s * GW, 0.78, gz, 0.05, 0.06, 10.6);
            batch.add("beijingFence", rx + s * GW, 0.42, gz - 4.8, 0.08, 0.82, 0.08);
            batch.add("beijingFence", rx + s * GW, 0.42, gz + 4.8, 0.08, 0.82, 0.08);
          }
        }
        for (let lz = z0 + 4; lz <= z1 - 4; lz += 8) {
          batch.add("lineYellow", rx - 0.11, 0.018, lz, 0.11, 0.008, 7.8);
          batch.add("lineYellow", rx + 0.11, 0.018, lz, 0.11, 0.008, 7.8);
          if (Math.floor((lz + 600) / 8) % 2 === 0) {
            batch.add("lineWhite", rx - 3.25, 0.018, lz, 0.12, 0.008, 3.6);
            batch.add("lineWhite", rx + 3.25, 0.018, lz, 0.12, 0.008, 3.6);
          }
        }
      }

      // Paved turnaround plazas at North & South ends
      for (const ez of [ROAD_NET.NS_MIN_Z, ROAD_NET.NS_MAX_Z]) {
        const plaza = new THREE.Mesh(new THREE.CircleGeometry(21, 32), this.asphaltSqMat);
        plaza.rotation.x = -Math.PI / 2; plaza.position.set(rx, 0.008, ez); plaza.receiveShadow = true;
        this.group.add(plaza);
      }
    };

    for (const rx of ROAD_NET.NS_XS) addNSRoad(rx);

    // 4. ALL 6 FOUR-WAY SIGNALIZED INTERSECTIONS (Clean Paving + Zebra Crosswalks + Stop Bars!)
    for (const rx of ROAD_NET.NS_XS) {
      for (const rz of ROAD_NET.EW_ZS) {
        const sq = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), this.asphaltSqMat);
        sq.rotation.x = -Math.PI / 2; sq.position.set(rx, 0.010, rz); sq.receiveShadow = true;
        this.group.add(sq);
        // Zebra crosswalks on all 4 arms
        for (let k = -5.2; k <= 5.2; k += 1.3) {
          batch.add("lineWhite", rx + k, 0.020, rz - 11.2, 0.55, 0.008, 3.2);
          batch.add("lineWhite", rx + k, 0.020, rz + 11.2, 0.55, 0.008, 3.2);
          batch.add("lineWhite", rx - 11.2, 0.020, rz + k, 3.2, 0.008, 0.55);
          batch.add("lineWhite", rx + 11.2, 0.020, rz + k, 3.2, 0.008, 0.55);
        }
        // Stop bars
        batch.add("lineWhite", rx + 3.2, 0.020, rz + 13.4, 5.8, 0.008, 0.35);
        batch.add("lineWhite", rx - 3.2, 0.020, rz - 13.4, 5.8, 0.008, 0.35);
        batch.add("lineWhite", rx - 13.4, 0.020, rz + 3.2, 0.35, 0.008, 5.8);
        batch.add("lineWhite", rx + 13.4, 0.020, rz - 3.2, 0.35, 0.008, 5.8);
      }
    }

    batch.build(this.m, this.group, new Set(["beijingFence"]), new Set(["curb", "canalBank", "marbleWhite"]));
  }

  // =========================================================================
  // ALL 4 NAMED NORTH GRAND CANAL BRIDGES + OVERHEAD CHINESE/ENGLISH GANTRY SIGNS!
  // =========================================================================
  _buildAllFourNamedBridges() {
    const batch = new BoxBatcher();
    const RW = ROAD_NET.ROAD_HALF_W;      // 6.30m
    const GW = ROAD_NET.GUARDRAIL_OFFSET; // 6.48m
    const BW = ROAD_NET.BIKE_LANE_W;      // 2.35m
    const SPAN = ROAD_NET.BRIDGE_HALF_SPAN; // 114m
    const SEGS = 44;

    const buildRoadBridge = (br) => {
      const rz = br.z;
      const getY = (x) => br.height * 0.5 * (1.0 + Math.cos((Math.abs(x) / SPAN) * Math.PI));
      const getDX = (x) => -br.height * 0.5 * (Math.PI / SPAN) * Math.sin((Math.abs(x) / SPAN) * Math.PI) * (x >= 0 ? 1 : -1);

      // 1. Smooth Continuous Arched Asphalt + Green Bike-Lane + Sidewalk Deck Mesh!
      const makeStripGeo = (zOff, halfWidth, yOff) => {
        const pos = [], norm = [], uv = [], idx = [];
        for (let i = 0; i <= SEGS; i++) {
          const t = i / SEGS;
          const x = -SPAN + t * (SPAN * 2);
          const y = getY(x) + yOff;
          const dx = getDX(x);
          const nLen = Math.hypot(-dx, 1.0);
          const nx = -dx / nLen, ny = 1.0 / nLen;
          pos.push(x, y, rz + zOff - halfWidth, x, y, rz + zOff + halfWidth);
          norm.push(nx, ny, 0, nx, ny, 0);
          uv.push(0, t * 24, 1, t * 24);
          if (i < SEGS) {
            const b = i * 2;
            idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        return g;
      };

      const deckRoad = new THREE.Mesh(makeStripGeo(0, RW, 0.008), this.asphaltEWMat);
      deckRoad.receiveShadow = true;
      this.group.add(deckRoad);

      for (const s of [-1, 1]) {
        const bk = new THREE.Mesh(makeStripGeo(s * (GW + BW * 0.5 + 0.12), BW * 0.5, 0.025), this.bikeLaneMat);
        bk.receiveShadow = true;
        this.group.add(bk);
        const sw = new THREE.Mesh(makeStripGeo(s * (GW + BW + 1.1), 1.05, 0.15), this.sidewalkMat);
        sw.receiveShadow = true;
        this.group.add(sw);
      }

      // 2. Underside Concrete Box Girder (aligned strictly to deck slope so ZERO clipping!) + Lane Markings + Parapets!
      const stepX = (SPAN * 2) / SEGS;
      for (let i = 0; i < SEGS; i++) {
        const x = -SPAN + (i + 0.5) * stepX;
        const y = getY(x);
        const rotZ = Math.atan(getDX(x));
        // Concrete underside girder seated safely 0.72m below deck surface
        batch.add("bridgeConcrete", x, y - 0.72, rz, stepX + 0.16, 1.15, (GW + BW + 2.1) * 2, 0, 0, rotZ);
        // Double-yellow center & tight 3.05m lane lines on deck
        batch.add("lineYellow", x, y + 0.028, rz - 0.11, stepX * 0.96, 0.01, 0.11, 0, 0, rotZ);
        batch.add("lineYellow", x, y + 0.028, rz + 0.11, stepX * 0.96, 0.01, 0.11, 0, 0, rotZ);
        if (i % 2 === 0) {
          batch.add("lineWhite", x, y + 0.028, rz - 3.25, stepX * 0.65, 0.01, 0.12, 0, 0, rotZ);
          batch.add("lineWhite", x, y + 0.028, rz + 3.25, stepX * 0.65, 0.01, 0.12, 0, 0, rotZ);
        }
        // Guardrails & Outer Bridge Parapets + Glowing Architectural LED Strip!
        const outerZ = GW + BW + 2.05;
        const railMat = br.style === "marble_arch" ? "marbleWhite" : (br.style === "cable" ? "bridgeBlueSteel" : "bridgeSteel");
        const ledMat  = br.style === "marble_arch" ? "bridgeLedGold" : "bridgeLedCyan";
        for (const s of [-1, 1]) {
          batch.add("beijingFence", x, y + 0.52, rz + s * GW, stepX * 0.95, 0.08, 0.06, 0, 0, rotZ);
          batch.add(railMat, x, y + 0.68, rz + s * outerZ, stepX + 0.08, 1.10, 0.34, 0, 0, rotZ);
          batch.add(ledMat,  x, y - 0.16, rz + s * (outerZ + 0.22), stepX * 0.95, 0.14, 0.08, 0, 0, rotZ);
        }
      }

      // 3. Concrete Canal Piers seated in riverbed
      for (const px of [-42, 0, 42]) {
        const py = getY(px);
        batch.add("bridgeConcrete", px, (py - 1.2 - 2.6) * 0.5, rz, 3.6, py + 1.4, (GW + BW + 1.6) * 2);
      }

      // 4. DISTINCTIVE ARCHITECTURAL SIGNATURE PER BRIDGE!
      const archZ = GW + BW + 2.15;
      if (br.style === "twin_arch") {
        // 东关大桥 (DONGGUAN BRIDGE): Iconic Twin Sweeping White Steel Arches + Suspender Cables!
        const archPts = 28;
        for (const s of [-1, 1]) {
          for (let i = 0; i < archPts; i++) {
            const t0 = i / archPts, t1 = (i + 1) / archPts;
            const x0 = -76 + t0 * 152, x1 = -76 + t1 * 152;
            const ay0 = getY(x0) + Math.sin(t0 * Math.PI) * 22.0;
            const ay1 = getY(x1) + Math.sin(t1 * Math.PI) * 22.0;
            const segLen = Math.hypot(x1 - x0, ay1 - ay0);
            const ang = Math.atan2(ay1 - ay0, x1 - x0);
            batch.add("bridgeSteel", (x0 + x1) * 0.5, (ay0 + ay1) * 0.5, rz + s * archZ, segLen + 0.25, 1.25, 0.95, 0, 0, ang);
            if (i > 1 && i < archPts - 1 && i % 2 === 0) {
              const dy = ay0 - getY(x0);
              batch.add("bridgeCable", x0, getY(x0) + dy * 0.5, rz + s * archZ, 0.14, dy, 0.14);
            }
          }
        }
        // Overhead cross-braces tying both arches
        for (const cx of [-28, 0, 28]) {
          const t = (cx + 76) / 152;
          const cy = getY(cx) + Math.sin(t * Math.PI) * 22.0;
          batch.add("bridgeSteel", cx, cy, rz, 0.9, 0.85, archZ * 2);
          batch.add("bridgeLedCyan", cx, cy - 0.5, rz, 0.25, 0.18, archZ * 1.9);
        }
      } else if (br.style === "cable") {
        // 耿庄桥 (GENGZHUANG BRIDGE): Modern Twin Cable-Stayed Blue-Steel Pylons + Fanning Stay Cables!
        for (const px of [-36, 36]) {
          const baseY = getY(px);
          for (const s of [-1, 1]) {
            batch.add("bridgeBlueSteel", px, baseY + 14.5, rz + s * archZ, 1.6, 29.0, 1.3);
            // Fanning diagonal stay cables
            for (const dx of [-34, -22, -11, 11, 22, 34]) {
              const tx = px + dx, ty = getY(tx) + 0.5;
              const topY = baseY + 27.0 - Math.abs(dx) * 0.18;
              const cLen = Math.hypot(tx - px, ty - topY);
              const cAng = Math.atan2(ty - topY, tx - px);
              batch.add("bridgeCable", (px + tx) * 0.5, (topY + ty) * 0.5, rz + s * archZ, cLen, 0.12, 0.12, 0, 0, cAng);
            }
          }
          batch.add("bridgeBlueSteel", px, baseY + 24.5, rz, 1.2, 1.3, archZ * 2);
          batch.add("bridgeLedCyan",   px, baseY + 28.8, rz, 0.4, 0.4, archZ * 2);
        }
      } else if (br.style === "marble_arch") {
        // 玉带河大桥 (YUDAIHE BRIDGE): Classic Beijing White-Marble Balustrade Pillars + Warm Golden Lantern Globes!
        for (let lx = -84; lx <= 84; lx += 14) {
          const ly = getY(lx);
          for (const s of [-1, 1]) {
            batch.add("marbleWhite",   lx, ly + 1.35, rz + s * archZ, 0.65, 2.2, 0.65);
            batch.add("bridgeLedGold", lx, ly + 2.75, rz + s * archZ, 0.55, 0.55, 0.55);
          }
        }
      }

      // 5. OVERHEAD BLUE BEIJING BRIDGE NAME GANTRY SIGNS AT BOTH ENDS (So you ALWAYS know what bridge is what bridge!)
      const signTex = createBridgeGantrySignTexture(br.zh, br.en, `${br.roadZh} · ${br.roadEn}`);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex, color: new THREE.Color(1.18, 1.18, 1.18), toneMapped: false });
      const signGeo = new THREE.PlaneGeometry(11.2, 2.8);

      for (const endSign of [-1, 1]) {
        const gx = endSign * (SPAN + 7.5);
        // Steel gantry frame spanning the entire carriageway
        batch.add("alumSilver", gx, 3.8, rz - (GW + 0.6), 0.36, 7.6, 0.36);
        batch.add("alumSilver", gx, 3.8, rz + (GW + 0.6), 0.36, 7.6, 0.36);
        batch.add("alumSilver", gx, 7.35, rz, 0.38, 0.42, (GW + 0.9) * 2);

        // Two-sided illuminated bridge signboard mounted right above the lanes!
        const board = new THREE.Mesh(signGeo, signMat);
        board.position.set(gx + endSign * 0.24, 6.9, rz);
        board.rotation.y = endSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.group.add(board);

        const boardBack = new THREE.Mesh(signGeo, signMat);
        boardBack.position.set(gx - endSign * 0.24, 6.9, rz);
        boardBack.rotation.y = endSign > 0 ? -Math.PI / 2 : Math.PI / 2;
        this.group.add(boardBack);
      }
    };

    for (const br of ROAD_BRIDGES) buildRoadBridge(br);

    // 6. SCENIC LOTUS BRIDGE: 千荷泻露桥 (QIANHE XIELU BRIDGE at z = -180!)
    const qz = -180;
    for (let i = 0; i < 24; i++) {
      const t = i / 24, t1 = (i + 1) / 24;
      const x0 = -64 + t * 128, x1 = -64 + t1 * 128;
      const y0 = 0.6 + Math.sin(t * Math.PI) * 5.2, y1 = 0.6 + Math.sin(t1 * Math.PI) * 5.2;
      const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0);
      batch.add("marbleWhite",    (x0 + x1) * 0.5, (y0 + y1) * 0.5, qz, len + 0.2, 0.55, 6.4, 0, 0, ang);
      batch.add("bridgeLedLotus", (x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.55, qz + 3.25, len, 0.14, 0.12, 0, 0, ang);
      batch.add("bridgeLedLotus", (x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.55, qz - 3.25, len, 0.14, 0.12, 0, 0, ang);
      if (i % 4 === 2) {
        // Sculptural lotus-petal white ribs arching over the pedestrian deck!
        batch.add("bridgeSteel", (x0 + x1) * 0.5, y0 + 3.8, qz - 3.4, 0.45, 7.6, 0.45, 0, 0.22, 0);
        batch.add("bridgeSteel", (x0 + x1) * 0.5, y0 + 3.8, qz + 3.4, 0.45, 7.6, 0.45, 0, -0.22, 0);
        batch.add("bridgeSteel", (x0 + x1) * 0.5, y0 + 7.2, qz, 0.42, 0.42, 5.2);
      }
    }

    batch.build(
      this.m,
      this.group,
      new Set(["bridgeSteel", "bridgeBlueSteel", "bridgeConcrete", "alumSilver", "marbleWhite"]),
      new Set(["bridgeConcrete", "marbleWhite"])
    );
  }

  // =========================================================================
  // REAL-TIME PLANAR GRAND CANAL WATER REFLECTION + WET-ROAD FRESNEL SHEEN!
  // =========================================================================
  _buildWetReflectionsAndGrandCanalWater() {
    // 1. Planar Reflection Mirror across the North–South North Grand Canal (x = -54..+54, z = -560..+560)!
    this.canalReflector = new Reflector(new THREE.PlaneGeometry(108, 1120), {
      clipBias: 0.004, textureWidth: 512, textureHeight: 512, color: 0x3b6088,
    });
    this.canalReflector.rotation.x = -Math.PI / 2;
    this.canalReflector.position.set(0, -1.78, 0);
    this.group.add(this.canalReflector);

    const waterTint = new THREE.Mesh(
      new THREE.PlaneGeometry(108, 1120),
      new THREE.MeshPhysicalMaterial({ color: 0x0f2d4a, roughness: 0.14, metalness: 0.12, transparent: true, opacity: 0.42, clearcoat: 1.0 })
    );
    waterTint.rotation.x = -Math.PI / 2;
    waterTint.position.set(0, -1.76, 0);
    this.group.add(waterTint);

    // 2. Real-Time Wet-Road Planar Reflector along Xinhua / Tonghu St approaches!
    const roadMirror = new Reflector(new THREE.PlaneGeometry(380, ROAD_NET.ROAD_HALF_W * 2), {
      clipBias: 0.003, textureWidth: 512, textureHeight: 512, color: 0x8fa0b5,
    });
    const baseShader = roadMirror.material;
    if (baseShader && baseShader.uniforms) {
      baseShader.uniforms.uWetness = { value: 0.48 };
      baseShader.uniforms.uRoughnessBlur = { value: 0.0032 };
      baseShader.transparent = true; baseShader.depthWrite = false;
      baseShader.vertexShader = baseShader.vertexShader
        .replace("varying vec4 vUv;", "varying vec4 vUv;\nvarying vec3 vWorldPos;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      baseShader.fragmentShader = baseShader.fragmentShader
        .replace("uniform sampler2D tDiffuse;", "uniform sampler2D tDiffuse;\nuniform float uWetness;\nuniform float uRoughnessBlur;\nvarying vec3 vWorldPos;")
        .replace(
          "vec4 base = texture2DProj( tDiffuse, vUv );",
          `vec2 rUv = vUv.xy / max(0.0001, vUv.w);
           float off = uRoughnessBlur;
           vec3 refl = texture2D(tDiffuse, rUv).rgb * 0.36;
           refl += texture2D(tDiffuse, rUv + vec2( off, 0.0)).rgb * 0.16;
           refl += texture2D(tDiffuse, rUv + vec2(-off, 0.0)).rgb * 0.16;
           refl += texture2D(tDiffuse, rUv + vec2(0.0,  off)).rgb * 0.16;
           refl += texture2D(tDiffuse, rUv + vec2(0.0, -off)).rgb * 0.16;
           vec3 V = normalize(cameraPosition - vWorldPos);
           float fresnel = pow(1.0 - clamp(abs(V.y), 0.0, 1.0), 3.1);
           float p1 = sin(vWorldPos.x * 0.08 + vWorldPos.z * 0.19) * cos(vWorldPos.x * 0.15 - vWorldPos.z * 0.11);
           float puddle = smoothstep(-0.18, 0.45, p1);
           float alpha = clamp((0.06 + fresnel * 0.72) * (0.35 + puddle * 0.65) * uWetness, 0.0, 0.68);
           vec4 base = vec4(refl, alpha);`
        )
        .replace("gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );", "gl_FragColor = vec4(base.rgb * color * 1.15, base.a);");
      this.reflectorUniforms = baseShader.uniforms;
    }
    roadMirror.rotation.x = -Math.PI / 2;
    roadMirror.position.set(-310, 0.012, 0);
    this.reflector = roadMirror;
    this.group.add(roadMirror);
  }

  _buildWeatherParticlesAndStars() {
    const count = 950;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 85;
      pos[i * 3 + 1] = Math.random() * 28;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 85;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.precipPoints = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbfd8f5, size: 0.15, transparent: true, opacity: 0.42, depthWrite: false }));
    this.group.add(this.precipPoints);

    const sCount = 420, sPos = new Float32Array(sCount * 3);
    for (let i = 0; i < sCount; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.42, r = 340;
      sPos[i * 3] = Math.sin(ph) * Math.cos(th) * r;
      sPos[i * 3 + 1] = Math.cos(ph) * r + 30;
      sPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
    this.starPoints = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: 0xdbeafe, size: 1.5, transparent: true, opacity: 0.0, depthWrite: false }));
    this.group.add(this.starPoints);
  }

  _buildCommunityLandmarkSign(zh, en, x, y, z, rotY, bgHex, accentHex, w = 12.5, h = 3.1) {
    const tex = createCommunitySignTexture(zh, en, bgHex, accentHex);
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.22, 1.22, 1.22), toneMapped: false });
    const g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = rotY;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.35), [
      this.m.darkSteel, this.m.darkSteel, this.m.darkSteel, this.m.darkSteel, mat, mat,
    ]);
    g.add(panel);
    const legH = Math.max(0.5, y - h * 0.5);
    const legGeo = new THREE.CylinderGeometry(0.16, 0.18, legH, 10);
    for (const sx of [-w * 0.38, w * 0.38]) {
      const leg = new THREE.Mesh(legGeo, this.m.darkSteel);
      leg.position.set(sx, -h * 0.5 - legH * 0.5, 0);
      g.add(leg);
    }
    this.group.add(g);
  }

  // =========================================================================
  // INSTANCED TONGZHOU COMMUNITIES, LANDMARKS (K2 百合湾小区, 武夷花园, 燃灯塔),
  // SHOPS, SHELTERS, LAMPS, SIGNALS & MULTI-ROAD TIGHT TRAFFIC!
  // =========================================================================
  async _loadAndInstanceTongzhouCity() {
    const loader = new GLTFLoader();
    const [shG, lpG, sgG, vhG, prG, bdG] = await Promise.all([
      loader.loadAsync("/static/models/beijing_shelter.glb"),
      loader.loadAsync("/static/models/beijing_streetlamp.glb"),
      loader.loadAsync("/static/models/beijing_signal.glb"),
      loader.loadAsync("/static/models/beijing_vehicles.glb"),
      loader.loadAsync("/static/models/beijing_props.glb"),
      loader.loadAsync("/static/models/beijing_buildings.glb"),
    ]);

    const applyPBR = (root) => {
      root.traverse((o) => {
        if (o.isMesh) {
          const mn = o.material && o.material.name;
          if (mn && this.m[mn]) o.material = this.m[mn];
          o.castShadow = mn !== "shelterGlass" && mn !== "archGlassWarm";
          o.receiveShadow = true;
        }
      });
    };
    [shG, lpG, sgG, vhG, prG, bdG].forEach((g) => applyPBR(g.scene));

    const instanceNode = (templateNode, matrices, cast = true, recv = true) => {
      if (!templateNode || !matrices.length) return [];
      const created = [];
      templateNode.updateWorldMatrix(true, true);
      templateNode.traverse((child) => {
        if (!child.isMesh) return;
        const inst = new THREE.InstancedMesh(child.geometry, child.material, matrices.length);
        const finalMat = new THREE.Matrix4();
        for (let i = 0; i < matrices.length; i++) {
          finalMat.multiplyMatrices(matrices[i], child.matrixWorld);
          inst.setMatrixAt(i, finalMat);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = cast && child.castShadow;
        inst.receiveShadow = recv;
        this.group.add(inst);
        created.push(inst);
      });
      return created;
    };

    const mkMat = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Matrix4();
      m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
      return m;
    };

    const rng = mulberry32(2026101);

    // 1. SIGNATURE LANDMARKS & COMMUNITIES (K2 百合湾小区, 武夷花园, 燃灯塔, 运河商务区, 通州北苑, 运河湾, 玉桥西里!)
    const bCBD      = bdG.scene.getObjectByName("CanalTower_CBD");
    const bResi     = bdG.scene.getObjectByName("TongzhouResi_Highrise");
    const bMall     = bdG.scene.getObjectByName("XinhuaMall_Plaza");
    const bPav      = bdG.scene.getObjectByName("CanalHeritage_Pavilion");
    const bBaihewan = bdG.scene.getObjectByName("BaihewanCommunity_Gate");
    const bPagoda   = bdG.scene.getObjectByName("Randeng_Pagoda");

    const cbdMats = [], resiMats = [], mallMats = [], pavMats = [], bhMats = [], pagMats = [];

    // K2 百合湾小区 (K2 Baihewan Xiaoqu — right at corner of Tonghu St & Shuixian W Rd!)
    bhMats.push(mkMat(318, 0, -24, -Math.PI / 2, 1.15, 1.15, 1.15)); // Faces South onto Tonghu St!
    bhMats.push(mkMat(286, 0, -68, 0, 1.05, 1.05, 1.05));            // Secondary West Gate facing Shuixian W Rd!
    this._buildCommunityLandmarkSign("K2 百合湾小区", "K2 BAIHEWAN XIAOQU · 通胡大街70号", 318, 9.6, -21, 0, "#1c1917", "#f59e0b", 13.5, 3.2);
    this._buildCommunityLandmarkSign("百合湾 · 便利蜂/咖啡", "BAIHEWAN SHOPS & CAFE", 281, 6.4, -68, -Math.PI / 2, "#0f172a", "#38bdf8", 9.6, 2.5);
    // Surrounding Baihewan Xiaoqu residential towers & community stores
    for (const [bx, bz, ry] of [[318, -56, -Math.PI / 2], [352, -38, -Math.PI / 2], [352, -74, 0], [312, -96, 0]]) {
      resiMats.push(mkMat(bx, 0, bz, ry, 1.0, 1.15 + rng() * 0.25, 1.0));
    }

    // 武夷花园 (Wuyi Garden — South side of Tonghu St east of Dongguan Bridge!)
    bhMats.push(mkMat(195, 0, 26, Math.PI / 2, 1.1, 1.1, 1.1));
    this._buildCommunityLandmarkSign("武夷花园", "WUYI GARDEN COMMUNITY", 195, 9.4, 21, Math.PI, "#0c4a6e", "#38bdf8", 11.5, 3.0);
    for (const [bx, bz] of [[176, 62], [214, 62], [195, 98]]) {
      resiMats.push(mkMat(bx, 0, bz, Math.PI / 2, 1.0, 1.1 + rng() * 0.2, 1.0));
    }

    // 燃灯塔 & 运河文化公园 (Randeng Pagoda — Iconic 45m Tongzhou Ancient Landmark on West Bank!)
    pagMats.push(mkMat(-158, 0, -112, 0, 1.15, 1.15, 1.15));
    pavMats.push(mkMat(-158, 0, -68, -Math.PI / 2, 1.05, 1.05, 1.05));
    pavMats.push(mkMat(-192, 0, -112, Math.PI, 1.0, 1.0, 1.0));
    this._buildCommunityLandmarkSign("通州燃灯塔 · 大运河", "RANDENG PAGODA · GRAND CANAL PARK", -158, 7.6, -24, 0, "#450a0a", "#fbbf24", 13.0, 3.0);

    // 运河商务区 (Grand Canal CBD — Shimmering Glass Skyscrapers East Bank North of Dongguan Bridge!)
    for (const [bx, bz, scY] of [
      [148, -68, 1.35], [148, -125, 1.55], [148, -195, 1.45], [148, -265, 1.25],
      [198, -95, 1.40], [198, -165, 1.65], [198, -245, 1.30],
    ]) {
      cbdMats.push(mkMat(bx, 0, bz, 0, 1.05, scY, 1.05));
    }
    this._buildCommunityLandmarkSign("北京城市副中心 · 运河商务区", "BEIJING SUB-CENTER · GRAND CANAL CBD", 156, 8.8, -22, 0, "#082f49", "#22d3ee", 14.5, 3.2);

    // 通州北苑商圈 / 物美超市 / 万达广场 (West side on Xinhua St!)
    mallMats.push(mkMat(-375, 0, -32, -Math.PI / 2, 1.25, 1.15, 1.25));
    mallMats.push(mkMat(-375, 0,  32,  Math.PI / 2, 1.15, 1.05, 1.15));
    this._buildCommunityLandmarkSign("通州北苑 · 物美商圈", "TONGZHOU BEIYUAN · WUMART PLAZA", -375, 8.2, -21, 0, "#7f1d1d", "#fde047", 13.0, 3.0);

    // 古城西桥公交场站 (Gucheng West Bridge Bus Depot — East end of Tonghu St!)
    mallMats.push(mkMat(448, 0, -34, -Math.PI / 2, 1.1, 0.72, 1.3));
    this._buildCommunityLandmarkSign("古城西桥公交场站", "GUCHENG WEST BRIDGE BUS DEPOT", 448, 7.6, -21, 0, "#14532d", "#4ade80", 13.0, 3.0);

    // 运河湾小区 & 玉桥西里 along Yudaihe St (z = +360)!
    this._buildCommunityLandmarkSign("运河湾小区", "YUNHEWAN COMMUNITY", 192, 8.0, 338, 0, "#3b0764", "#c084fc", 11.5, 2.9);
    this._buildCommunityLandmarkSign("玉桥西里 · 商业街", "YUQIAO XILI COMMUNITY & SHOPS", -325, 8.0, 338, 0, "#831843", "#f472b6", 12.2, 2.9);
    this._buildCommunityLandmarkSign("耿庄 · 宋庄艺术区", "GENGZHUANG · SONGZHUANG GATE", 345, 8.0, -338, Math.PI, "#0f172a", "#34d399", 12.5, 2.9);

    // 2. DENSE URBAN INFILL — Communities, Corner Stores, Supermarkets & Towers lining EVERY Road!
    const nearRoadOrCanal = (x, z) => {
      if (Math.abs(x) < ROAD_NET.CANAL_HALF_W + 34) return true;
      for (const rz of ROAD_NET.EW_ZS) if (Math.abs(z - rz) < 25) return true;
      for (const rx of ROAD_NET.NS_XS) if (Math.abs(x - rx) < 25) return true;
      // Avoid overlapping our hero Baihewan / Wuyi / Pagoda landmarks
      if (Math.hypot(x - 318, z + 24) < 30 || Math.hypot(x - 195, z - 26) < 26 || Math.hypot(x + 158, z + 112) < 36) return true;
      return false;
    };

    // Line all 3 East-West arterials with shops, malls & residential communities!
    for (const rz of ROAD_NET.EW_ZS) {
      for (let x = -475; x <= 475; x += 36) {
        for (const s of [-1, 1]) {
          const bz = rz + s * 32.5;
          if (nearRoadOrCanal(x, bz)) continue;
          const ry = s < 0 ? -Math.PI / 2 : Math.PI / 2;
          const pick = rng();
          const scY = 0.85 + rng() * 0.45;
          if (pick < 0.24 && x > 110) cbdMats.push(mkMat(x, 0, bz, ry, 1.0, scY * 1.15, 1.0));
          else if (pick < 0.62) resiMats.push(mkMat(x, 0, bz, ry, 1.0, scY, 1.0));
          else if (pick < 0.88) mallMats.push(mkMat(x, 0, bz, ry, 1.0, 0.85 + rng() * 0.35, 1.0));
          else pavMats.push(mkMat(x, 0, bz, ry, 0.95, 0.95, 0.95));
        }
      }
    }

    // Line both North-South boulevards (Binhe W Rd & Shuixian W Rd) with dense communities & stores!
    for (const rx of ROAD_NET.NS_XS) {
      for (let z = -440; z <= 440; z += 38) {
        for (const s of [-1, 1]) {
          const bx = rx + s * 32.5;
          if (nearRoadOrCanal(bx, z)) continue;
          const ry = s > 0 ? 0 : Math.PI;
          const pick = rng();
          const scY = 0.85 + rng() * 0.45;
          if (pick < 0.55) resiMats.push(mkMat(bx, 0, z, ry, 1.0, scY, 1.0));
          else if (pick < 0.86) mallMats.push(mkMat(bx, 0, z, ry, 1.0, 0.85 + rng() * 0.35, 1.0));
          else cbdMats.push(mkMat(bx, 0, z, ry, 0.95, scY * 1.1, 0.95));
        }
      }
    }

    instanceNode(bCBD, cbdMats, true, true);
    instanceNode(bResi, resiMats, true, true);
    instanceNode(bMall, mallMats, true, true);
    instanceNode(bPav, pavMats, true, true);
    instanceNode(bBaihewan, bhMats, true, true);
    instanceNode(bPagoda, pagMats, true, true);

    // 3. BUS SHELTERS AT EVERY MAJOR ROUTE STOP ACROSS TONGZHOU!
    const shelterMats = [];
    const seenStops = [];
    for (const r of Object.values(BUS_ROUTES)) {
      for (const st of r.stops) {
        if (seenStops.some((p) => Math.hypot(p.x - st.x, p.z - st.z) < 24)) continue;
        seenStops.push(st);
        const isEW = Math.abs(Math.sin(st.heading)) > 0.5;
        if (isEW) {
          const s = st.heading < 0 ? 1 : -1; // Eastbound = South curb (+z), Westbound = North curb (-z)
          const rz = ROAD_NET.EW_ZS.reduce((a, b) => Math.abs(b - st.z) < Math.abs(a - st.z) ? b : a);
          shelterMats.push(mkMat(st.x, 0.14, rz + s * 11.4, s > 0 ? Math.PI / 2 : -Math.PI / 2));
        } else {
          const s = Math.cos(st.heading) > 0 ? 1 : -1; // Northbound = East curb (+x), Southbound = West curb (-x)
          const rx = ROAD_NET.NS_XS.reduce((a, b) => Math.abs(b - st.x) < Math.abs(a - st.x) ? b : a);
          shelterMats.push(mkMat(rx + s * 11.4, 0.14, st.z, s > 0 ? 0 : Math.PI));
        }
      }
    }
    instanceNode(shG.scene, shelterMats, true, true);

    // 4. STREETLAMPS + TREES + BEIJING PARK WILLOWS + TRASH BINS (Instanced for silky FPS!)
    const lampMats = [], treeMats = [], willowMats = [], binMats = [];
    for (const rz of ROAD_NET.EW_ZS) {
      for (let x = -490; x <= 490; x += 38) {
        if (Math.abs(x + 260) < 18 || Math.abs(x - 260) < 18) continue;
        const y = getRoadElevation(x, rz);
        const offZ = Math.abs(x) < ROAD_NET.BRIDGE_HALF_SPAN ? 9.6 : 10.1;
        for (const s of [-1, 1]) {
          lampMats.push(mkMat(x, y, rz + s * offZ, s > 0 ? Math.PI / 2 : -Math.PI / 2));
          this.lampSpots.push({ x, y: y + 8.75, z: rz + s * (offZ - 1.5) });
          if (Math.abs(x) > ROAD_NET.BRIDGE_HALF_SPAN + 8) {
            treeMats.push(mkMat(x + 14, 0.14, rz + s * 13.4, rng() * 6.28, 0.9 + rng() * 0.35, 0.9 + rng() * 0.35, 0.9 + rng() * 0.35));
            if (Math.abs(x) % 76 === 0) binMats.push(mkMat(x + 6, 0.14, rz + s * 10.8, 0));
          }
        }
      }
    }
    for (const rx of ROAD_NET.NS_XS) {
      for (let z = -450; z <= 450; z += 40) {
        if (ROAD_NET.EW_ZS.some((rz) => Math.abs(z - rz) < 22)) continue;
        for (const s of [-1, 1]) {
          lampMats.push(mkMat(rx + s * 10.1, 0, z, s > 0 ? 0 : Math.PI));
          this.lampSpots.push({ x: rx + s * 8.6, y: 8.75, z });
          treeMats.push(mkMat(rx + s * 13.4, 0.14, z + 15, rng() * 6.28, 0.9 + rng() * 0.35, 0.9 + rng() * 0.35, 0.9 + rng() * 0.35));
        }
      }
    }
    // Weeping willows along both banks of the North Grand Canal!
    for (let z = -490; z <= 490; z += 22) {
      if (ROAD_NET.EW_ZS.some((rz) => Math.abs(z - rz) < 20) || Math.abs(z + 180) < 12) continue;
      for (const s of [-1, 1]) {
        willowMats.push(mkMat(s * (ROAD_NET.CANAL_HALF_W + 7.5 + rng() * 14), 0, z + (rng() - 0.5) * 6, rng() * 6.28, 1.15 + rng() * 0.45, 1.05 + rng() * 0.4, 1.15 + rng() * 0.45));
      }
    }

    instanceNode(lpG.scene, lampMats, false, true);
    instanceNode(prG.scene.getObjectByName("BeijingTree"), treeMats, true, true);
    instanceNode(prG.scene.getObjectByName("CanalWillow"), willowMats, true, true);
    instanceNode(prG.scene.getObjectByName("TrashBin"), binMats, false, true);

    // 5. VOLUMETRIC STREETLAMP HALOS & DYNAMIC NEAREST POOLED LIGHTS!
    const haloGeo = new THREE.ConeGeometry(4.2, 8.6, 12, 1, true);
    haloGeo.translate(0, -4.3, 0);
    this.lampHaloMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(1.0, 0.78, 0.44) }, uOpacity: { value: 0.10 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; void main() { float fade = pow(smoothstep(0.0, 0.95, vUv.y), 1.6); gl_FragColor = vec4(uColor * fade * uOpacity, fade * uOpacity); }`,
    });
    const haloInst = new THREE.InstancedMesh(haloGeo, this.lampHaloMat, this.lampSpots.length);
    const hd = new THREE.Object3D();
    this.lampSpots.forEach((p, idx) => { hd.position.set(p.x, p.y, p.z); hd.updateMatrix(); haloInst.setMatrixAt(idx, hd.matrix); });
    haloInst.instanceMatrix.needsUpdate = true;
    this.lampHaloMesh = haloInst;
    this.group.add(haloInst);

    for (let i = 0; i < 6; i++) {
      const pt = new THREE.PointLight(0xffcf88, 22, 34, 1.5);
      pt.position.set(0, 8.4, 0);
      this.group.add(pt);
      this.lampPointLights.push(pt);
    }

    // 6. TRAFFIC SIGNALS AT ALL 6 FOUR-WAY INTERSECTIONS!
    const sigTemplate = sgG.scene;
    for (const rx of ROAD_NET.NS_XS) {
      for (const rz of ROAD_NET.EW_ZS) {
        const phase = (Math.abs(rx) + Math.abs(rz)) * 0.01;
        for (const [ox, oz, ry] of [[-10.2, 10.2, 0], [10.2, -10.2, Math.PI]]) {
          const clone = sigTemplate.clone();
          clone.position.set(rx + ox, 0, rz + oz);
          clone.rotation.y = ry;
          this.group.add(clone);
          const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 0.02, 0.02), toneMapped: false });
          const amb = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 0.10, 0.02), toneMapped: false });
          const grn = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 2.8, 0.72), toneMapped: false });
          const lg = new THREE.CircleGeometry(0.14, 12);
          const addL = (ly, mat) => {
            const m = new THREE.Mesh(lg, mat);
            m.position.set(ry === 0 ? 3.9 : -3.9, ly, ry === 0 ? 0.24 : -0.24);
            m.rotation.y = ry === 0 ? 0 : Math.PI;
            clone.add(m);
          };
          addL(6.22, red); addL(5.90, amb); addL(5.58, grn);
          this.trafficLights.push({ red, amb, grn, phase });
        }
      }
    }

    // 7. LIVE MULTI-ROAD BEIJING TRAFFIC (Tight 3.05m Lanes!) + PROTECTED GREEN BIKE-LANE E-BIKES!
    const taxiMesh = vhG.scene.getObjectByName("BeijingTaxi");
    const sedanMesh = vhG.scene.getObjectByName("BeijingSedan");
    const suvMesh = vhG.scene.getObjectByName("BeijingSUV");
    const ebikeMesh = vhG.scene.getObjectByName("BeijingEBike");
    const carTemplates = [taxiMesh, sedanMesh, suvMesh, taxiMesh].filter(Boolean);

    // Spawn 28 AI cars cruising across all 3 EW arterials + both NS boulevards!
    for (let i = 0; i < 28; i++) {
      const tpl = carTemplates[i % carTemplates.length];
      if (!tpl) continue;
      const car = tpl.clone();
      const isEW = i < 18;
      if (isEW) {
        const rz = ROAD_NET.EW_ZS[i % 3];
        const dir = i % 2 === 0 ? 1 : -1; // +1 = Eastbound (+x), -1 = Westbound (-x)
        const fastLane = (i % 4) < 2;
        const laneOff = dir * (fastLane ? 1.72 : 4.75);
        const startX = -460 + ((i * 57) % 920);
        car.position.set(startX, getRoadElevation(startX, rz), rz + laneOff);
        car.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        this.group.add(car);
        this.aiCars.push({ mesh: car, axis: "ew", roadCoord: rz, laneOff, pos: startX, dir, speed: fastLane ? 11.5 : 8.5, baseSpeed: fastLane ? 11.5 : 8.5, x: startX, z: rz + laneOff, halfW: 0.95, halfL: 2.35 });
      } else {
        const rx = ROAD_NET.NS_XS[i % 2];
        const dir = i % 2 === 0 ? -1 : 1; // -1 = Northbound (-z), +1 = Southbound (+z)
        const fastLane = (i % 3) === 0;
        const laneOff = -dir * (fastLane ? 1.72 : 4.75);
        const startZ = -420 + (((i - 18) * 86) % 840);
        car.position.set(rx + laneOff, 0, startZ);
        car.rotation.y = dir < 0 ? 0 : Math.PI;
        this.group.add(car);
        this.aiCars.push({ mesh: car, axis: "ns", roadCoord: rx, laneOff, pos: startZ, dir, speed: fastLane ? 11.0 : 8.2, baseSpeed: fastLane ? 11.0 : 8.2, x: rx + laneOff, z: startZ, halfW: 0.95, halfL: 2.35 });
      }
    }

    // Spawn 16 Beijing e-bike commuters zipping along the emerald-green protected bike lanes!
    if (ebikeMesh) {
      for (let i = 0; i < 16; i++) {
        const eb = ebikeMesh.clone();
        const isEW = i < 10;
        if (isEW) {
          const rz = ROAD_NET.EW_ZS[i % 3];
          const dir = i % 2 === 0 ? 1 : -1;
          const laneOff = dir * (ROAD_NET.GUARDRAIL_OFFSET + 1.25);
          const pos = -450 + ((i * 93) % 900);
          eb.position.set(pos, getRoadElevation(pos, rz) + 0.02, rz + laneOff);
          eb.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
          this.group.add(eb);
          this.aiEBikes.push({ mesh: eb, axis: "ew", roadCoord: rz, laneOff, pos, dir, speed: 5.0 + (i % 4) * 0.7 });
        } else {
          const rx = ROAD_NET.NS_XS[i % 2];
          const dir = i % 2 === 0 ? -1 : 1;
          const laneOff = -dir * (ROAD_NET.GUARDRAIL_OFFSET + 1.25);
          const pos = -420 + (((i - 10) * 140) % 840);
          eb.position.set(rx + laneOff, 0.02, pos);
          eb.rotation.y = dir < 0 ? 0 : Math.PI;
          this.group.add(eb);
          this.aiEBikes.push({ mesh: eb, axis: "ns", roadCoord: rx, laneOff, pos, dir, speed: 4.8 + (i % 3) * 0.8 });
        }
      }
    }
  }

  setWeatherVisuals(preset, quality) {
    const isNight = preset === "beijing_night";
    const isDusk  = preset === "beijing_dusk";
    const isRain  = preset === "beijing_dusk" || preset === "overcast_rain";

    const wetVal = isRain ? 0.56 : (isNight ? 0.24 : 0.06);
    if (this.reflectorUniforms) this.reflectorUniforms.uWetness.value = wetVal;
    if (this.reflector) this.reflector.visible = quality !== "performance" && wetVal > 0.05;
    if (this.canalReflector) this.canalReflector.visible = quality !== "performance";

    const rgh = isRain ? 0.50 : 0.80;
    this.asphaltEWMat.roughness = rgh;
    this.asphaltNSMat.roughness = rgh;
    this.asphaltSqMat.roughness = rgh;

    const lampsOn = isNight || isDusk || preset === "overcast_rain";
    if (this.lampHaloMesh) {
      this.lampHaloMesh.visible = lampsOn && quality !== "performance";
      this.lampHaloMat.uniforms.uOpacity.value = isNight ? 0.14 : (isDusk ? 0.09 : 0.04);
    }
    for (const pt of this.lampPointLights) pt.intensity = isNight ? 28 : (isDusk ? 18 : 0);
    if (this.precipPoints) this.precipPoints.visible = isRain;
    if (this.starPoints) this.starPoints.material.opacity = isNight ? 0.82 : 0.0;
  }

  update(dt, elapsed, busPos) {
    // 1. Traffic lights cycle
    for (const tl of this.trafficLights) {
      const cyc = (elapsed + tl.phase) % 24.0;
      const isG = cyc < 13.0, isA = cyc >= 13.0 && cyc < 15.5, isR = cyc >= 15.5;
      tl.grn.color.setRGB(isG ? 0.12 : 0.02, isG ? 2.8 : 0.08, isG ? 0.72 : 0.04);
      tl.amb.color.setRGB(isA ? 2.8 : 0.06, isA ? 1.8 : 0.04, isA ? 0.12 : 0.01);
      tl.red.color.setRGB(isR ? 3.0 : 0.08, isR ? 0.14 : 0.01, isR ? 0.10 : 0.01);
    }

    // 2. Move 6 pooled streetlamp PointLights to the 6 nearest lamp posts around the bus!
    if (this.lampSpots.length && this.lampPointLights.length) {
      const nearest = this.lampSpots
        .map((p) => ({ p, d: (p.x - busPos.x) ** 2 + (p.z - busPos.z) ** 2 }))
        .sort((a, b) => a.d - b.d)
        .slice(0, this.lampPointLights.length);
      for (let i = 0; i < nearest.length; i++) {
        const pt = this.lampPointLights[i], p = nearest[i].p;
        pt.position.set(p.x, p.y - 0.3, p.z);
      }
    }

    // 3. Move Multi-Road AI Cars cleanly over all 3 bridges & avenues (yielding smoothly to player bus!)
    for (const c of this.aiCars) {
      let targetSpd = c.baseSpeed;
      const dToBus = Math.hypot(c.x - busPos.x, c.z - busPos.z);
      if (dToBus < 20) {
        const ahead = c.axis === "ew" ? (busPos.x - c.x) * c.dir : (busPos.z - c.z) * c.dir;
        const lat = c.axis === "ew" ? Math.abs(busPos.z - c.z) : Math.abs(busPos.x - c.x);
        if (ahead > 0 && ahead < 18 && lat < 2.9) targetSpd = 0.0;
      }
      c.speed += (targetSpd - c.speed) * Math.min(1, dt * 4.5);
      c.pos += c.dir * c.speed * dt;
      if (c.axis === "ew") {
        if (c.pos > 505) c.pos = -505;
        else if (c.pos < -505) c.pos = 505;
        c.x = c.pos; c.z = c.roadCoord + c.laneOff;
        const cy = getRoadElevation(c.x, c.z);
        const slope = getRoadSlope(c.x, c.z);
        c.mesh.position.set(c.x, cy, c.z);
        c.mesh.rotation.order = "YXZ";
        c.mesh.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        c.mesh.rotation.x = Math.atan(slope.dX * c.dir);
      } else {
        if (c.pos > 465) c.pos = -465;
        else if (c.pos < -465) c.pos = 465;
        c.x = c.roadCoord + c.laneOff; c.z = c.pos;
        c.mesh.position.set(c.x, 0, c.z);
      }
    }

    // 4. Move Green Bike-Lane E-Bikes!
    for (const eb of this.aiEBikes) {
      eb.pos += eb.dir * eb.speed * dt;
      if (eb.axis === "ew") {
        if (eb.pos > 505) eb.pos = -505;
        else if (eb.pos < -505) eb.pos = 505;
        const y = getRoadElevation(eb.pos, eb.roadCoord) + 0.02;
        eb.mesh.position.set(eb.pos, y, eb.roadCoord + eb.laneOff);
      } else {
        if (eb.pos > 465) eb.pos = -465;
        else if (eb.pos < -465) eb.pos = 465;
        eb.mesh.position.set(eb.roadCoord + eb.laneOff, 0.02, eb.pos);
      }
    }

    // 5. Follow bus with rain particles
    if (this.precipPoints && this.precipPoints.visible) {
      this.precipPoints.position.set(busPos.x, busPos.y || 0, busPos.z);
      const pos = this.precipPoints.geometry.attributes.position.array;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] -= 22.0 * dt;
        if (pos[i + 1] < 0) pos[i + 1] = 28.0;
      }
      this.precipPoints.geometry.attributes.position.needsUpdate = true;
    }
  }
}
