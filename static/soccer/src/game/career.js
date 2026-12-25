import { COMPETITIONS, getAllClubs, getClubById, getDivision, LEAGUES, NATIONAL_TEAMS } from '../data/clubs.js';
import { defaultAppearance } from '../engine/character.js';

// Full Career Mode Engine:
// - Domestic Leagues (England, Spain, Italy, Germany, France) with full 3-division pyramids
// - UEFA Champions League, UEFA Europa League, UEFA Conference League
// - FIFA World Cup (every 4-year cycle, starting Season 2 so players reach it quickly!)
// - Contracts with Base Wage, Goal Bonus, Assist Bonus + End-of-Season Transfer Offers

export function createNewCareer(appearance, leagueId = 'england', startDivision = 3, chosenClubId = null) {
  const div = getDivision(leagueId, startDivision) || LEAGUES.england.divisions[2];
  const club = (chosenClubId && div.clubs.find((c) => c.id === chosenClubId)) || div.clubs[0];

  const initialContract = makeContract(club, 66);

  const state = {
    appearance: { ...defaultAppearance(), ...appearance },
    season: 1,
    year: 2026,
    leagueId: club.leagueId,
    divisionTier: club.division,
    clubId: club.id,
    contract: initialContract,
    bankBalance: 15000,
    playerRating: startDivision === 1 ? 78 : startDivision === 2 ? 71 : 65,
    careerStats: {
      matches: 0,
      goals: 0,
      assists: 0,
      trophies: [],
    },
    seasonStats: {
      matches: 0,
      goals: 0,
      assists: 0,
      earnings: 0,
    },
    europeanComp: startDivision === 1 ? getInitialEuropeanComp(club) : null,
    // Persistent league membership map so promotions/relegations carry over between seasons!
    leagueTables: initAllLeagueMemberships(),
    table: [],
    fixtures: [],
    currentFixtureIdx: 0,
    phase: 'season', // 'season' | 'end_of_season' | 'transfers'
    pendingOffers: [],
    lastSeasonSummary: null,
  };

  buildSeasonSchedule(state);
  return state;
}

function getInitialEuropeanComp(club) {
  if (club.division !== 1) return null;
  if (club.rating >= 86) return 'UCL';
  if (club.rating >= 82) return 'UEL';
  if (club.rating >= 80) return 'UECL';
  return null;
}

function initAllLeagueMemberships() {
  const map = {};
  for (const [lid, league] of Object.entries(LEAGUES)) {
    map[lid] = {
      1: league.divisions[0].clubs.map((c) => c.id),
      2: league.divisions[1].clubs.map((c) => c.id),
      3: league.divisions[2].clubs.map((c) => c.id),
    };
  }
  return map;
}

export function makeContract(club, playerRating = 70) {
  const tierMult = club.division === 1 ? 1.0 : club.division === 2 ? 0.28 : 0.08;
  const ratingFactor = Math.max(0.6, (club.rating - 50) / 38) * Math.max(0.7, (playerRating - 52) / 30);
  const baseWage = Math.round((45000 + 2600000 * tierMult * ratingFactor) / 5000) * 5000;
  const goalBonus = Math.round((1500 + 42000 * tierMult * ratingFactor) / 500) * 500;
  const assistBonus = Math.round((1000 + 28000 * tierMult * ratingFactor) / 500) * 500;
  return {
    clubId: club.id,
    clubName: club.name,
    leagueId: club.leagueId,
    division: club.division,
    baseWage,
    goalBonus,
    assistBonus,
    years: Math.random() > 0.45 ? 2 : 1,
  };
}

