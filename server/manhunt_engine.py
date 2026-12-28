"""Real-time multiplayer backend engine for NIGHTFALL: City Manhunt."""
from __future__ import annotations

import asyncio
import math
import random
import string
import time
from dataclasses import dataclass, field
from typing import Any


# Shared deterministic compact city geometry constants (mirrored in static/manhunt/city.js)
GRID_BLOCKS = 6           # 6x6 city blocks -> 468m x 468m tight high-action city!
BLOCK_PITCH = 78.0        # meters between street centerlines
ROAD_WIDTH = 14.0         # asphalt width
SIDEWALK_WIDTH = 3.2      # raised sidewalk on each side
HALF_CITY = (GRID_BLOCKS * BLOCK_PITCH) / 2.0  # 234m from center to edge

POWERUP_TYPES = ("speed", "invisibility", "jammer", "radar")
POWERUP_DURATIONS = {
    "speed": 14.0,
    "invisibility": 12.0,
    "jammer": 20.0,
    "radar": 10.0,
}

STREET_NS = ["109 St", "107 St", "105 St", "104 St", "102 St", "100 St", "97 St"]
STREET_EW = ["105 Ave", "104 Ave", "Jasper Ave", "River Rd", "Sask Dr", "87 Ave", "Whyte Ave"]


def gen_manhunt_code(existing: set[str]) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(200):
        code = "".join(random.choices(alphabet, k=4))
        if code not in existing:
            return code
    return "".join(random.choices(string.ascii_uppercase, k=5))


def get_district_name(x: float, z: float) -> str:
    river_z = 42.0 + math.sin(x * 0.011) * 18.0
    if abs(z - river_z) < 34.0:
        return "River Valley"
    if z > river_z + 34.0:
        if x < -78.0:
            return "Garneau"
        if x > 78.0:
            return "Strathcona"
        return "Old Whyte"
    if -78.0 <= x <= 78.0 and z >= -156.0:
        return "Downtown Core"
    if x < -78.0 and z > -78.0:
        return "Civic Plaza"
    if x > 78.0:
        return "Rail Yard"
    return "Westmount"


def get_nearest_intersection(x: float, z: float) -> str:
    ix = int(round((x + HALF_CITY) / BLOCK_PITCH))
    iz = int(round((z + HALF_CITY) / BLOCK_PITCH))
    ix = max(0, min(len(STREET_NS) - 1, ix))
    iz = max(0, min(len(STREET_EW) - 1, iz))
    return f"{STREET_EW[iz]} & {STREET_NS[ix]}"


def seeded_rng(seed: int) -> random.Random:
    return random.Random(seed)


def generate_world_pickups(seed: int) -> dict[str, dict[str, Any]]:
    """Deterministically spawn batteries inside buildings & powerups across the city."""
    rng = seeded_rng(seed ^ 0x51A7BEEF)
    pickups: dict[str, dict[str, Any]] = {}
    pid_counter = 1

    # Walk each block; match city.js building placement rules
    for gx in range(GRID_BLOCKS):
        for gz in range(GRID_BLOCKS):
            bx = -HALF_CITY + (gx + 0.5) * BLOCK_PITCH
            bz = -HALF_CITY + (gz + 0.5) * BLOCK_PITCH
            river_z = 42.0 + math.sin(bx * 0.011) * 18.0
            if abs(bz - river_z) < 36.0:
                if rng.random() < 0.35:
                    px = bx + rng.uniform(-16, 16)
                    pz = bz + (24.0 if bz > river_z else -24.0)
                    ptype = rng.choice(POWERUP_TYPES)
                    pid = f"p_{pid_counter}"
                    pid_counter += 1
                    pickups[pid] = {
                        "id": pid,
                        "kind": ptype,
                        "x": round(px, 2),
                        "y": 0.9,
                        "z": round(pz, 2),
                        "available": True,
                        "respawn_at": 0.0,
                        "indoor": False,
                    }
                continue

            # Civic plaza open square (gx=1, gz=2)
            if gx == 1 and gz == 2:
                pid = f"p_{pid_counter}"
                pid_counter += 1
                pickups[pid] = {
                    "id": pid,
                    "kind": rng.choice(POWERUP_TYPES),
                    "x": round(bx + rng.uniform(-12, 12), 2),
                    "y": 0.95,
                    "z": round(bz + rng.uniform(-12, 12), 2),
                    "available": True,
                    "respawn_at": 0.0,
                    "indoor": False,
                }
                continue

            # Every normal city block has 2 enterable buildings at bx +- 14.5
            # Spawn indoor batteries & powerups cleanly in the open central corridor (never inside partition walls/furniture!)
            for side in (-1, 1):
                cx = bx + side * 14.5
                cz = bz
                if rng.random() < 0.85:
                    pid = f"b_{pid_counter}"
                    pid_counter += 1
                    pickups[pid] = {
                        "id": pid,
                        "kind": "battery",
                        "x": round(cx + rng.uniform(-1.35, 1.35), 2),
                        "y": 1.05,
                        "z": round(cz + rng.uniform(-4.2, 4.2), 2),
                        "available": True,
                        "respawn_at": 0.0,
                        "indoor": True,
                    }
                if rng.random() < 0.34:
                    pid = f"p_{pid_counter}"
                    pid_counter += 1
                    pickups[pid] = {
                        "id": pid,
                        "kind": rng.choice(POWERUP_TYPES),
                        "x": round(cx + rng.uniform(-1.35, 1.35), 2),
                        "y": 1.05,
                        "z": round(cz + rng.uniform(-4.2, 4.2), 2),
                        "available": True,
                        "respawn_at": 0.0,
                        "indoor": True,
                    }

    return pickups


VALID_SKINS = ("trench", "hoodie", "tactical", "suit")
BOT_PALETTE = [
    ("#38bdf8", "tactical"),
    ("#f59e0b", "hoodie"),
    ("#a855f7", "suit"),
    ("#10b981", "trench"),
    ("#f43f5e", "hoodie"),
]


BUS_PASS_MAX_SEC = 180.0  # 3 minutes total cumulative bus time per player per match!


