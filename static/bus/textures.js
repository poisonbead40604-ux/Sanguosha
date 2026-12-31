// Procedural High-Res PBR Textures, Sobel Normal Maps, Max Anisotropy, Poly Haven HDRI Loader
// & Authentic Beijing Public Transport (北京公交 Foton AUV EV) Cockpit Displays!
import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";

let MAX_ANISO = 16;
export function setMaxAnisotropy(val) {
  MAX_ANISO = Math.max(1, Math.min(16, val || 16));
}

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

export function heightCanvasToNormalTexture(heightCanvas, strength = 2.6, repeatX = 1, repeatY = 1) {
  const w = heightCanvas.width, h = heightCanvas.height;
  const src = heightCanvas.getContext("2d").getImageData(0, 0, w, h).data;
  const outCanvas = document.createElement("canvas");
  outCanvas.width = w; outCanvas.height = h;
  const outCtx = outCanvas.getContext("2d");
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const sample = (x, y) => src[((((y % h) + h) % h) * w + (((x % w) + w) % w)) * 4] / 255.0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1), t = sample(x, y - 1), tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y),                           r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1), b = sample(x, y + 1), br = sample(x + 1, y + 1);
      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dx * strength, ny = -dy * strength, nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1.0;
      nx /= len; ny /= len; nz /= len;
      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = MAX_ANISO;
  return tex;
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

function wrapTex(canvas, rx = 1, ry = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = MAX_ANISO;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// 1. BEIJING ASPHALT PBR + PROTECTED GREEN BIKE-LANE PAVEMENT + SIDEWALK + STONE/METAL/WOOD
// =========================================================================
export function createAsphaltPBR(repeatX = 3, repeatY = 120) {
  const S = 512, rng = mulberry32(101100);
  const alb = makeCanvas(S, S), hgt = makeCanvas(S, S), rgh = makeCanvas(S, S);
  const ga = alb.getContext("2d"), gh = hgt.getContext("2d"), gr = rgh.getContext("2d");

  ga.fillStyle = "#24282f"; ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#808080"; gh.fillRect(0, 0, S, S);
  gr.fillStyle = "#cfcfcf"; gr.fillRect(0, 0, S, S);

  for (let m = 0; m < 24; m++) {
    const mx = rng() * S, my = rng() * S, mr = 45 + rng() * 105;
    const gM = ga.createRadialGradient(mx, my, 4, mx, my, mr);
    gM.addColorStop(0, rng() > 0.5 ? "rgba(12,14,18,0.22)" : "rgba(58,64,74,0.16)");
    gM.addColorStop(1, "rgba(0,0,0,0)");
    ga.fillStyle = gM; ga.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  }
  for (const bx of [0.22, 0.36, 0.64, 0.78]) {
    const grad = ga.createLinearGradient((bx - 0.08) * S, 0, (bx + 0.08) * S, 0);
    grad.addColorStop(0, "rgba(18,20,24,0)"); grad.addColorStop(0.5, "rgba(14,16,20,0.34)"); grad.addColorStop(1, "rgba(18,20,24,0)");
    ga.fillStyle = grad; ga.fillRect(0, 0, S, S);
    const rGrad = gr.createLinearGradient((bx - 0.08) * S, 0, (bx + 0.08) * S, 0);
    rGrad.addColorStop(0, "rgba(95,95,95,0)"); rGrad.addColorStop(0.5, "rgba(68,68,68,0.58)"); rGrad.addColorStop(1, "rgba(95,95,95,0)");
    gr.fillStyle = rGrad; gr.fillRect(0, 0, S, S);
  }

  const imgA = ga.getImageData(0, 0, S, S), imgH = gh.getImageData(0, 0, S, S);
  const da = imgA.data, dh = imgH.data;
  for (let i = 0; i < S * S; i++) {
    const n1 = (rng() - 0.5) * 30, n2 = rng() > 0.96 ? 24 : 0, v = n1 + n2, p = i * 4;
    da[p] = Math.max(0, Math.min(255, da[p] + v));
    da[p + 1] = Math.max(0, Math.min(255, da[p + 1] + v));
    da[p + 2] = Math.max(0, Math.min(255, da[p + 2] + v * 1.04));
    dh[p] = dh[p + 1] = dh[p + 2] = Math.max(0, Math.min(255, 128 + n1 * 2.8 + n2 * 1.6));
  }
  ga.putImageData(imgA, 0, 0); gh.putImageData(imgH, 0, 0);

  for (let c = 0; c < 12; c++) {
    let cx = rng() * S, cy = rng() * S;
    ga.strokeStyle = "rgba(8,10,13,0.82)"; ga.lineWidth = 1.4 + rng() * 1.3;
    gh.strokeStyle = "#161616"; gh.lineWidth = 2.2;
    gr.strokeStyle = "#2d2d2d"; gr.lineWidth = 2.5;
    ga.beginPath(); gh.beginPath(); gr.beginPath();
    ga.moveTo(cx, cy); gh.moveTo(cx, cy); gr.moveTo(cx, cy);
    for (let s = 0; s < 13; s++) { cx += (rng() - 0.5) * 32; cy += (rng() - 0.35) * 34; ga.lineTo(cx, cy); gh.lineTo(cx, cy); gr.lineTo(cx, cy); }
    ga.stroke(); gh.stroke(); gr.stroke();
  }

  for (let p = 0; p < 16; p++) {
    const px = rng() * S, py = rng() * S, rx = 28 + rng() * 72, ry = 42 + rng() * 98;
    const pGrad = gr.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
    pGrad.addColorStop(0, "rgba(10,10,10,0.95)"); pGrad.addColorStop(0.55, "rgba(38,38,38,0.68)"); pGrad.addColorStop(1, "rgba(180,180,180,0)");
    gr.save(); gr.translate(px, py); gr.scale(1, ry / rx); gr.translate(-px, -py);
    gr.fillStyle = pGrad; gr.beginPath(); gr.arc(px, py, rx, 0, Math.PI * 2); gr.fill(); gr.restore();
    const aGrad = ga.createRadialGradient(px, py, 4, px, py, rx);
    aGrad.addColorStop(0, "rgba(8,11,16,0.38)"); aGrad.addColorStop(1, "rgba(8,11,16,0)");
    ga.fillStyle = aGrad; ga.beginPath(); ga.arc(px, py, rx, 0, Math.PI * 2); ga.fill();
  }

  return {
    map: wrapTex(alb, repeatX, repeatY, true),
    normalMap: heightCanvasToNormalTexture(hgt, 2.9, repeatX, repeatY),
    roughnessMap: wrapTex(rgh, repeatX, repeatY, false),
  };
}

// Authentic Beijing Emerald-Green Non-Motorized Bike Lane Pavement (非机动车道绿道 + White Bike Symbols!)
export function createBeijingBikeLanePBR(repeatY = 48) {
  const W = 256, H = 512, rng = mulberry32(804322);
  const alb = makeCanvas(W, H), hgt = makeCanvas(W, H);
  const ga = alb.getContext("2d"), gh = hgt.getContext("2d");

  ga.fillStyle = "#166548"; ga.fillRect(0, 0, W, H);
  gh.fillStyle = "#808080"; gh.fillRect(0, 0, W, H);
  // Anti-slip colored ceramic-aggregate texture!
  for (let i = 0; i < 6000; i++) {
    const x = rng() * W, y = rng() * H;
    ga.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)";
    ga.fillRect(x, y, 2, 2);
    const hv = 110 + Math.floor(rng() * 38);
    gh.fillStyle = `rgb(${hv},${hv},${hv})`; gh.fillRect(x, y, 2, 2);
  }
  // Crisp White Painted Chinese Bicycle Lane Icon & Forward Arrow!
  ga.strokeStyle = "rgba(241,245,249,0.88)";
  ga.fillStyle = "rgba(241,245,249,0.88)";
  ga.lineWidth = 8;
  // Two bicycle wheels
  ga.beginPath(); ga.arc(128, 330, 26, 0, Math.PI * 2); ga.stroke();
  ga.beginPath(); ga.arc(128, 225, 26, 0, Math.PI * 2); ga.stroke();
  // Frame & handlebars
  ga.beginPath(); ga.moveTo(128, 330); ga.lineTo(128, 225); ga.moveTo(92, 232); ga.lineTo(164, 232); ga.stroke();
  // Directional arrow ahead of bike icon
  ga.beginPath(); ga.moveTo(128, 120); ga.lineTo(96, 165); ga.lineTo(116, 165); ga.lineTo(116, 188); ga.lineTo(140, 188); ga.lineTo(140, 165); ga.lineTo(160, 165); ga.closePath(); ga.fill();

  return { map: wrapTex(alb, 1, repeatY, true), normalMap: heightCanvasToNormalTexture(hgt, 2.0, 1, repeatY) };
}

