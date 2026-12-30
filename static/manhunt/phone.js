// Diegetic Handheld Smartphone (visible in hand while running!)
// Renders a crisp Google-Maps-style dark vector street map with delayed GPS pins,
// live bus lines, district labels, and Alerts / Team Comms tabs.
import {
  GRID_BLOCKS, BLOCK_PITCH, HALF_CITY, STREET_NS, STREET_EW,
  getRiverZ, getDistrictName, getNearestIntersection,
} from "./city.js";
import { BUS_ROUTES } from "./buses.js";

export class HandheldPhone {
  constructor(rootEl, mapCanvas, opts = {}) {
    this.rootEl = rootEl;
    this.canvas = mapCanvas;
    this.ctx = mapCanvas.getContext("2d");
    this.onWaypointClick = opts.onWaypointClick || null;

    this.raised = false;  // Held up in left hand while running!
    this.focused = false; // Centered/expanded for zoom, pan, waypoints & chat
    this.tab = "maps";    // "maps" | "alerts"
    this.zoom = 1.25;     // Compact city overview default!
    this.panX = 0;        // world-space pan offset when focused
    this.panZ = 0;
    this.followMe = true;
    this.unreadPings = 0;
    this.lastAlertCount = 0;

    this._dragging = false;
    this._dragMoved = false;
    this._lastMouseX = 0;
    this._lastMouseY = 0;
    this._lastMeX = 0;
    this._lastMeZ = 0;
    this._wireCanvasInteractions();
  }

  _wireCanvasInteractions() {
    this.canvas.addEventListener("wheel", (e) => {
      if (!this.focused) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.16 : 0.86;
      this.zoom = Math.max(0.95, Math.min(5.2, this.zoom * factor));
    }, { passive: false });

    this.canvas.addEventListener("mousedown", (e) => {
      if (!this.focused) return;
      this._dragging = true;
      this._dragMoved = false;
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;
    });

    window.addEventListener("mousemove", (e) => {
      if (!this._dragging || !this.focused) return;
      const dx = e.clientX - this._lastMouseX;
      const dy = e.clientY - this._lastMouseY;
      if (Math.hypot(dx, dy) > 4) this._dragMoved = true;
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;
      const worldSpan = (HALF_CITY * 2) / this.zoom;
      const rect = this.canvas.getBoundingClientRect();
      this.panX -= (dx / rect.width) * worldSpan;
      this.panZ -= (dy / rect.height) * worldSpan;
      this.followMe = false;
    });

    window.addEventListener("mouseup", (e) => {
      if (!this._dragging) return;
      this._dragging = false;
      if (!this._dragMoved && this.focused && this.onWaypointClick) {
        // Click on map while focused -> drop Hunter team waypoint!
        const rect = this.canvas.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        const worldSpan = (HALF_CITY * 2) / this.zoom;
        const cx = this.followMe ? this._lastMeX : this.panX;
        const cz = this.followMe ? this._lastMeZ : this.panZ;
        const wx = cx + nx * worldSpan;
        const wz = cz + ny * worldSpan;
        this.onWaypointClick(wx, wz);
      }
    });
  }

  toggleRaised() {
    if (this.focused) {
      this.focused = false;
      this.raised = true;
    } else {
      this.raised = !this.raised;
    }
    if (this.raised) this.unreadPings = 0;
    this._applyClasses();
    return this.raised;
  }

  setFocused(val) {
    this.focused = !!val;
    if (this.focused) {
      this.raised = true;
      this.unreadPings = 0;
    }
    this._applyClasses();
  }

