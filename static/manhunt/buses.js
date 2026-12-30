// =========================================================================
// NIGHTFALL — "MAKE IT REAL" HARD-SURFACE TRANSIT BUSES & SIDEWALK SHELTERS
//   - EVERY Bus Stop Shelter sits strictly on a raised city sidewalk
//     (mid-block, 39m away from intersections, zero road/bridge/building overlap!)
//   - Authentic right-hand traffic lanes + right-side sliding bus doors
//     that open directly onto the curb shelter
//   - Hard-surface chamfered coach & cantilevered shelter modeling
//   - Clear-coat MeshPhysicalMaterial paint, glass & anodized steel
//   - HDR emissive headlights, taillights, LED boards & neon shelter headers
//     engineered for selective UnrealBloomPass neon bloom
//   - Batched via GeoBatcher for ultra-low draw calls & silky 60+ FPS!
// =========================================================================
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  BLOCK_PITCH, HALF_CITY, ROAD_WIDTH, SIDEWALK_H,
  getNearestIntersection, getRiverZ, subdivideSmoothGeometry,
} from "./city.js";

function roadCoord(idx) {
  return -HALF_CITY + idx * BLOCK_PITCH;
}

// Exact mid-block coordinate (39m from both adjacent intersections -> NEVER in an intersection!)
function blockMid(idx) {
  return roadCoord(idx) + BLOCK_PITCH * 0.5;
}

// Right-hand curb lane offset (3.5m from road centerline inside the 7.0m half-road)
const LANE_OFF = 3.5;
// Sidewalk shelter center distance from road centerline (road edge = 7.0m, sidewalk = 7.0..10.2m)
const SHELTER_CURB_DIST = 8.75;

export const BUS_ROUTES = [
  {
    id: "bus_1",
    number: "1",
    shortLabel: "1 · DOWNTOWN",
    name: "Route 1 · Downtown Loop",
    color: "#38bdf8",
    colorHex: 0x0ea5e9,
    speed: 13.5,
    dwellSec: 4.5,
    // Clockwise Downtown Loop: 104 Ave (EB) -> 100 St (SB) -> Jasper Ave (WB) -> 107 St (NB)
    waypoints: [
      { x: roadCoord(1) + LANE_OFF, z: roadCoord(1) + LANE_OFF, stop: false, name: "107 St & 104 Ave" },
      { x: blockMid(1),             z: roadCoord(1) + LANE_OFF, stop: true,  name: "104 Ave · Westmount" },
      { x: blockMid(2),             z: roadCoord(1) + LANE_OFF, stop: true,  name: "104 Ave · Downtown N" },
      { x: blockMid(4),             z: roadCoord(1) + LANE_OFF, stop: true,  name: "104 Ave · Rail Yard" },
      { x: roadCoord(5) - LANE_OFF, z: roadCoord(1) + LANE_OFF, stop: false, name: "100 St & 104 Ave" },
      { x: roadCoord(5) - LANE_OFF, z: blockMid(1),             stop: true,  name: "100 St · Rail Yard" },
      { x: roadCoord(5) - LANE_OFF, z: roadCoord(2) - LANE_OFF, stop: false, name: "100 St & Jasper Ave" },
      { x: blockMid(3),             z: roadCoord(2) - LANE_OFF, stop: true,  name: "Jasper Ave · Central" },
      { x: blockMid(1),             z: roadCoord(2) - LANE_OFF, stop: true,  name: "Jasper Ave · Civic N" },
      { x: roadCoord(1) + LANE_OFF, z: roadCoord(2) - LANE_OFF, stop: false, name: "107 St & Jasper Ave" },
      { x: roadCoord(1) + LANE_OFF, z: blockMid(1),             stop: true,  name: "107 St · Westmount" },
    ],
  },
  {
    id: "bus_2",
    number: "2",
    shortLabel: "2 · RIVER EXP",
    name: "Route 2 · River Express",
    color: "#f59e0b",
    colorHex: 0xf59e0b,
    speed: 14.5,
    dwellSec: 4.5,
    // Counter-Clockwise River Loop: 107 St (SB) -> 87 Ave (EB) -> 100 St (NB) -> Jasper Ave (WB)
    waypoints: [
      { x: roadCoord(1) - LANE_OFF, z: roadCoord(2) - LANE_OFF, stop: false, name: "107 St & Jasper Ave" },
      { x: roadCoord(1) - LANE_OFF, z: blockMid(2),             stop: true,  name: "107 St · Civic Plaza" },
      { x: roadCoord(1) - LANE_OFF, z: blockMid(4),             stop: true,  name: "107 St · Garneau" },
      { x: roadCoord(1) - LANE_OFF, z: roadCoord(5) + LANE_OFF, stop: false, name: "107 St & 87 Ave" },
      { x: blockMid(1),             z: roadCoord(5) + LANE_OFF, stop: true,  name: "87 Ave · Garneau S" },
      { x: blockMid(3),             z: roadCoord(5) + LANE_OFF, stop: true,  name: "87 Ave · Old Whyte" },
      { x: blockMid(4),             z: roadCoord(5) + LANE_OFF, stop: true,  name: "87 Ave · Strathcona" },
      { x: roadCoord(5) + LANE_OFF, z: roadCoord(5) + LANE_OFF, stop: false, name: "100 St & 87 Ave" },
      { x: roadCoord(5) + LANE_OFF, z: blockMid(4),             stop: true,  name: "100 St · Strathcona" },
      { x: roadCoord(5) + LANE_OFF, z: blockMid(2),             stop: true,  name: "100 St · Rail Yard S" },
      { x: roadCoord(5) + LANE_OFF, z: roadCoord(2) - LANE_OFF, stop: false, name: "100 St & Jasper Ave" },
      { x: blockMid(2),             z: roadCoord(2) - LANE_OFF, stop: true,  name: "Jasper Ave · Downtown" },
    ],
  },
  {
    id: "bus_3",
    number: "3",
    shortLabel: "3 · CROSSTOWN",
    name: "Route 3 · Crosstown Line",
    color: "#22c55e",
    colorHex: 0x22c55e,
    speed: 15.0,
    dwellSec: 4.5,
    // Clockwise Outer Ring: 104 Ave (EB) -> 100 St (SB) -> 87 Ave (WB) -> 107 St (NB)
    waypoints: [
      { x: roadCoord(1) + LANE_OFF, z: roadCoord(1) + LANE_OFF, stop: false, name: "107 St & 104 Ave" },
      { x: blockMid(3),             z: roadCoord(1) + LANE_OFF, stop: true,  name: "104 Ave · 102 St" },
      { x: roadCoord(5) - LANE_OFF, z: roadCoord(1) + LANE_OFF, stop: false, name: "100 St & 104 Ave" },
      { x: roadCoord(5) - LANE_OFF, z: blockMid(2),             stop: true,  name: "100 St · East Bank" },
      { x: roadCoord(5) - LANE_OFF, z: blockMid(4),             stop: true,  name: "100 St · South Bank" },
      { x: roadCoord(5) - LANE_OFF, z: roadCoord(5) - LANE_OFF, stop: false, name: "100 St & 87 Ave" },
      { x: blockMid(3),             z: roadCoord(5) - LANE_OFF, stop: true,  name: "87 Ave · Whyte North" },
      { x: blockMid(2),             z: roadCoord(5) - LANE_OFF, stop: true,  name: "87 Ave · Old Whyte W" },
      { x: blockMid(1),             z: roadCoord(5) - LANE_OFF, stop: true,  name: "87 Ave · Campus Clock" },
      { x: roadCoord(1) + LANE_OFF, z: roadCoord(5) - LANE_OFF, stop: false, name: "107 St & 87 Ave" },
      { x: roadCoord(1) + LANE_OFF, z: blockMid(4),             stop: true,  name: "107 St · Clocktower" },
      { x: roadCoord(1) + LANE_OFF, z: blockMid(2),             stop: true,  name: "107 St · Civic Park" },
    ],
  },
];

