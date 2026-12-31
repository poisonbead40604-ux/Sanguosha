// Procedural High-Res PBR Textures, Sobel Normal Maps & Live ETS Cockpit Displays
// Authentic Edmonton Transit Service (ETS) — Jasper Ave / Route 4 West Edmonton Mall
import * as THREE from "three";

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
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext("2d").getImageData(0, 0, w, h).data;
  const outCanvas = document.createElement("canvas");
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext("2d");
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x, y) => {
    const xx = ((x % w) + w) % w;
    const yy = ((y % h) + h) % h;
    return src[(yy * w + xx) * 4] / 255.0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1.0;
      nx /= len; ny /= len; nz /= len;

      const idx = (y * w + x) * 4;
      dst[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function wrapTex(canvas, rx = 1, ry = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// 1. EDMONTON ASPHALT (Coarse Alberta Aggregate + Freeze-Thaw Tar Cracks + Wet Puddles!)
// =========================================================================
export function createAsphaltPBR(repeatX = 4, repeatY = 90) {
  const S = 512;
  const rng = mulberry32(42107);
  const alb = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const rgh = makeCanvas(S, S);
  const ga = alb.getContext("2d");
  const gh = hgt.getContext("2d");
  const gr = rgh.getContext("2d");

  ga.fillStyle = "#272b32";
  ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#808080";
  gh.fillRect(0, 0, S, S);
  gr.fillStyle = "#c8c8c8";
  gr.fillRect(0, 0, S, S);

  // Subtle tire-wear wheel ruts
  for (const bx of [0.22, 0.36, 0.64, 0.78]) {
    const grad = ga.createLinearGradient((bx - 0.08) * S, 0, (bx + 0.08) * S, 0);
    grad.addColorStop(0, "rgba(18,20,24,0)");
    grad.addColorStop(0.5, "rgba(15,17,22,0.34)");
    grad.addColorStop(1, "rgba(18,20,24,0)");
    ga.fillStyle = grad;
    ga.fillRect(0, 0, S, S);

    const rGrad = gr.createLinearGradient((bx - 0.08) * S, 0, (bx + 0.08) * S, 0);
    rGrad.addColorStop(0, "rgba(95,95,95,0)");
    rGrad.addColorStop(0.5, "rgba(72,72,72,0.55)");
    rGrad.addColorStop(1, "rgba(95,95,95,0)");
    gr.fillStyle = rGrad;
    gr.fillRect(0, 0, S, S);
  }

  // Crushed Alberta granite aggregate grit
  const imgA = ga.getImageData(0, 0, S, S);
  const imgH = gh.getImageData(0, 0, S, S);
  const da = imgA.data;
  const dh = imgH.data;
  for (let i = 0; i < S * S; i++) {
    const n1 = (rng() - 0.5) * 30;
    const n2 = rng() > 0.96 ? 26 : 0;
    const v = n1 + n2;
    const p = i * 4;
    da[p]     = Math.max(0, Math.min(255, da[p]     + v));
    da[p + 1] = Math.max(0, Math.min(255, da[p + 1] + v));
    da[p + 2] = Math.max(0, Math.min(255, da[p + 2] + v * 1.04));
    const hv = Math.max(0, Math.min(255, 128 + n1 * 2.6 + n2 * 1.5));
    dh[p] = dh[p + 1] = dh[p + 2] = hv;
  }
  ga.putImageData(imgA, 0, 0);
  gh.putImageData(imgH, 0, 0);

  // Authentic Edmonton freeze-thaw bitumen tar-sealed cracks!
  for (let c = 0; c < 14; c++) {
    let cx = rng() * S;
    let cy = rng() * S;
    ga.strokeStyle = "rgba(10,12,15,0.85)";
    ga.lineWidth = 1.5 + rng() * 1.6;
    gh.strokeStyle = "#161616";
    gh.lineWidth = 2.4;
    gr.strokeStyle = "#343434";
    gr.lineWidth = 2.6;

    ga.beginPath(); gh.beginPath(); gr.beginPath();
    ga.moveTo(cx, cy); gh.moveTo(cx, cy); gr.moveTo(cx, cy);
    const segs = 12 + Math.floor(rng() * 14);
    for (let s = 0; s < segs; s++) {
      cx += (rng() - 0.5) * 34;
      cy += (rng() - 0.35) * 36;
      ga.lineTo(cx, cy); gh.lineTo(cx, cy); gr.lineTo(cx, cy);
    }
    ga.stroke(); gh.stroke(); gr.stroke();
  }

  // Organic damp meltwater / rain puddle patches
  for (let p = 0; p < 14; p++) {
    const px = rng() * S;
    const py = rng() * S;
    const rx = 26 + rng() * 68;
    const ry = 40 + rng() * 95;
    const pGrad = gr.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
    pGrad.addColorStop(0, "rgba(14,14,14,0.92)");
    pGrad.addColorStop(0.55, "rgba(38,38,38,0.68)");
    pGrad.addColorStop(1, "rgba(180,180,180,0)");
    gr.save();
    gr.translate(px, py);
    gr.scale(1, ry / rx);
    gr.translate(-px, -py);
    gr.fillStyle = pGrad;
    gr.beginPath();
    gr.arc(px, py, rx, 0, Math.PI * 2);
    gr.fill();
    gr.restore();

    const aGrad = ga.createRadialGradient(px, py, 4, px, py, rx);
    aGrad.addColorStop(0, "rgba(10,13,18,0.38)");
    aGrad.addColorStop(1, "rgba(10,13,18,0)");
    ga.fillStyle = aGrad;
    ga.beginPath();
    ga.arc(px, py, rx, 0, Math.PI * 2);
    ga.fill();
  }

  return {
    map: wrapTex(alb, repeatX, repeatY, true),
    normalMap: heightCanvasToNormalTexture(hgt, 2.8, repeatX, repeatY),
    roughnessMap: wrapTex(rgh, repeatX, repeatY, false),
  };
}

// =========================================================================
// 2. JASPER AVE BRUSHED CONCRETE & INTERLOCKING BRICK BORDER SIDEWALK
// =========================================================================
export function createSidewalkPBR(repeatX = 3, repeatY = 85) {
  const S = 512;
  const rng = mulberry32(9981);
  const alb = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const rgh = makeCanvas(S, S);
  const ga = alb.getContext("2d");
  const gh = hgt.getContext("2d");
  const gr = rgh.getContext("2d");

  ga.fillStyle = "#959aa1";
  ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#c8c8c8";
  gh.fillRect(0, 0, S, S);
  gr.fillStyle = "#b8b8b8";
  gr.fillRect(0, 0, S, S);

  // Canadian poured concrete sidewalk slabs with crisp broom-finish expansion joints!
  const cols = 3;
  const rows = 4;
  const tw = S / cols;
  const th = S / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = 142 + Math.floor((rng() - 0.5) * 20);
      const warm = Math.floor((rng() - 0.5) * 6);
      ga.fillStyle = `rgb(${shade + warm},${shade + 2},${shade + 4})`;
      ga.fillRect(c * tw + 3, r * th + 3, tw - 6, th - 6);

      gh.fillStyle = "#d8d8d8";
      gh.fillRect(c * tw + 4, r * th + 4, tw - 8, th - 8);
      gh.strokeStyle = "#323232";
      gh.lineWidth = 5;
      gh.strokeRect(c * tw + 1, r * th + 1, tw - 2, th - 2);

      ga.strokeStyle = "#4d5259";
      ga.lineWidth = 4;
      ga.strokeRect(c * tw + 1, r * th + 1, tw - 2, th - 2);

      const rv = 158 + Math.floor((rng() - 0.5) * 40);
      gr.fillStyle = `rgb(${rv},${rv},${rv})`;
      gr.fillRect(c * tw + 3, r * th + 3, tw - 6, th - 6);
    }
  }

  for (let i = 0; i < 4500; i++) {
    ga.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.09)";
    ga.fillRect(rng() * S, rng() * S, 2, 2);
  }

  return {
    map: wrapTex(alb, repeatX, repeatY, true),
    normalMap: heightCanvasToNormalTexture(hgt, 2.5, repeatX, repeatY),
    roughnessMap: wrapTex(rgh, repeatX, repeatY, false),
  };
}

