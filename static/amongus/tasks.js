// =========================================================================
// 1:1 SKELD INTERACTIVE TASK MINI-GAMES & SABOTAGE FIX PANELS
// Supports ALL 15 Canonical Skeld Tasks + Fix Lights + O2 Keypad + Reactor!
// =========================================================================
import { sfx } from "./sfx.js";

export function mountTaskMiniGame(container, step, onComplete, onVisualState = null) {
  container.innerHTML = "";
  const game = step.game || "download";
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (onVisualState) onVisualState(null);
    sfx.taskDone();
    setTimeout(() => onComplete(), 340);
  };

  if (game === "swipe_card") return _cardSwipe(container, finish);
  if (game === "wiring") return _fixWiring(container, finish);
  if (game === "download" || game === "upload") return _downloadUpload(container, game, finish);
  if (game === "fuel_can" || game === "fuel_engine") return _fuelTask(container, game, finish);
  if (game === "divert_start") return _divertStart(container, step.target_room || "Weapons", finish);
  if (game === "divert_end") return _divertEnd(container, finish);
  if (game === "simon_reactor") return _startReactor(container, finish);
  if (game === "manifolds") return _unlockManifolds(container, finish);
  if (game === "asteroids") return _clearAsteroids(container, finish, onVisualState);
  if (game === "medscan") return _medbayScan(container, finish, onVisualState);
  if (game === "shields") return _primeShields(container, finish);
  if (game === "o2_filter") return _cleanO2(container, finish);
  if (game === "steering" || game === "chart_course") return _steeringOrChart(container, game, finish);
  if (game === "garbage") return _emptyGarbage(container, finish);
  if (game === "distributor") return _calibrateDistributor(container, finish);
  if (game === "sample") return _inspectSample(container, finish);
  return _downloadUpload(container, "download", finish);
}

