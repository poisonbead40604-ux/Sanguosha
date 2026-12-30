// Museum-Grade Hard-Surface 12m Low-Floor European City Bus (Scania Citywide LF / MAN Lion's City Style)
// Full Exterior Clearcoat Hard-Surface Modeling + Live Side Mirror Cameras + Interactive VDV Cockpit + Full Passenger Cabin!
import * as THREE from "three";
import {
  createBusBodyPBR,
  createBusInteriorTextures,
  createDestinationBoardTexture,
  LiveDashboardCluster,
  LiveIBISDisplay,
} from "./textures.js";

export class RealisticCityBus {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();       // World X/Z position & yaw heading
    this.bodyGroup = new THREE.Group();  // Suspension pitch/roll/kneeling group
    this.root.add(this.bodyGroup);
    this.scene.add(this.root);

    // Interactive / animated handles
    this.wheels = [];       // { pivot?, spinMesh, isFront }
    this.steeringWheel = null;
    this.wiperL = null;
    this.wiperR = null;
    this.frontDoorL = null;
    this.frontDoorR = null;
    this.rearDoorL = null;
    this.rearDoorR = null;
    this.clickables = [];   // 3D cockpit buttons for direct mouse clicking!
    this.switchMeshes = {}; // id -> { mesh, onColor, offColor }

    // Real-time 3D Side Mirror Cameras + RenderTargets!
    this.mirrorLeftRT = new THREE.WebGLRenderTarget(256, 384, { depthBuffer: true });
    this.mirrorRightRT = new THREE.WebGLRenderTarget(256, 384, { depthBuffer: true });
    this.mirrorLeftCam = new THREE.PerspectiveCamera(44, 256 / 384, 0.25, 190);
    this.mirrorRightCam = new THREE.PerspectiveCamera(44, 256 / 384, 0.25, 190);
    this.bodyGroup.add(this.mirrorLeftCam);
    this.bodyGroup.add(this.mirrorRightCam);
    // Position cameras on the exterior mirror housings looking cleanly back down the bus flanks & lanes!
    this.mirrorLeftCam.position.set(-1.54, 2.02, -5.65);
    this.mirrorLeftCam.rotation.set(-0.08, Math.PI + 0.12, 0);
    this.mirrorRightCam.position.set(1.54, 2.02, -5.65);
    this.mirrorRightCam.rotation.set(-0.08, Math.PI - 0.12, 0);

    // Live cockpit displays
    this.cluster = new LiveDashboardCluster();
    this.ibis = new LiveIBISDisplay();

    // Lighting handles
    this.headlightL = null;
    this.headlightR = null;
    this.cabinLights = [];
    this.headlightLensMat = null;
    this.drlMat = null;
    this.tailLightMat = null;
    this.brakeLightMat = null;
    this.reverseLightMat = null;
    this.blinkLMat = null;
    this.blinkRMat = null;
    this.cabinStripMat = null;