export function createSidewalkPBR(repeatX = 2, repeatY = 140) {
  const S = 512, rng = mulberry32(9981);
  const alb = makeCanvas(S, S), hgt = makeCanvas(S, S), rgh = makeCanvas(S, S);
  const ga = alb.getContext("2d"), gh = hgt.getContext("2d"), gr = rgh.getContext("2d");
  ga.fillStyle = "#959aa1"; ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#c8c8c8"; gh.fillRect(0, 0, S, S);
  gr.fillStyle = "#c2c2c2"; gr.fillRect(0, 0, S, S);
  // Classic Beijing square granite/brick sidewalk tiles (步砖) + tactile yellow strip
  const cols = 4, rows = 4, tw = S / cols, th = S / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = 145 + Math.floor((rng() - 0.5) * 22);
      const warm = Math.floor((rng() - 0.5) * 12);
      ga.fillStyle = `rgb(${shade + warm},${shade + 1},${shade})`;
      ga.fillRect(c * tw + 3, r * th + 3, tw - 6, th - 6);
      gh.fillStyle = "#d8d8d8"; gh.fillRect(c * tw + 4, r * th + 4, tw - 8, th - 8);
      gh.strokeStyle = "#2c2c2c"; gh.lineWidth = 4; gh.strokeRect(c * tw + 1, r * th + 1, tw - 2, th - 2);
      ga.strokeStyle = "#4d5259"; ga.lineWidth = 3; ga.strokeRect(c * tw + 1, r * th + 1, tw - 2, th - 2);
      const rv = 165 + Math.floor((rng() - 0.5) * 44);
      gr.fillStyle = `rgb(${rv},${rv},${rv})`; gr.fillRect(c * tw + 3, r * th + 3, tw - 6, th - 6);
    }
  }
  return {
    map: wrapTex(alb, repeatX, repeatY, true),
    normalMap: heightCanvasToNormalTexture(hgt, 2.6, repeatX, repeatY),
    roughnessMap: wrapTex(rgh, repeatX, repeatY, false),
  };
}