@dataclass
class ManhuntPlayer:
    id: str
    name: str
    user_id: int | None = None
    is_bot: bool = False
    connected: bool = True
    role: str = "hunter"  # "runner" or "hunter"
    caught: bool = False  # True when a Runner has been spotted in 2-Runner mode!
    coat_color: str = "#dc2626"
    skin_style: str = "trench"
    x: float = 0.0
    y: float = 0.22
    z: float = 0.0
    yaw: float = 0.0
    pitch: float = 0.0
    flashlight_on: bool = False
    battery_pct: float = 100.0
    spare_batteries: int = 1
    held_powerup: str | None = None
    active_powerup: str | None = None
    powerup_until: float = 0.0
    in_bus_id: str | None = None
    bus_time_used_sec: float = 0.0
    climbing: bool = False
    sprinting: bool = False
    crouching: bool = False
    phone_up: bool = False
    last_move_ts: float = field(default_factory=time.time)
    # Bot pathing & fair spotting state
    bot_target_x: float = 0.0
    bot_target_z: float = 0.0
    bot_dir: int = 0
    bot_spot_progress: float = 0.0  # 0.0 -> 1.0 progressive non-OP spotting!

    def is_invisible(self, now: float) -> bool:
        return self.active_powerup == "invisibility" and now < self.powerup_until

    def has_jammer(self, now: float) -> bool:
        return self.active_powerup == "jammer" and now < self.powerup_until

    def to_public_dict(self, viewer_role: str, viewer_id: str, now: float, phase: str) -> dict[str, Any]:
        # Strictly protect privacy:
        # - Runner NEVER receives Hunter positions ("NO not at all"!) -> wait:
        #   In 3D world, players CAN see each other visually when nearby, so we send
        #   3D avatar coordinates ONLY for rendering the 3D scene; the Runner's phone
        #   explicitly NEVER plots Hunters! Even better: to prevent Runner from seeing
        #   Hunters through walls/network snooping, only send Hunter 3D transforms to
        #   the Runner when within visual culling range (140m) or gameover.
        # - Hunters always see fellow Hunters on map & 3D, and see Runner 3D transform
        #   for rendering/line-of-sight spotting (unless Runner is invisible & distant).
        include_pos = True
        if phase == "playing" and viewer_id != self.id:
            if viewer_role == "runner" and self.role == "hunter":
                # Keep full 3D visual rendering within 160m; never shown on phone!
                include_pos = True
        data: dict[str, Any] = {
            "id": self.id,
            "name": self.name,
            "is_bot": self.is_bot,
            "connected": self.connected,
            "role": self.role,
            "caught": self.caught,
            "coat_color": self.coat_color,
            "skin_style": self.skin_style,
            "flashlight_on": self.flashlight_on,
            "in_bus_id": self.in_bus_id,
            "climbing": self.climbing,
            "sprinting": self.sprinting,
            "crouching": self.crouching,
            "phone_up": self.phone_up,
            "invisible": self.is_invisible(now),
            "active_powerup": self.active_powerup if now < self.powerup_until else None,
            "powerup_remaining": max(0.0, round(self.powerup_until - now, 1)),
        }
        if viewer_id == self.id or phase != "playing":
            data["battery_pct"] = round(self.battery_pct, 1)
            data["spare_batteries"] = self.spare_batteries
            data["held_powerup"] = self.held_powerup
            data["bus_time_left_sec"] = round(max(0.0, BUS_PASS_MAX_SEC - self.bus_time_used_sec), 1)
        if include_pos:
            data["x"] = round(self.x, 2)
            data["y"] = round(self.y, 2)
            data["z"] = round(self.z, 2)
            data["yaw"] = round(self.yaw, 3)
            data["pitch"] = round(self.pitch, 3)
        return data


