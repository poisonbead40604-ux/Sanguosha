// =========================================================================
// AMONG US · THE SKELD — HIGH-DETAIL NON-PLASTIC 2.5D RENDERER
// 5 Graphics Presets: Potato | Low | Medium | High | Extreme
// Features:
//   - Pre-baked brushed titanium & industrial deck offscreen canvas (60-120 FPS!)
//   - Authentic 14-room Skeld details, rivets, hazard stripes, glowing Reactor core,
//     MedBay scan pad, Cafeteria tables, Weapons/Nav starry space viewports
//   - Real-time raycasted line-of-sight shadow polygon (walls, closed doors & Lights Out!)
//   - Hand-shaded non-plastic crewmates, Shapeshift morph bubble VFX, dead bodies,
//     visual task beams, blinking red Security Cameras & live 4-cam CRT feeds!
// =========================================================================

export const GFX_PRESETS = {
  potato:  { label: "🥔 Potato",  dprCap: 0.68, rays: 0,   glow: false, dust: false, grain: false, vignette: false },
  low:     { label: "📉 Low",     dprCap: 0.85, rays: 52,  glow: false, dust: false, grain: false, vignette: true  },
  medium:  { label: "⚖️ Medium",  dprCap: 1.0,  rays: 88,  glow: true,  dust: false, grain: true,  vignette: true  },
  high:    { label: "✨ High",    dprCap: 1.22, rays: 128, glow: true,  dust: true,  grain: true,  vignette: true  },
  extreme: { label: "🔥 Extreme", dprCap: 1.45, rays: 168, glow: true,  dust: true,  grain: true,  vignette: true  },
};

const FLOOR_THEMES = {
  cafe:     { base: "#47505e", alt: "#3f4754", seam: "#282e38", accent: "#64748b", tile: 54 },
  weapons:  { base: "#323c48", alt: "#2b3440", seam: "#1d242d", accent: "#22c55e", tile: 48 },
  o2:       { base: "#36464a", alt: "#2f3d41", seam: "#1f2a2d", accent: "#34d399", tile: 48 },
  nav:      { base: "#2a3548", alt: "#242e40", seam: "#171e2b", accent: "#38bdf8", tile: 48 },
  shields:  { base: "#3d3f4d", alt: "#343642", seam: "#22242e", accent: "#f59e0b", tile: 52 },
  comms:    { base: "#353947", alt: "#2d313d", seam: "#1c2028", accent: "#f97316", tile: 48 },
  storage:  { base: "#46423d", alt: "#3d3934", seam: "#262320", accent: "#d97706", tile: 56 },
  admin:    { base: "#3f4a45", alt: "#37403c", seam: "#232a27", accent: "#22c55e", tile: 48 },
  elec:     { base: "#2f333c", alt: "#282c34", seam: "#191c22", accent: "#facc15", tile: 44 },
  engine:   { base: "#3a3842", alt: "#323039", seam: "#1f1d24", accent: "#fb923c", tile: 50 },
  reactor:  { base: "#2c3645", alt: "#252e3b", seam: "#161d26", accent: "#38bdf8", tile: 46 },
  security: { base: "#2f3540", alt: "#282d37", seam: "#191d24", accent: "#ef4444", tile: 46 },
  medbay:   { base: "#3f5359", alt: "#384b51", seam: "#243338", accent: "#2dd4bf", tile: 44 },
  hall:     { base: "#3c434f", alt: "#363c47", seam: "#232830", accent: "#64748b", tile: 46 },
};