// =========================================================================
// 3. JASPER AVE DECORATIVE PAVER MEDIAN (Red/Grey Canadian Streetscape Pavers)
// =========================================================================
export function createMedianPaverPBR(repeatX = 2, repeatY = 70) {
  const S = 256;
  const rng = mulberry32(31415);
  const alb = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const ga = alb.getContext("2d");
  const gh = hgt.getContext("2d");

  ga.fillStyle = "#3d3f44";
  ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#222222";
  gh.fillRect(0, 0, S, S);

  const rows = 8;
  const cols = 6;
  const rh = S / rows;
  const cw = S / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off;
      const y = r * rh;
      const isTerracotta = (r + c) % 5 === 0;
      const s = 96 + Math.floor((rng() - 0.5) * 28);
      ga.fillStyle = isTerracotta
        ? `rgb(${s + 38},${s - 8},${s - 14})`
        : `rgb(${s},${s + 2},${s + 6})`;
      ga.beginPath();
      ga.roundRect(x + 2, y + 2, cw - 4, rh - 4, 3);
      ga.fill();

      gh.fillStyle = `rgb(${180 + Math.floor(rng() * 55)},${180 + Math.floor(rng() * 55)},${180 + Math.floor(rng() * 55)})`;
      gh.beginPath();
      gh.roundRect(x + 3, y + 3, cw - 6, rh - 6, 3);
      gh.fill();
    }
  }

  return {
    map: wrapTex(alb, repeatX, repeatY, true),
    normalMap: heightCanvasToNormalTexture(hgt, 3.0, repeatX, repeatY),
  };
}

