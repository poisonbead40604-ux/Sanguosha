// =========================================================================
// NIGHTFALL — ULTRA-REALISTIC CITY TRANSIT BUSES & GLASS BUS SHELTERS
// Features:
//   - Realistic modern low-floor city transit buses (metallic PBR clearcoat,
//     amber matrix LED destination headsigns, sloped panoramic windshield +
//     wipers, side mirrors, rooftop HVAC pod, clearance marker lights)
//   - FULL DETAILED BUS INTERIOR (rubber aisle, 10 upholstered passenger
//     seats, stainless grab poles, driver cockpit, steering wheel, glowing
//     dashboard & overhead cabin LED strips — visible outside & when riding!)
//   - Animated rotating tires with alloy rims + curb-side sliding glass
//     entry doors that physically OPEN at bus stops + brake/headlight halos!
//   - Modern Glass & Steel Bus Stop Shelters with oak bench & backlit map!
// =========================================================================
import * as THREE from "three";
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

function makeLedSignTex(text, accentColor) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 96;
  const g = c.getContext("2d");
  g.fillStyle = "#080a0e";
  g.fillRect(0, 0, 512, 96);
  // Subtle LED dot-matrix backdrop
  g.fillStyle = "rgba(255, 190, 60, 0.06)";
  for (let y = 6; y < 96; y += 8) {
    for (let x = 6; x < 512; x += 8) g.fillRect(x, y, 4, 4);
  }
  g.font = "800 50px 'JetBrains Mono', monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = accentColor || "#f59e0b";
  g.shadowBlur = 14;
  g.fillStyle = "#ffcb47";
  g.fillText(text, 256, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBusGlowTex() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, "rgba(255,255,255,0.95)");
  gr.addColorStop(0.35, "rgba(255,235,190,0.45)");
  gr.addColorStop(1, "rgba(255,200,100,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeShelterMapTex(route) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 384;
  const g = c.getContext("2d");
  g.fillStyle = "#0f172a";
  g.fillRect(0, 0, 256, 384);
  g.fillStyle = route.color;
  g.fillRect(0, 0, 256, 62);
  g.fillStyle = "#ffffff";
  g.font = "800 28px sans-serif";
  g.fillText(`ROUTE ${route.number}`, 18, 40);
  // Stylized city transit map lines
  g.strokeStyle = "rgba(148,163,184,0.28)";
  g.lineWidth = 2;
  for (let x = 28; x < 240; x += 38) {
    g.beginPath(); g.moveTo(x, 82); g.lineTo(x, 310); g.stroke();
  }
  for (let y = 94; y < 310; y += 38) {
    g.beginPath(); g.moveTo(22, y); g.lineTo(234, y); g.stroke();
  }
  // Highlighted route loop
  g.strokeStyle = route.color;
  g.lineWidth = 6;
  g.strokeRect(48, 114, 160, 152);
  g.fillStyle = "#fef08a";
  for (const [sx, sy] of [[48, 114], [128, 114], [208, 114], [208, 266], [128, 266], [48, 266]]) {
    g.beginPath(); g.arc(sx, sy, 6, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = "#cbd5e1";
  g.font = "700 16px sans-serif";
  g.fillText("ETS NIGHTFALL TRANSIT", 20, 348);
  g.fillStyle = "#94a3b8";
  g.font = "600 13px monospace";
  g.fillText("PRESS [E] TO BOARD BUS", 20, 370);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SHARED_BUS_GLOW = makeBusGlowTex();

function buildBusMesh(route) {
  const g = new THREE.Group();

  // High-contrast PBR metallic bus materials!
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe6ebf2, roughness: 0.24, metalness: 0.42, envMapIntensity: 1.45 });
  const trimDark = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.55, metalness: 0.35 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: route.colorHex, roughness: 0.22, metalness: 0.38, envMapIntensity: 1.35 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.14, metalness: 0.92, envMapIntensity: 1.6 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x111e2e, roughness: 0.08, metalness: 0.65, transparent: true, opacity: 0.42, envMapIntensity: 1.7, side: THREE.DoubleSide,
  });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.78 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.72 });
  const seatBackMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.88 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const amberMarker = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const cabinLightMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6 });

  const makeGlow = (hex, size, op = 0.75) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: SHARED_BUS_GLOW, color: hex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.scale.set(size, size, 1);
    return sp;
  };

  // ==================== 1. INTERIOR CABIN (Visible through glass & when riding!) ====================
  // Low-floor aisle deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.14, 10.6), floorMat);
  deck.position.y = 0.52;
  g.add(deck);

  // 10 Realistic Passenger Seats (5 Left + 5 Right) + Metallic Handrails!
  const seatBaseGeo = new THREE.BoxGeometry(0.68, 0.14, 0.56);
  const seatBackGeo = new THREE.BoxGeometry(0.68, 0.68, 0.12);
  const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 2.25, 6);
  for (const zPos of [-3.9, -2.5, -1.1, 0.3, 1.7]) {
    for (const sx of [-0.84, 0.84]) {
      // Leave curb-side doorway (+X at z=1.7) open for boarding!
      if (sx > 0 && zPos > 1.0) continue;
      const cushion = new THREE.Mesh(seatBaseGeo, seatMat);
      cushion.position.set(sx, 0.94, zPos);
      const back = new THREE.Mesh(seatBackGeo, seatBackMat);
      back.position.set(sx, 1.26, zPos - 0.24);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), trimDark);
      leg.position.set(sx, 0.72, zPos);
      g.add(cushion, back, leg);
    }
  }
  // Vertical stainless grab stanchions + overhead horizontal grab rails
  for (const pz of [-3.2, -0.4, 2.2]) {
    for (const px of [-0.46, 0.46]) {
      const pole = new THREE.Mesh(poleGeo, chromeMat);
      pole.position.set(px, 1.72, pz);
      g.add(pole);
    }
  }
  for (const px of [-0.46, 0.46]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 7.6, 6), chromeMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(px, 2.66, -0.8);
    g.add(rail);
  }

  // Driver's Cockpit: Seat, Tilted Steering Wheel & Glowing Dash Console!
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.62, 0.72), trimDark);
  dash.position.set(-0.55, 1.12, 4.72);
  const dashGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.18), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  dashGlow.position.set(-0.55, 1.38, 4.35);
  dashGlow.rotation.y = Math.PI;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 16), trimDark);
  wheelRim.position.set(-0.55, 1.48, 4.32);
  wheelRim.rotation.x = Math.PI * 0.35;
  const drvSeat = new THREE.Mesh(seatBaseGeo, seatMat);
  drvSeat.position.set(-0.58, 0.98, 3.65);
  const drvBack = new THREE.Mesh(seatBackGeo, seatBackMat);
  drvBack.position.set(-0.58, 1.34, 3.38);
  g.add(dash, dashGlow, wheelRim, drvSeat, drvBack);

  // Warm Interior Ceiling Strip Lights
  for (const lx of [-0.62, 0.62]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 8.8), cabinLightMat);
    strip.position.set(lx, 2.86, -0.3);
    g.add(strip);
  }

  // ==================== 2. EXTERIOR BODY, MULLIONS, DOORS & LED SIGNS ====================
  // Lower side panels (left solid, right split for sliding passenger entry door!)
  const leftLower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.08, 10.9), bodyMat);
  leftLower.position.set(-1.30, 1.06, 0);
  const rightRearLower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.08, 6.9), bodyMat);
  rightRearLower.position.set(1.30, 1.06, -2.0);
  const rightFrontLower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.08, 2.2), bodyMat);
  rightFrontLower.position.set(1.30, 1.06, 4.35);
  // Front & rear lower fascias + heavy rubber bumpers
  const frontLower = new THREE.Mesh(new THREE.BoxGeometry(2.72, 1.06, 0.24), bodyMat);
  frontLower.position.set(0, 1.06, 5.42);
  const rearBody = new THREE.Mesh(new THREE.BoxGeometry(2.72, 2.52, 0.24), bodyMat);
  rearBody.position.set(0, 1.78, -5.42);
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.78, 0.34, 0.32), trimDark);
  frontBumper.position.set(0, 0.56, 5.48);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.78, 0.34, 0.32), trimDark);
  rearBumper.position.set(0, 0.56, -5.48);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.42, 0.08), trimDark);
  grille.position.set(0, 0.96, 5.54);
  g.add(leftLower, rightRearLower, rightFrontLower, frontLower, rearBody, frontBumper, rearBumper, grille);

  // Colored Route Livery Stripes (left, right rear, front)
  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 10.92), stripeMat);
  stripeL.position.set(-1.31, 1.24, 0);
  const stripeR1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 6.92), stripeMat);
  stripeR1.position.set(1.31, 1.24, -2.0);
  const stripeR2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 2.22), stripeMat);
  stripeR2.position.set(1.31, 1.24, 4.35);
  const stripeF = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.30, 0.26), stripeMat);
  stripeF.position.set(0, 1.24, 5.43);
  g.add(stripeL, stripeR1, stripeR2, stripeF);

  // Panoramic Reflective Tinted Windows + Crisp Structural Mullion Pillars!
  const winL = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 1.32), glassMat);
  winL.rotation.y = -Math.PI / 2;
  winL.position.set(-1.32, 2.24, 0);
  const winR1 = new THREE.Mesh(new THREE.PlaneGeometry(6.7, 1.32), glassMat);
  winR1.rotation.y = Math.PI / 2;
  winR1.position.set(1.32, 2.24, -2.0);
  const winR2 = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.32), glassMat);
  winR2.rotation.y = Math.PI / 2;
  winR2.position.set(1.32, 2.24, 4.35);
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(2.56, 1.42), glassMat);
  windshield.position.set(0, 2.26, 5.44);
  g.add(winL, winR1, winR2, windshield);

  // Window pillars (mullions) + dual windshield wipers + side wing mirrors!
  const pillarGeo = new THREE.BoxGeometry(0.12, 1.44, 0.14);
  for (const pz of [-5.25, -3.5, -1.75, 0.0, 1.45, 3.25, 5.34]) {
    const pL = new THREE.Mesh(pillarGeo, trimDark);
    pL.position.set(-1.31, 2.24, pz);
    const pR = new THREE.Mesh(pillarGeo, trimDark);
    pR.position.set(1.31, 2.24, pz);
    g.add(pL, pR);
  }
  for (const wx of [-0.55, 0.55]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.04), trimDark);
    wiper.position.set(wx, 1.66, 5.48);
    wiper.rotation.z = 0.24;
    g.add(wiper);
  }
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.06), trimDark);
    arm.position.set(sx * 1.48, 2.38, 5.22);
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.20), trimDark);
    mir.position.set(sx * 1.64, 2.24, 5.26);
    g.add(arm, mir);
  }

  // Animated Sliding Glass Entry Door (+X side at z = 2.35)
  const doorLeft = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.25, 0.86), glassMat);
  doorLeft.position.set(1.32, 1.68, 1.92);
  const doorRight = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.25, 0.86), glassMat);
  doorRight.position.set(1.32, 1.68, 2.80);
  g.add(doorLeft, doorRight);

  // Sculpted Roof + Rooftop AC Pod + Clearance Marker Lights!
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.30, 11.0), bodyMat);
  roof.position.y = 3.04;
  const hvacPod = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.34, 3.6), trimDark);
  hvacPod.position.set(0, 3.34, -0.6);
  const hvacCap = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.10, 3.4), bodyMat);
  hvacCap.position.set(0, 3.52, -0.6);
  g.add(roof, hvacPod, hvacCap);

  // Glowing Front & Side Amber Matrix LED Route Headsigns!
  const ledTex = makeLedSignTex(route.shortLabel || `ROUTE ${route.number}`, route.color);
  const ledMat = new THREE.MeshBasicMaterial({ map: ledTex });
  const frontLed = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 0.34), ledMat);
  frontLed.position.set(0, 2.94, 5.51);
  const sideLed = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.24), ledMat);
  sideLed.rotation.y = Math.PI / 2;
  sideLed.position.set(1.37, 2.92, 3.9);
  g.add(frontLed, sideLed);

  // Roof corner clearance markers
  for (const sx of [-1.18, 0, 1.18]) {
    const mk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.08), amberMarker);
    mk.position.set(sx, 3.16, 5.51);
    g.add(mk);
  }

  // Headlights, Taillights & Volumetric Additive Glow Sprites!
  const brakeGlows = [];
  for (const sx of [-0.95, 0.95]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.12), headMat);
    hl.position.set(sx, 0.92, 5.52);
    const hGlow = makeGlow(0xfff1c4, 1.85, 0.72);
    hGlow.position.set(sx, 0.92, 5.62);
    g.add(hl, hGlow);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.12), tailMat);
    tl.position.set(sx, 1.02, -5.52);
    const tGlow = makeGlow(0xef4444, 1.5, 0.55);
    tGlow.position.set(sx, 1.02, -5.62);
    brakeGlows.push(tGlow);
    g.add(tl, tGlow);
  }

  // Twin soft road-sweeping headlight volumetric beams
  const coneGeo = new THREE.ConeGeometry(2.1, 13.0, 10, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff3c4, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  for (const sx of [-0.75, 0.75]) {
    const beam = new THREE.Mesh(coneGeo, coneMat);
    beam.position.set(sx, 0.95, 12.0);
    g.add(beam);
  }

  // 4 Rotating Deep-Tread Wheels with Metallic Alloy Rims & Spokes!
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.50, 0.50, 0.36, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.39, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.41, 0.08, 0.44);
  for (const sx of [-1.26, 1.26]) {
    for (const sz of [-3.35, 3.45]) {
      const wGrp = new THREE.Group();
      wGrp.position.set(sx, 0.50, sz);
      wGrp.add(new THREE.Mesh(tireGeo, tireMat), new THREE.Mesh(rimGeo, chromeMat), new THREE.Mesh(spokeGeo, trimDark));
      g.add(wGrp);
      wheels.push(wGrp);
    }
  }

  g.userData = { wheels, doorLeft, doorRight, brakeGlows, doorOpenFrac: 0 };
  return g;
}