export function createMetalScratchesNormal(repeatX = 2, repeatY = 2) {
  const S = 256, rng = mulberry32(8831), hgt = makeCanvas(S, S), gh = hgt.getContext("2d");
  gh.fillStyle = "#808080"; gh.fillRect(0, 0, S, S);
  for (let i = 0; i < 650; i++) {
    const y = rng() * S, x = rng() * S, len = 25 + rng() * 95;
    const v = rng() > 0.5 ? 165 : 92;
    gh.strokeStyle = `rgba(${v},${v},${v},0.45)`; gh.lineWidth = 0.8 + rng() * 1.1;
    gh.beginPath(); gh.moveTo(x, y); gh.lineTo(x + len, y + (rng() - 0.5) * 4); gh.stroke();
  }
  return heightCanvasToNormalTexture(hgt, 1.35, repeatX, repeatY);
}

export function createWoodGrainPBR() {
  const S = 256, rng = mulberry32(6041);
  const alb = makeCanvas(S, S), hgt = makeCanvas(S, S);
  const ga = alb.getContext("2d"), gh = hgt.getContext("2d");
  for (let y = 0; y < S; y++) {
    const wave = Math.sin(y * 0.18) * 14 + Math.sin(y * 0.05) * 18;
    const shade = Math.max(0, Math.min(255, 118 + wave + (rng() - 0.5) * 14));
    ga.fillStyle = `rgb(${Math.round(shade)},${Math.round(shade * 0.64)},${Math.round(shade * 0.36)})`;
    ga.fillRect(0, y, S, 1);
    const hv = Math.max(0, Math.min(255, 128 + wave * 1.8));
    gh.fillStyle = `rgb(${Math.round(hv)},${Math.round(hv)},${Math.round(hv)})`; gh.fillRect(0, y, S, 1);
  }
  return { map: wrapTex(alb, 1, 2, true), normalMap: heightCanvasToNormalTexture(hgt, 1.6, 1, 2) };
}

export function createBrickConcreteNormal(repeatX = 4, repeatY = 4) {
  const S = 256, hgt = makeCanvas(S, S), gh = hgt.getContext("2d");
  gh.fillStyle = "#b8b8b8"; gh.fillRect(0, 0, S, S);
  gh.fillStyle = "#484848";
  for (let y = 0; y < S; y += 16) {
    gh.fillRect(0, y, S, 2);
    const off = ((y / 16) % 2) * 16;
    for (let x = off; x < S; x += 32) gh.fillRect(x, y, 2, 16);
  }
  return heightCanvasToNormalTexture(hgt, 2.2, repeatX, repeatY);
}

export function createContactShadowTexture() {
  const S = 128, c = makeCanvas(S, S), g = c.getContext("2d");
  const grad = g.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S / 2);
  grad.addColorStop(0.0, "rgba(0,0,0,0.78)"); grad.addColorStop(0.55, "rgba(0,0,0,0.42)");
  grad.addColorStop(0.85, "rgba(0,0,0,0.10)"); grad.addColorStop(1.0, "rgba(0,0,0,0)");
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// 2. BEIJING PUBLIC TRANSPORT (北京公交) RED & WHITE LIVERY + GREEN EV PLATE
// =========================================================================
export function createBeijingBusBodyPBR() {
  const S = 512, rng = mulberry32(7719);
  const alb = makeCanvas(S, S), hgt = makeCanvas(S, S);
  const ga = alb.getContext("2d"), gh = hgt.getContext("2d");

  // Crisp Pearl-White Upper Body + Iconic Beijing Bus Crimson Red Band & Lower Skirt + Gold Pinstripe!
  const wGrad = ga.createLinearGradient(0, 0, 0, S * 0.45);
  wGrad.addColorStop(0, "#f8fafc"); wGrad.addColorStop(1, "#eaeff4");
  ga.fillStyle = wGrad; ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#c0c0c0"; gh.fillRect(0, 0, S, S);

  // Champagne-gold accent stripe + sweeping Beijing Crimson Red main belt!
  ga.fillStyle = "#d4a644"; ga.fillRect(0, Math.floor(S * 0.36), S, 12);
  const rGrad = ga.createLinearGradient(0, S * 0.38, 0, S - 36);
  rGrad.addColorStop(0, "#cf152d"); rGrad.addColorStop(1, "#a60e22");
  ga.fillStyle = rGrad; ga.fillRect(0, Math.floor(S * 0.385), S, S - Math.floor(S * 0.385));
  ga.fillStyle = "#1c222b"; ga.fillRect(0, S - 36, S, 36);

  // Authentic Beijing Public Transport Typography!
  ga.fillStyle = "rgba(255,255,255,0.95)";
  ga.font = "900 50px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
  ga.textAlign = "center"; ga.textBaseline = "middle";
  ga.fillText("北京公交", S * 0.5, S * 0.62);
  ga.fillStyle = "#fde68a";
  ga.font = "700 17px 'JetBrains Mono', monospace";
  ga.fillText("BEIJING PUBLIC TRANSPORT · EV", S * 0.5, S * 0.74);

  // Subtle panel shutlines
  ga.strokeStyle = "rgba(20,10,12,0.26)"; ga.lineWidth = 2;
  gh.strokeStyle = "#353535"; gh.lineWidth = 3;
  for (const px of [128, 256, 384]) {
    ga.beginPath(); ga.moveTo(px, 0); ga.lineTo(px, S); ga.stroke();
    gh.beginPath(); gh.moveTo(px, 0); gh.lineTo(px, S); gh.stroke();
  }
  for (let i = 0; i < 2500; i++) {
    ga.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(60,0,0,0.04)";
    ga.fillRect(rng() * S, rng() * S, 1.5, 1.5);
  }
  return { map: wrapTex(alb, 1, 1, true), normalMap: heightCanvasToNormalTexture(hgt, 1.8, 1, 1) };
}

