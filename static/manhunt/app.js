// Main 3D First-Person City Manhunt client (NIGHTFALL)
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CityWorld, getNearestIntersection, getDistrictName } from "./city.js";
import { BusSystem } from "./buses.js";
import { PlayerPhysics } from "./physics.js";
import { HandheldPhone } from "./phone.js";
import { AtmosphereAndFlashlight } from "./lighting.js";
import { sfx } from "./audio.js";
import { SettingsManager, KEYBIND_LABELS, prettyKeyCode } from "./settings.js";

const $ = (id) => document.getElementById(id);

const POWERUP_META = {
  speed:        { icon: "⚡", label: "Speed Surge",      desc: "+55% sprint & higher parkour jump (14s)", color: "#38bdf8" },
  invisibility: { icon: "👻", label: "Shadow Cloak",     desc: "Invisible & cannot be spotted (12s)",     color: "#c084fc" },
  jammer:       { icon: "📡", label: "Signal Jammer",    desc: "Blocks/scrambles GPS ping (20s)",         color: "#f97316" },
  radar:        { icon: "👁️", label: "Thermal Pulse",    desc: "Detects nearby echoes & pickups (10s)",   color: "#22c55e" },
};

const COAT_COLORS = [
  { hex: "#dc2626", name: "Crimson" },
  { hex: "#2563eb", name: "Cobalt" },
  { hex: "#16a34a", name: "Emerald" },
  { hex: "#d97706", name: "Amber" },
  { hex: "#9333ea", name: "Violet" },
  { hex: "#0891b2", name: "Cyan" },
  { hex: "#e11d48", name: "Rose" },
  { hex: "#cbd5e1", name: "Silver" },
];

const SKIN_OPTIONS = [
  { id: "trench",   label: "🎩 Trench" },
  { id: "hoodie",   label: "🧢 Hoodie" },
  { id: "tactical", label: "🪖 Ops" },
  { id: "suit",     label: "🕶️ Suit" },
];

