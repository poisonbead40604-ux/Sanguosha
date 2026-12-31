// 5-Bus Beijing Tongzhou Fleet Loader (322 6-Wheel EV, 342 Double-Decker EV, 804 Dark-Blue Floral Coach,
// 808 Green Floral Coach, 552 Curved-Windshield EV) with Hot-Swapping, 6-Wheel Animation,
// Bouncy Air-Suspension Body Rig, Live 3D Side Mirrors & Volumetric Headlight Beams!
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  createBusLiveryPBR,
  createBeijingPlateTexture,
  createBusInteriorTextures,
  createDestinationBoardTexture,
  createMetalScratchesNormal,
  createContactShadowTexture,
  LiveFotonEVCluster,
  LiveBeijingDispatchDisplay,
} from "./textures.js?v=bj4";

const LIVERY_PALETTES = {
  ev_blue_gray:         { primary: 0xe2e8f0, accent: 0x0284c7, stripe: 0x38bdf8 },
  ev_dd_blue_gray:      { primary: 0xdbeafe, accent: 0x1d4ed8, stripe: 0x60a5fa },
  ev_lightblue_curved:  { primary: 0xe6edf5, accent: 0x0ea5e9, stripe: 0x7dd3fc },
  coach_darkblue_floral:{ primary: 0x112f66, accent: 0xf1f5f9, stripe: 0x38bdf8 },
  coach_green_floral:   { primary: 0x14633c, accent: 0xf1f8f4, stripe: 0x86efac },
};