export function buildSeasonSchedule(state) {
  const clubIds = state.leagueTables[state.leagueId][state.divisionTier];
  state.table = clubIds.map((id) => ({
    clubId: id,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    gf: 0,
    ga: 0,
    pts: 0,
  }));

  const opponents = clubIds.filter((id) => id !== state.clubId);
  // Shuffle opponents for 9 league fixtures (every rival in the 10-team division)
  for (let i = opponents.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [opponents[i], opponents[j]] = [opponents[j], opponents[i]];
  }

  const divInfo = getDivision(state.leagueId, state.divisionTier);
  const compName = divInfo ? divInfo.name : `Division ${state.divisionTier}`;

  const fixtures = [];
  const euroOpponents = pickEuropeanOpponents(state.clubId, state.europeanComp);

  for (let i = 0; i < opponents.length; i++) {
    fixtures.push({
      id: `lg_${state.season}_${i}`,
      kind: 'league',
      competitionId: 'LEAGUE',
      competitionName: compName,
      roundLabel: `Matchday ${i + 1}`,
      opponentId: opponents[i],
      isHome: i % 2 === 0,
      timeOfDay: i % 3 === 0 ? 'afternoon' : i % 3 === 1 ? 'sunset' : 'night',
      played: false,
      result: null,
    });

    // Interleave European Knockout fixtures (QF after MD3, SF after MD6, Final after MD8)
    if (state.europeanComp && (i === 2 || i === 5 || i === 7)) {
      const stageIdx = i === 2 ? 0 : i === 5 ? 1 : 2;
      const stageName = stageIdx === 0 ? 'Quarter-Final' : stageIdx === 1 ? 'Semi-Final' : 'FINAL';
      const comp = COMPETITIONS[state.europeanComp];
      fixtures.push({
        id: `eu_${state.season}_${stageIdx}`,
        kind: 'europe',
        competitionId: comp.id,
        competitionName: comp.name,
        roundLabel: stageName,
        opponentId: euroOpponents[stageIdx],
        isHome: stageIdx !== 1,
        timeOfDay: 'night',
        played: false,
        eliminated: false,
        result: null,
      });
    }
  }

  // FIFA World Cup at end of Season 2, 6, 10... (4-year cycle!)
  if (state.season % 4 === 2) {
    const wcRivals = pickWorldCupOpponents(state.appearance.nationalityId);
    const stages = ['Group Stage', 'Semi-Final', 'WORLD CUP FINAL'];
    stages.forEach((stage, idx) => {
      fixtures.push({
        id: `wc_${state.season}_${idx}`,
        kind: 'worldcup',
        competitionId: 'WC',
        competitionName: COMPETITIONS.WC.name,
        roundLabel: stage,
        opponentId: wcRivals[idx],
        isHome: true,
        timeOfDay: idx === 2 ? 'night' : 'sunset',
        played: false,
        eliminated: false,
        result: null,
      });
    });
  }

  state.fixtures = fixtures;
  state.currentFixtureIdx = 0;
  state.seasonStats = { matches: 0, goals: 0, assists: 0, earnings: 0 };
  state.phase = 'season';
}

function pickEuropeanOpponents(playerClubId, compId) {
  if (!compId) return [];
  const allD1 = getAllClubs().filter((c) => c.division === 1 && c.id !== playerClubId);
  let pool;
  if (compId === 'UCL') pool = allD1.filter((c) => c.rating >= 84);
  else if (compId === 'UEL') pool = allD1.filter((c) => c.rating >= 80 && c.rating <= 87);
  else pool = allD1.filter((c) => c.rating >= 77 && c.rating <= 83);
  if (pool.length < 3) pool = allD1;
  const copy = [...pool].sort(() => Math.random() - 0.5);
  return copy.slice(0, 3).map((c) => c.id);
}

function pickWorldCupOpponents(playerNatId) {
  const pool = NATIONAL_TEAMS.filter((t) => t.id !== playerNatId).sort(() => Math.random() - 0.5);
  return pool.slice(0, 3).map((t) => t.id);
}

export function getNextPlayableFixture(state) {
  while (state.currentFixtureIdx < state.fixtures.length) {
    const f = state.fixtures[state.currentFixtureIdx];
    if (!f.played && !f.eliminated) return f;
    state.currentFixtureIdx++;
  }
  return null;
}

