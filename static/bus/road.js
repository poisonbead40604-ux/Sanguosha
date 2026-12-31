// 15x EXPANDED BEIJING TONGZHOU DISTRICT (4,200m × 3,600m · 15.1 km²!)
// - 5 East-West 6-Lane Arterials × 4 North-South 6-Lane Boulevards (3.35m wide lanes = +10% wider!)
// - 20 Completely Unobstructed 56m×56m Intersections (ZERO sidewalks/curbs blocking turns!)
// - 6 Named Grand Canal Bridges w/ Overhead Gantry Signs
// - Deeply Shaded Multi-Color Chinese Buildings + Community Exercise Areas (健身区) + Underground Parking (地下车库 P) + Lush Trees
// - 140+ Live AI Traffic Cars/Taxis/SUVs + 160+ Bike/E-Bike/Delivery Riders + 180+ Walking Pedestrians (GPU-Instanced!)
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import {
  ROAD_NET,
  BRIDGES,
  BUS_ROUTES,
} from "./routes.js?v=bj4";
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
} from "./textures.js?v=bj4";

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

const ROAD_BRIDGES = BRIDGES.filter((b) => !b.pedestrianOnly);

export function getActiveBridge(x, z) {
  const ax = Math.abs(x);
  if (ax > ROAD_NET.BRIDGE_HALF_SPAN + 12) return null;
  for (const br of ROAD_BRIDGES) {
    if (Math.abs(z - br.z) < 22) return br;
  }
  return null;
}

export function getRoadElevation(x, z) {
  const ax = Math.abs(x);
  if (ax >= ROAD_NET.BRIDGE_HALF_SPAN) return 0.0;
  for (const br of ROAD_BRIDGES) {
    if (Math.abs(z - br.z) < 24) {
      return br.height * 0.5 * (1.0 + Math.cos((ax / ROAD_NET.BRIDGE_HALF_SPAN) * Math.PI));
    }
  }
  return 0.0;
}

export function getRoadSlope(x, z) {
  const ax = Math.abs(x);
  if (ax >= ROAD_NET.BRIDGE_HALF_SPAN) return { dX: 0.0, dZ: 0.0 };
  for (const br of ROAD_BRIDGES) {
    if (Math.abs(z - br.z) < 24) {
      const sgn = x >= 0 ? 1.0 : -1.0;
      const dX = -br.height * 0.5 * (Math.PI / ROAD_NET.BRIDGE_HALF_SPAN) * Math.sin((ax / ROAD_NET.BRIDGE_HALF_SPAN) * Math.PI) * sgn;
      return { dX, dZ: 0.0 };
    }
  }
  return { dX: 0.0, dZ: 0.0 };
}

// Huge unobstructed 6-lane containment (MAX_LAT = 9.2m) + wide 28m×28m open intersection turning aprons!
export function clampToRoadNetwork(x, z) {
  // Generous turnaround plazas at all road ends
  for (const rz of ROAD_NET.EW_ZS) {
    for (const ex of [ROAD_NET.EW_MIN_X, ROAD_NET.EW_MAX_X]) {
      if (Math.hypot(x - ex, z - rz) <= 36.0) return { x, z, bumped: false };
    }
  }
  for (const rx of ROAD_NET.NS_XS) {
    for (const ez of [ROAD_NET.NS_MIN_Z, ROAD_NET.NS_MAX_Z]) {
      if (Math.hypot(x - rx, z - ez) <= 36.0) return { x, z, bumped: false };
    }
  }

  // Wide unobstructed 56m×56m intersection turning zone at all 20 four-way intersections!
  for (const rx of ROAD_NET.NS_XS) {
    for (const rz of ROAD_NET.EW_ZS) {
      if (Math.abs(x - rx) <= 27.5 && Math.abs(z - rz) <= 27.5) {
        return { x, z, bumped: false };
      }
    }
  }

  // 6-lane guardrail sits at 10.62m -> safe bus center limit is 9.25m (plenty of room for 3 full lanes!)
  const MAX_LAT = 9.25;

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

  const onEW = minEW <= MAX_LAT && x >= ROAD_NET.EW_MIN_X - 32 && x <= ROAD_NET.EW_MAX_X + 32;
  const onNS = minNS <= MAX_LAT && z >= ROAD_NET.NS_MIN_Z - 32 && z <= ROAD_NET.NS_MAX_Z + 32;
  if (onEW || onNS) return { x, z, bumped: false };

  let nx = x, nz = z;
  if (minEW <= minNS) {
    nz = bestEW + Math.sign(z - bestEW || 1) * MAX_LAT;
    nx = Math.max(ROAD_NET.EW_MIN_X - 30, Math.min(ROAD_NET.EW_MAX_X + 30, x));
  } else {
    nx = bestNS + Math.sign(x - bestNS || 1) * MAX_LAT;
    nz = Math.max(ROAD_NET.NS_MIN_Z - 30, Math.min(ROAD_NET.NS_MAX_Z + 30, z));
  }
  return { x: nx, z: nz, bumped: true };
}

