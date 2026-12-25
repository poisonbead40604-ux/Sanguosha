// 3 specific named City Bus Routes driving smoothly along real city lanes
// with synchronized server-clock schedules, Bus Stop shelters & [E] boarding!
import * as THREE from "three";
import { BLOCK_PITCH, HALF_CITY, SIDEWALK_H, getNearestIntersection } from "./city.js";

function roadCoord(idx) {
  return -HALF_CITY + idx * BLOCK_PITCH;
}

// Frequent bus stops every 2 blocks across all 3 named city routes!
export const BUS_ROUTES = [
  {
    id: "bus_1",
    number: "1",
    name: "Route 1 · Downtown Loop",
    color: "#38bdf8",
    colorHex: 0x2563eb,
    speed: 13.5,
    dwellSec: 4.5,
    waypoints: [
      { x: roadCoord(1) + 3.5, z: roadCoord(1) + 3.5, stop: true, name: "107 St & 104 Ave" },
      { x: roadCoord(3),       z: roadCoord(1) + 3.5, stop: true, name: "104 St & 104 Ave" },
      { x: roadCoord(5) - 3.5, z: roadCoord(1) + 3.5, stop: true, name: "100 St & 104 Ave" },
      { x: roadCoord(5) - 3.5, z: roadCoord(2) - 3.5, stop: true, name: "Jasper & 100 St" },
      { x: roadCoord(3),       z: roadCoord(2) - 3.5, stop: true, name: "Central (104 St)" },
      { x: roadCoord(1) + 3.5, z: roadCoord(2) - 3.5, stop: true, name: "Jasper & 107 St" },
    ],
  },
  {
    id: "bus_2",
    number: "2",
    name: "Route 2 · River Express",
    color: "#f59e0b",
    colorHex: 0xd97706,
    speed: 14.5,
    dwellSec: 4.5,
    waypoints: [
      { x: roadCoord(1) + 3.5, z: roadCoord(2) + 3.5, stop: true, name: "107 St & Jasper" },
      { x: roadCoord(1) + 3.5, z: roadCoord(4) - 3.5, stop: true, name: "107 St Bridge South" },
      { x: roadCoord(1) + 3.5, z: roadCoord(5) - 3.5, stop: true, name: "107 St & 87 Ave" },
      { x: roadCoord(3),       z: roadCoord(5) - 3.5, stop: true, name: "Old Whyte (104 St)" },
      { x: roadCoord(5) - 3.5, z: roadCoord(5) - 3.5, stop: true, name: "100 St & 87 Ave" },
      { x: roadCoord(5) - 3.5, z: roadCoord(4) - 3.5, stop: true, name: "100 St Bridge South" },
      { x: roadCoord(5) - 3.5, z: roadCoord(2) + 3.5, stop: true, name: "100 St & Jasper" },
      { x: roadCoord(3),       z: roadCoord(2) + 3.5, stop: true, name: "Downtown (104 St)" },
    ],
  },
  {
    id: "bus_3",
    number: "3",
    name: "Route 3 · Crosstown Line",
    color: "#22c55e",
    colorHex: 0x16a34a,
    speed: 15.0,
    dwellSec: 4.5,
    waypoints: [
      { x: roadCoord(1) + 3.5, z: roadCoord(1) + 3.5, stop: true, name: "Westmount" },
      { x: roadCoord(3),       z: roadCoord(1) + 3.5, stop: true, name: "North 104 St" },
      { x: roadCoord(5) - 3.5, z: roadCoord(1) + 3.5, stop: true, name: "Rail Yard" },
      { x: roadCoord(5) - 3.5, z: roadCoord(3),       stop: true, name: "East River Rd" },
      { x: roadCoord(5) - 3.5, z: roadCoord(5) - 3.5, stop: true, name: "Strathcona" },
      { x: roadCoord(3),       z: roadCoord(5) - 3.5, stop: true, name: "South 104 St" },
      { x: roadCoord(1) + 3.5, z: roadCoord(5) - 3.5, stop: true, name: "Garneau" },
      { x: roadCoord(1) + 3.5, z: roadCoord(3),       stop: true, name: "West River Rd" },
    ],
  },
];