// Authentic Beijing New Energy Vehicle Green-Gradient License Plate ("京A·08621D")!
export function createBeijingEVPlateTexture() {
  const c = makeCanvas(320, 112), g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 112);
  grad.addColorStop(0, "#f2fdf6");
  grad.addColorStop(0.32, "#bbf7d0");
  grad.addColorStop(1, "#22c55e");
  g.fillStyle = grad; g.fillRect(0, 0, 320, 112);
  g.strokeStyle = "#0f172a"; g.lineWidth = 5; g.strokeRect(4, 4, 312, 104);
  g.fillStyle = "#090d14";
  g.font = "900 46px 'Noto Sans SC', 'JetBrains Mono', monospace";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("京A·08621D", 160, 58);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
  return tex;
}

export function createBusInteriorTextures() {
  const fS = 256, rng = mulberry32(5521);
  const fAlb = makeCanvas(fS, fS), fHgt = makeCanvas(fS, fS);
  const gfa = fAlb.getContext("2d"), gfh = fHgt.getContext("2d");
  gfa.fillStyle = "#2b313a"; gfa.fillRect(0, 0, fS, fS);
  gfh.fillStyle = "#707070"; gfh.fillRect(0, 0, fS, fS);
  const chips = ["#525b68", "#7d8794", "#f87171", "#38bdf8", "#1d2128"];
  for (let i = 0; i < 1600; i++) { gfa.fillStyle = chips[Math.floor(rng() * chips.length)]; gfa.fillRect(rng() * fS, rng() * fS, 2.2, 2.2); }
  for (let y = 8; y < fS; y += 16) for (let x = 8; x < fS; x += 16) { gfh.fillStyle = "#d8d8d8"; gfh.beginPath(); gfh.arc(x, y, 4.2, 0, Math.PI * 2); gfh.fill(); }

  const sS = 256, sAlb = makeCanvas(sS, sS), sHgt = makeCanvas(sS, sS);
  const gsa = sAlb.getContext("2d"), gsh = sHgt.getContext("2d");
  gsa.fillStyle = "#163561"; gsa.fillRect(0, 0, sS, sS);
  gsh.fillStyle = "#888888"; gsh.fillRect(0, 0, sS, sS);
  for (let y = 0; y < sS; y += 4) { gsh.fillStyle = (y % 8 === 0) ? "#9c9c9c" : "#6e6e6e"; gsh.fillRect(0, y, sS, 2); }
  for (let i = 0; i < 85; i++) {
    const x = rng() * sS, y = rng() * sS;
    gsa.strokeStyle = ["#dc2626", "#38bdf8", "#f59e0b", "#cbd5e1"][Math.floor(rng() * 4)];
    gsa.lineWidth = 2.4; gsa.beginPath(); gsa.moveTo(x, y); gsa.lineTo(x + (rng() - 0.5) * 26, y + (rng() - 0.5) * 26); gsa.stroke();
  }

  const dS = 256, dHgt = makeCanvas(dS, dS), gdh = dHgt.getContext("2d");
  gdh.fillStyle = "#777"; gdh.fillRect(0, 0, dS, dS);
  for (let i = 0; i < 4200; i++) { const v = 95 + Math.floor(rng() * 110); gdh.fillStyle = `rgb(${v},${v},${v})`; gdh.beginPath(); gdh.arc(rng() * dS, rng() * dS, 1.4, 0, Math.PI * 2); gdh.fill(); }

  const tS = 256, tHgt = makeCanvas(tS, tS), gth = tHgt.getContext("2d");
  gth.fillStyle = "#303030"; gth.fillRect(0, 0, tS, tS);
  gth.fillStyle = "#d0d0d0";
  for (let y = 0; y < tS; y += 22) { gth.fillRect(18, y + 3, 54, 15); gth.fillRect(92, y + 6, 72, 14); gth.fillRect(184, y + 3, 54, 15); }

  return {
    floorMap: wrapTex(fAlb, 2, 10, true), floorNormal: heightCanvasToNormalTexture(fHgt, 1.8, 2, 10),
    seatMap: wrapTex(sAlb, 2, 2, true),   seatNormal: heightCanvasToNormalTexture(sHgt, 1.4, 2, 2),
    dashNormal: heightCanvasToNormalTexture(dHgt, 1.1, 6, 6),
    tireNormal: heightCanvasToNormalTexture(tHgt, 3.0, 2, 8),
  };
}