    this._buildMaterials();
    this._buildExteriorBody();
    this._buildWheels();
    this._buildDoors();
    this._buildMirrorsAndWipers();
    this._buildCockpit();
    this._buildPassengerCabin();
    this._buildLights();
  }

  _buildMaterials() {
    const bodyPBR = createBusBodyPBR();
    const intTex = createBusInteriorTextures();
    const destTex = createDestinationBoardTexture("100", "ALEXANDERPLATZ", "VIA UNTER DEN LINDEN");

    // Iconic Berlin Clearcoat Metallic Yellow Paint (Make-It-Real Pillar 2!)
    this.m = {
      paintYellow: new THREE.MeshPhysicalMaterial({
        map: bodyPBR.map,
        normalMap: bodyPBR.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.24,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      }),
      paintYellowFlat: new THREE.MeshPhysicalMaterial({
        color: 0xf4ba14,
        roughness: 0.22,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      }),
      glossBlack: new THREE.MeshPhysicalMaterial({
        color: 0x10141a,
        roughness: 0.14,
        metalness: 0.35,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      }),
      matteTrim: new THREE.MeshStandardMaterial({
        color: 0x1b2028,
        roughness: 0.78,
        metalness: 0.12,
      }),
      chrome: new THREE.MeshPhysicalMaterial({
        color: 0xdce4ee,
        roughness: 0.12,
        metalness: 0.96,
        clearcoat: 0.85,
        clearcoatRoughness: 0.06,
      }),
      alloyRim: new THREE.MeshPhysicalMaterial({
        color: 0xbac4d0,
        roughness: 0.24,
        metalness: 0.90,
        clearcoat: 0.7,
        clearcoatRoughness: 0.12,
      }),
      tireRubber: new THREE.MeshStandardMaterial({
        color: 0x191b1f,
        normalMap: intTex.tireNormal,
        normalScale: new THREE.Vector2(1.4, 1.4),
        roughness: 0.86,
        metalness: 0.04,
      }),
      // Crystal-clear automotive safety glass (see-through from cockpit, gleaming reflection outside!)
      windshieldGlass: new THREE.MeshPhysicalMaterial({
        color: 0xdcf0ff,
        roughness: 0.05,
        metalness: 0.05,
        transparent: true,
        opacity: 0.19,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        depthWrite: false,
      }),
      sideGlass: new THREE.MeshPhysicalMaterial({
        color: 0x9ec5e0,
        roughness: 0.06,
        metalness: 0.08,
        transparent: true,
        opacity: 0.30,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        depthWrite: false,
      }),
      // Interior automotive materials
      busFloor: new THREE.MeshStandardMaterial({
        map: intTex.floorMap,
        normalMap: intTex.floorNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughness: 0.68,
        metalness: 0.05,
      }),
      seatMoquette: new THREE.MeshStandardMaterial({
        map: intTex.seatMap,
        normalMap: intTex.seatNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.88,
        metalness: 0.02,
      }),
      seatShell: new THREE.MeshPhysicalMaterial({
        color: 0x262e3a,
        roughness: 0.42,
        metalness: 0.1,
        clearcoat: 0.4,
        clearcoatRoughness: 0.22,
      }),
      dashLeather: new THREE.MeshPhysicalMaterial({
        color: 0x1c2129,
        normalMap: intTex.dashNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: 0.56,
        metalness: 0.08,
        clearcoat: 0.25,
        clearcoatRoughness: 0.32,
      }),
      dashGrey: new THREE.MeshStandardMaterial({
        color: 0x323a46,
        normalMap: intTex.dashNormal,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.52,
        metalness: 0.22,
      }),
      ceilingPanel: new THREE.MeshStandardMaterial({
        color: 0xd6dce4,
        roughness: 0.72,
        metalness: 0.04,
      }),
      poleYellow: new THREE.MeshPhysicalMaterial({
        color: 0xfacc15,
        roughness: 0.22,
        metalness: 0.35,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
      }),
      destBoard: new THREE.MeshBasicMaterial({
        map: destTex,
        color: new THREE.Color(1.45, 1.35, 1.15),
        toneMapped: false,
      }),
      clusterScreen: new THREE.MeshBasicMaterial({
        map: this.cluster.texture,
        color: new THREE.Color(1.18, 1.18, 1.18),
        toneMapped: false,
      }),
      ibisScreen: new THREE.MeshBasicMaterial({
        map: this.ibis.texture,
        color: new THREE.Color(1.12, 1.12, 1.12),
        toneMapped: false,
      }),
      mirrorL: new THREE.MeshBasicMaterial({ map: this.mirrorLeftRT.texture }),
      mirrorR: new THREE.MeshBasicMaterial({ map: this.mirrorRightRT.texture }),
    };

    // Dynamic HDR emissive vehicle light materials (Selective Bloom!)
    this.headlightLensMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.0, 2.5), toneMapped: false });
    this.drlMat           = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 2.2, 2.6), toneMapped: false });
    this.tailLightMat     = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.14, 0.10), toneMapped: false });
    this.brakeLightMat    = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.04, 0.03), toneMapped: false });
    this.reverseLightMat  = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.2, 0.22), toneMapped: false });
    this.blinkLMat        = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.14, 0.02), toneMapped: false });
    this.blinkRMat        = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.14, 0.02), toneMapped: false });
    this.cabinStripMat    = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.85, 1.92, 2.05), toneMapped: false });
  }

  _addBox(parent, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, cast = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  _buildExteriorBody() {
    const g = this.bodyGroup;
    const W = 2.55;
    const hw = W / 2; // 1.275

    // 1. UNDERBODY CHASSIS FLOOR & STEP PLATFORMS (Low-Floor 0.36m entry!)
    this._addBox(g, this.m.matteTrim, 0, 0.29, 0, W - 0.08, 0.12, 11.75);
    this._addBox(g, this.m.busFloor,  0, 0.36, -0.1, W - 0.16, 0.03, 11.55, 0, 0, 0, false);

    // 2. ROOF STRUCTURE + HARD-SURFACE STREAMLINED HVAC POD & FAIRINGS
    this._addBox(g, this.m.paintYellowFlat, 0, 3.04, 0.10, W - 0.06, 0.14, 11.55);
    this._addBox(g, this.m.ceilingPanel,    0, 2.95, 0.10, W - 0.22, 0.04, 11.35, 0, 0, 0, false);
    // Beveled roof edge cant rails (gives rounded modern Scania/MAN silhouette!)
    for (const s of [-1, 1]) {
      this._addBox(g, this.m.paintYellowFlat, s * (hw - 0.07), 2.96, 0.1, 0.14, 0.18, 11.65, 0, 0, s * 0.24);
    }
    // Streamlined Rooftop Air-Conditioning / Battery Pod with louvered intake vents & aerodynamic nose
    this._addBox(g, this.m.paintYellowFlat, 0, 3.24, -0.6, 1.88, 0.28, 4.6);
    this._addBox(g, this.m.matteTrim,       0, 3.39, -0.6, 1.56, 0.05, 4.1);
    this._addBox(g, this.m.paintYellowFlat, 0, 3.19, -3.15, 1.76, 0.22, 0.75, 0.32, 0, 0); // Aero nose ramp
    this._addBox(g, this.m.paintYellowFlat, 0, 3.19,  1.95, 1.76, 0.22, 0.75, -0.32, 0, 0);
    for (const fz of [-1.8, -0.6, 0.6]) {
      const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 16), this.m.glossBlack);
      fan.position.set(0, 3.41, fz);
      g.add(fan);
    }
    // Roof emergency escape hatches (x2)
    this._addBox(g, this.m.glossBlack, 0, 3.13, -4.15, 0.85, 0.07, 0.75);
    this._addBox(g, this.m.glossBlack, 0, 3.13,  3.75, 0.85, 0.07, 0.75);

    // 3. LEFT SIDE WALL (Driver side, x = -1.275 — solid lower panels + deep wheel arches + panoramic windows!)
    // Lower skirt panels segmented cleanly around front (z=-3.35) and rear (z=+2.65) wheel wells
    const leftSegments = [
      [-5.82, -4.12],
      [-2.58,  1.88],
      [ 3.42,  5.85],
    ];
    for (const [z0, z1] of leftSegments) {
      const len = z1 - z0;
      const zm = (z0 + z1) * 0.5;
      this._addBox(g, this.m.paintYellow, -hw + 0.04, 0.88, zm, 0.08, 1.16, len);
    }
    // Upper wheel-arch bridge + dark inner wheel-well liners + chamfered rubber fender flares on left side
    for (const wz of [-3.35, 2.65]) {
      this._addBox(g, this.m.paintYellowFlat, -hw + 0.04, 1.32, wz, 0.08, 0.30, 1.62);
      this._addBox(g, this.m.matteTrim,       -hw - 0.01, 1.16, wz, 0.07, 0.07, 1.56);
      this._addBox(g, this.m.matteTrim,       -hw + 0.42, 0.72, wz, 0.64, 0.88, 1.48, 0, 0, 0, false); // Wheelhouse tub
    }
    // Black window mullions & sleek panoramic side windows (left side)
    this._addBox(g, this.m.glossBlack, -hw + 0.04, 2.86, 0.0, 0.08, 0.24, 11.75); // Upper black window header
    const pillarZs = [-5.78, -3.95, -2.05, -0.15, 1.75, 3.65, 5.78];
    for (const pz of pillarZs) {
      this._addBox(g, this.m.glossBlack, -hw + 0.045, 2.15, pz, 0.09, 1.48, 0.14);
    }
    // Panoramic clearcoat left windows
    this._addBox(g, this.m.sideGlass, -hw + 0.02, 2.15, 0.0, 0.03, 1.36, 11.35, 0, 0, 0, false);

    // 4. RIGHT SIDE WALL (Curbside, x = +1.275 — with OPEN doorways for animated Front & Center Doors!)
    // Front door opening: z = -5.60..-4.30 | Center door opening: z = -1.00..+0.30
    const rightLowerSegs = [
      [-4.30, -4.12],
      [-2.58, -1.00],
      [ 0.30,  1.88],
      [ 3.42,  5.85],
    ];
    for (const [z0, z1] of rightLowerSegs) {
      const len = z1 - z0;
      const zm = (z0 + z1) * 0.5;
      this._addBox(g, this.m.paintYellow, hw - 0.04, 0.88, zm, 0.08, 1.16, len);
    }
    for (const wz of [-3.35, 2.65]) {
      this._addBox(g, this.m.paintYellowFlat, hw - 0.04, 1.32, wz, 0.08, 0.30, 1.62);
      this._addBox(g, this.m.matteTrim,       hw + 0.01, 1.16, wz, 0.07, 0.07, 1.56);
      this._addBox(g, this.m.matteTrim,       hw - 0.42, 0.72, wz, 0.64, 0.88, 1.48, 0, 0, 0, false); // Wheelhouse tub
    }
    this._addBox(g, this.m.glossBlack, hw - 0.04, 2.86, 0.0, 0.08, 0.24, 11.75);
    // Right-side window pillars (skip door openings)
    for (const pz of [-5.78, -4.28, -2.55, -1.02, 0.32, 2.10, 3.90, 5.78]) {
      this._addBox(g, this.m.glossBlack, hw - 0.045, 2.15, pz, 0.09, 1.48, 0.14);
    }
    // Right-side glass panes between doors
    this._addBox(g, this.m.sideGlass, hw - 0.02, 2.15, -2.65, 0.03, 1.36, 3.22, 0, 0, 0, false);
    this._addBox(g, this.m.sideGlass, hw - 0.02, 2.15,  3.06, 0.03, 1.36, 5.42, 0, 0, 0, false);
    // Side LED Destination Display mounted behind the right glass right beside the front door!
    this._addBox(g, this.m.destBoard, hw - 0.05, 2.52, -3.35, 0.03, 0.28, 1.25, 0, 0, 0, false);

    // Side amber marker LEDs along both lower skirts
    for (const s of [-1, 1]) {
      for (const mz of [-4.6, -1.5, 1.2, 4.6]) {
        if (s > 0 && Math.abs(mz + 4.6) < 0.7) continue;
        this._addBox(g, this.m.paintYellowFlat, s * (hw + 0.015), 0.56, mz, 0.03, 0.06, 0.14);
      }
    }

    // 5. SCULPTED AERODYNAMIC FRONT FASCIA (z = -5.95 — Iconic Scania Citywide / MAN Modern Look!)
    // Heavy contoured front bumper + lower dark radiator chin spoiler + fog lights
    this._addBox(g, this.m.paintYellowFlat, 0, 0.54, -5.92, W, 0.44, 0.24);
    this._addBox(g, this.m.matteTrim,       0, 0.34, -5.98, W - 0.14, 0.14, 0.16);
    this._addBox(g, this.m.glossBlack,      0, 0.96, -5.92, W - 0.10, 0.46, 0.18); // Sculpted front mask panel
    // Front horizontal chrome grille slats + transit emblem badge
    for (const gy of [0.84, 0.94, 1.04]) {
      this._addBox(g, this.m.chrome, 0, gy, -6.02, 1.15, 0.028, 0.03);
    }
    // Authentic German License Plate ("B · VG 2026")
    this._addBox(g, this.m.chrome, 0, 0.55, -6.05, 0.54, 0.13, 0.02);

    // Dual Recessed LED Projector Headlight Housings + DRL Light-Guides + Front Indicators
    for (const s of [-1, 1]) {
      this._addBox(g, this.m.glossBlack,      s * 0.95, 0.94, -5.98, 0.48, 0.28, 0.10);
      this._addBox(g, this.headlightLensMat,  s * 0.89, 0.95, -6.03, 0.24, 0.13, 0.03, 0, 0, 0, false);
      this._addBox(g, this.drlMat,            s * 0.94, 0.84, -6.035, 0.42, 0.035, 0.02, 0, 0, 0, false);
      this._addBox(g, s < 0 ? this.blinkLMat : this.blinkRMat, s * 1.14, 0.98, -6.03, 0.11, 0.14, 0.03, 0, 0, 0, false);
      // Lower bumper fog lamps
      this._addBox(g, this.drlMat,            s * 0.96, 0.50, -6.04, 0.16, 0.08, 0.02, 0, 0, 0, false);
    }

    // Sloped A-Pillars + Panoramic Raked Front Windshield + Glowing Amber LED Matrix Brow!
    for (const s of [-1, 1]) {
      this._addBox(g, this.m.glossBlack, s * (hw - 0.06), 2.08, -5.85, 0.14, 1.88, 0.16, -0.07, 0, 0);
    }
    this._addBox(g, this.m.glossBlack,      0, 2.86, -5.82, W - 0.06, 0.42, 0.24, -0.08, 0, 0); // Destination brow bezel
    this._addBox(g, this.m.paintYellowFlat, 0, 3.06, -5.75, W - 0.12, 0.12, 0.34, 0.18, 0, 0);  // Aero brow cap
    // Glowing Front Amber LED Matrix Destination Sign ("100 ALEXANDERPLATZ")
    this._addBox(g, this.m.destBoard,       0, 2.84, -5.945, 2.08, 0.33, 0.02, -0.08, 0, 0, false);
    // Crystal-Clear Tinted Raked Panoramic Windshield
    this._addBox(g, this.m.windshieldGlass, 0, 1.94, -5.88, W - 0.22, 1.54, 0.03, -0.07, 0, 0, false);

    // 6. REAR ENGINE BAY FASCIA (z = +5.95 — Louvered Cooling Grille, LED Brake/Tail/Reverse Bars!)
    this._addBox(g, this.m.paintYellowFlat, 0, 1.52,  5.90, W, 2.35, 0.22);
    this._addBox(g, this.m.glossBlack,      0, 2.66,  5.90, W - 0.08, 0.62, 0.20); // Rear tinted glass & route box
    this._addBox(g, this.m.matteTrim,       0, 0.44,  5.94, W, 0.32, 0.18); // Rear bumper
    // Louvered rear diesel engine radiator grille slats
    for (let ry = 0.80; ry <= 1.50; ry += 0.11) {
      this._addBox(g, this.m.matteTrim, 0, ry, 6.02, 1.52, 0.04, 0.04);
    }
    // Rear LED light clusters (Tail + High-Intensity Brake + Reverse + Indicators + Roof 3rd Brake Light!)
    for (const s of [-1, 1]) {
      this._addBox(g, this.m.glossBlack,    s * 1.05, 1.18, 6.01, 0.32, 0.78, 0.06);
      this._addBox(g, this.tailLightMat,    s * 1.05, 1.38, 6.045, 0.24, 0.18, 0.02, 0, 0, 0, false);
      this._addBox(g, this.brakeLightMat,   s * 1.05, 1.16, 6.045, 0.24, 0.20, 0.02, 0, 0, 0, false);
      this._addBox(g, this.reverseLightMat, s * 1.05, 0.96, 6.045, 0.24, 0.12, 0.02, 0, 0, 0, false);
      this._addBox(g, s < 0 ? this.blinkLMat : this.blinkRMat, s * 1.05, 0.82, 6.045, 0.24, 0.11, 0.02, 0, 0, 0, false);
    }
    // High-mounted 3rd LED Brake Light + rear route number "100"
    this._addBox(g, this.brakeLightMat, 0, 2.94, 6.01, 0.75, 0.07, 0.03, 0, 0, 0, false);
    // Chrome twin exhaust tailpipe under left rear corner
    const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.45, 10), this.m.chrome);
    exh.rotation.x = Math.PI / 2;
    exh.position.set(-0.88, 0.26, 6.02);
    g.add(exh);
  }

  _buildWheels() {
    const makeWheel = (isDualRear) => {
      const spin = new THREE.Group();
      const tireW = isDualRear ? 0.56 : 0.31;
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.50, tireW, 28), this.m.tireRubber);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      spin.add(tire);

      // Deep-dish sculpted alloy rim + center axle hub + 10 chrome lug nuts!
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, tireW + 0.02, 20), this.m.alloyRim);
      rim.rotation.z = Math.PI / 2;
      spin.add(rim);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, tireW + 0.07, 14), this.m.matteTrim);
      hub.rotation.z = Math.PI / 2;
      spin.add(hub);

      // Lug bolts (make wheel rotation visibly crisp!)
      const lugGeo = new THREE.CylinderGeometry(0.018, 0.018, tireW + 0.05, 6);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const lug = new THREE.Mesh(lugGeo, this.m.chrome);
        lug.rotation.z = Math.PI / 2;
        lug.position.set(0, Math.cos(a) * 0.22, Math.sin(a) * 0.22);
        spin.add(lug);
      }
      return spin;
    };

    // Front Steerable Axle (z = -3.35) + Rear Twin-Tire Drive Axle (z = +2.65)
    const wheelSpecs = [
      { x: -1.10, z: -3.35, front: true },
      { x:  1.10, z: -3.35, front: true },
      { x: -0.98, z:  2.65, front: false },
      { x:  0.98, z:  2.65, front: false },
    ];
    for (const ws of wheelSpecs) {
      const pivot = new THREE.Group();
      pivot.position.set(ws.x, 0.50, ws.z);
      const spin = makeWheel(!ws.front);
      pivot.add(spin);
      this.root.add(pivot); // Mounted to root (wheels stay planted on asphalt while body kneels/pitches!)
      this.wheels.push({ pivot, spin, isFront: ws.front });
    }
  }

  _buildDoors() {
    // Dual Animated Pneumatic Transit Doors on the curbside (+X side)
    const buildDoorLeaf = (width, hingeSide) => {
      const pivot = new THREE.Group();
      const offset = hingeSide * (width / 2);
      // Black aluminum outer frame + yellow lower kickplate + full clearcoat glass window + yellow grab bar!
      this._addBox(pivot, this.m.glossBlack,      0, 1.15, offset, 0.06, 2.28, width - 0.02);
      this._addBox(pivot, this.m.paintYellowFlat, 0.01, 0.42, offset, 0.05, 0.62, width - 0.10);
      this._addBox(pivot, this.m.sideGlass,       0, 1.48, offset, 0.025, 1.45, width - 0.12, 0, 0, 0, false);
      this._addBox(pivot, this.m.poleYellow,     -0.06, 1.25, offset, 0.03, 0.03, width - 0.20, 0, 0, 0, false);
      return pivot;
    };

    const makePair = (zCenter) => {
      const x = 1.24;
      const y = 0.38;
      const left = buildDoorLeaf(0.62, 1);
      left.position.set(x, y, zCenter - 0.62);
      const right = buildDoorLeaf(0.62, -1);
      right.position.set(x, y, zCenter + 0.62);
      this.bodyGroup.add(left);
      this.bodyGroup.add(right);
      return [left, right];
    };

    [this.frontDoorL, this.frontDoorR] = makePair(-4.95);
    [this.rearDoorL,  this.rearDoorR]  = makePair(-0.35);
  }

  _buildMirrorsAndWipers() {
    const g = this.bodyGroup;
    // Authentic Cantilevered Exterior Bus Mirror Arms + Live 3D Rearview Mirror Glass!
    for (const s of [-1, 1]) {
      // Swept forward mounting arm from A-pillar
      this._addBox(g, this.m.matteTrim, s * 1.38, 2.28, -5.88, 0.34, 0.06, 0.07);
      this._addBox(g, this.m.matteTrim, s * 1.54, 2.02, -5.94, 0.06, 0.56, 0.07);
      // Aerodynamic clearcoat mirror casing
      const housing = this._addBox(g, this.m.glossBlack, s * 1.54, 2.02, -5.95, 0.24, 0.56, 0.11, 0, s * -0.22, 0);
      // LIVE 3D MIRROR GLASS facing backward toward the driver's eye!
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.20, 0.50),
        s < 0 ? this.m.mirrorL : this.m.mirrorR
      );
      glass.position.set(0, 0, 0.058);
      // Flip X UVs so mirror reflects like a real glass mirror!
      glass.scale.x = -1;
      housing.add(glass);
    }

    // Dual Pantograph Animated Windshield Wiper Arms at the base of the windshield!
    const makeWiper = (xPivot) => {
      const piv = new THREE.Group();
      piv.position.set(xPivot, 1.22, -5.93);
      this._addBox(piv, this.m.matteTrim, 0, 0.34, -0.02, 0.03, 0.72, 0.025, 0, 0, 0, false);
      this._addBox(piv, this.m.glossBlack, 0, 0.64, -0.01, 0.025, 0.68, 0.02, 0, 0, 0, false);
      g.add(piv);
      return piv;
    };
    this.wiperL = makeWiper(-0.62);
    this.wiperR = makeWiper(0.54);
  }

  _buildCockpit() {
    const g = this.bodyGroup;
    const dx = -0.68; // Left-hand drive European bus driver center!

    // Raised Driver Seat Platform + Ergonomic Air-Suspended Driver Seat
    this._addBox(g, this.m.matteTrim,    dx, 0.54, -4.75, 0.92, 0.36, 1.25);
    this._addBox(g, this.m.seatMoquette, dx, 0.98, -4.55, 0.54, 0.14, 0.52);
    this._addBox(g, this.m.seatMoquette, dx, 1.44, -4.28, 0.52, 0.78, 0.12, -0.10, 0, 0);
    // Clear Glass Protective Driver Partition Behind Seat (keeps right sightline & IBIS GPS 100% unobstructed!)
    this._addBox(g, this.m.matteTrim,       dx + 0.48, 1.38, -4.12, 0.06, 1.72, 0.10);
    this._addBox(g, this.m.windshieldGlass, dx + 0.48, 1.65, -4.38, 0.025, 1.15, 0.48, 0, 0, 0, false);
    this._addBox(g, this.m.windshieldGlass, dx,        1.75, -4.08, 0.94, 1.45, 0.03, 0, 0, 0, false);

    // Wrap-Around VDV Ergonomic Dashboard Console (Soft-Touch Leatherette + Brushed Aluminum Accents!)
    this._addBox(g, this.m.dashLeather, dx,        1.14, -5.54, 1.06, 0.54, 0.54);
    this._addBox(g, this.m.dashLeather, dx + 0.66, 1.12, -5.34, 0.48, 0.52, 0.68, 0, -0.34, 0); // Right side switch wing
    this._addBox(g, this.m.dashLeather, dx - 0.52, 1.08, -5.18, 0.24, 0.48, 0.88);              // Left armrest console
    // Sculpted Instrument Cluster Sun-Hood Cowl (sits cleanly ABOVE the glowing gauges!)
    this._addBox(g, this.m.dashGrey,    dx,        1.62, -5.36, 0.76, 0.06, 0.36);
    this._addBox(g, this.m.dashGrey,    dx - 0.36, 1.47, -5.36, 0.05, 0.28, 0.34);
    this._addBox(g, this.m.dashGrey,    dx + 0.36, 1.47, -5.36, 0.05, 0.28, 0.34);

    // LIVE DIGITAL VDV INSTRUMENT CLUSTER SCREEN (Crystal-clear & UNOCCLUDED right through the steering wheel!)
    const clusterPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.25), this.m.clusterScreen);
    clusterPlane.position.set(dx, 1.46, -5.23);
    clusterPlane.rotation.x = -0.26;
    g.add(clusterPlane);

    // LIVE MOUNTED IBIS ROUTE COMPUTER & GPS TOUCHSCREEN (Right of Steering Wheel, raised cleanly into driver view!)
    this._addBox(g, this.m.matteTrim, dx + 0.58, 1.54, -5.26, 0.34, 0.23, 0.05, -0.22, -0.34, 0);
    const ibisPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.19), this.m.ibisScreen);
    ibisPlane.position.set(dx + 0.568, 1.545, -5.230);
    ibisPlane.rotation.set(-0.22, -0.34, 0);
    g.add(ibisPlane);

    // CLICKABLE 3D ROCKER SWITCHES ON THE DASHBOARD (Like Steam's "The Bus"!)
    const addSwitch = (id, label, x, y, z, onHex, offHex = 0x2a323e, rotY = -0.35) => {
      const mat = new THREE.MeshBasicMaterial({ color: onHex, toneMapped: false });
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.034), mat);
      btn.position.set(x, y, z);
      btn.rotation.set(-0.45, rotY, 0);
      btn.userData = { switchId: id, label };
      g.add(btn);
      this.clickables.push(btn);
      this.switchMeshes[id] = { mesh: btn, mat, onColor: new THREE.Color(onHex), offColor: new THREE.Color(offHex) };
    };

    // Right Console Door & Transit Controls (Front Door, Rear Door, Kneel, Hazards, Interior Lights, Wipers, Headlights, Park Brake)
    addSwitch("doorF",    "Front Door [1]",   dx + 0.54, 1.38, -5.12, 0xffaa00);
    addSwitch("doorR",    "Rear Door [2]",    dx + 0.62, 1.38, -5.09, 0xffaa00);
    addSwitch("kneel",    "Kneel Bus [K]",    dx + 0.70, 1.38, -5.06, 0x38bdf8);
    addSwitch("hazards",  "Hazards [X]",      dx + 0.78, 1.38, -5.03, 0xef4444);
    addSwitch("lights",   "Headlights [L]",   dx + 0.54, 1.31, -5.07, 0x22c55e);
    addSwitch("cabin",    "Cabin Lights [I]", dx + 0.62, 1.31, -5.04, 0xfef08a);
    addSwitch("wipers",   "Wipers [R]",       dx + 0.70, 1.31, -5.01, 0x60a5fa);
    addSwitch("park",     "Park Brake [P]",   dx - 0.48, 1.32, -5.02, 0xef4444, 0x334155, 0);

    // Steering Column + Sculpted 4-Spoke Heavy Bus Steering Wheel (positioned cleanly inside cockpit FOV!)
    const colPivot = new THREE.Group();
    colPivot.position.set(dx, 1.26, -5.06);
    colPivot.rotation.x = 0.74;
    g.add(colPivot);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.34, 12), this.m.matteTrim);
    shaft.position.set(0, -0.08, 0);
    colPivot.add(shaft);
    // Left turn-signal stalk & right retarder/wiper stalk
    this._addBox(colPivot, this.m.matteTrim, -0.14, 0.02, 0, 0.18, 0.018, 0.018, 0, 0, -0.15, false);
    this._addBox(colPivot, this.m.matteTrim,  0.14, 0.02, 0, 0.18, 0.018, 0.018, 0, 0,  0.15, false);

    this.steeringWheel = new THREE.Group();
    this.steeringWheel.position.set(0, 0.12, 0);
    colPivot.add(this.steeringWheel);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.022, 12, 32), this.m.dashLeather);
    rim.rotation.x = Math.PI / 2;
    this.steeringWheel.add(rim);
    const centerPad = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.092, 0.045, 16), this.m.dashGrey);
    this.steeringWheel.add(centerPad);
    // Chrome center horn emblem + 4 ergonomic spokes
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.052, 12), this.m.chrome);
    this.steeringWheel.add(badge);
    for (const ang of [-0.35, Math.PI + 0.35, Math.PI * 0.5 - 0.38, Math.PI * 0.5 + 0.38]) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.036), this.m.dashGrey);
      sp.position.set(Math.cos(ang) * 0.11, -0.005, Math.sin(ang) * 0.11);
      sp.rotation.y = -ang;
      this.steeringWheel.add(sp);
    }

    // Overhead tinted driver sun visor + interior overhead convex cabin mirror
    this._addBox(g, this.m.glossBlack, dx, 2.58, -5.62, 0.72, 0.18, 0.03, 0.22, 0, 0, false);
    this._addBox(g, this.m.glossBlack,  0, 2.58, -5.54, 0.38, 0.14, 0.04, 0.18, 0, 0, false);
    // Electronic Farebox / Card Validator by the front door steps
    this._addBox(g, this.m.dashGrey,  0.42, 0.88, -4.95, 0.28, 1.02, 0.34);
    this._addBox(g, this.m.bvgYellow, 0.42, 1.44, -4.95, 0.24, 0.18, 0.22);
  }

  _buildPassengerCabin() {
    const g = this.bodyGroup;

    // 26 Sculpted Two-Tone Moquette Passenger Seats + Grab Handles (Left & Right Rows + Rear Bench!)
    const addSeat = (x, y, z, facing = -1) => {
      this._addBox(g, this.m.seatShell,    x, y + 0.22, z, 0.42, 0.44, 0.06, 0, 0, 0, false); // Pedestal
      this._addBox(g, this.m.seatMoquette, x, y + 0.46, z, 0.44, 0.08, 0.42, 0, 0, 0, false); // Cushion
      this._addBox(g, this.m.seatMoquette, x, y + 0.84, z - facing * 0.19, 0.44, 0.72, 0.08, facing * 0.08, 0, 0, false);
      this._addBox(g, this.m.poleYellow,   x, y + 1.22, z - facing * 0.21, 0.34, 0.035, 0.035, 0, 0, 0, false);
    };

    // Left-side paired seats
    for (const sz of [-3.1, -2.15, -1.2, -0.25, 0.75, 1.75, 2.85, 3.85, 4.85]) {
      const yLift = (sz > 1.5 && sz < 3.6) ? 0.56 : 0.38;
      addSeat(-0.96, yLift, sz, -1);
      addSeat(-0.50, yLift, sz, -1);
    }
    // Right-side paired seats (leaving space for front door & center stroller/wheelchair bay!)
    for (const sz of [-3.1, -2.15, 0.95, 1.95, 2.95, 3.95, 4.85]) {
      const yLift = (sz > 1.5 && sz < 3.6) ? 0.56 : 0.38;
      addSeat(0.96, yLift, sz, -1);
      addSeat(0.50, yLift, sz, -1);
    }
    // Rear 5-seat elevated back bench
    for (const rx of [-0.94, -0.47, 0.0, 0.47, 0.94]) {
      addSeat(rx, 0.62, 5.42, -1);
    }

    // Gleaming Yellow Powder-Coated Vertical Stanchion Poles & Overhead Handrails + Straps!
    const poleGeo = new THREE.CylinderGeometry(0.022, 0.022, 2.58, 8);
    for (const pz of [-3.7, -1.6, 0.45, 2.4, 4.3]) {
      for (const sx of [-0.36, 0.36]) {
        const pole = new THREE.Mesh(poleGeo, this.m.poleYellow);
        pole.position.set(sx, 1.66, pz);
        g.add(pole);
      }
    }
    // Long overhead longitudinal handrails along the cabin ceiling
    for (const sx of [-0.36, 0.36]) {
      this._addBox(g, this.m.poleYellow, sx, 2.38, 0.4, 0.036, 0.036, 8.8, 0, 0, 0, false);
    }
    // Twin Overhead LED Interior Cabin Strip Lights
    for (const sx of [-0.52, 0.52]) {
      this._addBox(g, this.cabinStripMat, sx, 2.91, 0.3, 0.10, 0.03, 9.6, 0, 0, 0, false);
    }
  }

  _buildLights() {
    const g = this.bodyGroup;

    // Dual Realistic Low-Beam / High-Beam Headlight SpotLights casting real light onto the wet road!
    const makeHeadlight = (x) => {
      const sp = new THREE.SpotLight(0xfff4e0, 42, 85, Math.PI * 0.27, 0.58, 1.35);
      sp.position.set(x, 0.96, -6.05);
      const tgt = new THREE.Object3D();
      tgt.position.set(x * 0.7, 0.0, -34.0);
      g.add(tgt);
      sp.target = tgt;
      g.add(sp);
      return sp;
    };
    this.headlightL = makeHeadlight(-0.90);
    this.headlightR = makeHeadlight(0.90);

    // Warm Interior Cabin PointLights (illuminating seats, yellow poles & spilling out the windows onto the wet road!)
    for (const cz of [-3.2, 1.8]) {
      const pt = new THREE.PointLight(0xfff2dc, 6.5, 11.5, 1.6);
      pt.position.set(0, 2.75, cz);
      g.add(pt);
      this.cabinLights.push(pt);
    }
  }

  // Render BOTH Live 3D Exterior Side Mirrors into their RenderTargets!
  renderMirrors(renderer, scene, quality) {
    if (quality === "performance") return;
    const prevTarget = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false; // Crisp fast mirror pass without re-rendering shadows

    renderer.setRenderTarget(this.mirrorLeftRT);
    renderer.render(scene, this.mirrorLeftCam);

    renderer.setRenderTarget(this.mirrorRightRT);
    renderer.render(scene, this.mirrorRightCam);

    renderer.shadowMap.enabled = prevShadow;
    renderer.setRenderTarget(prevTarget);
  }

  // Sync all animations, suspension roll/pitch/kneeling, doors, wipers, lights, wheels & live screens!
  syncState(state, stops, nowMs, dt) {
    // World position & yaw heading
    this.root.position.set(state.x, 0, state.z);
    this.root.rotation.y = state.heading;

    // Realistic Pneumatic Suspension (pitch under braking/accel, roll in turns, curbside kneeling!)
    const targetKneelY = state.kneeling ? -0.11 : 0.0;
    const targetKneelRoll = state.kneeling ? -0.048 : 0.0;
    this.bodyGroup.position.y += (targetKneelY - this.bodyGroup.position.y) * Math.min(1, dt * 4.5);
    this.bodyGroup.rotation.x = state.pitch;
    this.bodyGroup.rotation.z = state.roll + targetKneelRoll;

    // Front Wheel Ackermann Steer + All 4 Wheel Spins + 450° Cockpit Steering Wheel!
    for (const w of this.wheels) {
      w.spin.rotation.x -= state.wheelSpinDelta;
      if (w.isFront) w.pivot.rotation.y = state.steerAngle;
    }
    if (this.steeringWheel) {
      // Steering wheel rotates ~2.2 full turns lock-to-lock!
      this.steeringWheel.rotation.y = state.steerAngle * 7.8;
    }

    // Animated Pneumatic Doors (smooth inward-swing transit action!)
    const fTarget = state.doorF ? 1 : 0;
    const rTarget = state.doorR ? 1 : 0;
    state._doorFAnim = (state._doorFAnim || 0) + (fTarget - (state._doorFAnim || 0)) * Math.min(1, dt * 4.2);
    state._doorRAnim = (state._doorRAnim || 0) + (rTarget - (state._doorRAnim || 0)) * Math.min(1, dt * 4.2);
    const maxOpen = Math.PI * 0.48;
    this.frontDoorL.rotation.y = -state._doorFAnim * maxOpen;
    this.frontDoorR.rotation.y =  state._doorFAnim * maxOpen;
    this.rearDoorL.rotation.y  = -state._doorRAnim * maxOpen;
    this.rearDoorR.rotation.y  =  state._doorRAnim * maxOpen;

    // Animated Windshield Wipers!
    if (state.wipers) {
      state._wiperPhase = (state._wiperPhase || 0) + dt * 4.2;
      const sweep = Math.sin(state._wiperPhase) * 0.62;
      this.wiperL.rotation.z = -0.15 + sweep;
      this.wiperR.rotation.z =  0.15 + sweep;
    } else {
      this.wiperL.rotation.z += (-0.75 - this.wiperL.rotation.z) * Math.min(1, dt * 6);
      this.wiperR.rotation.z += ( 0.75 - this.wiperR.rotation.z) * Math.min(1, dt * 6);
    }

    // Headlights / High-Beams / Brake Lights / Reverse Lights / Blinking Indicators / Cabin Lights
    const headIntensity = !state.lights ? 0 : (state.highBeam ? 78 : 42);
    this.headlightL.intensity = headIntensity;
    this.headlightR.intensity = headIntensity;
    this.headlightL.target.position.y = state.highBeam ? 1.1 : 0.0;
    this.headlightR.target.position.y = state.highBeam ? 1.1 : 0.0;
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
    for (const pt of this.cabinLights) pt.intensity = cabOn ? 6.5 : 0.0;
    this.cabinStripMat.color.setRGB(cabOn ? 1.85 : 0.15, cabOn ? 1.92 : 0.15, cabOn ? 2.05 : 0.18);

    // Sync Cockpit Switch Indicator LEDs
    const swMap = {
      doorF: state.doorF, doorR: state.doorR, kneel: state.kneeling,
      hazards: state.hazards, lights: state.lights, cabin: state.cabinLights,
      wipers: state.wipers, park: state.parkBrake,
    };
    for (const [id, on] of Object.entries(swMap)) {
      const sw = this.switchMeshes[id];
      if (sw) sw.mat.color.copy(on ? sw.onColor : sw.offColor);
    }

    // Update Live VDV Instrument Cluster & IBIS Route Computer!
    this.cluster.update({
      speedKmh: Math.abs(state.speed) * 3.6,
      rpm: state.rpm,
      gear: state.gear,
      airBar: state.airBar,
      blinkL: bLOn,
      blinkR: bROn,
      lights: state.lights,
      highBeam: state.highBeam,
      parkBrake: state.parkBrake,
      doorF: state.doorF,
      doorR: state.doorR,
      kneeling: state.kneeling,
      clock: state.clockStr,
    }, nowMs);

    this.ibis.update(state, stops, { x: state.x, z: state.z }, state.heading, nowMs);
  }
}