function buildBusStopShelter(x, z, route) {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x222936, roughness: 0.32, metalness: 0.78, envMapIntensity: 1.4 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8ec5de, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.34, side: THREE.DoubleSide, envMapIntensity: 1.5,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8c5c34, roughness: 0.55 });
  const signMat = new THREE.MeshBasicMaterial({ color: route.colorHex });

  // 4 Steel Shelter Posts + Cantilevered Roof Canopy
  for (const px of [-1.85, 1.85]) {
    for (const pz of [-0.75, 0.75]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.75, 0.11), steelMat);
      post.position.set(px, SIDEWALK_H + 1.375, pz);
      g.add(post);
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 2.0), steelMat);
  roof.position.set(0, SIDEWALK_H + 2.82, 0);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.24, 0.08, 2.04), signMat);
  stripe.position.set(0, SIDEWALK_H + 2.91, 0);
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.16), new THREE.MeshBasicMaterial({ color: 0xffefc9 }));
  lightBar.position.set(0, SIDEWALK_H + 2.72, 0);
  g.add(roof, stripe, lightBar);

  // Tempered Glass Back Panel + Backlit Route Map Ad Box!
  const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.35), glassMat);
  backGlass.position.set(0, SIDEWALK_H + 1.42, -0.74);
  const mapPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 2.05, 1.35),
    new THREE.MeshBasicMaterial({ map: makeShelterMapTex(route) })
  );
  mapPanel.position.set(1.85, SIDEWALK_H + 1.42, 0);
  g.add(backGlass, mapPanel);

  // Slatted Wooden Waiting Bench
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.10, 0.52), woodMat);
  seat.position.set(-0.35, SIDEWALK_H + 0.52, -0.35);
  const bLeg1 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.50, 0.45), steelMat);
  bLeg1.position.set(-1.35, SIDEWALK_H + 0.25, -0.35);
  const bLeg2 = bLeg1.clone();
  bLeg2.position.x = 0.65;
  g.add(seat, bLeg1, bLeg2);

  // Tall Route Number Sign Pole right beside the shelter
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 3.4, 8), steelMat);
  pole.position.set(-2.35, SIDEWALK_H + 1.7, 0.55);
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.78, 0.12), signMat);
  badge.position.set(-2.35, SIDEWALK_H + 3.25, 0.55);
  g.add(pole, badge);

  g.position.set(x, 0, z);
  return g;
}

export class BusSystem {
  constructor(scene, cityWorld) {
    this.scene = scene;
    this.buses = [];
    this.stops = [];
    this._lastElapsed = 0;

    for (const route of BUS_ROUTES) {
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
          scene.add(buildBusStopShelter(sx, sz, route));
          const stopInfo = { routeId: route.id, number: route.number, color: route.color, x: a.x, z: a.z, name: a.name };
          this.stops.push(stopInfo);
          cityWorld.mapData.busStops.push(stopInfo);
        }
      }

      const mesh = buildBusMesh(route);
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

          // Animate spinning wheels, sliding boarding doors & brake lights!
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
