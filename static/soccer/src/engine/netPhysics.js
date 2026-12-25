import * as THREE from 'three';
import { createNetTexture } from './textures.js';

// Regulation Goal Dimensions (centered at x = 0, goal line at z = -52.5)
export const GOAL_Z = -52.5;
export const GOAL_W = 7.32;
export const GOAL_HALF_W = GOAL_W / 2; // 3.66m
export const GOAL_H = 2.44;
export const GOAL_DEPTH = 2.45;
export const POST_RADIUS = 0.068;

// Spring-mass / Verlet Cloth Grid Panel for realistic rippling & bulging net physics
class ClothPanel {
  constructor(cols, rows, posFn, pinFn, netMaterial) {
    this.cols = cols;
    this.rows = rows;
    this.count = (cols + 1) * (rows + 1);

    this.restPos = new Float32Array(this.count * 3);
    this.pos = new Float32Array(this.count * 3);
    this.prevPos = new Float32Array(this.count * 3);
    this.pinned = new Uint8Array(this.count);

    const uvs = new Float32Array(this.count * 2);

    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const idx = j * (cols + 1) + i;
        const u = i / cols;
        const v = j / rows;
        const [x, y, z] = posFn(u, v);
        this.restPos[idx * 3] = x;
        this.restPos[idx * 3 + 1] = y;
        this.restPos[idx * 3 + 2] = z;
        this.pos[idx * 3] = x;
        this.pos[idx * 3 + 1] = y;
        this.pos[idx * 3 + 2] = z;
        this.prevPos[idx * 3] = x;
        this.prevPos[idx * 3 + 1] = y;
        this.prevPos[idx * 3 + 2] = z;
        this.pinned[idx] = pinFn(i, j, cols, rows) ? 1 : 0;

        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }

