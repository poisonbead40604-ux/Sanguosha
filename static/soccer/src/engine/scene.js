import * as THREE from 'three';
import {
  createAdBoardTexture,
  createBallShadowTexture,
  createPitchTextures,
  createSoccerBallTexture,
  PITCH_L,
  PITCH_W,
} from './textures.js';
import { GOAL_H, GOAL_Z, GoalSystem } from './netPhysics.js';
import { BALL_RADIUS } from './ballPhysics.js';

// Stadium, High-Fidelity Pitch, Dynamic Lighting (Day / Sunset / Floodlit Night),
// Animated Low-Poly Crowd, Grass Particle Bursts, Ball Mesh, Trajectory Preview & Camera Director.

export class StadiumScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.2, 320);

    this.goalSystem = new GoalSystem();
    this.scene.add(this.goalSystem.group);

    this.entitiesGroup = new THREE.Group();
    this.scene.add(this.entitiesGroup);

    this.crowdInstanced = null;
    this.crowdBaseY = [];
    this.crowdExcited = 0;

    this.grassParticles = [];
    this.previewDots = [];
    this.targetRing = null;

    this._buildLighting();
    this._buildPitch();
    this._buildStadium();
    this._buildBall();
    this._buildBallTrail();
    this._buildPreviewArc();
    this._buildTargetRing();
    this._buildTeammateRings();

    this.raycaster = new THREE.Raycaster();
    this.pitchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.cameraTarget = new THREE.Vector3(0, 1.4, GOAL_Z);
    this.cameraLookCurrent = new THREE.Vector3(0, 1.4, GOAL_Z);
    this.cameraDesiredPos = new THREE.Vector3(0, 12.8, -16);
    this.cameraMode = 'aim';
    this.replayCamAngle = 'broadcast'; // 'broadcast' | 'behind_ball' | 'goal_line'

    this.setTimeOfDay('afternoon');
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _buildLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e4d23, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    this.sunLight.position.set(28, 42, -12);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.camera.left = -36;
    this.sunLight.shadow.camera.right = 36;
    this.sunLight.shadow.camera.top = 36;
    this.sunLight.shadow.camera.bottom = -36;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.target.position.set(0, 0, -35);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Secondary rim/floodlight fill so blocky characters pop with crisp specular edges
    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    this.fillLight.position.set(-28, 22, -62);
    this.scene.add(this.fillLight);

    // Stadium floodlight glow orbs
    this.floodlightBulbs = [];
  }

  setTimeOfDay(mode = 'afternoon', competitionAccent = '#16a34a', competitionLabel = 'DOMESTIC LEAGUE') {
    if (mode === 'night') {
      this.scene.background = new THREE.Color(0x091022);
      this.scene.fog = new THREE.FogExp2(0x0b152d, 0.0068);
      this.hemiLight.color.setHex(0x60a5fa);
      this.hemiLight.groundColor.setHex(0x143319);
      this.hemiLight.intensity = 0.65;
      this.sunLight.color.setHex(0xf0f7ff);
      this.sunLight.intensity = 2.05;
      this.sunLight.position.set(24, 40, -18);
      this.fillLight.color.setHex(0x60a5fa);
      this.fillLight.intensity = 0.85;
      this.renderer.toneMappingExposure = 1.18;
    } else if (mode === 'sunset') {
      this.scene.background = new THREE.Color(0xd97757);
      this.scene.fog = new THREE.FogExp2(0xc96d54, 0.0046);
      this.hemiLight.color.setHex(0xfde68a);
      this.hemiLight.groundColor.setHex(0x22461f);
      this.hemiLight.intensity = 0.72;
      this.sunLight.color.setHex(0xffb56b);
      this.sunLight.intensity = 2.15;
      this.sunLight.position.set(-38, 20, -28);
      this.fillLight.color.setHex(0xfdba74);
      this.fillLight.intensity = 0.5;
      this.renderer.toneMappingExposure = 1.08;
    } else {
      // Crisp bright sunny afternoon
      this.scene.background = new THREE.Color(0x7cc4fa);
      this.scene.fog = new THREE.FogExp2(0x9bd2fa, 0.0032);
      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x285a2a);
      this.hemiLight.intensity = 0.82;
      this.sunLight.color.setHex(0xfffdf2);
      this.sunLight.intensity = 1.9;
      this.sunLight.position.set(30, 44, -10);
      this.fillLight.color.setHex(0xbae6fd);
      this.fillLight.intensity = 0.45;
      this.renderer.toneMappingExposure = 1.06;
    }

    for (const bulb of this.floodlightBulbs) {
      bulb.material.emissiveIntensity = mode === 'night' ? 3.5 : mode === 'sunset' ? 1.8 : 0.3;
    }

    if (this.adBoardMat) {
      this.adBoardMat.map = createAdBoardTexture(competitionLabel, competitionAccent);
      this.adBoardMat.needsUpdate = true;
    }
  }

  _buildPitch() {
    const { map, bumpMap, meshW, meshL } = createPitchTextures();
    const pitchMat = new THREE.MeshStandardMaterial({
      map,
      bumpMap,
      bumpScale: 0.025,
      roughness: 0.86,
      metalness: 0.02,
    });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(meshW, meshL), pitchMat);
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    this.scene.add(pitch);

    // Outer stadium dark-turf apron
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 260),
      new THREE.MeshStandardMaterial({ color: 0x1a3820, roughness: 0.95 })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.04;
    apron.receiveShadow = true;
    this.scene.add(apron);

    // Corner flags
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, side: THREE.DoubleSide, roughness: 0.5 });
    for (const [cx, cz] of [[-34, -52.5], [34, -52.5]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), poleMat);
      pole.position.set(cx, 0.75, cz);
      this.scene.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.30), flagMat);
      flag.position.set(cx + (cx < 0 ? 0.22 : -0.22), 1.32, cz);
      this.scene.add(flag);
    }
  }

  _buildStadium() {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.3 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.7 });
    this.seatMat = seatMat;

    // LED Perimeter Ad Boards behind north goal and touchlines
    this.adBoardMat = new THREE.MeshStandardMaterial({
      map: createAdBoardTexture('SOCCER CAREER SIMULATOR', '#16a34a'),
      roughness: 0.4,
      emissive: 0x111827,
      emissiveIntensity: 0.35,
    });
    const northBoard = new THREE.Mesh(new THREE.BoxGeometry(68, 1.15, 0.25), this.adBoardMat);
    northBoard.position.set(0, 0.58, GOAL_Z - 5.2);
    this.scene.add(northBoard);

    for (const sx of [-1, 1]) {
      const sideBoard = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.15, 86), this.adBoardMat);
      sideBoard.position.set(sx * 37.5, 0.58, -14);
      this.scene.add(sideBoard);
    }

    // Tiered North Stand (directly behind goal — primary backdrop!)
    const buildStand = (w, tiers, startX, startZ, rotY) => {
      const g = new THREE.Group();
      g.position.set(startX, 0, startZ);
      g.rotation.y = rotY;

      for (let t = 0; t < tiers; t++) {
        const h = 1.65;
        const d = 2.4;
        const step = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), t % 2 === 0 ? concreteMat : seatMat);
        step.position.set(0, 1.1 + t * 1.15, -t * 1.75);
        step.receiveShadow = true;
        g.add(step);
      }

      // Upper canopy roof
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(w + 4, 0.6, tiers * 1.9 + 5), roofMat);
      canopy.position.set(0, 1.6 + tiers * 1.15 + 3.2, -tiers * 0.85 + 1.2);
      g.add(canopy);

      // Back wall
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(w + 4, tiers * 1.2 + 5, 0.8), concreteMat);
      backWall.position.set(0, (tiers * 1.2 + 5) / 2, -tiers * 1.75 - 1.5);
      g.add(backWall);

      this.scene.add(g);
    };

    buildStand(82, 8, 0, GOAL_Z - 9.5, 0);
    buildStand(105, 7, -43, -10, Math.PI / 2);
    buildStand(105, 7, 43, -10, -Math.PI / 2);

    // Stadium Scoreboard towering over the North Stand
    const sbFrame = new THREE.Mesh(new THREE.BoxGeometry(17, 5.2, 0.8), concreteMat);
    sbFrame.position.set(0, 16.5, GOAL_Z - 23.5);
    this.scene.add(sbFrame);

    this.scoreboardCanvas = document.createElement('canvas');
    this.scoreboardCanvas.width = 512;
    this.scoreboardCanvas.height = 160;
    this.scoreboardTex = new THREE.CanvasTexture(this.scoreboardCanvas);
    this.scoreboardTex.colorSpace = THREE.SRGBColorSpace;
    const sbScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 4.4),
      new THREE.MeshBasicMaterial({ map: this.scoreboardTex })
    );
    sbScreen.position.set(0, 16.5, GOAL_Z - 23.02);
    this.scene.add(sbScreen);
    this.updateScoreboard('HOME', 0, 'AWAY', 0, '00\'', 'MATCHDAY');

    // 4 Floodlight Towers
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 });
    for (const [tx, tz] of [[-42, GOAL_Z - 14], [42, GOAL_Z - 14], [-42, 18], [42, 18]]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 34, 8), towerMat);
      mast.position.set(tx, 17, tz);
      this.scene.add(mast);

      const head = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.8, 0.8), towerMat);
      head.position.set(tx, 34, tz);
      head.lookAt(0, 0, -25);
      this.scene.add(head);

      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xe0f2fe,
        emissiveIntensity: 1.5,
      });
      const bulb = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 2.2), bulbMat);
      bulb.position.z = 0.44;
      head.add(bulb);
      this.floodlightBulbs.push(bulb);
    }

    // Low-poly stylized Instanced Crowd blocks in North & Side Stands
    const crowdCount = 460;
    const crowdGeo = new THREE.BoxGeometry(0.55, 0.95, 0.45);
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
    const inst = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = [0xef4444, 0x3b82f6, 0xf8fafc, 0xfacc15, 0x10b981, 0x1e293b, 0xf97316];

    this.crowdTransforms = [];
    let idx = 0;
    // North stand crowd
    for (let t = 0; t < 7 && idx < crowdCount; t++) {
      for (let k = 0; k < 38 && idx < crowdCount; k++) {
        const x = -36 + k * 1.95 + (Math.random() - 0.5) * 0.6;
        const y = 2.15 + t * 1.15;
        const z = GOAL_Z - 9.4 - t * 1.75;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, (Math.random() - 0.5) * 0.2, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        color.setHex(palette[Math.floor(Math.random() * palette.length)]);
        inst.setColorAt(idx, color);
        this.crowdTransforms.push({ x, y, z, phase: Math.random() * Math.PI * 2 });
        idx++;
      }
    }
    // Side stands crowd
    for (const side of [-1, 1]) {
      for (let t = 0; t < 5 && idx < crowdCount; t++) {
        for (let k = 0; k < 19 && idx < crowdCount; k++) {
          const z = -48 + k * 3.8 + (Math.random() - 0.5) * 0.8;
          const y = 2.15 + t * 1.15;
          const x = side * (42.8 + t * 1.75);
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, side * Math.PI / 2, 0);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
          color.setHex(palette[Math.floor(Math.random() * palette.length)]);
          inst.setColorAt(idx, color);
          this.crowdTransforms.push({ x, y, z, phase: Math.random() * Math.PI * 2 });
          idx++;
        }
      }
    }
    inst.count = idx;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.crowdInstanced = inst;
    this.crowdDummy = new THREE.Object3D();
    this.scene.add(inst);
  }

  setHomeClubColor(hexColor) {
    if (this.seatMat && hexColor) {
      this.seatMat.color.set(hexColor);
    }
  }

  updateScoreboard(homeShort, homeScore, awayShort, awayScore, minuteText, compName) {
    const ctx = this.scoreboardCanvas.getContext('2d');
    const W = 512;
    const H = 160;
    ctx.fillStyle = '#070d19';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, W, 38);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 20px "Outfit", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${compName.toUpperCase()}  •  ${minuteText}`, W / 2, 26);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 48px "Outfit", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(homeShort, 168, 118);

    ctx.textAlign = 'left';
    ctx.fillText(awayShort, 344, 118);

    ctx.fillStyle = '#22c55e';
    ctx.textAlign = 'center';
    ctx.fillText(`${homeScore} - ${awayScore}`, W / 2, 118);

    this.scoreboardTex.needsUpdate = true;
  }

  _buildBall() {
    const ballTex = createSoccerBallTexture();
    const ballMat = new THREE.MeshStandardMaterial({
      map: ballTex,
      roughness: 0.34,
      metalness: 0.06,
    });
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 28, 22), ballMat);
    this.ballMesh.castShadow = true;
    this.ballMesh.receiveShadow = true;
    this.scene.add(this.ballMesh);

    // Realistic dynamic shadow directly underneath the ball on the grass
    const shadowTex = createBallShadowTexture();
    this.ballShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.8 })
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.022;
    this.scene.add(this.ballShadow);
  }

  // Smooth glowing ribbon trail behind the ball during flight (highlights Magnus curve!)
  _buildBallTrail() {
    this.trailMaxPts = 28;
    this.trailHistory = [];
    const positions = new Float32Array(this.trailMaxPts * 2 * 3);
    const alphas = new Float32Array(this.trailMaxPts * 2);
    const indices = [];
    for (let i = 0; i < this.trailMaxPts - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.trailGeo.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    this.trailGeo.setIndex(indices);

    const trailMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.trailMesh = new THREE.Mesh(this.trailGeo, trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.visible = false;
    this.scene.add(this.trailMesh);
  }

  clearBallTrail() {
    this.trailHistory = [];
    if (this.trailMesh) this.trailMesh.visible = false;
  }

  pushBallTrail(pos) {
    if (!this.trailMesh) return;
    if (this.trailHistory.length === 0 || this.trailHistory[this.trailHistory.length - 1].distanceToSquared(pos) > 0.04) {
      this.trailHistory.push(pos.clone());
      if (this.trailHistory.length > this.trailMaxPts) {
        this.trailHistory.shift();
      }
    }
    if (this.trailHistory.length < 2) {
      this.trailMesh.visible = false;
      return;
    }

    const posAttr = this.trailGeo.attributes.position.array;
    const n = this.trailHistory.length;
    for (let i = 0; i < this.trailMaxPts; i++) {
      const idx = Math.min(i, n - 1);
      const p = this.trailHistory[idx];
      const prev = this.trailHistory[Math.max(0, idx - 1)];
      const next = this.trailHistory[Math.min(n - 1, idx + 1)];
      // Ribbon width perpendicular to velocity in XZ (tapers smoothly toward tail!)
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const px = -tz / tLen;
      const pz = tx / tLen;
      const t = i / (this.trailMaxPts - 1);
      const halfW = (i < n ? 0.14 * Math.pow(t, 0.85) : 0.001);

      posAttr[i * 6 + 0] = p.x + px * halfW;
      posAttr[i * 6 + 1] = p.y;
      posAttr[i * 6 + 2] = p.z + pz * halfW;
      posAttr[i * 6 + 3] = p.x - px * halfW;
      posAttr[i * 6 + 4] = p.y;
      posAttr[i * 6 + 5] = p.z - pz * halfW;
    }
    this.trailGeo.attributes.position.needsUpdate = true;
    this.trailMesh.visible = true;
  }

  _buildPreviewArc() {
    // 22 glowing 3D dots showing initial aim direction, loft & curve bend!
    const dotGeo = new THREE.SphereGeometry(0.085, 10, 10);
    for (let i = 0; i < 22; i++) {
      const t = i / 21;
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setHSL(0.38 - t * 0.25, 0.95, 0.60),
        transparent: true,
        opacity: (1 - t * 0.72) * 0.92,
      });
      const dot = new THREE.Mesh(dotGeo, mat);
      dot.visible = false;
      this.scene.add(dot);
      this.previewDots.push(dot);
    }
  }

  _buildTargetRing() {
    // Glowing green dribble waypoint marker on the grass
    const geo = new THREE.RingGeometry(0.45, 0.70, 28);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.targetRing = new THREE.Mesh(geo, mat);
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.04;
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);
  }

  _buildTeammateRings() {
    this.teammateRings = [];
    const geo = new THREE.RingGeometry(0.55, 0.74, 24);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.032;
      ring.visible = false;
      this.scene.add(ring);
      this.teammateRings.push(ring);
    }
  }

  updateTeammateRings(positionsAndColors) {
    for (let i = 0; i < this.teammateRings.length; i++) {
      const ring = this.teammateRings[i];
      if (i < positionsAndColors.length) {
        const item = positionsAndColors[i];
        ring.position.set(item.x, 0.032, item.z);
        ring.material.color.setHex(item.colorHex || 0x38bdf8);
        ring.material.opacity = item.opacity ?? 0.62;
        ring.visible = true;
      } else {
        ring.visible = false;
      }
    }
  }

  // Convert screen click/tap coordinates to exact 3D world point on the grass pitch (y = 0)
  screenToPitchPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.pitchPlane, hit)) {
      hit.x = Math.max(-32, Math.min(32, hit.x));
      hit.z = Math.max(GOAL_Z + 1.2, Math.min(25, hit.z));
      hit.y = 0;
      return hit;
    }
    return null;
  }

  setTargetRing(x, z, colorHex = 0x38bdf8, visible = true) {
    this.targetRing.visible = visible;
    if (visible) {
      this.targetRing.position.set(x, 0.04, z);
      this.targetRing.material.color.setHex(colorHex);
    }
  }

  updatePreviewArc(points, power = 0.5) {
    if (!points || points.length === 0) {
      for (const d of this.previewDots) d.visible = false;
      return;
    }
    for (let i = 0; i < this.previewDots.length; i++) {
      const dot = this.previewDots[i];
      if (i + 1 < points.length) {
        dot.position.copy(points[i + 1]);
        const scale = (0.7 + power * 0.5) * (1 - (i / this.previewDots.length) * 0.45);
        dot.scale.setScalar(scale);
        dot.visible = true;
      } else {
        dot.visible = false;
      }
    }
  }

  syncBall(pos, quat) {
    this.ballMesh.position.copy(pos);
    if (quat) this.ballMesh.quaternion.copy(quat);

    // Ball-grass contact shadow scales & softens dynamically with altitude
    const h = Math.max(0, pos.y - BALL_RADIUS);
    const s = 0.72 + Math.min(2.2, h * 0.28);
    this.ballShadow.position.set(pos.x, 0.022, pos.z);
    this.ballShadow.scale.setScalar(s);
    this.ballShadow.material.opacity = Math.max(0.12, 0.82 - h * 0.14);
  }

  // Stretch goal: subtle grass blade / turf spray burst on hard kicks & bounces!
  spawnGrassSpray(pos, count = 12, intensity = 1) {
    const geo = new THREE.BoxGeometry(0.05, 0.09, 0.03);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: Math.random() > 0.25 ? 0x3a8b3e : 0x6b5335,
        roughness: 0.9,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pos.x, 0.08, pos.z);
      const angle = Math.random() * Math.PI * 2;
      const spd = (1.2 + Math.random() * 2.8) * intensity;
      const vel = new THREE.Vector3(Math.cos(angle) * spd, (1.8 + Math.random() * 2.6) * intensity, Math.sin(angle) * spd);
      this.scene.add(mesh);
      this.grassParticles.push({ mesh, vel, life: 0.55 + Math.random() * 0.35 });
    }
  }

  triggerCrowdCelebration() {
    this.crowdExcited = 3.6;
  }

  clearEntities() {
    while (this.entitiesGroup.children.length > 0) {
      this.entitiesGroup.remove(this.entitiesGroup.children[0]);
    }
  }

  addEntity(obj) {
    this.entitiesGroup.add(obj);
  }

  setAimCamera(ballPos, instant = false) {
    this.cameraMode = 'aim';
    const goalDir = new THREE.Vector3(0 - ballPos.x, 0, GOAL_Z - ballPos.z).normalize();
    // High commanding tactical camera looking down over teammates, defenders & goal!
    // Framing keeps the ball comfortably above the bottom third so pull-back has plenty of space!
    const camPos = new THREE.Vector3(
      ballPos.x - goalDir.x * 16.5,
      14.2,
      ballPos.z - goalDir.z * 16.5
    );
    const lookTarget = new THREE.Vector3(
      ballPos.x * 0.45,
      0.8,
      ballPos.z + goalDir.z * 9.5
    );
    this.cameraDesiredPos.copy(camPos);
    this.cameraTarget.copy(lookTarget);
    if (instant) {
      this.camera.position.copy(camPos);
      this.cameraLookCurrent.copy(lookTarget);
      this.camera.lookAt(this.cameraLookCurrent);
    }
  }

  // Step 2: Low, close-up grassy camera focused squarely on the 3D soccer ball!
  setStrikeFocusCamera(ballPos, aimYawRad = 0) {
    this.cameraMode = 'strike_focus';
    const dirX = Math.sin(aimYawRad);
    const dirZ = -Math.cos(aimYawRad);
    // Sit right behind the ball, low over the lush mowed grass, looking through ball center!
    const camPos = new THREE.Vector3(
      ballPos.x - dirX * 1.48,
      Math.max(0.56, ballPos.y + 0.26),
      ballPos.z - dirZ * 1.48
    );
    const lookTarget = new THREE.Vector3(
      ballPos.x + dirX * 0.25,
      ballPos.y,
      ballPos.z + dirZ * 0.25
    );
    this.cameraDesiredPos.copy(camPos);
    this.cameraTarget.copy(lookTarget);
  }

  // Project the 3D ball center & screen radius into viewport CSS pixels for direct on-ball strike picking
  getBallScreenMetrics(ballPos) {
    const rect = this.canvas.getBoundingClientRect();
    const center = ballPos.clone().project(this.camera);
    const cx = (center.x * 0.5 + 0.5) * rect.width;
    const cy = (-center.y * 0.5 + 0.5) * rect.height;

    // Project a point one BALL_RADIUS above ball center to get exact pixel radius on screen
    const topPt = ballPos.clone().add(new THREE.Vector3(0, BALL_RADIUS, 0)).project(this.camera);
    const ty = (-topPt.y * 0.5 + 0.5) * rect.height;
    const radiusPx = Math.max(48, Math.abs(cy - ty));
    return { cx, cy, radiusPx, width: rect.width, height: rect.height };
  }

  updateCamera(dt, ballPos, timeNow) {
    const dampFactor = (lambda) => 1 - Math.exp(-lambda * dt);

    if (this.cameraMode === 'follow') {
      // Smooth elevated high follow tracking the ball cleanly into the goal
      const desired = new THREE.Vector3(
        ballPos.x * 0.40,
        11.2,
        Math.max(GOAL_Z + 18.0, ballPos.z + 15.0)
      );
      this.cameraDesiredPos.lerp(desired, dampFactor(4.5));
      const look = new THREE.Vector3(
        ballPos.x * 0.56,
        Math.max(0.85, ballPos.y * 0.42 + 0.55),
        Math.min(ballPos.z - 2.0, GOAL_Z + 2.5)
      );
      this.cameraTarget.lerp(look, dampFactor(6.5));
    } else if (this.cameraMode === 'strike_focus') {
      this.cameraTarget.lerp(ballPos, dampFactor(14));
    } else if (this.cameraMode === 'replay') {
      if (this.replayCamAngle === 'broadcast') {
        const desired = new THREE.Vector3(16, 12.5, Math.max(GOAL_Z + 16, ballPos.z + 14));
        this.cameraDesiredPos.lerp(desired, dampFactor(5));
        this.cameraTarget.lerp(new THREE.Vector3(ballPos.x * 0.5, 1.3, Math.min(ballPos.z, GOAL_Z + 4)), dampFactor(7));
      } else if (this.replayCamAngle === 'behind_ball') {
        const desired = new THREE.Vector3(ballPos.x * 0.7, 2.5 + ballPos.y * 0.2, ballPos.z + 6.8);
        this.cameraDesiredPos.lerp(desired, dampFactor(7));
        this.cameraTarget.lerp(new THREE.Vector3(ballPos.x * 0.4, 1.3, GOAL_Z), dampFactor(8));
      } else if (this.replayCamAngle === 'goal_line') {
        const desired = new THREE.Vector3(-6.2, 2.1, GOAL_Z + 2.6);
        this.cameraDesiredPos.lerp(desired, dampFactor(6));
        this.cameraTarget.lerp(new THREE.Vector3(ballPos.x * 0.65, Math.max(0.8, ballPos.y), ballPos.z), dampFactor(8));
      }
    }

    const posLambda = this.cameraMode === 'strike_focus' ? 8.5 : this.cameraMode === 'aim' ? 7.8 : 6.0;
    const lookLambda = this.cameraMode === 'strike_focus' ? 11.0 : 9.0;
    this.camera.position.lerp(this.cameraDesiredPos, dampFactor(posLambda));
    this.cameraLookCurrent.lerp(this.cameraTarget, dampFactor(lookLambda));
    this.camera.lookAt(this.cameraLookCurrent);

    // Pulse target ring if active
    if (this.targetRing.visible) {
      const s = 1 + Math.sin(timeNow * 5.2) * 0.08;
      this.targetRing.scale.setScalar(s);
    }
  }

  updateEffects(dt, timeNow) {
    this.goalSystem.update(dt);

    // Update grass particles
    for (let i = this.grassParticles.length - 1; i >= 0; i--) {
      const p = this.grassParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.grassParticles.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.8 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.z += dt * 5;
      if (p.mesh.position.y < 0.02) {
        p.mesh.position.y = 0.02;
        p.vel.multiplyScalar(0.3);
      }
    }

    // Animate jumping crowd during goal celebrations!
    if (this.crowdExcited > 0 && this.crowdInstanced) {
      this.crowdExcited = Math.max(0, this.crowdExcited - dt);
      const amp = Math.min(1, this.crowdExcited) * 0.42;
      for (let i = 0; i < this.crowdTransforms.length; i++) {
        const c = this.crowdTransforms[i];
        const hop = Math.abs(Math.sin(timeNow * 9 + c.phase)) * amp;
        this.crowdDummy.position.set(c.x, c.y + hop, c.z);
        this.crowdDummy.rotation.set(0, 0, 0);
        this.crowdDummy.updateMatrix();
        this.crowdInstanced.setMatrixAt(i, this.crowdDummy.matrix);
      }
      this.crowdInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
