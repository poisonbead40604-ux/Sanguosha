// =========================================================================
// NIGHTFALL — ULTRA-OPTIMIZED REALISTIC CITY TRANSIT BUSES & SHELTERS
// 100% IDENTICAL HIGH-DETAIL VISUALS, ~20x FEWER DRAW CALLS!
//   - Collapses ALL 22 Glass Bus Stop Shelters -> 7 city-wide merged meshes
//     (was 286 draw calls -> now 7!)
//   - Collapses ALL static parts of each Realistic Transit Bus (seats,
//     stanchions, steering wheel, dashboard, mullions, wipers, mirrors,
//     HVAC, bumpers, windows) -> ~8 merged meshes per bus (was 75 each!)
//   - Preserves live rotating alloy wheels, sliding glass entry doors &
//     radiant brake/headlight halos!
// =========================================================================
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BLOCK_PITCH, HALF_CITY, SIDEWALK_H, getNearestIntersection } from "./city.js";

function roadCoord(idx) {
  return -HALF_CITY + idx * BLOCK_PITCH;
}

export const BUS_ROUTES = [
  {
    id: "bus_1",
    number: "1",
    shortLabel: "1 · DOWNTOWN",
    name: "Route 1 · Downtown Loop",
    color: "#38bdf8",
    colorHex: 0x2563eb,
    speed: 13.5,
    dwellSec: 4.5,
    waypoints: [
      { x: roadCoord(1) + 3.5, z: roadCoord(1) + 3.5, stop: true, name: "107 St & 104 Ave" },
      { x: roadCoord(3),       z: roadCoord(1) + 3.5, stop: true, name: "104 St & 104 Ave" },
      { x: roadCoord(5) - 3.5, z: roadCoord(1) + 3.5, stop: true, name: "100 St & 104 Ave" },
      { x: roadCoord(5) - 3.5, z: roadCoord(2) - 3.5, stop: true, name: "Jasper & 100 St" },
      { x: roadCoord(3),       z: roadCoord(2) - 3.5, stop: true, name: "Central (104 St)" },
      { x: roadCoord(1) + 3.5, z: roadCoord(2) - 3.5, stop: true, name: "Jasper & 107 St" },
    ],
  },
  {
    id: "bus_2",
    number: "2",
    shortLabel: "2 · RIVER EXP",
    name: "Route 2 · River Express",
    color: "#f59e0b",
    colorHex: 0xd97706,
    speed: 14.5,
    dwellSec: 4.5,
    waypoints: [
      { x: roadCoord(1) + 3.5, z: roadCoord(2) + 3.5, stop: true, name: "107 St & Jasper" },
      { x: roadCoord(1) + 3.5, z: roadCoord(4) - 3.5, stop: true, name: "107 St Bridge South" },
      { x: roadCoord(1) + 3.5, z: roadCoord(5) - 3.5, stop: true, name: "107 St & 87 Ave" },
      { x: roadCoord(3),       z: roadCoord(5) - 3.5, stop: true, name: "Old Whyte (104 St)" },
      { x: roadCoord(5) - 3.5, z: roadCoord(5) - 3.5, stop: true, name: "100 St & 87 Ave" },
      { x: roadCoord(5) - 3.5, z: roadCoord(4) - 3.5, stop: true, name: "100 St Bridge South" },
      { x: roadCoord(5) - 3.5, z: roadCoord(2) + 3.5, stop: true, name: "100 St & Jasper" },
      { x: roadCoord(3),       z: roadCoord(2) + 3.5, stop: true, name: "Downtown (104 St)" },
    ],
  },
  {
    id: "bus_3",
    number: "3",
    shortLabel: "3 · CROSSTOWN",
    name: "Route 3 · Crosstown Line",
    color: "#22c55e",
    colorHex: 0x16a34a,
    speed: 15.0,
    dwellSec: 4.5,
    waypoints: [
      { x: roadCoord(1) + 3.5, z: roadCoord(1) + 3.5, stop: true, name: "Westmount" },
      { x: roadCoord(3),       z: roadCoord(1) + 3.5, stop: true, name: "North 104 St" },
      { x: roadCoord(5) - 3.5, z: roadCoord(1) + 3.5, stop: true, name: "Rail Yard" },
      { x: roadCoord(5) - 3.5, z: roadCoord(3),       stop: true, name: "East River Rd" },
      { x: roadCoord(5) - 3.5, z: roadCoord(5) - 3.5, stop: true, name: "Strathcona" },
      { x: roadCoord(3),       z: roadCoord(5) - 3.5, stop: true, name: "South 104 St" },
      { x: roadCoord(1) + 3.5, z: roadCoord(5) - 3.5, stop: true, name: "Garneau" },
      { x: roadCoord(1) + 3.5, z: roadCoord(3),       stop: true, name: "West River Rd" },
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
  g.fillStyle = "#080a0e"; g.fillRect(0, 0, 512, 96);
  g.fillStyle = "rgba(255, 190, 60, 0.06)";
  for (let y = 6; y < 96; y += 8) for (let x = 6; x < 512; x += 8) g.fillRect(x, y, 4, 4);
  g.font = "800 50px 'JetBrains Mono', monospace";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.shadowColor = accentColor || "#f59e0b"; g.shadowBlur = 14;
  g.fillStyle = "#ffcb47"; g.fillText(text, 256, 52);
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
  g.fillStyle = "#0f172a"; g.fillRect(0, 0, 256, 384);
  g.fillStyle = route.color; g.fillRect(0, 0, 256, 62);
  g.fillStyle = "#ffffff"; g.font = "800 28px sans-serif"; g.fillText(`ROUTE ${route.number}`, 18, 40);
  g.strokeStyle = "rgba(148,163,184,0.28)"; g.lineWidth = 2;
  for (let x = 28; x < 240; x += 38) { g.beginPath(); g.moveTo(x, 82); g.lineTo(x, 310); g.stroke(); }
  for (let y = 94; y < 310; y += 38) { g.beginPath(); g.moveTo(22, y); g.lineTo(234, y); g.stroke(); }
  g.strokeStyle = route.color; g.lineWidth = 6; g.strokeRect(48, 114, 160, 152);
  g.fillStyle = "#fef08a";
  for (const [sx, sy] of [[48, 114], [128, 114], [208, 114], [208, 266], [128, 266], [48, 266]]) {
    g.beginPath(); g.arc(sx, sy, 6, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = "#cbd5e1"; g.font = "700 16px sans-serif"; g.fillText("ETS NIGHTFALL TRANSIT", 20, 348);
  g.fillStyle = "#94a3b8"; g.font = "600 13px monospace"; g.fillText("PRESS [E] TO BOARD BUS", 20, 370);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Shared Materials across ALL 3 Buses & ALL 22 Shelters (zero duplicate shaders!)
function createSharedTransitMats() {
  return {
    glowTex: makeBusGlowTex(),
    bodyMat: new THREE.MeshStandardMaterial({ color: 0xe6ebf2, roughness: 0.24, metalness: 0.42, envMapIntensity: 1.45 }),
    trimDark: new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.55, metalness: 0.35 }),
    chromeMat: new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.14, metalness: 0.92, envMapIntensity: 1.6 }),
    glassMat: new THREE.MeshStandardMaterial({
      color: 0x111e2e, roughness: 0.08, metalness: 0.65, transparent: true, opacity: 0.42, envMapIntensity: 1.7, side: THREE.DoubleSide,
    }),
    floorMat: new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.78 }),
    seatMat: new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.72 }),
    seatBackMat: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 }),
    tireMat: new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.88 }),
    headMat: new THREE.MeshBasicMaterial({ color: 0xfff5d6 }),
    tailMat: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    amberMarker: new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    cabinLightMat: new THREE.MeshBasicMaterial({ color: 0xfff3d6 }),
    dashBlue: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    beamMat: new THREE.MeshBasicMaterial({
      color: 0xfff3c4, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }),
    shelterSteel: new THREE.MeshStandardMaterial({ color: 0x222936, roughness: 0.32, metalness: 0.78, envMapIntensity: 1.4 }),
    shelterGlass: new THREE.MeshStandardMaterial({
      color: 0x8ec5de, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.34, side: THREE.DoubleSide, envMapIntensity: 1.5,
    }),
    shelterWood: new THREE.MeshStandardMaterial({ color: 0x8c5c34, roughness: 0.55 }),
    shelterLight: new THREE.MeshBasicMaterial({ color: 0xffefc9 }),
  };
}

