// Ultra-Realistic Downtown Edmonton — Jasper Avenue Boulevard, Wet Planar Road Reflections,
// ETS Glass Bus Shelters, Alberta Traffic Signals, Walterdale-Style Arch Plazas & Edmonton Skyline!
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import {
  createAsphaltPBR,
  createSidewalkPBR,
  createMedianPaverPBR,
  createEdmontonFacadeTexture,
  createETSShelterMapTexture,
  createETSStopSignTexture,
} from "./textures.js";

class BoxBatcher {
  constructor() {
    this.buckets = new Map();
  }
  add(matKey, x, y, z, sx, sy, sz, rotY = 0) {
    let arr = this.buckets.get(matKey);
    if (!arr) { arr = []; this.buckets.set(matKey, arr); }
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

export const ROAD_LENGTH = 1360;
export const ROAD_HALF = ROAD_LENGTH / 2;

// Iconic Real Edmonton Route 4 Stops (Churchill Square -> Jasper Ave -> University -> West Edmonton Mall!)
export const BUS_STOPS = [
  { id: 0, name: "Churchill Square",    side: 1,  x: 7.75,  z:  360, dir: -1 },
  { id: 1, name: "Jasper Ave & 104 St", side: 1,  x: 7.75,  z:   40, dir: -1 },
  { id: 2, name: "Jasper Ave & 109 St", side: 1,  x: 7.75,  z: -280, dir: -1 },
  { id: 3, name: "West Edmonton Mall",  side: -1, x: -7.75, z: -280, dir:  1 },
  { id: 4, name: "University / 114 St", side: -1, x: -7.75, z:   40, dir:  1 },
  { id: 5, name: "Government Centre",   side: -1, x: -7.75, z:  360, dir:  1 },
];

export class RoadWorld {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.reflector = null;
    this.trafficLights = [];
    this.precipPoints = null;
    this.precipMode = "rain"; // "rain" | "snow" | "none"
    this.asphaltMat = null;
    this.sidewalkMat = null;

    this._buildMaterials();
    this._buildRoadAndRoundabouts();
    this._buildCanadianRoadMarkings();
    this._buildPlanarWetReflection();
    this._buildStreetFurnitureAndTrees();
    this._buildETSBusShelters();
    this._buildAlbertaTrafficLights();
    this._buildEdmontonSkyline();
    this._buildPrecipSystem();
  }

  _buildMaterials() {
    const asphaltPBR = createAsphaltPBR(4, 160);
    const sidewalkPBR = createSidewalkPBR(2, 160);
    const medianPBR = createMedianPaverPBR(2, 140);

    this.asphaltMat = new THREE.MeshPhysicalMaterial({
      map: asphaltPBR.map,
      normalMap: asphaltPBR.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: asphaltPBR.roughnessMap,
      roughness: 0.70,
      metalness: 0.06,
      clearcoat: 0.88,
      clearcoatRoughness: 0.11,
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

    this.medianMat = new THREE.MeshPhysicalMaterial({
      map: medianPBR.map,
      normalMap: medianPBR.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.68,
      metalness: 0.05,
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });

    this.mats = {
      graniteCurb:  new THREE.MeshStandardMaterial({ color: 0xa0a6ae, roughness: 0.68, metalness: 0.06 }),
      darkSteel:    new THREE.MeshPhysicalMaterial({ color: 0x1c2532, roughness: 0.32, metalness: 0.82, clearcoat: 0.55, clearcoatRoughness: 0.18 }),
      galvSteel:    new THREE.MeshPhysicalMaterial({ color: 0x9aa6b4, roughness: 0.34, metalness: 0.86, clearcoat: 0.55, clearcoatRoughness: 0.16 }),
      archWhite:    new THREE.MeshPhysicalMaterial({ color: 0xeaf0f6, roughness: 0.22, metalness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.09 }),
      etsBlue:      new THREE.MeshPhysicalMaterial({ color: 0x004b87, roughness: 0.26, metalness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.10 }),
      etsSky:       new THREE.MeshPhysicalMaterial({ color: 0x00a3e0, roughness: 0.26, metalness: 0.18, clearcoat: 0.85, clearcoatRoughness: 0.10 }),
      signalYellow: new THREE.MeshPhysicalMaterial({ color: 0xf4b414, roughness: 0.32, metalness: 0.18, clearcoat: 0.72, clearcoatRoughness: 0.15 }),
      woodBench:    new THREE.MeshStandardMaterial({ color: 0x7c4e2d, roughness: 0.64 }),
      grass:        new THREE.MeshStandardMaterial({ color: 0x2c4a28, roughness: 0.92 }),
      bark:         new THREE.MeshStandardMaterial({ color: 0x45382e, roughness: 0.92 }),
      shelterGlass: new THREE.MeshPhysicalMaterial({
        color: 0xcbe5ff, roughness: 0.06, metalness: 0.05,
        transmission: 0.62, transparent: true, opacity: 0.54,
        clearcoat: 1.0, clearcoatRoughness: 0.04,
      }),
      paintWhite:   new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.58 }),
      paintYellow:  new THREE.MeshStandardMaterial({ color: 0xf4b810, roughness: 0.50 }),
      tactileYel:   new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72 }),
      drainIron:    new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.55, metalness: 0.75 }),
      roofSlate:    new THREE.MeshStandardMaterial({ color: 0x27303c, roughness: 0.70, metalness: 0.20 }),
      cornice:      new THREE.MeshStandardMaterial({ color: 0xd0d6de, roughness: 0.62 }),
      awningBlue:   new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.82 }),
      awningRed:    new THREE.MeshStandardMaterial({ color: 0x881337, roughness: 0.82 }),
      etsStopSign:  new THREE.MeshStandardMaterial({ map: createETSStopSignTexture(), roughness: 0.35, metalness: 0.1 }),
      // HDR Emissives
      lampBulb:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.05, 1.45), toneMapped: false }),
      mapLightbox:  new THREE.MeshBasicMaterial({ map: createETSShelterMapTexture(), color: new THREE.Color(1.06, 1.06, 1.06), toneMapped: false }),
      neonCyan:     new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.85, 2.45), toneMapped: false }),
      neonWarm:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.35, 0.45), toneMapped: false }),
      neonBlue:     new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 1.35, 2.60), toneMapped: false }),
    };

    this.facadeMats = [0, 1, 2, 3].map((v) => {
      const f = createEdmontonFacadeTexture(v);
      const isGlass = v === 0 || v === 2;
      return new THREE.MeshPhysicalMaterial({
        map: f.map,
        normalMap: f.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: isGlass ? 0.26 : 0.66,
        metalness: isGlass ? 0.38 : 0.06,
        clearcoat: isGlass ? 0.85 : 0.24,
        clearcoatRoughness: isGlass ? 0.10 : 0.32,
      });
    });
  }

  _buildRoadAndRoundabouts() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(340, ROAD_LENGTH + 260),
      new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.group.add(ground);

    // Main 4-lane Jasper Avenue Asphalt Roadway
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(22.0, ROAD_LENGTH + 110), this.asphaltMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    // North & South Edmonton Traffic Circle Turnarounds with Iconic Walterdale-Bridge-Inspired Twin White Steel Arches!
    for (const rz of [-ROAD_HALF - 26, ROAD_HALF + 26]) {
      const plaza = new THREE.Mesh(new THREE.CircleGeometry(38, 48), this.asphaltMat);
      plaza.rotation.x = -Math.PI / 2;
      plaza.position.set(0, 0.002, rz);
      plaza.receiveShadow = true;
      this.group.add(plaza);

      const islandRim = new THREE.Mesh(new THREE.CylinderGeometry(16.6, 16.8, 0.20, 40), this.mats.graniteCurb);
      islandRim.position.set(0, 0.10, rz);
      this.group.add(islandRim);

      const islandGrass = new THREE.Mesh(new THREE.CylinderGeometry(15.6, 15.6, 0.24, 40), this.mats.grass);
      islandGrass.position.set(0, 0.12, rz);
      islandGrass.receiveShadow = true;
      this.group.add(islandGrass);

      // Sweeping Iconic Edmonton Walterdale-Bridge-Inspired Twin White Steel Parabolic Arch Landmark!
      const archGeo = new THREE.TorusGeometry(10.5, 0.45, 12, 32, Math.PI);
      for (const ang of [-0.22, 0.22]) {
        const arch = new THREE.Mesh(archGeo, this.mats.archWhite);
        arch.position.set(0, 0.4, rz);
        arch.rotation.set(ang, 0, 0);
        arch.castShadow = true;
        this.group.add(arch);
      }
      // Glowing Edmonton Sky-Blue Accent Ring Base
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.85, 24), this.mats.etsBlue);
      ring.position.set(0, 0.65, rz);
      this.group.add(ring);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.3, 0.16, 24), this.mats.neonCyan);
      glow.position.set(0, 1.05, rz);
      this.group.add(glow);

      const outerRing = new THREE.Mesh(new THREE.RingGeometry(37.2, 46.0, 48), this.sidewalkMat);
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.set(0, 0.16, rz);
      outerRing.receiveShadow = true;
      this.group.add(outerRing);
    }

    // Raised Jasper Ave Concrete Sidewalks & Granite Curbs
    const swW = 11.2;
    for (const side of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(swW, 0.16, ROAD_LENGTH), this.sidewalkMat);
      sw.position.set(side * (9.85 + swW / 2), 0.08, 0);
      sw.receiveShadow = true;
      this.group.add(sw);

      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, ROAD_LENGTH), this.mats.graniteCurb);
      curb.position.set(side * 9.68, 0.09, 0);
      curb.receiveShadow = true;
      this.group.add(curb);
    }

    // Jasper Ave Paver Center Median
    for (const [z0, z1] of [[-640, -264], [-216, 56], [104, 396], [444, 640]]) {
      const len = z1 - z0;
      const zMid = (z0 + z1) * 0.5;
      const med = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, len), this.medianMat);
      med.position.set(0, 0.08, zMid);
      med.receiveShadow = true;
      this.group.add(med);
      for (const s of [-1, 1]) {
        const mc = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, len), this.mats.graniteCurb);
        mc.position.set(s * 1.76, 0.09, zMid);
        this.group.add(mc);
      }
      for (const nz of [z0, z1]) {
        const nose = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.88, 0.17, 16), this.mats.graniteCurb);
        nose.position.set(0, 0.085, nz);
        this.group.add(nose);
      }
    }

    // Cross-streets (104 St, 109 St, 114 St!)
    for (const iz of [-240, 80, 420]) {
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(110, 18.0), this.asphaltMat);
      cross.rotation.x = -Math.PI / 2;
      cross.position.set(0, 0.004, iz);
      cross.receiveShadow = true;
      this.group.add(cross);
    }
  }

  _buildCanadianRoadMarkings() {
    const batch = new BoxBatcher();
    const y = 0.015;

    // Authentic Canadian / Alberta YELLOW left-edge median lines!
    for (const [z0, z1] of [[-640, -264], [-216, 56], [104, 396], [444, 640]]) {
      const len = z1 - z0;
      const zm = (z0 + z1) * 0.5;
      batch.add("paintYellow", -2.18, y, zm, 0.15, 0.004, len);
      batch.add("paintYellow",  2.18, y, zm, 0.15, 0.004, len);
    }

    // White dashed lane dividers separating outer transit lane & inner passing lane
    for (let z = -ROAD_HALF + 20; z <= ROAD_HALF - 20; z += 9.5) {
      if (Math.abs(z + 240) < 16 || Math.abs(z - 80) < 16 || Math.abs(z - 420) < 16) continue;
      batch.add("paintWhite", -5.75, y, z, 0.15, 0.004, 3.8);
      batch.add("paintWhite",  5.75, y, z, 0.15, 0.004, 3.8);
    }

    // Solid white shoulder edge lines
    batch.add("paintWhite", -9.22, y, 0, 0.14, 0.004, ROAD_LENGTH - 24);
    batch.add("paintWhite",  9.22, y, 0, 0.14, 0.004, ROAD_LENGTH - 24);

    // Intersection Canadian Pedestrian Crosswalks & Stop Bars (104 St, 109 St, 114 St)
    for (const iz of [-240, 80, 420]) {
      for (const sideZ of [-11.5, 11.5]) {
        for (let x = -8.4; x <= 8.4; x += 1.2) {
          if (Math.abs(x) < 2.2) continue;
          batch.add("paintWhite", x, y, iz + sideZ, 0.55, 0.004, 3.4);
        }
      }
      batch.add("paintWhite",  5.75, y, iz + 15.8, 6.6, 0.004, 0.55);
      batch.add("paintWhite", -5.75, y, iz - 15.8, 6.6, 0.004, 0.55);
    }

    // ETS Bus Bay Curb Markings + Yellow Tactile Blind-Guide Strip on Sidewalk
    for (const stop of BUS_STOPS) {
      const bx = stop.side * 7.65;
      batch.add("paintWhite",  bx - stop.side * 1.55, y, stop.z, 0.18, 0.004, 22.0);
      batch.add("paintYellow", bx, y, stop.z - 11.0, 3.0, 0.004, 0.22);
      batch.add("paintYellow", bx, y, stop.z + 11.0, 3.0, 0.004, 0.22);
      // Canadian Bus Lane Diamond marker painted ahead of each bus stop!
      batch.add("paintWhite",  bx, y, stop.z + (stop.dir < 0 ? 15.0 : -15.0), 1.15, 0.004, 1.15, Math.PI / 4);
      batch.add("tactileYel",  stop.side * 10.15, 0.165, stop.z, 0.42, 0.012, 18.0);
    }

    // Storm drains & Edmonton EPCOR manhole covers
    for (let z = -620; z <= 620; z += 32) {
      batch.add("drainIron", -9.32, 0.012, z, 0.38, 0.01, 0.72);
      batch.add("drainIron",  9.32, 0.012, z, 0.38, 0.01, 0.72);
      if (Math.abs(z) % 64 === 0) batch.add("drainIron", 4.1, 0.011, z + 8, 0.78, 0.01, 0.78);
    }

    batch.build(this.mats, this.group);
  }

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
    this.reflector.material.transparent = true;
    this.reflector.material.opacity = 0.26;
    this.reflector.material.depthWrite = false;
    this.group.add(this.reflector);
  }

  _buildStreetFurnitureAndTrees() {
    const batch = new BoxBatcher();
    const trunkList = [];

    // Modern Edmonton Galvanized/Dark-Steel Double-Arm LED Streetlamps + Alberta Spruce/Birch Trees!
    for (let z = -620; z <= 620; z += 36) {
      const inCross = Math.abs(z + 240) < 22 || Math.abs(z - 80) < 22 || Math.abs(z - 420) < 22;
      if (!inCross) {
        batch.add("darkSteel", 0, 0.55, z, 0.32, 1.1, 0.32);
        batch.add("galvSteel", 0, 4.3,  z, 0.16, 8.0, 0.16);
        batch.add("galvSteel", 0, 8.25, z, 5.2,  0.12, 0.14);
        for (const s of [-1, 1]) {
          batch.add("darkSteel", s * 2.45, 8.18, z, 0.64, 0.14, 0.32);
          batch.add("lampBulb",  s * 2.45, 8.08, z, 0.48, 0.06, 0.22);
        }

        const tz = z + 18;
        const treeInCross = Math.abs(tz + 240) < 24 || Math.abs(tz - 80) < 24 || Math.abs(tz - 420) < 24;
        if (!treeInCross && tz < 625) {
          trunkList.push({ x: 0, z: tz, h: 4.8 + ((Math.abs(tz) * 7) % 14) * 0.12, isSpruce: Math.abs(tz) % 3 === 0 });
        }
      }

      if (!inCross && (Math.abs(z) % 72 !== 0)) {
        for (const s of [-1, 1]) {
          const nearStop = BUS_STOPS.some((st) => st.side === s && Math.abs(st.z - z) < 16);
          if (!nearStop) {
            trunkList.push({ x: s * 12.6, z: z + 8, h: 5.0 + ((Math.abs(z) * 11) % 10) * 0.14, isSpruce: Math.abs(z) % 4 === 0 });
          }
          batch.add("darkSteel", s * 10.15, 0.56, z, 0.12, 0.80, 0.12);
          batch.add("etsSky",    s * 10.15, 0.88, z, 0.13, 0.08, 0.13);
        }
      }
    }

    // Edmonton River-Valley Birch & Alberta Spruce Trees (branching stems + individual instanced foliage blades!)
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.23, 1, 7);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, this.mats.bark, trunkList.length * 4);
    const leafGeo = new THREE.PlaneGeometry(0.46, 0.34);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, side: THREE.DoubleSide });
    const leavesPerTree = 54;
    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, trunkList.length * leavesPerTree);

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const birchPal = [0x3d6b34, 0x4b7d3b, 0x8ea438, 0xd4a72c, 0x5d843c]; // Golden Edmonton autumn-green aspen/birch!
    const sprucePal = [0x1c4532, 0x22543d, 0x1a3e2e, 0x285e46];
    let tIdx = 0, lIdx = 0;

    for (let i = 0; i < trunkList.length; i++) {
      const tr = trunkList[i];
      dummy.position.set(tr.x, 0.16 + tr.h * 0.5, tr.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(1, tr.h, 1);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(tIdx++, dummy.matrix);

      for (let b = 0; b < 3; b++) {
        const ang = (b / 3) * Math.PI * 2 + i * 0.5;
        dummy.position.set(tr.x + Math.cos(ang) * 0.65, tr.h * 0.82, tr.z + Math.sin(ang) * 0.65);
        dummy.rotation.set(Math.sin(ang) * 0.55, ang, -Math.cos(ang) * 0.55);
        dummy.scale.set(0.44, 2.0, 0.44);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(tIdx++, dummy.matrix);
      }

      const pal = tr.isSpruce ? sprucePal : birchPal;
      for (let lf = 0; lf < leavesPerTree; lf++) {
        const a = (lf * 2.39996) + i;
        const fracY = lf / leavesPerTree;
        const r = tr.isSpruce
          ? (1.0 - fracY * 0.78) * (0.6 + ((lf * 17) % 100) / 100 * 1.45)
          : 0.5 + ((lf * 17 + i * 13) % 100) / 100 * 2.2;
        const yOff = tr.isSpruce ? (-1.2 + fracY * 4.2) : ((lf * 31 + i * 7) % 100) / 100 * 2.7;
        dummy.position.set(tr.x + Math.cos(a) * r, tr.h * 0.78 + yOff, tr.z + Math.sin(a) * r);
        dummy.rotation.set(((lf * 19) % 10) * 0.25, a, ((lf * 23) % 10) * 0.22);
        const s = 0.85 + ((lf * 7) % 10) * 0.08;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        leafInst.setMatrixAt(lIdx, dummy.matrix);
        col.setHex(pal[(lf + i) % pal.length]);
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

    batch.build(this.mats, this.group, new Set(["darkSteel", "galvSteel"]), new Set(["darkSteel"]));
  }

  _buildETSBusShelters() {
    const batch = new BoxBatcher();
    for (const stop of BUS_STOPS) {
      const s = stop.side;
      const sx = s * 12.1;
      const sz = stop.z;
      const y0 = 0.16;

      // Authentic Edmonton ETS Blue/Charcoal Glass & Steel Heated Transit Shelter!
      batch.add("darkSteel",    sx + s * 0.85, y0 + 1.42, sz - 2.6, 0.14, 2.84, 0.14);
      batch.add("darkSteel",    sx + s * 0.85, y0 + 1.42, sz + 2.6, 0.14, 2.84, 0.14);
      batch.add("darkSteel",    sx + s * 0.85, y0 + 1.42, sz,       0.12, 2.84, 0.12);
      // Cantilevered steel roof + signature ETS Royal Blue fascia trim!
      batch.add("darkSteel",    sx + s * 0.10, y0 + 2.88, sz, 2.08, 0.16, 6.1);
      batch.add("etsBlue",      sx - s * 0.92, y0 + 2.88, sz, 0.08, 0.20, 6.16);
      batch.add("etsSky",       sx - s * 0.95, y0 + 2.80, sz, 0.04, 0.05, 6.16);
      // Clearcoat glass windbreaks
      batch.add("shelterGlass", sx + s * 0.82, y0 + 1.42, sz,       0.06, 2.55, 5.2);
      batch.add("shelterGlass", sx + s * 0.15, y0 + 1.42, sz - 2.6, 1.45, 2.55, 0.06);
      // Glowing Backlit ETS System & LRT Map Ad-Box
      batch.add("darkSteel",    sx + s * 0.15, y0 + 1.42, sz + 2.65, 1.48, 2.6, 0.24);
      batch.add("mapLightbox",  sx + s * 0.15, y0 + 1.42, sz + 2.52, 1.16, 1.85, 0.04);
      batch.add("mapLightbox",  sx + s * 0.15, y0 + 1.42, sz + 2.78, 1.16, 1.85, 0.04);
      // Slatted passenger bench
      batch.add("darkSteel",    sx + s * 0.45, y0 + 0.24, sz - 1.1, 0.45, 0.44, 0.10);
      batch.add("darkSteel",    sx + s * 0.45, y0 + 0.24, sz + 1.1, 0.45, 0.44, 0.10);
      batch.add("woodBench",    sx + s * 0.42, y0 + 0.49, sz,       0.52, 0.07, 2.8);
      batch.add("woodBench",    sx + s * 0.68, y0 + 0.82, sz,       0.07, 0.34, 2.8);

      // Authentic White & Royal-Blue Rectangular ETS Bus Stop Sign Pole!
      const px = s * 10.6;
      const pz = sz + (stop.dir < 0 ? -5.8 : 5.8);
      batch.add("galvSteel",   px, y0 + 1.65, pz, 0.09, 3.3, 0.09);
      batch.add("etsStopSign", px, y0 + 2.95, pz, 0.46, 0.68, 0.05);
      // Route schedule sleeve
      batch.add("etsBlue",     px, y0 + 1.55, pz, 0.32, 0.56, 0.08);
    }
    batch.build(this.mats, this.group, new Set(["darkSteel", "galvSteel"]), new Set(["darkSteel"]));
  }

  _buildAlbertaTrafficLights() {
    const batch = new BoxBatcher();
    const intersectionZs = [-240, 80, 420];
    intersectionZs.forEach((iz, idx) => {
      const rMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.04, 0.04), toneMapped: false });
      const yMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.16, 0.03), toneMapped: false });
      const gMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.04, 0.22, 0.08), toneMapped: false });
      this.trafficLights.push({ z: iz, phaseOffset: idx * 7.5, rMat, yMat, gMat });

      // Authentic Alberta Galvanized Steel Mast Arms + Yellow Signal Housings (far-side Canadian intersection mount!)
      for (const side of [-1, 1]) {
        const px = side * 10.35;
        const pz = iz - side * 13.0; // Far-side Canadian traffic light mounting!
        batch.add("galvSteel", px, 3.3, pz, 0.22, 6.6, 0.22);
        batch.add("galvSteel", px - side * 3.8, 6.25, pz, 7.6, 0.18, 0.18);

        for (const hx of [px - side * 4.6, px - side * 0.45]) {
          const hy = hx === px - side * 0.45 ? 3.55 : 5.82;
          batch.add("signalYellow", hx, hy, pz, 0.44, 1.22, 0.36);
          const faceZ = pz + side * 0.19;
          const lensGeo = new THREE.CircleGeometry(0.13, 14);
          [
            { dy:  0.35, mat: rMat },
            { dy:  0.00, mat: yMat },
            { dy: -0.35, mat: gMat },
          ].forEach((ln) => {
            const m = new THREE.Mesh(lensGeo, ln.mat);
            m.position.set(hx, hy + ln.dy, faceZ);
            if (side < 0) m.rotation.y = Math.PI;
            this.group.add(m);
          });
        }
      }
    });
    batch.build(this.mats, this.group, new Set(["galvSteel"]));
  }

  _buildEdmontonSkyline() {
    // Mix of Tall Downtown Edmonton Glass Curtain-Wall Towers (Stantec / ATB / EPCOR vibe!) + Jasper Ave Heritage Red Brick!
    const batch = new BoxBatcher();
    const facades = [[], [], [], []];
    const dummy = new THREE.Object3D();

    for (let z = -640; z <= 620; z += 26) {
      if (Math.abs(z + 240) < 22 || Math.abs(z - 80) < 22 || Math.abs(z - 420) < 22) continue;

      for (const side of [-1, 1]) {
        const seed = Math.abs(z * 13 + side * 37);
        const v = seed % 4;
        const isTower = v === 0 || v === 2;
        const bw = 18.5;
        const bd = 23.5;
        // Edmonton tall glass downtown office towers (26–44m) mixed with 3–5 story Jasper Ave brick buildings (14–20m)!
        const bh = isTower ? (26.0 + (seed % 5) * 4.5) : (14.5 + (seed % 3) * 3.0);
        const bx = side * (20.5 + bw / 2);
        facades[v].push({ x: bx, y: bh / 2 + 0.16, z, sx: bw, sy: bh, sz: bd });

        batch.add("cornice",   bx - side * 0.25, bh + 0.35, z, bw + 0.6, 0.52, bd + 0.3);
        batch.add("roofSlate", bx,               bh + 1.4,  z, bw - 2.0, 2.0,  bd - 1.4);
        // Crown blue/cyan architectural LED strip on modern Edmonton glass towers!
        if (isTower && seed % 2 === 0) {
          batch.add("neonBlue", bx - side * (bw / 2 + 0.08), bh + 0.15, z, 0.14, 0.24, bd - 0.6);
        }
        batch.add(seed % 2 === 0 ? "awningBlue" : "awningRed", bx - side * (bw / 2 + 0.75), 4.25, z, 1.55, 0.22, bd * 0.72);
        if (seed % 3 === 0) {
          const neonKey = seed % 9 === 0 ? "neonCyan" : seed % 6 === 0 ? "neonBlue" : "neonWarm";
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

  _buildPrecipSystem() {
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
      color: 0xdce7f5,
      size: 0.12,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.precipPoints = new THREE.Points(geo, mat);
    this.precipPoints.frustumCulled = false;
    this.scene.add(this.precipPoints);
  }

  setWeatherVisuals(preset, quality) {
    const isWet = preset === "rain_dusk" || preset === "winter_snow";
    this.precipMode = preset === "winter_snow" ? "snow" : (preset === "rain_dusk" || preset === "overcast" ? "rain" : "none");
    if (this.asphaltMat) {
      this.asphaltMat.clearcoat = isWet ? 0.92 : (preset === "overcast" ? 0.55 : 0.25);
      this.asphaltMat.clearcoatRoughness = isWet ? 0.09 : 0.28;
      this.asphaltMat.roughness = isWet ? 0.56 : 0.80;
    }
    if (this.reflector) {
      const showRefl = quality !== "performance" && (isWet || preset === "overcast");
      this.reflector.visible = showRefl;
      this.reflector.material.opacity = preset === "winter_snow" ? 0.34 : (preset === "rain_dusk" ? 0.28 : 0.14);
    }
    if (this.precipPoints) {
      this.precipPoints.visible = this.precipMode !== "none" && quality !== "performance";
      this.precipPoints.material.size = this.precipMode === "snow" ? 0.20 : 0.11;
      this.precipPoints.material.opacity = this.precipMode === "snow" ? 0.78 : 0.42;
      this.precipPoints.material.color.setHex(this.precipMode === "snow" ? 0xf8fafc : 0xcbd5e1);
    }
  }

  update(dt, elapsed, busPos) {
    if (this.reflector && this.reflector.visible) {
      this.reflector.position.z = Math.max(-ROAD_HALF + 210, Math.min(ROAD_HALF - 210, busPos.z));
    }

    // Authentic Canadian Traffic Light Cycle (Green 13s -> Amber 3s -> Red 10s, NO Red+Amber phase!)
    const CYCLE = 26.0;
    for (const tl of this.trafficLights) {
      const t = (elapsed + tl.phaseOffset) % CYCLE;
      const isGreen = t < 13.0;
      const isAmber = t >= 13.0 && t < 16.0;
      const isRed = t >= 16.0;
      tl.rMat.color.setRGB(isRed ? 3.2 : 0.16, isRed ? 0.25 : 0.03, isRed ? 0.20 : 0.03);
      tl.yMat.color.setRGB(isAmber ? 3.0 : 0.16, isAmber ? 2.1 : 0.12, isAmber ? 0.18 : 0.02);
      tl.gMat.color.setRGB(isGreen ? 0.22 : 0.03, isGreen ? 3.1 : 0.16, isGreen ? 0.85 : 0.05);
    }

    // Animate Rain Streaks OR Drifting Edmonton Winter Snowflakes!
    if (this.precipPoints && this.precipPoints.visible) {
      this.precipPoints.position.set(busPos.x, 0, busPos.z);
      const pos = this.precipPoints.geometry.attributes.position.array;
      const fallSpeed = this.precipMode === "snow" ? 3.8 : 22.0;
      const drift = this.precipMode === "snow" ? Math.sin(elapsed * 1.4) * 1.2 * dt : 0;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] += drift;
        pos[i + 1] -= dt * fallSpeed;
        if (pos[i + 1] < 0) pos[i + 1] = 24.0;
      }
      this.precipPoints.geometry.attributes.position.needsUpdate = true;
    }
  }
}