// Clean Geometry Batcher -> merges arbitrarily shaped geometries per material!
class GeoBatcher {
  constructor() {
    this.buckets = new Map();
  }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    let arr = this.buckets.get(mat);
    if (!arr) { arr = []; this.buckets.set(mat, arr); }
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) {
      if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    );
    g.applyMatrix4(m);
    arr.push(g);
  }
  flushTo(parent, freeze = false) {
    for (const [mat, geos] of this.buckets.entries()) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      if (freeze) { mesh.matrixAutoUpdate = false; mesh.updateMatrix(); }
      parent.add(mesh);
    }
    this.buckets.clear();
  }
}

function makeLedSignTex(text, accentColor) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 96;
  const g = c.getContext("2d");
  g.fillStyle = "#06080d"; g.fillRect(0, 0, 512, 96);
  g.fillStyle = "rgba(255, 195, 70, 0.08)";
  for (let y = 6; y < 96; y += 8) for (let x = 6; x < 512; x += 8) g.fillRect(x, y, 4, 4);
  g.font = "800 50px 'JetBrains Mono', monospace";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.shadowColor = accentColor || "#f59e0b"; g.shadowBlur = 16;
  g.fillStyle = "#ffd966"; g.fillText(text, 256, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBusGlowTex() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, "rgba(255,255,255,0.95)");
  gr.addColorStop(0.35, "rgba(255,235,190,0.45)");
  gr.addColorStop(1, "rgba(255,200,100,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeShelterMapTex(route) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 384;
  const g = c.getContext("2d");
  g.fillStyle = "#090f1d"; g.fillRect(0, 0, 256, 384);
  g.fillStyle = route.color; g.fillRect(0, 0, 256, 66);
  g.fillStyle = "#ffffff"; g.font = "800 28px sans-serif"; g.fillText(`ROUTE ${route.number}`, 18, 42);
  g.strokeStyle = "rgba(148,163,184,0.28)"; g.lineWidth = 2;
  for (let x = 28; x < 240; x += 38) { g.beginPath(); g.moveTo(x, 86); g.lineTo(x, 310); g.stroke(); }
  for (let y = 98; y < 310; y += 38) { g.beginPath(); g.moveTo(22, y); g.lineTo(234, y); g.stroke(); }
  g.strokeStyle = route.color; g.lineWidth = 6; g.strokeRect(48, 114, 160, 152);
  g.fillStyle = "#fef08a";
  for (const [sx, sy] of [[48, 114], [128, 114], [208, 114], [208, 266], [128, 266], [48, 266]]) {
    g.beginPath(); g.arc(sx, sy, 6, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = "#e2e8f0"; g.font = "700 16px sans-serif"; g.fillText("ETS NIGHTFALL TRANSIT", 20, 348);
  g.fillStyle = "#94a3b8"; g.font = "600 13px monospace"; g.fillText("PRESS [E] TO BOARD BUS", 20, 370);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Clear-Coat MeshPhysicalMaterials & HDR Bloom Emissives shared across ALL Buses & Shelters!
function createSharedTransitMats() {
  const headColor = new THREE.Color(0xfff6d8).multiplyScalar(2.4);
  const tailColor = new THREE.Color(0xff2a3c).multiplyScalar(2.5);
  const amberColor = new THREE.Color(0xffaa18).multiplyScalar(2.1);
  const cabinColor = new THREE.Color(0xfff1cc).multiplyScalar(1.35);
  const dashColor = new THREE.Color(0x38bdf8).multiplyScalar(1.9);
  const shelterGlowColor = new THREE.Color(0xfff0cc).multiplyScalar(2.0);

  return {
    glowTex: makeBusGlowTex(),
    // Automotive Clear-Coat Metallic Bus Paint!
    bodyMat: new THREE.MeshPhysicalMaterial({
      color: 0xe6ecf4, roughness: 0.20, metalness: 0.44,
      clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.65,
    }),
    // Hard-surface Satin Carbon/Powder-Coated Trim
    trimDark: new THREE.MeshPhysicalMaterial({
      color: 0x141923, roughness: 0.42, metalness: 0.45,
      clearcoat: 0.45, clearcoatRoughness: 0.25, envMapIntensity: 1.25,
    }),
    // Mirror-Polished Chrome Bezels, Rails & Alloys
    chromeMat: new THREE.MeshPhysicalMaterial({
      color: 0xe4ecf5, roughness: 0.10, metalness: 0.96,
      clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.85,
    }),
    // Clear-Coated Architectural/Automotive Tinted Glass
    glassMat: new THREE.MeshPhysicalMaterial({
      color: 0x0e1d2e, roughness: 0.06, metalness: 0.62,
      clearcoat: 1.0, clearcoatRoughness: 0.03, reflectivity: 1.0,
      transparent: true, opacity: 0.46, envMapIntensity: 1.9, side: THREE.DoubleSide,
    }),
    floorMat: new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.78 }),
    seatMat: new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.70 }),
    seatBackMat: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48 }),
    tireMat: new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.88 }),
    // HDR Emissive Lights (push past 0.88 bloom threshold for crisp Neon Bloom!)
    headMat: new THREE.MeshBasicMaterial({ color: headColor, toneMapped: false }),
    tailMat: new THREE.MeshBasicMaterial({ color: tailColor, toneMapped: false }),
    amberMarker: new THREE.MeshBasicMaterial({ color: amberColor, toneMapped: false }),
    cabinLightMat: new THREE.MeshBasicMaterial({ color: cabinColor, toneMapped: false }),
    dashBlue: new THREE.MeshBasicMaterial({ color: dashColor, toneMapped: false }),
    beamMat: new THREE.MeshBasicMaterial({
      color: 0xfff3c4, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }),
    // Clear-Coated Anodized Transit Shelter Steel + Tempered Glass + Teak Bench
    shelterSteel: new THREE.MeshPhysicalMaterial({
      color: 0x1d2432, roughness: 0.26, metalness: 0.84,
      clearcoat: 0.85, clearcoatRoughness: 0.12, envMapIntensity: 1.65,
    }),
    shelterGlass: new THREE.MeshPhysicalMaterial({
      color: 0x8cc8e8, roughness: 0.05, metalness: 0.35,
      clearcoat: 1.0, clearcoatRoughness: 0.04, reflectivity: 1.0,
      transparent: true, opacity: 0.36, side: THREE.DoubleSide, envMapIntensity: 1.75,
    }),
    shelterWood: new THREE.MeshPhysicalMaterial({
      color: 0x8c5c34, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.28,
    }),
    shelterLight: new THREE.MeshBasicMaterial({ color: shelterGlowColor, toneMapped: false }),
  };
}

