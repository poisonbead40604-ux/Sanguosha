import * as THREE from 'three';
import { createFabricBumpMap, createFaceTexture, createJerseyTextures } from './textures.js';

export const SKIN_TONES = [
  { id: 'light', name: 'Fair', hex: '#f4d2b8' },
  { id: 'warm', name: 'Warm Light', hex: '#e5b895' },
  { id: 'olive', name: 'Olive', hex: '#cfa078' },
  { id: 'tan', name: 'Golden Tan', hex: '#b47f56' },
  { id: 'brown', name: 'Rich Brown', hex: '#885636' },
  { id: 'deep', name: 'Deep Ebony', hex: '#553320' },
];

export const HAIR_COLORS = [
  { id: 'black', name: 'Jet Black', hex: '#171717' },
  { id: 'dark_brown', name: 'Dark Brown', hex: '#3b2416' },
  { id: 'chestnut', name: 'Chestnut', hex: '#6f4224' },
  { id: 'blonde', name: 'Blonde', hex: '#d8b25c' },
  { id: 'platinum', name: 'Platinum', hex: '#e2e8f0' },
  { id: 'ginger', name: 'Auburn', hex: '#a6431e' },
  { id: 'blue', name: 'Electric Blue', hex: '#2563eb' },
  { id: 'crimson', name: 'Crimson', hex: '#dc2626' },
];

export const HAIR_STYLES = [
  { id: 'short', name: 'Classic Crop' },
  { id: 'swept', name: 'Swept Fringe' },
  { id: 'spiky', name: 'Spiky Fade' },
  { id: 'afro', name: 'Blocky Afro' },
  { id: 'mohawk', name: 'Mohawk' },
  { id: 'ponytail', name: 'Top Knot / Ponytail' },
  { id: 'bald', name: 'Shaved / Bald' },
];

export const FACIAL_HAIR_OPTIONS = [
  { id: 'none', name: 'Clean Shaven' },
  { id: 'stubble', name: 'Stubble' },
  { id: 'goatee', name: 'Goatee' },
  { id: 'beard', name: 'Short Beard' },
  { id: 'full_beard', name: 'Full Beard' },
];

export function defaultAppearance() {
  return {
    name: 'Alex Morgano',
    nationalityId: 'nat-eng',
    dominantFoot: 'right', // 'left' | 'right'
    jerseyNumber: 10,
    sleeveLength: 'short', // 'short' | 'long'
    sockHeight: 'mid',     // 'low' | 'mid' | 'high'
    gloves: false,
    skinTone: '#e5b895',
    hairStyle: 'swept',
    hairColor: '#3b2416',
    facialHair: 'stubble',
  };
}

