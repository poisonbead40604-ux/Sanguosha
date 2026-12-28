// Adjustable Sensitivity Slider + Full Remappable Keybinds (all defaults near WASD!)
const STORAGE_KEY = "wreavo_manhunt_settings_v1";

export const DEFAULT_KEYBINDS = {
  forward:       "KeyW",
  back:          "KeyS",
  left:          "KeyA",
  right:         "KeyD",
  jump:          "Space",
  sprint:        "ShiftLeft",
  crouch:        "KeyV",
  interact:      "KeyE",       // Doors, Ladders, Pickups, Buses
  reloadBattery: "KeyF",       // Put battery into flashlight!
  flashlight:    "KeyG",       // Toggle flashlight
  phoneHold:     "KeyQ",       // Hold phone in hand while running!
  phoneFocus:    "Tab",        // Expand/zoom Google Maps phone
  usePowerup:    "KeyR",       // Activate held powerup
  spot:          "KeyC",       // Confirm Sighting (Hunter)
  turnLeft:      "ArrowLeft",  // Trackpad-free turning!
  turnRight:     "ArrowRight",
};

export const KEYBIND_LABELS = {
  forward:       "Move Forward",
  back:          "Move Backward",
  left:          "Strafe Left",
  right:         "Strafe Right",
  jump:          "Jump / Parkour Vault",
  sprint:        "Sprint",
  crouch:        "Crouch / Sneak",
  interact:      "Interact (Doors / Ladders / Bus / Pickup)",
  reloadBattery: "Insert Battery into Flashlight",
  flashlight:    "Toggle Flashlight",
  phoneHold:     "Hold / Lower Phone (while running)",
  phoneFocus:    "Focus / Zoom Phone Map",
  usePowerup:    "Use Held Powerup",
  spot:          "Spot Runner (Hunters · also Left-Click)",
  turnLeft:      "Keyboard Turn Left (Trackpad-free)",
  turnRight:     "Keyboard Turn Right (Trackpad-free)",
};

export const DEFAULT_SETTINGS = {
  sensitivity: 0.72,   // 0.15 -> 3.0 (tuned gently for trackpads!)
  cameraSmooth: 0.68,  // 0.0 -> 1.0 (silky trackpad/mouse look filter)
  kbTurnSpeed: 1.15,   // 0.4 -> 2.5
  fov: 76,             // 60 -> 100
  headBob: 1.0,        // 0.0 -> 1.5
  graphicsQuality: "high", // "fast" | "balanced" | "high"
  realisticGraphics: true, // Toggle new HDR PBR Reflections, Wet Roads & Dusk Sky ON/OFF live!
  aimAssist: true,     // Forgiving magnetic aim-assist & instant catch!
  invertY: false,
  muted: false,
  coatColor: "#dc2626",
  skinStyle: "trench",
  keybinds: { ...DEFAULT_KEYBINDS },
};

export function prettyKeyCode(code) {
  if (!code) return "—";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  const map = {
    Space: "SPACE",
    ShiftLeft: "L-SHIFT",
    ShiftRight: "R-SHIFT",
    ControlLeft: "L-CTRL",
    Tab: "TAB",
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowUp: "↑",
    ArrowDown: "↓",
  };
  return map[code] || code;
}

export class SettingsManager {
  constructor() {
    this.data = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_SETTINGS);
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        keybinds: { ...DEFAULT_KEYBINDS, ...(parsed.keybinds || {}) },
      };
    } catch (_) {
      return structuredClone(DEFAULT_SETTINGS);
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch (_) {}
  }

  reset() {
    this.data = structuredClone(DEFAULT_SETTINGS);
    this.save();
  }

  getKey(action) {
    return this.data.keybinds[action] || DEFAULT_KEYBINDS[action];
  }

  setKey(action, code) {
    this.data.keybinds[action] = code;
    this.save();
  }
}