function buildBatchedBusMesh(route, M) {
  const g = new THREE.Group();
  const batch = new GeoBatcher();

  // Clear-Coat Metallic Livery Stripe + Neon Route Accent Strip!
  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: route.colorHex, roughness: 0.18, metalness: 0.42,
    clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.55,
  });
  const neonTrimCol = new THREE.Color(route.colorHex).multiplyScalar(2.15);
  const neonAccentMat = new THREE.MeshBasicMaterial({ color: neonTrimCol, toneMapped: false });

  // 1. INTERIOR CABIN (Left-hand Driver at +X, Right-hand Curb Doors at -X!)
  batch.add(M.floorMat, new THREE.BoxGeometry(2.54, 0.14, 10.6), 0, 0.52, 0);

  const seatBaseGeo = new THREE.BoxGeometry(0.68, 0.14, 0.56);
  const seatBackGeo = new THREE.BoxGeometry(0.68, 0.68, 0.12);
  const seatLegGeo = new THREE.BoxGeometry(0.08, 0.36, 0.08);
  const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 2.25, 6);
  const railGeo = new THREE.CylinderGeometry(0.022, 0.022, 7.6, 6);

  for (const zPos of [-3.9, -2.5, -1.1, 0.3, 1.7]) {
    for (const sx of [-0.84, 0.84]) {
      // Leave boarding aisle clear on right-hand curb side (-X) near front doors
      if (sx < 0 && zPos > 1.0) continue;
      batch.add(M.seatMat, seatBaseGeo, sx, 0.94, zPos);
      batch.add(M.seatBackMat, seatBackGeo, sx, 1.26, zPos - 0.24);
      batch.add(M.trimDark, seatLegGeo, sx, 0.72, zPos);
    }
  }
  for (const pz of [-3.2, -0.4, 2.2]) {
    for (const px of [-0.46, 0.46]) batch.add(M.chromeMat, poleGeo, px, 1.72, pz);
  }
  for (const px of [-0.46, 0.46]) batch.add(M.chromeMat, railGeo, px, 2.66, -0.8, Math.PI / 2, 0, 0);

  // Driver cockpit on LEFT side (+X) for authentic North American right-hand traffic!
  batch.add(M.trimDark, new THREE.BoxGeometry(1.15, 0.62, 0.72), 0.55, 1.12, 4.72);
  batch.add(M.dashBlue, new THREE.PlaneGeometry(0.65, 0.18), 0.55, 1.38, 4.35, 0, Math.PI, 0);
  batch.add(M.trimDark, new THREE.TorusGeometry(0.22, 0.03, 7, 14), 0.55, 1.48, 4.32, Math.PI * 0.35, 0, 0);
  batch.add(M.seatMat, seatBaseGeo, 0.58, 0.98, 3.65);
  batch.add(M.seatBackMat, seatBackGeo, 0.58, 1.34, 3.38);

  for (const lx of [-0.62, 0.62]) {
    batch.add(M.cabinLightMat, new THREE.BoxGeometry(0.14, 0.06, 8.8), lx, 2.86, -0.3);
  }

  // 2. HARD-SURFACE EXTERIOR BODY (Chamfered Roof Fairings, Wheel Arches, Grille Slats & Bezels!)
  // Left wall (+X, solid full length)
  batch.add(M.bodyMat, new THREE.BoxGeometry(0.14, 1.08, 10.9), 1.30, 1.06, 0);
  // Right wall (-X, split around the right-hand curb entry doors z=[1.45..3.25])
  batch.add(M.bodyMat, new THREE.BoxGeometry(0.14, 1.08, 6.9), -1.30, 1.06, -2.0);
  batch.add(M.bodyMat, new THREE.BoxGeometry(0.14, 1.08, 2.2), -1.30, 1.06, 4.35);
  // Front & Rear bulkheads + stepped hard-surface nose brow
  batch.add(M.bodyMat, new THREE.BoxGeometry(2.72, 1.06, 0.24), 0, 1.06, 5.42);
  batch.add(M.bodyMat, new THREE.BoxGeometry(2.72, 2.52, 0.24), 0, 1.78, -5.42);
  // Chamfered 2-tier aerodynamic roof crown + Subdivision-Surfaced smooth aerodynamic nose fairing!
  batch.add(M.bodyMat, new THREE.BoxGeometry(2.72, 0.26, 11.0), 0, 3.02, 0);
  batch.add(M.bodyMat, new THREE.BoxGeometry(2.44, 0.14, 10.6), 0, 3.20, -0.05);
  const rawFairing = new THREE.BoxGeometry(2.62, 0.26, 0.54, 2, 1, 2);
  const smoothFairing = subdivideSmoothGeometry(rawFairing, 1, 0.42);
  rawFairing.dispose();
  batch.add(M.bodyMat, smoothFairing, 0, 3.12, 5.30, 0.24, 0, 0);
  smoothFairing.dispose();
  // Hard-surface rooftop HVAC cowling + intake louver fins
  batch.add(M.trimDark, new THREE.BoxGeometry(1.78, 0.34, 3.7), 0, 3.38, -0.6);
  batch.add(M.bodyMat, new THREE.BoxGeometry(1.62, 0.10, 3.45), 0, 3.58, -0.6);
  for (let lz = -2.0; lz <= 0.8; lz += 0.46) {
    batch.add(M.chromeMat, new THREE.BoxGeometry(1.84, 0.05, 0.08), 0, 3.42, lz);
  }

  // Sculpted Hard-Surface Wheel-Arch Fender Flares + Heavy Front/Rear Bumpers + Valance
  batch.add(M.trimDark, new THREE.BoxGeometry(2.82, 0.34, 0.36), 0, 0.54, 5.50);
  batch.add(M.chromeMat, new THREE.BoxGeometry(2.70, 0.06, 0.38), 0, 0.72, 5.50);
  batch.add(M.trimDark, new THREE.BoxGeometry(2.82, 0.34, 0.36), 0, 0.54, -5.50);
  batch.add(M.chromeMat, new THREE.BoxGeometry(2.70, 0.06, 0.38), 0, 0.72, -5.50);
  // Recessed Radiator Grille + Chrome Louver Slats
  batch.add(M.trimDark, new THREE.BoxGeometry(1.36, 0.46, 0.08), 0, 0.96, 5.54);
  for (const gy of [0.82, 0.92, 1.02, 1.12]) {
    batch.add(M.chromeMat, new THREE.BoxGeometry(1.24, 0.035, 0.11), 0, gy, 5.56);
  }
  // Wheel-arch flares & lower side rub-rails
  for (const sx of [-1, 1]) {
    batch.add(M.trimDark, new THREE.BoxGeometry(0.10, 0.14, 10.6), sx * 1.37, 0.54, 0);
    for (const sz of [-3.35, 3.45]) {
      batch.add(M.trimDark, new THREE.BoxGeometry(0.14, 0.14, 1.24), sx * 1.36, 1.04, sz);
      batch.add(M.trimDark, new THREE.BoxGeometry(0.14, 0.52, 0.14), sx * 1.36, 0.78, sz - 0.60);
      batch.add(M.trimDark, new THREE.BoxGeometry(0.14, 0.52, 0.14), sx * 1.36, 0.78, sz + 0.60);
    }
  }

  // Clear-Coat Livery Band + Glowing Neon Accent Pinstripe!
  batch.add(stripeMat, new THREE.BoxGeometry(0.16, 0.36, 10.92), 1.31, 1.24, 0);
  batch.add(stripeMat, new THREE.BoxGeometry(0.16, 0.36, 6.92), -1.31, 1.24, -2.0);
  batch.add(stripeMat, new THREE.BoxGeometry(0.16, 0.36, 2.22), -1.31, 1.24, 4.35);
  batch.add(stripeMat, new THREE.BoxGeometry(2.74, 0.30, 0.26), 0, 1.24, 5.43);

  // Subtle crisp HDR neon pinstripe along beltline for UnrealBloomPass!
  batch.add(neonAccentMat, new THREE.BoxGeometry(0.05, 0.05, 10.7), 1.38, 1.44, 0);
  batch.add(neonAccentMat, new THREE.BoxGeometry(0.05, 0.05, 6.7), -1.38, 1.44, -2.0);
  batch.add(neonAccentMat, new THREE.BoxGeometry(0.05, 0.05, 2.0), -1.38, 1.44, 4.35);

  // Clear-Coated Windows
  batch.add(M.glassMat, new THREE.PlaneGeometry(10.6, 1.32), 1.32, 2.24, 0, 0, Math.PI / 2, 0);
  batch.add(M.glassMat, new THREE.PlaneGeometry(6.7, 1.32), -1.32, 2.24, -2.0, 0, -Math.PI / 2, 0);
  batch.add(M.glassMat, new THREE.PlaneGeometry(2.1, 1.32), -1.32, 2.24, 4.35, 0, -Math.PI / 2, 0);
  batch.add(M.glassMat, new THREE.PlaneGeometry(2.56, 1.42), 0, 2.26, 5.44);

  // Structural Window Mullions & Door Framing
  const pillarGeo = new THREE.BoxGeometry(0.12, 1.44, 0.14);
  for (const pz of [-5.25, -3.5, -1.75, 0.0, 1.45, 3.25, 5.34]) {
    batch.add(M.trimDark, pillarGeo, -1.31, 2.24, pz);
    batch.add(M.trimDark, pillarGeo, 1.31, 2.24, pz);
  }
  const wiperGeo = new THREE.BoxGeometry(0.68, 0.04, 0.04);
  for (const wx of [-0.55, 0.55]) batch.add(M.trimDark, wiperGeo, wx, 1.66, 5.48, 0, 0, 0.24);
  // Dual-arm hard-surface transit mirrors
  for (const sx of [-1, 1]) {
    batch.add(M.trimDark, new THREE.BoxGeometry(0.34, 0.05, 0.05), sx * 1.48, 2.44, 5.22);
    batch.add(M.trimDark, new THREE.BoxGeometry(0.34, 0.05, 0.05), sx * 1.48, 2.08, 5.22);
    batch.add(M.trimDark, new THREE.BoxGeometry(0.13, 0.44, 0.22), sx * 1.65, 2.26, 5.26);
  }

  // HDR LED Destination Boards (Front + Curb Side at -X!) + Chrome Light Bezels + HDR Head/Taillights
  const ledMat = new THREE.MeshBasicMaterial({
    map: makeLedSignTex(route.shortLabel || `ROUTE ${route.number}`, route.color),
    color: new THREE.Color(1.45, 1.45, 1.45),
    toneMapped: false,
  });
  batch.add(ledMat, new THREE.PlaneGeometry(2.05, 0.34), 0, 2.94, 5.52);
  batch.add(ledMat, new THREE.PlaneGeometry(1.45, 0.24), -1.37, 2.92, 3.9, 0, -Math.PI / 2, 0);

  for (const sx of [-1.18, 0, 1.18]) batch.add(M.amberMarker, new THREE.BoxGeometry(0.15, 0.08, 0.09), sx, 3.16, 5.52);
  for (const sx of [-0.95, 0.95]) {
    // Chrome housings around HDR glowing lamps
    batch.add(M.chromeMat, new THREE.BoxGeometry(0.54, 0.29, 0.10), sx, 0.92, 5.49);
    batch.add(M.headMat, new THREE.BoxGeometry(0.44, 0.20, 0.13), sx, 0.92, 5.53);
    batch.add(M.chromeMat, new THREE.BoxGeometry(0.50, 0.30, 0.10), sx, 1.02, -5.49);
    batch.add(M.tailMat, new THREE.BoxGeometry(0.42, 0.22, 0.13), sx, 1.02, -5.53);
  }
  const coneGeo = new THREE.ConeGeometry(2.1, 13.0, 10, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  for (const sx of [-0.75, 0.75]) batch.add(M.beamMat, coneGeo, sx, 0.95, 12.0);

  // Flush ~85 hard-surface static bus parts into ~11 merged GPU meshes!
  batch.flushTo(g, false);

  // 3. DYNAMIC ANIMATED PARTS (Right-hand sliding glass entry doors at -X, 4 alloy wheels, glow sprites)
  const doorGeo = new THREE.BoxGeometry(0.09, 2.25, 0.86);
  const doorLeft = new THREE.Mesh(doorGeo, M.glassMat);
  doorLeft.position.set(-1.32, 1.68, 1.92);
  const doorRight = new THREE.Mesh(doorGeo, M.glassMat);
  doorRight.position.set(-1.32, 1.68, 2.80);
  g.add(doorLeft, doorRight);

  const makeGlow = (hex, size, op = 0.70) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: M.glowTex, color: hex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.scale.set(size, size, 1);
    return sp;
  };
  const brakeGlows = [];
  for (const sx of [-0.95, 0.95]) {
    const hGlow = makeGlow(0xfff1c4, 1.85, 0.65);
    hGlow.position.set(sx, 0.92, 5.62);
    const tGlow = makeGlow(0xef4444, 1.5, 0.52);
    tGlow.position.set(sx, 1.02, -5.62);
    brakeGlows.push(tGlow);
    g.add(hGlow, tGlow);
  }

  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.50, 0.50, 0.36, 12);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.39, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.41, 0.08, 0.44);
  for (const sx of [-1.26, 1.26]) {
    for (const sz of [-3.35, 3.45]) {
      const wGrp = new THREE.Group();
      wGrp.position.set(sx, 0.50, sz);
      wGrp.add(new THREE.Mesh(tireGeo, M.tireMat), new THREE.Mesh(rimGeo, M.chromeMat), new THREE.Mesh(spokeGeo, M.trimDark));
      g.add(wGrp);
      wheels.push(wGrp);
    }
  }

  g.userData = { wheels, doorLeft, doorRight, brakeGlows, doorOpenFrac: 0, extraMats: [stripeMat] };
  return g;
}