// 1. ADMIN: SWIPE CARD
function _cardSwipe(root, finish) {
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen" id="cs-msg">SLIDE ID CARD ACROSS READER →</div>
      <div class="cs-track" id="cs-track">
        <div class="cs-slot"></div>
        <div class="cs-card" id="cs-card">🪪 CREW ID</div>
      </div>
      <div class="mg-tip">Drag smoothly from left to right (not too fast, not too slow!)</div>
    </div>`;
  const track = root.querySelector("#cs-track");
  const card = root.querySelector("#cs-card");
  const msg = root.querySelector("#cs-msg");
  let dragging = false, startX = 0, startT = 0, curX = 0;

  const onDown = (e) => {
    dragging = true;
    startX = (e.touches ? e.touches[0].clientX : e.clientX) - curX;
    startT = performance.now();
    msg.textContent = "READING MAGNETIC STRIPE...";
  };
  const onMove = (e) => {
    if (!dragging) return;
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const maxX = track.clientWidth - card.clientWidth - 12;
    curX = Math.max(0, Math.min(maxX, cx - startX));
    card.style.transform = `translateX(${curX}px)`;
    if (curX >= maxX - 4) {
      dragging = false;
      const dur = performance.now() - startT;
      if (dur < 220) {
        msg.textContent = "❌ TOO FAST! TRY AGAIN";
        curX = 0; card.style.transform = "translateX(0px)";
      } else if (dur > 1650) {
        msg.textContent = "❌ TOO SLOW! TRY AGAIN";
        curX = 0; card.style.transform = "translateX(0px)";
      } else {
        msg.textContent = "✅ ACCEPTED. THANK YOU!";
        msg.style.color = "#4ade80";
        finish();
      }
    }
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    msg.textContent = "❌ BAD READ — SWIPE ALL THE WAY";
    curX = 0; card.style.transform = "translateX(0px)";
  };
  card.addEventListener("mousedown", onDown);
  card.addEventListener("touchstart", onDown, { passive: true });
  window.addEventListener("mousemove", onMove);
  window.addEventListener("touchmove", onMove, { passive: true });
  window.addEventListener("mouseup", onUp);
  window.addEventListener("touchend", onUp);
  return () => {
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("touchmove", onMove);
    window.removeEventListener("mouseup", onUp);
    window.removeEventListener("touchend", onUp);
  };
}

// 2. FIX WIRING (Click Left -> Matching Right Color!)
function _fixWiring(root, finish) {
  const cols = [
    { id: "red", hex: "#ef4444", lbl: "RED" },
    { id: "blue", hex: "#3b82f6", lbl: "BLUE" },
    { id: "yellow", hex: "#facc15", lbl: "YEL" },
    { id: "pink", hex: "#ec4899", lbl: "PNK" },
  ];
  const left = [...cols].sort(() => Math.random() - 0.5);
  const right = [...cols].sort(() => Math.random() - 0.5);
  const matched = new Set();
  let selected = null;

  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen" id="w-msg">CLICK A LEFT WIRE, THEN ITS MATCHING COLOR ON THE RIGHT</div>
      <div class="wire-board">
        <svg class="wire-svg" id="w-svg" viewBox="0 0 360 220"></svg>
        <div class="wire-col" id="w-left"></div>
        <div class="wire-col" id="w-right"></div>
      </div>
    </div>`;
  const lEl = root.querySelector("#w-left");
  const rEl = root.querySelector("#w-right");
  const svg = root.querySelector("#w-svg");
  const msg = root.querySelector("#w-msg");

  const redraw = () => {
    svg.innerHTML = "";
    for (const id of matched) {
      const li = left.findIndex((c) => c.id === id);
      const ri = right.findIndex((c) => c.id === id);
      const col = cols.find((c) => c.id === id).hex;
      const y1 = 28 + li * 54, y2 = 28 + ri * 54;
      svg.innerHTML += `<line x1="65" y1="${y1}" x2="295" y2="${y2}" stroke="${col}" stroke-width="11" stroke-linecap="round"/>`;
    }
  };

  left.forEach((c) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "wire-node"; b.style.background = c.hex; b.textContent = c.lbl;
    b.addEventListener("click", () => {
      if (matched.has(c.id)) return;
      selected = c.id;
      sfx.click();
      lEl.querySelectorAll(".wire-node").forEach((n) => n.classList.remove("sel"));
      b.classList.add("sel");
    });
    lEl.appendChild(b);
  });
  right.forEach((c) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "wire-node"; b.style.background = c.hex; b.textContent = c.lbl;
    b.addEventListener("click", () => {
      if (!selected || matched.has(c.id)) return;
      if (selected === c.id) {
        matched.add(c.id);
        selected = null;
        sfx.taskStep();
        lEl.querySelectorAll(".wire-node").forEach((n) => n.classList.remove("sel"));
        b.classList.add("done");
        redraw();
        if (matched.size === 4) {
          msg.textContent = "✅ WIRING RESTORED!";
          msg.style.color = "#4ade80";
          finish();
        }
      } else {
        msg.textContent = "❌ WRONG TERMINAL — MATCH THE COLOR!";
      }
    });
    rEl.appendChild(b);
  });
  return () => {};
}

// 3. DOWNLOAD / UPLOAD DATA
function _downloadUpload(root, mode, finish) {
  const isUp = mode === "upload";
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen">${isUp ? "📡 UPLOADING DATA TO HQ..." : "💾 DOWNLOADING SHIP FILES..."}</div>
      <div class="dl-vis">
        <span>${isUp ? "📱" : "🖥️"}</span>
        <span class="dl-arrow">📄 ➔ ➔ ➔</span>
        <span>${isUp ? "🛰️" : "📱"}</span>
      </div>
      <div class="mg-bar-track"><div class="mg-bar-fill" id="dl-fill"></div></div>
      <button type="button" class="au-btn primary" id="dl-btn">${isUp ? "UPLOAD" : "DOWNLOAD"}</button>
    </div>`;
  const btn = root.querySelector("#dl-btn");
  const fill = root.querySelector("#dl-fill");
  let timer = null;
  btn.addEventListener("click", () => {
    btn.disabled = true;
    btn.textContent = "TRANSFERRING...";
    let pct = 0;
    timer = setInterval(() => {
      pct = Math.min(100, pct + 4.5);
      fill.style.width = `${pct}%`;
      if (pct >= 100) { clearInterval(timer); finish(); }
    }, 110);
  });
  return () => { if (timer) clearInterval(timer); };
}

// 4. FUEL ENGINES (Hold to fill!)
function _fuelTask(root, mode, finish) {
  const isCan = mode === "fuel_can";
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen">${isCan ? "⛽ HOLD BUTTON TO FILL GAS CAN" : "🚀 HOLD BUTTON TO REFUEL ENGINE"}</div>
      <div class="fuel-tank"><div class="fuel-liq" id="fl-liq"></div></div>
      <button type="button" class="au-btn amber" id="fl-btn">HOLD TO FILL</button>
    </div>`;
  const btn = root.querySelector("#fl-btn");
  const liq = root.querySelector("#fl-liq");
  let holding = false, pct = 0;
  const iv = setInterval(() => {
    if (!holding) return;
    pct = Math.min(100, pct + 5.0);
    liq.style.height = `${pct}%`;
    if (pct >= 100) { clearInterval(iv); finish(); }
  }, 85);
  btn.addEventListener("mousedown", () => (holding = true));
  btn.addEventListener("touchstart", () => (holding = true), { passive: true });
  window.addEventListener("mouseup", () => (holding = false));
  window.addEventListener("touchend", () => (holding = false));
  return () => clearInterval(iv);
}

