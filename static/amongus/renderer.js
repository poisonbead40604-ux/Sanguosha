// =========================================================================
// AMONG US · THE SKELD — HIGH-DETAIL 1:1 INDUSTRIAL 2.5D RENDERER
// 5 Graphics Presets: Potato | Low | Medium | High | Extreme
// Features:
//   - Authentic tight Among Us FOV & camera zoom (1 room at a time!)
//   - Unified Skeld brushed-steel deck & 2.5D paneled bulkhead walls
//   - Micro-detail industrial wear: floor cracks, wall crevices, chipped seams,
//     bolted rivets, floor grates, wall conduits & cable runs
//   - All 19 physical Skeld structures (twin Engines, Reactor Core, 5 Cafeteria
//     tables, MedBay bio-pods, Security CRT desk, Weapons turret, O2 tanks, etc.)
//   - Every physical wall/floor task station & sabotage console rendered in-world
//   - Real-time raycasted line-of-sight shadow polygon + 4-cam live CRT feeds
// =========================================================================

export const GFX_PRESETS = {
  potato:  { label: "🥔 Potato",  dprCap: 0.70, rays: 0,   glow: false, dust: false, grain: false, cracks: false, vignette: false },
  low:     { label: "📉 Low",     dprCap: 0.85, rays: 56,  glow: false, dust: false, grain: false, cracks: true,  vignette: true  },
  medium:  { label: "⚖️ Medium",  dprCap: 1.0,  rays: 96,  glow: true,  dust: false, grain: true,  cracks: true,  vignette: true  },
  high:    { label: "✨ High",    dprCap: 1.22, rays: 136, glow: true,  dust: true,  grain: true,  cracks: true,  vignette: true  },
  extreme: { label: "🔥 Extreme", dprCap: 1.45, rays: 176, glow: true,  dust: true,  grain: true,  cracks: true,  vignette: true  },
};

// Cohesive unified Skeld industrial steel-slate ship palette (same ship color, subtle natural room tone!)
const FLOOR_THEMES = {
  cafe:     { base: "#707c8a", alt: "#677381", seam: "#3b4552", tile: 54 },
  weapons:  { base: "#667381", alt: "#5e6a78", seam: "#36404d", tile: 48 },
  o2:       { base: "#677580", alt: "#5f6d78", seam: "#36434d", tile: 48 },
  nav:      { base: "#616e7e", alt: "#596676", seam: "#323c49", tile: 48 },
  shields:  { base: "#687382", alt: "#606a79", seam: "#37404e", tile: 50 },
  comms:    { base: "#65707e", alt: "#5d6876", seam: "#353e4a", tile: 48 },
  storage:  { base: "#69737e", alt: "#616a75", seam: "#39414b", tile: 56 },
  admin:    { base: "#687580", alt: "#606d78", seam: "#37434d", tile: 48 },
  elec:     { base: "#616c79", alt: "#596370", seam: "#323a45", tile: 44 },
  engine:   { base: "#636e7b", alt: "#5b6572", seam: "#343d48", tile: 50 },
  reactor:  { base: "#5f6c7b", alt: "#576473", seam: "#313b47", tile: 46 },
  security: { base: "#626d7b", alt: "#5a6472", seam: "#333c48", tile: 46 },
  medbay:   { base: "#6c7a86", alt: "#64727e", seam: "#3a4752", tile: 46 },
  hall:     { base: "#64707e", alt: "#5c6876", seam: "#353e4b", tile: 46 },
};