    // Structural & shear springs
    this.constraints = [];
    const addLink = (a, b) => {
      const dx = this.restPos[b * 3] - this.restPos[a * 3];
      const dy = this.restPos[b * 3 + 1] - this.restPos[a * 3 + 1];
      const dz = this.restPos[b * 3 + 2] - this.restPos[a * 3 + 2];
      this.constraints.push([a, b, Math.hypot(dx, dy, dz)]);
    };

    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const idx = j * (cols + 1) + i;
        if (i < cols) addLink(idx, idx + 1);
        if (j < rows) addLink(idx, idx + (cols + 1));
      }
    }

    const indices = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = j * (cols + 1) + i;
        const b = a + 1;
        const c = a + (cols + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setIndex(indices);
    this.geometry.computeVertexNormals();

    this.mesh = new THREE.Mesh(this.geometry, netMaterial);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
  }

  reset() {
    this.pos.set(this.restPos);
    this.prevPos.set(this.restPos);
    this.geometry.attributes.position.needsUpdate = true;
  }

  applyImpulse(worldPoint, velocityVec, radius = 1.65) {
    const r2 = radius * radius;
    const vx = velocityVec.x;
    const vy = velocityVec.y;
    const vz = velocityVec.z;

    for (let i = 0; i < this.count; i++) {
      if (this.pinned[i]) continue;
      const dx = this.pos[i * 3] - worldPoint.x;
      const dy = this.pos[i * 3 + 1] - worldPoint.y;
      const dz = this.pos[i * 3 + 2] - worldPoint.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < r2) {
        const falloff = Math.pow(1 - Math.sqrt(d2) / radius, 1.35);
        // Transfer real shot velocity into Verlet displacement!
        const scale = 0.032 * falloff;
        this.pos[i * 3] += vx * scale;
        this.pos[i * 3 + 1] += vy * scale;
        this.pos[i * 3 + 2] += vz * scale;
      }
    }
  }

  step(dt) {
    const damping = 0.94;
    const restore = 5.2 * dt * dt; // Gentle elastic snap-back to rest shape
    const gravity = -3.8 * dt * dt;

    for (let i = 0; i < this.count; i++) {
      if (this.pinned[i]) continue;
      const i3 = i * 3;
      const x = this.pos[i3];
      const y = this.pos[i3 + 1];
      const z = this.pos[i3 + 2];

      const vx = (x - this.prevPos[i3]) * damping;
      const vy = (y - this.prevPos[i3 + 1]) * damping;
      const vz = (z - this.prevPos[i3 + 2]) * damping;

      this.prevPos[i3] = x;
      this.prevPos[i3 + 1] = y;
      this.prevPos[i3 + 2] = z;

      const rx = (this.restPos[i3] - x) * restore;
      const ry = (this.restPos[i3 + 1] - y) * restore;
      const rz = (this.restPos[i3 + 2] - z) * restore;

      this.pos[i3] = x + vx + rx;
      this.pos[i3 + 1] = Math.max(0.03, y + vy + ry + gravity);
      this.pos[i3 + 2] = z + vz + rz;
    }

    // Distance constraint relaxation (3 iterations for crisp wave propagation)
    for (let iter = 0; iter < 3; iter++) {
      for (let c = 0; c < this.constraints.length; c++) {
        const [a, b, restLen] = this.constraints[c];
        const a3 = a * 3;
        const b3 = b * 3;
        const dx = this.pos[b3] - this.pos[a3];
        const dy = this.pos[b3 + 1] - this.pos[a3 + 1];
        const dz = this.pos[b3 + 2] - this.pos[a3 + 2];
        const dist = Math.hypot(dx, dy, dz) || 0.0001;
        const diff = (dist - restLen) / dist;

        const pinA = this.pinned[a];
        const pinB = this.pinned[b];
        if (pinA && pinB) continue;

        if (pinA) {
          this.pos[b3] -= dx * diff;
          this.pos[b3 + 1] -= dy * diff;
          this.pos[b3 + 2] -= dz * diff;
        } else if (pinB) {
          this.pos[a3] += dx * diff;
          this.pos[a3 + 1] += dy * diff;
          this.pos[a3 + 2] += dz * diff;
        } else {
          const half = diff * 0.5;
          this.pos[a3] += dx * half;
          this.pos[a3 + 1] += dy * half;
          this.pos[a3 + 2] += dz * half;
          this.pos[b3] -= dx * half;
          this.pos[b3 + 1] -= dy * half;
          this.pos[b3 + 2] -= dz * half;
        }
      }
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

export class GoalSystem {
  constructor() {
    this.group = new THREE.Group();
    this.panels = [];
    this._buildFrame();
    this._buildNet();
  }

  _buildFrame() {
    // High-detail metallic glossy white goal frame
    const postMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.42,
      roughness: 0.22,
    });
    const darkSupportMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.65,
      roughness: 0.35,
    });

    const addCyl = (p1, p2, radius, mat) => {
      const v1 = new THREE.Vector3(...p1);
      const v2 = new THREE.Vector3(...p2);
      const len = v1.distanceTo(v2);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 18), mat);
      mesh.position.copy(v1).add(v2).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v2.clone().sub(v1).normalize());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };

    const hw = GOAL_HALF_W;
    const h = GOAL_H;
    const z0 = GOAL_Z;
    const zBack = GOAL_Z - GOAL_DEPTH;
    const zTopBack = GOAL_Z - GOAL_DEPTH * 0.72;

    // Front posts + crossbar
    addCyl([-hw, 0, z0], [-hw, h, z0], POST_RADIUS, postMat);
    addCyl([hw, 0, z0], [hw, h, z0], POST_RADIUS, postMat);
    addCyl([-hw - POST_RADIUS * 0.4, h, z0], [hw + POST_RADIUS * 0.4, h, z0], POST_RADIUS, postMat);

    // Corner joint spheres
    for (const sx of [-hw, hw]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(POST_RADIUS * 1.05, 14, 14), postMat);
      cap.position.set(sx, h, z0);
      this.group.add(cap);
    }

    // Metallic back stanchions & ground base frame
    addCyl([-hw, h, z0], [-hw, h - 0.12, zTopBack], 0.038, darkSupportMat);
    addCyl([hw, h, z0], [hw, h - 0.12, zTopBack], 0.038, darkSupportMat);
    addCyl([-hw, h - 0.12, zTopBack], [-hw, 0.04, zBack], 0.038, darkSupportMat);
    addCyl([hw, h - 0.12, zTopBack], [hw, 0.04, zBack], 0.038, darkSupportMat);
    addCyl([-hw, h - 0.12, zTopBack], [hw, h - 0.12, zTopBack], 0.035, darkSupportMat);
    addCyl([-hw, 0.04, z0], [-hw, 0.04, zBack], 0.04, darkSupportMat);
    addCyl([hw, 0.04, z0], [hw, 0.04, zBack], 0.04, darkSupportMat);
    addCyl([-hw, 0.04, zBack], [hw, 0.04, zBack], 0.04, darkSupportMat);
  }

  _buildNet() {
    const netTex = createNetTexture();
    const backMat = new THREE.MeshStandardMaterial({
      map: netTex,
      transparent: true,
      alphaTest: 0.12,
      side: THREE.DoubleSide,
      roughness: 0.65,
      color: 0xf8fafc,
    });

    const sideTex = netTex.clone();
    sideTex.needsUpdate = true;
    sideTex.repeat.set(6, 6);
    const sideMat = backMat.clone();
    sideMat.map = sideTex;

    const topTex = netTex.clone();
    topTex.needsUpdate = true;
    topTex.repeat.set(16, 4);
    const topMat = backMat.clone();
    topMat.map = topTex;

    const hw = GOAL_HALF_W;
    const h = GOAL_H;
    const z0 = GOAL_Z;
    const zBack = GOAL_Z - GOAL_DEPTH;
    const zTopBack = GOAL_Z - GOAL_DEPTH * 0.72;

    // Back Net Panel (18 x 9 vertices — primary billowing surface!)
    const backPanel = new ClothPanel(
      18,
      9,
      (u, v) => {
        const x = -hw + u * GOAL_W;
        const y = (1 - v) * (h - 0.12) + 0.04;
        const z = zTopBack + v * (zBack - zTopBack);
        return [x, y, z];
      },
      (i, j, cols, rows) => j === 0 || j === rows || i === 0 || i === cols,
      backMat
    );

    // Top Roof Net Panel
    const topPanel = new ClothPanel(
      16,
      5,
      (u, v) => {
        const x = -hw + u * GOAL_W;
        const y = h - v * 0.12;
        const z = z0 + v * (zTopBack - z0);
        return [x, y, z];
      },
      (i, j, cols, rows) => j === 0 || j === rows || i === 0 || i === cols,
      topMat
    );

    // Left Side Net Panel
    const leftPanel = new ClothPanel(
      7,
      8,
      (u, v) => {
        const x = -hw;
        const y = (1 - v) * (h - u * 0.12) + 0.04;
        const zBackAtV = zTopBack + v * (zBack - zTopBack);
        const z = z0 + u * (zBackAtV - z0);
        return [x, y, z];
      },
      (i, j, cols, rows) => i === 0 || j === 0 || j === rows,
      sideMat
    );

    // Right Side Net Panel
    const rightPanel = new ClothPanel(
      7,
      8,
      (u, v) => {
        const x = hw;
        const y = (1 - v) * (h - u * 0.12) + 0.04;
        const zBackAtV = zTopBack + v * (zBack - zTopBack);
        const z = z0 + u * (zBackAtV - z0);
        return [x, y, z];
      },
      (i, j, cols, rows) => i === 0 || j === 0 || j === rows,
      sideMat
    );

    this.panels = [backPanel, topPanel, leftPanel, rightPanel];
    for (const p of this.panels) {
      this.group.add(p.mesh);
    }
  }

  applyBallImpact(point, velocity) {
    // Hard shots = larger impact radius & dramatic ripple!
    const speed = velocity.length();
    const radius = Math.min(2.6, 1.15 + speed * 0.048);
    const boosted = velocity.clone().multiplyScalar(1.35);
    for (const panel of this.panels) {
      panel.applyImpulse(point, boosted, radius);
    }
  }

  reset() {
    for (const panel of this.panels) panel.reset();
  }

  update(dt) {
    const safeDt = Math.min(dt, 1 / 45);
    for (const panel of this.panels) {
      panel.step(safeDt);
    }
  }
}