// 5. DIVERT POWER (Step 1 Slider & Step 2 Fuse)
function _divertStart(root, targetRoom, finish) {
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen">⚡ RAISE THE ${targetRoom.toUpperCase()} POWER SLIDER TO 100%</div>
      <div style="margin:18px 0;">
        <input type="range" id="dp-rng" min="0" max="100" value="15" style="width:100%; accent-color:#facc15;" />
      </div>
      <div class="mg-tip" id="dp-val">Power Output: 15%</div>
    </div>`;
  const rng = root.querySelector("#dp-rng");
  const val = root.querySelector("#dp-val");
  rng.addEventListener("input", () => {
    val.textContent = `Power Output: ${rng.value}%`;
    if (Number(rng.value) >= 98) finish();
  });
  return () => {};
}
function _divertEnd(root, finish) {
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen">⚡ CLICK THE FUSE TO ACCEPT DIVERTED POWER</div>
      <button type="button" class="au-btn primary" id="de-btn" style="padding:18px 34px; font-size:18px; margin:16px 0;">🔌 FLIP FUSE</button>
    </div>`;
  root.querySelector("#de-btn").addEventListener("click", finish);
  return () => {};
}

// 6. START REACTOR (Simon Says 3x3!)
function _startReactor(root, finish) {
  const seq = Array.from({ length: 4 }, () => Math.floor(Math.random() * 9));
  let round = 1, inputIdx = 0, locked = true;
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen" id="sr-msg">WATCH SEQUENCE (1/4)</div>
      <div class="simon-grid" id="sr-grid"></div>
    </div>`;
  const msg = root.querySelector("#sr-msg");
  const grid = root.querySelector("#sr-grid");
  const cells = [];
  let timers = [];

  const playRound = () => {
    locked = true;
    inputIdx = 0;
    msg.textContent = `WATCH SEQUENCE (${round}/${seq.length})`;
    for (let i = 0; i < round; i++) {
      timers.push(setTimeout(() => {
        cells[seq[i]].classList.add("lit");
        sfx.click();
        timers.push(setTimeout(() => cells[seq[i]].classList.remove("lit"), 320));
      }, 450 + i * 520));
    }
    timers.push(setTimeout(() => {
      locked = false;
      msg.textContent = `REPEAT SEQUENCE (${round}/${seq.length})`;
    }, 520 + round * 520));
  };

  for (let i = 0; i < 9; i++) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "simon-cell";
    b.addEventListener("click", () => {
      if (locked) return;
      b.classList.add("lit");
      setTimeout(() => b.classList.remove("lit"), 180);
      if (i === seq[inputIdx]) {
        sfx.click();
        inputIdx++;
        if (inputIdx >= round) {
          if (round >= seq.length) {
            msg.textContent = "✅ REACTOR ONLINE!";
            msg.style.color = "#4ade80";
            finish();
          } else {
            round++;
            playRound();
          }
        }
      } else {
        msg.textContent = "❌ WRONG KEY — REPLAYING...";
        playRound();
      }
    });
    cells.push(b);
    grid.appendChild(b);
  }
  playRound();
  return () => timers.forEach(clearTimeout);
}

// 7. UNLOCK MANIFOLDS (1 to 10 in order!)
function _unlockManifolds(root, finish) {
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].sort(() => Math.random() - 0.5);
  let next = 1;
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen" id="um-msg">CLICK NUMBERS 1 → 10 IN ORDER</div>
      <div class="manifold-grid" id="um-grid"></div>
    </div>`;
  const grid = root.querySelector("#um-grid");
  const msg = root.querySelector("#um-msg");
  nums.forEach((n) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "mani-btn"; b.textContent = String(n);
    b.addEventListener("click", () => {
      if (n === next) {
        b.classList.add("ok");
        sfx.click();
        next++;
        if (next > 10) { msg.textContent = "✅ MANIFOLDS UNLOCKED!"; finish(); }
      } else {
        next = 1;
        grid.querySelectorAll(".mani-btn").forEach((x) => x.classList.remove("ok"));
        msg.textContent = "❌ WRONG ORDER — START AT 1!";
      }
    });
    grid.appendChild(b);
  });
  return () => {};
}