// Record a completed match, update league table, pay bonuses, progress cups/World Cup!
export function recordMatchOutcome(state, fixture, { playerGoals, playerAssists, teamScore, oppScore }) {
  fixture.played = true;
  fixture.result = { teamScore, oppScore, playerGoals, playerAssists };

  // Stats & earnings (Goal Bonus + Assist Bonus + Match slice of Base Wage!)
  state.careerStats.matches++;
  state.careerStats.goals += playerGoals;
  state.careerStats.assists += playerAssists;
  state.seasonStats.matches++;
  state.seasonStats.goals += playerGoals;
  state.seasonStats.assists += playerAssists;

  const wageSlice = Math.round(state.contract.baseWage / 10);
  const goalPay = playerGoals * state.contract.goalBonus;
  const assistPay = playerAssists * state.contract.assistBonus;
  const matchPay = wageSlice + goalPay + assistPay;
  state.bankBalance += matchPay;
  state.seasonStats.earnings += matchPay;

  // Player rating growth based on performance
  const delta = playerGoals * 0.55 + playerAssists * 0.4 + (teamScore > oppScore ? 0.3 : -0.1);
  state.playerRating = Math.min(96, Math.max(60, Number((state.playerRating + delta).toFixed(1))));

  const won = teamScore > oppScore;
  const drew = teamScore === oppScore;

  // League table update + simulate other AI matches in the division!
  if (fixture.kind === 'league') {
    applyTableResult(state.table, state.clubId, fixture.opponentId, teamScore, oppScore);
    simulateOtherDivisionMatches(state.table, state.clubId, fixture.opponentId);
    sortLeagueTable(state.table);
  }

  // European knockout progression
  if (fixture.kind === 'europe') {
    if (!won) {
      // Knocked out if lost (if drew, penalty shootout coin flip slightly favoring higher rating!)
      const lostTie = !drew || Math.random() > 0.5;
      if (lostTie) {
        fixture.result.penNote = drew ? 'Lost on Penalties' : null;
        for (const f of state.fixtures) {
          if (f.kind === 'europe' && !f.played) f.eliminated = true;
        }
      } else {
        fixture.result.penNote = 'Won on Penalties!';
        if (fixture.roundLabel === 'FINAL') {
          state.careerStats.trophies.push(`${state.year + 1} ${fixture.competitionName}`);
        }
      }
    } else if (fixture.roundLabel === 'FINAL') {
      state.careerStats.trophies.push(`${state.year + 1} ${fixture.competitionName}`);
    }
  }

  // FIFA World Cup progression
  if (fixture.kind === 'worldcup') {
    if (!won && (!drew || Math.random() > 0.52)) {
      fixture.result.penNote = drew ? 'Lost on Penalties' : null;
      for (const f of state.fixtures) {
        if (f.kind === 'worldcup' && !f.played) f.eliminated = true;
      }
    } else {
      if (drew) fixture.result.penNote = 'Won on Penalties!';
      if (fixture.roundLabel === 'WORLD CUP FINAL') {
        state.careerStats.trophies.push(`${state.year + 1} FIFA World Cup 🏆`);
      }
    }
  }

  state.currentFixtureIdx++;
  const next = getNextPlayableFixture(state);
  if (!next) {
    concludeSeason(state);
  }
  return { matchPay, wageSlice, goalPay, assistPay, seasonEnded: !next };
}

function applyTableResult(table, homeId, awayId, hg, ag) {
  const h = table.find((r) => r.clubId === homeId);
  const a = table.find((r) => r.clubId === awayId);
  if (!h || !a) return;
  h.played++; a.played++;
  h.gf += hg; h.ga += ag;
  a.gf += ag; a.ga += hg;
  if (hg > ag) { h.won++; h.pts += 3; a.lost++; }
  else if (ag > hg) { a.won++; a.pts += 3; h.lost++; }
  else { h.drawn++; a.drawn++; h.pts += 1; a.pts += 1; }
}

function simulateOtherDivisionMatches(table, skipA, skipB) {
  const others = table.filter((r) => r.clubId !== skipA && r.clubId !== skipB);
  const shuffled = [...others].sort(() => Math.random() - 0.5);
  for (let i = 0; i + 1 < shuffled.length; i += 2) {
    const c1 = getClubById(shuffled[i].clubId);
    const c2 = getClubById(shuffled[i + 1].clubId);
    const diff = ((c1?.rating || 70) - (c2?.rating || 70)) / 12;
    const g1 = Math.max(0, Math.round(1.2 + diff * 0.45 + (Math.random() - 0.45) * 2.2));
    const g2 = Math.max(0, Math.round(1.1 - diff * 0.45 + (Math.random() - 0.45) * 2.2));
    applyTableResult(table, shuffled[i].clubId, shuffled[i + 1].clubId, g1, g2);
  }
}

