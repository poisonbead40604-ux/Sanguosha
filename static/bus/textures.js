// Procedural High-Res PBR Textures, Sobel Normal Maps & Live Cockpit Canvas Displays
// Designed for "THE BUS" Ultra-Realistic 3D Transit Simulator (Make-It-Real 4-Pillar Standard)
import * as THREE from "three";

// Fast deterministic PRNG so textures look crisp & consistent every load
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

// Convert a grayscale height canvas into a crisp Sobel tangent-space NormalMap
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
      nx /= len;
      ny /= len;
      nz /= len;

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
// 1. ULTRA-REALISTIC EUROPEAN ASPHALT (Aggregate + Tire Ruts + Cracks + Puddles)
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

  // Base dark mineral asphalt
  ga.fillStyle = "#262a31";
  ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#808080";
  gh.fillRect(0, 0, S, S);
  gr.fillStyle = "#c8c8c8"; // damp-matte baseline roughness (~0.78)
  gr.fillRect(0, 0, S, S);

  // Subtle longitudinal tire-wear polish tracks (gives authentic road sheen!)
  const wheelBands = [0.22, 0.36, 0.64, 0.78];
  for (const bx of wheelBands) {
    const grad = ga.createLinearGradient((bx - 0.08) * S, 0, (bx + 0.08) * S, 0);
    grad.addColorStop(0, "rgba(18,20,24,0)");
    grad.addColorStop(0.5, "rgba(16,18,22,0.34)");
    grad.addColorStop(1, "rgba(18,20,24,0)");
    ga.fillStyle = grad;
    ga.fillRect(0, 0, S, S);

    const rGrad = gr.createLinearGradient((bx - 0.08) * S, 0, (bx + 0.08) * S, 0);
    rGrad.addColorStop(0, "rgba(95,95,95,0)");
    rGrad.addColorStop(0.5, "rgba(75,75,75,0.55)");
    rGrad.addColorStop(1, "rgba(95,95,95,0)");
    gr.fillStyle = rGrad;
    gr.fillRect(0, 0, S, S);
  }

  // Coarse + fine crushed granite aggregate pebbles (gives crisp close-up texture!)
  const imgA = ga.getImageData(0, 0, S, S);
  const imgH = gh.getImageData(0, 0, S, S);
  const da = imgA.data;
  const dh = imgH.data;
  for (let i = 0; i < S * S; i++) {
    const n1 = (rng() - 0.5) * 28;
    const n2 = rng() > 0.965 ? 24 : 0; // occasional quartz fleck
    const v = n1 + n2;
    const p = i * 4;
    da[p]     = Math.max(0, Math.min(255, da[p]     + v));
    da[p + 1] = Math.max(0, Math.min(255, da[p + 1] + v));
    da[p + 2] = Math.max(0, Math.min(255, da[p + 2] + v * 1.05));
    const hv = Math.max(0, Math.min(255, 128 + n1 * 2.6 + n2 * 1.5));
    dh[p] = dh[p + 1] = dh[p + 2] = hv;
  }
  ga.putImageData(imgA, 0, 0);
  gh.putImageData(imgH, 0, 0);

  // Authentic bitumen tar-sealed road cracks (dark glossy seams + recessed normal crevice)
  for (let c = 0; c < 11; c++) {
    let cx = rng() * S;
    let cy = rng() * S;
    ga.strokeStyle = "rgba(10,12,15,0.82)";
    ga.lineWidth = 1.4 + rng() * 1.4;
    gh.strokeStyle = "#181818";
    gh.lineWidth = 2.2;
    gr.strokeStyle = "#363636"; // tar sealant is shinier than aggregate
    gr.lineWidth = 2.4;

    ga.beginPath();
    gh.beginPath();
    gr.beginPath();
    ga.moveTo(cx, cy);
    gh.moveTo(cx, cy);
    gr.moveTo(cx, cy);
    const segs = 12 + Math.floor(rng() * 14);
    for (let s = 0; s < segs; s++) {
      cx += (rng() - 0.5) * 34;
      cy += (rng() - 0.35) * 36;
      ga.lineTo(cx, cy);
      gh.lineTo(cx, cy);
      gr.lineTo(cx, cy);
    }
    ga.stroke();
    gh.stroke();
    gr.stroke();
  }

  // Organic damp rainwater puddle patches (mirror-smooth low roughness zones!)
  for (let p = 0; p < 14; p++) {
    const px = rng() * S;
    const py = rng() * S;
    const rx = 26 + rng() * 68;
    const ry = 40 + rng() * 95;
    const pGrad = gr.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
    pGrad.addColorStop(0, "rgba(14,14,14,0.92)");   // mirror puddle center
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

    // Slightly darken wet puddles in albedo (real wet asphalt physics!)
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
// 2. BERLIN GRANITE PAVING & CONCRETE SIDEWALK SLABS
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

  ga.fillStyle = "#8a8e94";
  ga.fillRect(0, 0, S, S);
  gh.fillStyle = "#c8c8c8";
  gh.fillRect(0, 0, S, S);
  gr.fillStyle = "#b8b8b8";
  gr.fillRect(0, 0, S, S);

  // Interlocking European pavement tiles (Berlin Bernburger Platten + mosaic border)
  const cols = 4;
  const rows = 4;
  const tw = S / cols;
  const th = S / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = 128 + Math.floor((rng() - 0.5) * 24);
      const warm = Math.floor((rng() - 0.5) * 8);
      ga.fillStyle = `rgb(${shade + warm},${shade + 2},${shade + 5})`;
      ga.fillRect(c * tw + 3, r * th + 3, tw - 6, th - 6);

      // Subtle bevel highlight in height map
      gh.fillStyle = "#d8d8d8";
      gh.fillRect(c * tw + 4, r * th + 4, tw - 8, th - 8);
      gh.strokeStyle = "#303030";
      gh.lineWidth = 5;
      gh.strokeRect(c * tw + 1, r * th + 1, tw - 2, th - 2);

      // Mortar seam in albedo
      ga.strokeStyle = "#484c52";
      ga.lineWidth = 4;
      ga.strokeRect(c * tw + 1, r * th + 1, tw - 2, th - 2);

      // Slight roughness variation per slab
      const rv = 155 + Math.floor((rng() - 0.5) * 45);
      gr.fillStyle = `rgb(${rv},${rv},${rv})`;
      gr.fillRect(c * tw + 3, r * th + 3, tw - 6, th - 6);
    }
  }

  // Fine stone grain speckles
  for (let i = 0; i < 4500; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const v = rng() > 0.5 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.09)";
    ga.fillStyle = v;
    ga.fillRect(x, y, 2, 2);
  }

  return {
    map: wrapTex(alb, repeatX, repeatY, true),
    normalMap: heightCanvasToNormalTexture(hgt, 2.5, repeatX, repeatY),
    roughnessMap: wrapTex(rgh, repeatX, repeatY, false),
  };
}

