import * as THREE from 'three';
import { COMPETITIONS, getClubById, getDivision, LEAGUES, NATIONAL_TEAMS } from '../data/clubs.js';
import {
  createBlockyPlayer,
  defaultAppearance,
  FACIAL_HAIR_OPTIONS,
  HAIR_COLORS,
  HAIR_STYLES,
  SKIN_TONES,
  updatePlayerRig,
} from '../engine/character.js';
import { formatMoney, getNextPlayableFixture } from '../game/career.js';

// Live 3D rotating Character Creator preview
export class CharacterPreview3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
    this.camera.position.set(0, 1.38, 3.65);
    this.camera.lookAt(0, 0.98, 0);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.9);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(2.5, 4.5, 3.5);
    key.castShadow = true;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.95);
    rim.position.set(-2.5, 2.5, -3.5);
    this.scene.add(rim);

    // Pedestal turf disc
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: 0x26652c, roughness: 0.8 })
    );
    ped.position.y = -0.06;
    ped.receiveShadow = true;
    this.scene.add(ped);

    this.rig = null;
    this.yaw = Math.PI * 0.85; // Start facing camera slightly angled so face & kit show cleanly
    this.dragging = false;
    this.lastX = 0;
    this.active = false;

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      this.lastX = e.clientX;
      this.yaw += dx * 0.012;
    });
    canvas.addEventListener('pointerup', (e) => {
      this.dragging = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
    });
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth || 320;
    const h = Math.max(320, parent.clientHeight - 36);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setPlayer(appearance, kit) {
    if (this.rig) {
      this.scene.remove(this.rig.root);
    }
    this.rig = createBlockyPlayer(appearance, kit);
    this.rig.root.rotation.y = this.yaw;
    this.scene.add(this.rig.root);
  }

  update(dt) {
    if (!this.active || !this.rig) return;
    if (!this.dragging) {
      this.yaw += dt * 0.55; // Gentle showcase rotation so user sees both front & jersey number back!
    }
    this.rig.root.rotation.y = this.yaw;
    updatePlayerRig(this.rig, dt, { mode: 'idle' });
    this.renderer.render(this.scene, this.camera);
  }
}