export class SkeldRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.quality = localStorage.getItem("au_gfx_quality") || "medium";
    if (!GFX_PRESETS[this.quality]) this.quality = "medium";

    this.mapData = null;
    this.colorMap = {};
    this.bakedMap = null;      // Pre-rendered full Skeld brushed-metal map!
    this.shadowCanvas = null;  // Reusable darkness/shadow mask layer
    this.shadowCtx = null;

    this.camX = 1410;
    this.camY = 345;
    this.zoom = 1.0;

    // Smooth interpolated player transforms & walk phases
    this.interp = new Map(); // pid -> { x, y, facing, walkPhase }
    this.stars = [];
    for (let i = 0; i < 160; i++) {
      this.stars.push({
        x: Math.random() * 2800,
        y: Math.random() * 1650,
        r: 0.8 + Math.random() * 1.9,
        tw: Math.random() * Math.PI * 2,
      });
    }
    this.dust = [];
    for (let i = 0; i < 65; i++) {
      this.dust.push({
        x: Math.random() * 2800,
        y: Math.random() * 1650,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 14,
        a: 0.14 + Math.random() * 0.22,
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
    // Half-res shadow mask is silky-smooth & 4x faster on integrated GPUs!
    const shScale = this.quality === "extreme" ? 0.75 : 0.5;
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
  // PRE-BAKE NON-PLASTIC BRUSHED-METAL SKELD DECK & 2.5D WALLS ONCE!
  // =========================================================================
  _bakeStaticMap() {
    if (!this.mapData) return;
    const { w, h, zones, obstacles, vents, emergency, security_console, admin_console, cameras } = this.mapData;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    const preset = GFX_PRESETS[this.quality] || GFX_PRESETS.medium;

    // 1. Deep space void outside ship hull
    g.fillStyle = "#06080f";
    g.fillRect(0, 0, w, h);

    // 2. Thick 2.5D Brushed-Steel Hull Exterior Wall Perimeter (beveled metal look!)
    const wallPad = 30;
    // Outer drop hull silhouette
    g.fillStyle = "#161b24";
    for (const z of zones) {
      g.fillRect(z.x - wallPad - 6, z.y - wallPad - 6, z.w + (wallPad + 6) * 2, z.h + (wallPad + 6) * 2);
    }
    // Main wall top-cap metallic bevel
    g.fillStyle = "#2b3342";
    for (const z of zones) {
      g.fillRect(z.x - wallPad, z.y - wallPad, z.w + wallPad * 2, z.h + wallPad * 2);
    }
    // Inner 2.5D vertical north wall face (gives real architectural depth!)
    g.fillStyle = "#1e2532";
    for (const z of zones) {
      g.fillRect(z.x - 10, z.y - 16, z.w + 20, z.h + 26);
    }

    // 3. Carve Out Walkable Room Floors with Distinct Brushed-Metal Materials!
    for (const z of zones) {
      const th = FLOOR_THEMES[z.style] || FLOOR_THEMES.hall;
      g.save();
      g.beginPath();
      g.rect(z.x, z.y, z.w, z.h);
      g.clip();

      // Base metallic deck fill
      g.fillStyle = th.base;
      g.fillRect(z.x, z.y, z.w, z.h);

      // Brushed steel staggered deck plates & seams
      const ts = th.tile;
      for (let py = z.y; py < z.y + z.h; py += ts) {
        for (let px = z.x; px < z.x + z.w; px += ts) {
          if (((Math.floor(px / ts) + Math.floor(py / ts)) & 1) === 0) {
            g.fillStyle = th.alt;
            g.fillRect(px + 1, py + 1, ts - 2, ts - 2);
          }
          g.strokeStyle = th.seam;
          g.lineWidth = 1.2;
          g.strokeRect(px + 0.5, py + 0.5, ts, ts);
          // Corner rivets on medium+
          if (preset.grain) {
            g.fillStyle = "rgba(180,200,225,0.12)";
            g.fillRect(px + 4, py + 4, 2, 2);
            g.fillRect(px + ts - 6, py + ts - 6, 2, 2);
          }
        }
      }

      // Subtle weathered metal noise streaks (kills the flat plastic look!)
      if (preset.grain) {
        g.fillStyle = "rgba(255,255,255,0.025)";
        for (let i = 0; i < Math.floor((z.w * z.h) / 4800); i++) {
          const sx = z.x + ((i * 73) % z.w);
          const sy = z.y + ((i * 137) % z.h);
          g.fillRect(sx, sy, 28 + (i % 24), 2);
        }
        g.fillStyle = "rgba(0,0,0,0.06)";
        for (let i = 0; i < Math.floor((z.w * z.h) / 5600); i++) {
          const sx = z.x + ((i * 97) % z.w);
          const sy = z.y + ((i * 193) % z.h);
          g.fillRect(sx, sy, 18 + (i % 18), 3);
        }
      }

      // Room-specific architectural floor decals!
      if (z.id === "reactor") {
        // Glowing blue plasma floor grate + hazard border
        const rg = g.createRadialGradient(z.x + 80, z.y + z.h * 0.5, 16, z.x + 80, z.y + z.h * 0.5, 170);
        rg.addColorStop(0, "rgba(56,189,248,0.45)");
        rg.addColorStop(1, "rgba(56,189,248,0)");
        g.fillStyle = rg;
        g.fillRect(z.x, z.y, z.w, z.h);
        this._drawHazardStripe(g, z.x + 12, z.y + 12, z.w - 24, 14);
        this._drawHazardStripe(g, z.x + 12, z.y + z.h - 26, z.w - 24, 14);
      } else if (z.id === "medbay") {
        // Holographic MedBay Scanner Pad!
        const sx = 950, sy = 565;
        g.fillStyle = "#16262b";
        g.beginPath(); g.arc(sx, sy, 44, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#2dd4bf"; g.lineWidth = 4; g.stroke();
        g.fillStyle = "rgba(45,212,191,0.22)";
        g.beginPath(); g.arc(sx, sy, 32, 0, Math.PI * 2); g.fill();
      } else if (z.id === "electrical") {
        this._drawHazardStripe(g, z.x + 10, z.y + 8, z.w - 20, 12);
      } else if (z.id === "upper_engine" || z.id === "lower_engine") {
        // Heavy turbine engine block on the left wall
        g.fillStyle = "#24222c";
        g.fillRect(z.x + 10, z.y + 42, 76, z.h - 84);
        g.strokeStyle = "#fb923c"; g.lineWidth = 3;
        g.strokeRect(z.x + 14, z.y + 48, 68, z.h - 96);
      } else if (z.id === "navigation") {
        // Panoramic starship front bridge window!
        g.fillStyle = "#081226";
        g.fillRect(z.x + z.w - 34, z.y + 38, 28, z.h - 76);
        g.strokeStyle = "#38bdf8"; g.lineWidth = 3;
        g.strokeRect(z.x + z.w - 34, z.y + 38, 28, z.h - 76);
      } else if (z.id === "cafeteria") {
        // Subtle hexagonal floor border around central Emergency Table
        g.strokeStyle = "rgba(148,163,184,0.22)";
        g.lineWidth = 3;
        g.beginPath(); g.arc(1410, 345, 138, 0, Math.PI * 2); g.stroke();
        // Side decorative dining tables (non-blocking visual polish in corners)
        for (const [tx, ty] of [[1215, 225], [1605, 225], [1215, 475]]) {
          g.fillStyle = "rgba(0,0,0,0.3)";
          g.beginPath(); g.arc(tx + 4, ty + 6, 32, 0, Math.PI * 2); g.fill();
          g.fillStyle = "#5c6778";
          g.beginPath(); g.arc(tx, ty, 30, 0, Math.PI * 2); g.fill();
          g.strokeStyle = "#2c3440"; g.lineWidth = 3; g.stroke();
        }
      }

      // Inner top-wall ambient occlusion drop shadow (crisp 2.5D depth!)
      const ao = g.createLinearGradient(0, z.y, 0, z.y + 24);
      ao.addColorStop(0, "rgba(0,0,0,0.42)");
      ao.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = ao;
      g.fillRect(z.x, z.y, z.w, 24);

      g.restore();
    }

    // 4. Crisp Room Name Floor Stencils (helps inexperienced players ALWAYS know where they are!)
    g.save();
    g.font = "800 18px 'Plus Jakarta Sans', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const z of zones.slice(0, 14)) {
      g.fillStyle = "rgba(226, 232, 240, 0.24)";
      g.fillText(z.name.toUpperCase(), z.x + z.w * 0.5, z.y + z.h - 24);
    }
    g.restore();

    // 5. Solid Obstacles (Cafeteria Emergency Table, Admin Radar Table, Storage Crates, Electrical Panel)
    for (const ob of obstacles) {
      g.fillStyle = "rgba(0,0,0,0.42)";
      g.fillRect(ob.x + 6, ob.y + 10, ob.w, ob.h);

      if (ob.kind === "cafe_center") {
        g.fillStyle = "#556070";
        g.fillRect(ob.x, ob.y, ob.w, ob.h);
        g.strokeStyle = "#1e2530"; g.lineWidth = 4;
        g.strokeRect(ob.x, ob.y, ob.w, ob.h);
        // Red Emergency Button Box in center!
        g.fillStyle = "#cbd5e1";
        g.fillRect(emergency.x - 24, emergency.y - 24, 48, 48);
        g.strokeStyle = "#334155"; g.lineWidth = 3;
        g.strokeRect(emergency.x - 24, emergency.y - 24, 48, 48);
        g.fillStyle = "#dc2626";
        g.beginPath(); g.arc(emergency.x, emergency.y, 15, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#fca5a5";
        g.beginPath(); g.arc(emergency.x - 4, emergency.y - 4, 4, 0, Math.PI * 2); g.fill();
      } else if (ob.kind === "admin_table") {
        g.fillStyle = "#3b4852";
        g.fillRect(ob.x, ob.y, ob.w, ob.h);
        g.strokeStyle = "#1f2933"; g.lineWidth = 3; g.strokeRect(ob.x, ob.y, ob.w, ob.h);
        // Glowing green Skeld Radar Map screen on table!
        g.fillStyle = "#064e3b";
        g.fillRect(ob.x + 12, ob.y + 10, ob.w - 24, ob.h - 20);
        g.strokeStyle = "#34d399"; g.lineWidth = 2;
        g.strokeRect(ob.x + 12, ob.y + 10, ob.w - 24, ob.h - 20);
      } else if (ob.kind === "crates") {
        g.fillStyle = "#7c5832";
        g.fillRect(ob.x, ob.y, ob.w, ob.h);
        g.strokeStyle = "#3f2a14"; g.lineWidth = 4; g.strokeRect(ob.x, ob.y, ob.w, ob.h);
        g.beginPath(); g.moveTo(ob.x, ob.y); g.lineTo(ob.x + ob.w, ob.y + ob.h); g.stroke();
      } else {
        g.fillStyle = "#262d38";
        g.fillRect(ob.x, ob.y, ob.w, ob.h);
        g.strokeStyle = "#475569"; g.lineWidth = 2; g.strokeRect(ob.x, ob.y, ob.w, ob.h);
      }
    }

    // 6. Security Camera Console Bank (in Security)
    if (security_console) {
      g.fillStyle = "#1e293b";
      g.fillRect(security_console.x - 38, security_console.y - 22, 76, 32);
      g.strokeStyle = "#64748b"; g.lineWidth = 2.5;
      g.strokeRect(security_console.x - 38, security_console.y - 22, 76, 32);
      for (let i = 0; i < 4; i++) {
        g.fillStyle = "#0ea5e9";
        g.fillRect(security_console.x - 32 + i * 17, security_console.y - 16, 13, 18);
      }
    }

    // 7. All 14 Canonical Skeld Floor Vents (Heavy Slotted Steel Grates!)
    for (const v of vents) {
      g.fillStyle = "#1a202a";
      g.fillRect(v.x - 22, v.y - 15, 44, 30);
      g.strokeStyle = "#64748b"; g.lineWidth = 2.5;
      g.strokeRect(v.x - 22, v.y - 15, 44, 30);
      g.fillStyle = "#0b0e14";
      for (let s = -14; s <= 14; s += 7) {
        g.fillRect(v.x + s - 2, v.y - 10, 4, 20);
      }
    }

    // 8. Wall-Mounted Security Camera Domes (4 Hallway Positions!)
    for (const cam of cameras || []) {
      g.fillStyle = "#334155";
      g.beginPath(); g.arc(cam.x, cam.y - 34, 9, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#94a3b8"; g.lineWidth = 2; g.stroke();
    }

    this.bakedMap = c;
  }

  _drawHazardStripe(g, x, y, w, h) {
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = "#ca8a04";
    g.fillRect(x, y, w, h);
    g.fillStyle = "#18181b";
    for (let sx = x - h; sx < x + w + h; sx += 22) {
      g.beginPath();
      g.moveTo(sx, y + h);
      g.lineTo(sx + 10, y + h);
      g.lineTo(sx + 10 + h, y);
      g.lineTo(sx + h, y);
      g.closePath();
      g.fill();
    }
    g.restore();
  }

  // =========================================================================
  // MAIN 60 FPS FRAME RENDER
  // =========================================================================
  render(state, localPlayer, dt, timeSec, nearTarget) {
    const ctx = this.ctx;
    const preset = GFX_PRESETS[this.quality] || GFX_PRESETS.medium;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Deep Space Starfield Background
    ctx.fillStyle = "#05070e";
    ctx.fillRect(0, 0, this.vw, this.vh);
    if (!this.mapData || !this.bakedMap || !localPlayer) return;

    // Smooth camera follow
    const camAlpha = 1 - Math.exp(-12 * dt);
    this.camX += (localPlayer.x - this.camX) * camAlpha;
    this.camY += (localPlayer.y - this.camY) * camAlpha;

    // Responsive zoom so the Skeld fills both laptops & big monitors cleanly!
    this.zoom = Math.max(0.78, Math.min(1.18, Math.min(this.vw / 1180, this.vh / 700)));

    // Parallax Space Stars outside ship hull
    ctx.fillStyle = "#cbd5e1";
    for (let i = 0; i < this.stars.length; i++) {
      const st = this.stars[i];
      const sx = ((st.x - this.camX * 0.18) % this.vw + this.vw) % this.vw;
      const sy = ((st.y - this.camY * 0.18) % this.vh + this.vh) % this.vh;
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

    // 3. Draw Closed Heavy Blast Doors (Animated Metallic Shutters!)
    const closedRooms = state.closed_doors || {};
    for (const d of this.mapData.doors || []) {
      if (!closedRooms[d.room]) continue;
      ctx.fillStyle = "#475569";
      ctx.fillRect(d.x, d.y, d.w, d.h);
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 3;
      ctx.strokeRect(d.x + 1, d.y + 1, d.w - 2, d.h - 2);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(d.x + d.w * 0.5, d.y + d.h * 0.5, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Blinking Red Security Camera LEDs (when ANY player/bot is watching Cams!)
    if (state.cams_active && Math.sin(timeSec * 8.0) > -0.1) {
      for (const cam of this.mapData.cameras || []) {
        ctx.fillStyle = "#ef4444";
        ctx.beginPath(); ctx.arc(cam.x, cam.y - 34, 4.5, 0, Math.PI * 2); ctx.fill();
        if (preset.glow) {
          const cg = ctx.createRadialGradient(cam.x, cam.y - 34, 2, cam.x, cam.y - 34, 24);
          cg.addColorStop(0, "rgba(239,68,68,0.7)");
          cg.addColorStop(1, "rgba(239,68,68,0)");
          ctx.fillStyle = cg;
          ctx.beginPath(); ctx.arc(cam.x, cam.y - 34, 24, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // 5. Highlight Active Task Consoles & Sabotage Fix Consoles with Pulsing Rings!
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
    if (state.you_role === "crewmate" && state.you_tasks) {
      for (const t of state.you_tasks) {
        if (t.done) continue;
        const st = t.steps[t.step_idx];
        if (!st) continue;
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + pulse * 0.45})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(st.x, st.y, 20 + pulse * 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(250, 204, 21, 0.16)";
        ctx.fill();
      }
    }
    if (state.sabotage) {
      const sStations = this.mapData.sabotage_stations[state.sabotage.kind] || [];
      for (const st of sStations) {
        if ((state.sabotage.fixed_ids || []).includes(st.id)) continue;
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.65 + pulse * 0.35})`;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(st.x, st.y, 26 + pulse * 10, 0, Math.PI * 2);
        ctx.stroke();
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
      ctx.fillStyle = "rgba(203, 213, 225, 0.25)";
      for (const d of this.dust) {
        d.x = (d.x + d.vx * dt + this.mapData.w) % this.mapData.w;
        d.y = (d.y + d.vy * dt + this.mapData.h) % this.mapData.h;
        if (Math.abs(d.x - this.camX) < viewW * 0.5 && Math.abs(d.y - this.camY) < viewH * 0.5) {
          ctx.fillRect(d.x, d.y, 2.5, 2.5);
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
          const ax = curV.x + Math.cos(ang) * 78;
          const ay = curV.y + Math.sin(ang) * 78;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = "#facc15";
          ctx.strokeStyle = "#18181b";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(22, 0); ctx.lineTo(-10, -14); ctx.lineTo(-4, 0); ctx.lineTo(-10, 14);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.restore();
          ctx.fillStyle = "#fef08a";
          ctx.font = "800 12px 'Plus Jakarta Sans', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(dest.room, ax, ay + 24);
        }
      }
    }

    // 11. Beginner-Friendly Directional Compass Arrows (Tasks = Gold, Sabotages = Flashing Red!)
    this._drawNavigationArrows(ctx, state, localPlayer, timeSec);

    ctx.restore();

    // 12. Real-Time Raycasted Line-of-Sight Darkness & Shadow Polygon (1:1 Among Us!)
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
        this.vw * 0.5, this.vh * 0.5, Math.min(this.vw, this.vh) * 0.36,
        this.vw * 0.5, this.vh * 0.5, Math.max(this.vw, this.vh) * 0.72
      );
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, "rgba(2,6,14,0.44)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, this.vw, this.vh);
    }
  }

  _drawCrewmate(ctx, p, x, y, facing, walkPhase, timeSec, state) {
    const col = this.colorMap[p.color] || { body: "#c51111", shadow: "#7a0838", visor: "#95c8d8" };
    const isGhost = !p.alive;
    const bob = walkPhase ? Math.abs(Math.sin(walkPhase)) * 4.5 : 0;
    const legSwing = walkPhase ? Math.sin(walkPhase) * 6 : 0;

    ctx.save();
    ctx.translate(x, y);
    if (isGhost) ctx.globalAlpha = 0.45;
    if (p.in_vent && p.id === state.you_id) ctx.globalAlpha = 0.38;

    // Grounded soft ambient occlusion shadow
    if (!isGhost) {
      ctx.fillStyle = "rgba(0,0,0,0.42)";
      ctx.beginPath();
      ctx.ellipse(0, 18, 19, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // MedBay Scan Visual Hologram Rings!
    if (p.visual_task === "medscan") {
      const scanY = -22 + ((timeSec * 48) % 44);
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, scanY, 26, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(45,212,191,0.16)";
      ctx.fillRect(-24, -22, 48, 42);
    }

    ctx.save();
    ctx.translate(0, -bob);
    ctx.scale(facing < 0 ? -1 : 1, 1);

    // Oxygen Backpack (non-plastic shaded bevel)
    ctx.fillStyle = col.shadow;
    ctx.strokeStyle = "#0b0e14";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-22, -13, 12, 24, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = col.body;
    ctx.beginPath();
    ctx.roundRect(-20, -11, 7, 13, 3);
    ctx.fill();

    // Legs (animated stride)
    if (!isGhost) {
      ctx.fillStyle = col.shadow;
      ctx.beginPath(); ctx.roundRect(-11 + legSwing * 0.5, 7, 10, 13, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col.body;
      ctx.beginPath(); ctx.roundRect(1 - legSwing * 0.5, 7, 10, 13, 4); ctx.fill(); ctx.stroke();
    }

    // Main Shaded Suit Body (dual-tone shading + subtle shoulder highlight -> ZERO plastic look!)
    ctx.fillStyle = col.shadow;
    ctx.beginPath();
    ctx.roundRect(-14, -24, 28, 36, [14, 14, 8, 8]);
    ctx.fill();
    ctx.stroke();

    // Upper lit torso curvature
    ctx.fillStyle = col.body;
    ctx.beginPath();
    ctx.roundRect(-12, -22, 24, 26, [12, 12, 10, 6]);
    ctx.fill();

    // Subtle rim specular glint on crown
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.ellipse(-2, -18, 7, 3, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Curved Glass Visor with Sky-Metal Reflection Gradient!
    const vg = ctx.createLinearGradient(0, -16, 16, -2);
    vg.addColorStop(0, "#d8f3ff");
    vg.addColorStop(0.45, "#7bbbd1");
    vg.addColorStop(1, "#3b6578");
    ctx.fillStyle = vg;
    ctx.beginPath();
    ctx.roundRect(-1, -16, 19, 13, 6);
    ctx.fill();
    ctx.stroke();
    // Crisp specular glass shine
    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.beginPath();
    ctx.ellipse(7, -12.5, 5.5, 2.2, -0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Shapeshift Animated Cocoon Bubble!
    if (p.shifting) {
      const shR = 26 + Math.sin(timeSec * 24) * 5;
      ctx.fillStyle = "rgba(168, 85, 247, 0.42)";
      ctx.strokeStyle = "#e879f9";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -4, shR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Crisp Nameplate (Red if Impostor teammate visible to Impostor!)
    ctx.globalAlpha = 1.0;
    const isRedName = state.you_role === "impostor" && p.role === "impostor";
    const label = p.shifted && (p.id === state.you_id || isRedName)
      ? `${p.name} (SHIFTED)`
      : p.name;
    ctx.font = "800 13px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(5, 7, 14, 0.92)";
    ctx.strokeText(label, 0, -34);
    ctx.fillStyle = isRedName ? "#f87171" : "#f8fafc";
    ctx.fillText(label, 0, -34);
    ctx.restore();
  }

  _drawDeadBody(ctx, body) {
    const col = this.colorMap[body.color] || { body: "#c51111", shadow: "#7a0838" };
    ctx.save();
    ctx.translate(body.x, body.y + 4);
    // Dark puddle
    ctx.fillStyle = "rgba(127, 29, 29, 0.72)";
    ctx.beginPath(); ctx.ellipse(0, 8, 24, 11, 0, 0, Math.PI * 2); ctx.fill();
    // Lower half suit
    ctx.fillStyle = col.body;
    ctx.strokeStyle = "#0b0e14";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-14, -4, 26, 16, 6); ctx.fill(); ctx.stroke();
    // Cut cross-section + sticking-out white bone!
    ctx.fillStyle = "#991b1b";
    ctx.beginPath(); ctx.ellipse(0, -4, 13, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(-3, -15, 6, 12);
    ctx.beginPath(); ctx.arc(-4, -15, 4, 0, Math.PI * 2); ctx.arc(4, -15, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  _drawNavigationArrows(ctx, state, localPlayer, timeSec) {
    const targets = [];
    // Red emergency arrows FIRST during active sabotages!
    if (state.sabotage) {
      const sStations = this.mapData.sabotage_stations[state.sabotage.kind] || [];
      for (const st of sStations) {
        if (!(state.sabotage.fixed_ids || []).includes(st.id)) {
          targets.push({ x: st.x, y: st.y, color: "#ef4444" });
        }
      }
    } else if (state.you_role === "crewmate" && state.you_tasks) {
      // Nearest active task arrow in bright gold for effortless new-player navigation!
      let best = null;
      let bestD = 1e9;
      for (const t of state.you_tasks) {
        if (t.done) continue;
        const st = t.steps[t.step_idx];
        if (!st) continue;
        const d = Math.hypot(st.x - localPlayer.x, st.y - localPlayer.y);
        if (d > 110 && d < bestD) { bestD = d; best = st; }
      }
      if (best) targets.push({ x: best.x, y: best.y, color: "#facc15" });
    }

    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6.5);
    for (const tg of targets) {
      const ang = Math.atan2(tg.y - localPlayer.y, tg.x - localPlayer.x);
      const ax = localPlayer.x + Math.cos(ang) * (62 + pulse * 6);
      const ay = localPlayer.y + Math.sin(ang) * (62 + pulse * 6);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = tg.color;
      ctx.strokeStyle = "#090d16";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-3, 0); ctx.lineTo(-8, 9);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // =========================================================================
  // REAL-TIME 2D RAYCASTED SHADOW & LIGHTS-OUT VISION POLYGON!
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
    const baseR = isImp
      ? 420 * (state.config?.impostor_vision || 1.25)
      : (lightsOut ? 132 : 335) * (state.config?.crew_vision || 1.0);

    const sc = this.shadowCanvas;
    const sg = this.shadowCtx;
    const sw = sc.width;
    const sh = sc.height;
    const sxScale = sw / this.vw;
    const syScale = sh / this.vh;

    sg.globalCompositeOperation = "source-over";
    sg.clearRect(0, 0, sw, sh);
    sg.fillStyle = lightsOut && !isImp ? "rgba(2, 4, 10, 0.96)" : "rgba(4, 7, 14, 0.72)";
    sg.fillRect(0, 0, sw, sh);

    const pxScreen = (this.vw * 0.5 + (localPlayer.x - this.camX) * this.zoom) * sxScale;
    const pyScreen = (this.vh * 0.5 + (localPlayer.y - this.camY) * this.zoom) * syScale;
    const rScreen = baseR * this.zoom * sxScale;

    sg.globalCompositeOperation = "destination-out";
    const grad = sg.createRadialGradient(pxScreen, pyScreen, rScreen * 0.25, pxScreen, pyScreen, rScreen);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(0.76, "rgba(0,0,0,0.94)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    sg.fillStyle = grad;

    if (preset.rays <= 0) {
      // Potato mode: ultra-fast simple vision circle!
      sg.beginPath();
      sg.arc(pxScreen, pyScreen, rScreen, 0, Math.PI * 2);
      sg.fill();
    } else {
      const closed = state.closed_doors || {};
      const rays = preset.rays;
      const stepSize = this.quality === "low" ? 20 : 12;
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
    const camZoom = 0.72;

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
        if (Math.hypot(body.x - cam.x, body.y - cam.y) < 340) this._drawDeadBody(ctx, body);
      }
      for (const p of state.players || []) {
        if (!p.alive || p.in_vent) continue;
        if (Math.hypot(p.x - cam.x, p.y - cam.y) < 340) {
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