// Build a "Low-Poly Realism" blocky soccer player:
// Geometric blocky silhouette + smooth high-res PBR materials, jersey weave bump, crisp face & hair,
// articulated joints for running, left/right kicking, celebrating, and GK diving.
export function createBlockyPlayer(appearance, kit, options = {}) {
  const isGK = Boolean(options.isGK);
  const effectiveKit = isGK
    ? {
        primary: options.gkColor || '#10b981',
        secondary: '#0f172a',
        shorts: '#0f172a',
        short: 'GK',
        pattern: 'solid',
      }
    : kit;

  const app = { ...defaultAppearance(), ...appearance };
  if (isGK) app.gloves = true;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const fabricBump = createFabricBumpMap();
  const jerseyTex = createJerseyTextures(effectiveKit, app.jerseyNumber);

  const skinMat = new THREE.MeshStandardMaterial({
    color: app.skinTone,
    roughness: 0.56,
    metalness: 0.02,
  });

  const faceTex = createFaceTexture(app.skinTone, app.hairColor, app.facialHair);
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.54,
    metalness: 0.02,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: app.hairColor,
    roughness: 0.68,
    metalness: 0.04,
  });

  const jerseySideMat = new THREE.MeshStandardMaterial({
    color: effectiveKit.primary,
    bumpMap: fabricBump,
    bumpScale: 0.014,
    roughness: 0.72,
    metalness: 0.03,
  });

  const jerseyFrontMat = new THREE.MeshStandardMaterial({
    map: jerseyTex.front,
    bumpMap: fabricBump,
    bumpScale: 0.014,
    roughness: 0.72,
    metalness: 0.03,
  });

  const jerseyBackMat = new THREE.MeshStandardMaterial({
    map: jerseyTex.back,
    bumpMap: fabricBump,
    bumpScale: 0.014,
    roughness: 0.72,
    metalness: 0.03,
  });

  const sleeveColor = effectiveKit.pattern === 'sleeves' ? effectiveKit.secondary : effectiveKit.primary;
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: sleeveColor,
    bumpMap: fabricBump,
    bumpScale: 0.012,
    roughness: 0.74,
    metalness: 0.03,
  });

  const shortsMat = new THREE.MeshStandardMaterial({
    color: effectiveKit.shorts || effectiveKit.secondary,
    bumpMap: fabricBump,
    bumpScale: 0.012,
    roughness: 0.76,
    metalness: 0.02,
  });

  const sockMat = new THREE.MeshStandardMaterial({
    color: effectiveKit.primary === '#f8fafc' ? effectiveKit.secondary : effectiveKit.primary,
    bumpMap: fabricBump,
    bumpScale: 0.01,
    roughness: 0.8,
  });

  const gloveMat = new THREE.MeshStandardMaterial({
    color: isGK ? '#f8fafc' : '#1e293b',
    roughness: 0.48,
    metalness: 0.06,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color: isGK ? '#facc15' : '#0f172a',
    roughness: 0.28,
    metalness: 0.18,
  });
  const bootAccentMat = new THREE.MeshStandardMaterial({
    color: effectiveKit.secondary,
    roughness: 0.35,
  });

  const castShadow = (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Total player height ≈ 1.82m (realistic scale vs 2.44m crossbar & 0.22m radius ball!)
  // Pelvis / Hips pivot at y = 0.88
  const hips = new THREE.Group();
  hips.position.y = 0.88;
  body.add(hips);

  // Torso (0.50w x 0.58h x 0.28d) — front is -Z (character faces -Z toward goal!)
  // BoxGeometry material indices: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z (back), 5:-Z (front)
  const torsoGeo = new THREE.BoxGeometry(0.50, 0.58, 0.28);
  const torsoMats = [
    jerseySideMat,
    jerseySideMat,
    jerseySideMat,
    jerseySideMat,
    jerseyBackMat,   // +Z faces camera when player faces goal (-Z)!
    jerseyFrontMat,  // -Z faces forward!
  ];
  const torso = castShadow(new THREE.Mesh(torsoGeo, torsoMats));
  torso.position.y = 0.32;
  hips.add(torso);

  // Pelvis / Shorts waistband block
  const pelvisMesh = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.16, 0.28), shortsMat));
  pelvisMesh.position.y = -0.02;
  hips.add(pelvisMesh);

  // Neck + Head Group
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.64;
  hips.add(headGroup);

  const neck = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.16), skinMat));
  neck.position.y = 0.02;
  headGroup.add(neck);

  // Blocky head (0.35 cube) — front face is -Z (index 5)!
  const headGeo = new THREE.BoxGeometry(0.35, 0.35, 0.35);
  const headMats = [skinMat, skinMat, skinMat, skinMat, skinMat, faceMat];
  const headMesh = castShadow(new THREE.Mesh(headGeo, headMats));
  headMesh.position.y = 0.22;
  headGroup.add(headMesh);

  // 3D sculpted blocky beard protrusion for 'full_beard'
  if (app.facialHair === 'full_beard') {
    const beardBlock = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.365, 0.13, 0.14), hairMat));
    beardBlock.position.set(0, 0.09, -0.14);
    headGroup.add(beardBlock);
  }

  // Hair styles (geometric blocky volumes with smooth shading)
  const hairGroup = new THREE.Group();
  hairGroup.position.y = 0.22;
  headGroup.add(hairGroup);

  if (app.hairStyle !== 'bald') {
    if (app.hairStyle === 'short') {
      hairGroup.add(castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.09, 0.37), hairMat)).translateY(0.18));
      hairGroup.add(castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.10), hairMat)).translateY(0.08).translateZ(0.145));
    } else if (app.hairStyle === 'swept') {
      hairGroup.add(castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.39), hairMat)).translateY(0.19).translateZ(-0.02));
      hairGroup.add(castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.10), hairMat)).translateX(-0.07).translateY(0.15).translateZ(-0.18));
      hairGroup.add(castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.18, 0.12), hairMat)).translateY(0.08).translateZ(0.14));
    } else if (app.hairStyle === 'spiky') {
      hairGroup.add(castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.08, 0.37), hairMat)).translateY(0.17));
      for (let sx = -0.11; sx <= 0.11; sx += 0.11) {
        for (let sz = -0.11; sz <= 0.11; sz += 0.11) {
          const spike = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.08), hairMat));
          spike.position.set(sx, 0.24, sz);
          spike.rotation.z = sx * 0.6;
          hairGroup.add(spike);
        }
      }
    } else if (app.hairStyle === 'afro') {
      const afro = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.30, 0.48), hairMat));
      afro.position.set(0, 0.22, 0.03);
      hairGroup.add(afro);
    } else if (app.hairStyle === 'mohawk') {
      const crest = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.40), hairMat));
      crest.position.set(0, 0.23, 0.0);
      hairGroup.add(crest);
    } else if (app.hairStyle === 'ponytail') {
      hairGroup.add(castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.10, 0.37), hairMat)).translateY(0.18));
      const bun = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.17), hairMat));
      bun.position.set(0, 0.15, 0.24);
      hairGroup.add(bun);
      const tail = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.20, 0.10), hairMat));
      tail.position.set(0, 0.03, 0.29);
      hairGroup.add(tail);
    }
  }

  // Arms (Left & Right) — Short sleeve vs Long sleeve + Gloves On/Off
  const buildArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, 0.56, 0);
    hips.add(pivot);

    if (app.sleeveLength === 'long') {
      const fullSleeve = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.49, 0.17), sleeveMat));
      fullSleeve.position.y = -0.22;
      pivot.add(fullSleeve);
    } else {
      const upperSleeve = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.24, 0.175), sleeveMat));
      upperSleeve.position.y = -0.10;
      pivot.add(upperSleeve);

      const forearm = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.26, 0.15), skinMat));
      forearm.position.y = -0.34;
      pivot.add(forearm);
    }

    const handMat = app.gloves ? gloveMat : skinMat;
    const handSize = app.gloves ? [0.165, 0.14, 0.165] : [0.145, 0.12, 0.145];
    const hand = castShadow(new THREE.Mesh(new THREE.BoxGeometry(...handSize), handMat));
    hand.position.y = -0.52;
    pivot.add(hand);

    return pivot;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Legs (Left & Right) — Low / Mid / High socks + Boots
  const buildLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.135, -0.05, 0);
    hips.add(pivot);

    // Shorts leg
    const shortsLeg = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.28, 0.21), shortsMat));
    shortsLeg.position.y = -0.14;
    pivot.add(shortsLeg);

    // Leg lower segment (y from -0.28 to -0.73 = 0.45m) split between skin & sock depending on sockHeight
    const sockRatio = app.sockHeight === 'low' ? 0.34 : app.sockHeight === 'high' ? 0.88 : 0.62;
    const totalLower = 0.45;
    const sockH = totalLower * sockRatio;
    const skinH = totalLower - sockH;

    if (skinH > 0.01) {
      const calfSkin = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.165, skinH + 0.01, 0.165), skinMat));
      calfSkin.position.y = -0.28 - skinH / 2;
      pivot.add(calfSkin);
    }

    const sockMesh = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.175, sockH + 0.01, 0.175), sockMat));
    sockMesh.position.y = -0.73 + sockH / 2;
    pivot.add(sockMesh);

    // Top sock cuff stripe
    const cuff = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.18), bootAccentMat));
    cuff.position.y = -0.73 + sockH - 0.015;
    pivot.add(cuff);

    // Cleat / Boot (elongated slightly forward along -Z)
    const boot = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.27), bootMat));
    boot.position.set(0, -0.78, -0.045);
    pivot.add(boot);

    return pivot;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Subtle ground contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 16),
    new THREE.MeshBasicMaterial({ color: 0x051508, transparent: true, opacity: 0.36, depthWrite: false })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  root.add(shadowDisc);

  const rig = {
    root,
    body,
    hips,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    dominantFoot: app.dominantFoot,
    animState: 'idle',
    animTime: 0,
    kickProgress: 0,
    diveDir: 0,
  };

  return rig;
}