// Helper to split a road interval [start, end] cleanly around a sorted list of exclusion holes [(h0, h1), ...]
function splitInterval(start, end, holes) {
  const sorted = [...holes].sort((a, b) => a[0] - b[0]);
  const res = [];
  let cur = start;
  for (const [h0, h1] of sorted) {
    if (h1 <= start || h0 >= end) continue;
    if (h0 > cur + 1.0) res.push([cur, Math.min(h0, end)]);
    cur = Math.max(cur, h1);
  }
  if (end > cur + 1.0) res.push([cur, end]);
  return res;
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

    // Dense Multi-Road AI Motor Traffic (140+ vehicles), 160+ Bike Riders & 180+ Walking Pedestrians!
    this.aiCars = [];
    this.bikeGroups = [];   // InstancedMesh groups for 3 bike types
    this.bikeAgents = [];   // 165 active bike/e-bike/delivery riders!
    this.pedGroups = [];    // InstancedMesh groups for 4 pedestrian types
    this.pedAgents = [];    // 180 active walking pedestrians!
    this._dummy = new THREE.Object3D();

    this._buildCalibratedPBRMaterials();
    this._buildTongzhouRoadGridAndCanals();
    this._buildAllSixNamedBridges();
    this._buildWetReflectionsAndGrandCanalWater();
    this._buildWeatherParticlesAndStars();
    this._loadAndInstanceTongzhouCity();
  }

  _buildCalibratedPBRMaterials() {
    const asphaltEW = createAsphaltPBR(4, 150);
    const asphaltNS = createAsphaltPBR(4, 130);
    const asphaltSq = createAsphaltPBR(3, 3);
    const bikePBR   = createBeijingBikeLanePBR(38);
    const sidewalk  = createSidewalkPBR(2, 42);
    const metalNorm = createMetalScratchesNormal(2, 2);
    const woodPBR   = createWoodGrainPBR();
    const brickNorm = createBrickConcreteNormal(4, 4);
    const mapTex    = createBeijingShelterMapTexture();
    const stopTex   = createBeijingStopSignTexture();

    this.asphaltEWMat = new THREE.MeshStandardMaterial({
      map: asphaltEW.map, normalMap: asphaltEW.normalMap, normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: asphaltEW.roughnessMap, roughness: 0.72, metalness: 0.04, envMapIntensity: 1.05,
    });
    this.asphaltNSMat = new THREE.MeshStandardMaterial({
      map: asphaltNS.map, normalMap: asphaltNS.normalMap, normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: asphaltNS.roughnessMap, roughness: 0.72, metalness: 0.04, envMapIntensity: 1.05,
    });
    this.asphaltSqMat = new THREE.MeshStandardMaterial({
      map: asphaltSq.map, normalMap: asphaltSq.normalMap, normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: asphaltSq.roughnessMap, roughness: 0.74, metalness: 0.04, envMapIntensity: 1.0,
    });
    this.bikeLaneMat = new THREE.MeshStandardMaterial({
      map: bikePBR.map, normalMap: bikePBR.normalMap, normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.68, metalness: 0.04,
    });
    this.sidewalkMat = new THREE.MeshStandardMaterial({
      map: sidewalk.map, normalMap: sidewalk.normalMap, normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: sidewalk.roughnessMap, roughness: 0.84, metalness: 0.02,
    });
    this.contactShadowTex = createContactShadowTexture();

    this.m = {
      curb:            new THREE.MeshStandardMaterial({ color: 0xb0b5bc, normalMap: brickNorm, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.88, metalness: 0.02 }),
      ground:          new THREE.MeshStandardMaterial({ color: 0x222c24, roughness: 0.96, metalness: 0.0 }),
      dirtShoulder:    new THREE.MeshStandardMaterial({ color: 0x5c4f3d, roughness: 0.97, metalness: 0.0 }),
      canalBank:       new THREE.MeshStandardMaterial({ color: 0x767f8a, normalMap: brickNorm, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.86, metalness: 0.02 }),
      canalBed:        new THREE.MeshStandardMaterial({ color: 0x0a1c2e, roughness: 0.92, metalness: 0.0 }),
      lineYellow:      new THREE.MeshStandardMaterial({ color: 0xf4b41a, roughness: 0.62, metalness: 0.02 }),
      lineWhite:       new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.60, metalness: 0.02 }),
      busLaneYellow:   new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.65, metalness: 0.02 }),
      beijingFence:    new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.24, metalness: 0.35, clearcoat: 0.75, clearcoatRoughness: 0.14 }),
      bridgeSteel:     new THREE.MeshPhysicalMaterial({ color: 0xeaf1f8, normalMap: metalNorm, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.22, metalness: 0.72, clearcoat: 0.85, clearcoatRoughness: 0.10 }),
      bridgeBlueSteel: new THREE.MeshPhysicalMaterial({ color: 0x0284c7, normalMap: metalNorm, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.26, metalness: 0.68, clearcoat: 0.85, clearcoatRoughness: 0.12 }),
      bridgeConcrete:  new THREE.MeshStandardMaterial({ color: 0x8b95a3, normalMap: brickNorm, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.88, metalness: 0.04 }),
      bridgeCable:     new THREE.MeshStandardMaterial({ color: 0xdbe6f2, roughness: 0.35, metalness: 0.88 }),
      bridgeLedCyan:   new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.85, 2.85), toneMapped: false }),
      bridgeLedGold:   new THREE.MeshBasicMaterial({ color: new THREE.Color(2.75, 1.95, 0.65), toneMapped: false }),
      bridgeLedLotus:  new THREE.MeshBasicMaterial({ color: new THREE.Color(2.40, 1.45, 2.25), toneMapped: false }),

      darkSteel:       new THREE.MeshPhysicalMaterial({ color: 0x262e39, normalMap: metalNorm, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.34, metalness: 1.0, clearcoat: 0.32, clearcoatRoughness: 0.22 }),
      alumSilver:      new THREE.MeshPhysicalMaterial({ color: 0xc2ccd8, normalMap: metalNorm, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.24, metalness: 1.0, clearcoat: 0.45, clearcoatRoughness: 0.15 }),
      woodBench:       new THREE.MeshStandardMaterial({ map: woodPBR.map, normalMap: woodPBR.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.84, metalness: 0.0 }),
      shelterGlass:    new THREE.MeshPhysicalMaterial({ color: 0x99d0f2, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.34, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.45 }),
      shelterPoster:   new THREE.MeshBasicMaterial({ map: mapTex, color: new THREE.Color(1.12, 1.12, 1.12), toneMapped: false }),
      stopSignFace:    new THREE.MeshBasicMaterial({ map: stopTex, color: new THREE.Color(1.06, 1.06, 1.06), toneMapped: false }),
      bptRed:          new THREE.MeshPhysicalMaterial({ color: 0xc8102e, roughness: 0.20, metalness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.06 }),
      bptGold:         new THREE.MeshPhysicalMaterial({ color: 0xd9a844, normalMap: metalNorm, roughness: 0.24, metalness: 0.72, clearcoat: 0.85 }),
      lampGlow:        new THREE.MeshBasicMaterial({ color: new THREE.Color(3.1, 2.35, 1.25), toneMapped: false }),

      // Deeply Shaded Multi-Color Chinese Architectural Materials!
      archConcrete:     new THREE.MeshStandardMaterial({ color: 0x9aa2ae, normalMap: brickNorm, normalScale: new THREE.Vector2(0.75, 0.75), roughness: 0.86, metalness: 0.04 }),
      archWarmStone:    new THREE.MeshStandardMaterial({ color: 0xc8b89f, normalMap: brickNorm, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.88, metalness: 0.02 }),
      archTerracotta:   new THREE.MeshStandardMaterial({ color: 0xad5c43, normalMap: brickNorm, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.88, metalness: 0.02 }),
      archCream:        new THREE.MeshStandardMaterial({ color: 0xdfd5c3, normalMap: brickNorm, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.84, metalness: 0.02 }),
      archShadowRecess: new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.94, metalness: 0.05 }),
      archBrick:        new THREE.MeshStandardMaterial({ color: 0x965441, normalMap: brickNorm, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.90, metalness: 0.02 }),
      archAlumFin:      new THREE.MeshPhysicalMaterial({ color: 0xbec9d6, normalMap: metalNorm, roughness: 0.28, metalness: 0.92, clearcoat: 0.4 }),
      archGlassDark:    new THREE.MeshPhysicalMaterial({ color: 0x132438, roughness: 0.06, metalness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.75 }),
      archGlassWarm:    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.42, 1.16, 0.72), toneMapped: false }),
      heritageCrimson:  new THREE.MeshPhysicalMaterial({ color: 0x9e1b22, roughness: 0.34, metalness: 0.14, clearcoat: 0.65, clearcoatRoughness: 0.18 }),
      roofTileGrey:     new THREE.MeshStandardMaterial({ color: 0x454d58, normalMap: brickNorm, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.88, metalness: 0.05 }),
      marbleWhite:      new THREE.MeshStandardMaterial({ color: 0xe6eaef, normalMap: brickNorm, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.58, metalness: 0.04 }),
      shopSignRed:      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.35, 0.28), toneMapped: false }),
      shopSignGold:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.85, 0.42), toneMapped: false }),
      shopSignCyan:     new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 2.0, 2.4), toneMapped: false }),
      shopSignGreen:    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.30, 2.1, 0.85), toneMapped: false }),

      // Exercise Area & Underground Parking Garage Materials
      courtRed:         new THREE.MeshStandardMaterial({ color: 0xb23e38, roughness: 0.90, metalness: 0.0 }),
      courtBlue:        new THREE.MeshStandardMaterial({ color: 0x2c639c, roughness: 0.90, metalness: 0.0 }),
      fitYellow:        new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.26, metalness: 0.35, clearcoat: 0.8 }),
      fitBlue:          new THREE.MeshPhysicalMaterial({ color: 0x0284c7, roughness: 0.26, metalness: 0.35, clearcoat: 0.8 }),
      canopyBlue:       new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.52, clearcoat: 1.0 }),
      parkingDark:      new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.96, metalness: 0.0 }),

      // Vehicles, Pedestrians & Bike Riders
      carTaxiGreen:   new THREE.MeshPhysicalMaterial({ color: 0x15803d, roughness: 0.18, metalness: 0.30, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.4 }),
      carTaxiGold:    new THREE.MeshPhysicalMaterial({ color: 0xeab308, roughness: 0.20, metalness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.05 }),
      carBodySilver:  new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, roughness: 0.20, metalness: 0.72, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.5 }),
      carBodyBlack:   new THREE.MeshPhysicalMaterial({ color: 0x141922, roughness: 0.16, metalness: 0.42, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.5 }),
      carBodyBlue:    new THREE.MeshPhysicalMaterial({ color: 0x1d4ed8, roughness: 0.18, metalness: 0.50, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.45 }),
      carBodyWhite:   new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.18, metalness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.3 }),
      carGlass:       new THREE.MeshPhysicalMaterial({ color: 0x1b2b3d, roughness: 0.05, metalness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.5 }),
      carHead:        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.6, 2.1), toneMapped: false }),
      carTail:        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.18, 0.12), toneMapped: false }),
      headlightLens:  new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.6, 2.2), toneMapped: false }),
      tailLight:      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 0.16, 0.12), toneMapped: false }),
      tireRubber:     new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.90, metalness: 0.0 }),
      alloyRim:       new THREE.MeshPhysicalMaterial({ color: 0xc2cbd6, roughness: 0.24, metalness: 1.0, clearcoat: 0.4 }),
      skinTone:       new THREE.MeshStandardMaterial({ color: 0xdcb394, roughness: 0.78 }),
      hairBlack:      new THREE.MeshStandardMaterial({ color: 0x151519, roughness: 0.68 }),
      coatNavy:       new THREE.MeshStandardMaterial({ color: 0x203456, roughness: 0.86 }),
      coatRed:        new THREE.MeshStandardMaterial({ color: 0xbd2f34, roughness: 0.84 }),
      coatBeige:      new THREE.MeshStandardMaterial({ color: 0xc2ad8e, roughness: 0.86 }),
      coatTeal:       new THREE.MeshStandardMaterial({ color: 0x24757a, roughness: 0.85 }),
      pantsDark:      new THREE.MeshStandardMaterial({ color: 0x242832, roughness: 0.88 }),
      bikeBlue:       new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.25, metalness: 0.35, clearcoat: 0.85 }),
      bikeYellow:     new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.24, metalness: 0.22, clearcoat: 0.85 }),
      bikeWhite:      new THREE.MeshPhysicalMaterial({ color: 0xe6ebf2, roughness: 0.24, metalness: 0.25, clearcoat: 0.85 }),
      parkGrass:      new THREE.MeshStandardMaterial({ color: 0x284732, roughness: 0.94, metalness: 0.0 }),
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
    const RW = ROAD_NET.ROAD_HALF_W;      // 10.40m (6 lanes: 3 each way × 3.35m!)
    const GW = ROAD_NET.GUARDRAIL_OFFSET; // 10.62m
    const BW = ROAD_NET.BIKE_LANE_W;      // 3.20m
    const SW_IN = ROAD_NET.SIDEWALK_INNER;
    const SW_OUT = ROAD_NET.SIDEWALK_OUTER;
    const IC = ROAD_NET.INTERSECTION_CLEAR; // 27.0m — COMPLETELY UNOBSTRUCTED TURNING BOX!
    const CANAL_HW = ROAD_NET.CANAL_HALF_W;

    // 1. Massive 4.8km × 4.4km Ground Planes flanking the North Grand Canal!
    const westGnd = new THREE.Mesh(new THREE.PlaneGeometry(2400, 4400), this.m.ground);
    westGnd.rotation.x = -Math.PI / 2; westGnd.position.set(-CANAL_HW - 1200, -0.07, 0); westGnd.receiveShadow = true;
    this.group.add(westGnd);

    const eastGnd = new THREE.Mesh(new THREE.PlaneGeometry(2400, 4400), this.m.ground);
    eastGnd.rotation.x = -Math.PI / 2; eastGnd.position.set(CANAL_HW + 1200, -0.07, 0); eastGnd.receiveShadow = true;
    this.group.add(eastGnd);

    const bed = new THREE.Mesh(new THREE.PlaneGeometry(CANAL_HW * 2 + 14, 4400), this.m.canalBed);
    bed.rotation.x = -Math.PI / 2; bed.position.set(0, -2.6, 0); this.group.add(bed);
    for (const s of [-1, 1]) {
      batch.add("canalBank", s * (CANAL_HW + 2.5), -1.0, 0, 5.0, 2.8, 4200);
      batch.add("marbleWhite", s * (CANAL_HW + 0.6), 0.72, 0, 0.40, 0.78, 4200);
      const park = new THREE.Mesh(new THREE.PlaneGeometry(52, 4100), this.m.parkGrass);
      park.rotation.x = -Math.PI / 2; park.position.set(s * (CANAL_HW + 30), -0.03, 0); park.receiveShadow = true;
      this.group.add(park);
    }

    // 2. FIVE EAST-WEST 6-LANE ARTERIALS (Sidewalks, Curbs, Bike Lanes & Guardrails CLEANLY SPLIT AT EVERY NS INTERSECTION!)
    const ewHoles = [
      [-ROAD_NET.BRIDGE_HALF_SPAN, ROAD_NET.BRIDGE_HALF_SPAN],
      ...ROAD_NET.NS_XS.map((rx) => [rx - IC, rx + IC]),
    ];

    for (const rz of ROAD_NET.EW_ZS) {
      // Continuous flat asphalt West & East of the Grand Canal bridge
      for (const [x0, x1] of [[ROAD_NET.EW_MIN_X, -ROAD_NET.BRIDGE_HALF_SPAN], [ROAD_NET.BRIDGE_HALF_SPAN, ROAD_NET.EW_MAX_X]]) {
        const len = x1 - x0, cx = (x0 + x1) * 0.5;
        const road = new THREE.Mesh(new THREE.PlaneGeometry(len, RW * 2), this.asphaltEWMat);
        road.rotation.x = -Math.PI / 2; road.position.set(cx, 0.0, rz); road.receiveShadow = true;
        this.group.add(road);
      }

      // Segmented Bike Lanes, Curbs, Sidewalks, Guardrails & Markings — NEVER crossing any NS intersection!
      for (const [x0, x1] of splitInterval(ROAD_NET.EW_MIN_X, ROAD_NET.EW_MAX_X, ewHoles)) {
        const len = x1 - x0, cx = (x0 + x1) * 0.5;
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
          // Dusty China roadside verge strip outside sidewalk!
          batch.add("dirtShoulder", cx, 0.03, rz + s * (SW_OUT + 1.4), len, 0.08, 2.8);

          // White Beijing Guardrail (京式护栏)
          for (let gx = x0 + 8; gx <= x1 - 8; gx += 16) {
            batch.add("beijingFence", gx, 0.44, rz + s * GW, 14.4, 0.07, 0.06);
            batch.add("beijingFence", gx, 0.78, rz + s * GW, 14.4, 0.06, 0.05);
            batch.add("beijingFence", gx - 6.8, 0.42, rz + s * GW, 0.08, 0.82, 0.08);
          }
        }
        // Double-Yellow Centerline + 6-Lane White & Bus-Lane Yellow Dashed Dividers!
        for (let lx = x0 + 6; lx <= x1 - 6; lx += 12) {
          batch.add("lineYellow", lx, 0.016, rz - 0.15, 11.8, 0.008, 0.14);
          batch.add("lineYellow", lx, 0.016, rz + 0.15, 11.8, 0.008, 0.14);
          if (Math.floor((lx + 3000) / 12) % 2 === 0) {
            // Between Inner Fast & Middle Lane (±3.70m)
            batch.add("lineWhite", lx, 0.016, rz - 3.70, 5.2, 0.008, 0.13);
            batch.add("lineWhite", lx, 0.016, rz + 3.70, 5.2, 0.008, 0.13);
            // Authentic Chinese Yellow Dashed Bus-Only Lane Divider (±7.05m)!
            batch.add("busLaneYellow", lx, 0.016, rz - 7.05, 5.2, 0.008, 0.16);
            batch.add("busLaneYellow", lx, 0.016, rz + 7.05, 5.2, 0.008, 0.16);
          }
        }
      }

      for (const ex of [ROAD_NET.EW_MIN_X, ROAD_NET.EW_MAX_X]) {
        const plaza = new THREE.Mesh(new THREE.CircleGeometry(35, 32), this.asphaltSqMat);
        plaza.rotation.x = -Math.PI / 2; plaza.position.set(ex, 0.008, rz); plaza.receiveShadow = true;
        this.group.add(plaza);
      }
    }

    // 3. FOUR NORTH-SOUTH 6-LANE BOULEVARDS (Cleanly split around all 5 EW intersections!)
    const nsHoles = ROAD_NET.EW_ZS.map((rz) => [rz - IC, rz + IC]);

    for (const rx of ROAD_NET.NS_XS) {
      const totalLen = ROAD_NET.NS_MAX_Z - ROAD_NET.NS_MIN_Z;
      const road = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, totalLen), this.asphaltNSMat);
      road.rotation.x = -Math.PI / 2; road.position.set(rx, 0.004, 0); road.receiveShadow = true;
      this.group.add(road);

      for (const [z0, z1] of splitInterval(ROAD_NET.NS_MIN_Z, ROAD_NET.NS_MAX_Z, nsHoles)) {
        const len = z1 - z0, cz = (z0 + z1) * 0.5;
        for (const s of [-1, 1]) {
          const bk = new THREE.Mesh(new THREE.PlaneGeometry(BW, len), this.bikeLaneMat);
          bk.rotation.x = -Math.PI / 2; bk.position.set(rx + s * (GW + BW * 0.5 + 0.12), 0.015, cz); bk.receiveShadow = true;
          this.group.add(bk);

          const sw = new THREE.Mesh(new THREE.PlaneGeometry(SW_OUT - SW_IN, len), this.sidewalkMat);
          sw.rotation.x = -Math.PI / 2; sw.position.set(rx + s * ((SW_IN + SW_OUT) * 0.5), 0.14, cz); sw.receiveShadow = true;
          this.group.add(sw);

          batch.add("curb", rx + s * (SW_IN + 0.10), 0.08, cz, 0.24, 0.16, len);
          batch.add("dirtShoulder", rx + s * (SW_OUT + 1.4), 0.03, cz, 2.8, 0.08, len);

          for (let gz = z0 + 8; gz <= z1 - 8; gz += 16) {
            batch.add("beijingFence", rx + s * GW, 0.44, gz, 0.06, 0.07, 14.4);
            batch.add("beijingFence", rx + s * GW, 0.78, gz, 0.05, 0.06, 14.4);
            batch.add("beijingFence", rx + s * GW, 0.42, gz - 6.8, 0.08, 0.82, 0.08);
          }
        }
        for (let lz = z0 + 6; lz <= z1 - 6; lz += 12) {
          batch.add("lineYellow", rx - 0.15, 0.018, lz, 0.14, 0.008, 11.8);
          batch.add("lineYellow", rx + 0.15, 0.018, lz, 0.14, 0.008, 11.8);
          if (Math.floor((lz + 3000) / 12) % 2 === 0) {
            batch.add("lineWhite", rx - 3.70, 0.018, lz, 0.13, 0.008, 5.2);
            batch.add("lineWhite", rx + 3.70, 0.018, lz, 0.13, 0.008, 5.2);
            batch.add("busLaneYellow", rx - 7.05, 0.018, lz, 0.16, 0.008, 5.2);
            batch.add("busLaneYellow", rx + 7.05, 0.018, lz, 0.16, 0.008, 5.2);
          }
        }
      }

      for (const ez of [ROAD_NET.NS_MIN_Z, ROAD_NET.NS_MAX_Z]) {
        const plaza = new THREE.Mesh(new THREE.CircleGeometry(35, 32), this.asphaltSqMat);
        plaza.rotation.x = -Math.PI / 2; plaza.position.set(rx, 0.008, ez); plaza.receiveShadow = true;
        this.group.add(plaza);
      }
    }

    // 4. ALL 20 WIDE OPEN 56m×56m FOUR-WAY INTERSECTIONS (100% Clear Turning Radius + Set-Back Crosswalks!)
    for (const rx of ROAD_NET.NS_XS) {
      for (const rz of ROAD_NET.EW_ZS) {
        const sq = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), this.asphaltSqMat);
        sq.rotation.x = -Math.PI / 2; sq.position.set(rx, 0.011, rz); sq.receiveShadow = true;
        this.group.add(sq);
        // Zebra crosswalks set cleanly at ±23m so turning sweep is totally clear!
        for (let k = -9.0; k <= 9.0; k += 1.8) {
          batch.add("lineWhite", rx + k, 0.020, rz - 23.0, 0.65, 0.008, 3.8);
          batch.add("lineWhite", rx + k, 0.020, rz + 23.0, 0.65, 0.008, 3.8);
          batch.add("lineWhite", rx - 23.0, 0.020, rz + k, 3.8, 0.008, 0.65);
          batch.add("lineWhite", rx + 23.0, 0.020, rz + k, 3.8, 0.008, 0.65);
        }
      }
    }

    batch.build(this.m, this.group, new Set(["beijingFence"]), new Set(["curb", "canalBank", "marbleWhite", "dirtShoulder"]));
  }

  // =========================================================================
  // ALL 6 NAMED NORTH GRAND CANAL BRIDGES (5 SIX-LANE ROAD BRIDGES + 1 LOTUS BRIDGE!)
  // =========================================================================
  _buildAllSixNamedBridges() {
    const batch = new BoxBatcher();
    const RW = ROAD_NET.ROAD_HALF_W;      // 10.40m
    const GW = ROAD_NET.GUARDRAIL_OFFSET; // 10.62m
    const BW = ROAD_NET.BIKE_LANE_W;      // 3.20m
    const SPAN = ROAD_NET.BRIDGE_HALF_SPAN; // 140m
    const SEGS = 44;

    const buildRoadBridge = (br) => {
      const rz = br.z;
      const getY = (x) => br.height * 0.5 * (1.0 + Math.cos((Math.abs(x) / SPAN) * Math.PI));
      const getDX = (x) => -br.height * 0.5 * (Math.PI / SPAN) * Math.sin((Math.abs(x) / SPAN) * Math.PI) * (x >= 0 ? 1 : -1);

      const makeStripGeo = (zOff, halfWidth, yOff) => {
        const pos = [], norm = [], uv = [], idx = [];
        for (let i = 0; i <= SEGS; i++) {
          const t = i / SEGS, x = -SPAN + t * (SPAN * 2), y = getY(x) + yOff, dx = getDX(x);
          const nLen = Math.hypot(-dx, 1.0), nx = -dx / nLen, ny = 1.0 / nLen;
          pos.push(x, y, rz + zOff - halfWidth, x, y, rz + zOff + halfWidth);
          norm.push(nx, ny, 0, nx, ny, 0);
          uv.push(0, t * 26, 1, t * 26);
          if (i < SEGS) { const b = i * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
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
        bk.receiveShadow = true; this.group.add(bk);
        const sw = new THREE.Mesh(makeStripGeo(s * (GW + BW + 1.25), 1.15, 0.15), this.sidewalkMat);
        sw.receiveShadow = true; this.group.add(sw);
      }

      const stepX = (SPAN * 2) / SEGS;
      const outerZ = GW + BW + 2.35;
      for (let i = 0; i < SEGS; i++) {
        const x = -SPAN + (i + 0.5) * stepX, y = getY(x), rotZ = Math.atan(getDX(x));
        batch.add("bridgeConcrete", x, y - 0.78, rz, stepX + 0.18, 1.25, outerZ * 2, 0, 0, rotZ);
        batch.add("lineYellow", x, y + 0.028, rz - 0.15, stepX * 0.96, 0.01, 0.14, 0, 0, rotZ);
        batch.add("lineYellow", x, y + 0.028, rz + 0.15, stepX * 0.96, 0.01, 0.14, 0, 0, rotZ);
        if (i % 2 === 0) {
          batch.add("lineWhite", x, y + 0.028, rz - 3.70, stepX * 0.65, 0.01, 0.13, 0, 0, rotZ);
          batch.add("lineWhite", x, y + 0.028, rz + 3.70, stepX * 0.65, 0.01, 0.13, 0, 0, rotZ);
          batch.add("busLaneYellow", x, y + 0.028, rz - 7.05, stepX * 0.65, 0.01, 0.16, 0, 0, rotZ);
          batch.add("busLaneYellow", x, y + 0.028, rz + 7.05, stepX * 0.65, 0.01, 0.16, 0, 0, rotZ);
        }
        const railMat = br.style === "marble_arch" ? "marbleWhite" : (br.style === "cable" ? "bridgeBlueSteel" : "bridgeSteel");
        const ledMat  = br.style === "marble_arch" ? "bridgeLedGold" : "bridgeLedCyan";
        for (const s of [-1, 1]) {
          batch.add("beijingFence", x, y + 0.52, rz + s * GW, stepX * 0.95, 0.08, 0.06, 0, 0, rotZ);
          batch.add(railMat, x, y + 0.68, rz + s * outerZ, stepX + 0.08, 1.10, 0.36, 0, 0, rotZ);
          batch.add(ledMat,  x, y - 0.18, rz + s * (outerZ + 0.24), stepX * 0.95, 0.15, 0.08, 0, 0, rotZ);
        }
      }

      for (const px of [-50, 0, 50]) {
        const py = getY(px);
        batch.add("bridgeConcrete", px, (py - 1.2 - 2.6) * 0.5, rz, 4.2, py + 1.5, outerZ * 1.9);
      }

      const archZ = outerZ + 0.15;
      if (br.style === "twin_arch") {
        const archPts = 28;
        for (const s of [-1, 1]) {
          for (let i = 0; i < archPts; i++) {
            const t0 = i / archPts, t1 = (i + 1) / archPts;
            const x0 = -92 + t0 * 184, x1 = -92 + t1 * 184;
            const ay0 = getY(x0) + Math.sin(t0 * Math.PI) * 25.0, ay1 = getY(x1) + Math.sin(t1 * Math.PI) * 25.0;
            const segLen = Math.hypot(x1 - x0, ay1 - ay0), ang = Math.atan2(ay1 - ay0, x1 - x0);
            batch.add("bridgeSteel", (x0 + x1) * 0.5, (ay0 + ay1) * 0.5, rz + s * archZ, segLen + 0.25, 1.35, 1.0, 0, 0, ang);
            if (i > 1 && i < archPts - 1 && i % 2 === 0) {
              const dy = ay0 - getY(x0);
              batch.add("bridgeCable", x0, getY(x0) + dy * 0.5, rz + s * archZ, 0.15, dy, 0.15);
            }
          }
        }
        for (const cx of [-34, 0, 34]) {
          const t = (cx + 92) / 184, cy = getY(cx) + Math.sin(t * Math.PI) * 25.0;
          batch.add("bridgeSteel", cx, cy, rz, 0.95, 0.9, archZ * 2);
          batch.add("bridgeLedCyan", cx, cy - 0.5, rz, 0.26, 0.18, archZ * 1.9);
        }
      } else if (br.style === "cable") {
        for (const px of [-46, 46]) {
          const baseY = getY(px);
          for (const s of [-1, 1]) {
            batch.add("bridgeBlueSteel", px, baseY + 16.0, rz + s * archZ, 1.8, 32.0, 1.4);
            for (const dx of [-42, -28, -14, 14, 28, 42]) {
              const tx = px + dx, ty = getY(tx) + 0.5, topY = baseY + 30.0 - Math.abs(dx) * 0.18;
              const cLen = Math.hypot(tx - px, ty - topY), cAng = Math.atan2(ty - topY, tx - px);
              batch.add("bridgeCable", (px + tx) * 0.5, (topY + ty) * 0.5, rz + s * archZ, cLen, 0.13, 0.13, 0, 0, cAng);
            }
          }
          batch.add("bridgeBlueSteel", px, baseY + 27.0, rz, 1.3, 1.4, archZ * 2);
          batch.add("bridgeLedCyan",   px, baseY + 31.8, rz, 0.4, 0.4, archZ * 2);
        }
      } else if (br.style === "marble_arch") {
        for (let lx = -104; lx <= 104; lx += 16) {
          const ly = getY(lx);
          for (const s of [-1, 1]) {
            batch.add("marbleWhite",   lx, ly + 1.4, rz + s * archZ, 0.70, 2.3, 0.70);
            batch.add("bridgeLedGold", lx, ly + 2.85, rz + s * archZ, 0.58, 0.58, 0.58);
          }
        }
      }

      // Blue Overhead Chinese/English Bridge Name Gantry Signs at BOTH ends!
      const signTex = createBridgeGantrySignTexture(br.zh, br.en, `${br.roadZh} · ${br.roadEn}`);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex, color: new THREE.Color(1.18, 1.18, 1.18), toneMapped: false });
      const signGeo = new THREE.PlaneGeometry(14.0, 3.4);
      for (const endSign of [-1, 1]) {
        const gx = endSign * (SPAN + 8.5);
        batch.add("alumSilver", gx, 4.1, rz - (GW + 0.8), 0.40, 8.2, 0.40);
        batch.add("alumSilver", gx, 4.1, rz + (GW + 0.8), 0.40, 8.2, 0.40);
        batch.add("alumSilver", gx, 7.9, rz, 0.42, 0.46, (GW + 1.2) * 2);
        const board = new THREE.Mesh(signGeo, signMat);
        board.position.set(gx + endSign * 0.25, 7.4, rz);
        board.rotation.y = endSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.group.add(board);
        const boardBack = new THREE.Mesh(signGeo, signMat);
        boardBack.position.set(gx - endSign * 0.25, 7.4, rz);
        boardBack.rotation.y = endSign > 0 ? -Math.PI / 2 : Math.PI / 2;
        this.group.add(boardBack);
      }
    };

    for (const br of ROAD_BRIDGES) buildRoadBridge(br);

    // Scenic Lotus Bridge: 千荷泻露桥 at z = -360
    const qz = -360;
    for (let i = 0; i < 24; i++) {
      const t = i / 24, t1 = (i + 1) / 24;
      const x0 = -78 + t * 156, x1 = -78 + t1 * 156;
      const y0 = 0.6 + Math.sin(t * Math.PI) * 5.8, y1 = 0.6 + Math.sin(t1 * Math.PI) * 5.8;
      const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0);
      batch.add("marbleWhite",    (x0 + x1) * 0.5, (y0 + y1) * 0.5, qz, len + 0.2, 0.58, 6.8, 0, 0, ang);
      batch.add("bridgeLedLotus", (x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.55, qz + 3.45, len, 0.14, 0.12, 0, 0, ang);
      batch.add("bridgeLedLotus", (x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.55, qz - 3.45, len, 0.14, 0.12, 0, 0, ang);
      if (i % 4 === 2) {
        batch.add("bridgeSteel", (x0 + x1) * 0.5, y0 + 4.0, qz - 3.6, 0.48, 8.0, 0.48, 0, 0.22, 0);
        batch.add("bridgeSteel", (x0 + x1) * 0.5, y0 + 4.0, qz + 3.6, 0.48, 8.0, 0.48, 0, -0.22, 0);
        batch.add("bridgeSteel", (x0 + x1) * 0.5, y0 + 7.6, qz, 0.45, 0.45, 5.6);
      }
    }

    batch.build(this.m, this.group, new Set(["bridgeSteel", "bridgeBlueSteel", "bridgeConcrete", "alumSilver", "marbleWhite"]), new Set(["bridgeConcrete", "marbleWhite"]));
  }

  _buildWetReflectionsAndGrandCanalWater() {
    this.canalReflector = new Reflector(new THREE.PlaneGeometry(136, 3900), {
      clipBias: 0.004, textureWidth: 512, textureHeight: 512, color: 0x3b6088,
    });
    this.canalReflector.rotation.x = -Math.PI / 2;
    this.canalReflector.position.set(0, -1.78, 0);
    this.group.add(this.canalReflector);

    const waterTint = new THREE.Mesh(
      new THREE.PlaneGeometry(136, 3900),
      new THREE.MeshPhysicalMaterial({ color: 0x0f2d4a, roughness: 0.14, metalness: 0.12, transparent: true, opacity: 0.42, clearcoat: 1.0 })
    );
    waterTint.rotation.x = -Math.PI / 2;
    waterTint.position.set(0, -1.76, 0);
    this.group.add(waterTint);

    const roadMirror = new Reflector(new THREE.PlaneGeometry(460, ROAD_NET.ROAD_HALF_W * 2), {
      clipBias: 0.003, textureWidth: 512, textureHeight: 512, color: 0x8fa0b5,
    });
    const baseShader = roadMirror.material;
    if (baseShader && baseShader.uniforms) {
      baseShader.uniforms.uWetness = { value: 0.44 };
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
           float alpha = clamp((0.06 + fresnel * 0.72) * (0.35 + puddle * 0.65) * uWetness, 0.0, 0.64);
           vec4 base = vec4(refl, alpha);`
        )
        .replace("gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );", "gl_FragColor = vec4(base.rgb * color * 1.15, base.a);");
      this.reflectorUniforms = baseShader.uniforms;
    }
    roadMirror.rotation.x = -Math.PI / 2;
    roadMirror.position.set(-400, 0.012, 0);
    this.reflector = roadMirror;
    this.group.add(roadMirror);
  }

  _buildWeatherParticlesAndStars() {
    const count = 900, pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 85;
      pos[i * 3 + 1] = Math.random() * 28;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 85;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.precipPoints = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbfd8f5, size: 0.14, transparent: true, opacity: 0.38, depthWrite: false }));
    this.group.add(this.precipPoints);

    const sCount = 420, sPos = new Float32Array(sCount * 3);
    for (let i = 0; i < sCount; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.42, r = 460;
      sPos[i * 3] = Math.sin(ph) * Math.cos(th) * r;
      sPos[i * 3 + 1] = Math.cos(ph) * r + 30;
      sPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
    this.starPoints = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: 0xdbeafe, size: 1.5, transparent: true, opacity: 0.0, depthWrite: false }));
    this.group.add(this.starPoints);
  }

  _buildCommunityLandmarkSign(zh, en, x, y, z, rotY, bgHex, accentHex, w = 13.5, h = 3.2) {
    const tex = createCommunitySignTexture(zh, en, bgHex, accentHex);
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.20, 1.20, 1.20), toneMapped: false });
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
  // INSTANCED 15x TONGZHOU BUILDINGS, EXERCISE AREAS, UNDERGROUND PARKING,
  // TREES, 140+ CARS, 165+ BIKE RIDERS & 180+ PEDESTRIANS!
  // =========================================================================
  async _loadAndInstanceTongzhouCity() {
    const loader = new GLTFLoader();
    const [shG, lpG, sgG, vhG, prG, bdG, cpG, peG] = await Promise.all([
      loader.loadAsync("/static/models/beijing_shelter.glb"),
      loader.loadAsync("/static/models/beijing_streetlamp.glb"),
      loader.loadAsync("/static/models/beijing_signal.glb"),
      loader.loadAsync("/static/models/beijing_vehicles.glb"),
      loader.loadAsync("/static/models/beijing_props.glb"),
      loader.loadAsync("/static/models/beijing_buildings.glb?v=bj4"),
      loader.loadAsync("/static/models/beijing_community_props.glb?v=bj4"),
      loader.loadAsync("/static/models/beijing_people.glb?v=bj4"),
    ]);

    const applyPBR = (root) => {
      root.traverse((o) => {
        if (o.isMesh) {
          const mn = o.material && o.material.name;
          if (mn && this.m[mn]) o.material = this.m[mn];
          o.castShadow = mn !== "shelterGlass" && mn !== "archGlassWarm" && mn !== "canopyBlue";
          o.receiveShadow = true;
        }
      });
    };
    [shG, lpG, sgG, vhG, prG, bdG, cpG, peG].forEach((g) => applyPBR(g.scene));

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

    const rng = mulberry32(2026404);

    // 1. BUILDINGS, LANDMARKS, COMMUNITY EXERCISE AREAS (健身区) & UNDERGROUND PARKING (地下车库 P)!
    const bCBD      = bdG.scene.getObjectByName("CanalTower_CBD");
    const bResi     = bdG.scene.getObjectByName("TongzhouResi_Highrise");
    const bMall     = bdG.scene.getObjectByName("XinhuaMall_Plaza");
    const bPav      = bdG.scene.getObjectByName("CanalHeritage_Pavilion");
    const bBaihewan = bdG.scene.getObjectByName("BaihewanCommunity_Gate");
    const bPagoda   = bdG.scene.getObjectByName("Randeng_Pagoda");
    const cExercise = cpG.scene.getObjectByName("Community_ExerciseArea");
    const cParking  = cpG.scene.getObjectByName("Community_UndergroundParking");

    const cbdMats = [], resiMats = [], mallMats = [], pavMats = [], bhMats = [], pagMats = [];
    const exMats = [], pkMats = [], treeMats = [], willowMats = [], binMats = [], lampMats = [];

    // K2 百合湾小区 (K2 Baihewan Xiaoqu — Full Real Chinese Community: Gate + Towers + Exercise Area + Underground Parking + Courtyard Trees!)
    bhMats.push(mkMat(748, 0, -34, -Math.PI / 2, 1.15, 1.15, 1.15));
    bhMats.push(mkMat(676, 0, -108, 0, 1.05, 1.05, 1.05));
    this._buildCommunityLandmarkSign("K2 百合湾小区", "K2 BAIHEWAN XIAOQU · 通胡大街70号", 748, 9.6, -26, 0, "#1c1917", "#f59e0b", 14.5, 3.3);
    this._buildCommunityLandmarkSign("地下车库 P · 健身区", "UNDERGROUND PARKING & FITNESS", 712, 6.2, -32, 0, "#052e16", "#4ade80", 11.0, 2.5);
    exMats.push(mkMat(748, 0, -78, 0));                   // Baihewan Community Exercise Park right behind the gate!
    pkMats.push(mkMat(712, 0, -48, Math.PI));             // Baihewan Underground Parking Ramp right off Tonghu St!
    pkMats.push(mkMat(686, 0, -148, -Math.PI / 2));       // West-gate Underground Parking off Shuixian W Rd!
    for (const [bx, bz, ry] of [[748, -118, -Math.PI / 2], [792, -64, -Math.PI / 2], [792, -118, 0], [708, -102, 0], [750, -162, -Math.PI / 2]]) {
      resiMats.push(mkMat(bx, 0, bz, ry, 1.0, 1.12 + rng() * 0.25, 1.0));
    }
    // Lush community trees inside K2 Baihewan courtyard!
    for (let i = 0; i < 24; i++) {
      treeMats.push(mkMat(692 + rng() * 110, 0.1, -40 - rng() * 120, rng() * 6.28, 0.9 + rng() * 0.45, 0.95 + rng() * 0.4, 0.9 + rng() * 0.45));
    }

    // 武夷花园 (Wuyi Garden — Gate + Towers + Exercise Area + Underground Parking + Trees!)
    bhMats.push(mkMat(380, 0, 36, Math.PI / 2, 1.12, 1.12, 1.12));
    this._buildCommunityLandmarkSign("武夷花园", "WUYI GARDEN COMMUNITY", 380, 9.4, 27, Math.PI, "#0c4a6e", "#38bdf8", 12.5, 3.0);
    exMats.push(mkMat(380, 0, 78, Math.PI));
    pkMats.push(mkMat(418, 0, 48, 0));
    for (const [bx, bz] of [[342, 74], [418, 86], [380, 118]]) resiMats.push(mkMat(bx, 0, bz, Math.PI / 2, 1.0, 1.1 + rng() * 0.2, 1.0));
    for (let i = 0; i < 18; i++) treeMats.push(mkMat(335 + rng() * 95, 0.1, 44 + rng() * 80, rng() * 6.28, 0.9 + rng() * 0.4, 0.95 + rng() * 0.4, 0.9 + rng() * 0.4));

    // 运河湾小区, 玉桥西里, 翠福园, 万盛北街, 宋庄 — each with its own Exercise Area, Underground Parking & Trees!
    const communityHubs = [
      { zh: "运河湾小区",       en: "YUNHEWAN COMMUNITY",     x:   390, z:   680, side: -1, bg: "#3b0764", ac: "#c084fc" },
      { zh: "玉桥西里社区",     en: "YUQIAO XILI COMMUNITY",  x:  -840, z:   680, side: -1, bg: "#831843", ac: "#f472b6" },
      { zh: "翠福园小区",       en: "CUIFUYUAN COMMUNITY",    x: -1260, z:   680, side: -1, bg: "#4c1d95", ac: "#a78bfa" },
      { zh: "通州北苑 · 万达",  en: "TONGZHOU BEIYUAN PLAZA", x:  -980, z:   -36, side: -1, bg: "#7f1d1d", ac: "#fde047" },
      { zh: "八里桥枢纽",       en: "BALIQIAO TRANSIT HUB",   x: -1620, z:   -36, side: -1, bg: "#9f1239", ac: "#fda4af" },
      { zh: "古城西桥公交场站", en: "GUCHENG WEST BUS DEPOT", x:  1140, z:   -36, side: -1, bg: "#14532d", ac: "#4ade80" },
      { zh: "宋庄艺术区",       en: "SONGZHUANG ART DISTRICT",x:  1120, z:  -756, side: -1, bg: "#0f172a", ac: "#34d399" },
      { zh: "万盛北街 · 环球",  en: "WANSHENG · UNIVERSAL",   x:   745, z:  1400, side: -1, bg: "#713f12", ac: "#fbbf24" },
    ];
    for (const ch of communityHubs) {
      this._buildCommunityLandmarkSign(ch.zh, ch.en, ch.x, 8.6, ch.z + (ch.side < 0 ? 8 : -8), ch.side < 0 ? 0 : Math.PI, ch.bg, ch.ac, 13.5, 3.0);
      exMats.push(mkMat(ch.x - 18, 0, ch.z + ch.side * 24, 0));
      pkMats.push(mkMat(ch.x + 22, 0, ch.z + ch.side * 16, ch.side < 0 ? Math.PI : 0));
      for (let t = 0; t < 10; t++) {
        treeMats.push(mkMat(ch.x - 36 + rng() * 72, 0.1, ch.z + ch.side * (16 + rng() * 34), rng() * 6.28, 0.9 + rng() * 0.4, 0.95 + rng() * 0.35, 0.9 + rng() * 0.4));
      }
    }

    // 燃灯塔 (Randeng Pagoda) & 运河商务区 (Grand Canal CBD)
    pagMats.push(mkMat(-255, 0, -220, 0, 1.25, 1.25, 1.25));
    pavMats.push(mkMat(-255, 0, -160, -Math.PI / 2, 1.1, 1.1, 1.1));
    this._buildCommunityLandmarkSign("通州燃灯塔 · 大运河公园", "RANDENG PAGODA · GRAND CANAL", -255, 8.2, -32, 0, "#450a0a", "#fbbf24", 14.0, 3.1);
    for (const [bx, bz, scY] of [[210, -140, 1.45], [210, -220, 1.65], [210, -310, 1.55], [210, -410, 1.35], [285, -180, 1.50], [285, -280, 1.75], [285, -390, 1.40]]) {
      cbdMats.push(mkMat(bx, 0, bz, 0, 1.1, scY, 1.1));
    }
    this._buildCommunityLandmarkSign("北京城市副中心 · 运河商务区", "BEIJING SUB-CENTER · GRAND CANAL CBD", 225, 9.2, -30, 0, "#082f49", "#22d3ee", 15.0, 3.3);

    // 2. DENSE URBAN INFILL ACROSS ALL 5 EW ARTERIALS & 4 NS BOULEVARDS (Plus Extra Community Courtyards & Parking!)
    const nearRoadOrCanal = (x, z) => {
      if (Math.abs(x) < ROAD_NET.CANAL_HALF_W + 46) return true;
      for (const rz of ROAD_NET.EW_ZS) if (Math.abs(z - rz) < 33) return true;
      for (const rx of ROAD_NET.NS_XS) if (Math.abs(x - rx) < 33) return true;
      if (Math.hypot(x - 748, z + 70) < 62 || Math.hypot(x - 380, z - 70) < 52 || Math.hypot(x + 255, z + 210) < 55) return true;
      return false;
    };

    for (const rz of ROAD_NET.EW_ZS) {
      for (let x = -1960; x <= 1960; x += 58) {
        for (const s of [-1, 1]) {
          const bz = rz + s * 42.0;
          if (nearRoadOrCanal(x, bz)) continue;
          const ry = s < 0 ? -Math.PI / 2 : Math.PI / 2;
          const pick = rng(), scY = 0.85 + rng() * 0.55;
          if (pick < 0.22 && x > 150) cbdMats.push(mkMat(x, 0, bz, ry, 1.05, scY * 1.18, 1.05));
          else if (pick < 0.64) {
            resiMats.push(mkMat(x, 0, bz, ry, 1.05, scY, 1.05));
            // Add community trees, occasional exercise area or underground parking right next to residential blocks!
            if (rng() < 0.14) exMats.push(mkMat(x + 24, 0, bz + s * 12, 0));
            else if (rng() < 0.12) pkMats.push(mkMat(x - 22, 0, bz - s * 4, s < 0 ? Math.PI : 0));
          } else if (pick < 0.90) mallMats.push(mkMat(x, 0, bz, ry, 1.05, 0.85 + rng() * 0.35, 1.05));
          else pavMats.push(mkMat(x, 0, bz, ry, 1.0, 1.0, 1.0));
        }
      }
    }

    for (const rx of ROAD_NET.NS_XS) {
      for (let z = -1680; z <= 1680; z += 62) {
        for (const s of [-1, 1]) {
          const bx = rx + s * 42.0;
          if (nearRoadOrCanal(bx, z)) continue;
          const ry = s > 0 ? 0 : Math.PI;
          const pick = rng(), scY = 0.85 + rng() * 0.55;
          if (pick < 0.58) resiMats.push(mkMat(bx, 0, z, ry, 1.05, scY, 1.05));
          else if (pick < 0.88) mallMats.push(mkMat(bx, 0, z, ry, 1.05, 0.85 + rng() * 0.35, 1.05));
          else cbdMats.push(mkMat(bx, 0, z, ry, 1.0, scY * 1.12, 1.0));
        }
      }
    }

    instanceNode(bCBD, cbdMats, true, true);
    instanceNode(bResi, resiMats, true, true);
    instanceNode(bMall, mallMats, true, true);
    instanceNode(bPav, pavMats, true, true);
    instanceNode(bBaihewan, bhMats, true, true);
    instanceNode(bPagoda, pagMats, true, true);
    instanceNode(cExercise, exMats, true, true);
    instanceNode(cParking, pkMats, true, true);

    // 3. BUS SHELTERS AT ALL ROUTE STOPS!
    const shelterMats = [], seenStops = [];
    for (const r of Object.values(BUS_ROUTES)) {
      for (const st of r.stops) {
        if (seenStops.some((p) => Math.hypot(p.x - st.x, p.z - st.z) < 28)) continue;
        seenStops.push(st);
        const isEW = Math.abs(Math.sin(st.heading)) > 0.5;
        if (isEW) {
          const s = st.heading < 0 ? 1 : -1;
          const rz = ROAD_NET.EW_ZS.reduce((a, b) => Math.abs(b - st.z) < Math.abs(a - st.z) ? b : a);
          shelterMats.push(mkMat(st.x, 0.14, rz + s * 16.5, s > 0 ? Math.PI / 2 : -Math.PI / 2));
        } else {
          const s = Math.cos(st.heading) > 0 ? 1 : -1;
          const rx = ROAD_NET.NS_XS.reduce((a, b) => Math.abs(b - st.x) < Math.abs(a - st.x) ? b : a);
          shelterMats.push(mkMat(rx + s * 16.5, 0.14, st.z, s > 0 ? 0 : Math.PI));
        }
      }
    }
    instanceNode(shG.scene, shelterMats, true, true);

    // 4. STREETLAMPS, TREES & GRAND CANAL WILLOWS (Cleanly skipping all 20 intersections!)
    for (const rz of ROAD_NET.EW_ZS) {
      for (let x = -2020; x <= 2020; x += 68) {
        if (ROAD_NET.NS_XS.some((rx) => Math.abs(x - rx) < 32)) continue;
        const y = getRoadElevation(x, rz);
        const offZ = Math.abs(x) < ROAD_NET.BRIDGE_HALF_SPAN ? 14.5 : 15.0;
        for (const s of [-1, 1]) {
          lampMats.push(mkMat(x, y, rz + s * offZ, s > 0 ? Math.PI / 2 : -Math.PI / 2));
          this.lampSpots.push({ x, y: y + 8.75, z: rz + s * (offZ - 1.5) });
          if (Math.abs(x) > ROAD_NET.BRIDGE_HALF_SPAN + 10) {
            treeMats.push(mkMat(x + 20, 0.14, rz + s * 19.8, rng() * 6.28, 0.95 + rng() * 0.4, 0.95 + rng() * 0.4, 0.95 + rng() * 0.4));
            if (Math.abs(x) % 136 === 0) binMats.push(mkMat(x + 8, 0.14, rz + s * 15.8, 0));
          }
        }
      }
    }
    for (const rx of ROAD_NET.NS_XS) {
      for (let z = -1720; z <= 1720; z += 72) {
        if (ROAD_NET.EW_ZS.some((rz) => Math.abs(z - rz) < 32)) continue;
        for (const s of [-1, 1]) {
          lampMats.push(mkMat(rx + s * 15.0, 0, z, s > 0 ? 0 : Math.PI));
          this.lampSpots.push({ x: rx + s * 13.5, y: 8.75, z });
          treeMats.push(mkMat(rx + s * 19.8, 0.14, z + 22, rng() * 6.28, 0.95 + rng() * 0.4, 0.95 + rng() * 0.4, 0.95 + rng() * 0.4));
        }
      }
    }
    for (let z = -1720; z <= 1720; z += 34) {
      if (ROAD_NET.EW_ZS.some((rz) => Math.abs(z - rz) < 28) || Math.abs(z + 360) < 18) continue;
      for (const s of [-1, 1]) {
        willowMats.push(mkMat(s * (ROAD_NET.CANAL_HALF_W + 9 + rng() * 18), 0, z + (rng() - 0.5) * 8, rng() * 6.28, 1.2 + rng() * 0.45, 1.1 + rng() * 0.4, 1.2 + rng() * 0.45));
      }
    }

    instanceNode(lpG.scene, lampMats, false, true);
    instanceNode(prG.scene.getObjectByName("BeijingTree"), treeMats, true, true);
    instanceNode(prG.scene.getObjectByName("CanalWillow"), willowMats, true, true);
    instanceNode(prG.scene.getObjectByName("TrashBin"), binMats, false, true);

    // 5. VOLUMETRIC STREETLAMP HALOS & POOLED NEAREST LIGHTS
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
      const pt = new THREE.PointLight(0xffcf88, 22, 38, 1.5);
      this.group.add(pt);
      this.lampPointLights.push(pt);
    }

    // 6. TRAFFIC SIGNALS AT ALL 20 INTERSECTIONS (Placed cleanly outside the ±22m corners so zero poles block turning!)
    const sigTemplate = sgG.scene;
    for (const rx of ROAD_NET.NS_XS) {
      for (const rz of ROAD_NET.EW_ZS) {
        const phase = (Math.abs(rx) + Math.abs(rz)) * 0.008;
        for (const [ox, oz, ry] of [[-18.5, 18.5, 0], [18.5, -18.5, Math.PI]]) {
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

    // 7. WAY MORE TRAFFIC: 135 LIVE BEIJING CARS, TAXIS & SUVS ACROSS ALL 6-LANE AVENUES (Dynamically Recycled Near Player!)
    const carTemplates = [
      vhG.scene.getObjectByName("BeijingTaxi"),
      vhG.scene.getObjectByName("BeijingSedan"),
      vhG.scene.getObjectByName("BeijingSUV"),
      vhG.scene.getObjectByName("BeijingTaxi"),
    ].filter(Boolean);

    const LANES = ROAD_NET.LANE_CENTERS; // [2.02, 5.37, 8.72]
    for (let i = 0; i < 135; i++) {
      const tpl = carTemplates[i % carTemplates.length];
      if (!tpl) continue;
      const car = tpl.clone();
      const isEW = i < 85;
      const laneIdx = i % 3;
      const baseSpd = laneIdx === 0 ? 13.5 : (laneIdx === 1 ? 10.8 : 8.6);
      if (isEW) {
        const rz = ROAD_NET.EW_ZS[i % ROAD_NET.EW_ZS.length];
        const dir = i % 2 === 0 ? 1 : -1;
        const laneOff = dir * LANES[laneIdx];
        const pos = -1900 + ((i * 73) % 3800);
        car.position.set(pos, getRoadElevation(pos, rz), rz + laneOff);
        car.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        this.group.add(car);
        this.aiCars.push({ mesh: car, axis: "ew", roadCoord: rz, laneOff, pos, dir, speed: baseSpd, baseSpeed: baseSpd, x: pos, z: rz + laneOff });
      } else {
        const rx = ROAD_NET.NS_XS[i % ROAD_NET.NS_XS.length];
        const dir = i % 2 === 0 ? -1 : 1;
        const laneOff = -dir * LANES[laneIdx];
        const pos = -1650 + (((i - 85) * 97) % 3300);
        car.position.set(rx + laneOff, 0, pos);
        car.rotation.y = dir < 0 ? 0 : Math.PI;
        this.group.add(car);
        this.aiCars.push({ mesh: car, axis: "ns", roadCoord: rx, laneOff, pos, dir, speed: baseSpd, baseSpeed: baseSpd, x: rx + laneOff, z: pos });
      }
    }

    // 8. A LOT OF BIKE RIDERS (165 INSTANCED BLUE HELLOBIKE / YELLOW MEITUAN DELIVERY / WHITE COMMUTER E-BIKES!)
    const bikeNames = ["Bike_HelloBlue", "Bike_DeliveryYellow", "Bike_CommuterWhite"];
    const makeDynamicInstanced = (tpl, maxCount) => {
      const meshes = [];
      if (!tpl) return meshes;
      tpl.updateWorldMatrix(true, true);
      tpl.traverse((ch) => {
        if (!ch.isMesh) return;
        const im = new THREE.InstancedMesh(ch.geometry, ch.material, maxCount);
        im.frustumCulled = false;
        im.castShadow = true;
        im.receiveShadow = true;
        this.group.add(im);
        meshes.push({ im, localMat: ch.matrixWorld.clone() });
      });
      return meshes;
    };

    const BIKES_PER_TYPE = 55; // 55 × 3 = 165 active bike riders streaming around the player!
    bikeNames.forEach((name, tIdx) => {
      const meshes = makeDynamicInstanced(peG.scene.getObjectByName(name), BIKES_PER_TYPE);
      this.bikeGroups.push(meshes);
      for (let i = 0; i < BIKES_PER_TYPE; i++) {
        const isEW = i < 36;
        const dir = (i + tIdx) % 2 === 0 ? 1 : -1;
        const lateralJitter = (rng() - 0.5) * 1.9; // Spread naturally across the 3.2m wide green bike lane!
        const laneOff = (isEW ? dir : -dir) * (ROAD_NET.GUARDRAIL_OFFSET + 1.65) + lateralJitter;
        this.bikeAgents.push({
          typeIdx: tIdx, slot: i, axis: isEW ? "ew" : "ns",
          roadCoord: isEW ? 0 : 640, laneOff,
          pos: (rng() - 0.5) * 760, dir, speed: 4.5 + rng() * 4.2,
          wobblePhase: rng() * Math.PI * 2,
        });
      }
    });

    // 9. A LOT OF PEDESTRIANS (180 INSTANCED WALKING CHINESE COMMUTERS, SHOPPERS & ELDERS ON SIDEWALKS!)
    const pedNames = ["Ped_Navy", "Ped_Red", "Ped_Beige", "Ped_Teal"];
    const PEDS_PER_TYPE = 45; // 45 × 4 = 180 active walking pedestrians streaming around the player!
    pedNames.forEach((name, tIdx) => {
      const meshes = makeDynamicInstanced(peG.scene.getObjectByName(name), PEDS_PER_TYPE);
      this.pedGroups.push(meshes);
      for (let i = 0; i < PEDS_PER_TYPE; i++) {
        const isEW = i < 30;
        const side = i % 2 === 0 ? 1 : -1;
        const dir = (i + tIdx) % 3 === 0 ? 1 : -1;
        const swOff = side * (ROAD_NET.SIDEWALK_INNER + 1.5 + rng() * 5.2);
        this.pedAgents.push({
          typeIdx: tIdx, slot: i, axis: isEW ? "ew" : "ns",
          roadCoord: isEW ? 0 : 640, laneOff: swOff,
          pos: (rng() - 0.5) * 680, dir, speed: 1.15 + rng() * 0.75,
          walkPhase: rng() * Math.PI * 2,
        });
      }
    });
  }

  setWeatherVisuals(preset, quality) {
    const isNight = preset === "beijing_night";
    const isDusk  = preset === "beijing_dusk";
    const isRain  = preset === "beijing_dusk" || preset === "overcast_rain";

    const wetVal = isRain ? 0.50 : (isNight ? 0.22 : 0.06);
    if (this.reflectorUniforms) this.reflectorUniforms.uWetness.value = wetVal;
    if (this.reflector) this.reflector.visible = quality !== "performance" && wetVal > 0.05;
    if (this.canalReflector) this.canalReflector.visible = quality !== "performance";

    const rgh = isRain ? 0.52 : 0.80;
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

    // 2. Find nearest EW and NS road to the player so dense traffic, bike riders & pedestrians ALWAYS surround you!
    const nearEW = ROAD_NET.EW_ZS.reduce((a, b) => Math.abs(b - busPos.z) < Math.abs(a - busPos.z) ? b : a);
    const nearNS = ROAD_NET.NS_XS.reduce((a, b) => Math.abs(b - busPos.x) < Math.abs(a - busPos.x) ? b : a);

    // 3. Move 6 pooled streetlamp PointLights near bus
    if (this.lampSpots.length && this.lampPointLights.length) {
      let picked = [];
      for (let i = 0; i < this.lampSpots.length; i++) {
        const p = this.lampSpots[i];
        const d2 = (p.x - busPos.x) ** 2 + (p.z - busPos.z) ** 2;
        if (d2 < 24000) picked.push({ p, d2 });
      }
      picked.sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < this.lampPointLights.length; i++) {
        if (picked[i]) this.lampPointLights[i].position.set(picked[i].p.x, picked[i].p.y - 0.3, picked[i].p.z);
      }
    }

    // 4. Update 135 Live Beijing Cars (dynamically keeping heavy rush-hour density around the player!)
    for (let i = 0; i < this.aiCars.length; i++) {
      const c = this.aiCars[i];
      // Re-assign far-away cars smoothly onto the player's nearest EW / NS avenues!
      if (i % 3 !== 0) {
        if (c.axis === "ew" && Math.abs(c.roadCoord - nearEW) > 750) {
          c.roadCoord = nearEW; c.pos = busPos.x + (c.dir > 0 ? -380 : 380) + ((i * 31) % 240);
        } else if (c.axis === "ns" && Math.abs(c.roadCoord - nearNS) > 750) {
          c.roadCoord = nearNS; c.pos = busPos.z + (c.dir > 0 ? -380 : 380) + ((i * 31) % 240);
        }
      }
      let targetSpd = c.baseSpeed;
      const dToBus = Math.hypot(c.x - busPos.x, c.z - busPos.z);
      if (dToBus < 22) {
        const ahead = c.axis === "ew" ? (busPos.x - c.x) * c.dir : (busPos.z - c.z) * c.dir;
        const lat = c.axis === "ew" ? Math.abs(busPos.z - c.z) : Math.abs(busPos.x - c.x);
        if (ahead > 0 && ahead < 19 && lat < 2.6) targetSpd = 0.0;
      }
      c.speed += (targetSpd - c.speed) * Math.min(1, dt * 4.5);
      c.pos += c.dir * c.speed * dt;
      if (c.axis === "ew") {
        if (c.pos > busPos.x + 560 && Math.abs(c.roadCoord - nearEW) < 20) c.pos = busPos.x - 520;
        else if (c.pos < busPos.x - 560 && Math.abs(c.roadCoord - nearEW) < 20) c.pos = busPos.x + 520;
        if (c.pos > ROAD_NET.EW_MAX_X - 20) c.pos = ROAD_NET.EW_MIN_X + 20;
        else if (c.pos < ROAD_NET.EW_MIN_X + 20) c.pos = ROAD_NET.EW_MAX_X - 20;
        c.x = c.pos; c.z = c.roadCoord + c.laneOff;
        const cy = getRoadElevation(c.x, c.z), slope = getRoadSlope(c.x, c.z);
        c.mesh.position.set(c.x, cy, c.z);
        c.mesh.rotation.order = "YXZ";
        c.mesh.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        c.mesh.rotation.x = Math.atan(slope.dX * c.dir);
      } else {
        if (c.pos > busPos.z + 560 && Math.abs(c.roadCoord - nearNS) < 20) c.pos = busPos.z - 520;
        else if (c.pos < busPos.z - 560 && Math.abs(c.roadCoord - nearNS) < 20) c.pos = busPos.z + 520;
        if (c.pos > ROAD_NET.NS_MAX_Z - 20) c.pos = ROAD_NET.NS_MIN_Z + 20;
        else if (c.pos < ROAD_NET.NS_MIN_Z + 20) c.pos = ROAD_NET.NS_MAX_Z - 20;
        c.x = c.roadCoord + c.laneOff; c.z = c.pos;
        c.mesh.position.set(c.x, 0, c.z);
      }
    }

    // 5. Update 165 Instanced Bike & Delivery E-Bike Riders streaming along the Green Bike Lanes!
    const dummy = this._dummy;
    const tmpM = new THREE.Matrix4();
    if (this.bikeGroups.length) {
      for (const b of this.bikeAgents) {
        b.pos += b.dir * b.speed * dt;
        let wx, wy, wz, ry;
        if (b.axis === "ew") {
          b.roadCoord = nearEW;
          if (b.pos > busPos.x + 380) b.pos = busPos.x - 380;
          else if (b.pos < busPos.x - 380) b.pos = busPos.x + 380;
          wx = Math.max(ROAD_NET.EW_MIN_X + 25, Math.min(ROAD_NET.EW_MAX_X - 25, b.pos));
          wz = b.roadCoord + b.laneOff;
          wy = getRoadElevation(wx, wz) + 0.02;
          ry = b.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        } else {
          b.roadCoord = nearNS;
          if (b.pos > busPos.z + 380) b.pos = busPos.z - 380;
          else if (b.pos < busPos.z - 380) b.pos = busPos.z + 380;
          wx = b.roadCoord + b.laneOff;
          wz = Math.max(ROAD_NET.NS_MIN_Z + 25, Math.min(ROAD_NET.NS_MAX_Z - 25, b.pos));
          wy = 0.02;
          ry = b.dir < 0 ? 0 : Math.PI;
        }
        const tilt = Math.sin(elapsed * 4.5 + b.wobblePhase) * 0.04;
        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(0, ry, tilt);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        for (const part of this.bikeGroups[b.typeIdx]) {
          tmpM.multiplyMatrices(dummy.matrix, part.localMat);
          part.im.setMatrixAt(b.slot, tmpM);
        }
      }
      for (const grp of this.bikeGroups) for (const part of grp) part.im.instanceMatrix.needsUpdate = true;
    }

    // 6. Update 180 Instanced Walking Chinese Pedestrians along Sidewalks & Bus Stops!
    if (this.pedGroups.length) {
      for (const p of this.pedAgents) {
        p.pos += p.dir * p.speed * dt;
        let wx, wy, wz, ry;
        if (p.axis === "ew") {
          p.roadCoord = nearEW;
          if (p.pos > busPos.x + 340) p.pos = busPos.x - 340;
          else if (p.pos < busPos.x - 340) p.pos = busPos.x + 340;
          wx = Math.max(ROAD_NET.EW_MIN_X + 25, Math.min(ROAD_NET.EW_MAX_X - 25, p.pos));
          // Keep pedestrians cleanly off bridge midspans or walking on bridge sidewalk
          wz = p.roadCoord + (Math.abs(wx) < ROAD_NET.BRIDGE_HALF_SPAN ? Math.sign(p.laneOff) * 14.9 : p.laneOff);
          wy = getRoadElevation(wx, wz) + 0.14;
          ry = p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          p.roadCoord = nearNS;
          if (p.pos > busPos.z + 340) p.pos = busPos.z - 340;
          else if (p.pos < busPos.z - 340) p.pos = busPos.z + 340;
          wx = p.roadCoord + p.laneOff;
          wz = Math.max(ROAD_NET.NS_MIN_Z + 25, Math.min(ROAD_NET.NS_MAX_Z - 25, p.pos));
          wy = 0.14;
          ry = p.dir > 0 ? 0 : Math.PI;
        }
        const bob = Math.abs(Math.sin(elapsed * 6.5 + p.walkPhase)) * 0.055;
        dummy.position.set(wx, wy + bob, wz);
        dummy.rotation.set(0, ry, Math.sin(elapsed * 6.5 + p.walkPhase) * 0.035);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        for (const part of this.pedGroups[p.typeIdx]) {
          tmpM.multiplyMatrices(dummy.matrix, part.localMat);
          part.im.setMatrixAt(p.slot, tmpM);
        }
      }
      for (const grp of this.pedGroups) for (const part of grp) part.im.instanceMatrix.needsUpdate = true;
    }

    // 7. Follow bus with rain particles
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