// =========================================================================
// 3. EUROPEAN COBBLESTONE MEDIAN / PLAZA PAVING
// =========================================================================
export function createCobblePBR(repeatX = 2, repeatY = 70) {
  const S = 256;
  const rng = mulberry32(31415);
  const alb = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const ga = alb.getContext("2d");
  const gh = hgt.getContext("2d");

  ga.fillStyle = "#3f434a";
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
      const s = 92 + Math.floor((rng() - 0.5) * 34);
      const tint = Math.floor((rng() - 0.5) * 14);
      ga.fillStyle = `rgb(${s + tint},${s + 2},${s + 6})`;
      ga.beginPath();
      ga.roundRect(x + 2, y + 2, cw - 4, rh - 4, 4);
      ga.fill();

      gh.fillStyle = `rgb(${180 + Math.floor(rng() * 55)},${180 + Math.floor(rng() * 55)},${180 + Math.floor(rng() * 55)})`;
      gh.beginPath();
      gh.roundRect(x + 3, y + 3, cw - 6, rh - 6, 4);
      gh.fill();
    }
  }

  return {
    map: wrapTex(alb, repeatX, repeatY, true),
    normalMap: heightCanvasToNormalTexture(hgt, 3.2, repeatX, repeatY),
  };
}

// =========================================================================
// 4. BUS EXTERIOR PANEL SEAMS + MICRO-METALLIC PAINT NORMAL MAP
// =========================================================================
export function createBusBodyPBR() {
  const S = 512;
  const rng = mulberry32(7719);
  const alb = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const ga = alb.getContext("2d");
  const gh = hgt.getContext("2d");

  // Iconic Berlin BVG Traffic Yellow (#f4ba14) with subtle metallic vertical tone
  const grad = ga.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, "#f7c625");
  grad.addColorStop(0.55, "#efb310");
  grad.addColorStop(1, "#dfa008");
  ga.fillStyle = grad;
  ga.fillRect(0, 0, S, S);

  gh.fillStyle = "#c0c0c0";
  gh.fillRect(0, 0, S, S);

  // Subtle horizontal lower skirt accent band + authentic German transit panel seams
  ga.fillStyle = "#22252b";
  ga.fillRect(0, S - 42, S, 42);
  ga.fillStyle = "#ffffff";
  ga.fillRect(0, S - 48, S, 6);

  // Vertical modular aluminum body panel shutlines + inspection hatch outlines
  ga.strokeStyle = "rgba(40,30,5,0.34)";
  ga.lineWidth = 2;
  gh.strokeStyle = "#353535";
  gh.lineWidth = 3;
  for (const px of [128, 256, 384]) {
    ga.beginPath(); ga.moveTo(px, 0); ga.lineTo(px, S); ga.stroke();
    gh.beginPath(); gh.moveTo(px, 0); gh.lineTo(px, S); gh.stroke();
  }
  // Lower luggage/battery service flap latches
  for (const px of [64, 192, 320, 448]) {
    ga.fillStyle = "rgba(30,24,10,0.42)";
    ga.fillRect(px - 10, S - 92, 20, 8);
    gh.fillStyle = "#404040";
    gh.fillRect(px - 10, S - 92, 20, 8);
  }

  // Micro metallic paint flake shimmer
  for (let i = 0; i < 3000; i++) {
    ga.fillStyle = rng() > 0.5 ? "rgba(255,248,210,0.05)" : "rgba(120,80,0,0.04)";
    ga.fillRect(rng() * S, rng() * S, 1.5, 1.5);
  }

  return {
    map: wrapTex(alb, 1, 1, true),
    normalMap: heightCanvasToNormalTexture(hgt, 1.8, 1, 1),
  };
}

