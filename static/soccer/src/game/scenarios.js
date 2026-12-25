import * as THREE from 'three';
import { GOAL_Z } from '../engine/netPhysics.js';
import { BALL_RADIUS } from '../engine/ballPhysics.js';

// Generates rich, populated Mini Soccer Star-style football attacking scenarios:
// Focuses heavily on BUILD-UP PLAY, DRIBBLING, and MULTI-PASS TEAM COMBINATIONS
// with 3-4 teammates making dynamic runs and 4-6 opponent defenders + goalkeeper!

function rand(min, max) {
  return min + Math.random() * (max - min);
}

// Build a structured opponent backline + midfield press relative to ballZ
function makeBacklineDefenders(ballX, ballZ, count = 5) {
  const lineZ = Math.max(GOAL_Z + 8.5, Math.min(ballZ - 9.5, GOAL_Z + 17.5));
  const defs = [
    { x: -11.5 + rand(-1.5, 1.5), z: lineZ + rand(-1, 1.5), isWall: false, role: 'LB' },
    { x: -3.6 + rand(-1.0, 1.0), z: lineZ + rand(-1.2, 0.8), isWall: false, role: 'CB' },
    { x: 3.8 + rand(-1.0, 1.0), z: lineZ + rand(-1.2, 0.8), isWall: false, role: 'CB' },
    { x: 11.5 + rand(-1.5, 1.5), z: lineZ + rand(-1, 1.5), isWall: false, role: 'RB' },
  ];
  if (count >= 5) {
    // Pressing central defensive midfielder ahead of the backline
    defs.push({
      x: ballX * 0.55 + rand(-2.5, 2.5),
      z: Math.min(ballZ - 4.8, lineZ + 6.5),
      isWall: false,
      role: 'CDM',
    });
  }
  if (count >= 6) {
    defs.push({
      x: -ballX * 0.45 + rand(-3, 3),
      z: Math.min(ballZ - 3.2, lineZ + 8.2),
      isWall: false,
      role: 'CM',
    });
  }
  return defs;
}

export function generateMatchScenarios(opponentRating = 72, count = 5) {
  // Prioritize Build-Up Play, Dribbling & Multi-Teammate Attacks over direct stationary shots!
  const buildUpPool = ['buildup_midfield', 'wing_dribble', 'assist_pass', 'edge_buildup'];
  const specialtyPool = ['free_kick', 'volley_cross', 'one_on_one'];
  const chosenSpec = specialtyPool[Math.floor(Math.random() * specialtyPool.length)];

  const selected = [...buildUpPool, chosenSpec];
  // Shuffle order
  for (let i = selected.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [selected[i], selected[j]] = [selected[j], selected[i]];
  }
  const finalList = selected.slice(0, count);

  const minutes = [];
  let m = Math.floor(rand(6, 15));
  for (let i = 0; i < count; i++) {
    minutes.push(Math.min(90, m));
    m += Math.floor(rand(13, 19));
  }

  return finalList.map((type, idx) => buildScenario(type, minutes[idx], opponentRating));
}

