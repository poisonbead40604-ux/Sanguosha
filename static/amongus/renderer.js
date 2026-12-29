// =========================================================================
// AMONG US · THE SKELD — GRAND 2.5D INDUSTRIAL RENDERER (OPAQUE WALLS + DEPTH)
// 5 Graphics Presets: Potato | Low | Medium | High | Extreme
// Features:
//   - Tight authentic Among Us FOV & close camera zoom (~1.75-2.28x)
//   - 100% OPAQUE non-see-through walls, blast doors & tall room partitions!
//   - Deep 2.5D paneled bulkhead walls (44px wall face, ceiling lights, pipes,
//     wall crevices, chipped seams & floor cracks)
//   - Distinct enclosed room architecture vs. ribbed hallway walkways + heavy
//     steel airlock doorway thresholds at every room entrance!
//   - All 21 physical Skeld structures & 37 physical task/sabotage consoles
// =========================================================================

import { tRoom, tCam } from "./i18n.js";

export function getVentArrowLayout(curV, allVents) {
  if (!curV || !curV.links) return [];
  const items = [];
  for (const linkId of curV.links) {
    const dest = allVents.find((v) => v.id === linkId);
    if (!dest) continue;
    items.push({ dest, ang: Math.atan2(dest.y - curV.y, dest.x - curV.x) });
  }
  items.sort((a, b) => a.ang - b.ang);
  const minGap = 0.62;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      const b = items[(i + 1) % items.length];
      let diff = b.ang - a.ang;
      if (i === items.length - 1) diff += Math.PI * 2;
      if (diff < minGap && items.length > 1) {
        const push = (minGap - diff) * 0.52;
        a.ang -= push;
        b.ang += push;
      }
    }
  }
  const rad = 80;
  return items.map((it) => ({
    dest: it.dest,
    ang: it.ang,
    ax: curV.x + Math.cos(it.ang) * rad,
    ay: curV.y + Math.sin(it.ang) * rad,
  }));
}

export const GFX_PRESETS = {
  // Even Potato uses 56 fast rays so walls are NEVER see-through on any preset!
  potato:  { label: "🥔 Potato",  dprCap: 0.72, rays: 56,  glow: false, dust: false, grain: false, cracks: false, vignette: false },
  low:     { label: "📉 Low",     dprCap: 0.85, rays: 88,  glow: false, dust: false, grain: false, cracks: true,  vignette: true  },
  medium:  { label: "⚖️ Medium",  dprCap: 1.0,  rays: 136, glow: true,  dust: false, grain: true,  cracks: true,  vignette: true  },
  high:    { label: "✨ High",    dprCap: 1.22, rays: 184, glow: true,  dust: true,  grain: true,  cracks: true,  vignette: true  },
  extreme: { label: "🔥 Extreme", dprCap: 1.45, rays: 240, glow: true,  dust: true,  grain: true,  cracks: true,  vignette: true  },
};