// =========================================================================
// 5. INTERIOR RUBBER ANTI-SLIP FLOOR & EUROPEAN TRANSIT SEAT MOQUETTE FABRIC
// =========================================================================
export function createBusInteriorTextures() {
  // A. Speckled Transit Rubber Floor
  const fS = 256;
  const rng = mulberry32(5521);
  const fAlb = makeCanvas(fS, fS);
  const fHgt = makeCanvas(fS, fS);
  const gfa = fAlb.getContext("2d");
  const gfh = fHgt.getContext("2d");
  gfa.fillStyle = "#2b3038";
  gfa.fillRect(0, 0, fS, fS);
  gfh.fillStyle = "#707070";
  gfh.fillRect(0, 0, fS, fS);

  const chipColors = ["#525b68", "#7d8794", "#c9a227", "#3b82f6", "#1d2128"];
  for (let i = 0; i < 1600; i++) {
    const x = rng() * fS;
    const y = rng() * fS;
    gfa.fillStyle = chipColors[Math.floor(rng() * chipColors.length)];
    gfa.fillRect(x, y, 2.2, 2.2);
  }
  // Raised circular non-slip rubber studs
  for (let y = 8; y < fS; y += 16) {
    for (let x = 8; x < fS; x += 16) {
      gfh.fillStyle = "#d8d8d8";
      gfh.beginPath();
      gfh.arc(x, y, 4.2, 0, Math.PI * 2);
      gfh.fill();
    }
  }

  // B. Authentic Berlin-Style Blue/Yellow Geometric Transit Moquette Seat Fabric
  const sS = 256;
  const sAlb = makeCanvas(sS, sS);
  const sHgt = makeCanvas(sS, sS);
  const gsa = sAlb.getContext("2d");
  const gsh = sHgt.getContext("2d");
  gsa.fillStyle = "#172d4d";
  gsa.fillRect(0, 0, sS, sS);
  gsh.fillStyle = "#888888";
  gsh.fillRect(0, 0, sS, sS);

  // Diagonal woven micro-rib + geometric transit squiggles & diamonds
  for (let y = 0; y < sS; y += 4) {
    gsh.fillStyle = (y % 8 === 0) ? "#9c9c9c" : "#6e6e6e";
    gsh.fillRect(0, y, sS, 2);
  }
  const moqPal = ["#f4ba14", "#38bdf8", "#e11d48", "#60a5fa", "#cbd5e1"];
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

  // C. Soft-Touch Pebbled Automotive Dashboard Leatherette
  const dS = 256;
  const dHgt = makeCanvas(dS, dS);
  const gdh = dHgt.getContext("2d");
  gdh.fillStyle = "#777";
  gdh.fillRect(0, 0, dS, dS);
  for (let i = 0; i < 4200; i++) {
    const x = rng() * dS;
    const y = rng() * dS;
    const v = 95 + Math.floor(rng() * 110);
    gdh.fillStyle = `rgb(${v},${v},${v})`;
    gdh.beginPath();
    gdh.arc(x, y, 1.4, 0, Math.PI * 2);
    gdh.fill();
  }

  // D. Tire Sidewall & Tread Texture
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
// 6. EUROPEAN ARCHITECTURAL FACADE TEXTURES (Berlin Sandstone / Brick / Storefront)
// =========================================================================
export function createBuildingFacadeTexture(variant = 0) {
  const W = 512;
  const H = 512;
  const rng = mulberry32(104729 + variant * 911);
  const c = makeCanvas(W, H);
  const h = makeCanvas(W, H);
  const g = c.getContext("2d");
  const gh = h.getContext("2d");

  const palettes = [
    { wall: "#d7ccb8", trim: "#eee6d8", accent: "#6d5c48", ground: "#3c3b3d" }, // Classic Berlin Sandstone
    { wall: "#a85c48", trim: "#d6cab8", accent: "#5a3228", ground: "#2c3138" }, // Brick Altbau
    { wall: "#c7ced6", trim: "#f0f4f8", accent: "#475569", ground: "#232a34" }, // Modern Limestone
    { wall: "#c9b594", trim: "#e6dcc8", accent: "#785f42", ground: "#302b28" }, // Warm Ochre Plaster
  ];
  const pal = palettes[variant % palettes.length];

  g.fillStyle = pal.wall;
  g.fillRect(0, 0, W, H);
  gh.fillStyle = "#b0b0b0";
  gh.fillRect(0, 0, W, H);

  // Fine plaster/stone noise
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.055)";
    g.fillRect(rng() * W, rng() * H, 2, 2);
  }

  // Horizontal classical belt courses & rusticated ground-floor base
  g.fillStyle = pal.ground;
  g.fillRect(0, H - 135, W, 135);
  gh.fillStyle = "#c8c8c8";
  gh.fillRect(0, H - 135, W, 135);

  const floorYs = [38, 152, 266];
  for (const fy of floorYs) {
    // Architectural stone cornice band
    g.fillStyle = pal.trim;
    g.fillRect(0, fy - 12, W, 10);
    gh.fillStyle = "#f4f4f4";
    gh.fillRect(0, fy - 12, W, 10);
    g.fillStyle = "rgba(0,0,0,0.22)";
    g.fillRect(0, fy - 2, W, 4);

    // 4 tall Berlin Altbau recessed arched/mullioned windows per floor
    for (let i = 0; i < 4; i++) {
      const wx = 26 + i * 124;
      const ww = 76;
      const wh = 86;

      // Stone surround + sill
      g.fillStyle = pal.trim;
      g.fillRect(wx - 7, fy + 6, ww + 14, wh + 10);
      gh.fillStyle = "#e8e8e8";
      gh.fillRect(wx - 7, fy + 6, ww + 14, wh + 10);

      // Deep recessed glass window pane (warm interior glow on ~45% of rooms!)
      const lit = rng() < 0.45;
      const wGrad = g.createLinearGradient(wx, fy + 10, wx, fy + 10 + wh);
      if (lit) {
        wGrad.addColorStop(0, "#5c4a32");
        wGrad.addColorStop(0.55, "#d8a862");
        wGrad.addColorStop(1, "#ffcf7c");
      } else {
        wGrad.addColorStop(0, "#1c2a3a");
        wGrad.addColorStop(0.5, "#2b3f54");
        wGrad.addColorStop(1, "#18222e");
      }
      g.fillStyle = wGrad;
      g.fillRect(wx, fy + 10, ww, wh);
      gh.fillStyle = "#202020";
      gh.fillRect(wx, fy + 10, ww, wh);

      // Crisp white timber mullions (crossbars)
      g.fillStyle = "#e8ecf0";
      g.fillRect(wx + ww / 2 - 2, fy + 10, 4, wh);
      g.fillRect(wx, fy + 10 + wh * 0.34, ww, 4);
      g.strokeStyle = "#cbd5e1";
      g.lineWidth = 3;
      g.strokeRect(wx, fy + 10, ww, wh);
    }
  }

  // Ground-floor European shopfront display windows (warm inviting café/bakery/bookstore!)
  for (let i = 0; i < 2; i++) {
    const sx = 24 + i * 246;
    const sw = 218;
    const sy = H - 114;
    const sh = 96;
    const sGrad = g.createLinearGradient(sx, sy, sx, sy + sh);
    sGrad.addColorStop(0, "#2d2520");
    sGrad.addColorStop(0.35, "#87633b");
    sGrad.addColorStop(1, "#e8b970");
    g.fillStyle = sGrad;
    g.fillRect(sx, sy, sw, sh);
    gh.fillStyle = "#181818";
    gh.fillRect(sx, sy, sw, sh);

    // Shopfront dark steel frame & mullion bars
    g.strokeStyle = "#14171c";
    g.lineWidth = 6;
    g.strokeRect(sx, sy, sw, sh);
    g.fillStyle = "#14171c";
    g.fillRect(sx + sw * 0.33, sy, 4, sh);
    g.fillRect(sx + sw * 0.66, sy, 4, sh);
  }

  return {
    map: wrapTex(c, 1, 1, true),
    normalMap: heightCanvasToNormalTexture(h, 2.2, 1, 1),
  };
}