  setTab(tab) {
    this.tab = tab;
    this.rootEl.querySelectorAll("[data-phone-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.phoneTab === tab);
    });
    const mapsView = this.rootEl.querySelector("#phone-maps-view");
    const alertsView = this.rootEl.querySelector("#phone-alerts-view");
    if (mapsView) mapsView.classList.toggle("hidden", tab !== "maps");
    if (alertsView) alertsView.classList.toggle("hidden", tab !== "alerts");
  }

  recenter() {
    this.followMe = true;
    this.zoom = 1.9;
  }

  _applyClasses() {
    this.rootEl.classList.toggle("raised", this.raised);
    this.rootEl.classList.toggle("focused", this.focused);
  }

  updateHandSway(bobPhase, bobAmount, sprinting) {
    if (!this.raised || this.focused) {
      this.rootEl.style.setProperty("--hand-x", "0px");
      this.rootEl.style.setProperty("--hand-y", "0px");
      this.rootEl.style.setProperty("--hand-rot", "0deg");
      return;
    }
    const mult = sprinting ? 190 : 120;
    const hx = Math.cos(bobPhase * 0.5) * bobAmount * mult;
    const hy = Math.abs(Math.sin(bobPhase)) * bobAmount * mult * 1.15;
    const rot = Math.cos(bobPhase * 0.5) * bobAmount * (sprinting ? 48 : 26);
    this.rootEl.style.setProperty("--hand-x", `${hx.toFixed(1)}px`);
    this.rootEl.style.setProperty("--hand-y", `${hy.toFixed(1)}px`);
    this.rootEl.style.setProperty("--hand-rot", `${rot.toFixed(2)}deg`);
  }

  renderMap(state, physics, cityWorld, busSystem) {
    if (!this.raised && !this.focused) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width * dpr));
    const h = Math.max(200, Math.floor(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    const cw = rect.width;
    const ch = rect.height;

    this._lastMeX = physics.x;
    this._lastMeZ = physics.z;
    const centerX = this.followMe ? physics.x : this.panX;
    const centerZ = this.followMe ? physics.z : this.panZ;
    const worldSpan = (HALF_CITY * 2) / this.zoom;
    const scale = cw / worldSpan;

    const toSX = (wx) => cw * 0.5 + (wx - centerX) * scale;
    const toSY = (wz) => ch * 0.5 + (wz - centerZ) * scale;

    // 1. Google Maps Dark-Mode Land Background
    ctx.fillStyle = "#171c26";
    ctx.fillRect(0, 0, cw, ch);

    // 2. River Valley Green Belt & River Water
    ctx.beginPath();
    for (let x = -HALF_CITY; x <= HALF_CITY; x += 16) {
      const sy = toSY(getRiverZ(x) - 34);
      if (x === -HALF_CITY) ctx.moveTo(toSX(x), sy);
      else ctx.lineTo(toSX(x), sy);
    }
    for (let x = HALF_CITY; x >= -HALF_CITY; x -= 16) {
      ctx.lineTo(toSX(x), toSY(getRiverZ(x) + 34));
    }
    ctx.closePath();
    ctx.fillStyle = "#1a2f27";
    ctx.fill();

    // River water ribbon
    ctx.beginPath();
    for (let x = -HALF_CITY; x <= HALF_CITY; x += 16) {
      const sy = toSY(getRiverZ(x));
      if (x === -HALF_CITY) ctx.moveTo(toSX(x), sy);
      else ctx.lineTo(toSX(x), sy);
    }
    ctx.strokeStyle = "#1d4e78";
    ctx.lineWidth = Math.max(4, 24 * scale);
    ctx.stroke();

    // Parks (Civic Plaza)
    ctx.fillStyle = "#1e3a2f";
    for (const pk of cityWorld.mapData.parks) {
      ctx.fillRect(toSX(pk.x - pk.w / 2), toSY(pk.z - pk.d / 2), pk.w * scale, pk.d * scale);
    }

    // 3. Building Footprints (subtle Google Maps 3D block shading)
    ctx.fillStyle = "#242b38";
    ctx.strokeStyle = "#2f3847";
    ctx.lineWidth = 0.7;
    for (let i = 0; i < cityWorld.mapData.buildings.length; i++) {
      const b = cityWorld.mapData.buildings[i];
      const sx = toSX(b.x - b.w / 2);
      const sy = toSY(b.z - b.d / 2);
      const sw = b.w * scale;
      const sd = b.d * scale;
      if (sx + sw < -5 || sx > cw + 5 || sy + sd < -5 || sy > ch + 5) continue;
      ctx.fillRect(sx, sy, sw, sd);
      if (this.zoom > 1.7) ctx.strokeRect(sx, sy, sw, sd);
    }

    // 4. Street Grid Lines
    ctx.strokeStyle = "#333d4f";
    ctx.lineWidth = Math.max(1.5, 10 * scale);
    for (let i = 0; i <= GRID_BLOCKS; i++) {
      const c = -HALF_CITY + i * BLOCK_PITCH;
      // N-S streets
      ctx.beginPath();
      ctx.moveTo(toSX(c), toSY(-HALF_CITY));
      ctx.lineTo(toSX(c), toSY(HALF_CITY));
      ctx.stroke();
      // E-W streets
      ctx.beginPath();
      ctx.moveTo(toSX(-HALF_CITY), toSY(c));
      ctx.lineTo(toSX(HALF_CITY), toSY(c));
      ctx.stroke();
    }

    // Highlight Major Avenues (Jasper Ave iz=2 & 87 Ave iz=5) like Google Maps arterial yellow
    ctx.strokeStyle = "#6e5c2c";
    ctx.lineWidth = Math.max(2.2, 11 * scale);
    for (const iz of [2, 5]) {
      const c = -HALF_CITY + iz * BLOCK_PITCH;
      ctx.beginPath();
      ctx.moveTo(toSX(-HALF_CITY), toSY(c));
      ctx.lineTo(toSX(HALF_CITY), toSY(c));
      ctx.stroke();
    }

    // 5. Named Bus Route Lines + Frequent Bus Stop Dots + Live Moving Bus Badges!
    for (const route of BUS_ROUTES) {
      ctx.save();
      ctx.strokeStyle = route.color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      route.waypoints.forEach((wp, idx) => {
        if (idx === 0) ctx.moveTo(toSX(wp.x), toSY(wp.z));
        else ctx.lineTo(toSX(wp.x), toSY(wp.z));
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Draw crisp bus stop dots every 2 blocks
      for (const wp of route.waypoints) {
        if (!wp.stop) continue;
        const sx = toSX(wp.x);
        const sy = toSY(wp.z);
        ctx.beginPath();
        ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = "#0b0f18";
        ctx.fill();
        ctx.strokeStyle = route.color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    for (const bus of busSystem.buses) {
      const bx = toSX(bus.x);
      const by = toSY(bus.z);
      ctx.fillStyle = bus.route.color;
      ctx.beginPath();
      ctx.roundRect(bx - 8, by - 6, 16, 12, 3);
      ctx.fill();
      ctx.fillStyle = "#080c12";
      ctx.font = "800 8px Plus Jakarta Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`B${bus.route.number}`, bx, by + 0.5);
    }

    // 6. District & Street Labels
    ctx.fillStyle = "rgba(226,232,240,0.48)";
    ctx.font = "700 9px Plus Jakarta Sans, sans-serif";
    ctx.textAlign = "center";
    const districts = [
      ["SUPERMARKET (4 BLK)", 0, -195],
      ["DOWNTOWN", 0, -95],
      ["CIVIC PLAZA", -117, -39],
      ["RIVER VALLEY", 0, 42],
      ["OLD WHYTE", 0, 155],
      ["WESTMOUNT", -195, -155],
      ["RAIL YARD", 155, -95],
    ];
    for (const [label, dx, dz] of districts) {
      ctx.fillText(label, toSX(dx), toSY(dz));
    }

    if (this.zoom >= 1.6) {
      ctx.fillStyle = "rgba(203,213,225,0.65)";
      ctx.font = "600 8px Plus Jakarta Sans, sans-serif";
      for (let i = 1; i < GRID_BLOCKS; i += 2) {
        const c = -HALF_CITY + i * BLOCK_PITCH;
        ctx.fillText(STREET_NS[i], toSX(c), toSY(centerZ) - 18);
        ctx.fillText(STREET_EW[i], toSX(centerX) + 28, toSY(c) - 4);
      }
    }

    const myRole = state?.you_role || "runner";
    const isSpectator = !!state?.you_spectator;

    // 7. HUNTERS & SPECTATORS: Delayed Runner Pins (or LIVE All-Player Positions for Spectators!)
    const pings = state?.runner_pings || [];
    if (pings.length > 0 && (myRole === "hunter" || isSpectator || state?.phase === "gameover")) {
      const byRunner = new Map();
      for (const p of pings) {
        const rid = p.runner_id || "runner";
        if (!byRunner.has(rid)) byRunner.set(rid, []);
        byRunner.get(rid).push(p);
      }

      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.007);
      for (const [rid, rPings] of byRunner.entries()) {
        // Skip caught runners in 2-runner mode
        const rPlayer = (state?.players || []).find((pl) => pl.id === rid);
        const isCaught = !!rPlayer?.caught;
        const rCol = rPlayer?.coat_color || rPings[rPings.length - 1].coat_color || "#ef4444";
        const rName = rPlayer?.name || rPings[rPings.length - 1].runner_name || "RUNNER";

        // Dotted trail linking older pings -> latest ping in Runner's coat color
        ctx.save();
        ctx.strokeStyle = rCol;
        ctx.globalAlpha = isCaught ? 0.25 : 0.72;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        rPings.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(toSX(p.x), toSY(p.z));
          else ctx.lineTo(toSX(p.x), toSY(p.z));
        });
        ctx.stroke();
        ctx.restore();

        rPings.forEach((p, idx) => {
          const isLatest = idx === rPings.length - 1;
          const px = toSX(p.x);
          const py = toSY(p.z);
          if (isLatest && !isCaught) {
            // Pulsing red target ring around Runner's coat-colored pin!
            ctx.beginPath();
            ctx.arc(px, py, 10 + pulse * 10, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(239,68,68,${0.85 - pulse * 0.45})`;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(px, py, isLatest ? 7 : 4, 0, Math.PI * 2);
          ctx.fillStyle = rCol;
          ctx.globalAlpha = isCaught ? 0.35 : (isLatest ? 1 : 0.55);
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = isLatest ? "#ef4444" : "#ffffff";
          ctx.lineWidth = isLatest ? 2.2 : 1;
          ctx.stroke();

          if (isLatest) {
            const delayLbl = p.delay_sec >= 60 && p.delay_sec % 60 === 0
              ? `${p.delay_sec / 60}m ago`
              : `${p.delay_sec}s ago`;
            const tag = isCaught ? `✓ CAUGHT · ${rName}` : `🎯 RUNNER · ${rName} (${delayLbl})`;
            ctx.font = "800 8.5px Plus Jakarta Sans, sans-serif";
            const tw = ctx.measureText(tag).width + 12;
            ctx.fillStyle = "rgba(11,15,24,0.94)";
            ctx.beginPath();
            ctx.roundRect(px - tw / 2, py - 26, tw, 16, 3);
            ctx.fill();
            ctx.strokeStyle = isCaught ? "#64748b" : rCol;
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.fillStyle = isCaught ? "#94a3b8" : "#ffffff";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(tag, px, py - 18);
          }
        });
      }
    }

    // 8. HUNTERS & SPECTATORS: Live Hunter Pins + LIVE Runner Pins for Spectators (see EVERYONE!)
    if ((myRole === "hunter" || isSpectator || state?.phase === "gameover") && state?.players) {
      for (const pl of state.players) {
        if (pl.id === state.you_id || pl.x === undefined || pl.caught) continue;
        if (pl.role === "hunter") {
          const hx = toSX(pl.x);
          const hy = toSY(pl.z);
          const hCol = pl.coat_color || "#38bdf8";
          ctx.fillStyle = hCol;
          ctx.fillRect(hx - 5.5, hy - 5.5, 11, 11);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.8;
          ctx.strokeRect(hx - 5.5, hy - 5.5, 11, 11);

          const tag = `🛡️ HUNTER · ${pl.name}`;
          ctx.font = "700 8px Plus Jakarta Sans, sans-serif";
          const tw = ctx.measureText(tag).width + 8;
          ctx.fillStyle = "rgba(8,15,28,0.88)";
          ctx.beginPath();
          ctx.roundRect(hx - tw / 2, hy - 22, tw, 13, 3);
          ctx.fill();
          ctx.fillStyle = "#bae6fd";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(tag, hx, hy - 15.5);
        } else if (pl.role === "runner" && (isSpectator || state?.phase === "gameover")) {
          // SPECTATOR LIVE ALL-PLAYER VIEW: Real-time Runner location!
          const rx = toSX(pl.x);
          const ry = toSY(pl.z);
          const rCol = pl.coat_color || "#ef4444";
          const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.008);
          ctx.beginPath();
          ctx.arc(rx, ry, 9 + pulse * 7, 0, Math.PI * 2);
          ctx.strokeStyle = "#4ade80";
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(rx, ry, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = rCol;
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2;
          ctx.stroke();

          const tag = `🎯 LIVE · ${pl.name}`;
          ctx.font = "800 8.5px Plus Jakarta Sans, sans-serif";
          const tw = ctx.measureText(tag).width + 10;
          ctx.fillStyle = "rgba(11,15,24,0.92)";
          ctx.beginPath();
          ctx.roundRect(rx - tw / 2, ry - 25, tw, 15, 3);
          ctx.fill();
          ctx.strokeStyle = "#4ade80";
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = "#bbf7d0";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(tag, rx, ry - 17.5);
        }
      }

      for (const wp of state.hunter_waypoints || []) {
        const wx = toSX(wp.x);
        const wy = toSY(wp.z);
        ctx.fillStyle = "#facc15";
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx - 5, wy - 11);
        ctx.lineTo(wx + 5, wy - 11);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.font = "700 8px Plus Jakarta Sans, sans-serif";
        ctx.fillText(wp.label, wx, wy - 16);
      }
    }

    // 9. Your Own Live Blue Google-Maps GPS Dot + View Direction Cone
    const mx = toSX(physics.x);
    const my = toSY(physics.z);
    // Vision cone (yaw=0 looks North = -Z = up on map!)
    const mapAngle = -physics.yaw - Math.PI / 2;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(mapAngle);
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    grad.addColorStop(0, "rgba(59,130,246,0.52)");
    grad.addColorStop(1, "rgba(59,130,246,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -0.52, 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = "#3b82f6";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();

    // Update top status bar on phone screen
    const locEl = this.rootEl.querySelector("#phone-loc-label");
    if (locEl) {
      locEl.textContent = `${getNearestIntersection(physics.x, physics.z)} · ${getDistrictName(physics.x, physics.z)}`;
    }
    const pingEl = this.rootEl.querySelector("#phone-ping-eta");
    if (pingEl && state) {
      const s = Math.ceil(state.next_ping_in_sec || 0);
      const m = Math.floor(s / 60);
      const r = s % 60;
      const fmt = `${m}:${r < 10 ? "0" : ""}${r}`;
      pingEl.textContent = isSpectator
        ? "SPECTATOR · LIVE"
        : myRole === "hunter"
          ? `Next GPS Ping: ${fmt}`
          : `GPS Snapshot: ${fmt}`;
    }
  }

  renderAlerts(alerts) {
    const listEl = this.rootEl.querySelector("#phone-alerts-list");
    if (!listEl) return;
    if (alerts.length > this.lastAlertCount) {
      if (!this.raised) this.unreadPings += alerts.length - this.lastAlertCount;
      this.lastAlertCount = alerts.length;
    }
    listEl.innerHTML = "";
    const rev = [...alerts].reverse();
    for (const a of rev) {
      const div = document.createElement("div");
      div.className = `phone-alert kind-${a.kind}`;
      const mins = Math.floor((a.ts || 0) / 60);
      const secs = Math.floor((a.ts || 0) % 60);
      div.innerHTML = `
        <div class="pa-head">
          <span class="pa-title">${a.title}</span>
          <span class="pa-time">${mins}:${secs < 10 ? "0" : ""}${secs}</span>
        </div>
        <div class="pa-body">${a.body}</div>
      `;
      listEl.appendChild(div);
    }
  }
}