// Cohesive unified Skeld industrial steel-slate palette:
// Rooms share one unified brushed titanium deck, while hallways use slightly darker ribbed grating
// so rooms ALWAYS feel like distinct enclosed interiors instead of hallway extensions!
const FLOOR_THEMES = {
  cafe:     { base: "#707c8a", alt: "#687482", seam: "#3b4552", tile: 64 },
  weapons:  { base: "#697583", alt: "#616d7b", seam: "#36404d", tile: 58 },
  o2:       { base: "#6a7782", alt: "#626f7a", seam: "#36434d", tile: 56 },
  nav:      { base: "#657180", alt: "#5d6978", seam: "#323c49", tile: 56 },
  shields:  { base: "#6b7684", alt: "#636e7c", seam: "#37404e", tile: 58 },
  comms:    { base: "#687381", alt: "#606b79", seam: "#353e4a", tile: 56 },
  storage:  { base: "#6c7580", alt: "#646d78", seam: "#39414b", tile: 64 },
  admin:    { base: "#6b7883", alt: "#63707b", seam: "#37434d", tile: 56 },
  elec:     { base: "#646f7c", alt: "#5c6774", seam: "#323a45", tile: 52 },
  engine:   { base: "#66717e", alt: "#5e6976", seam: "#343d48", tile: 60 },
  reactor:  { base: "#626f7e", alt: "#5a6776", seam: "#313b47", tile: 56 },
  security: { base: "#65707e", alt: "#5d6876", seam: "#333c48", tile: 54 },
  medbay:   { base: "#6e7c88", alt: "#667480", seam: "#3a4752", tile: 54 },
  hall:     { base: "#535e6c", alt: "#4c5765", seam: "#2c3440", tile: 52 },
};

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
    this.losObstacles = [];
    this.bakedMap = null;
    this.shadowCanvas = null;
    this.shadowCtx = null;

    this.camX = 2470;
    this.camY = 520;
    this.zoom = 1.95;

    this.interp = new Map();
    this.stars = [];
    const starRng = makeRng(40604);
    for (let i = 0; i < 210; i++) {
      this.stars.push({
        x: starRng() * 4560,
        y: starRng() * 2700,
        r: 0.9 + starRng() * 1.9,
        tw: starRng() * Math.PI * 2,
      });
    }
    this.dust = [];
    for (let i = 0; i < 95; i++) {
      this.dust.push({
        x: starRng() * 4560,
        y: starRng() * 2700,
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

  refreshLanguage() {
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
    // Crisp shadow resolution so wall shadow edges are razor-sharp and never bleed!
    const shScale = this.quality === "extreme" ? 0.85 : this.quality === "high" ? 0.72 : 0.60;
    this.shadowCanvas.width = Math.max(180, Math.floor(w * shScale));
    this.shadowCanvas.height = Math.max(130, Math.floor(h * shScale));
    this.shadowCtx = this.shadowCanvas.getContext("2d");
  }

  setMapData(mapData) {
    if (!mapData) return;
    this.mapData = mapData;
    this.colorMap = {};
    for (const c of mapData.colors || []) this.colorMap[c.id] = c;
    this.losObstacles = (mapData.obstacles || []).filter((ob) => ob.blocks_los);
    if (mapData.emergency) {
      this.camX = mapData.emergency.x;
      this.camY = mapData.emergency.y;
    }
    this._bakeStaticMap();
  }

  // =========================================================================
  // PRE-BAKE GRAND SKELD DECK, DEEP 2.5D BULKHEAD WALLS, DOORWAYS, CREVICES,
  // FLOOR CRACKS, 21 PHYSICAL STRUCTURES & ALL 37 TASK/SABOTAGE CONSOLES!
  // =========================================================================
  _bakeStaticMap() {
    if (!this.mapData) return;
    const {
      w, h, zones, doorways, obstacles, vents, emergency,
      cameras, task_props, sabotage_stations,
    } = this.mapData;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    const preset = GFX_PRESETS[this.quality] || GFX_PRESETS.medium;
    const rng = makeRng(20261229);

    // 1. Deep space void outside ship hull
    g.fillStyle = "#04060d";
    g.fillRect(0, 0, w, h);

    // 2. Massive 2.5D Architectural Steel Bulkhead Walls (Tall 44px north wall face!)
    const wallPad = 50;
    // Outer deep shadow hull outline
    g.fillStyle = "#0d121a";
    for (const z of zones) {
      g.fillRect(z.x - wallPad - 8, z.y - wallPad - 8, z.w + (wallPad + 8) * 2, z.h + (wallPad + 8) * 2);
    }
    // Outer heavy armor plate casing
    g.fillStyle = "#1f2734";
    for (const z of zones) {
      g.fillRect(z.x - wallPad, z.y - wallPad, z.w + wallPad * 2, z.h + wallPad * 2);
    }
    // Top bulkhead horizontal roof cap (thick solid wall top)
    g.fillStyle = "#313b4b";
    for (const z of zones) {
      g.fillRect(z.x - wallPad + 7, z.y - wallPad + 7, z.w + (wallPad - 7) * 2, z.h + (wallPad - 7) * 2);
    }
    // Tall 2.5D Vertical North Wall Elevation (gives EVERY room true interior height & depth!)
    g.fillStyle = "#4c586a";
    for (const z of zones) {
      g.fillRect(z.x - 14, z.y - 42, z.w + 28, z.h + 54);
    }
    // Lower darker steel wainscoting band on vertical wall face
    g.fillStyle = "#3a4556";
    for (const z of zones) {
      g.fillRect(z.x - 10, z.y - 18, z.w + 20, z.h + 26);
    }
    // Heavy dark baseboard molding meeting the floor
    g.fillStyle = "#1e2531";
    for (const z of zones) {
      g.fillRect(z.x - 5, z.y - 7, z.w + 10, z.h + 12);
    }

    // 2b. Detailed Bulkhead Wall Panels, Overhead Ceiling Light Strips, Wall Conduits & Crevices!
    for (let zi = 0; zi < zones.length; zi++) {
      const z = zones[zi];
      const isRoom = zi < 14;
      const wy = z.y - 40;
      const wh = 34;

      // Top wall bevel rim highlight
      g.fillStyle = "rgba(220, 234, 248, 0.22)";
      g.fillRect(z.x, wy, z.w, 2.5);
      // Mid-wall horizontal steel molding trim
      g.fillStyle = "rgba(18, 24, 34, 0.65)";
      g.fillRect(z.x, z.y - 19, z.w, 2.5);
      g.fillStyle = "rgba(205, 222, 240, 0.14)";
      g.fillRect(z.x, z.y - 16.5, z.w, 1.5);

      // Vertical recessed bulkhead panels & rivets along north wall
      const panelW = isRoom ? 64 : 52;
      for (let px = z.x + 20; px < z.x + z.w - 16; px += panelW) {
        g.fillStyle = "rgba(14, 19, 28, 0.78)";
        g.fillRect(px, wy, 2.5, wh);
        g.fillStyle = "rgba(215, 230, 246, 0.16)";
        g.fillRect(px + 2.5, wy, 1.2, wh);
        if (preset.grain) {
          g.fillStyle = "rgba(18, 24, 34, 0.70)";
          g.fillRect(px - 7, wy + 5, 2.5, 2.5);
          g.fillRect(px + 7, wy + 5, 2.5, 2.5);
          g.fillRect(px - 7, wy + wh - 6, 2.5, 2.5);
          g.fillRect(px + 7, wy + wh - 6, 2.5, 2.5);
        }
      }

      // Recessed Overhead Wall Light Fixtures inside rooms (gives real enclosed room atmosphere!)
      if (isRoom) {
        for (let lx = z.x + 90; lx < z.x + z.w - 70; lx += 180) {
          g.fillStyle = "#1b2330";
          g.fillRect(lx - 22, wy + 5, 44, 7);
          g.fillStyle = z.id === "reactor" ? "#7dd3fc" : z.id === "medbay" ? "#99f6e4" : "#e2eef8";
          g.fillRect(lx - 18, wy + 7, 36, 3);
        }
      }

      // Industrial horizontal wall conduit pipes in mechanical rooms & corridors!
      if (!isRoom || ["upper_engine", "lower_engine", "reactor", "electrical", "storage", "security"].includes(z.id)) {
        const pipeY = wy + 13;
        g.fillStyle = "#26303f";
        g.fillRect(z.x + 10, pipeY, z.w - 20, 6);
        g.fillStyle = "rgba(195, 214, 236, 0.30)";
        g.fillRect(z.x + 10, pipeY, z.w - 20, 1.8);
        g.fillStyle = "#161c26";
        for (let bx = z.x + 34; bx < z.x + z.w - 28; bx += 78) {
          g.fillRect(bx, pipeY - 2, 6, 10);
        }
      }

      // Wall crevices, chipped plaster/paint & hairline wall fractures!
      if (preset.cracks) {
        const nCrev = Math.max(2, Math.floor(z.w / 115));
        for (let k = 0; k < nCrev; k++) {
          const cx = z.x + 24 + rng() * Math.max(12, z.w - 48);
          const cy = wy + 3 + rng() * 12;
          this._drawCrack(g, cx, cy, 14 + rng() * 18, Math.PI * 0.5 + (rng() - 0.5) * 0.65, rng, true);
        }
        const nChip = Math.max(1, Math.floor(z.w / 155));
        for (let k = 0; k < nChip; k++) {
          const cx = z.x + 22 + rng() * Math.max(12, z.w - 44);
          g.fillStyle = "rgba(12, 17, 25, 0.68)";
          g.fillRect(cx, z.y - 9, 7 + rng() * 10, 4);
        }
      }
    }

    // 3. Carve Out Walkable Floors (Distinct Room Flooring vs. Ribbed Hallways + Deep Room AO!)
    for (let zi = 0; zi < zones.length; zi++) {
      const z = zones[zi];
      const isRoom = zi < 14;
      const th = FLOOR_THEMES[z.style] || FLOOR_THEMES.hall;
      g.save();
      g.beginPath();
      g.rect(z.x, z.y, z.w, z.h);
      g.clip();

      // Base deck fill
      g.fillStyle = th.base;
      g.fillRect(z.x, z.y, z.w, z.h);

      // Brushed titanium deck plates + recessed seams + corner bolts
      const ts = th.tile;
      for (let py = z.y; py < z.y + z.h; py += ts) {
        for (let px = z.x; px < z.x + z.w; px += ts) {
          if (((Math.floor(px / ts) + Math.floor(py / ts)) & 1) === 0) {
            g.fillStyle = th.alt;
            g.fillRect(px + 1, py + 1, ts - 2, ts - 2);
          }
          if (preset.grain) {
            g.fillStyle = "rgba(226, 238, 250, 0.06)";
            g.fillRect(px + 1, py + 1, ts - 2, 1.5);
            g.fillRect(px + 1, py + 1, 1.5, ts - 2);
          }
          g.strokeStyle = th.seam;
          g.lineWidth = 1.25;
          g.strokeRect(px + 0.5, py + 0.5, ts, ts);
          if (preset.grain) {
            g.fillStyle = "rgba(22, 28, 38, 0.44)";
            g.fillRect(px + 4, py + 4, 2, 2);
            g.fillRect(px + ts - 6, py + 4, 2, 2);
            g.fillRect(px + 4, py + ts - 6, 2, 2);
            g.fillRect(px + ts - 6, py + ts - 6, 2, 2);
          }
        }
      }

      // Hallway industrial center walkway runner stripe (instantly separates hallways from rooms!)
      if (!isRoom) {
        g.fillStyle = "rgba(26, 33, 44, 0.34)";
        if (z.w > z.h) {
          g.fillRect(z.x, z.y + z.h * 0.5 - 16, z.w, 32);
          g.strokeStyle = "rgba(180, 198, 220, 0.14)";
          g.lineWidth = 1.5;
          g.strokeRect(z.x, z.y + z.h * 0.5 - 16, z.w, 32);
        } else {
          g.fillRect(z.x + z.w * 0.5 - 16, z.y, 32, z.h);
          g.strokeStyle = "rgba(180, 198, 220, 0.14)";
          g.lineWidth = 1.5;
          g.strokeRect(z.x + z.w * 0.5 - 16, z.y, 32, z.h);
        }
      } else {
        // Room recessed perimeter steel trim border (makes every room feel intentionally framed & enclosed!)
        g.strokeStyle = "rgba(28, 36, 48, 0.48)";
        g.lineWidth = 12;
        g.strokeRect(z.x + 6, z.y + 6, z.w - 12, z.h - 12);
        g.strokeStyle = "rgba(210, 226, 244, 0.10)";
        g.lineWidth = 1.5;
        g.strokeRect(z.x + 13, z.y + 13, z.w - 26, z.h - 26);

        // Soft overhead ceiling fixture light pools cast down onto the floor!
        for (let lx = z.x + 90; lx < z.x + z.w - 70; lx += 180) {
          const lg = g.createRadialGradient(lx, z.y + 85, 10, lx, z.y + 105, 125);
          lg.addColorStop(0, "rgba(225, 240, 255, 0.09)");
          lg.addColorStop(1, "rgba(225, 240, 255, 0)");
          g.fillStyle = lg;
          g.fillRect(lx - 130, z.y, 260, 230);
        }
      }

      // Brushed metal streaks & boot scuff marks
      if (preset.grain) {
        const area = z.w * z.h;
        g.fillStyle = "rgba(255,255,255,0.03)";
        for (let i = 0; i < Math.floor(area / 4200); i++) {
          g.fillRect(z.x + rng() * z.w, z.y + rng() * z.h, 24 + rng() * 36, 1.5);
        }
        g.fillStyle = "rgba(10,16,24,0.085)";
        for (let i = 0; i < Math.floor(area / 4800); i++) {
          g.fillRect(z.x + rng() * z.w, z.y + rng() * z.h, 16 + rng() * 26, 2.5);
        }
      }

      // Authentic Floor Cracks, Fissures & Recessed Floor Grates!
      if (preset.cracks) {
        const isHeavyWear = ["reactor", "electrical", "storage", "upper_engine", "lower_engine", "comms"].includes(z.id);
        const crackCount = Math.max(2, Math.floor((z.w * z.h) / (isHeavyWear ? 19000 : 30000)));
        for (let k = 0; k < crackCount; k++) {
          const fx = z.x + 24 + rng() * Math.max(12, z.w - 48);
          const fy = z.y + 24 + rng() * Math.max(12, z.h - 48);
          this._drawCrack(g, fx, fy, 20 + rng() * 34, rng() * Math.PI * 2, rng, false);
        }
        if (!isRoom || isHeavyWear || z.id === "cafeteria") {
          const nGrates = z.id === "cafeteria" ? 3 : isRoom ? 2 : 1;
          for (let k = 0; k < nGrates; k++) {
            const gx = z.x + 42 + rng() * Math.max(16, z.w - 110);
            const gy = z.y + 34 + rng() * Math.max(16, z.h - 84);
            this._drawFloorGrate(g, gx, gy, 38, 22);
          }
        }
      }

      // Room-specific subtle architectural details (unified steel ship tone!)
      if (z.id === "reactor") {
        const rg = g.createRadialGradient(z.x + 80, z.y + z.h * 0.5, 24, z.x + 80, z.y + z.h * 0.5, 230);
        rg.addColorStop(0, "rgba(56, 189, 248, 0.34)");
        rg.addColorStop(1, "rgba(56, 189, 248, 0)");
        g.fillStyle = rg;
        g.fillRect(z.x, z.y, z.w, z.h);
        this._drawHazardStripe(g, z.x + 14, z.y + 12, z.w - 28, 14);
        this._drawHazardStripe(g, z.x + 14, z.y + z.h - 26, z.w - 28, 14);
      } else if (z.id === "electrical") {
        this._drawHazardStripe(g, z.x + 14, z.y + 10, z.w - 28, 12);
        this._drawFloorCable(g, [[1575, 1665], [1615, 1705], [1675, 1705]], "#1f2937", 4.5);
        this._drawFloorCable(g, [[1585, 1665], [1625, 1715], [1675, 1715]], "#b45309", 3);
        this._drawFloorCable(g, [[1895, 1545], [1895, 1665], [1845, 1685]], "#1d4ed8", 3.5);
      } else if (z.id === "security") {
        this._drawFloorCable(g, [[1175, 1158], [1165, 1225], [1085, 1265]], "#1e293b", 4);
        this._drawFloorCable(g, [[1220, 1158], [1235, 1235], [1335, 1235]], "#991b1b", 3);
      } else if (z.id === "upper_engine" || z.id === "lower_engine") {
        this._drawHazardStripe(g, z.x + 16, z.y + 82, 175, 11);
        this._drawHazardStripe(g, z.x + 16, z.y + z.h - 94, 175, 11);
      } else if (z.id === "navigation") {
        g.fillStyle = "#050d1d";
        g.fillRect(z.x + z.w - 28, z.y + 52, 28, z.h - 104);
        g.strokeStyle = "#38bdf8";
        g.lineWidth = 3.5;
        g.strokeRect(z.x + z.w - 28, z.y + 52, 28, z.h - 104);
        g.fillStyle = "#e2e8f0";
        for (let sy = z.y + 72; sy < z.y + z.h - 64; sy += 34) {
          g.fillRect(z.x + z.w - 18 + (sy % 9), sy, 2.5, 2.5);
        }
      } else if (z.id === "weapons") {
        g.fillStyle = "#050d1d";
        g.fillRect(z.x + z.w - 26, z.y + 42, 26, 175);
        g.strokeStyle = "#4ade80";
        g.lineWidth = 3;
        g.strokeRect(z.x + z.w - 26, z.y + 42, 26, 175);
      } else if (z.id === "cafeteria") {
        g.strokeStyle = "rgba(32, 40, 52, 0.50)";
        g.lineWidth = 6;
        this._traceOctagon(g, emergency.x, emergency.y, 195);
        g.stroke();
        g.strokeStyle = "rgba(226, 238, 250, 0.14)";
        g.lineWidth = 1.8;
        this._traceOctagon(g, emergency.x, emergency.y, 188);
        g.stroke();
      } else if (z.id === "medbay") {
        g.fillStyle = "rgba(45, 212, 191, 0.16)";
        g.fillRect(1708, 806, 30, 8);
        g.fillRect(1719, 795, 8, 30);
      }

      // Deep 2.5D Room Depth Drop Shadows along ALL walls (north heaviest, sides + south softer)!
      const aoTop = g.createLinearGradient(0, z.y, 0, z.y + 40);
      aoTop.addColorStop(0, "rgba(4, 8, 16, 0.62)");
      aoTop.addColorStop(0.55, "rgba(4, 8, 16, 0.22)");
      aoTop.addColorStop(1, "rgba(4, 8, 16, 0)");
      g.fillStyle = aoTop;
      g.fillRect(z.x, z.y, z.w, 40);

      const aoLeft = g.createLinearGradient(z.x, 0, z.x + 22, 0);
      aoLeft.addColorStop(0, "rgba(4, 8, 16, 0.34)");
      aoLeft.addColorStop(1, "rgba(4, 8, 16, 0)");
      g.fillStyle = aoLeft;
      g.fillRect(z.x, z.y, 22, z.h);

      const aoRight = g.createLinearGradient(z.x + z.w, 0, z.x + z.w - 18, 0);
      aoRight.addColorStop(0, "rgba(4, 8, 16, 0.26)");
      aoRight.addColorStop(1, "rgba(4, 8, 16, 0)");
      g.fillStyle = aoRight;
      g.fillRect(z.x + z.w - 18, z.y, 18, z.h);

      const aoBot = g.createLinearGradient(0, z.y + z.h, 0, z.y + z.h - 18);
      aoBot.addColorStop(0, "rgba(4, 8, 16, 0.30)");
      aoBot.addColorStop(1, "rgba(4, 8, 16, 0)");
      g.fillStyle = aoBot;
      g.fillRect(z.x, z.y + z.h - 18, z.w, 18);

      g.restore();
    }

    // 4. Heavy Airlock Doorway Threshold Sills & Steel Jambs at EVERY Room Entrance!
    for (const df of doorways || []) {
      g.save();
      g.fillStyle = "#2b3544";
      g.fillRect(df.x, df.y, df.w, df.h);
      g.strokeStyle = "#111827";
      g.lineWidth = 2;
      g.strokeRect(df.x, df.y, df.w, df.h);

      // Slotted steel grate sill lines across threshold
      g.fillStyle = "#1a222d";
      if (df.orient === "h") {
        for (let sx = df.x + 8; sx < df.x + df.w - 8; sx += 12) {
          g.fillRect(sx, df.y + 4, 6, df.h - 8);
        }
        // Flanking heavy steel doorframe posts
        g.fillStyle = "#475569";
        g.fillRect(df.x - 7, df.y - 4, 10, df.h + 8);
        g.fillRect(df.x + df.w - 3, df.y - 4, 10, df.h + 8);
        g.strokeStyle = "#0f172a";
        g.strokeRect(df.x - 7, df.y - 4, 10, df.h + 8);
        g.strokeRect(df.x + df.w - 3, df.y - 4, 10, df.h + 8);
        // Amber airlock accent ticks
        g.fillStyle = "#eab308";
        g.fillRect(df.x - 5, df.y + 2, 6, 4);
        g.fillRect(df.x + df.w - 1, df.y + 2, 6, 4);
      } else {
        for (let sy = df.y + 8; sy < df.y + df.h - 8; sy += 12) {
          g.fillRect(df.x + 4, sy, df.w - 8, 6);
        }
        g.fillStyle = "#475569";
        g.fillRect(df.x - 4, df.y - 7, df.w + 8, 10);
        g.fillRect(df.x - 4, df.y + df.h - 3, df.w + 8, 10);
        g.strokeStyle = "#0f172a";
        g.strokeRect(df.x - 4, df.y - 7, df.w + 8, 10);
        g.strokeRect(df.x - 4, df.y + df.h - 3, df.w + 8, 10);
        g.fillStyle = "#eab308";
        g.fillRect(df.x + 2, df.y - 5, 4, 6);
        g.fillRect(df.x + 2, df.y + df.h - 1, 4, 6);
      }
      g.restore();
    }

    // 5. Subtle Painted Deck Stencils inside rooms (translated EN / 中文!)
    g.save();
    g.font = "800 18px 'Plus Jakarta Sans', 'Microsoft YaHei', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const z of zones.slice(0, 14)) {
      g.fillStyle = "rgba(226, 236, 248, 0.18)";
      g.fillText(tRoom(z.name).toUpperCase(), z.x + z.w * 0.5, z.y + z.h - 24);
    }
    g.restore();

    // 6. All 14 Canonical Skeld Floor Vents
    for (const v of vents) {
      g.fillStyle = "rgba(0, 0, 0, 0.38)";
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
      g.fillStyle = "#cbd5e1";
      g.fillRect(v.x - 19, v.y - 12, 2, 2);
      g.fillRect(v.x + 17, v.y - 12, 2, 2);
      g.fillRect(v.x - 19, v.y + 10, 2, 2);
      g.fillRect(v.x + 17, v.y + 10, 2, 2);
    }

    // 7. All 21 Physical Skeld Structures
    for (const ob of obstacles) {
      this._drawStructure(g, ob, emergency);
    }

    // 8. All 37 Physical Wall/Floor Task Consoles
    for (const tp of task_props || []) {
      this._drawTaskConsole(g, tp);
    }

    // 9. All Physical Sabotage Consoles
    if (sabotage_stations) {
      for (const list of Object.values(sabotage_stations)) {
        for (const st of list) {
          this._drawSabotageConsole(g, st);
        }
      }
    }

    // 10. Wall-Mounted Security Camera Domes
    for (const cam of cameras || []) {
      g.fillStyle = "#26303d";
      g.fillRect(cam.x - 3, cam.y - 46, 6, 14);
      g.fillStyle = "#3b4759";
      g.beginPath(); g.arc(cam.x, cam.y - 34, 9.5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#94a3b8"; g.lineWidth = 2; g.stroke();
      g.fillStyle = "#0f172a";
      g.beginPath(); g.arc(cam.x, cam.y - 34, 4.5, 0, Math.PI * 2); g.fill();
    }

    this.bakedMap = c;
  }

  // ==================== MICRO-DETAIL HELPERS ====================
  _drawCrack(g, x, y, len, angle, rng, isWall) {
    g.save();
    let cx = x, cy = y, ang = angle;
    const segs = isWall ? 3 : 4;
    const pts = [[cx, cy]];
    for (let i = 0; i < segs; i++) {
      ang += (rng() - 0.5) * 0.95;
      const sl = (len / segs) * (0.65 + rng() * 0.7);
      cx += Math.cos(ang) * sl;
      cy += Math.sin(ang) * sl;
      pts.push([cx, cy]);
    }
    g.strokeStyle = isWall ? "rgba(215, 228, 242, 0.16)" : "rgba(220, 232, 245, 0.14)";
    g.lineWidth = 1.2;
    g.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? g.moveTo(px + 1, py + 1) : g.lineTo(px + 1, py + 1)));
    g.stroke();

    g.strokeStyle = isWall ? "rgba(10, 14, 20, 0.78)" : "rgba(18, 24, 34, 0.60)";
    g.lineWidth = isWall ? 1.55 : 1.35;
    g.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
    g.stroke();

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
    g.strokeStyle = "rgba(0,0,0,0.40)";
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

  // ==================== 21 REAL PHYSICAL SKELD STRUCTURES ====================
  _drawStructure(g, ob, emergency) {
    const { x, y, w, h, kind } = ob;
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;

    // Grounded 2.5D contact shadow (heavier for tall LOS-blocking structures!)
    g.fillStyle = ob.blocks_los ? "rgba(4, 7, 14, 0.56)" : "rgba(5, 8, 15, 0.44)";
    if (kind === "cafe_center" || kind === "cafe_dining") {
      this._traceOctagon(g, cx + 6, cy + 9, Math.min(w, h) * 0.53);
      g.fill();
    } else {
      g.fillRect(x + 7, y + 12, w, h);
    }

    if (kind === "cafe_center") {
      const r = Math.min(w, h) * 0.54;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const sx = cx + Math.cos(a) * (r + 11);
        const sy = cy + Math.sin(a) * (r + 11);
        g.fillStyle = "#4b5563";
        g.beginPath(); g.arc(sx, sy, 10, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#1e2530"; g.lineWidth = 2.2; g.stroke();
      }
      g.fillStyle = "#5c6878";
      this._traceOctagon(g, cx, cy, r);
      g.fill();
      g.strokeStyle = "#1f2733"; g.lineWidth = 4; g.stroke();
      g.fillStyle = "#768496";
      this._traceOctagon(g, cx, cy - 3, r - 10);
      g.fill();
      // Glass-domed Red Emergency Button pedestal
      g.fillStyle = "#cbd5e1";
      g.fillRect(emergency.x - 28, emergency.y - 28, 56, 56);
      g.strokeStyle = "#334155"; g.lineWidth = 3.5;
      g.strokeRect(emergency.x - 28, emergency.y - 28, 56, 56);
      g.fillStyle = "#eab308";
      g.fillRect(emergency.x - 25, emergency.y - 25, 10, 5);
      g.fillRect(emergency.x + 15, emergency.y + 20, 10, 5);
      g.fillStyle = "#dc2626";
      g.beginPath(); g.arc(emergency.x, emergency.y, 17, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#7f1d1d"; g.lineWidth = 2.2; g.stroke();
      g.fillStyle = "rgba(255,255,255,0.48)";
      g.beginPath(); g.arc(emergency.x - 5, emergency.y - 5, 5.5, 0, Math.PI * 2); g.fill();
    } else if (kind === "cafe_dining") {
      const r = Math.min(w, h) * 0.50;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        g.fillStyle = "#475569";
        g.beginPath(); g.arc(cx + Math.cos(a) * (r + 8), cy + Math.sin(a) * (r + 8), 8, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#1f2937"; g.lineWidth = 2; g.stroke();
      }
      g.fillStyle = "#5c6878";
      this._traceOctagon(g, cx, cy, r);
      g.fill();
      g.strokeStyle = "#1f2733"; g.lineWidth = 3.2; g.stroke();
      g.fillStyle = "#778597";
      this._traceOctagon(g, cx, cy - 2, r - 8);
      g.fill();
      g.fillStyle = "#334155";
      g.fillRect(cx - 14, cy - 9, 18, 12);
      g.fillStyle = "#e2e8f0";
      g.beginPath(); g.arc(cx + 10, cy + 5, 5, 0, Math.PI * 2); g.fill();
    } else if (kind === "engine_core") {
      // MASSIVE SKELD DUAL-EXHAUST THRUSTER ENGINE (Upper & Lower Engine!)
      g.fillStyle = "#334155";
      g.fillRect(x - 20, y + 32, 24, 38);
      g.fillRect(x - 20, y + h - 70, 24, 38);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3;
      g.strokeRect(x - 20, y + 32, 24, 38);
      g.strokeRect(x - 20, y + h - 70, 24, 38);

      // Tall cast-steel engine block + 2.5D top bevel
      g.fillStyle = "#364152";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#111827"; g.lineWidth = 4;
      g.strokeRect(x, y, w, h);

      g.fillStyle = "#4d5b6f";
      g.fillRect(x + 10, y + 10, w - 20, h - 24);
      g.strokeStyle = "#242e3b"; g.lineWidth = 2.5;
      g.strokeRect(x + 10, y + 10, w - 20, h - 24);

      // 4 Heavy Ribbed Combustion Turbine Vents with glowing amber plasma slits!
      const nSlots = 4;
      const slotGap = (h - 48) / nSlots;
      for (let i = 0; i < nSlots; i++) {
        const ry = y + 22 + i * slotGap;
        g.fillStyle = "#222b38";
        g.fillRect(x + 20, ry, w - 40, 38);
        g.strokeStyle = "#0f172a"; g.lineWidth = 2.2;
        g.strokeRect(x + 20, ry, w - 40, 38);
        const eg = g.createLinearGradient(x + 24, ry, x + w - 24, ry);
        eg.addColorStop(0, "#ea580c");
        eg.addColorStop(0.5, "#fde047");
        eg.addColorStop(1, "#ea580c");
        g.fillStyle = eg;
        g.fillRect(x + 26, ry + 11, w - 52, 16);
        g.fillStyle = "#1e293b";
        g.fillRect(x + 48, ry + 5, 5, 28);
        g.fillRect(x + w - 53, ry + 5, 5, 28);
      }

      // Analog pressure dial + chassis rivets
      g.fillStyle = "#e2e8f0";
      g.beginPath(); g.arc(x + w - 18, y + 24, 9, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#1e293b"; g.lineWidth = 2.2; g.stroke();
      g.strokeStyle = "#dc2626"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x + w - 18, y + 24); g.lineTo(x + w - 12, y + 18); g.stroke();
      g.fillStyle = "#94a3b8";
      for (let ry = y + 16; ry < y + h - 14; ry += 32) {
        g.fillRect(x + 4, ry, 3, 3);
        g.fillRect(x + w - 7, ry, 3, 3);
      }
    } else if (kind === "reactor_core") {
      // TOWERING CYAN PLASMA REACTOR CORE COLUMN
      g.fillStyle = "#253244";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0b1220"; g.lineWidth = 4;
      g.strokeRect(x, y, w, h);
      const pg = g.createLinearGradient(x + 14, y, x + w - 14, y);
      pg.addColorStop(0, "#0284c7");
      pg.addColorStop(0.5, "#7dd3fc");
      pg.addColorStop(1, "#0284c7");
      g.fillStyle = pg;
      g.fillRect(x + 18, y + 14, w - 36, h - 28);
      for (let ry = y + 26; ry < y + h - 20; ry += 32) {
        g.fillStyle = "#334155";
        g.fillRect(x - 4, ry, w + 8, 12);
        g.strokeStyle = "#0f172a"; g.lineWidth = 2;
        g.strokeRect(x - 4, ry, w + 8, 12);
      }
      g.fillStyle = "#475569";
      g.fillRect(x + 5, y + 3, w - 10, 16);
      g.fillRect(x + 5, y + h - 19, w - 10, 16);
    } else if (kind === "med_pods") {
      const podH = (h - 20) / 3;
      for (let i = 0; i < 3; i++) {
        const py = y + i * (podH + 10);
        g.fillStyle = "#334155";
        g.fillRect(x, py, w, podH);
        g.strokeStyle = "#0f172a"; g.lineWidth = 3;
        g.strokeRect(x, py, w, podH);
        g.fillStyle = "#94a3b8";
        g.fillRect(x + 7, py + 7, w - 14, podH - 14);
        g.fillStyle = "#f1f5f9";
        g.fillRect(x + 9, py + 10, 16, podH - 20);
        g.fillStyle = "#2dd4bf";
        g.fillRect(x + w - 12, py + 10, 5, podH - 20);
      }
    } else if (kind === "sec_desk") {
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);
      for (let i = 0; i < 4; i++) {
        const mx = x + 12 + i * 33;
        g.fillStyle = "#0f172a";
        g.fillRect(mx, y + 7, 28, 28);
        g.fillStyle = i === 1 ? "#22c55e" : "#0ea5e9";
        g.fillRect(mx + 3, y + 10, 22, 20);
        g.fillStyle = "rgba(255,255,255,0.34)";
        g.fillRect(mx + 5, y + 13, 16, 3);
      }
      g.fillStyle = "#1e293b";
      g.fillRect(x + 38, y + h - 16, 74, 10);
      g.fillStyle = "#ef4444";
      g.beginPath(); g.arc(x + w - 14, y + h - 11, 4, 0, Math.PI * 2); g.fill();
    } else if (kind === "elec_panel") {
      // Tall LOS-blocking High-Voltage Bulkhead Partition Wall!
      g.fillStyle = "#2b3545";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);
      g.fillStyle = "#3e4c61";
      g.fillRect(x + 4, y + 4, w - 8, Math.max(8, h - 14));
      if (w >= h) {
        this._drawHazardStripe(g, x + 4, y + h - 10, w - 8, 7);
        g.fillStyle = "#b45309";
        g.fillRect(x + 12, y + 7, w - 24, 5);
        for (let bx = x + 18; bx < x + w - 20; bx += 32) {
          g.fillStyle = "#0f172a";
          g.fillRect(bx, y + 14, 18, 12);
          g.fillStyle = "#facc15";
          g.fillRect(bx + 4, y + 18, 10, 4);
        }
      } else {
        g.fillStyle = "#b45309";
        g.fillRect(x + 8, y + 10, 5, h - 20);
        g.fillStyle = "#0f172a";
        g.fillRect(x + 18, y + 16, 14, h - 32);
      }
    } else if (kind === "crates") {
      g.fillStyle = "#7c5b38";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#2e1e0f"; g.lineWidth = 4;
      g.strokeRect(x, y, w, h);
      g.strokeStyle = "#4d351b"; g.lineWidth = 3.5;
      g.beginPath();
      g.moveTo(x + 8, y + 8); g.lineTo(x + w - 8, y + h - 8);
      g.moveTo(x + w - 8, y + 8); g.lineTo(x + 8, y + h - 8);
      g.stroke();
      g.fillStyle = "#334155";
      g.fillRect(x, y + h * 0.46, w, 8);
      g.fillRect(x + w * 0.46, y, 8, h);
      g.fillStyle = "#64748b";
      g.fillRect(x + 3, y + 3, 14, 14);
      g.fillRect(x + w - 17, y + 3, 14, 14);
      g.fillRect(x + 3, y + h - 17, 14, 14);
      g.fillRect(x + w - 17, y + h - 17, 14, 14);
    } else if (kind === "fuel_rack") {
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      for (let i = 0; i < 2; i++) {
        const fy = y + 9 + i * 45;
        g.fillStyle = "#dc2626";
        g.fillRect(x + 11, fy, w - 22, 36);
        g.strokeStyle = "#7f1d1d"; g.lineWidth = 2.5;
        g.strokeRect(x + 11, fy, w - 22, 36);
        g.fillStyle = "#fef08a";
        g.fillRect(x + 19, fy + 12, w - 38, 10);
      }
    } else if (kind === "admin_table") {
      g.fillStyle = "#475569";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#1e293b"; g.lineWidth = 4;
      g.strokeRect(x, y, w, h);
      g.fillStyle = "#052e22";
      g.fillRect(x + 12, y + 12, w - 24, h - 24);
      g.strokeStyle = "#34d399"; g.lineWidth = 2.5;
      g.strokeRect(x + 12, y + 12, w - 24, h - 24);
      g.fillStyle = "rgba(52, 211, 153, 0.34)";
      g.fillRect(x + 58, y + 20, 34, 22);
      g.fillRect(x + 22, y + 36, 22, 28);
      g.fillRect(x + 108, y + 36, 26, 24);
      g.fillRect(x + 62, y + 56, 28, 24);
      g.fillStyle = "#4ade80";
      g.fillRect(x + 70, y + 28, 6, 6);
      g.fillRect(x + 116, y + 44, 6, 6);
      g.fillRect(x + 72, y + 66, 6, 6);
    } else if (kind === "weapons_turret") {
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);
      g.fillStyle = "#64748b";
      g.fillRect(x + w - 10, y + 20, 26, 15);
      g.fillRect(x + w - 10, y + h - 35, 26, 15);
      g.strokeStyle = "#0f172a"; g.lineWidth = 2.5;
      g.strokeRect(x + w - 10, y + 20, 26, 15);
      g.strokeRect(x + w - 10, y + h - 35, 26, 15);
      g.fillStyle = "#064e3b";
      g.fillRect(x + 52, y + 18, 44, h - 36);
      g.strokeStyle = "#4ade80"; g.lineWidth = 2.2;
      g.strokeRect(x + 52, y + 18, 44, h - 36);
      g.fillStyle = "#1e293b";
      g.beginPath(); g.arc(x + 28, cy, 19, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#64748b"; g.lineWidth = 2.5; g.stroke();
    } else if (kind === "o2_scrubbers") {
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      for (let i = 0; i < 2; i++) {
        const ty = y + 10 + i * 50;
        g.fillStyle = "#0d3b38";
        g.fillRect(x + 10, ty, w - 20, 40);
        g.fillStyle = "#22c55e";
        g.fillRect(x + 16, ty + 9, w - 32, 22);
        g.fillStyle = "#86efac";
        g.fillRect(x + 24, ty + 14, 14, 9);
        g.strokeStyle = "#38bdf8"; g.lineWidth = 2.2;
        g.strokeRect(x + 10, ty, w - 20, 40);
      }
    } else if (kind === "nav_helm") {
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);
      g.fillStyle = "#0c2440";
      g.fillRect(x + 12, y + 14, w - 24, h - 28);
      g.strokeStyle = "#38bdf8"; g.lineWidth = 2.5;
      g.strokeRect(x + 12, y + 14, w - 24, h - 28);
      g.strokeStyle = "rgba(56, 189, 248, 0.75)";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(cx, cy, 18, 0, Math.PI * 2);
      g.moveTo(cx - 24, cy); g.lineTo(cx + 24, cy);
      g.moveTo(cx, cy - 24); g.lineTo(cx, cy + 24);
      g.stroke();
    } else if (kind === "shields_core") {
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          g.fillStyle = (r + c) % 2 === 0 ? "#f59e0b" : "#fbbf24";
          g.fillRect(x + 12 + c * 32, y + 12 + r * 32, 26, 26);
          g.strokeStyle = "#78350f"; g.lineWidth = 2;
          g.strokeRect(x + 12 + c * 32, y + 12 + r * 32, 26, 26);
        }
      }
    } else if (kind === "comms_desk") {
      g.fillStyle = "#334155";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#0f172a"; g.lineWidth = 3.5;
      g.strokeRect(x, y, w, h);
      g.fillStyle = "#052e16";
      g.fillRect(x + 16, y + 12, 88, h - 24);
      g.strokeStyle = "#4ade80"; g.lineWidth = 2.4;
      g.strokeRect(x + 16, y + 12, 88, h - 24);
      g.beginPath();
      g.moveTo(x + 22, cy);
      g.lineTo(x + 38, cy - 13);
      g.lineTo(x + 54, cy + 14);
      g.lineTo(x + 74, cy - 10);
      g.lineTo(x + 96, cy);
      g.stroke();
      g.fillStyle = "#1e293b";
      g.fillRect(x + 120, y + 12, 108, h - 24);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = i % 2 === 0 ? "#f97316" : "#38bdf8";
        g.fillRect(x + 130 + i * 19, y + 22, 10, 7);
        g.fillStyle = "#475569";
        g.fillRect(x + 130 + i * 19, y + 36, 10, 18);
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
      g.fillStyle = "#1a2b32";
      g.beginPath(); g.arc(0, 0, 48, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#2dd4bf"; g.lineWidth = 4; g.stroke();
      g.fillStyle = "rgba(45, 212, 191, 0.22)";
      g.beginPath(); g.arc(0, 0, 34, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(45, 212, 191, 0.55)"; g.lineWidth = 1.8;
      g.beginPath(); g.arc(0, 0, 20, 0, Math.PI * 2); g.stroke();
      g.restore();
      return;
    }

    g.fillStyle = "rgba(5, 8, 15, 0.44)";
    g.fillRect(-17, -12, 38, 30);
    g.fillStyle = "#364152";
    g.fillRect(-18, -15, 36, 28);
    g.strokeStyle = "#0f172a";
    g.lineWidth = 2.4;
    g.strokeRect(-18, -15, 36, 28);

    if (game === "wiring") {
      g.fillStyle = "#18202c";
      g.fillRect(-14, -11, 28, 20);
      const wireCols = ["#ef4444", "#3b82f6", "#facc15", "#ec4899"];
      for (let i = 0; i < 4; i++) {
        g.strokeStyle = wireCols[i];
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(-12, -8 + i * 5);
        g.lineTo(12, -8 + ((i + 1) % 4) * 5);
        g.stroke();
      }
    } else if (game === "download" || game === "upload") {
      g.fillStyle = "#0c2d48";
      g.fillRect(-14, -11, 28, 17);
      g.fillStyle = "#38bdf8";
      g.fillRect(-11, -8, 9, 7);
      g.fillRect(2, -8, 9, 7);
      g.fillStyle = "#4ade80";
      g.fillRect(-11, 1, 22, 3);
    } else if (game === "swipe_card") {
      g.fillStyle = "#1e293b";
      g.fillRect(-14, -11, 28, 20);
      g.fillStyle = "#94a3b8";
      g.fillRect(-11, -3, 22, 4.5);
      g.fillStyle = "#22c55e"; g.fillRect(6, -9, 4.5, 3.5);
      g.fillStyle = "#ef4444"; g.fillRect(1, -9, 4.5, 3.5);
    } else if (game === "fuel_can" || game === "fuel_engine") {
      g.fillStyle = game === "fuel_can" ? "#dc2626" : "#d97706";
      g.fillRect(-13, -11, 26, 20);
      g.fillStyle = "#fef08a";
      g.fillRect(-9, -6, 18, 8);
      g.fillStyle = "#1e293b";
      g.fillRect(-15, -2, 4.5, 11);
    } else if (game === "simon_reactor") {
      g.fillStyle = "#0f172a";
      g.fillRect(-14, -11, 28, 20);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          g.fillStyle = (r === 1 && c === 1) ? "#38bdf8" : "#1e3a5f";
          g.fillRect(-11 + c * 8, -9 + r * 5.8, 6, 4.2);
        }
      }
    } else if (game === "manifolds") {
      g.fillStyle = "#0c2238";
      g.fillRect(-14, -11, 28, 20);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 5; c++) {
          g.fillStyle = "#7dd3fc";
          g.fillRect(-12 + c * 5, -8 + r * 8, 3.6, 5.5);
        }
      }
    } else if (game === "asteroids") {
      g.fillStyle = "#052e16";
      g.fillRect(-14, -11, 28, 20);
      g.strokeStyle = "#4ade80"; g.lineWidth = 1.8;
      g.beginPath(); g.arc(0, -1, 6.5, 0, Math.PI * 2); g.stroke();
    } else if (game === "shields") {
      g.fillStyle = "#1e293b";
      g.fillRect(-14, -11, 28, 20);
      g.fillStyle = "#ef4444"; g.fillRect(-11, -8, 9, 7); g.fillRect(2, 0, 9, 7);
      g.fillStyle = "#f8fafc"; g.fillRect(2, -8, 9, 7); g.fillRect(-11, 0, 9, 7);
    } else if (game === "o2_filter") {
      g.fillStyle = "#1e293b";
      g.fillRect(-14, -11, 28, 20);
      g.fillStyle = "#22c55e";
      g.beginPath(); g.ellipse(-4, -3, 5.5, 3.2, 0.4, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(5, 2, 5.5, 3.2, -0.5, 0, Math.PI * 2); g.fill();
    } else if (game === "steering" || game === "chart_course") {
      g.fillStyle = "#08203a";
      g.fillRect(-14, -11, 28, 20);
      g.strokeStyle = "#38bdf8"; g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(-11, 3); g.lineTo(-2, -4); g.lineTo(11, -7); g.stroke();
    } else if (game === "garbage") {
      g.fillStyle = "#1f2937"; g.fillRect(-13, -11, 20, 20);
      g.fillStyle = "#facc15"; g.fillRect(9, -11, 5.5, 18);
      g.fillStyle = "#dc2626"; g.fillRect(8, -13, 7.5, 5.5);
    } else if (game === "distributor") {
      g.fillStyle = "#111827"; g.fillRect(-14, -11, 28, 20);
      const rCols = ["#facc15", "#38bdf8", "#818cf8"];
      for (let i = 0; i < 3; i++) {
        g.strokeStyle = rCols[i]; g.lineWidth = 2.2;
        g.beginPath(); g.arc(-8.5 + i * 8.5, -1, 3.5, 0, Math.PI * 2); g.stroke();
      }
    } else if (game === "divert_start" || game === "divert_end") {
      g.fillStyle = "#111827"; g.fillRect(-14, -11, 28, 20);
      g.fillStyle = "#fb923c";
      if (game === "divert_start") {
        for (let i = 0; i < 5; i++) g.fillRect(-11 + i * 4.8, -8 + (i % 2) * 5.5, 3.2, 8);
      } else {
        g.fillRect(-4.5, -8, 9, 13);
      }
    } else if (game === "sample") {
      g.fillStyle = "#1e293b"; g.fillRect(-14, -11, 28, 20);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = i === 3 ? "#ef4444" : "#38bdf8";
        g.fillRect(-11 + i * 4.8, -8, 3.2, 13);
      }
    }

    g.fillStyle = "#facc15";
    g.fillRect(12, -13, 3.2, 3.2);
    g.restore();
  }

  _drawSabotageConsole(g, st) {
    g.save();
    g.translate(st.x, st.y);
    g.fillStyle = "rgba(5, 8, 15, 0.44)";
    g.fillRect(-16, -12, 36, 30);
    g.fillStyle = "#2b3444";
    g.fillRect(-17, -15, 34, 28);
    g.strokeStyle = "#ef4444";
    g.lineWidth = 2.2;
    g.strokeRect(-17, -15, 34, 28);

    if (st.id === "sab_lights") {
      g.fillStyle = "#111827"; g.fillRect(-13, -11, 26, 20);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = "#cbd5e1"; g.fillRect(-11 + i * 4.8, -7, 3.2, 10);
        g.fillStyle = "#22c55e"; g.fillRect(-11 + i * 4.8, 4.5, 3.2, 2.8);
      }
    } else if (st.id.startsWith("sab_reac")) {
      g.fillStyle = "#082032"; g.fillRect(-13, -11, 26, 20);
      g.fillStyle = "#38bdf8"; g.beginPath(); g.arc(0, -1, 6.5, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = "#1e293b"; g.fillRect(-13, -11, 17, 20);
      g.fillStyle = "#94a3b8"; g.fillRect(-10, -8, 11, 13);
      g.fillStyle = "#fef08a"; g.fillRect(6, -7, 8.5, 10);
    }
    g.restore();
  }

  _drawHazardStripe(g, x, y, w, h) {
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = "#ca8a04"; g.fillRect(x, y, w, h);
    g.fillStyle = "#18181b";
    for (let sx = x - h; sx < x + w + h; sx += 22) {
      g.beginPath();
      g.moveTo(sx, y + h); g.lineTo(sx + 10, y + h);
      g.lineTo(sx + 10 + h, y); g.lineTo(sx + h, y);
      g.closePath(); g.fill();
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

    ctx.fillStyle = "#04060d";
    ctx.fillRect(0, 0, this.vw, this.vh);
    if (!this.mapData || !this.bakedMap || !localPlayer) return;

    const camAlpha = 1 - Math.exp(-13 * dt);
    this.camX += (localPlayer.x - this.camX) * camAlpha;
    this.camY += (localPlayer.y - this.camY) * camAlpha;

    // Tight Among Us FOV Zoom (~6% wider to showcase +10% less fog cleanly!)
    this.zoom = Math.max(1.66, Math.min(2.14, Math.min(this.vw / 685, this.vh / 408)));

    // Parallax Space Stars outside ship hull
    ctx.fillStyle = "#cbd5e1";
    for (let i = 0; i < this.stars.length; i++) {
      const st = this.stars[i];
      const sx = ((st.x - this.camX * 0.14) % this.vw + this.vw) % this.vw;
      const sy = ((st.y - this.camY * 0.14) % this.vh + this.vh) % this.vh;
      ctx.globalAlpha = 0.35 + 0.45 * Math.sin(timeSec * 1.8 + st.tw);
      ctx.fillRect(sx, sy, st.r, st.r);
    }
    ctx.globalAlpha = 1.0;

    ctx.save();
    ctx.translate(this.vw * 0.5, this.vh * 0.5);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // 1. Blit Pre-Baked Grand Skeld Map (ONLY visible viewport slice -> ultra fast!)
    const viewW = this.vw / this.zoom + 120;
    const viewH = this.vh / this.zoom + 120;
    const sx = Math.max(0, Math.floor(this.camX - viewW * 0.5));
    const sy = Math.max(0, Math.floor(this.camY - viewH * 0.5));
    const sw = Math.min(this.mapData.w - sx, Math.ceil(viewW));
    const sh = Math.min(this.mapData.h - sy, Math.ceil(viewH));
    if (sw > 0 && sh > 0) {
      ctx.drawImage(this.bakedMap, sx, sy, sw, sh, sx, sy, sw, sh);
    }

    // 2. Subtle Animated Thruster & Reactor Core Glows (reads obstacle coords dynamically!)
    if (preset.glow) {
      const pGlow = 0.14 + 0.10 * Math.sin(timeSec * 3.4);
      for (const ob of this.mapData.obstacles || []) {
        if (ob.kind !== "reactor_core" && ob.kind !== "engine_core") continue;
        const ox = ob.x + ob.w * 0.5;
        const oy = ob.y + ob.h * 0.5;
        if (Math.abs(ox - this.camX) > viewW || Math.abs(oy - this.camY) > viewH) continue;
        const col = ob.kind === "reactor_core" ? "56, 189, 248" : "251, 146, 60";
        const rad = ob.kind === "reactor_core" ? 185 : 170;
        const rg = ctx.createRadialGradient(ox, oy, 18, ox, oy, rad);
        rg.addColorStop(0, `rgba(${col}, ${(pGlow * 1.45).toFixed(3)})`);
        rg.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = rg;
        ctx.fillRect(ox - rad, oy - rad, rad * 2, rad * 2);
      }
    }

    // 3. Draw Closed Heavy Blast Doors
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

    // 4. Blinking Red Security Camera LEDs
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

    // 5. Highlight Active Task Consoles & Sabotage Consoles
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
    if (state.you_role === "crewmate" && state.you_tasks) {
      for (const t of state.you_tasks) {
        if (t.done) continue;
        const st = t.steps[t.step_idx];
        if (!st) continue;
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.62 + pulse * 0.38})`;
        ctx.lineWidth = 3;
        ctx.strokeRect(st.x - 21 - pulse * 2, st.y - 18 - pulse * 2, 42 + pulse * 4, 34 + pulse * 4);
      }
    }
    if (state.sabotage) {
      const sStations = this.mapData.sabotage_stations[state.sabotage.kind] || [];
      for (const st of sStations) {
        if ((state.sabotage.fixed_ids || []).includes(st.id)) continue;
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.65 + pulse * 0.35})`;
        ctx.lineWidth = 3.5;
        ctx.strokeRect(st.x - 22 - pulse * 3, st.y - 20 - pulse * 3, 44 + pulse * 6, 38 + pulse * 6);
      }
    }

    // 6. Shapeshifter Shed Skin Evidence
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

    // 7. Dead Bodies
    for (const body of state.bodies || []) {
      this._drawDeadBody(ctx, body);
    }

    // 8. Living Players + Ghosts (Y-Sorted)
    const drawList = [];
    for (const p of state.players || []) {
      if (p.in_vent && p.id !== state.you_id) continue;
      if (!p.alive && state.you_alive) continue;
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

    // 9. Atmospheric Ship Dust Motes (High & Extreme)
    if (preset.dust) {
      ctx.fillStyle = "rgba(203, 213, 225, 0.22)";
      for (const d of this.dust) {
        d.x = (d.x + d.vx * dt + this.mapData.w) % this.mapData.w;
        d.y = (d.y + d.vy * dt + this.mapData.h) % this.mapData.h;
        if (Math.abs(d.x - this.camX) < viewW * 0.5 && Math.abs(d.y - this.camY) < viewH * 0.5) {
          ctx.fillRect(d.x, d.y, 2, 2);
        }
      }
    }

    ctx.restore();

    // 10. 100% OPAQUE NON-SEE-THROUGH WALL & LINE-OF-SIGHT SHADOW MASK!
    // Drawn BEFORE HUD arrows & vent arrows so walls block 100% of world & players behind them!
    if (state.you_alive) {
      this._renderVisionMask(ctx, state, localPlayer, preset);
    }

    // 11. Draw Vent Travel Arrows & Compass Arrows ON TOP of shadow mask so navigation stays crystal clear!
    ctx.save();
    ctx.translate(this.vw * 0.5, this.vh * 0.5);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    if (state.you_in_vent) {
      const curV = this.mapData.vents.find((v) => v.id === state.you_in_vent);
      for (const { dest, ang, ax, ay } of getVentArrowLayout(curV, this.mapData.vents)) {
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
        const lbl = tRoom(dest.room);
        ctx.font = "800 10px 'Plus Jakarta Sans', 'Microsoft YaHei', sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(5, 7, 14, 0.92)";
        ctx.strokeText(lbl, ax, ay + 22);
        ctx.fillStyle = "#fef08a";
        ctx.fillText(lbl, ax, ay + 22);
      }
    }
    this._drawNavigationArrows(ctx, state, localPlayer, timeSec);
    ctx.restore();

    // 12. Red Flashing Emergency Vignette during Reactor / O2 Meltdown!
    if (state.sabotage && (state.sabotage.kind === "reactor" || state.sabotage.kind === "o2")) {
      const a = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(timeSec * 6.5));
      ctx.fillStyle = `rgba(220, 38, 38, ${a.toFixed(3)})`;
      ctx.fillRect(0, 0, this.vw, this.vh);
    }

    // 13. Subtle Cinematic Vignette (Low+)
    if (preset.vignette) {
      const vg = ctx.createRadialGradient(
        this.vw * 0.5, this.vh * 0.5, Math.min(this.vw, this.vh) * 0.34,
        this.vw * 0.5, this.vh * 0.5, Math.max(this.vw, this.vh) * 0.70
      );
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, "rgba(2,4,10,0.45)");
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

    if (!isGhost) {
      ctx.fillStyle = "rgba(0,0,0,0.44)";
      ctx.beginPath();
      ctx.ellipse(0, 17, 17, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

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

    ctx.fillStyle = col.shadow;
    ctx.strokeStyle = "#0b0e14";
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.roundRect(-20, -12, 11, 22, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col.body;
    ctx.beginPath(); ctx.roundRect(-18.5, -10, 6.5, 12, 2.5); ctx.fill();

    if (!isGhost) {
      ctx.fillStyle = col.shadow;
      ctx.beginPath(); ctx.roundRect(-10 + legSwing * 0.48, 6, 9, 12, 3.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col.body;
      ctx.beginPath(); ctx.roundRect(1 - legSwing * 0.48, 6, 9, 12, 3.5); ctx.fill(); ctx.stroke();
    }

    ctx.fillStyle = col.shadow;
    ctx.beginPath(); ctx.roundRect(-13, -22, 26, 33, [13, 13, 7, 7]); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col.body;
    ctx.beginPath(); ctx.roundRect(-11, -20, 22, 24, [11, 11, 9, 5]); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath(); ctx.ellipse(-2, -16.5, 6.5, 2.6, -0.2, 0, Math.PI * 2); ctx.fill();

    const vg = ctx.createLinearGradient(0, -15, 15, -2);
    vg.addColorStop(0, "#d8f3ff");
    vg.addColorStop(0.45, "#7bbbd1");
    vg.addColorStop(1, "#3b6578");
    ctx.fillStyle = vg;
    ctx.beginPath(); ctx.roundRect(-1, -15, 17.5, 12, 5.5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath(); ctx.ellipse(6.5, -11.5, 5, 2, -0.15, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (p.shifting) {
      const shR = 24 + Math.sin(timeSec * 24) * 4.5;
      ctx.fillStyle = "rgba(168, 85, 247, 0.42)";
      ctx.strokeStyle = "#e879f9";
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(0, -4, shR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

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
      const ax = localPlayer.x + Math.cos(ang) * (50 + pulse * 4);
      const ay = localPlayer.y + Math.sin(ang) * (50 + pulse * 4);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = tg.color;
      ctx.strokeStyle = "#090d16";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(11, 0); ctx.lineTo(-6.5, -7); ctx.lineTo(-2.5, 0); ctx.lineTo(-6.5, 7);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // =========================================================================
  // 100% OPAQUE NON-SEE-THROUGH WALL & PARTITION RAYCASTED VISION MASK!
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

    // Tall solid machinery & privacy walls (Engines, Reactor Core, Electrical L-wall, Security Baffle, Crates!)
    const losObs = this.losObstacles;
    for (let i = 0; i < losObs.length; i++) {
      const ob = losObs[i];
      if (x >= ob.x && x <= ob.x + ob.w && y >= ob.y && y <= ob.y + ob.h) {
        return true;
      }
    }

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
    // Slightly less fog (~10% more visible) & respects adjustable lobby Crew/Impostor Vision slider!
    const baseR = isImp
      ? 305 * (state.config?.impostor_vision || 1.35)
      : (lightsOut ? 98 : 228) * (state.config?.crew_vision || 1.10);

    const sc = this.shadowCanvas;
    const sg = this.shadowCtx;
    const sw = sc.width;
    const sh = sc.height;
    const sxScale = sw / this.vw;
    const syScale = sh / this.vh;

    // 100% SOLID OPAQUE SHADOW — ZERO SEE-THROUGH WALLS!
    sg.globalCompositeOperation = "source-over";
    sg.clearRect(0, 0, sw, sh);
    sg.fillStyle = "#04060c";
    sg.fillRect(0, 0, sw, sh);

    const pxScreen = (this.vw * 0.5 + (localPlayer.x - this.camX) * this.zoom) * sxScale;
    const pyScreen = (this.vh * 0.5 + (localPlayer.y - this.camY) * this.zoom) * syScale;
    const rScreen = baseR * this.zoom * sxScale;

    sg.globalCompositeOperation = "destination-out";
    const grad = sg.createRadialGradient(pxScreen, pyScreen, rScreen * 0.30, pxScreen, pyScreen, rScreen);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(0.76, "rgba(0,0,0,0.96)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    sg.fillStyle = grad;

    const closed = state.closed_doors || {};
    const rays = Math.max(56, preset.rays || 88);
    const stepSize = this.quality === "potato" ? 12 : this.quality === "low" ? 9 : 6;
    const wallPeek = 14; // Shows the immediate wall face you're looking at while keeping everything BEHIND 100% black!

    sg.beginPath();
    for (let i = 0; i <= rays; i++) {
      const ang = (i / rays) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      let dist = 0;
      let hit = false;
      while (dist < baseR) {
        dist += stepSize;
        if (this._isOpaque(localPlayer.x + ca * dist, localPlayer.y + sa * dist, closed)) {
          hit = true;
          break;
        }
      }
      if (hit) {
        // Binary refine edge to ~1px precision so corners NEVER leak light!
        let lo = Math.max(0, dist - stepSize);
        let hi = dist;
        for (let b = 0; b < 3; b++) {
          const mid = (lo + hi) * 0.5;
          if (this._isOpaque(localPlayer.x + ca * mid, localPlayer.y + sa * mid, closed)) hi = mid;
          else lo = mid;
        }
        dist = Math.min(baseR, hi + wallPeek);
      }
      const hitX = (this.vw * 0.5 + (localPlayer.x + ca * dist - this.camX) * this.zoom) * sxScale;
      const hitY = (this.vh * 0.5 + (localPlayer.y + sa * dist - this.camY) * this.zoom) * syScale;
      if (i === 0) sg.moveTo(hitX, hitY);
      else sg.lineTo(hitX, hitY);
    }
    sg.closePath();
    sg.fill();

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
    const camZoom = 0.85;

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
        if (Math.hypot(body.x - cam.x, body.y - cam.y) < 320) this._drawDeadBody(ctx, body);
      }
      for (const p of state.players || []) {
        if (!p.alive || p.in_vent) continue;
        if (Math.hypot(p.x - cam.x, p.y - cam.y) < 320) {
          const ip = this.interp.get(p.id) || p;
          this._drawCrewmate(ctx, p, ip.x, ip.y, ip.facing || 1, ip.walkPhase || 0, timeSec, state);
        }
      }
      ctx.restore();

      ctx.fillStyle = "rgba(14, 165, 233, 0.06)";
      ctx.fillRect(ox + 3, oy + 3, halfW - 6, halfH - 6);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 3;
      ctx.strokeRect(ox + 3, oy + 3, halfW - 6, halfH - 6);

      ctx.fillStyle = "rgba(0,0,0,0.68)";
      ctx.fillRect(ox + 10, oy + 10, 184, 22);
      if (Math.sin(timeSec * 6) > 0) {
        ctx.fillStyle = "#ef4444";
        ctx.beginPath(); ctx.arc(ox + 22, oy + 21, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 11px 'JetBrains Mono', 'Microsoft YaHei', sans-serif";
      ctx.fillText(`CAM 0${idx + 1} · ${tCam(cam.name)}`, ox + 32, oy + 25);
    });
  }

  // =========================================================================
  // LIVE BOTTOM-CENTER SKELD MINIMAP (WITH TRANSLATED ROOM LABELS & PINS!)
  // =========================================================================
  renderMinimap(miniCanvas, state, localPlayer, myColorHex, timeSec) {
    if (!this.mapData || !this.bakedMap || !miniCanvas) return;
    const ctx = miniCanvas.getContext("2d");
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;
    const sx = mw / this.mapData.w;
    const sy = mh / this.mapData.h;

    ctx.fillStyle = "#060a14";
    ctx.fillRect(0, 0, mw, mh);
    ctx.drawImage(this.bakedMap, 0, 0, mw, mh);

    // Subtle radar grid tint
    ctx.fillStyle = "rgba(10, 18, 34, 0.24)";
    ctx.fillRect(0, 0, mw, mh);

    // Crisp translated room names on minimap!
    ctx.font = "800 8px 'Plus Jakarta Sans', 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const z of this.mapData.zones.slice(0, 14)) {
      const rx = (z.x + z.w * 0.5) * sx;
      const ry = (z.y + z.h * 0.5) * sy;
      const lbl = tRoom(z.name);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = "rgba(4, 7, 15, 0.92)";
      ctx.strokeText(lbl, rx, ry);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(lbl, rx, ry);
    }

    // Active yellow task pins (for Crewmates)
    if (state?.you_role === "crewmate") {
      for (const t of state.you_tasks || []) {
        if (t.done) continue;
        const step = t.steps[t.step_idx];
        if (!step) continue;
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = "#090d16";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(step.x * sx, step.y * sy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Flashing red sabotage pins
    if (state?.sabotage) {
      const p = 0.5 + 0.5 * Math.sin(timeSec * 8);
      for (const s of this.mapData.sabotage_stations[state.sabotage.kind] || []) {
        if ((state.sabotage.fixed_ids || []).includes(s.id)) continue;
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.arc(s.x * sx, s.y * sy, 4 + p * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Live player marker with pulsing white locator ring!
    const px = localPlayer.x * sx;
    const py = localPlayer.y * sy;
    const ringR = 5.5 + 2.2 * Math.sin(timeSec * 5);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = myColorHex || "#38bdf8";
    ctx.beginPath();
    ctx.arc(px, py, 4.0, 0, Math.PI * 2);
    ctx.fill();
  }
}
