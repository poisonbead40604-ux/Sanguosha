// =========================================================================
// OVERCOOKED! 2 — NEXT-GEN RAY-TRACED-STYLE PBR 3D KITCHEN ENGINE (Three.js)
// Features:
//   - Procedural HDR Studio GI Environment Map (PMREMGenerator) for authentic
//     ray-traced-style reflections on copper, steel, ceramic & glossy tile!
//   - High-res procedural PBR diffuse + bump + roughness maps (glazed tile,
//     end-grain butcher block wood, painted timber crates, brushed metal)
//   - 2048x2048 soft directional sun shadows + dynamic flickering stove/fire
//     point lights + warm overhead copper pendant lamps & sunlit window shafts
//   - High-detail 3D models: oven windows & knobs, cast-iron burner grates,
//     bubbling broth with floating veggies, sesame-seed cheeseburgers, sushi
//     rolls with chopsticks, twisted pasta strands, gooseneck faucets &
//     adorable multi-puff pleated-toque Overcooked! 2 chefs!
// =========================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const CRATE_EMBLEMS = {
  onion:    { emoji: '🧅', bg: '#fef08a', ring: '#ca8a04' },
  tomato:   { emoji: '🍅', bg: '#fecaca', ring: '#dc2626' },
  mushroom: { emoji: '🍄', bg: '#e7e5e4', ring: '#78716c' },
  lettuce:  { emoji: '🥬', bg: '#bbf7d0', ring: '#16a34a' },
  bun:      { emoji: '🍞', bg: '#fde68a', ring: '#d97706' },
  meat:     { emoji: '🥩', bg: '#fda4af', ring: '#be123c' },
  rice:     { emoji: '🍚', bg: '#e0f2fe', ring: '#0284c7' },
  nori:     { emoji: '🟩', bg: '#bbf7d0', ring: '#14532d' },
  fish:     { emoji: '🍣', bg: '#ffedd5', ring: '#ea580c' },
  cucumber: { emoji: '🥒', bg: '#dcfce7', ring: '#15803d' },
  pasta:    { emoji: '🍝', bg: '#fef9c3', ring: '#ca8a04' },
};

const SOUP_COLORS = {
  onion:    0xf59e0b,
  tomato:   0xdc2626,
  mushroom: 0xb69574,
  rice:     0xf8fafc,
  pasta:    0xfde047,
};

// =========================================================================
// Procedural HDR-like Studio GI Reflection Environment (Ray-Trace Sheen!)
// =========================================================================
function buildWarmStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x3a2b20);

  // Warm overhead sunlit skylight panels (creates crisp glossy specular highlights!)
  const makePanel = (color, intensity, w, h, x, y, z, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    envScene.add(m);
  };

  makePanel(0xfff5e0, 3.4, 14, 10, 0, 11, 2, Math.PI / 2, 0);     // Warm ceiling skylight
  makePanel(0xffd28a, 2.6, 8, 6, 12, 6, 8, 0, -Math.PI / 2);      // Golden sun window right
  makePanel(0xbae6fd, 1.5, 9, 5, -12, 6, -4, 0, Math.PI / 2);     // Cool sky fill left
  makePanel(0xf59e0b, 1.8, 12, 4, 0, 4, -12, 0, 0);               // Warm kitchen pass glow back
  makePanel(0x8c5c34, 0.7, 24, 24, 0, -8, 0, -Math.PI / 2, 0);    // Warm wood floor bounce

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

// =========================================================================
// High-Res Procedural PBR Textures (Diffuse + Bump + Roughness!)
// =========================================================================
function makeGlazedFloorTextures(theme = 'bistro') {
  const diffC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  diffC.width = bumpC.width = 512;
  diffC.height = bumpC.height = 512;
  const g = diffC.getContext('2d');
  const bg = bumpC.getContext('2d');

  const palettes = {
    bistro:      ['#faf0de', '#e2c598', '#8a6440'],
    coastal:     ['#edf9f7', '#bfe2dc', '#4a7c78'],
    dojo:        ['#f4e8c6', '#d4bc84', '#7a6136'],
    trattoria:   ['#faeadb', '#dc9d72', '#7d4b2d'],
    nightmarket: ['#d8e2ec', '#94a3b8', '#334155'],
    banquet:     ['#fff6e3', '#e5c687', '#8c6932'],
  };
  const [c1, c2, grout] = palettes[theme] || palettes.bistro;

  // Grout base
  g.fillStyle = grout; g.fillRect(0, 0, 512, 512);
  bg.fillStyle = '#383838'; bg.fillRect(0, 0, 512, 512);

  const tiles = [
    [0, 0, c1], [256, 0, c2],
    [0, 256, c2], [256, 256, c1],
  ];
  for (const [x, y, col] of tiles) {
    // Glazed tile bevel gradient
    const gr = g.createLinearGradient(x, y, x + 256, y + 256);
    gr.addColorStop(0, col);
    gr.addColorStop(1, col);
    g.fillStyle = gr;
    g.fillRect(x + 7, y + 7, 242, 242);

    // Subtle organic ceramic marbling speckles
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(x + 12, y + 12, 232, 16);
    g.fillStyle = 'rgba(0,0,0,0.05)';
    g.fillRect(x + 12, y + 228, 232, 16);

    // Raised tile bevel in bump map
    bg.fillStyle = '#ececec';
    bg.fillRect(x + 8, y + 8, 240, 240);
    bg.strokeStyle = '#a0a0a0';
    bg.lineWidth = 6;
    bg.strokeRect(x + 10, y + 10, 236, 236);
  }

  const map = new THREE.CanvasTexture(diffC);
  const bumpMap = new THREE.CanvasTexture(bumpC);
  map.wrapS = map.wrapT = bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, bumpMap };
}

function makeButcherBlockTextures() {
  const diffC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  diffC.width = bumpC.width = 256;
  diffC.height = bumpC.height = 256;
  const g = diffC.getContext('2d');
  const bg = bumpC.getContext('2d');

  const tones = ['#e4b576', '#d8a463', '#ecc287', '#cfa05f', '#e0b072'];
  const stripH = 32;
  for (let row = 0; row < 8; row++) {
    g.fillStyle = tones[row % tones.length];
    g.fillRect(0, row * stripH, 256, stripH);
    bg.fillStyle = '#dcdcdc';
    bg.fillRect(0, row * stripH + 2, 256, stripH - 3);
    bg.fillStyle = '#808080';
    bg.fillRect(0, row * stripH, 256, 2);

    // Fine wood grain fibers
    g.strokeStyle = 'rgba(110, 62, 20, 0.14)';
    g.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) {
      const y = row * stripH + 5 + k * 5.5;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(85, y + (k % 2 ? 2 : -2), 170, y + (k % 2 ? -2 : 2), 256, y);
      g.stroke();
    }
  }
  const map = new THREE.CanvasTexture(diffC);
  const bumpMap = new THREE.CanvasTexture(bumpC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, bumpMap };
}