// Hard-Surface Cantilevered Architectural Bus Shelter placed squarely ON the raised sidewalk,
// rotated by `ry` so local +Z faces straight toward the curb & bus doors!
function addBusStopShelterToBatch(batch, cx, cz, ry, route, M, routeSignMat, routeMapMat) {
  const cosR = Math.cos(ry);
  const sinR = Math.sin(ry);
  const addLocal = (mat, geo, lx, ly, lz, rx = 0, lry = 0, rz = 0) => {
    const wx = cx + lx * cosR + lz * sinR;
    const wz = cz - lx * sinR + lz * cosR;
    batch.add(mat, geo, wx, SIDEWALK_H + ly, wz, rx, ry + lry, rz);
  };

  // 1. Bolted Steel Base Plinth Plates + Flanged Cantilever Rear Columns (open front toward curb!)
  const plinthGeo = new THREE.BoxGeometry(0.32, 0.06, 0.32);
  const rearPostGeo = new THREE.BoxGeometry(0.14, 2.78, 0.18);
  const braceGeo = new THREE.BoxGeometry(0.10, 0.12, 1.65);
  for (const px of [-1.85, 0.0, 1.85]) {
    addLocal(M.shelterSteel, plinthGeo, px, 0.03, -0.78);
    addLocal(M.shelterSteel, rearPostGeo, px, 1.42, -0.78);
    // Overhead cantilevered truss arms extending toward curb (+Z)
    addLocal(M.shelterSteel, braceGeo, px, 2.78, 0.02, -0.05, 0, 0);
  }
  // Sleek front corner support stanchions
  const frontPostGeo = new THREE.CylinderGeometry(0.045, 0.055, 2.66, 8);
  for (const px of [-1.85, 1.85]) {
    addLocal(M.shelterSteel, plinthGeo, px, 0.03, 0.78);
    addLocal(M.shelterSteel, frontPostGeo, px, 1.36, 0.78);
  }

  // 2. Hard-Surface Stepped Overhang Canopy + Chrome Fascia + HDR Neon Route Header Bar!
  addLocal(M.shelterSteel, new THREE.BoxGeometry(4.36, 0.15, 2.12), 0, 2.86, 0.04);
  addLocal(M.chromeMat,    new THREE.BoxGeometry(4.42, 0.05, 2.18), 0, 2.78, 0.04);
  // Glowing HDR Neon Roof Edge Strip (triggers UnrealBloomPass + reflects in wet asphalt!)
  addLocal(routeSignMat,   new THREE.BoxGeometry(4.40, 0.09, 0.09), 0, 2.94, 1.09);
  addLocal(routeSignMat,   new THREE.BoxGeometry(4.40, 0.07, 2.14), 0, 2.97, 0.04);
  // Warm HDR Overhead Linear Light Tube under canopy
  addLocal(M.shelterLight, new THREE.BoxGeometry(3.1, 0.055, 0.14), 0, 2.72, 0.0);

  // 3. Tempered Clear-Coat Glass Back Wall + Wind-Break Side Panel + Chrome Clamps
  addLocal(M.shelterGlass, new THREE.PlaneGeometry(3.56, 2.38), 0, 1.44, -0.74);
  addLocal(M.shelterGlass, new THREE.PlaneGeometry(1.42, 2.38), -1.84, 1.44, 0.0, 0, Math.PI / 2, 0);
  for (const cy of [0.55, 2.25]) {
    addLocal(M.chromeMat, new THREE.BoxGeometry(3.62, 0.05, 0.06), 0, cy, -0.74);
  }

  // 4. Backlit Vertical Transit Route Map Totem on Right End (+X)
  addLocal(M.shelterSteel, new THREE.BoxGeometry(0.18, 2.48, 1.56), 1.85, 1.38, 0.0);
  addLocal(routeMapMat,    new THREE.BoxGeometry(0.21, 2.10, 1.36), 1.85, 1.42, 0.0);

  // 5. Slatted Teak & Anodized Steel Transit Bench with Armrests
  for (const bx of [-1.25, 0.55]) {
    addLocal(M.shelterSteel, new THREE.BoxGeometry(0.09, 0.48, 0.48), bx, 0.24, -0.34);
    addLocal(M.chromeMat,    new THREE.BoxGeometry(0.06, 0.24, 0.44), bx, 0.64, -0.34);
  }
  addLocal(M.shelterWood, new THREE.BoxGeometry(2.26, 0.09, 0.50), -0.35, 0.51, -0.34);
  addLocal(M.shelterWood, new THREE.BoxGeometry(2.26, 0.36, 0.07), -0.35, 0.78, -0.58);

  // 6. Freestanding Illuminated Route Flag Pylon at Left Side (-X)
  addLocal(M.shelterSteel, new THREE.CylinderGeometry(0.14, 0.18, 0.12, 8), -2.42, 0.06, 0.52);
  addLocal(M.shelterSteel, new THREE.CylinderGeometry(0.055, 0.065, 3.45, 8), -2.42, 1.75, 0.52);
  addLocal(M.shelterSteel, new THREE.BoxGeometry(0.74, 0.84, 0.10), -2.42, 3.22, 0.52);
  addLocal(routeSignMat,   new THREE.BoxGeometry(0.64, 0.74, 0.13), -2.42, 3.22, 0.52);
}