// =========================================================================
// 7. LIVE GLOWING AMBER DOT-MATRIX LED DESTINATION BOARD (Front & Side of Bus)
// =========================================================================
export function createDestinationBoardTexture(lineNum = "100", title = "ALEXANDERPLATZ", via = "VIA UNTER DEN LINDEN") {
  const c = makeCanvas(1024, 192);
  const g = c.getContext("2d");

  // Deep smoked acrylic housing
  g.fillStyle = "#08090c";
  g.fillRect(0, 0, 1024, 192);

  // Subtle unlit LED matrix grid
  g.fillStyle = "rgba(65,45,10,0.22)";
  for (let y = 10; y < 186; y += 8) {
    for (let x = 10; x < 1016; x += 8) {
      g.fillRect(x, y, 4, 4);
    }
  }

  // Glowing Amber LED Line Number Box
  g.fillStyle = "#ffaa00";
  g.shadowColor = "#ff8800";
  g.shadowBlur = 18;
  g.font = "900 124px 'JetBrains Mono', monospace";
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillText(lineNum, 32, 102);

  // Vertical divider
  g.fillStyle = "rgba(255,175,20,0.45)";
  g.fillRect(284, 22, 4, 148);

  // Main Destination + Sub-line
  g.fillStyle = "#ffbc1f";
  g.font = "800 66px 'JetBrains Mono', monospace";
  g.fillText(title, 312, 72);
  g.fillStyle = "#ff9d0a";
  g.font = "700 36px 'JetBrains Mono', monospace";
  g.fillText(via, 314, 138);

  // Crisp LED scanline pixelation mask so it genuinely looks like real LED diodes up close!
  g.shadowBlur = 0;
  g.fillStyle = "rgba(0,0,0,0.42)";
  for (let y = 0; y < 192; y += 6) g.fillRect(0, y, 1024, 2);
  for (let x = 0; x < 1024; x += 6) g.fillRect(x, 0, 2, 192);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Backlit Berlin Transit Network Map Poster for Bus Shelter Lightboxes!
export function createTransitMapPosterTexture() {
  const c = makeCanvas(512, 768);
  const g = c.getContext("2d");
  // Crisp off-white backlit poster paper
  g.fillStyle = "#e8edf4";
  g.fillRect(0, 0, 512, 768);

  // Iconic BVG Yellow header bar
  g.fillStyle = "#f4ba14";
  g.fillRect(0, 0, 512, 92);
  g.fillStyle = "#111827";
  g.font = "900 38px 'Plus Jakarta Sans', sans-serif";
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillText("BERLIN · LINE 100", 28, 48);

  // Subtle city grid blocks
  g.fillStyle = "#dce3ec";
  for (let y = 120; y < 650; y += 54) {
    for (let x = 24; x < 480; x += 62) {
      g.fillRect(x, y, 48, 38);
    }
  }
  // Spree River blue curve
  g.strokeStyle = "#60a5fa";
  g.lineWidth = 22;
  g.beginPath();
  g.moveTo(0, 260);
  g.bezierCurveTo(160, 210, 320, 360, 512, 290);
  g.stroke();

  // Colored U-Bahn / S-Bahn / Bus 100 transit lines!
  const lines = [
    { col: "#e11d48", pts: [[40, 160], [210, 280], [460, 440]] },
    { col: "#16a34a", pts: [[90, 620], [250, 360], [420, 150]] },
    { col: "#2563eb", pts: [[40, 480], [256, 480], [470, 590]] },
    { col: "#d97706", pts: [[256, 125], [256, 635]] }, // Line 100 Highlight!
  ];
  for (const ln of lines) {
    g.strokeStyle = ln.col;
    g.lineWidth = ln.col === "#d97706" ? 12 : 7;
    g.beginPath();
    ln.pts.forEach(([px, py], i) => (i === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
    g.stroke();
  }
  // Station dots
  for (const sy of [170, 270, 370, 470, 570]) {
    g.fillStyle = "#ffffff";
    g.strokeStyle = "#111827";
    g.lineWidth = 4;
    g.beginPath();
    g.arc(256, sy, 10, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  // Bottom timetable legend strip
  g.fillStyle = "#1e293b";
  g.fillRect(0, 678, 512, 90);
  g.fillStyle = "#f4ba14";
  g.font = "800 22px 'JetBrains Mono', monospace";
  g.fillText("EVERY 5 MIN · 24H SERVICE", 28, 725);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// =========================================================================
// 8. LIVE COCKPIT VDV INSTRUMENT CLUSTER (Updated in Real-Time!)
// =========================================================================
export class LiveDashboardCluster {
  constructor() {
    this.canvas = makeCanvas(1024, 384);
    this.ctx = this.canvas.getContext("2d");
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this._lastDraw = 0;
    this.update({ speedKmh: 0, rpm: 650, gear: "N", airBar: 9.2, blinkL: false, blinkR: false, lights: true, highBeam: false, parkBrake: true, doorF: false, doorR: false, kneeling: false, clock: "17:42" });
  }

  update(s, now = 0) {
    if (now && now - this._lastDraw < 45) return; // ~22 Hz super crisp, zero overhead
    this._lastDraw = now;
    const g = this.ctx;
    const W = 1024;
    const H = 384;

    // Deep matte-black backlit glass cluster
    g.fillStyle = "#070b12";
    g.fillRect(0, 0, W, H);

    // Subtle glass bezel border
    g.strokeStyle = "#1f2937";
    g.lineWidth = 6;
    g.strokeRect(4, 4, W - 8, H - 8);

    // Helper: realistic backlit European automotive dial
    const drawDial = (cx, cy, r, val, minV, maxV, step, label, unit, redFrom = null) => {
      // Dial face gradient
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

      // Label & unit
      g.fillStyle = "#94a3b8";
      g.font = "700 16px 'Plus Jakarta Sans', sans-serif";
      g.textAlign = "center";
      g.fillText(label, cx, cy + r * 0.42);
      g.fillStyle = "#38bdf8";
      g.font = "800 18px 'JetBrains Mono', monospace";
      g.fillText(unit, cx, cy + r * 0.58);

      // Glowing red needle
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

      // Chrome needle cap
      g.fillStyle = "#334155";
      g.beginPath();
      g.arc(cx, cy, 14, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#94a3b8";
      g.lineWidth = 2;
      g.stroke();
    };

    // Left Dial: Speedometer (0–100 km/h)
    drawDial(200, 200, 152, s.speedKmh, 0, 100, 10, "SPEED", "km/h", 80);
    // Right Dial: Tachometer (0–30 x100 RPM — realistic heavy diesel!)
    drawDial(824, 200, 152, s.rpm / 100, 0, 30, 5, "DIESEL", "x100 RPM", 23);

    // Center Multi-Function Color Driver Information Display (MID)
    const mx = 374, my = 28, mw = 276, mh = 328;
    g.fillStyle = "#0b1320";
    g.fillRect(mx, my, mw, mh);
    g.strokeStyle = "#1e3a5f";
    g.lineWidth = 3;
    g.strokeRect(mx, my, mw, mh);

    // Top status header (Clock + Temp + Line 100)
    g.fillStyle = "#132238";
    g.fillRect(mx + 2, my + 2, mw - 4, 38);
    g.fillStyle = "#f4ba14";
    g.font = "800 20px 'JetBrains Mono', monospace";
    g.textAlign = "left";
    g.fillText("L100", mx + 12, my + 22);
    g.fillStyle = "#e2e8f0";
    g.textAlign = "center";
    g.fillText(s.clock || "17:42", mx + mw / 2, my + 22);
    g.fillStyle = "#38bdf8";
    g.textAlign = "right";
    g.fillText("11°C", mx + mw - 12, my + 22);

    // Turn Signal Indicators
    g.fillStyle = s.blinkL ? "#22c55e" : "#1e293b";
    g.font = "900 32px sans-serif";
    g.textAlign = "left";
    g.fillText("◀", mx + 16, my + 74);
    g.fillStyle = s.blinkR ? "#22c55e" : "#1e293b";
    g.textAlign = "right";
    g.fillText("▶", mx + mw - 16, my + 74);

    // Giant Digital Speed Readout + Active Gear Badge
    g.fillStyle = "#f8fafc";
    g.font = "900 68px 'JetBrains Mono', monospace";
    g.textAlign = "center";
    g.fillText(String(Math.round(s.speedKmh)).padStart(2, "0"), mx + mw / 2, my + 124);
    g.fillStyle = "#64748b";
    g.font = "700 16px 'JetBrains Mono', monospace";
    g.fillText("KM/H", mx + mw / 2, my + 162);

    // Gear selector pills (R N D)
    const gears = ["R", "N", "D"];
    for (let i = 0; i < 3; i++) {
      const gx = mx + 36 + i * 74;
      const gy = my + 182;
      const active = (s.gear || "N").startsWith(gears[i]);
      g.fillStyle = active ? (gears[i] === "R" ? "#dc2626" : gears[i] === "D" ? "#16a34a" : "#eab308") : "#162032";
      g.beginPath();
      g.roundRect(gx, gy, 56, 36, 6);
      g.fill();
      g.fillStyle = active ? "#ffffff" : "#64748b";
      g.font = "800 22px 'JetBrains Mono', monospace";
      g.textAlign = "center";
      g.fillText(active ? s.gear : gears[i], gx + 28, gy + 19);
    }

    // Air Brake Pressure Bar
    g.fillStyle = "#94a3b8";
    g.font = "700 14px 'JetBrains Mono', monospace";
    g.textAlign = "left";
    g.fillText(`AIR ${s.airBar.toFixed(1)} BAR`, mx + 16, my + 244);
    g.fillStyle = "#1e293b";
    g.fillRect(mx + 16, my + 254, mw - 32, 12);
    g.fillStyle = s.airBar > 6.5 ? "#38bdf8" : "#ef4444";
    g.fillRect(mx + 16, my + 254, (mw - 32) * Math.min(1, s.airBar / 10), 12);

    // Tell-tale Warning Lamps Row (Park Brake, Doors, Kneel, Lights)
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
// 9. LIVE IBIS / ONBOARD ROUTE GPS TOUCHSCREEN DISPLAY
// =========================================================================
export class LiveIBISDisplay {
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

    // Top bar
    g.fillStyle = "#11223a";
    g.fillRect(0, 0, W, 46);
    g.fillStyle = "#f4ba14";
    g.font = "900 22px 'JetBrains Mono', monospace";
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillText("IBIS · LINE 100", 16, 24);
    g.fillStyle = "#22c55e";
    g.textAlign = "right";
    g.fillText("ON TIME ±0:00", W - 16, 24);

    // Left: Next Stop Info
    g.fillStyle = "#64748b";
    g.font = "700 15px 'Plus Jakarta Sans', sans-serif";
    g.textAlign = "left";
    g.fillText("NEXT STOP", 18, 72);
    g.fillStyle = "#f8fafc";
    g.font = "800 24px 'Plus Jakarta Sans', sans-serif";
    g.fillText(state.nextStopName || "Brandenburger Tor", 18, 104);
    g.fillStyle = "#38bdf8";
    g.font = "800 20px 'JetBrains Mono', monospace";
    g.fillText(`${Math.round(state.nextStopDist || 0)} m`, 18, 138);

    // Door & Suspension Status Pills
    g.fillStyle = "#94a3b8";
    g.font = "700 14px 'JetBrains Mono', monospace";
    g.fillText(`DOORS: ${state.doorF ? "F:OPEN" : "F:SHUT"}  ${state.doorR ? "R:OPEN" : "R:SHUT"}`, 18, 186);
    g.fillText(`KNEEL: ${state.kneeling ? "LOWERED" : "NORMAL"}`, 18, 214);
    g.fillText(`WIPER: ${state.wipers ? "ACTIVE" : "OFF"}`, 18, 242);
    g.fillStyle = "#f4ba14";
    g.fillText("BERLIN TRANSIT OS v4.2", 18, 290);

    // Right: Crisp Live Route Minimap
    const mapX = 294, mapY = 62, mapW = 200, mapH = 240;
    g.fillStyle = "#0d1829";
    g.fillRect(mapX, mapY, mapW, mapH);
    g.strokeStyle = "#1e3a5f";
    g.lineWidth = 2;
    g.strokeRect(mapX, mapY, mapW, mapH);

    // Draw road loop spine
    g.strokeStyle = "#334155";
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(mapX + mapW * 0.5, mapY + 20);
    g.lineTo(mapX + mapW * 0.5, mapY + mapH - 20);
    g.stroke();

    // Draw stops along road
    for (const st of stops) {
      const sy = mapY + mapH * 0.5 + (st.z / 780) * (mapH * 0.42);
      const sx = mapX + mapW * 0.5 + (st.x / 40) * 28;
      g.fillStyle = "#f4ba14";
      g.beginPath();
      g.arc(sx, Math.max(mapY + 12, Math.min(mapY + mapH - 12, sy)), 5, 0, Math.PI * 2);
      g.fill();
    }

    // Draw Bus live marker
    const by = mapY + mapH * 0.5 + (busPos.z / 780) * (mapH * 0.42);
    const bx = mapX + mapW * 0.5 + (busPos.x / 40) * 28;
    g.save();
    g.translate(Math.max(mapX + 12, Math.min(mapX + mapW - 12, bx)), Math.max(mapY + 12, Math.min(mapY + mapH - 12, by)));
    g.rotate(-busHeading);
    g.fillStyle = "#38bdf8";
    g.beginPath();
    g.moveTo(0, -10);
    g.lineTo(7, 8);
    g.lineTo(0, 4);
    g.lineTo(-7, 8);
    g.closePath();
    g.fill();
    g.restore();

    this.texture.needsUpdate = true;
  }
}

// =========================================================================
// 10. PROCEDURAL HDR SKY ENVIRONMENT MAP (PMREM for Photoreal Reflections!)
// =========================================================================
export function createSkyEnvironment(renderer, preset = "rain_dusk") {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const c = makeCanvas(512, 256);
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256);

  if (preset === "golden") {
    grad.addColorStop(0.0,  "#1b3a6b");
    grad.addColorStop(0.38, "#5882b8");
    grad.addColorStop(0.49, "#f5a55b");
    grad.addColorStop(0.53, "#ffcf7a");
    grad.addColorStop(0.60, "#46424a");
    grad.addColorStop(1.0,  "#1d1e24");
  } else if (preset === "midnight") {
    grad.addColorStop(0.0,  "#040712");
    grad.addColorStop(0.42, "#0c182e");
    grad.addColorStop(0.51, "#1e3252");
    grad.addColorStop(0.58, "#101722");
    grad.addColorStop(1.0,  "#07090e");
  } else if (preset === "overcast") {
    grad.addColorStop(0.0,  "#556578");
    grad.addColorStop(0.44, "#92a1b3");
    grad.addColorStop(0.52, "#bcc7d4");
    grad.addColorStop(0.58, "#4c525a");
    grad.addColorStop(1.0,  "#23272e");
  } else {
    // rain_dusk (Signature "The Bus" moody wet Berlin evening!)
    grad.addColorStop(0.0,  "#0f1c32");
    grad.addColorStop(0.36, "#274162");
    grad.addColorStop(0.48, "#6a6e82");
    grad.addColorStop(0.52, "#d89052");
    grad.addColorStop(0.58, "#2a303d");
    grad.addColorStop(1.0,  "#11151d");
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);

  // Add realistic sun/horizon specular highlight + city streetlamp bounce strip so clearcoat gleams!
  if (preset === "golden" || preset === "rain_dusk") {
    const sx = preset === "golden" ? 130 : 340;
    const sy = 122;
    const sg = g.createRadialGradient(sx, sy, 2, sx, sy, 70);
    sg.addColorStop(0, "rgba(255,244,210,1.0)");
    sg.addColorStop(0.25, "rgba(255,180,95,0.65)");
    sg.addColorStop(1, "rgba(255,150,70,0)");
    g.fillStyle = sg;
    g.fillRect(sx - 75, sy - 75, 150, 150);
  }
  // Subtle warm streetlamp reflection bokeh band near horizon
  for (let i = 0; i < 18; i++) {
    const lx = (i / 18) * 512 + 12;
    const lg = g.createRadialGradient(lx, 136, 1, lx, 136, 14);
    lg.addColorStop(0, preset === "midnight" ? "rgba(255,200,110,0.85)" : "rgba(255,220,160,0.45)");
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
