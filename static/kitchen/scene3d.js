// =========================================================================
// OVERCOOKED! 2 — 3D STYLIZED ONION KINGDOM KITCHEN RENDERER (Three.js)
// Chunky toy-like low-poly PBR counters, sizzling frying pans, bubbling soup
// pots, animated cutting knives, moving serving conveyor belt, flickering
// 3D flames, adorable pleated-toque chefs, and 3D parabolic thrown foods!
// =========================================================================
import * as THREE from 'three';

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
  onion:    0xfacc15,
  tomato:   0xef4444,
  mushroom: 0xa8927b,
  rice:     0xffffff,
  pasta:    0xfde047,
};

function makeCheckeredFloorTex(theme = 'bistro') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const palettes = {
    bistro:      ['#f6ebd9', '#e5cfa9'],
    coastal:     ['#e6f4f1', '#c7e3de'],
    dojo:        ['#efe4c4', '#d8c593'],
    trattoria:   ['#f5e4d4', '#dfa883'],
    nightmarket: ['#cbd5e1', '#94a3b8'],
    banquet:     ['#fbf3df', '#e5cc9b'],
  };
  const [c1, c2] = palettes[theme] || palettes.bistro;
  g.fillStyle = c1; g.fillRect(0, 0, 256, 256);
  g.fillStyle = c2;
  g.fillRect(0, 0, 128, 128);
  g.fillRect(128, 128, 128, 128);
  g.strokeStyle = 'rgba(110, 75, 42, 0.16)';
  g.lineWidth = 4;
  g.strokeRect(2, 2, 124, 124);
  g.strokeRect(130, 2, 124, 124);
  g.strokeRect(2, 130, 124, 124);
  g.strokeRect(130, 130, 124, 124);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrateLidTex(kind) {
  const meta = CRATE_EMBLEMS[kind] || CRATE_EMBLEMS.onion;
  const c = document.createElement('canvas');
  c.width = 160; c.height = 160;
  const g = c.getContext('2d');
  // Warm wooden crate planks
  g.fillStyle = '#c48a47';
  g.fillRect(0, 0, 160, 160);
  g.strokeStyle = '#7c4d1e';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 150, 150);
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(10, 53); g.lineTo(150, 53);
  g.moveTo(10, 107); g.lineTo(150, 107);
  g.stroke();

  // Bold circular Overcooked emblem badge
  g.fillStyle = meta.bg;
  g.beginPath(); g.arc(80, 80, 48, 0, Math.PI * 2); g.fill();
  g.strokeStyle = meta.ring;
  g.lineWidth = 7;
  g.stroke();

  g.font = '64px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(meta.emoji, 80, 84);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeConveyorTex() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#334155';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#475569';
  for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 14);
  // Bright Overcooked yellow chevrons!
  g.strokeStyle = '#facc15';
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let y = 32; y < 128; y += 64) {
    g.beginPath();
    g.moveTo(28, y + 14); g.lineTo(64, y - 14); g.lineTo(100, y + 14);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class KitchenScene3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2d2420);

    // Classic Overcooked! 2 tilted 3/4 overhead isometric-feel camera!
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 80);

    // Warm cozy Onion Kingdom lighting!
    const hemi = new THREE.HemisphereLight(0xfff7e6, 0x6b4c35, 0.92);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.38);
    sun.position.set(11, 18, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 42;
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 10;
    sun.shadow.camera.bottom = -10;
    sun.shadow.bias = -0.001;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0x93c5fd, 0.35);
    fill.position.set(-10, 10, -8);
    this.scene.add(fill);

    // Shared materials
    this.mats = {
      woodTop: new THREE.MeshStandardMaterial({ color: 0xe3b478, roughness: 0.55 }),
      woodCabinet: new THREE.MeshStandardMaterial({ color: 0xfff3de, roughness: 0.65 }),
      woodTrim: new THREE.MeshStandardMaterial({ color: 0x9c6230, roughness: 0.6 }),
      stoveBody: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.35 }),
      burnerOff: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }),
      burnerOn: new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.4 }),
      metal: new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.28, metalness: 0.72 }),
      copper: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.65 }),
      castIron: new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.5, metalness: 0.45 }),
      plateClean: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }),
      plateDirty: new THREE.MeshStandardMaterial({ color: 0xc2b29f, roughness: 0.75 }),
      water: new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, transparent: true, opacity: 0.82 }),
      trash: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 }),
      board: new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.65 }),
      extRed: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.2 }),
      gapWater: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 }),
      highlight: new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.34, depthWrite: false }),
      flameOuter: new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88 }),
      flameInner: new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 }),
    };

    this.conveyorTex = makeConveyorTex();
    this.crateTexCache = {};

    this.kitchenGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.particleGroup = new THREE.Group();
    this.scene.add(this.kitchenGroup, this.dynamicGroup, this.particleGroup);

    this.tileVisuals = new Map(); // "c,r" -> { group, highlight, knife, fireGroup, itemSlot, extraSlot }
    this.chefMeshes = new Map();  // idx -> { root, body, hat, holdSlot, ring, smoothX, smoothZ, smoothYaw, walkPhase }
    this.thrownMeshes = new Map();
    this.floorMeshes = new Map();
    this.particles = [];

    this.cols = 13;
    this.rows = 8;
    this.builtKey = '';

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  _getCrateTex(kind) {
    if (!this.crateTexCache[kind]) this.crateTexCache[kind] = makeCrateLidTex(kind);
    return this.crateTexCache[kind];
  }

  // Build static 3D kitchen architecture once per shift/layout!
  ensureKitchenBuilt(snap) {
    const key = `${snap.kitchen_id}_${snap.cols}x${snap.rows}_${snap.theme}`;
    if (this.builtKey === key) return;
    this.builtKey = key;
    this.cols = snap.cols;
    this.rows = snap.rows;

    // Clear previous static geometry
    while (this.kitchenGroup.children.length) this.kitchenGroup.remove(this.kitchenGroup.children[0]);
    this.tileVisuals.clear();

    // Position camera cleanly centered on the entire kitchen!
    const cx = this.cols / 2;
    const cz = this.rows / 2;
    this.camera.position.set(cx, 12.6, cz + 9.4);
    this.camera.lookAt(cx, 0.35, cz + 0.15);

    // 1. Checkered Kitchen Floor
    const floorTex = makeCheckeredFloorTex(snap.theme);
    floorTex.repeat.set(this.cols / 2, this.rows / 2);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(this.cols, this.rows),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, cz);
    floor.receiveShadow = true;
    this.kitchenGroup.add(floor);

    // 2. Cozy Wooden Restaurant Outer Surround & Back Wall (6 World Themes!)
    const wallColors = {
      bistro:      0x5c3c24,
      coastal:     0x1e4e5f,
      dojo:        0x6b2121,
      trattoria:   0x4d5e37,
      nightmarket: 0x31234a,
      banquet:     0x5c242c,
    };
    const wallMat = new THREE.MeshStandardMaterial({
      color: wallColors[snap.theme] || 0x5c3c24,
      roughness: 0.75,
    });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(this.cols + 2.4, 2.2, 0.45), wallMat);
    backWall.position.set(cx, 1.0, -0.35);
    backWall.receiveShadow = true;
    this.kitchenGroup.add(backWall);

    // Warm brass rail & decorative hanging pans on back wall!
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, this.cols - 1.5, 8), this.mats.copper);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(cx, 1.75, -0.08);
    this.kitchenGroup.add(rail);

    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, this.rows + 1.2), wallMat);
    sideL.position.set(-0.3, 0.65, cz);
    this.kitchenGroup.add(sideL);

    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, this.rows + 1.2), wallMat);
    sideR.position.set(this.cols + 0.3, 0.65, cz);
    this.kitchenGroup.add(sideR);

    // Subtle dark wood floor apron outside the kitchen
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(this.cols + 18, this.rows + 14),
      new THREE.MeshStandardMaterial({ color: 0x261d17, roughness: 0.9 })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(cx, -0.06, cz);
    this.kitchenGroup.add(apron);

    // 3. Build every interactive counter / station tile!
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
        extraSlot: new THREE.Group(),
        itemKey: '',
      };
      vis.itemSlot.position.y = 0.88;
      vis.extraSlot.position.y = 0.88;

      if (t.type === 'gap') {
        // Open Overcooked! 2 throw-pass chasm with glowing blue water/void beneath & striped bumper edge!
        const chasm = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 0.98), this.mats.gapWater);
        chasm.position.y = 0.02;
        grp.add(chasm);
        const railEdge = new THREE.Mesh(
          new THREE.BoxGeometry(0.96, 0.24, 0.96),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, transparent: true, opacity: 0.28 })
        );
        railEdge.position.y = 0.14;
        grp.add(railEdge);
      } else {
        // Base Cabinet Counter Block (0.96 x 0.82 x 0.96)
        const baseColorMat = t.type === 'stove' ? this.mats.stoveBody
                           : t.type === 'trash' ? this.mats.trash
                           : t.type === 'serve' ? this.mats.stoveBody
                           : this.mats.woodCabinet;
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.78, 0.95), baseColorMat);
        base.position.y = 0.39;
        base.castShadow = true;
        base.receiveShadow = true;
        grp.add(base);

        // Cabinet front trim & brass handle for cozy kitchen detail
        if (t.type === 'counter' || t.type === 'chop' || t.type === 'plate_return') {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.52, 0.05), this.mats.woodTrim);
          panel.position.set(0, 0.38, 0.47);
          grp.add(panel);
        }

        // Counter Top Surface by Station Type
        if (t.type === 'crate') {
          const lidMat = new THREE.MeshStandardMaterial({ map: this._getCrateTex(t.crate_kind), roughness: 0.58 });
          const crateBox = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.16, 0.96), [
            this.mats.woodTrim, this.mats.woodTrim, lidMat, this.mats.woodTrim, this.mats.woodTrim, this.mats.woodTrim,
          ]);
          crateBox.position.y = 0.82;
          crateBox.castShadow = true;
          grp.add(crateBox);
        } else if (t.type === 'serve') {
          // Animated Moving Conveyor Belt Serving Pass!
          const beltMat = new THREE.MeshStandardMaterial({ map: this.conveyorTex, roughness: 0.4 });
          const belt = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.96), beltMat);
          belt.position.y = 0.82;
          grp.add(belt);
          // Warm glowing gold pass frame
          const arch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.98), this.mats.copper);
          arch.position.set(0.45, 1.04, 0);
          grp.add(arch);
        } else if (t.type === 'sink') {
          const rim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.12, 0.98), this.mats.metal);
          rim.position.y = 0.82;
          grp.add(rim);
          const water = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.06, 0.72), this.mats.water);
          water.position.y = 0.86;
          grp.add(water);
          // Chrome faucet neck
          const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.38, 8), this.mats.metal);
          faucet.position.set(0, 1.04, -0.35);
          grp.add(faucet);
          const spout = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.24), this.mats.metal);
          spout.position.set(0, 1.2, -0.24);
          grp.add(spout);
        } else if (t.type === 'trash') {
          const hole = new THREE.Mesh(
            new THREE.BoxGeometry(0.72, 0.14, 0.72),
            new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 })
          );
          hole.position.y = 0.82;
          grp.add(hole);
        } else if (t.type === 'stove') {
          const top = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.1, 0.98), this.mats.castIron);
          top.position.y = 0.82;
          grp.add(top);
          const bMat = this.mats.burnerOff.clone();
          const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.05, 16), bMat);
          burner.position.y = 0.87;
          grp.add(burner);
          vis.burnerMat = bMat;
        } else {
          // Warm butcher-block top (Plain Counter, Chopping Board, Plate Return)
          const top = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.12, 0.98), this.mats.woodTop);
          top.position.y = 0.82;
          top.castShadow = true;
          top.receiveShadow = true;
          grp.add(top);

          if (t.type === 'chop') {
            const board = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.52), this.mats.board);
            board.position.set(0, 0.89, 0.02);
            grp.add(board);
            // Animated silver chef knife!
            const knifeGrp = new THREE.Group();
            knifeGrp.position.set(0.24, 0.93, 0.08);
            const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.34), this.mats.metal);
            const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.14), this.mats.castIron);
            handle.position.z = 0.22;
            knifeGrp.add(blade, handle);
            grp.add(knifeGrp);
            vis.knife = knifeGrp;
          }
        }

        // Subtle golden selection highlight cap (shown when a chef faces this counter!)
        const hi = new THREE.Mesh(new THREE.BoxGeometry(1.01, 0.92, 1.01), this.mats.highlight);
        hi.position.y = 0.46;
        hi.visible = false;
        grp.add(hi);
        vis.highlight = hi;

        // 3D Animated Fire Group (hidden until pot/pan burns!)
        const fireGrp = new THREE.Group();
        fireGrp.position.y = 0.95;
        fireGrp.visible = false;
        for (let f = 0; f < 3; f++) {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(0.22 - f * 0.04, 0.65 + f * 0.14, 7),
            f === 2 ? this.mats.flameInner : this.mats.flameOuter
          );
          cone.position.set((f - 1) * 0.14, 0.32, (f % 2 - 0.5) * 0.12);
          fireGrp.add(cone);
        }
        grp.add(fireGrp);
        vis.fireGroup = fireGrp;

        grp.add(vis.itemSlot, vis.extraSlot);
      }

      this.kitchenGroup.add(grp);
      this.tileVisuals.set(`${t.c},${t.r}`, vis);
    }
  }

  // ---------------------------------------------------------------------
  // Build Chunky 3D Food, Pot, Pan, Plate & Extinguisher Meshes!
  // ---------------------------------------------------------------------
  _buildItemMesh(item) {
    const g = new THREE.Group();
    if (!item) return g;
    const k = item.kind;

    if (k === 'extinguisher') {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.46, 12), this.mats.extRed);
      tank.position.y = 0.24;
      tank.castShadow = true;
      const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.24), this.mats.castIron);
      nozzle.position.set(0, 0.50, 0.08);
      g.add(tank, nozzle);
      return g;
    }

    if (k === 'pot') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.36, 16), this.mats.metal);
      body.position.y = 0.18;
      body.castShadow = true;
      g.add(body);
      // Twin side handles
      for (const s of [-1, 1]) {
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.14), this.mats.castIron);
        h.position.set(s * 0.34, 0.28, 0);
        g.add(h);
      }
      // Colored bubbling broth inside pot!
      if (item.contents && item.contents.length > 0) {
        const base = item.contents[0].replace('_chopped', '');
        const col = item.burnt ? 0x1c1917 : (SOUP_COLORS[base] || 0xfacc15);
        const level = 0.16 + (item.contents.length / 3) * 0.18;
        const broth = new THREE.Mesh(
          new THREE.CylinderGeometry(0.27, 0.25, 0.06, 14),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.25 })
        );
        broth.position.y = level;
        g.add(broth);
      }
      return g;
    }

    if (k === 'pan') {
      const skillet = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.27, 0.11, 16), this.mats.castIron);
      skillet.position.y = 0.06;
      skillet.castShadow = true;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.34), this.mats.woodTrim);
      handle.position.set(0, 0.09, 0.36);
      g.add(skillet, handle);
      if (item.contents && item.contents.length > 0) {
        const rawFirst = item.contents[0];
        const isMush = rawFirst === 'mushroom_chopped';
        const col = item.burnt ? 0x1c1917 : (item.cooked_item ? (isMush ? 0x5c3a21 : 0x6d3b1e) : (isMush ? 0xa1887f : 0xe11d48));
        const patty = new THREE.Mesh(
          new THREE.CylinderGeometry(0.20, 0.20, 0.08, 12),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 })
        );
        patty.position.y = 0.12;
        g.add(patty);
      }
      return g;
    }

    if (k === 'plate') {
      const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.28, 0.06, 18),
        item.dirty ? this.mats.plateDirty : this.mats.plateClean
      );
      plate.position.y = 0.035;
      plate.castShadow = true;
      g.add(plate);

      if (item.dirty) {
        // Brownish sauce smudge on dirty plate!
        const smudge = new THREE.Mesh(
          new THREE.CylinderGeometry(0.20, 0.20, 0.02, 10),
          new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.9 })
        );
        smudge.position.y = 0.065;
        g.add(smudge);
      } else if (item.items && item.items.length > 0) {
        // Render plated Soup, Sushi Maki, Pasta Bowl, OR stacked Burger / Salad!
        const soup = item.items.find((x) => x.endsWith('_soup_cooked'));
        const isSushi = item.items.includes('nori') || item.items.includes('rice_cooked') || item.items.includes('fish_chopped') || item.items.includes('cucumber_chopped');
        const isPasta = item.items.includes('pasta_cooked') || item.items.includes('mushroom_fried');

        if (soup) {
          const base = soup.replace('_soup_cooked', '');
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.20, 0.16, 14), this.mats.plateClean);
          bowl.position.y = 0.12;
          const liq = new THREE.Mesh(
            new THREE.CylinderGeometry(0.23, 0.21, 0.04, 14),
            new THREE.MeshStandardMaterial({ color: SOUP_COLORS[base] || 0xfacc15, roughness: 0.2 })
          );
          liq.position.y = 0.19;
          const herb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshStandardMaterial({ color: 0x22c55e }));
          herb.position.y = 0.22;
          g.add(bowl, liq, herb);
        } else if (isSushi) {
          const fillCol = item.items.includes('fish_chopped') ? 0xfb7185 : (item.items.includes('cucumber_chopped') ? 0x22c55e : 0xe2e8f0);
          for (const ox of [-0.11, 0.11]) {
            const noriWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.7 }));
            noriWrap.position.set(ox, 0.13, 0);
            const riceCore = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.145, 12), this.mats.plateClean);
            riceCore.position.set(ox, 0.132, 0);
            const center = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.15, 10), new THREE.MeshStandardMaterial({ color: fillCol }));
            center.position.set(ox, 0.135, 0);
            g.add(noriWrap, riceCore, center);
          }
        } else if (isPasta) {
          const nest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.20, 0.11, 14), new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.55 }));
          nest.position.y = 0.11;
          g.add(nest);
          if (item.items.includes('meat_cooked') || item.items.includes('mushroom_fried')) {
            const sauceCol = item.items.includes('meat_cooked') ? 0xdc2626 : 0x78533a;
            const sauce = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshStandardMaterial({ color: sauceCol, roughness: 0.35 }));
            sauce.scale.y = 0.55;
            sauce.position.y = 0.18;
            g.add(sauce);
          }
        } else {
          let stackY = 0.08;
          const hasBun = item.items.includes('bun');
          if (hasBun) {
            const botBun = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 14), new THREE.MeshStandardMaterial({ color: 0xe6a84f, roughness: 0.65 }));
            botBun.position.y = stackY; g.add(botBun); stackY += 0.07;
          }
          if (item.items.includes('lettuce_chopped')) {
            const letM = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.05, 10), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 }));
            letM.position.y = stackY; g.add(letM); stackY += 0.05;
          }
          if (item.items.includes('meat_cooked')) {
            const meatM = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0x6d3b1e, roughness: 0.55 }));
            meatM.position.y = stackY; g.add(meatM); stackY += 0.065;
            if (hasBun) {
              const chz = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.025, 0.36), new THREE.MeshStandardMaterial({ color: 0xfacc15 }));
              chz.position.y = stackY; chz.rotation.y = 0.4; g.add(chz); stackY += 0.02;
            }
          }
          if (item.items.includes('tomato_chopped')) {
            const tomM = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }));
            tomM.position.y = stackY; g.add(tomM); stackY += 0.05;
          }
          if (hasBun) {
            const topBun = new THREE.Mesh(
              new THREE.SphereGeometry(0.24, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
              new THREE.MeshStandardMaterial({ color: 0xd98a2b, roughness: 0.55 })
            );
            topBun.position.y = stackY - 0.01;
            g.add(topBun);
          }
        }
      }
      return g;
    }

    // Raw or Chopped Individual Ingredients
    const isChopped = k.endsWith('_chopped');
    const base = k.replace('_chopped', '');
    const colorMap = {
      onion: 0xf5c542,
      tomato: 0xef4444,
      mushroom: 0xd6d3d1,
      lettuce: 0x22c55e,
      bun: 0xe6a84f,
      meat: 0xe11d48,
      meat_cooked: 0x6d3b1e,
      mushroom_fried: 0x5c3a21,
      rice: 0xffffff,
      rice_cooked: 0xffffff,
      nori: 0x14532d,
      fish: 0xfb923c,
      cucumber: 0x16a34a,
      pasta: 0xfde047,
      pasta_cooked: 0xfde047,
    };
    const mat = new THREE.MeshStandardMaterial({ color: colorMap[base] || 0xf8fafc, roughness: 0.5 });

    if (isChopped) {
      // Crisp pile of sliced/diced pieces!
      for (let i = 0; i < 4; i++) {
        const piece = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.14), mat);
        const a = (i / 4) * Math.PI * 2 + 0.4;
        piece.position.set(Math.cos(a) * 0.09, 0.05 + (i % 2) * 0.04, Math.sin(a) * 0.09);
        piece.rotation.y = a;
        g.add(piece);
      }
    } else if (base === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), mat);
      bun.scale.y = 0.68;
      bun.position.y = 0.14;
      g.add(bun);
    } else if (base === 'mushroom') {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0xfef3c7 }));
      stem.position.y = 0.08;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.20, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: 0x8d6e63 }));
      cap.position.y = 0.14;
      g.add(stem, cap);
    } else {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), mat);
      orb.position.y = 0.18;
      orb.castShadow = true;
      g.add(orb);
      if (base === 'onion' || base === 'tomato') {
        const stem = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 6), new THREE.MeshStandardMaterial({ color: 0x16a34a }));
        stem.position.y = 0.37;
        g.add(stem);
      }
    }
    return g;
  }

  // ---------------------------------------------------------------------
  // Build Adorable Stylized Overcooked! 2 Chef Avatar!
  // ---------------------------------------------------------------------
  _createChefMesh(chefData) {
    const root = new THREE.Group();
    const col = new THREE.Color(chefData.color || '#38bdf8');

    // Iconic glowing colored Overcooked base ring + directional front arrow!
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.44, 24),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    root.add(ring);

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.24, 3),
      new THREE.MeshBasicMaterial({ color: col })
    );
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(0, 0.04, 0.52);
    root.add(arrow);

    const body = new THREE.Group();
    root.add(body);

    // Chunky White Chef Jacket + Colored Apron Accent
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    const accentMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf6c9a2, roughness: 0.55 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.58, 12), jacketMat);
    torso.position.y = 0.40;
    torso.castShadow = true;
    body.add(torso);

    // Colored neckerchief / scarf
    const scarf = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.26, 0.11, 12), accentMat);
    scarf.position.y = 0.68;
    body.add(scarf);

    // Round cute head + expressive eyes
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), skinMat);
    head.position.y = 0.90;
    head.castShadow = true;
    body.add(head);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), darkMat);
      eye.position.set(s * 0.09, 0.92, 0.21);
      body.add(eye);
      // Cute outstretched hands
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), skinMat);
      hand.position.set(s * 0.26, 0.50, 0.24);
      body.add(hand);
    }

    // Iconic Puffy White Pleated Chef Toque Hat!
    const hatGroup = new THREE.Group();
    hatGroup.position.y = 1.12;
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.19, 0.16, 12), jacketMat);
    hatBand.position.y = 0.04;
    const hatPuff = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), jacketMat);
    hatPuff.position.y = 0.22;
    hatPuff.scale.set(1.06, 0.85, 1.06);
    hatPuff.castShadow = true;
    // Colored ribbon on hat so team color pops from overhead camera!
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.055, 12), accentMat);
    ribbon.position.y = 0.0;
    hatGroup.add(hatBand, hatPuff, ribbon);
    body.add(hatGroup);

    const holdSlot = new THREE.Group();
    holdSlot.position.set(0, 0.48, 0.44);
    body.add(holdSlot);

    return {
      root,
      body,
      hat: hatGroup,
      holdSlot,
      holdKey: '',
      smoothX: chefData.x,
      smoothZ: chefData.z,
      smoothYaw: Math.atan2(chefData.fx, chefData.fz),
      walkPhase: 0,
    };
  }

  // Spawn fluffy steam / chop / foam / dash particles!
  spawnParticle(x, y, z, color, vy = 1.2, size = 0.09, life = 0.55) {
    if (this.particles.length > 75) return;
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(size, 6, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 })
    );
    m.position.set(x, y, z);
    this.particleGroup.add(m);
    this.particles.push({
      mesh: m,
      vx: (Math.random() - 0.5) * 0.9,
      vy,
      vz: (Math.random() - 0.5) * 0.9,
      life,
      maxLife: life,
    });
  }

  // ---------------------------------------------------------------------
  // Sync Authoritative Server Snapshot & Smooth 60 FPS Animation!
  // ---------------------------------------------------------------------
  updateFromState(snap, dt, timeSec) {
    if (!snap || !snap.tiles || !snap.tiles.length) return;
    this.ensureKitchenBuilt(snap);

    // Animate conveyor belt scrolling
    this.conveyorTex.offset.y -= dt * 0.75;

    // Determine which tile each chef is facing for crisp golden counter highlighting
    const highlighted = new Set();
    for (const ch of snap.chefs) {
      const tc = Math.floor(ch.x + ch.fx * 0.68);
      const tr = Math.floor(ch.z + ch.fz * 0.68);
      highlighted.add(`${tc},${tr}`);
    }

    // 1. Update Tiles (Items on counters, Stove Glow, Fires, Knife Chopping, Plate Stacks!)
    for (const t of snap.tiles) {
      const k = `${t.c},${t.r}`;
      const vis = this.tileVisuals.get(k);
      if (!vis) continue;

      if (vis.highlight) vis.highlight.visible = highlighted.has(k);

      // Stove burner glow + rising steam puffs when simmering!
      if (vis.burnerMat) {
        const cooking = t.item && ((t.item.kind === 'pot' && t.item.contents.length > 0) || (t.item.kind === 'pan' && t.item.contents.length > 0));
        vis.burnerMat.color.setHex(cooking ? 0xf97316 : 0x1e293b);
        vis.burnerMat.emissive.setHex(cooking ? 0xea580c : 0x000000);
        vis.burnerMat.emissiveIntensity = cooking ? 1.3 + Math.sin(timeSec * 8) * 0.25 : 0;
        if (cooking && Math.random() < dt * 4.5) {
          const isBurning = t.item.burn > 0.35;
          this.spawnParticle(t.c + 0.5, 1.25, t.r + 0.5, isBurning ? 0x334155 : 0xffffff, 1.15, isBurning ? 0.13 : 0.08, 0.7);
        }
      }

      // Animated flickering 3D fire!
      if (vis.fireGroup) {
        vis.fireGroup.visible = t.fire > 0;
        if (t.fire > 0) {
          const s = 0.7 + t.fire * 0.45 + Math.sin(timeSec * 19 + t.c) * 0.14;
          vis.fireGroup.scale.set(s, s * 1.15, s);
          vis.fireGroup.rotation.y = timeSec * 5;
          if (Math.random() < dt * 7) {
            this.spawnParticle(t.c + 0.5, 1.4, t.r + 0.5, 0xf97316, 1.9, 0.07, 0.45);
          }
        }
      }

      // Sync item mesh on tile only when serialized state changes (zero per-frame allocations!)
      const itemSig = JSON.stringify([t.item, t.dirty_stack, t.clean_stack]);
      if (vis.itemKey !== itemSig) {
        vis.itemKey = itemSig;
        while (vis.itemSlot.children.length) vis.itemSlot.remove(vis.itemSlot.children[0]);
        if (t.item) {
          vis.itemSlot.add(this._buildItemMesh(t.item));
        }
        // Dirty or clean plate stacks on Plate Return / Sink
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

    // 2. Update Chefs with silky 60 FPS interpolation + chop/wash/spray/waddle animation!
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
        cm.walkPhase += dt * (ch.dashing ? 22 : 13);
        cm.body.position.y = Math.abs(Math.sin(cm.walkPhase)) * 0.11;
        cm.body.rotation.z = Math.sin(cm.walkPhase) * 0.10;
      } else {
        cm.body.position.y *= 0.85;
        cm.body.rotation.z *= 0.85;
      }

      // Animate cutting knife + diced veggie sparks when chopping!
      if (ch.chopping) {
        cm.body.rotation.x = Math.sin(timeSec * 24) * 0.14;
        const tc = Math.floor(ch.x + ch.fx * 0.68);
        const tr = Math.floor(ch.z + ch.fz * 0.68);
        const vis = this.tileVisuals.get(`${tc},${tr}`);
        if (vis && vis.knife) vis.knife.position.y = 0.93 + Math.abs(Math.sin(timeSec * 26)) * 0.14;
        if (Math.random() < dt * 10) {
          this.spawnParticle(tc + 0.5, 1.0, tr + 0.5, 0xfef08a, 1.5, 0.045, 0.32);
        }
      } else if (ch.washing) {
        cm.body.rotation.z = Math.sin(timeSec * 16) * 0.12;
        if (Math.random() < dt * 9) {
          this.spawnParticle(ch.x + ch.fx * 0.65, 1.0, ch.z + ch.fz * 0.65, 0xbae6fd, 1.3, 0.06, 0.4);
        }
      } else if (ch.spraying) {
        if (Math.random() < dt * 20) {
          this.spawnParticle(ch.x + ch.fx * 0.85, 0.85, ch.z + ch.fz * 0.85, 0xf8fafc, 0.5, 0.12, 0.35);
        }
      } else {
        cm.body.rotation.x *= 0.85;
      }

      // Sync held item mesh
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

    // 3. Floor Items (with subtle glowing pickup halo ring so ground items are easy to spot & grab!)
    const seenFloor = new Set();
    for (const fi of snap.floor_items || []) {
      seenFloor.add(fi.id);
      let m = this.floorMeshes.get(fi.id);
      if (!m) {
        const wrap = new THREE.Group();
        const itemMesh = this._buildItemMesh(fi.item);
        const halo = new THREE.Mesh(
          new THREE.RingGeometry(0.24, 0.33, 18),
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
      // Brighten halo when a chef is within pickup range (<= 1.25 tiles)!
      const nearChef = (snap.chefs || []).some((ch) => Math.hypot(ch.x - fi.x, ch.z - fi.z) <= 1.25);
      if (m.userData.halo) {
        m.userData.halo.material.color.setHex(nearChef ? 0x4ade80 : 0xfef08a);
        m.userData.halo.material.opacity = nearChef ? 0.92 : 0.48;
      }
    }
    for (const [id, m] of this.floorMeshes.entries()) {
      if (!seenFloor.has(id)) {
        this.dynamicGroup.remove(m);
        this.floorMeshes.delete(id);
      }
    }

    // 4. 3D Parabolic Flying Thrown Ingredients!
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

    // 5. Update Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particleGroup.remove(p.mesh);
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const sc = 0.4 + 0.9 * (1 - p.life / p.maxLife);
        p.mesh.scale.setScalar(sc);
        p.mesh.material.opacity = (p.life / p.maxLife) * 0.85;
      }
    }
  }

  // Project a 3D kitchen world point to screen pixels for crisp Overcooked! 2 floating progress bars & icons!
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
    this.renderer.render(this.scene, this.camera);
  }
}