// =========================================================================
// 4. AUTHENTIC ETS (EDMONTON TRANSIT SERVICE) PEARL WHITE + ROYAL BLUE + SKY BLUE LIVERY!
// =========================================================================
export function createETSBusBodyPBR() {
  const S = 512;
  const rng = mulberry32(7719);
  const alb = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const ga = alb.getContext("2d");
  const gh = hgt.getContext("2d");

  // Crisp Pearl-White Upper Body Panel (modern ETS New Flyer Xcelsior / Proterra style!)
  const wGrad = ga.createLinearGradient(0, 0, 0, S * 0.52);
  wGrad.addColorStop(0, "#f5f8fc");
  wGrad.addColorStop(1, "#e6edf5");
  ga.fillStyle = wGrad;
  ga.fillRect(0, 0, S, S);

  gh.fillStyle = "#c0c0c0";
  gh.fillRect(0, 0, S, S);

  // Iconic ETS Sky-Blue & Alberta Gold Accent Stripes + Deep Edmonton Transit Royal Blue Lower Skirt!
  ga.fillStyle = "#00a3e0"; // ETS Bright Sky-Blue Wave Band
  ga.fillRect(0, Math.floor(S * 0.38), S, 32);

  ga.fillStyle = "#f59e0b"; // Crisp Warm Gold Pinstripe
  ga.fillRect(0, Math.floor(S * 0.445), S, 10);

  const bGrad = ga.createLinearGradient(0, S * 0.46, 0, S - 36);
  bGrad.addColorStop(0, "#005596"); // Iconic ETS Royal Blue!
  bGrad.addColorStop(1, "#003768");
  ga.fillStyle = bGrad;
  ga.fillRect(0, Math.floor(S * 0.465), S, S - Math.floor(S * 0.465));

  // Matte charcoal rub-rail bumper skirt at bottom
  ga.fillStyle = "#1c222b";
  ga.fillRect(0, S - 38, S, 38);

  // Crisp "ETS" Modern Transit Branding Typography along the side body panel!
  ga.fillStyle = "rgba(255,255,255,0.92)";
  ga.font = "900 54px 'Plus Jakarta Sans', sans-serif";
  ga.textAlign = "center";
  ga.textBaseline = "middle";
  ga.fillText("ETS", S * 0.5, S * 0.66);
  ga.fillStyle = "#7dd3fc";
  ga.font = "700 18px 'JetBrains Mono', monospace";
  ga.fillText("EDMONTON TRANSIT SERVICE", S * 0.5, S * 0.77);

  // Modular aluminum body panel shutlines & service flap latches
  ga.strokeStyle = "rgba(15,23,42,0.28)";
  ga.lineWidth = 2;
  gh.strokeStyle = "#353535";
  gh.lineWidth = 3;
  for (const px of [128, 256, 384]) {
    ga.beginPath(); ga.moveTo(px, 0); ga.lineTo(px, S); ga.stroke();
    gh.beginPath(); gh.moveTo(px, 0); gh.lineTo(px, S); gh.stroke();
  }
  for (const px of [64, 192, 320, 448]) {
    ga.fillStyle = "rgba(10,16,28,0.45)";
    ga.fillRect(px - 10, S - 82, 20, 8);
    gh.fillStyle = "#404040";
    gh.fillRect(px - 10, S - 82, 20, 8);
  }

  // Micro metallic paint flake
  for (let i = 0; i < 2800; i++) {
    ga.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,25,60,0.04)";
    ga.fillRect(rng() * S, rng() * S, 1.5, 1.5);
  }

  return {
    map: wrapTex(alb, 1, 1, true),
    normalMap: heightCanvasToNormalTexture(hgt, 1.8, 1, 1),
  };
}