// Glowing Beijing Bus Amber/Red LED Dot-Matrix Destination Sign ("322  通州北苑 → 运河商务区")!
export function createDestinationBoardTexture(lineNum = "322", title = "通州运河商务区 · CANAL CBD", via = "新华大街 · 东关大桥 · XINHUA ST") {
  const c = makeCanvas(1024, 192), g = c.getContext("2d");
  g.fillStyle = "#08090c"; g.fillRect(0, 0, 1024, 192);
  g.fillStyle = "rgba(65,30,10,0.24)";
  for (let y = 10; y < 186; y += 8) for (let x = 10; x < 1016; x += 8) g.fillRect(x, y, 4, 4);

  g.fillStyle = "#ff4d24"; g.shadowColor = "#ff2a00"; g.shadowBlur = 18;
  g.font = "900 112px 'JetBrains Mono', monospace"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(lineNum, 132, 100);

  g.fillStyle = "rgba(255,150,40,0.5)"; g.fillRect(262, 22, 4, 148);
  g.textAlign = "left"; g.fillStyle = "#ffbe26"; g.shadowColor = "#ff8800";
  g.font = "800 50px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif"; g.fillText(title, 286, 70);
  g.fillStyle = "#ff9d1c"; g.font = "700 32px 'Noto Sans SC', 'JetBrains Mono', monospace"; g.fillText(via, 288, 138);

  g.shadowBlur = 0; g.fillStyle = "rgba(0,0,0,0.42)";
  for (let y = 0; y < 192; y += 6) g.fillRect(0, y, 1024, 2);
  for (let x = 0; x < 1024; x += 6) g.fillRect(x, 0, 2, 192);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
  return tex;
}