function makeNametagSprite(label, accentHex) {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 64;
  const g = c.getContext("2d");
  g.clearRect(0, 0, 320, 64);
  g.font = "800 22px Plus Jakarta Sans, sans-serif";
  const tw = Math.min(296, g.measureText(label).width + 40);
  const bx = (320 - tw) / 2;
  g.fillStyle = "rgba(8, 12, 20, 0.88)";
  g.beginPath();
  g.roundRect(bx, 12, tw, 40, 8);
  g.fill();
  g.strokeStyle = accentHex || "#38bdf8";
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = accentHex || "#38bdf8";
  g.beginPath();
  g.arc(bx + 16, 32, 6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#f8fafc";
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillText(label.slice(0, 22), bx + 28, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const spr = new THREE.Sprite(mat);
  spr.scale.set(2.0, 0.40, 1);
  spr.position.set(0, 2.24, 0);
  spr.visible = false;
  return spr;
}

class ManhuntApp {
  constructor() {
    this.settings = new SettingsManager();
    sfx.muted = !!this.settings.data.muted;

    this.ws = null;
    this.state = null;
    this._reconnectTimer = null;
    this._keepaliveTimer = null;
    this._reconnecting = false;
    this._manualLeave = false;
    this.authToken = localStorage.getItem("pk_auth_token") || "";
    this.authUser = null;
    this.mhAuthMode = "login";
    this.city = null;
    this.buses = null;
    this.physics = new PlayerPhysics();
    this.phone = null;
    this.atmosphere = null;

    // Next-Gen Realistic Three.js PBR Renderer (HDR GI Reflections + Crisp Soft Shadows + Zero Waste!)
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.data.fov, window.innerWidth / window.innerHeight, 0.30, 255);
    this.renderer = new THREE.WebGLRenderer({
      canvas: $("game-canvas"),
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.atmosphere = new AtmosphereAndFlashlight(this.scene, this.camera, this.renderer);
    this._initPostProcessing();
    this._applyGraphicsQuality();

    this._lastPhoneRenderTs = 0;
    this._lastHudUpdateTs = 0;
    this._lastSpotUpdateTs = 0;
    this._lastPowerupSig = "";
    this._scratchVecA = new THREE.Vector3();
    this._scratchVecB = new THREE.Vector3();
    this._lastShadowX = 99999;
    this._lastShadowZ = 99999;
    this._lastLobbyRenderTs = 0;
    this._lastLampUpdateTs = 0;
    this._doorLocalLocks = new Map();
    this._lastRenderedAlertSig = "";

    // Smoothed camera look targets (eliminates trackpad jitter & spikes!)
    this.targetYaw = 0;
    this.targetPitch = 0;

    // Dynamic world actors
    this.remoteAvatars = new Map(); // pid -> { group, legs, flashLight, targetPos, curPos, yaw }
    this.pickupMeshes = new Map();  // pickupId -> { group, kind, x, y, z }
    this.pickupsGroup = new THREE.Group();
    this.scene.add(this.pickupsGroup);

    // Local gameplay state
    this.keysDown = new Set();
    this.jumpQueued = false;
    this.pointerLocked = false;
    this.settingsOpen = false;
    this.rebindingAction = null;

    this.flashlightOn = false;
    this.batteryPct = 100.0;
    this.spareBatteries = 1;
    this.busTimeLeft = 180.0; // 3-minute total cumulative Bus Pass per match!
    this.isSpectator = false; // True once caught -> Free-Fly Spectator + Live All-Player Map!
    this.reloadingTimer = 0; // >0 while inserting battery with [F]
    this.reloadDuration = 1.05;
    this.heldPowerup = null;
    this.activePowerup = null;
    this.powerupRemaining = 0;

    // Spotting & Freeze-Frame Circle-To-Catch state (Hunters — Runner must be in FOV & <= 50m!)
    this.spotTargetVisible = false;
    this.spotCandidates = []; // [{ id, name, sx, sy, dist, coat_color }]
    this.circleMode = false;
    this.circleTimer = 0;
    this.circleDuration = 6.5;
    this.circleDrawing = false;
    this.circlePoints = [];
    this.circleResolved = false;
    this.circleSnapshotTargets = [];
    this.spotSent = false;

    this.lastSendTs = 0;
    this._lastSentSig = "";
    this.lastPingId = 0;
    this._lastServerRxTs = performance.now();
    this._lastSyncReqTs = 0;
    this._zeroPingSinceTs = 0;
    this._reconnectAttempt = 0;
    this._lastProbePingTs = 0;
    this._pickupCooldowns = new Map();
    this.lastAlertId = "";
    this.toastTimer = 0;
    this.currentPrompt = null; // { kind, id, text, dist }
    this.localElapsed = 0;
    this.lastServerSyncTime = 0;

    this._initPhone();
    this._initCircleOverlay();
    this._wireUI();
    this._initAuth();
    this._wireInput();
    this._buildPreviewCity();
    this._checkUrlRoom();

    this.prevTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _initPhone() {
    this.phone = new HandheldPhone($("handheld-phone"), $("phone-map-canvas"), {
      onWaypointClick: (wx, wz) => {
        if (this.state?.you_role === "hunter") {
          this._send({ action: "add_waypoint", x: wx, z: wz });
          this._showToast("Team waypoint dropped on map!", "info");
        }
      },
    });
    $("handheld-phone").querySelectorAll("[data-phone-tab]").forEach((btn) => {
      btn.addEventListener("click", () => this.phone.setTab(btn.dataset.phoneTab));
    });
    $("btn-phone-recenter").addEventListener("click", () => this.phone.recenter());
    $("btn-phone-zoom-in").addEventListener("click", () => {
      this.phone.zoom = Math.min(5.2, this.phone.zoom * 1.25);
    });
    $("btn-phone-zoom-out").addEventListener("click", () => {
      this.phone.zoom = Math.max(0.95, this.phone.zoom * 0.8);
    });
    $("btn-phone-close-focus").addEventListener("click", () => {
      this.phone.setFocused(false);
    });
    $("phone-chat-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = $("phone-chat-input");
      const txt = inp.value.trim();
      if (txt) {
        this._send({ action: "phone_chat", text: txt });
        inp.value = "";
      }
    });
  }

  _initPostProcessing() {
    // True HDR Pipeline: Depth-Buffer Screen-Space Raytracing (SSRT + RTAO + GI Bounce) -> Selective Neon Bloom -> ACES OutputPass!
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    try {
      const rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        samples: 0, // Required by WebGL2 to read hardware DepthTexture directly in RaytracedLightingPass!
      });
      rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);

      this.composer = new EffectComposer(this.renderer, rt);
      // Ensure BOTH ping-pong render targets own independent hardware DepthTextures!
      if (!this.composer.renderTarget1.depthTexture) {
        this.composer.renderTarget1.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      }
      if (!this.composer.renderTarget2.depthTexture || this.composer.renderTarget2.depthTexture === this.composer.renderTarget1.depthTexture) {
        this.composer.renderTarget2.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      }

      this.renderPass = new RenderPass(this.scene, this.camera);

      // Real-Time Screen-Space Raytracing ShaderPass (Ray-Marched Reflections + GI Color Bounce + Ray-Traced Contact AO!)
      const RaytracedLightingShader = {
        uniforms: {
          tDiffuse: { value: null },
          tDepth: { value: null },
          uResolution: { value: new THREE.Vector2(w, h) },
          uProjMatrix: { value: new THREE.Matrix4() },
          uInvProjMatrix: { value: new THREE.Matrix4() },
          uRtStrength: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D tDiffuse;
          uniform sampler2D tDepth;
          uniform vec2 uResolution;
          uniform mat4 uProjMatrix;
          uniform mat4 uInvProjMatrix;
          uniform float uRtStrength;
          varying vec2 vUv;

          vec3 getViewPos(vec2 uv) {
            float d = texture2D(tDepth, uv).r;
            vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
            vec4 view = uInvProjMatrix * clip;
            return view.xyz / max(0.0001, view.w);
          }

          void main() {
            vec4 baseCol = texture2D(tDiffuse, vUv);
            float depth = texture2D(tDepth, vUv).r;
            if (depth >= 0.9998 || uRtStrength <= 0.01) {
              gl_FragColor = baseCol;
              return;
            }

            vec2 texel = 1.0 / max(vec2(1.0), uResolution);
            vec3 P = getViewPos(vUv);
            vec3 Px = getViewPos(clamp(vUv + vec2(texel.x, 0.0), 0.001, 0.999));
            vec3 Py = getViewPos(clamp(vUv + vec2(0.0, texel.y), 0.001, 0.999));
            vec3 N = normalize(cross(Px - P, Py - P));
            vec3 V = normalize(-P);

            // 1. Screen-Space Ray-Traced Contact Ambient Occlusion (6-ray horizon occlusion in crevices & window reveals!)
            float ao = 0.0;
            float distFade = clamp(1.0 - (-P.z) / 85.0, 0.0, 1.0);
            if (distFade > 0.02) {
              float radPx = clamp(24.0 / max(1.5, -P.z), 2.0, 14.0);
              for (int i = 0; i < 6; i++) {
                float ang = float(i) * 1.0471975 + fract(sin(dot(vUv * 127.1, vec2(12.9898, 78.233))) * 43758.5453) * 1.04;
                vec2 off = vec2(cos(ang), sin(ang)) * texel * radPx;
                vec2 suv = clamp(vUv + off, 0.001, 0.999);
                vec3 S = getViewPos(suv);
                vec3 diff = S - P;
                float dLen = length(diff);
                if (dLen > 0.02 && dLen < 1.8) {
                  float nd = max(0.0, dot(N, diff / dLen) - 0.14);
                  ao += nd * (1.0 - dLen / 1.8);
                }
              }
              ao = clamp(1.0 - (ao / 6.0) * 1.35 * distFade * uRtStrength, 0.56, 1.0);
            } else {
              ao = 1.0;
            }

            // 2. Real-Time Screen-Space Ray-Marched Reflections & HDR Color-Bounce GI (8 ray steps!)
            vec3 R = reflect(-V, N);
            float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
            vec3 rayBounce = vec3(0.0);
            float hitWeight = 0.0;

            if (R.z < 0.25 && (-P.z) < 95.0) {
              float stepLen = 0.55;
              vec3 rayPos = P + N * 0.06;
              for (int s = 0; s < 8; s++) {
                rayPos += R * stepLen;
                stepLen *= 1.32;
                vec4 proj = uProjMatrix * vec4(rayPos, 1.0);
                if (proj.w <= 0.001) break;
                vec2 ruv = (proj.xy / proj.w) * 0.5 + 0.5;
                if (ruv.x < 0.01 || ruv.x > 0.99 || ruv.y < 0.01 || ruv.y > 0.99) break;
                float rd = texture2D(tDepth, ruv).r;
                if (rd >= 0.9998) continue;
                vec3 hitP = getViewPos(ruv);
                float dz = hitP.z - rayPos.z;
                if (dz > 0.02 && dz < stepLen * 1.45) {
                  vec3 hitCol = texture2D(tDiffuse, ruv).rgb;
                  float edgeFade = min(min(ruv.x, 1.0 - ruv.x), min(ruv.y, 1.0 - ruv.y));
                  edgeFade = smoothstep(0.0, 0.12, edgeFade);
                  rayBounce = hitCol;
                  hitWeight = edgeFade * (1.0 - float(s) / 9.0);
                  break;
                }
              }
            }

            // Combine RTAO shading + Fresnel SSRT glossy reflection + soft HDR GI neon color bounce!
            vec3 lit = baseCol.rgb * ao;
            float luma = dot(rayBounce, vec3(0.299, 0.587, 0.114));
            float reflAmt = clamp(fresnel * 0.26 + smoothstep(0.85, 2.2, luma) * 0.16, 0.0, 0.34) * hitWeight * uRtStrength;
            lit += rayBounce * reflAmt;

            gl_FragColor = vec4(lit, baseCol.a);
          }
        `,
      };

      this.rtPass = new ShaderPass(RaytracedLightingShader);
      const origRtRender = this.rtPass.render.bind(this.rtPass);
      this.rtPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
        if (readBuffer && readBuffer.depthTexture) {
          this.rtPass.uniforms.tDepth.value = readBuffer.depthTexture;
        }
        this.rtPass.uniforms.uProjMatrix.value.copy(this.camera.projectionMatrix);
        this.rtPass.uniforms.uInvProjMatrix.value.copy(this.camera.projectionMatrixInverse);
        origRtRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      };

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.54, // Crisp neon glow strength
        0.42, // Tight optical lens bloom radius
        0.88  // High selective HDR threshold (only neon signs, sun corona, LED boards, headlights & streetlamps bloom!)
      );
      this.outputPass = new OutputPass();
      this.composer.addPass(this.renderPass);
      this.composer.addPass(this.rtPass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.outputPass);
      this.useBloom = true;
    } catch (err) {
      console.warn("Nightfall HDR/Raytracing composer fallback:", err);
      this.composer = null;
      this.rtPass = null;
      this.bloomPass = null;
      this.useBloom = false;
    }
  }

  _renderFrame() {
    if (this.useBloom && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  _buildPreviewCity(seed = 42424) {
    if (this.city) {
      if (typeof this.city.disposeReflectors === "function") this.city.disposeReflectors();
      this.scene.remove(this.city.root);
      for (const b of this.buses?.buses || []) this.scene.remove(b.mesh);
      if (this.buses?.shelterRoot) this.scene.remove(this.buses.shelterRoot);
    }
    // Clear old match pickup meshes so coordinates NEVER go stale across rematches!
    for (const entry of this.pickupMeshes.values()) {
      this.pickupsGroup.remove(entry.group);
    }
    this.pickupMeshes.clear();
    this._pickupCooldowns.clear();

    this.city = new CityWorld(this.scene, seed);
    this.buses = new BusSystem(this.scene, this.city);
    this._applyGraphicsQuality();
    this.city.updateStreaming(0, -100);
  }

  _checkUrlRoom() {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get("room") || "").trim().toUpperCase();
    if (code) $("input-room-code").value = code;
  }

  // ==================== NETWORKING (BULLETPROOF KEEPALIVE & SILENT AUTO-RECONNECT!) ====================
  _connect(onOpen) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      onOpen();
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      // Wait for in-flight handshake instead of spawning competing duplicate sockets!
      this.ws.addEventListener("open", () => onOpen(), { once: true });
      return;
    }
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws/manhunt`);
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) {
        try { ws.close(); } catch (_) {}
        return;
      }
      this._lastServerRxTs = performance.now();
      this._reconnectAttempt = 0;
      if (this._keepaliveTimer) clearInterval(this._keepaliveTimer);
      // 10-second gentle heartbeat keeps Render/Cloudflare proxy alive without Wi-Fi spam!
      this._keepaliveTimer = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ action: "ping" }));
        }
      }, 10000);
      onOpen();
    };
    ws.onmessage = (ev) => {
      this._lastServerRxTs = performance.now();
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "pong") return;
        if (msg.type === "manhunt_pos") {
          this._onFastPos(msg);
        } else if (msg.type === "manhunt_state") {
          this._onState(msg);
        } else if (msg.type === "error") {
          const em = msg.message || "Error";
          this._showToast(em, "warn", 3.5);
          if (em === "Room expired." || em.startsWith("Session expired")) {
            // Server restarted (e.g. Render deploy) -> stop infinite rejoin loop cleanly!
            this._manualLeave = true;
            this.state = null;
            this._leaveRoom();
          }
        }
      } catch (_) {}
    };
    ws.onerror = () => {
      // Handled cleanly by onclose retry loop
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this._keepaliveTimer) {
        clearInterval(this._keepaliveTimer);
        this._keepaliveTimer = null;
      }
      if (this._manualLeave) {
        this._manualLeave = false;
        return;
      }
      // Seamless auto-reconnect with gentle backoff if we are in a room (lobby OR mid-match)!
      if (this.state && this.state.code && this.state.you_id) {
        const savedCode = this.state.code;
        const savedPid = this.state.you_id;
        this._reconnectAttempt = Math.min(6, (this._reconnectAttempt || 0) + 1);
        const delayMs = [450, 800, 1200, 1800, 2500, 3000][this._reconnectAttempt - 1] || 2500;
        if (!this._reconnecting) {
          this._reconnecting = true;
          this._showToast("Reconnecting seamlessly...", "info", 2.2);
        }
        this._reconnectTimer = setTimeout(() => {
          this._connect(() => {
            this._reconnecting = false;
            this._send({ action: "rejoin_room", code: savedCode, player_id: savedPid });
            this._showToast("Reconnected!", "info", 1.6);
          });
        }, delayMs);
      }
    };
  }

  _send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  _requestStateSync() {
    const now = performance.now();
    if (now - this._lastSyncReqTs < 1200) return;
    this._lastSyncReqTs = now;
    this._send({ action: "sync_state" });
  }

  _refreshRealisticGfxButtons() {
    const on = this.settings.data.realisticGraphics !== false;
    const lobbyBtn = $("btn-lobby-gfx-toggle");
    const hudBtn = $("btn-hud-gfx-toggle");
    if (lobbyBtn) lobbyBtn.textContent = on ? "✨ Realistic GFX: ON" : "⚡ Classic GFX (Max FPS)";
    if (hudBtn) hudBtn.textContent = on ? "✨ Realistic" : "⚡ Classic";
    const chk = $("set-realistic-gfx");
    if (chk) chk.checked = on;
  }

  _toggleRealisticGraphics() {
    const next = !(this.settings.data.realisticGraphics !== false);
    this.settings.data.realisticGraphics = next;
    this.settings.save();
    this._applyGraphicsQuality();
    this._refreshRealisticGfxButtons();
    this._showToast(
      next
        ? "✨ Realistic Graphics: ON (HDR Lighting · Raytracing · Subdivision · Clear Coat · Reflections · Bloom)"
        : "⚡ Classic Fast Graphics: ON (Max FPS Mode!)",
      "info",
      3.0
    );
  }

  _applyGraphicsQuality() {
    const realistic = this.settings.data.realisticGraphics !== false;
    const q = this.settings.data.graphicsQuality || "high";
    const w = window.innerWidth;
    const h = window.innerHeight;
    // When Realistic Graphics is toggled OFF -> Classic Max-FPS mode (no HDR env, no clearcoat, no planar reflections, no raytracing/bloom!)
    const maxPixels = !realistic ? 800000 : (q === "fast" ? 760000 : q === "high" ? 1650000 : 1150000);
    const rawPixels = w * h;
    const dprCap = !realistic ? 0.9 : (q === "fast" ? 0.85 : q === "high" ? 1.2 : 1.0);
    const scaleForRes = rawPixels > maxPixels ? Math.sqrt(maxPixels / rawPixels) : 1.0;
    const pr = Math.max(0.65, Math.min(window.devicePixelRatio || 1, dprCap) * scaleForRes);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);

    this.useBloom = !!(this.composer && realistic && q !== "fast");
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    if (this.rtPass) {
      this.rtPass.enabled = !!(realistic && q !== "fast");
      this.rtPass.uniforms.uResolution.value.set(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)));
      this.rtPass.uniforms.uRtStrength.value = q === "high" ? 1.0 : 0.72;
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      this.bloomPass.strength = q === "high" ? 0.56 : 0.46;
    }

    const targetFar = realistic ? 255 : 195;
    if (this.camera && this.camera.far !== targetFar) {
      this.camera.far = targetFar;
      this.camera.updateProjectionMatrix();
    }

    const useShadows = realistic && q !== "fast";
    this.renderer.shadowMap.enabled = useShadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.needsUpdate = true;

    if (this.atmosphere) {
      if (typeof this.atmosphere.setRealisticMode === "function") {
        this.atmosphere.setRealisticMode(realistic);
      }
      if (this.atmosphere.sun) {
        this.atmosphere.sun.castShadow = useShadows;
        if (useShadows && typeof this.atmosphere.setShadowResolution === "function") {
          this.atmosphere.setShadowResolution(q === "high" ? 1024 : 768);
        }
      }
    }
    if (this.city && typeof this.city.setRealisticMode === "function") {
      this.city.setRealisticMode(realistic);
    }
    if (this.buses && typeof this.buses.setRealisticMode === "function") {
      this.buses.setRealisticMode(realistic);
    }
  }

  // Ultra-fast 10Hz position packet handler — ZERO DOM rebuilds, ZERO map lag!
  _onFastPos(msg) {
    if (!this.state || this.state.phase !== "playing") return;
    this.localElapsed = msg.elapsed_sec || this.localElapsed;
    this.lastServerSyncTime = performance.now();
    this.state.elapsed_sec = msg.elapsed_sec;
    this.state.time_left_sec = msg.time_left_sec;
    this.state.headstart_left_sec = msg.headstart_left_sec;
    this.state.night_progress = msg.night_progress;
    this.state.next_ping_in_sec = msg.next_ping_in_sec;
    if (msg.next_ping_in_sec > 0.5) {
      this._zeroPingSinceTs = 0;
    }
    // Self-healing GPS check: if server fired a new ping that we missed, pull full state immediately!
    if ((msg.latest_ping_id || 0) > this.lastPingId) {
      this._requestStateSync();
    }
    this.state.bot_spot_warning = msg.bot_spot_warning;
    if (msg.my_battery_pct !== undefined) {
      this.batteryPct = msg.my_battery_pct;
      if (this.batteryPct <= 0.1) this.flashlightOn = false;
    }
    if (msg.my_bus_left_sec !== undefined) {
      this.busTimeLeft = msg.my_bus_left_sec;
    }

    const byId = new Map((msg.players || []).map((p) => [p.id, p]));
    for (const pl of this.state.players || []) {
      const upd = byId.get(pl.id);
      if (!upd) continue;
      pl.x = upd.x;
      pl.y = upd.y;
      pl.z = upd.z;
      pl.yaw = upd.yaw;
      pl.flashlight_on = upd.flashlight_on;
      pl.in_bus_id = upd.in_bus_id;
      pl.invisible = upd.invisible;
      pl.caught = upd.caught;
      pl.active_powerup = upd.active_powerup;
      pl.powerup_remaining = upd.powerup_remaining;
      if (pl.id === this.state.you_id) {
        this.activePowerup = pl.active_powerup || null;
        this.powerupRemaining = pl.powerup_remaining || 0;
        if (pl.caught && !this.isSpectator) {
          this._enterSpectatorMode();
        }
      }
      const av = this.remoteAvatars.get(pl.id);
      if (av) {
        av.data = pl;
        av.targetPos.set(pl.x, pl.y, pl.z);
        av.yaw = pl.yaw || 0;
        const opacity = (pl.invisible && !this.isSpectator) ? 0.06 : 1.0;
        for (const m of av.mats) m.opacity = opacity;
        av.group.visible = !pl.caught && (!pl.in_bus_id || this.isSpectator) && (this.isSpectator || !(pl.invisible && this.state.you_role !== pl.role));
        if (av.flashCone) av.flashCone.visible = !!(pl.flashlight_on && !pl.in_bus_id && !pl.invisible && !pl.caught);
      }
    }
  }

  _onState(st) {
    const prevPhase = this.state?.phase;
    const prevSeed = this.state?.city_seed;
    this.state = st;
    this.localElapsed = st.elapsed_sec || 0;
    this.lastServerSyncTime = performance.now();

    // Rebuild deterministic city if room seed changed
    if (!this.city || prevSeed !== st.city_seed) {
      this._buildPreviewCity(st.city_seed);
    }

    // Sync doors (respecting optimistic local door locks!) & pickups
    this.city.syncDoors(st.doors || {}, this._doorLocalLocks);
    this._syncPickups(st.pickups || []);

    // Sync my authoritative inventory/role stats
    const me = (st.players || []).find((p) => p.id === st.you_id);
    if (me) {
      if (me.battery_pct !== undefined) this.batteryPct = me.battery_pct;
      if (me.spare_batteries !== undefined) this.spareBatteries = me.spare_batteries;
      if (me.bus_time_left_sec !== undefined) this.busTimeLeft = me.bus_time_left_sec;
      this.heldPowerup = me.held_powerup || null;
      this.activePowerup = me.active_powerup || null;
      this.powerupRemaining = me.powerup_remaining || 0;
      if (this.batteryPct <= 0.1) this.flashlightOn = false;
      if ((me.caught || st.you_spectator) && st.phase === "playing" && !this.isSpectator) {
        this._enterSpectatorMode();
      }
    }

    // Transition into playing!
    if (st.phase === "playing" && prevPhase !== "playing") {
      this.isSpectator = !!(st.you_spectator || me?.caught);
      $("spectator-banner").classList.toggle("hidden", !this.isSpectator);
      this._exitCircleMode();
      if (me && me.x !== undefined) {
        this.physics.teleport(me.x, me.y, me.z, me.yaw || 0);
        this.targetYaw = me.yaw || 0;
        this.targetPitch = 0;
      }
      this.flashlightOn = false;
      this.reloadingTimer = 0;
      this.spotSent = false;
      const initPings = st.runner_pings || [];
      this.lastPingId = initPings.length ? (initPings[initPings.length - 1].id || 0) : 0;
      this._zeroPingSinceTs = 0;
      $("lobby-overlay").classList.add("hidden");
      $("gameover-overlay").classList.add("hidden");
      $("hud-root").classList.remove("hidden");
      this._showToast(
        st.you_role === "runner"
          ? "YOU ARE THE RUNNER — Hide, parkour, ride buses & survive!"
          : "YOU ARE A HUNTER — Track delayed GPS pings on your Phone [Q] & Spot the Runner!",
        "info",
        5.0
      );
      this._refreshKeybindHints();
    }

    // Transition to lobby (automatically resets everyone cleanly back into the Lobby Menu!)
    if (st.phase === "lobby") {
      this._unlockPointer();
      this._exitCircleMode();
      this.phone.setFocused(false);
      this.settingsOpen = false;
      $("settings-modal").classList.add("hidden");
      this.isSpectator = false;
      $("spectator-banner").classList.add("hidden");
      $("bus-ride-banner").classList.add("hidden");
      $("hunter-roster-bar").classList.add("hidden");
      $("lobby-overlay").classList.remove("hidden");
      $("gameover-overlay").classList.add("hidden");
      $("hud-root").classList.add("hidden");
      $("btn-topbar-leave").classList.remove("hidden");
      this._renderLobby(st);
    }

    // Transition to gameover (brief 2.5s win/loss announcement, then everyone returns to Lobby!)
    if (st.phase === "gameover" && prevPhase !== "gameover") {
      this._unlockPointer();
      this._exitCircleMode();
      this.phone.setFocused(false);
      sfx.spottedWin();
      $("gameover-overlay").classList.remove("hidden");
      const didIWin =
        (st.winner_team === "hunters" && st.you_role === "hunter") ||
        (st.winner_team === "runner" && st.you_role === "runner");
      $("go-title").textContent = didIWin ? "YOU WON!" : "YOU LOST!";
      $("go-title").className = `go-title ${didIWin ? "runner" : "hunters"}`;
      $("go-reason").textContent = `${st.win_reason || ""} Returning everyone to the lobby...`;
      $("btn-rematch").classList.remove("hidden");
      $("go-wait-host").classList.add("hidden");
    }

    // Detect brand-new GPS pings (monotonic ID — never breaks after 36 pings!) -> Smartphone chime & instant redraw!
    const pings = st.runner_pings || [];
    const latestPing = pings.length ? pings[pings.length - 1] : null;
    if (latestPing && (latestPing.id || 0) > this.lastPingId) {
      this.lastPingId = latestPing.id;
      this._zeroPingSinceTs = 0;
      sfx.phonePing();
      this._showToast(`🔔 GPS PING #${latestPing.id}: ${latestPing.street} (${latestPing.district})`, "gps", 5.0);
      if (this.phone && (this.phone.raised || this.phone.focused) && this.city && this.buses) {
        this.phone.renderMap(this.state, this.physics, this.city, this.buses);
      }
    }
    const alerts = st.alerts || [];
    const alertSig = `${alerts.length}:${alerts[alerts.length - 1]?.id || ""}`;
    if (alertSig !== this._lastRenderedAlertSig) {
      this._lastRenderedAlertSig = alertSig;
      if (alerts.length > 0) {
        const latest = alerts[alerts.length - 1];
        if (latest.id !== this.lastAlertId) {
          if (this.lastAlertId && latest.kind !== "gps") {
            sfx.phonePing();
            if (latest.kind === "transit" || latest.kind === "powerup" || latest.kind === "chat" || latest.kind === "spot") {
              this._showToast(`${latest.title}: ${latest.body}`, latest.kind === "spot" ? "gps" : "info", 4.5);
            }
          }
          this.lastAlertId = latest.id;
        }
      }
      this.phone.renderAlerts(alerts);
    }

    this._renderHunterRosterBar(st);
    this._syncRemoteAvatars(st);
  }

  _enterSpectatorMode() {
    this.isSpectator = true;
    this.flashlightOn = false;
    this.physics.inBusId = null;
    this.physics.climbingLadder = null;
    this.physics.y = Math.max(this.physics.y + 4.5, 6.0);
    this.physics.visualY = this.physics.y;
    $("spectator-banner").classList.remove("hidden");
    sfx.spottedWin();
    this._showToast("💀 YOU HAVE DIED — YOU ARE NOW A SPECTATOR! Fly freely & open [Q] to see everyone!", "gps", 6.0);
    if (this.state) {
      this.state.you_spectator = true;
      this._renderHunterRosterBar(this.state);
    }
  }

  _renderHunterRosterBar(st) {
    const bar = $("hunter-roster-bar");
    if (!bar) return;
    if (st.phase !== "playing" || (st.you_role !== "hunter" && !this.isSpectator && !st.you_spectator)) {
      bar.classList.add("hidden");
      return;
    }
    const runners = (st.players || []).filter((p) => p.role === "runner");
    const teammates = (st.players || []).filter((p) => p.role === "hunter" && p.id !== st.you_id);
    let html = "";
    for (const r of runners) {
      const sk = (SKIN_OPTIONS.find((s) => s.id === r.skin_style)?.label || "").split(" ")[0] || "";
      html += `<span class="hr-tag runner ${r.caught ? "caught" : ""}"><i class="hr-swatch" style="background:${r.coat_color || "#dc2626"}"></i>🎯 RUNNER: ${r.name} ${sk}${r.caught ? " (CAUGHT)" : ""}</span>`;
    }
    for (const h of teammates) {
      html += `<span class="hr-tag hunter"><i class="hr-swatch" style="background:${h.coat_color || "#38bdf8"}"></i>🛡️ HUNTER: ${h.name}</span>`;
    }
    bar.innerHTML = html;
    bar.classList.remove("hidden");
  }

  // ==================== 3D PICKUPS & REMOTE AVATARS ====================
  _syncPickups(list) {
    const seen = new Set();
    for (const item of list) {
      seen.add(item.id);
      let entry = this.pickupMeshes.get(item.id);
      if (entry && entry.kind !== item.kind) {
        this.pickupsGroup.remove(entry.group);
        this.pickupMeshes.delete(item.id);
        entry = null;
      }
      if (!entry) {
        const g = new THREE.Group();
        if (item.kind === "battery") {
          // Detailed glowing AA Battery Pack!
          const body = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.14, 0.42, 10),
            new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.7, roughness: 0.3 })
          );
          const cap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.07, 0.07, 0.08, 8),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.2 })
          );
          cap.position.y = 0.24;
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.32, 0.03, 6, 16),
            new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.6 })
          );
          ring.rotation.x = Math.PI / 2;
          g.add(body, cap, ring);
        } else {
          const meta = POWERUP_META[item.kind] || POWERUP_META.speed;
          const col = new THREE.Color(meta.color);
          const orb = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.28, 0),
            new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.85, roughness: 0.2 })
          );
          const halo = new THREE.Mesh(
            new THREE.TorusGeometry(0.45, 0.035, 6, 20),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75 })
          );
          halo.rotation.x = Math.PI / 2;
          g.add(orb, halo);
        }
        g.position.set(item.x, item.y, item.z);
        this.pickupsGroup.add(g);
        entry = { group: g, ...item };
        this.pickupMeshes.set(item.id, entry);
      } else {
        entry.x = item.x;
        entry.y = item.y;
        entry.z = item.z;
        entry.group.position.set(item.x, item.y, item.z);
      }
      entry.available = item.available;
      entry.group.visible = !!item.available;
    }
    for (const [id, entry] of this.pickupMeshes.entries()) {
      if (!seen.has(id)) {
        this.pickupsGroup.remove(entry.group);
        this.pickupMeshes.delete(id);
      }
    }
  }

  _buildAvatarGroup(pl, viewerRole = "runner") {
    const g = new THREE.Group();
    const coatHex = pl.coat_color || (pl.role === "runner" ? "#dc2626" : "#0ea5e9");
    const skinStyle = pl.skin_style || "trench";
    const coatMat = new THREE.MeshLambertMaterial({ color: coatHex, transparent: true, opacity: 1 });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x1b202b, transparent: true, opacity: 1 });
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9, transparent: true, opacity: 1 });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xe2c3a4, transparent: true, opacity: 1 });
    const mats = [coatMat, darkMat, trimMat, skinMat];

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.82, 0.22), darkMat);
    legL.position.set(-0.14, 0.41, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.82, 0.22), darkMat);
    legR.position.set(0.14, 0.41, 0);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.76, 0.3), coatMat);
    torso.position.set(0, 1.16, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), skinMat);
    head.position.set(0, 1.68, 0);
    g.add(legL, legR, torso, head);

    if (skinStyle === "trench") {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.32), coatMat);
      tail.position.set(0, 0.72, 0);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.05, 8), darkMat);
      brim.position.set(0, 1.86, 0);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.16, 8), coatMat);
      crown.position.set(0, 1.94, 0);
      g.add(tail, brim, crown);
    } else if (skinStyle === "hoodie") {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.32), trimMat);
      stripe.position.set(0, 1.24, 0);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.36), coatMat);
      cap.position.set(0, 1.87, -0.04);
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.18), darkMat);
      pack.position.set(0, 1.18, 0.22);
      g.add(stripe, cap, pack);
    } else if (skinStyle === "tactical") {
      const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.38), darkMat);
      helmet.position.set(0, 1.79, 0);
      const visorMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 1 });
      mats.push(visorMat);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.08), visorMat);
      visor.position.set(0, 1.73, -0.19);
      const padL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.34), darkMat);
      padL.position.set(-0.34, 1.44, 0);
      const padR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.34), darkMat);
      padR.position.set(0.34, 1.44, 0);
      g.add(helmet, visor, padL, padR);
    } else if (skinStyle === "suit") {
      const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.32), trimMat);
      shirt.position.set(0, 1.28, -0.01);
      const shades = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.08), darkMat);
      shades.position.set(0, 1.70, -0.16);
      g.add(shirt, shades);
    }

    // Zero-GPU-cost translucent 3D volumetric flashlight cone (replaces heavy per-player SpotLight!)
    const coneGeo = new THREE.ConeGeometry(2.1, 13.0, 10, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4, transparent: true, opacity: 0.11, depthWrite: false, side: THREE.DoubleSide,
    });
    const flashCone = new THREE.Mesh(coneGeo, coneMat);
    flashCone.position.set(0.24, 1.32, -6.8);
    flashCone.visible = false;
    g.add(flashCone);

    // Clear team-aware nametag: Hunters see "🛡️ HUNTER · Dad" on fellow Hunters so teammates NEVER chase each other!
    const tagText = (viewerRole === "hunter" && pl.role === "hunter")
      ? `🛡️ HUNTER · ${pl.name}`
      : (viewerRole === "hunter" && pl.role === "runner")
        ? `🎯 ${pl.name}`
        : pl.name;
    const nametag = makeNametagSprite(tagText, coatHex);
    g.add(nametag);

    return { group: g, legL, legR, mats, flashCone, nametag, coatHex, skinStyle, tagText };
  }

  _syncRemoteAvatars(st) {
    const aliveIds = new Set();
    for (const pl of st.players || []) {
      if (pl.id === st.you_id) continue;
      aliveIds.add(pl.id);
      let av = this.remoteAvatars.get(pl.id);
      const desiredColor = pl.coat_color || (pl.role === "runner" ? "#dc2626" : "#0ea5e9");
      const desiredSkin = pl.skin_style || "trench";
      const showRoles = st.you_role === "hunter" || this.isSpectator || st.you_spectator;
      const desiredTag = (showRoles && pl.role === "hunter")
        ? `🛡️ HUNTER · ${pl.name}`
        : (showRoles && pl.role === "runner")
          ? `🎯 ${pl.name}`
          : pl.name;
      if (av && (av.coatHex !== desiredColor || av.skinStyle !== desiredSkin || av.tagText !== desiredTag)) {
        this.scene.remove(av.group);
        this.remoteAvatars.delete(pl.id);
        av = null;
      }
      if (!av) {
        const built = this._buildAvatarGroup(pl, showRoles ? "hunter" : st.you_role);
        this.scene.add(built.group);
        av = {
          id: pl.id,
          name: pl.name,
          ...built,
          curPos: new THREE.Vector3(pl.x || 0, pl.y || 0.24, pl.z || 0),
          targetPos: new THREE.Vector3(pl.x || 0, pl.y || 0.24, pl.z || 0),
          yaw: pl.yaw || 0,
          role: pl.role,
          walkPhase: 0,
          data: pl,
        };
        this.remoteAvatars.set(pl.id, av);
      }

      av.role = pl.role;
      av.data = pl;
      if (pl.x !== undefined) {
        av.targetPos.set(pl.x, pl.y, pl.z);
        av.yaw = pl.yaw || 0;
      }
      const opacity = (pl.invisible && !this.isSpectator) ? 0.06 : 1.0;
      for (const m of av.mats) m.opacity = opacity;
      av.group.visible = !pl.caught && (!pl.in_bus_id || this.isSpectator) && (this.isSpectator || !(pl.invisible && st.you_role !== pl.role));
      if (av.flashCone) av.flashCone.visible = !!(pl.flashlight_on && !pl.in_bus_id && !pl.invisible && !pl.caught);
    }

    for (const [pid, av] of this.remoteAvatars.entries()) {
      if (!aliveIds.has(pid)) {
        this.scene.remove(av.group);
        this.remoteAvatars.delete(pid);
      }
    }
  }

  // ==================== SHARED ACCOUNT AUTH ====================
  async _initAuth() {
    $("btn-close-mh-auth").addEventListener("click", () => $("mh-auth-modal").classList.add("hidden"));
    $("mh-tab-login").addEventListener("click", () => this._setMhAuthMode("login"));
    $("mh-tab-register").addEventListener("click", () => this._setMhAuthMode("register"));
    $("mh-auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("mh-auth-err").classList.add("hidden");
      const username = $("mh-auth-user").value.trim();
      const password = $("mh-auth-pass").value;
      const ep = this.mhAuthMode === "login" ? "/api/auth/login" : "/api/auth/register";
      $("mh-auth-submit").disabled = true;
      try {
        const res = await fetch(ep, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password }),
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          $("mh-auth-err").textContent = data.error || "Sign in failed.";
          $("mh-auth-err").classList.remove("hidden");
        } else {
          this.authToken = data.token;
          this.authUser = data.user;
          localStorage.setItem("pk_auth_token", data.token);
          localStorage.setItem("pk_name", data.user.username);
          $("mh-auth-modal").classList.add("hidden");
          this._renderAuthUI();
        }
      } catch (_) {
        $("mh-auth-err").textContent = "Network error.";
        $("mh-auth-err").classList.remove("hidden");
      } finally {
        $("mh-auth-submit").disabled = false;
      }
    });

    if (this.authToken) {
      try {
        const res = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${this.authToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          this.authUser = data.user;
        } else {
          this.authToken = "";
          localStorage.removeItem("pk_auth_token");
        }
      } catch (_) {}
    }
    this._renderAuthUI();
  }

  _setMhAuthMode(mode) {
    this.mhAuthMode = mode;
    $("mh-tab-login").classList.toggle("active", mode === "login");
    $("mh-tab-register").classList.toggle("active", mode === "register");
    $("mh-auth-submit").textContent = mode === "login" ? "Sign In" : "Create Account";
    $("mh-auth-err").classList.add("hidden");
  }

  _renderAuthUI() {
    const bar = $("mh-auth-bar");
    const nameInp = $("input-name");
    const nameLbl = $("lbl-player-name");
    if (this.authUser) {
      bar.innerHTML = `
        <span class="mh-user-pill"><span class="mh-user-dot"></span>${this.authUser.username}</span>
        <button id="btn-mh-logout" type="button" class="pill-btn">Sign Out</button>
      `;
      $("btn-mh-logout").addEventListener("click", () => {
        this.authToken = "";
        this.authUser = null;
        localStorage.removeItem("pk_auth_token");
        this._renderAuthUI();
      });
      nameInp.value = this.authUser.username;
      nameInp.readOnly = true;
      nameLbl.textContent = "Signed In Account";
    } else {
      bar.innerHTML = `<button id="btn-mh-login" type="button" class="pill-btn lang-btn">Sign In</button>`;
      $("btn-mh-login").addEventListener("click", () => {
        this._setMhAuthMode("login");
        $("mh-auth-modal").classList.remove("hidden");
        setTimeout(() => $("mh-auth-user").focus(), 40);
      });
      nameInp.readOnly = false;
      nameLbl.textContent = "Your Name (Guest)";
    }
  }

  // ==================== LOBBY & SETTINGS UI ====================
  _renderAppearancePickers() {
    const curCol = this.settings.data.coatColor || "#dc2626";
    const curSkin = this.settings.data.skinStyle || "trench";
    const setAppearance = (col, skin) => {
      if (col) this.settings.data.coatColor = col;
      if (skin) this.settings.data.skinStyle = skin;
      this.settings.save();
      this._renderAppearancePickers();
      if (this.state && this.state.phase === "lobby") {
        this._send({ action: "set_appearance", coat_color: this.settings.data.coatColor, skin_style: this.settings.data.skinStyle });
      }
    };

    for (const id of ["color-swatches", "room-color-swatches"]) {
      const el = $(id);
      if (!el) continue;
      el.innerHTML = "";
      for (const c of COAT_COLORS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `swatch-btn ${curCol === c.hex ? "active" : ""}`;
        b.style.background = c.hex;
        b.title = c.name;
        b.addEventListener("click", () => setAppearance(c.hex, null));
        el.appendChild(b);
      }
    }

    for (const id of ["skin-picker", "room-skin-picker"]) {
      const el = $(id);
      if (!el) continue;
      el.innerHTML = "";
      for (const sk of SKIN_OPTIONS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `skin-btn ${curSkin === sk.id ? "active" : ""}`;
        b.textContent = sk.label;
        b.addEventListener("click", () => setAppearance(null, sk.id));
        el.appendChild(b);
      }
    }
  }

  _wireUI() {
    this._renderAppearancePickers();
    const appearancePayload = () => ({
      coat_color: this.settings.data.coatColor || "#dc2626",
      skin_style: this.settings.data.skinStyle || "trench",
      auth_token: this.authToken || null,
    });
    $("btn-create-room").addEventListener("click", () => {
      const name = $("input-name").value.trim() || "Wreavo";
      this._connect(() => this._send({ action: "create_room", name, ...appearancePayload() }));
    });
    $("btn-join-room").addEventListener("click", () => {
      const name = $("input-name").value.trim() || "Player";
      const code = $("input-room-code").value.trim().toUpperCase();
      if (!code) return this._showToast("Enter a 4-letter room code!", "warn");
      this._connect(() => this._send({ action: "join_room", name, code, ...appearancePayload() }));
    });
    $("btn-solo-runner").addEventListener("click", () => {
      const name = $("input-name").value.trim() || "Wreavo";
      this._connect(() => {
        this._send({ action: "create_room", name, ...appearancePayload() });
        setTimeout(() => this._send({ action: "start_match", solo_role: "runner" }), 180);
      });
    });
    $("btn-solo-hunter").addEventListener("click", () => {
      const name = $("input-name").value.trim() || "Wreavo";
      this._connect(() => {
        this._send({ action: "create_room", name, ...appearancePayload() });
        setTimeout(() => this._send({ action: "start_match", solo_role: "hunter" }), 180);
      });
    });

    // Lobby Host Settings + Fair AI Bots + 1 or 2 Runners
    const pushConfig = () => {
      this._send({
        action: "configure",
        match_duration_sec: Number($("cfg-duration").value),
        ping_interval_sec: Number($("cfg-ping-interval").value),
        ping_delay_sec: Number($("cfg-ping-delay").value),
        headstart_sec: Number($("cfg-headstart").value),
        bot_difficulty: $("cfg-bot-diff").value,
        runner_count: Number($("cfg-runner-count").value),
        preferred_runner_id: $("cfg-runner-pick").value || null,
        preferred_runner_id_2: $("cfg-runner-pick-2").value || null,
      });
    };
    ["cfg-duration", "cfg-ping-interval", "cfg-ping-delay", "cfg-headstart", "cfg-bot-diff", "cfg-runner-count", "cfg-runner-pick", "cfg-runner-pick-2"].forEach((id) => {
      $(id).addEventListener("change", pushConfig);
    });
    $("btn-add-bot").addEventListener("click", () => this._send({ action: "add_bot" }));
    $("btn-remove-bot").addEventListener("click", () => this._send({ action: "remove_bot" }));
    $("btn-start-match").addEventListener("click", () => this._send({ action: "start_match" }));
    $("btn-copy-invite").addEventListener("click", async () => {
      if (!this.state) return;
      const url = `${location.origin}/manhunt?room=${this.state.code}`;
      try {
        await navigator.clipboard.writeText(url);
        this._showToast("Invite link copied!", "info");
      } catch (_) {}
    });
    $("btn-rematch").addEventListener("click", () => this._send({ action: "rematch" }));
    $("btn-topbar-leave").addEventListener("click", () => this._leaveRoom());
    $("btn-hud-leave").addEventListener("click", () => this._leaveRoom());
    $("btn-settings-leave").addEventListener("click", () => this._leaveRoom());

    // Settings Modal & 1-Click Realistic Graphics Toggle (Lobby + In-Game HUD + Settings!)
    $("btn-open-settings").addEventListener("click", () => this._openSettings(true));
    $("btn-lobby-settings").addEventListener("click", () => this._openSettings(true));
    $("btn-close-settings").addEventListener("click", () => this._openSettings(false));
    $("btn-lobby-gfx-toggle").addEventListener("click", () => this._toggleRealisticGraphics());
    $("btn-hud-gfx-toggle").addEventListener("click", (e) => {
      e.stopPropagation();
      this._toggleRealisticGraphics();
    });
    $("btn-reset-settings").addEventListener("click", () => {
      this.settings.reset();
      sfx.muted = false;
      this.camera.fov = this.settings.data.fov;
      this.camera.updateProjectionMatrix();
      this._applyGraphicsQuality();
      this._populateSettingsUI();
      this._refreshKeybindHints();
    });

    $("set-sens").addEventListener("input", (e) => {
      this.settings.data.sensitivity = Number(e.target.value);
      $("set-sens-val").textContent = `${this.settings.data.sensitivity.toFixed(2)}x`;
      this.settings.save();
    });
    $("set-smooth").addEventListener("input", (e) => {
      this.settings.data.cameraSmooth = Number(e.target.value);
      $("set-smooth-val").textContent = `${Math.round(this.settings.data.cameraSmooth * 100)}%`;
      this.settings.save();
    });
    $("set-kb-turn").addEventListener("input", (e) => {
      this.settings.data.kbTurnSpeed = Number(e.target.value);
      $("set-kb-turn-val").textContent = `${this.settings.data.kbTurnSpeed.toFixed(2)}x`;
      this.settings.save();
    });
    $("set-fov").addEventListener("input", (e) => {
      this.settings.data.fov = Number(e.target.value);
      $("set-fov-val").textContent = `${this.settings.data.fov}°`;
      this.camera.fov = this.settings.data.fov;
      this.camera.updateProjectionMatrix();
      this.settings.save();
    });
    $("set-bob").addEventListener("input", (e) => {
      this.settings.data.headBob = Number(e.target.value);
      $("set-bob-val").textContent = `${Math.round(this.settings.data.headBob * 100)}%`;
      this.settings.save();
    });
    $("set-graphics").addEventListener("change", (e) => {
      this.settings.data.graphicsQuality = e.target.value;
      $("set-graphics-val").textContent = e.target.value.toUpperCase();
      this.settings.save();
      this._applyGraphicsQuality();
    });
    $("set-realistic-gfx").addEventListener("change", (e) => {
      this.settings.data.realisticGraphics = e.target.checked;
      this.settings.save();
      this._applyGraphicsQuality();
      this._refreshRealisticGfxButtons();
    });
    $("set-aim-assist").addEventListener("change", (e) => {
      this.settings.data.aimAssist = e.target.checked;
      this.settings.save();
    });
    $("set-invert-y").addEventListener("change", (e) => {
      this.settings.data.invertY = e.target.checked;
      this.settings.save();
    });
    $("set-muted").addEventListener("change", (e) => {
      this.settings.data.muted = e.target.checked;
      sfx.muted = e.target.checked;
      this.settings.save();
    });
    this._populateSettingsUI();
  }

  _populateSettingsUI() {
    const d = this.settings.data;
    $("set-sens").value = d.sensitivity;
    $("set-sens-val").textContent = `${d.sensitivity.toFixed(2)}x`;
    $("set-smooth").value = d.cameraSmooth;
    $("set-smooth-val").textContent = `${Math.round(d.cameraSmooth * 100)}%`;
    $("set-kb-turn").value = d.kbTurnSpeed;
    $("set-kb-turn-val").textContent = `${d.kbTurnSpeed.toFixed(2)}x`;
    $("set-fov").value = d.fov;
    $("set-fov-val").textContent = `${d.fov}°`;
    $("set-bob").value = d.headBob;
    $("set-bob-val").textContent = `${Math.round(d.headBob * 100)}%`;
    $("set-graphics").value = d.graphicsQuality || "balanced";
    $("set-graphics-val").textContent = (d.graphicsQuality || "balanced").toUpperCase();
    this._refreshRealisticGfxButtons();
    $("set-aim-assist").checked = this.settings.data.aimAssist !== false;
    $("set-invert-y").checked = !!d.invertY;
    $("set-muted").checked = !!d.muted;

    const list = $("keybinds-list");
    list.innerHTML = "";
    for (const [action, label] of Object.entries(KEYBIND_LABELS)) {
      const row = document.createElement("div");
      row.className = "kb-row";
      const code = this.settings.getKey(action);
      row.innerHTML = `
        <span class="kb-label">${label}</span>
        <button type="button" class="kb-btn" data-action="${action}">${prettyKeyCode(code)}</button>
      `;
      row.querySelector("button").addEventListener("click", (e) => {
        this.rebindingAction = action;
        e.target.textContent = "Press any key...";
        e.target.classList.add("listening");
      });
      list.appendChild(row);
    }
  }

  _refreshKeybindHints() {
    const k = (a) => prettyKeyCode(this.settings.getKey(a));
    $("hint-phone").textContent = `[${k("phoneHold")}] Phone`;
    $("hint-focus").textContent = `[${k("phoneFocus")}] Zoom Map`;
    $("hint-flash").textContent = `[${k("flashlight")}] Light`;
    $("hint-reload").textContent = `[${k("reloadBattery")}] Reload Bat`;
    $("hint-powerup").textContent = `[${k("usePowerup")}] Powerup`;
    $("hint-spot").textContent = `[${k("spot")}/Click] Spot`;
  }

  _leaveRoom() {
    this._manualLeave = true;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this._keepaliveTimer) {
      clearInterval(this._keepaliveTimer);
      this._keepaliveTimer = null;
    }
    this._send({ action: "leave_room" });
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
      this.ws = null;
    }
    this.state = null;
    this.isSpectator = false;
    this.settingsOpen = false;
    this._unlockPointer();
    this._exitCircleMode();
    this.phone.setFocused(false);
    $("settings-modal").classList.add("hidden");
    $("gameover-overlay").classList.add("hidden");
    $("hud-root").classList.add("hidden");
    $("spectator-banner").classList.add("hidden");
    $("bus-ride-banner").classList.add("hidden");
    $("hunter-roster-bar").classList.add("hidden");
    $("lobby-overlay").classList.remove("hidden");
    $("lobby-room-pane").classList.add("hidden");
    $("lobby-join-pane").classList.remove("hidden");
    $("btn-topbar-leave").classList.add("hidden");
    $("btn-settings-leave").classList.add("hidden");
  }

  _openSettings(open) {
    this.settingsOpen = open;
    this.rebindingAction = null;
    $("settings-modal").classList.toggle("hidden", !open);
    $("btn-settings-leave").classList.toggle("hidden", !this.state);
    if (open) {
      this._unlockPointer();
      this._populateSettingsUI();
    }
  }

  _renderLobby(st) {
    $("lobby-join-pane").classList.add("hidden");
    $("lobby-room-pane").classList.remove("hidden");
    $("room-code-display").textContent = st.code;

    const lastResEl = $("lobby-last-result");
    if (lastResEl) {
      if (st.last_match_summary) {
        lastResEl.textContent = `🏆 Last Match: ${st.last_match_summary}`;
        lastResEl.classList.remove("hidden");
      } else {
        lastResEl.classList.add("hidden");
      }
    }

    const isHost = st.host_id === st.you_id;
    $("cfg-duration").value = st.config.match_duration_sec;
    $("cfg-ping-interval").value = st.config.ping_interval_sec;
    $("cfg-ping-delay").value = st.config.ping_delay_sec;
    $("cfg-headstart").value = st.config.headstart_sec;
    $("cfg-bot-diff").value = st.config.bot_difficulty || "balanced";
    const rCount = st.config.runner_count || 1;
    $("cfg-runner-count").value = String(rCount);
    $("cfg-runner2-wrap").classList.toggle("hidden", rCount < 2);
    ["cfg-duration", "cfg-ping-interval", "cfg-ping-delay", "cfg-headstart", "cfg-bot-diff", "cfg-runner-count", "cfg-runner-pick", "cfg-runner-pick-2"].forEach((id) => {
      $(id).disabled = !isHost;
    });
    $("btn-add-bot").classList.toggle("hidden", !isHost);
    $("btn-remove-bot").classList.toggle("hidden", !isHost);

    const pList = $("lobby-players-list");
    pList.innerHTML = "";
    const runnerSel = $("cfg-runner-pick");
    const runnerSel2 = $("cfg-runner-pick-2");
    const curSel = st.config.preferred_runner_id || "";
    const curSel2 = st.config.preferred_runner_id_2 || "";
    runnerSel.innerHTML = `<option value="">Random Runner #1</option>`;
    runnerSel2.innerHTML = `<option value="">Random Runner #2</option>`;
    for (const pl of st.players) {
      const li = document.createElement("div");
      li.className = `lobby-player-chip ${pl.is_bot ? "bot" : ""}`;
      const skinLbl = (SKIN_OPTIONS.find((s) => s.id === pl.skin_style)?.label || "").split(" ")[0] || "";
      li.innerHTML = `<span><i class="chip-color-dot" style="background:${pl.coat_color || "#dc2626"}"></i>${pl.is_bot ? "🤖 " : ""}${pl.name}${pl.id === st.host_id ? " ★" : ""}${pl.id === st.you_id ? " (You)" : ""} ${skinLbl}</span>`;
      pList.appendChild(li);
      const opt = document.createElement("option");
      opt.value = pl.id;
      opt.textContent = `${pl.name} as Runner #1`;
      if (pl.id === curSel) opt.selected = true;
      runnerSel.appendChild(opt);
      const opt2 = document.createElement("option");
      opt2.value = pl.id;
      opt2.textContent = `${pl.name} as Runner #2`;
      if (pl.id === curSel2) opt2.selected = true;
      runnerSel2.appendChild(opt2);
    }

    $("btn-start-match").classList.toggle("hidden", !isHost);
    $("lobby-wait-host").classList.toggle("hidden", isHost);
  }

  // ==================== INPUT & TRACKPAD CONTROLS ====================
  _unlockPointer() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  _wireInput() {
    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this._applyGraphicsQuality();
    });

    // Click canvas during match -> lock pointer (with safe promise catch) OR click-drag look fallback!
    this._mouseDragLooking = false;
    this._dragPrevX = 0;
    this._dragPrevY = 0;

    $("game-canvas").addEventListener("mousedown", (e) => {
      if (this.state?.phase !== "playing" || this.settingsOpen || this.phone.focused || this.circleMode) return;
      if (e.button === 0) {
        // When a Runner is in your FOV (<=50m, unobstructed), clicking enters Freeze-Frame Circle Mode!
        if (this.state.you_role === "hunter" && this.spotTargetVisible && this.spotCandidates.length > 0) {
          this._enterCircleMode();
          return;
        }
        if (!this.pointerLocked) {
          this._mouseDragLooking = true;
          this._dragPrevX = e.clientX;
          this._dragPrevY = e.clientY;
          try {
            const p = $("game-canvas").requestPointerLock?.();
            if (p && typeof p.catch === "function") p.catch(() => {});
          } catch (_) {}
        }
      }
    });

    window.addEventListener("mouseup", () => {
      this._mouseDragLooking = false;
    });

    document.addEventListener("pointerlockchange", () => {
      this.pointerLocked = document.pointerLockElement === $("game-canvas");
      $("pointer-hint").classList.toggle("hidden", this.pointerLocked || this.state?.phase !== "playing");
    });

    // Smooth spike-clamped mouse / trackpad look with Adjustable Sensitivity & Smoothing!
    document.addEventListener("mousemove", (e) => {
      if (this.state?.phase !== "playing" || this.settingsOpen || this.phone.focused) return;
      const sens = 0.0018 * this.settings.data.sensitivity;
      const inv = this.settings.data.invertY ? -1 : 1;
      if (this.pointerLocked) {
        // Clamp Chromium Windows/Mac trackpad phantom pointer-lock spikes!
        const mx = Math.max(-68, Math.min(68, e.movementX || 0));
        const my = Math.max(-68, Math.min(68, e.movementY || 0));
        this.targetYaw -= mx * sens;
        this.targetPitch = Math.max(-1.42, Math.min(1.42, this.targetPitch - my * sens * inv));
      } else if (this._mouseDragLooking) {
        const dx = Math.max(-75, Math.min(75, e.clientX - this._dragPrevX));
        const dy = Math.max(-75, Math.min(75, e.clientY - this._dragPrevY));
        this._dragPrevX = e.clientX;
        this._dragPrevY = e.clientY;
        this.targetYaw -= dx * sens * 1.45;
        this.targetPitch = Math.max(-1.42, Math.min(1.42, this.targetPitch - dy * sens * 1.45 * inv));
      }
    });

    window.addEventListener("keydown", (e) => {
      // Handle live Keybind Remapping!
      if (this.rebindingAction) {
        e.preventDefault();
        if (e.code !== "Escape") {
          this.settings.setKey(this.rebindingAction, e.code);
        }
        this.rebindingAction = null;
        this._populateSettingsUI();
        this._refreshKeybindHints();
        return;
      }

      // Typing in phone chat or lobby input
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA")) {
        return;
      }

      if (e.code === "Escape") {
        if (this.circleMode) {
          this._exitCircleMode();
          return;
        }
        if (this.phone.focused) {
          this.phone.setFocused(false);
          return;
        }
        if (this.state?.phase === "playing") {
          this._openSettings(!this.settingsOpen);
        }
        return;
      }

      if (this.state?.phase !== "playing" || this.settingsOpen || this.circleMode) return;

      const kb = (action) => this.settings.getKey(action) === e.code;

      if (kb("phoneFocus")) {
        e.preventDefault();
        const next = !this.phone.focused;
        this.phone.setFocused(next);
        if (next) this._unlockPointer();
        sfx.phoneToggle(next);
        return;
      }

      if (this.phone.focused) return;

      if (e.code === "ArrowLeft" || e.code === "ArrowRight" || e.code === "ArrowUp" || e.code === "ArrowDown") {
        e.preventDefault();
      }

      if (!e.repeat) {
        if (kb("jump")) {
          e.preventDefault();
          this.jumpQueued = true;
        } else if (kb("phoneHold")) {
          e.preventDefault();
          const up = this.phone.toggleRaised();
          sfx.phoneToggle(up);
        } else if (kb("flashlight")) {
          e.preventDefault();
          this._toggleFlashlight();
        } else if (kb("reloadBattery")) {
          e.preventDefault();
          this._startBatteryReload();
        } else if (kb("interact")) {
          e.preventDefault();
          this._handleInteract();
        } else if (kb("usePowerup")) {
          e.preventDefault();
          if (this.heldPowerup) {
            this._send({ action: "use_powerup" });
            sfx.pickup(true);
          }
        } else if (kb("spot")) {
          e.preventDefault();
          if (this.state.you_role === "hunter" && this.spotTargetVisible && this.spotCandidates.length > 0) {
            this._enterCircleMode();
          } else if (this.state.you_role === "hunter") {
            this._showToast("No Runner clearly in view within 50m!", "warn", 1.8);
          }
        }
      }

      this.keysDown.add(e.code);
    });

    window.addEventListener("keyup", (e) => {
      this.keysDown.delete(e.code);
    });
  }

  // ==================== ACTIONS ====================
  _toggleFlashlight() {
    if (this.reloadingTimer > 0) return;
    if (!this.flashlightOn && this.batteryPct <= 0.5) {
      this._showToast(`Flashlight battery dead! Press [${prettyKeyCode(this.settings.getKey("reloadBattery"))}] to insert a battery.`, "warn");
      sfx.flashlight(false);
      return;
    }
    this.flashlightOn = !this.flashlightOn;
    sfx.flashlight(this.flashlightOn);
    // Immediately tell server so battery drain & remote flashlight cone start with 0ms delay!
    this._send({
      action: "move",
      x: this.physics.x,
      y: this.physics.y,
      z: this.physics.z,
      yaw: this.physics.yaw,
      pitch: this.physics.pitch,
      flashlight_on: this.flashlightOn,
      in_bus_id: this.physics.inBusId,
    });
  }

  _startBatteryReload() {
    if (this.reloadingTimer > 0) return;
    if (this.spareBatteries <= 0) {
      this._showToast("No spare batteries! Search inside buildings for yellow battery packs.", "warn");
      return;
    }
    if (this.batteryPct >= 96) {
      this._showToast("Flashlight battery is already full!", "info");
      return;
    }
    this.reloadingTimer = this.reloadDuration;
    sfx.batteryReloadStart();
  }

  _findBestInteractable() {
    if (this.isSpectator) return null;
    // Priority: Exit Bus -> Climb/Dismount Ladder -> Closed Door -> Pickup -> Board Bus -> Open Door
    if (this.physics.inBusId) {
      const bus = this.buses.getBusById(this.physics.inBusId);
      return { kind: "exit_bus", id: this.physics.inBusId, text: `Exit ${bus?.route.name || "Bus"}` };
    }
    if (this.physics.climbingLadder) {
      return { kind: "ladder", id: this.physics.climbingLadder.id, text: "Let Go of Ladder" };
    }

    const px = this.physics.x;
    const py = this.physics.y;
    const pz = this.physics.z;

    // Scan BOTH nearby Doors (4.35m) and Pickups (4.2m) so whichever is actually closer wins!
    let bestDoor = null;
    let bestDD = 4.35;
    for (const dObj of this.city.doors.values()) {
      if (Math.abs(py - dObj.y) > 2.4) continue;
      const d = Math.hypot(dObj.x - px, dObj.z - pz);
      if (d < bestDD) {
        bestDD = d;
        bestDoor = dObj;
      }
    }

    let bestPickup = null;
    let bestPD = 4.2;
    for (const p of this.pickupMeshes.values()) {
      if (!p.available) continue;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < bestPD && Math.abs(p.y - (py + 1.0)) < 2.6) {
        bestPD = d;
        bestPickup = p;
      }
    }

    // 1. If a closed door is strictly closer than the pickup (outside door blocking entry), open door first!
    if (bestDoor && !bestDoor.open && bestDD < 3.4 && (!bestPickup || bestDD + 0.35 < bestPD)) {
      return { kind: "door", id: bestDoor.id, text: "Open Building Door", open: false };
    }

    // 2. Nearby Pickup (Battery or Powerup)
    if (bestPickup) {
      const label = bestPickup.kind === "battery"
        ? "Pick Up AA Battery Pack"
        : `Pick Up ${POWERUP_META[bestPickup.kind]?.label || bestPickup.kind}`;
      return {
        kind: "pickup",
        id: bestPickup.id,
        pickupKind: bestPickup.kind,
        text: label,
        isPowerup: bestPickup.kind !== "battery",
      };
    }

    // 3. Nearby Fire-Escape Ladder
    const lad = this.physics.findNearbyLadder(this.city);
    if (lad) {
      return { kind: "ladder", id: lad.id, text: "Climb Fire-Escape Ladder" };
    }

    // 4. Nearby City Bus (respects 3-minute Bus Pass!)
    const bus = this.buses.findBoardableBus(px, py, pz);
    if (bus) {
      if (this.busTimeLeft <= 0.5) {
        return { kind: "bus_expired", id: bus.id, text: "Bus Pass Expired (3:00 limit reached)" };
      }
      return { kind: "board_bus", id: bus.id, text: `Board ${bus.route.name}` };
    }

    // 5. Open/Close Building Door (wider 4.35m reach!)
    if (bestDoor) {
      return { kind: "door", id: bestDoor.id, text: bestDoor.open ? "Close Door" : "Open Building Door", open: bestDoor.open };
    }

    return null;
  }

  _handleInteract() {
    const target = this._findBestInteractable();
    if (!target) return;
    if (target.kind === "exit_bus") {
      const bus = this.buses.getBusById(this.physics.inBusId);
      if (bus) {
        this.physics.exitBusSafely(bus, this.city);
      } else {
        this.physics.inBusId = null;
      }
      sfx.busBoard();
    } else if (target.kind === "bus_expired") {
      this._showToast("🚌 Your 3-minute Bus Pass has expired! Travel on foot.", "warn");
    } else if (target.kind === "board_bus") {
      if (this.busTimeLeft <= 0.5) {
        this._showToast("🚌 Your 3-minute Bus Pass has expired!", "warn");
        return;
      }
      this.physics.inBusId = target.id;
      this.physics.climbingLadder = null;
      sfx.busBoard();
    } else if (target.kind === "ladder") {
      const res = this.physics.toggleLadder(this.city);
      if (res) sfx.step("ladder");
    } else if (target.kind === "pickup") {
      this._attemptPickup(target.id, target.pickupKind);
    } else if (target.kind === "door") {
      // INSTANT optimistic open/close so doors NEVER feel stuck or delayed!
      const nextOpen = !target.open;
      this.city.setDoorOpenLocal(target.id, nextOpen);
      this._doorLocalLocks.set(target.id, performance.now() + 900);
      this._send({ action: "toggle_door", door_id: target.id });
      sfx.door(nextOpen);
    }
  }

  _attemptPickup(pickupId, pickupKind, silentIfFull = false) {
    const entry = this.pickupMeshes.get(pickupId);
    if (!entry || !entry.available) return;
    const now = performance.now();
    if ((this._pickupCooldowns.get(pickupId) || 0) > now) return;
    if (pickupKind === "battery" && this.spareBatteries >= 4) {
      if (!silentIfFull) this._showToast("🔋 Battery pouch full (max 4 spares)!", "warn", 1.8);
      this._pickupCooldowns.set(pickupId, now + 1500);
      return;
    }
    this._pickupCooldowns.set(pickupId, now + 1500);
    // Optimistically hide & send freshest (x, z) so pickups feel 0ms instant!
    entry.available = false;
    entry.group.visible = false;
    this._send({
      action: "pickup",
      pickup_id: pickupId,
      x: this.physics.x,
      z: this.physics.z,
    });
    const isPow = pickupKind !== "battery";
    sfx.pickup(isPow);
    if (!isPow) {
      this.spareBatteries = Math.min(4, this.spareBatteries + 1);
      this._showToast("🔋 Picked up AA Battery Pack!", "info", 1.8);
    } else {
      this.heldPowerup = pickupKind;
      const meta = POWERUP_META[pickupKind];
      this._showToast(`${meta?.icon || "✦"} Picked up ${meta?.label || pickupKind}! Press [${prettyKeyCode(this.settings.getKey("usePowerup"))}]`, "info", 2.4);
    }
  }

  // ==================== CLOSE-RANGE NON-WALLHACK NAMETAGS & AIM-ASSIST SPOTTING ====================
  _updateNametags() {
    const camPos = this.camera.position;
    for (const av of this.remoteAvatars.values()) {
      if (!av.nametag) continue;
      if (av.data?.caught) {
        av.nametag.visible = false;
        continue;
      }
      if (this.isSpectator) {
        // Spectators can see EVERYONE's nametag from the sky (up to 150m)!
        const headPos = new THREE.Vector3(av.curPos.x, av.curPos.y + 1.68, av.curPos.z);
        const dist = camPos.distanceTo(headPos);
        av.nametag.visible = dist <= 150.0;
        av.nametag.material.depthTest = false;
        av.nametag.material.opacity = 1.0;
        continue;
      }
      if (!av.group.visible || av.data?.invisible || av.data?.in_bus_id) {
        av.nametag.visible = false;
        continue;
      }
      const headPos = new THREE.Vector3(av.curPos.x, av.curPos.y + 1.68, av.curPos.z);
      const dist = camPos.distanceTo(headPos);
      // Living players ONLY see nametags when CLOSE (<= 22m) AND unobstructed (NEVER through walls!)
      if (dist > 22.0 || this._isLineBlocked(camPos, headPos)) {
        av.nametag.visible = false;
        continue;
      }
      av.nametag.material.depthTest = true;
      av.nametag.visible = true;
      const alpha = dist <= 16.0 ? 1.0 : Math.max(0.0, 1.0 - (dist - 16.0) / 6.0);
      av.nametag.material.opacity = alpha;
    }
  }

  _hasClearSightToAvatar(camPos, av) {
    // Multi-point visibility check (head, chest, shoulders) so bollards/curbs never block a fair spot!
    const p = av.curPos;
    const points = [
      new THREE.Vector3(p.x, p.y + 1.62, p.z),
      new THREE.Vector3(p.x, p.y + 1.15, p.z),
      new THREE.Vector3(p.x + 0.25, p.y + 1.25, p.z),
      new THREE.Vector3(p.x - 0.25, p.y + 1.25, p.z),
    ];
    for (let i = 0; i < points.length; i++) {
      if (!this._isLineBlocked(camPos, points[i])) return points[i];
    }
    return null;
  }

  // ==================== FREEZE-FRAME "SPOT & CIRCLE" OVERLAY ====================
  _initCircleOverlay() {
    const canvas = $("circle-canvas");
    const ctx = canvas.getContext("2d");
    this._circleCtx = ctx;

    const getPt = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const startDraw = (pt) => {
      if (!this.circleMode || this.circleResolved) return;
      this.circleDrawing = true;
      this.circlePoints = [pt];
      this._redrawCircleStroke();
    };
    const moveDraw = (pt) => {
      if (!this.circleDrawing || !this.circleMode || this.circleResolved) return;
      const last = this.circlePoints[this.circlePoints.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 3) {
        this.circlePoints.push(pt);
        this._redrawCircleStroke();
      }
    };
    const endDraw = () => {
      if (!this.circleDrawing || !this.circleMode || this.circleResolved) return;
      this.circleDrawing = false;
      this._evaluateDrawnCircle();
    };

    canvas.addEventListener("mousedown", (e) => { if (e.button === 0) startDraw(getPt(e)); });
    window.addEventListener("mousemove", (e) => { if (this.circleDrawing) moveDraw(getPt(e)); });
    window.addEventListener("mouseup", endDraw);
    canvas.addEventListener("touchstart", (e) => { if (e.touches[0]) { e.preventDefault(); startDraw(getPt(e.touches[0])); } }, { passive: false });
    canvas.addEventListener("touchmove", (e) => { if (e.touches[0]) { e.preventDefault(); moveDraw(getPt(e.touches[0])); } }, { passive: false });
    canvas.addEventListener("touchend", endDraw);
    $("btn-cancel-circle").addEventListener("click", () => this._exitCircleMode());
  }

  _enterCircleMode() {
    if (this.circleMode || this.spotCandidates.length === 0) return;
    this.circleMode = true;
    this.circleResolved = false;
    this.circleDrawing = false;
    this.circlePoints = [];
    this.circleTimer = this.circleDuration;
    this.circleSnapshotTargets = this.spotCandidates.map((c) => ({ ...c }));
    this.keysDown.clear();
    this._unlockPointer();
    this.phone.setFocused(false);

    const canvas = $("circle-canvas");
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    this._circleCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._circleCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    $("circle-status").textContent = "Click & drag a red circle around where they are · Esc to cancel";
    $("circle-overlay").classList.remove("hidden");
    $("spot-reticle").classList.add("hidden");
    sfx.flashlight(true); // crisp camera shutter click!
  }

  _exitCircleMode() {
    this.circleMode = false;
    this.circleDrawing = false;
    this.circleResolved = false;
    this.circlePoints = [];
    $("circle-overlay").classList.add("hidden");
  }

  _redrawCircleStroke(confirmTarget = null) {
    const ctx = this._circleCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (this.circlePoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = confirmTarget ? "#22c55e" : "#ef4444";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = confirmTarget ? "rgba(34,197,94,0.85)" : "rgba(239,68,68,0.85)";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(this.circlePoints[0].x, this.circlePoints[0].y);
      for (let i = 1; i < this.circlePoints.length; i++) {
        ctx.lineTo(this.circlePoints[i].x, this.circlePoints[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }
    if (confirmTarget) {
      ctx.save();
      ctx.strokeStyle = "#4ade80";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(confirmTarget.sx, confirmTarget.sy, 38, 0, Math.PI * 2);
      ctx.stroke();
      const label = `✅ CONFIRMED · ${confirmTarget.name}`;
      ctx.font = "800 14px Plus Jakarta Sans, sans-serif";
      const tw = ctx.measureText(label).width + 20;
      ctx.fillStyle = "rgba(6, 78, 59, 0.94)";
      ctx.beginPath();
      ctx.roundRect(confirmTarget.sx - tw / 2, confirmTarget.sy - 68, tw, 26, 4);
      ctx.fill();
      ctx.fillStyle = "#ecfdf5";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, confirmTarget.sx, confirmTarget.sy - 55);
      ctx.restore();
    }
  }

  _evaluateDrawnCircle() {
    if (this.circlePoints.length < 4) {
      $("circle-status").textContent = "Draw a bigger circle around the Runner!";
      this.circlePoints = [];
      this._redrawCircleStroke();
      return;
    }

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let sumX = 0, sumY = 0, totalLen = 0;
    for (let i = 0; i < this.circlePoints.length; i++) {
      const p = this.circlePoints[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      sumX += p.x;
      sumY += p.y;
      if (i > 0) totalLen += Math.hypot(p.x - this.circlePoints[i - 1].x, p.y - this.circlePoints[i - 1].y);
    }
    if (totalLen < 40) {
      $("circle-status").textContent = "Draw a full circle around the Runner!";
      this.circlePoints = [];
      this._redrawCircleStroke();
      return;
    }

    const cx = sumX / this.circlePoints.length;
    const cy = sumY / this.circlePoints.length;
    const aimPad = this.settings.data.aimAssist !== false ? 54 : 24;

    // Check if the drawn circle encloses or lands close to any visible in-FOV Runner!
    let hit = null;
    for (const t of this.circleSnapshotTargets) {
      const inBox = t.sx >= minX - aimPad && t.sx <= maxX + aimPad && t.sy >= minY - aimPad && t.sy <= maxY + aimPad;
      const nearCenter = Math.hypot(t.sx - cx, t.sy - cy) <= (aimPad + 45);
      // Prevent giant lazy full-screen scribble from cheesing (max circle box < 65% of screen)
      const notFullScreen = (maxX - minX) < window.innerWidth * 0.65 && (maxY - minY) < window.innerHeight * 0.65;
      if ((inBox || nearCenter) && notFullScreen) {
        hit = t;
        break;
      }
    }

    if (hit) {
      this.circleResolved = true;
      this._redrawCircleStroke(hit);
      $("circle-status").textContent = `✅ TARGET CONFIRMED — ${hit.name} CAUGHT!`;
      sfx.spottedWin();
      this._send({ action: "spot_runner", dist: hit.dist, runner_id: hit.id });
      setTimeout(() => this._exitCircleMode(), 950);
    } else {
      $("circle-status").textContent = "❌ Missed! Circle right around the Runner (not the whole screen)!";
      sfx.flashlight(false);
      this.circlePoints = [];
      setTimeout(() => { if (this.circleMode && !this.circleResolved) this._redrawCircleStroke(); }, 250);
    }
  }

  _updateSpotting(dt) {
    this._updateNametags();

    this.spotTargetVisible = false;
    this.spotCandidates = [];
    const reticle = $("spot-reticle");

    if (this.circleMode) {
      reticle.classList.add("hidden");
      if (!this.circleResolved) {
        this.circleTimer = Math.max(0, this.circleTimer - dt);
        $("circle-timer-fill").style.width = `${Math.round((this.circleTimer / this.circleDuration) * 100)}%`;
        if (this.circleTimer <= 0) {
          this._exitCircleMode();
          this._showToast("⏱ Circle time ran out! Keep hunting!", "warn", 2.0);
        }
      }
      return;
    }

    if (!this.state || this.state.phase !== "playing" || this.state.you_role !== "hunter" || this.state.headstart_left_sec > 0) {
      reticle.classList.add("hidden");
      return;
    }

    const camPos = this.camera.position;
    const night = this.state.night_progress || 0;
    // STRICT <= 50m spotting cap!
    const maxSight = Math.min(50.0, this.flashlightOn ? 50.0 : (50.0 - night * 14.0));

    // Check EVERY uncaught Runner currently inside the Hunter's actual Field of View (<= 50m, unobstructed!)
    for (const av of this.remoteAvatars.values()) {
      if (av.role !== "runner" || av.data?.caught || av.data?.invisible || av.data?.in_bus_id) continue;
      const chest = new THREE.Vector3(av.curPos.x, av.curPos.y + 1.25, av.curPos.z);
      const d = chest.distanceTo(camPos);
      if (d > maxSight) continue;
      const visPt = this._hasClearSightToAvatar(camPos, av);
      if (!visPt) continue;

      const proj = visPt.clone().project(this.camera);
      // Must genuinely be inside the camera's Field of View!
      if (proj.z >= 1 || proj.x < -0.95 || proj.x > 0.95 || proj.y < -0.95 || proj.y > 0.95) continue;

      const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
      this.spotCandidates.push({
        id: av.id,
        name: av.name,
        sx,
        sy,
        dist: d,
        coat_color: av.coatHex,
      });
    }

    if (this.spotCandidates.length > 0) {
      this.spotTargetVisible = true;
      reticle.classList.remove("hidden");
    } else {
      reticle.classList.add("hidden");
    }
  }

  _isLineBlocked(a, b) {
    // Zero-allocation fast ray-march against spatial block colliders!
    const dist = a.distanceTo(b);
    const steps = Math.max(4, Math.ceil(dist / 2.4));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const sx = a.x + (b.x - a.x) * t;
      const sy = a.y + (b.y - a.y) * t;
      const sz = a.z + (b.z - a.z) * t;
      if (this.city.hasBlockingColliderAt(sx, sy, sz)) return true;
    }
    return false;
  }

  // ==================== MAIN GAME LOOP ====================
  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, (now - this.prevTime) / 1000);
    this.prevTime = now;

    if (this.state?.phase === "playing") {
      // Smoothly advance local clock & enforce 3-minute Bus Pass auto-eject!
      const elapsed = this.localElapsed + (now - this.lastServerSyncTime) / 1000;
      this.buses.update(elapsed);
      if (this.physics.inBusId) {
        this.busTimeLeft = Math.max(0, this.busTimeLeft - dt);
        if (this.busTimeLeft <= 0) {
          const bus = this.buses.getBusById(this.physics.inBusId);
          if (bus) this.physics.exitBusSafely(bus, this.city);
          else this.physics.inBusId = null;
          sfx.busBoard();
          this._showToast("🚌 3-minute Bus Pass expired! You've been dropped off.", "warn", 4.5);
        }
      }

      // When in Freeze-Frame Circle Mode, freeze camera & avatars cleanly while keeping the 3D frame rendered!
      if (this.circleMode) {
        this._updateSpotting(dt);
        this._updateHUD(dt);
        this._renderFrame();
        return;
      }

      // Keyboard turning (Trackpad-free option with ArrowLeft / ArrowRight!)
      const turnL = this.keysDown.has(this.settings.getKey("turnLeft"));
      const turnR = this.keysDown.has(this.settings.getKey("turnRight"));
      if (turnL || turnR) {
        const turnSpeed = 2.05 * this.settings.data.kbTurnSpeed;
        this.targetYaw += ((turnL ? 1 : 0) - (turnR ? 1 : 0)) * turnSpeed * dt;
      }

      // Exponential camera smoothing (eliminates trackpad jitter!)
      const sm = this.settings.data.cameraSmooth ?? 0.68;
      if (sm <= 0.02) {
        this.physics.yaw = this.targetYaw;
        this.physics.pitch = this.targetPitch;
      } else {
        const rate = 58 - sm * 38; // sm=0.68 -> rate ~32 (crisp & silky!)
        const alpha = 1 - Math.exp(-rate * dt);
        this.physics.yaw += (this.targetYaw - this.physics.yaw) * alpha;
        this.physics.pitch += (this.targetPitch - this.physics.pitch) * alpha;
      }

      // Battery reload timer ([F])
      if (this.reloadingTimer > 0) {
        this.reloadingTimer = Math.max(0, this.reloadingTimer - dt);
        const pct = 1 - this.reloadingTimer / this.reloadDuration;
        $("reload-bar-wrap").classList.remove("hidden");
        $("reload-bar-fill").style.width = `${Math.round(pct * 100)}%`;
        if (this.reloadingTimer <= 0) {
          $("reload-bar-wrap").classList.add("hidden");
          this._send({ action: "reload_battery" });
          sfx.batteryReloadDone();
          this._showToast("Fresh battery inserted! (+75%)", "info", 2.0);
        }
      } else {
        $("reload-bar-wrap").classList.add("hidden");
      }

      const frozen = this.state.you_role === "hunter" && (this.state.headstart_left_sec || 0) > 0;
      const hasSpeed = this.activePowerup === "speed";
      const moveInput = {
        forward: !this.phone.focused && this.keysDown.has(this.settings.getKey("forward")),
        back:    !this.phone.focused && this.keysDown.has(this.settings.getKey("back")),
        left:    !this.phone.focused && this.keysDown.has(this.settings.getKey("left")),
        right:   !this.phone.focused && this.keysDown.has(this.settings.getKey("right")),
        sprint:  !this.phone.focused && this.keysDown.has(this.settings.getKey("sprint")),
        crouch:  !this.phone.focused && this.keysDown.has(this.settings.getKey("crouch")),
        flyUp:   !this.phone.focused && this.keysDown.has(this.settings.getKey("jump")),
        jumpPressed: this.jumpQueued,
      };
      this.jumpQueued = false;

      if (this.isSpectator) {
        this.physics.updateSpectator(dt, moveInput);
      } else {
        this.physics.update(dt, moveInput, this.city, this.buses, {
          frozen,
          speedMult: hasSpeed ? 1.55 : 1.0,
          jumpMult: hasSpeed ? 1.22 : 1.0,
          onStep: (surf) => sfx.step(surf),
          onCurbStep: () => sfx.curbStep(),
          onJump: () => sfx.jump(),
          onLand: () => sfx.land(),
        });
      }

      // Position First-Person Camera with smooth curb step-up & head-bob!
      const bobScale = this.settings.data.headBob;
      const bobX = this.physics.getCameraBobX(bobScale);
      const rightX = Math.cos(this.physics.yaw) * bobX;
      const rightZ = -Math.sin(this.physics.yaw) * bobX;
      this.camera.position.set(
        this.physics.x + rightX,
        this.physics.getCameraY(bobScale),
        this.physics.z + rightZ
      );
      this.camera.rotation.order = "YXZ";
      this.camera.rotation.y = this.physics.yaw;
      this.camera.rotation.x = this.physics.pitch;
      this.camera.rotation.z = 0;

      // Stream enterable interiors, animate doors, ripple water reflections & pool streetlamp lights around player
      this.city.updateStreaming(this.physics.x, this.physics.z);
      this.city.animateDoors(dt);
      if (typeof this.city.updatePlanarReflections === "function") {
        this.city.updatePlanarReflections(elapsed);
      }
      const nightP = this.state.night_progress || 0;
      if (now - this._lastLampUpdateTs > 150) {
        this._lastLampUpdateTs = now;
        this._playerIndoors = !!this.city.updateStreetLampLights(this.physics.x, this.physics.z, nightP, this.physics.y);
      }
      this.atmosphere.update(dt, nightP, this.flashlightOn, this.batteryPct, this.reloadingTimer > 0, this.physics.x, this.physics.z, !!this._playerIndoors);
      // Only re-rasterize directional shadow map when player moves >6m (cuts shadow rasterization spikes in half!)
      if (this.renderer.shadowMap.enabled && Math.hypot(this.physics.x - this._lastShadowX, this.physics.z - this._lastShadowZ) > 6.0) {
        this._lastShadowX = this.physics.x;
        this._lastShadowZ = this.physics.z;
        this.renderer.shadowMap.needsUpdate = true;
      }

      // Smooth local flashlight battery drain (matches server 1.25%/s so HUD bar drains smoothly in real time!)
      if (this.flashlightOn && this.reloadingTimer <= 0 && !this.isSpectator) {
        this.batteryPct = Math.max(0, this.batteryPct - dt * 1.25);
        if (this.batteryPct <= 0.1) {
          this.batteryPct = 0;
          this.flashlightOn = false;
          sfx.flashlight(false);
          this._showToast(`🔦 Flashlight battery dead! Press [${prettyKeyCode(this.settings.getKey("reloadBattery"))}] to reload.`, "warn", 3.0);
        }
      }

      // Animate glowing pickups (only nearby visible ones!) + effortless walk-over auto-pickup (< 1.45m)!
      for (const p of this.pickupMeshes.values()) {
        if (!p.available) continue;
        const dx = p.x - this.physics.x;
        const dz = p.z - this.physics.z;
        if (Math.abs(dx) > 85 || Math.abs(dz) > 85) continue;
        p.group.rotation.y += dt * 1.8;
        p.group.position.y = p.y + Math.sin(now * 0.0035 + p.x) * 0.1;
        if (!this.isSpectator && !this.physics.inBusId && (dx * dx + dz * dz) < 1.45 * 1.45 && Math.abs(p.y - (this.physics.y + 1.0)) < 2.2) {
          this._attemptPickup(p.id, p.kind, true);
        }
      }

      // Smoothly interpolate Remote Avatars
      for (const av of this.remoteAvatars.values()) {
        const moveDist = av.curPos.distanceTo(av.targetPos);
        av.curPos.lerp(av.targetPos, Math.min(1, dt * 14));
        av.group.position.copy(av.curPos);
        av.group.rotation.y = av.yaw;
        if (moveDist > 0.04) {
          av.walkPhase += dt * 11;
          av.legL.rotation.x = Math.sin(av.walkPhase) * 0.55;
          av.legR.rotation.x = -Math.sin(av.walkPhase) * 0.55;
        } else {
          av.legL.rotation.x *= 0.85;
          av.legR.rotation.x *= 0.85;
        }
      }

      // Handheld Phone sway + ZERO off-screen canvas redraws when phone is lowered!
      this.phone.updateHandSway(this.physics.bobPhase, this.physics.bobAmount, this.physics.sprinting);
      if (this.phone.raised || this.phone.focused) {
        const phoneInterval = this.phone.focused ? 33 : 66;
        if (now - this._lastPhoneRenderTs > phoneInterval) {
          this._lastPhoneRenderTs = now;
          this.phone.renderMap(this.state, this.physics, this.city, this.buses);
        }
      }

      // Throttled 12 Hz Spotting/Nametag Raycasts & 10 Hz HUD Updates (eliminates 85% of per-frame CPU/DOM overhead!)
      if (now - this._lastSpotUpdateTs > 80) {
        this._lastSpotUpdateTs = now;
        this._updateSpotting(0.08);
      }
      if (now - this._lastHudUpdateTs > 100) {
        this._lastHudUpdateTs = now;
        this._updateHUD(0.1);
      }

      // Smoothly tick local timers between server syncs + Self-Healing Watchdog (NEVER stuck at 0:00!)
      if (this.state.next_ping_in_sec > 0) {
        this.state.next_ping_in_sec = Math.max(0, this.state.next_ping_in_sec - dt);
        this._zeroPingSinceTs = 0;
      } else {
        if (!this._zeroPingSinceTs) {
          this._zeroPingSinceTs = now;
        } else if (now - this._zeroPingSinceTs > 1800) {
          // Stuck at 0:00 for >1.8s -> immediately pull authoritative state & revive server loop!
          this._requestStateSync();
        }
      }
      // Gentle Dead-Socket Watchdog: NEVER self-disconnect on short lag/Render blips!
      // Probe with a lightweight ping at 6s silence; ONLY force-reconnect after 18 full seconds of total silence!
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        const silentMs = now - this._lastServerRxTs;
        if (silentMs > 18000) {
          this._lastServerRxTs = now;
          try { this.ws.close(); } catch (_) {}
        } else if (silentMs > 6000 && (now - this._lastProbePingTs) > 3500) {
          this._lastProbePingTs = now;
          this._send({ action: "ping" });
        }
      }
      if (this.state.time_left_sec > 0) {
        this.state.time_left_sec = Math.max(0, this.state.time_left_sec - dt);
      }
      if (this.state.headstart_left_sec > 0) {
        this.state.headstart_left_sec = Math.max(0, this.state.headstart_left_sec - dt);
      }

      // Send local transform cleanly at ~6 Hz when moving, or 2 Hz when idle (zero Render/home-Wi-Fi congestion!)
      const curSig = `${this.physics.x.toFixed(1)},${this.physics.y.toFixed(1)},${this.physics.z.toFixed(1)},${this.physics.yaw.toFixed(2)},${this.flashlightOn?1:0},${this.physics.inBusId||""}`;
      const minInterval = curSig !== this._lastSentSig ? 160 : 500;
      if (now - this.lastSendTs > minInterval) {
        this.lastSendTs = now;
        this._lastSentSig = curSig;
        this._send({
          action: "move",
          x: this.physics.x,
          y: this.physics.y,
          z: this.physics.z,
          yaw: this.physics.yaw,
          pitch: this.physics.pitch,
          flashlight_on: this.flashlightOn,
          in_bus_id: this.physics.inBusId,
          climbing: !!this.physics.climbingLadder,
          sprinting: this.physics.sprinting,
          crouching: this.physics.crouching,
          phone_up: this.phone.raised,
        });
      }

      // Toast fade
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) $("hud-toast").classList.add("hidden");
      }

      this._renderFrame();
    } else {
      // Zero GPU load while in Lobby (dusk photo background renders via pure CSS!)
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) $("hud-toast").classList.add("hidden");
      }
    }
  }

  _updateHUD(dt) {
    const st = this.state;
    if (!st) return;

    // Top bar: Role badge (turns into SPECTATOR when caught!), Match timer, Dusk->Midnight phase
    const roleEl = $("hud-role-badge");
    if (this.isSpectator) {
      roleEl.textContent = "SPECTATOR";
      roleEl.className = "role-pill spectator";
    } else {
      roleEl.textContent = st.you_role === "runner" ? "RUNNER" : "HUNTER";
      roleEl.className = `role-pill ${st.you_role}`;
    }

    const left = Math.max(0, Math.ceil(st.time_left_sec || 0));
    const mm = Math.floor(left / 60);
    const ss = left % 60;
    $("hud-timer").textContent = `${mm}:${ss < 10 ? "0" : ""}${ss}`;

    const np = st.night_progress || 0;
    $("hud-time-phase").textContent = np < 0.35 ? "🌆 DUSK" : np < 0.72 ? "🌌 TWILIGHT" : "🌑 MIDNIGHT";
    $("hud-street").textContent = `${getNearestIntersection(this.physics.x, this.physics.z)} · ${getDistrictName(this.physics.x, this.physics.z)}`;

    // Headstart banner
    const hs = Math.ceil(st.headstart_left_sec || 0);
    const hsBanner = $("headstart-banner");
    if (hs > 0) {
      hsBanner.classList.remove("hidden");
      hsBanner.textContent = st.you_role === "hunter"
        ? `HEADSTART — Hunters unlock in ${hs}s (check your Phone [${prettyKeyCode(this.settings.getKey("phoneHold"))}]!)`
        : `HEADSTART — Run & hide! Hunters unlock in ${hs}s`;
    } else {
      hsBanner.classList.add("hidden");
    }

    // Bot Hunter spotting warning for Runner (gives fair time to duck behind cover/into a building!)
    const bw = st.bot_spot_warning || 0;
    const bwEl = $("bot-danger-banner");
    if (st.you_role === "runner" && bw > 0.05) {
      bwEl.classList.remove("hidden");
      $("bot-danger-fill").style.width = `${Math.round(bw * 100)}%`;
    } else {
      bwEl.classList.add("hidden");
    }

    // Interaction prompt ([E])
    const inter = this._findBestInteractable();
    const pr = $("interact-prompt");
    if (inter && !this.phone.focused) {
      pr.classList.remove("hidden");
      $("interact-key").textContent = prettyKeyCode(this.settings.getKey("interact"));
      $("interact-text").textContent = inter.text;
    } else {
      pr.classList.add("hidden");
    }

    // Flashlight Battery, Stamina, 3-Minute Bus Pass & Powerup
    $("bat-fill").style.width = `${Math.round(this.batteryPct)}%`;
    $("bat-fill").className = `bat-fill ${this.batteryPct < 20 ? "low" : this.flashlightOn ? "on" : ""}`;
    $("bat-pct").textContent = `${Math.round(this.batteryPct)}%`;
    $("bat-spares").textContent = `🔋 ×${this.spareBatteries}`;
    $("stamina-fill").style.width = `${Math.round(this.physics.stamina)}%`;

    const busSec = Math.ceil(this.busTimeLeft);
    const bm = Math.floor(busSec / 60);
    const bs = busSec % 60;
    const busFmt = `${bm}:${bs < 10 ? "0" : ""}${bs}`;
    const bpEl = $("bus-pass-val");
    if (bpEl) {
      bpEl.textContent = busSec > 0 ? `${busFmt} left` : "Expired";
      bpEl.style.color = busSec <= 30 ? "#f87171" : "#fde68a";
    }
    const brBanner = $("bus-ride-banner");
    if (brBanner) {
      if (this.physics.inBusId) {
        const bObj = this.buses.getBusById(this.physics.inBusId);
        brBanner.textContent = `🚌 ${bObj?.route.name || "Bus"} · Pass Left: ${busFmt} · [${prettyKeyCode(this.settings.getKey("interact"))}] Exit`;
        brBanner.classList.remove("hidden");
      } else {
        brBanner.classList.add("hidden");
      }
    }

    // Phone unread ping badge
    const badge = $("phone-unread-badge");
    badge.classList.toggle("hidden", this.phone.unreadPings <= 0);
    badge.textContent = String(this.phone.unreadPings);

    // Powerup display (diffed — zero innerHTML thrashing!)
    const puEl = $("hud-powerup-slot");
    const puSig = this.activePowerup
      ? `a:${this.activePowerup}:${this.powerupRemaining.toFixed(0)}`
      : this.heldPowerup
        ? `h:${this.heldPowerup}`
        : "none";
    if (puSig !== this._lastPowerupSig) {
      this._lastPowerupSig = puSig;
      if (this.activePowerup) {
        const m = POWERUP_META[this.activePowerup] || {};
        puEl.innerHTML = `<span class="pu-active">${m.icon || "✦"} ${m.label || this.activePowerup} (${this.powerupRemaining.toFixed(0)}s)</span>`;
      } else if (this.heldPowerup) {
        const m = POWERUP_META[this.heldPowerup] || {};
        puEl.innerHTML = `<span class="pu-held">${m.icon || "✦"} ${m.label || this.heldPowerup} · [${prettyKeyCode(this.settings.getKey("usePowerup"))}]</span>`;
      } else {
        puEl.innerHTML = `<span class="pu-empty">No Powerup</span>`;
      }
    }
  }

  _showToast(text, kind = "info", secs = 3.2) {
    const el = $("hud-toast");
    el.textContent = text;
    el.className = `hud-toast kind-${kind}`;
    el.classList.remove("hidden");
    this.toastTimer = secs;
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.__manhunt = new ManhuntApp();
});