// 8. CLEAR ASTEROIDS (Visual Task!)
function _clearAsteroids(root, finish, onVisual) {
  if (onVisual) onVisual("asteroids");
  let hits = 0;
  const need = 8;
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen" id="ast-msg">DESTROY ASTEROIDS: 0 / ${need}</div>
      <div class="ast-radar" id="ast-radar"></div>
    </div>`;
  const radar = root.querySelector("#ast-radar");
  const msg = root.querySelector("#ast-msg");
  const spawn = () => {
    const a = document.createElement("button");
    a.type = "button"; a.className = "ast-rock"; a.textContent = "☄️";
    a.style.left = `${10 + Math.random() * 76}%`;
    a.style.top = `${10 + Math.random() * 74}%`;
    a.addEventListener("click", () => {
      a.remove();
      hits++;
      sfx.click();
      msg.textContent = `DESTROY ASTEROIDS: ${hits} / ${need}`;
      if (hits >= need) finish();
      else spawn();
    });
    radar.appendChild(a);
  };
  spawn(); spawn(); spawn();
  return () => { if (onVisual) onVisual(null); };
}

// 9. MEDBAY SUBMIT SCAN (Visual Task — Bots watching HARD-CLEAR you!)
function _medbayScan(root, finish, onVisual) {
  if (onVisual) onVisual("medscan");
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen" style="color:#2dd4bf;">🩺 MEDBAY BIOMETRIC SCAN IN PROGRESS...</div>
      <div class="mg-tip">Visible to nearby Crewmates &amp; Bots (Hard-Clears you!)</div>
      <div class="mg-bar-track"><div class="mg-bar-fill teal" id="ms-fill"></div></div>
      <div class="mg-tip" id="ms-stat">Height: 3'6" · Weight: 92 lb · Blood: O-</div>
    </div>`;
  const fill = root.querySelector("#ms-fill");
  let pct = 0;
  const iv = setInterval(() => {
    pct = Math.min(100, pct + 3.4);
    fill.style.width = `${pct}%`;
    if (pct >= 100) { clearInterval(iv); finish(); }
  }, 110);
  return () => { clearInterval(iv); if (onVisual) onVisual(null); };
}

// 10. PRIME SHIELDS
function _primeShields(root, finish) {
  const redIdx = new Set([0, 2, 4, 5]);
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen">🛡️ CLICK ALL RED SHIELD PANELS TO ACTIVATE</div>
      <div class="shield-grid" id="sh-grid"></div>
    </div>`;
  const grid = root.querySelector("#sh-grid");
  for (let i = 0; i < 7; i++) {
    const b = document.createElement("button");
    b.type = "button"; b.className = `shield-hex${redIdx.has(i) ? " red" : ""}`;
    b.textContent = redIdx.has(i) ? "OFF" : "ON";
    b.addEventListener("click", () => {
      if (!redIdx.has(i)) return;
      redIdx.delete(i);
      b.classList.remove("red"); b.textContent = "ON";
      sfx.click();
      if (redIdx.size === 0) finish();
    });
    grid.appendChild(b);
  }
  return () => {};
}

// 11. CLEAN O2 FILTER
function _cleanO2(root, finish) {
  let left = 6;
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen" id="o2-msg">🍃 CLICK ALL ${left} LEAVES TO VACUUM THEM OUT</div>
      <div class="o2-box" id="o2-box"></div>
    </div>`;
  const box = root.querySelector("#o2-box");
  const msg = root.querySelector("#o2-msg");
  for (let i = 0; i < 6; i++) {
    const lf = document.createElement("button");
    lf.type = "button"; lf.className = "o2-leaf"; lf.textContent = "🍂";
    lf.style.left = `${12 + Math.random() * 72}%`;
    lf.style.top = `${12 + Math.random() * 70}%`;
    lf.addEventListener("click", () => {
      lf.remove(); left--; sfx.click();
      msg.textContent = left > 0 ? `🍃 ${left} LEAVES REMAINING` : "✅ O2 FILTER CLEAN!";
      if (left <= 0) finish();
    });
    box.appendChild(lf);
  }
  return () => {};
}