export function sortLeagueTable(table) {
  table.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    const gdA = a.gf - a.ga;
    const gdB = b.gf - b.ga;
    if (gdB !== gdA) return gdB - gdA;
    return b.gf - a.gf;
  });
}

// End-of-season resolution: Champions, Promotion/Relegation, European Qualification, and Transfer Offers!
function concludeSeason(state) {
  sortLeagueTable(state.table);
  const pos = state.table.findIndex((r) => r.clubId === state.clubId) + 1;
  const divInfo = getDivision(state.leagueId, state.divisionTier);

  let outcomeHeadline = `Finished #${pos} in ${divInfo.name}`;
  let promoted = false;
  let relegated = false;
  let nextEuro = null;

  if (pos === 1) {
    state.careerStats.trophies.push(`${state.year + 1} ${divInfo.name} Champions`);
    outcomeHeadline = `CHAMPIONS of ${divInfo.name}! 🏆`;
  }

  // Apply Promotion & Relegation in player's league pyramid!
  const lid = state.leagueId;
  const topTwo = state.table.slice(0, 2).map((r) => r.clubId);
  const bottomTwo = state.table.slice(-2).map((r) => r.clubId);

  if (state.divisionTier > 1 && topTwo.includes(state.clubId)) {
    promoted = true;
    outcomeHeadline += ` — Promoted to Division ${state.divisionTier - 1}!`;
  }
  if (state.divisionTier < 3 && bottomTwo.includes(state.clubId)) {
    relegated = true;
    outcomeHeadline += ` — Relegated to Division ${state.divisionTier + 1}`;
  }

  // Swap top 2 / bottom 2 in the persistent leagueTables map
  if (state.divisionTier === 3) {
    const d2 = state.leagueTables[lid][2];
    const d3 = state.leagueTables[lid][3];
    const d2Down = d2.slice(-2);
    const d3Up = topTwo;
    state.leagueTables[lid][2] = [...d2.filter((id) => !d2Down.includes(id)), ...d3Up];
    state.leagueTables[lid][3] = [...d3.filter((id) => !d3Up.includes(id)), ...d2Down];
  } else if (state.divisionTier === 2) {
    const d1 = state.leagueTables[lid][1];
    const d2 = state.leagueTables[lid][2];
    const d3 = state.leagueTables[lid][3];
    const d1Down = d1.slice(-2);
    const d2Up = topTwo;
    const d2Down = bottomTwo;
    const d3Up = d3.slice(0, 2);
    state.leagueTables[lid][1] = [...d1.filter((id) => !d1Down.includes(id)), ...d2Up];
    state.leagueTables[lid][2] = [
      ...d2.filter((id) => !d2Up.includes(id) && !d2Down.includes(id)),
      ...d1Down,
      ...d3Up,
    ];
    state.leagueTables[lid][3] = [...d3.filter((id) => !d3Up.includes(id)), ...d2Down];
  } else if (state.divisionTier === 1) {
    const d1 = state.leagueTables[lid][1];
    const d2 = state.leagueTables[lid][2];
    const d1Down = bottomTwo;
    const d2Up = d2.slice(0, 2);
    state.leagueTables[lid][1] = [...d1.filter((id) => !d1Down.includes(id)), ...d2Up];
    state.leagueTables[lid][2] = [...d2.filter((id) => !d2Up.includes(id)), ...d1Down];

    if (pos <= 2) nextEuro = 'UCL';
    else if (pos <= 4) nextEuro = 'UEL';
    else if (pos === 5) nextEuro = 'UECL';
  }

  const newCurrentDiv = promoted ? state.divisionTier - 1 : relegated ? state.divisionTier + 1 : state.divisionTier;

  // Generate Transfer Offers (Renewal at current club + 3-4 rival/higher-tier real clubs!)
  const offers = generateTransferOffers(state, newCurrentDiv, nextEuro);

  state.lastSeasonSummary = {
    season: state.season,
    yearLabel: `${state.year}/${String(state.year + 1).slice(-2)}`,
    position: pos,
    headline: outcomeHeadline,
    promoted,
    relegated,
    nextEuro,
    goals: state.seasonStats.goals,
    assists: state.seasonStats.assists,
    earnings: state.seasonStats.earnings,
    divisionName: divInfo.name,
  };
  state.pendingOffers = offers;
  state.phase = 'transfers';
}

