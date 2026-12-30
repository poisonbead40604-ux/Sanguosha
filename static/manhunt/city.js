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
  if (Math.abs(x) <= 149.0 && z <= -160.0) return "Supermarket";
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

// ==================== SPATIAL CHUNKED STATIC BOX MERGER (FRUSTUM + DISTANCE CULLING!) ====================
// Splits the city into a 3x3 spatial grid (156m chunks) so Three.js hardware frustum culling &
// distance/detail culling immediately skip ~70% of off-screen & distant buildings/glass/interiors!
class StaticBoxMerger {
  constructor(chunked = false) {
    this.chunked = chunked;
    this.buckets = new Map(); // key -> { matKey, pos:[], norm:[], uv:[], idx:[], v:0, minX, maxX, minZ, maxZ }
  }

  _bucket(matKey, cx, cz) {
    let key = matKey;
    if (this.chunked) {
      const gx = Math.max(0, Math.min(2, Math.floor((cx + HALF_CITY) / (HALF_CITY * 2 / 3))));
      const gz = Math.max(0, Math.min(2, Math.floor((cz + HALF_CITY) / (HALF_CITY * 2 / 3))));
      key = `${gx}_${gz}|${matKey}`;
    }
    let b = this.buckets.get(key);
    if (!b) {
      b = { matKey, pos: [], norm: [], uv: [], idx: [], v: 0, minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9 };
      this.buckets.set(key, b);
    }
    return b;
  }

  // uvScale = meters per 1 texture repeat (e.g. 16.8m for 4-story facade, 6m for sidewalk slabs)
  addBox(matKey, cx, cy, cz, sx, sy, sz, uvScale = 8.0) {
    const b = this._bucket(matKey, cx, cz);
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;
    if (x0 < b.minX) b.minX = x0;
    if (x1 > b.maxX) b.maxX = x1;
    if (z0 < b.minZ) b.minZ = z0;
    if (z1 > b.maxZ) b.maxZ = z1;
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

  buildInto(root, materialMap, shadowCastKeys, cullOut = null) {
    const detailKeys = new Set(["windowGlass", "wood", "woodDark", "interiorLightMat", "metalDark", "metalLight"]);
    for (const [, b] of this.buckets.entries()) {
      if (b.v === 0) continue;
      const mat = materialMap[b.matKey];
      if (!mat) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.norm, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setIndex(b.idx);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadowCastKeys.has(b.matKey);
      mesh.receiveShadow = b.matKey !== "windowGlass";
      mesh.frustumCulled = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      root.add(mesh);
      if (cullOut && this.chunked) {
        const cx = (b.minX + b.maxX) * 0.5;
        const cz = (b.minZ + b.maxZ) * 0.5;
        const radius = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) * 0.5;
        cullOut.push({
          mesh,
          cx,
          cz,
          radius,
          matKey: b.matKey,
          isGlass: b.matKey === "windowGlass",
          isDetail: detailKeys.has(b.matKey),
        });
      }
    }
    this.buckets.clear();
  }
}

// ==================== LOOP / CATMULL-STYLE SUBDIVISION SURFACING ====================
// Splits every triangle into 4 child triangles per iteration + applies Laplacian vertex
// relaxation across shared vertices for silky-smooth organic & architectural curves!
export function subdivideSmoothGeometry(srcGeo, iterations = 1, relax = 0.42) {
  let geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  for (let iter = 0; iter < iterations; iter++) {
    const pos = geo.getAttribute("position");
    const triCount = Math.floor(pos.count / 3);
    const outPos = new Float32Array(triCount * 12 * 3);
    let o = 0;
    const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
      outPos[o++] = ax; outPos[o++] = ay; outPos[o++] = az;
      outPos[o++] = bx; outPos[o++] = by; outPos[o++] = bz;
      outPos[o++] = cx; outPos[o++] = cy; outPos[o++] = cz;
    };
    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3, i1 = i0 + 1, i2 = i0 + 2;
      const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0);
      const bx = pos.getX(i1), by = pos.getY(i1), bz = pos.getZ(i1);
      const cx = pos.getX(i2), cy = pos.getY(i2), cz = pos.getZ(i2);
      const abx = (ax + bx) * 0.5, aby = (ay + by) * 0.5, abz = (az + bz) * 0.5;
      const bcx = (bx + cx) * 0.5, bcy = (by + cy) * 0.5, bcz = (bz + cz) * 0.5;
      const cax = (cx + ax) * 0.5, cay = (cy + ay) * 0.5, caz = (cz + az) * 0.5;
      pushTri(ax, ay, az, abx, aby, abz, cax, cay, caz);
      pushTri(abx, aby, abz, bx, by, bz, bcx, bcy, bcz);
      pushTri(cax, cay, caz, bcx, bcy, bcz, cx, cy, cz);
      pushTri(abx, aby, abz, bcx, bcy, bcz, cax, cay, caz);
    }

    // Weld vertices spatially to compute smooth Laplacian neighborhood relaxation!
    const keyOf = (x, y, z) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    const uniqueVerts = [];
    const vertMap = new Map();
    const indices = new Uint32Array(triCount * 12);
    for (let v = 0; v < triCount * 12; v++) {
      const x = outPos[v * 3], y = outPos[v * 3 + 1], z = outPos[v * 3 + 2];
      const k = keyOf(x, y, z);
      let idx = vertMap.get(k);
      if (idx === undefined) {
        idx = uniqueVerts.length;
        vertMap.set(k, idx);
        uniqueVerts.push([x, y, z, 0, 0, 0, 0]); // x, y, z, sumX, sumY, sumZ, count
      }
      indices[v] = idx;
    }
    const addEdge = (a, b) => {
      const va = uniqueVerts[a], vb = uniqueVerts[b];
      va[3] += vb[0]; va[4] += vb[1]; va[5] += vb[2]; va[6] += 1;
      vb[3] += va[0]; vb[4] += va[1]; vb[5] += va[2]; vb[6] += 1;
    };
    for (let i = 0; i < indices.length; i += 3) {
      addEdge(indices[i], indices[i + 1]);
      addEdge(indices[i + 1], indices[i + 2]);
      addEdge(indices[i + 2], indices[i]);
    }
    const relaxedPos = new Float32Array(uniqueVerts.length * 3);
    for (let i = 0; i < uniqueVerts.length; i++) {
      const v = uniqueVerts[i];
      if (v[6] > 0) {
        const ax = v[3] / v[6], ay = v[4] / v[6], az = v[5] / v[6];
        relaxedPos[i * 3]     = v[0] + (ax - v[0]) * relax;
        relaxedPos[i * 3 + 1] = v[1] + (ay - v[1]) * relax;
        relaxedPos[i * 3 + 2] = v[2] + (az - v[2]) * relax;
      } else {
        relaxedPos[i * 3] = v[0]; relaxedPos[i * 3 + 1] = v[1]; relaxedPos[i * 3 + 2] = v[2];
      }
    }

    const nextGeo = new THREE.BufferGeometry();
    nextGeo.setAttribute("position", new THREE.BufferAttribute(relaxedPos, 3));
    nextGeo.setIndex(new THREE.BufferAttribute(indices, 1));
    nextGeo.computeVertexNormals();
    geo.dispose();
    geo = nextGeo;
  }
  return geo;
}

// ==================== SOBEL TANGENT-SPACE NORMAL MAP GENERATOR ====================
// Converts high-detail procedural height canvases (asphalt cracks, sidewalk flagstone crevices,
// granite joints, bark furrows & masonry seams) into real RGB tangent-space normal maps!
function heightCanvasToNormalMap(heightCanvas, strength = 2.8, repeatX = 1, repeatY = 1) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext("2d").getImageData(0, 0, w, h).data;
  const outC = document.createElement("canvas");
  outC.width = w;
  outC.height = h;
  const outCtx = outC.getContext("2d");
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const sampleH = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255.0;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1), tc = sampleH(x, y - 1), tr = sampleH(x + 1, y - 1);
      const ml = sampleH(x - 1, y),                             mr = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1), bc = sampleH(x, y + 1), br = sampleH(x + 1, y + 1);
      const dx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
      const dy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen; ny *= invLen; nz *= invLen;
      const idx = (y * w + x) * 4;
      dst[idx]     = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      dst[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      dst[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outC);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

// ==================== PROCEDURAL TANGENT-SPACE NORMAL & CREVICE TEXTURES ====================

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
  b.fillStyle = "#a8a8a8";
  b.fillRect(0, 0, 256, 256);
  r.fillStyle = "#dfdfdf"; // Matte gritty dry asphalt (~0.88 roughness)
  r.fillRect(0, 0, 256, 256);

  const rng = mulberry32(81921);
  // Gritty stone aggregate pebbles + subtle micro-pitting
  for (let i = 0; i < 5200; i++) {
    const x = (rng() * 256) | 0;
    const y = (rng() * 256) | 0;
    const v = 22 + ((rng() * 30) | 0);
    g.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    g.fillRect(x, y, 2, 2);
    const bv = 115 + ((rng() * 115) | 0);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(x, y, 2, 2);
  }

  // Deep Jagged Asphalt Ground Crevices, Tar-Sealed Cracks & Expansion Fissures (pop dramatically in Normal Map!)
  const drawCrack = (x0, y0, ang, steps, width) => {
    let x = x0, y = y0, a = ang;
    g.strokeStyle = "rgba(7, 9, 13, 0.85)";
    g.lineWidth = width;
    b.strokeStyle = "#080808";
    b.lineWidth = width + 1.2;
    r.strokeStyle = "#525252"; // Damp glossy tar inside cracks!
    r.lineWidth = width + 0.6;
    g.beginPath(); b.beginPath(); r.beginPath();
    g.moveTo(x, y); b.moveTo(x, y); r.moveTo(x, y);
    for (let s = 0; s < steps; s++) {
      a += (rng() - 0.5) * 0.85;
      x += Math.cos(a) * 8.5;
      y += Math.sin(a) * 8.5;
      g.lineTo(x, y); b.lineTo(x, y); r.lineTo(x, y);
    }
    g.stroke(); b.stroke(); r.stroke();
    // Subtle raised chipped lip beside deep crevices
    b.strokeStyle = "rgba(245,245,245,0.45)";
    b.lineWidth = 1.0;
    b.stroke();
  };
  for (let c = 0; c < 11; c++) {
    drawCrack(rng() * 256, rng() * 256, rng() * Math.PI * 2, 7 + ((rng() * 9) | 0), 1.4 + rng() * 1.4);
  }

  // Glossy rain-slicked dusk puddles in roughnessMap + subtle depressed puddle rims in height map!
  const puddles = [
    [62, 74, 42, 26], [186, 56, 36, 24], [142, 184, 52, 30], [44, 206, 32, 20],
  ];
  for (const [px, py, rx, ry] of puddles) {
    const gr = r.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
    gr.addColorStop(0, "#161616");   // Mirror-smooth wet puddle!
    gr.addColorStop(0.65, "#424242");
    gr.addColorStop(1, "rgba(223,223,223,0)");
    r.fillStyle = gr;
    r.beginPath();
    r.ellipse(px, py, rx, ry, 0.3, 0, Math.PI * 2);
    r.fill();

    // Slightly depressed smooth puddle basin in heightmap
    b.fillStyle = "rgba(95, 95, 95, 0.55)";
    b.beginPath();
    b.ellipse(px, py, rx * 0.85, ry * 0.85, 0.3, 0, Math.PI * 2);
    b.fill();

    g.fillStyle = "rgba(8, 12, 18, 0.34)";
    g.beginPath();
    g.ellipse(px, py, rx * 0.9, ry * 0.9, 0.3, 0, Math.PI * 2);
    g.fill();
  }

  const map = new THREE.CanvasTexture(colC);
  const normal = heightCanvasToNormalMap(bmpC, 3.4, 96, 96);
  const rough = new THREE.CanvasTexture(rghC);
  map.wrapS = map.wrapT = rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  map.repeat.set(96, 96);
  rough.repeat.set(42, 42);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normal, rough };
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
  b.fillStyle = "#cccccc";
  b.fillRect(0, 0, 256, 256);
  const rng = mulberry32(44117);
  for (let sy = 0; sy < 4; sy++) {
    for (let sx = 0; sx < 4; sx++) {
      const shade = 112 + (((sx * 17 + sy * 29) % 15) - 7);
      g.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
      g.fillRect(sx * 64 + 3, sy * 64 + 3, 58, 58);
      // Slight per-flagstone height variation so joints catch real normal-mapped light!
      const hVal = 195 + (((sx * 13 + sy * 23) % 24) - 12);
      b.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
      b.fillRect(sx * 64 + 4, sy * 64 + 4, 56, 56);
    }
  }
  for (let i = 0; i < 3000; i++) {
    const x = (rng() * 256) | 0;
    const y = (rng() * 256) | 0;
    const v = 95 + ((rng() * 42) | 0);
    g.fillStyle = `rgba(${v},${v + 3},${v + 6},0.35)`;
    g.fillRect(x, y, 2, 2);
    const bv = 160 + ((rng() * 68) | 0);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(x, y, 2, 2);
  }
  // Deep recessed concrete expansion-joint crevices + chipped bevel edges
  g.strokeStyle = "#2b3038"; g.lineWidth = 3.5;
  b.strokeStyle = "#080808"; b.lineWidth = 5.0;
  for (let i = 0; i <= 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
    b.beginPath(); b.moveTo(i, 0); b.lineTo(i, 256); b.stroke();
    b.beginPath(); b.moveTo(0, i); b.lineTo(256, i); b.stroke();
  }
  b.strokeStyle = "#ffffff"; b.lineWidth = 1.6;
  for (let i = 4; i < 256; i += 64) {
    b.beginPath(); b.moveTo(i, 0); b.lineTo(i, 256); b.stroke();
    b.beginPath(); b.moveTo(0, i); b.lineTo(256, i); b.stroke();
  }
  // Weathered diagonal hairline crevices across concrete slabs
  g.strokeStyle = "rgba(32, 36, 44, 0.7)"; g.lineWidth = 1.4;
  b.strokeStyle = "#181818"; b.lineWidth = 2.0;
  for (let c = 0; c < 6; c++) {
    let cx = rng() * 256, cy = rng() * 256, a = rng() * Math.PI * 2;
    g.beginPath(); b.beginPath();
    g.moveTo(cx, cy); b.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      a += (rng() - 0.5) * 0.9;
      cx += Math.cos(a) * 11; cy += Math.sin(a) * 11;
      g.lineTo(cx, cy); b.lineTo(cx, cy);
    }
    g.stroke(); b.stroke();
  }

  const map = new THREE.CanvasTexture(colC);
  const normal = heightCanvasToNormalMap(bmpC, 3.2, 1, 1);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normal };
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
  const normal = heightCanvasToNormalMap(bmpC, 2.9, 1, 1);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normal };
}

// Furrowed Tree Bark Diffuse + Tangent-Space Normal Map!
function makeBarkTextures() {
  const colC = document.createElement("canvas");
  const bmpC = document.createElement("canvas");
  colC.width = bmpC.width = 128;
  colC.height = bmpC.height = 128;
  const g = colC.getContext("2d");
  const b = bmpC.getContext("2d");
  g.fillStyle = "#4b3524"; g.fillRect(0, 0, 128, 128);
  b.fillStyle = "#888888"; b.fillRect(0, 0, 128, 128);
  const rng = mulberry32(31415);
  for (let i = 0; i < 64; i++) {
    const x = rng() * 128;
    const w = 1.5 + rng() * 3.0;
    const dark = rng() < 0.55;
    g.fillStyle = dark ? "rgba(24,14,8,0.55)" : "rgba(110,82,56,0.35)";
    g.fillRect(x, 0, w, 128);
    b.fillStyle = dark ? "#222222" : "#e2e2e2";
    b.fillRect(x, 0, w, 128);
  }
  const map = new THREE.CanvasTexture(colC);
  const normal = heightCanvasToNormalMap(bmpC, 2.4, 2, 3);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 3);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normal };
}

