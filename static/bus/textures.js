// Procedural High-Res PBR Textures, Sobel Normal Maps, Max Anisotropy, Poly Haven HDRI Loader,
// ALL 5 Authentic Beijing Bus Liveries (Blue/Gray EV, Dark-Blue White Floral 804, Green White Floral 808),
// Named Bridge Overhead Gantry Signs, Community Landmark Signs & Live Cockpit Displays!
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
// 1. ROAD, BIKE LANE, SIDEWALK, WOOD, METAL, BRICK PBR MAPS
// =========================================================================
export function createAsphaltPBR(repeatX = 4, repeatY = 140) {
  const S = 512, rng = mulberry32(101100);
  const alb = makeCanvas(S, S), hgt = makeCanvas(S, S), rgh = makeCanvas(S, S);
  const ga = alb.getContext("2d"), gh = hgt.getContext("2d"), gr = rgh.getContext("2d");

  ga.fillStyle = "#262a31"; ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#808080"; gh.fillRect(0, 0, S, S);
  gr.fillStyle = "#cfcfcf"; gr.fillRect(0, 0, S, S);

  // Authentic Beijing Urban Street Dirt, Sand/Dust Drifts & Curb Grime (中国城市路面尘土/落叶/油渍!)
  for (let d = 0; d < 36; d++) {
    const dx = rng() * S, dy = rng() * S, dr = 28 + rng() * 92;
    const isEdge = dx < S * 0.16 || dx > S * 0.84;
    const gD = ga.createRadialGradient(dx, dy, 3, dx, dy, dr);
    gD.addColorStop(0, isEdge ? "rgba(116,96,70,0.44)" : "rgba(96,82,62,0.24)");
    gD.addColorStop(1, "rgba(0,0,0,0)");
    ga.fillStyle = gD; ga.fillRect(dx - dr, dy - dr, dr * 2, dr * 2);
  }
  // Dusty gritty sand bands hugging road shoulders & occasional iron manhole cover (井盖)!
  for (const sx of [0, S - 46]) {
    const sg = ga.createLinearGradient(sx, 0, sx + 46, 0);
    sg.addColorStop(sx === 0 ? 0 : 1, "rgba(128,108,82,0.46)");
    sg.addColorStop(sx === 0 ? 1 : 0, "rgba(128,108,82,0)");
    ga.fillStyle = sg; ga.fillRect(sx, 0, 46, S);
  }
  // Recessed cast-iron Chinese municipal manhole cover (北京市政井盖)
  ga.fillStyle = "#3a3d42"; ga.beginPath(); ga.arc(92, 256, 17, 0, Math.PI * 2); ga.fill();
  ga.strokeStyle = "#191c20"; ga.lineWidth = 3; ga.stroke();
  gh.fillStyle = "#454545"; gh.beginPath(); gh.arc(92, 256, 17, 0, Math.PI * 2); gh.fill();
  // Scattered dry poplar leaves & roadside pebbles
  for (let l = 0; l < 110; l++) {
    ga.fillStyle = rng() > 0.5 ? "rgba(138,104,58,0.65)" : "rgba(92,78,56,0.58)";
    ga.fillRect(rng() * S, rng() * S, 2 + rng() * 3.5, 2 + rng() * 2.5);
  }

  for (let m = 0; m < 22; m++) {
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

export function createBeijingBikeLanePBR(repeatY = 40) {
  const W = 256, H = 512, rng = mulberry32(804322);
  const alb = makeCanvas(W, H), hgt = makeCanvas(W, H);
  const ga = alb.getContext("2d"), gh = hgt.getContext("2d");

  ga.fillStyle = "#166548"; ga.fillRect(0, 0, W, H);
  gh.fillStyle = "#808080"; gh.fillRect(0, 0, W, H);
  for (let i = 0; i < 5500; i++) {
    const x = rng() * W, y = rng() * H;
    ga.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)";
    ga.fillRect(x, y, 2, 2);
    const hv = 110 + Math.floor(rng() * 38);
    gh.fillStyle = `rgb(${hv},${hv},${hv})`; gh.fillRect(x, y, 2, 2);
  }
  ga.strokeStyle = "rgba(241,245,249,0.88)";
  ga.fillStyle = "rgba(241,245,249,0.88)";
  ga.lineWidth = 8;
  ga.beginPath(); ga.arc(128, 330, 26, 0, Math.PI * 2); ga.stroke();
  ga.beginPath(); ga.arc(128, 225, 26, 0, Math.PI * 2); ga.stroke();
  ga.beginPath(); ga.moveTo(128, 330); ga.lineTo(128, 225); ga.moveTo(92, 232); ga.lineTo(164, 232); ga.stroke();
  ga.beginPath(); ga.moveTo(128, 120); ga.lineTo(96, 165); ga.lineTo(116, 165); ga.lineTo(116, 188); ga.lineTo(140, 188); ga.lineTo(140, 165); ga.lineTo(160, 165); ga.closePath(); ga.fill();

  return { map: wrapTex(alb, 1, repeatY, true), normalMap: heightCanvasToNormalTexture(hgt, 2.0, 1, repeatY) };
}

export function createSidewalkPBR(repeatX = 3, repeatY = 120) {
  const S = 512, rng = mulberry32(9981);
  const alb = makeCanvas(S, S), hgt = makeCanvas(S, S), rgh = makeCanvas(S, S);
  const ga = alb.getContext("2d"), gh = hgt.getContext("2d"), gr = rgh.getContext("2d");
  ga.fillStyle = "#959aa1"; ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#c8c8c8"; gh.fillRect(0, 0, S, S);
  gr.fillStyle = "#c2c2c2"; gr.fillRect(0, 0, S, S);
  const cols = 4, rows = 4, tw = S / cols, th = S / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = 142 + Math.floor((rng() - 0.5) * 24);
      const warm = Math.floor((rng() - 0.5) * 14);
      ga.fillStyle = `rgb(${shade + warm},${shade},${shade - 4})`;
      ga.fillRect(c * tw + 3, r * th + 3, tw - 6, th - 6);
      gh.fillStyle = "#d8d8d8"; gh.fillRect(c * tw + 4, r * th + 4, tw - 8, th - 8);
      gh.strokeStyle = "#2c2c2c"; gh.lineWidth = 4; gh.strokeRect(c * tw + 1, r * th + 1, tw - 2, th - 2);
      ga.strokeStyle = "#524d46"; ga.lineWidth = 3; ga.strokeRect(c * tw + 1, r * th + 1, tw - 2, th - 2);
      const rv = 165 + Math.floor((rng() - 0.5) * 44);
      gr.fillStyle = `rgb(${rv},${rv},${rv})`; gr.fillRect(c * tw + 3, r * th + 3, tw - 6, th - 6);
    }
  }
  // Classic Chinese Yellow Blind-Guide Tactile Paving Strip (盲道) + Sidewalk Dust & Fallen Leaves!
  ga.fillStyle = "#c9a234"; ga.fillRect(S * 0.42, 0, S * 0.14, S);
  for (let y = 0; y < S; y += 16) {
    ga.fillStyle = "#9b7a1e"; ga.fillRect(S * 0.42 + 4, y, S * 0.14 - 8, 4);
    gh.fillStyle = "#f2f2f2"; gh.fillRect(S * 0.42 + 4, y, S * 0.14 - 8, 5);
  }
  for (let d = 0; d < 28; d++) {
    const dx = rng() * S, dy = rng() * S, dr = 20 + rng() * 64;
    const dg = ga.createRadialGradient(dx, dy, 2, dx, dy, dr);
    dg.addColorStop(0, "rgba(108,90,64,0.34)"); dg.addColorStop(1, "rgba(0,0,0,0)");
    ga.fillStyle = dg; ga.fillRect(dx - dr, dy - dr, dr * 2, dr * 2);
  }
  for (let l = 0; l < 90; l++) {
    ga.fillStyle = rng() > 0.5 ? "rgba(128,94,48,0.58)" : "rgba(74,64,50,0.48)";
    ga.fillRect(rng() * S, rng() * S, 2.5 + rng() * 3.5, 2 + rng() * 2.5);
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
// 2. ALL 5 AUTHENTIC BEIJING BUS LIVERIES!
//    - 322 / 342 / 552: Blue & Silver-Gray / White Electric Bus Livery
//    - 804: Deep Royal Dark-Blue with Iconic White Floral & Xiangyun Pattern (深蓝白花)
//    - 808: Pastoral Emerald Green with Iconic White Floral & Xiangyun Pattern (田园绿白花)
// =========================================================================
function drawXiangyunFloralPattern(g, W, H, accentAlpha = 0.92) {
  g.save();
  g.strokeStyle = `rgba(255,255,255,${accentAlpha})`;
  g.fillStyle = `rgba(255,255,255,${accentAlpha})`;

  // Flowing Beijing Bus White Ribbon / Cloud Waves across the coach side!
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(0, H * 0.42);
  g.bezierCurveTo(W * 0.22, H * 0.16, W * 0.42, H * 0.68, W * 0.66, H * 0.34);
  g.bezierCurveTo(W * 0.80, H * 0.14, W * 0.92, H * 0.56, W, H * 0.38);
  g.stroke();

  g.lineWidth = 3.5;
  g.strokeStyle = `rgba(226,242,255,${accentAlpha * 0.72})`;
  g.beginPath();
  g.moveTo(0, H * 0.54);
  g.bezierCurveTo(W * 0.26, H * 0.26, W * 0.46, H * 0.78, W * 0.70, H * 0.44);
  g.bezierCurveTo(W * 0.84, H * 0.24, W * 0.94, H * 0.66, W, H * 0.50);
  g.stroke();

  // Detailed Beijing Peony / Lotus White Blossoms + Swirling Xiangyun Clouds!
  const drawFlower = (cx, cy, r, petals = 6) => {
    g.save();
    g.translate(cx, cy);
    for (let i = 0; i < petals; i++) {
      g.save();
      g.rotate((i / petals) * Math.PI * 2);
      g.fillStyle = `rgba(255,255,255,${accentAlpha * 0.88})`;
      g.beginPath();
      g.ellipse(0, -r * 0.62, r * 0.34, r * 0.62, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(180,220,255,0.45)";
      g.lineWidth = 1.6;
      g.stroke();
      g.restore();
    }
    // Inner blossom stamen ring
    g.fillStyle = "rgba(255,255,255,0.98)";
    g.beginPath(); g.arc(0, 0, r * 0.22, 0, Math.PI * 2); g.fill();
    g.restore();
  };

  const drawCloudCurl = (cx, cy, r) => {
    g.save();
    g.strokeStyle = `rgba(255,255,255,${accentAlpha * 0.82})`;
    g.lineWidth = 4.5;
    g.beginPath();
    g.arc(cx, cy, r, Math.PI * 0.2, Math.PI * 1.65);
    g.stroke();
    g.beginPath();
    g.arc(cx + r * 0.85, cy + r * 0.2, r * 0.65, -Math.PI * 0.6, Math.PI * 0.95);
    g.stroke();
    g.restore();
  };

  drawFlower(W * 0.14, H * 0.36, 44, 6);
  drawFlower(W * 0.31, H * 0.56, 32, 5);
  drawFlower(W * 0.54, H * 0.42, 48, 6);
  drawFlower(W * 0.74, H * 0.30, 36, 5);
  drawFlower(W * 0.88, H * 0.54, 42, 6);
  drawCloudCurl(W * 0.22, H * 0.26, 20);
  drawCloudCurl(W * 0.42, H * 0.66, 22);
  drawCloudCurl(W * 0.64, H * 0.28, 18);
  drawCloudCurl(W * 0.82, H * 0.36, 20);
  g.restore();
}

export function createBusLiveryPBR(liveryType = "ev_blue_gray", routeId = "322") {
  const S = 512, rng = mulberry32(routeId.charCodeAt(0) * 1337 + 7719);
  const alb = makeCanvas(S, S), hgt = makeCanvas(S, S);
  const ga = alb.getContext("2d"), gh = hgt.getContext("2d");
  gh.fillStyle = "#c0c0c0"; gh.fillRect(0, 0, S, S);

  if (liveryType === "coach_darkblue_floral") {
    // ROUTE 804: Deep Royal Dark-Blue with White Floral / Xiangyun Pattern!
    const bg = ga.createLinearGradient(0, 0, 0, S);
    bg.addColorStop(0, "#173c7a"); bg.addColorStop(0.55, "#0e2959"); bg.addColorStop(1, "#091b3d");
    ga.fillStyle = bg; ga.fillRect(0, 0, S, S);
    // Pearl-white top trim & lower skirt stripe
    ga.fillStyle = "#eef4fc"; ga.fillRect(0, 0, S, 48);
    ga.fillStyle = "#38bdf8"; ga.fillRect(0, 48, S, 10);
    drawXiangyunFloralPattern(ga, S, S, 0.94);
    ga.fillStyle = "#0b1424"; ga.fillRect(0, S - 34, S, 34);
    ga.fillStyle = "rgba(255,255,255,0.96)";
    ga.font = "900 44px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
    ga.textAlign = "center"; ga.textBaseline = "middle";
    ga.fillText(`北京公交 · ${routeId}`, S * 0.5, S * 0.78);
    ga.fillStyle = "#bae6fd";
    ga.font = "700 16px 'JetBrains Mono', monospace";
    ga.fillText("BEIJING INTERURBAN EXPRESS COACH", S * 0.5, S * 0.87);
  } else if (liveryType === "coach_green_floral") {
    // ROUTE 808: Pastoral Emerald Green with White Floral / Xiangyun Pattern!
    const bg = ga.createLinearGradient(0, 0, 0, S);
    bg.addColorStop(0, "#1b7a4b"); bg.addColorStop(0.55, "#115e38"); bg.addColorStop(1, "#0a3d24");
    ga.fillStyle = bg; ga.fillRect(0, 0, S, S);
    ga.fillStyle = "#f1f8f4"; ga.fillRect(0, 0, S, 46);
    ga.fillStyle = "#86efac"; ga.fillRect(0, 46, S, 10);
    drawXiangyunFloralPattern(ga, S, S, 0.94);
    ga.fillStyle = "#0b1c13"; ga.fillRect(0, S - 34, S, 34);
    ga.fillStyle = "rgba(255,255,255,0.96)";
    ga.font = "900 44px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
    ga.textAlign = "center"; ga.textBaseline = "middle";
    ga.fillText(`北京公交 · ${routeId}`, S * 0.5, S * 0.78);
    ga.fillStyle = "#bbf7d0";
    ga.font = "700 16px 'JetBrains Mono', monospace";
    ga.fillText("BEIJING SUBURBAN GREEN COACH", S * 0.5, S * 0.87);
  } else {
    // ELECTRIC BUSES (322 6-Wheel, 342 Double-Decker, 552 Curved-Glass):
    // Clean Modern Beijing Electric Blue & Silver-Gray / Pearl-White Livery!
    const isLight = liveryType === "ev_lightblue_curved";
    const isDD    = liveryType === "ev_dd_blue_gray";
    const topGrad = ga.createLinearGradient(0, 0, 0, S * 0.48);
    topGrad.addColorStop(0, "#f1f5f9");
    topGrad.addColorStop(1, "#cbd5e1"); // Crisp Silver-Gray upper panel!
    ga.fillStyle = topGrad; ga.fillRect(0, 0, S, S);

    // Sweeping Sky/Cerulean Electric Blue lower wave + silver-white highlight ribbon!
    const bGrad = ga.createLinearGradient(0, S * 0.36, 0, S - 34);
    if (isLight) {
      bGrad.addColorStop(0, "#38bdf8"); bGrad.addColorStop(0.55, "#0284c7"); bGrad.addColorStop(1, "#0369a1");
    } else if (isDD) {
      bGrad.addColorStop(0, "#2563eb"); bGrad.addColorStop(0.55, "#1d4ed8"); bGrad.addColorStop(1, "#1e3a8a");
    } else {
      bGrad.addColorStop(0, "#0ea5e9"); bGrad.addColorStop(0.55, "#0284c7"); bGrad.addColorStop(1, "#075985");
    }
    ga.fillStyle = bGrad;
    ga.beginPath();
    ga.moveTo(0, S * 0.40);
    ga.bezierCurveTo(S * 0.32, S * 0.28, S * 0.68, S * 0.48, S, S * 0.34);
    ga.lineTo(S, S - 34);
    ga.lineTo(0, S - 34);
    ga.closePath();
    ga.fill();

    // Crisp metallic silver-white wave accent line
    ga.strokeStyle = "#f8fafc"; ga.lineWidth = 9;
    ga.beginPath();
    ga.moveTo(0, S * 0.40);
    ga.bezierCurveTo(S * 0.32, S * 0.28, S * 0.68, S * 0.48, S, S * 0.34);
    ga.stroke();

    // Subtle green EV eco leaf/bolt accent bar
    ga.fillStyle = "#34d399"; ga.fillRect(0, S - 42, S, 8);
    ga.fillStyle = "#1e293b"; ga.fillRect(0, S - 34, S, 34);

    ga.fillStyle = "rgba(255,255,255,0.96)";
    ga.font = "900 46px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
    ga.textAlign = "center"; ga.textBaseline = "middle";
    ga.fillText(`北京公交 · ${routeId}路`, S * 0.5, S * 0.64);
    ga.fillStyle = "#e0f2fe";
    ga.font = "700 16px 'JetBrains Mono', monospace";
    ga.fillText(isDD ? "BEIJING ELECTRIC DOUBLE-DECKER" : "PURE ELECTRIC · ZERO EMISSION EV", S * 0.5, S * 0.76);
  }

  // Subtle body panel shutlines + metallic flake micro-grain
  ga.strokeStyle = "rgba(10,18,30,0.22)"; ga.lineWidth = 2;
  gh.strokeStyle = "#353535"; gh.lineWidth = 3;
  for (const px of [128, 256, 384]) {
    ga.beginPath(); ga.moveTo(px, 0); ga.lineTo(px, S); ga.stroke();
    gh.beginPath(); gh.moveTo(px, 0); gh.lineTo(px, S); gh.stroke();
  }
  for (let i = 0; i < 2000; i++) {
    ga.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,15,35,0.035)";
    ga.fillRect(rng() * S, rng() * S, 1.5, 1.5);
  }
  const mapTex = wrapTex(alb, 1, 1, true);
  mapTex.flipY = false;
  const normTex = heightCanvasToNormalTexture(hgt, 1.7, 1, 1);
  normTex.flipY = false;
  return { map: mapTex, normalMap: normTex };
}

export function createBeijingPlateTexture(plateStr = "京A·03220D", isElectric = true) {
  const c = makeCanvas(320, 112), g = c.getContext("2d");
  if (isElectric) {
    // Authentic Beijing Green-Gradient EV Bus Plate
    const grad = g.createLinearGradient(0, 0, 0, 112);
    grad.addColorStop(0, "#f2fdf6"); grad.addColorStop(0.32, "#bbf7d0"); grad.addColorStop(1, "#22c55e");
    g.fillStyle = grad; g.fillRect(0, 0, 320, 112);
    g.strokeStyle = "#0f172a"; g.lineWidth = 5; g.strokeRect(4, 4, 312, 104);
    g.fillStyle = "#090d14";
  } else {
    // Authentic Beijing Yellow Large-Coach License Plate!
    g.fillStyle = "#facc15"; g.fillRect(0, 0, 320, 112);
    g.strokeStyle = "#0f172a"; g.lineWidth = 5; g.strokeRect(4, 4, 312, 104);
    g.fillStyle = "#090d14";
  }
  g.font = "900 44px 'Noto Sans SC', 'JetBrains Mono', monospace";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(plateStr, 160, 58);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
  return tex;
}

// =========================================================================
// 3. NAMED BRIDGE OVERHEAD GANTRY SIGNS & COMMUNITY LANDMARK SIGNS!
// =========================================================================
export function createBridgeGantrySignTexture(zhName, enName, roadSub) {
  const c = makeCanvas(1024, 256), g = c.getContext("2d");
  // Authentic Beijing Municipal Expressway Blue Road Sign (#0055a5) with Crisp White Border!
  g.fillStyle = "#00529b"; g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = "#f8fafc"; g.lineWidth = 10; g.strokeRect(12, 12, 1000, 232);
  g.fillStyle = "#facc15"; g.fillRect(28, 178, 968, 5);

  g.fillStyle = "#ffffff";
  g.font = "900 84px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(zhName, 512, 86);

  g.fillStyle = "#e0f2fe";
  g.font = "800 34px 'Plus Jakarta Sans', 'JetBrains Mono', sans-serif";
  g.fillText(`${enName.toUpperCase()}  ·  ${roadSub}`, 512, 148);

  g.fillStyle = "#fde047";
  g.font = "800 28px 'Noto Sans SC', 'JetBrains Mono', monospace";
  g.fillText("北运河 · NORTH GRAND CANAL · 限高 4.5m", 512, 214);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
  return tex;
}

export function createCommunitySignTexture(zhTitle, enTitle, bgHex = "#1e293b", accentHex = "#f59e0b") {
  const c = makeCanvas(768, 192), g = c.getContext("2d");
  g.fillStyle = bgHex; g.fillRect(0, 0, 768, 192);
  g.strokeStyle = accentHex; g.lineWidth = 8; g.strokeRect(8, 8, 752, 176);
  g.fillStyle = accentHex; g.fillRect(0, 0, 22, 192); g.fillRect(746, 0, 22, 192);

  g.fillStyle = "#ffffff";
  g.font = "900 66px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(zhTitle, 384, 78);

  g.fillStyle = accentHex;
  g.font = "800 30px 'Plus Jakarta Sans', 'JetBrains Mono', sans-serif";
  g.fillText(enTitle.toUpperCase(), 384, 144);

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
  const chips = ["#525b68", "#7d8794", "#38bdf8", "#cbd5e1", "#1d2128"];
  for (let i = 0; i < 1600; i++) { gfa.fillStyle = chips[Math.floor(rng() * chips.length)]; gfa.fillRect(rng() * fS, rng() * fS, 2.2, 2.2); }
  for (let y = 8; y < fS; y += 16) for (let x = 8; x < fS; x += 16) { gfh.fillStyle = "#d8d8d8"; gfh.beginPath(); gfh.arc(x, y, 4.2, 0, Math.PI * 2); gfh.fill(); }

  const sS = 256, sAlb = makeCanvas(sS, sS), sHgt = makeCanvas(sS, sS);
  const gsa = sAlb.getContext("2d"), gsh = sHgt.getContext("2d");
  gsa.fillStyle = "#163561"; gsa.fillRect(0, 0, sS, sS);
  gsh.fillStyle = "#888888"; gsh.fillRect(0, 0, sS, sS);
  for (let y = 0; y < sS; y += 4) { gsh.fillStyle = (y % 8 === 0) ? "#9c9c9c" : "#6e6e6e"; gsh.fillRect(0, y, sS, 2); }
  for (let i = 0; i < 85; i++) {
    const x = rng() * sS, y = rng() * sS;
    gsa.strokeStyle = ["#38bdf8", "#93c5fd", "#f59e0b", "#cbd5e1"][Math.floor(rng() * 4)];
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

export function createDestinationBoardTexture(lineNum = "322", title = "古城西桥 ⇄ 八里桥", via = "新华大街 · 东关大桥 · 百合湾") {
  const c = makeCanvas(1024, 192), g = c.getContext("2d");
  g.fillStyle = "#08090c"; g.fillRect(0, 0, 1024, 192);
  g.fillStyle = "rgba(65,30,10,0.24)";
  for (let y = 10; y < 186; y += 8) for (let x = 10; x < 1016; x += 8) g.fillRect(x, y, 4, 4);

  g.fillStyle = "#ff5524"; g.shadowColor = "#ff2a00"; g.shadowBlur = 18;
  g.font = "900 112px 'JetBrains Mono', monospace"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(lineNum, 132, 100);

  g.fillStyle = "rgba(255,150,40,0.5)"; g.fillRect(262, 22, 4, 148);
  g.textAlign = "left"; g.fillStyle = "#ffbe26"; g.shadowColor = "#ff8800";
  g.font = "800 46px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif"; g.fillText(title, 286, 70);
  g.fillStyle = "#ff9d1c"; g.font = "700 30px 'Noto Sans SC', 'JetBrains Mono', monospace"; g.fillText(via, 288, 138);

  g.shadowBlur = 0; g.fillStyle = "rgba(0,0,0,0.42)";
  for (let y = 0; y < 192; y += 6) g.fillRect(0, y, 1024, 2);
  for (let x = 0; x < 1024; x += 6) g.fillRect(x, 0, 2, 192);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
  return tex;
}

export function createBeijingShelterMapTexture() {
  const c = makeCanvas(512, 768), g = c.getContext("2d");
  g.fillStyle = "#eef2f7"; g.fillRect(0, 0, 512, 768);
  g.fillStyle = "#0369a1"; g.fillRect(0, 0, 512, 98);
  g.fillStyle = "#38bdf8"; g.fillRect(0, 92, 512, 8);
  g.fillStyle = "#ffffff"; g.font = "900 32px 'Noto Sans SC', 'Plus Jakarta Sans', sans-serif";
  g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("北京公交 · 通州", 22, 48);
  g.fillStyle = "#fde68a"; g.font = "900 22px 'JetBrains Mono', monospace"; g.textAlign = "right"; g.fillText("322/342/804/808/552", 490, 48);

  // North–South North Grand Canal (blue vertical river) + 3 East-West bridges!
  g.fillStyle = "#2563eb"; g.fillRect(228, 118, 56, 540);
  g.strokeStyle = "#334155"; g.lineWidth = 10;
  for (const ry of [210, 385, 560]) { g.beginPath(); g.moveTo(30, ry); g.lineTo(482, ry); g.stroke(); }
  for (const rx of [125, 387]) { g.beginPath(); g.moveTo(rx, 130); g.lineTo(rx, 645); g.stroke(); }
  g.fillStyle = "#f59e0b"; g.font = "800 18px 'Noto Sans SC', sans-serif"; g.textAlign = "center";
  g.fillText("耿庄桥", 256, 194); g.fillText("东关大桥", 256, 369); g.fillText("玉带河大桥", 256, 544);
  g.fillStyle = "#111827"; g.fillRect(0, 676, 512, 92);
  g.fillStyle = "#fde68a"; g.font = "800 20px 'Noto Sans SC', 'JetBrains Mono', monospace";
  g.fillText("通州北苑 · 百合湾 · 武夷花园 · 运河湾", 256, 724);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
  return tex;
}

export function createBeijingStopSignTexture() {
  const c = makeCanvas(256, 384), g = c.getContext("2d");
  g.fillStyle = "#f8fafc"; g.fillRect(0, 0, 256, 384);
  g.fillStyle = "#0b4ea2"; g.fillRect(0, 0, 256, 120);
  g.fillStyle = "#0ea5e9"; g.fillRect(0, 120, 256, 14);
  g.fillStyle = "#ffffff"; g.font = "900 42px 'Noto Sans SC', sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("北京公交", 128, 62);
  g.fillStyle = "#0369a1"; g.font = "900 48px 'JetBrains Mono', monospace"; g.fillText("322·342", 128, 198);
  g.fillStyle = "#15803d"; g.font = "900 42px 'JetBrains Mono', monospace"; g.fillText("804·808·552", 128, 258);
  g.fillStyle = "#0f172a"; g.font = "800 26px 'Noto Sans SC', sans-serif"; g.fillText("通州 · 城市副中心", 128, 320);
  g.fillStyle = "#475569"; g.font = "700 17px 'Plus Jakarta Sans', sans-serif"; g.fillText("TONGZHOU", 128, 356);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
  return tex;
}

// =========================================================================
// 4. LIVE DIGITAL CLUSTER & MULTI-ROAD TONGZHOU GPS DISPATCH SCREEN!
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
    const isEV = s.isElectric !== false;
    g.fillStyle = "#060b14"; g.fillRect(0, 0, W, H);
    g.strokeStyle = isEV ? "#0ea5e9" : "#22c55e"; g.lineWidth = 6; g.strokeRect(4, 4, W - 8, H - 8);

    const drawDial = (cx, cy, r, val, minV, maxV, step, label, unit, redFrom = null, isEvPower = false) => {
      const gr = g.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      gr.addColorStop(0, "#0f1b2e"); gr.addColorStop(0.88, "#070c16"); gr.addColorStop(1, "#1e3a5f");
      g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = isEV ? "#38bdf8" : "#4ade80"; g.lineWidth = 3; g.stroke();
      const aStart = Math.PI * 0.78, aSpan = Math.PI * 1.44;
      for (let v = minV; v <= maxV; v += step / 2) {
        const frac = (v - minV) / (maxV - minV), a = aStart + frac * aSpan, major = Math.abs(v % step) < 0.01;
        let col = major ? "#f1f5f9" : "#64748b";
        if (isEvPower && v < 0) col = "#22c55e";
        else if (redFrom !== null && v >= redFrom) col = "#ef4444";
        g.strokeStyle = col; g.lineWidth = major ? 3.5 : 1.8;
        const rIn = major ? r - 22 : r - 13;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn); g.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6)); g.stroke();
        if (major) {
          g.fillStyle = col; g.font = "700 18px 'JetBrains Mono', monospace";
          g.textAlign = "center"; g.textBaseline = "middle";
          g.fillText(String(v), cx + Math.cos(a) * (r - 40), cy + Math.sin(a) * (r - 40));
        }
      }
      g.fillStyle = "#94a3b8"; g.font = "700 15px 'Plus Jakarta Sans', sans-serif"; g.textAlign = "center"; g.fillText(label, cx, cy + r * 0.42);
      g.fillStyle = isEvPower ? "#4ade80" : "#38bdf8"; g.font = "800 16px 'JetBrains Mono', monospace"; g.fillText(unit, cx, cy + r * 0.58);
      const clamped = Math.max(minV, Math.min(maxV, val)), na = aStart + ((clamped - minV) / (maxV - minV)) * aSpan;
      g.save(); g.strokeStyle = isEvPower && val < 0 ? "#22c55e" : "#ff3b30"; g.shadowColor = g.strokeStyle; g.shadowBlur = 12; g.lineWidth = 5; g.lineCap = "round";
      g.beginPath(); g.moveTo(cx - Math.cos(na) * 18, cy - Math.sin(na) * 18); g.lineTo(cx + Math.cos(na) * (r - 16), cy + Math.sin(na) * (r - 16)); g.stroke(); g.restore();
      g.fillStyle = "#334155"; g.beginPath(); g.arc(cx, cy, 14, 0, Math.PI * 2); g.fill();
    };

    drawDial(200, 200, 152, s.speedKmh, 0, 100, 20, "SPEED", "km/h", 80, false);
    if (isEV) {
      const evKw = s.brake > 0.08 && s.speedKmh > 2 ? -Math.min(55, s.brake * 55) : (s.throttle * 165);
      drawDial(824, 200, 152, evKw, -60, 180, 40, "EV POWER", "kW / REGEN", 140, true);
    } else {
      drawDial(824, 200, 152, (s.rpm || 650) / 100, 0, 30, 5, "ENGINE", "x100 RPM", 24, false);
    }

    const mx = 374, my = 28, mw = 276, mh = 328;
    g.fillStyle = "#0b1320"; g.fillRect(mx, my, mw, mh);
    g.strokeStyle = isEV ? "#0ea5e9" : "#22c55e"; g.lineWidth = 3; g.strokeRect(mx, my, mw, mh);
    g.fillStyle = isEV ? "#075985" : "#14532d"; g.fillRect(mx + 2, my + 2, mw - 4, 38);
    g.fillStyle = "#fde68a"; g.font = "800 18px 'Noto Sans SC', 'JetBrains Mono', monospace"; g.textAlign = "left"; g.fillText(`京${s.routeId || "322"}路`, mx + 10, my + 22);
    g.fillStyle = "#ffffff"; g.textAlign = "center"; g.fillText(s.clock || "18:10", mx + mw / 2, my + 22);
    g.fillStyle = "#86efac"; g.textAlign = "right"; g.fillText(isEV ? "SOC 89%" : "FUEL 82%", mx + mw - 10, my + 22);

    g.fillStyle = s.blinkL ? "#22c55e" : "#1e293b"; g.font = "900 32px sans-serif"; g.textAlign = "left"; g.fillText("◀", mx + 16, my + 74);
    g.fillStyle = s.blinkR ? "#22c55e" : "#1e293b"; g.textAlign = "right"; g.fillText("▶", mx + mw - 16, my + 74);

    g.fillStyle = "#f8fafc"; g.font = "900 68px 'JetBrains Mono', monospace"; g.textAlign = "center"; g.fillText(String(Math.round(s.speedKmh)).padStart(2, "0"), mx + mw / 2, my + 124);
    g.fillStyle = isEV ? "#38bdf8" : "#4ade80"; g.font = "700 14px 'JetBrains Mono', monospace"; g.fillText(isEV ? "EV PURE ELECTRIC" : "INTERURBAN COACH", mx + mw / 2, my + 162);

    const gears = ["R", "N", "D"];
    for (let i = 0; i < 3; i++) {
      const gx = mx + 36 + i * 74, gy = my + 182, active = (s.gear || "N").startsWith(gears[i]);
      g.fillStyle = active ? (gears[i] === "R" ? "#dc2626" : gears[i] === "D" ? "#16a34a" : "#eab308") : "#162032";
      g.beginPath(); g.roundRect(gx, gy, 56, 36, 6); g.fill();
      g.fillStyle = active ? "#ffffff" : "#64748b"; g.font = "800 22px 'JetBrains Mono', monospace"; g.textAlign = "center";
      g.fillText(active ? s.gear : gears[i], gx + 28, gy + 19);
    }

    const mpa = (s.airBar * 0.1).toFixed(2);
    g.fillStyle = "#94a3b8"; g.font = "700 14px 'JetBrains Mono', monospace"; g.textAlign = "left"; g.fillText(`AIR ${mpa} MPa`, mx + 16, my + 244);
    g.fillStyle = "#1e293b"; g.fillRect(mx + 16, my + 254, mw - 32, 12);
    g.fillStyle = "#38bdf8"; g.fillRect(mx + 16, my + 254, (mw - 32) * Math.min(1, s.airBar / 10), 12);

    const badges = [
      { txt: "P", on: s.parkBrake, col: "#ef4444" }, { txt: "D1", on: s.doorF, col: "#f59e0b" },
      { txt: "D2", on: s.doorR, col: "#f59e0b" }, { txt: "KNL", on: s.kneeling, col: "#38bdf8" }, { txt: "HI", on: s.highBeam, col: "#3b82f6" },
    ];
    for (let i = 0; i < badges.length; i++) {
      const bx = mx + 12 + i * 51, by = my + 282;
      g.fillStyle = badges[i].on ? badges[i].col : "#131c2b";
      g.beginPath(); g.roundRect(bx, by, 46, 32, 5); g.fill();
      g.fillStyle = badges[i].on ? "#ffffff" : "#475569"; g.font = "800 13px 'JetBrains Mono', monospace"; g.textAlign = "center";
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
    g.fillStyle = "#0369a1"; g.fillRect(0, 0, W, 46);
    g.fillStyle = "#ffffff"; g.font = "900 20px 'Noto Sans SC', 'JetBrains Mono', monospace"; g.textAlign = "left"; g.textBaseline = "middle";
    g.fillText(`北京公交 · ${state.routeId || "322"}路`, 14, 24);
    g.fillStyle = "#4ade80"; g.textAlign = "right"; g.fillText("GPS ON", W - 14, 24);

    g.fillStyle = "#fde68a"; g.font = "700 14px 'Noto Sans SC', sans-serif"; g.textAlign = "left"; g.fillText("NEXT STOP / 下一站", 16, 72);
    g.fillStyle = "#f8fafc"; g.font = "800 19px 'Noto Sans SC', sans-serif"; g.fillText(state.nextStopName || "东关大桥", 16, 102);
    g.fillStyle = "#38bdf8"; g.font = "800 20px 'JetBrains Mono', monospace"; g.fillText(`${Math.round(state.nextStopDist || 0)} m`, 16, 136);
    g.fillStyle = "#94a3b8"; g.font = "700 14px 'JetBrains Mono', monospace";
    g.fillText(`D1:${state.doorF ? "OPEN" : "SHUT"}  D2:${state.doorR ? "OPEN" : "SHUT"}`, 16, 180);
    g.fillText(state.activeBridgeName ? `BRIDGE: ${state.activeBridgeName}` : `TONGZHOU · 北运河`, 16, 212);
    g.fillStyle = "#38bdf8"; g.fillText(`PRESS [M] FOR FULL MAP`, 16, 286);

    // Mini 5x4 Multi-Road Tongzhou Grid + North–South Grand Canal!
    const mapX = 286, mapY = 58, mapW = 210, mapH = 246;
    const toMX = (wx) => mapX + mapW * 0.5 + (wx / 2250) * (mapW * 0.45);
    const toMY = (wz) => mapY + mapH * 0.5 + (wz / 1950) * (mapH * 0.45);

    g.fillStyle = "#0c1728"; g.fillRect(mapX, mapY, mapW, mapH);
    g.fillStyle = "#1d4ed8"; g.fillRect(toMX(-68), mapY + 2, Math.max(8, toMX(68) - toMX(-68)), mapH - 4);
    g.strokeStyle = "#38bdf8"; g.lineWidth = 2; g.strokeRect(mapX, mapY, mapW, mapH);

    g.strokeStyle = "#64748b"; g.lineWidth = 3.5;
    for (const rz of [-1440, -720, 0, 720, 1440]) {
      g.beginPath(); g.moveTo(toMX(-2050), toMY(rz)); g.lineTo(toMX(2050), toMY(rz)); g.stroke();
    }
    for (const rx of [-1440, -640, 640, 1440]) {
      g.beginPath(); g.moveTo(toMX(rx), toMY(-1750)); g.lineTo(toMX(rx), toMY(1750)); g.stroke();
    }

    // Active route stops
    for (const st of (stops || [])) {
      g.fillStyle = "#f59e0b";
      g.beginPath(); g.arc(toMX(st.x), toMY(st.z), 4.5, 0, Math.PI * 2); g.fill();
    }

    // Bus arrow
    g.save();
    g.translate(Math.max(mapX + 10, Math.min(mapX + mapW - 10, toMX(busPos.x))), Math.max(mapY + 10, Math.min(mapY + mapH - 10, toMY(busPos.z))));
    g.rotate(-busHeading); g.fillStyle = "#38bdf8";
    g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill();
    g.restore();
    this.texture.needsUpdate = true;
  }
}

// =========================================================================
// 5. POLY HAVEN CC0 HDRI SKY LOADER + FLOAT32 SKY FALLBACK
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