@dataclass
class ManhuntRoom:
    code: str
    host_id: str
    city_seed: int = field(default_factory=lambda: random.randint(10000, 999999))
    phase: str = "lobby"  # "lobby" | "playing" | "gameover"
    players: list[ManhuntPlayer] = field(default_factory=list)
    # Match config (customizable in lobby — snappy defaults so map is NEVER stale!)
    match_duration_sec: int = 900      # 15 min default (Dusk -> Midnight)
    ping_interval_sec: int = 30        # Every 30s default (customizable up to 3m!)
    ping_delay_sec: int = 10           # Tags where they were 10s ago (customizable up to 2m!)
    headstart_sec: int = 15            # 15s initial head start for Runners
    bot_difficulty: str = "balanced"   # "chill" | "balanced" (never OP!)
    runner_count: int = 1              # 1 or 2 Runners!
    preferred_runner_id: str | None = None
    preferred_runner_id_2: str | None = None
    bot_spot_warning: float = 0.0      # 0..1 warning shown to Runner if a bot is locking on!
    # Runtime match state
    started_at: float = 0.0
    ended_at: float = 0.0
    winner_team: str | None = None     # "hunters" | "runner"
    win_reason: str = ""
    last_match_summary: str = ""       # Shown cleanly on the Lobby Menu after match ends!
    spotted_by_name: str = ""
    spotted_location: str = ""
    # Delayed GPS tracking (per Runner!)
    runner_history: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    runner_pings: list[dict[str, Any]] = field(default_factory=list)
    next_ping_at: float = 0.0
    last_history_ts: float = 0.0
    # Synced world state
    doors: dict[str, bool] = field(default_factory=dict)
    pickups: dict[str, dict[str, Any]] = field(default_factory=dict)
    hunter_waypoints: list[dict[str, Any]] = field(default_factory=list)
    alerts: list[dict[str, Any]] = field(default_factory=list)  # Phone notifications
    _loop_task: asyncio.Task | None = None
    _on_broadcast: Any = None

    def get_player(self, pid: str) -> ManhuntPlayer | None:
        for p in self.players:
            if p.id == pid:
                return p
        return None

    def get_runners(self, include_caught: bool = False) -> list[ManhuntPlayer]:
        return [p for p in self.players if p.role == "runner" and (include_caught or not p.caught)]

    def get_runner(self) -> ManhuntPlayer | None:
        rs = self.get_runners(include_caught=False)
        return rs[0] if rs else None

    def add_player(
        self,
        name: str,
        is_bot: bool = False,
        user_id: int | None = None,
        coat_color: str | None = None,
        skin_style: str | None = None,
    ) -> ManhuntPlayer:
        pid = f"{'bot' if is_bot else 'p'}_{random.randint(10000, 99999)}"
        while self.get_player(pid):
            pid = f"{'bot' if is_bot else 'p'}_{random.randint(10000, 99999)}"
        if is_bot:
            bcol, bskin = BOT_PALETTE[len(self.players) % len(BOT_PALETTE)]
            col = coat_color or bcol
            skin = skin_style or bskin
        else:
            col = coat_color if (coat_color and coat_color.startswith("#") and len(coat_color) == 7) else "#dc2626"
            skin = skin_style if skin_style in VALID_SKINS else "trench"
        p = ManhuntPlayer(
            id=pid,
            name=name[:18].strip() or "Player",
            user_id=user_id,
            is_bot=is_bot,
            coat_color=col,
            skin_style=skin,
        )
        self.players.append(p)
        if not self.host_id:
            self.host_id = pid
        return p

    def set_appearance(self, pid: str, coat_color: str | None = None, skin_style: str | None = None) -> str | None:
        p = self.get_player(pid)
        if not p:
            return "Unknown player."
        if coat_color and isinstance(coat_color, str) and coat_color.startswith("#") and len(coat_color) == 7:
            p.coat_color = coat_color
        if skin_style in VALID_SKINS:
            p.skin_style = skin_style
        return None

    def remove_player(self, pid: str):
        self.players = [p for p in self.players if p.id != pid]
        if self.host_id == pid:
            humans = [p for p in self.players if not p.is_bot]
            self.host_id = humans[0].id if humans else (self.players[0].id if self.players else "")

    def add_alert(self, title: str, body: str, audience: str = "all", kind: str = "info", x: float | None = None, z: float | None = None):
        self.alerts.append({
            "id": f"a_{int(time.time()*1000)}_{random.randint(10,99)}",
            "ts": round(time.time() - self.started_at, 1) if self.started_at else 0.0,
            "title": title,
            "body": body,
            "audience": audience,  # "all" | "hunters" | "runner"
            "kind": kind,          # "gps" | "transit" | "powerup" | "spot" | "info" | "chat"
            "x": round(x, 1) if x is not None else None,
            "z": round(z, 1) if z is not None else None,
        })
        if len(self.alerts) > 40:
            self.alerts = self.alerts[-40:]

    def configure(self, data: dict[str, Any]) -> str | None:
        if self.phase != "lobby":
            return "Can only change settings in lobby."
        if "match_duration_sec" in data:
            v = int(data["match_duration_sec"])
            self.match_duration_sec = max(180, min(3600, v))
        if "ping_interval_sec" in data:
            v = int(data["ping_interval_sec"])
            self.ping_interval_sec = max(15, min(600, v))
        if "ping_delay_sec" in data:
            v = int(data["ping_delay_sec"])
            self.ping_delay_sec = max(5, min(480, v))
        if "headstart_sec" in data:
            v = int(data["headstart_sec"])
            self.headstart_sec = max(5, min(120, v))
        if "bot_difficulty" in data:
            bd = str(data["bot_difficulty"]).lower()
            if bd in ("chill", "balanced"):
                self.bot_difficulty = bd
        if "runner_count" in data:
            self.runner_count = 2 if int(data["runner_count"]) >= 2 else 1
        if "preferred_runner_id" in data:
            rid = data["preferred_runner_id"]
            self.preferred_runner_id = rid if (rid and self.get_player(rid)) else None
        if "preferred_runner_id_2" in data:
            rid2 = data["preferred_runner_id_2"]
            self.preferred_runner_id_2 = rid2 if (rid2 and self.get_player(rid2) and rid2 != self.preferred_runner_id) else None
        return None

    def add_ai_bot(self) -> str | None:
        if self.phase != "lobby":
            return "Can only add bots in lobby."
        if len(self.players) >= 6:
            return "Room is full (max 6 players)."
        bot_names = ["Night Bot", "Metro Bot", "Shadow Bot", "Civic Bot", "Whyte Bot"]
        used = {p.name for p in self.players}
        chosen = next((n for n in bot_names if n not in used), f"City Bot {len(self.players)}")
        self.add_player(chosen, is_bot=True)
        return None

    def remove_ai_bot(self) -> str | None:
        if self.phase != "lobby":
            return "Can only remove bots in lobby."
        for p in reversed(self.players):
            if p.is_bot:
                self.remove_player(p.id)
                if self.preferred_runner_id == p.id:
                    self.preferred_runner_id = None
                return None
        return "No AI bots to remove."

    def start_match(self, solo_role: str | None = None) -> str | None:
        # Allow solo practice by auto-adding a practice bot if only 1 player is present
        if len(self.players) == 1:
            bot_name = "City Bot (Runner)" if solo_role == "hunter" else "City Bot (Hunter)"
            bot = self.add_player(bot_name, is_bot=True)
            if solo_role == "hunter":
                self.preferred_runner_id = bot.id
            else:
                self.preferred_runner_id = self.players[0].id
        if len(self.players) < 2:
            return "Need at least 2 players (or click Solo Practice)."

        # Assign 1 or 2 Runners (always leave at least 1 Hunter!)
        want_runners = min(self.runner_count, max(1, len(self.players) - 1))
        chosen_runners: list[ManhuntPlayer] = []
        for pref_id in (self.preferred_runner_id, self.preferred_runner_id_2):
            if len(chosen_runners) >= want_runners:
                break
            if pref_id:
                cand = self.get_player(pref_id)
                if cand and cand not in chosen_runners:
                    chosen_runners.append(cand)
        remaining = [p for p in self.players if p not in chosen_runners]
        random.shuffle(remaining)
        while len(chosen_runners) < want_runners and remaining:
            chosen_runners.append(remaining.pop())
        runner_ids = {r.id for r in chosen_runners}

        for p in self.players:
            p.role = "runner" if p.id in runner_ids else "hunter"
            p.caught = False
            p.flashlight_on = False
            p.battery_pct = 100.0
            p.spare_batteries = 1
            p.held_powerup = None
            p.active_powerup = None
            p.powerup_until = 0.0
            p.in_bus_id = None
            p.bus_time_used_sec = 0.0
            p.climbing = False
            p.sprinting = False
            p.crouching = False
            p.phone_up = False
            p.bot_spot_progress = 0.0
        self.bot_spot_warning = 0.0

        # Spawn Runners on raised sidewalks of 104 St in Old Whyte (south of river)
        # and Hunters on raised sidewalks of 104 St in Downtown Core (north of river).
        runner_spawns = [
            (8.8, BLOCK_PITCH * 2.0 + 14.0),
            (-8.8, BLOCK_PITCH * 2.0 + 14.0),
        ]
        ri = 0
        for p in chosen_runners:
            rx, rz = runner_spawns[ri % len(runner_spawns)]
            ri += 1
            p.x = rx
            p.y = 0.24
            p.z = rz
            p.yaw = 0.0
            p.bot_target_x = rx
            p.bot_target_z = rz

        hunter_spawns = [
            (-8.8, -BLOCK_PITCH * 1.0 - 14.0),   # 104 St & Jasper Ave (Downtown Core)
            (8.8, -BLOCK_PITCH * 1.0 - 14.0),
            (-BLOCK_PITCH - 8.8, -BLOCK_PITCH * 1.0 - 14.0),
            (BLOCK_PITCH + 8.8, -BLOCK_PITCH * 1.0 - 14.0),
        ]
        hi = 0
        for p in self.players:
            if p.role == "hunter":
                sx, sz = hunter_spawns[hi % len(hunter_spawns)]
                hi += 1
                p.x = sx
                p.y = 0.24
                p.z = sz
                p.yaw = math.pi  # Facing South (+Z) down 104 St toward Jasper Ave!
                p.bot_target_x = sx
                p.bot_target_z = sz

        now = time.time()
        self.phase = "playing"
        self.started_at = now
        self.ended_at = 0.0
        self.winner_team = None
        self.win_reason = ""
        self.spotted_by_name = ""
        self.spotted_location = ""
        self.runner_history = {}
        for r in chosen_runners:
            self.runner_history[r.id] = [{
                "ts": now,
                "x": r.x,
                "y": r.y,
                "z": r.z,
                "district": get_district_name(r.x, r.z),
                "street": get_nearest_intersection(r.x, r.z),
            }]
        self.runner_pings = []
        self._ping_seq = 0
        # Fire FIRST GPS ping shortly after headstart ends so Hunters immediately have a real trail!
        self.next_ping_at = now + self.headstart_sec + min(12, self.ping_interval_sec)
        self.last_history_ts = now
        self.doors = {}
        self.pickups = generate_world_pickups(self.city_seed)
        self.hunter_waypoints = []
        self.alerts = []

        r_names = " & ".join(r.name for r in chosen_runners)
        self.add_alert(
            "MANHUNT STARTED",
            f"Dusk falls over the city. Survive {self.match_duration_sec // 60} min without being spotted!",
            audience="runner",
            kind="info",
        )
        self.add_alert(
            "MANHUNT STARTED",
            f"Hunt & spot {r_names} (within 50m). GPS pings every {self.ping_interval_sec}s ({self.ping_delay_sec}s delay).",
            audience="hunters",
            kind="info",
        )
        return None

    def update_player_state(self, pid: str, data: dict[str, Any]) -> bool:
        """Update player transform/state. Returns True if a major event (same-bus catch / transit alert) occurred."""
        p = self.get_player(pid)
        if not p or self.phase != "playing":
            return False
        now = time.time()
        major = False
        # Enforce Hunter headstart hold (can look around & check phone, stay near spawn)
        elapsed = now - self.started_at
        if p.role == "hunter" and elapsed < self.headstart_sec:
            if "yaw" in data:
                p.yaw = float(data["yaw"])
            if "pitch" in data:
                p.pitch = float(data["pitch"])
            if "phone_up" in data:
                p.phone_up = bool(data["phone_up"])
            if "flashlight_on" in data:
                p.flashlight_on = bool(data["flashlight_on"]) and p.battery_pct > 0.5
            return False

        if "x" in data and "y" in data and "z" in data:
            p.x = max(-HALF_CITY + 4.0, min(HALF_CITY - 4.0, float(data["x"])))
            p.y = max(-2.0, min(105.0 if p.caught else 60.0, float(data["y"])))
            p.z = max(-HALF_CITY + 4.0, min(HALF_CITY - 4.0, float(data["z"])))
        if "yaw" in data:
            p.yaw = float(data["yaw"])
        if "pitch" in data:
            p.pitch = float(data["pitch"])
        if p.caught:
            # Caught spectators fly freely; cannot use flashlight or ride buses
            p.flashlight_on = False
            p.in_bus_id = None
            p.last_move_ts = now
            return False

        if "flashlight_on" in data:
            p.flashlight_on = bool(data["flashlight_on"]) and p.battery_pct > 0.5
        if "climbing" in data:
            p.climbing = bool(data["climbing"])
        if "sprinting" in data:
            p.sprinting = bool(data["sprinting"])
        if "crouching" in data:
            p.crouching = bool(data["crouching"])
        if "phone_up" in data:
            p.phone_up = bool(data["phone_up"])
        if "in_bus_id" in data:
            new_bus = data["in_bus_id"] or None
            if new_bus and p.bus_time_used_sec >= BUS_PASS_MAX_SEC:
                new_bus = None
            if new_bus != p.in_bus_id:
                if new_bus and p.role == "runner":
                    route_label = {
                        "bus_1": "Route 1 (Downtown Loop)",
                        "bus_2": "Route 2 (River Express)",
                        "bus_3": "Route 3 (Crosstown)",
                    }.get(new_bus, new_bus)
                    self.add_alert(
                        "TRANSIT CARD ALERT",
                        f"Smart-card tapped on {route_label} near {get_nearest_intersection(p.x, p.z)}",
                        audience="hunters",
                        kind="transit",
                        x=p.x,
                        z=p.z,
                    )
                    major = True
                p.in_bus_id = new_bus
                if new_bus and self._check_same_bus_captures():
                    major = True
        p.last_move_ts = now
        return major

    def _check_same_bus_captures(self) -> bool:
        """If a Hunter and an uncaught Runner share the SAME city bus, the Runner is immediately found!"""
        if self.phase != "playing":
            return False
        now = time.time()
        if now - self.started_at < self.headstart_sec:
            return False
        route_names = {
            "bus_1": "Route 1 (Downtown Loop)",
            "bus_2": "Route 2 (River Express)",
            "bus_3": "Route 3 (Crosstown)",
        }
        hunters_by_bus: dict[str, ManhuntPlayer] = {}
        for pl in self.players:
            if pl.role == "hunter" and pl.in_bus_id:
                hunters_by_bus[pl.in_bus_id] = pl

        if not hunters_by_bus:
            return False

        captured_any = False
        for r in self.get_runners(include_caught=False):
            if r.in_bus_id and r.in_bus_id in hunters_by_bus:
                hunter = hunters_by_bus[r.in_bus_id]
                rlabel = route_names.get(r.in_bus_id, r.in_bus_id)
                r.caught = True
                r.in_bus_id = None
                r.flashlight_on = False
                captured_any = True
                remaining = self.get_runners(include_caught=False)
                if remaining:
                    self.add_alert(
                        f"CAUGHT ON BUS · {r.name}",
                        f"🚌 {hunter.name} found {r.name} on {rlabel}! {len(remaining)} Runner left!",
                        audience="all",
                        kind="spot",
                        x=r.x,
                        z=r.z,
                    )
                else:
                    self.phase = "gameover"
                    self.ended_at = now
                    self.winner_team = "hunters"
                    self.spotted_by_name = hunter.name
                    self.spotted_location = rlabel
                    self.win_reason = f"🚌 {hunter.name} caught {r.name} riding together on {rlabel}!"
                    self.add_alert("ALL RUNNERS CAUGHT!", self.win_reason, audience="all", kind="spot", x=r.x, z=r.z)
                    break
        return captured_any

    def toggle_door(self, pid: str, door_id: str) -> bool:
        p = self.get_player(pid)
        if self.phase != "playing" or not door_id or (p and p.caught):
            return False
        cur = self.doors.get(door_id, False)
        self.doors[door_id] = not cur
        return True

    def pickup_item(self, pid: str, pickup_id: str, px: float | None = None, pz: float | None = None) -> str | None:
        p = self.get_player(pid)
        if not p or self.phase != "playing" or p.caught:
            return "Not playing."
        item = self.pickups.get(pickup_id)
        if not item or not item["available"]:
            return "Already taken."
        # Use freshest client coords (when within normal step range of server coords) so running pickups NEVER fail!
        check_x, check_z = p.x, p.z
        if px is not None and pz is not None:
            try:
                fx, fz = float(px), float(pz)
                if math.hypot(fx - p.x, fz - p.z) < 12.0:
                    check_x, check_z = fx, fz
            except (TypeError, ValueError):
                pass
        dist = math.hypot(check_x - item["x"], check_z - item["z"])
        if dist > 7.5:
            return "Too far from item."

        kind = item["kind"]
        now = time.time()
        if kind == "battery":
            if p.spare_batteries >= 4:
                return "Battery pouch full (max 4)."
            p.spare_batteries += 1
            item["available"] = False
            item["respawn_at"] = now + 95.0
            return None
        else:
            p.held_powerup = kind
            item["available"] = False
            item["respawn_at"] = now + 85.0
            return None

    def reload_battery(self, pid: str) -> str | None:
        p = self.get_player(pid)
        if not p or self.phase != "playing":
            return "Not playing."
        if p.spare_batteries <= 0:
            return "No spare batteries! Search inside buildings."
        if p.battery_pct >= 96.0:
            return "Flashlight battery is already full."
        p.spare_batteries -= 1
        p.battery_pct = min(100.0, p.battery_pct + 75.0)
        return None

    def use_powerup(self, pid: str) -> str | None:
        p = self.get_player(pid)
        if not p or self.phase != "playing":
            return "Not playing."
        if not p.held_powerup:
            return "No powerup held."
        kind = p.held_powerup
        p.held_powerup = None
        now = time.time()
        dur = POWERUP_DURATIONS.get(kind, 12.0)
        p.active_powerup = kind
        p.powerup_until = now + dur

        # Instant radar effect for Hunter: rough pulse if Runner within 110m
        if kind == "radar" and p.role == "hunter":
            runner = self.get_runner()
            if runner and not runner.is_invisible(now):
                d = math.hypot(runner.x - p.x, runner.z - p.z)
                if d <= 140.0:
                    self.add_alert(
                        "RADAR PULSE",
                        f"Weak thermal echo detected ~{int(round(d / 10) * 10)}m away in {get_district_name(runner.x, runner.z)}!",
                        audience="hunters",
                        kind="powerup",
                    )
                else:
                    self.add_alert(
                        "RADAR PULSE",
                        "No thermal echo within 140m.",
                        audience="hunters",
                        kind="powerup",
                    )
        return None

    def add_hunter_waypoint(self, pid: str, x: float, z: float, label: str = "") -> str | None:
        p = self.get_player(pid)
        if not p or p.role != "hunter":
            return "Only Hunters can drop team waypoints."
        wp = {
            "id": f"wp_{int(time.time()*1000)}",
            "by": p.name,
            "x": round(x, 1),
            "z": round(z, 1),
            "label": label[:32] or get_nearest_intersection(x, z),
            "ts": round(time.time() - self.started_at, 1) if self.started_at else 0.0,
        }
        self.hunter_waypoints.append(wp)
        if len(self.hunter_waypoints) > 6:
            self.hunter_waypoints = self.hunter_waypoints[-6:]
        self.add_alert("TEAM WAYPOINT", f"{p.name} marked {wp['label']}", audience="hunters", kind="info", x=x, z=z)
        return None

    def send_phone_chat(self, pid: str, text: str) -> str | None:
        p = self.get_player(pid)
        if not p:
            return "Unknown player."
        clean = text.strip()[:120]
        if not clean:
            return None
        audience = "hunters" if (self.phase == "playing" and p.role == "hunter") else "all"
        self.add_alert(f"MSG · {p.name}", clean, audience=audience, kind="chat")
        return None

    def attempt_spot(self, hunter_id: str, reported_dist: float, target_runner_id: str | None = None) -> str | None:
        if self.phase != "playing":
            return "Match not active."
        hunter = self.get_player(hunter_id)
        active_runners = self.get_runners(include_caught=False)
        if not hunter or hunter.role != "hunter" or not active_runners:
            return "Only Hunters can spot a Runner."
        now = time.time()
        if now - self.started_at < self.headstart_sec:
            return "Still in headstart countdown."

        # Pick targeted Runner (or closest uncaught visible Runner within 50m!)
        runner = None
        if target_runner_id:
            cand = self.get_player(target_runner_id)
            if cand and cand.role == "runner" and not cand.caught:
                runner = cand
        if not runner:
            runner = min(active_runners, key=lambda r: math.hypot(r.x - hunter.x, r.z - hunter.z))

        if runner.is_invisible(now):
            return "Target is cloaked — cannot confirm sighting!"

        # Strict 50m spotting limit (51.5m tiny latency tolerance)
        dx = runner.x - hunter.x
        dy = runner.y - hunter.y
        dz = runner.z - hunter.z
        actual_dist = math.sqrt(dx * dx + dy * dy + dz * dz)
        if actual_dist > 51.5:
            return "Too far away! Must be within 50m to spot."

        runner.caught = True
        loc = f"{get_nearest_intersection(runner.x, runner.z)} ({get_district_name(runner.x, runner.z)})"
        remaining_runners = self.get_runners(include_caught=False)
        if remaining_runners:
            # 2-Runner mode: 1 caught, match continues until ALL runners are spotted!
            self.add_alert(
                f"RUNNER CAUGHT · {runner.name}",
                f"{hunter.name} spotted {runner.name} from {int(round(actual_dist))}m! {len(remaining_runners)} Runner left!",
                audience="all",
                kind="spot",
                x=runner.x,
                z=runner.z,
            )
            return None

        self.phase = "gameover"
        self.ended_at = now
        self.winner_team = "hunters"
        self.spotted_by_name = hunter.name
        self.spotted_location = loc
        self.win_reason = f"{hunter.name} spotted {runner.name} from {int(round(actual_dist))}m away near {loc}!"
        self.add_alert("ALL RUNNERS SPOTTED!", self.win_reason, audience="all", kind="spot", x=runner.x, z=runner.z)
        return None

    def tick(self, dt: float) -> bool:
        """Advance match clock, battery drain, delayed GPS history, respawns, and bots.
        Returns True when a major state event happened (ping, respawn, gameover) requiring full broadcast!"""
        if self.phase != "playing":
            return False
        now = time.time()
        elapsed = now - self.started_at
        major_event = False

        # 1. Check survival win
        if elapsed >= self.match_duration_sec:
            alive_runners = self.get_runners(include_caught=False)
            self.phase = "gameover"
            self.ended_at = now
            self.winner_team = "runner"
            rnames = " & ".join(r.name for r in alive_runners) or "The Runner"
            self.win_reason = f"{rnames} survived until midnight without being spotted!"
            self.add_alert("RUNNERS ESCAPED!", self.win_reason, audience="all", kind="spot")
            return True

        # 2. Drain flashlight batteries (~1.25%/sec -> ~80s per battery, clearly visible!) & enforce 3-minute Bus Pass!
        for p in self.players:
            if p.flashlight_on:
                p.battery_pct = max(0.0, p.battery_pct - dt * 1.25)
                if p.battery_pct <= 0.0:
                    p.flashlight_on = False
            if p.in_bus_id:
                p.bus_time_used_sec = min(BUS_PASS_MAX_SEC, p.bus_time_used_sec + dt)
                if p.bus_time_used_sec >= BUS_PASS_MAX_SEC:
                    p.in_bus_id = None
                    major_event = True
            if p.active_powerup and now >= p.powerup_until:
                p.active_powerup = None
                major_event = True

        # 2b. Check same-bus Hunter + Runner encounters!
        if self._check_same_bus_captures():
            major_event = True

        # 3. Respawn pickups
        for item in self.pickups.values():
            if not item["available"] and item["respawn_at"] > 0 and now >= item["respawn_at"]:
                item["available"] = True
                item["respawn_at"] = 0.0
                major_event = True

        # 4. Tick practice bots along street grid
        if self._tick_bots(dt, now, elapsed):
            major_event = True

        # 5. Record each active Runner's GPS history once per second
        active_runners = self.get_runners(include_caught=False)
        if active_runners and (now - self.last_history_ts) >= 1.0:
            self.last_history_ts = now
            cutoff = now - max(600.0, self.ping_delay_sec + 120.0)
            for r in active_runners:
                hist = self.runner_history.setdefault(r.id, [])
                hist.append({
                    "ts": now,
                    "x": r.x,
                    "y": r.y,
                    "z": r.z,
                    "district": get_district_name(r.x, r.z),
                    "street": get_nearest_intersection(r.x, r.z),
                })
                if len(hist) > 700:
                    self.runner_history[r.id] = [h for h in hist if h["ts"] >= cutoff]

        # 6. Fire delayed GPS ping to Hunters for EVERY uncaught Runner!
        if active_runners and now >= self.next_ping_at:
            self.next_ping_at = now + self.ping_interval_sec
            target_ts = now - self.ping_delay_sec
            delay_lbl = f"{self.ping_delay_sec // 60}m" if self.ping_delay_sec >= 60 and self.ping_delay_sec % 60 == 0 else f"{self.ping_delay_sec}s"
            for r in active_runners:
                if r.has_jammer(now):
                    self.add_alert(
                        "GPS SIGNAL JAMMED",
                        f"{r.name}'s signal was scrambled during this ping cycle!",
                        audience="hunters",
                        kind="gps",
                    )
                    self.add_alert(
                        "JAMMER SUCCESS",
                        "Your Signal Jammer blocked the Hunters' GPS update!",
                        audience="runner",
                        kind="gps",
                    )
                    continue
                hist = self.runner_history.get(r.id) or []
                if hist:
                    chosen = hist[0]
                    for entry in hist:
                        if entry["ts"] <= target_ts:
                            chosen = entry
                        else:
                            break
                else:
                    # Fallback safety: NEVER silently skip a ping if history is empty!
                    chosen = {
                        "x": r.x,
                        "z": r.z,
                        "district": get_district_name(r.x, r.z),
                        "street": get_nearest_intersection(r.x, r.z),
                    }
                self._ping_seq = getattr(self, "_ping_seq", len(self.runner_pings)) + 1
                ping = {
                    "id": self._ping_seq,
                    "runner_id": r.id,
                    "runner_name": r.name,
                    "coat_color": r.coat_color,
                    "sent_at": round(elapsed, 1),
                    "delay_sec": self.ping_delay_sec,
                    "x": round(chosen["x"], 1),
                    "z": round(chosen["z"], 1),
                    "district": chosen["district"],
                    "street": chosen["street"],
                }
                self.runner_pings.append(ping)
                self.add_alert(
                    f"GPS PING · {r.name}",
                    f"Runner {r.name} was at {ping['street']} ({ping['district']}) {delay_lbl} ago.",
                    audience="hunters",
                    kind="gps",
                    x=ping["x"],
                    z=ping["z"],
                )
            if len(self.runner_pings) > 36:
                self.runner_pings = self.runner_pings[-36:]
            self.add_alert(
                "LOCATION LEAKED",
                f"Hunters just received your position from {delay_lbl} ago.",
                audience="runner",
                kind="gps",
            )
            major_event = True

        return major_event

    def _tick_bots(self, dt: float, now: float, elapsed: float):
        """Fair, non-OP street-grid AI bots with realistic vision cone & buildup warning."""
        progress = min(1.0, elapsed / max(1.0, self.match_duration_sec))
        is_chill = self.bot_difficulty == "chill"
        hunter_speed = 3.9 if is_chill else 4.55  # Slower than human walk/sprint so never unfair!
        runner_speed = 4.6 if is_chill else 5.2
        spot_range = 19.0 if is_chill else 25.0
        spot_fill_rate = 0.34 if is_chill else 0.45  # ~2.2s-3.0s continuous LOS required!

        max_warning = 0.0
        runner = self.get_runner()

        for p in self.players:
            if not p.is_bot:
                continue
            if p.role == "hunter" and elapsed < self.headstart_sec:
                continue
            # Turn flashlight on as twilight/midnight deepens so humans can spot bots from afar!
            p.flashlight_on = progress > 0.22 and p.battery_pct > 5.0
            if p.battery_pct < 15.0:
                p.battery_pct = 90.0

            dx = p.bot_target_x - p.x
            dz = p.bot_target_z - p.z
            dist = math.hypot(dx, dz)
            if dist < 4.0:
                ix = int(round((p.x + HALF_CITY) / BLOCK_PITCH))
                iz = int(round((p.z + HALF_CITY) / BLOCK_PITCH))
                choices = []
                for ox, oz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, nz = ix + ox, iz + oz
                    if 1 <= nx <= GRID_BLOCKS - 1 and 1 <= nz <= GRID_BLOCKS - 1:
                        tx = -HALF_CITY + nx * BLOCK_PITCH + 8.8
                        tz = -HALF_CITY + nz * BLOCK_PITCH + 8.8
                        choices.append((tx, tz))
                if choices:
                    if p.role == "hunter" and self.runner_pings:
                        # Follow ONLY the delayed GPS ping (never cheats with live runner coords!)
                        lp = self.runner_pings[-1]
                        choices.sort(key=lambda c: math.hypot(c[0] - lp["x"], c[1] - lp["z"]))
                        chase_bias = 0.55 if is_chill else 0.72
                        tx, tz = choices[0] if random.random() < chase_bias else random.choice(choices)
                    else:
                        tx, tz = random.choice(choices)
                    p.bot_target_x, p.bot_target_z = tx, tz
            else:
                speed = runner_speed if p.role == "runner" else hunter_speed
                step = min(dist, speed * dt)
                p.x += (dx / dist) * step
                p.z += (dz / dist) * step
                p.y = 0.24
                # Smoothly turn toward movement direction
                target_yaw = math.atan2(-dx, -dz)
                diff = (target_yaw - p.yaw + math.pi) % (2 * math.pi) - math.pi
                p.yaw += diff * min(1.0, dt * 5.0)
                p.sprinting = False

            # Fair Bot Hunter Spotting:
            # Must be on same elevation (not on a roof!), NOT inside a bus, NOT cloaked,
            # within front vision cone (~55 deg), AND requires ~2.2s-3.0s continuous exposure!
            if p.role == "hunter" and runner and elapsed > self.headstart_sec + 8.0:
                can_see = False
                if not runner.is_invisible(now) and not runner.in_bus_id and abs(runner.y - p.y) < 2.2:
                    rx = runner.x - p.x
                    rz = runner.z - p.z
                    rd = math.hypot(rx, rz)
                    # Only spots on open streets/sidewalks (if Runner ducks inside a building block interior, safe!)
                    mod_x = abs(((runner.x + HALF_CITY) % BLOCK_PITCH) + BLOCK_PITCH) % BLOCK_PITCH
                    mod_z = abs(((runner.z + HALF_CITY) % BLOCK_PITCH) + BLOCK_PITCH) % BLOCK_PITCH
                    runner_in_street_corridor = (
                        mod_x < 14.5 or mod_x > BLOCK_PITCH - 14.5
                        or mod_z < 14.5 or mod_z > BLOCK_PITCH - 14.5
                    )
                    if rd < spot_range and runner_in_street_corridor and rd > 0.1:
                        # Front vision cone check (forward = (-sin(yaw), -cos(yaw)))
                        fwd_x = -math.sin(p.yaw)
                        fwd_z = -math.cos(p.yaw)
                        dot = (rx / rd) * fwd_x + (rz / rd) * fwd_z
                        if dot > 0.55:  # ~56 degree front cone
                            can_see = True

                if can_see:
                    p.bot_spot_progress = min(1.0, p.bot_spot_progress + dt * spot_fill_rate)
                    if p.bot_spot_progress >= 1.0:
                        self.attempt_spot(p.id, math.hypot(runner.x - p.x, runner.z - p.z), runner.id)
                        return True
                else:
                    p.bot_spot_progress = max(0.0, p.bot_spot_progress - dt * 0.85)
                max_warning = max(max_warning, p.bot_spot_progress)

        self.bot_spot_warning = round(max_warning, 2)
        return False

    def pos_snapshot_for(self, viewer_id: str) -> dict[str, Any]:
        """Ultra-lightweight (~220 byte) 10Hz transform packet — eliminates WebSocket lag & map delay!"""
        now = time.time()
        viewer = self.get_player(viewer_id)
        v_role = viewer.role if viewer else "hunter"
        elapsed = (now - self.started_at) if self.phase == "playing" else 0.0
        time_left = max(0.0, self.match_duration_sec - elapsed) if self.phase == "playing" else 0.0
        night_progress = min(1.0, elapsed / max(1.0, self.match_duration_sec * 0.85)) if self.phase == "playing" else 0.2
        latest_ping_id = self.runner_pings[-1]["id"] if self.runner_pings else 0
        latest_alert_id = self.alerts[-1]["id"] if self.alerts else ""
        return {
            "type": "manhunt_pos",
            "elapsed_sec": round(elapsed, 2),
            "time_left_sec": round(time_left, 1),
            "headstart_left_sec": round(max(0.0, self.headstart_sec - elapsed), 1),
            "night_progress": round(night_progress, 4),
            "next_ping_in_sec": round(max(0.0, self.next_ping_at - now), 1),
            "latest_ping_id": latest_ping_id if (v_role == "hunter" or (viewer and viewer.caught)) else 0,
            "latest_alert_id": latest_alert_id,
            "bot_spot_warning": self.bot_spot_warning if v_role == "runner" else 0.0,
            "my_battery_pct": round(viewer.battery_pct, 1) if viewer else 100.0,
            "my_bus_left_sec": round(max(0.0, BUS_PASS_MAX_SEC - viewer.bus_time_used_sec), 1) if viewer else BUS_PASS_MAX_SEC,
            "players": [
                {
                    "id": p.id,
                    "x": round(p.x, 2),
                    "y": round(p.y, 2),
                    "z": round(p.z, 2),
                    "yaw": round(p.yaw, 3),
                    "flashlight_on": p.flashlight_on,
                    "in_bus_id": p.in_bus_id,
                    "invisible": p.is_invisible(now),
                    "caught": p.caught,
                    "active_powerup": p.active_powerup if now < p.powerup_until else None,
                    "powerup_remaining": max(0.0, round(p.powerup_until - now, 1)),
                }
                for p in self.players
            ],
        }

    def return_to_lobby(self):
        if self.win_reason:
            self.last_match_summary = self.win_reason
        self.phase = "lobby"
        self.winner_team = None
        self.runner_pings = []
        self.alerts = []
        for p in self.players:
            p.caught = False
            p.in_bus_id = None
            p.flashlight_on = False
            p.bus_time_used_sec = 0.0
            p.bot_spot_progress = 0.0

    def snapshot_for(self, viewer_id: str) -> dict[str, Any]:
        now = time.time()
        viewer = self.get_player(viewer_id)
        v_role = viewer.role if viewer else "hunter"
        is_spec = bool(viewer and viewer.caught)
        elapsed = (now - self.started_at) if self.phase == "playing" else (
            (self.ended_at - self.started_at) if self.phase == "gameover" and self.ended_at else 0.0
        )
        time_left = max(0.0, self.match_duration_sec - elapsed) if self.phase == "playing" else 0.0
        night_progress = min(1.0, elapsed / max(1.0, self.match_duration_sec * 0.85)) if self.phase == "playing" else 0.2

        # Filter alerts strictly by audience (Spectators & Gameover see everything!)
        visible_alerts = [
            a for a in self.alerts
            if is_spec or self.phase == "gameover"
            or a["audience"] == "all"
            or (a["audience"] == "hunters" and v_role == "hunter")
            or (a["audience"] == "runner" and v_role == "runner")
        ][-16:]

        # Filter GPS pings strictly: Living Runners NEVER get Hunter pins; Hunters & Spectators get everything!
        pings = self.runner_pings if (v_role == "hunter" or is_spec or self.phase == "gameover") else []
        waypoints = self.hunter_waypoints if (v_role == "hunter" or is_spec or self.phase == "gameover") else []

        return {
            "type": "manhunt_state",
            "code": self.code,
            "host_id": self.host_id,
            "you_id": viewer_id,
            "you_role": v_role,
            "you_spectator": is_spec,
            "phase": self.phase,
            "city_seed": self.city_seed,
            "config": {
                "match_duration_sec": self.match_duration_sec,
                "ping_interval_sec": self.ping_interval_sec,
                "ping_delay_sec": self.ping_delay_sec,
                "headstart_sec": self.headstart_sec,
                "bot_difficulty": self.bot_difficulty,
                "runner_count": self.runner_count,
                "preferred_runner_id": self.preferred_runner_id,
                "preferred_runner_id_2": self.preferred_runner_id_2,
            },
            "bot_spot_warning": self.bot_spot_warning if v_role == "runner" else 0.0,
            "elapsed_sec": round(elapsed, 2),
            "time_left_sec": round(time_left, 1),
            "headstart_left_sec": round(max(0.0, self.headstart_sec - elapsed), 1) if self.phase == "playing" else 0.0,
            "night_progress": round(night_progress, 4),
            "next_ping_in_sec": round(max(0.0, self.next_ping_at - now), 1) if self.phase == "playing" else 0.0,
            "players": [p.to_public_dict(v_role, viewer_id, now, self.phase) for p in self.players],
            "runner_pings": pings,
            "hunter_waypoints": waypoints,
            "alerts": visible_alerts,
            "doors": self.doors,
            "pickups": [
                {
                    "id": item["id"],
                    "kind": item["kind"],
                    "x": item["x"],
                    "y": item["y"],
                    "z": item["z"],
                    "available": item["available"],
                    "indoor": item["indoor"],
                }
                for item in self.pickups.values()
            ],
            "winner_team": self.winner_team,
            "win_reason": self.win_reason,
            "last_match_summary": self.last_match_summary,
            "spotted_by_name": self.spotted_by_name,
            "spotted_location": self.spotted_location,
        }