// Authentic Beijing Bus Shelter Map Poster (通州大运河 322路公交线路图)!
export function createBeijingShelterMapTexture() {
  const c = makeCanvas(512, 768), g = c.getContext("2d");
  g.fillStyle = "#eef2f7"; g.fillRect(0, 0, 512, 768);
  g.fillStyle = "#c8102e"; g.fillRect(0, 0, 512, 98);
  g.fillStyle = "#d4a644"; g.fillRect(0, 92, 512, 8);
  g.fillStyle = "#ffffff"; g.font = "900 34px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
  g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("北京公交 · 通州", 22, 48);
  g.fillStyle = "#fde68a"; g.font = "900 28px 'JetBrains Mono', monospace"; g.textAlign = "right"; g.fillText("322路", 488, 48);

  // City blocks + Blue North Grand Canal (北运河) flowing across the Tongzhou map!
  g.fillStyle = "#dce3ec";
  for (let y = 128; y < 640; y += 52) for (let x = 22; x < 480; x += 60) g.fillRect(x, y, 46, 36);
  g.strokeStyle = "#86efac"; g.lineWidth = 72;
  g.beginPath(); g.moveTo(0, 390); g.bezierCurveTo(180, 340, 340, 440, 512, 370); g.stroke();
  g.strokeStyle = "#2563eb"; g.lineWidth = 34;
  g.beginPath(); g.moveTo(0, 390); g.bezierCurveTo(180, 340, 340, 440, 512, 370); g.stroke();

  // Route 322 red line crossing Dongguan Bridge + Subway Line 6 & Batong Line!
  g.strokeStyle = "#c8102e"; g.lineWidth = 12;
  g.beginPath(); g.moveTo(256, 130); g.lineTo(256, 635); g.stroke();
  g.strokeStyle = "#d97706"; g.lineWidth = 7;
  g.beginPath(); g.moveTo(35, 235); g.lineTo(475, 235); g.stroke(); // Metro Line 6!
  for (const sy of [175, 285, 455, 575]) {
    g.fillStyle = "#ffffff"; g.strokeStyle = "#c8102e"; g.lineWidth = 4;
    g.beginPath(); g.arc(256, sy, 10, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  g.fillStyle = "#111827"; g.fillRect(0, 676, 512, 92);
  g.fillStyle = "#fde68a"; g.font = "800 20px 'Noto Sans SC', 'JetBrains Mono', monospace";
  g.textAlign = "center"; g.fillText("新华大街 · 东关大桥 · 运河商务区", 256, 724);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
  return tex;
}

// Authentic Blue/White Beijing 公交站牌 Bus Stop Sign!
export function createBeijingStopSignTexture() {
  const c = makeCanvas(256, 384), g = c.getContext("2d");
  g.fillStyle = "#f8fafc"; g.fillRect(0, 0, 256, 384);
  g.fillStyle = "#0b4ea2"; g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#c8102e"; g.fillRect(0, 128, 256, 16);
  g.fillStyle = "#ffffff"; g.font = "900 44px 'Noto Sans SC', sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("北京公交", 128, 66);
  g.fillStyle = "#c8102e"; g.font = "900 92px 'JetBrains Mono', monospace"; g.fillText("322", 128, 224);
  g.fillStyle = "#0f172a"; g.font = "800 28px 'Noto Sans SC', sans-serif"; g.fillText("新华大街 · 通州", 128, 316);
  g.fillStyle = "#475569"; g.font = "700 18px 'Plus Jakarta Sans', sans-serif"; g.fillText("TONGZHOU", 128, 354);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
  return tex;
}

// =========================================================================
// 3. LIVE FOTON AUV ELECTRIC BUS DIGITAL CLUSTER & BEIJING DISPATCH TERMINAL
// =========================================================================
export class LiveFotonEVCluster {
  constructor() {
    this.canvas = makeCanvas(1024, 384);
    this.ctx = this.canvas.getContext("2d");
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = MAX_ANISO;
    this._lastDraw = 0;
  }
  update(s, now = 0) {
    if (now && now - this._lastDraw < 45) return;
    this._lastDraw = now;
    const g = this.ctx, W = 1024, H = 384;
    g.fillStyle = "#060b14"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#1e3a5f"; g.lineWidth = 6; g.strokeRect(4, 4, W - 8, H - 8);

    const drawDial = (cx, cy, r, val, minV, maxV, step, label, unit, redFrom = null, isEvPower = false) => {
      const gr = g.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      gr.addColorStop(0, "#0f1b2e"); gr.addColorStop(0.88, "#070c16"); gr.addColorStop(1, "#1e3a5f");
      g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#38bdf8"; g.lineWidth = 3; g.stroke();
      const aStart = Math.PI * 0.78, aSpan = Math.PI * 1.44;
      for (let v = minV; v <= maxV; v += step / 2) {
        const frac = (v - minV) / (maxV - minV), a = aStart + frac * aSpan, major = Math.abs(v % step) < 0.01;
        let col = major ? "#f1f5f9" : "#64748b";
        if (isEvPower && v < 0) col = "#22c55e"; // Regen green zone!
        else if (redFrom !== null && v >= redFrom) col = "#ef4444";
        g.strokeStyle = col; g.lineWidth = major ? 3.5 : 1.8;
        const rIn = major ? r - 22 : r - 13;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn); g.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6)); g.stroke();
        if (major) {
          g.fillStyle = col; g.font = "700 19px 'JetBrains Mono', monospace";
          g.textAlign = "center"; g.textBaseline = "middle";
          g.fillText(String(v), cx + Math.cos(a) * (r - 40), cy + Math.sin(a) * (r - 40));
        }
      }
      g.fillStyle = "#94a3b8"; g.font = "700 15px 'Plus Jakarta Sans', sans-serif"; g.textAlign = "center"; g.fillText(label, cx, cy + r * 0.42);
      g.fillStyle = isEvPower ? "#4ade80" : "#38bdf8"; g.font = "800 17px 'JetBrains Mono', monospace"; g.fillText(unit, cx, cy + r * 0.58);
      const clamped = Math.max(minV, Math.min(maxV, val)), na = aStart + ((clamped - minV) / (maxV - minV)) * aSpan;
      g.save(); g.strokeStyle = isEvPower && val < 0 ? "#22c55e" : "#ff3b30"; g.shadowColor = g.strokeStyle; g.shadowBlur = 12; g.lineWidth = 5; g.lineCap = "round";
      g.beginPath(); g.moveTo(cx - Math.cos(na) * 18, cy - Math.sin(na) * 18); g.lineTo(cx + Math.cos(na) * (r - 16), cy + Math.sin(na) * (r - 16)); g.stroke(); g.restore();
      g.fillStyle = "#334155"; g.beginPath(); g.arc(cx, cy, 14, 0, Math.PI * 2); g.fill();
    };

    // Left: Speedometer (0–80 km/h city bus) | Right: Foton AUV EV Power / Regen Meter (-60 to +180 kW)!
    drawDial(200, 200, 152, s.speedKmh, 0, 80, 10, "车速 SPEED", "km/h", 65, false);
    const evKw = s.brake > 0.08 && s.speedKmh > 2 ? -Math.min(55, s.brake * 55) : (s.throttle * 165);
    drawDial(824, 200, 152, evKw, -60, 180, 40, "功率 POWER", "kW / REGEN", 140, true);

    const mx = 374, my = 28, mw = 276, mh = 328;
    g.fillStyle = "#0b1320"; g.fillRect(mx, my, mw, mh);
    g.strokeStyle = "#c8102e"; g.lineWidth = 3; g.strokeRect(mx, my, mw, mh);
    g.fillStyle = "#7f1d1d"; g.fillRect(mx + 2, my + 2, mw - 4, 38);
    g.fillStyle = "#fde68a"; g.font = "800 18px 'Noto Sans SC', 'JetBrains Mono', monospace"; g.textAlign = "left"; g.fillText("京322路", mx + 10, my + 22);
    g.fillStyle = "#ffffff"; g.textAlign = "center"; g.fillText(s.clock || "18:10", mx + mw / 2, my + 22);
    g.fillStyle = "#86efac"; g.textAlign = "right"; g.fillText("SOC 88%", mx + mw - 10, my + 22);

    g.fillStyle = s.blinkL ? "#22c55e" : "#1e293b"; g.font = "900 32px sans-serif"; g.textAlign = "left"; g.fillText("◀", mx + 16, my + 74);
    g.fillStyle = s.blinkR ? "#22c55e" : "#1e293b"; g.textAlign = "right"; g.fillText("▶", mx + mw - 16, my + 74);

    g.fillStyle = "#f8fafc"; g.font = "900 68px 'JetBrains Mono', monospace"; g.textAlign = "center"; g.fillText(String(Math.round(s.speedKmh)).padStart(2, "0"), mx + mw / 2, my + 124);
    g.fillStyle = "#4ade80"; g.font = "700 15px 'JetBrains Mono', monospace"; g.fillText("EV PURE ELECTRIC", mx + mw / 2, my + 162);

    const gears = ["R", "N", "D"];
    for (let i = 0; i < 3; i++) {
      const gx = mx + 36 + i * 74, gy = my + 182, active = (s.gear || "N").startsWith(gears[i]);
      g.fillStyle = active ? (gears[i] === "R" ? "#dc2626" : gears[i] === "D" ? "#16a34a" : "#eab308") : "#162032";
      g.beginPath(); g.roundRect(gx, gy, 56, 36, 6); g.fill();
      g.fillStyle = active ? "#ffffff" : "#64748b"; g.font = "800 22px 'JetBrains Mono', monospace"; g.textAlign = "center";
      g.fillText(active ? s.gear : gears[i], gx + 28, gy + 19);
    }

    const mpa = (s.airBar * 0.1).toFixed(2);
    g.fillStyle = "#94a3b8"; g.font = "700 14px 'JetBrains Mono', monospace"; g.textAlign = "left"; g.fillText(`气压 ${mpa} MPa`, mx + 16, my + 244);
    g.fillStyle = "#1e293b"; g.fillRect(mx + 16, my + 254, mw - 32, 12);
    g.fillStyle = "#38bdf8"; g.fillRect(mx + 16, my + 254, (mw - 32) * Math.min(1, s.airBar / 10), 12);

    const badges = [
      { txt: "P", on: s.parkBrake, col: "#ef4444" }, { txt: "前门", on: s.doorF, col: "#f59e0b" },
      { txt: "后门", on: s.doorR, col: "#f59e0b" }, { txt: "侧跪", on: s.kneeling, col: "#38bdf8" }, { txt: "远光", on: s.highBeam, col: "#3b82f6" },
    ];
    for (let i = 0; i < badges.length; i++) {
      const bx = mx + 12 + i * 51, by = my + 282;
      g.fillStyle = badges[i].on ? badges[i].col : "#131c2b";
      g.beginPath(); g.roundRect(bx, by, 46, 32, 5); g.fill();
      g.fillStyle = badges[i].on ? "#ffffff" : "#475569"; g.font = "800 13px 'Noto Sans SC', monospace"; g.textAlign = "center";
      g.fillText(badges[i].txt, bx + 23, by + 17);
    }
    this.texture.needsUpdate = true;
  }
}