// =========================================================================
// 5. ALBERTA LICENSE PLATE ("ALBERTA · ETS 4820 · Wild Rose Country")
// =========================================================================
export function createAlbertaPlateTexture() {
  const c = makeCanvas(256, 128);
  const g = c.getContext("2d");
  g.fillStyle = "#f8fafc";
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = "#1e3a8a";
  g.lineWidth = 6;
  g.strokeRect(4, 4, 248, 120);
  // Blue "Alberta" header band
  g.fillStyle = "#005596";
  g.font = "800 22px 'Plus Jakarta Sans', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("Alberta", 128, 26);
  // Iconic Alberta Red Plate Numbers
  g.fillStyle = "#dc2626";
  g.font = "900 46px 'JetBrains Mono', monospace";
  g.fillText("ETS-4820", 128, 72);
  g.fillStyle = "#005596";
  g.font = "700 13px 'Plus Jakarta Sans', sans-serif";
  g.fillText("Wild Rose Country", 128, 108);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// 6. INTERIOR RUBBER FLOOR & ETS BLUE TRANSIT SEAT FABRIC
// =========================================================================
export function createBusInteriorTextures() {
  const fS = 256;
  const rng = mulberry32(5521);
  const fAlb = makeCanvas(fS, fS);
  const fHgt = makeCanvas(fS, fS);
  const gfa = fAlb.getContext("2d");
  const gfh = fHgt.getContext("2d");
  gfa.fillStyle = "#2b313a";
  gfa.fillRect(0, 0, fS, fS);
  gfh.fillStyle = "#707070";
  gfh.fillRect(0, 0, fS, fS);

  const chipColors = ["#525b68", "#7d8794", "#38bdf8", "#0284c7", "#1d2128"];
  for (let i = 0; i < 1600; i++) {
    gfa.fillStyle = chipColors[Math.floor(rng() * chipColors.length)];
    gfa.fillRect(rng() * fS, rng() * fS, 2.2, 2.2);
  }
  for (let y = 8; y < fS; y += 16) {
    for (let x = 8; x < fS; x += 16) {
      gfh.fillStyle = "#d8d8d8";
      gfh.beginPath();
      gfh.arc(x, y, 4.2, 0, Math.PI * 2);
      gfh.fill();
    }
  }

  // Authentic ETS Deep Navy + Sky Blue Geometric Transit Seat Moquette
  const sS = 256;
  const sAlb = makeCanvas(sS, sS);
  const sHgt = makeCanvas(sS, sS);
  const gsa = sAlb.getContext("2d");
  const gsh = sHgt.getContext("2d");
  gsa.fillStyle = "#102847";
  gsa.fillRect(0, 0, sS, sS);
  gsh.fillStyle = "#888888";
  gsh.fillRect(0, 0, sS, sS);

  for (let y = 0; y < sS; y += 4) {
    gsh.fillStyle = (y % 8 === 0) ? "#9c9c9c" : "#6e6e6e";
    gsh.fillRect(0, y, sS, 2);
  }
  const moqPal = ["#00a3e0", "#38bdf8", "#f59e0b", "#60a5fa", "#cbd5e1"];
  for (let i = 0; i < 95; i++) {
    const x = rng() * sS;
    const y = rng() * sS;
    gsa.strokeStyle = moqPal[Math.floor(rng() * moqPal.length)];
    gsa.lineWidth = 2.6;
    gsa.beginPath();
    gsa.moveTo(x, y);
    gsa.lineTo(x + (rng() - 0.5) * 28, y + (rng() - 0.5) * 28);
    gsa.stroke();
  }

  const dS = 256;
  const dHgt = makeCanvas(dS, dS);
  const gdh = dHgt.getContext("2d");
  gdh.fillStyle = "#777";
  gdh.fillRect(0, 0, dS, dS);
  for (let i = 0; i < 4200; i++) {
    const v = 95 + Math.floor(rng() * 110);
    gdh.fillStyle = `rgb(${v},${v},${v})`;
    gdh.beginPath();
    gdh.arc(rng() * dS, rng() * dS, 1.4, 0, Math.PI * 2);
    gdh.fill();
  }

  const tS = 256;
  const tHgt = makeCanvas(tS, tS);
  const gth = tHgt.getContext("2d");
  gth.fillStyle = "#303030";
  gth.fillRect(0, 0, tS, tS);
  gth.fillStyle = "#d0d0d0";
  for (let y = 0; y < tS; y += 22) {
    gth.fillRect(18, y + 3, 54, 15);
    gth.fillRect(92, y + 6, 72, 14);
    gth.fillRect(184, y + 3, 54, 15);
  }

  return {
    floorMap: wrapTex(fAlb, 2, 10, true),
    floorNormal: heightCanvasToNormalTexture(fHgt, 1.8, 2, 10),
    seatMap: wrapTex(sAlb, 2, 2, true),
    seatNormal: heightCanvasToNormalTexture(sHgt, 1.4, 2, 2),
    dashNormal: heightCanvasToNormalTexture(dHgt, 1.1, 6, 6),
    tireNormal: heightCanvasToNormalTexture(tHgt, 3.0, 2, 8),
  };
}

// =========================================================================
// 7. DOWNTOWN EDMONTON FACADES (Stantec/ICE District Glass Towers + Jasper Ave Red Brick!)
// =========================================================================
export function createEdmontonFacadeTexture(variant = 0) {
  const W = 512;
  const H = 512;
  const rng = mulberry32(202601 + variant * 733);
  const c = makeCanvas(W, H);
  const h = makeCanvas(W, H);
  const g = c.getContext("2d");
  const gh = h.getContext("2d");

  const isModernGlass = variant === 0 || variant === 2;
  if (isModernGlass) {
    // Modern Edmonton Downtown Glass Curtain-Wall Tower (Stantec / ATB / EPCOR style!)
    g.fillStyle = variant === 0 ? "#192b40" : "#1f3242";
    g.fillRect(0, 0, W, H);
    gh.fillStyle = "#989898";
    gh.fillRect(0, 0, W, H);

    // Podium limestone retail base
    g.fillStyle = "#313944";
    g.fillRect(0, H - 125, W, 125);

    const rows = 5;
    const cols = 6;
    const cw = W / cols;
    const rh = (H - 135) / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        const y = r * rh;
        const lit = rng() < 0.42;
        const grad = g.createLinearGradient(x, y, x, y + rh);
        if (lit) {
          grad.addColorStop(0, "#476078");
          grad.addColorStop(0.6, "#c4a878");
          grad.addColorStop(1, "#f2cf88");
        } else {
          grad.addColorStop(0, "#15263a");
          grad.addColorStop(0.5, "#243d58");
          grad.addColorStop(1, "#122030");
        }
        g.fillStyle = grad;
        g.fillRect(x + 4, y + 6, cw - 8, rh - 14);
        gh.fillStyle = "#262626";
        gh.fillRect(x + 4, y + 6, cw - 8, rh - 14);
        // Brushed aluminum curtain-wall spandrel
        g.fillStyle = "#526378";
        g.fillRect(x, y + rh - 8, cw, 8);
        gh.fillStyle = "#e0e0e0";
        gh.fillRect(x, y + rh - 8, cw, 8);
      }
    }
  } else {
    // Classic Jasper Ave / Old Strathcona Heritage Red Brick & Alberta Sandstone!
    const brick = variant === 1 ? "#8b4536" : "#b89f82";
    const trim  = variant === 1 ? "#d4c8b6" : "#e3dacb";
    g.fillStyle = brick;
    g.fillRect(0, 0, W, H);
    gh.fillStyle = "#b0b0b0";
    gh.fillRect(0, 0, W, H);

    // Subtle brick courses
    for (let y = 0; y < H - 130; y += 10) {
      g.fillStyle = "rgba(0,0,0,0.09)";
      g.fillRect(0, y, W, 1.5);
    }
    g.fillStyle = "#2c323b";
    g.fillRect(0, H - 130, W, 130);

    for (const fy of [40, 154, 268]) {
      g.fillStyle = trim;
      g.fillRect(0, fy - 10, W, 9);
      gh.fillStyle = "#f0f0f0";
      gh.fillRect(0, fy - 10, W, 9);
      for (let i = 0; i < 4; i++) {
        const wx = 26 + i * 124;
        const ww = 76, wh = 84;
        g.fillStyle = trim;
        g.fillRect(wx - 6, fy + 6, ww + 12, wh + 10);
        const lit = rng() < 0.48;
        const wGrad = g.createLinearGradient(wx, fy + 10, wx, fy + 10 + wh);
        if (lit) {
          wGrad.addColorStop(0, "#4f4232");
          wGrad.addColorStop(0.55, "#d8a862");
          wGrad.addColorStop(1, "#ffcf7c");
        } else {
          wGrad.addColorStop(0, "#192636");
          wGrad.addColorStop(1, "#263a50");
        }
        g.fillStyle = wGrad;
        g.fillRect(wx, fy + 10, ww, wh);
        gh.fillStyle = "#202020";
        gh.fillRect(wx, fy + 10, ww, wh);
        g.fillStyle = "#e2e8f0";
        g.fillRect(wx + ww / 2 - 2, fy + 10, 4, wh);
        g.fillRect(wx, fy + 10 + wh * 0.45, ww, 4);
      }
    }
  }

  // Ground-floor Jasper Ave café / coffee shop / retail storefronts
  for (let i = 0; i < 2; i++) {
    const sx = 24 + i * 246;
    const sw = 218, sy = H - 110, sh = 92;
    const sGrad = g.createLinearGradient(sx, sy, sx, sy + sh);
    sGrad.addColorStop(0, "#242220");
    sGrad.addColorStop(0.4, "#7e5c3a");
    sGrad.addColorStop(1, "#e5b56d");
    g.fillStyle = sGrad;
    g.fillRect(sx, sy, sw, sh);
    gh.fillStyle = "#181818";
    gh.fillRect(sx, sy, sw, sh);
    g.strokeStyle = "#14181f";
    g.lineWidth = 6;
    g.strokeRect(sx, sy, sw, sh);
  }

  return {
    map: wrapTex(c, 1, 1, true),
    normalMap: heightCanvasToNormalTexture(h, 2.2, 1, 1),
  };
}

