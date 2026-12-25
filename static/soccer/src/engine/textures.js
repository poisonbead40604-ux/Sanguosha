import * as THREE from 'three';

// Pitch dimensions in meters (Half-to-Full Stadium Pitch scaled accurately: 68m wide x 105m long)
// Goal sits at z = -52.5, center circle at z = 0.
export const PITCH_W = 68;
export const PITCH_L = 105;

const textureCache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// High-fidelity procedural grass pitch diffuse + bump + roughness maps
export function createPitchTextures() {
  if (textureCache.has('pitch')) return textureCache.get('pitch');

  const W = 1024;
  const H = 1536;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  // Base lush emerald pitch
  ctx.fillStyle = '#2d6e32';
  ctx.fillRect(0, 0, W, H);

  // Mowed horizontal stripes (alternating light/dark turf)
  const stripeCount = 18;
  const stripeH = H / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#347d39' : '#2a682e';
    ctx.fillRect(0, i * stripeH, W, stripeH + 1);
  }

  // Subtle vertical stadium cut cross-hatch
  const vStripes = 12;
  const vW = W / vStripes;
  for (let i = 0; i < vStripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.025)';
    ctx.fillRect(i * vW, 0, vW, H);
  }

  // Fine organic grass blade variation noise
  const imgData = ctx.getImageData(0, 0, W, H);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    data[i] = Math.min(255, Math.max(0, data[i] + n * 0.7));
    data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + n));
    data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + n * 0.5));
  }
  ctx.putImageData(imgData, 0, 0);

  // Mapping helpers: pitch x in [-34, 34] -> [marginX, W - marginX], z in [-52.5, 52.5] -> [marginY, H - marginY]
  // Note: pitch mesh is slightly bigger than play lines (runoff apron)
  const MESH_W = PITCH_W + 10; // 78m
  const MESH_L = PITCH_L + 12; // 117m
  const px = (x) => ((x + MESH_W / 2) / MESH_W) * W;
  const pz = (z) => ((z + MESH_L / 2) / MESH_L) * H;
  const sx = (meters) => (meters / MESH_W) * W;
  const sz = (meters) => (meters / MESH_L) * H;

  // Wear-and-tear dirt/scuff patches in both 6-yard boxes, penalty spots, and center circle
  const drawWear = (cx, cz, rx, ry, alpha = 0.26) => {
    const grad = ctx.createRadialGradient(px(cx), pz(cz), 2, px(cx), pz(cz), Math.max(sx(rx), sz(ry)));
    grad.addColorStop(0, `rgba(116, 94, 58, ${alpha})`);
    grad.addColorStop(0.55, `rgba(98, 108, 52, ${alpha * 0.5})`);
    grad.addColorStop(1, 'rgba(60, 100, 45, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(px(cx), pz(cz), sx(rx), sz(ry), 0, 0, Math.PI * 2);
    ctx.fill();
  };

  drawWear(0, -50.2, 4.8, 2.8, 0.34); // North goalmouth wear
  drawWear(0, 50.2, 4.8, 2.8, 0.30);  // South goalmouth wear
  drawWear(0, -41.5, 1.4, 1.4, 0.28); // Penalty spot wear
  drawWear(0, 41.5, 1.4, 1.4, 0.24);
  drawWear(0, 0, 5.5, 5.5, 0.16);     // Center circle wear

  // Crisp white chalk pitch markings
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.lineWidth = Math.max(2.6, sx(0.14));

  // Outer touchlines & goal lines
  ctx.strokeRect(px(-34), pz(-52.5), sx(68), sz(105));

  // Halfway line & center circle
  ctx.beginPath();
  ctx.moveTo(px(-34), pz(0));
  ctx.lineTo(px(34), pz(0));
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(px(0), pz(0), sx(9.15), sz(9.15), 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(px(0), pz(0), 4, 0, Math.PI * 2);
  ctx.fill();

  // North Penalty Area (z = -52.5 to -36.0)
  ctx.strokeRect(px(-20.16), pz(-52.5), sx(40.32), sz(16.5));
  // North 6-yard Box
  ctx.strokeRect(px(-9.16), pz(-52.5), sx(18.32), sz(5.5));
  // North Penalty Spot
  ctx.beginPath();
  ctx.arc(px(0), pz(-41.5), 3.6, 0, Math.PI * 2);
  ctx.fill();
  // North Penalty Arc (D)
  ctx.beginPath();
  ctx.ellipse(px(0), pz(-41.5), sx(9.15), sz(9.15), 0, 0.21 * Math.PI, 0.79 * Math.PI);
  ctx.stroke();

  // South Penalty Area
  ctx.strokeRect(px(-20.16), pz(36.0), sx(40.32), sz(16.5));
  ctx.strokeRect(px(-9.16), pz(47.0), sx(18.32), sz(5.5));
  ctx.beginPath();
  ctx.arc(px(0), pz(41.5), 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(px(0), pz(41.5), sx(9.15), sz(9.15), 0, 1.21 * Math.PI, 1.79 * Math.PI);
  ctx.stroke();

  // Corner arcs
  const corners = [
    [-34, -52.5, 0, Math.PI * 0.5],
    [34, -52.5, Math.PI * 0.5, Math.PI],
    [34, 52.5, Math.PI, Math.PI * 1.5],
    [-34, 52.5, Math.PI * 1.5, Math.PI * 2],
  ];
  for (const [cx, cz, a0, a1] of corners) {
    ctx.beginPath();
    ctx.ellipse(px(cx), pz(cz), sx(1.0), sz(1.0), 0, a0, a1);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;

  // High-frequency grass micro-bump texture
  const bSize = 256;
  const bc = makeCanvas(bSize, bSize);
  const bctx = bc.getContext('2d');
  const bImg = bctx.createImageData(bSize, bSize);
  for (let i = 0; i < bImg.data.length; i += 4) {
    const v = 100 + Math.random() * 110;
    bImg.data[i] = v;
    bImg.data[i + 1] = v;
    bImg.data[i + 2] = v;
    bImg.data[i + 3] = 255;
  }
  bctx.putImageData(bImg, 0, 0);
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(36, 54);

  const result = { map, bumpMap, meshW: MESH_W, meshL: MESH_L };
  textureCache.set('pitch', result);
  return result;
}

// Woven fabric micro-bump texture for jerseys & shorts (next-gen texture quality on blocky shapes!)
export function createFabricBumpMap() {
  if (textureCache.has('fabricBump')) return textureCache.get('fabricBump');
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const weave = ((x + y) % 4 === 0) ? 165 : 108;
      ctx.fillStyle = `rgb(${weave},${weave},${weave})`;
      ctx.fillRect(x, y, 2, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  textureCache.set('fabricBump', tex);
  return tex;
}

// Helper to compute readable contrast color for jersey numbers
function getContrastColor(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? '#111827' : '#f8fafc';
}

// High-res Jersey front & back textures (with club pattern, crest, collar, fabric sheen, and crisp jersey number)
export function createJerseyTextures(kit, number = 10) {
  const key = `jersey_${kit.primary}_${kit.secondary}_${kit.pattern}_${number}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const drawSide = (isBack) => {
    const W = 512;
    const H = 512;
    const c = makeCanvas(W, H);
    const ctx = c.getContext('2d');

    ctx.fillStyle = kit.primary;
    ctx.fillRect(0, 0, W, H);

    // Pattern
    ctx.fillStyle = kit.secondary;
    if (kit.pattern === 'stripes') {
      const n = 7;
      const w = W / n;
      for (let i = 0; i < n; i += 2) ctx.fillRect(i * w, 0, w, H);
    } else if (kit.pattern === 'hoops') {
      const n = 7;
      const h = H / n;
      for (let i = 0; i < n; i += 2) ctx.fillRect(0, i * h, W, h);
    } else if (kit.pattern === 'halves') {
      ctx.fillRect(W / 2, 0, W / 2, H);
    } else if (kit.pattern === 'sash') {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(130, 0);
      ctx.lineTo(W, H - 90);
      ctx.lineTo(W, H);
      ctx.lineTo(W - 130, H);
      ctx.lineTo(0, 90);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle fabric gradient & lighting fold contour
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(255,255,255,0.08)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle athletic mesh seam lines on sides
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, 0, 18, H);
    ctx.fillRect(W - 18, 0, 18, H);

    // Collar trim
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(150, 0, 212, 34);

    if (isBack) {
      // Back plate & crisp jersey number
      const numColor = getContrastColor(kit.primary);
      const strokeColor = numColor === '#f8fafc' ? 'rgba(15,23,42,0.75)' : 'rgba(255,255,255,0.75)';
      ctx.font = '900 230px "Outfit", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 14;
      ctx.strokeStyle = strokeColor;
      ctx.strokeText(String(number), W / 2, H * 0.54);
      ctx.fillStyle = numColor;
      ctx.fillText(String(number), W / 2, H * 0.54);
    } else {
      // Club crest shield on left chest
      ctx.save();
      ctx.translate(345, 130);
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.lineTo(28, -22);
      ctx.lineTo(24, 16);
      ctx.lineTo(0, 34);
      ctx.lineTo(-24, 16);
      ctx.lineTo(-28, -22);
      ctx.closePath();
      ctx.fillStyle = kit.secondary;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#f8fafc';
      ctx.stroke();
      ctx.restore();

      // Subtle sponsor-style horizontal emblem stripe
      const txtCol = getContrastColor(kit.primary);
      ctx.fillStyle = txtCol;
      ctx.globalAlpha = 0.85;
      ctx.font = '800 44px "Outfit", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(kit.short || 'FC', W / 2, H * 0.52);
      ctx.globalAlpha = 1;
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };

  const pair = { front: drawSide(false), back: drawSide(true) };
  textureCache.set(key, pair);
  return pair;
}

// Smooth, realistic high-res face texture mapped onto the front of the blocky head
export function createFaceTexture(skinColor, hairColor, facialHair = 'none') {
  const key = `face_${skinColor}_${hairColor}_${facialHair}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const W = 512;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  // Smooth shaded skin base
  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, W, H);

  // Warm subtle cheeks & nose-bridge shading
  const cheekGradL = ctx.createRadialGradient(135, 315, 8, 135, 315, 68);
  cheekGradL.addColorStop(0, 'rgba(215, 100, 90, 0.16)');
  cheekGradL.addColorStop(1, 'rgba(215, 100, 90, 0)');
  ctx.fillStyle = cheekGradL;
  ctx.fillRect(0, 0, W, H);

  const cheekGradR = ctx.createRadialGradient(377, 315, 8, 377, 315, 68);
  cheekGradR.addColorStop(0, 'rgba(215, 100, 90, 0.16)');
  cheekGradR.addColorStop(1, 'rgba(215, 100, 90, 0)');
  ctx.fillStyle = cheekGradR;
  ctx.fillRect(0, 0, W, H);

  // Subtle forehead & jaw ambient shading
  const faceShade = ctx.createLinearGradient(0, 0, 0, H);
  faceShade.addColorStop(0, 'rgba(0,0,0,0.08)');
  faceShade.addColorStop(0.35, 'rgba(255,255,255,0.05)');
  faceShade.addColorStop(1, 'rgba(0,0,0,0.14)');
  ctx.fillStyle = faceShade;
  ctx.fillRect(0, 0, W, H);

  // Eyebrows
  ctx.fillStyle = hairColor;
  ctx.beginPath();
  ctx.roundRect(112, 186, 98, 22, 10);
  ctx.roundRect(302, 186, 98, 22, 10);
  ctx.fill();

  // Eyes (clean expressive stylized realism)
  const drawEye = (ex) => {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(ex - 36, 226, 72, 42, 18);
    ctx.fill();
    // Iris
    ctx.fillStyle = '#271e18';
    ctx.beginPath();
    ctx.arc(ex, 247, 17, 0, Math.PI * 2);
    ctx.fill();
    // Specular highlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + 6, 240, 5.5, 0, Math.PI * 2);
    ctx.fill();
  };
  drawEye(162);
  drawEye(350);

  // Subtle nose bridge shadow
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.roundRect(240, 265, 32, 62, 14);
  ctx.fill();

  // Facial hair
  if (facialHair === 'stubble') {
    ctx.fillStyle = hairColor;
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    ctx.roundRect(72, 342, 368, 170, 32);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (facialHair === 'goatee') {
    ctx.fillStyle = hairColor;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.roundRect(190, 355, 132, 145, 28);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (facialHair === 'beard' || facialHair === 'full_beard') {
    ctx.fillStyle = hairColor;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.roundRect(54, 336, 404, 176, 36);
    ctx.fill();
    // Sideburns
    ctx.fillRect(42, 240, 36, 120);
    ctx.fillRect(W - 78, 240, 36, 120);
    ctx.globalAlpha = 1;
  }

  // Confident mouth / slight smirk
  ctx.strokeStyle = facialHair === 'beard' || facialHair === 'full_beard' ? 'rgba(240,185,175,0.65)' : 'rgba(110,55,48,0.78)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(212, 396);
  ctx.quadraticCurveTo(256, 412, 304, 392);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textureCache.set(key, tex);
  return tex;
}

// High-visibility match ball texture so Magnus spin rotation is clearly visible!
export function createSoccerBallTexture() {
  if (textureCache.has('soccerBall')) return textureCache.get('soccerBall');
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);

  // Subtle glossy panel shading
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;

  // Geometric bold match-ball pentagons / athletic sweep bands (makes spin unmistakable)
  const spots = [
    [64, 64, 34, '#0f172a'],
    [192, 64, 34, '#1d4ed8'],
    [320, 64, 34, '#0f172a'],
    [448, 64, 34, '#ef4444'],
    [128, 192, 34, '#0f172a'],
    [256, 192, 34, '#1d4ed8'],
    [384, 192, 34, '#0f172a'],
    [0, 192, 34, '#ef4444'],
    [512, 192, 34, '#ef4444'],
  ];

  for (const [cx, cy, r, col] of spots) {
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Dynamic curved ribbon accent around equator so topspin/sidespin pops visually
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 7;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const y = H / 2 + Math.sin((x / W) * Math.PI * 4) * 26;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  textureCache.set('soccerBall', tex);
  return tex;
}

// Diamond mesh texture for the physically simulated goal net
export function createNetTexture() {
  if (textureCache.has('netTex')) return textureCache.get('netTex');
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(245, 248, 252, 0.92)';
  ctx.lineWidth = 7;
  // Crisp stadium square/diamond twine grid
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  // Subtle knot dots
  ctx.fillStyle = '#ffffff';
  for (let x = 0; x <= size; x += step) {
    for (let y = 0; y <= size; y += step) {
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 6);
  tex.anisotropy = 8;
  textureCache.set('netTex', tex);
  return tex;
}

// Soft radial shadow under the soccer ball on the grass
export function createBallShadowTexture() {
  if (textureCache.has('ballShadow')) return textureCache.get('ballShadow');
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(5, 18, 8, 0.72)');
  grad.addColorStop(0.55, 'rgba(5, 18, 8, 0.34)');
  grad.addColorStop(1, 'rgba(5, 18, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  textureCache.set('ballShadow', tex);
  return tex;
}

// Illuminated LED perimeter ad board texture
export function createAdBoardTexture(competitionLabel = 'SOCCER CAREER SIMULATOR', accent = '#16a34a') {
  const key = `ad_${competitionLabel}_${accent}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const W = 1024;
  const H = 128;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.25, accent);
  grad.addColorStop(0.5, '#0f172a');
  grad.addColorStop(0.75, accent);
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 32px "Outfit", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`★  ${competitionLabel.toUpperCase()}  •  MINI SOCCER CAREER  ★`, W / 2, H / 2, W - 120);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  textureCache.set(key, tex);
  return tex;
}