export class BusSystem {
  constructor(scene, cityWorld) {
    this.scene = scene;
    this.buses = [];
    this.stops = [];
    this._lastElapsed = 0;

    const M = createSharedTransitMats();
    this._mats = M;
    this._pbrOrig = new Map();
    const trackPbr = (m) => {
      if (!m || !m.isMeshStandardMaterial) return;
      this._pbrOrig.set(m, {
        envMapIntensity: m.envMapIntensity !== undefined ? m.envMapIntensity : 1.0,
        clearcoat: m.clearcoat !== undefined ? m.clearcoat : 0.0,
      });
    };
    for (const m of Object.values(M)) trackPbr(m);

    const shelterBatch = new GeoBatcher();

    for (const route of BUS_ROUTES) {
      // HDR Emissive Neon Route Accent Material for shelter canopy & pylon!
      const neonCol = new THREE.Color(route.colorHex).multiplyScalar(2.1);
      const routeSignMat = new THREE.MeshBasicMaterial({ color: neonCol, toneMapped: false });
      const routeMapMat = new THREE.MeshBasicMaterial({
        map: makeShelterMapTex(route),
        color: new THREE.Color(1.25, 1.25, 1.25),
        toneMapped: false,
      });

      const segs = [];
      let totalTime = 0;
      const pts = route.waypoints;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const driveTime = dist / route.speed;
        const dwell = a.stop ? route.dwellSec : 0;
        segs.push({ a, b, dist, dwell, driveTime, startT: totalTime });
        totalTime += dwell + driveTime;

        if (a.stop && dist > 0.01) {
          // Right-hand curb normal relative to bus driving direction (dx, dz):
          // East(+X) -> South(+Z), South(+Z) -> West(-X), West(-X) -> North(-Z), North(-Z) -> East(+X)
          const rnx = -dz / dist;
          const rnz = dx / dist;
          // Bus stops at LANE_OFF (3.5m) from road centerline; sidewalk center is SHELTER_CURB_DIST (8.75m)!
          const curbOffset = SHELTER_CURB_DIST - LANE_OFF; // 5.25m right of bus centerline -> dead center on sidewalk!
          const sx = a.x + rnx * curbOffset;
          const sz = a.z + rnz * curbOffset;

          // Safety guard: never place a shelter inside the River Valley gap
          if (Math.abs(sz - getRiverZ(sx)) >= 34.0) {
            // Rotate shelter so its open front (+Z) faces straight toward the curb/road (-rnx, -rnz)!
            const shelterRy = Math.atan2(-rnx, -rnz);
            addBusStopShelterToBatch(shelterBatch, sx, sz, shelterRy, route, M, routeSignMat, routeMapMat);
          }

          const stopInfo = {
            routeId: route.id,
            number: route.number,
            color: route.color,
            x: a.x,
            z: a.z,
            shelterX: sx,
            shelterZ: sz,
            name: a.name,
          };
          this.stops.push(stopInfo);
          cityWorld.mapData.busStops.push(stopInfo);
        }
      }

      const mesh = buildBatchedBusMesh(route, M);
      for (const em of mesh.userData.extraMats || []) trackPbr(em);
      scene.add(mesh);
      this.buses.push({
        id: route.id,
        route,
        segs,
        totalTime,
        mesh,
        x: pts[0].x,
        z: pts[0].z,
        yaw: 0,
        stopped: false,
        stopName: pts[0].name,
        nextStopName: pts[1].name,
        speedNow: 0,
      });
    }