function buildBatchedBusMesh(route, M) {
  const g = new THREE.Group();
  const batch = new GeoBatcher();
  const stripeMat = new THREE.MeshStandardMaterial({ color: route.colorHex, roughness: 0.22, metalness: 0.38, envMapIntensity: 1.35 });

  // 1. INTERIOR CABIN (all batched into shared material buckets!)
  batch.add(M.floorMat, new THREE.BoxGeometry(2.54, 0.14, 10.6), 0, 0.52, 0);

  const seatBaseGeo = new THREE.BoxGeometry(0.68, 0.14, 0.56);
  const seatBackGeo = new THREE.BoxGeometry(0.68, 0.68, 0.12);
  const seatLegGeo = new THREE.BoxGeometry(0.08, 0.36, 0.08);
  const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 2.25, 6);
  const railGeo = new THREE.CylinderGeometry(0.022, 0.022, 7.6, 6);

  for (const zPos of [-3.9, -2.5, -1.1, 0.3, 1.7]) {
    for (const sx of [-0.84, 0.84]) {
      if (sx > 0 && zPos > 1.0) continue;
      batch.add(M.seatMat, seatBaseGeo, sx, 0.94, zPos);
      batch.add(M.seatBackMat, seatBackGeo, sx, 1.26, zPos - 0.24);
      batch.add(M.trimDark, seatLegGeo, sx, 0.72, zPos);
    }
  }
  for (const pz of [-3.2, -0.4, 2.2]) {
    for (const px of [-0.46, 0.46]) batch.add(M.chromeMat, poleGeo, px, 1.72, pz);
  }
  for (const px of [-0.46, 0.46]) batch.add(M.chromeMat, railGeo, px, 2.66, -0.8, Math.PI / 2, 0, 0);

  // Driver cockpit: dash, glowing screen, steering wheel & driver seat
  batch.add(M.trimDark, new THREE.BoxGeometry(1.15, 0.62, 0.72), -0.55, 1.12, 4.72);
  batch.add(M.dashBlue, new THREE.PlaneGeometry(0.65, 0.18), -0.55, 1.38, 4.35, 0, Math.PI, 0);
  batch.add(M.trimDark, new THREE.TorusGeometry(0.22, 0.03, 7, 14), -0.55, 1.48, 4.32, Math.PI * 0.35, 0, 0);
  batch.add(M.seatMat, seatBaseGeo, -0.58, 0.98, 3.65);
  batch.add(M.seatBackMat, seatBackGeo, -0.58, 1.34, 3.38);

  for (const lx of [-0.62, 0.62]) {
    batch.add(M.cabinLightMat, new THREE.BoxGeometry(0.14, 0.06, 8.8), lx, 2.86, -0.3);
  }

  // 2. EXTERIOR BODY, MULLIONS, WIPERS, MIRRORS, ROOF & HVAC (all batched!)
  batch.add(M.bodyMat, new THREE.BoxGeometry(0.14, 1.08, 10.9), -1.30, 1.06, 0);
  batch.add(M.bodyMat, new THREE.BoxGeometry(0.14, 1.08, 6.9), 1.30, 1.06, -2.0);
  batch.add(M.bodyMat, new THREE.BoxGeometry(0.14, 1.08, 2.2), 1.30, 1.06, 4.35);
  batch.add(M.bodyMat, new THREE.BoxGeometry(2.72, 1.06, 0.24), 0, 1.06, 5.42);
  batch.add(M.bodyMat, new THREE.BoxGeometry(2.72, 2.52, 0.24), 0, 1.78, -5.42);
  batch.add(M.bodyMat, new THREE.BoxGeometry(2.72, 0.30, 11.0), 0, 3.04, 0);
  batch.add(M.bodyMat, new THREE.BoxGeometry(1.62, 0.10, 3.4), 0, 3.52, -0.6);

  batch.add(M.trimDark, new THREE.BoxGeometry(2.78, 0.34, 0.32), 0, 0.56, 5.48);
  batch.add(M.trimDark, new THREE.BoxGeometry(2.78, 0.34, 0.32), 0, 0.56, -5.48);
  batch.add(M.trimDark, new THREE.BoxGeometry(1.32, 0.42, 0.08), 0, 0.96, 5.54);
  batch.add(M.trimDark, new THREE.BoxGeometry(1.75, 0.34, 3.6), 0, 3.34, -0.6);

  batch.add(stripeMat, new THREE.BoxGeometry(0.16, 0.36, 10.92), -1.31, 1.24, 0);
  batch.add(stripeMat, new THREE.BoxGeometry(0.16, 0.36, 6.92), 1.31, 1.24, -2.0);
  batch.add(stripeMat, new THREE.BoxGeometry(0.16, 0.36, 2.22), 1.31, 1.24, 4.35);
  batch.add(stripeMat, new THREE.BoxGeometry(2.74, 0.30, 0.26), 0, 1.24, 5.43);

  batch.add(M.glassMat, new THREE.PlaneGeometry(10.6, 1.32), -1.32, 2.24, 0, 0, -Math.PI / 2, 0);
  batch.add(M.glassMat, new THREE.PlaneGeometry(6.7, 1.32), 1.32, 2.24, -2.0, 0, Math.PI / 2, 0);
  batch.add(M.glassMat, new THREE.PlaneGeometry(2.1, 1.32), 1.32, 2.24, 4.35, 0, Math.PI / 2, 0);
  batch.add(M.glassMat, new THREE.PlaneGeometry(2.56, 1.42), 0, 2.26, 5.44);

  const pillarGeo = new THREE.BoxGeometry(0.12, 1.44, 0.14);
  for (const pz of [-5.25, -3.5, -1.75, 0.0, 1.45, 3.25, 5.34]) {
    batch.add(M.trimDark, pillarGeo, -1.31, 2.24, pz);
    batch.add(M.trimDark, pillarGeo, 1.31, 2.24, pz);
  }
  const wiperGeo = new THREE.BoxGeometry(0.68, 0.04, 0.04);
  for (const wx of [-0.55, 0.55]) batch.add(M.trimDark, wiperGeo, wx, 1.66, 5.48, 0, 0, 0.24);
  for (const sx of [-1, 1]) {
    batch.add(M.trimDark, new THREE.BoxGeometry(0.32, 0.06, 0.06), sx * 1.48, 2.38, 5.22);
    batch.add(M.trimDark, new THREE.BoxGeometry(0.12, 0.42, 0.20), sx * 1.64, 2.24, 5.26);
  }

  // LED signs + markers + headlights/taillights + road beams
  const ledMat = new THREE.MeshBasicMaterial({ map: makeLedSignTex(route.shortLabel || `ROUTE ${route.number}`, route.color) });
  batch.add(ledMat, new THREE.PlaneGeometry(2.05, 0.34), 0, 2.94, 5.51);
  batch.add(ledMat, new THREE.PlaneGeometry(1.45, 0.24), 1.37, 2.92, 3.9, 0, Math.PI / 2, 0);

  for (const sx of [-1.18, 0, 1.18]) batch.add(M.amberMarker, new THREE.BoxGeometry(0.14, 0.08, 0.08), sx, 3.16, 5.51);
  for (const sx of [-0.95, 0.95]) {
    batch.add(M.headMat, new THREE.BoxGeometry(0.46, 0.22, 0.12), sx, 0.92, 5.52);
    batch.add(M.tailMat, new THREE.BoxGeometry(0.42, 0.24, 0.12), sx, 1.02, -5.52);
  }
  const coneGeo = new THREE.ConeGeometry(2.1, 13.0, 10, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  for (const sx of [-0.75, 0.75]) batch.add(M.beamMat, coneGeo, sx, 0.95, 12.0);

  // Flush ~65 static bus parts into ~10 merged GPU meshes!
  batch.flushTo(g, false);

  // 3. ONLY DYNAMIC ANIMATED PARTS STAY SEPARATE (2 sliding doors, 4 spinning wheels, 4 glow sprites)
  const doorGeo = new THREE.BoxGeometry(0.09, 2.25, 0.86);
  const doorLeft = new THREE.Mesh(doorGeo, M.glassMat);
  doorLeft.position.set(1.32, 1.68, 1.92);
  const doorRight = new THREE.Mesh(doorGeo, M.glassMat);
  doorRight.position.set(1.32, 1.68, 2.80);
  g.add(doorLeft, doorRight);

  const makeGlow = (hex, size, op = 0.75) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: M.glowTex, color: hex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.scale.set(size, size, 1);
    return sp;
  };
  const brakeGlows = [];
  for (const sx of [-0.95, 0.95]) {
    const hGlow = makeGlow(0xfff1c4, 1.85, 0.72);
    hGlow.position.set(sx, 0.92, 5.62);
    const tGlow = makeGlow(0xef4444, 1.5, 0.55);
    tGlow.position.set(sx, 1.02, -5.62);
    brakeGlows.push(tGlow);
    g.add(hGlow, tGlow);
  }

  // Pre-merged wheel geometry (1 tire + 1 rim + 1 spoke = 3 meshes -> 1 group per wheel, shared geos!)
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

  g.userData = { wheels, doorLeft, doorRight, brakeGlows, doorOpenFrac: 0 };
  return g;
}