export function initCreatorForm({ preview, onSubmit, onCancel }) {
  const state = {
    appearance: defaultAppearance(),
    leagueId: 'england',
    division: 3,
    clubId: null,
    isEditMode: false,
    editKit: null,
  };

  const inpName = document.getElementById('inp-name');
  const inpNumber = document.getElementById('inp-number');
  const inpNat = document.getElementById('inp-nationality');
  const inpHairStyle = document.getElementById('inp-hair-style');
  const inpFacial = document.getElementById('inp-facial-hair');
  const inpLeague = document.getElementById('inp-league');
  const inpDiv = document.getElementById('inp-division');
  const inpClub = document.getElementById('inp-club');
  const swatchesSkin = document.getElementById('swatches-skin');
  const swatchesHair = document.getElementById('swatches-hair');
  const clubStartBlock = document.getElementById('career-start-club-block');
  const btnStart = document.getElementById('btn-start-career');
  const btnClose = document.getElementById('btn-creator-close');
  const titleEl = document.getElementById('creator-title');

  // Populate selects once
  inpNat.innerHTML = NATIONAL_TEAMS.map((t) => `<option value="${t.id}">${t.name}</option>`).join('');
  inpHairStyle.innerHTML = HAIR_STYLES.map((h) => `<option value="${h.id}">${h.name}</option>`).join('');
  inpFacial.innerHTML = FACIAL_HAIR_OPTIONS.map((f) => `<option value="${f.id}">${f.name}</option>`).join('');
  inpLeague.innerHTML = Object.values(LEAGUES).map((l) => `<option value="${l.id}">${l.flag} ${l.country}</option>`).join('');

  const refreshClubs = () => {
    const div = getDivision(state.leagueId, state.division);
    inpClub.innerHTML = div.clubs.map((c) => `<option value="${c.id}">${c.name} (OVR ${c.rating})</option>`).join('');
    state.clubId = div.clubs[0].id;
    inpClub.value = state.clubId;
  };

  const getCurrentPreviewKit = () => {
    if (state.isEditMode && state.editKit) return state.editKit;
    return getClubById(state.clubId) || LEAGUES.england.divisions[2].clubs[0];
  };

  const syncPreview = () => {
    preview.setPlayer(state.appearance, getCurrentPreviewKit());
  };

  const renderSwatches = () => {
    swatchesSkin.innerHTML = SKIN_TONES.map(
      (s) => `<button type="button" class="swatch ${state.appearance.skinTone === s.hex ? 'active' : ''}" data-hex="${s.hex}" title="${s.name}" style="background:${s.hex}"></button>`
    ).join('');
    swatchesHair.innerHTML = HAIR_COLORS.map(
      (h) => `<button type="button" class="swatch ${state.appearance.hairColor === h.hex ? 'active' : ''}" data-hex="${h.hex}" title="${h.name}" style="background:${h.hex}"></button>`
    ).join('');
  };

  const bindSegmented = (id, key, isBool = false) => {
    const el = document.getElementById(id);
    el.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      el.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.appearance[key] = isBool ? btn.dataset.val === 'true' : btn.dataset.val;
      syncPreview();
    });
  };

  bindSegmented('seg-foot', 'dominantFoot');
  bindSegmented('seg-sleeves', 'sleeveLength');
  bindSegmented('seg-socks', 'sockHeight');
  bindSegmented('seg-gloves', 'gloves', true);

  swatchesSkin.addEventListener('click', (e) => {
    const btn = e.target.closest('.swatch');
    if (!btn) return;
    state.appearance.skinTone = btn.dataset.hex;
    renderSwatches();
    syncPreview();
  });

  swatchesHair.addEventListener('click', (e) => {
    const btn = e.target.closest('.swatch');
    if (!btn) return;
    state.appearance.hairColor = btn.dataset.hex;
    renderSwatches();
    syncPreview();
  });

  inpName.addEventListener('input', () => { state.appearance.name = inpName.value.trim() || 'Superstar'; });
  inpNumber.addEventListener('input', () => {
    const n = Math.max(1, Math.min(99, parseInt(inpNumber.value, 10) || 10));
    state.appearance.jerseyNumber = n;
    syncPreview();
  });
  inpNat.addEventListener('change', () => { state.appearance.nationalityId = inpNat.value; });
  inpHairStyle.addEventListener('change', () => { state.appearance.hairStyle = inpHairStyle.value; syncPreview(); });
  inpFacial.addEventListener('change', () => { state.appearance.facialHair = inpFacial.value; syncPreview(); });

  inpLeague.addEventListener('change', () => {
    state.leagueId = inpLeague.value;
    refreshClubs();
    syncPreview();
  });
  inpDiv.addEventListener('change', () => {
    state.division = parseInt(inpDiv.value, 10);
    refreshClubs();
    syncPreview();
  });
  inpClub.addEventListener('change', () => {
    state.clubId = inpClub.value;
    syncPreview();
  });

  btnStart.addEventListener('click', () => {
    state.appearance.name = inpName.value.trim() || 'Alex Morgano';
    state.appearance.jerseyNumber = Math.max(1, Math.min(99, parseInt(inpNumber.value, 10) || 10));
    onSubmit({
      appearance: { ...state.appearance },
      leagueId: state.leagueId,
      division: state.division,
      clubId: state.clubId,
      isEditMode: state.isEditMode,
    });
  });

  btnClose.addEventListener('click', () => onCancel());

  refreshClubs();
  renderSwatches();

  return {
    open(existingCareer = null) {
      if (existingCareer) {
        state.isEditMode = true;
        state.appearance = { ...existingCareer.appearance };
        state.editKit = getClubById(existingCareer.clubId);
        clubStartBlock.classList.add('hidden');
        btnClose.classList.remove('hidden');
        titleEl.textContent = 'CUSTOMIZE YOUR PLAYER';
        btnStart.textContent = 'Save Appearance ✓';
      } else {
        state.isEditMode = false;
        state.appearance = defaultAppearance();
        state.editKit = null;
        clubStartBlock.classList.remove('hidden');
        btnClose.classList.add('hidden');
        titleEl.textContent = 'CREATE YOUR SUPERSTAR';
        btnStart.textContent = 'Start Career →';
        refreshClubs();
      }

      inpName.value = state.appearance.name;
      inpNumber.value = state.appearance.jerseyNumber;
      inpNat.value = state.appearance.nationalityId;
      inpHairStyle.value = state.appearance.hairStyle;
      inpFacial.value = state.appearance.facialHair;

      const setSeg = (id, val) => {
        document.getElementById(id).querySelectorAll('button').forEach((b) => {
          b.classList.toggle('active', b.dataset.val === String(val));
        });
      };
      setSeg('seg-foot', state.appearance.dominantFoot);
      setSeg('seg-sleeves', state.appearance.sleeveLength);
      setSeg('seg-socks', state.appearance.sockHeight);
      setSeg('seg-gloves', state.appearance.gloves);

      renderSwatches();
      preview.resize();
      syncPreview();
    },
  };
}

