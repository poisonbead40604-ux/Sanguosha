// Ultra-Realistic Berlin-Inspired Boulevard, Wet Planar Road Reflections,
// Glass Bus Shelters, Cycling 3D Traffic Lights & Batched European Architecture
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import {
  createAsphaltPBR,
  createSidewalkPBR,
  createCobblePBR,
  createBuildingFacadeTexture,
  createTransitMapPosterTexture,
} from "./textures.js";

// Lightweight Static Box Merger to keep 1,000+ hard-surface architectural details at ~15 draw calls!
class BoxBatcher {
  constructor() {
    this.buckets = new Map();
  }
  add(matKey, x, y, z, sx, sy, sz, rotY = 0) {
    let arr = this.buckets.get(matKey);
    if (!arr) {
      arr = [];
      this.buckets.set(matKey, arr);
    }
    arr.push({ x, y, z, sx, sy, sz, rotY });
  }
  build(mats, parent, castShadowKeys = new Set(), receiveShadowKeys = new Set()) {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const dummy = new THREE.Object3D();
    for (const [key, list] of this.buckets.entries()) {
      const mat = mats[key];
      if (!mat || !list.length) continue;
      const inst = new THREE.InstancedMesh(unitBox, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.matrixAutoUpdate = false;
      inst.castShadow = castShadowKeys.has(key);
      inst.receiveShadow = receiveShadowKeys.has(key);
      parent.add(inst);
    }
  }
}

export const ROAD_LENGTH = 1360; // -680m to +680m boulevard + turnaround roundabouts at each end!
export const ROAD_HALF = ROAD_LENGTH / 2;

export const BUS_STOPS = [
  { id: 0, name: "Pariser Platz",     side: 1,  x: 7.75,  z:  360, dir: -1 },
  { id: 1, name: "Unter den Linden",  side: 1,  x: 7.75,  z:   40, dir: -1 },
  { id: 2, name: "Friedrichstraße",   side: 1,  x: 7.75,  z: -280, dir: -1 },
  { id: 3, name: "Alexanderplatz",    side: -1, x: -7.75, z: -280, dir:  1 },
  { id: 4, name: "Museumsinsel",      side: -1, x: -7.75, z:   40, dir:  1 },
  { id: 5, name: "Brandenburger Tor", side: -1, x: -7.75, z:  360, dir:  1 },
];

export class RoadWorld {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.reflector = null;
    this.reflectorOverlay = null;
    this.trafficLights = []; // { z, phaseOffset, mats: { r, y, g } }
    this.streetLightBulbs = [];
    this.lampLights = [];
    this.rainPoints = null;
    this.asphaltMat = null;
    this.sidewalkMat = null;
    this.colliders = []; // Simple AABB / curb boundaries for physics

    this._buildMaterials();
    this._buildRoadAndRoundabouts();
    this._buildRoadMarkings();
    this._buildPlanarWetReflection();
    this._buildStreetFurnitureAndTrees();
    this._buildBusShelters();
    this._buildTrafficLights();
    this._buildBerlinBuildings();
    this._buildRainSystem();
  }