// Fast deterministic PRNG so micro-cracks, wall crevices & rivets never flicker!
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class SkeldRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.quality = localStorage.getItem("au_gfx_quality") || "medium";
    if (!GFX_PRESETS[this.quality]) this.quality = "medium";

    this.mapData = null;
    this.colorMap = {};
    this.bakedMap = null;      // Pre-rendered full Skeld brushed-metal map + structures + cracks!
    this.shadowCanvas = null;  // Reusable darkness/shadow mask layer
    this.shadowCtx = null;

    this.camX = 1410;
    this.camY = 345;
    this.zoom = 1.65;

    // Smooth interpolated player transforms & walk phases
    this.interp = new Map(); // pid -> { x, y, facing, walkPhase }
    this.stars = [];
    const starRng = makeRng(40604);
    for (let i = 0; i < 180; i++) {
      this.stars.push({
        x: starRng() * 2800,
        y: starRng() * 1650,
        r: 0.9 + starRng() * 1.9,
        tw: starRng() * Math.PI * 2,
      });
    }
    this.dust = [];
    for (let i = 0; i < 72; i++) {
      this.dust.push({
        x: starRng() * 2800,
        y: starRng() * 1650,
        vx: (starRng() - 0.5) * 14,
        vy: (starRng() - 0.5) * 14,
        a: 0.14 + starRng() * 0.22,
      });
    }

    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  setQuality(q) {
    if (!GFX_PRESETS[q]) return;
    this.quality = q;
    localStorage.setItem("au_gfx_quality", q);
    this.resize();
    if (this.mapData) this._bakeStaticMap();
  }

  resize() {
    const preset = GFX_PRESETS[this.quality] || GFX_PRESETS.medium;
    const dpr = Math.min(window.devicePixelRatio || 1, preset.dprCap);
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.vw = w;
    this.vh = h;
    this.dpr = dpr;

    if (!this.shadowCanvas) this.shadowCanvas = document.createElement("canvas");
    const shScale = this.quality === "extreme" ? 0.78 : 0.52;
    this.shadowCanvas.width = Math.max(160, Math.floor(w * shScale));
    this.shadowCanvas.height = Math.max(120, Math.floor(h * shScale));
    this.shadowCtx = this.shadowCanvas.getContext("2d");
  }

  setMapData(mapData) {
    if (!mapData) return;
    this.mapData = mapData;
    this.colorMap = {};
    for (const c of mapData.colors || []) this.colorMap[c.id] = c;
    this._bakeStaticMap();
  }

  // =========================================================================
  // PRE-BAKE COHESIVE HIGH-DETAIL SKELD DECK, 2.5D BULKHEAD WALLS, CREVICES,
  // FLOOR CRACKS, 19 PHYSICAL STRUCTURES & EVERY WALL TASK CONSOLE!
  // =========================================================================
  _bakeStaticMap() {
    if (!this.mapData) return;
    const {
      w, h, zones, obstacles, vents, emergency,
      security_console, cameras, task_props, sabotage_stations,
    } = this.mapData;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    const preset = GFX_PRESETS[this.quality] || GFX_PRESETS.medium;
    const rng = makeRng(20261228);

    // 1. Deep space void outside ship hull
    g.fillStyle = "#05080f";
    g.fillRect(0, 0, w, h);

    // 2. Thick 2.5D Unified Skeld Steel Hull Exterior & Bulkhead Walls
    const wallPad = 34;
    // Outer shadow silhouette
    g.fillStyle = "#11161f";
    for (const z of zones) {
      g.fillRect(z.x - wallPad - 7, z.y - wallPad - 7, z.w + (wallPad + 7) * 2, z.h + (wallPad + 7) * 2);
    }
    // Outer metallic hull rim
    g.fillStyle = "#262f3c";
    for (const z of zones) {
      g.fillRect(z.x - wallPad, z.y - wallPad, z.w + wallPad * 2, z.h + wallPad * 2);
    }
    // Wall top-cap steel plate
    g.fillStyle = "#3a4554";
    for (const z of zones) {
      g.fillRect(z.x - wallPad + 5, z.y - wallPad + 5, z.w + (wallPad - 5) * 2, z.h + (wallPad - 5) * 2);
    }
    // Inner 2.5D vertical bulkhead wall face (gives thick ship-wall depth!)
    g.fillStyle = "#485464";
    for (const z of zones) {
      g.fillRect(z.x - 10, z.y - 24, z.w + 20, z.h + 34);
    }
    // Crisp dark baseboard lip around every wall perimeter
    g.fillStyle = "#242c38";
    for (const z of zones) {
      g.fillRect(z.x - 4, z.y - 6, z.w + 8, z.h + 10);
    }

    // 2b. Bulkhead Wall Panel Seams, Exposed Conduits & Wall Crevices!
    for (let zi = 0; zi < zones.length; zi++) {
      const z = zones[zi];
      const wy = z.y - 24;
      const wh = 20;
      // Vertical steel wall panel joints + bolts along top bulkhead
      for (let px = z.x + 16; px < z.x + z.w - 14; px += 48) {
        g.fillStyle = "rgba(18, 24, 34, 0.72)";
        g.fillRect(px, wy, 2, wh);
        g.fillStyle = "rgba(210, 224, 240, 0.16)";
        g.fillRect(px + 2, wy, 1, wh);
        if (preset.grain) {
          g.fillStyle = "rgba(20, 26, 36, 0.65)";
          g.fillRect(px - 6, wy + 4, 2, 2);
          g.fillRect(px + 6, wy + 4, 2, 2);
          g.fillRect(px - 6, wy + wh - 5, 2, 2);
          g.fillRect(px + 6, wy + wh - 5, 2, 2);
        }
      }
      // Wall horizontal baseboard molding & metallic specular highlight
      g.fillStyle = "rgba(220, 232, 246, 0.18)";
      g.fillRect(z.x, wy, z.w, 2);
      g.fillStyle = "rgba(15, 20, 28, 0.68)";
      g.fillRect(z.x, z.y - 4, z.w, 4);

      // Horizontal wall conduit pipes in industrial rooms & halls!
      if (["upper_engine", "lower_engine", "reactor", "electrical", "storage", "security", "hall_nw", "hall_sw", "hall_se", "hall_ne"].includes(z.id)) {
        const pipeY = wy + 7;
        g.fillStyle = "#2b3544";
        g.fillRect(z.x + 8, pipeY, z.w - 16, 5);
        g.fillStyle = "rgba(190, 210, 232, 0.28)";
        g.fillRect(z.x + 8, pipeY, z.w - 16, 1.5);
        // Pipe clamp brackets
        g.fillStyle = "#1a212c";
        for (let bx = z.x + 28; bx < z.x + z.w - 24; bx += 68) {
          g.fillRect(bx, pipeY - 2, 5, 9);
        }
      }

      // Wall crevices, chipped plaster/paint & hairline wall fractures!
      if (preset.cracks) {
        const nCrev = Math.max(2, Math.floor(z.w / 105));
        for (let k = 0; k < nCrev; k++) {
          const cx = z.x + 20 + rng() * Math.max(10, z.w - 40);
          const cy = wy + 2 + rng() * 6;
          this._drawCrack(g, cx, cy, 10 + rng() * 14, Math.PI * 0.5 + (rng() - 0.5) * 0.65, rng, true);
        }
        // Subtle chipped seam on lower wall lip
        const nChip = Math.max(1, Math.floor(z.w / 150));
        for (let k = 0; k < nChip; k++) {
          const cx = z.x + 18 + rng() * Math.max(10, z.w - 36);
          g.fillStyle = "rgba(15, 20, 28, 0.62)";
          g.fillRect(cx, z.y - 7, 5 + rng() * 8, 3);
        }
      }
    }

    // 3. Carve Out Walkable Room Floors with Cohesive Skeld Brushed-Steel Tiles & Micro-Wear!
    for (let zi = 0; zi < zones.length; zi++) {
      const z = zones[zi];
      const th = FLOOR_THEMES[z.style] || FLOOR_THEMES.hall;
      g.save();
      g.beginPath();
      g.rect(z.x, z.y, z.w, z.h);
      g.clip();

      // Base unified steel deck fill
      g.fillStyle = th.base;
      g.fillRect(z.x, z.y, z.w, z.h);

      // Brushed titanium deck plates + recessed seams + corner rivets
      const ts = th.tile;
      for (let py = z.y; py < z.y + z.h; py += ts) {
        for (let px = z.x; px < z.x + z.w; px += ts) {
          const checker = ((Math.floor(px / ts) + Math.floor(py / ts)) & 1) === 0;
          if (checker) {
            g.fillStyle = th.alt;
            g.fillRect(px + 1, py + 1, ts - 2, ts - 2);
          }
          // Subtle inner plate bevel highlight (non-plastic brushed metal!)
          if (preset.grain) {
            g.fillStyle = "rgba(226, 238, 250, 0.065)";
            g.fillRect(px + 1, py + 1, ts - 2, 1.5);
            g.fillRect(px + 1, py + 1, 1.5, ts - 2);
          }
          g.strokeStyle = th.seam;
          g.lineWidth = 1.2;
          g.strokeRect(px + 0.5, py + 0.5, ts, ts);
          // 4-corner deck bolts on medium+
          if (preset.grain) {
            g.fillStyle = "rgba(25, 32, 42, 0.42)";
            g.fillRect(px + 4, py + 4, 2, 2);
            g.fillRect(px + ts - 6, py + 4, 2, 2);
            g.fillRect(px + 4, py + ts - 6, 2, 2);
            g.fillRect(px + ts - 6, py + ts - 6, 2, 2);
            g.fillStyle = "rgba(220, 232, 246, 0.14)";
            g.fillRect(px + 5, py + 5, 1, 1);
            g.fillRect(px + ts - 5, py + ts - 5, 1, 1);
          }
        }
      }

      // Brushed metal streaks & boot scuff marks (kills flat plastic look!)
      if (preset.grain) {
        const area = z.w * z.h;
        g.fillStyle = "rgba(255,255,255,0.032)";
        for (let i = 0; i < Math.floor(area / 3600); i++) {
          const sx = z.x + rng() * z.w;
          const sy = z.y + rng() * z.h;
          g.fillRect(sx, sy, 22 + rng() * 34, 1.5);
        }
        g.fillStyle = "rgba(12,18,26,0.085)";
        for (let i = 0; i < Math.floor(area / 4200); i++) {
          const sx = z.x + rng() * z.w;
          const sy = z.y + rng() * z.h;
          g.fillRect(sx, sy, 14 + rng() * 24, 2.5);
        }
      }

      // Authentic Floor Cracks, Fissures, Recessed Floor Grates & Floor Cables!
      if (preset.cracks) {
        const isHeavyWear = ["reactor", "electrical", "storage", "upper_engine", "lower_engine", "comms"].includes(z.id);
        const crackCount = Math.max(2, Math.floor((z.w * z.h) / (isHeavyWear ? 13500 : 21000)));
        for (let k = 0; k < crackCount; k++) {
          const fx = z.x + 18 + rng() * Math.max(12, z.w - 36);
          const fy = z.y + 18 + rng() * Math.max(12, z.h - 36);
          this._drawCrack(g, fx, fy, 18 + rng() * 28, rng() * Math.PI * 2, rng, false);
        }

        // Recessed slotted deck drain grates in halls & industrial rooms!
        if (z.style === "hall" || isHeavyWear || z.id === "cafeteria") {
          const nGrates = z.id === "cafeteria" ? 2 : 1;
          for (let k = 0; k < nGrates; k++) {
            const gx = z.x + 36 + rng() * Math.max(12, z.w - 96);
            const gy = z.y + 30 + rng() * Math.max(12, z.h - 68);
            this._drawFloorGrate(g, gx, gy, 34, 20);
          }
        }
      }

      // Room-specific subtle architectural floor decals (WITHOUT changing the unified ship color!)
      if (z.id === "reactor") {
        // Subtle cyan floor glow under Reactor Core + yellow/black safety borders
        const rg = g.createRadialGradient(z.x + 65, z.y + z.h * 0.5, 18, z.x + 65, z.y + z.h * 0.5, 155);
        rg.addColorStop(0, "rgba(56, 189, 248, 0.34)");
        rg.addColorStop(1, "rgba(56, 189, 248, 0)");
        g.fillStyle = rg;
        g.fillRect(z.x, z.y, z.w, z.h);
        this._drawHazardStripe(g, z.x + 10, z.y + 8, z.w - 20, 12);
        this._drawHazardStripe(g, z.x + 10, z.y + z.h - 20, z.w - 20, 12);
      } else if (z.id === "electrical") {
        this._drawHazardStripe(g, z.x + 10, z.y + 6, z.w - 20, 10);
        // Thick floor cable bundles snaking under the breaker wall!
        this._drawFloorCable(g, [[855, 965], [885, 995], [910, 995]], "#1f2937", 4);
        this._drawFloorCable(g, [[862, 965], [892, 1002], [915, 1002]], "#b45309", 2.5);
        this._drawFloorCable(g, [[1055, 932], [1055, 980], [1025, 992]], "#1d4ed8", 3);
      } else if (z.id === "security") {
        // Security monitor cable bundle across floor
        this._drawFloorCable(g, [[635, 670], [635, 700], [585, 725]], "#1e293b", 3.5);
        this._drawFloorCable(g, [[660, 670], [670, 710], [730, 710]], "#991b1b", 2.5);
      } else if (z.id === "upper_engine" || z.id === "lower_engine") {
        // Engine safety striping along turbine bay
        this._drawHazardStripe(g, z.x + 10, z.y + 42, 108, 9);
        this._drawHazardStripe(g, z.x + 10, z.y + z.h - 52, 108, 9);
      } else if (z.id === "navigation") {
        // Panoramic starship cockpit front viewport window!
        g.fillStyle = "#061020";
        g.fillRect(z.x + z.w - 22, z.y + 36, 22, z.h - 72);
        g.strokeStyle = "#38bdf8";
        g.lineWidth = 3;
        g.strokeRect(z.x + z.w - 22, z.y + 36, 22, z.h - 72);
        // Star glints inside viewport
        g.fillStyle = "#e2e8f0";
        for (let sy = z.y + 52; sy < z.y + z.h - 48; sy += 28) {
          g.fillRect(z.x + z.w - 14 + (sy % 7), sy, 2, 2);
        }
      } else if (z.id === "weapons") {
        // Space gunnery viewport on top-right hull
        g.fillStyle = "#061020";
        g.fillRect(z.x + z.w - 20, z.y + 26, 20, 120);
        g.strokeStyle = "#4ade80";
        g.lineWidth = 2.5;
        g.strokeRect(z.x + z.w - 20, z.y + 26, 20, 120);
      } else if (z.id === "cafeteria") {
        // Iconic Skeld center meeting floor octagon ring!
        g.strokeStyle = "rgba(38, 46, 58, 0.45)";
        g.lineWidth = 5;
        this._traceOctagon(g, 1410, 345, 136);
        g.stroke();
        g.strokeStyle = "rgba(226, 238, 250, 0.14)";
        g.lineWidth = 1.5;
        this._traceOctagon(g, 1410, 345, 131);
        g.stroke();
      } else if (z.id === "medbay") {
        // Subtle medical cross floor inlay near entrance
        g.fillStyle = "rgba(45, 212, 191, 0.14)";
        g.fillRect(934, 468, 22, 6);
        g.fillRect(942, 460, 6, 22);
      }

      // Crisp 2.5D top-wall & left-wall ambient occlusion drop shadows!
      const aoTop = g.createLinearGradient(0, z.y, 0, z.y + 26);
      aoTop.addColorStop(0, "rgba(6, 10, 18, 0.48)");
      aoTop.addColorStop(1, "rgba(6, 10, 18, 0)");
      g.fillStyle = aoTop;
      g.fillRect(z.x, z.y, z.w, 26);

      const aoLeft = g.createLinearGradient(z.x, 0, z.x + 14, 0);
      aoLeft.addColorStop(0, "rgba(6, 10, 18, 0.24)");
      aoLeft.addColorStop(1, "rgba(6, 10, 18, 0)");
      g.fillStyle = aoLeft;
      g.fillRect(z.x, z.y, 14, z.h);

      g.restore();
    }

    // 4. Subtle Painted Deck Stencils (helps players orient cleanly without looking tacky)
    g.save();
    g.font = "800 15px 'Plus Jakarta Sans', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const z of zones.slice(0, 14)) {
      g.fillStyle = "rgba(226, 236, 248, 0.20)";
      g.fillText(z.name.toUpperCase(), z.x + z.w * 0.5, z.y + z.h - 18);
    }
    g.restore();

    // 5. ALL 14 Canonical Skeld Floor Vents (Heavy Slotted Steel Grates with Corner Bolts!)
    for (const v of vents) {
      g.fillStyle = "rgba(0, 0, 0, 0.35)";
      g.fillRect(v.x - 22, v.y - 13, 46, 32);
      g.fillStyle = "#2b3544";
      g.fillRect(v.x - 22, v.y - 15, 44, 30);
      g.strokeStyle = "#8a99ad";
      g.lineWidth = 2;
      g.strokeRect(v.x - 22, v.y - 15, 44, 30);
      g.fillStyle = "#0a0e15";
      for (let s = -14; s <= 14; s += 7) {
        g.fillRect(v.x + s - 2, v.y - 10, 4, 20);
      }
      // Corner hex rivets
      g.fillStyle = "#cbd5e1";
      g.fillRect(v.x - 19, v.y - 12, 2, 2);
      g.fillRect(v.x + 17, v.y - 12, 2, 2);
      g.fillRect(v.x - 19, v.y + 10, 2, 2);
      g.fillRect(v.x + 17, v.y + 10, 2, 2);
    }

    // 6. ALL 19 REAL PHYSICAL SKELD STRUCTURES (Engines, Reactor Core, Tables, Med-Pods, Turret, Helm, Crates!)
    for (const ob of obstacles) {
      this._drawStructure(g, ob, emergency, security_console);
    }

    // 7. ALL PHYSICAL WALL/FLOOR TASK STATIONS (drawn right at every task station coordinate!)
    for (const tp of task_props || []) {
      this._drawTaskConsole(g, tp);
    }

    // 8. ALL PHYSICAL SABOTAGE STATIONS (Lights Breaker Box, Reactor Palm Scanners, O2 Keypads!)
    if (sabotage_stations) {
      for (const list of Object.values(sabotage_stations)) {
        for (const st of list) {
          this._drawSabotageConsole(g, st);
        }
      }
    }

    // 9. Wall-Mounted Security Camera Domes (4 Hallway Positions!)
    for (const cam of cameras || []) {
      // Mounting arm
      g.fillStyle = "#26303d";
      g.fillRect(cam.x - 3, cam.y - 46, 6, 14);
      // Camera lens dome
      g.fillStyle = "#3b4759";
      g.beginPath(); g.arc(cam.x, cam.y - 34, 9.5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#94a3b8"; g.lineWidth = 2; g.stroke();
      g.fillStyle = "#0f172a";
      g.beginPath(); g.arc(cam.x, cam.y - 34, 4.5, 0, Math.PI * 2); g.fill();
    }

    this.bakedMap = c;
  }

  // ==================== MICRO-DETAIL HELPERS (CRACKS, CREVICES, GRATES, CABLES) ====================
  _drawCrack(g, x, y, len, angle, rng, isWall) {
    g.save();
    let cx = x;
    let cy = y;
    let ang = angle;
    const segs = isWall ? 3 : 4;
    const pts = [[cx, cy]];
    for (let i = 0; i < segs; i++) {
      ang += (rng() - 0.5) * 0.95;
      const sl = (len / segs) * (0.65 + rng() * 0.7);
      cx += Math.cos(ang) * sl;
      cy += Math.sin(ang) * sl;
      pts.push([cx, cy]);
    }
    // Light bevel edge beside crack (makes crevice look recessed in 3D!)
    g.strokeStyle = isWall ? "rgba(215, 228, 242, 0.16)" : "rgba(220, 232, 245, 0.14)";
    g.lineWidth = 1.2;
    g.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? g.moveTo(px + 1, py + 1) : g.lineTo(px + 1, py + 1)));
    g.stroke();

    // Dark recessed fracture line
    g.strokeStyle = isWall ? "rgba(10, 14, 20, 0.76)" : "rgba(18, 24, 34, 0.58)";
    g.lineWidth = isWall ? 1.5 : 1.3;
    g.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
    g.stroke();

    // Optional hairline branch fork
    if (pts.length >= 3 && rng() > 0.35) {
      const [bx, by] = pts[1];
      const bAng = angle + (rng() > 0.5 ? 0.9 : -0.9);
      const bl = len * 0.38;
      g.lineWidth = 1.0;
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(bAng) * bl, by + Math.sin(bAng) * bl);
      g.stroke();
    }
    g.restore();
  }

  _drawFloorGrate(g, x, y, w, h) {
    g.fillStyle = "#394352";
    g.fillRect(x, y, w, h);
    g.strokeStyle = "#232a35";
    g.lineWidth = 1.5;
    g.strokeRect(x, y, w, h);
    g.fillStyle = "#161c24";
    for (let sx = x + 4; sx < x + w - 4; sx += 5) {
      g.fillRect(sx, y + 3, 2.5, h - 6);
    }
  }

  _drawFloorCable(g, pts, color, width) {
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    g.strokeStyle = "rgba(0,0,0,0.38)";
    g.lineWidth = width + 2;
    g.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y + 2) : g.lineTo(x, y + 2)));
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    g.stroke();
    g.restore();
  }

  _traceOctagon(g, cx, cy, r) {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
  }

  // ==================== 19 REAL PHYSICAL SKELD STRUCTURES ====================
  _drawStructure(g, ob, emergency) {
    const { x, y, w, h, kind } = ob;
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;

    // Grounded 2.5D contact shadow under every structure
    g.fillStyle = "rgba(5, 8, 15, 0.46)";
    if (kind === "cafe_center" || kind === "cafe_dining") {
      this._traceOctagon(g, cx + 4, cy + 7, Math.min(w, h) * 0.53);
      g.fill();
    } else {
      g.fillRect(x + 5, y + 9, w, h);
    }

    if (kind === "cafe_center") {
      // Iconic Octagonal Cafeteria Center Table + Stools + Glass Emergency Button!
      const r = Math.min(w, h) * 0.54;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const sx = cx + Math.cos(a) * (r + 8);
        const sy = cy + Math.sin(a) * (r + 8);
        g.fillStyle = "#4b5563";
        g.beginPath(); g.arc(sx, sy, 8, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#1e2530"; g.lineWidth = 2; g.stroke();
      }
      g.fillStyle = "#5c6878";
      this._traceOctagon(g, cx, cy, r);
      g.fill();
      g.strokeStyle = "#1f2733"; g.lineWidth = 3.5; g.stroke();
      // Inner tabletop bevel
      g.fillStyle = "#768496";
      this._traceOctagon(g, cx, cy - 2, r - 8);
      g.fill();
      // Glass-domed Red Emergency Button pedestal
      g.fillStyle = "#cbd5e1";
      g.fillRect(emergency.x - 24, emergency.y - 24, 48, 48);
      g.strokeStyle = "#334155"; g.lineWidth = 3;
      g.strokeRect(emergency.x - 24, emergency.y - 24, 48, 48);
      // Caution corners
      g.fillStyle = "#eab308";
      g.fillRect(emergency.x - 22, emergency.y - 22, 8, 4);
      g.fillRect(emergency.x + 14, emergency.y + 18, 8, 4);
      // Big red button
      g.fillStyle = "#dc2626";
      g.beginPath(); g.arc(emergency.x, emergency.y, 14, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#7f1d1d"; g.lineWidth = 2; g.stroke();
      g.fillStyle = "rgba(255,255,255,0.45)";
      g.beginPath(); g.arc(emergency.x - 4, emergency.y - 4, 4.5, 0, Math.PI * 2); g.fill();
    } else if (kind === "cafe_dining") {
      // 4 Cafeteria corner octagonal dining tables with stools & trays!
      const r = Math.min(w, h) * 0.50;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        g.fillStyle = "#475569";
        g.beginPath(); g.arc(cx + Math.cos(a) * (r + 6), cy + Math.sin(a) * (r + 6), 6.5, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#1f2937"; g.lineWidth = 1.8; g.stroke();
      }
      g.fillStyle = "#5c6878";
      this._traceOctagon(g, cx, cy, r);
      g.fill();
      g.strokeStyle = "#1f2733"; g.lineWidth = 3; g.stroke();
      g.fillStyle = "#778597";
      this._traceOctagon(g, cx, cy - 1.5, r - 6);
      g.fill();
      // Little cafeteria tray + cup
      g.fillStyle = "#334155";
      g.fillRect(cx - 11, cy - 7, 14, 10);
      g.fillStyle = "#e2e8f0";
      g.beginPath(); g.arc(cx + 8, cy + 4, 4, 0, Math.PI * 2); g.fill();
    } else if (kind === "engine_core") {
      // MASSIVE SKELD THRUSTER ENGINE (Upper & Lower Engine!)
      // Twin thick exhaust pipes bolting left into the hull wall
      g.fillStyle = "#334155";
      g.fillRect(x - 12, y + 22, 16, 26);
      g.fillRect(x - 12, y + h - 48, 16, 26);
      g.strokeStyle = "#111827"; g.lineWidth = 2.5;
      g.strokeRect(x - 12, y + 22, 16, 26);
      g.strokeRect(x - 12, y + h - 48, 16, 26);

      // Heavy cast-steel engine housing
      g.fillStyle = "#394454";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#141a23"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);

      // Raised bevel top cowl
      g.fillStyle = "#4d5b6e";
      g.fillRect(x + 7, y + 7, w - 14, h - 14);
      g.strokeStyle = "#242e3b"; g.lineWidth = 2;
      g.strokeRect(x + 7, y + 7, w - 14, h - 14);

      // 3 Heavy Ribbed Combustion Turbine Rings with glowing amber thruster vents!
      for (let i = 0; i < 3; i++) {
        const ry = y + 20 + i * 44;
        g.fillStyle = "#262f3c";
        g.fillRect(x + 14, ry, w - 28, 30);
        g.strokeStyle = "#0f172a"; g.lineWidth = 2;
        g.strokeRect(x + 14, ry, w - 28, 30);
        // Glowing plasma/combustion core slit
        const eg = g.createLinearGradient(x + 18, ry, x + w - 18, ry);
        eg.addColorStop(0, "#ea580c");
        eg.addColorStop(0.5, "#fde047");
        eg.addColorStop(1, "#ea580c");
        g.fillStyle = eg;
        g.fillRect(x + 20, ry + 9, w - 40, 12);
        // Steel cooling rib bars over the glow
        g.fillStyle = "#1e293b";
        g.fillRect(x + 34, ry + 4, 4, 22);
        g.fillRect(x + w - 38, ry + 4, 4, 22);
      }

      // Pressure dial gauge + fuel intake pipe on right face
      g.fillStyle = "#e2e8f0";
      g.beginPath(); g.arc(x + w - 12, y + 18, 7, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#1e293b"; g.lineWidth = 2; g.stroke();
      g.strokeStyle = "#dc2626"; g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(x + w - 12, y + 18); g.lineTo(x + w - 8, y + 14); g.stroke();
      // Rivets along chassis
      g.fillStyle = "#94a3b8";
      for (let ry = y + 12; ry < y + h - 10; ry += 28) {
        g.fillRect(x + 3, ry, 2.5, 2.5);
        g.fillRect(x + w - 6, ry, 2.5, 2.5);
      }
    } else if (kind === "reactor_core") {
      // TOWERING PULSING CYAN REACTOR CORE COLUMN!
      g.fillStyle = "#253244";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0e1726"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);
      // Glowing vertical plasma tube
      const pg = g.createLinearGradient(x + 10, y, x + w - 10, y);
      pg.addColorStop(0, "#0284c7");
      pg.addColorStop(0.5, "#7dd3fc");
      pg.addColorStop(1, "#0284c7");
      g.fillStyle = pg;
      g.fillRect(x + 12, y + 10, w - 24, h - 20);
      // Horizontal heavy steel containment ribs
      for (let ry = y + 18; ry < y + h - 14; ry += 24) {
        g.fillStyle = "#334155";
        g.fillRect(x - 3, ry, w + 6, 9);
        g.strokeStyle = "#0f172a"; g.lineWidth = 1.8;
        g.strokeRect(x - 3, ry, w + 6, 9);
      }
      // Top & bottom reactor caps
      g.fillStyle = "#475569";
      g.fillRect(x + 4, y + 2, w - 8, 12);
      g.fillRect(x + 4, y + h - 14, w - 8, 12);
    } else if (kind === "med_pods") {
      // 3 Sleek MedBay Bio-Beds / Recovery Capsules
      const podH = (h - 14) / 3;
      for (let i = 0; i < 3; i++) {
        const py = y + i * (podH + 7);
        g.fillStyle = "#334155";
        g.fillRect(x, py, w, podH);
        g.strokeStyle = "#0f172a"; g.lineWidth = 2.5;
        g.strokeRect(x, py, w, podH);
        // Mattress + white pillow + cyan telemetry strip
        g.fillStyle = "#94a3b8";
        g.fillRect(x + 5, py + 5, w - 10, podH - 10);
        g.fillStyle = "#f1f5f9";
        g.fillRect(x + 6, py + 7, 11, podH - 14);
        g.fillStyle = "#2dd4bf";
        g.fillRect(x + w - 9, py + 7, 4, podH - 14);
      }
    } else if (kind === "sec_desk") {
      // Security 4-Monitor CRT Surveillance Desk!
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      // 4 glowing cyan/green CRT monitors
      for (let i = 0; i < 4; i++) {
        const mx = x + 7 + i * 20;
        g.fillStyle = "#0f172a";
        g.fillRect(mx, y + 5, 17, 19);
        g.fillStyle = i === 1 ? "#22c55e" : "#0ea5e9";
        g.fillRect(mx + 2, y + 7, 13, 13);
        // Tiny scanline glare
        g.fillStyle = "rgba(255,255,255,0.32)";
        g.fillRect(mx + 3, y + 9, 10, 2);
      }
      // Desk keyboard + red blinking indicator
      g.fillStyle = "#1e293b";
      g.fillRect(x + 22, y + h - 12, 46, 8);
      g.fillStyle = "#ef4444";
      g.beginPath(); g.arc(x + w - 10, y + h - 8, 3, 0, Math.PI * 2); g.fill();
    } else if (kind === "elec_panel") {
      // High-Voltage Electrical Divider Breaker Wall!
      g.fillStyle = "#2d3748";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      this._drawHazardStripe(g, x + 3, y + h - 8, w - 6, 6);
      // Copper bus bars + meters
      g.fillStyle = "#b45309";
      g.fillRect(x + 10, y + 6, w - 20, 4);
      for (let bx = x + 16; bx < x + w - 16; bx += 26) {
        g.fillStyle = "#0f172a";
        g.fillRect(bx, y + 11, 14, 9);
        g.fillStyle = "#facc15";
        g.fillRect(bx + 3, y + 14, 8, 3);
      }
    } else if (kind === "crates") {
      // Strapped Industrial Storage Cargo Crates!
      g.fillStyle = "#7c5b38";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#332211"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);
      // Wood/metal plank seams & diagonal bracing
      g.strokeStyle = "#4d351b"; g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x + 6, y + 6); g.lineTo(x + w - 6, y + h - 6);
      g.moveTo(x + w - 6, y + 6); g.lineTo(x + 6, y + h - 6);
      g.stroke();
      // Steel reinforcement bands
      g.fillStyle = "#334155";
      g.fillRect(x, y + h * 0.45, w, 6);
      g.fillRect(x + w * 0.45, y, 6, h);
      // Corner brackets
      g.fillStyle = "#64748b";
      g.fillRect(x + 2, y + 2, 10, 10);
      g.fillRect(x + w - 12, y + 2, 10, 10);
      g.fillRect(x + 2, y + h - 12, 10, 10);
      g.fillRect(x + w - 12, y + h - 12, 10, 10);
    } else if (kind === "fuel_rack") {
      // Storage Red Fuel Canister Rack!
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 2.5;
      g.strokeRect(x, y, w, h);
      for (let i = 0; i < 2; i++) {
        const fy = y + 6 + i * 30;
        g.fillStyle = "#dc2626";
        g.fillRect(x + 8, fy, w - 16, 24);
        g.strokeStyle = "#7f1d1d"; g.lineWidth = 2;
        g.strokeRect(x + 8, fy, w - 16, 24);
        g.fillStyle = "#fef08a";
        g.fillRect(x + 14, fy + 8, w - 28, 7);
      }
    } else if (kind === "admin_table") {
      // Iconic Admin Green Holographic Skeld Radar Table!
      g.fillStyle = "#475569";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#1e293b"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);
      // Dark emerald hologram recess
      g.fillStyle = "#052e22";
      g.fillRect(x + 9, y + 9, w - 18, h - 18);
      g.strokeStyle = "#34d399"; g.lineWidth = 2;
      g.strokeRect(x + 9, y + 9, w - 18, h - 18);
      // Mini Skeld wireframe rooms on radar table
      g.fillStyle = "rgba(52, 211, 153, 0.32)";
      g.fillRect(x + 38, y + 15, 22, 14); // cafe
      g.fillRect(x + 15, y + 24, 14, 18); // reactor/eng
      g.fillRect(x + 70, y + 24, 16, 16); // nav/o2
      g.fillRect(x + 40, y + 38, 18, 16); // storage
      // Blinking radar dots
      g.fillStyle = "#4ade80";
      g.fillRect(x + 46, y + 20, 4, 4);
      g.fillRect(x + 74, y + 30, 4, 4);
      g.fillRect(x + 48, y + 44, 4, 4);
    } else if (kind === "weapons_turret") {
      // Swivel Laser Gunner Seat + Dual Hull Cannons!
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      // Dual laser barrels aiming starboard
      g.fillStyle = "#64748b";
      g.fillRect(x + w - 8, y + 14, 18, 10);
      g.fillRect(x + w - 8, y + h - 24, 18, 10);
      g.strokeStyle = "#0f172a"; g.lineWidth = 2;
      g.strokeRect(x + w - 8, y + 14, 18, 10);
      g.strokeRect(x + w - 8, y + h - 24, 18, 10);
      // Emerald targeting radar screen + gunner seat
      g.fillStyle = "#064e3b";
      g.fillRect(x + 34, y + 12, 28, h - 24);
      g.strokeStyle = "#4ade80"; g.lineWidth = 1.8;
      g.strokeRect(x + 34, y + 12, 28, h - 24);
      g.fillStyle = "#1e293b";
      g.beginPath(); g.arc(x + 18, cy, 13, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#64748b"; g.lineWidth = 2; g.stroke();
    } else if (kind === "o2_scrubbers") {
      // Twin Glass Oxygen Bio-Scrubber Tanks with Greenery!
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 2.5;
      g.strokeRect(x, y, w, h);
      for (let i = 0; i < 2; i++) {
        const ty = y + 7 + i * 30;
        g.fillStyle = "#0d3b38";
        g.fillRect(x + 7, ty, w - 14, 24);
        g.fillStyle = "#22c55e";
        g.fillRect(x + 12, ty + 6, w - 24, 12);
        g.fillStyle = "#86efac";
        g.fillRect(x + 16, ty + 9, 8, 5);
        g.strokeStyle = "#38bdf8"; g.lineWidth = 1.8;
        g.strokeRect(x + 7, ty, w - 14, 24);
      }
    } else if (kind === "nav_helm") {
      // Navigation Starship Pilot Console!
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      // Glowing blue star-chart screen
      g.fillStyle = "#0c2440";
      g.fillRect(x + 8, y + 10, w - 16, h - 20);
      g.strokeStyle = "#38bdf8"; g.lineWidth = 2;
      g.strokeRect(x + 8, y + 10, w - 16, h - 20);
      // Crosshair & flight trajectory
      g.strokeStyle = "rgba(56, 189, 248, 0.7)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(cx, cy, 12, 0, Math.PI * 2);
      g.moveTo(cx - 16, cy); g.lineTo(cx + 16, cy);
      g.moveTo(cx, cy - 16); g.lineTo(cx, cy + 16);
      g.stroke();
    } else if (kind === "shields_core") {
      // Golden Hexagonal Shields Emitter Array!
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      // Glowing amber shield cells
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          g.fillStyle = (r + c) % 2 === 0 ? "#f59e0b" : "#fbbf24";
          g.fillRect(x + 8 + c * 20, y + 8 + r * 20, 16, 16);
          g.strokeStyle = "#78350f"; g.lineWidth = 1.5;
          g.strokeRect(x + 8 + c * 20, y + 8 + r * 20, 16, 16);
        }
      }
    } else if (kind === "comms_desk") {
      // Communications Radio Oscilloscope & Server Desk!
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      // Radio green waveform display
      g.fillStyle = "#052e16";
      g.fillRect(x + 12, y + 8, 56, h - 16);
      g.strokeStyle = "#4ade80"; g.lineWidth = 2;
      g.strokeRect(x + 12, y + 8, 56, h - 16);
      g.beginPath();
      g.moveTo(x + 16, cy);
      g.lineTo(x + 26, cy - 9);
      g.lineTo(x + 36, cy + 10);
      g.lineTo(x + 48, cy - 7);
      g.lineTo(x + 62, cy);
      g.stroke();
      // Server tower & blinking LEDs
      g.fillStyle = "#1e293b";
      g.fillRect(x + 78, y + 8, 62, h - 16);
      for (let i = 0; i < 4; i++) {
        g.fillStyle = i % 2 === 0 ? "#f97316" : "#38bdf8";
        g.fillRect(x + 85 + i * 13, y + 16, 7, 5);
        g.fillStyle = "#475569";
        g.fillRect(x + 85 + i * 13, y + 27, 7, 12);
      }
    } else {
      g.fillStyle = "#2b3444";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 2.5;
      g.strokeRect(x, y, w, h);
    }
  }

  // ==================== PHYSICAL WALL/FLOOR TASK STATIONS ====================
  _drawTaskConsole(g, tp) {
    const { x, y, game } = tp;
    g.save();
    g.translate(x, y);

    if (game === "medscan") {
      // Recessed glowing holographic MedBay Scan Pad on the floor!
      g.fillStyle = "#1a2b32";
      g.beginPath(); g.arc(0, 0, 42, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#2dd4bf"; g.lineWidth = 3.5; g.stroke();
      g.fillStyle = "rgba(45, 212, 191, 0.22)";
      g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(45, 212, 191, 0.55)"; g.lineWidth = 1.5;
      g.beginPath(); g.arc(0, 0, 18, 0, Math.PI * 2); g.stroke();
      g.restore();
      return;
    }

    // Drop shadow behind wall/floor console
    g.fillStyle = "rgba(5, 8, 15, 0.42)";
    g.fillRect(-16, -11, 36, 28);

    // Metallic Console Housing Frame
    g.fillStyle = "#364152";
    g.fillRect(-17, -14, 34, 26);
    g.strokeStyle = "#0f172a";
    g.lineWidth = 2.2;
    g.strokeRect(-17, -14, 34, 26);

    if (game === "wiring") {
      // Open electrical junction box with 4 colored wires!
      g.fillStyle = "#18202c";
      g.fillRect(-13, -10, 26, 18);
      const wireCols = ["#ef4444", "#3b82f6", "#facc15", "#ec4899"];
      for (let i = 0; i < 4; i++) {
        g.strokeStyle = wireCols[i];
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(-11, -7 + i * 4.5);
        g.lineTo(11, -7 + ((i + 1) % 4) * 4.5);
        g.stroke();
      }
    } else if (game === "download" || game === "upload") {
      // Glowing blue Data Transfer Wall Terminal
      g.fillStyle = "#0c2d48";
      g.fillRect(-13, -10, 26, 15);
      g.fillStyle = "#38bdf8";
      g.fillRect(-10, -7, 8, 6);
      g.fillRect(2, -7, 8, 6);
      g.fillStyle = "#4ade80";
      g.fillRect(-10, 1, 20, 2.5);
    } else if (game === "swipe_card") {
      // Card Reader Terminal + Card Slot
      g.fillStyle = "#1e293b";
      g.fillRect(-13, -10, 26, 18);
      g.fillStyle = "#94a3b8";
      g.fillRect(-10, -3, 20, 4);
      g.fillStyle = "#22c55e";
      g.fillRect(6, -8, 4, 3);
      g.fillStyle = "#ef4444";
      g.fillRect(1, -8, 4, 3);
    } else if (game === "fuel_can" || game === "fuel_engine") {
      // Red Gas Dispenser / Yellow Engine Refuel Port
      g.fillStyle = game === "fuel_can" ? "#dc2626" : "#d97706";
      g.fillRect(-12, -10, 24, 18);
      g.fillStyle = "#fef08a";
      g.fillRect(-8, -5, 16, 7);
      g.fillStyle = "#1e293b";
      g.fillRect(-14, -2, 4, 10);
    } else if (game === "simon_reactor") {
      // 3x3 Blue Reactor Keypad Grid
      g.fillStyle = "#0f172a";
      g.fillRect(-13, -10, 26, 18);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          g.fillStyle = (r === 1 && c === 1) ? "#38bdf8" : "#1e3a5f";
          g.fillRect(-10 + c * 7.5, -8 + r * 5.2, 5.5, 3.8);
        }
      }
    } else if (game === "manifolds") {
      // 1-10 Cyan Numbered Manifold Panel
      g.fillStyle = "#0c2238";
      g.fillRect(-13, -10, 26, 18);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 5; c++) {
          g.fillStyle = "#7dd3fc";
          g.fillRect(-11 + c * 4.7, -7 + r * 7, 3.4, 5);
        }
      }
    } else if (game === "asteroids") {
      // Weapons Green Crosshair Console
      g.fillStyle = "#052e16";
      g.fillRect(-13, -10, 26, 18);
      g.strokeStyle = "#4ade80"; g.lineWidth = 1.6;
      g.beginPath(); g.arc(0, -1, 6, 0, Math.PI * 2); g.stroke();
    } else if (game === "shields") {
      // Red/White Hexagonal Shield Switch Panel
      g.fillStyle = "#1e293b";
      g.fillRect(-13, -10, 26, 18);
      g.fillStyle = "#ef4444";
      g.fillRect(-10, -7, 8, 6); g.fillRect(2, 0, 8, 6);
      g.fillStyle = "#f8fafc";
      g.fillRect(2, -7, 8, 6); g.fillRect(-10, 0, 8, 6);
    } else if (game === "o2_filter") {
      // Leafy O2 Air Intake Grate
      g.fillStyle = "#1e293b";
      g.fillRect(-13, -10, 26, 18);
      g.fillStyle = "#22c55e";
      g.beginPath(); g.ellipse(-4, -3, 5, 3, 0.4, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(5, 2, 5, 3, -0.5, 0, Math.PI * 2); g.fill();
    } else if (game === "steering" || game === "chart_course") {
      // Blue Star-Chart / Steering Screen
      g.fillStyle = "#08203a";
      g.fillRect(-13, -10, 26, 18);
      g.strokeStyle = "#38bdf8"; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(-10, 3); g.lineTo(-2, -4); g.lineTo(10, -6); g.stroke();
    } else if (game === "garbage") {
      // Metallic Trash Chute + Yellow Lever Handle!
      g.fillStyle = "#1f2937";
      g.fillRect(-12, -10, 18, 18);
      g.fillStyle = "#facc15";
      g.fillRect(8, -10, 5, 16);
      g.fillStyle = "#dc2626";
      g.fillRect(7, -12, 7, 5);
    } else if (game === "distributor") {
      // 3-Ring Calibrate Distributor Panel
      g.fillStyle = "#111827";
      g.fillRect(-13, -10, 26, 18);
      const rCols = ["#facc15", "#38bdf8", "#818cf8"];
      for (let i = 0; i < 3; i++) {
        g.strokeStyle = rCols[i]; g.lineWidth = 2;
        g.beginPath(); g.arc(-8 + i * 8, -1, 3.2, 0, Math.PI * 2); g.stroke();
      }
    } else if (game === "divert_start" || game === "divert_end") {
      // Power Sliders / Junction Switch
      g.fillStyle = "#111827";
      g.fillRect(-13, -10, 26, 18);
      g.fillStyle = "#fb923c";
      if (game === "divert_start") {
        for (let i = 0; i < 5; i++) g.fillRect(-10 + i * 4.5, -7 + (i % 2) * 5, 3, 7);
      } else {
        g.fillRect(-4, -7, 8, 12);
      }
    } else if (game === "sample") {
      // MedBay 5-Tube Glowing Sample Rack
      g.fillStyle = "#1e293b";
      g.fillRect(-13, -10, 26, 18);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = i === 3 ? "#ef4444" : "#38bdf8";
        g.fillRect(-10 + i * 4.5, -7, 3, 12);
      }
    }

    // Small glowing status LED in upper-right corner of every console
    g.fillStyle = "#facc15";
    g.fillRect(11, -12, 3, 3);
    g.restore();
  }

  _drawSabotageConsole(g, st) {
    g.save();
    g.translate(st.x, st.y);
    g.fillStyle = "rgba(5, 8, 15, 0.44)";
    g.fillRect(-15, -11, 34, 28);

    g.fillStyle = "#2b3444";
    g.fillRect(-16, -14, 32, 26);
    g.strokeStyle = "#ef4444";
    g.lineWidth = 2;
    g.strokeRect(-16, -14, 32, 26);

    if (st.id === "sab_lights") {
      // 5 Electrical Breaker Switches
      g.fillStyle = "#111827";
      g.fillRect(-12, -10, 24, 18);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = "#cbd5e1";
        g.fillRect(-10 + i * 4.5, -6, 3, 9);
        g.fillStyle = "#22c55e";
        g.fillRect(-10 + i * 4.5, 4, 3, 2.5);
      }
    } else if (st.id.startsWith("sab_reac")) {
      // Cyan Biometric Palm Scanner Pedestal
      g.fillStyle = "#082032";
      g.fillRect(-12, -10, 24, 18);
      g.fillStyle = "#38bdf8";
      g.beginPath(); g.arc(0, -1, 6, 0, Math.PI * 2); g.fill();
    } else {
      // O2 Keypad + Yellow Sticky Note!
      g.fillStyle = "#1e293b";
      g.fillRect(-12, -10, 16, 18);
      g.fillStyle = "#94a3b8";
      g.fillRect(-9, -7, 10, 12);
      g.fillStyle = "#fef08a";
      g.fillRect(6, -6, 8, 9);
    }
    g.restore();
  }

  _drawHazardStripe(g, x, y, w, h) {
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = "#ca8a04";
    g.fillRect(x, y, w, h);
    g.fillStyle = "#18181b";
    for (let sx = x - h; sx < x + w + h; sx += 20) {
      g.beginPath();
      g.moveTo(sx, y + h);
      g.lineTo(sx + 9, y + h);
      g.lineTo(sx + 9 + h, y);
      g.lineTo(sx + h, y);
      g.closePath();
      g.fill();
    }
    g.restore();
  }

  // =========================================================================
  // MAIN 60 FPS FRAME RENDER
  // =========================================================================
  render(state, localPlayer, dt, timeSec) {
    const ctx = this.ctx;
    const preset = GFX_PRESETS[this.quality] || GFX_PRESETS.medium;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Deep Space Starfield Background
    ctx.fillStyle = "#04070e";
    ctx.fillRect(0, 0, this.vw, this.vh);
    if (!this.mapData || !this.bakedMap || !localPlayer) return;

    // Smooth camera follow
    const camAlpha = 1 - Math.exp(-13 * dt);
    this.camX += (localPlayer.x - this.camX) * camAlpha;
    this.camY += (localPlayer.y - this.camY) * camAlpha;

    // Authentic Tight Among Us FOV Zoom (shows ~1 room at a time, NOT the whole ship!)
    this.zoom = Math.max(1.48, Math.min(1.94, Math.min(this.vw / 740, this.vh / 440)));

    // Parallax Space Stars outside ship hull
    ctx.fillStyle = "#cbd5e1";
    for (let i = 0; i < this.stars.length; i++) {
      const st = this.stars[i];
      const sx = ((st.x - this.camX * 0.16) % this.vw + this.vw) % this.vw;
      const sy = ((st.y - this.camY * 0.16) % this.vh + this.vh) % this.vh;
      ctx.globalAlpha = 0.35 + 0.45 * Math.sin(timeSec * 1.8 + st.tw);
      ctx.fillRect(sx, sy, st.r, st.r);
    }
    ctx.globalAlpha = 1.0;

    ctx.save();
    ctx.translate(this.vw * 0.5, this.vh * 0.5);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // 2. Blit Pre-Baked High-Detail Skeld Map (ONLY visible viewport slice -> ultra fast!)
    const viewW = this.vw / this.zoom + 120;
    const viewH = this.vh / this.zoom + 120;
    const sx = Math.max(0, Math.floor(this.camX - viewW * 0.5));
    const sy = Math.max(0, Math.floor(this.camY - viewH * 0.5));
    const sw = Math.min(this.mapData.w - sx, Math.ceil(viewW));
    const sh = Math.min(this.mapData.h - sy, Math.ceil(viewH));
    if (sw > 0 && sh > 0) {
      ctx.drawImage(this.bakedMap, sx, sy, sw, sh, sx, sy, sw, sh);
    }

    // 2b. Subtle Animated Thruster & Reactor Core Pulses (Medium+ -> brings ship machinery alive!)
    if (preset.glow) {
      const pGlow = 0.14 + 0.10 * Math.sin(timeSec * 3.4);
      // Reactor core plasma pulse
      if (Math.abs(192 - this.camX) < viewW && Math.abs(752 - this.camY) < viewH) {
        const rg = ctx.createRadialGradient(192, 752, 12, 192, 752, 125);
        rg.addColorStop(0, `rgba(56, 189, 248, ${(pGlow * 1.6).toFixed(3)})`);
        rg.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = rg;
        ctx.fillRect(67, 627, 250, 250);
      }
      // Upper & Lower Engine amber core pulse
      for (const ey of [318, 1168]) {
        if (Math.abs(478 - this.camX) < viewW && Math.abs(ey - this.camY) < viewH) {
          const eg = ctx.createRadialGradient(478, ey, 14, 478, ey, 115);
          eg.addColorStop(0, `rgba(251, 146, 60, ${(pGlow * 1.35).toFixed(3)})`);
          eg.addColorStop(1, "rgba(251, 146, 60, 0)");
          ctx.fillStyle = eg;
          ctx.fillRect(363, ey - 115, 230, 230);
        }
      }
    }

    // 3. Draw Closed Heavy Blast Doors (Ribbed Steel Shutters!)
    const closedRooms = state.closed_doors || {};
    for (const d of this.mapData.doors || []) {
      if (!closedRooms[d.room]) continue;
      ctx.fillStyle = "#475569";
      ctx.fillRect(d.x, d.y, d.w, d.h);
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(d.x + 1, d.y + 1, d.w - 2, d.h - 2);
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2;
      ctx.strokeRect(d.x + 3, d.y + 3, d.w - 6, d.h - 6);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(d.x + d.w * 0.5, d.y + d.h * 0.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Blinking Red Security Camera LEDs (when ANY player/bot is watching Cams!)
    if (state.cams_active && Math.sin(timeSec * 8.0) > -0.1) {
      for (const cam of this.mapData.cameras || []) {
        ctx.fillStyle = "#ef4444";
        ctx.beginPath(); ctx.arc(cam.x, cam.y - 34, 4, 0, Math.PI * 2); ctx.fill();
        if (preset.glow) {
          const cg = ctx.createRadialGradient(cam.x, cam.y - 34, 2, cam.x, cam.y - 34, 22);
          cg.addColorStop(0, "rgba(239,68,68,0.72)");
          cg.addColorStop(1, "rgba(239,68,68,0)");
          ctx.fillStyle = cg;
          ctx.beginPath(); ctx.arc(cam.x, cam.y - 34, 22, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // 5. Highlight Active Task Consoles & Sabotage Consoles with Crisp Outlines!
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
    if (state.you_role === "crewmate" && state.you_tasks) {
      for (const t of state.you_tasks) {
        if (t.done) continue;
        const st = t.steps[t.step_idx];
        if (!st) continue;
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.60 + pulse * 0.40})`;
        ctx.lineWidth = 3;
        ctx.strokeRect(st.x - 20 - pulse * 2, st.y - 17 - pulse * 2, 40 + pulse * 4, 32 + pulse * 4);
      }
    }
    if (state.sabotage) {
      const sStations = this.mapData.sabotage_stations[state.sabotage.kind] || [];
      for (const st of sStations) {
        if ((state.sabotage.fixed_ids || []).includes(st.id)) continue;
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.65 + pulse * 0.35})`;
        ctx.lineWidth = 3.5;
        ctx.strokeRect(st.x - 21 - pulse * 3, st.y - 19 - pulse * 3, 42 + pulse * 6, 36 + pulse * 6);
      }
    }

    // 6. Shapeshifter Shed Skin Evidence (subtle colored peel on floor!)
    for (const ev of state.shift_evidence || []) {
      const col = this.colorMap[ev.color] || { body: "#ef4444", shadow: "#7f1d1d" };
      ctx.save();
      ctx.translate(ev.x, ev.y + 8);
      ctx.fillStyle = col.shadow;
      ctx.beginPath(); ctx.ellipse(0, 0, 14, 7, 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col.body;
      ctx.beginPath(); ctx.ellipse(-2, -2, 10, 5, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 7. Dead Bodies (Authentic Half-Crewmate + Bone!)
    for (const body of state.bodies || []) {
      this._drawDeadBody(ctx, body);
    }

    // 8. Living Players + Ghosts (Y-Sorted for authentic 2.5D depth!)
    const drawList = [];
    for (const p of state.players || []) {
      if (p.in_vent && p.id !== state.you_id) continue;
      if (!p.alive && state.you_alive) continue; // Living players cannot see Ghosts!
      let ip = this.interp.get(p.id);
      if (!ip) {
        ip = { x: p.x, y: p.y, facing: p.facing || 1, walkPhase: 0 };
        this.interp.set(p.id, ip);
      }
      const targetX = p.id === state.you_id ? localPlayer.x : p.x;
      const targetY = p.id === state.you_id ? localPlayer.y : p.y;
      const alpha = p.id === state.you_id ? 1.0 : (1 - Math.exp(-15 * dt));
      const dx = targetX - ip.x;
      const dy = targetY - ip.y;
      const moved = Math.hypot(dx, dy);
      ip.x += dx * alpha;
      ip.y += dy * alpha;
      ip.facing = p.id === state.you_id ? localPlayer.facing : (p.facing || ip.facing);
      if (moved > 0.7 || (p.id === state.you_id && localPlayer.moving)) {
        ip.walkPhase += dt * 13.5;
      } else {
        ip.walkPhase = 0;
      }
      drawList.push({ p, x: ip.x, y: ip.y, facing: ip.facing, walkPhase: ip.walkPhase });
    }
    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) {
      this._drawCrewmate(ctx, item.p, item.x, item.y, item.facing, item.walkPhase, timeSec, state);
    }

    // 9. Atmospheric Floating Ship Dust Motes (High & Extreme only)
    if (preset.dust) {
      ctx.fillStyle = "rgba(203, 213, 225, 0.24)";
      for (const d of this.dust) {
        d.x = (d.x + d.vx * dt + this.mapData.w) % this.mapData.w;
        d.y = (d.y + d.vy * dt + this.mapData.h) % this.mapData.h;
        if (Math.abs(d.x - this.camX) < viewW * 0.5 && Math.abs(d.y - this.camY) < viewH * 0.5) {
          ctx.fillRect(d.x, d.y, 2, 2);
        }
      }
    }

    // 10. Vent Directional Travel Arrows (when Impostor is inside a vent!)
    if (state.you_in_vent) {
      const curV = this.mapData.vents.find((v) => v.id === state.you_in_vent);
      if (curV) {
        for (const linkId of curV.links) {
          const dest = this.mapData.vents.find((v) => v.id === linkId);
          if (!dest) continue;
          const ang = Math.atan2(dest.y - curV.y, dest.x - curV.x);
          const ax = curV.x + Math.cos(ang) * 72;
          const ay = curV.y + Math.sin(ang) * 72;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = "#facc15";
          ctx.strokeStyle = "#18181b";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(19, 0); ctx.lineTo(-9, -12); ctx.lineTo(-4, 0); ctx.lineTo(-9, 12);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.restore();
          ctx.fillStyle = "#fef08a";
          ctx.font = "800 10px 'Plus Jakarta Sans', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(dest.room, ax, ay + 20);
        }
      }
    }

    // 11. Directional Compass Arrows (Tasks = Gold, Sabotages = Flashing Red!)
    this._drawNavigationArrows(ctx, state, localPlayer, timeSec);

    ctx.restore();

    // 12. Real-Time Raycasted Line-of-Sight Darkness & Tight Vision Mask (1:1 Among Us!)
    if (state.you_alive) {
      this._renderVisionMask(ctx, state, localPlayer, preset);
    }

    // 13. Red Flashing Emergency Vignette during Reactor / O2 Meltdown!
    if (state.sabotage && (state.sabotage.kind === "reactor" || state.sabotage.kind === "o2")) {
      const a = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(timeSec * 6.5));
      ctx.fillStyle = `rgba(220, 38, 38, ${a.toFixed(3)})`;
      ctx.fillRect(0, 0, this.vw, this.vh);
    }

    // 14. Subtle Cinematic Vignette (Low+)
    if (preset.vignette) {
      const vg = ctx.createRadialGradient(
        this.vw * 0.5, this.vh * 0.5, Math.min(this.vw, this.vh) * 0.34,
        this.vw * 0.5, this.vh * 0.5, Math.max(this.vw, this.vh) * 0.70
      );
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, "rgba(2,6,14,0.48)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, this.vw, this.vh);
    }
  }

  _drawCrewmate(ctx, p, x, y, facing, walkPhase, timeSec, state) {
    const col = this.colorMap[p.color] || { body: "#c51111", shadow: "#7a0838", visor: "#95c8d8" };
    const isGhost = !p.alive;
    const bob = walkPhase ? Math.abs(Math.sin(walkPhase)) * 4.0 : 0;
    const legSwing = walkPhase ? Math.sin(walkPhase) * 5.5 : 0;

    ctx.save();
    ctx.translate(x, y);
    if (isGhost) ctx.globalAlpha = 0.45;
    if (p.in_vent && p.id === state.you_id) ctx.globalAlpha = 0.38;

    // Grounded soft ambient occlusion shadow
    if (!isGhost) {
      ctx.fillStyle = "rgba(0,0,0,0.44)";
      ctx.beginPath();
      ctx.ellipse(0, 17, 17, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // MedBay Scan Visual Hologram Rings!
    if (p.visual_task === "medscan") {
      const scanY = -21 + ((timeSec * 46) % 42);
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(0, scanY, 24, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(45,212,191,0.16)";
      ctx.fillRect(-22, -21, 44, 40);
    }

    ctx.save();
    ctx.translate(0, -bob);
    ctx.scale(facing < 0 ? -1 : 1, 1);

    // Oxygen Backpack (non-plastic shaded bevel)
    ctx.fillStyle = col.shadow;
    ctx.strokeStyle = "#0b0e14";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-20, -12, 11, 22, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = col.body;
    ctx.beginPath();
    ctx.roundRect(-18.5, -10, 6.5, 12, 2.5);
    ctx.fill();

    // Legs (animated stride)
    if (!isGhost) {
      ctx.fillStyle = col.shadow;
      ctx.beginPath(); ctx.roundRect(-10 + legSwing * 0.48, 6, 9, 12, 3.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col.body;
      ctx.beginPath(); ctx.roundRect(1 - legSwing * 0.48, 6, 9, 12, 3.5); ctx.fill(); ctx.stroke();
    }

    // Main Shaded Suit Body (dual-tone matte shading)
    ctx.fillStyle = col.shadow;
    ctx.beginPath();
    ctx.roundRect(-13, -22, 26, 33, [13, 13, 7, 7]);
    ctx.fill();
    ctx.stroke();

    // Upper lit torso curvature
    ctx.fillStyle = col.body;
    ctx.beginPath();
    ctx.roundRect(-11, -20, 22, 24, [11, 11, 9, 5]);
    ctx.fill();

    // Subtle rim specular glint on crown
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.ellipse(-2, -16.5, 6.5, 2.6, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Curved Glass Visor with Sky-Metal Reflection Gradient
    const vg = ctx.createLinearGradient(0, -15, 15, -2);
    vg.addColorStop(0, "#d8f3ff");
    vg.addColorStop(0.45, "#7bbbd1");
    vg.addColorStop(1, "#3b6578");
    ctx.fillStyle = vg;
    ctx.beginPath();
    ctx.roundRect(-1, -15, 17.5, 12, 5.5);
    ctx.fill();
    ctx.stroke();
    // Crisp glass shine
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.ellipse(6.5, -11.5, 5, 2, -0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Shapeshift Animated Cocoon Bubble
    if (p.shifting) {
      const shR = 24 + Math.sin(timeSec * 24) * 4.5;
      ctx.fillStyle = "rgba(168, 85, 247, 0.42)";
      ctx.strokeStyle = "#e879f9";
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(0, -4, shR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Crisp Nameplate (Red if Impostor teammate visible to Impostor!)
    ctx.globalAlpha = 1.0;
    const isRedName = state.you_role === "impostor" && p.role === "impostor";
    const label = p.shifted && (p.id === state.you_id || isRedName)
      ? `${p.name} (SHIFTED)`
      : p.name;
    ctx.font = "800 11px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(5, 7, 14, 0.92)";
    ctx.strokeText(label, 0, -30);
    ctx.fillStyle = isRedName ? "#f87171" : "#f8fafc";
    ctx.fillText(label, 0, -30);
    ctx.restore();
  }

  _drawDeadBody(ctx, body) {
    const col = this.colorMap[body.color] || { body: "#c51111", shadow: "#7a0838" };
    ctx.save();
    ctx.translate(body.x, body.y + 4);
    ctx.fillStyle = "rgba(127, 29, 29, 0.74)";
    ctx.beginPath(); ctx.ellipse(0, 7, 22, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col.body;
    ctx.strokeStyle = "#0b0e14";
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.roundRect(-13, -4, 24, 15, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#991b1b";
    ctx.beginPath(); ctx.ellipse(0, -4, 12, 4.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(-2.5, -14, 5, 11);
    ctx.beginPath(); ctx.arc(-3.5, -14, 3.5, 0, Math.PI * 2); ctx.arc(3.5, -14, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  _drawNavigationArrows(ctx, state, localPlayer, timeSec) {
    const targets = [];
    if (state.sabotage) {
      const sStations = this.mapData.sabotage_stations[state.sabotage.kind] || [];
      for (const st of sStations) {
        if (!(state.sabotage.fixed_ids || []).includes(st.id)) {
          targets.push({ x: st.x, y: st.y, color: "#ef4444" });
        }
      }
    } else if (state.you_role === "crewmate" && state.you_tasks) {
      let best = null;
      let bestD = 1e9;
      for (const t of state.you_tasks) {
        if (t.done) continue;
        const st = t.steps[t.step_idx];
        if (!st) continue;
        const d = Math.hypot(st.x - localPlayer.x, st.y - localPlayer.y);
        if (d > 105 && d < bestD) { bestD = d; best = st; }
      }
      if (best) targets.push({ x: best.x, y: best.y, color: "#facc15" });
    }

    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6.5);
    for (const tg of targets) {
      const ang = Math.atan2(tg.y - localPlayer.y, tg.x - localPlayer.x);
      const ax = localPlayer.x + Math.cos(ang) * (54 + pulse * 5);
      const ay = localPlayer.y + Math.sin(ang) * (54 + pulse * 5);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = tg.color;
      ctx.strokeStyle = "#090d16";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(12, 0); ctx.lineTo(-7, -7.5); ctx.lineTo(-2.5, 0); ctx.lineTo(-7, 7.5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // =========================================================================
  // REAL-TIME 2D RAYCASTED SHADOW & TIGHT AMONG US VISION POLYGON!
  // =========================================================================
  _isOpaque(x, y, closedDoors) {
    const zones = this.mapData.zones;
    let inside = false;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
        inside = true;
        break;
      }
    }
    if (!inside) return true;
    const doors = this.mapData.doors;
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (closedDoors[d.room] && x >= d.x && x <= d.x + d.w && y >= d.y && y <= d.y + d.h) {
        return true;
      }
    }
    return false;
  }

  _renderVisionMask(ctx, state, localPlayer, preset) {
    const lightsOut = state.sabotage && state.sabotage.kind === "lights";
    const isImp = state.you_role === "impostor";
    // Tight authentic Skeld vision radius (matches server/amongus_ai.py 1:1!)
    const baseR = isImp
      ? 310 * (state.config?.impostor_vision || 1.25)
      : (lightsOut ? 98 : 252) * (state.config?.crew_vision || 1.0);

    const sc = this.shadowCanvas;
    const sg = this.shadowCtx;
    const sw = sc.width;
    const sh = sc.height;
    const sxScale = sw / this.vw;
    const syScale = sh / this.vh;

    sg.globalCompositeOperation = "source-over";
    sg.clearRect(0, 0, sw, sh);
    sg.fillStyle = lightsOut && !isImp ? "rgba(1, 3, 8, 0.97)" : "rgba(3, 6, 12, 0.80)";
    sg.fillRect(0, 0, sw, sh);

    const pxScreen = (this.vw * 0.5 + (localPlayer.x - this.camX) * this.zoom) * sxScale;
    const pyScreen = (this.vh * 0.5 + (localPlayer.y - this.camY) * this.zoom) * syScale;
    const rScreen = baseR * this.zoom * sxScale;

    sg.globalCompositeOperation = "destination-out";
    const grad = sg.createRadialGradient(pxScreen, pyScreen, rScreen * 0.22, pxScreen, pyScreen, rScreen);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(0.74, "rgba(0,0,0,0.95)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    sg.fillStyle = grad;

    if (preset.rays <= 0) {
      sg.beginPath();
      sg.arc(pxScreen, pyScreen, rScreen, 0, Math.PI * 2);
      sg.fill();
    } else {
      const closed = state.closed_doors || {};
      const rays = preset.rays;
      const stepSize = this.quality === "low" ? 16 : 9;
      sg.beginPath();
      for (let i = 0; i <= rays; i++) {
        const ang = (i / rays) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        let dist = 0;
        while (dist < baseR) {
          dist += stepSize;
          if (this._isOpaque(localPlayer.x + ca * dist, localPlayer.y + sa * dist, closed)) {
            break;
          }
        }
        const hitX = (this.vw * 0.5 + (localPlayer.x + ca * dist - this.camX) * this.zoom) * sxScale;
        const hitY = (this.vh * 0.5 + (localPlayer.y + sa * dist - this.camY) * this.zoom) * syScale;
        if (i === 0) sg.moveTo(hitX, hitY);
        else sg.lineTo(hitX, hitY);
      }
      sg.closePath();
      sg.fill();
    }

    ctx.drawImage(sc, 0, 0, this.vw, this.vh);
  }

  // =========================================================================
  // LIVE 4-CAMERA SECURITY MONITOR FEED RENDERER!
  // =========================================================================
  renderSecurityCams(camCanvas, state, timeSec) {
    if (!this.mapData || !this.bakedMap) return;
    const ctx = camCanvas.getContext("2d");
    const cw = camCanvas.width;
    const ch = camCanvas.height;
    ctx.fillStyle = "#050910";
    ctx.fillRect(0, 0, cw, ch);

    const cams = this.mapData.cameras || [];
    const halfW = cw * 0.5;
    const halfH = ch * 0.5;
    const camZoom = 0.88;

    cams.forEach((cam, idx) => {
      const ox = (idx % 2) * halfW;
      const oy = Math.floor(idx / 2) * halfH;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox + 3, oy + 3, halfW - 6, halfH - 6);
      ctx.clip();

      ctx.translate(ox + halfW * 0.5, oy + halfH * 0.5);
      ctx.scale(camZoom, camZoom);
      ctx.translate(-cam.x, -cam.y);

      const spanW = halfW / camZoom + 40;
      const spanH = halfH / camZoom + 40;
      const sx = Math.max(0, Math.floor(cam.x - spanW * 0.5));
      const sy = Math.max(0, Math.floor(cam.y - spanH * 0.5));
      const sw = Math.min(this.mapData.w - sx, Math.ceil(spanW));
      const sh = Math.min(this.mapData.h - sy, Math.ceil(spanH));
      if (sw > 0 && sh > 0) ctx.drawImage(this.bakedMap, sx, sy, sw, sh, sx, sy, sw, sh);

      for (const body of state.bodies || []) {
        if (Math.hypot(body.x - cam.x, body.y - cam.y) < 300) this._drawDeadBody(ctx, body);
      }
      for (const p of state.players || []) {
        if (!p.alive || p.in_vent) continue;
        if (Math.hypot(p.x - cam.x, p.y - cam.y) < 300) {
          const ip = this.interp.get(p.id) || p;
          this._drawCrewmate(ctx, p, ip.x, ip.y, ip.facing || 1, ip.walkPhase || 0, timeSec, state);
        }
      }
      ctx.restore();

      // Subtle CRT scanline tint + live REC badge
      ctx.fillStyle = "rgba(14, 165, 233, 0.06)";
      ctx.fillRect(ox + 3, oy + 3, halfW - 6, halfH - 6);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 3;
      ctx.strokeRect(ox + 3, oy + 3, halfW - 6, halfH - 6);

      ctx.fillStyle = "rgba(0,0,0,0.68)";
      ctx.fillRect(ox + 10, oy + 10, 178, 22);
      if (Math.sin(timeSec * 6) > 0) {
        ctx.fillStyle = "#ef4444";
        ctx.beginPath(); ctx.arc(ox + 22, oy + 21, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 11px 'JetBrains Mono', monospace";
      ctx.fillText(`CAM 0${idx + 1} · ${cam.name}`, ox + 32, oy + 25);
    });
  }
}