// =========================================================================
// 8. GLOWING AMBER LED DESTINATION SIGN ("4 WEST EDMONTON MALL · VIA JASPER AVE")
// =========================================================================
export function createDestinationBoardTexture(lineNum = "4", title = "WEST EDMONTON MALL", via = "VIA JASPER AVE · UNIVERSITY") {
  const c = makeCanvas(1024, 192);
  const g = c.getContext("2d");

  g.fillStyle = "#08090c";
  g.fillRect(0, 0, 1024, 192);

  g.fillStyle = "rgba(65,45,10,0.22)";
  for (let y = 10; y < 186; y += 8) {
    for (let x = 10; x < 1016; x += 8) g.fillRect(x, y, 4, 4);
  }

  g.fillStyle = "#ffaa00";
  g.shadowColor = "#ff8800";
  g.shadowBlur = 18;
  g.font = "900 132px 'JetBrains Mono', monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(lineNum, 105, 102);

  g.fillStyle = "rgba(255,175,20,0.45)";
  g.fillRect(195, 22, 4, 148);

  g.textAlign = "left";
  g.fillStyle = "#ffbc1f";
  g.font = "800 58px 'JetBrains Mono', monospace";
  g.fillText(title, 224, 72);
  g.fillStyle = "#ff9d0a";
  g.font = "700 34px 'JetBrains Mono', monospace";
  g.fillText(via, 226, 138);

  g.shadowBlur = 0;
  g.fillStyle = "rgba(0,0,0,0.42)";
  for (let y = 0; y < 192; y += 6) g.fillRect(0, y, 1024, 2);
  for (let x = 0; x < 1024; x += 6) g.fillRect(x, 0, 2, 192);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// =========================================================================
// 9. BACKLIT ETS SYSTEM MAP POSTER FOR EDMONTON BUS SHELTERS!
// =========================================================================
export function createETSShelterMapTexture() {
  const c = makeCanvas(512, 768);
  const g = c.getContext("2d");
  g.fillStyle = "#edf2f7";
  g.fillRect(0, 0, 512, 768);

  // Iconic ETS Royal Blue & Sky Blue Header
  g.fillStyle = "#004b87";
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = "#00a3e0";
  g.fillRect(0, 88, 512, 12);
  g.fillStyle = "#ffffff";
  g.font = "900 34px 'Plus Jakarta Sans', sans-serif";
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillText("ETS · EDMONTON", 24, 46);
  g.fillStyle = "#7dd3fc";
  g.font = "800 22px 'JetBrains Mono', monospace";
  g.textAlign = "right";
  g.fillText("ROUTE 4", 488, 46);

  // Edmonton downtown street grid
  g.fillStyle = "#dbe4ee";
  for (let y = 128; y < 645; y += 52) {
    for (let x = 24; x < 480; x += 60) g.fillRect(x, y, 46, 36);
  }
  // North Saskatchewan River Valley winding diagonally through Edmonton!
  g.strokeStyle = "#86efac";
  g.lineWidth = 68;
  g.beginPath();
  g.moveTo(0, 480);
  g.bezierCurveTo(160, 430, 320, 520, 512, 340);
  g.stroke();
  g.strokeStyle = "#3b82f6";
  g.lineWidth = 28;
  g.beginPath();
  g.moveTo(0, 480);
  g.bezierCurveTo(160, 430, 320, 520, 512, 340);
  g.stroke();

  // Edmonton LRT Lines (Capital Blue, Metro Red, Valley Green) + Route 4 Gold!
  const lines = [
    { col: "#1d4ed8", pts: [[90, 640], [230, 410], [340, 140]] },   // Capital Line LRT
    { col: "#dc2626", pts: [[160, 140], [230, 360], [230, 410]] },  // Metro Line LRT
    { col: "#15803d", pts: [[240, 370], [360, 480], [470, 620]] },  // Valley Line SE LRT
    { col: "#f59e0b", pts: [[45, 310], [260, 310], [465, 310]] },   // Route 4 Jasper Ave!
  ];
  for (const ln of lines) {
    g.strokeStyle = ln.col;
    g.lineWidth = ln.col === "#f59e0b" ? 12 : 8;
    g.beginPath();
    ln.pts.forEach(([px, py], i) => (i === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
    g.stroke();
  }
  for (const sx of [95, 195, 295, 395]) {
    g.fillStyle = "#ffffff";
    g.strokeStyle = "#004b87";
    g.lineWidth = 4;
    g.beginPath();
    g.arc(sx, 310, 9, 0, Math.PI * 2);
    g.fill(); g.stroke();
  }

  g.fillStyle = "#003768";
  g.fillRect(0, 676, 512, 92);
  g.fillStyle = "#7dd3fc";
  g.font = "800 20px 'JetBrains Mono', monospace";
  g.textAlign = "center";
  g.fillText("ARC CARD ACCEPTED · 780-496-1611", 256, 724);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// =========================================================================
// 10. AUTHENTIC WHITE & ROYAL-BLUE ETS BUS STOP SIGN ("ETS · 4 · STOP 1428")
// =========================================================================
export function createETSStopSignTexture() {
  const c = makeCanvas(256, 384);
  const g = c.getContext("2d");
  g.fillStyle = "#f8fafc";
  g.fillRect(0, 0, 256, 384);
  g.fillStyle = "#004b87";
  g.fillRect(0, 0, 256, 130);
  g.fillStyle = "#00a3e0";
  g.fillRect(0, 130, 256, 18);

  g.fillStyle = "#ffffff";
  g.font = "900 66px 'Plus Jakarta Sans', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("ETS", 128, 68);

  g.fillStyle = "#0f172a";
  g.font = "900 102px 'JetBrains Mono', monospace";
  g.fillText("4", 128, 224);

  g.fillStyle = "#004b87";
  g.font = "800 26px 'JetBrains Mono', monospace";
  g.fillText("STOP #1428", 128, 326);
  g.font = "700 18px 'Plus Jakarta Sans', sans-serif";
  g.fillStyle = "#475569";
  g.fillText("JASPER AVE", 128, 358);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// 11. LIVE COCKPIT INSTRUMENT CLUSTER (New Flyer Xcelsior / ETS SmartBus!)
// =========================================================================
export class LiveDashboardCluster {
  constructor() {
    this.canvas = makeCanvas(1024, 384);
    this.ctx = this.canvas.getContext("2d");
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this._lastDraw = 0;
    this.update({ speedKmh: 0, rpm: 650, gear: "D1", airBar: 9.2, blinkL: false, blinkR: false, lights: true, highBeam: false, parkBrake: false, doorF: false, doorR: false, kneeling: false, clock: "18:05", tempStr: "-2°C" });
  }

  update(s, now = 0) {
    if (now && now - this._lastDraw < 45) return;
    this._lastDraw = now;
    const g = this.ctx;
    const W = 1024, H = 384;

    g.fillStyle = "#070b12";
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "#1f2937";
    g.lineWidth = 6;
    g.strokeRect(4, 4, W - 8, H - 8);

    const drawDial = (cx, cy, r, val, minV, maxV, step, label, unit, redFrom = null) => {
      const gr = g.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      gr.addColorStop(0, "#101724");
      gr.addColorStop(0.88, "#090d15");
      gr.addColorStop(1, "#263244");
      g.fillStyle = gr;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#475569";
      g.lineWidth = 4;
      g.stroke();

      const aStart = Math.PI * 0.78;
      const aSpan = Math.PI * 1.44;
      for (let v = minV; v <= maxV; v += step / 2) {
        const frac = (v - minV) / (maxV - minV);
        const a = aStart + frac * aSpan;
        const major = Math.abs(v % step) < 0.01;
        const isRed = redFrom !== null && v >= redFrom;
        g.strokeStyle = isRed ? "#ef4444" : (major ? "#f1f5f9" : "#64748b");
        g.lineWidth = major ? 3.5 : 1.8;
        const rIn = major ? r - 22 : r - 13;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        g.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
        g.stroke();

        if (major) {
          g.fillStyle = isRed ? "#f87171" : "#e2e8f0";
          g.font = "700 20px 'JetBrains Mono', monospace";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(String(v), cx + Math.cos(a) * (r - 40), cy + Math.sin(a) * (r - 40));
        }
      }

      g.fillStyle = "#94a3b8";
      g.font = "700 16px 'Plus Jakarta Sans', sans-serif";
      g.textAlign = "center";
      g.fillText(label, cx, cy + r * 0.42);
      g.fillStyle = "#38bdf8";
      g.font = "800 18px 'JetBrains Mono', monospace";
      g.fillText(unit, cx, cy + r * 0.58);

      const clamped = Math.max(minV, Math.min(maxV, val));
      const na = aStart + ((clamped - minV) / (maxV - minV)) * aSpan;
      g.save();
      g.strokeStyle = "#ff3b30";
      g.shadowColor = "#ff3b30";
      g.shadowBlur = 12;
      g.lineWidth = 5;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(cx - Math.cos(na) * 18, cy - Math.sin(na) * 18);
      g.lineTo(cx + Math.cos(na) * (r - 16), cy + Math.sin(na) * (r - 16));
      g.stroke();
      g.restore();

      g.fillStyle = "#334155";
      g.beginPath();
      g.arc(cx, cy, 14, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#94a3b8";
      g.lineWidth = 2;
      g.stroke();
    };

    drawDial(200, 200, 152, s.speedKmh, 0, 100, 10, "SPEED", "km/h", 80);
    drawDial(824, 200, 152, s.rpm / 100, 0, 30, 5, "CUMMINS", "x100 RPM", 23);

    const mx = 374, my = 28, mw = 276, mh = 328;
    g.fillStyle = "#0b1320";
    g.fillRect(mx, my, mw, mh);
    g.strokeStyle = "#0284c7";
    g.lineWidth = 3;
    g.strokeRect(mx, my, mw, mh);

    g.fillStyle = "#003768";
    g.fillRect(mx + 2, my + 2, mw - 4, 38);
    g.fillStyle = "#7dd3fc";
    g.font = "800 19px 'JetBrains Mono', monospace";
    g.textAlign = "left";
    g.fillText("ETS 4", mx + 12, my + 22);
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.fillText(s.clock || "18:05", mx + mw / 2, my + 22);
    g.fillStyle = "#38bdf8";
    g.textAlign = "right";
    g.fillText(s.tempStr || "4°C", mx + mw - 12, my + 22);

    g.fillStyle = s.blinkL ? "#22c55e" : "#1e293b";
    g.font = "900 32px sans-serif";
    g.textAlign = "left";
    g.fillText("◀", mx + 16, my + 74);
    g.fillStyle = s.blinkR ? "#22c55e" : "#1e293b";
    g.textAlign = "right";
    g.fillText("▶", mx + mw - 16, my + 74);

    g.fillStyle = "#f8fafc";
    g.font = "900 68px 'JetBrains Mono', monospace";
    g.textAlign = "center";
    g.fillText(String(Math.round(s.speedKmh)).padStart(2, "0"), mx + mw / 2, my + 124);
    g.fillStyle = "#64748b";
    g.font = "700 16px 'JetBrains Mono', monospace";
    g.fillText("KM/H", mx + mw / 2, my + 162);

    const gears = ["R", "N", "D"];
    for (let i = 0; i < 3; i++) {
      const gx = mx + 36 + i * 74;
      const gy = my + 182;
      const active = (s.gear || "N").startsWith(gears[i]);
      g.fillStyle = active ? (gears[i] === "R" ? "#dc2626" : gears[i] === "D" ? "#0284c7" : "#eab308") : "#162032";
      g.beginPath();
      g.roundRect(gx, gy, 56, 36, 6);
      g.fill();
      g.fillStyle = active ? "#ffffff" : "#64748b";
      g.font = "800 22px 'JetBrains Mono', monospace";
      g.textAlign = "center";
      g.fillText(active ? s.gear : gears[i], gx + 28, gy + 19);
    }

    // Canadian PSI air brake readout (120 PSI nominal!)
    const psi = Math.round(s.airBar * 13.0);
    g.fillStyle = "#94a3b8";
    g.font = "700 14px 'JetBrains Mono', monospace";
    g.textAlign = "left";
    g.fillText(`AIR ${psi} PSI`, mx + 16, my + 244);
    g.fillStyle = "#1e293b";
    g.fillRect(mx + 16, my + 254, mw - 32, 12);
    g.fillStyle = psi > 85 ? "#38bdf8" : "#ef4444";
    g.fillRect(mx + 16, my + 254, (mw - 32) * Math.min(1, psi / 130), 12);

    const badges = [
      { txt: "P",    on: s.parkBrake, col: "#ef4444" },
      { txt: "D1",   on: s.doorF,     col: "#f59e0b" },
      { txt: "D2",   on: s.doorR,     col: "#f59e0b" },
      { txt: "KNL",  on: s.kneeling,  col: "#38bdf8" },
      { txt: "HB",   on: s.highBeam,  col: "#3b82f6" },
    ];
    for (let i = 0; i < badges.length; i++) {
      const bx = mx + 12 + i * 51;
      const by = my + 282;
      g.fillStyle = badges[i].on ? badges[i].col : "#131c2b";
      g.beginPath();
      g.roundRect(bx, by, 46, 32, 5);
      g.fill();
      g.fillStyle = badges[i].on ? "#ffffff" : "#475569";
      g.font = "800 15px 'JetBrains Mono', monospace";
      g.textAlign = "center";
      g.fillText(badges[i].txt, bx + 23, by + 17);
    }

    this.texture.needsUpdate = true;
  }
}

// =========================================================================
// 12. LIVE ETS SMARTBUS CAD-AVL ROUTE GPS TOUCHSCREEN DISPLAY
// =========================================================================
export class LiveETSSmartBusDisplay {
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
    const g = this.ctx;
    const W = 512, H = 320;
    g.fillStyle = "#08101c";
    g.fillRect(0, 0, W, H);

    g.fillStyle = "#004b87";
    g.fillRect(0, 0, W, 46);
    g.fillStyle = "#ffffff";
    g.font = "900 21px 'JetBrains Mono', monospace";
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillText("ETS SMARTBUS · RT 4", 14, 24);
    g.fillStyle = "#4ade80";
    g.textAlign = "right";
    g.fillText("ON TIME", W - 14, 24);

    g.fillStyle = "#7dd3fc";
    g.font = "700 14px 'Plus Jakarta Sans', sans-serif";
    g.textAlign = "left";
    g.fillText("NEXT STOP", 18, 72);
    g.fillStyle = "#f8fafc";
    g.font = "800 22px 'Plus Jakarta Sans', sans-serif";
    g.fillText(state.nextStopName || "Churchill Square", 18, 104);
    g.fillStyle = "#38bdf8";
    g.font = "800 20px 'JetBrains Mono', monospace";
    g.fillText(`${Math.round(state.nextStopDist || 0)} m`, 18, 138);

    g.fillStyle = "#94a3b8";
    g.font = "700 14px 'JetBrains Mono', monospace";
    g.fillText(`DOORS: ${state.doorF ? "F:OPEN" : "F:SHUT"}  ${state.doorR ? "R:OPEN" : "R:SHUT"}`, 18, 184);
    g.fillText(`KNEEL: ${state.kneeling ? "LOWERED" : "NORMAL"}`, 18, 212);
    g.fillText(`ARC TAP: READY`, 18, 240);
    g.fillStyle = "#00a3e0";
    g.fillText("CITY OF EDMONTON · AB", 18, 290);

    const mapX = 296, mapY = 62, mapW = 198, mapH = 240;
    g.fillStyle = "#0d1829";
    g.fillRect(mapX, mapY, mapW, mapH);
    g.strokeStyle = "#0284c7";
    g.lineWidth = 2;
    g.strokeRect(mapX, mapY, mapW, mapH);

    g.strokeStyle = "#334155";
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(mapX + mapW * 0.5, mapY + 20);
    g.lineTo(mapX + mapW * 0.5, mapY + mapH - 20);
    g.stroke();

    for (const st of stops) {
      const sy = mapY + mapH * 0.5 + (st.z / 780) * (mapH * 0.42);
      const sx = mapX + mapW * 0.5 + (st.x / 40) * 28;
      g.fillStyle = "#00a3e0";
      g.beginPath();
      g.arc(sx, Math.max(mapY + 12, Math.min(mapY + mapH - 12, sy)), 5, 0, Math.PI * 2);
      g.fill();
    }

    const by = mapY + mapH * 0.5 + (busPos.z / 780) * (mapH * 0.42);
    const bx = mapX + mapW * 0.5 + (busPos.x / 40) * 28;
    g.save();
    g.translate(Math.max(mapX + 12, Math.min(mapX + mapW - 12, bx)), Math.max(mapY + 12, Math.min(mapY + mapH - 12, by)));
    g.rotate(-busHeading);
    g.fillStyle = "#f59e0b";
    g.beginPath();
    g.moveTo(0, -10); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8);
    g.closePath();
    g.fill();
    g.restore();

    this.texture.needsUpdate = true;
  }
}

// =========================================================================
// 13. ALBERTA SKY ENVIRONMENT MAPS (Prairie Golden Sunset, Winter Snow Night, Rainy Dusk!)
// =========================================================================
export function createSkyEnvironment(renderer, preset = "rain_dusk") {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const c = makeCanvas(512, 256);
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256);

  if (preset === "golden") {
    // Famous huge Alberta prairie golden-pink sunset!
    grad.addColorStop(0.0,  "#163566");
    grad.addColorStop(0.36, "#5582bd");
    grad.addColorStop(0.48, "#f59858");
    grad.addColorStop(0.53, "#ffd480");
    grad.addColorStop(0.60, "#47434d");
    grad.addColorStop(1.0,  "#1b1e26");
  } else if (preset === "winter_snow") {
    // Crisp Edmonton winter night sky with subtle emerald aurora/city glow!
    grad.addColorStop(0.0,  "#040914");
    grad.addColorStop(0.34, "#0d1f36");
    grad.addColorStop(0.49, "#223b59");
    grad.addColorStop(0.57, "#16202e");
    grad.addColorStop(1.0,  "#0a0f18");
  } else if (preset === "overcast") {
    grad.addColorStop(0.0,  "#55667a");
    grad.addColorStop(0.44, "#94a4b8");
    grad.addColorStop(0.52, "#c2ccd8");
    grad.addColorStop(0.58, "#4b525c");
    grad.addColorStop(1.0,  "#22272f");
  } else {
    grad.addColorStop(0.0,  "#0e1c34");
    grad.addColorStop(0.36, "#243f64");
    grad.addColorStop(0.48, "#6a6e82");
    grad.addColorStop(0.52, "#d89052");
    grad.addColorStop(0.58, "#28303e");
    grad.addColorStop(1.0,  "#11151d");
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);

  if (preset === "golden" || preset === "rain_dusk") {
    const sx = preset === "golden" ? 130 : 340;
    const sg = g.createRadialGradient(sx, 122, 2, sx, 122, 74);
    sg.addColorStop(0, "rgba(255,244,210,1.0)");
    sg.addColorStop(0.28, "rgba(255,180,95,0.65)");
    sg.addColorStop(1, "rgba(255,150,70,0)");
    g.fillStyle = sg;
    g.fillRect(sx - 78, 44, 156, 156);
  }
  for (let i = 0; i < 18; i++) {
    const lx = (i / 18) * 512 + 12;
    const lg = g.createRadialGradient(lx, 136, 1, lx, 136, 14);
    lg.addColorStop(0, preset === "winter_snow" ? "rgba(180,225,255,0.8)" : "rgba(255,215,150,0.48)");
    lg.addColorStop(1, "rgba(255,180,90,0)");
    g.fillStyle = lg;
    g.fillRect(lx - 15, 121, 30, 30);
  }

  const eqTex = new THREE.CanvasTexture(c);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;
  const envRT = pmrem.fromEquirectangular(eqTex);
  eqTex.dispose();
  pmrem.dispose();
  return envRT.texture;
}