    // Flush ALL 23 Sidewalk Bus Shelters into ~10 frozen city-wide GPU meshes!
    const shelterRoot = new THREE.Group();
    shelterRoot.matrixAutoUpdate = false;
    shelterBatch.flushTo(shelterRoot, true);
    this.shelterRoot = shelterRoot;
    scene.add(shelterRoot);
  }

  setRealisticMode(enabled) {
    const on = !!enabled;
    if (this._pbrOrig) {
      for (const [m, orig] of this._pbrOrig.entries()) {
        m.envMapIntensity = on ? orig.envMapIntensity : 0.0;
        if ("clearcoat" in m) {
          m.clearcoat = on ? orig.clearcoat : 0.0;
        }
      }
    }
    if (this._mats?.beamMat) {
      this._mats.beamMat.visible = on;
    }
  }

  update(elapsedSec) {
    const dt = Math.min(0.1, Math.max(0.0, elapsedSec - this._lastElapsed));
    this._lastElapsed = elapsedSec;

    for (const bus of this.buses) {
      const prevX = bus.x;
      const prevZ = bus.z;
      const t = ((elapsedSec % bus.totalTime) + bus.totalTime) % bus.totalTime;
      for (let i = 0; i < bus.segs.length; i++) {
        const s = bus.segs[i];
        const segDur = s.dwell + s.driveTime;
        if (t >= s.startT && t <= s.startT + segDur + 0.001) {
          const local = t - s.startT;
          const dx = s.b.x - s.a.x;
          const dz = s.b.z - s.a.z;
          const heading = Math.atan2(dx, dz);
          if (local < s.dwell) {
            bus.x = s.a.x;
            bus.z = s.a.z;
            bus.yaw = heading;
            bus.stopped = true;
            bus.speedNow = 0;
            bus.stopName = s.a.name;
            bus.nextStopName = s.b.name;
          } else {
            const frac = Math.min(1, (local - s.dwell) / Math.max(0.01, s.driveTime));
            const smooth = frac < 0.08
              ? (frac / 0.08) * (frac / 0.08) * 0.08
              : frac > 0.92
                ? 1 - ((1 - frac) / 0.08) * ((1 - frac) / 0.08) * 0.08
                : frac;
            bus.x = s.a.x + dx * smooth;
            bus.z = s.a.z + dz * smooth;
            bus.yaw = heading;
            bus.stopped = false;
            bus.speedNow = bus.route.speed;
            bus.stopName = getNearestIntersection(bus.x, bus.z);
            bus.nextStopName = s.b.name;
          }
          bus.mesh.position.set(bus.x, 0.0, bus.z);
          bus.mesh.rotation.y = bus.yaw;

          const ud = bus.mesh.userData;
          if (ud) {
            const moved = Math.hypot(bus.x - prevX, bus.z - prevZ);
            if (moved > 0.001 && moved < 5.0) {
              const rotDelta = moved / 0.50;
              for (const w of ud.wheels) w.rotation.x += rotDelta;
            }
            const targetOpen = bus.stopped ? 1.0 : 0.0;
            ud.doorOpenFrac += (targetOpen - ud.doorOpenFrac) * Math.min(1, dt * 6.5);
            const slide = ud.doorOpenFrac * 0.72;
            ud.doorLeft.position.z = 1.92 - slide;
            ud.doorRight.position.z = 2.80 + slide;
            for (const bg of ud.brakeGlows) {
              bg.material.opacity = bus.stopped ? 0.92 : 0.42;
              const sc = bus.stopped ? 2.1 : 1.35;
              bg.scale.set(sc, sc, 1);
            }
          }
          break;
        }
      }
    }
  }

  getBusById(id) {
    return this.buses.find((b) => b.id === id) || null;
  }

  findBoardableBus(px, py, pz) {
    if (py > 2.5) return null;
    for (const bus of this.buses) {
      const dist = Math.hypot(bus.x - px, bus.z - pz);
      if (dist < 8.5 && (bus.stopped || dist < 5.5)) {
        return bus;
      }
    }
    return null;
  }
}
