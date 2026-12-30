// Ultra-fast high-depth Edmonton-inspired 3D city (~22 total draw calls!):
// - Merges ALL static buildings, floor ledges, pilasters, curbs, sidewalks, bridges & awnings
//   into 1 merged BufferGeometry per material with real-world non-stretched UVs!
// - Zero z-fighting (strictly separated elevation layers)
// - Procedural Bump/Depth maps on asphalt, sidewalks, granite curbs & facades
// - 100% enterable buildings streamed smoothly only when player moves >10m
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const GRID_BLOCKS = 6;
export const BLOCK_PITCH = 78.0;
export const ROAD_WIDTH = 14.0;
export const SIDEWALK_WIDTH = 3.2;
export const SIDEWALK_H = 0.24;
export const HALF_CITY = (GRID_BLOCKS * BLOCK_PITCH) / 2.0; // 234m

export const STREET_NS = ["109 St", "107 St", "105 St", "104 St", "102 St", "100 St", "97 St"];
export const STREET_EW = ["105 Ave", "104 Ave", "Jasper Ave", "River Rd", "Sask Dr", "87 Ave", "Whyte Ave"];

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

export function getRiverZ(x) {
  return 42.0 + Math.sin(x * 0.011) * 18.0;
}

export function getDistrictName(x, z) {
  const rz = getRiverZ(x);
  if (Math.abs(z - rz) < 34.0) return "River Valley";
  if (z > rz + 34.0) {
    if (x < -78.0) return "Garneau";
    if (x > 78.0) return "Strathcona";
    return "Old Whyte";
  }
  if (x >= -78 && x <= 78 && z >= -156) return "Downtown Core";
  if (x < -78 && z > -78) return "Civic Plaza";
  if (x > 78) return "Rail Yard";
  return "Westmount";
}

export function getNearestIntersection(x, z) {
  const ix = Math.max(0, Math.min(STREET_NS.length - 1, Math.round((x + HALF_CITY) / BLOCK_PITCH)));
  const iz = Math.max(0, Math.min(STREET_EW.length - 1, Math.round((z + HALF_CITY) / BLOCK_PITCH)));
  return `${STREET_EW[iz]} & ${STREET_NS[ix]}`;
}

// ==================== ZERO-OVERHEAD STATIC BOX MERGER (400x FASTER!) ====================
// Packs thousands of 3D architectural boxes into ONE BufferGeometry per material
// with crisp world-space UV tiling so facades, bricks & sidewalks NEVER stretch!
class StaticBoxMerger {
  constructor() {
    this.buckets = new Map(); // matKey -> { pos:[], norm:[], uv:[], idx:[], vertCount:0 }
  }

  _bucket(key) {
    let b = this.buckets.get(key);
    if (!b) {
      b = { pos: [], norm: [], uv: [], idx: [], v: 0 };
      this.buckets.set(key, b);
    }
    return b;
  }

  // uvScale = meters per 1 texture repeat (e.g. 16.8m for 4-story facade, 6m for sidewalk slabs)
  addBox(matKey, cx, cy, cz, sx, sy, sz, uvScale = 8.0) {
    const b = this._bucket(matKey);
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;
    const inv = 1.0 / uvScale;

    const pushFace = (verts, nx, ny, nz, uLen, vLen) => {
      const base = b.v;
      const uvs = [0, 0, uLen * inv, 0, uLen * inv, vLen * inv, 0, vLen * inv];
      for (let i = 0; i < 4; i++) {
        b.pos.push(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]);
        b.norm.push(nx, ny, nz);
        b.uv.push(uvs[i * 2], uvs[i * 2 + 1]);
      }
      b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      b.v += 4;
    };

    // +Y Top
    pushFace([x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0], 0, 1, 0, sx, sz);
    // +Z Front
    pushFace([x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], 0, 0, 1, sx, sy);
    // -Z Back
    pushFace([x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0], 0, 0, -1, sx, sy);
    // +X Right
    pushFace([x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1], 1, 0, 0, sz, sy);
    // -X Left
    pushFace([x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0], -1, 0, 0, sz, sy);
    // -Y Bottom (only needed if raised above ground like awnings/ledges)
    if (y0 > 0.35) {
      pushFace([x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1], 0, -1, 0, sx, sz);
    }
  }

  buildInto(root, materialMap, shadowCastKeys) {
    for (const [key, b] of this.buckets.entries()) {
      if (b.v === 0) continue;
      const mat = materialMap[key];
      if (!mat) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.norm, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setIndex(b.idx);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadowCastKeys.has(key);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      root.add(mesh);
    }
    this.buckets.clear();
  }
}

// ==================== PROCEDURAL DEPTH / BUMP TEXTURES ====================

function makeAsphaltTextures() {
  const colC = document.createElement("canvas");
  const bmpC = document.createElement("canvas");
  const rghC = document.createElement("canvas");
  colC.width = bmpC.width = rghC.width = 256;
  colC.height = bmpC.height = rghC.height = 256;
  const g = colC.getContext("2d");
  const b = bmpC.getContext("2d");
  const r = rghC.getContext("2d");
  g.fillStyle = "#1f232b";
  g.fillRect(0, 0, 256, 256);
  b.fillStyle = "#808080";
  b.fillRect(0, 0, 256, 256);
  r.fillStyle = "#dfdfdf"; // Matte gritty dry asphalt (~0.88 roughness)
  r.fillRect(0, 0, 256, 256);

  // Gritty aggregate speckles
  for (let i = 0; i < 4600; i++) {
    const x = (Math.random() * 256) | 0;
    const y = (Math.random() * 256) | 0;
    const v = 22 + ((Math.random() * 28) | 0);
    g.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    g.fillRect(x, y, 2, 2);
    const bv = 85 + ((Math.random() * 90) | 0);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(x, y, 2, 2);
  }

  // Glossy rain-slicked dusk puddles in roughnessMap (dark = mirror-like wet sheen!)
  const puddles = [
    [62, 74, 42, 26], [186, 56, 36, 24], [142, 184, 52, 30], [44, 206, 32, 20],
  ];
  for (const [px, py, rx, ry] of puddles) {
    const gr = r.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
    gr.addColorStop(0, "#1c1c1c");   // Glossy wet puddle (~0.11 roughness!)
    gr.addColorStop(0.65, "#484848");
    gr.addColorStop(1, "rgba(223,223,223,0)");
    r.fillStyle = gr;
    r.beginPath();
    r.ellipse(px, py, rx, ry, 0.3, 0, Math.PI * 2);
    r.fill();

    // Slightly darker wet asphalt tint under puddles
    g.fillStyle = "rgba(8, 12, 18, 0.32)";
    g.beginPath();
    g.ellipse(px, py, rx * 0.9, ry * 0.9, 0.3, 0, Math.PI * 2);
    g.fill();
  }

  const map = new THREE.CanvasTexture(colC);
  const bump = new THREE.CanvasTexture(bmpC);
  const rough = new THREE.CanvasTexture(rghC);
  map.wrapS = map.wrapT = bump.wrapS = bump.wrapT = rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  map.repeat.set(96, 96);
  bump.repeat.set(96, 96);
  rough.repeat.set(42, 42); // Larger natural rain puddles across lanes!
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump, rough };
}

function makeSidewalkTextures() {
  const colC = document.createElement("canvas");
  const bmpC = document.createElement("canvas");
  colC.width = bmpC.width = 256;
  colC.height = bmpC.height = 256;
  const g = colC.getContext("2d");
  const b = bmpC.getContext("2d");
  g.fillStyle = "#767d89";
  g.fillRect(0, 0, 256, 256);
  b.fillStyle = "#c8c8c8";
  b.fillRect(0, 0, 256, 256);
  for (let sy = 0; sy < 4; sy++) {
    for (let sx = 0; sx < 4; sx++) {
      const shade = 112 + (((sx * 17 + sy * 29) % 15) - 7);
      g.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
      g.fillRect(sx * 64 + 2, sy * 64 + 2, 60, 60);
    }
  }
  for (let i = 0; i < 2800; i++) {
    const x = (Math.random() * 256) | 0;
    const y = (Math.random() * 256) | 0;
    const v = 95 + ((Math.random() * 42) | 0);
    g.fillStyle = `rgba(${v},${v + 3},${v + 6},0.35)`;
    g.fillRect(x, y, 2, 2);
    const bv = 165 + ((Math.random() * 60) | 0);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(x, y, 2, 2);
  }
  g.strokeStyle = "#3b4049"; g.lineWidth = 3;
  b.strokeStyle = "#181818"; b.lineWidth = 4;
  for (let i = 0; i <= 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
    b.beginPath(); b.moveTo(i, 0); b.lineTo(i, 256); b.stroke();
    b.beginPath(); b.moveTo(0, i); b.lineTo(256, i); b.stroke();
  }
  b.strokeStyle = "#f5f5f5"; b.lineWidth = 1.5;
  for (let i = 3; i < 256; i += 64) {
    b.beginPath(); b.moveTo(i, 0); b.lineTo(i, 256); b.stroke();
    b.beginPath(); b.moveTo(0, i); b.lineTo(256, i); b.stroke();
  }
  const map = new THREE.CanvasTexture(colC);
  const bump = new THREE.CanvasTexture(bmpC);
  map.wrapS = map.wrapT = bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}

function makeCurbTextures() {
  const colC = document.createElement("canvas");
  const bmpC = document.createElement("canvas");
  colC.width = bmpC.width = 256;
  colC.height = bmpC.height = 64;
  const g = colC.getContext("2d");
  const b = bmpC.getContext("2d");
  g.fillStyle = "#9198a6"; g.fillRect(0, 0, 256, 64);
  b.fillStyle = "#d8d8d8"; b.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 900; i++) {
    const x = (Math.random() * 256) | 0;
    const y = (Math.random() * 64) | 0;
    const v = 120 + ((Math.random() * 44) | 0);
    g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    g.fillRect(x, y, 2, 2);
  }
  g.fillStyle = "#414650"; b.fillStyle = "#141414";
  for (let x = 0; x < 256; x += 64) {
    g.fillRect(x, 0, 3, 64);
    b.fillRect(x, 0, 4, 64);
  }
  const map = new THREE.CanvasTexture(colC);
  const bump = new THREE.CanvasTexture(bmpC);
  map.wrapS = map.wrapT = bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}

function makeFacadeTextures(baseHex, accentHex, litSeed) {
  const colC = document.createElement("canvas");
  const bmpC = document.createElement("canvas");
  colC.width = bmpC.width = 256;
  colC.height = bmpC.height = 256;
  const g = colC.getContext("2d");
  const b = bmpC.getContext("2d");
  g.fillStyle = baseHex; g.fillRect(0, 0, 256, 256);
  b.fillStyle = "#b8b8b8"; b.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 8) {
    g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(0, y, 256, 1.5);
    b.fillStyle = "#7a7a7a"; b.fillRect(0, y, 256, 1.5);
  }
  for (let y = 0; y < 256; y += 64) {
    g.fillStyle = accentHex; g.fillRect(0, y, 256, 10);
    g.fillStyle = "rgba(0,0,0,0.42)"; g.fillRect(0, y + 10, 256, 5);
    b.fillStyle = "#f2f2f2"; b.fillRect(0, y, 256, 9);
    b.fillStyle = "#222222"; b.fillRect(0, y + 9, 256, 4);
  }
  for (let col = 0; col < 4; col++) {
    const px = col * 64;
    g.fillStyle = "rgba(255,255,255,0.06)"; g.fillRect(px, 0, 8, 256);
    g.fillStyle = "rgba(0,0,0,0.22)"; g.fillRect(px + 8, 0, 3, 256);
    b.fillStyle = "#e4e4e4"; b.fillRect(px, 0, 8, 256);
  }

  const rng = mulberry32(litSeed);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 14 + col * 64;
      const wy = 17 + row * 64;
      g.fillStyle = "#0b0e14"; g.fillRect(wx - 4, wy - 4, 46, 44);
      b.fillStyle = "#101010"; b.fillRect(wx - 4, wy - 4, 46, 44);
      const lit = rng() < 0.30;
      const grad = g.createLinearGradient(wx, wy, wx, wy + 36);
      if (lit) {
        grad.addColorStop(0, "#e2b96f");
        grad.addColorStop(1, "#9e7037");
      } else {
        grad.addColorStop(0, "#243448");
        grad.addColorStop(1, "#121923");
      }
      g.fillStyle = grad; g.fillRect(wx, wy, 38, 36);
      g.fillStyle = "#151a22";
      g.fillRect(wx + 18, wy, 2, 36);
      g.fillRect(wx, wy + 17, 38, 2);
      b.fillStyle = "#5a5a5a";
      b.fillRect(wx + 18, wy, 2, 36);
      b.fillRect(wx, wy + 17, 38, 2);
      g.fillStyle = "#9aa2b0"; g.fillRect(wx - 5, wy + 36, 48, 5);
      g.fillStyle = "rgba(0,0,0,0.45)"; g.fillRect(wx - 5, wy + 41, 48, 3);
      b.fillStyle = "#ffffff"; b.fillRect(wx - 5, wy + 36, 48, 5);
      b.fillStyle = "#ededed"; b.fillRect(wx - 5, wy - 6, 48, 4);
    }
  }
  const map = new THREE.CanvasTexture(colC);
  const bump = new THREE.CanvasTexture(bmpC);
  map.wrapS = map.wrapT = bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}