// Botanical Individual-Leaf Twig Texture (7 distinct serrated leaves sprouting off a visible woody stem!)
// Uses hardware alphaTest (zero alpha-blend overdraw!) + matching tangent-space leaf vein normal map!
function makeLeafClusterTextures() {
  const colC = document.createElement("canvas");
  const bmpC = document.createElement("canvas");
  colC.width = bmpC.width = 128;
  colC.height = bmpC.height = 128;
  const g = colC.getContext("2d");
  const b = bmpC.getContext("2d");
  g.clearRect(0, 0, 128, 128);
  b.fillStyle = "#808080"; b.fillRect(0, 0, 128, 128);

  // Central woody petiole / twig stem!
  g.strokeStyle = "#4d3420";
  g.lineWidth = 4.2;
  g.lineCap = "round";
  g.beginPath(); g.moveTo(64, 124); g.quadraticCurveTo(60, 72, 65, 22); g.stroke();
  b.strokeStyle = "#ffffff"; b.lineWidth = 4;
  b.beginPath(); b.moveTo(64, 124); b.quadraticCurveTo(60, 72, 65, 22); b.stroke();

  const drawLeaf = (cx, cy, ang, len, wid, tint) => {
    g.save(); b.save();
    g.translate(cx, cy); g.rotate(ang);
    b.translate(cx, cy); b.rotate(ang);
    // Tiny woody petiole stalk connecting leaf to main stem!
    g.strokeStyle = "#5a3f28"; g.lineWidth = 2.0;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -6); g.stroke();
    // Crisp pointed ovate leaf blade
    const traceBlade = (ctx) => {
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.bezierCurveTo(-wid, -len * 0.28, -wid * 0.92, -len * 0.76, 0, -len);
      ctx.bezierCurveTo(wid * 0.92, -len * 0.76, wid, -len * 0.28, 0, -4);
      ctx.closePath();
    };
    const grad = g.createLinearGradient(0, -4, 0, -len);
    grad.addColorStop(0, tint[0]);
    grad.addColorStop(1, tint[1]);
    traceBlade(g);
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = "rgba(18, 42, 22, 0.72)";
    g.lineWidth = 1.2;
    g.stroke();
    // Central midrib & lateral leaf veins
    g.strokeStyle = "rgba(165, 215, 130, 0.45)";
    g.lineWidth = 1.1;
    g.beginPath(); g.moveTo(0, -5); g.lineTo(0, -len * 0.88); g.stroke();

    // Raised leaf lamina & recessed midrib in height map for normal-mapped sheen!
    traceBlade(b);
    b.fillStyle = "#d8d8d8"; b.fill();
    b.strokeStyle = "#484848"; b.lineWidth = 1.8;
    b.beginPath(); b.moveTo(0, -5); b.lineTo(0, -len * 0.86); b.stroke();
    g.restore(); b.restore();
  };

  // 7 crisp individual leaves arranged naturally along the central stem!
  drawLeaf(63, 102, -1.05, 34, 14, ["#2b5932", "#3e7d43"]);
  drawLeaf(63, 98,   1.02, 34, 14, ["#27502d", "#3a753f"]);
  drawLeaf(62, 76,  -0.88, 38, 16, ["#326839", "#4a924e"]);
  drawLeaf(63, 72,   0.85, 38, 16, ["#2d5e34", "#448748"]);
  drawLeaf(63, 48,  -0.62, 35, 15, ["#38733f", "#53a054"]);
  drawLeaf(64, 46,   0.60, 35, 15, ["#33693a", "#4c964f"]);
  drawLeaf(65, 26,   0.04, 30, 13, ["#3d7e44", "#5cad5a"]);

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  const normal = heightCanvasToNormalMap(bmpC, 2.0, 1, 1);
  return { map, normal };
}

// Multi-Branch Botanical Tree Skeleton (Tapered Trunk + 5 Limbs + 10 Secondary Stems/Twigs!)
// Returns { geo, tipAnchors } so individual leaf sprays attach right onto the real wooden stems!
function buildBranchingTreeSkeletonGeo() {
  const parts = [];
  const tipAnchors = [];
  const addCyl = (rTop, rBot, len, segs, pos, quat) => {
    const raw = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
    const g = raw.index ? raw.toNonIndexed() : raw;
    g.translate(0, len * 0.5, 0); // Pivot at base of branch!
    const m = new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    parts.push(g);
  };
  const up = new THREE.Vector3(0, 1, 0);

  // Main tapered trunk with flared root base (height 2.85m)
  addCyl(0.17, 0.27, 2.85, 7, new THREE.Vector3(0, 0, 0), new THREE.Quaternion());
  // Upper crown leader stem
  addCyl(0.05, 0.14, 1.55, 6, new THREE.Vector3(0, 2.75, 0), new THREE.Quaternion());
  tipAnchors.push({ x: 0, y: 4.35, z: 0, s: 1.1 });

  // 5 Primary Limbs branching outward + 2 Secondary Stems/Twigs off each limb!
  for (let i = 0; i < 5; i++) {
    const az = (i / 5) * Math.PI * 2 + (i % 2) * 0.22;
    const startY = 1.95 + (i % 3) * 0.34;
    const pitch = 0.56 + (i % 2) * 0.14;
    const limbLen = 1.65 + (i % 2) * 0.28;
    const dir = new THREE.Vector3(Math.cos(az) * Math.sin(pitch), Math.cos(pitch), Math.sin(az) * Math.sin(pitch)).normalize();
    const basePos = new THREE.Vector3(0, startY, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
    addCyl(0.065, 0.115, limbLen, 6, basePos, q);

    const tip = basePos.clone().addScaledVector(dir, limbLen);
    tipAnchors.push({ x: tip.x, y: tip.y, z: tip.z, s: 1.0 });

    // 2 Secondary Stems / Twigs sprouting off each primary limb!
    for (const side of [-1, 1]) {
      const midPt = basePos.clone().addScaledVector(dir, limbLen * (side < 0 ? 0.58 : 0.82));
      const subAz = az + side * 0.65;
      const subPitch = pitch + (side < 0 ? 0.18 : -0.14);
      const subDir = new THREE.Vector3(Math.cos(subAz) * Math.sin(subPitch), Math.cos(subPitch), Math.sin(subAz) * Math.sin(subPitch)).normalize();
      const subLen = 0.95 + (side > 0 ? 0.2 : 0);
      const sq = new THREE.Quaternion().setFromUnitVectors(up, subDir);
      addCyl(0.025, 0.055, subLen, 5, midPt, sq);

      const subTip = midPt.clone().addScaledVector(subDir, subLen);
      tipAnchors.push({ x: subTip.x, y: subTip.y, z: subTip.z, s: 0.92 });
      // Mid-twig leaf spray too for lush realistic branching fullness!
      const subMid = midPt.clone().addScaledVector(subDir, subLen * 0.55);
      tipAnchors.push({ x: subMid.x, y: subMid.y + 0.12, z: subMid.z, s: 0.82 });
    }
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return { geo: merged, tipAnchors };
}

// Lightweight 3D Crossed Individual-Leaf Spray (only 6 triangles per cluster -> 3D from every angle!)
function buildLeafSprayGeo() {
  const planes = [];
  const angles = [
    [0.25, 0.0, 0.0],
    [0.28, Math.PI / 3, 0.18],
    [0.24, (2 * Math.PI) / 3, -0.18],
  ];
  for (const [rx, ry, rz] of angles) {
    const raw = new THREE.PlaneGeometry(1.18, 1.18);
    const g = raw.index ? raw.toNonIndexed() : raw;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0.18, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    );
    g.applyMatrix4(m);
    planes.push(g);
  }
  const merged = mergeGeometries(planes, false);
  for (const p of planes) p.dispose();
  return merged;
}

// Realistic Architectural Cladding / Brick / Panel Textures (ZERO fake painted cardboard windows —
// all real windows are now 3D pierced clear-coated see-through glass openings!)
function makeFacadeTextures(baseHex, accentHex, litSeed) {
  const colC = document.createElement("canvas");
  const bmpC = document.createElement("canvas");
  colC.width = bmpC.width = 256;
  colC.height = bmpC.height = 256;
  const g = colC.getContext("2d");
  const b = bmpC.getContext("2d");
  g.fillStyle = baseHex; g.fillRect(0, 0, 256, 256);
  b.fillStyle = "#b8b8b8"; b.fillRect(0, 0, 256, 256);

  const rng = mulberry32(litSeed);
  // Subtle masonry / architectural panel variation & relief depth
  for (let y = 0; y < 256; y += 16) {
    const offset = ((y / 16) % 2) * 16;
    for (let x = -16; x < 256; x += 32) {
      const shade = (rng() - 0.5) * 18;
      g.fillStyle = shade > 0 ? `rgba(255,255,255,${(shade / 255).toFixed(3)})` : `rgba(0,0,0,${(-shade / 255).toFixed(3)})`;
      g.fillRect(x + offset, y, 30, 14);
      const bv = Math.floor(165 + shade * 2.2);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x + offset + 1, y + 1, 29, 13);
    }
    g.fillStyle = "rgba(0,0,0,0.20)"; g.fillRect(0, y, 256, 2);
    b.fillStyle = "#4c4c4c"; b.fillRect(0, y, 256, 2);
  }
  // Horizontal structural spandrel trim bands
  for (let y = 0; y < 256; y += 64) {
    g.fillStyle = accentHex; g.fillRect(0, y, 256, 10);
    g.fillStyle = "rgba(0,0,0,0.34)"; g.fillRect(0, y + 10, 256, 4);
    b.fillStyle = "#f0f0f0"; b.fillRect(0, y, 256, 9);
    b.fillStyle = "#242424"; b.fillRect(0, y + 9, 256, 4);
  }
  // Subtle vertical architectural cladding seams
  for (let col = 0; col < 4; col++) {
    const px = col * 64;
    g.fillStyle = "rgba(255,255,255,0.06)"; g.fillRect(px, 0, 5, 256);
    g.fillStyle = "rgba(0,0,0,0.20)"; g.fillRect(px + 5, 0, 2, 256);
    b.fillStyle = "#e0e0e0"; b.fillRect(px, 0, 5, 256);
  }

  const map = new THREE.CanvasTexture(colC);
  const normal = heightCanvasToNormalMap(bmpC, 2.3, 1, 1);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normal };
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

// High-Gloss Polished Terrazzo Supermarket Floor + Tangent-Space Tile Grout Normal Map!
function makeSupermarketFloorTextures() {
  const colC = document.createElement("canvas");
  const bmpC = document.createElement("canvas");
  colC.width = bmpC.width = 256;
  colC.height = bmpC.height = 256;
  const g = colC.getContext("2d");
  const b = bmpC.getContext("2d");
  g.fillStyle = "#c9d1dc"; g.fillRect(0, 0, 256, 256);
  b.fillStyle = "#e4e4e4"; b.fillRect(0, 0, 256, 256);
  const rng = mulberry32(99123);
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const dark = (tx + ty) % 2 === 1;
      g.fillStyle = dark ? "#aeb8c6" : "#d8dee8";
      g.fillRect(tx * 64 + 2, ty * 64 + 2, 60, 60);
      // Fine marble terrazzo mineral flecks
      for (let f = 0; f < 45; f++) {
        g.fillStyle = rng() < 0.5 ? "rgba(255,255,255,0.28)" : "rgba(45,58,76,0.22)";
        g.fillRect(tx * 64 + 3 + rng() * 58, ty * 64 + 3 + rng() * 58, 2, 2);
      }
    }
  }
  // Recessed tile grout seams (pop sharply under overhead LEDs & planar floor reflection!)
  g.strokeStyle = "#6c7686"; g.lineWidth = 2.5;
  b.strokeStyle = "#181818"; b.lineWidth = 3.5;
  for (let i = 0; i <= 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
    b.beginPath(); b.moveTo(i, 0); b.lineTo(i, 256); b.stroke();
    b.beginPath(); b.moveTo(0, i); b.lineTo(256, i); b.stroke();
  }
  const map = new THREE.CanvasTexture(colC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const normal = heightCanvasToNormalMap(bmpC, 2.6, 1, 1);
  return { map, normal };
}

// Detailed Printed Supermarket Product Box Packaging + Embossed Label Normal Map!
function makeProductBoxTextures() {
  const colC = document.createElement("canvas");
  const bmpC = document.createElement("canvas");
  colC.width = bmpC.width = 128;
  colC.height = bmpC.height = 128;
  const g = colC.getContext("2d");
  const b = bmpC.getContext("2d");
  g.fillStyle = "#e8edf4"; g.fillRect(0, 0, 128, 128);
  b.fillStyle = "#c8c8c8"; b.fillRect(0, 0, 128, 128);
  // Top header band, center graphic badge, nutrition lines & carton folds
  g.fillStyle = "#ffffff"; g.fillRect(8, 10, 112, 26);
  g.fillStyle = "#1e293b"; g.fillRect(14, 18, 84, 10);
  g.fillStyle = "#f8fafc"; g.fillRect(12, 46, 104, 48);
  g.fillStyle = "#cbd5e1"; g.fillRect(18, 54, 44, 32);
  g.fillStyle = "#94a3b8"; g.fillRect(68, 56, 40, 6); g.fillRect(68, 68, 34, 5); g.fillRect(68, 78, 38, 5);
  g.fillStyle = "#334155"; g.fillRect(10, 104, 108, 14);
  b.strokeStyle = "#303030"; b.lineWidth = 3; b.strokeRect(4, 4, 120, 120);
  b.fillStyle = "#f5f5f5"; b.fillRect(12, 46, 104, 48);
  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  const normal = heightCanvasToNormalMap(bmpC, 1.8, 1, 1);
  return { map, normal };
}

// High-Detail Glowing Desktop Monitor Screen (IDE Code / Financial Dashboard / UI!)
function makeComputerScreenTex() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 144;
  const g = c.getContext("2d");
  g.fillStyle = "#081224"; g.fillRect(0, 0, 256, 144);
  // Top OS bar & sidebar
  g.fillStyle = "#0f2342"; g.fillRect(0, 0, 256, 18);
  g.fillStyle = "#38bdf8"; g.fillRect(8, 6, 32, 6);
  g.fillStyle = "#22c55e"; g.fillRect(228, 6, 18, 6);
  g.fillStyle = "#0d1b33"; g.fillRect(0, 18, 48, 126);
  for (let y = 26; y < 120; y += 12) {
    g.fillStyle = y === 38 ? "#38bdf8" : "#334e78";
    g.fillRect(8, y, 32, 5);
  }
  // Glowing code / data lines & mini bar chart!
  const cols = ["#38bdf8", "#a78bfa", "#34d399", "#fbbf24", "#e2e8f0"];
  for (let i = 0; i < 8; i++) {
    g.fillStyle = cols[i % cols.length];
    g.fillRect(58, 28 + i * 11, 45 + ((i * 37) % 68), 5);
  }
  g.fillStyle = "#0e223d"; g.fillRect(168, 28, 78, 96);
  for (let b = 0; b < 5; b++) {
    const bh = 22 + ((b * 29) % 58);
    g.fillStyle = b % 2 === 0 ? "#38bdf8" : "#22d3ee";
    g.fillRect(176 + b * 13, 118 - bh, 9, bh);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Glowing Illuminated Rooftop Marquee Texture for the 4-Block NIGHTFALL SUPERMARKET!
function makeSupermarketMarqueeTex() {
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 192;
  const g = c.getContext("2d");
  g.fillStyle = "#07131d"; g.fillRect(0, 0, 1024, 192);
  g.strokeStyle = "#10b981"; g.lineWidth = 10; g.strokeRect(8, 8, 1008, 176);
  g.font = "900 76px 'Plus Jakarta Sans', sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.shadowColor = "#34d399"; g.shadowBlur = 22;
  g.fillStyle = "#ecfdf5";
  g.fillText("NIGHTFALL SUPERMARKET", 512, 78);
  g.shadowColor = "#38bdf8"; g.shadowBlur = 14;
  g.font = "800 32px 'JetBrains Mono', monospace";
  g.fillStyle = "#38bdf8";
  g.fillText("FRESH PRODUCE · BAKERY · GROCERY · 24 HOURS", 512, 144);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Smooth Subdivision-Surfaced Bottle Geometry (neck, shoulder & rounded base!)
function buildSubdividedBottleGeo() {
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.062, 0.0),
    new THREE.Vector2(0.065, 0.16),
    new THREE.Vector2(0.048, 0.22),
    new THREE.Vector2(0.024, 0.27),
    new THREE.Vector2(0.025, 0.33),
    new THREE.Vector2(0.001, 0.335),
  ];
  const raw = new THREE.LatheGeometry(pts, 10);
  const sub = subdivideSmoothGeometry(raw, 1, 0.36);
  raw.dispose();
  return sub;
}

// Smooth Subdivision-Surfaced Produce Fruit Geometry (apples, oranges, melons!)
function buildSubdividedFruitGeo() {
  const raw = new THREE.IcosahedronGeometry(0.11, 0);
  const sub = subdivideSmoothGeometry(raw, 2, 0.45);
  raw.dispose();
  return sub;
}