// Render Career Hub dashboard
export function renderCareerHub(career, { onPlayMatch, onNewCareer }) {
  const club = getClubById(career.clubId);
  const div = getDivision(career.leagueId, career.divisionTier);
  const league = LEAGUES[career.leagueId];
  const nextFixture = getNextPlayableFixture(career);

  // Update top nav subtitle
  const sub = document.getElementById('nav-club-sub');
  if (sub) {
    sub.textContent = `${career.appearance.name} #${career.appearance.jerseyNumber} • ${club.name} • Season ${career.season} (${career.year}/${String(career.year + 1).slice(-2)})`;
  }

  // 1. Next Match Card
  const nextCard = document.getElementById('hub-next-match');
  if (nextFixture) {
    const opp = getClubById(nextFixture.opponentId);
    const isWC = nextFixture.kind === 'worldcup';
    const playerSide = isWC ? getClubById(career.appearance.nationalityId) : club;
    const compAccent = COMPETITIONS[nextFixture.competitionId]?.accent || '#22c55e';
    const timeLabel = nextFixture.timeOfDay === 'night' ? '🌙 Floodlit Night' : nextFixture.timeOfDay === 'sunset' ? '🌅 Sunset Kickoff' : '☀️ Afternoon';

    nextCard.innerHTML = `
      <div class="card-title">
        <span>NEXT FIXTURE — ${nextFixture.competitionName}</span>
        <span class="comp-chip" style="background:${compAccent};color:#fff">${nextFixture.roundLabel}</span>
      </div>
      <div class="matchup-row">
        <div class="club-pill">
          <div class="kit-dot" style="background:${playerSide.primary};border-color:${playerSide.secondary}"></div>
          <div>
            <div class="club-name-lg">${playerSide.name}</div>
            <div class="muted">${isWC ? 'National Team' : `OVR ${playerSide.rating}`}</div>
          </div>
        </div>
        <div class="vs-badge">VS</div>
        <div class="club-pill" style="text-align:right">
          <div>
            <div class="club-name-lg">${opp.name}</div>
            <div class="muted">OVR ${opp.rating} • ${timeLabel}</div>
          </div>
          <div class="kit-dot" style="background:${opp.primary};border-color:${opp.secondary}"></div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div class="muted">5 Attacking Scenarios • Curve, Volley & Assist Chances</div>
        <button id="btn-play-next-match" class="btn primary lg">⚽ Play Match</button>
      </div>
    `;
    document.getElementById('btn-play-next-match').addEventListener('click', () => onPlayMatch(nextFixture));
  }

  // 2. Contract & Career Stats Card
  const cCard = document.getElementById('hub-contract-card');
  const euroBadge = career.europeanComp
    ? `<span class="comp-chip" style="background:${COMPETITIONS[career.europeanComp].accent};color:#fff">${COMPETITIONS[career.europeanComp].badge}</span>`
    : '<span class="muted">Domestic Focus</span>';
  const wcNote = career.season % 4 === 2 ? '🏆 FIFA World Cup Year!' : `Next FIFA World Cup: Season ${career.season + ((6 - (career.season % 4)) % 4 || 4)}`;

  cCard.innerHTML = `
    <div class="card-title">
      <span>CONTRACT & CAREER EARNINGS</span>
      <span>${euroBadge}</span>
    </div>
    <div class="stats-strip" style="margin-bottom:12px">
      <div class="stat-box"><div class="stat-val" style="color:#4ade80">${formatMoney(career.bankBalance)}</div><div class="stat-lbl">Career Earnings</div></div>
      <div class="stat-box"><div class="stat-val">${career.playerRating}</div><div class="stat-lbl">Player OVR</div></div>
      <div class="stat-box"><div class="stat-val">${career.seasonStats.goals} <span class="muted">(${career.careerStats.goals})</span></div><div class="stat-lbl">Goals (All)</div></div>
      <div class="stat-box"><div class="stat-val">${career.seasonStats.assists} <span class="muted">(${career.careerStats.assists})</span></div><div class="stat-lbl">Assists (All)</div></div>
    </div>
    <div class="offer-terms">
      <div><div class="val">${formatMoney(career.contract.baseWage)}</div><div class="lbl">Base Wage / Yr</div></div>
      <div><div class="val">+${formatMoney(career.contract.goalBonus)}</div><div class="lbl">Goal Bonus</div></div>
      <div><div class="val">+${formatMoney(career.contract.assistBonus)}</div><div class="lbl">Assist Bonus</div></div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;font-size:12px" class="muted">
      <span>${wcNote}</span>
      <button id="btn-reset-career" class="btn secondary sm" style="opacity:0.75">New Career</button>
    </div>
  `;
  document.getElementById('btn-reset-career').addEventListener('click', () => {
    if (confirm('Start a brand new career? Your saved goal replays in IndexedDB will stay safe!')) {
      onNewCareer();
    }
  });

  // 3. Season Fixtures Card
  const fCard = document.getElementById('hub-fixtures-card');
  const nextId = nextFixture ? nextFixture.id : null;
  fCard.innerHTML = `
    <div class="card-title"><span>SEASON SCHEDULE</span><span class="muted">${career.fixtures.filter((f) => f.played).length}/${career.fixtures.length} played</span></div>
    <div class="fixture-list">
      ${career.fixtures.map((f) => {
        const opp = getClubById(f.opponentId);
        const accent = COMPETITIONS[f.competitionId]?.accent || '#334155';
        const tag = COMPETITIONS[f.competitionId]?.short || 'LG';
        let rightTxt = f.eliminated ? '<span class="muted">Eliminated</span>' : `<span class="muted">${f.roundLabel}</span>`;
        if (f.played && f.result) {
          const won = f.result.teamScore > f.result.oppScore;
          const col = won ? '#4ade80' : f.result.teamScore === f.result.oppScore ? '#facc15' : '#f87171';
          rightTxt = `<span style="color:${col};font-weight:800">${f.result.teamScore} - ${f.result.oppScore}</span>`;
        }
        return `
          <div class="fixture-item ${f.id === nextId ? 'next-up' : ''}">
            <div>
              <span class="comp-chip" style="background:${accent};color:#fff">${tag}</span>
              <strong>vs ${opp.name}</strong>
            </div>
            <div>${rightTxt}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  // 4. Domestic League Table Card
  const tCard = document.getElementById('hub-table-card');
  tCard.innerHTML = `
    <div class="card-title">
      <span>${league.flag} ${div.name} (Div ${career.divisionTier})</span>
      <span class="muted">Top 2 ${career.divisionTier === 1 ? 'UCL' : 'Promo'} • Bot 2 ${career.divisionTier < 3 ? 'Releg' : 'Safe'}</span>
    </div>
    <table class="league-table">
      <thead>
        <tr><th>#</th><th>Club</th><th>P</th><th>W</th><th>GD</th><th>Pts</th></tr>
      </thead>
      <tbody>
        ${career.table.map((row, idx) => {
          const c = getClubById(row.clubId);
          const pos = idx + 1;
          let badgeCls = '';
          if (career.divisionTier === 1) {
            if (pos <= 2) badgeCls = 'pos-ucl';
            else if (pos <= 4) badgeCls = 'pos-uel';
            else if (pos === 5) badgeCls = 'pos-uecl';
            else if (pos >= 9) badgeCls = 'pos-releg';
          } else {
            if (pos <= 2) badgeCls = 'pos-promo';
            else if (career.divisionTier === 2 && pos >= 9) badgeCls = 'pos-releg';
          }
          const gd = row.gf - row.ga;
          return `
            <tr class="${row.clubId === career.clubId ? 'player-row' : ''}">
              <td><span class="pos-badge ${badgeCls}">${pos}</span></td>
              <td>
                <span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${c.primary};margin-right:6px;border:1px solid rgba(255,255,255,0.4)"></span>
                ${c.name}
              </td>
              <td>${row.played}</td>
              <td>${row.won}</td>
              <td>${gd > 0 ? '+' + gd : gd}</td>
              <td><strong>${row.pts}</strong></td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;

  // 5. Trophy Cabinet Card
  const trCard = document.getElementById('hub-trophy-card');
  const trophies = career.careerStats.trophies || [];
  trCard.innerHTML = `
    <div class="card-title"><span>TROPHY CABINET</span><span class="muted">${trophies.length} Won</span></div>
    ${trophies.length === 0
      ? '<div class="muted">Win your domestic division, UEFA Champions League, Europa League, Conference League, or FIFA World Cup to fill your cabinet!</div>'
      : `<div style="display:flex;flex-wrap:wrap;gap:8px">${trophies.map((t) => `<span class="stat-chip" style="border-color:#facc15;color:#fef08a">🏆 ${t}</span>`).join('')}</div>`
    }
  `;
}