export class LiveBeijingDispatchDisplay {
  constructor() {
    this.canvas = makeCanvas(512, 320);
    this.ctx = this.canvas.getContext("2d");
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this._lastDraw = 0;
  }
  update(state, stops, busPos, busHeading, now = 0) {
    if (now && now - this._lastDraw < 110) return;
    this._lastDraw = now;
    const g = this.ctx, W = 512, H = 320;
    g.fillStyle = "#08101c"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#991b1b"; g.fillRect(0, 0, W, 46);
    g.fillStyle = "#ffffff"; g.font = "900 20px 'Noto Sans SC', 'JetBrains Mono', monospace"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("北京公交调度 · 322路", 14, 24);
    g.fillStyle = "#4ade80"; g.textAlign = "right"; g.fillText("准点", W - 14, 24);

    g.fillStyle = "#fde68a"; g.font = "700 14px 'Noto Sans SC', sans-serif"; g.textAlign = "left"; g.fillText("下一站 NEXT STOP", 16, 72);
    g.fillStyle = "#f8fafc"; g.font = "800 21px 'Noto Sans SC', sans-serif"; g.fillText(state.nextStopName || "东关大桥", 16, 104);
    g.fillStyle = "#38bdf8"; g.font = "800 20px 'JetBrains Mono', monospace"; g.fillText(`${Math.round(state.nextStopDist || 0)} m`, 16, 138);
    g.fillStyle = "#94a3b8"; g.font = "700 14px 'JetBrains Mono', monospace";
    g.fillText(`前门:${state.doorF ? "开" : "关"}  后门:${state.doorR ? "开" : "关"}`, 16, 184);
    g.fillText(`一卡通 / 刷码 READY`, 16, 214);
    g.fillText(`通州 · 城市副中心`, 16, 244);
    g.fillStyle = "#f87171"; g.fillText("BEIJING TONGZHOU · BPT", 16, 290);

    // Live Tongzhou Map with Blue North Grand Canal (北运河) band right across the center!
    const mapX = 296, mapY = 62, mapW = 198, mapH = 240;
    g.fillStyle = "#0d1829"; g.fillRect(mapX, mapY, mapW, mapH);
    g.fillStyle = "#1d4ed8"; g.fillRect(mapX + 2, mapY + mapH * 0.41, mapW - 4, 34); // North Grand Canal river!
    g.strokeStyle = "#dc2626"; g.lineWidth = 2; g.strokeRect(mapX, mapY, mapW, mapH);
    g.strokeStyle = "#475569"; g.lineWidth = 10;
    g.beginPath(); g.moveTo(mapX + mapW * 0.5, mapY + 18); g.lineTo(mapX + mapW * 0.5, mapY + mapH - 18); g.stroke();
    for (const st of stops) {
      const sy = mapY + mapH * 0.5 + (st.z / 760) * (mapH * 0.42);
      const sx = mapX + mapW * 0.5 + (st.x / 40) * 26;
      g.fillStyle = "#f59e0b"; g.beginPath(); g.arc(sx, Math.max(mapY + 12, Math.min(mapY + mapH - 12, sy)), 5, 0, Math.PI * 2); g.fill();
    }
    const by = mapY + mapH * 0.5 + (busPos.z / 760) * (mapH * 0.42);
    const bx = mapX + mapW * 0.5 + (busPos.x / 40) * 26;
    g.save();
    g.translate(Math.max(mapX + 12, Math.min(mapX + mapW - 12, bx)), Math.max(mapY + 12, Math.min(mapY + mapH - 12, by)));
    g.rotate(-busHeading); g.fillStyle = "#ef4444";
    g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill();
    g.restore();
    this.texture.needsUpdate = true;
  }
}