  _buildMaterials() {
    const asphaltPBR = createAsphaltPBR(4, 160);
    const sidewalkPBR = createSidewalkPBR(2, 160);
    const cobblePBR = createCobblePBR(2, 140);

    // Clearcoat wet-puddle asphalt (Make-It-Real Pillar 2!)
    this.asphaltMat = new THREE.MeshPhysicalMaterial({
      map: asphaltPBR.map,
      normalMap: asphaltPBR.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: asphaltPBR.roughnessMap,
      roughness: 0.72,
      metalness: 0.06,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      clearcoatRoughnessMap: asphaltPBR.roughnessMap,
    });

    this.sidewalkMat = new THREE.MeshPhysicalMaterial({
      map: sidewalkPBR.map,
      normalMap: sidewalkPBR.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: sidewalkPBR.roughnessMap,
      roughness: 0.78,
      metalness: 0.04,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
    });

    this.cobbleMat = new THREE.MeshPhysicalMaterial({
      map: cobblePBR.map,
      normalMap: cobblePBR.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.65,
      metalness: 0.05,
      clearcoat: 0.48,
      clearcoatRoughness: 0.22,
    });

    // Shared hard-surface architectural palette
    this.mats = {
      graniteCurb: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.68, metalness: 0.06 }),
      darkSteel:   new THREE.MeshPhysicalMaterial({ color: 0x1e242c, roughness: 0.32, metalness: 0.82, clearcoat: 0.55, clearcoatRoughness: 0.18 }),
      brushedAlum: new THREE.MeshPhysicalMaterial({ color: 0xadb8c4, roughness: 0.28, metalness: 0.88, clearcoat: 0.6, clearcoatRoughness: 0.14 }),
      woodBench:   new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.62, metalness: 0.05 }),
      grass:       new THREE.MeshStandardMaterial({ color: 0x2a4526, roughness: 0.92, metalness: 0.0 }),
      bark:        new THREE.MeshStandardMaterial({ color: 0x3f3126, roughness: 0.92, metalness: 0.0 }),
      shelterGlass: new THREE.MeshPhysicalMaterial({
        color: 0xcbe5ff, roughness: 0.06, metalness: 0.05,
        transmission: 0.62, transparent: true, opacity: 0.55,
        clearcoat: 1.0, clearcoatRoughness: 0.04,
      }),
      bvgYellow:   new THREE.MeshPhysicalMaterial({ color: 0xf4ba14, roughness: 0.28, metalness: 0.15, clearcoat: 0.85, clearcoatRoughness: 0.1 }),
      bvgGreen:    new THREE.MeshStandardMaterial({ color: 0x0f7640, roughness: 0.42 }),
      paintWhite:  new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.58, metalness: 0.02 }),
      paintYellow: new THREE.MeshStandardMaterial({ color: 0xf4b810, roughness: 0.52, metalness: 0.04 }),
      tactileYel:  new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72 }),
      drainIron:   new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.55, metalness: 0.75 }),
      roofSlate:   new THREE.MeshStandardMaterial({ color: 0x2f3540, roughness: 0.72, metalness: 0.15 }),
      cornice:     new THREE.MeshStandardMaterial({ color: 0xd9d1c2, roughness: 0.68 }),
      awningRed:   new THREE.MeshStandardMaterial({ color: 0x8b2323, roughness: 0.82 }),
      awningNavy:  new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.82 }),
      // HDR Emissives (Selective Bloom > 1.0!)
      lampBulb:    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 1.15), toneMapped: false }),
      mapLightbox: new THREE.MeshBasicMaterial({ map: createTransitMapPosterTexture(), color: new THREE.Color(1.06, 1.06, 1.06), toneMapped: false }),
      neonCyan:    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.85, 2.35), toneMapped: false }),
      neonWarm:    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.35, 0.45), toneMapped: false }),
      neonRose:    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.42, 0.88), toneMapped: false }),
    };

    // 4 procedural Berlin Altbau sandstone/brick facade materials
    this.facadeMats = [0, 1, 2, 3].map((v) => {
      const f = createBuildingFacadeTexture(v);
      return new THREE.MeshPhysicalMaterial({
        map: f.map,
        normalMap: f.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: 0.62,
        metalness: 0.06,
        clearcoat: 0.25,
        clearcoatRoughness: 0.32,
      });
    });
  }

  _buildRoadAndRoundabouts() {
    // Ground surround (dark urban earth under sidewalks/buildings)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(340, ROAD_LENGTH + 260),
      new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.group.add(ground);

    // Main 4-lane Asphalt Roadway (width 22m: x = -11 to +11, length = 1480m)
    const roadGeo = new THREE.PlaneGeometry(22.0, ROAD_LENGTH + 110);
    const roadMesh = new THREE.Mesh(roadGeo, this.asphaltMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.y = 0.0;
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    // North & South Turnaround Roundabout Asphalt Plazas (r = 36m so 12m bus loops cleanly!)
    for (const rz of [-ROAD_HALF - 26, ROAD_HALF + 26]) {
      const plaza = new THREE.Mesh(new THREE.CircleGeometry(38, 48), this.asphaltMat);
      plaza.rotation.x = -Math.PI / 2;
      plaza.position.set(0, 0.002, rz);
      plaza.receiveShadow = true;
      this.group.add(plaza);

      // Raised Roundabout Center Monument Island (r = 16.5m)
      const islandRim = new THREE.Mesh(new THREE.CylinderGeometry(16.6, 16.8, 0.20, 40), this.mats.graniteCurb);
      islandRim.position.set(0, 0.10, rz);
      islandRim.receiveShadow = true;
      this.group.add(islandRim);

      const islandGrass = new THREE.Mesh(new THREE.CylinderGeometry(15.6, 15.6, 0.24, 40), this.mats.grass);
      islandGrass.position.set(0, 0.12, rz);
      islandGrass.receiveShadow = true;
      this.group.add(islandGrass);

      // Classical Sandstone Obelisk / Transit Plaza Landmark in the center of each roundabout!
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.4, 5.6), this.mats.cornice);
      plinth.position.set(0, 0.9, rz);
      plinth.castShadow = true;
      this.group.add(plinth);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.35, 13.5, 16), this.mats.cornice);
      col.position.set(0, 8.2, rz);
      col.castShadow = true;
      this.group.add(col);
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(1.45, 0), this.mats.bvgYellow);
      cap.position.set(0, 15.6, rz);
      this.group.add(cap);

      // Outer curb ring around the roundabout
      const outerRing = new THREE.Mesh(new THREE.RingGeometry(37.2, 46.0, 48), this.sidewalkMat);
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.set(0, 0.16, rz);
      outerRing.receiveShadow = true;
      this.group.add(outerRing);
    }

    // Left & Right Raised European Paving Sidewalks (x = ±9.85 to ±21.0, y = 0.16m)
    const swW = 11.2;
    for (const side of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(swW, 0.16, ROAD_LENGTH), this.sidewalkMat);
      sw.position.set(side * (9.85 + swW / 2), 0.08, 0);
      sw.receiveShadow = true;
      this.group.add(sw);

      // Crisp chamfered granite curb edge along the gutter
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, ROAD_LENGTH), this.mats.graniteCurb);
      curb.position.set(side * 9.68, 0.09, 0);
      curb.receiveShadow = true;
      this.group.add(curb);
    }

    // Raised Cobblestone Boulevard Center Median (broken cleanly at intersections & ends!)
    const medianSegments = [
      [-640, -264],
      [-216,   56],
      [ 104,  396],
      [ 444,  640],
    ];
    for (const [z0, z1] of medianSegments) {
      const len = z1 - z0;
      const zMid = (z0 + z1) * 0.5;
      const med = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, len), this.cobbleMat);
      med.position.set(0, 0.08, zMid);
      med.receiveShadow = true;
      this.group.add(med);
      // Granite curb trim on both sides of median
      for (const s of [-1, 1]) {
        const mc = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, len), this.mats.graniteCurb);
        mc.position.set(s * 1.76, 0.09, zMid);
        this.group.add(mc);
      }
      // Median nose caps
      for (const nz of [z0, z1]) {
        const nose = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.88, 0.17, 16), this.mats.graniteCurb);
        nose.position.set(0, 0.085, nz);
        this.group.add(nose);
      }
    }

    // Cross-streets at our 3 grand intersections (z = -240, +80, +420)
    for (const iz of [-240, 80, 420]) {
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(110, 18.0), this.asphaltMat);
      cross.rotation.x = -Math.PI / 2;
      cross.position.set(0, 0.004, iz);
      cross.receiveShadow = true;
      this.group.add(cross);
    }
  }

  _buildRoadMarkings() {
    const batch = new BoxBatcher();
    const y = 0.015; // Strict vertical separation above asphalt (0.0) & planar reflector (0.007) — ZERO z-fighting!

    // Dashed white lane dividers separating outer/inner lanes on both sides (x = ±5.75)
    for (let z = -ROAD_HALF + 20; z <= ROAD_HALF - 20; z += 9.5) {
      if (Math.abs(z + 240) < 16 || Math.abs(z - 80) < 16 || Math.abs(z - 420) < 16) continue;
      batch.add("paintWhite", -5.75, y, z, 0.16, 0.004, 4.2);
      batch.add("paintWhite",  5.75, y, z, 0.16, 0.004, 4.2);
    }

    // Solid white shoulder/gutter lines (x = ±9.22)
    batch.add("paintWhite", -9.22, y, 0, 0.14, 0.004, ROAD_LENGTH - 24);
    batch.add("paintWhite",  9.22, y, 0, 0.14, 0.004, ROAD_LENGTH - 24);

    // Intersection Zebra Crosswalks & Stop Bars at z = -240, +80, +420
    for (const iz of [-240, 80, 420]) {
      for (const sideZ of [-11.5, 11.5]) {
        for (let x = -8.4; x <= 8.4; x += 1.2) {
          if (Math.abs(x) < 2.2) continue;
          batch.add("paintWhite", x, y, iz + sideZ, 0.55, 0.004, 3.6);
        }
      }
      // Thick stop bars
      batch.add("paintWhite",  5.75, y, iz + 15.8, 6.6, 0.004, 0.55);
      batch.add("paintWhite", -5.75, y, iz - 15.8, 6.6, 0.004, 0.55);
    }

    // Yellow Bus Bay Zig-Zag & Box Markings at every Bus Stop!
    for (const stop of BUS_STOPS) {
      const bx = stop.side * 7.65;
      batch.add("paintYellow", bx - stop.side * 1.55, y, stop.z, 0.20, 0.004, 22.0);
      batch.add("paintYellow", bx, y, stop.z - 11.0, 3.1, 0.004, 0.22);
      batch.add("paintYellow", bx, y, stop.z + 11.0, 3.1, 0.004, 0.22);
      // Yellow tactile blind-guide strip on the raised sidewalk right along the bus bay!
      batch.add("tactileYel", stop.side * 10.15, 0.165, stop.z, 0.42, 0.012, 18.0);
    }

    // Recessed cast-iron storm-drain grates along both curbs & circular manhole covers
    for (let z = -620; z <= 620; z += 32) {
      batch.add("drainIron", -9.32, 0.012, z, 0.38, 0.01, 0.72);
      batch.add("drainIron",  9.32, 0.012, z, 0.38, 0.01, 0.72);
      if (Math.abs(z) % 64 === 0) {
        batch.add("drainIron", 4.1, 0.011, z + 8, 0.78, 0.01, 0.78);
      }
    }

    batch.build(this.mats, this.group);
  }

  // Real-Time Planar Road Reflection (Make-It-Real Pillar 3!)
  _buildPlanarWetReflection() {
    const reflGeo = new THREE.PlaneGeometry(20.5, 420);
    this.reflector = new Reflector(reflGeo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x6f7f94,
    });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.set(0, 0.007, 0);
    // Subtle translucent wet-film blend so normal-mapped asphalt grain shines right through!
    this.reflector.material.transparent = true;
    this.reflector.material.opacity = 0.26;
    this.reflector.material.depthWrite = false;
    this.group.add(this.reflector);
  }

  _buildStreetFurnitureAndTrees() {
    const batch = new BoxBatcher();
    const trunkList = [];
    const leafClusters = [];

    // Double-Arm Berlin Boulevard Streetlamps along the Center Median + Sidewalk Bollards
    for (let z = -620; z <= 620; z += 36) {
      const inCross = Math.abs(z + 240) < 22 || Math.abs(z - 80) < 22 || Math.abs(z - 420) < 22;
      if (!inCross) {
        // Tapered dark cast-iron streetlamp pole + plinth collar + dual curved arms + HDR warm lamps!
        batch.add("darkSteel", 0, 0.55, z, 0.34, 1.1, 0.34);
        batch.add("darkSteel", 0, 4.1,  z, 0.16, 7.6, 0.16);
        batch.add("darkSteel", 0, 7.85, z, 4.8,  0.12, 0.14); // Twin cantilever cross-arm
        for (const s of [-1, 1]) {
          batch.add("darkSteel", s * 2.25, 7.78, z, 0.62, 0.14, 0.32); // Luminaire housing
          batch.add("lampBulb",  s * 2.25, 7.68, z, 0.46, 0.06, 0.22); // HDR glowing LED lens!
        }

        // Boulevard Linden Trees between streetlamps on the center median!
        const tz = z + 18;
        const treeInCross = Math.abs(tz + 240) < 24 || Math.abs(tz - 80) < 24 || Math.abs(tz - 420) < 24;
        if (!treeInCross && tz < 625) {
          trunkList.push({ x: 0, z: tz, h: 4.8 + ((Math.abs(tz) * 7) % 14) * 0.12 });
        }
      }

      // Sidewalk trees + bollards along both outer edges (x = ±12.8)
      if (!inCross && (Math.abs(z) % 72 !== 0)) {
        for (const s of [-1, 1]) {
          // Don't plant a tree inside a bus shelter!
          const nearStop = BUS_STOPS.some((st) => st.side === s && Math.abs(st.z - z) < 16);
          if (!nearStop) {
            trunkList.push({ x: s * 12.6, z: z + 8, h: 5.0 + ((Math.abs(z) * 11) % 10) * 0.14 });
          }
          // Sleek brushed-steel sidewalk bollards along curb
          batch.add("darkSteel",   s * 10.15, 0.56, z, 0.12, 0.80, 0.12);
          batch.add("brushedAlum", s * 10.15, 0.88, z, 0.13, 0.08, 0.13);
        }
      }
    }

    // Build branching-stem + individual-leaf instanced Linden Trees (zero green spheres!)
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 1, 7);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, this.mats.bark, trunkList.length * 4);
    const leafGeo = new THREE.PlaneGeometry(0.46, 0.34);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x3b6331,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const leavesPerTree = 54;
    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, trunkList.length * leavesPerTree);

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const leafPal = [0x3d6b34, 0x4b7d3b, 0x2f5728, 0x5d843c, 0x7a8f3a];
    let tIdx = 0;
    let lIdx = 0;

    for (let i = 0; i < trunkList.length; i++) {
      const tr = trunkList[i];
      // Main trunk
      dummy.position.set(tr.x, 0.16 + tr.h * 0.5, tr.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(1, tr.h, 1);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(tIdx++, dummy.matrix);

      // 3 angled wooden bough branches rising into the crown
      for (let b = 0; b < 3; b++) {
        const ang = (b / 3) * Math.PI * 2 + i * 0.5;
        dummy.position.set(tr.x + Math.cos(ang) * 0.7, tr.h * 0.85, tr.z + Math.sin(ang) * 0.7);
        dummy.rotation.set(Math.sin(ang) * 0.58, ang, -Math.cos(ang) * 0.58);
        dummy.scale.set(0.46, 2.2, 0.46);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(tIdx++, dummy.matrix);
      }

      // 54 individual tilted leaf blades forming a natural airy European linden canopy!
      for (let lf = 0; lf < leavesPerTree; lf++) {
        const a = (lf * 2.39996) + i;
        const r = 0.5 + ((lf * 17 + i * 13) % 100) / 100 * 2.2;
        const yOff = ((lf * 31 + i * 7) % 100) / 100 * 2.8;
        dummy.position.set(
          tr.x + Math.cos(a) * r,
          tr.h * 0.78 + yOff,
          tr.z + Math.sin(a) * r
        );
        dummy.rotation.set(((lf * 19) % 10) * 0.25, a, ((lf * 23) % 10) * 0.22);
        const s = 0.85 + ((lf * 7) % 10) * 0.08;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        leafInst.setMatrixAt(lIdx, dummy.matrix);
        col.setHex(leafPal[(lf + i) % leafPal.length]);
        leafInst.setColorAt(lIdx, col);
        lIdx++;
      }
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    trunkInst.castShadow = true;
    leafInst.instanceMatrix.needsUpdate = true;
    if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
    leafInst.castShadow = true;
    this.group.add(trunkInst);
    this.group.add(leafInst);

    batch.build(this.mats, this.group, new Set(["darkSteel"]), new Set(["darkSteel"]));
  }

  _buildBusShelters() {
    const batch = new BoxBatcher();
    for (const stop of BUS_STOPS) {
      const s = stop.side;
      const sx = s * 12.1; // On the raised sidewalk, clear of the bus mirror!
      const sz = stop.z;
      const y0 = 0.16;

      // Hard-Surface Cantilevered Berlin Transit Shelter (steel columns, roof fascia, glass windbreak!)
      batch.add("darkSteel", sx + s * 0.85, y0 + 1.42, sz - 2.6, 0.14, 2.84, 0.14);
      batch.add("darkSteel", sx + s * 0.85, y0 + 1.42, sz + 2.6, 0.14, 2.84, 0.14);
      batch.add("darkSteel", sx + s * 0.85, y0 + 1.42, sz,       0.12, 2.84, 0.12);
      // Cantilevered dark steel roof + aluminum gutter trim
      batch.add("darkSteel",   sx + s * 0.10, y0 + 2.88, sz, 2.05, 0.14, 6.1);
      batch.add("brushedAlum", sx - s * 0.90, y0 + 2.88, sz, 0.08, 0.16, 6.15);
      // Back & end clearcoat glass panels
      batch.add("shelterGlass", sx + s * 0.82, y0 + 1.42, sz,       0.06, 2.55, 5.2);
      batch.add("shelterGlass", sx + s * 0.15, y0 + 1.42, sz - 2.6, 1.45, 2.55, 0.06);
      // Glowing City Transit Map Lightbox (HDR bloom!)
      batch.add("darkSteel",   sx + s * 0.15, y0 + 1.42, sz + 2.65, 1.48, 2.6, 0.24);
      batch.add("mapLightbox", sx + s * 0.15, y0 + 1.42, sz + 2.52, 1.16, 1.85, 0.04);
      batch.add("mapLightbox", sx + s * 0.15, y0 + 1.42, sz + 2.78, 1.16, 1.85, 0.04);
      // Wooden slatted passenger bench
      batch.add("darkSteel", sx + s * 0.45, y0 + 0.24, sz - 1.1, 0.45, 0.44, 0.10);
      batch.add("darkSteel", sx + s * 0.45, y0 + 0.24, sz + 1.1, 0.45, 0.44, 0.10);
      batch.add("woodBench", sx + s * 0.42, y0 + 0.49, sz,       0.52, 0.07, 2.8);
      batch.add("woodBench", sx + s * 0.68, y0 + 0.82, sz,       0.07, 0.34, 2.8);

      // Iconic German Yellow/Green "H" Haltestelle Bus Stop Totem Pole right by the curb!
      const px = s * 10.6;
      const pz = sz + (stop.dir < 0 ? -5.8 : 5.8);
      batch.add("brushedAlum", px, y0 + 1.65, pz, 0.10, 3.3, 0.10);
      batch.add("bvgYellow",   px, y0 + 3.05, pz, 0.56, 0.56, 0.10);
      batch.add("bvgGreen",    px, y0 + 3.05, pz, 0.42, 0.42, 0.12);
      // Timetable glass case
      batch.add("bvgYellow",   px, y0 + 1.55, pz, 0.38, 0.72, 0.12);
      batch.add("mapLightbox", px, y0 + 1.55, pz, 0.28, 0.56, 0.14);
    }
    batch.build(this.mats, this.group, new Set(["darkSteel"]), new Set(["darkSteel"]));
  }

  _buildTrafficLights() {
    const batch = new BoxBatcher();
    const intersectionZs = [-240, 80, 420];
    intersectionZs.forEach((iz, idx) => {
      // Dedicated emissive materials per intersection so each light cycles realistically!
      const rMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.04, 0.04), toneMapped: false });
      const yMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.16, 0.03), toneMapped: false });
      const gMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.04, 0.22, 0.08), toneMapped: false });
      this.trafficLights.push({ z: iz, phaseOffset: idx * 7.5, rMat, yMat, gMat });

      // Two cantilevered traffic mast-arms per intersection (northbound & southbound)
      for (const side of [-1, 1]) {
        const px = side * 10.35;
        const pz = iz + side * 13.0;
        batch.add("darkSteel", px, 3.2, pz, 0.22, 6.4, 0.22);
        batch.add("darkSteel", px - side * 3.4, 6.15, pz, 6.8, 0.18, 0.18);

        // Dual signal heads (overhead + pole-mounted)
        for (const hx of [px - side * 4.4, px - side * 0.45]) {
          const hy = hx === px - side * 0.45 ? 3.5 : 5.75;
          batch.add("darkSteel", hx, hy, pz, 0.42, 1.18, 0.34);
          // Lenses facing oncoming traffic
          const faceZ = pz + side * 0.18;
          const lensGeo = new THREE.CircleGeometry(0.125, 14);
          [
            { dy:  0.34, mat: rMat },
            { dy:  0.00, mat: yMat },
            { dy: -0.34, mat: gMat },
          ].forEach((ln) => {
            const m = new THREE.Mesh(lensGeo, ln.mat);
            m.position.set(hx, hy + ln.dy, faceZ);
            if (side < 0) m.rotation.y = Math.PI;
            this.group.add(m);
          });
        }
      }
    });
    batch.build(this.mats, this.group, new Set(["darkSteel"]));
  }

  _buildBerlinBuildings() {
    // Rich Berlin Sandstone / Brick Altbau Architecture flanking BOTH sides of the boulevard!
    const batch = new BoxBatcher();
    const facades = [[], [], [], []];
    const dummy = new THREE.Object3D();

    for (let z = -640; z <= 620; z += 26) {
      // Leave clean cross-street avenues open at the 3 intersections!
      if (Math.abs(z + 240) < 22 || Math.abs(z - 80) < 22 || Math.abs(z - 420) < 22) continue;

      for (const side of [-1, 1]) {
        const seed = Math.abs(z * 13 + side * 37);
        const bw = 18.0;
        const bd = 23.5;
        const bh = 16.5 + (seed % 4) * 3.8; // Authentic 4–6 story Berlin eaves height!
        const bx = side * (20.5 + bw / 2);
        const v = seed % 4;
        facades[v].push({ x: bx, y: bh / 2 + 0.16, z, sx: bw, sy: bh, sz: bd });

        // Hard-Surface Cornice Ledge + Mansard Slate Roof + Ground-Floor Shop Awning + Neon Sign!
        batch.add("cornice",   bx - side * 0.25, bh + 0.35, z, bw + 0.6, 0.52, bd + 0.3);
        batch.add("roofSlate", bx,               bh + 1.85, z, bw - 1.4, 2.6,  bd - 0.8);
        batch.add(seed % 2 === 0 ? "awningRed" : "awningNavy", bx - side * (bw / 2 + 0.75), 4.25, z, 1.55, 0.22, bd * 0.72);
        if (seed % 3 === 0) {
          const neonKey = seed % 9 === 0 ? "neonCyan" : seed % 6 === 0 ? "neonRose" : "neonWarm";
          batch.add(neonKey, bx - side * (bw / 2 + 0.12), 4.95, z, 0.12, 0.34, 4.6);
        }
      }
    }

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let v = 0; v < 4; v++) {
      const list = facades[v];
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(boxGeo, this.facadeMats[v], list.length);
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    }

    batch.build(this.mats, this.group, new Set(["roofSlate"]), new Set(["cornice"]));
  }

  _buildRainSystem() {
    const count = 1800;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 46;
      pos[i * 3 + 1] = Math.random() * 24;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.11,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);
  }

  setWeatherVisuals(preset, quality) {
    const isWet = preset === "rain_dusk" || preset === "midnight";
    const isRain = preset === "rain_dusk" || preset === "overcast";
    if (this.asphaltMat) {
      this.asphaltMat.clearcoat = isWet ? 0.92 : (preset === "overcast" ? 0.55 : 0.25);
      this.asphaltMat.clearcoatRoughness = isWet ? 0.09 : 0.28;
      this.asphaltMat.roughness = isWet ? 0.58 : 0.80;
    }
    if (this.reflector) {
      const showRefl = quality !== "performance" && (isWet || preset === "overcast");
      this.reflector.visible = showRefl;
      this.reflector.material.opacity = preset === "midnight" ? 0.34 : (preset === "rain_dusk" ? 0.28 : 0.14);
    }
    if (this.rainPoints) {
      this.rainPoints.visible = isRain && quality !== "performance";
    }
  }

  update(dt, elapsed, busPos) {
    // Keep the planar reflection strip centered right under the bus along the boulevard!
    if (this.reflector && this.reflector.visible) {
      const clampedZ = Math.max(-ROAD_HALF + 210, Math.min(ROAD_HALF - 210, busPos.z));
      this.reflector.position.z = clampedZ;
    }

    // Cycle all 3D German Traffic Lights (Green 12s -> Amber 2.5s -> Red 10s -> Red+Amber 1.5s!)
    const CYCLE = 26.0;
    for (const tl of this.trafficLights) {
      const t = (elapsed + tl.phaseOffset) % CYCLE;
      const isGreen = t < 12.0;
      const isAmber = (t >= 12.0 && t < 14.5) || (t >= 24.5);
      const isRed = t >= 14.5;
      tl.rMat.color.setRGB(isRed ? 3.2 : 0.16, isRed ? 0.25 : 0.03, isRed ? 0.20 : 0.03);
      tl.yMat.color.setRGB(isAmber ? 3.0 : 0.16, isAmber ? 2.1 : 0.12, isAmber ? 0.18 : 0.02);
      tl.gMat.color.setRGB(isGreen ? 0.22 : 0.03, isGreen ? 3.1 : 0.16, isGreen ? 0.85 : 0.05);
    }

    // Animate 3D rain streaks following the bus smoothly
    if (this.rainPoints && this.rainPoints.visible) {
      this.rainPoints.position.set(busPos.x, 0, busPos.z);
      const pos = this.rainPoints.geometry.attributes.position.array;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] -= dt * 22.0;
        if (pos[i + 1] < 0) pos[i + 1] = 24.0;
      }
      this.rainPoints.geometry.attributes.position.needsUpdate = true;
    }
  }
}