function buildBusMesh(route) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.25 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: route.colorHex, roughness: 0.4, metalness: 0.2 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b, roughness: 0.15, metalness: 0.5, transparent: true, opacity: 0.68,
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.9 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  // Lower chassis
  const lower = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.35, 10.6), bodyMat);
  lower.position.y = 1.05;
  g.add(lower);

  // Colored route livery stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.42, 10.65), stripeMat);
  stripe.position.y = 1.18;
  g.add(stripe);

  // Upper glass cabin + roof
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.58, 1.25, 10.1), glassMat);
  glass.position.y = 2.35;
  g.add(glass);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.28, 10.5), bodyMat);
  roof.position.y = 3.08;
  g.add(roof);

  // Glowing front LED route sign
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.34, 0.12), new THREE.MeshBasicMaterial({ color: route.colorHex }));
  sign.position.set(0, 2.86, 5.26);
  g.add(sign);

  // Headlights & taillights (+Z is forward)
  for (const sx of [-0.9, 0.9]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.12), headMat);
    hl.position.set(sx, 0.85, 5.32);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.12), tailMat);
    tl.position.set(sx, 0.92, -5.32);
    g.add(tl);
  }

  // Bright glowing headlight cones (lightweight MeshBasicMaterial beams — zero GPU light overhead!)
  const coneGeo = new THREE.ConeGeometry(2.6, 12.0, 10, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff3c4, transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide,
  });
  const beamCone = new THREE.Mesh(coneGeo, coneMat);
  beamCone.position.set(0, 1.0, 11.3);
  g.add(beamCone);

  // 4 Wheels
  const wGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.35, 10);
  wGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1.25, 1.25]) {
    for (const sz of [-3.3, 3.3]) {
      const w = new THREE.Mesh(wGeo, wheelMat);
      w.position.set(sx, 0.48, sz);
      g.add(w);
    }
  }

  return g;
}

function buildBusStopShelter(x, z, route) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.5, metalness: 0.7 });
  const signMat = new THREE.MeshBasicMaterial({ color: route.colorHex });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6), postMat);
  pole.position.set(0, SIDEWALK_H + 1.6, 0);
  g.add(pole);
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.75, 0.12), signMat);
  badge.position.set(0, SIDEWALK_H + 3.05, 0);
  g.add(badge);
  g.position.set(x, 0, z);
  return g;
}

export class BusSystem {
  constructor(scene, cityWorld) {
    this.scene = scene;
    this.buses = [];
    this.stops = [];

    for (const route of BUS_ROUTES) {
      // Precompute segment lengths & total loop period
      const segs = [];
      let totalTime = 0;
      const pts = route.waypoints;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        const driveTime = dist / route.speed;
        const dwell = a.stop ? route.dwellSec : 0;
        segs.push({ a, b, dist, dwell, driveTime, startT: totalTime });
        totalTime += dwell + driveTime;

        if (a.stop) {
          // Place Bus Stop sign slightly offset on sidewalk
          const sx = a.x + (a.x > 0 ? 5.2 : -5.2);
          const sz = a.z + (a.z > 0 ? 5.2 : -5.2);
          scene.add(buildBusStopShelter(sx, sz, route));
          const stopInfo = { routeId: route.id, number: route.number, color: route.color, x: a.x, z: a.z, name: a.name };
          this.stops.push(stopInfo);
          cityWorld.mapData.busStops.push(stopInfo);
        }
      }

      const mesh = buildBusMesh(route);
      scene.add(mesh);
      this.buses.push({
        id: route.id,
        route,
        segs,
        totalTime,
        mesh,
        x: pts[0].x,
        z: pts[0].z,
        yaw: 0,
        stopped: true,
        stopName: pts[0].name,
        nextStopName: pts[1].name,
        speedNow: 0,
      });
    }
  }

  update(elapsedSec) {
    for (const bus of this.buses) {
      const t = ((elapsedSec % bus.totalTime) + bus.totalTime) % bus.totalTime;
      for (let i = 0; i < bus.segs.length; i++) {
        const s = bus.segs[i];
        const segDur = s.dwell + s.driveTime;
        if (t >= s.startT && t <= s.startT + segDur + 0.001) {
          const local = t - s.startT;
          const dx = s.b.x - s.a.x;
          const dz = s.b.z - s.a.z;
          const heading = Math.atan2(dx, dz);
          if (local < s.dwell) {
            bus.x = s.a.x;
            bus.z = s.a.z;
            bus.yaw = heading;
            bus.stopped = true;
            bus.speedNow = 0;
            bus.stopName = s.a.name;
            bus.nextStopName = s.b.name;
          } else {
            const frac = Math.min(1, (local - s.dwell) / Math.max(0.01, s.driveTime));
            // Smooth ease-in / ease-out acceleration at stops
            const smooth = frac < 0.08
              ? (frac / 0.08) * (frac / 0.08) * 0.08
              : frac > 0.92
                ? 1 - ((1 - frac) / 0.08) * ((1 - frac) / 0.08) * 0.08
                : frac;
            bus.x = s.a.x + dx * smooth;
            bus.z = s.a.z + dz * smooth;
            bus.yaw = heading;
            bus.stopped = false;
            bus.speedNow = bus.route.speed;
            bus.stopName = getNearestIntersection(bus.x, bus.z);
            bus.nextStopName = s.b.name;
          }
          bus.mesh.position.set(bus.x, 0.0, bus.z);
          bus.mesh.rotation.y = bus.yaw;
          break;
        }
      }
    }
  }

  getBusById(id) {
    return this.buses.find((b) => b.id === id) || null;
  }

  findBoardableBus(px, py, pz) {
    if (py > 2.5) return null;
    for (const bus of this.buses) {
      const dist = Math.hypot(bus.x - px, bus.z - pz);
      if (dist < 8.5 && (bus.stopped || dist < 5.5)) {
        return bus;
      }
    }
    return null;
  }
}