// Render End-of-Season Transfer Offers screen
export function renderTransfersScreen(career, onAcceptOffer) {
  const sum = career.lastSeasonSummary;
  const banner = document.getElementById('season-summary-banner');
  banner.innerHTML = `
    <div class="season-summary-card">
      <div class="modal-badge">SEASON ${sum.season} COMPLETE • ${sum.yearLabel}</div>
      <h1 style="font-size:24px;margin-bottom:8px">${sum.headline}</h1>
      <div class="stats-strip">
        <div class="stat-box"><div class="stat-val">#${sum.position}</div><div class="stat-lbl">${sum.divisionName}</div></div>
        <div class="stat-box"><div class="stat-val">${sum.goals}</div><div class="stat-lbl">Season Goals</div></div>
        <div class="stat-box"><div class="stat-val">${sum.assists}</div><div class="stat-lbl">Season Assists</div></div>
        <div class="stat-box"><div class="stat-val" style="color:#4ade80">${formatMoney(sum.earnings)}</div><div class="stat-lbl">Season Pay</div></div>
      </div>
    </div>
  `;

  const grid = document.getElementById('offers-grid');
  grid.innerHTML = career.pendingOffers.map((offer, idx) => {
    const club = getClubById(offer.clubId);
    const league = LEAGUES[offer.leagueId];
    const div = getDivision(offer.leagueId, offer.division);
    const euro = offer.euroComp ? COMPETITIONS[offer.euroComp] : null;
    return `
      <div class="offer-card ${offer.isRenewal ? 'renewal' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="comp-chip" style="background:${offer.isRenewal ? '#0284c7' : '#334155'};color:#fff">${offer.isRenewal ? 'CURRENT CLUB RENEWAL' : 'TRANSFER OFFER'}</span>
          ${euro ? `<span class="comp-chip" style="background:${euro.accent};color:#fff">${euro.badge}</span>` : ''}
        </div>
        <div class="club-pill">
          <div class="kit-dot" style="width:32px;height:32px;background:${club.primary};border-color:${club.secondary}"></div>
          <div>
            <div class="club-name-lg">${club.name}</div>
            <div class="muted">${league.flag} ${div.name} (Div ${offer.division}) • OVR ${club.rating}</div>
          </div>
        </div>
        <div class="muted">${offer.pitch}</div>
        <div class="offer-terms">
          <div><div class="val">${formatMoney(offer.baseWage)}</div><div class="lbl">Base Wage</div></div>
          <div><div class="val">+${formatMoney(offer.goalBonus)}</div><div class="lbl">Goal Bonus</div></div>
          <div><div class="val">+${formatMoney(offer.assistBonus)}</div><div class="lbl">Assist Bonus</div></div>
        </div>
        <button class="btn ${offer.isRenewal ? 'accent' : 'primary'} sign-offer-btn" data-idx="${idx}">
          Sign ${offer.years}-Yr Contract →
        </button>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('.sign-offer-btn').forEach((btn) => {
    btn.addEventListener('click', () => onAcceptOffer(parseInt(btn.dataset.idx, 10)));
  });
}

// Render Replay Gallery (Oldest -> Newest) with Rename, Delete, Play Single, and Play All Playlist!
export function renderReplayGallery(replays, { onPlaySingle, onPlayAll, onRename, onDelete }) {
  const listEl = document.getElementById('replays-list');
  const playAllBtn = document.getElementById('btn-play-all-replays');
  const countPill = document.getElementById('nav-replay-count');
  if (countPill) countPill.textContent = String(replays.length);

  playAllBtn.disabled = replays.length === 0;
  playAllBtn.style.opacity = replays.length === 0 ? '0.45' : '1';
  playAllBtn.onclick = () => {
    if (replays.length > 0) onPlayAll(replays);
  };

  if (replays.length === 0) {
    listEl.innerHTML = `
      <div class="replay-row" style="justify-content:center;padding:34px;text-align:center">
        <div>
          <div style="font-size:32px;margin-bottom:8px">🎥</div>
          <div style="font-weight:800;font-size:16px">No Saved Goal Replays Yet</div>
          <div class="muted" style="margin-top:4px">Score a goal in a Career Match or the Curve Lab, and click "Save Replay" to build your unlimited highlight reel!</div>
        </div>
      </div>
    `;
    return;
  }

  listEl.innerHTML = replays.map((rep, idx) => {
    const m = rep.meta || {};
    const dateStr = new Date(rep.createdAt).toLocaleDateString();
    return `
      <div class="replay-row" data-id="${rep.id}">
        <div class="replay-order-num">#${idx + 1}</div>
        <div class="replay-info">
          <div class="replay-name-title">${escapeHtml(rep.name)}</div>
          <div class="replay-meta">
            ${escapeHtml(m.matchLabel || 'Match Goal')} • ${m.minute ? m.minute + "'" : ''} • ${m.speedKmh || 95} km/h • Curve: ${m.curveMeters || '0.0'}m • Saved ${dateStr}
          </div>
        </div>
        <div class="replay-row-actions">
          <button class="btn primary sm rep-play-btn">▶ Play</button>
          <button class="btn secondary sm rep-rename-btn">✏️ Rename</button>
          <button class="btn danger sm rep-del-btn">🗑</button>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.replay-row').forEach((row, idx) => {
    const rep = replays[idx];
    row.querySelector('.rep-play-btn').addEventListener('click', () => onPlaySingle(rep));
    row.querySelector('.rep-rename-btn').addEventListener('click', () => {
      const nextName = prompt('Rename saved replay:', rep.name);
      if (nextName !== null && nextName.trim()) {
        onRename(rep.id, nextName.trim());
      }
    });
    row.querySelector('.rep-del-btn').addEventListener('click', () => {
      if (confirm(`Delete replay "${rep.name}"?`)) {
        onDelete(rep.id);
      }
    });
  });
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