// Framerate-independent exponential damping for silky-smooth joint transitions
function damp(curr, target, lambda, dt) {
  return THREE.MathUtils.lerp(curr, target, 1 - Math.exp(-lambda * dt));
}

// Smooth procedural animation update for blocky characters (zero snapping between poses!)
export function updatePlayerRig(rig, dt, state = {}) {
  rig.animTime += dt;
  const t = rig.animTime;
  const mode = state.mode || rig.animState || 'idle';
  const blend = mode === 'kick' ? 22 : mode === 'gk_dive' ? 16 : 13;

  // Compute target pose values, then smoothly damp every joint toward them
  let bodyPosY = 0;
  let bodyRotZ = 0;
  let hipsY = 0.88;
  let hipsRotX = 0;
  let hipsRotY = 0;
  let headRotX = 0;
  let lArmX = 0.08, lArmZ = 0.14;
  let rArmX = 0.08, rArmZ = -0.14;
  let lLegX = 0, rLegX = 0;

  if (mode === 'idle') {
    hipsY = 0.88 + Math.sin(t * 2.6) * 0.014;
    lArmX = 0.08 + Math.sin(t * 2.6) * 0.03;
    rArmX = 0.08 - Math.sin(t * 2.6) * 0.03;
    lArmZ = 0.14;
    rArmZ = -0.14;
  } else if (mode === 'windup') {
    const p = Math.min(1, state.power || 0.5);
    const isLeft = rig.dominantFoot === 'left';
    hipsY = 0.84;
    hipsRotX = -0.12 * p;
    hipsRotY = (isLeft ? 1 : -1) * 0.34 * p;
    if (isLeft) {
      lLegX = -0.92 * p;
      rLegX = 0.24 * p;
    } else {
      rLegX = -0.92 * p;
      lLegX = 0.24 * p;
    }
    lArmX = -0.35 * p;
    rArmX = -0.35 * p;
    lArmZ = 0.42 + 0.35 * p;
    rArmZ = -0.42 - 0.35 * p;
  } else if (mode === 'kick') {
    const p = Math.min(1, state.progress || 0);
    const isLeft = rig.dominantFoot === 'left';
    // Smooth sine-eased whip from backswing (-0.95) through ball (+1.18) into balanced follow-through
    const swing = p < 0.32
      ? THREE.MathUtils.lerp(-0.92, 1.18, Math.sin((p / 0.32) * Math.PI * 0.5))
      : THREE.MathUtils.lerp(1.18, 0.12, 1 - Math.pow(1 - (p - 0.32) / 0.68, 2));
    if (isLeft) {
      lLegX = swing;
      rLegX = -0.18;
    } else {
      rLegX = swing;
      lLegX = -0.18;
    }
    const twist = Math.sin(Math.min(1, p * 1.1) * Math.PI);
    hipsRotY = (isLeft ? -1 : 1) * 0.42 * twist;
    hipsRotX = -0.14 * twist;
    hipsY = 0.86 + twist * 0.05;
    lArmX = (isLeft ? -0.55 : 0.65) * twist;
    rArmX = (isLeft ? 0.65 : -0.55) * twist;
    lArmZ = 0.58;
    rArmZ = -0.58;
  } else if (mode === 'run') {
    const speed = state.speed || 11.5;
    const phase = t * speed;
    hipsY = 0.87 + Math.abs(Math.sin(phase)) * 0.075;
    hipsRotX = -0.16;
    hipsRotY = Math.sin(phase) * 0.12;
    lLegX = Math.sin(phase) * 0.85;
    rLegX = -Math.sin(phase) * 0.85;
    lArmX = -Math.sin(phase) * 0.72;
    rArmX = Math.sin(phase) * 0.72;
    lArmZ = 0.22;
    rArmZ = -0.22;
  } else if (mode === 'celebrate') {
    const hop = Math.abs(Math.sin(t * 7.0)) * 0.26;
    hipsY = 0.88 + hop;
    lArmX = 0;
    rArmX = 0;
    lArmZ = 2.55 + Math.sin(t * 9) * 0.18;
    rArmZ = -2.55 - Math.sin(t * 9) * 0.18;
    lLegX = Math.sin(t * 7.0) * 0.32;
    rLegX = -Math.sin(t * 7.0) * 0.32;
  } else if (mode === 'gk_ready') {
    const sway = Math.sin(t * 4.2) * 0.05;
    hipsY = 0.79 + Math.abs(Math.sin(t * 4.2)) * 0.025;
    hipsRotX = -0.20;
    lArmX = 0.68;
    rArmX = 0.68;
    lArmZ = 0.68 + sway;
    rArmZ = -0.68 + sway;
    lLegX = 0.16;
    rLegX = 0.16;
  } else if (mode === 'gk_dive') {
    const dir = state.diveDir || 1;
    const p = Math.min(1, state.progress || 0);
    const ease = 1 - Math.pow(1 - Math.min(1, p * 1.25), 3);
    bodyRotZ = -dir * 1.42 * ease;
    bodyPosY = Math.sin(Math.min(1, p) * Math.PI) * 0.62;
    lArmX = 0.12;
    rArmX = 0.12;
    lArmZ = 2.85 * ease;
    rArmZ = -2.85 * ease;
    lLegX = -0.25 * ease;
    rLegX = 0.25 * ease;
  }

  // Smoothly damp every joint (silky organic motion, zero teleports!)
  rig.body.position.y = damp(rig.body.position.y, bodyPosY, blend, dt);
  rig.body.rotation.z = damp(rig.body.rotation.z, bodyRotZ, blend, dt);
  rig.hips.position.y = damp(rig.hips.position.y, hipsY, blend, dt);
  rig.hips.rotation.x = damp(rig.hips.rotation.x, hipsRotX, blend, dt);
  rig.hips.rotation.y = damp(rig.hips.rotation.y, hipsRotY, blend, dt);
  rig.headGroup.rotation.x = damp(rig.headGroup.rotation.x, headRotX, blend, dt);
  rig.leftArm.rotation.x = damp(rig.leftArm.rotation.x, lArmX, blend, dt);
  rig.leftArm.rotation.z = damp(rig.leftArm.rotation.z, lArmZ, blend, dt);
  rig.rightArm.rotation.x = damp(rig.rightArm.rotation.x, rArmX, blend, dt);
  rig.rightArm.rotation.z = damp(rig.rightArm.rotation.z, rArmZ, blend, dt);
  rig.leftLeg.rotation.x = damp(rig.leftLeg.rotation.x, lLegX, blend, dt);
  rig.rightLeg.rotation.x = damp(rig.rightLeg.rotation.x, rLegX, blend, dt);
}