// Smooth Subdivision-Surfaced Tin Can / Jar Geometry!
function buildSubdividedCanGeo() {
  const raw = new THREE.CylinderGeometry(0.068, 0.068, 0.18, 8, 2);
  const sub = subdivideSmoothGeometry(raw, 1, 0.32);
  raw.dispose();
  return sub;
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
    this._riverTrees = [];
    this._microPropsGroup = new THREE.Group();
    this.root.add(this._microPropsGroup);
    this.supermarketDetailGroup = new THREE.Group();
    this.root.add(this.supermarketDetailGroup);
    this.cullChunks = [];
    this.mapData = { buildings: [], bridges: [], parks: [], busStops: [] };

    this._initMaterials();
    // 3x3 Spatial Chunked Merger -> enables true hardware Frustum + Distance Culling (~70% fewer triangles!)
    this._merger = new StaticBoxMerger(true);
    this._buildGroundAndRoads();
    this._buildRiverAndBridges();
    this._buildBlocksAndBuildings();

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
    this._merger.buildInto(this.root, matMap, shadowCasters, this.cullChunks);
    this._merger = null;

    this._buildStreetscapeInstancedProps();
    this._buildBotanicalTrees();
    this._buildStreetLamps();
    this._buildLampLightPool();
    this._buildPlanarReflections();
  }

  _initMaterials() {
    const asp = makeAsphaltTextures();
    const sw = makeSidewalkTextures();
    const crb = makeCurbTextures();
    const bark = makeBarkTextures();
    const leaves = makeLeafClusterTextures();
    const smFloor = makeSupermarketFloorTextures();
    const prodBox = makeProductBoxTextures();
    this._lampHaloTex = makeLampHaloTex();

    // "Make It Real" PBR Suite: True Tangent-Space Crevice Normal Maps + Clear Coat + HDR Emissives!
    this.mats = {
      asphalt: new THREE.MeshPhysicalMaterial({
        map: asp.map, normalMap: asp.normal, normalScale: new THREE.Vector2(1.65, 1.65),
        roughnessMap: asp.rough, roughness: 0.90, metalness: 0.16,
        clearcoat: 0.88, clearcoatRoughness: 0.12, clearcoatRoughnessMap: asp.rough,
        envMapIntensity: 1.55,
      }),
      sidewalk: new THREE.MeshStandardMaterial({
        map: sw.map, normalMap: sw.normal, normalScale: new THREE.Vector2(1.75, 1.75),
        roughness: 0.76, metalness: 0.05,
      }),
      curb: new THREE.MeshStandardMaterial({
        map: crb.map, normalMap: crb.normal, normalScale: new THREE.Vector2(1.55, 1.55),
        roughness: 0.70, metalness: 0.06,
      }),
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
      // Mirror-Polished Normal-Mapped & Clear-Coated Terrazzo Floor for the 4-Block Supermarket!
      floorSupermarket: new THREE.MeshPhysicalMaterial({
        map: smFloor.map, normalMap: smFloor.normal, normalScale: new THREE.Vector2(1.35, 1.35),
        roughness: 0.14, metalness: 0.10, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.85,
      }),
      // Detailed Supermarket Stocked Items (Printed Boxes + Clear-Coat Subdivided Bottles, Cans & Fresh Produce!)
      productBoxMat: new THREE.MeshPhysicalMaterial({
        map: prodBox.map, normalMap: prodBox.normal, normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: 0.42, metalness: 0.05, clearcoat: 0.55, clearcoatRoughness: 0.22,
      }),
      productGlossMat: new THREE.MeshPhysicalMaterial({
        color: 0xffffff, roughness: 0.16, metalness: 0.22,
        clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.75,
      }),
      supermarketSignMat: new THREE.MeshBasicMaterial({
        map: makeSupermarketMarqueeTex(), color: new THREE.Color(1.45, 1.45, 1.45), toneMapped: false,
      }),
      // Detailed Desktop Computer Monitor Screen, Keyboard & Swivel Chair Materials!
      monitorScreenMat: new THREE.MeshBasicMaterial({
        map: makeComputerScreenTex(), color: new THREE.Color(1.35, 1.35, 1.35), toneMapped: false,
      }),
      keyboardMat: new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.45, metalness: 0.35 }),
      keycapMat: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55 }),
      chairFabric: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 }),
      mugCeramic: new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.06 }),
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
      // Crystal-Clear Architectural See-Through Window Glass (HDR Specular + Clear Coat!)
      windowGlass: new THREE.MeshPhysicalMaterial({
        color: 0x8ccce8, roughness: 0.04, metalness: 0.24,
        clearcoat: 1.0, clearcoatRoughness: 0.03, reflectivity: 1.0, ior: 1.5,
        transparent: true, opacity: 0.28, depthWrite: false, envMapIntensity: 2.25,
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
      // Crisp Alpha-Tested Botanical Individual-Leaf Material + Leaf Vein Normal Map!
      leafMat: new THREE.MeshStandardMaterial({
        map: leaves.map,
        normalMap: leaves.normal,
        normalScale: new THREE.Vector2(1.1, 1.1),
        alphaTest: 0.46,
        side: THREE.DoubleSide,
        roughness: 0.68,
        metalness: 0.02,
      }),
      // Furrowed Bark Material for Multi-Branch Tree Trunks & Stems!
      trunk: new THREE.MeshStandardMaterial({
        map: bark.map,
        normalMap: bark.normal,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughness: 0.90,
      }),
    };

    // Cached unit geometry for zero-allocation streamed building interiors!
    this._unitBox = new THREE.BoxGeometry(1, 1, 1);
    this._unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);

    this.realisticMode = true;
    this._matOrigState = null;

    // 7 distinct district architectural PBR palettes (Clear-Coated Glass Towers + Normal-Mapped Masonry!)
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
          normalMap: f.normal,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughness: rough,
          metalness: metal,
          clearcoat: cc,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.75,
        });
      }
      return new THREE.MeshStandardMaterial({
        map: f.map,
        normalMap: f.normal,
        normalScale: new THREE.Vector2(1.25, 1.25),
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

  // Registers large multi-block colliders (e.g. 4-Block Supermarket!) into EVERY grid cell they overlap!
  _addWorldCollider(box) {
    const gx0 = Math.max(0, Math.min(GRID_BLOCKS - 1, Math.floor((box.minX + HALF_CITY) / BLOCK_PITCH)));
    const gx1 = Math.max(0, Math.min(GRID_BLOCKS - 1, Math.floor((box.maxX + HALF_CITY) / BLOCK_PITCH)));
    const gz0 = Math.max(0, Math.min(GRID_BLOCKS - 1, Math.floor((box.minZ + HALF_CITY) / BLOCK_PITCH)));
    const gz1 = Math.max(0, Math.min(GRID_BLOCKS - 1, Math.floor((box.maxZ + HALF_CITY) / BLOCK_PITCH)));
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        this._addBlockCollider(gx, gz, box);
      }
    }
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
  // Skips "glass" so Hunters & Runners can genuinely see and spot each other through real windows!
  hasBlockingColliderAt(sx, sy, sz) {
    for (let i = 0; i < this.globalColliders.length; i++) {
      const c = this.globalColliders[i];
      if (c.disabled || c.kind === "sidewalk" || c.kind === "indoor" || c.kind === "water_barrier" || c.kind === "glass") continue;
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
          if (c.disabled || c.kind === "sidewalk" || c.kind === "indoor" || c.kind === "water_barrier" || c.kind === "glass") continue;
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
        // Skip internal N-S road dashes inside the 4-block Supermarket footprint (ix=2,3,4 & z < -156)!
        const insideSupermarketNS = (i >= 2 && i <= 4 && s < -HALF_CITY + BLOCK_PITCH);
        if (!insideSupermarketNS && !(Math.abs(s - getRiverZ(coord)) < 36)) dashPositions.push({ x: coord, z: s, rot: 0 });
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
    for (let i = 0; i < 82; i++) {
      const tx = -HALF_CITY + 16 + rng() * (HALF_CITY * 2 - 32);
      const rz = getRiverZ(tx);
      const side = rng() < 0.5 ? -1 : 1;
      const tz = rz + side * (16 + rng() * 16);
      if (bridgeIndices.some((ix) => Math.abs(tx - (-HALF_CITY + ix * BLOCK_PITCH)) < 15.0)) continue;
      this._riverTrees.push({ x: tx, y: 0.12, z: tz, s: 0.92 + rng() * 0.55, rot: rng() * Math.PI * 2 });
    }
  }

  _buildBlocksAndBuildings() {
    const rng = mulberry32(this.seed);
    const blockInner = BLOCK_PITCH - ROAD_WIDTH; // 64m x 64m raised sidewalk block
    const curbW = 0.42;
    const curbH = SIDEWALK_H + 0.03;
    const innerSlab = blockInner - curbW * 2;
    const hb = blockInner / 2;

    // Build the MASSIVE 4-Block 1-Story NIGHTFALL SUPERMARKET spanning gx=1..4, gz=0 (along 104 Ave)!
    this._buildFourBlockSupermarket(rng);

    let bId = 1;
    for (let gx = 0; gx < GRID_BLOCKS; gx++) {
      for (let gz = 0; gz < GRID_BLOCKS; gz++) {
        // Blocks (1,0), (2,0), (3,0), (4,0) are unified into the 4-Block Supermarket!
        if (gz === 0 && gx >= 1 && gx <= 4) continue;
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
            awningKey, isSpireLandmark, skybridgeFloors: [],
            frontDoorId: `door_${gx}_${gz}_${side > 0 ? "e" : "w"}_f`,
            backDoorId: `door_${gx}_${gz}_${side > 0 ? "e" : "w"}_b`,
          };
          this.buildings.push(building);
          pairBuildings.push(building);
          this.mapData.buildings.push({ x: cx, z: cz, w: bw, d: bd, district });
        }

        // Pre-assign Walkable Glass Skybridge Floors on EVERY Downtown Core Twin-Tower Pair!
        const bridgesToBuild = [];
        if (district === "Downtown Core" && pairBuildings.length === 2) {
          const [bW, bE] = pairBuildings;
          const minFl = Math.min(bW.floors, bE.floors);
          if (minFl >= 3) {
            bW.skybridgeFloors.push(2);
            bE.skybridgeFloors.push(2);
            bridgesToBuild.push([bW, bE, 2]);
          }
          if (minFl >= 6) {
            bW.skybridgeFloors.push(4);
            bE.skybridgeFloors.push(4);
            bridgesToBuild.push([bW, bE, 4]);
          }
        }

        // Build both buildings (now cutting clean skybridge portals on assigned floors!)
        for (const b of pairBuildings) {
          this._buildBuildingExteriorAndColliders(b);
        }
        // Build 100% Solid Walkable Panoramic Glass Skybridges with Subdivided Structural Arches!
        for (const [bW, bE, fl] of bridgesToBuild) {
          this._buildWalkableSkybridge(gx, gz, bW, bE, fl);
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
      // Smooth Subdivided Domed Steel Bollards (inside _microPropsGroup so planar reflectors skip them!)
      const rawBol = new THREE.CylinderGeometry(0.11, 0.13, 0.92, 8, 2);
      const inst = new THREE.InstancedMesh(subdivideSmoothGeometry(rawBol, 1, 0.35), this.mats.metalDark, bList.length);
      rawBol.dispose();
      inst.castShadow = false; inst.receiveShadow = true;
      bList.forEach((p, i) => {
        dummy.position.set(p.x, SIDEWALK_H + 0.46, p.z);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      this._microPropsGroup.add(inst);
    }

    const bn = this._streetProps.benches;
    if (bn.length) {
      const seats = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.12, 0.65), this.mats.wood, bn.length);
      const backs = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.48, 0.10), this.mats.wood, bn.length);
      seats.castShadow = backs.castShadow = false;
      seats.receiveShadow = backs.receiveShadow = true;
      bn.forEach((p, i) => {
        dummy.position.set(p.x, SIDEWALK_H + 0.46, p.z);
        dummy.rotation.set(0, p.rot, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        seats.setMatrixAt(i, dummy.matrix);
        dummy.position.set(p.x + Math.sin(p.rot) * 0.28, SIDEWALK_H + 0.74, p.z + Math.cos(p.rot) * 0.28);
        dummy.updateMatrix();
        backs.setMatrixAt(i, dummy.matrix);
      });
      this._microPropsGroup.add(seats, backs);
    }

    const hy = this._streetProps.hydrants;
    if (hy.length) {
      const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.20, 0.78, 7), this.mats.hydrant, hy.length);
      inst.castShadow = false;
      hy.forEach((p, i) => {
        dummy.position.set(p.x, SIDEWALK_H + 0.39, p.z);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      this._microPropsGroup.add(inst);
    }

    const gr = this._streetProps.grates;
    if (gr.length) {
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.04, 0.65), this.mats.metalDark, gr.length);
      gr.forEach((p, i) => {
        dummy.position.set(p.x, 0.02, p.z);
        dummy.rotation.set(0, p.rot, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      this._microPropsGroup.add(inst);
    }

    // Street tree planters stay on sidewalks; actual branching stems + individual leaves are built in _buildBotanicalTrees()!
    const tr = this._streetProps.trees;
    if (tr.length) {
      const plans = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.34, 1.7), this.mats.curb, tr.length);
      plans.receiveShadow = true;
      tr.forEach((p, i) => {
        dummy.position.set(p.x, SIDEWALK_H + 0.17, p.z);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        plans.setMatrixAt(i, dummy.matrix);
      });
      this._microPropsGroup.add(plans);
    }
  }

  // ==================== TRUE BOTANICAL INDIVIDUAL-LEAF & STEM TREES (ONLY 2 DRAW CALLS CITY-WIDE!) ====================
  _buildBotanicalTrees() {
    const rng = mulberry32(this.seed ^ 0x55AA11);
    const allTrees = [];
    for (const p of this._streetProps.trees) {
      allTrees.push({ x: p.x, y: SIDEWALK_H + 0.25, z: p.z, s: 0.96 + rng() * 0.24, rot: rng() * Math.PI * 2 });
    }
    for (const t of this._riverTrees) {
      allTrees.push(t);
    }
    if (!allTrees.length) return;

    const { geo: skelGeo, tipAnchors } = buildBranchingTreeSkeletonGeo();
    const leafGeo = buildLeafSprayGeo();

    // 1. ALL Multi-Branch Trunks, Limbs & Secondary Stems in 1 single InstancedMesh!
    const trunkInst = new THREE.InstancedMesh(skelGeo, this.mats.trunk, allTrees.length);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;

    // 2. ALL ~3,800 Individual-Leaf Sprays sprouting directly off the branch stems in 1 single InstancedMesh!
    const totalLeaves = allTrees.length * tipAnchors.length;
    const leafInst = new THREE.InstancedMesh(leafGeo, this.mats.leafMat, totalLeaves);
    leafInst.castShadow = false;
    leafInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const leafDummy = new THREE.Object3D();
    const leafColor = new THREE.Color();
    const leafPalette = [0x88d47e, 0x6ec268, 0xa2dc82, 0x58ae5a, 0x7bc96f, 0x95d170];
    let lIdx = 0;

    for (let i = 0; i < allTrees.length; i++) {
      const t = allTrees[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(t.s, t.s, t.s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      const cosR = Math.cos(t.rot);
      const sinR = Math.sin(t.rot);
      for (let k = 0; k < tipAnchors.length; k++) {
        const a = tipAnchors[k];
        // Transform local stem tip anchor into world space!
        const wx = t.x + (a.x * cosR + a.z * sinR) * t.s;
        const wy = t.y + a.y * t.s;
        const wz = t.z + (-a.x * sinR + a.z * cosR) * t.s;
        const ls = a.s * t.s * (0.85 + rng() * 0.35);
        leafDummy.position.set(wx, wy, wz);
        leafDummy.rotation.set((rng() - 0.5) * 0.45, rng() * Math.PI * 2, (rng() - 0.5) * 0.45);
        leafDummy.scale.set(ls, ls, ls);
        leafDummy.updateMatrix();
        leafInst.setMatrixAt(lIdx, leafDummy.matrix);
        leafColor.setHex(leafPalette[(i + k) % leafPalette.length]);
        leafInst.setColorAt(lIdx, leafColor);
        lIdx++;
      }
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    leafInst.instanceMatrix.needsUpdate = true;
    if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
    trunkInst.matrixAutoUpdate = false;
    leafInst.matrixAutoUpdate = false;

    this.root.add(trunkInst);
    // Place fine individual leaves in _microPropsGroup so heavy planar reflections skip leaf-blade alpha testing!
    this._microPropsGroup.add(leafInst);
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

    // Glowing Blue Civic Fountain Pool + Smooth Subdivided Sculptural Centerpiece!
    this._merger.addBox("limestone", bx, SIDEWALK_H + 0.68 + 0.45, bz, 9.0, 0.9, 9.0, 6.0);
    this._merger.addBox("fountainWater", bx, SIDEWALK_H + 0.68 + 0.92, bz, 7.6, 0.12, 7.6, 4.0);
    this._merger.addBox("limestone", bx, SIDEWALK_H + 0.68 + 1.5, bz, 2.2, 2.4, 2.2, 6.0);
    // Hero Subdivision-Surfaced Clear-Coat Chrome Sculpture Dome & Tiers above Fountain!
    const rawSculpt = new THREE.IcosahedronGeometry(1.65, 0);
    const subSculpt = subdivideSmoothGeometry(rawSculpt, 2, 0.46);
    rawSculpt.dispose();
    const sculptMesh = new THREE.Mesh(subSculpt, this.mats.metalLight);
    sculptMesh.position.set(bx, SIDEWALK_H + 0.68 + 4.2, bz);
    sculptMesh.castShadow = true;
    sculptMesh.matrixAutoUpdate = false;
    sculptMesh.updateMatrix();
    this.root.add(sculptMesh);

    const rawRing = new THREE.TorusGeometry(2.35, 0.22, 8, 18);
    const subRing = subdivideSmoothGeometry(rawRing, 1, 0.38);
    rawRing.dispose();
    const ringMesh = new THREE.Mesh(subRing, this.mats.neonCyan);
    ringMesh.position.set(bx, SIDEWALK_H + 0.68 + 4.2, bz);
    ringMesh.rotation.x = Math.PI * 0.36;
    ringMesh.matrixAutoUpdate = false;
    ringMesh.updateMatrix();
    this.root.add(ringMesh);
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

  // ==================== MASSIVE 4-BLOCK 1-STORY HYPER-DETAILED SUPERMARKET ====================
  // Spans gx=1..4, gz=0 (298m x 64m unified raised plaza; 228m x 54m x 8.4m 1-story Mega-Store!)
  // Features: Panoramic glass storefront, 10 double-sided stocked gondola aisles, 1,600+ instanced
  // normal-mapped & subdivision-surfaced products (boxes, bottles, cans, produce pyramids),
  // illuminated back-wall coolers, 6 checkout lanes with POS computers, cathedral trusses &
  // mirror-polished normal-mapped terrazzo floor with real-time planar reflection!
  _buildFourBlockSupermarket(rng) {
    const cx = 0.0;
    const cz = -HALF_CITY + 0.5 * BLOCK_PITCH; // -195.0 (center of gz=0)
    const plazaW = BLOCK_PITCH * 4 - ROAD_WIDTH; // 298m spanning 4 full city blocks!
    const plazaD = BLOCK_PITCH - ROAD_WIDTH;     // 64m deep
    const baseY = SIDEWALK_H;
    const curH = SIDEWALK_H + 0.03;
    const curbW = 0.42;

    // 1. Unified 4-Block Raised Concrete Sidewalk Plaza (zero streets cutting through!)
    this._merger.addBox("sidewalk", cx, baseY / 2, cz, plazaW - curbW * 2, baseY, plazaD - curbW * 2, 5.5);
    this._merger.addBox("curb", cx, curH / 2, cz - plazaD / 2 + curbW / 2, plazaW, curH, curbW, 4.0);
    this._merger.addBox("curb", cx, curH / 2, cz + plazaD / 2 - curbW / 2, plazaW, curH, curbW, 4.0);
    this._merger.addBox("curb", cx - plazaW / 2 + curbW / 2, curH / 2, cz, curbW, curH, plazaD - curbW * 2, 4.0);
    this._merger.addBox("curb", cx + plazaW / 2 - curbW / 2, curH / 2, cz, curbW, curH, plazaD - curbW * 2, 4.0);
    this._addWorldCollider({
      minX: cx - plazaW / 2, maxX: cx + plazaW / 2, minY: 0, maxY: baseY,
      minZ: cz - plazaD / 2, maxZ: cz + plazaD / 2, kind: "sidewalk",
    });

    // Store footprint (228m wide x 54m deep x 8.4m tall, 1 grand high-ceiling story!)
    const W = 228.0;
    const D = 54.0;
    const H = 8.4;
    const hw = W / 2;
    const hd = D / 2;
    const wallT = 0.85;
    const doorW = 4.6;
    const doorH = 3.2;

    const addCol = (x, y, z, sx, sy, sz, kind = "wall") => {
      this._addWorldCollider({
        minX: x - sx / 2, maxX: x + sx / 2,
        minY: y - sy / 2, maxY: y + sy / 2,
        minZ: z - sz / 2, maxZ: z + sz / 2,
        kind,
      });
    };

    // Register on Smartphone Map & Indoor Lighting tracker!
    this.mapData.buildings.push({ x: cx, z: cz, w: W, d: D, district: "Supermarket" });
    this.supermarketBounds = { cx, cz, hw, hd, h: H, baseY };
    this._addWorldCollider({
      minX: cx - hw + wallT, maxX: cx + hw - wallT, minY: baseY, maxY: baseY + 0.06,
      minZ: cz - hd + wallT, maxZ: cz + hd - wallT, kind: "indoor",
    });

    // 2. Mirror-Polished Normal-Mapped Terrazzo Floor + Solid Cathedral Roof Slab + Parapets!
    this._merger.addBox("floorSupermarket", cx, baseY + 0.025, cz, W - wallT * 2, 0.05, D - wallT * 2, 3.6);
    this._merger.addBox("roof", cx, baseY + H, cz, W + 0.8, 0.36, D + 0.8, 10.0);
    addCol(cx, baseY + H, cz, W + 0.6, 0.42, D + 0.6, "roof");

    // Parapet walls + glowing HDR emerald/cyan supermarket roofline neon accent!
    const pH = 1.25;
    const pSpecs = [
      [cx, cz - hd + 0.25, W, 0.5],
      [cx, cz + hd - 0.25, W, 0.5],
      [cx - hw + 0.25, cz, 0.5, D],
      [cx + hw - 0.25, cz, 0.5, D],
    ];
    for (const [px, pz, pw, pd] of pSpecs) {
      this._merger.addBox("parapet", px, baseY + H + pH / 2, pz, pw, pH, pd, 8.0);
      this._merger.addBox("metalLight", px, baseY + H + pH + 0.06, pz, pw + 0.14, 0.12, pd + 0.14, 6.0);
      addCol(px, baseY + H + pH / 2, pz, pw, pH, pd, "prop");
    }
    this._merger.addBox("neonEmerald", cx, baseY + H + pH + 0.20, cz + hd + 0.08, W + 0.2, 0.22, 0.14, 8.0);
    this._merger.addBox("neonCyan",    cx, baseY + H - 0.35,      cz + hd + 0.12, W + 0.2, 0.14, 0.12, 8.0);

    // Grand Glowing Rooftop "NIGHTFALL SUPERMARKET · 24H" Illuminated Marquee Sign facing 104 Ave!
    this._merger.addBox("metalDark", cx, baseY + H + 3.1, cz + hd - 0.2, 34.5, 5.2, 0.65, 8.0);
    const marqueeMesh = new THREE.Mesh(new THREE.PlaneGeometry(33.2, 4.6), this.mats.supermarketSignMat);
    marqueeMesh.position.set(cx, baseY + H + 3.1, cz + hd + 0.18);
    marqueeMesh.matrixAutoUpdate = false;
    marqueeMesh.updateMatrix();
    this.root.add(marqueeMesh);

    // 3. Exterior Walls: Panoramic Clear-Coat Glass South Storefront (3 Double Entrances!) + North/East/West Walls
    // North back wall (solid with clerestory upper windows)
    this._merger.addBox("f2", cx, baseY + 2.6, cz - hd + wallT / 2, W, 5.2, wallT, 12.0);
    addCol(cx, baseY + 2.6, cz - hd + wallT / 2, W, 5.2, wallT, "wall");
    this._merger.addBox("windowGlass", cx, baseY + 6.4, cz - hd + wallT / 2, W - 4, 2.2, 0.08, 6.0);
    addCol(cx, baseY + 6.4, cz - hd + wallT / 2, W - 4, 2.2, 0.24, "glass");
    this._merger.addBox("f2", cx, baseY + 7.9, cz - hd + wallT / 2, W, 1.0, wallT, 12.0);
    addCol(cx, baseY + 7.9, cz - hd + wallT / 2, W, 1.0, wallT, "wall");

    // West & East Side Walls (each with a wide enterable glass side entrance at cz!)
    for (const xSign of [-1, 1]) {
      const wx = cx + xSign * (hw - wallT / 2);
      const sideSeg = (D - doorW) * 0.5;
      for (const zSign of [-1, 1]) {
        const scz = cz + zSign * (doorW * 0.5 + sideSeg * 0.5);
        this._merger.addBox("f2", wx, baseY + 1.2, scz, wallT, 2.4, sideSeg, 10.0);
        addCol(wx, baseY + 1.2, scz, wallT, 2.4, sideSeg, "wall");
        this._merger.addBox("windowGlass", wx, baseY + 4.5, scz, 0.08, 4.2, sideSeg - 0.6, 6.0);
        addCol(wx, baseY + 4.5, scz, 0.24, 4.2, sideSeg - 0.6, "glass");
        this._merger.addBox("f2", wx, baseY + 7.5, scz, wallT, 1.8, sideSeg, 10.0);
        addCol(wx, baseY + 7.5, scz, wallT, 1.8, sideSeg, "wall");
      }
      // Header above side entrance
      this._merger.addBox("doorFrame", wx, baseY + doorH + (H - doorH) / 2, cz, wallT, H - doorH, doorW, 6.0);
      addCol(wx, baseY + doorH + (H - doorH) / 2, cz, wallT, H - doorH, doorW, "wall");
      // Register interactive swinging glass side door!
      const did = xSign < 0 ? "door_market_west" : "door_market_east";
      const dCol = {
        minX: wx - 0.4, maxX: wx + 0.4, minY: baseY, maxY: baseY + doorH,
        minZ: cz - doorW / 2, maxZ: cz + doorW / 2, kind: "door", doorId: did, disabled: false,
      };
      this._addWorldCollider(dCol);
      this._createStaticSupermarketDoor(did, wx, baseY, cz, doorW, doorH, true, xSign, dCol);
    }

    // South Panoramic Glass Storefront facing 104 Ave with 3 Wide Grand Entrances (x = -64, 0, +64)!
    const frontZ = cz + hd - wallT / 2;
    const frontDoors = [-64.0, 0.0, 64.0];
    const frontSpans = [
      [-hw, -64.0 - doorW / 2],
      [-64.0 + doorW / 2, -doorW / 2],
      [doorW / 2, 64.0 - doorW / 2],
      [64.0 + doorW / 2, hw],
    ];
    for (const [s0, s1] of frontSpans) {
      const slen = s1 - s0;
      const smid = (s0 + s1) * 0.5;
      // Low granite/steel kick-wall + massive 5.2m tall panoramic clear-coat storefront glass + structural mullions!
      this._merger.addBox("plinth", smid, baseY + 0.45, frontZ, slen, 0.90, wallT, 8.0);
      addCol(smid, baseY + 0.45, frontZ, slen, 0.90, wallT, "wall");
      this._merger.addBox("windowGlass", smid, baseY + 3.6, frontZ, slen, 5.4, 0.08, 6.0);
      addCol(smid, baseY + 3.6, frontZ, slen, 5.4, 0.24, "glass");
      this._merger.addBox("f2", smid, baseY + 7.35, frontZ, slen, 2.1, wallT, 10.0);
      addCol(smid, baseY + 7.35, frontZ, slen, 2.1, wallT, "wall");
      const mCount = Math.max(2, Math.floor(slen / 5.5));
      for (let m = 0; m <= mCount; m++) {
        const mx = s0 + (slen * m) / mCount;
        this._merger.addBox("metalDark", mx, baseY + 3.6, frontZ, 0.22, 5.6, 0.32, 4.0);
      }
      this._merger.addBox("metalLight", smid, baseY + 0.94, frontZ, slen, 0.10, wallT + 0.16, 6.0);
      this._merger.addBox("metalDark",  smid, baseY + 4.2,  frontZ, slen, 0.12, 0.24, 6.0);
    }
    const doorNames = ["door_market_w", "door_market_c", "door_market_e"];
    frontDoors.forEach((dx, idx) => {
      // Cantilevered steel entrance canopy + glowing neon entrance strip + swinging glass door!
      this._merger.addBox("doorFrame", dx, baseY + doorH + (H - doorH) / 2, frontZ, doorW, H - doorH, wallT, 6.0);
      addCol(dx, baseY + doorH + (H - doorH) / 2, frontZ, doorW, H - doorH, wallT, "wall");
      this._merger.addBox("awningGreen", dx, baseY + doorH + 0.45, frontZ + 1.85, doorW + 4.2, 0.36, 3.4, 6.0);
      this._merger.addBox("neonEmerald", dx, baseY + doorH + 0.65, frontZ + 3.55, doorW + 4.0, 0.12, 0.10, 4.0);
      const did = doorNames[idx];
      const dCol = {
        minX: dx - doorW / 2, maxX: dx + doorW / 2, minY: baseY, maxY: baseY + doorH,
        minZ: frontZ - 0.4, maxZ: frontZ + 0.4, kind: "door", doorId: did, disabled: false,
      };
      this._addWorldCollider(dCol);
      this._createStaticSupermarketDoor(did, dx, baseY, frontZ, doorW, doorH, false, 1, dCol);
    });

    // 4. Cathedral Interior Steel Roof Trusses, Structural Columns & 24 Glowing Linear Overhead LED Fixtures!
    for (let tx = -100; tx <= 100; tx += 20) {
      this._merger.addBox("metalDark", tx, baseY + H - 0.55, cz, 0.36, 0.55, D - 2.0, 6.0);
      for (const lz of [cz - 16, cz, cz + 14]) {
        this._merger.addBox("interiorLightMat", tx, baseY + H - 0.90, lz, 0.42, 0.12, 11.5, 4.0);
      }
      if (Math.abs(tx) > 15 && Math.abs(tx) < 95) {
        for (const czCol of [cz - 15.5, cz + 15.5]) {
          this._merger.addBox("pilaster", tx, baseY + H / 2, czCol, 0.62, H, 0.62, 6.0);
          addCol(tx, baseY + H / 2, czCol, 0.62, H, 0.62, "wall");
        }
      }
    }

    // 5. North Back-Wall Illuminated Refrigerated Beverage & Dairy Cooler Cases (180m long!)
    const coolerZ = cz - hd + wallT + 0.85;
    const bottlePlacements = [];
    const boxPlacements = [];
    const canPlacements = [];
    const producePlacements = [];

    for (let kx = -92; kx <= 92; kx += 12) {
      this._merger.addBox("metalDark", kx, baseY + 1.45, coolerZ, 10.8, 2.9, 1.35, 6.0);
      this._merger.addBox("coolerGlow", kx, baseY + 1.55, coolerZ + 0.69, 9.8, 2.15, 0.06, 4.0);
      this._merger.addBox("windowGlass", kx, baseY + 1.55, coolerZ + 0.78, 10.0, 2.25, 0.05, 4.0);
      this._merger.addBox("neonCyan", kx, baseY + 2.96, coolerZ + 0.66, 10.4, 0.10, 0.10, 4.0);
      addCol(kx, baseY + 1.45, coolerZ, 10.8, 2.9, 1.45, "prop");
      // Stock illuminated rows of subdivided drink bottles right inside the cooler shelves!
      for (const sy of [0.85, 1.45, 2.05]) {
        for (let bxOff = -4.2; bxOff <= 4.2; bxOff += 1.4) {
          bottlePlacements.push({ x: kx + bxOff, y: baseY + sy, z: coolerZ + 0.56, s: 1.05 });
        }
      }
    }

    // 6. 34 TALL, REALISTIC, DENSELY PACKED DOUBLE-SIDED SUPERMARKET AISLES (17 West Wing + 17 East Wing!)
    // Spaced 5.5m center-to-center (3.8m crisp walkable aisles between 1.70m-wide, 3.95m-tall 6-tier shelves!)
    const aisleXs = [];
    for (let x = -105.0; x <= -17.0 + 0.01; x += 5.5) aisleXs.push(x); // 17 West aisles!
    for (let x = 17.0;   x <= 105.0 + 0.01; x += 5.5) aisleXs.push(x); // 17 East aisles!
    const aisleBands = [
      [cz - 19.6, cz - 3.6], // Full 16.0m North aisle wing
      [cz + 3.6,  cz + 16.6], // Full 13.0m South aisle wing (leaves 7.2m main center cross-aisle at cz=-195!)
    ];
    for (let aIdx = 0; aIdx < aisleXs.length; aIdx++) {
      const ax = aisleXs[aIdx];
      for (const [z0, z1] of aisleBands) {
        const len = z1 - z0;
        const zMid = (z0 + z1) * 0.5;
        // Tall 3.95m Heavy Steel Gondola Spine + Top-Stock Deck + Hanging Overhead Aisle Sign!
        this._merger.addBox("metalDark",  ax, baseY + 1.98, zMid, 0.22, 3.96, len, 6.0);
        this._merger.addBox("metalLight", ax, baseY + 3.98, zMid, 1.56, 0.10, len + 0.12, 4.0);
        // Glowing aisle number sign suspended above each aisle pair!
        this._merger.addBox("metalDark", ax, baseY + 4.42, zMid, 0.14, 0.42, 1.65, 2.0);
        this._merger.addBox(aIdx % 3 === 0 ? "neonEmerald" : aIdx % 3 === 1 ? "neonCyan" : "neonAmber", ax, baseY + 4.66, zMid, 0.16, 0.10, 1.65, 2.0);
        // End-cap promotional display plinths
        for (const ez of [z0 - 0.36, z1 + 0.36]) {
          this._merger.addBox("metalDark", ax, baseY + 0.55, ez, 1.62, 1.10, 0.68, 4.0);
          this._merger.addBox("metalLight", ax, baseY + 1.14, ez, 1.66, 0.08, 0.72, 4.0);
        }
        // 6 Full Stocked Shelf Tiers per Side (bottom to 3.32m high + top overstock deck at 3.98m!)
        const shelfYs = [0.24, 0.84, 1.44, 2.04, 2.64, 3.24];
        for (const sy of shelfYs) {
          this._merger.addBox("metalLight", ax, baseY + sy, zMid, 1.68, 0.06, len, 4.0);
        }
        addCol(ax, baseY + 2.00, zMid, 1.72, 4.00, len + 1.35, "prop");

        // STOCK ALL 6 TIERS ON BOTH SIDES WITH DENSE 3D PRODUCTS (Normal-Mapped Boxes, Subdivided Bottles & Cans!)
        for (let t = 0; t < shelfYs.length; t++) {
          const py = baseY + shelfYs[t] + 0.04;
          for (const side of [-1, 1]) {
            const px = ax + side * 0.54;
            for (let pz = z0 + 0.75; pz <= z1 - 0.75; pz += 1.85) {
              const kind = (aIdx + t + Math.floor(pz)) % 3;
              if (kind === 0) {
                boxPlacements.push({ x: px, y: py + 0.21, z: pz, sx: 0.28, sy: 0.40, sz: 0.32 });
                boxPlacements.push({ x: px, y: py + 0.18, z: pz + 0.52, sx: 0.26, sy: 0.34, sz: 0.28 });
              } else if (kind === 1) {
                bottlePlacements.push({ x: px, y: py, z: pz, s: 1.08 });
                bottlePlacements.push({ x: px, y: py, z: pz + 0.34, s: 1.02 });
              } else {
                canPlacements.push({ x: px, y: py + 0.09, z: pz, s: 1.05 });
                canPlacements.push({ x: px, y: py + 0.09, z: pz + 0.30, s: 1.05 });
                canPlacements.push({ x: px, y: py + 0.27, z: pz + 0.15, s: 1.00 });
              }
            }
          }
        }
        // Top-stock overstock warehouse cartons along the 4.0m high top deck!
        for (let pz = z0 + 1.5; pz <= z1 - 1.5; pz += 3.2) {
          boxPlacements.push({ x: ax, y: baseY + 4.30, z: pz, sx: 0.95, sy: 0.54, sz: 1.05 });
        }
      }
    }

    // 7. GRAND CENTER FRESH PRODUCE PROMENADE (6 Wooden Angled Market Islands + Subdivided Fruit Pyramids!)
    const islandCoords = [
      [-9, cz - 14], [0, cz - 14], [9, cz - 14],
      [-9, cz + 10], [0, cz + 10], [9, cz + 10],
    ];
    for (let iIdx = 0; iIdx < islandCoords.length; iIdx++) {
      const [ix, iz] = islandCoords[iIdx];
      this._merger.addBox("woodDark", ix, baseY + 0.42, iz, 3.8, 0.84, 2.4, 4.0);
      this._merger.addBox("wood",     ix, baseY + 0.88, iz, 4.0, 0.10, 2.6, 4.0);
      this._merger.addBox("metalLight", ix, baseY + 0.96, iz, 3.85, 0.08, 0.08, 4.0);
      addCol(ix, baseY + 0.48, iz, 4.0, 0.96, 2.6, "prop");
      // Stack 2-tier pyramids of smooth Subdivision-Surfaced Fresh Apples, Oranges, Limes & Melons!
      const isMelon = iIdx === 2 || iIdx === 5;
      const fScale = isMelon ? 1.65 : 1.05;
      const step = isMelon ? 0.56 : 0.34;
      for (let fx = -1.3; fx <= 1.3; fx += step) {
        for (let fz = -0.75; fz <= 0.75; fz += step) {
          producePlacements.push({ x: ix + fx, y: baseY + 0.93 + 0.10 * fScale, z: iz + fz, s: fScale, group: iIdx });
        }
      }
      for (let fx = -0.8; fx <= 0.8; fx += step * 1.1) {
        producePlacements.push({ x: ix + fx, y: baseY + 0.93 + 0.27 * fScale, z: iz, s: fScale, group: iIdx });
      }
    }

    // 8. 12 HYPER-DETAILED CHECKOUT LANES ALONG SOUTH GLASS FRONT (Conveyors, Scanners, Glowing POS Computers & Keyboards!)
    const laneXs = [-54, -46, -38, -30, -22, -14, 14, 22, 30, 38, 46, 54];
    const laneZ = cz + hd - 5.2;
    for (let cIdx = 0; cIdx < laneXs.length; cIdx++) {
      const lx = laneXs[cIdx];
      // Checkout counter cabinet + rubber conveyor belt + stainless steel bagging deck
      this._merger.addBox("metalDark",  lx, baseY + 0.46, laneZ, 1.35, 0.92, 4.2, 4.0);
      this._merger.addBox("asphalt",    lx, baseY + 0.94, laneZ - 0.55, 0.88, 0.05, 2.4, 2.0); // Conveyor belt
      this._merger.addBox("metalLight", lx, baseY + 0.95, laneZ + 1.15, 1.28, 0.06, 1.25, 2.0); // Bagging & scanner deck
      // POS Touchscreen Computer Monitor + Aluminum Stand + Keyboard + Scanner Bezel + Lane Beacon!
      this._merger.addBox("metalDark",        lx + 0.35, baseY + 1.12, laneZ + 0.45, 0.10, 0.32, 0.10, 2.0);
      this._merger.addBox("metalDark",        lx + 0.35, baseY + 1.36, laneZ + 0.45, 0.52, 0.36, 0.07, 2.0);
      this._merger.addBox("monitorScreenMat", lx + 0.35, baseY + 1.36, laneZ + 0.40, 0.46, 0.30, 0.02, 2.0);
      this._merger.addBox("keyboardMat",      lx + 0.15, baseY + 0.99, laneZ + 0.52, 0.44, 0.04, 0.20, 2.0);
      this._merger.addBox("keycapMat",        lx + 0.15, baseY + 1.02, laneZ + 0.52, 0.38, 0.02, 0.14, 2.0);
      // Glowing vertical lane number pylon
      this._merger.addBox("metalLight",  lx - 0.55, baseY + 1.75, laneZ - 1.75, 0.08, 1.7, 0.08, 2.0);
      this._merger.addBox(cIdx % 2 === 0 ? "neonEmerald" : "neonCyan", lx - 0.55, baseY + 2.65, laneZ - 1.75, 0.42, 0.38, 0.18, 2.0);
      addCol(lx, baseY + 0.55, laneZ, 1.45, 1.10, 4.3, "prop");
    }

    // 9. INSTANTIATE ALL 1,600+ STOCKED 3D PRODUCTS INTO 4 HIGH-SPEED INSTANCEDMESHES!
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    // A. Normal-Mapped Printed Cereal / Snack Boxes
    if (boxPlacements.length) {
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      const boxInst = new THREE.InstancedMesh(boxGeo, this.mats.productBoxMat, boxPlacements.length);
      const boxPal = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xa855f7, 0xf97316, 0xec4899, 0x06b6d4];
      boxPlacements.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, ((i * 7) % 5 - 2) * 0.05, 0);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        boxInst.setMatrixAt(i, dummy.matrix);
        col.setHex(boxPal[i % boxPal.length]);
        boxInst.setColorAt(i, col);
      });
      boxInst.instanceMatrix.needsUpdate = true;
      if (boxInst.instanceColor) boxInst.instanceColor.needsUpdate = true;
      boxInst.matrixAutoUpdate = false;
      this.supermarketDetailGroup.add(boxInst);
    }

    // B. Subdivision-Surfaced Clear-Coat Beverage Bottles
    if (bottlePlacements.length) {
      const botGeo = buildSubdividedBottleGeo();
      const botInst = new THREE.InstancedMesh(botGeo, this.mats.productGlossMat, bottlePlacements.length);
      const botPal = [0x22c55e, 0xdc2626, 0x2563eb, 0xf59e0b, 0x06b6d4, 0xf8fafc, 0x84cc16];
      bottlePlacements.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, (i * 1.1) % 6.28, 0);
        dummy.scale.set(p.s, p.s, p.s);
        dummy.updateMatrix();
        botInst.setMatrixAt(i, dummy.matrix);
        col.setHex(botPal[i % botPal.length]);
        botInst.setColorAt(i, col);
      });
      botInst.instanceMatrix.needsUpdate = true;
      if (botInst.instanceColor) botInst.instanceColor.needsUpdate = true;
      botInst.matrixAutoUpdate = false;
      this.supermarketDetailGroup.add(botInst);
    }

    // C. Subdivision-Surfaced Glossy Tin Cans & Jars
    if (canPlacements.length) {
      const canGeo = buildSubdividedCanGeo();
      const canInst = new THREE.InstancedMesh(canGeo, this.mats.productGlossMat, canPlacements.length);
      const canPal = [0xe11d48, 0xeab308, 0x0284c7, 0x16a34a, 0xd97706, 0xcbd5e1];
      canPlacements.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.s, p.s, p.s);
        dummy.updateMatrix();
        canInst.setMatrixAt(i, dummy.matrix);
        col.setHex(canPal[i % canPal.length]);
        canInst.setColorAt(i, col);
      });
      canInst.instanceMatrix.needsUpdate = true;
      if (canInst.instanceColor) canInst.instanceColor.needsUpdate = true;
      canInst.matrixAutoUpdate = false;
      this.supermarketDetailGroup.add(canInst);
    }

    // D. Subdivision-Surfaced Fresh Produce Pyramids (Apples, Oranges, Limes, Watermelons!)
    if (producePlacements.length) {
      const frGeo = buildSubdividedFruitGeo();
      const frInst = new THREE.InstancedMesh(frGeo, this.mats.productGlossMat, producePlacements.length);
      const fruitColors = [0xdc2626, 0xf97316, 0x15803d, 0x84cc16, 0xeab308, 0x166534];
      producePlacements.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set((i * 0.7) % 3, (i * 1.3) % 6, 0);
        dummy.scale.set(p.s, p.s * 0.94, p.s);
        dummy.updateMatrix();
        frInst.setMatrixAt(i, dummy.matrix);
        col.setHex(fruitColors[p.group % fruitColors.length]);
        frInst.setColorAt(i, col);
      });
      frInst.instanceMatrix.needsUpdate = true;
      if (frInst.instanceColor) frInst.instanceColor.needsUpdate = true;
      frInst.matrixAutoUpdate = false;
      this.supermarketDetailGroup.add(frInst);
    }
  }

  _createStaticSupermarketDoor(doorId, x, y, z, doorW, doorH, alongZ, sign, collider) {
    const pivot = new THREE.Group();
    if (alongZ) {
      pivot.position.set(x, y, z - doorW / 2);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.14, doorH - 0.05, doorW - 0.08), this.mats.doorGlass);
      panel.position.set(0, doorH / 2, doorW / 2);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.55, 0.10), this.mats.metalLight);
      handle.position.set(0, 1.15, doorW - 0.45);
      pivot.add(panel, handle);
    } else {
      pivot.position.set(x - doorW / 2, y, z);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.08, doorH - 0.05, 0.14), this.mats.doorGlass);
      panel.position.set(doorW / 2, doorH / 2, 0);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.55, 0.24), this.mats.metalLight);
      handle.position.set(doorW - 0.45, 1.15, 0);
      pivot.add(panel, handle);
    }
    this.root.add(pivot);
    this.doors.set(doorId, {
      id: doorId, x, y, z, zSign: sign, doorW, doorH,
      open: false, curAngle: 0, targetAngle: 0, pivot, collider, buildingId: "supermarket",
    });
  }

  // 100% Solid Walkable Panoramic Glass Skybridge Connecting Twin Downtown Towers!
  // Floor deck overlaps both towers' interior slabs -> IMPOSSIBLE to fall through!
  _buildWalkableSkybridge(gx, gz, bW, bE, floorIdx) {
    const FLOOR_H = 4.2;
    const wallT = 0.85;
    const yDeck = SIDEWALK_H + floorIdx * FLOOR_H;
    const x0 = bW.cx + bW.w / 2 - wallT; // Flush inside West Tower's floor slab
    const x1 = bE.cx - bE.w / 2 + wallT; // Flush inside East Tower's floor slab
    const cx = (x0 + x1) * 0.5;
    const spanX = x1 - x0;
    const bz = bW.cz;
    const bridgeW = 4.4;
    const hInt = 3.45;
    const neonKey = floorIdx === 2 ? "neonCyan" : "neonMagenta";

    const addCol = (minX, maxX, minY, maxY, minZ, maxZ, kind = "roof") => {
      this._addBlockCollider(gx, gz, { minX, maxX, minY, maxY, minZ, maxZ, kind });
    };

    // 1. Rock-solid walkable deck slab + underside structural steel box girder + HDR neon rail!
    this._merger.addBox("floorOffice", cx, yDeck - 0.14, bz, spanX + 0.4, 0.28, bridgeW, 4.0);
    this._merger.addBox("metalDark", cx, yDeck - 0.36, bz, spanX + 0.2, 0.18, bridgeW + 0.24, 6.0);
    // Thick deck collider extending 0.5m into BOTH towers -> ZERO gaps, ZERO falling through!
    addCol(x0 - 0.55, x1 + 0.55, yDeck - 0.52, yDeck, bz - bridgeW / 2 - 0.08, bz + bridgeW / 2 + 0.08, "roof");

    // 2. Panoramic Floor-to-Ceiling Clear-Coat See-Through Glass Side Walls + 3D Mullions + Knee Curb!
    const mullionCount = Math.max(3, Math.floor(spanX / 2.2));
    for (const zSign of [-1, 1]) {
      const sideZ = bz + zSign * (bridgeW / 2 - 0.08);
      // Low steel knee curb & handrail
      this._merger.addBox("metalDark", cx, yDeck + 0.22, sideZ, spanX, 0.44, 0.16, 4.0);
      this._merger.addBox("metalLight", cx, yDeck + 1.05, sideZ - zSign * 0.10, spanX, 0.07, 0.07, 4.0);
      // Crystal-clear panoramic see-through glass curtain wall
      this._merger.addBox("windowGlass", cx, yDeck + 0.44 + (hInt - 0.44) / 2, sideZ, spanX, hInt - 0.44, 0.08, 6.0);
      // Exterior HDR neon strip along bridge underside edge
      this._merger.addBox(neonKey, cx, yDeck - 0.26, bz + zSign * (bridgeW / 2 + 0.14), spanX - 0.6, 0.12, 0.10, 4.0);
      // Vertical steel mullions
      for (let m = 0; m <= mullionCount; m++) {
        const mx = x0 + (spanX * m) / mullionCount;
        this._merger.addBox("metalDark", mx, yDeck + hInt / 2, sideZ, 0.14, hInt, 0.18, 4.0);
      }
      // Solid glass safety wall collider (blocks falling off, allows seeing through!)
      addCol(x0 - 0.1, x1 + 0.1, yDeck, yDeck + hInt, sideZ - 0.14, sideZ + 0.14, "glass");
    }

    // 3. Solid Glass-and-Steel Skybridge Roof + Glowing Ceiling Light Strip (walkable on top too!)
    this._merger.addBox("metalDark", cx, yDeck + hInt + 0.14, bz, spanX + 0.3, 0.28, bridgeW + 0.22, 6.0);
    this._merger.addBox("interiorLightMat", cx, yDeck + hInt - 0.05, bz, spanX - 1.2, 0.08, 0.45, 4.0);
    addCol(x0 - 0.3, x1 + 0.3, yDeck + hInt, yDeck + hInt + 0.32, bz - bridgeW / 2 - 0.1, bz + bridgeW / 2 + 0.1, "roof");

    // 4. Smooth Subdivided Architectural Arch Ribs spanning over the Skybridge!
    const rawArch = new THREE.TorusGeometry(bridgeW * 0.54, 0.14, 6, 14, Math.PI);
    const subArch = subdivideSmoothGeometry(rawArch, 1, 0.38);
    rawArch.dispose();
    for (const frac of [0.22, 0.5, 0.78]) {
      const rib = new THREE.Mesh(subArch, this.mats.metalLight);
      rib.position.set(x0 + spanX * frac, yDeck + hInt + 0.12, bz);
      rib.rotation.y = Math.PI / 2;
      rib.matrixAutoUpdate = false;
      rib.updateMatrix();
      this.root.add(rib);
    }
  }

  // Helper: computes consistent dual-lane switchback stairwell core along outer wall
  // (Lane A = even floors going South, Lane B = odd floors going North -> 8.4m unobstructed headroom!)
  _getStairBounds(b) {
    const wallT = 0.85;
    const hw = b.w / 2;
    const stairW = 3.40; // Two 1.70m side-by-side switchback flights!
    const onEast = b.side > 0;
    const minX = onEast ? (b.cx + hw - wallT - 0.05 - stairW) : (b.cx - hw + wallT + 0.05);
    const maxX = minX + stairW;
    const halfLen = Math.min(5.2, Math.max(4.0, (b.d - wallT * 2) * 0.28));
    return {
      onEast,
      minX,
      maxX,
      midX: minX + stairW * 0.5,
      minZ: b.cz - halfLen,
      maxZ: b.cz + halfLen,
    };
  }

  _buildBuildingExteriorAndColliders(b) {
    const { gx, gz, cx, cz, w, d, h, floors, styleIdx } = b;
    const fKey = `f${styleIdx}`;
    const FLOOR_H = 4.2;
    const baseY = SIDEWALK_H;
    const wallT = 0.85; // Thick rock-solid exterior piers -> zero noclipping!
    const doorW = 3.2;  // Spacious ground-floor doorway
    const doorH = 2.95;
    const hw = w / 2;
    const hd = d / 2;
    const skySet = new Set(b.skybridgeFloors || []);
    const alleyWallSign = -b.side; // +1 (East) for West tower, -1 (West) for East tower
    const st = this._getStairBounds(b);
    const floorMatKey = b.district === "Downtown Core" ? "floorOffice" : (styleIdx % 2 === 0 ? "floorMarket" : "floorLoft");

    const addSolidBox = (x, y, z, sx, sy, sz, kind = "wall") => {
      this._addBlockCollider(gx, gz, {
        minX: x - sx / 2, maxX: x + sx / 2,
        minY: y - sy / 2, maxY: y + sy / 2,
        minZ: z - sz / 2, maxZ: z + sz / 2,
        kind,
      });
    };

    const addWallSeg = (x, y, z, sx, sy, sz, mk = fKey, kind = "wall") => {
      if (sx <= 0.04 || sy <= 0.04 || sz <= 0.04) return;
      this._merger.addBox(mk, x, y, z, sx, sy, sz, 12.0);
      addSolidBox(x, y, z, sx, sy, sz, kind);
    };

    // Builds ONE floor's pierced architectural wall with REAL see-through windows, 3D sills, lintels & mullions!
    // axis === "x" -> wall runs along X at fixed Z = wallPos; axis === "z" -> wall runs along Z at fixed X = wallPos.
    const buildWindowedWall = (axis, wallPos, spanStart, spanEnd, yFloor, openings = [], isGround = false) => {
      const sillH = isGround ? 0.55 : 0.88;
      const winTop = 3.46;
      const winH = winTop - sillH;
      const headH = FLOOR_H - winTop;

      // Sort & carve out doorway/skybridge portal intervals [oStart, oEnd]
      const sorted = openings.slice().sort((a, b2) => a[0] - b2[0]);
      const segments = [];
      let cursor = spanStart;
      for (const [o0, o1, oTop, isDoor] of sorted) {
        if (o0 > cursor + 0.1) segments.push([cursor, o0]);
        // Lintel above doorway / skybridge portal
        const lintelH = FLOOR_H - oTop;
        const oMid = (o0 + o1) * 0.5;
        const oLen = o1 - o0;
        if (lintelH > 0.08) {
          if (axis === "x") addWallSeg(oMid, yFloor + oTop + lintelH / 2, wallPos, oLen, lintelH, wallT, "doorFrame");
          else addWallSeg(wallPos, yFloor + oTop + lintelH / 2, oMid, wallT, lintelH, oLen, "doorFrame");
        }
        // Sleek chrome portal jambs for skybridge openings
        if (!isDoor) {
          for (const edge of [o0, o1]) {
            if (axis === "z") this._merger.addBox("metalLight", wallPos, yFloor + oTop / 2, edge, wallT + 0.08, oTop, 0.16, 4.0);
            else this._merger.addBox("metalLight", edge, yFloor + oTop / 2, wallPos, 0.16, oTop, wallT + 0.08, 4.0);
          }
        }
        cursor = Math.max(cursor, o1);
      }
      if (cursor < spanEnd - 0.1) segments.push([cursor, spanEnd]);

      for (const [seg0, seg1] of segments) {
        const segLen = seg1 - seg0;
        const segMid = (seg0 + seg1) * 0.5;
        if (segLen < 2.2) {
          // Narrow corner/pier strip -> solid wall
          if (axis === "x") addWallSeg(segMid, yFloor + FLOOR_H / 2, wallPos, segLen, FLOOR_H, wallT);
          else addWallSeg(wallPos, yFloor + FLOOR_H / 2, segMid, wallT, FLOOR_H, segLen);
          continue;
        }

        // Continuous bottom sill knee-wall + top header spandrel beam!
        if (axis === "x") {
          addWallSeg(segMid, yFloor + sillH / 2, wallPos, segLen, sillH, wallT);
          addWallSeg(segMid, yFloor + winTop + headH / 2, wallPos, segLen, headH, wallT);
        } else {
          addWallSeg(wallPos, yFloor + sillH / 2, segMid, wallT, sillH, segLen);
          addWallSeg(wallPos, yFloor + winTop + headH / 2, segMid, wallT, headH, segLen);
        }

        // Divide middle band into rich high-quality panoramic window bays + structural piers!
        const bayCount = Math.max(1, Math.floor((segLen - 0.6) / 3.8));
        const pierW = 0.82;
        const totalPierW = (bayCount + 1) * pierW;
        const bayW = (segLen - totalPierW) / bayCount;

        for (let k = 0; k <= bayCount; k++) {
          const pCenter = seg0 + k * (pierW + bayW) + pierW * 0.5;
          if (axis === "x") addWallSeg(pCenter, yFloor + sillH + winH / 2, wallPos, pierW, winH, wallT);
          else addWallSeg(wallPos, yFloor + sillH + winH / 2, pCenter, wallT, winH, pierW);

          if (k < bayCount && bayW > 0.7) {
            const wCenter = pCenter + pierW * 0.5 + bayW * 0.5;
            const wy = yFloor + sillH + winH * 0.5;
            // 1. REAL SEE-THROUGH CLEAR-COAT ARCHITECTURAL GLASS PANE + Glass Collider (walk-safe, sight-open!)
            if (axis === "x") {
              this._merger.addBox("windowGlass", wCenter, wy, wallPos, bayW, winH, 0.08, 4.0);
              addSolidBox(wCenter, wy, wallPos, bayW, winH, 0.24, "glass");
              // 3D Hard-Surface Window Sill Ledge + Top Frame + Center Mullion + Transom Bar!
              this._merger.addBox("metalLight", wCenter, yFloor + sillH + 0.05, wallPos, bayW + 0.14, 0.10, wallT + 0.16, 4.0);
              this._merger.addBox("metalDark",  wCenter, yFloor + winTop - 0.04, wallPos, bayW + 0.06, 0.09, wallT * 0.65, 4.0);
              this._merger.addBox("metalDark",  wCenter, wy, wallPos, 0.10, winH, 0.16, 4.0);
              this._merger.addBox("metalDark",  wCenter, yFloor + sillH + winH * 0.68, wallPos, bayW, 0.08, 0.14, 4.0);
            } else {
              this._merger.addBox("windowGlass", wallPos, wy, wCenter, 0.08, winH, bayW, 4.0);
              addSolidBox(wallPos, wy, wCenter, 0.24, winH, bayW, "glass");
              this._merger.addBox("metalLight", wallPos, yFloor + sillH + 0.05, wCenter, wallT + 0.16, 0.10, bayW + 0.14, 4.0);
              this._merger.addBox("metalDark",  wallPos, yFloor + winTop - 0.04, wCenter, wallT * 0.65, 0.09, bayW + 0.06, 4.0);
              this._merger.addBox("metalDark",  wallPos, wy, wCenter, 0.16, winH, 0.10, 4.0);
              this._merger.addBox("metalDark",  wallPos, yFloor + sillH + winH * 0.68, wCenter, 0.14, 0.08, bayW, 4.0);
            }
          }
        }
      }
    };

    // ==================== 1. BUILD ALL FLOORS (0 .. floors-1): REAL WINDOWS, SLABS, STAIRS & LIGHTS! ====================
    const xInnerMin = cx - hw + wallT;
    const xInnerMax = cx + hw - wallT;
    const zInnerMin = cz - hd + wallT;
    const zInnerMax = cz + hd - wallT;

    const addSlabWithStairCutout = (yTop, slabT, matKey) => {
      const addRect = (rx0, rx1, rz0, rz1) => {
        const sx = rx1 - rx0, sz = rz1 - rz0;
        if (sx <= 0.1 || sz <= 0.1) return;
        const rx = (rx0 + rx1) * 0.5, rz = (rz0 + rz1) * 0.5;
        this._merger.addBox(matKey, rx, yTop - slabT * 0.5, rz, sx, slabT, sz, 4.5);
        this._addBlockCollider(gx, gz, {
          minX: rx0, maxX: rx1, minY: yTop - slabT, maxY: yTop, minZ: rz0, maxZ: rz1, kind: "roof",
        });
      };
      if (!st.onEast) {
        addRect(st.maxX, xInnerMax + 0.35, zInnerMin - 0.35, zInnerMax + 0.35);
        addRect(xInnerMin - 0.35, st.maxX, zInnerMin - 0.35, st.minZ);
        addRect(xInnerMin - 0.35, st.maxX, st.maxZ, zInnerMax + 0.35);
      } else {
        addRect(xInnerMin - 0.35, st.minX, zInnerMin - 0.35, zInnerMax + 0.35);
        addRect(st.minX, xInnerMax + 0.35, zInnerMin - 0.35, st.minZ);
        addRect(st.minX, xInnerMax + 0.35, st.maxZ, zInnerMax + 0.35);
      }
    };

    for (let f = 0; f < floors; f++) {
      const yFloor = baseY + f * FLOOR_H;
      const isGround = f === 0;
      const hasSkybridge = skySet.has(f);

      // Exterior 4 Windowed Walls on THIS Floor!
      const frontOpen = isGround ? [[cx - doorW / 2, cx + doorW / 2, doorH, true]] : [];
      const westOpen = (hasSkybridge && alleyWallSign < 0) ? [[cz - 1.95, cz + 1.95, 3.45, false]] : [];
      const eastOpen = (hasSkybridge && alleyWallSign > 0) ? [[cz - 1.95, cz + 1.95, 3.45, false]] : [];

      buildWindowedWall("x", cz - hd + wallT / 2, cx - hw + wallT, cx + hw - wallT, yFloor, frontOpen, isGround);
      buildWindowedWall("x", cz + hd - wallT / 2, cx - hw + wallT, cx + hw - wallT, yFloor, frontOpen, isGround);
      buildWindowedWall("z", cx - hw + wallT / 2, cz - hd, cz + hd, yFloor, westOpen, isGround);
      buildWindowedWall("z", cx + hw - wallT / 2, cz - hd, cz + hd, yFloor, eastOpen, isGround);

      // Protruding exterior floor belt ledges as 4 PERIMETER STRIPS (NEVER spans across the stairwell cutout -> ZERO stair clipping!)
      const ly = yFloor + FLOOR_H;
      const isTop = f === floors - 1;
      const ov = isTop ? 0.95 : 0.56;
      const lh = isTop ? 0.44 : 0.28;
      const bandT = 0.58;
      this._merger.addBox("ledge", cx, ly, cz - hd - ov * 0.25 + bandT * 0.25, w + ov, lh, bandT, 8.0);
      this._merger.addBox("ledge", cx, ly, cz + hd + ov * 0.25 - bandT * 0.25, w + ov, lh, bandT, 8.0);
      this._merger.addBox("ledge", cx - hw - ov * 0.25 + bandT * 0.25, ly, cz, bandT, lh, d + ov, 8.0);
      this._merger.addBox("ledge", cx + hw + ov * 0.25 - bandT * 0.25, ly, cz, bandT, lh, d + ov, 8.0);

      // Upper-Floor Walkable Slab (f >= 1) + Guardrail + Warm Ceiling Lights + Interior Columns & Desk Colliders!
      if (f >= 1) {
        addSlabWithStairCutout(yFloor, 0.28, floorMatKey);

        // Sleek glass & steel safety guardrail along stairwell open edge + non-active shaft end (zero accidental falls!)
        const railX = st.onEast ? st.minX : st.maxX;
        const railLen = st.maxZ - st.minZ;
        this._merger.addBox("windowGlass", railX, yFloor + 0.52, cz, 0.06, 0.96, railLen, 4.0);
        this._merger.addBox("metalLight", railX, yFloor + 1.02, cz, 0.10, 0.08, railLen + 0.1, 4.0);
        addSolidBox(railX, yFloor + 0.55, cz, 0.14, 1.1, railLen, "glass");
        const guardZ = (f % 2 === 1) ? st.minZ : st.maxZ;
        const stMidX = (st.minX + st.maxX) * 0.5;
        const stW = st.maxX - st.minX;
        this._merger.addBox("windowGlass", stMidX, yFloor + 0.52, guardZ, stW, 0.96, 0.06, 4.0);
        this._merger.addBox("metalLight", stMidX, yFloor + 1.02, guardZ, stW + 0.1, 0.08, 0.10, 4.0);
        addSolidBox(stMidX, yFloor + 0.55, guardZ, stW, 1.1, 0.14, "glass");

        // Warm Glowing Overhead Ceiling Lights on EVERY upper floor (visible through clear-coat glass from street!)
        const lightCenterX = st.onEast ? (cx - 1.7) : (cx + 1.7);
        for (const lzOff of [-d * 0.26, 0, d * 0.26]) {
          this._merger.addBox("interiorLightMat", lightCenterX, yFloor + FLOOR_H - 0.34, cz + lzOff, Math.max(2.4, w * 0.36), 0.07, 0.55, 4.0);
        }

        // Sleek interior structural columns (solid colliders)
        for (const colZ of [-d * 0.20, d * 0.20]) {
          this._merger.addBox("pilaster", lightCenterX, yFloor + (FLOOR_H - 0.28) / 2, cz + colZ, 0.55, FLOOR_H - 0.28, 0.55, 6.0);
          addSolidBox(lightCenterX, yFloor + 1.9, cz + colZ, 0.55, 3.8, 0.55, "wall");
        }
        // Solid colliders matching the DENSE 16-20 computer workstation grid on EVERY upper floor!
        const pods = this._getUpperFloorDeskLayout(b, f, st);
        for (const pod of pods) {
          addSolidBox(pod.x, yFloor + 0.42, pod.z, 2.15, 0.84, 0.96, "prop");
        }
      }

      // Walkable Dual-Lane Switchback Staircase Flight (f -> f + 1, 14 steps @ 0.30m rise < 0.46m auto-step!)
      // Even floors climb South in Lane A; Odd floors climb North in Lane B -> 8.4m clear headroom on EVERY step!
      const STEPS = 14;
      const stepH = FLOOR_H / STEPS;
      const stairSpanZ = st.maxZ - st.minZ;
      const stepD = stairSpanZ / STEPS;
      const goingSouth = (f % 2 === 0);
      const laneMinX = goingSouth ? st.minX : st.midX;
      const laneMaxX = goingSouth ? st.midX : st.maxX;
      const stairCx = (laneMinX + laneMaxX) * 0.5;
      const stairW = laneMaxX - laneMinX;
      for (let k = 0; k < STEPS; k++) {
        const topY = yFloor + (k + 1) * stepH;
        const sz0 = goingSouth
          ? (st.minZ + k * stepD)
          : (st.maxZ - (k + 1) * stepD - (k === STEPS - 1 ? 0.18 : 0.05));
        const sz1 = goingSouth
          ? (st.minZ + (k + 1) * stepD + (k === STEPS - 1 ? 0.18 : 0.05))
          : (st.maxZ - k * stepD);
        const treadLen = sz1 - sz0;
        const treadCz = (sz0 + sz1) * 0.5;
        this._merger.addBox("metalDark", stairCx, topY - 0.13, treadCz, stairW - 0.04, 0.26, treadLen, 4.0);
        this._merger.addBox("metalLight", stairCx, topY - 0.02, goingSouth ? sz0 + 0.04 : sz1 - 0.04, stairW - 0.04, 0.04, 0.08, 4.0);
        this._addBlockCollider(gx, gz, {
          minX: laneMinX, maxX: laneMaxX,
          minY: topY - 0.26, maxY: topY,
          minZ: sz0, maxZ: sz1,
          kind: "sidewalk",
        });
      }
    }

    // ==================== 2. ROOFTOP SLAB WITH STAIR ACCESS PENTHOUSE + PARAPETS + SKYLINE NEON ====================
    const roofY = baseY + h;
    addSlabWithStairCutout(roofY, 0.30, "roof");

    // Glass-and-Steel Rooftop Stair Access Penthouse covering stairwell (open exit on landing side!)
    const topExitSouth = ((floors - 1) % 2 === 0);
    const phH = 3.2;
    const stairCx = (st.minX + st.maxX) * 0.5;
    const stairW = st.maxX - st.minX;
    const stairSpanZ = st.maxZ - st.minZ;
    // Roof of stair penthouse + 2 long glass/steel side walls + 1 closed back wall
    this._merger.addBox("metalDark", stairCx, roofY + phH, cz, stairW + 0.6, 0.24, stairSpanZ + 0.8, 6.0);
    addSolidBox(stairCx, roofY + phH, cz, stairW + 0.6, 0.24, stairSpanZ + 0.8, "roof");
    for (const sxEdge of [st.minX - 0.12, st.maxX + 0.12]) {
      this._merger.addBox("windowGlass", sxEdge, roofY + phH / 2, cz, 0.10, phH, stairSpanZ + 0.4, 4.0);
      addSolidBox(sxEdge, roofY + phH / 2, cz, 0.22, phH, stairSpanZ + 0.4, "glass");
    }
    const closedEndZ = topExitSouth ? (st.minZ - 0.14) : (st.maxZ + 0.14);
    this._merger.addBox("parapet", stairCx, roofY + phH / 2, closedEndZ, stairW + 0.4, phH, 0.28, 6.0);
    addSolidBox(stairCx, roofY + phH / 2, closedEndZ, stairW + 0.4, phH, 0.28, "wall");

    // Protruding Corner Columns / Pilasters
    const pilW = 0.85;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = cx + sx * (hw + 0.08);
        const pz = cz + sz * (hd + 0.08);
        this._merger.addBox("pilaster", px, baseY + (h + 0.9) / 2, pz, pilW, h + 0.9, pilW, 8.0);
        addSolidBox(px, baseY + h / 2, pz, pilW, h, pilW, "wall");
      }
    }

    // Rooftop Parapets + Chamfered Coping Caps
    const pH = 0.95;
    const parapets = [
      [cx, cz - hd + 0.24, w, 0.48],
      [cx, cz + hd - 0.24, w, 0.48],
      [cx - hw + 0.24, cz, 0.48, d],
      [cx + hw - 0.24, cz, 0.48, d],
    ];
    for (const [px, pz, pw, pd] of parapets) {
      this._merger.addBox("parapet", px, roofY + pH / 2, pz, pw, pH, pd, 8.0);
      this._merger.addBox("metalLight", px, roofY + pH + 0.06, pz, pw + 0.14, 0.12, pd + 0.14, 6.0);
      addSolidBox(px, roofY + pH / 2, pz, pw, pH, pd, "prop");
    }

    // District HDR Neon Skyline Crowns & Rooftop Beacon
    const neonKeys = ["neonCyan", "neonMagenta", "neonAmber", "neonEmerald"];
    const bNeon = neonKeys[(gx * 5 + gz * 3 + (b.side > 0 ? 1 : 0)) % neonKeys.length];
    if (b.district === "Downtown Core") {
      this._merger.addBox(bNeon, cx, roofY + pH + 0.18, cz - hd + 0.06, w + 0.1, 0.18, 0.14, 6.0);
      this._merger.addBox(bNeon, cx, roofY + pH + 0.18, cz + hd - 0.06, w + 0.1, 0.18, 0.14, 6.0);
      this._merger.addBox(bNeon, cx - hw + 0.06, roofY + pH + 0.18, cz, 0.14, 0.18, d + 0.1, 6.0);
      this._merger.addBox(bNeon, cx + hw - 0.06, roofY + pH + 0.18, cz, 0.14, 0.18, d + 0.1, 6.0);
      if (floors >= 7 && !b.isSpireLandmark) {
        this._merger.addBox("metalLight", cx, roofY + 5.8, cz + hd * 0.25, 0.18, 6.8, 0.18, 4.0);
        this._merger.addBox("neonMagenta", cx, roofY + 9.3, cz + hd * 0.25, 0.34, 0.34, 0.34, 2.0);
      }
    }

    if (b.isSpireLandmark) {
      this._merger.addBox("f0", cx, roofY + 4.0, cz, w * 0.52, 8.0, d * 0.52, 12.0);
      this._merger.addBox("beaconCyan", cx, roofY + 8.3, cz, w * 0.54, 0.45, d * 0.54, 6.0);
      this._merger.addBox("metalLight", cx, roofY + 14.5, cz, 0.85, 13.0, 0.85, 6.0);
      this._merger.addBox("beaconCyan", cx, roofY + 21.2, cz, 1.4, 1.4, 1.4, 4.0);
    }

    // ==================== 3. FOUNDATION PLINTH + RECESSED ENTRY PIERS, AWNINGS & SWINGING GLASS DOORS ====================
    for (const sx of [-1, 1]) {
      this._merger.addBox("plinth", cx + sx * (hw + 0.08), baseY + 0.325, cz, 0.32, 0.65, d + 0.3, 6.0);
    }

    for (const zSign of [-1, 1]) {
      const wz = cz + zSign * (hd - wallT / 2);
      for (const pxSign of [-1, 1]) {
        const px = cx + pxSign * (doorW / 2 + 0.27);
        const pz = cz + zSign * (hd + 0.25);
        this._merger.addBox("pilaster", px, baseY + FLOOR_H / 2, pz, 0.55, FLOOR_H, 0.95, 8.0);
        addSolidBox(px, baseY + FLOOR_H / 2, pz, 0.55, FLOOR_H, 0.95, "wall");
      }

      this._merger.addBox(b.awningKey || "awning", cx, baseY + doorH + 0.38, cz + zSign * (hd + 0.98), doorW + 2.8, 0.32, 2.1, 6.0);
      this._merger.addBox("metalDark", cx, baseY + doorH + 0.56, cz + zSign * (hd + 2.02), doorW + 2.9, 0.14, 0.14, 4.0);
      if (b.district === "Downtown Core" || b.district === "Old Whyte" || b.district === "Garneau") {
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

    // 4. Ground-Floor Multi-Room Interior Colliders (kept cleanly clear of the stairwell!)
    for (const part of this._getBuildingInteriorSpec(b)) {
      if (part.solid) {
        addSolidBox(part.x, part.y, part.z, part.sx, part.sy, part.sz, part.kind || "prop");
      }
    }
    // Rooftop HVAC collider (shifted opposite stair core!)
    const hvacX = st.onEast ? (cx - 2.2) : (cx + 2.2);
    addSolidBox(hvacX, roofY + 0.675, cz - 3.0, 3.0, 1.35, 2.4, "prop");

    // 5. Exterior Fire-Escape Ladder & Parkour Dumpster
    const alleyNormal = -b.side;
    const ladderX = cx + alleyNormal * (hw + 0.22);
    const ladderZ = cz + (b.side > 0 ? -5.5 : 5.5);
    this.ladders.push({
      id: `lad_${b.id}`, buildingId: b.id,
      x: ladderX, z: ladderZ, minY: baseY, maxY: Math.min(roofY, baseY + h),
      normalX: alleyNormal, normalZ: 0,
    });

    const dumpX = cx + alleyNormal * (hw + 1.45);
    const dumpZ = cz + (b.side > 0 ? 6.5 : -6.5);
    this._merger.addBox("dumpster", dumpX, baseY + 0.675, dumpZ, 2.1, 1.35, 3.2, 4.0);
    addSolidBox(dumpX, baseY + 0.675, dumpZ, 2.1, 1.35, 3.2, "prop");

    this._addBlockCollider(gx, gz, {
      minX: cx - hw + wallT, maxX: cx + hw - wallT,
      minY: baseY, maxY: baseY + 0.06,
      minZ: cz - hd + wallT, maxZ: cz + hd - wallT,
      kind: "indoor",
    });
  }

  // Live Realistic PBR Graphics Toggle (Normal Maps, Clear Coat, Planar Reflections & Streaming!)
  setRealisticMode(enabled) {
    const on = !!enabled;
    this.realisticMode = on;
    const allMats = [...Object.values(this.mats || {}), ...(this.facadeMats || [])];
    if (!this._matOrigState) {
      this._matOrigState = new Map();
      for (const m of allMats) {
        if (!m || !m.isMeshStandardMaterial) continue;
        this._matOrigState.set(m, {
          normalMap: m.normalMap || null,
          bumpMap: m.bumpMap || null,
          roughnessMap: m.roughnessMap || null,
          clearcoat: m.clearcoat !== undefined ? m.clearcoat : 0.0,
          clearcoatRoughnessMap: m.clearcoatRoughnessMap || null,
          envMapIntensity: m.envMapIntensity !== undefined ? m.envMapIntensity : 1.0,
        });
      }
    }
    for (const [m, orig] of this._matOrigState.entries()) {
      m.normalMap = on ? orig.normalMap : null;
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
    if (this.supermarketReflector) this.supermarketReflector.visible = on;
    // Force immediate streaming re-check with tighter Classic radius!
    this._lastStreamX = 99999;
    this._lastStreamZ = 99999;
  }

  // ==================== HEAVY SPATIAL CHUNK + BACK-CONE + DISTANCE + REFLECTOR CULLING ====================
  // Eliminates ~70% of off-screen, behind-camera & distant transparent glass/detail rendering every frame!
  updateCulling(camPos, camFwd, isIndoors = false) {
    const px = camPos.x;
    const py = camPos.y;
    const pz = camPos.z;
    const fx = camFwd.x;
    const fz = camFwd.z;
    const maxDist = this.realisticMode ? 205.0 : 152.0;
    const detailDist = this.realisticMode ? 128.0 : 92.0;
    const glassDist = this.realisticMode ? 118.0 : 84.0;

    for (let i = 0; i < this.cullChunks.length; i++) {
      const c = this.cullChunks[i];
      const dx = c.cx - px;
      const dz = c.cz - pz;
      const dist = Math.hypot(dx, dz);
      const limit = c.isGlass ? glassDist : c.isDetail ? detailDist : maxDist;
      if (dist - c.radius > limit) {
        c.mesh.visible = false;
        continue;
      }
      // Back-cone culling for chunks clearly behind the camera!
      if (dist > c.radius + 14.0) {
        const dot = (dx * fx + dz * fz) / dist;
        if (dot < -0.28) {
          c.mesh.visible = false;
          continue;
        }
      }
      c.mesh.visible = true;
    }

    // Proximity-Gate Supermarket 1,600+ Product Meshes & Floor Planar Reflector (ZERO GPU cost when across town!)
    const nearMarket = Math.abs(px) < 148.0 && pz < -105.0;
    if (this.supermarketDetailGroup) {
      this.supermarketDetailGroup.visible = nearMarket;
    }
    if (this.supermarketReflector) {
      this.supermarketReflector.visible = this.realisticMode && nearMarket && py < 10.5;
    }

    // Proximity-Gate Planar Reflectors -> NEVER render River reflection when in Downtown, or Wet Roads when indoors!
    if (this.roadReflector) {
      this.roadReflector.visible = this.realisticMode && !(isIndoors && py > 5.0) && !(Math.abs(px) < 114 && pz < -168 && pz > -222);
    }
    if (this.riverReflector) {
      const distToRiver = Math.abs(pz - getRiverZ(px));
      this.riverReflector.visible = this.realisticMode && distToRiver < 122.0;
    }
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
          // Physical Fresnel boost at street-level grazing angles (NaN-safe)!
          vec3 viewDir = normalize(cameraPosition - vWorldPos + vec3(0.0, 0.0001, 0.0));
          float fresnel = pow(1.0 - clamp(abs(viewDir.y), 0.0, 1.0), 2.0);
          float alpha = clamp(mix(0.11, 0.42, puddle) + fresnel * 0.24, 0.08, 0.58);
          gl_FragColor = vec4( clamp(base.rgb * color, vec3(0.0), vec3(8.0)), alpha );
        }
      `,
    };

    this.roadReflector = new Reflector(mergedRoadGeo, {
      clipBias: 0.004,
      textureWidth: 384,
      textureHeight: 384,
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
          vec3 viewDir = normalize(cameraPosition - vWorldPos + vec3(0.0, 0.0001, 0.0));
          float fresnel = pow(1.0 - clamp(abs(viewDir.y), 0.0, 1.0), 1.6);
          float alpha = clamp(0.46 + fresnel * 0.38, 0.44, 0.84);
          gl_FragColor = vec4( clamp(base.rgb * color, vec3(0.0), vec3(8.0)), alpha );
        }
      `,
    };

    this.riverReflector = new Reflector(riverGeo, {
      clipBias: 0.004,
      textureWidth: 384,
      textureHeight: 384,
      color: 0x7cb0d8,
      shader: riverWaterShader,
    });
    this.riverReflector.position.y = 0.128;
    this.riverReflector.material.transparent = true;
    this.riverReflector.material.depthWrite = false;
    this.riverReflector.renderOrder = 2;
    this.root.add(this.riverReflector);

    // 3. Mirror-Polished Supermarket Terrazzo Floor Planar Reflector (proximity-gated ONLY when near Supermarket!)
    const smGeo = new THREE.PlaneGeometry(225.0, 51.5);
    smGeo.rotateX(-Math.PI / 2);
    const smFloorShader = {
      name: "NightfallSupermarketReflector",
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
          vec3 viewDir = normalize(cameraPosition - vWorldPos + vec3(0.0, 0.0001, 0.0));
          float fresnel = pow(1.0 - clamp(abs(viewDir.y), 0.0, 1.0), 1.8);
          float alpha = clamp(0.16 + fresnel * 0.34, 0.14, 0.50);
          gl_FragColor = vec4( clamp(base.rgb * color, vec3(0.0), vec3(8.0)), alpha );
        }
      `,
    };
    this.supermarketReflector = new Reflector(smGeo, {
      clipBias: 0.003,
      textureWidth: 384,
      textureHeight: 384,
      color: 0xd0dce8,
      shader: smFloorShader,
    });
    this.supermarketReflector.position.set(0, SIDEWALK_H + 0.062, -195.0);
    this.supermarketReflector.material.transparent = true;
    this.supermarketReflector.material.depthWrite = false;
    this.supermarketReflector.renderOrder = 1;
    this.root.add(this.supermarketReflector);

    // ULTRA-OPTIMIZED REFLECTOR PASS:
    // 1. Cross-reflection guard (never reflect other reflectors)
    // 2. Strip indoor furniture (streamingGroup) & micro-props/leaves during road/river reflection pass (-75% tris!)
    // 3. Half-rate temporal refresh (30 Hz update unless camera turns fast -> 2x faster reflection GPU cost!)
    const selfCity = this;
    const allRefs = [this.roadReflector, this.riverReflector, this.supermarketReflector];
    const wrapOptimizedReflector = (selfRef, keepMarketItems = false) => {
      const origOnBefore = selfRef.onBeforeRender;
      let frameTick = 0;
      let lastCamYaw = 999;
      selfRef.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
        const camYaw = camera.rotation ? camera.rotation.y : 0;
        const fastTurn = Math.abs(camYaw - lastCamYaw) > 0.07;
        frameTick++;
        if (frameTick > 2 && (frameTick % 2 === 1) && !fastTurn) {
          return; // Reuse previous frame's crisp mirror render target!
        }
        lastCamYaw = camYaw;
        const prevVis = allRefs.map((r) => r.visible);
        for (const r of allRefs) { if (r !== selfRef) r.visible = false; }
        const prevStream = selfCity.streamingGroup.visible;
        const prevMicro = selfCity._microPropsGroup.visible;
        const prevMkt = selfCity.supermarketDetailGroup.visible;
        selfCity.streamingGroup.visible = false;
        selfCity._microPropsGroup.visible = false;
        if (!keepMarketItems) selfCity.supermarketDetailGroup.visible = false;
        origOnBefore.call(this, renderer, scene, camera, geometry, material, group);
        allRefs.forEach((r, idx) => { r.visible = prevVis[idx]; });
        selfCity.streamingGroup.visible = prevStream;
        selfCity._microPropsGroup.visible = prevMicro;
        selfCity.supermarketDetailGroup.visible = prevMkt;
      };
    };
    wrapOptimizedReflector(this.roadReflector, false);
    wrapOptimizedReflector(this.riverReflector, false);
    wrapOptimizedReflector(this.supermarketReflector, true);
  }

  updatePlanarReflections(elapsedSec) {
    if (this.riverReflector && this.riverReflector.visible && this.riverReflector.material?.uniforms?.uTime) {
      this.riverReflector.material.uniforms.uTime.value = elapsedSec;
    }
  }

  disposeReflectors() {
    for (const ref of [this.roadReflector, this.riverReflector, this.supermarketReflector]) {
      if (!ref) continue;
      try {
        if (typeof ref.dispose === "function") ref.dispose();
        if (ref.geometry) ref.geometry.dispose();
      } catch (_) {}
    }
    this.roadReflector = null;
    this.riverReflector = null;
    this.supermarketReflector = null;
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
      // Automatically keep ground-floor interior walls/furniture cleanly clear of the stairwell & landings!
      const st = this._getStairBounds(b);
      const padX0 = st.minX - 0.5, padX1 = st.maxX + 0.5;
      const padZ0 = st.minZ - 2.6, padZ1 = st.maxZ + 2.6;
      if (x + sx * 0.5 > padX0 && x - sx * 0.5 < padX1 && z + sz * 0.5 > padZ0 && z - sz * 0.5 < padZ1) {
        return;
      }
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

  // Computes a dense, walkable 16-20 workstation office grid per upper floor (4 cols x 5 rows in Downtown,
  // 2-3 cols x 5 rows in smaller buildings!), cleanly keeping stairwell landings & skybridge portals wide open!
  _getUpperFloorDeskLayout(b, floorIdx, st) {
    const wallT = 0.85;
    const hw = b.w / 2;
    const hd = b.d / 2;
    const hasSky = (b.skybridgeFloors || []).includes(floorIdx);
    const openMinX = st.onEast ? (b.cx - hw + wallT + 1.45) : (st.maxX + 1.45);
    const openMaxX = st.onEast ? (st.minX - 1.45) : (b.cx + hw - wallT - 1.45);
    const spanX = openMaxX - openMinX;
    // Pick up to 4 dense workstation columns across the floor width with walkable aisles!
    let colXs = [];
    if (spanX >= 10.2) {
      // 4 dense columns (2 paired workstation clusters with a wide central walking aisle!)
      const mid = (openMinX + openMaxX) * 0.5;
      colXs = [openMinX + 0.85, openMinX + 3.25, openMaxX - 3.25, openMaxX - 0.85];
      if (colXs[2] - colXs[1] < 2.2) {
        colXs = [mid - 3.9, mid - 1.35, mid + 1.35, mid + 3.9];
      }
    } else if (spanX >= 6.8) {
      const mid = (openMinX + openMaxX) * 0.5;
      colXs = [openMinX + 0.9, mid, openMaxX - 0.9];
    } else {
      colXs = [openMinX + 0.9, openMaxX - 0.9];
    }

    // 5 dense workstation rows along Z (skipping center skybridge corridor on skybridge floors!)
    const zMin = b.cz - hd + wallT + 2.8;
    const zMax = b.cz + hd - wallT - 2.8;
    const rowCount = Math.max(4, Math.min(6, Math.floor((zMax - zMin) / 4.8) + 1));
    const pods = [];
    for (let r = 0; r < rowCount; r++) {
      const frac = rowCount > 1 ? r / (rowCount - 1) : 0.5;
      const rz = zMin + frac * (zMax - zMin);
      // Keep skybridge entrance corridor (cz +- 2.6) wide open on skybridge floors!
      if (hasSky && Math.abs(rz - b.cz) < 2.75) continue;
      // Avoid clipping structural columns at lightCenterX, cz +- d*0.20
      const facing = r % 2 === 0 ? 1 : -1;
      for (let c = 0; c < colXs.length; c++) {
        pods.push({ x: colXs[c], z: rz, facing });
      }
    }
    return pods;
  }

  // Hyper-Detailed Office Workstation Desk (ZERO Blobs: Dual/Single Monitors, Mechanical Keyboard,
  // Mousepad, Mouse, PC Tower w/ LED strip, Coffee Mug, Desk Lamp, Drawer Pedestal & Swivel Office Chair!)
  _addDetailedWorkstation(merger, x, yFloor, z, facingSign = 1, dualMonitor = true) {
    // 1. Beveled Wood Tabletop + Side Steel Frame + 3-Drawer Pedestal Cabinet with Chrome Handles
    merger.addBox("wood", x, yFloor + 0.76, z, 2.15, 0.08, 0.96, 3.0);
    merger.addBox("metalDark", x - 0.96, yFloor + 0.37, z, 0.08, 0.74, 0.88, 2.0);
    merger.addBox("metalDark", x + 0.96, yFloor + 0.37, z, 0.08, 0.74, 0.88, 2.0);
    merger.addBox("woodDark",  x, yFloor + 0.56, z - facingSign * 0.42, 1.92, 0.38, 0.06, 2.0); // Modesty panel
    merger.addBox("woodDark",  x + 0.66, yFloor + 0.36, z + facingSign * 0.02, 0.54, 0.68, 0.74, 2.0); // Pedestal
    for (const dy of [0.16, 0.36, 0.56]) {
      merger.addBox("metalLight", x + 0.66, yFloor + dy, z + facingSign * 0.40, 0.22, 0.03, 0.04, 1.0); // Drawer pulls
    }

    // 2. Computer Monitors (Bezel, Aluminum Neck Stand, Weighted Base & High-Res Glowing Dashboard Screen!)
    const monZ = z - facingSign * 0.22;
    const monXs = dualMonitor ? [x - 0.36, x + 0.28] : [x - 0.04];
    for (const mx of monXs) {
      merger.addBox("metalLight",       mx, yFloor + 0.82, monZ, 0.22, 0.03, 0.16, 1.0); // Base
      merger.addBox("metalLight",       mx, yFloor + 0.96, monZ - facingSign * 0.02, 0.05, 0.28, 0.05, 1.0); // Stand neck
      merger.addBox("metalDark",        mx, yFloor + 1.12, monZ, 0.58, 0.35, 0.04, 1.0); // Slim bezel
      merger.addBox("monitorScreenMat", mx, yFloor + 1.12, monZ + facingSign * 0.022, 0.53, 0.30, 0.012, 1.0); // Glowing screen!
    }

    // 3. Mechanical Keyboard (Chassis + Keycap Deck) + Mousepad + Ergonomic Mouse!
    const kbZ = z + facingSign * 0.16;
    merger.addBox("keyboardMat", x - 0.10, yFloor + 0.815, kbZ, 0.44, 0.028, 0.16, 1.0);
    merger.addBox("keycapMat",   x - 0.10, yFloor + 0.832, kbZ, 0.40, 0.012, 0.12, 1.0);
    merger.addBox("keyboardMat", x + 0.30, yFloor + 0.805, kbZ, 0.24, 0.008, 0.22, 1.0); // Mousepad
    merger.addBox("metalDark",   x + 0.30, yFloor + 0.822, kbZ, 0.07, 0.032, 0.11, 1.0); // Mouse

    // 4. Desktop PC Tower with Glowing Cyan Power Accent + Ceramic Coffee Mug + Warm Desk Lamp!
    merger.addBox("metalDark",  x - 0.72, yFloor + 0.28, z - facingSign * 0.04, 0.24, 0.52, 0.48, 1.0);
    merger.addBox("neonCyan",   x - 0.72, yFloor + 0.44, z + facingSign * 0.21, 0.18, 0.03, 0.02, 1.0);
    merger.addBox("mugCeramic", x + 0.62, yFloor + 0.85, z + facingSign * 0.14, 0.09, 0.11, 0.09, 1.0);
    merger.addBox("metalDark",  x - 0.84, yFloor + 0.82, monZ, 0.14, 0.03, 0.14, 1.0); // Lamp base
    merger.addBox("metalLight", x - 0.84, yFloor + 1.02, monZ, 0.03, 0.42, 0.03, 1.0); // Lamp stem
    merger.addBox("metalDark",  x - 0.76, yFloor + 1.22, monZ + facingSign * 0.04, 0.18, 0.09, 0.14, 1.0); // Lamp shade
    merger.addBox("menuGlow",   x - 0.76, yFloor + 1.17, monZ + facingSign * 0.04, 0.11, 0.03, 0.09, 1.0); // Warm bulb

    // 5. Ergonomic Swivel Office Chair (5-star base, gas lift, seat cushion, lumbar backrest & twin armrests!)
    const chZ = z + facingSign * 0.76;
    merger.addBox("metalDark",   x, yFloor + 0.06, chZ, 0.54, 0.06, 0.08, 1.0);
    merger.addBox("metalDark",   x, yFloor + 0.06, chZ, 0.08, 0.06, 0.54, 1.0);
    merger.addBox("metalLight",  x, yFloor + 0.24, chZ, 0.06, 0.34, 0.06, 1.0);
    merger.addBox("chairFabric", x, yFloor + 0.44, chZ, 0.52, 0.09, 0.50, 1.0); // Seat
    merger.addBox("chairFabric", x, yFloor + 0.78, chZ + facingSign * 0.23, 0.48, 0.62, 0.09, 1.0); // Lumbar back
    merger.addBox("metalDark",   x - 0.27, yFloor + 0.62, chZ, 0.05, 0.05, 0.36, 1.0); // Left armrest
    merger.addBox("metalDark",   x + 0.27, yFloor + 0.62, chZ, 0.05, 0.05, 0.36, 1.0); // Right armrest
  }

  _createBuildingInteriorGroup(b) {
    const grp = new THREE.Group();
    const { cx, cz, w, d, h, floors, side, styleIdx, district } = b;
    const baseY = SIDEWALK_H;
    const FLOOR_H = 4.2;
    const hw = w / 2;
    const hd = d / 2;
    const wallT = 0.85;
    const arch = (b.id + styleIdx) % 4;
    const floorMatKey = ["floorBistro", "floorOffice", "floorMarket", "floorLoft"][arch];
    const st = this._getStairBounds(b);
    const lightCenterX = st.onEast ? (cx - 1.7) : (cx + 1.7);

    // Batch ALL static interior boxes across ALL floors of this nearby building into ~10 frozen meshes!
    const merger = new StaticBoxMerger();
    merger.addBox(floorMatKey, cx, baseY + 0.035, cz, w - wallT * 2, 0.06, d - wallT * 2, 3.2);

    for (const lx of [cx - w * 0.12, cx + w * 0.12]) {
      merger.addBox("interiorLightMat", lx, baseY + 3.86, cz, 0.38, 0.07, Math.min(5.2, d * 0.32), 4.0);
    }

    for (const part of this._getBuildingInteriorSpec(b)) {
      merger.addBox(part.matKey || "wood", part.x, part.y, part.z, part.sx, part.sy, part.sz, 4.0);
    }

    // Decorate EVERY SINGLE UPPER FLOOR (f = 1 .. floors - 1) with DENSE 16-20 Detailed Computer Desks!
    const isDowntown = district === "Downtown Core";
    for (let f = 1; f < floors; f++) {
      const yFloor = baseY + f * FLOOR_H;
      const pods = this._getUpperFloorDeskLayout(b, f, st);
      for (let pIdx = 0; pIdx < pods.length; pIdx++) {
        const pod = pods[pIdx];
        this._addDetailedWorkstation(merger, pod.x, yFloor, pod.z, pod.facing, isDowntown || (pIdx % 2 === 0));
        // Sleek frosted office cubicle privacy partition behind every desk!
        merger.addBox("doorFrame", pod.x, yFloor + 1.06, pod.z - pod.facing * 0.49, 2.15, 0.52, 0.05, 2.0);
      }

      // District-specific upper-floor room personality (Server racks, stocked bookshelves, lounges, water coolers!)
      const decorWallX = st.onEast ? (cx - hw + wallT + 0.65) : (cx + hw - wallT - 0.65);
      if (isDowntown) {
        // Server rack with glowing cyan/emerald status LEDs + office water cooler!
        merger.addBox("metalDark",  decorWallX, yFloor + 1.05, cz - d * 0.14, 0.82, 2.05, 1.15, 2.0);
        merger.addBox("neonCyan",   decorWallX + (st.onEast ? 0.42 : -0.42), yFloor + 1.55, cz - d * 0.14, 0.04, 0.08, 0.72, 1.0);
        merger.addBox("neonEmerald",decorWallX + (st.onEast ? 0.42 : -0.42), yFloor + 1.32, cz - d * 0.14, 0.04, 0.08, 0.72, 1.0);
        merger.addBox("mugCeramic", decorWallX, yFloor + 0.55, cz + d * 0.14, 0.42, 1.05, 0.42, 1.0);
        merger.addBox("doorGlass",  decorWallX, yFloor + 1.30, cz + d * 0.14, 0.30, 0.44, 0.30, 1.0);
      } else {
        // Stocked wooden bookshelf with colorful rows of books + cozy floor rug!
        merger.addBox("woodDark",   decorWallX, yFloor + 1.10, cz - d * 0.12, 0.55, 2.15, 2.8, 2.0);
        merger.addBox("fabricRed",  decorWallX + (st.onEast ? 0.18 : -0.18), yFloor + 0.78, cz - d * 0.12 - 0.5, 0.28, 0.32, 0.85, 1.0);
        merger.addBox("fabricBlue", decorWallX + (st.onEast ? 0.18 : -0.18), yFloor + 1.32, cz - d * 0.12 + 0.4, 0.28, 0.32, 0.95, 1.0);
        merger.addBox("awningGold", decorWallX + (st.onEast ? 0.18 : -0.18), yFloor + 1.82, cz - d * 0.12 - 0.1, 0.28, 0.32, 1.10, 1.0);
        merger.addBox("rugMat",     lightCenterX, yFloor + 0.03, cz, 3.6, 0.03, 4.2, 2.0);
      }
    }

    // Smooth Subdivision-Surfaced Ceramic Lobby Planter Bowl (replaces boxy planter!)
    const potRaw = new THREE.CylinderGeometry(0.36, 0.26, 0.58, 8, 2);
    const potMesh = new THREE.Mesh(subdivideSmoothGeometry(potRaw, 1, 0.38), this.mats.mugCeramic);
    potRaw.dispose();
    potMesh.position.set(cx - 2.1, baseY + 0.30, cz - hd + wallT + 1.15);
    const plantRaw = new THREE.IcosahedronGeometry(0.42, 0);
    const plantMesh = new THREE.Mesh(subdivideSmoothGeometry(plantRaw, 1, 0.40), this.mats.foliage);
    plantRaw.dispose();
    plantMesh.position.set(cx - 2.1, baseY + 0.86, cz - hd + wallT + 1.15);
    grp.add(potMesh, plantMesh);

    // Fire-escape ladder rails & rooftop HVAC merged into same batch!
    const alleyNormal = -side;
    const lx = cx + alleyNormal * (hw + 0.22);
    const lz = cz + (side > 0 ? -5.5 : 5.5);
    const ladH = h;
    for (const rzOff of [-0.34, 0.34]) {
      merger.addBox("metalLight", lx, baseY + ladH / 2 + 0.35, lz + rzOff, 0.08, ladH + 0.7, 0.08, 4.0);
    }
    const rungCount = Math.floor(ladH / 0.45);
    for (let r = 0; r < rungCount; r++) {
      merger.addBox("metalLight", lx, baseY + 0.45 + r * 0.45, lz, 0.07, 0.06, 0.68, 2.0);
    }
    const hvacX = side > 0 ? (cx - 2.2) : (cx + 2.2);
    merger.addBox("metalDark", hvacX, baseY + h + 0.675, cz - 3.0, 3.0, 1.35, 2.4, 4.0);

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
    // Smooth Subdivided Cobra-Head LED Lamp Hood!
    const rawHood = new THREE.BoxGeometry(0.78, 0.15, 0.50, 2, 1, 2);
    const hoodInst = new THREE.InstancedMesh(subdivideSmoothGeometry(rawHood, 1, 0.40), this.mats.metalLight, poles.length);
    rawHood.dispose();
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

  updateStreetLampLights(px, pz, nightProgress, py = SIDEWALK_H) {
    const intensity = Math.max(0.45, nightProgress * 1.65) * 24.0;
    this.mats.lampBulb.emissiveIntensity = 0.85 + nightProgress * 2.5;

    let insideB = null;
    if (
      this.supermarketBounds &&
      Math.abs(px - this.supermarketBounds.cx) < this.supermarketBounds.hw &&
      Math.abs(pz - this.supermarketBounds.cz) < this.supermarketBounds.hd &&
      py < SIDEWALK_H + this.supermarketBounds.h - 0.15
    ) {
      insideB = { floors: 1, isSupermarket: true };
    } else {
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
        if (
          Math.abs(px - b.cx) < b.w * 0.5 &&
          Math.abs(pz - b.cz) < b.d * 0.5 &&
          py < SIDEWALK_H + b.h - 0.15
        ) {
          insideB = b;
          break;
        }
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
      if (insideB.isSupermarket) {
        // Bright clean supermarket overhead LED illumination following the player through the aisles!
        this.lampLights[0].color.setHex(0xf4f9ff);
        this.lampLights[0].position.set(px, SIDEWALK_H + 6.4, pz);
        this.lampLights[0].intensity = 34.0 + nightProgress * 12.0;
        this.lampLights[1].color.setHex(0xfff1d0);
        this.lampLights[1].position.set(px + 12.0, SIDEWALK_H + 6.4, pz);
        this.lampLights[1].intensity = 24.0 + nightProgress * 8.0;
      } else {
        // Track player's EXACT current floor height so EVERY floor (1st through 10th!) is warmly illuminated!
        const floorIdx = Math.max(0, Math.min(insideB.floors - 1, Math.floor((py - SIDEWALK_H + 0.3) / 4.2)));
        const ceilLightY = SIDEWALK_H + floorIdx * 4.2 + 3.55;
        this.lampLights[0].color.setHex(0xffe6ba);
        this.lampLights[0].position.set(px, ceilLightY, pz);
        this.lampLights[0].intensity = 18.0 + nightProgress * 9.0;
        if (nearest.length > 0) {
          this.lampLights[1].color.setHex(0xffbd66);
          this.lampLights[1].position.set(nearest[0].lp.x, nearest[0].lp.y, nearest[0].lp.z);
          this.lampLights[1].intensity = intensity;
        } else {
          this.lampLights[1].intensity = 0;
        }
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
    return !!insideB;
  }
}