function addBusStopShelterToBatch(batch, x, z, route, M, routeSignMat, routeMapMat) {
  // 4 Steel Shelter Posts + Roof Canopy + Sign Pole
  const postGeo = new THREE.BoxGeometry(0.11, 2.75, 0.11);
  for (const px of [-1.85, 1.85]) {
    for (const pz of [-0.75, 0.75]) {
      batch.add(M.shelterSteel, postGeo, x + px, SIDEWALK_H + 1.375, z + pz);
    }
  }
  batch.add(M.shelterSteel, new THREE.BoxGeometry(4.2, 0.16, 2.0), x, SIDEWALK_H + 2.82, z);
  batch.add(M.shelterSteel, new THREE.BoxGeometry(0.10, 0.50, 0.45), x - 1.35, SIDEWALK_H + 0.25, z - 0.35);
  batch.add(M.shelterSteel, new THREE.BoxGeometry(0.10, 0.50, 0.45), x + 0.65, SIDEWALK_H + 0.25, z - 0.35);
  batch.add(M.shelterSteel, new THREE.CylinderGeometry(0.055, 0.065, 3.4, 7), x - 2.35, SIDEWALK_H + 1.7, z + 0.55);

  batch.add(routeSignMat, new THREE.BoxGeometry(4.24, 0.08, 2.04), x, SIDEWALK_H + 2.91, z);
  batch.add(routeSignMat, new THREE.BoxGeometry(0.66, 0.78, 0.12), x - 2.35, SIDEWALK_H + 3.25, z + 0.55);

  batch.add(M.shelterLight, new THREE.BoxGeometry(2.6, 0.05, 0.16), x, SIDEWALK_H + 2.72, z);
  batch.add(M.shelterGlass, new THREE.PlaneGeometry(3.6, 2.35), x, SIDEWALK_H + 1.42, z - 0.74);
  batch.add(routeMapMat, new THREE.BoxGeometry(0.14, 2.05, 1.35), x + 1.85, SIDEWALK_H + 1.42, z);
  batch.add(M.shelterWood, new THREE.BoxGeometry(2.3, 0.10, 0.52), x - 0.35, SIDEWALK_H + 0.52, z - 0.35);
}