export function buildScenario(type, minute, opponentRating = 72) {
  const gkSkill = Math.max(0.35, Math.min(0.95, (opponentRating - 48) / 48));

  // 1. Midfield Build-Up Play (40m from goal — 3 teammates + 6 defenders!)
  if (type === 'buildup_midfield') {
    const bx = rand(-6.5, 6.5);
    const bz = GOAL_Z + rand(36, 43);
    return {
      type: 'buildup_midfield',
      title: 'Midfield Build-Up',
      hint: 'Click grass or use WASD to dribble, or pull back to pass to any teammate!',
      minute,
      allowDribble: true,
      isAssistChance: false,
      isMovingBall: false,
      ballPos: new THREE.Vector3(bx, BALL_RADIUS, bz),
      gkPos: new THREE.Vector3(0, 0, GOAL_Z + 1.8),
      gkSkill,
      defenders: makeBacklineDefenders(bx, bz, 6),
      teammates: [
        { role: 'ST', number: 9, startX: rand(-2, 2), startZ: bz - 14, targetX: rand(-3, 3), targetZ: GOAL_Z + 11.5 },
        { role: 'LW', number: 11, startX: -15.5, startZ: bz - 8.5, targetX: -12.5, targetZ: GOAL_Z + 14.5 },
        { role: 'RW', number: 7, startX: 15.5, startZ: bz - 9.0, targetX: 12.5, targetZ: GOAL_Z + 14.0 },
        { role: 'CM', number: 8, startX: bx > 0 ? -8.5 : 8.5, startZ: bz - 2.5, targetX: bx > 0 ? -6.0 : 6.0, targetZ: GOAL_Z + 22.0 },
      ],
      suggestedContact: { cx: 0, cy: 0.1 },
    };
  }

  // 2. Wing Dribble & Cross / Cut-Inside Counter-Attack
  if (type === 'wing_dribble') {
    const side = Math.random() > 0.5 ? 1 : -1;
    const bx = side * rand(15.0, 21.0);
    const bz = GOAL_Z + rand(30, 37);
    return {
      type: 'wing_dribble',
      title: 'Wing Counter-Attack',
      hint: 'Dribble down the flank past the fullback, cut inside, or cross to your strikers!',
      minute,
      allowDribble: true,
      isAssistChance: false,
      isMovingBall: false,
      ballPos: new THREE.Vector3(bx, BALL_RADIUS, bz),
      gkPos: new THREE.Vector3(side * 1.4, 0, GOAL_Z + 1.6),
      gkSkill,
      defenders: [
        // Fullback directly facing you on the wing!
        { x: bx - side * 2.2, z: bz - 6.8, isWall: false, role: 'FB' },
        { x: side * 3.5, z: GOAL_Z + 13.5, isWall: false, role: 'CB' },
        { x: -side * 3.8, z: GOAL_Z + 13.0, isWall: false, role: 'CB' },
        { x: -side * 11.0, z: GOAL_Z + 15.0, isWall: false, role: 'FB' },
        { x: side * 6.5, z: bz - 11.5, isWall: false, role: 'CDM' },
      ],
      teammates: [
        { role: 'ST', number: 9, startX: side * 1.5, startZ: bz - 11.0, targetX: side * 1.0, targetZ: GOAL_Z + 9.5 },
        { role: 'FW', number: 11, startX: -side * 9.5, startZ: bz - 9.5, targetX: -side * 5.2, targetZ: GOAL_Z + 10.5 },
        { role: 'CAM', number: 8, startX: side * 5.5, startZ: bz - 4.0, targetX: side * 4.5, targetZ: GOAL_Z + 19.0 },
      ],
      suggestedContact: { cx: side > 0 ? 0.45 : -0.45, cy: -0.25 },
    };
  }

  // 3. Through-Ball Counter-Attack (Split the Defense!)
  if (type === 'assist_pass') {
    const side = Math.random() > 0.5 ? 1 : -1;
    const bx = side * rand(5.5, 11.0);
    const bz = GOAL_Z + rand(28.0, 34.0);
    return {
      type: 'assist_pass',
      title: 'Counter-Attack — Split the Line',
      hint: 'Dribble to draw defenders, then thread a through ball to your sprinting strikers!',
      minute,
      allowDribble: true,
      isAssistChance: true,
      isMovingBall: false,
      ballPos: new THREE.Vector3(bx, BALL_RADIUS, bz),
      gkPos: new THREE.Vector3(0, 0, GOAL_Z + 2.0),
      gkSkill: gkSkill * 0.85,
      defenders: makeBacklineDefenders(bx, bz, 5),
      teammates: [
        { role: 'ST', number: 9, startX: -side * 2.5, startZ: bz - 9.0, targetX: -side * 3.0, targetZ: GOAL_Z + 9.5 },
        { role: 'WG', number: 11, startX: -side * 14.0, startZ: bz - 6.0, targetX: -side * 10.0, targetZ: GOAL_Z + 12.0 },
        { role: 'CM', number: 8, startX: side * 12.5, startZ: bz - 7.5, targetX: side * 9.5, targetZ: GOAL_Z + 15.0 },
      ],
      suggestedContact: { cx: side > 0 ? 0.35 : -0.35, cy: 0.05 },
    };
  }

  // 4. Final-Third Combination / 1-2 Give-and-Go (23-29m out)
  if (type === 'edge_buildup' || type === 'open_play') {
    const bx = rand(-7.0, 7.0);
    const bz = GOAL_Z + rand(23.5, 29.0);
    return {
      type: 'edge_buildup',
      title: 'Final-Third Attack',
      hint: 'Dribble into space, combine with your teammates, or bend a strike into the corner!',
      minute,
      allowDribble: true,
      isAssistChance: false,
      isMovingBall: false,
      ballPos: new THREE.Vector3(bx, BALL_RADIUS, bz),
      gkPos: new THREE.Vector3(bx * 0.18, 0, GOAL_Z + 1.5),
      gkSkill,
      defenders: makeBacklineDefenders(bx, bz, 5),
      teammates: [
        { role: 'ST', number: 9, startX: bx > 0 ? -4.5 : 4.5, startZ: bz - 8.5, targetX: bx > 0 ? -3.2 : 3.2, targetZ: GOAL_Z + 10.0 },
        { role: 'LW', number: 11, startX: -14.5, startZ: bz - 5.5, targetX: -11.0, targetZ: GOAL_Z + 12.5 },
        { role: 'RW', number: 7, startX: 14.5, startZ: bz - 5.5, targetX: 11.0, targetZ: GOAL_Z + 12.5 },
      ],
      suggestedContact: { cx: bx > 1.5 ? 0.45 : bx < -1.5 ? -0.45 : 0, cy: -0.15 },
    };
  }

  // 5. Free Kick with 4-Man Wall & Attackers Crashing the Box
  if (type === 'free_kick') {
    const side = Math.random() > 0.5 ? 1 : -1;
    const bx = side * rand(3.5, 7.5);
    const bz = GOAL_Z + rand(20.5, 25.0);
    const dirToGoal = new THREE.Vector3(-bx, 0, GOAL_Z - bz).normalize();
    const wallCenter = new THREE.Vector3(bx, 0, bz).addScaledVector(dirToGoal, 8.9);
    const perp = new THREE.Vector3(-dirToGoal.z, 0, dirToGoal.x);
    const wall = [-0.93, -0.31, 0.31, 0.93].map((offset) => ({
      x: wallCenter.x + perp.x * offset,
      z: wallCenter.z + perp.z * offset,
      isWall: true,
      role: 'WALL',
    }));
    const markers = [
      { x: -side * 5.2, z: GOAL_Z + 11.5, isWall: false, role: 'CB' },
      { x: side * 2.5, z: GOAL_Z + 10.5, isWall: false, role: 'CB' },
    ];

    return {
      type: 'free_kick',
      title: 'Free Kick — Bend or Lay Off',
      hint: 'Curl it around the 4-man wall or slip a pass to a teammate!',
      minute,
      allowDribble: false,
      isAssistChance: false,
      isMovingBall: false,
      ballPos: new THREE.Vector3(bx, BALL_RADIUS, bz),
      gkPos: new THREE.Vector3(-side * 1.4, 0, GOAL_Z + 1.2),
      gkSkill,
      defenders: [...wall, ...markers],
      teammates: [
        { role: 'ST', number: 9, startX: -side * 5.8, startZ: GOAL_Z + 13.5, targetX: -side * 4.2, targetZ: GOAL_Z + 9.0 },
        { role: 'CAM', number: 8, startX: bx - side * 5.0, startZ: bz - 2.0, targetX: bx - side * 5.5, targetZ: bz - 6.0 },
      ],
      suggestedContact: { cx: side > 0 ? 0.72 : -0.72, cy: -0.22 },
    };
  }

  // 6. 1-on-1 Breakaway (with chasing defenders & supporting teammate!)
  if (type === 'one_on_one') {
    const bx = rand(-4.0, 4.0);
    const bz = GOAL_Z + rand(18.5, 22.5);
    return {
      type: 'one_on_one',
      title: '1-on-1 Breakaway',
      hint: 'Dribble around the keeper, loft a bottom-ball lob, or square it for a tap-in!',
      minute,
      allowDribble: true,
      isAssistChance: false,
      isMovingBall: false,
      ballPos: new THREE.Vector3(bx, BALL_RADIUS, bz),
      gkPos: new THREE.Vector3(bx * 0.4, 0, GOAL_Z + 6.4),
      gkSkill,
      defenders: [
        { x: bx - 4.2, z: bz + 3.2, isWall: false, role: 'CB' },
        { x: bx + 4.4, z: bz + 3.8, isWall: false, role: 'CB' },
        { x: -bx * 0.8, z: bz + 6.5, isWall: false, role: 'RB' },
      ],
      teammates: [
        { role: 'ST', number: 9, startX: bx > 0 ? -7.5 : 7.5, startZ: bz + 1.0, targetX: bx > 0 ? -5.5 : 5.5, targetZ: GOAL_Z + 9.5 },
      ],
      suggestedContact: { cx: 0, cy: -0.74 },
    };
  }

  // 7. Crossing Volley / Rebound Half-Volley (with populated penalty box!)
  const isRebound = type === 'rebound_volley';
  const fromSide = Math.random() > 0.5 ? 1 : -1;
  const strikeX = rand(-3.0, 3.0);
  const strikeZ = GOAL_Z + rand(14.0, 18.0);
  return {
    type: isRebound ? 'rebound_volley' : 'volley_cross',
    title: isRebound ? 'Loose Rebound Volley' : 'Whipping Cross Volley',
    hint: 'Pull back to aim, then tap the ball inside the green Sweet Spot!',
    minute,
    allowDribble: false,
    isAssistChance: false,
    isMovingBall: true,
    ballPos: new THREE.Vector3(strikeX, isRebound ? 0.68 : 1.02, strikeZ),
    movingPath: {
      start: new THREE.Vector3(strikeX + fromSide * 10, 2.2, strikeZ - 2),
      peakY: 2.7,
      bounceMode: isRebound,
      strike: new THREE.Vector3(strikeX, isRebound ? 0.68 : 1.02, strikeZ),
      end: new THREE.Vector3(strikeX - fromSide * 9, 0.35, strikeZ + 1.5),
      duration: 3.1,
      sweetMin: 0.43,
      sweetMax: 0.59,
    },
    gkPos: new THREE.Vector3(fromSide * 1.0, 0, GOAL_Z + 1.6),
    gkSkill,
    defenders: [
      { x: strikeX - fromSide * 3.5, z: strikeZ - 2.6, isWall: false, role: 'CB' },
      { x: strikeX + fromSide * 4.2, z: strikeZ - 3.2, isWall: false, role: 'CB' },
      { x: -strikeX * 0.5, z: strikeZ + 4.0, isWall: false, role: 'CDM' },
    ],
    teammates: [
      { role: 'WG', number: 11, startX: strikeX + fromSide * 14, startZ: strikeZ - 1.5, targetX: strikeX + fromSide * 12, targetZ: strikeZ - 2.0 },
      { role: 'ST', number: 9, startX: strikeX - fromSide * 5.2, startZ: strikeZ - 1.0, targetX: strikeX - fromSide * 4.5, targetZ: GOAL_Z + 9.5 },
    ],
    suggestedContact: { cx: 0, cy: isRebound ? 0.22 : 0.08 },
  };
}

export function evalMovingBallPos(path, u) {
  const t = Math.max(0, Math.min(1, u));
  const strikeT = 0.51;
  if (t <= strikeT) {
    const k = t / strikeT;
    const x = THREE.MathUtils.lerp(path.start.x, path.strike.x, k);
    const z = THREE.MathUtils.lerp(path.start.z, path.strike.z, k);
    const y = THREE.MathUtils.lerp(path.start.y, path.strike.y, k) + Math.sin(k * Math.PI) * 0.55;
    return new THREE.Vector3(x, Math.max(BALL_RADIUS, y), z);
  }
  const k = (t - strikeT) / (1 - strikeT);
  return new THREE.Vector3(
    THREE.MathUtils.lerp(path.strike.x, path.end.x, k),
    Math.max(BALL_RADIUS, THREE.MathUtils.lerp(path.strike.y, path.end.y, k)),
    THREE.MathUtils.lerp(path.strike.z, path.end.z, k)
  );
}