// 12. STABILIZE STEERING / CHART COURSE
function _steeringOrChart(root, mode, finish) {
  let step = 0;
  const need = mode === "chart_course" ? 4 : 1;
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen" id="st-msg">${mode === "chart_course" ? "🧭 CLICK EACH NAV WAYPOINT (1/4)" : "🎯 CLICK THE CENTER CROSSHAIR TO LOCK STEERING"}</div>
      <div class="ast-radar" id="st-box"></div>
    </div>`;
  const box = root.querySelector("#st-box");
  const msg = root.querySelector("#st-msg");
  const pts = mode === "chart_course" ? [[18, 65], [40, 28], [64, 62], [84, 34]] : [[50, 50]];
  const place = () => {
    box.innerHTML = "";
    const [px, py] = pts[step];
    const b = document.createElement("button");
    b.type = "button"; b.className = "ast-rock"; b.textContent = mode === "chart_course" ? "🚀" : "🎯";
    b.style.left = `${px - 7}%`; b.style.top = `${py - 10}%`;
    b.addEventListener("click", () => {
      sfx.click(); step++;
      if (step >= need) finish();
      else { msg.textContent = `🧭 CLICK NEXT WAYPOINT (${step + 1}/${need})`; place(); }
    });
    box.appendChild(b);
  };
  place();
  return () => {};
}

// 13. EMPTY GARBAGE
function _emptyGarbage(root, finish) {
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen">🗑️ HOLD LEVER DOWN TO EJECT TRASH INTO SPACE</div>
      <div class="mg-bar-track"><div class="mg-bar-fill amber" id="gb-fill"></div></div>
      <button type="button" class="au-btn amber" id="gb-btn">HOLD LEVER DOWN</button>
    </div>`;
  const btn = root.querySelector("#gb-btn");
  const fill = root.querySelector("#gb-fill");
  let holding = false, pct = 0;
  const iv = setInterval(() => {
    if (!holding) return;
    pct = Math.min(100, pct + 6);
    fill.style.width = `${pct}%`;
    if (pct >= 100) { clearInterval(iv); finish(); }
  }, 80);
  btn.addEventListener("mousedown", () => (holding = true));
  btn.addEventListener("touchstart", () => (holding = true), { passive: true });
  window.addEventListener("mouseup", () => (holding = false));
  window.addEventListener("touchend", () => (holding = false));
  return () => clearInterval(iv);
}

// 14. CALIBRATE DISTRIBUTOR
function _calibrateDistributor(root, finish) {
  let idx = 0;
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen" id="cd-msg">⚡ LOCK ALL 3 POWER CALIBRATORS (0/3)</div>
      <div class="dist-row" id="cd-row"></div>
    </div>`;
  const row = root.querySelector("#cd-row");
  const msg = root.querySelector("#cd-msg");
  const cols = ["#facc15", "#38bdf8", "#4ade80"];
  cols.forEach((hex, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "au-btn"; b.style.borderColor = hex; b.textContent = `LOCK #${i + 1}`;
    b.addEventListener("click", () => {
      if (i !== idx) return;
      b.style.background = hex; b.style.color = "#090d16"; b.disabled = true;
      sfx.click(); idx++;
      msg.textContent = `⚡ LOCK ALL 3 POWER CALIBRATORS (${idx}/3)`;
      if (idx >= 3) finish();
    });
    row.appendChild(b);
  });
  return () => {};
}