// =========================================================================
// 4. POLY HAVEN CC0 HDRI SKY LOADER + FLOAT32 BEIJING SKY FALLBACK
// =========================================================================
export const POLY_HAVEN_HDRIS = {
  beijing_dusk:  "/static/assets/hdri/kloppenheim_02_puresky_2k.hdr",
  beijing_night: "/static/assets/hdri/dikhololo_night_2k.hdr",
  golden_hour:   "/static/assets/hdri/kloppenheim_06_puresky_2k.hdr",
  overcast_rain: "/static/assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr",
};

function buildProceduralFloatHDRI(preset) {
  const W = 512, H = 256, data = new Float32Array(W * H * 4);
  const rng = mulberry32(preset === "beijing_night" ? 11 : 22);
  const sunDir = preset === "golden_hour" ? new THREE.Vector3(0.70, 0.22, -0.68).normalize()
    : preset === "beijing_night" ? new THREE.Vector3(0.55, 0.42, -0.72).normalize()
    : preset === "overcast_rain" ? new THREE.Vector3(-0.35, 0.65, 0.67).normalize()
    : new THREE.Vector3(-0.62, 0.20, -0.76).normalize();

  for (let y = 0; y < H; y++) {
    const v = 1.0 - y / (H - 1), phi = (1.0 - v) * Math.PI, sinP = Math.sin(phi), cosP = Math.cos(phi);
    for (let x = 0; x < W; x++) {
      const u = x / W, theta = u * Math.PI * 2.0;
      const dx = sinP * Math.cos(theta), dy = cosP, dz = sinP * Math.sin(theta);
      const elev = Math.max(0, dy), horizon = Math.pow(1.0 - Math.min(1.0, Math.abs(dy)), 4.0);
      const cloudNoise = Math.sin(theta * 5.0 + phi * 7.0) * 0.5 + Math.cos(theta * 11.0 - phi * 13.0) * 0.3;
      let r = 0, g = 0, b = 0;
      if (dy >= 0) {
        if (preset === "golden_hour") { r = 0.16 + horizon * 2.7 + (1 - elev) * 0.42; g = 0.28 + horizon * 1.45 + (1 - elev) * 0.25; b = 0.66 + horizon * 0.58; }
        else if (preset === "beijing_night") {
          r = 0.02 + horizon * 0.22; g = 0.04 + horizon * 0.28; b = 0.10 + horizon * 0.48;
          if (elev > 0.15 && rng() > 0.9965) { const st = 1.8 + rng() * 2.6; r += st; g += st; b += st * 1.1; }
        } else if (preset === "overcast_rain") { const cVal = 0.66 + cloudNoise * 0.14 + horizon * 0.45; r = cVal * 0.94; g = cVal * 0.97; b = cVal * 1.05; }
        else { r = 0.06 + horizon * 1.72 + cloudNoise * 0.04; g = 0.10 + horizon * 0.88 + cloudNoise * 0.04; b = 0.24 + horizon * 0.52 + cloudNoise * 0.06; }
        const dotS = Math.max(0, dx * sunDir.x + dy * sunDir.y + dz * sunDir.z);
        if (preset === "golden_hour" || preset === "beijing_dusk") {
          const halo = Math.pow(dotS, 24) * 2.8 + Math.pow(dotS, 380) * 14.0;
          r += halo * 1.15; g += halo * 0.78; b += halo * 0.42;
        } else if (preset === "beijing_night") {
          const moon = Math.pow(dotS, 42) * 0.75 + Math.pow(dotS, 500) * 6.5;
          r += moon * 0.75; g += moon * 0.90; b += moon * 1.25;
        }
      } else {
        const bounce = preset === "beijing_night" ? 0.07 : (preset === "overcast_rain" ? 0.24 : 0.13);
        r = bounce * 1.15; g = bounce * 1.0; b = bounce * 1.1;
      }
      const idx = (y * W + x) * 4;
      data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 1.0;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export async function loadSkyHDRI(renderer, preset = "beijing_dusk") {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const url = POLY_HAVEN_HDRIS[preset];
  let equirect = null;
  if (url) {
    try {
      const probe = await fetch(url, { method: "HEAD" });
      if (probe.ok) {
        equirect = await new Promise((resolve, reject) => new RGBELoader().load(url, resolve, undefined, reject));
        equirect.mapping = THREE.EquirectangularReflectionMapping;
      }
    } catch (_) { equirect = null; }
  }
  if (!equirect) equirect = buildProceduralFloatHDRI(preset);
  const envMap = pmrem.fromEquirectangular(equirect).texture;
  pmrem.dispose();
  return { background: equirect, environment: envMap };
}