export class RealisticCityBus {
  constructor(scene, initialRoute) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);
    this.scene.add(this.root);

    this.loader = new GLTFLoader();
    this.routeSpec = initialRoute;
    this.ready = false;
    this._currentBodyNode = null;
    this._wheelPivots = [];
    this.wheels = [];
    this.steeringWheel = null;
    this.wiperL = null;
    this.wiperR = null;
    this.frontDoorL = null;
    this.frontDoorR = null;
    this.rearDoorL = null;
    this.rearDoorR = null;
    this.clickables = [];
    this.switchMeshes = {};
    this.beamMeshes = [];
    this.beamDust = null;
    this._loadSeq = 0;

    this.mirrorLeftRT = new THREE.WebGLRenderTarget(256, 384, { depthBuffer: true });
    this.mirrorRightRT = new THREE.WebGLRenderTarget(256, 384, { depthBuffer: true });
    this.mirrorLeftCam = new THREE.PerspectiveCamera(44, 256 / 384, 0.25, 190);
    this.mirrorRightCam = new THREE.PerspectiveCamera(44, 256 / 384, 0.25, 190);
    this.bodyGroup.add(this.mirrorLeftCam);
    this.bodyGroup.add(this.mirrorRightCam);
    this.mirrorLeftCam.position.set(-1.54, 2.02, -5.65);
    this.mirrorLeftCam.rotation.set(-0.08, Math.PI + 0.12, 0);
    this.mirrorRightCam.position.set(1.54, 2.02, -5.65);
    this.mirrorRightCam.rotation.set(-0.08, Math.PI - 0.12, 0);

    this.cluster = new LiveFotonEVCluster();
    this.ibis = new LiveBeijingDispatchDisplay();
    this.headlightL = null;
    this.headlightR = null;
    this.cabinLights = [];
    this.contactShadowMesh = null;

    this._buildCalibratedPBRMaterials();
    this._buildContactShadow();
    this._buildDynamicCockpitElements();
    this._buildLightsAndVolumetricBeams();
    this.loadPromise = this.loadRouteBus(initialRoute);
  }

  _buildCalibratedPBRMaterials() {
    const intTex = createBusInteriorTextures();
    const metalNormal = createMetalScratchesNormal(2, 2);
    const initLivery = createBusLiveryPBR(this.routeSpec.livery, this.routeSpec.id);
    const plateTex = createBeijingPlateTexture(this.routeSpec.plate, this.routeSpec.isElectric);
    const destTex = createDestinationBoardTexture(this.routeSpec.id, this.routeSpec.headsignZh, this.routeSpec.viaZh);

    this.m = {
      paintSide: new THREE.MeshPhysicalMaterial({
        map: initLivery.map, normalMap: initLivery.normalMap, normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.20, metalness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.045, envMapIntensity: 1.35,
      }),
      paintPrimary: new THREE.MeshPhysicalMaterial({
        color: 0xe2e8f0, roughness: 0.18, metalness: 0.24, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.35,
      }),
      paintAccent: new THREE.MeshPhysicalMaterial({
        color: 0x0284c7, roughness: 0.20, metalness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.35,
      }),
      paintStripe: new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8, normalMap: metalNormal, normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.22, metalness: 0.65, clearcoat: 0.9, clearcoatRoughness: 0.06, envMapIntensity: 1.4,
      }),
      bptRed: new THREE.MeshPhysicalMaterial({
        color: 0xc8102e, roughness: 0.20, metalness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.05,
      }),
      bptGold: new THREE.MeshPhysicalMaterial({
        color: 0xd9a844, normalMap: metalNormal, normalScale: new THREE.Vector2(0.2, 0.2),
        roughness: 0.24, metalness: 0.72, clearcoat: 0.85, clearcoatRoughness: 0.08,
      }),
      chrome: new THREE.MeshPhysicalMaterial({
        color: 0xe2e8f0, normalMap: metalNormal, normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.08, metalness: 1.0, clearcoat: 0.65, clearcoatRoughness: 0.04, envMapIntensity: 1.55,
      }),
      alloyRim: new THREE.MeshPhysicalMaterial({
        color: 0xc2cbd6, normalMap: metalNormal, normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.24, metalness: 1.0, clearcoat: 0.45, clearcoatRoughness: 0.12, envMapIntensity: 1.35,
      }),
      dashSilver: new THREE.MeshPhysicalMaterial({
        color: 0x8692a2, normalMap: metalNormal, normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.26, metalness: 1.0, clearcoat: 0.4, clearcoatRoughness: 0.15, envMapIntensity: 1.35,
      }),
      glossBlack: new THREE.MeshPhysicalMaterial({
        color: 0x10141a, roughness: 0.12, metalness: 0.32, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.4,
      }),
      matteTrim: new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.82, metalness: 0.06 }),
      tireRubber: new THREE.MeshStandardMaterial({
        color: 0x181a1e, normalMap: intTex.tireNormal, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.91, metalness: 0.0,
      }),
      windshieldGlass: new THREE.MeshPhysicalMaterial({
        color: 0x0d1520, roughness: 0.03, metalness: 0.05, transparent: true, opacity: 0.18,
        clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.65, depthWrite: false,
      }),
      sideGlass: new THREE.MeshPhysicalMaterial({
        color: 0x05080e, roughness: 0.03, metalness: 0.10, transparent: true, opacity: 0.56,
        clearcoat: 1.0, clearcoatRoughness: 0.025, envMapIntensity: 1.80, depthWrite: false,
      }),
      sunbandTint: new THREE.MeshPhysicalMaterial({
        color: 0x040b16, roughness: 0.04, metalness: 0.05, transparent: true, opacity: 0.62,
        clearcoat: 1.0, depthWrite: false,
      }),
      dashStitch: new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.55, metalness: 0.1 }),
      busFloor: new THREE.MeshStandardMaterial({
        map: intTex.floorMap, normalMap: intTex.floorNormal, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.71, metalness: 0.02,
      }),
      seatMoquette: new THREE.MeshStandardMaterial({
        map: intTex.seatMap, normalMap: intTex.seatNormal, normalScale: new THREE.Vector2(0.95, 0.95), roughness: 0.94, metalness: 0.0,
      }),
      seatShell: new THREE.MeshPhysicalMaterial({ color: 0x262e3a, roughness: 0.43, metalness: 0.06, clearcoat: 0.32, clearcoatRoughness: 0.26 }),
      dashLeather: new THREE.MeshPhysicalMaterial({
        color: 0x1e242e, normalMap: intTex.dashNormal, normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.57, metalness: 0.05, clearcoat: 0.28, clearcoatRoughness: 0.32,
      }),
      dashGrey: new THREE.MeshStandardMaterial({
        color: 0x323a46, normalMap: intTex.dashNormal, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.49, metalness: 0.20,
      }),
      ceilingPanel: new THREE.MeshStandardMaterial({ color: 0xdce2ea, roughness: 0.76, metalness: 0.02 }),
      poleYellow: new THREE.MeshPhysicalMaterial({
        color: 0xfacc15, roughness: 0.20, metalness: 0.55, clearcoat: 0.92, clearcoatRoughness: 0.07, envMapIntensity: 1.2,
      }),
      beijingPlate: new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.32, metalness: 0.14 }),

      yikatongGlow:  new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.65, 0.25), toneMapped: false }),
      destBoard:     new THREE.MeshBasicMaterial({ map: destTex, color: new THREE.Color(1.45, 1.35, 1.15), toneMapped: false }),
      clusterScreen: new THREE.MeshBasicMaterial({ map: this.cluster.texture, color: new THREE.Color(1.18, 1.18, 1.18), toneMapped: false }),
      ibisScreen:    new THREE.MeshBasicMaterial({ map: this.ibis.texture, color: new THREE.Color(1.12, 1.12, 1.12), toneMapped: false }),
      mirrorL:       new THREE.MeshBasicMaterial({ map: this.mirrorLeftRT.texture }),
      mirrorR:       new THREE.MeshBasicMaterial({ map: this.mirrorRightRT.texture }),
      headlightLens: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.0, 2.5), toneMapped: false }),
      drl:           new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 2.2, 2.6), toneMapped: false }),
      tailLight:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.14, 0.10), toneMapped: false }),
      brakeLight:    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.04, 0.03), toneMapped: false }),
      reverseLight:  new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.2, 0.22), toneMapped: false }),
      blinkL:        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.14, 0.02), toneMapped: false }),
      blinkR:        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.14, 0.02), toneMapped: false }),
      cabinStrip:    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.85, 1.92, 2.05), toneMapped: false }),
    };

    this.headlightLensMat = this.m.headlightLens;
    this.drlMat = this.m.drl;
    this.tailLightMat = this.m.tailLight;
    this.brakeLightMat = this.m.brakeLight;
    this.reverseLightMat = this.m.reverseLight;
    this.blinkLMat = this.m.blinkL;
    this.blinkRMat = this.m.blinkR;
    this.cabinStripMat = this.m.cabinStrip;
  }

  _applyRouteLivery(routeSpec) {
    const pal = LIVERY_PALETTES[routeSpec.livery] || LIVERY_PALETTES.ev_blue_gray;
    const liv = createBusLiveryPBR(routeSpec.livery, routeSpec.id);
    if (this.m.paintSide.map) this.m.paintSide.map.dispose();
    if (this.m.paintSide.normalMap) this.m.paintSide.normalMap.dispose();
    this.m.paintSide.map = liv.map;
    this.m.paintSide.normalMap = liv.normalMap;
    this.m.paintSide.needsUpdate = true;

    this.m.paintPrimary.color.setHex(pal.primary);
    this.m.paintAccent.color.setHex(pal.accent);
    this.m.paintStripe.color.setHex(pal.stripe);

    const newPlate = createBeijingPlateTexture(routeSpec.plate, routeSpec.isElectric);
    if (this.m.beijingPlate.map) this.m.beijingPlate.map.dispose();
    this.m.beijingPlate.map = newPlate;
    this.m.beijingPlate.needsUpdate = true;

    const newDest = createDestinationBoardTexture(routeSpec.id, routeSpec.headsignZh, routeSpec.viaZh);
    if (this.m.destBoard.map) this.m.destBoard.map.dispose();
    this.m.destBoard.map = newDest;
    this.m.destBoard.needsUpdate = true;

    if (this.contactShadowMesh) {
      this.contactShadowMesh.scale.set(1, routeSpec.length / 12.0, 1);
      this.contactShadowMesh.position.z = (routeSpec.length - 12.0) * 0.5;
    }
  }

  _buildContactShadow() {
    const mat = new THREE.MeshBasicMaterial({ map: createContactShadowTexture(), transparent: true, opacity: 0.86, depthWrite: false });
    const under = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 13.0), mat);
    under.rotation.x = -Math.PI / 2;
    under.position.set(0, 0.025, 0);
    this.contactShadowMesh = under;
    this.root.add(under);
  }

  _buildDynamicCockpitElements() {
    const g = this.bodyGroup;
    const dx = -0.68;

    const clusterPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.24), this.m.clusterScreen);
    clusterPlane.position.set(dx, 1.44, -5.26);
    clusterPlane.rotation.x = -0.24;
    g.add(clusterPlane);

    const ibisPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.195), this.m.ibisScreen);
    ibisPlane.position.set(dx + 0.568, 1.545, -5.236);
    ibisPlane.rotation.set(-0.22, -0.34, 0);
    g.add(ibisPlane);

    for (const s of [-1, 1]) {
      const mHolder = new THREE.Group();
      mHolder.position.set(s * 1.54, 2.02, -5.95);
      mHolder.rotation.y = s * -0.22;
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.50), s < 0 ? this.m.mirrorL : this.m.mirrorR);
      glass.position.set(0, 0, 0.058);
      glass.scale.x = -1;
      mHolder.add(glass);
      g.add(mHolder);
    }

    const addSwitch = (id, label, x, y, z, onHex, offHex = 0x2a323e, rotY = -0.38) => {
      const mat = new THREE.MeshBasicMaterial({ color: onHex, toneMapped: false });
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.032, 0.030), mat);
      btn.position.set(x, y, z);
      btn.rotation.set(-0.45, rotY, 0);
      btn.userData = { switchId: id, label };
      g.add(btn);
      this.clickables.push(btn);
      this.switchMeshes[id] = { mesh: btn, mat, onColor: new THREE.Color(onHex), offColor: new THREE.Color(offHex) };
    };
    addSwitch("doorF",   "Front Door [1]",   dx + 0.52, 1.37, -5.12, 0xffaa00);
    addSwitch("doorR",   "Rear Door [2]",    dx + 0.60, 1.37, -5.09, 0xffaa00);
    addSwitch("kneel",   "Kneel Bus [K]",    dx + 0.68, 1.37, -5.06, 0x38bdf8);
    addSwitch("hazards", "Hazards [X]",      dx + 0.76, 1.37, -5.03, 0xef4444);
    addSwitch("lights",  "Headlights [L]",   dx + 0.52, 1.31, -5.07, 0x22c55e);
    addSwitch("cabin",   "Cabin Lights [I]", dx + 0.60, 1.31, -5.04, 0xfef08a);
    addSwitch("wipers",  "Wipers [R]",       dx + 0.68, 1.31, -5.01, 0x60a5fa);
    addSwitch("park",    "Park Brake [P]",   dx - 0.48, 1.32, -5.02, 0xef4444, 0x334155, 0);
  }

  _buildLightsAndVolumetricBeams() {
    const g = this.bodyGroup;
    const beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
      uniforms: { uColor: { value: new THREE.Color(1.0, 0.94, 0.80) }, uOpacity: { value: 0.15 } },
      vertexShader: `
        varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDirW;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDirW = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor; uniform float uOpacity;
        varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDirW;
        void main() {
          float fresnel = pow(max(0.0, abs(dot(normalize(vNormalW), normalize(vViewDirW)))), 1.85);
          float distFade = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
          float a = fresnel * distFade * uOpacity;
          gl_FragColor = vec4(uColor * a * 1.4, a);
        }
      `,
    });
    this.beamMat = beamMat;

    const beamLen = 28.0;
    const coneGeo = new THREE.CylinderGeometry(0.14, 3.4, beamLen, 24, 1, true);
    coneGeo.translate(0, -beamLen * 0.5, 0);
    coneGeo.rotateX(-Math.PI / 2);

    const makeHeadlight = (x) => {
      const sp = new THREE.SpotLight(0xfff4e0, 52, 92, Math.PI * 0.28, 0.62, 1.32);
      sp.position.set(x, 0.96, -6.05);
      const tgt = new THREE.Object3D();
      tgt.position.set(x * 0.7, 0.0, -34.0);
      g.add(tgt); sp.target = tgt; g.add(sp);
      const cone = new THREE.Mesh(coneGeo, beamMat);
      cone.position.set(x, 0.95, -6.06); cone.rotation.x = -0.045;
      g.add(cone); this.beamMeshes.push(cone);
      return sp;
    };
    this.headlightL = makeHeadlight(-0.89);
    this.headlightR = makeHeadlight(0.89);

    const dustCount = 220, dPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const z = -6.5 - Math.random() * 24.0, sp = 0.8 + ((-z - 6.5) / 24.0) * 3.8;
      dPos[i * 3] = (Math.random() - 0.5) * sp * 2.0;
      dPos[i * 3 + 1] = 0.25 + Math.random() * (1.2 + sp * 0.45);
      dPos[i * 3 + 2] = z;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dPos, 3));
    this.beamDust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xfff5dc, size: 0.075, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(this.beamDust);

    for (const cz of [-3.2, 1.8]) {
      const pt = new THREE.PointLight(0xfff2dc, 6.8, 12.0, 1.6);
      pt.position.set(0, 2.75, cz);
      g.add(pt); this.cabinLights.push(pt);
    }
  }

  async loadRouteBus(routeSpec) {
    const seq = ++this._loadSeq;
    this.routeSpec = routeSpec;
    this._applyRouteLivery(routeSpec);

    const gltf = await this.loader.loadAsync(`${routeSpec.glb}?v=bj4`);
    if (seq !== this._loadSeq) return;

    // Remove previous bus body & wheels cleanly when switching routes!
    if (this._currentBodyNode) {
      this.bodyGroup.remove(this._currentBodyNode);
      this._currentBodyNode = null;
    }
    for (const p of this._wheelPivots) this.root.remove(p);
    this._wheelPivots = [];
    this.wheels = [];

    const sceneRoot = gltf.scene;
    sceneRoot.traverse((obj) => {
      if (obj.isMesh) {
        const matName = obj.material && obj.material.name;
        if (matName && this.m[matName]) obj.material = this.m[matName];
        const isGlass = matName === "windshieldGlass" || matName === "sideGlass" || matName === "sunbandTint" || matName === "destBoard" || matName === "cabinStrip";
        obj.castShadow = !isGlass; obj.receiveShadow = !isGlass;
      }
    });

    const bodyNode = sceneRoot.getObjectByName("BusBody");
    if (bodyNode) {
      this._currentBodyNode = bodyNode;
      this.bodyGroup.add(bodyNode);
    }

    this.steeringWheel = this.bodyGroup.getObjectByName("SteeringWheel");
    this.frontDoorL    = this.bodyGroup.getObjectByName("Door_FL");
    this.frontDoorR    = this.bodyGroup.getObjectByName("Door_FR");
    this.rearDoorL     = this.bodyGroup.getObjectByName("Door_RL");
    this.rearDoorR     = this.bodyGroup.getObjectByName("Door_RR");
    this.wiperL        = this.bodyGroup.getObjectByName("Wiper_L");
    this.wiperR        = this.bodyGroup.getObjectByName("Wiper_R");

    // Dynamically bind all 4 OR 6 wheels (Route 322 has 6 wheels: FL, FR, RL, RR, RL2, RR2!)
    const wheelDefs = [
      ["Wheel_FL", true], ["Wheel_FR", true],
      ["Wheel_RL", false], ["Wheel_RR", false],
      ["Wheel_RL2", false], ["Wheel_RR2", false],
    ];
    for (const [wName, isFront] of wheelDefs) {
      const wNode = sceneRoot.getObjectByName(wName);
      if (!wNode) continue;
      const pivot = new THREE.Group();
      pivot.position.copy(wNode.position);
      wNode.position.set(0, 0, 0);
      pivot.add(wNode);
      this.root.add(pivot);
      this._wheelPivots.push(pivot);
      this.wheels.push({ pivot, spin: wNode, isFront });
    }
    this.ready = true;
  }

  renderMirrors(renderer, scene, quality) {
    if (quality === "performance") return;
    const prevTarget = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false;
    for (const b of this.beamMeshes) b.visible = false;
    if (this.beamDust) this.beamDust.visible = false;
    renderer.setRenderTarget(this.mirrorLeftRT); renderer.render(scene, this.mirrorLeftCam);
    renderer.setRenderTarget(this.mirrorRightRT); renderer.render(scene, this.mirrorRightCam);
    renderer.shadowMap.enabled = prevShadow;
    renderer.setRenderTarget(prevTarget);
  }

  syncState(state, stops, nowMs, dt, weatherPreset = "beijing_dusk") {
    this.root.position.set(state.x, state.y || 0, state.z);
    this.root.rotation.order = "YXZ";
    this.root.rotation.y = state.heading;
    this.root.rotation.x = state.roadPitch || 0;

    // Live Air-Suspension Bounce (state.bounceY) + Kneeling Height on bodyGroup while wheels stay glued to asphalt!
    const targetKneelY = state.kneeling ? -0.11 : 0.0;
    const targetKneelRoll = state.kneeling ? -0.048 : 0.0;
    state._kneelY = (state._kneelY || 0) + (targetKneelY - (state._kneelY || 0)) * Math.min(1, dt * 4.5);
    this.bodyGroup.position.y = state._kneelY + (state.bounceY || 0);
    this.bodyGroup.rotation.x = state.pitch;
    this.bodyGroup.rotation.z = state.roll + targetKneelRoll;

    for (const w of this.wheels) {
      w.spin.rotation.x -= state.wheelSpinDelta;
      if (w.isFront) w.pivot.rotation.y = state.steerAngle;
    }
    if (this.steeringWheel) {
      this.steeringWheel.rotation.set(0.74, 0, 0);
      this.steeringWheel.rotateY(state.steerAngle * 8.2);
    }

    const fTarget = state.doorF ? 1 : 0, rTarget = state.doorR ? 1 : 0;
    state._doorFAnim = (state._doorFAnim || 0) + (fTarget - (state._doorFAnim || 0)) * Math.min(1, dt * 4.2);
    state._doorRAnim = (state._doorRAnim || 0) + (rTarget - (state._doorRAnim || 0)) * Math.min(1, dt * 4.2);
    const maxOpen = Math.PI * 0.48;
    if (this.frontDoorL && this.frontDoorR) { this.frontDoorL.rotation.y = -state._doorFAnim * maxOpen; this.frontDoorR.rotation.y = state._doorFAnim * maxOpen; }
    if (this.rearDoorL && this.rearDoorR)   { this.rearDoorL.rotation.y  = -state._doorRAnim * maxOpen; this.rearDoorR.rotation.y  = state._doorRAnim * maxOpen; }

    if (this.wiperL && this.wiperR) {
      if (state.wipers) {
        state._wiperPhase = (state._wiperPhase || 0) + dt * 4.2;
        const sweep = Math.sin(state._wiperPhase) * 0.62;
        this.wiperL.rotation.z = -0.15 + sweep; this.wiperR.rotation.z = 0.15 + sweep;
      } else {
        this.wiperL.rotation.z += (-0.75 - this.wiperL.rotation.z) * Math.min(1, dt * 6);
        this.wiperR.rotation.z += ( 0.75 - this.wiperR.rotation.z) * Math.min(1, dt * 6);
      }
    }

    const headIntensity = !state.lights ? 0 : (state.highBeam ? 86 : 52);
    this.headlightL.intensity = headIntensity; this.headlightR.intensity = headIntensity;
    this.headlightL.target.position.y = state.highBeam ? 1.1 : 0.0;
    this.headlightR.target.position.y = state.highBeam ? 1.1 : 0.0;

    const beamVis = !!state.lights;
    const isDark = weatherPreset === "beijing_night" || weatherPreset === "beijing_dusk";
    this.beamMat.uniforms.uOpacity.value = !beamVis ? 0.0 : ((isDark ? 0.15 : 0.05) * (state.highBeam ? 1.45 : 1.0));
    for (const bm of this.beamMeshes) { bm.visible = beamVis; bm.rotation.x = state.highBeam ? 0.01 : -0.045; }
    if (this.beamDust) {
      this.beamDust.visible = beamVis && isDark;
      if (this.beamDust.visible) {
        const pos = this.beamDust.geometry.attributes.position.array;
        const zMove = (Math.abs(state.speed) * 0.5 + 0.6) * dt;
        for (let i = 0; i < pos.length; i += 3) {
          pos[i] += Math.sin(nowMs * 0.001 + i) * 0.18 * dt;
          pos[i + 1] += Math.cos(nowMs * 0.0008 + i) * 0.10 * dt;
          pos[i + 2] += zMove;
          if (pos[i + 2] > -6.5) pos[i + 2] = -30.5;
        }
        this.beamDust.geometry.attributes.position.needsUpdate = true;
      }
    }

    this.headlightLensMat.color.setRGB(
      state.lights ? (state.highBeam ? 4.4 : 3.0) : 0.28,
      state.lights ? (state.highBeam ? 4.2 : 2.8) : 0.28,
      state.lights ? (state.highBeam ? 3.8 : 2.3) : 0.30
    );
    const braking = state.brake > 0.08 || state.parkBrake;
    this.brakeLightMat.color.setRGB(braking ? 4.0 : 0.30, braking ? 0.16 : 0.03, braking ? 0.12 : 0.02);
    const reversing = state.gear === "R";
    this.reverseLightMat.color.setRGB(reversing ? 2.6 : 0.18, reversing ? 2.6 : 0.18, reversing ? 2.5 : 0.20);

    const blinkPulse = Math.floor(nowMs / 420) % 2 === 0;
    const bLOn = (state.blinkL || state.hazards) && blinkPulse;
    const bROn = (state.blinkR || state.hazards) && blinkPulse;
    this.blinkLMat.color.setRGB(bLOn ? 3.4 : 0.24, bLOn ? 1.7 : 0.12, bLOn ? 0.05 : 0.02);
    this.blinkRMat.color.setRGB(bROn ? 3.4 : 0.24, bROn ? 1.7 : 0.12, bROn ? 0.05 : 0.02);

    const cabOn = !!state.cabinLights;
    for (const pt of this.cabinLights) pt.intensity = cabOn ? 6.8 : 0.0;
    this.cabinStripMat.color.setRGB(cabOn ? 1.85 : 0.15, cabOn ? 1.92 : 0.15, cabOn ? 2.05 : 0.18);

    const swMap = { doorF: state.doorF, doorR: state.doorR, kneel: state.kneeling, hazards: state.hazards, lights: state.lights, cabin: state.cabinLights, wipers: state.wipers, park: state.parkBrake };
    for (const [id, on] of Object.entries(swMap)) {
      const sw = this.switchMeshes[id];
      if (sw) sw.mat.color.copy(on ? sw.onColor : sw.offColor);
    }

    this.cluster.update({
      routeId: this.routeSpec.id, isElectric: this.routeSpec.isElectric,
      speedKmh: Math.abs(state.speed) * 3.6, rpm: state.rpm, throttle: state.throttle, brake: state.brake,
      gear: state.gear, airBar: state.airBar, blinkL: bLOn, blinkR: bROn,
      lights: state.lights, highBeam: state.highBeam, parkBrake: state.parkBrake,
      doorF: state.doorF, doorR: state.doorR, kneeling: state.kneeling, clock: state.clockStr,
    }, nowMs);
    this.ibis.update(state, stops, { x: state.x, z: state.z }, state.heading, nowMs);
  }
}