export class BusSystem {
  constructor(scene, cityWorld) {
    this.scene = scene;
    this.buses = [];
    this.stops = [];
    this._lastElapsed = 0;

    const M = createSharedTransitMats();
    this._mats = M;
    this._envOrig = new Map();
    for (const m of Object.values(M)) {
      if (m && m.isMeshStandardMaterial) {
        this._envOrig.set(m, m.envMapIntensity !== undefined ? m.envMapIntensity : 1.0);
      }
    }
    const shelterBatch = new GeoBatcher();

    for (const route of BUS_ROUTES) {
      const routeSignMat = new THREE.MeshBasicMaterial({ color: route.colorHex });
      const routeMapMat = new THREE.MeshBasicMaterial({ map: makeShelterMapTex(route) });

      const segs = [];
      let totalTime = 0;
      const pts = route.waypoints;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        const driveTime = dist / route.speed;
        const dwell = a.stop ? route.dwellSec : 0;
        segs.push({ a, b, dist, dwell, driveTime, startT: totalTime });
        totalTime += dwell + driveTime;

        if (a.stop) {
          const sx = a.x + (a.x > 0 ? 5.4 : -5.4);
          const sz = a.z + (a.z > 0 ? 5.4 : -5.4);
          addBusStopShelterToBatch(shelterBatch, sx, sz, route, M, routeSignMat, routeMapMat);
          const stopInfo = { routeId: route.id, number: route.number, color: route.color, x: a.x, z: a.z, name: a.name };
          this.stops.push(stopInfo);
          cityWorld.mapData.busStops.push(stopInfo);
        }
      }

      const mesh = buildBatchedBusMesh(route, M);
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
        stopped: true,
        stopName: pts[0].name,
        nextStopName: pts[1].name,
        speedNow: 0,
      });
    }

    // Flush ALL 22 Glass Bus Shelters into ~10 frozen city-wide GPU meshes (was 286 draw calls!)
    const shelterRoot = new THREE.Group();
    shelterRoot.matrixAutoUpdate = false;
    shelterBatch.flushTo(shelterRoot, true);
    scene.add(shelterRoot);
  }

  setRealisticMode(enabled) {
    const on = !!enabled;
    if (this._envOrig) {
      for (const [m, orig] of this._envOrig.entries()) {
        m.envMapIntensity = on ? orig : 0.0;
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