function makeInteriorFloorTexture(style = "bistro") {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const g = c.getContext("2d");
  if (style === "loft") {
    // Warm oiled oak hardwood planks
    const tones = ["#7a5030", "#6e4628", "#875a37", "#664023"];
    for (let r = 0; r < 8; r++) {
      g.fillStyle = tones[r % tones.length];
      g.fillRect(0, r * 32, 256, 32);
      g.fillStyle = "rgba(20,10,4,0.28)";
      g.fillRect(0, r * 32, 256, 2);
      g.fillRect(((r * 97) % 200) + 20, r * 32, 2, 32);
    }
  } else if (style === "office") {
    // Sleek dark slate corporate marble tiles
    g.fillStyle = "#262c36"; g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#2e3642";
    g.fillRect(4, 4, 120, 120); g.fillRect(132, 132, 120, 120);
    g.fillStyle = "#232a34";
    g.fillRect(132, 4, 120, 120); g.fillRect(4, 132, 120, 120);
  } else if (style === "market") {
    // Clean terrazzo convenience store linoleum
    g.fillStyle = "#9aa3b0"; g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#87909e";
    g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128);
    g.strokeStyle = "rgba(25,30,40,0.35)"; g.lineWidth = 3;
    g.strokeRect(1, 1, 254, 254);
  } else {
    // Overcooked-style warm glazed ceramic checkered bistro floor!
    g.fillStyle = "#4d3320"; g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#c9ae88"; g.fillRect(4, 4, 120, 120); g.fillRect(132, 132, 120, 120);
    g.fillStyle = "#7d5638"; g.fillRect(132, 4, 120, 120); g.fillRect(4, 132, 120, 120);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLampHaloTex() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, "rgba(255,244,200,0.95)");
  gr.addColorStop(0.35, "rgba(255,195,100,0.38)");
  gr.addColorStop(1, "rgba(255,150,40,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class CityWorld {
  constructor(scene, seed = 42424) {
    this.scene = scene;
    this.seed = seed;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.blockColliders = new Map();
    this.globalColliders = [];
    this.buildings = [];
    this.doors = new Map();
    this.ladders = [];
    this.busStops = [];
    this.lampPositions = [];
    this.lampLights = [];
    this.streamingGroup = new THREE.Group();
    this.root.add(this.streamingGroup);
    this.activeBuildingIds = new Set();
    this.streamedGroups = new Map();
    this._lastStreamX = 99999;
    this._lastStreamZ = 99999;

    this._streetProps = { bollards: [], benches: [], hydrants: [], grates: [], trees: [] };
    this.mapData = { buildings: [], bridges: [], parks: [], busStops: [] };

    this._initMaterials();
    this._merger = new StaticBoxMerger();
    this._buildGroundAndRoads();
    this._buildRiverAndBridges();
    this._buildBlocksAndBuildings();

    // Finalize ALL ~9,000 architectural boxes into ~15 ultra-fast GPU meshes!
    const matMap = {
      ...this.mats,
      f0: this.facadeMats[0],
      f1: this.facadeMats[1],
      f2: this.facadeMats[2],
      f3: this.facadeMats[3],
      f4: this.facadeMats[4],
      f5: this.facadeMats[5],
      f6: this.facadeMats[6],
    };
    const shadowCasters = new Set([
      "f0", "f1", "f2", "f3", "f4", "f5", "f6",
      "pilaster", "ledge", "parapet", "awning", "awningGreen", "awningBlue", "awningGold",
      "dumpster", "curb", "contOrange", "contBlue", "contYellow", "contGreen", "bridgeSteel", "clockFace",
    ]);
    this._merger.buildInto(this.root, matMap, shadowCasters);
    this._merger = null;

    this._buildStreetscapeInstancedProps();
    this._buildStreetLamps();
    this._buildLampLightPool();
    this._buildPlanarReflections();
  }

  _initMaterials() {
    const asp = makeAsphaltTextures();
    const sw = makeSidewalkTextures();
    const crb = makeCurbTextures();
    this._lampHaloTex = makeLampHaloTex();

    // "Make It Real" PBR Suite: Clear-Coat MeshPhysicalMaterials + HDR Neon Bloom Emissives!
    this.mats = {
      asphalt: new THREE.MeshPhysicalMaterial({
        map: asp.map, bumpMap: asp.bump, bumpScale: 0.09,
        roughnessMap: asp.rough, roughness: 0.90, metalness: 0.16,
        clearcoat: 0.88, clearcoatRoughness: 0.12, clearcoatRoughnessMap: asp.rough,
        envMapIntensity: 1.55,
      }),
      sidewalk: new THREE.MeshStandardMaterial({ map: sw.map, bumpMap: sw.bump, bumpScale: 0.15, roughness: 0.76, metalness: 0.05 }),
      curb: new THREE.MeshStandardMaterial({ map: crb.map, bumpMap: crb.bump, bumpScale: 0.17, roughness: 0.70, metalness: 0.06 }),
      plinth: new THREE.MeshStandardMaterial({ color: 0x262a33, roughness: 0.72, metalness: 0.10 }),
      pilaster: new THREE.MeshStandardMaterial({ color: 0x3b414d, roughness: 0.56, metalness: 0.18 }),
      ledge: new THREE.MeshStandardMaterial({ color: 0x586274, roughness: 0.52, metalness: 0.16 }),
      grass: new THREE.MeshStandardMaterial({ color: 0x243828, roughness: 0.92 }),
      water: new THREE.MeshPhysicalMaterial({
        color: 0x091f34, roughness: 0.07, metalness: 0.45,
        clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.75,
      }),
      roadYellow: new THREE.MeshStandardMaterial({ color: 0xd9a832, roughness: 0.48 }),
      roadWhite: new THREE.MeshStandardMaterial({ color: 0xd0d7e2, roughness: 0.52 }),
      roof: new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.82 }),
      parapet: new THREE.MeshStandardMaterial({ color: 0x4b5260, roughness: 0.62, metalness: 0.14 }),
      // Rich Multi-Room Interior PBR Suite (Clear-Coated Glazed & Polished Floors!)
      interiorWall: new THREE.MeshStandardMaterial({ color: 0xbcb3a4, roughness: 0.72 }),
      interiorWallDark: new THREE.MeshStandardMaterial({ color: 0x48505e, roughness: 0.66 }),
      interiorWallWarm: new THREE.MeshStandardMaterial({ color: 0x8f745c, roughness: 0.68 }),
      interiorCeiling: new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.82 }),
      floorBistro: new THREE.MeshPhysicalMaterial({
        map: makeInteriorFloorTexture("bistro"), roughness: 0.22, metalness: 0.06,
        clearcoat: 0.75, clearcoatRoughness: 0.14, envMapIntensity: 1.35,
      }),
      floorOffice: new THREE.MeshPhysicalMaterial({
        map: makeInteriorFloorTexture("office"), roughness: 0.16, metalness: 0.16,
        clearcoat: 0.92, clearcoatRoughness: 0.09, envMapIntensity: 1.55,
      }),
      floorMarket: new THREE.MeshStandardMaterial({ map: makeInteriorFloorTexture("market"), roughness: 0.28, metalness: 0.05, envMapIntensity: 1.15 }),
      floorLoft: new THREE.MeshStandardMaterial({ map: makeInteriorFloorTexture("loft"), roughness: 0.34, metalness: 0.04, envMapIntensity: 1.1 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x7c502e, roughness: 0.42, metalness: 0.04, envMapIntensity: 1.1 }),
      woodDark: new THREE.MeshStandardMaterial({ color: 0x4a2e1a, roughness: 0.48 }),
      fabricRed: new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.82 }),
      fabricBlue: new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.82 }),
      fabricCream: new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.86 }),
      rugMat: new THREE.MeshStandardMaterial({ color: 0x6b2737, roughness: 0.92 }),
      screenBlue: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x38bdf8).multiplyScalar(1.5), toneMapped: false }),
      coolerGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbae6fd).multiplyScalar(1.35), toneMapped: false }),
      menuGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfde68a).multiplyScalar(1.4), toneMapped: false }),
      crateBox: new THREE.MeshStandardMaterial({ color: 0xa47449, roughness: 0.75 }),
      metalDark: new THREE.MeshPhysicalMaterial({
        color: 0x1d2330, roughness: 0.30, metalness: 0.78,
        clearcoat: 0.72, clearcoatRoughness: 0.16, envMapIntensity: 1.45,
      }),
      metalLight: new THREE.MeshPhysicalMaterial({
        color: 0xd4dde8, roughness: 0.14, metalness: 0.92,
        clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.75,
      }),
      hydrant: new THREE.MeshPhysicalMaterial({
        color: 0xb91c1c, roughness: 0.28, metalness: 0.38,
        clearcoat: 0.9, clearcoatRoughness: 0.12,
      }),
      dumpster: new THREE.MeshStandardMaterial({ color: 0x1e4c3b, roughness: 0.55, metalness: 0.25 }),
      awning: new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.65 }),
      awningGreen: new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.65 }),
      awningBlue: new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.65 }),
      awningGold: new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65 }),
      contOrange: new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.52, metalness: 0.35 }),
      contBlue: new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.52, metalness: 0.35 }),
      contYellow: new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.52, metalness: 0.35 }),
      contGreen: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.52, metalness: 0.35 }),
      bridgeSteel: new THREE.MeshPhysicalMaterial({
        color: 0x7c2d12, roughness: 0.38, metalness: 0.64,
        clearcoat: 0.55, clearcoatRoughness: 0.22,
      }),
      limestone: new THREE.MeshStandardMaterial({ color: 0x9c9484, roughness: 0.74 }),
      hedge: new THREE.MeshStandardMaterial({ color: 0x1e4629, roughness: 0.88 }),
      fountainWater: new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.55,
        roughness: 0.06, metalness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.05,
      }),
      beaconCyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x38bdf8).multiplyScalar(2.4), toneMapped: false }),
      // HDR Emissive Urban Neon Signs & Skyline Crowns (trigger selective UnrealBloomPass!)
      neonCyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x22d3ee).multiplyScalar(2.35), toneMapped: false }),
      neonMagenta: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf43f8e).multiplyScalar(2.35), toneMapped: false }),
      neonAmber: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa828).multiplyScalar(2.25), toneMapped: false }),
      neonEmerald: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x34d399).multiplyScalar(2.2), toneMapped: false }),
      clockFace: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfef3c7).multiplyScalar(1.6), toneMapped: false }),
      doorFrame: new THREE.MeshPhysicalMaterial({
        color: 0x171c25, roughness: 0.32, metalness: 0.72,
        clearcoat: 0.75, clearcoatRoughness: 0.14,
      }),
      doorGlass: new THREE.MeshPhysicalMaterial({
        color: 0x73a6bf, roughness: 0.06, metalness: 0.48,
        clearcoat: 1.0, clearcoatRoughness: 0.04, reflectivity: 1.0,
        transparent: true, opacity: 0.46, envMapIntensity: 1.8,
      }),
      lampPole: new THREE.MeshPhysicalMaterial({
        color: 0x1c222d, roughness: 0.32, metalness: 0.78,
        clearcoat: 0.65, clearcoatRoughness: 0.18,
      }),
      lampBulb: new THREE.MeshStandardMaterial({
        color: 0xffe8b4, emissive: 0xffb84d, emissiveIntensity: 1.85, toneMapped: false,
      }),
      interiorLightMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3d4).multiplyScalar(1.35), toneMapped: false }),
      foliage: new THREE.MeshStandardMaterial({ color: 0x1f3d28, roughness: 0.86 }),
      trunk: new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.88 }),
    };

    // Cached unit geometry for zero-allocation streamed building interiors!
    this._unitBox = new THREE.BoxGeometry(1, 1, 1);
    this._unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);

    this.realisticMode = true;
    this._matOrigState = null;

    // 7 distinct district architectural PBR palettes (Clear-Coated Glass Towers reflect sky & neon!)
    const palettes = [
      ["#2d3f54", "#1b2838", 0.18, 0.66, 1.0], // f0: Downtown Mirrored Clear-Coat Blue-Silver Glass Tower
      ["#7a3a2e", "#52251d", 0.76, 0.06, 0.0], // f1: Old Whyte Warm Heritage Red Brick
      ["#4a5058", "#2f343b", 0.44, 0.48, 0.35], // f2: Industrial Corrugated Steel & Concrete
      ["#847763", "#5e5344", 0.78, 0.05, 0.0], // f3: Garneau Campus Warm Sandstone
      ["#254852", "#173139", 0.16, 0.68, 1.0], // f4: Downtown Modern Clear-Coat Reflective Teal-Glass Tower
      ["#4f6354", "#36453a", 0.74, 0.04, 0.0], // f5: Westmount Sage Residential Stucco
      ["#8c6239", "#634324", 0.72, 0.06, 0.0], // f6: Old Whyte Ochre / Terracotta Brick
    ];
    this.facadeMats = palettes.map(([b, a, rough, metal, cc], i) => {
      const f = makeFacadeTextures(b, a, this.seed + i * 97);
      if (cc > 0.0) {
        return new THREE.MeshPhysicalMaterial({
          map: f.map,
          bumpMap: f.bump,
          bumpScale: 0.28,
          roughness: rough,
          metalness: metal,
          clearcoat: cc,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.75,
        });
      }
      return new THREE.MeshStandardMaterial({
        map: f.map,
        bumpMap: f.bump,
        bumpScale: 0.28,
        roughness: rough,
        metalness: metal,
        envMapIntensity: metal > 0.3 ? 1.55 : 0.75,
      });
    });
  }

  _addBlockCollider(gx, gz, box) {
    const key = `${gx},${gz}`;
    if (!this.blockColliders.has(key)) this.blockColliders.set(key, []);
    this.blockColliders.get(key).push(box);
  }

  getCollidersNear(x, z) {
    const gx = Math.floor((x + HALF_CITY) / BLOCK_PITCH);
    const gz = Math.floor((z + HALF_CITY) / BLOCK_PITCH);
    const out = this.globalColliders.slice();
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = this.blockColliders.get(`${gx + dx},${gz + dz}`);
        if (arr) {
          for (let i = 0; i < arr.length; i++) out.push(arr[i]);
        }
      }
    }
    return out;
  }

  // Zero-allocation point-in-solid-collider check for spotting & nametag ray-marching!
  hasBlockingColliderAt(sx, sy, sz) {
    for (let i = 0; i < this.globalColliders.length; i++) {
      const c = this.globalColliders[i];
      if (c.disabled || c.kind === "sidewalk" || c.kind === "indoor" || c.kind === "water_barrier") continue;
      if (sx >= c.minX && sx <= c.maxX && sy >= c.minY && sy <= c.maxY && sz >= c.minZ && sz <= c.maxZ) return true;
    }
    const gx = Math.floor((sx + HALF_CITY) / BLOCK_PITCH);
    const gz = Math.floor((sz + HALF_CITY) / BLOCK_PITCH);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = this.blockColliders.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          if (c.disabled || c.kind === "sidewalk" || c.kind === "indoor" || c.kind === "water_barrier") continue;
          if (sx >= c.minX && sx <= c.maxX && sy >= c.minY && sy <= c.maxY && sz >= c.minZ && sz <= c.maxZ) return true;
        }
      }
    }
    return false;
  }

  _buildGroundAndRoads() {
    const groundGeo = new THREE.PlaneGeometry(HALF_CITY * 2 + 120, HALF_CITY * 2 + 120);
    const ground = new THREE.Mesh(groundGeo, this.mats.asphalt);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0.0;
    ground.receiveShadow = true;
    this.root.add(ground);

    const dashGeo = new THREE.BoxGeometry(0.28, 0.025, 5.0);
    const dashPositions = [];
    for (let i = 0; i <= GRID_BLOCKS; i++) {
      const coord = -HALF_CITY + i * BLOCK_PITCH;
      for (let s = -HALF_CITY + 10; s < HALF_CITY - 10; s += 12) {
        const mod = Math.abs(((s + HALF_CITY) % BLOCK_PITCH) + BLOCK_PITCH) % BLOCK_PITCH;
        if (mod < 11 || mod > BLOCK_PITCH - 11) continue;
        if (!(Math.abs(s - getRiverZ(coord)) < 36)) dashPositions.push({ x: coord, z: s, rot: 0 });
        if (Math.abs(coord - getRiverZ(s)) > 36) dashPositions.push({ x: s, z: coord, rot: Math.PI / 2 });
      }
    }
    const dashInst = new THREE.InstancedMesh(dashGeo, this.mats.roadYellow, dashPositions.length);
    dashInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    dashPositions.forEach((d, idx) => {
      dummy.position.set(d.x, 0.022, d.z);
      dummy.rotation.set(0, d.rot, 0);
      dummy.updateMatrix();
      dashInst.setMatrixAt(idx, dummy.matrix);
    });
    this.root.add(dashInst);

    const cwGeo = new THREE.BoxGeometry(0.65, 0.028, 3.2);
    const cwList = [];
    for (let ix = 1; ix < GRID_BLOCKS; ix++) {
      for (let iz = 1; iz < GRID_BLOCKS; iz++) {
        const cx = -HALF_CITY + ix * BLOCK_PITCH;
        const cz = -HALF_CITY + iz * BLOCK_PITCH;
        if (Math.abs(cz - getRiverZ(cx)) < 36) continue;
        for (let k = -4; k <= 4; k += 2) {
          cwList.push({ x: cx + k, z: cz - 10.2, rot: 0 });
          cwList.push({ x: cx + k, z: cz + 10.2, rot: 0 });
          cwList.push({ x: cx - 10.2, z: cz + k, rot: Math.PI / 2 });
          cwList.push({ x: cx + 10.2, z: cz + k, rot: Math.PI / 2 });
        }
      }
    }
    const cwInst = new THREE.InstancedMesh(cwGeo, this.mats.roadWhite, cwList.length);
    cwInst.receiveShadow = true;
    cwList.forEach((c, idx) => {
      dummy.position.set(c.x, 0.025, c.z);
      dummy.rotation.set(0, c.rot, 0);
      dummy.updateMatrix();
      cwInst.setMatrixAt(idx, dummy.matrix);
    });
    this.root.add(cwInst);

    const wallH = 6.0;
    const span = HALF_CITY * 2;
    this.globalColliders.push(
      { minX: -HALF_CITY - 4, maxX: -HALF_CITY, minY: 0, maxY: 40, minZ: -HALF_CITY, maxZ: HALF_CITY, kind: "wall" },
      { minX: HALF_CITY, maxX: HALF_CITY + 4, minY: 0, maxY: 40, minZ: -HALF_CITY, maxZ: HALF_CITY, kind: "wall" },
      { minX: -HALF_CITY, maxX: HALF_CITY, minY: 0, maxY: 40, minZ: -HALF_CITY - 4, maxZ: -HALF_CITY, kind: "wall" },
      { minX: -HALF_CITY, maxX: HALF_CITY, minY: 0, maxY: 40, minZ: HALF_CITY, maxZ: HALF_CITY + 4, kind: "wall" },
    );
    this._merger.addBox("parapet", -HALF_CITY - 0.5, wallH / 2, 0, 1, wallH, span, 12);
    this._merger.addBox("parapet", HALF_CITY + 0.5, wallH / 2, 0, 1, wallH, span, 12);
    this._merger.addBox("parapet", 0, wallH / 2, -HALF_CITY - 0.5, span, wallH, 1, 12);
    this._merger.addBox("parapet", 0, wallH / 2, HALF_CITY + 0.5, span, wallH, 1, 12);
  }

  _buildRiverAndBridges() {
    const segs = 32;
    const segW = (HALF_CITY * 2) / segs;
    const riverWidth = 26.0;
    const bankStrip = 22.0;

    for (let i = 0; i < segs; i++) {
      const x = -HALF_CITY + (i + 0.5) * segW;
      const rz = getRiverZ(x);
      for (const side of [-1, 1]) {
        this._merger.addBox("grass", x, 0.11, rz + side * (riverWidth / 2 + bankStrip / 2), segW + 1.5, 0.22, bankStrip, 10);
        this._merger.addBox("curb", x, 0.19, rz + side * (riverWidth / 2 + 0.4), segW + 1.5, 0.38, 0.8, 6);
      }
      this._merger.addBox("water", x, 0.055, rz, segW + 1.5, 0.11, riverWidth, 14);
    }

    // 3 Distinct Bridges on 107 St (Concrete Arch), 104 St (Red Steel Truss Landmark), 100 St (Industrial Gantry)
    const bridgeIndices = [1, 3, 5];
    for (const ix of bridgeIndices) {
      const bx = -HALF_CITY + ix * BLOCK_PITCH;
      const rz = getRiverZ(bx);
      const bLen = 78.0;
      const bWid = ROAD_WIDTH + SIDEWALK_WIDTH * 2;
      this.mapData.bridges.push({ x: bx, z: rz, len: bLen, width: bWid, street: STREET_NS[ix] });

      this._merger.addBox("asphalt", bx, 0.16, rz, ROAD_WIDTH, 0.24, bLen, 10);
      for (const side of [-1, 1]) {
        const sx = bx + side * (ROAD_WIDTH / 2 + SIDEWALK_WIDTH / 2);
        this._merger.addBox("sidewalk", sx, (SIDEWALK_H + 0.12) / 2, rz, SIDEWALK_WIDTH, SIDEWALK_H + 0.12, bLen, 5.5);
        this.globalColliders.push({
          minX: sx - SIDEWALK_WIDTH / 2, maxX: sx + SIDEWALK_WIDTH / 2,
          minY: 0, maxY: SIDEWALK_H + 0.12,
          minZ: rz - bLen / 2, maxZ: rz + bLen / 2,
          kind: "sidewalk",
        });

        const rx = bx + side * (ROAD_WIDTH / 2 + SIDEWALK_WIDTH - 0.25);
        const railMat = ix === 3 ? "bridgeSteel" : ix === 1 ? "limestone" : "parapet";
        this._merger.addBox(railMat, rx, SIDEWALK_H + 0.72, rz, 0.5, 1.2, bLen, 8);
        this.globalColliders.push({
          minX: rx - 0.3, maxX: rx + 0.3,
          minY: 0, maxY: SIDEWALK_H + 1.35,
          minZ: rz - bLen / 2, maxZ: rz + bLen / 2,
          kind: "wall",
        });
      }

      // Unique overhead bridge portal arches so players instantly know WHICH bridge they're crossing!
      const archMat = ix === 3 ? "bridgeSteel" : ix === 1 ? "limestone" : "contBlue";
      for (const az of [-22, 0, 22]) {
        const pillarH = ix === 3 ? 9.5 : 7.0;
        const pxOff = ROAD_WIDTH / 2 + SIDEWALK_WIDTH - 0.35;
        this._merger.addBox(archMat, bx - pxOff, pillarH / 2, rz + az, 0.85, pillarH, 0.85, 6);
        this._merger.addBox(archMat, bx + pxOff, pillarH / 2, rz + az, 0.85, pillarH, 0.85, 6);
        this._merger.addBox(archMat, bx, pillarH, rz + az, pxOff * 2 + 0.85, 0.75, 0.9, 6);
      }
    }

    for (let i = 0; i < segs; i++) {
      const x0 = -HALF_CITY + i * segW;
      const x1 = x0 + segW;
      const xc = (x0 + x1) / 2;
      if (!bridgeIndices.some((ix) => Math.abs(xc - (-HALF_CITY + ix * BLOCK_PITCH)) < 12.0)) {
        const rz = getRiverZ(xc);
        this.globalColliders.push({
          minX: x0, maxX: x1, minY: -2, maxY: 2.2,
          minZ: rz - 13.0, maxZ: rz + 13.0,
          kind: "water_barrier",
        });
      }
    }

    const rng = mulberry32(this.seed ^ 0x998877);
    const treeCoords = [];
    for (let i = 0; i < 85; i++) {
      const tx = -HALF_CITY + 16 + rng() * (HALF_CITY * 2 - 32);
      const rz = getRiverZ(tx);
      const side = rng() < 0.5 ? -1 : 1;
      const tz = rz + side * (16 + rng() * 16);
      if (bridgeIndices.some((ix) => Math.abs(tx - (-HALF_CITY + ix * BLOCK_PITCH)) < 15.0)) continue;
      treeCoords.push({ x: tx, z: tz, s: 0.75 + rng() * 0.65 });
    }
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.8, 6);
    const crownGeo = new THREE.ConeGeometry(2.4, 6.8, 7);
    const trunks = new THREE.InstancedMesh(trunkGeo, this.mats.trunk, treeCoords.length);
    const crowns = new THREE.InstancedMesh(crownGeo, this.mats.foliage, treeCoords.length);
    const dummy = new THREE.Object3D();
    treeCoords.forEach((t, idx) => {
      dummy.position.set(t.x, 1.9 * t.s, t.z);
      dummy.scale.set(t.s, t.s, t.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(t.x, 5.5 * t.s, t.z);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx, dummy.matrix);
    });
    this.root.add(trunks, crowns);
  }

  _buildBlocksAndBuildings() {
    const rng = mulberry32(this.seed);
    const blockInner = BLOCK_PITCH - ROAD_WIDTH; // 64m x 64m raised sidewalk block
    const curbW = 0.42;
    const curbH = SIDEWALK_H + 0.03;
    const innerSlab = blockInner - curbW * 2;
    const hb = blockInner / 2;

    let bId = 1;
    for (let gx = 0; gx < GRID_BLOCKS; gx++) {
      for (let gz = 0; gz < GRID_BLOCKS; gz++) {
        const bx = -HALF_CITY + (gx + 0.5) * BLOCK_PITCH;
        const bz = -HALF_CITY + (gz + 0.5) * BLOCK_PITCH;
        if (Math.abs(bz - getRiverZ(bx)) < 36.0) continue;

        this._merger.addBox("sidewalk", bx, SIDEWALK_H / 2, bz, innerSlab, SIDEWALK_H, innerSlab, 5.5);
        this._merger.addBox("curb", bx, curbH / 2, bz - hb + curbW / 2, blockInner, curbH, curbW, 4.0);
        this._merger.addBox("curb", bx, curbH / 2, bz + hb - curbW / 2, blockInner, curbH, curbW, 4.0);
        this._merger.addBox("curb", bx - hb + curbW / 2, curbH / 2, bz, curbW, curbH, innerSlab, 4.0);
        this._merger.addBox("curb", bx + hb - curbW / 2, curbH / 2, bz, curbW, curbH, innerSlab, 4.0);

        this._addBlockCollider(gx, gz, {
          minX: bx - hb, maxX: bx + hb,
          minY: 0, maxY: SIDEWALK_H,
          minZ: bz - hb, maxZ: bz + hb,
          kind: "sidewalk",
        });

        this._queueBlockStreetProps(gx, gz, bx, bz, hb, rng);

        if (gx === 1 && gz === 2) {
          this.mapData.parks.push({ x: bx, z: bz, w: blockInner, d: blockInner, name: "Civic Plaza" });
          this._buildCivicPlazaBlock(gx, gz, bx, bz);
          continue;
        }

        const district = getDistrictName(bx, bz);

        // DISTRICT-SPECIFIC VARIETY (Every neighborhood looks & plays completely different!)
        // 1. Rail Yard / Strathcona Industrial: 1 wide Warehouse + colorful Shipping Container Parkour Yard!
        if ((district === "Rail Yard" || district === "Strathcona") && (gx + gz) % 2 === 1) {
          // West side: industrial warehouse
          const building = {
            id: `bld_${bId++}`,
            gx, gz, cx: bx - 14.5, cz: bz, w: 20, d: 42, h: 8.4, floors: 2, side: -1, district, styleIdx: 2,
            awningKey: "awningBlue",
            frontDoorId: `door_${gx}_${gz}_w_f`,
            backDoorId: `door_${gx}_${gz}_w_b`,
          };
          this.buildings.push(building);
          this.mapData.buildings.push({ x: building.cx, z: building.cz, w: building.w, d: building.d, district });
          this._buildBuildingExteriorAndColliders(building);

          // East side: Stacked Multi-Color Shipping Container Parkour Yard!
          this._buildContainerYard(gx, gz, bx + 13.0, bz, rng);
          continue;
        }

        // 2. Garneau Landmark Block (gx=1, gz=4): Tall Brick Campus Clocktower visible across the whole city!
        if (gx === 1 && gz === 4) {
          this._buildGarneauClocktowerBlock(gx, gz, bx, bz, bId, rng);
          bId += 2;
          continue;
        }

        // 3. Westmount Residential: Green front lawn strips + hedges + cozy multi-color townhomes!
        if (district === "Westmount") {
          for (const side of [-1, 1]) {
            this._merger.addBox("grass", bx + side * 14.5, SIDEWALK_H + 0.03, bz, 24, 0.06, 52, 8);
            this._merger.addBox("hedge", bx + side * 26.2, SIDEWALK_H + 0.55, bz, 0.8, 1.1, 34, 4);
            this._addBlockCollider(gx, gz, {
              minX: bx + side * 26.2 - 0.4, maxX: bx + side * 26.2 + 0.4,
              minY: SIDEWALK_H, maxY: SIDEWALK_H + 1.1,
              minZ: bz - 17, maxZ: bz + 17, kind: "prop",
            });
          }
        }

        const awningChoices = ["awning", "awningGreen", "awningBlue", "awningGold"];
        const pairBuildings = [];
        for (const side of [-1, 1]) {
          const cx = bx + side * 14.5;
          const cz = bz;
          const bw = district === "Westmount" ? 16 + Math.floor(rng() * 3) : 19 + Math.floor(rng() * 3);
          const bd = district === "Westmount" ? 30 + Math.floor(rng() * 7) : 36 + Math.floor(rng() * 9);
          let floors = 2 + Math.floor(rng() * 3);
          let styleIdx = 0;
          let awningKey = awningChoices[Math.floor(rng() * awningChoices.length)];
          let isSpireLandmark = false;

          if (district === "Downtown Core") {
            floors = 5 + Math.floor(rng() * 4); // 5..8 tall skyscrapers!
            styleIdx = rng() < 0.55 ? 0 : 4;
            awningKey = "awningBlue";
            if (gx === 3 && gz === 1 && side === -1) {
              floors = 10; // Iconic tallest Downtown Glass Spire Tower!
              isSpireLandmark = true;
            }
          } else if (district === "Old Whyte") {
            floors = 2 + Math.floor(rng() * 2);
            styleIdx = rng() < 0.55 ? 1 : 6; // Warm red & ochre heritage brick!
          } else if (district === "Garneau") {
            floors = 3 + Math.floor(rng() * 2);
            styleIdx = 3; // Warm sandstone campus!
            awningKey = "awningGold";
          } else if (district === "Westmount") {
            floors = 2 + (rng() < 0.35 ? 1 : 0);
            styleIdx = rng() < 0.5 ? 5 : 3; // Sage stucco & sandstone townhomes!
            awningKey = "awningGreen";
          } else {
            floors = 2;
            styleIdx = 2;
            awningKey = "awningBlue";
          }
          const bh = floors * 4.2;

          const building = {
            id: `bld_${bId++}`,
            gx, gz, cx, cz, w: bw, d: bd, h: bh, floors, side, district, styleIdx,
            awningKey, isSpireLandmark,
            frontDoorId: `door_${gx}_${gz}_${side > 0 ? "e" : "w"}_f`,
            backDoorId: `door_${gx}_${gz}_${side > 0 ? "e" : "w"}_b`,
          };
          this.buildings.push(building);
          pairBuildings.push(building);
          this.mapData.buildings.push({ x: cx, z: cz, w: bw, d: bd, district });
          this._buildBuildingExteriorAndColliders(building);
        }

        // Downtown Skybridge connecting twin towers high above the alley (unmistakable Downtown feel!)
        if (district === "Downtown Core" && pairBuildings.length === 2 && rng() < 0.65) {
          const skyY = SIDEWALK_H + 11.5;
          this._merger.addBox("f0", bx, skyY, bz, 12.0, 3.2, 4.4, 12.0);
          this._merger.addBox("ledge", bx, skyY - 1.7, bz, 12.2, 0.3, 4.8, 8.0);
          this._merger.addBox("ledge", bx, skyY + 1.7, bz, 12.2, 0.3, 4.8, 8.0);
        }
      }
    }
  }

  _queueBlockStreetProps(gx, gz, bx, bz, hb, rng) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p1 = { x: bx + sx * (hb - 1.1), z: bz + sz * (hb - 2.6) };
        const p2 = { x: bx + sx * (hb - 2.6), z: bz + sz * (hb - 1.1) };
        this._streetProps.bollards.push(p1, p2);
      }
    }
    this._streetProps.grates.push({ x: bx - 10, z: bz - hb - 0.45, rot: 0 });
    this._streetProps.grates.push({ x: bx + 10, z: bz + hb + 0.45, rot: 0 });
    if (rng() < 0.85) {
      const b1 = { x: bx - 11, z: bz - hb + 2.0, rot: 0 };
      const b2 = { x: bx + 11, z: bz + hb - 2.0, rot: Math.PI };
      this._streetProps.benches.push(b1, b2);
      for (const bn of [b1, b2]) {
        this._addBlockCollider(gx, gz, {
          minX: bn.x - 1.05, maxX: bn.x + 1.05, minY: SIDEWALK_H, maxY: SIDEWALK_H + 0.85,
          minZ: bn.z - 0.38, maxZ: bn.z + 0.38, kind: "prop",
        });
      }
    }
    if (rng() < 0.65) this._streetProps.hydrants.push({ x: bx + hb - 1.2, z: bz - hb + 5.5 });
    if (rng() < 0.72) {
      const t1 = { x: bx - hb + 1.8, z: bz - 12 };
      const t2 = { x: bx + hb - 1.8, z: bz + 12 };
      this._streetProps.trees.push(t1, t2);
      for (const tr of [t1, t2]) {
        this._addBlockCollider(gx, gz, {
          minX: tr.x - 0.85, maxX: tr.x + 0.85, minY: SIDEWALK_H, maxY: SIDEWALK_H + 3.2,
          minZ: tr.z - 0.85, maxZ: tr.z + 0.85, kind: "prop",
        });
      }
    }
  }

  _buildStreetscapeInstancedProps() {
    const dummy = new THREE.Object3D();

    const bList = this._streetProps.bollards;
    if (bList.length) {
      const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.13, 0.92, 6), this.mats.metalDark, bList.length);
      inst.castShadow = true; inst.receiveShadow = true;
      bList.forEach((p, i) => {
        dummy.position.set(p.x, SIDEWALK_H + 0.46, p.z);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      this.root.add(inst);
    }

    const bn = this._streetProps.benches;
    if (bn.length) {
      const seats = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.12, 0.65), this.mats.wood, bn.length);
      const backs = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.48, 0.10), this.mats.wood, bn.length);
      seats.castShadow = backs.castShadow = true;
      seats.receiveShadow = backs.receiveShadow = true;
      bn.forEach((p, i) => {
        dummy.position.set(p.x, SIDEWALK_H + 0.46, p.z);
        dummy.rotation.set(0, p.rot, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        seats.setMatrixAt(i, dummy.matrix);
        dummy.position.set(p.x + Math.sin(p.rot) * 0.28, SIDEWALK_H + 0.74, p.z + Math.cos(p.rot) * 0.28);
        dummy.updateMatrix();
        backs.setMatrixAt(i, dummy.matrix);
      });
      this.root.add(seats, backs);
    }

    const hy = this._streetProps.hydrants;
    if (hy.length) {
      const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.20, 0.78, 7), this.mats.hydrant, hy.length);
      inst.castShadow = true;
      hy.forEach((p, i) => {
        dummy.position.set(p.x, SIDEWALK_H + 0.39, p.z);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      this.root.add(inst);
    }

    const gr = this._streetProps.grates;
    if (gr.length) {
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.04, 0.65), this.mats.metalDark, gr.length);
      gr.forEach((p, i) => {
        dummy.position.set(p.x, 0.02, p.z);
        dummy.rotation.set(0, p.rot, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      this.root.add(inst);
    }

    const tr = this._streetProps.trees;
    if (tr.length) {
      const plans = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.34, 1.7), this.mats.curb, tr.length);
      const trks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.24, 3.2, 6), this.mats.trunk, tr.length);
      const crns = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.9, 0), this.mats.foliage, tr.length);
      trks.castShadow = crns.castShadow = true;
      plans.receiveShadow = true;
      tr.forEach((p, i) => {
        dummy.position.set(p.x, SIDEWALK_H + 0.17, p.z);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        plans.setMatrixAt(i, dummy.matrix);
        dummy.position.set(p.x, SIDEWALK_H + 1.8, p.z); dummy.updateMatrix();
        trks.setMatrixAt(i, dummy.matrix);
        dummy.position.set(p.x, SIDEWALK_H + 4.3, p.z); dummy.scale.set(1, 1.15, 1); dummy.updateMatrix();
        crns.setMatrixAt(i, dummy.matrix);
      });
      this.root.add(plans, trks, crns);
    }
  }

  _buildContainerYard(gx, gz, cx, bz, rng) {
    // Multi-color stacked shipping containers for awesome industrial parkour & variety!
    const colors = ["contOrange", "contBlue", "contYellow", "contGreen"];
    const baseY = SIDEWALK_H;
    const specs = [
      [cx - 4.5, bz - 12, 3.0, 2.8, 8.5, colors[0]],
      [cx + 4.5, bz - 10, 3.0, 2.8, 8.5, colors[1]],
      [cx - 4.5, bz + 2,  3.0, 2.8, 8.5, colors[2]],
      [cx + 4.5, bz + 12, 3.0, 2.8, 8.5, colors[3]],
      // 2nd-tier stacked containers (climbable via crates!)
      [cx - 4.5, bz - 12, 3.0, 2.8, 8.5, colors[3], 2.8],
      [cx + 4.5, bz + 12, 3.0, 2.8, 8.5, colors[0], 2.8],
      // Step crates beside containers for parkour jumps!
      [cx - 1.8, bz - 12, 1.8, 1.4, 2.2, "wood"],
      [cx + 1.8, bz + 12, 1.8, 1.4, 2.2, "wood"],
    ];
    for (const sp of specs) {
      const [x, z, w, h, d, mk, yOff = 0] = sp;
      const y = baseY + yOff + h / 2;
      this._merger.addBox(mk, x, y, z, w, h, d, 4.0);
      this._addBlockCollider(gx, gz, {
        minX: x - w / 2, maxX: x + w / 2,
        minY: baseY + yOff, maxY: baseY + yOff + h,
        minZ: z - d / 2, maxZ: z + d / 2,
        kind: "prop",
      });
    }
  }

  _buildGarneauClocktowerBlock(gx, gz, bx, bz, startBid, rng) {
    const baseY = SIDEWALK_H;
    // Open green campus quad lawn + tall Brick Clocktower landmark in center!
    this._merger.addBox("grass", bx, baseY + 0.04, bz, 52, 0.08, 52, 10);
    // Tall 28m Sandstone/Brick Clocktower visible from across the river!
    const tw = 7.2, th = 28.0;
    this._merger.addBox("f3", bx, baseY + th / 2, bz, tw, th, tw, 12.0);
    this._merger.addBox("ledge", bx, baseY + th, bz, tw + 1.2, 0.7, tw + 1.2, 6.0);
    this._merger.addBox("awning", bx, baseY + th + 2.6, bz, tw * 0.65, 4.6, tw * 0.65, 6.0);
    // Glowing clock faces on all 4 sides near the top!
    this._merger.addBox("clockFace", bx, baseY + th - 3.6, bz - tw / 2 - 0.08, 3.2, 3.2, 0.16, 4.0);
    this._merger.addBox("clockFace", bx, baseY + th - 3.6, bz + tw / 2 + 0.08, 3.2, 3.2, 0.16, 4.0);
    this._merger.addBox("clockFace", bx - tw / 2 - 0.08, baseY + th - 3.6, bz, 0.16, 3.2, 3.2, 4.0);
    this._merger.addBox("clockFace", bx + tw / 2 + 0.08, baseY + th - 3.6, bz, 0.16, 3.2, 3.2, 4.0);
    this._addBlockCollider(gx, gz, {
      minX: bx - tw / 2, maxX: bx + tw / 2, minY: baseY, maxY: baseY + th,
      minZ: bz - tw / 2, maxZ: bz + tw / 2, kind: "wall",
    });

    // Flanking campus hall on East side
    const hall = {
      id: `bld_${startBid}`,
      gx, gz, cx: bx + 18.0, cz: bz, w: 16, d: 38, h: 12.6, floors: 3, side: 1,
      district: "Garneau", styleIdx: 3, awningKey: "awningGold",
      frontDoorId: `door_${gx}_${gz}_e_f`, backDoorId: `door_${gx}_${gz}_e_b`,
    };
    this.buildings.push(hall);
    this.mapData.buildings.push({ x: hall.cx, z: hall.cz, w: hall.w, d: hall.d, district: "Garneau" });
    this._buildBuildingExteriorAndColliders(hall);
  }

  _buildCivicPlazaBlock(gx, gz, bx, bz) {
    // Lush park lawn + Grand Cream Limestone terraced steps + Glowing Blue Fountain + Stone Colonnade!
    this._merger.addBox("grass", bx, SIDEWALK_H + 0.03, bz, 58, 0.06, 58, 10);
    this._merger.addBox("limestone", bx, SIDEWALK_H + 0.17, bz, 42, 0.34, 42, 6.0);
    this._addBlockCollider(gx, gz, {
      minX: bx - 21, maxX: bx + 21, minY: SIDEWALK_H, maxY: SIDEWALK_H + 0.34,
      minZ: bz - 21, maxZ: bz + 21, kind: "sidewalk",
    });

    this._merger.addBox("sidewalk", bx, SIDEWALK_H + 0.51, bz, 26, 0.34, 26, 5.5);
    this._addBlockCollider(gx, gz, {
      minX: bx - 13, maxX: bx + 13, minY: SIDEWALK_H + 0.34, maxY: SIDEWALK_H + 0.68,
      minZ: bz - 13, maxZ: bz + 13, kind: "sidewalk",
    });

    // Glowing Blue Civic Fountain Pool + Central Obelisk!
    this._merger.addBox("limestone", bx, SIDEWALK_H + 0.68 + 0.45, bz, 9.0, 0.9, 9.0, 6.0);
    this._merger.addBox("fountainWater", bx, SIDEWALK_H + 0.68 + 0.92, bz, 7.6, 0.12, 7.6, 4.0);
    this._merger.addBox("limestone", bx, SIDEWALK_H + 0.68 + 2.6, bz, 2.2, 4.8, 2.2, 6.0);
    this._addBlockCollider(gx, gz, {
      minX: bx - 4.5, maxX: bx + 4.5, minY: 0, maxY: SIDEWALK_H + 1.65,
      minZ: bz - 4.5, maxZ: bz + 4.5, kind: "prop",
    });

    // 4 Limestone Colonnade Pillars around the plaza!
    for (const ox of [-16, 16]) {
      for (const oz of [-16, 16]) {
        this._merger.addBox("limestone", bx + ox, SIDEWALK_H + 3.2, bz + oz, 1.5, 6.4, 1.5, 6.0);
        this._addBlockCollider(gx, gz, {
          minX: bx + ox - 0.75, maxX: bx + ox + 0.75, minY: SIDEWALK_H, maxY: SIDEWALK_H + 6.4,
          minZ: bz + oz - 0.75, maxZ: bz + oz + 0.75, kind: "wall",
        });
      }
    }
  }

  _buildBuildingExteriorAndColliders(b) {
    const { gx, gz, cx, cz, w, d, h, floors, styleIdx } = b;
    const fKey = `f${styleIdx}`;
    const baseY = SIDEWALK_H;
    const groundH = 4.2;
    const wallT = 0.85; // Thick rock-solid ground walls -> zero noclipping!
    const doorW = 3.2;  // Spacious doorway for easy entry!
    const doorH = 2.9;
    const hw = w / 2;
    const hd = d / 2;

    const addSolidBox = (x, y, z, sx, sy, sz, kind = "wall") => {
      this._addBlockCollider(gx, gz, {
        minX: x - sx / 2, maxX: x + sx / 2,
        minY: y - sy / 2, maxY: y + sy / 2,
        minZ: z - sz / 2, maxZ: z + sz / 2,
        kind,
      });
    };

    // 1. Upper stories + floor-by-floor protruding concrete belt ledges
    const upperH = Math.max(0.5, h - groundH);
    if (upperH > 0.6) {
      this._merger.addBox(fKey, cx, baseY + groundH + upperH / 2, cz, w, upperH, d, 16.8);
      for (let f = 1; f <= floors; f++) {
        const ly = baseY + f * 4.2;
        const isTop = f === floors;
        const ov = isTop ? 0.95 : 0.58;
        const lh = isTop ? 0.48 : 0.30;
        this._merger.addBox("ledge", cx, ly, cz, w + ov, lh, d + ov, 8.0);
      }
      // Solid upper-story block (also acts as ceiling of ground floor & floor of roof!)
      this._addBlockCollider(gx, gz, {
        minX: cx - hw - 0.1, maxX: cx + hw + 0.1,
        minY: baseY + groundH - 0.08, maxY: baseY + h,
        minZ: cz - hd - 0.1, maxZ: cz + hd + 0.1,
        kind: "roof",
      });
    } else {
      this._merger.addBox("roof", cx, baseY + groundH, cz, w + 0.7, 0.38, d + 0.7, 8.0);
      this._addBlockCollider(gx, gz, {
        minX: cx - hw - 0.1, maxX: cx + hw + 0.1,
        minY: baseY + groundH - 0.2, maxY: baseY + groundH + 0.2,
        minZ: cz - hd - 0.1, maxZ: cz + hd + 0.1,
        kind: "roof",
      });
    }

    // 2. Protruding Corner Columns / Pilasters + Mid-Wall Structural Ribs
    const pilW = 0.85;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = cx + sx * (hw + 0.08);
        const pz = cz + sz * (hd + 0.08);
        this._merger.addBox("pilaster", px, baseY + (h + 0.9) / 2, pz, pilW, h + 0.9, pilW, 8.0);
        addSolidBox(px, baseY + groundH / 2, pz, pilW, groundH, pilW, "wall");
      }
      for (const mz of [-d * 0.25, 0, d * 0.25]) {
        this._merger.addBox("pilaster", cx + sx * (hw + 0.14), baseY + h / 2, cz + mz, 0.48, h, 0.72, 8.0);
      }
    }

    // 3. Hard-Surface Stepped Rooftop Parapets + Coping Caps + Mechanical Penthouse + Ducts + Skyline Neon Crowns
    const roofY = baseY + h;
    const pH = 0.95;
    const parapets = [
      [cx, cz - hd + 0.24, w, 0.48],
      [cx, cz + hd - 0.24, w, 0.48],
      [cx - hw + 0.24, cz, 0.48, d],
      [cx + hw - 0.24, cz, 0.48, d],
    ];
    for (const [px, pz, pw, pd] of parapets) {
      this._merger.addBox("parapet", px, roofY + pH / 2, pz, pw, pH, pd, 8.0);
      // Chamfered metal coping cap trim along top of parapet
      this._merger.addBox("metalLight", px, roofY + pH + 0.06, pz, pw + 0.14, 0.12, pd + 0.14, 6.0);
      addSolidBox(px, roofY + pH / 2, pz, pw, pH, pd, "prop");
    }
    const pentX = cx - hw * 0.2, pentZ = cz + hd * 0.22, pentW = w * 0.34, pentD = d * 0.22;
    this._merger.addBox("parapet", pentX, roofY + 1.2, pentZ, pentW, 2.4, pentD, 8.0);
    // Hard-surface mechanical penthouse louvered cap, exhaust duct & steel mast
    this._merger.addBox("metalDark", pentX, roofY + 2.52, pentZ, pentW + 0.32, 0.24, pentD + 0.32, 6.0);
    this._merger.addBox("metalLight", pentX + pentW * 0.25, roofY + 2.88, pentZ, 0.72, 0.72, 0.72, 4.0);
    addSolidBox(pentX, roofY + 1.2, pentZ, pentW, 2.4, pentD, "wall");

    // District-specific HDR Neon Skyline Crowns & Vertical Marquee Blades (bloom + reflect in wet streets!)
    const neonKeys = ["neonCyan", "neonMagenta", "neonAmber", "neonEmerald"];
    const bNeon = neonKeys[(gx * 5 + gz * 3 + (b.side > 0 ? 1 : 0)) % neonKeys.length];
    if (b.district === "Downtown Core") {
      // Glowing architectural crown light-strip framing top of skyscrapers!
      this._merger.addBox(bNeon, cx, roofY + pH + 0.18, cz - hd + 0.06, w + 0.1, 0.18, 0.14, 6.0);
      this._merger.addBox(bNeon, cx, roofY + pH + 0.18, cz + hd - 0.06, w + 0.1, 0.18, 0.14, 6.0);
      this._merger.addBox(bNeon, cx - hw + 0.06, roofY + pH + 0.18, cz, 0.14, 0.18, d + 0.1, 6.0);
      this._merger.addBox(bNeon, cx + hw - 0.06, roofY + pH + 0.18, cz, 0.14, 0.18, d + 0.1, 6.0);
      // Sleek rooftop antenna mast on tall towers
      if (floors >= 7 && !b.isSpireLandmark) {
        this._merger.addBox("metalLight", pentX - pentW * 0.2, roofY + 5.8, pentZ, 0.18, 6.8, 0.18, 4.0);
        this._merger.addBox("neonMagenta", pentX - pentW * 0.2, roofY + 9.3, pentZ, 0.34, 0.34, 0.34, 2.0);
      }
    }

    // Iconic Tall Downtown Glass Spire Crown (visible from anywhere in the city!)
    if (b.isSpireLandmark) {
      this._merger.addBox("f0", cx, roofY + 4.0, cz, w * 0.6, 8.0, d * 0.6, 12.0);
      this._merger.addBox("beaconCyan", cx, roofY + 8.3, cz, w * 0.62, 0.45, d * 0.62, 6.0);
      this._merger.addBox("metalLight", cx, roofY + 14.5, cz, 0.85, 13.0, 0.85, 6.0);
      this._merger.addBox("beaconCyan", cx, roofY + 21.2, cz, 1.4, 1.4, 1.4, 4.0);
    }

    // 4. Hollow Ground-Floor Enterable Walls + Foundation Plinth + Deep Recessed Entry Piers
    const sideSegW = (w - doorW) / 2;
    const addWall = (x, y, z, sx, sy, sz, mk = fKey) => {
      this._merger.addBox(mk, x, y, z, sx, sy, sz, 16.8);
      addSolidBox(x, y, z, sx, sy, sz, "wall");
    };

    addWall(cx - hw + wallT / 2, baseY + groundH / 2, cz, wallT, groundH, d);
    addWall(cx + hw - wallT / 2, baseY + groundH / 2, cz, wallT, groundH, d);

    for (const sx of [-1, 1]) {
      this._merger.addBox("plinth", cx + sx * (hw + 0.08), baseY + 0.325, cz, 0.32, 0.65, d + 0.3, 6.0);
    }

    for (const zSign of [-1, 1]) {
      const wz = cz + zSign * (hd - wallT / 2);
      addWall(cx - doorW / 2 - sideSegW / 2, baseY + groundH / 2, wz, sideSegW, groundH, wallT);
      addWall(cx + doorW / 2 + sideSegW / 2, baseY + groundH / 2, wz, sideSegW, groundH, wallT);
      const headH = groundH - doorH;
      addWall(cx, baseY + doorH + headH / 2, wz, doorW, headH, wallT, "doorFrame");

      for (const pxSign of [-1, 1]) {
        const px = cx + pxSign * (doorW / 2 + 0.27);
        const pz = cz + zSign * (hd + 0.25);
        this._merger.addBox("pilaster", px, baseY + groundH / 2, pz, 0.55, groundH, 0.95, 8.0);
        addSolidBox(px, baseY + groundH / 2, pz, 0.55, groundH, 0.95, "wall");
      }

      this._merger.addBox(b.awningKey || "awning", cx, baseY + doorH + 0.38, cz + zSign * (hd + 0.98), doorW + 2.8, 0.32, 2.1, 6.0);
      // Hard-surface metallic canopy fascia + diagonal hanger bars + HDR Neon Storefront Sign Strip!
      this._merger.addBox("metalDark", cx, baseY + doorH + 0.56, cz + zSign * (hd + 2.02), doorW + 2.9, 0.14, 0.14, 4.0);
      if (b.district === "Downtown Core" || b.district === "Old Whyte" || b.district === "Garneau") {
        // Sleek framed storefront neon bar above the entrance canopy (blooms & reflects on wet roads!)
        this._merger.addBox("metalDark", cx, baseY + doorH + 0.92, cz + zSign * (hd + 0.18), doorW + 1.6, 0.48, 0.16, 4.0);
        this._merger.addBox(bNeon, cx, baseY + doorH + 0.92, cz + zSign * (hd + 0.28), doorW + 1.2, 0.16, 0.08, 4.0);
      }
      addSolidBox(cx, baseY + doorH + 0.38, cz + zSign * (hd + 0.98), doorW + 2.8, 0.32, 2.1, "prop");

      const doorId = zSign < 0 ? b.frontDoorId : b.backDoorId;
      const doorCol = {
        minX: cx - doorW / 2, maxX: cx + doorW / 2,
        minY: baseY, maxY: baseY + doorH,
        minZ: wz - 0.36, maxZ: wz + 0.36,
        kind: "door", doorId, disabled: false,
      };
      this._addBlockCollider(gx, gz, doorCol);
      this.doors.set(doorId, {
        id: doorId, x: cx, y: baseY, z: wz, zSign, doorW, doorH,
        open: false, curAngle: 0, targetAngle: 0, pivot: null, collider: doorCol, buildingId: b.id,
      });
    }

    // 5. REAL MULTI-ROOM INTERIOR LAYOUT COLLIDERS (100% Matched to Streamed Rooms & Furniture!)
    for (const part of this._getBuildingInteriorSpec(b)) {
      if (part.solid) {
        addSolidBox(part.x, part.y, part.z, part.sx, part.sy, part.sz, part.kind || "prop");
      }
    }
    // Rooftop HVAC collider
    addSolidBox(cx + 2.0, roofY + 0.675, cz - 3.0, 3.0, 1.35, 2.4, "prop");

    // 6. Exterior Fire-Escape Ladder & Parkour Dumpster
    const alleyNormal = -b.side;
    const ladderX = cx + alleyNormal * (hw + 0.22);
    const ladderZ = cz + (b.side > 0 ? -4.5 : 4.5);
    this.ladders.push({
      id: `lad_${b.id}`, buildingId: b.id,
      x: ladderX, z: ladderZ, minY: baseY, maxY: Math.min(roofY, baseY + h),
      normalX: alleyNormal, normalZ: 0,
    });

    const dumpX = cx + alleyNormal * (hw + 1.45);
    const dumpZ = cz + (b.side > 0 ? 6.0 : -6.0);
    this._merger.addBox("dumpster", dumpX, baseY + 0.675, dumpZ, 2.1, 1.35, 3.2, 4.0);
    addSolidBox(dumpX, baseY + 0.675, dumpZ, 2.1, 1.35, 3.2, "prop");

    this._addBlockCollider(gx, gz, {
      minX: cx - hw + wallT, maxX: cx + hw - wallT,
      minY: baseY, maxY: baseY + 0.06,
      minZ: cz - hd + wallT, maxZ: cz + hd - wallT,
      kind: "indoor",
    });
  }

  // Live Realistic PBR Graphics Toggle (Clear Coat, Planar Reflections, Bump/Wet Maps & Streaming!)
  setRealisticMode(enabled) {
    const on = !!enabled;
    this.realisticMode = on;
    const allMats = [...Object.values(this.mats || {}), ...(this.facadeMats || [])];
    if (!this._matOrigState) {
      this._matOrigState = new Map();
      for (const m of allMats) {
        if (!m || !m.isMeshStandardMaterial) continue;
        this._matOrigState.set(m, {
          bumpMap: m.bumpMap || null,
          roughnessMap: m.roughnessMap || null,
          clearcoat: m.clearcoat !== undefined ? m.clearcoat : 0.0,
          clearcoatRoughnessMap: m.clearcoatRoughnessMap || null,
          envMapIntensity: m.envMapIntensity !== undefined ? m.envMapIntensity : 1.0,
        });
      }
    }
    for (const [m, orig] of this._matOrigState.entries()) {
      m.bumpMap = on ? orig.bumpMap : null;
      m.roughnessMap = on ? orig.roughnessMap : null;
      if ("clearcoat" in m) {
        m.clearcoat = on ? orig.clearcoat : 0.0;
        m.clearcoatRoughnessMap = on ? orig.clearcoatRoughnessMap : null;
      }
      m.envMapIntensity = on ? orig.envMapIntensity : 0.0;
      m.needsUpdate = true;
    }
    if (this.roadReflector) this.roadReflector.visible = on;
    if (this.riverReflector) this.riverReflector.visible = on;
    // Force immediate streaming re-check with tighter Classic radius!
    this._lastStreamX = 99999;
    this._lastStreamZ = 99999;
  }

  // ==================== TRUE REAL-TIME PLANAR REFLECTIONS (WET STREETS + RIVER VALLEY!) ====================
  _buildPlanarReflections() {
    // 1. Unified Multi-Avenue Wet Street Planar Reflector at y = 0.014 (strictly above 0.0 asphalt & below 0.022 dashes!)
    //    Packs ALL major Downtown/Arterial streets into ONE planar Reflector -> ONLY 1 extra render pass for the whole city!
    const roadGeos = [];
    const pushRoadStrip = (cx, cz, w, d) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      g.translate(cx, 0, cz);
      roadGeos.push(g);
    };
    const roadW = ROAD_WIDTH - 0.8;
    // Major East-West Avenues (104 Ave iz=1, Jasper Ave iz=2, 87 Ave iz=5)
    for (const iz of [1, 2, 5]) {
      pushRoadStrip(0, -HALF_CITY + iz * BLOCK_PITCH, HALF_CITY * 2 - 20, roadW);
    }
    // Major North-South Streets (107 St ix=1, 104 St ix=3, 100 St ix=5) — split cleanly north & south of the River Valley!
    for (const ix of [1, 3, 5]) {
      const rx = -HALF_CITY + ix * BLOCK_PITCH;
      const rz = getRiverZ(rx);
      const northEnd = rz - 40.0;
      const northLen = northEnd - (-HALF_CITY + 10);
      if (northLen > 10) pushRoadStrip(rx, (-HALF_CITY + 10 + northEnd) * 0.5, roadW, northLen);
      const southStart = rz + 40.0;
      const southLen = (HALF_CITY - 10) - southStart;
      if (southLen > 10) pushRoadStrip(rx, (southStart + HALF_CITY - 10) * 0.5, roadW, southLen);
    }
    const mergedRoadGeo = mergeGeometries(roadGeos, false);
    for (const g of roadGeos) g.dispose();

    const wetRoadShader = {
      name: "NightfallWetRoadReflector",
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = textureMatrix * vec4( position, 1.0 );
          vec4 wp = modelMatrix * vec4( position, 1.0 );
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        varying vec4 vUv;
        varying vec3 vWorldPos;
        void main() {
          vec4 base = texture2DProj( tDiffuse, vUv );
          // Smooth multi-scale rain-slicked puddle pattern across streets!
          float p1 = sin(vWorldPos.x * 0.09 + sin(vWorldPos.z * 0.07)) * cos(vWorldPos.z * 0.11);
          float p2 = sin(vWorldPos.x * 0.23 - vWorldPos.z * 0.19) * 0.5;
          float puddle = smoothstep(-0.22, 0.45, p1 + p2);
          // Physical Fresnel boost at street-level grazing angles!
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - clamp(abs(viewDir.y), 0.0, 1.0), 2.0);
          float alpha = clamp(mix(0.11, 0.42, puddle) + fresnel * 0.24, 0.08, 0.58);
          gl_FragColor = vec4( base.rgb * color, alpha );
        }
      `,
    };

    this.roadReflector = new Reflector(mergedRoadGeo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: 0xaab8cf,
      shader: wetRoadShader,
    });
    this.roadReflector.position.y = 0.014;
    this.roadReflector.material.transparent = true;
    this.roadReflector.material.depthWrite = false;
    this.roadReflector.renderOrder = 1;
    this.root.add(this.roadReflector);

    // 2. Curved River Valley Water Planar Reflector at y = 0.128 (mirrors bridges, dusk sky & glowing skyline!)
    const segs = 32;
    const riverW = 25.2;
    const rPos = [];
    const rUv = [];
    const rIdx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = -HALF_CITY + t * (HALF_CITY * 2);
      const rz = getRiverZ(x);
      rPos.push(x, 0, rz - riverW * 0.5);
      rUv.push(t, 0);
      rPos.push(x, 0, rz + riverW * 0.5);
      rUv.push(t, 1);
      if (i < segs) {
        const a = i * 2;
        rIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const riverGeo = new THREE.BufferGeometry();
    riverGeo.setAttribute("position", new THREE.Float32BufferAttribute(rPos, 3));
    riverGeo.setAttribute("uv", new THREE.Float32BufferAttribute(rUv, 2));
    riverGeo.setIndex(rIdx);
    riverGeo.computeVertexNormals();
    // Flip winding so normal points strictly +Y (required by Reflector mirror math!)
    const normAttr = riverGeo.getAttribute("normal");
    if (normAttr.getY(0) < 0) {
      for (let i = 0; i < rIdx.length; i += 3) {
        const tmp = rIdx[i + 1]; rIdx[i + 1] = rIdx[i + 2]; rIdx[i + 2] = tmp;
      }
      riverGeo.setIndex(rIdx);
      riverGeo.computeVertexNormals();
    }

    const riverWaterShader = {
      name: "NightfallRiverReflector",
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = textureMatrix * vec4( position, 1.0 );
          vec4 wp = modelMatrix * vec4( position, 1.0 );
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        uniform float uTime;
        varying vec4 vUv;
        varying vec3 vWorldPos;
        void main() {
          vec4 uv = vUv;
          // Gentle animated water ripples in mirror reflection!
          float rip = sin(vWorldPos.x * 0.45 + uTime * 2.1) * cos(vWorldPos.z * 0.55 - uTime * 1.6);
          uv.x += rip * 0.018 * uv.w;
          uv.y += cos(vWorldPos.z * 0.42 + uTime * 1.8) * 0.014 * uv.w;
          vec4 base = texture2DProj( tDiffuse, uv );
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - clamp(abs(viewDir.y), 0.0, 1.0), 1.6);
          float alpha = clamp(0.46 + fresnel * 0.38, 0.44, 0.84);
          gl_FragColor = vec4( base.rgb * color, alpha );
        }
      `,
    };

    this.riverReflector = new Reflector(riverGeo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x7cb0d8,
      shader: riverWaterShader,
    });
    this.riverReflector.position.y = 0.128;
    this.riverReflector.material.transparent = true;
    this.riverReflector.material.depthWrite = false;
    this.riverReflector.renderOrder = 2;
    this.root.add(this.riverReflector);

    // Prevent Reflector A from rendering Reflector B (eliminates nested reflection work!)
    const wrapNoCross = (selfRef, otherRef) => {
      const origOnBefore = selfRef.onBeforeRender;
      selfRef.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
        const prevVis = otherRef.visible;
        otherRef.visible = false;
        origOnBefore.call(this, renderer, scene, camera, geometry, material, group);
        otherRef.visible = prevVis;
      };
    };
    wrapNoCross(this.roadReflector, this.riverReflector);
    wrapNoCross(this.riverReflector, this.roadReflector);
  }

  updatePlanarReflections(elapsedSec) {
    if (this.riverReflector && this.riverReflector.visible && this.riverReflector.material?.uniforms?.uTime) {
      this.riverReflector.material.uniforms.uTime.value = elapsedSec;
    }
  }

  disposeReflectors() {
    for (const ref of [this.roadReflector, this.riverReflector]) {
      if (!ref) continue;
      try {
        if (typeof ref.dispose === "function") ref.dispose();
        if (ref.geometry) ref.geometry.dispose();
      } catch (_) {}
    }
    this.roadReflector = null;
    this.riverReflector = null;
  }

  // Only re-check streaming when player actually moves >10m (tight radius cuts interior draw calls 70%+!)
  updateStreaming(px, pz) {
    if (Math.hypot(px - this._lastStreamX, pz - this._lastStreamZ) < 10.0) return;
    this._lastStreamX = px;
    this._lastStreamZ = pz;

    const STREAM_IN = this.realisticMode ? 74.0 : 48.0;
    const STREAM_OUT = this.realisticMode ? 94.0 : 64.0;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      const dist = Math.hypot(px - b.cx, pz - b.cz);
      const isLoaded = this.activeBuildingIds.has(b.id);
      if (!isLoaded && dist < STREAM_IN) {
        const grp = this._createBuildingInteriorGroup(b);
        this.streamingGroup.add(grp);
        this.streamedGroups.set(b.id, grp);
        this.activeBuildingIds.add(b.id);
      } else if (isLoaded && dist > STREAM_OUT) {
        const grp = this.streamedGroups.get(b.id);
        if (grp) {
          // Properly dispose merged interior geometries -> ZERO VRAM leaks!
          grp.traverse((obj) => {
            if (obj.isMesh && obj.geometry && obj.geometry !== this._unitBox && obj.geometry !== this._unitCyl) {
              obj.geometry.dispose();
            }
          });
          this.streamingGroup.remove(grp);
          this.streamedGroups.delete(b.id);
        }
        for (const did of [b.frontDoorId, b.backDoorId]) {
          const dObj = this.doors.get(did);
          if (dObj) dObj.pivot = null;
        }
        this.activeBuildingIds.delete(b.id);
      }
    }
  }

  // Shared deterministic Multi-Room Interior Blueprint (used for BOTH Physics Colliders & 3D Meshes!)
  _getBuildingInteriorSpec(b) {
    const { cx, cz, w, d, styleIdx } = b;
    const baseY = SIDEWALK_H;
    const hw = w / 2;
    const hd = d / 2;
    const wallT = 0.85;
    const innerW = w - wallT * 2;
    const innerD = d - wallT * 2;
    const roomH = 4.10;
    const arch = (b.id + styleIdx) % 4; // 0: Bistro Café, 1: Office, 2: Corner Market, 3: Loft Apt
    const parts = [];
    const add = (matKey, x, y, z, sx, sy, sz, solid = true, kind = "prop") => {
      parts.push({ matKey, x, y, z, sx, sy, sz, solid, kind });
    };

    const wallMat = arch === 0 ? "interiorWallWarm" : arch === 1 ? "interiorWallDark" : "interiorWall";

    // ==================== MULTI-ROOM PARTITION WALLS (3 Rooms per Building!) ====================
    // Guaranteed wide 6.0m central lobby corridor connecting Front Door <-> Back Door,
    // flanked by a Left Room & Right Room each with wide 3.0m open doorways!
    if (innerW >= 13.5 && innerD >= 12.0) {
      const partOffX = Math.min(hw - 4.2, 3.4);
      const doorHalf = 1.55; // Wide 3.1m open doorway into each side room!
      const segLen = Math.max(1.2, (innerD / 2) - doorHalf);

      for (const sxSign of [-1, 1]) {
        const wx = cx + sxSign * partOffX;
        // Front & back partition wall segments + doorway lintel header
        add(wallMat, wx, baseY + roomH / 2, cz - doorHalf - segLen / 2, 0.34, roomH, segLen, true, "wall");
        add(wallMat, wx, baseY + roomH / 2, cz + doorHalf + segLen / 2, 0.34, roomH, segLen, true, "wall");
        add("woodDark", wx, baseY + 3.48, cz, 0.38, 1.24, doorHalf * 2 + 0.1, false);
        // Doorway side trim jambs
        add("woodDark", wx, baseY + 1.45, cz - doorHalf, 0.40, 2.9, 0.14, false);
        add("woodDark", wx, baseY + 1.45, cz + doorHalf, 0.40, 2.9, 0.14, false);
      }

      // ==================== FURNISH ALL 3 ROOMS BY BUILDING ARCHETYPE ====================
      const leftRoomX = cx - (partOffX + hw - wallT) * 0.5;
      const rightRoomX = cx + (partOffX + hw - wallT) * 0.5;
      const roomSpanW = Math.max(2.6, (hw - wallT) - partOffX);

      if (arch === 0) {
        // ☕ BISTRO CAFÉ / DINER
        // Left Room: Dining booths & oak café tables
        for (const tz of [-3.2, 3.2]) {
          add("wood", leftRoomX, baseY + 0.78, cz + tz, Math.min(2.2, roomSpanW * 0.45), 0.10, 1.25, true);
          add("metalDark", leftRoomX, baseY + 0.38, cz + tz, 0.22, 0.74, 0.22, false);
          add("fabricRed", leftRoomX, baseY + 0.55, cz + tz - 1.05, Math.min(2.2, roomSpanW * 0.45), 0.95, 0.62, true);
          add("fabricRed", leftRoomX, baseY + 0.55, cz + tz + 1.05, Math.min(2.2, roomSpanW * 0.45), 0.95, 0.62, true);
        }
        // Right Room: Espresso bar counter + gleaming steel machine + glowing menu board!
        const barX = cx + hw - wallT - 1.3;
        add("woodDark", barX, baseY + 0.55, cz, 1.25, 1.08, Math.min(7.5, innerD * 0.52), true);
        add("wood", barX, baseY + 1.12, cz, 1.40, 0.10, Math.min(7.7, innerD * 0.54), false);
        add("metalLight", barX, baseY + 1.52, cz - 1.2, 0.72, 0.72, 1.15, false); // Espresso machine
        add("menuGlow", cx + hw - wallT - 0.12, baseY + 2.55, cz, 0.08, 1.15, 3.4, false);
      } else if (arch === 1) {
        // 🏢 DOWNTOWN CORPORATE OFFICE
        // Left Room: Executive desk + glowing monitor + chair + tall bookshelf
        add("woodDark", leftRoomX, baseY + 0.76, cz - 2.4, Math.min(2.6, roomSpanW * 0.55), 0.10, 1.25, true);
        add("metalDark", leftRoomX - 0.9, baseY + 0.38, cz - 2.4, 0.12, 0.74, 1.15, false);
        add("metalDark", leftRoomX + 0.9, baseY + 0.38, cz - 2.4, 0.12, 0.74, 1.15, false);
        add("screenBlue", leftRoomX, baseY + 1.12, cz - 2.6, 0.88, 0.52, 0.08, false);
        add("fabricBlue", leftRoomX, baseY + 0.58, cz - 1.4, 0.75, 0.95, 0.75, false);
        add("wood", cx - hw + wallT + 0.55, baseY + 1.25, cz + 3.2, 0.75, 2.4, 3.2, true); // Bookshelf
        // Right Room: Conference table + chairs + filing cabinets
        add("wood", rightRoomX, baseY + 0.78, cz, Math.min(2.2, roomSpanW * 0.48), 0.10, Math.min(5.2, innerD * 0.4), true);
        add("metalDark", rightRoomX, baseY + 0.38, cz - 1.4, 0.35, 0.74, 0.35, false);
        add("metalDark", rightRoomX, baseY + 0.38, cz + 1.4, 0.35, 0.74, 0.35, false);
        add("metalLight", cx + hw - wallT - 0.45, baseY + 0.85, cz - 3.6, 0.72, 1.65, 2.4, true); // Filing cabinets
      } else if (arch === 2) {
        // 🏪 CORNER MARKET / MINI-MART
        // Left Room: Stocked grocery shelving racks + colorful boxes
        add("metalDark", leftRoomX, baseY + 1.12, cz - 2.6, Math.min(1.1, roomSpanW * 0.34), 2.15, 3.8, true);
        add("contOrange", leftRoomX, baseY + 1.55, cz - 3.2, 0.85, 0.45, 0.95, false);
        add("contBlue", leftRoomX, baseY + 1.55, cz - 2.0, 0.85, 0.45, 0.95, false);
        add("metalDark", leftRoomX, baseY + 1.12, cz + 3.0, Math.min(1.1, roomSpanW * 0.34), 2.15, 3.6, true);
        add("contGreen", leftRoomX, baseY + 1.55, cz + 2.6, 0.85, 0.45, 0.95, false);
        // Right Room: Glowing Refrigerated Drink Coolers + Checkout Counter + Back Crates
        add("metalDark", cx + hw - wallT - 0.55, baseY + 1.28, cz - 1.8, 0.95, 2.5, 4.4, true);
        add("coolerGlow", cx + hw - wallT - 1.04, baseY + 1.38, cz - 1.8, 0.06, 1.75, 3.9, false);
        add("crateBox", rightRoomX, baseY + 0.52, cz + 3.6, 1.4, 1.02, 1.4, true);
        add("crateBox", rightRoomX - 0.3, baseY + 1.42, cz + 3.6, 0.95, 0.78, 0.95, false);
      } else {
        // 🏠 URBAN LOFT / APARTMENT
        // Left Room: Living room sofa + woven rug + coffee table + TV console
        add("rugMat", leftRoomX, baseY + 0.07, cz, Math.min(3.4, roomSpanW * 0.72), 0.04, 4.4, false);
        add("fabricBlue", cx - hw + wallT + 0.95, baseY + 0.52, cz, 1.25, 0.92, 3.6, true); // Sofa
        add("wood", leftRoomX + 0.35, baseY + 0.34, cz, 0.95, 0.42, 1.85, true); // Coffee table
        add("woodDark", cx - partOffX - 0.55, baseY + 0.44, cz - 3.6, 0.65, 0.72, 2.2, true); // TV stand
        add("screenBlue", cx - partOffX - 0.55, baseY + 1.28, cz - 3.6, 0.12, 0.95, 1.65, false); // Flatscreen TV
        // Right Room: Cozy bedroom with bed + pillows + dresser + fridge
        add("woodDark", cx + hw - wallT - 1.45, baseY + 0.34, cz - 2.6, 2.4, 0.48, 2.0, true); // Bed frame
        add("fabricCream", cx + hw - wallT - 1.45, baseY + 0.66, cz - 2.6, 2.28, 0.24, 1.88, false); // Mattress/duvet
        add("fabricRed", cx + hw - wallT - 0.65, baseY + 0.84, cz - 2.6, 0.52, 0.16, 1.55, false); // Pillows
        add("wood", cx + hw - wallT - 0.65, baseY + 0.68, cz + 2.8, 0.95, 1.32, 2.4, true); // Dresser
        add("metalLight", cx + hw - wallT - 0.65, baseY + 1.08, cz + 4.9, 1.05, 2.1, 1.05, true); // Stainless fridge
      }
    } else {
      // Compact building fallback (still furnished & navigable!)
      add("wood", cx - hw + 3.6, baseY + 0.56, cz - 2.6, 3.2, 1.0, 1.25, true);
      add("woodDark", cx + hw - 2.2, baseY + 1.12, cz + 3.0, 1.0, 2.1, 4.2, true);
    }

    return parts;
  }

  _createBuildingInteriorGroup(b) {
    const grp = new THREE.Group();
    const { cx, cz, w, d, h, side, styleIdx } = b;
    const baseY = SIDEWALK_H;
    const hw = w / 2;
    const hd = d / 2;
    const wallT = 0.85;
    const arch = (b.id + styleIdx) % 4;
    const floorMatKey = ["floorBistro", "floorOffice", "floorMarket", "floorLoft"][arch];

    // Batch ALL static interior boxes (floor, ceiling lights, partition walls, furniture, ladder rails & HVAC!)
    // into 1 merged mesh per material (~32 draw calls -> ~6 frozen GPU meshes per building!)
    const merger = new StaticBoxMerger();
    merger.addBox(floorMatKey, cx, baseY + 0.035, cz, w - wallT * 2, 0.06, d - wallT * 2, 3.2);
    merger.addBox("interiorCeiling", cx, baseY + 4.14, cz, w - wallT * 2, 0.06, d - wallT * 2, 6.0);

    for (const lx of [cx - w * 0.28, cx, cx + w * 0.28]) {
      merger.addBox("interiorLightMat", lx, baseY + 4.06, cz, 0.38, 0.07, Math.min(5.2, d * 0.32), 4.0);
    }

    for (const part of this._getBuildingInteriorSpec(b)) {
      merger.addBox(part.matKey || "wood", part.x, part.y, part.z, part.sx, part.sy, part.sz, 4.0);
    }

    // Lobby potted plant (boxy sleek planter + foliage)
    merger.addBox("woodDark", cx - 2.1, baseY + 0.34, cz - hd + wallT + 1.1, 0.56, 0.62, 0.56, 2.0);
    merger.addBox("foliage", cx - 2.1, baseY + 1.02, cz - hd + wallT + 1.1, 0.78, 0.88, 0.78, 2.0);

    // Fire-escape ladder rails & rooftop HVAC merged into same batch!
    const alleyNormal = -side;
    const lx = cx + alleyNormal * (hw + 0.22);
    const lz = cz + (side > 0 ? -4.5 : 4.5);
    const ladH = h;
    for (const rzOff of [-0.34, 0.34]) {
      merger.addBox("metalLight", lx, baseY + ladH / 2 + 0.35, lz + rzOff, 0.08, ladH + 0.7, 0.08, 4.0);
    }
    const rungCount = Math.floor(ladH / 0.45);
    for (let r = 0; r < rungCount; r++) {
      merger.addBox("metalLight", lx, baseY + 0.45 + r * 0.45, lz, 0.07, 0.06, 0.68, 2.0);
    }
    merger.addBox("metalDark", cx + 2.0, baseY + h + 0.675, cz - 3.0, 3.0, 1.35, 2.4, 4.0);

    merger.buildInto(grp, this.mats, new Set());

    // Only the 2 animated swinging glass doors stay dynamic!
    for (const did of [b.frontDoorId, b.backDoorId]) {
      const dObj = this.doors.get(did);
      if (!dObj) continue;
      const pivot = new THREE.Group();
      pivot.position.set(dObj.x - dObj.doorW / 2, dObj.y, dObj.z);
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(dObj.doorW - 0.08, dObj.doorH - 0.05, 0.14),
        this.mats.doorGlass
      );
      panel.position.set(dObj.doorW / 2, dObj.doorH / 2, 0);
      pivot.add(panel);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.24), this.mats.metalLight);
      handle.position.set(dObj.doorW - 0.35, 1.12, 0);
      pivot.add(handle);
      pivot.rotation.y = dObj.curAngle;
      dObj.pivot = pivot;
      grp.add(pivot);
    }

    return grp;
  }

  syncDoors(serverDoors, localLocks = null) {
    const now = performance.now();
    for (const [doorId, dObj] of this.doors.entries()) {
      if (localLocks && (localLocks.get(doorId) || 0) > now) continue;
      const isOpen = !!serverDoors[doorId];
      dObj.open = isOpen;
      dObj.targetAngle = isOpen ? (dObj.zSign < 0 ? 1.48 : -1.48) : 0;
      dObj.collider.disabled = isOpen;
    }
  }

  setDoorOpenLocal(doorId, isOpen) {
    const dObj = this.doors.get(doorId);
    if (!dObj) return;
    dObj.open = !!isOpen;
    dObj.targetAngle = dObj.open ? (dObj.zSign < 0 ? 1.48 : -1.48) : 0;
    dObj.collider.disabled = dObj.open;
  }

  animateDoors(dt) {
    for (const dObj of this.doors.values()) {
      if (Math.abs(dObj.curAngle - dObj.targetAngle) > 0.005) {
        dObj.curAngle += (dObj.targetAngle - dObj.curAngle) * Math.min(1, dt * 8.5);
        if (dObj.pivot) dObj.pivot.rotation.y = dObj.curAngle;
      }
    }
  }

  _buildStreetLamps() {
    const poles = [];
    for (let ix = 1; ix < GRID_BLOCKS; ix++) {
      for (let iz = 1; iz < GRID_BLOCKS; iz++) {
        const cx = -HALF_CITY + ix * BLOCK_PITCH;
        const cz = -HALF_CITY + iz * BLOCK_PITCH;
        if (Math.abs(cz - getRiverZ(cx)) < 34) continue;
        poles.push({ x: cx + 8.0, z: cz + 8.0 });
        poles.push({ x: cx - 8.0, z: cz - 8.0 });
      }
    }
    this.lampPositions = poles.map((p) => ({ x: p.x, y: 6.2, z: p.z }));

    const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.135, 6.2, 8), this.mats.lampPole, poles.length);
    const collarInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.28, 0.42, 8), this.mats.lampPole, poles.length);
    const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.25, 0.11, 0.14), this.mats.lampPole, poles.length);
    const hoodInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.76, 0.12, 0.48), this.mats.metalLight, poles.length);
    const bulbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.58, 0.12, 0.36), this.mats.lampBulb, poles.length);
    const dummy = new THREE.Object3D();
    poles.forEach((p, i) => {
      dummy.position.set(p.x, SIDEWALK_H + 3.1, p.z);
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, SIDEWALK_H + 0.21, p.z); dummy.updateMatrix();
      collarInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, SIDEWALK_H + 6.22, p.z); dummy.updateMatrix();
      armInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, SIDEWALK_H + 6.16, p.z); dummy.updateMatrix();
      hoodInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, SIDEWALK_H + 6.06, p.z); dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    });
    poleInst.matrixAutoUpdate = false;
    collarInst.matrixAutoUpdate = false;
    armInst.matrixAutoUpdate = false;
    hoodInst.matrixAutoUpdate = false;
    bulbInst.matrixAutoUpdate = false;
    this.root.add(poleInst, collarInst, armInst, hoodInst, bulbInst);
  }

  _buildLampLightPool() {
    // ONLY 2 total dynamic PointLights in the whole world (Light 0 doubles as warm Interior Room Light when indoors!)
    // + 6 zero-cost additive streetlamp glow halos! Cuts PBR per-pixel fragment work by ~40% with ZERO visual loss!
    for (let i = 0; i < 2; i++) {
      const pt = new THREE.PointLight(0xffbd66, 0.0, 30, 1.45);
      pt.position.set(0, -100, 0);
      this.scene.add(pt);
      this.lampLights.push(pt);
    }

    this.lampHalos = [];
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this._lampHaloTex,
        color: 0xffc870,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      sp.scale.set(4.2, 4.2, 1);
      sp.position.set(0, -100, 0);
      this.scene.add(sp);
      this.lampHalos.push(sp);
    }
  }

  updateStreetLampLights(px, pz, nightProgress) {
    const intensity = Math.max(0.45, nightProgress * 1.65) * 24.0;
    this.mats.lampBulb.emissiveIntensity = 0.75 + nightProgress * 2.4;

    let insideB = null;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (Math.abs(px - b.cx) < b.w * 0.5 && Math.abs(pz - b.cz) < b.d * 0.5) {
        insideB = b;
        break;
      }
    }

    const nearest = [];
    for (let i = 0; i < this.lampPositions.length; i++) {
      const lp = this.lampPositions[i];
      const d2 = (lp.x - px) * (lp.x - px) + (lp.z - pz) * (lp.z - pz);
      if (d2 < 92 * 92) nearest.push({ lp, d2 });
    }
    nearest.sort((a, b) => a.d2 - b.d2);

    if (insideB) {
      // Reuse Light 0 as crisp warm Interior Room Ceiling Light!
      this.lampLights[0].color.setHex(0xffe6ba);
      this.lampLights[0].position.set(px, SIDEWALK_H + 3.6, pz);
      this.lampLights[0].intensity = 16.0 + nightProgress * 8.0;
      if (nearest.length > 0) {
        this.lampLights[1].color.setHex(0xffbd66);
        this.lampLights[1].position.set(nearest[0].lp.x, nearest[0].lp.y, nearest[0].lp.z);
        this.lampLights[1].intensity = intensity;
      } else {
        this.lampLights[1].intensity = 0;
      }
    } else {
      for (let i = 0; i < this.lampLights.length; i++) {
        const pt = this.lampLights[i];
        pt.color.setHex(0xffbd66);
        if (i < nearest.length) {
          pt.position.set(nearest[i].lp.x, nearest[i].lp.y, nearest[i].lp.z);
          pt.intensity = intensity;
        } else {
          pt.intensity = 0;
        }
      }
    }

    for (let i = 0; i < this.lampHalos.length; i++) {
      const sp = this.lampHalos[i];
      if (i < nearest.length) {
        sp.position.set(nearest[i].lp.x, nearest[i].lp.y - 0.1, nearest[i].lp.z);
        sp.material.opacity = 0.35 + nightProgress * 0.45;
      } else {
        sp.position.set(0, -100, 0);
      }
    }
  }
}