// 15. INSPECT SAMPLE
function _inspectSample(root, finish) {
  const anomaly = Math.floor(Math.random() * 5);
  root.innerHTML = `
    <div class="mg-box">
      <div class="mg-screen">🧪 CLICK THE ANOMALOUS RED SAMPLE TUBE</div>
      <div class="sample-row" id="sm-row"></div>
    </div>`;
  const row = root.querySelector("#sm-row");
  for (let i = 0; i < 5; i++) {
    const b = document.createElement("button");
    b.type = "button"; b.className = `sample-tube${i === anomaly ? " red" : ""}`;
    b.textContent = "🧪";
    b.addEventListener("click", () => {
      if (i === anomaly) finish();
      else sfx.click();
    });
    row.appendChild(b);
  }
  return () => {};
}

// =========================================================================
// SABOTAGE FIX PANELS (FIX LIGHTS, O2 KEYPAD, REACTOR HAND SCANNER!)
// =========================================================================
export function mountSabotageFixPanel(container, sab, station, onAction, onClose) {
  container.innerHTML = "";
  if (sab.kind === "lights") {
    const renderSwitches = (switches) => {
      container.innerHTML = `
        <div class="mg-box">
          <div class="mg-screen" style="color:#facc15;">💡 FLIP ALL 5 BREAKERS GREEN TO RESTORE LIGHTS</div>
          <div class="lights-row" id="lg-row"></div>
        </div>`;
      const row = container.querySelector("#lg-row");
      (switches || [0, 0, 1, 0, 1]).forEach((on, idx) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = `light-sw${on ? " on" : ""}`;
        b.innerHTML = `<span>${on ? "ON" : "OFF"}</span><i></i>`;
        b.addEventListener("click", () => {
          sfx.click();
          onAction({ action: "fix_sabotage", station_id: "sab_lights", switch_idx: idx });
        });
        row.appendChild(b);
      });
    };
    renderSwitches(sab.switches);
    return { update: (newSab) => { if (!newSab) onClose(); else renderSwitches(newSab.switches); } };
  }

  if (sab.kind === "o2") {
    const code = sab.code || "48219";
    let typed = "";
    container.innerHTML = `
      <div class="mg-box">
        <div class="o2-note">TODAY'S CODE:<br/><strong>${code}</strong></div>
        <div class="mg-screen" id="o2k-disp">ENTER CODE: _____</div>
        <div class="keypad-grid" id="o2k-grid"></div>
      </div>`;
    const disp = container.querySelector("#o2k-disp");
    const grid = container.querySelector("#o2k-grid");
    for (const k of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "CLR", "0", "OK"]) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "kp-btn"; b.textContent = k;
      b.addEventListener("click", () => {
        sfx.click();
        if (k === "CLR") { typed = ""; }
        else if (k === "OK") {
          if (typed === code) {
            sfx.taskDone();
            onAction({ action: "fix_sabotage", station_id: station.id });
            onClose();
            return;
          } else { typed = ""; disp.textContent = "❌ WRONG CODE!"; return; }
        } else if (typed.length < 5) {
          typed += k;
          if (typed === code) {
            sfx.taskDone();
            onAction({ action: "fix_sabotage", station_id: station.id });
            onClose();
            return;
          }
        }
        disp.textContent = `ENTER CODE: ${typed.padEnd(5, "_")}`;
      });
      grid.appendChild(b);
    }
    return { update: (newSab) => { if (!newSab || (newSab.fixed_ids || []).includes(station.id)) onClose(); } };
  }

  if (sab.kind === "reactor") {
    container.innerHTML = `
      <div class="mg-box">
        <div class="mg-screen" style="color:#f87171;" id="rc-msg">☢️ HOLD HAND SCANNER — WAITING FOR 2ND CREWMATE (${sab.held_count || 1}/2)</div>
        <div class="reactor-palm">🖐️</div>
        <div class="mg-tip">Stay right here! Smart Bots or teammates will rush to hold the other Reactor scanner!</div>
      </div>`;
    onAction({ action: "fix_sabotage", station_id: station.id });
    return {
      update: (newSab) => {
        if (!newSab) { sfx.taskDone(); onClose(); return; }
        const el = container.querySelector("#rc-msg");
        if (el) el.textContent = `☢️ HOLD HAND SCANNER — WAITING FOR 2ND CREWMATE (${newSab.held_count || 1}/2)`;
      },
    };
  }
  return { update: () => {} };
}