function generateTransferOffers(state, currentClubNextDiv, currentClubEuro) {
  const currentClub = getClubById(state.clubId);
  const offers = [];

  // 1. Contract Renewal from Current Club
  const renewal = makeContract({ ...currentClub, division: currentClubNextDiv }, state.playerRating);
  offers.push({
    ...renewal,
    isRenewal: true,
    euroComp: currentClubEuro,
    pitch: currentClubNextDiv < state.divisionTier
      ? 'Stay & lead our promoted squad!'
      : 'Improved terms to keep our star player.',
  });

  // Compute target club rating band based on player performance
  const perfBoost = state.seasonStats.goals * 0.9 + state.seasonStats.assists * 0.7;
  const maxTargetRating = Math.min(92, Math.round(state.playerRating + 6 + perfBoost * 0.45));
  const minTargetRating = Math.max(60, Math.round(state.playerRating - 5));

  // Build candidate pool across ALL leagues (preferring step-up clubs!)
  const allClubs = getAllClubs().filter((c) => c.id !== state.clubId);
  const desiredDiv = state.divisionTier === 3
    ? (state.seasonStats.goals >= 4 ? [2, 1] : [2, 3])
    : state.divisionTier === 2
      ? (state.seasonStats.goals >= 4 ? [1, 2] : [2, 1])
      : [1];

  let candidates = allClubs.filter(
    (c) => desiredDiv.includes(c.division) && c.rating >= minTargetRating && c.rating <= maxTargetRating + 6
  );
  if (candidates.length < 4) {
    candidates = allClubs.filter((c) => desiredDiv.includes(c.division));
  }

  const shuffled = [...candidates].sort(() => Math.random() - 0.5).slice(0, 4);
  for (const club of shuffled) {
    // Determine actual current tier from leagueTables
    let actualTier = club.division;
    const lt = state.leagueTables[club.leagueId];
    if (lt) {
      if (lt[1].includes(club.id)) actualTier = 1;
      else if (lt[2].includes(club.id)) actualTier = 2;
      else actualTier = 3;
    }
    const contract = makeContract({ ...club, division: actualTier }, state.playerRating + 2);
    const euro = actualTier === 1 ? getInitialEuropeanComp(club) : null;
    offers.push({
      ...contract,
      isRenewal: false,
      euroComp: euro,
      pitch: euro === 'UCL'
        ? 'UEFA Champions League football awaits!'
        : actualTier < state.divisionTier
          ? `Step up to ${getDivision(club.leagueId, actualTier).name}!`
          : `Key attacking role in ${LEAGUES[club.leagueId].country}.`,
    });
  }

  return offers;
}

export function acceptContractOffer(state, offerIndex) {
  const offer = state.pendingOffers[offerIndex];
  if (!offer) return;

  state.clubId = offer.clubId;
  state.leagueId = offer.leagueId;
  state.divisionTier = offer.division;
  state.europeanComp = offer.euroComp || null;
  state.contract = {
    clubId: offer.clubId,
    clubName: offer.clubName,
    leagueId: offer.leagueId,
    division: offer.division,
    baseWage: offer.baseWage,
    goalBonus: offer.goalBonus,
    assistBonus: offer.assistBonus,
    years: offer.years,
  };

  state.season++;
  state.year++;
  state.pendingOffers = [];
  buildSeasonSchedule(state);
}

export function formatMoney(amount) {
  if (amount >= 1000000) return `€${(amount / 1000000).toFixed(2)}M`;
  if (amount >= 1000) return `€${Math.round(amount / 1000).toLocaleString()}k`;
  return `€${Math.round(amount).toLocaleString()}`;
}