function makeCrateLidTex(kind) {
  const meta = CRATE_EMBLEMS[kind] || CRATE_EMBLEMS.onion;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');

  const plankGrad = g.createLinearGradient(0, 0, 256, 256);
  plankGrad.addColorStop(0, '#d29752');
  plankGrad.addColorStop(1, '#a96e32');
  g.fillStyle = plankGrad;
  g.fillRect(0, 0, 256, 256);

  // Wooden plank grooves + corner nails
  g.strokeStyle = '#6b3f16';
  g.lineWidth = 14;
  g.strokeRect(7, 7, 242, 242);
  g.lineWidth = 4;
  for (const y of [86, 170]) {
    g.beginPath(); g.moveTo(14, y); g.lineTo(242, y); g.stroke();
  }
  g.fillStyle = '#3b2410';
  for (const [nx, ny] of [[24, 24], [232, 24], [24, 232], [232, 232]]) {
    g.beginPath(); g.arc(nx, ny, 6, 0, Math.PI * 2); g.fill();
  }

  // Glossy Overcooked circular emblem medal
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath(); g.arc(132, 134, 76, 0, Math.PI * 2); g.fill();

  g.fillStyle = meta.bg;
  g.beginPath(); g.arc(128, 128, 74, 0, Math.PI * 2); g.fill();
  g.strokeStyle = meta.ring;
  g.lineWidth = 11;
  g.stroke();

  g.font = '94px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(meta.emoji, 128, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeConveyorTex() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#253042';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#334155';
  for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 256, 16);
  // Crisp glowing yellow-amber chevrons
  g.strokeStyle = '#fde047';
  g.shadowColor = '#f59e0b';
  g.shadowBlur = 12;
  g.lineWidth = 16;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let y = 56; y < 256; y += 128) {
    g.beginPath();
    g.moveTo(52, y + 26); g.lineTo(128, y - 26); g.lineTo(204, y + 26);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSoftShadowTex() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 10, 64, 64, 60);
  gr.addColorStop(0, 'rgba(20, 12, 6, 0.48)');
  gr.addColorStop(0.65, 'rgba(20, 12, 6, 0.22)');
  gr.addColorStop(1, 'rgba(20, 12, 6, 0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

export class KitchenScene3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.quality = localStorage.getItem('oc_gfx_quality') || 'ultra';

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality === 'ultra' ? 2 : 1.35));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1f1712);
    this.scene.fog = new THREE.FogExp2(0x1f1712, 0.014);

    // Ray-traced-style PBR Studio GI Environment Map!
    this.envTex = buildWarmStudioEnvMap(this.renderer);
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.85;

    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 90);

    // Multi-Point Pixar / Ray-Traced Studio Lighting Rig!
    const hemi = new THREE.HemisphereLight(0xfff8eb, 0x6b472b, 0.82);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfff0d4, 1.55);
    this.sun.position.set(12, 19, 11);
    this.sun.castShadow = true;
    this._applyShadowQuality();
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 48;
    this.sun.shadow.camera.left = -12;
    this.sun.shadow.camera.right = 12;
    this.sun.shadow.camera.top = 10;
    this.sun.shadow.camera.bottom = -10;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun);

    // Crisp cool-sky rim light from back-left so chef hats, copper & steel edges gleam!
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    rimLight.position.set(-12, 11, -10);
    this.scene.add(rimLight);

    // Dynamic Point Lights for active cooking stoves & kitchen fires (zero extra draw calls!)
    this.fireLight = new THREE.PointLight(0xff6b1a, 0, 9.5, 1.6);
    this.fireLight.position.set(6.5, 2.2, 4);
    this.scene.add(this.fireLight);

    this.stoveGlowLight = new THREE.PointLight(0xff9436, 0, 8.0, 1.7);
    this.stoveGlowLight.position.set(4.5, 1.8, 0.8);
    this.scene.add(this.stoveGlowLight);

    // Shared High-End PBR Materials (clearcoat, metalness, butcher-block grain!)
    const butcher = makeButcherBlockTextures();
    this.softShadowTex = makeSoftShadowTex();

    this.mats = {
      woodTop: new THREE.MeshPhysicalMaterial({
        map: butcher.map, bumpMap: butcher.bumpMap, bumpScale: 0.015,
        roughness: 0.36, metalness: 0.02, clearcoat: 0.32, clearcoatRoughness: 0.28,
      }),
      woodCabinet: new THREE.MeshStandardMaterial({ color: 0xfff5e4, roughness: 0.52, metalness: 0.02 }),
      woodTrim: new THREE.MeshStandardMaterial({ color: 0x8b5426, roughness: 0.48, metalness: 0.04 }),
      brass: new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, roughness: 0.2, metalness: 0.9, clearcoat: 0.5 }),
      stoveBody: new THREE.MeshPhysicalMaterial({ color: 0x475569, roughness: 0.28, metalness: 0.65, clearcoat: 0.35 }),
      ovenGlass: new THREE.MeshPhysicalMaterial({
        color: 0x1e1b18, emissive: 0x7c2d12, emissiveIntensity: 0.45,
        roughness: 0.08, metalness: 0.2, clearcoat: 1.0,
      }),
      burnerOff: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.5 }),
      metal: new THREE.MeshPhysicalMaterial({ color: 0xe5e7eb, roughness: 0.16, metalness: 0.92, clearcoat: 0.5 }),
      copper: new THREE.MeshPhysicalMaterial({ color: 0xd97706, roughness: 0.18, metalness: 0.92, clearcoat: 0.65 }),
      castIron: new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.46, metalness: 0.62 }),
      plateClean: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.02, clearcoat: 0.95, clearcoatRoughness: 0.08 }),
      plateDirty: new THREE.MeshStandardMaterial({ color: 0xc2b29f, roughness: 0.78 }),
      water: new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.06, metalness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.86 }),
      trash: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.3 }),
      board: new THREE.MeshPhysicalMaterial({ color: 0xfde68a, roughness: 0.48, clearcoat: 0.18 }),
      extRed: new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.18, metalness: 0.25, clearcoat: 0.92 }),
      gapWater: new THREE.MeshPhysicalMaterial({ color: 0x0c1b2e, roughness: 0.1, metalness: 0.2, clearcoat: 0.9 }),
      highlight: new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.30, depthWrite: false }),
      flameOuter: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf97316).multiplyScalar(1.45), transparent: true, opacity: 0.92, toneMapped: false }),
      flameInner: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfef08a).multiplyScalar(1.75), transparent: true, opacity: 0.98, toneMapped: false }),
      aoShadow: new THREE.MeshBasicMaterial({ map: this.softShadowTex, transparent: true, depthWrite: false, opacity: 0.68 }),
    };

    this.conveyorTex = makeConveyorTex();
    this.crateTexCache = {};
    this.particleGeo = new THREE.SphereGeometry(1, 7, 7);

    this.kitchenGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.particleGroup = new THREE.Group();
    this.scene.add(this.kitchenGroup, this.dynamicGroup, this.particleGroup);

    this.tileVisuals = new Map();
    this.chefMeshes = new Map();
    this.thrownMeshes = new Map();
    this.floorMeshes = new Map();
    this.particles = [];

    this.cols = 13;
    this.rows = 8;
    this.builtKey = '';

    // HDR Selective Bloom Post-Processing Pipeline (Ultra GFX mode!)
    this.composer = null;
    this.bloomPass = null;
    try {
      const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
      const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
      const msaaRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, msaaRT);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.32, 0.50, 0.96);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    } catch (err) {
      console.warn('Bloom post-processing unavailable, falling back to direct PBR render:', err);
      this.composer = null;
    }

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  _applyShadowQuality() {
    const sz = this.quality === 'ultra' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.width !== sz) {
      this.sun.shadow.mapSize.set(sz, sz);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
  }

  setQuality(q) {
    this.quality = q === 'balanced' ? 'balanced' : 'ultra';
    localStorage.setItem('oc_gfx_quality', this.quality);
    const pr = Math.min(window.devicePixelRatio || 1, this.quality === 'ultra' ? 2 : 1.35);
    this.renderer.setPixelRatio(pr);
    if (this.composer) this.composer.setPixelRatio(pr);
    this._applyShadowQuality();
    this.resize();
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setSize(w, h);
      if (this.bloomPass) this.bloomPass.setSize(w, h);
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _getCrateTex(kind) {
    if (!this.crateTexCache[kind]) this.crateTexCache[kind] = makeCrateLidTex(kind);
    return this.crateTexCache[kind];
  }

  ensureKitchenBuilt(snap) {
    const key = `${snap.kitchen_id}_${snap.cols}x${snap.rows}_${snap.theme}`;
    if (this.builtKey === key) return;
    this.builtKey = key;
    this.cols = snap.cols;
    this.rows = snap.rows;

    while (this.kitchenGroup.children.length) this.kitchenGroup.remove(this.kitchenGroup.children[0]);
    this.tileVisuals.clear();

    const cx = this.cols / 2;
    const cz = this.rows / 2;
    this.camera.position.set(cx, 12.6, cz + 9.4);
    this.camera.lookAt(cx, 0.35, cz + 0.15);

    // 1. Glossy Glazed Ceramic Checkered Tile Floor (reflects lights & fires!)
    const floorTex = makeGlazedFloorTextures(snap.theme);
    floorTex.map.repeat.set(this.cols / 2, this.rows / 2);
    floorTex.bumpMap.repeat.set(this.cols / 2, this.rows / 2);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(this.cols, this.rows),
      new THREE.MeshPhysicalMaterial({
        map: floorTex.map,
        bumpMap: floorTex.bumpMap,
        bumpScale: 0.025,
        roughness: 0.24,
        metalness: 0.04,
        clearcoat: 0.45,
        clearcoatRoughness: 0.22,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, cz);
    floor.receiveShadow = true;
    this.kitchenGroup.add(floor);

    // 2. Cozy Detailed Onion Kingdom Restaurant Architecture (Walls, Windows, Copper Lamps & Hanging Pans!)
    const wallColors = {
      bistro:      0x5c3a21,
      coastal:     0x1c4b5c,
      dojo:        0x6e1f1f,
      trattoria:   0x4c5d35,
      nightmarket: 0x2d1e47,
      banquet:     0x5b1e29,
    };
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColors[snap.theme] || 0x5c3a21, roughness: 0.68 });
    const trimMat = this.mats.woodTrim;

    // Back wall + timber dado rail + decorative backsplash
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(this.cols + 2.6, 2.8, 0.48), wallMat);
    backWall.position.set(cx, 1.35, -0.36);
    backWall.receiveShadow = true;
    this.kitchenGroup.add(backWall);

    const dadoRail = new THREE.Mesh(new THREE.BoxGeometry(this.cols + 2.4, 0.14, 0.56), trimMat);
    dadoRail.position.set(cx, 1.12, -0.34);
    this.kitchenGroup.add(dadoRail);

    // Glowing Sunlit Restaurant Windows on Back Wall + Soft Volumetric Sunbeam Shafts!
    const winGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(snap.theme === 'nightmarket' ? 0xc084fc : 0xfff6d6).multiplyScalar(1.38),
      toneMapped: false,
    });
    const shaftMat = new THREE.MeshBasicMaterial({
      color: snap.theme === 'nightmarket' ? 0xa855f7 : 0xffe4a8,
      transparent: true, opacity: 0.065, depthWrite: false, side: THREE.DoubleSide,
    });
    for (const wx of [2.6, cx, this.cols - 2.6]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.15, 0.14), trimMat);
      frame.position.set(wx, 1.98, -0.10);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.82, 0.92), winGlowMat);
      pane.position.set(wx, 1.98, -0.02);
      // Window mullions
      const mV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.06), trimMat);
      mV.position.set(wx, 1.98, -0.01);
      const mH = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.06), trimMat);
      mH.position.set(wx, 1.98, -0.01);
      // Soft diagonal volumetric sunbeam cone!
      const shaft = new THREE.Mesh(new THREE.ConeGeometry(1.45, 4.6, 12, 1, true), shaftMat);
      shaft.position.set(wx, 0.9, 1.2);
      shaft.rotation.x = -0.58;
      this.kitchenGroup.add(frame, pane, mV, mH, shaft);
    }

    // Gleaming Copper Hanging Pan Rail on Back Wall
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, this.cols - 1.2, 10), this.mats.copper);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(cx, 1.32, -0.04);
    this.kitchenGroup.add(rail);
    for (let px = 1.4; px < this.cols - 1.0; px += 2.2) {
      const panHang = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 14), this.mats.copper);
      panHang.rotation.x = Math.PI / 2;
      panHang.position.set(px, 1.02, -0.03);
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.04), this.mats.castIron);
      stem.position.set(px, 1.20, -0.03);
      this.kitchenGroup.add(panHang, stem);
    }

    // Warm Overhead Hanging Copper Pendant Lamps (subtle cozy ceiling glow!)
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3c4).multiplyScalar(1.55), toneMapped: false });
    for (const lx of [3.2, this.cols - 3.2]) {
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.34, 14, 1, true), this.mats.copper);
      shade.position.set(lx, 4.7, 1.2);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), bulbMat);
      bulb.position.set(lx, 4.55, 1.2);
      this.kitchenGroup.add(shade, bulb);
    }

    // Side wainscoting walls
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.55, this.rows + 1.2), wallMat);
    sideL.position.set(-0.32, 0.72, cz);
    sideL.receiveShadow = true;
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.55, this.rows + 1.2), wallMat);
    sideR.position.set(this.cols + 0.32, 0.72, cz);
    sideR.receiveShadow = true;
    this.kitchenGroup.add(sideL, sideR);

    // Rich dark hardwood restaurant floor surround
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(this.cols + 20, this.rows + 16),
      new THREE.MeshStandardMaterial({ color: 0x231812, roughness: 0.85 })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(cx, -0.06, cz);
    this.kitchenGroup.add(apron);

    // 3. Build Every High-Detail PBR Counter / Station Tile!
    for (const t of snap.tiles) {
      const grp = new THREE.Group();
      grp.position.set(t.c + 0.5, 0, t.r + 0.5);
      const vis = {
        group: grp,
        type: t.type,
        highlight: null,
        knife: null,
        burnerMat: null,
        fireGroup: null,
        itemSlot: new THREE.Group(),
        itemKey: '',
      };
      vis.itemSlot.position.y = 0.88;

      if (t.type === 'gap') {
        // Glossy deep chasm with yellow-black safety caution stripe lip!
        const chasm = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 0.98), this.mats.gapWater);
        chasm.position.y = 0.02;
        const rim = new THREE.Mesh(
          new THREE.BoxGeometry(0.96, 0.22, 0.96),
          new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.35, clearcoat: 0.5, transparent: true, opacity: 0.32 })
        );
        rim.position.y = 0.13;
        grp.add(chasm, rim);
      } else {
        // Soft Baked Contact AO Shadow Skirt right under the cabinet base!
        const ao = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 1.22), this.mats.aoShadow);
        ao.rotation.x = -Math.PI / 2;
        ao.position.y = 0.008;
        grp.add(ao);

        const baseColorMat = t.type === 'stove' ? this.mats.stoveBody
                           : t.type === 'trash' ? this.mats.trash
                           : t.type === 'serve' ? this.mats.stoveBody
                           : this.mats.woodCabinet;
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.78, 0.94), baseColorMat);
        base.position.y = 0.39;
        base.castShadow = true;
        base.receiveShadow = true;
        grp.add(base);

        // Dark recessed toe-kick plinth at bottom of cabinet
        const kick = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.09, 0.90), this.mats.castIron);
        kick.position.y = 0.045;
        grp.add(kick);

        // Detailed cabinet front doors + gleaming brass knobs!
        if (t.type === 'counter' || t.type === 'chop' || t.type === 'plate_return') {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.54, 0.05), this.mats.woodTrim);
          panel.position.set(0, 0.40, 0.46);
          const innerP = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.42, 0.06), this.mats.woodCabinet);
          innerP.position.set(0, 0.40, 0.465);
          const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), this.mats.brass);
          knob.position.set(0.22, 0.44, 0.51);
          grp.add(panel, innerP, knob);
        }

        if (t.type === 'crate') {
          const lidMat = new THREE.MeshPhysicalMaterial({
            map: this._getCrateTex(t.crate_kind),
            roughness: 0.42,
            clearcoat: 0.25,
          });
          const crateBox = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.16, 0.97), [
            this.mats.woodTrim, this.mats.woodTrim, lidMat, this.mats.woodTrim, this.mats.woodTrim, this.mats.woodTrim,
          ]);
          crateBox.position.y = 0.82;
          crateBox.castShadow = true;
          crateBox.receiveShadow = true;
          grp.add(crateBox);
        } else if (t.type === 'serve') {
          // Animated Conveyor Belt + Brass Pass Frame + Glowing Warm Heat Lamp!
          const beltMat = new THREE.MeshPhysicalMaterial({ map: this.conveyorTex, roughness: 0.3, clearcoat: 0.3 });
          const belt = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.96), beltMat);
          belt.position.y = 0.82;
          const arch = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.55, 0.98), this.mats.copper);
          arch.position.set(0.45, 1.08, 0);
          const heatLamp = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.05, 0.82, 8),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfde047).multiplyScalar(1.48), toneMapped: false })
          );
          heatLamp.rotation.x = Math.PI / 2;
          heatLamp.position.set(0.36, 1.28, 0);
          grp.add(belt, arch, heatLamp);
        } else if (t.type === 'sink') {
          const rim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.12, 0.98), this.mats.metal);
          rim.position.y = 0.82;
          const basin = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.76), this.mats.castIron);
          basin.position.y = 0.84;
          const water = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.05, 0.72), this.mats.water);
          water.position.y = 0.87;
          // Curved Gooseneck Chrome Faucet + Red/Blue Hot & Cold Taps!
          const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.36, 10), this.mats.metal);
          neck.position.set(0, 1.04, -0.35);
          const curve = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.034, 8, 12, Math.PI), this.mats.metal);
          curve.rotation.y = Math.PI / 2;
          curve.position.set(0, 1.22, -0.24);
          const hotTap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 8), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
          hotTap.position.set(-0.18, 0.91, -0.36);
          const coldTap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 8), new THREE.MeshStandardMaterial({ color: 0x3b82f6 }));
          coldTap.position.set(0.18, 0.91, -0.36);
          grp.add(rim, basin, water, neck, curve, hotTap, coldTap);
        } else if (t.type === 'trash') {
          const rim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.10, 0.98), this.mats.metal);
          rim.position.y = 0.82;
          const hole = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.12, 0.70), new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.95 }));
          hole.position.y = 0.83;
          grp.add(rim, hole);
        } else if (t.type === 'stove') {
          // Pro Commercial Range: Glowing Oven Glass Window + 4 Control Knobs + Cast-Iron Grate!
          const ovenWin = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.05), this.mats.ovenGlass);
          ovenWin.position.set(0, 0.32, 0.46);
          const ovenHandle = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.045, 0.08), this.mats.metal);
          ovenHandle.position.set(0, 0.56, 0.49);
          for (const kx of [-0.28, -0.10, 0.10, 0.28]) {
            const kMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 10), this.mats.brass);
            kMesh.rotation.x = Math.PI / 2;
            kMesh.position.set(kx, 0.69, 0.48);
            grp.add(kMesh);
          }
          const top = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.10, 0.99), this.mats.castIron);
          top.position.y = 0.82;
          const bMat = this.mats.burnerOff.clone();
          const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.05, 18), bMat);
          burner.position.y = 0.87;
          // Crossed cast-iron burner grate bars
          const g1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.06), this.mats.castIron);
          g1.position.y = 0.885;
          const g2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.76), this.mats.castIron);
          g2.position.y = 0.885;
          grp.add(ovenWin, ovenHandle, top, burner, g1, g2);
          vis.burnerMat = bMat;
        } else {
          // Glossy Overhanging Butcher-Block Wood Countertop!
          const top = new THREE.Mesh(new THREE.BoxGeometry(1.00, 0.12, 1.00), this.mats.woodTop);
          top.position.y = 0.82;
          top.castShadow = true;
          top.receiveShadow = true;
          grp.add(top);

          if (t.type === 'chop') {
            const board = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.055, 0.54), this.mats.board);
            board.position.set(0, 0.895, 0.02);
            board.castShadow = true;
            grp.add(board);
            // Gleaming tapered chef knife with riveted walnut handle
            const knifeGrp = new THREE.Group();
            knifeGrp.position.set(0.25, 0.94, 0.08);
            const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.36), this.mats.metal);
            const handle = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.075, 0.15), this.mats.woodTrim);
            handle.position.z = 0.24;
            knifeGrp.add(blade, handle);
            grp.add(knifeGrp);
            vis.knife = knifeGrp;
          }
        }

        // Golden Hover Selection Highlight Cap
        const hi = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.94, 1.02), this.mats.highlight);
        hi.position.y = 0.47;
        hi.visible = false;
        grp.add(hi);
        vis.highlight = hi;

        // 3D Multi-Tongue Animated Fire!
        const fireGrp = new THREE.Group();
        fireGrp.position.y = 0.95;
        fireGrp.visible = false;
        for (let f = 0; f < 4; f++) {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(0.24 - f * 0.035, 0.72 + f * 0.12, 8),
            f >= 2 ? this.mats.flameInner : this.mats.flameOuter
          );
          const ang = (f / 4) * Math.PI * 2;
          cone.position.set(Math.cos(ang) * 0.12, 0.36, Math.sin(ang) * 0.12);
          fireGrp.add(cone);
        }
        grp.add(fireGrp);
        vis.fireGroup = fireGrp;

        grp.add(vis.itemSlot);
      }

      this.kitchenGroup.add(grp);
      this.tileVisuals.set(`${t.c},${t.r}`, vis);
    }
  }

  // =========================================================================
  // High-Detail 3D Food, Gleaming Pots, Pans, Plates & Extinguisher
  // =========================================================================
  _buildItemMesh(item) {
    const g = new THREE.Group();
    if (!item) return g;
    const k = item.kind;

    if (k === 'extinguisher') {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.44, 16), this.mats.extRed);
      tank.position.y = 0.23; tank.castShadow = true;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.mats.extRed);
      dome.position.y = 0.45;
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.12, 10), this.mats.brass);
      valve.position.y = 0.56;
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 10), this.mats.castIron);
      horn.rotation.x = Math.PI / 2;
      horn.position.set(0, 0.55, 0.18);
      g.add(tank, dome, valve, horn);
      return g;
    }

    if (k === 'pot') {
      // Polished stainless steel stockpot with rolled rim & gleaming copper handles!
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.29, 0.36, 20), this.mats.metal);
      body.position.y = 0.18; body.castShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.024, 8, 22), this.mats.metal);
      rim.rotation.x = Math.PI / 2; rim.position.y = 0.36;
      g.add(body, rim);
      for (const s of [-1, 1]) {
        const h = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 12, Math.PI), this.mats.copper);
        h.position.set(s * 0.32, 0.27, 0);
        h.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2;
        g.add(h);
      }
      if (item.contents && item.contents.length > 0) {
        const base = item.contents[0].replace('_chopped', '');
        const col = item.burnt ? 0x1c1917 : (SOUP_COLORS[base] || 0xf59e0b);
        const level = 0.16 + (item.contents.length / (base === 'rice' || base === 'pasta' ? 1 : 3)) * 0.17;
        const broth = new THREE.Mesh(
          new THREE.CylinderGeometry(0.29, 0.27, 0.05, 18),
          new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.12, clearcoat: 1.0 })
        );
        broth.position.y = level;
        g.add(broth);
        // Floating 3D veggie chunks / bubbles right in the simmering broth!
        if (!item.burnt) {
          const chunkCol = base === 'onion' ? 0xfef3c7 : base === 'tomato' ? 0xfca5a5 : base === 'mushroom' ? 0x78533a : 0xffffff;
          for (let i = 0; i < Math.min(4, item.contents.length + 1); i++) {
            const a = (i / 4) * Math.PI * 2 + 0.5;
            const chunk = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshStandardMaterial({ color: chunkCol, roughness: 0.35 }));
            chunk.scale.y = 0.45;
            chunk.position.set(Math.cos(a) * 0.13, level + 0.03, Math.sin(a) * 0.13);
            g.add(chunk);
          }
        }
      }
      return g;
    }

    if (k === 'pan') {
      const skillet = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.11, 20), this.mats.castIron);
      skillet.position.y = 0.06; skillet.castShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.02, 8, 20), this.mats.castIron);
      rim.rotation.x = Math.PI / 2; rim.position.y = 0.115;
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 0.36, 10), this.mats.woodTrim);
      handle.rotation.x = Math.PI / 2 - 0.15;
      handle.position.set(0, 0.12, 0.42);
      const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 8), this.mats.brass);
      rivet.position.set(0, 0.10, 0.31);
      g.add(skillet, rim, handle, rivet);
      if (item.contents && item.contents.length > 0) {
        const rawFirst = item.contents[0];
        const isMush = rawFirst === 'mushroom_chopped';
        const col = item.burnt ? 0x1c1917 : (item.cooked_item ? (isMush ? 0x5c3a21 : 0x6d3b1e) : (isMush ? 0xa1887f : 0xe11d48));
        const patty = new THREE.Mesh(
          new THREE.CylinderGeometry(0.21, 0.21, 0.085, 16),
          new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.38, clearcoat: item.cooked_item ? 0.4 : 0.15 })
        );
        patty.position.y = 0.13;
        g.add(patty);
      }
      return g;
    }

    if (k === 'plate') {
      const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.37, 0.28, 0.06, 22),
        item.dirty ? this.mats.plateDirty : this.mats.plateClean
      );
      plate.position.y = 0.035; plate.castShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.018, 8, 22), item.dirty ? this.mats.plateDirty : this.mats.plateClean);
      rim.rotation.x = Math.PI / 2; rim.position.y = 0.062;
      g.add(plate, rim);

      if (item.dirty) {
        const smudge = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 12), new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.9 }));
        smudge.position.y = 0.066;
        g.add(smudge);
      } else if (item.items && item.items.length > 0) {
        const soup = item.items.find((x) => x.endsWith('_soup_cooked'));
        const isSushi = item.items.includes('nori') || item.items.includes('rice_cooked') || item.items.includes('fish_chopped') || item.items.includes('cucumber_chopped');
        const isPasta = item.items.includes('pasta_cooked') || item.items.includes('mushroom_fried');

        if (soup) {
          const base = soup.replace('_soup_cooked', '');
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.20, 0.17, 18), this.mats.plateClean);
          bowl.position.y = 0.13;
          const liq = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.22, 0.04, 18),
            new THREE.MeshPhysicalMaterial({ color: SOUP_COLORS[base] || 0xf59e0b, roughness: 0.1, clearcoat: 1.0 })
          );
          liq.position.y = 0.20;
          const herb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshStandardMaterial({ color: 0x22c55e }));
          herb.scale.y = 0.4; herb.position.y = 0.23;
          g.add(bowl, liq, herb);
        } else if (isSushi) {
          const fillCol = item.items.includes('fish_chopped') ? 0xfb7185 : (item.items.includes('cucumber_chopped') ? 0x22c55e : 0xe2e8f0);
          for (const ox of [-0.11, 0.11]) {
            const noriWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.14, 16), new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.65 }));
            noriWrap.position.set(ox, 0.13, -0.02);
            const riceCore = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.145, 16), this.mats.plateClean);
            riceCore.position.set(ox, 0.132, -0.02);
            const center = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.152, 12), new THREE.MeshPhysicalMaterial({ color: fillCol, roughness: 0.2, clearcoat: 0.6 }));
            center.position.set(ox, 0.135, -0.02);
            g.add(noriWrap, riceCore, center);
          }
          // Cute chopsticks & wasabi dot!
          const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.52, 6), this.mats.woodTrim);
          stick.rotation.z = Math.PI / 2; stick.position.set(0, 0.085, 0.18);
          const wasabi = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), new THREE.MeshStandardMaterial({ color: 0x84cc16 }));
          wasabi.position.set(0.22, 0.09, 0.08);
          g.add(stick, wasabi);
        } else if (isPasta) {
          // Layered swirling golden pasta coils!
          for (let r = 0; r < 2; r++) {
            const coil = new THREE.Mesh(
              new THREE.TorusGeometry(0.16 - r * 0.05, 0.045, 10, 18),
              new THREE.MeshPhysicalMaterial({ color: 0xfde047, roughness: 0.35, clearcoat: 0.3 })
            );
            coil.rotation.x = Math.PI / 2;
            coil.position.y = 0.10 + r * 0.045;
            g.add(coil);
          }
          if (item.items.includes('meat_cooked') || item.items.includes('mushroom_fried')) {
            const sauceCol = item.items.includes('meat_cooked') ? 0xdc2626 : 0x78533a;
            const sauce = new THREE.Mesh(
              new THREE.SphereGeometry(0.15, 14, 10),
              new THREE.MeshPhysicalMaterial({ color: sauceCol, roughness: 0.2, clearcoat: 0.7 })
            );
            sauce.scale.y = 0.45; sauce.position.y = 0.17;
            const basil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), new THREE.MeshStandardMaterial({ color: 0x22c55e }));
            basil.scale.set(1.3, 0.35, 0.8); basil.position.y = 0.22;
            g.add(sauce, basil);
          }
        } else {
          let stackY = 0.08;
          const hasBun = item.items.includes('bun');
          if (hasBun) {
            const botBun = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.075, 18), new THREE.MeshStandardMaterial({ color: 0xe6a84f, roughness: 0.6 }));
            botBun.position.y = stackY; g.add(botBun); stackY += 0.068;
          }
          if (item.items.includes('lettuce_chopped')) {
            const letM = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 }));
            letM.position.y = stackY; g.add(letM); stackY += 0.048;
          }
          if (item.items.includes('meat_cooked')) {
            const meatM = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.085, 16), new THREE.MeshPhysicalMaterial({ color: 0x6d3b1e, roughness: 0.38, clearcoat: 0.35 }));
            meatM.position.y = stackY; g.add(meatM); stackY += 0.062;
            if (hasBun) {
              const chz = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.025, 0.37), new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.25, clearcoat: 0.5 }));
              chz.position.y = stackY; chz.rotation.y = 0.45; g.add(chz); stackY += 0.022;
            }
          }
          if (item.items.includes('tomato_chopped')) {
            const tomM = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.05, 14), new THREE.MeshPhysicalMaterial({ color: 0xef4444, roughness: 0.2, clearcoat: 0.6 }));
            tomM.position.y = stackY; g.add(tomM); stackY += 0.048;
          }
          if (hasBun) {
            const topBun = new THREE.Mesh(
              new THREE.SphereGeometry(0.245, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
              new THREE.MeshPhysicalMaterial({ color: 0xd98a2b, roughness: 0.38, clearcoat: 0.35 })
            );
            topBun.position.y = stackY - 0.01;
            g.add(topBun);
            // 3D sesame seeds on top bun!
            const seedMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7 });
            for (const [sx, sy, sz] of [[0.08, 0.21, 0.06], [-0.09, 0.20, 0.05], [0.02, 0.22, -0.09], [-0.04, 0.22, 0.01]]) {
              const seed = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), seedMat);
              seed.scale.set(1.4, 0.6, 0.8);
              seed.position.set(sx, stackY + sy, sz);
              g.add(seed);
            }
          }
        }
      }
      return g;
    }

    // Raw or Chopped Individual Ingredients (Glossy PBR!)
    const isChopped = k.endsWith('_chopped');
    const base = k.replace('_chopped', '');
    const colorMap = {
      onion: 0xf5c542, tomato: 0xef4444, mushroom: 0xd6d3d1, lettuce: 0x22c55e,
      bun: 0xe6a84f, meat: 0xe11d48, meat_cooked: 0x6d3b1e, mushroom_fried: 0x5c3a21,
      rice: 0xffffff, rice_cooked: 0xffffff, nori: 0x14532d, fish: 0xfb923c,
      cucumber: 0x16a34a, pasta: 0xfde047, pasta_cooked: 0xfde047,
    };
    const mat = new THREE.MeshPhysicalMaterial({
      color: colorMap[base] || 0xf8fafc,
      roughness: 0.34,
      clearcoat: (base === 'tomato' || base === 'onion' || base === 'fish') ? 0.55 : 0.2,
    });

    if (isChopped) {
      for (let i = 0; i < 5; i++) {
        const piece = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.075, 0.13), mat);
        const a = (i / 5) * Math.PI * 2 + 0.3;
        piece.position.set(Math.cos(a) * 0.09, 0.05 + (i % 2) * 0.035, Math.sin(a) * 0.09);
        piece.rotation.y = a;
        piece.castShadow = true;
        g.add(piece);
      }
    } else if (base === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), mat);
      bun.scale.y = 0.68; bun.position.y = 0.14; bun.castShadow = true;
      g.add(bun);
    } else if (base === 'mushroom') {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 0.16, 12), new THREE.MeshStandardMaterial({ color: 0xfef3c7 }));
      stem.position.y = 0.08;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), new THREE.MeshPhysicalMaterial({ color: 0x8d6e63, roughness: 0.42, clearcoat: 0.25 }));
      cap.position.y = 0.14; cap.castShadow = true;
      g.add(stem, cap);
    } else if (base === 'nori') {
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.32), mat);
      sheet.position.y = 0.04; g.add(sheet);
    } else if (base === 'cucumber') {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.40, 12), mat);
      cyl.rotation.z = Math.PI / 2; cyl.position.y = 0.11; cyl.castShadow = true;
      g.add(cyl);
    } else if (base === 'fish') {
      const fillet = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.22), mat);
      fillet.position.y = 0.10; fillet.castShadow = true;
      g.add(fillet);
    } else {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 14), mat);
      orb.position.y = 0.18; orb.castShadow = true;
      g.add(orb);
      if (base === 'onion' || base === 'tomato') {
        const stem = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.13, 8), new THREE.MeshStandardMaterial({ color: 0x16a34a }));
        stem.position.y = 0.38; g.add(stem);
      }
    }
    return g;
  }

  // =========================================================================
  // Adorable Pixar / Overcooked! 2 Stylized Chef with Multi-Puff Toque Hat!
  // =========================================================================
  _createChefMesh(chefData) {
    const root = new THREE.Group();
    const col = new THREE.Color(chefData.color || '#38bdf8');

    // Soft Ground Contact AO Shadow
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), this.mats.aoShadow);
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.012;
    root.add(ao);

    // Iconic glowing colored Overcooked floor ring + front directional triangle
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.44, 28),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    root.add(ring);

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.13, 0.24, 3),
      new THREE.MeshBasicMaterial({ color: col })
    );
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(0, 0.035, 0.53);
    root.add(arrow);

    const body = new THREE.Group();
    root.add(body);

    const jacketMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, clearcoat: 0.15 });
    const accentMat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.36, clearcoat: 0.25 });
    const skinMat = new THREE.MeshPhysicalMaterial({ color: 0xf7caa2, roughness: 0.48, clearcoat: 0.1 });
    const cheekMat = new THREE.MeshStandardMaterial({ color: 0xfca5a5, roughness: 0.6 });
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, clearcoat: 1.0 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 });

    // Little Shoes
    const leftShoe = new THREE.Mesh(new THREE.SphereGeometry(0.10, 10, 8), shoeMat);
    leftShoe.scale.set(0.9, 0.65, 1.3); leftShoe.position.set(-0.12, 0.07, 0.04);
    const rightShoe = leftShoe.clone();
    rightShoe.position.set(0.12, 0.07, 0.04);
    body.add(leftShoe, rightShoe);

    // Double-Breasted White Chef Coat + Colored Front Apron + Gold Buttons
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.56, 16), jacketMat);
    torso.position.y = 0.42; torso.castShadow = true;
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.305, 0.36, 16, 1, false, -0.8, 1.6), accentMat);
    apron.position.y = 0.32;
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.055, 8, 18), accentMat);
    scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.69;
    body.add(torso, apron, scarf);

    for (const by of [0.54, 0.44]) {
      for (const bx of [-0.07, 0.07]) {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), this.mats.brass);
        btn.position.set(bx, by, 0.26);
        body.add(btn);
      }
    }

    // Expressive Head, Shiny Eyes with Catchlights, Cute Nose & Rosy Cheeks!
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.245, 18, 16), skinMat);
    head.position.y = 0.92; head.castShadow = true;
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), skinMat);
    nose.position.set(0, 0.90, 0.245);
    body.add(head, nose);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), eyeMat);
      eye.position.set(s * 0.095, 0.94, 0.215);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      glint.position.set(s * 0.095 + 0.012, 0.955, 0.248);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), cheekMat);
      cheek.scale.set(1.1, 0.65, 0.5);
      cheek.position.set(s * 0.145, 0.875, 0.205);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), skinMat);
      hand.position.set(s * 0.27, 0.50, 0.25); hand.castShadow = true;
      body.add(eye, glint, cheek, hand);
    }

    // Sculpted Multi-Puff Pleated Overcooked! 2 Chef Toque Hat!
    const hatGroup = new THREE.Group();
    hatGroup.position.y = 1.13;
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.195, 0.16, 16), jacketMat);
    hatBand.position.y = 0.05; hatBand.castShadow = true;
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.055, 16), accentMat);
    ribbon.position.y = 0.0;
    const topCenter = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), jacketMat);
    topCenter.position.y = 0.25; topCenter.castShadow = true;
    hatGroup.add(hatBand, ribbon, topCenter);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), jacketMat);
      puff.position.set(Math.cos(a) * 0.125, 0.20, Math.sin(a) * 0.125);
      puff.castShadow = true;
      hatGroup.add(puff);
    }
    body.add(hatGroup);

    const holdSlot = new THREE.Group();
    holdSlot.position.set(0, 0.48, 0.46);
    body.add(holdSlot);

    return {
      root, body, hat: hatGroup, leftShoe, rightShoe, holdSlot, holdKey: '',
      smoothX: chefData.x, smoothZ: chefData.z,
      smoothYaw: Math.atan2(chefData.fx, chefData.fz),
      walkPhase: 0,
    };
  }

  spawnParticle(x, y, z, color, vy = 1.2, size = 0.09, life = 0.55) {
    if (this.particles.length > 90) return;
    const m = new THREE.Mesh(
      this.particleGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.82 })
    );
    m.position.set(x, y, z);
    m.scale.setScalar(size);
    this.particleGroup.add(m);
    this.particles.push({
      mesh: m,
      baseSize: size,
      vx: (Math.random() - 0.5) * 0.9,
      vy,
      vz: (Math.random() - 0.5) * 0.9,
      life,
      maxLife: life,
    });
  }

  updateFromState(snap, dt, timeSec) {
    if (!snap || !snap.tiles || !snap.tiles.length) return;
    this.ensureKitchenBuilt(snap);

    this.conveyorTex.offset.y -= dt * 0.78;

    const highlighted = new Set();
    for (const ch of snap.chefs) {
      const tc = Math.floor(ch.x + ch.fx * 0.68);
      const tr = Math.floor(ch.z + ch.fz * 0.68);
      highlighted.add(`${tc},${tr}`);
    }

    let firePosSumX = 0, firePosSumZ = 0, fireCount = 0;
    let stoveSumX = 0, stoveSumZ = 0, stoveCount = 0;

    for (const t of snap.tiles) {
      const k = `${t.c},${t.r}`;
      const vis = this.tileVisuals.get(k);
      if (!vis) continue;

      if (vis.highlight) vis.highlight.visible = highlighted.has(k);

      if (vis.burnerMat) {
        const cooking = t.item && ((t.item.kind === 'pot' && t.item.contents.length > 0) || (t.item.kind === 'pan' && t.item.contents.length > 0));
        vis.burnerMat.color.setHex(cooking ? 0xf97316 : 0x1e293b);
        vis.burnerMat.emissive.setHex(cooking ? 0xea580c : 0x000000);
        vis.burnerMat.emissiveIntensity = cooking ? 2.1 + Math.sin(timeSec * 9) * 0.4 : 0;
        if (cooking) {
          stoveSumX += t.c + 0.5; stoveSumZ += t.r + 0.5; stoveCount++;
          if (Math.random() < dt * 5.2) {
            const isBurning = t.item.burn > 0.35;
            this.spawnParticle(t.c + 0.5, 1.25, t.r + 0.5, isBurning ? 0x334155 : 0xffffff, 1.2, isBurning ? 0.14 : 0.085, 0.72);
          }
        }
      }

      if (vis.fireGroup) {
        vis.fireGroup.visible = t.fire > 0;
        if (t.fire > 0) {
          firePosSumX += t.c + 0.5; firePosSumZ += t.r + 0.5; fireCount++;
          const s = 0.72 + t.fire * 0.48 + Math.sin(timeSec * 20 + t.c) * 0.16;
          vis.fireGroup.scale.set(s, s * 1.18, s);
          vis.fireGroup.rotation.y = timeSec * 5.5;
          if (Math.random() < dt * 8) {
            this.spawnParticle(t.c + 0.5, 1.45, t.r + 0.5, 0xf97316, 2.0, 0.075, 0.45);
          }
        }
      }

      const itemSig = JSON.stringify([t.item, t.dirty_stack, t.clean_stack]);
      if (vis.itemKey !== itemSig) {
        vis.itemKey = itemSig;
        while (vis.itemSlot.children.length) vis.itemSlot.remove(vis.itemSlot.children[0]);
        if (t.item) vis.itemSlot.add(this._buildItemMesh(t.item));
        for (let i = 0; i < Math.min(4, t.dirty_stack); i++) {
          const pm = this._buildItemMesh({ kind: 'plate', dirty: true, items: [] });
          pm.position.set(t.type === 'sink' ? -0.22 : 0, i * 0.07, 0);
          vis.itemSlot.add(pm);
        }
        for (let i = 0; i < Math.min(4, t.clean_stack); i++) {
          const pm = this._buildItemMesh({ kind: 'plate', dirty: false, items: [] });
          pm.position.set(t.type === 'sink' ? 0.24 : 0, i * 0.07, 0);
          vis.itemSlot.add(pm);
        }
      }
    }

    // Dynamic Ray-Traced-Feel Flickering Point Lights for Fires & Active Stoves!
    if (fireCount > 0) {
      this.fireLight.position.set(firePosSumX / fireCount, 1.9, firePosSumZ / fireCount);
      this.fireLight.intensity = 6.5 + Math.sin(timeSec * 24) * 2.0;
    } else {
      this.fireLight.intensity *= 0.85;
    }
    if (stoveCount > 0) {
      this.stoveGlowLight.position.set(stoveSumX / stoveCount, 1.5, stoveSumZ / stoveCount);
      this.stoveGlowLight.intensity = 2.4 + Math.sin(timeSec * 7) * 0.35;
    } else {
      this.stoveGlowLight.intensity *= 0.85;
    }

    // Update Chefs
    const seenChefs = new Set();
    for (const ch of snap.chefs) {
      seenChefs.add(ch.idx);
      let cm = this.chefMeshes.get(ch.idx);
      if (!cm) {
        cm = this._createChefMesh(ch);
        this.dynamicGroup.add(cm.root);
        this.chefMeshes.set(ch.idx, cm);
      }

      const lerpAlpha = 1 - Math.exp(-18 * dt);
      cm.smoothX += (ch.x - cm.smoothX) * lerpAlpha;
      cm.smoothZ += (ch.z - cm.smoothZ) * lerpAlpha;
      const targetYaw = Math.atan2(ch.fx, ch.fz);
      const diff = Math.atan2(Math.sin(targetYaw - cm.smoothYaw), Math.cos(targetYaw - cm.smoothYaw));
      cm.smoothYaw += diff * (1 - Math.exp(-16 * dt));

      cm.root.position.set(cm.smoothX, 0, cm.smoothZ);
      cm.root.rotation.y = cm.smoothYaw;

      const spd = Math.hypot(ch.vx, ch.vz);
      if (spd > 0.3) {
        cm.walkPhase += dt * (ch.dashing ? 24 : 14);
        cm.body.position.y = Math.abs(Math.sin(cm.walkPhase)) * 0.11;
        cm.body.rotation.z = Math.sin(cm.walkPhase) * 0.10;
        cm.hat.rotation.z = -Math.sin(cm.walkPhase) * 0.08;
        cm.leftShoe.position.z = 0.04 + Math.sin(cm.walkPhase) * 0.11;
        cm.rightShoe.position.z = 0.04 - Math.sin(cm.walkPhase) * 0.11;
      } else {
        cm.body.position.y *= 0.85;
        cm.body.rotation.z *= 0.85;
        cm.hat.rotation.z *= 0.85;
      }

      if (ch.chopping) {
        cm.body.rotation.x = Math.sin(timeSec * 24) * 0.14;
        const tc = Math.floor(ch.x + ch.fx * 0.68);
        const tr = Math.floor(ch.z + ch.fz * 0.68);
        const vis = this.tileVisuals.get(`${tc},${tr}`);
        if (vis && vis.knife) vis.knife.position.y = 0.94 + Math.abs(Math.sin(timeSec * 26)) * 0.15;
        if (Math.random() < dt * 11) {
          this.spawnParticle(tc + 0.5, 1.0, tr + 0.5, 0xfef08a, 1.5, 0.045, 0.32);
        }
      } else if (ch.washing) {
        cm.body.rotation.z = Math.sin(timeSec * 16) * 0.12;
        if (Math.random() < dt * 10) {
          this.spawnParticle(ch.x + ch.fx * 0.65, 1.0, ch.z + ch.fz * 0.65, 0xbae6fd, 1.3, 0.06, 0.42);
        }
      } else if (ch.spraying) {
        if (Math.random() < dt * 22) {
          this.spawnParticle(ch.x + ch.fx * 0.85, 0.85, ch.z + ch.fz * 0.85, 0xf8fafc, 0.55, 0.13, 0.36);
        }
      } else {
        cm.body.rotation.x *= 0.85;
      }

      const hKey = JSON.stringify(ch.holding);
      if (cm.holdKey !== hKey) {
        cm.holdKey = hKey;
        while (cm.holdSlot.children.length) cm.holdSlot.remove(cm.holdSlot.children[0]);
        if (ch.holding) cm.holdSlot.add(this._buildItemMesh(ch.holding));
      }
    }
    for (const [idx, cm] of this.chefMeshes.entries()) {
      if (!seenChefs.has(idx)) {
        this.dynamicGroup.remove(cm.root);
        this.chefMeshes.delete(idx);
      }
    }

    // Floor Items with Glowing Pickup Ring
    const seenFloor = new Set();
    for (const fi of snap.floor_items || []) {
      seenFloor.add(fi.id);
      let m = this.floorMeshes.get(fi.id);
      if (!m) {
        const wrap = new THREE.Group();
        const itemMesh = this._buildItemMesh(fi.item);
        const halo = new THREE.Mesh(
          new THREE.RingGeometry(0.24, 0.34, 22),
          new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
        );
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = 0.02;
        wrap.add(halo, itemMesh);
        wrap.userData.halo = halo;
        this.dynamicGroup.add(wrap);
        this.floorMeshes.set(fi.id, wrap);
        m = wrap;
      }
      m.position.set(fi.x, 0.03, fi.z);
      const nearChef = (snap.chefs || []).some((ch) => Math.hypot(ch.x - fi.x, ch.z - fi.z) <= 1.25);
      if (m.userData.halo) {
        m.userData.halo.material.color.setHex(nearChef ? 0x4ade80 : 0xfef08a);
        m.userData.halo.material.opacity = nearChef ? 0.94 : 0.48;
      }
    }
    for (const [id, m] of this.floorMeshes.entries()) {
      if (!seenFloor.has(id)) {
        this.dynamicGroup.remove(m);
        this.floorMeshes.delete(id);
      }
    }

    // 3D Parabolic Flying Thrown Ingredients
    const seenThrown = new Set();
    for (const th of snap.thrown_items || []) {
      seenThrown.add(th.id);
      let m = this.thrownMeshes.get(th.id);
      if (!m) {
        m = this._buildItemMesh({ kind: th.kind });
        this.dynamicGroup.add(m);
        this.thrownMeshes.set(th.id, m);
      }
      m.position.set(th.x, th.y, th.z);
      m.rotation.x += dt * 9;
      m.rotation.z += dt * 7;
    }
    for (const [id, m] of this.thrownMeshes.entries()) {
      if (!seenThrown.has(id)) {
        this.dynamicGroup.remove(m);
        this.thrownMeshes.delete(id);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particleGroup.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const sc = p.baseSize * (0.4 + 0.95 * (1 - p.life / p.maxLife));
        p.mesh.scale.setScalar(sc);
        p.mesh.material.opacity = (p.life / p.maxLife) * 0.82;
      }
    }
  }

  projectToScreen(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z < 1,
    };
  }

  render() {
    if (this.quality === 'ultra' && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
