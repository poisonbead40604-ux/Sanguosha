"""1:1 'The Skeld' Multiplayer + Smart-Bot Among Us Simulation Engine.

Handles:
- Lobby + customizable rules (kill cooldown, impostor pick/count, shapeshifter, vision, speed, tasks, AI level)
- Intro role reveal -> Real-time gameplay -> Emergency / Body Meetings -> Space Ejection -> Victory
- Singular & multi-stage canonical Skeld tasks (including visual tasks & ghost tasks!)
- Exact 14-vent networks, Shapeshifting + skin evidence, Reactor/O2/Lights sabotages & 7 blast-door rooms
- Live Security Cameras (blinking red hallway indicator) & Admin Table room occupancy radar
- Privacy-strict serialization (Crewmates NEVER receive Impostor roles or disguised Shapeshifter true IDs!).
"""
from __future__ import annotations

import copy
import math
import random
import string
import time
from dataclasses import dataclass, field
from typing import Any

from server.amongus_ai import (
    BotBrain,
    init_bots_for_meeting,
    notify_bots_of_event,
    on_chat_message,
    tick_bot_gameplay,
    tick_bots_in_meeting,
)
from server.amongus_translate import build_bilingual_chat_fields
from server.amongus_llm import resolve_llm_config
from server.amongus_map import (
    CREW_COLORS,
    DOOR_GROUPS,
    EMERGENCY_BUTTON,
    SABOTAGE_STATIONS,
    TASK_DEFS,
    VENT_BY_ID,
    VENTS,
    export_map_payload,
    get_room_at,
    has_line_of_sight,
    is_point_walkable,
)

BOT_NAMES = [
    "1", "2", "3", "4", "5", "6",
    "7", "8", "9", "10", "11", "12",
]

DEFAULT_CONFIG: dict[str, Any] = {
    "total_players": 8,           # 4..10 (humans + auto-filled smart bots)
    "impostor_count": 1,          # 1..2
    "impostor_pick": "random",    # "random" | "host_imp" | "host_crew" | player_id | "bot:<Name>"
    "impostor_pick_2": "random",  # "random" | "host_imp" | player_id | "bot:<Name>" (2nd Impostor!)
    "shapeshifter_enabled": True,
    "shift_duration": 25.0,       # 15..45s
    "shift_cooldown": 22.0,       # 15..40s
    "kill_cooldown": 22.5,        # 10..45s
    "kill_distance": "medium",    # "short" | "medium" | "long"
    "player_speed": 1.25,         # 0.75..2.0
    "crew_vision": 1.10,          # 0.5..2.0 (adjustable fog/vision!)
    "impostor_vision": 1.35,      # 0.75..2.5
    "discussion_time": 20,        # 10..60s
    "voting_time": 45,            # 20..120s
    "num_tasks": 5,               # 3..8
    "confirm_ejects": True,
    "visual_tasks": True,
    "bot_intelligence": "smart",  # "casual" | "smart" | "detective"
    "ai_provider": "auto",        # "auto" | "gemini" | "groq" | "openai" | "openrouter" | "ollama" | "builtin"
    "ai_model": "",               # Optional custom model override
    "ai_ollama_url": "http://127.0.0.1:11434",
    "lang": "en",                 # "en" | "zh"
    "bot_roster": [],             # Optional custom [{color, name}, ...] for bots!
}


def gen_amongus_code(existing: set[str]) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(200):
        c = "".join(random.choices(alphabet, k=4))
        if c not in existing:
            return c
    return "".join(random.choices(string.ascii_uppercase, k=5))


def _build_tasks_for_player(num_tasks: int, common_ids: list[str]) -> list[dict[str, Any]]:
    """Assign an authentic mix of Common, Short & Multi-Stage Long Skeld tasks!"""
    tasks: list[dict[str, Any]] = []
    used = set()

    def materialize(tid: str) -> dict[str, Any]:
        td = TASK_DEFS[tid]
        steps: list[dict[str, Any]] = []
        if "steps" in td:
            steps = [copy.deepcopy(s) for s in td["steps"]]
        elif "multi_pool" in td:
            picked = random.sample(td["multi_pool"], min(td["pick_count"], len(td["multi_pool"])))
            for idx, st in enumerate(picked):
                s = copy.deepcopy(st)
                s["label"] = f"{s['room']}: Fix Wiring ({idx + 1}/{len(picked)})"
                steps.append(s)
        elif "start_pool" in td:
            s0 = copy.deepcopy(random.choice(td["start_pool"]))
            s1 = copy.deepcopy(td["end_step"])
            steps = [s0, s1]
        elif "start_step" in td:
            s0 = copy.deepcopy(td["start_step"])
            s1 = copy.deepcopy(random.choice(td["end_pool"]))
            s0["target_room"] = s1["room"]
            steps = [s0, s1]
        return {
            "id": tid,
            "title": td["title"],
            "tier": td["tier"],
            "visual": bool(td.get("visual")),
            "steps": steps,
            "step_idx": 0,
            "done": False,
        }

    # 1. Common tasks shared by all crewmates
    for cid in common_ids:
        if len(tasks) < num_tasks:
            tasks.append(materialize(cid))
            used.add(cid)

    # 2. Mix of Multi-Stage Long tasks & Singular Short tasks!
    long_pool = [k for k, v in TASK_DEFS.items() if v["tier"] == "long" and k not in used]
    short_pool = [k for k, v in TASK_DEFS.items() if v["tier"] == "short" and k not in used]
    random.shuffle(long_pool)
    random.shuffle(short_pool)

    want_long = max(1, (num_tasks - len(tasks)) // 2)
    for tid in long_pool[:want_long]:
        if len(tasks) < num_tasks:
            tasks.append(materialize(tid))
            used.add(tid)
    for tid in short_pool:
        if len(tasks) < num_tasks:
            tasks.append(materialize(tid))
            used.add(tid)
    for tid in long_pool[want_long:]:
        if len(tasks) < num_tasks:
            tasks.append(materialize(tid))
            used.add(tid)

    return tasks


@dataclass
class AmongUsPlayer:
    id: str
    name: str
    color: str
    is_bot: bool = False
    user_id: int | None = None
    connected: bool = True
    role: str = "crewmate"  # "crewmate" | "impostor"
    alive: bool = True
    x: float = 1410.0
    y: float = 430.0
    vx: float = 0.0
    vy: float = 0.0
    facing: int = 1         # 1 right, -1 left
    tasks: list[dict[str, Any]] = field(default_factory=list)
    kill_cd_until: float = 0.0
    emergencies_left: int = 1
    in_vent: str | None = None
    watching_cams: bool = False
    visual_task_active: str | None = None
    # Shapeshifter state
    shifted_as_id: str | None = None
    shift_until: float = 0.0
    shift_cd_until: float = 0.0
    shifting_until: float = 0.0
    # Bot AI brain
    brain: BotBrain | None = None


class AmongUsRoom:
    def __init__(self, code: str, host_id: str = ""):
        self.code = code
        self.host_id = host_id
        self.phase: str = "lobby"  # "lobby" | "intro" | "playing" | "meeting" | "ejecting" | "gameover"
        self.config: dict[str, Any] = copy.deepcopy(DEFAULT_CONFIG)
        self.players: list[AmongUsPlayer] = []
        self.bodies: list[dict[str, Any]] = []
        self.shift_evidence: list[dict[str, Any]] = []
        self.sabotage: dict[str, Any] | None = None
        self.sabotage_cd_until: float = 0.0
        self.closed_doors: dict[str, float] = {}     # room_name -> closes_until_ts
        self.door_cds: dict[str, float] = {}         # room_name -> cd_until_ts
        self.emergency_cd_until: float = 0.0
        self.phase_until: float = 0.0
        self.meeting: dict[str, Any] | None = None
        self.ejection: dict[str, Any] | None = None
        self.winner: str | None = None               # "crewmates" | "impostors"
        self.win_reason: str = ""
        self.events: list[dict[str, Any]] = []
        self._uid_seq = 1
        self._loop_task: Any = None
        self._on_chat_hook: Any = None
        self._on_meeting_llm_hook: Any = None
        self._ai_api_key: str = ""  # Private to server memory — NEVER sent in state snapshots!
        self.started_at: float = 0.0

    def has_live_llm(self) -> bool:
        return resolve_llm_config(self) is not None

    def now(self) -> float:
        return time.time()

    def _uid(self) -> int:
        v = self._uid_seq
        self._uid_seq += 1
        return v

    def _push_event(self, ev_kind: str, **payload):
        ev = {"id": self._uid(), "kind": ev_kind, "ts": round(self.now(), 2)}
        ev.update(payload)
        self.events.append(ev)
        if len(self.events) > 30:
            self.events = self.events[-30:]

    def get_player(self, pid: str | None) -> AmongUsPlayer | None:
        if not pid:
            return None
        for p in self.players:
            if p.id == pid:
                return p
        return None

    def _pick_free_color(self, preferred: str | None = None) -> str:
        used = {p.color for p in self.players}
        valid = {c["id"] for c in CREW_COLORS}
        if preferred and preferred in valid and preferred not in used:
            return preferred
        for c in CREW_COLORS:
            if c["id"] not in used:
                return c["id"]
        return CREW_COLORS[len(self.players) % len(CREW_COLORS)]["id"]

    def add_player(self, name: str, color: str | None = None, is_bot: bool = False, user_id: int | None = None) -> AmongUsPlayer | None:
        if len(self.players) >= 10:
            return None
        pid = ("bot_" if is_bot else "p_") + "".join(random.choices(string.ascii_lowercase + string.digits, k=6))
        clean = (name or "Crewmate").strip()[:16] or "Crewmate"
        col = self._pick_free_color(color)
        p = AmongUsPlayer(
            id=pid,
            name=clean,
            color=col,
            is_bot=is_bot,
            user_id=user_id,
            brain=BotBrain() if is_bot else None,
        )
        self.players.append(p)
        if not self.host_id and not is_bot:
            self.host_id = p.id
        return p

    def remove_player(self, pid: str):
        self.players = [p for p in self.players if p.id != pid]
        if self.host_id == pid:
            humans = [p for p in self.players if not p.is_bot]
            self.host_id = humans[0].id if humans else (self.players[0].id if self.players else "")

    def set_color(self, pid: str, color: str) -> str | None:
        p = self.get_player(pid)
        if not p:
            return "Unknown player."
        valid = {c["id"] for c in CREW_COLORS}
        if color not in valid:
            return "Invalid color."
        if any(o.color == color and o.id != pid for o in self.players):
            return "Color already taken."
        p.color = color
        return None

    def configure(self, data: dict[str, Any]) -> str | None:
        if self.phase != "lobby":
            return "Can only change settings in Lobby."
        c = self.config
        if "total_players" in data:
            c["total_players"] = max(4, min(10, int(data["total_players"])))
        if "impostor_count" in data:
            c["impostor_count"] = max(1, min(2, int(data["impostor_count"])))
        if "impostor_pick" in data:
            c["impostor_pick"] = str(data["impostor_pick"])
        if "impostor_pick_2" in data:
            c["impostor_pick_2"] = str(data["impostor_pick_2"])
        if "shapeshifter_enabled" in data:
            c["shapeshifter_enabled"] = bool(data["shapeshifter_enabled"])
        if "shift_duration" in data:
            c["shift_duration"] = max(12.0, min(45.0, float(data["shift_duration"])))
        if "shift_cooldown" in data:
            c["shift_cooldown"] = max(12.0, min(45.0, float(data["shift_cooldown"])))
        if "kill_cooldown" in data:
            c["kill_cooldown"] = max(10.0, min(45.0, float(data["kill_cooldown"])))
        if "kill_distance" in data and data["kill_distance"] in ("short", "medium", "long"):
            c["kill_distance"] = data["kill_distance"]
        if "player_speed" in data:
            c["player_speed"] = max(0.75, min(2.0, float(data["player_speed"])))
        if "crew_vision" in data:
            c["crew_vision"] = round(max(0.5, min(2.0, float(data["crew_vision"]))), 2)
        if "impostor_vision" in data:
            c["impostor_vision"] = round(max(0.75, min(2.5, float(data["impostor_vision"]))), 2)
        if "lang" in data and data["lang"] in ("en", "zh"):
            c["lang"] = data["lang"]
        if "discussion_time" in data:
            c["discussion_time"] = max(10, min(60, int(data["discussion_time"])))
        if "voting_time" in data:
            c["voting_time"] = max(20, min(120, int(data["voting_time"])))
        if "num_tasks" in data:
            c["num_tasks"] = max(3, min(8, int(data["num_tasks"])))
        if "confirm_ejects" in data:
            c["confirm_ejects"] = bool(data["confirm_ejects"])
        if "visual_tasks" in data:
            c["visual_tasks"] = bool(data["visual_tasks"])
        if "bot_intelligence" in data and data["bot_intelligence"] in ("casual", "smart", "detective"):
            c["bot_intelligence"] = data["bot_intelligence"]
        if "ai_provider" in data and str(data["ai_provider"]).lower() in ("auto", "gemini", "groq", "openai", "openrouter", "ollama", "builtin"):
            c["ai_provider"] = str(data["ai_provider"]).lower()
        if "ai_model" in data:
            c["ai_model"] = str(data["ai_model"] or "").strip()[:64]
        if "ai_ollama_url" in data:
            u = str(data["ai_ollama_url"] or "").strip()[:120]
            if u.startswith(("http://", "https://")):
                c["ai_ollama_url"] = u
        if "ai_api_key" in data and isinstance(data["ai_api_key"], str):
            # Empty string preserves existing server/room key unless explicit clear requested
            if data["ai_api_key"].strip() or data.get("clear_ai_key"):
                self._ai_api_key = data["ai_api_key"].strip()[:200]
        if "bot_roster" in data and isinstance(data["bot_roster"], list):
            valid_cols = {col["id"] for col in CREW_COLORS}
            cleaned: list[dict[str, str]] = []
            seen_cols: set[str] = set()
            for item in data["bot_roster"][:10]:
                if not isinstance(item, dict):
                    continue
                col = str(item.get("color", "")).strip().lower()
                nm = str(item.get("name", "")).strip()[:16]
                if col in valid_cols and col not in seen_cols:
                    seen_cols.add(col)
                    cleaned.append({"color": col, "name": nm})
            c["bot_roster"] = cleaned
        return None

    def closed_door_rooms(self, now: float | None = None) -> set[str]:
        t = now if now is not None else self.now()
        return {r for r, until in self.closed_doors.items() if until > t}

    def any_cam_active(self) -> bool:
        return any(p.alive and p.watching_cams for p in self.players)

    def _spawn_circle_in_cafeteria(self):
        cx, cy = EMERGENCY_BUTTON["x"], EMERGENCY_BUTTON["y"]
        n = max(1, len(self.players))
        for idx, p in enumerate(self.players):
            ang = (idx / n) * math.pi * 2.0 - math.pi * 0.5
            p.x = cx + math.cos(ang) * 155.0
            p.y = cy + math.sin(ang) * 135.0
            p.vx = 0.0
            p.vy = 0.0
            p.in_vent = None
            p.watching_cams = False
            p.visual_task_active = None
            p.shifted_as_id = None
            p.shift_until = 0.0
            p.shifting_until = 0.0
            if p.brain:
                p.brain.path = []
                p.brain.goal_kind = "idle"
                p.brain.pause_until = 0.0

    def start_match(self) -> str | None:
        # Remove old bots & fill cleanly up to total_players with named Smart Bots!
        self.players = [p for p in self.players if not p.is_bot]
        if not self.players:
            return "Need at least 1 human player."

        target_n = max(len(self.players), min(10, int(self.config["total_players"])))
        if target_n < 4:
            target_n = 4
        used_names = {p.name.lower() for p in self.players}
        # Ensure any explicitly chosen bot names (e.g. "bot:Luna") spawn first!
        pick1 = str(self.config.get("impostor_pick", "random"))
        pick2 = str(self.config.get("impostor_pick_2", "random"))
        forced_bot_names: list[str] = []
        for pk in (pick1, pick2):
            if pk.startswith("bot:"):
                bn = pk[4:].strip()
                if bn and bn.lower() not in used_names and bn not in forced_bot_names:
                    forced_bot_names.append(bn)

        # Spawn bots respecting custom pre-match color->name overrides (scaled to exact bot count)!
        used_colors = {p.color for p in self.players}
        custom_roster = [
            item for item in (self.config.get("bot_roster") or [])
            if isinstance(item, dict) and item.get("color") not in used_colors
        ]
        rest_pool = [n for n in BOT_NAMES if n.lower() not in used_names and n not in forced_bot_names]
        random.shuffle(rest_pool)
        bot_pool = forced_bot_names + rest_pool
        bi = 0
        ci = 0
        while len(self.players) < target_n:
            pref_col = None
            bname = ""
            while ci < len(custom_roster):
                entry = custom_roster[ci]
                ci += 1
                if entry["color"] in used_colors:
                    continue
                pref_col = entry["color"]
                cand_nm = (entry.get("name") or "").strip()[:16]
                if cand_nm and cand_nm.lower() not in used_names:
                    bname = cand_nm
                break
            if not bname:
                while bi < len(bot_pool) and bot_pool[bi].lower() in used_names:
                    bi += 1
                bname = bot_pool[bi] if bi < len(bot_pool) else f"Bot {bi + 1}"
                bi += 1
            used_names.add(bname.lower())
            added = self.add_player(bname, color=pref_col, is_bot=True)
            if added:
                used_colors.add(added.color)

        # Assign Impostor(s) respecting fair Among Us ratios (2 Impostors needs 7+ players!)
        want_imps = min(int(self.config["impostor_count"]), 2 if len(self.players) >= 7 else 1)
        chosen_imps: list[AmongUsPlayer] = []
        host = self.get_player(self.host_id)

        def _resolve_pick(pk: str) -> AmongUsPlayer | None:
            if pk in ("random", "host_crew"):
                return None
            if pk == "host_imp":
                return host
            if pk.startswith("bot:"):
                bn = pk[4:].strip().lower()
                return next((pl for pl in self.players if pl.is_bot and pl.name.lower() == bn), None)
            return self.get_player(pk)

        p1 = _resolve_pick(pick1)
        if p1 and p1 not in chosen_imps:
            chosen_imps.append(p1)
        if want_imps >= 2:
            p2 = _resolve_pick(pick2)
            if p2 and p2 not in chosen_imps:
                chosen_imps.append(p2)

        pool = [p for p in self.players if p not in chosen_imps]
        if (pick1 == "host_crew" or pick2 == "host_crew") and host and host in pool and len(pool) > (want_imps - len(chosen_imps)):
            pool.remove(host)
        random.shuffle(pool)
        while len(chosen_imps) < want_imps and pool:
            chosen_imps.append(pool.pop())
        imp_ids = {p.id for p in chosen_imps}

        # Pick 1-2 shared Common tasks (Card Swipe / Fix Wiring)
        common_ids = random.sample(["swipe_card", "fix_wiring"], k=min(2, max(1, int(self.config["num_tasks"]) // 3)))
        now = self.now()
        self.started_at = now
        self.bodies = []
        self.shift_evidence = []
        self.sabotage = None
        self.closed_doors = {}
        self.door_cds = {}
        self.meeting = None
        self.ejection = None
        self.winner = None
        self.win_reason = ""
        self.events = []

        imp_bot_idx = 0
        for p in self.players:
            p.role = "impostor" if p.id in imp_ids else "crewmate"
            p.alive = True
            p.emergencies_left = 1
            p.tasks = _build_tasks_for_player(int(self.config["num_tasks"]), common_ids)
            base_cd = max(18.0, float(self.config["kill_cooldown"]) * 0.85)
            # Stagger bot impostors so 2 impostor bots don't double-kill & trigger instant report spam!
            bot_stagger = (6.0 + imp_bot_idx * 10.0) if (p.is_bot and p.role == "impostor") else 0.0
            if p.is_bot and p.role == "impostor":
                imp_bot_idx += 1
            p.kill_cd_until = now + 3.2 + base_cd + bot_stagger
            p.shift_cd_until = now + 3.2 + 12.0 + bot_stagger * 0.5
            p.shifted_as_id = None
            p.shift_until = 0.0
            p.shifting_until = 0.0
            p.in_vent = None
            p.watching_cams = False
            p.visual_task_active = None
            if p.is_bot:
                p.brain = BotBrain()

        self._spawn_circle_in_cafeteria()
        self.sabotage_cd_until = now + 14.0
        self.emergency_cd_until = now + 18.0
        self.phase = "intro"
        self.phase_until = now + 3.2
        self._push_event("match_start")
        return None

    def return_to_lobby(self):
        self.phase = "lobby"
        self.players = [p for p in self.players if not p.is_bot]
        self.bodies = []
        self.shift_evidence = []
        self.sabotage = None
        self.closed_doors = {}
        self.meeting = None
        self.ejection = None
        self.winner = None
        for p in self.players:
            p.alive = True
            p.role = "crewmate"
            p.shifted_as_id = None
            p.in_vent = None
            p.watching_cams = False

    def try_move_player(self, p: AmongUsPlayer, nx: float, ny: float, now: float) -> bool:
        if p.in_vent:
            return False
        closed = self.closed_door_rooms(now) if p.alive else set()
        if not p.alive:
            # Ghosts float smoothly anywhere inside the Grand Skeld bounds!
            p.x = max(120.0, min(4440.0, nx))
            p.y = max(120.0, min(2580.0, ny))
            return True

        dx = nx - p.x
        dy = ny - p.y
        if abs(dx) > 0.2:
            p.facing = 1 if dx > 0 else -1

        moved = False
        if is_point_walkable(nx, p.y, closed):
            p.x = nx
            moved = True
        if is_point_walkable(p.x, ny, closed):
            p.y = ny
            moved = True
        return moved

    def handle_human_move(self, pid: str, data: dict[str, Any]):
        if self.phase != "playing":
            return
        p = self.get_player(pid)
        if not p or p.in_vent:
            return
        now = self.now()
        try:
            tx = float(data.get("x", p.x))
            ty = float(data.get("y", p.y))
        except (TypeError, ValueError):
            return
        # Clamp per-packet step gently so client moves smoothly with zero rubber-banding!
        dist = math.hypot(tx - p.x, ty - p.y)
        if dist > 180.0:
            tx = p.x + ((tx - p.x) / dist) * 180.0
            ty = p.y + ((ty - p.y) / dist) * 180.0
        if "facing" in data:
            p.facing = -1 if int(data["facing"]) < 0 else 1
        self.try_move_player(p, tx, ty, now)
        if "vx" in data:
            p.vx = float(data.get("vx", 0.0))
        if "vy" in data:
            p.vy = float(data.get("vy", 0.0))

    # =========================================================================
    # TASKS (Singular, Multi-Stage & Visual Tasks!)
    # =========================================================================
    def set_visual_task(self, pid: str, active_kind: str | None):
        p = self.get_player(pid)
        if not p or not p.alive or p.role != "crewmate":
            return
        p.visual_task_active = active_kind if self.config.get("visual_tasks", True) else None

    def complete_task_step(self, pid: str, task_idx: int) -> str | None:
        if self.phase != "playing":
            return "Not playing."
        p = self.get_player(pid)
        if not p or p.role != "crewmate":
            return "Impostors cannot complete tasks."
        if task_idx < 0 or task_idx >= len(p.tasks):
            return "Invalid task."
        t = p.tasks[task_idx]
        if t["done"]:
            return None
        st = t["steps"][t["step_idx"]]
        if math.hypot(st["x"] - p.x, st["y"] - p.y) > 190.0:
            return "Move closer to the task panel."
        p.visual_task_active = None
        t["step_idx"] += 1
        if t["step_idx"] >= len(t["steps"]):
            t["done"] = True
            self._push_event("task_done", pid=p.id, title=t["title"])
        else:
            self._push_event("task_step", pid=p.id, title=t["title"])
        self._check_win_conditions()
        return None

    def complete_bot_task_step(self, bot: AmongUsPlayer, task_idx: int):
        if bot.role != "crewmate" or task_idx < 0 or task_idx >= len(bot.tasks):
            return
        t = bot.tasks[task_idx]
        if t["done"]:
            return
        t["step_idx"] += 1
        if t["step_idx"] >= len(t["steps"]):
            t["done"] = True
        self._check_win_conditions()

    def task_progress(self) -> tuple[int, int]:
        done = 0
        total = 0
        for p in self.players:
            if p.role != "crewmate":
                continue
            for t in p.tasks:
                total += len(t["steps"])
                done += len(t["steps"]) if t["done"] else t["step_idx"]
        return done, max(1, total)

    # =========================================================================
    # IMPOSTOR ACTIONS: KILL, VENTS, SHAPESHIFTING, SABOTAGE & BLAST DOORS!
    # =========================================================================
    def attempt_kill(self, pid: str, target_id: str | None = None) -> str | None:
        if self.phase != "playing":
            return "Not playing."
        imp = self.get_player(pid)
        if not imp or not imp.alive or imp.role != "impostor" or imp.in_vent:
            return "Cannot kill right now."
        now = self.now()
        if now < imp.kill_cd_until:
            return f"Kill on cooldown ({int(math.ceil(imp.kill_cd_until - now))}s)."

        kill_r = {"short": 115.0, "medium": 150.0, "long": 190.0}.get(self.config["kill_distance"], 150.0)
        closed = self.closed_door_rooms(now)
        prey = None
        if target_id:
            cand = self.get_player(target_id)
            if cand and cand.alive and cand.role == "crewmate" and math.hypot(cand.x - imp.x, cand.y - imp.y) <= kill_r:
                if has_line_of_sight(imp.x, imp.y, cand.x, cand.y, closed):
                    prey = cand
        if not prey:
            cands = [
                p for p in self.players
                if p.alive and p.role == "crewmate" and math.hypot(p.x - imp.x, p.y - imp.y) <= kill_r
                and has_line_of_sight(imp.x, imp.y, p.x, p.y, closed)
            ]
            if cands:
                prey = min(cands, key=lambda o: math.hypot(o.x - imp.x, o.y - imp.y))
        if not prey:
            return "No Crewmate in kill range!"

        self.execute_kill(imp, prey, now)
        return None

    def execute_kill(self, imp: AmongUsPlayer, prey: AmongUsPlayer, now: float):
        prey.alive = False
        prey.watching_cams = False
        prey.visual_task_active = None
        # Lunge impostor cleanly onto victim's spot (classic Among Us kill snap!)
        imp.x = prey.x
        imp.y = prey.y
        living_imps = sum(1 for p in self.players if p.alive and p.role == "impostor")
        # In 2-Impostor mode (while both live), add +5s kill CD balance so 2 Imps can't steamroll effortlessly!
        two_imp_tax = 5.0 if living_imps >= 2 else 0.0
        imp.kill_cd_until = now + float(self.config["kill_cooldown"]) + two_imp_tax

        body = {
            "id": f"body_{self._uid()}",
            "victim_id": prey.id,
            "victim_name": prey.name,
            "color": prey.color,
            "x": round(prey.x, 1),
            "y": round(prey.y, 1),
            "room": get_room_at(prey.x, prey.y),
            "ts": now,
            "reported": False,
        }
        self.bodies.append(body)
        self._push_event("kill", victim_id=prey.id, x=body["x"], y=body["y"], room=body["room"])
        notify_bots_of_event(self, imp, "kill", prey.x, prey.y, extra=prey.name)
        self._check_win_conditions()

    def trigger_shapeshift(self, imp: AmongUsPlayer, target_id: str | None, now: float) -> str | None:
        if not self.config.get("shapeshifter_enabled", True):
            return "Shapeshifter is disabled."
        if not imp.alive or imp.role != "impostor" or imp.in_vent:
            return "Cannot shapeshift right now."
        if not target_id:
            # Unshift back to true form!
            if imp.shifted_as_id:
                imp.shifted_as_id = None
                imp.shift_until = 0.0
                imp.shifting_until = now + 0.9
                imp.shift_cd_until = now + float(self.config["shift_cooldown"])
                self._push_event("shift", pid=imp.id, x=round(imp.x, 1), y=round(imp.y, 1), color=imp.color)
                notify_bots_of_event(self, imp, "shift", imp.x, imp.y)
            return None

        if now < imp.shift_cd_until:
            return f"Shapeshift on cooldown ({int(math.ceil(imp.shift_cd_until - now))}s)."
        target = self.get_player(target_id)
        if not target or target.id == imp.id or not target.alive:
            return "Invalid disguise target."

        imp.shifted_as_id = target.id
        imp.shift_until = now + float(self.config["shift_duration"])
        imp.shifting_until = now + 1.05
        self.shift_evidence.append({
            "id": f"ev_{self._uid()}",
            "color": imp.color,
            "x": round(imp.x, 1),
            "y": round(imp.y, 1),
            "expires_at": now + 14.0,
        })
        self._push_event("shift", pid=imp.id, x=round(imp.x, 1), y=round(imp.y, 1), color=target.color)
        notify_bots_of_event(self, imp, "shift", imp.x, imp.y)
        return None

    def handle_vent(self, pid: str, op: str, target_vent_id: str | None = None) -> str | None:
        if self.phase != "playing":
            return "Not playing."
        imp = self.get_player(pid)
        if not imp or not imp.alive or imp.role != "impostor":
            return "Only Impostors can vent!"
        now = self.now()

        if op == "enter":
            if imp.in_vent:
                return None
            near = min(VENTS, key=lambda v: math.hypot(v["x"] - imp.x, v["y"] - imp.y))
            if math.hypot(near["x"] - imp.x, near["y"] - imp.y) > 105.0:
                return "Move closer to a vent."
            imp.in_vent = near["id"]
            imp.x, imp.y = near["x"], near["y"]
            self._push_event("vent", vent_id=near["id"], x=near["x"], y=near["y"])
            notify_bots_of_event(self, imp, "vent", near["x"], near["y"])
            return None

        if op == "move":
            if not imp.in_vent or not target_vent_id:
                return "Not in a vent."
            cur = VENT_BY_ID.get(imp.in_vent)
            if not cur or target_vent_id not in cur["links"]:
                return "Vent not connected."
            dest = VENT_BY_ID[target_vent_id]
            imp.in_vent = dest["id"]
            imp.x, imp.y = dest["x"], dest["y"]
            return None

        if op == "exit":
            if not imp.in_vent:
                return None
            vid = imp.in_vent
            v = VENT_BY_ID.get(vid)
            imp.in_vent = None
            if v:
                self._push_event("vent", vent_id=vid, x=v["x"], y=v["y"])
                notify_bots_of_event(self, imp, "vent", v["x"], v["y"])
            return None
        return "Unknown vent op."

    def bot_enter_vent(self, bot: AmongUsPlayer, vent_id: str, now: float):
        v = VENT_BY_ID.get(vent_id)
        if not v:
            return
        bot.in_vent = vent_id
        bot.x, bot.y = v["x"], v["y"]
        self._push_event("vent", vent_id=vent_id, x=v["x"], y=v["y"])
        notify_bots_of_event(self, bot, "vent", v["x"], v["y"])

    def bot_vent_move_and_exit(self, bot: AmongUsPlayer, target_vid: str, now: float):
        v = VENT_BY_ID.get(target_vid)
        if not v:
            bot.in_vent = None
            return
        bot.x, bot.y = v["x"], v["y"]
        bot.in_vent = None
        self._push_event("vent", vent_id=target_vid, x=v["x"], y=v["y"])
        notify_bots_of_event(self, bot, "vent", v["x"], v["y"])

    def trigger_sabotage(self, actor: AmongUsPlayer, kind: str, now: float) -> str | None:
        if self.phase != "playing" or actor.role != "impostor":
            return "Only Impostors can sabotage."
        if kind not in ("reactor", "o2", "lights"):
            return "Invalid sabotage."
        if self.sabotage is not None:
            return "A sabotage is already active!"
        if now < self.sabotage_cd_until:
            return f"Sabotage cooldown ({int(math.ceil(self.sabotage_cd_until - now))}s)."

        if kind == "reactor":
            self.sabotage = {"kind": "reactor", "ends_at": now + 46.0, "held_by": {}, "fixed_ids": []}
        elif kind == "o2":
            code = "".join(str(random.randint(0, 9)) for _ in range(5))
            self.sabotage = {"kind": "o2", "ends_at": now + 46.0, "code": code, "fixed_ids": []}
        elif kind == "lights":
            # 5 switches: random mix with at least 2 OFF so player has to flip them!
            switches = [random.choice([0, 1]) for _ in range(5)]
            if sum(switches) >= 4:
                switches[0] = 0
                switches[3] = 0
            self.sabotage = {"kind": "lights", "ends_at": 0.0, "switches": switches, "fixed_ids": []}

        self._push_event("sabotage", sab_kind=kind)
        return None

    def trigger_close_doors(self, actor: AmongUsPlayer, room_name: str, now: float) -> str | None:
        if self.phase != "playing" or actor.role != "impostor":
            return "Only Impostors can close doors."
        if room_name not in DOOR_GROUPS:
            return "Invalid door room."
        if now < self.door_cds.get(room_name, 0.0):
            return f"{room_name} doors on cooldown."
        self.closed_doors[room_name] = now + 10.0
        self.door_cds[room_name] = now + 22.0
        self._push_event("doors_closed", room=room_name)
        return None

    def fix_sabotage_station(self, actor: AmongUsPlayer, station_id: str, extra: dict[str, Any] | None = None) -> str | None:
        if self.phase != "playing" or not self.sabotage or not actor.alive:
            return None
        sab = self.sabotage
        now = self.now()
        if sab["kind"] == "lights" and station_id == "sab_lights":
            if extra and "switch_idx" in extra:
                idx = int(extra["switch_idx"])
                if 0 <= idx < 5:
                    sab["switches"][idx] = 0 if sab["switches"][idx] else 1
                if all(v == 1 for v in sab["switches"]):
                    self.sabotage = None
                    self.sabotage_cd_until = now + 22.0
                    self._push_event("sabotage_fixed", sab_kind="lights")
            else:
                # Bot or quick-fix completes lights!
                self.sabotage = None
                self.sabotage_cd_until = now + 22.0
                self._push_event("sabotage_fixed", sab_kind="lights")
            return None

        if sab["kind"] == "o2":
            if station_id in ("sab_o2_main", "sab_o2_admin") and station_id not in sab["fixed_ids"]:
                sab["fixed_ids"].append(station_id)
                self._push_event("sabotage_step", sab_kind="o2", station_id=station_id)
                if len(sab["fixed_ids"]) >= 2:
                    self.sabotage = None
                    self.sabotage_cd_until = now + 24.0
                    self._push_event("sabotage_fixed", sab_kind="o2")
            return None

        if sab["kind"] == "reactor":
            if station_id in ("sab_reac_top", "sab_reac_bot"):
                sab["held_by"][station_id] = actor.id
                if sab["held_by"].get("sab_reac_top") and sab["held_by"].get("sab_reac_bot"):
                    if sab["held_by"]["sab_reac_top"] != sab["held_by"]["sab_reac_bot"]:
                        self.sabotage = None
                        self.sabotage_cd_until = now + 24.0
                        self._push_event("sabotage_fixed", sab_kind="reactor")
            return None
        return None

    # =========================================================================
    # MEETINGS, CHAT, VOTING & EJECTION!
    # =========================================================================
    def attempt_report_or_emergency(self, pid: str, emergency: bool = False) -> str | None:
        if self.phase != "playing":
            return "Not playing."
        p = self.get_player(pid)
        if not p or not p.alive or p.in_vent:
            return "Cannot call meeting right now."
        now = self.now()

        if not emergency:
            unreported = [b for b in self.bodies if not b.get("reported")]
            if not unreported:
                return "No dead body nearby."
            near = min(unreported, key=lambda b: math.hypot(b["x"] - p.x, b["y"] - p.y))
            if math.hypot(near["x"] - p.x, near["y"] - p.y) > 175.0:
                return "Move closer to the body to report."
            self.start_meeting(p, body=near)
            return None

        # Emergency Button in Cafeteria
        if math.hypot(EMERGENCY_BUTTON["x"] - p.x, EMERGENCY_BUTTON["y"] - p.y) > 195.0:
            return "Walk to the Cafeteria Emergency Table!"
        if self.sabotage is not None:
            return "Cannot call Emergency Meeting during an active Sabotage!"
        if p.emergencies_left <= 0:
            return "No emergency meetings remaining."
        if now < self.emergency_cd_until:
            return f"Emergency cooldown ({int(math.ceil(self.emergency_cd_until - now))}s)."
        p.emergencies_left -= 1
        self.start_meeting(p, body=None)
        return None

    def start_meeting(self, reporter: AmongUsPlayer, body: dict[str, Any] | None = None):
        now = self.now()
        if body:
            body["reported"] = True
        # Snapshot EVERY player's exact pre-meeting position so players can open the map during Discussion/Voting
        # and see exactly where they last were!
        last_positions = {
            p.id: {"x": round(p.x, 1), "y": round(p.y, 1), "room": get_room_at(p.x, p.y)}
            for p in self.players
        }
        # Clear active sabotages, closed doors, shapeshifts & vents cleanly!
        self.sabotage = None
        self.closed_doors = {}
        self.bodies = []
        self.shift_evidence = []
        self._spawn_circle_in_cafeteria()

        disc_s = int(self.config["discussion_time"])
        vote_s = int(self.config["voting_time"])
        self.phase = "meeting"
        self.meeting = {
            "kind": "body" if body else "emergency",
            "reporter_id": reporter.id,
            "reporter_name": reporter.name,
            "reporter_color": reporter.color,
            "victim_id": body["victim_id"] if body else None,
            "victim_name": body["victim_name"] if body else None,
            "victim_color": body["color"] if body else None,
            "body_room": body["room"] if body else None,
            "last_positions": last_positions,
            "started_at": now,
            "voting_starts_at": now + disc_s,
            "ends_at": now + disc_s + vote_s,
            "votes": {},       # voter_id -> target_id | "skip"
            "chat": [],
            "accused_ids": set(),
            "tallied": False,
        }
        self._push_event("meeting_start", meet_kind=self.meeting["kind"], reporter=reporter.name, room=body["room"] if body else "Cafeteria")
        init_bots_for_meeting(self, now)
        if reporter.is_bot and self._on_meeting_llm_hook and self.has_live_llm():
            try:
                self._on_meeting_llm_hook(self, None, "")
            except Exception:
                pass

    def post_chat(
        self,
        speaker: AmongUsPlayer,
        text: str,
        from_ai: bool = False,
        reply_to_id: int | None = None,
        reply_to_bot_id: str | None = None,
    ) -> str | None:
        if self.phase != "meeting" or not self.meeting:
            return "Chat is open during meetings."
        clean = text.strip()[:180]
        if not clean:
            return None

        reply_to: dict[str, Any] | None = None
        if reply_to_id is not None:
            orig = next((c for c in reversed(self.meeting["chat"]) if c.get("id") == reply_to_id), None)
            if orig:
                reply_to = {
                    "msg_id": orig["id"],
                    "sender_id": orig["sender_id"],
                    "sender_name": orig["sender_name"],
                    "color": orig["color"],
                    "text": orig["text"][:100],
                    "text_en": (orig.get("text_en") or orig["text"])[:100],
                    "text_zh": (orig.get("text_zh") or orig["text"])[:100],
                }
        elif reply_to_bot_id:
            target_p = self.get_player(str(reply_to_bot_id))
            if target_p and target_p.id != speaker.id:
                last_from = next((c for c in reversed(self.meeting["chat"]) if c.get("sender_id") == target_p.id), None)
                reply_to = {
                    "msg_id": last_from["id"] if last_from else None,
                    "sender_id": target_p.id,
                    "sender_name": target_p.name,
                    "color": target_p.color,
                    "text": (last_from["text"][:100] if last_from else ""),
                    "text_en": ((last_from.get("text_en") or last_from["text"])[:100] if last_from else ""),
                    "text_zh": ((last_from.get("text_zh") or last_from["text"])[:100] if last_from else ""),
                }

        biling = build_bilingual_chat_fields(clean)
        msg = {
            "id": self._uid(),
            "sender_id": speaker.id,
            "sender_name": speaker.name,
            "color": speaker.color,
            "alive": speaker.alive,
            "text": biling["text"],
            "text_en": biling["text_en"],
            "text_zh": biling["text_zh"],
            "src_lang": biling["src_lang"],
            "translated": False,
            "reply_to": reply_to,
        }
        self.meeting["chat"].append(msg)
        self.meeting["last_chat_at"] = self.now()
        if not speaker.is_bot:
            self.meeting["last_human_chat_at"] = self.now()
        if len(self.meeting["chat"]) > 60:
            self.meeting["chat"] = self.meeting["chat"][-60:]
        if self._on_chat_hook:
            try:
                self._on_chat_hook(self, msg)
            except Exception:
                pass
        if speaker.alive:
            if self._on_meeting_llm_hook and self.has_live_llm():
                # In Live LLM mode, NEVER let hardcoded built-in scripts hijack bot replies!
                if not from_ai:
                    try:
                        self._on_meeting_llm_hook(self, speaker, clean, reply_to=reply_to)
                    except Exception as exc:
                        if self.meeting:
                            self.meeting["llm_last_error"] = str(exc)[:120]
            else:
                on_chat_message(self, speaker, clean, self.now(), reply_to=reply_to)
        return None

    def cast_vote(self, voter: AmongUsPlayer, target_id: str) -> str | None:
        if self.phase != "meeting" or not self.meeting:
            return "Not in a meeting."
        if not voter.alive:
            return "Ghosts cannot vote."
        now = self.now()
        if now < self.meeting["voting_starts_at"]:
            return "Wait for Discussion Time to end!"
        if voter.id in self.meeting["votes"]:
            return None
        if target_id != "skip":
            t = self.get_player(target_id)
            if not t or not t.alive:
                return "Invalid vote target."
        self.meeting["votes"][voter.id] = target_id
        self._push_event("vote_cast", voter_id=voter.id)

        # If ALL living players have voted, shorten remaining timer to 1.1s for crisp instant transition!
        living_ids = {p.id for p in self.players if p.alive}
        if living_ids.issubset(set(self.meeting["votes"].keys())):
            self.meeting["ends_at"] = min(self.meeting["ends_at"], now + 1.1)
        return None

    def _finish_meeting(self, now: float):
        m = self.meeting
        if not m or m.get("tallied"):
            return
        m["tallied"] = True
        votes: dict[str, str] = m["votes"]
        counts: dict[str, int] = {}
        for _, target in votes.items():
            counts[target] = counts.get(target, 0) + 1

        zh = self.config.get("lang") == "zh"
        ejected: AmongUsPlayer | None = None
        reason = "无人被放逐。（跳过投票）" if zh else "No one was ejected. (Skipped)"
        if counts:
            ordered = sorted(counts.items(), key=lambda kv: -kv[1])
            top_target, top_cnt = ordered[0]
            tied = len(ordered) > 1 and ordered[1][1] == top_cnt
            if tied:
                reason = "无人被放逐。（平票）" if zh else "No one was ejected. (Tie)"
            elif top_target == "skip":
                reason = "无人被放逐。（跳过投票）" if zh else "No one was ejected. (Skipped)"
            else:
                ejected = self.get_player(top_target)
                if ejected:
                    ejected.alive = False
                    if self.config.get("confirm_ejects", True):
                        was_imp = ejected.role == "impostor"
                        rem_imps = sum(1 for p in self.players if p.alive and p.role == "impostor")
                        if zh:
                            tag = "是内鬼" if was_imp else "不是内鬼"
                            reason = f"{ejected.name} {tag}。（还剩 {rem_imps} 名内鬼）"
                        else:
                            tag = "An Impostor" if was_imp else "not An Impostor"
                            reason = f"{ejected.name} was {tag}. ({rem_imps} Impostor{'s' if rem_imps != 1 else ''} remain{'s' if rem_imps == 1 else ''})"
                    else:
                        reason = f"{ejected.name} 被放逐出飞船。" if zh else f"{ejected.name} was ejected."

        self.ejection = {
            "ejected_id": ejected.id if ejected else None,
            "ejected_name": ejected.name if ejected else None,
            "ejected_color": ejected.color if ejected else None,
            "was_impostor": bool(ejected and ejected.role == "impostor"),
            "text": reason,
            "vote_counts": counts,
            "votes": dict(votes),
        }
        self.phase = "ejecting"
        self.phase_until = now + 3.8
        self._push_event("eject", text=reason, ejected=ejected.name if ejected else None)

    def _check_win_conditions(self) -> bool:
        if self.phase in ("lobby", "gameover"):
            return False
        living_imps = [p for p in self.players if p.alive and p.role == "impostor"]
        living_crew = [p for p in self.players if p.alive and p.role == "crewmate"]
        done, total = self.task_progress()

        zh = self.config.get("lang") == "zh"
        if len(living_imps) == 0:
            self.phase = "gameover"
            self.winner = "crewmates"
            self.win_reason = "所有内鬼已被放逐！" if zh else "All Impostors were ejected!"
            self._push_event("gameover", winner="crewmates")
            return True
        if done >= total and total > 0:
            self.phase = "gameover"
            self.winner = "crewmates"
            self.win_reason = "船员完成了骷髅飞船的所有任务！" if zh else "Crewmates completed every single task on The Skeld!"
            self._push_event("gameover", winner="crewmates")
            return True
        # Strict Majority / Last Man Standing win rule:
        #   - 2v2 does NOT end the game! Impostors must reach 2v1 (2 > 1).
        #   - 1v1 is Last Man Standing! Impostor must eliminate the final Crewmate (1 > 0).
        if len(living_imps) > len(living_crew):
            self.phase = "gameover"
            self.winner = "impostors"
            if len(living_crew) == 0:
                self.win_reason = "最后一名船员倒下 — 内鬼赢得最终胜利！" if zh else "Last man standing — Impostors eliminated the final Crewmate!"
            else:
                self.win_reason = (
                    f"内鬼人数压倒了剩余船员 ({len(living_imps)} 比 {len(living_crew)})！"
                    if zh else
                    f"Impostors outnumbered the remaining Crewmates ({len(living_imps)} vs {len(living_crew)})!"
                )
            self._push_event("gameover", winner="impostors")
            return True
        return False

    # =========================================================================
    # MAIN SERVER TICK (~10 Hz)
    # =========================================================================
    def tick(self, dt: float) -> bool:
        """Advance game simulation; returns True when a full state broadcast is needed."""
        now = self.now()
        major = False

        if self.phase == "intro":
            if now >= self.phase_until:
                self.phase = "playing"
                major = True
            return major

        if self.phase == "ejecting":
            if now >= self.phase_until:
                if not self._check_win_conditions():
                    self.phase = "playing"
                    self.meeting = None
                    self.ejection = None
                    self.emergency_cd_until = now + 18.0
                    self.sabotage_cd_until = now + 12.0
                    living_imps = sum(1 for p in self.players if p.alive and p.role == "impostor")
                    two_imp_tax = 5.0 if living_imps >= 2 else 0.0
                    imp_bot_idx = 0
                    for p in self.players:
                        if p.brain:
                            p.brain.round_together_sec.clear()
                            p.brain.buddy_time.clear()
                        if p.role == "impostor":
                            bot_stagger = (5.0 + imp_bot_idx * 9.0) if p.is_bot else 0.0
                            if p.is_bot:
                                imp_bot_idx += 1
                            p.kill_cd_until = now + float(self.config["kill_cooldown"]) + two_imp_tax + bot_stagger
                            p.shift_cd_until = now + 12.0 + bot_stagger * 0.5
                major = True
            return major

        if self.phase == "meeting":
            if tick_bots_in_meeting(self, now):
                major = True
            if self.meeting and now >= self.meeting["ends_at"]:
                self._finish_meeting(now)
                major = True
            return major

        if self.phase != "playing":
            return False

        # 1. Expire closed doors & shapeshift skin evidence & timed shapeshifts
        expired_doors = [r for r, until in self.closed_doors.items() if now >= until]
        if expired_doors:
            for r in expired_doors:
                self.closed_doors.pop(r, None)
            major = True

        if self.shift_evidence:
            prev_len = len(self.shift_evidence)
            self.shift_evidence = [e for e in self.shift_evidence if now < e["expires_at"]]
            if len(self.shift_evidence) != prev_len:
                major = True

        for p in self.players:
            if p.shifted_as_id and p.shift_until > 0 and now >= p.shift_until:
                p.shifted_as_id = None
                p.shift_until = 0.0
                p.shifting_until = now + 0.9
                p.shift_cd_until = now + float(self.config["shift_cooldown"])
                self._push_event("shift", pid=p.id, x=round(p.x, 1), y=round(p.y, 1), color=p.color)
                notify_bots_of_event(self, p, "shift", p.x, p.y)
                major = True

        # 2. Sabotage timers & continuous Reactor 2-player scanner check!
        if self.sabotage:
            sab = self.sabotage
            if sab["kind"] in ("reactor", "o2") and now >= sab["ends_at"]:
                self.phase = "gameover"
                self.winner = "impostors"
                self.win_reason = "Reactor Meltdown!" if sab["kind"] == "reactor" else "Oxygen Depleted!"
                self._push_event("gameover", winner="impostors")
                return True
            if sab["kind"] == "reactor":
                # Auto-detect living players standing right on Upper & Lower Reactor scanners!
                held: dict[str, str] = {}
                for st in SABOTAGE_STATIONS["reactor"]:
                    for p in self.players:
                        if p.alive and not p.in_vent and math.hypot(p.x - st["x"], p.y - st["y"]) <= 88.0:
                            held[st["id"]] = p.id
                            break
                sab["held_by"] = held
                if held.get("sab_reac_top") and held.get("sab_reac_bot") and held["sab_reac_top"] != held["sab_reac_bot"]:
                    self.sabotage = None
                    self.sabotage_cd_until = now + 24.0
                    self._push_event("sabotage_fixed", sab_kind="reactor")
                    major = True

        # 3. Tick all living AI bots!
        for p in self.players:
            if p.is_bot and p.alive:
                tick_bot_gameplay(self, p, dt, now)
                if self.phase != "playing":
                    return True

        return major

    # =========================================================================
    # PRIVACY-SAFE SNAPSHOTS (Shapeshifters look 100% identical to target!)
    # =========================================================================
    def _serialize_player_for(self, p: AmongUsPlayer, viewer: AmongUsPlayer | None, now: float) -> dict[str, Any]:
        is_viewer_imp = bool(viewer and viewer.role == "impostor")
        reveal_all = self.phase in ("gameover", "lobby") or (viewer is not None and not viewer.alive)
        # During gameplay, crewmates see the SHAPESHIFTED identity!
        disguised = bool(p.shifted_as_id and self.phase == "playing")
        disp_target = self.get_player(p.shifted_as_id) if disguised else p
        if not disp_target:
            disp_target = p

        # Crewmates only see display name/color; Impostors see true teammate + small disguise tag!
        show_color = disp_target.color if disguised else p.color
        show_name = disp_target.name if disguised else p.name
        return {
            "id": p.id,
            "name": show_name,
            "true_name": p.name if (is_viewer_imp or reveal_all or (viewer and p.id == viewer.id)) else show_name,
            "color": show_color,
            "true_color": p.color if (is_viewer_imp or reveal_all or (viewer and p.id == viewer.id)) else show_color,
            "is_bot": p.is_bot,
            "alive": p.alive,
            "role": p.role if (reveal_all or (viewer and p.id == viewer.id) or (is_viewer_imp and p.role == "impostor")) else "crewmate",
            "x": round(p.x, 1),
            "y": round(p.y, 1),
            "vx": round(p.vx, 1),
            "vy": round(p.vy, 1),
            "facing": p.facing,
            "in_vent": p.in_vent if (is_viewer_imp or reveal_all or (viewer and p.id == viewer.id)) else (bool(p.in_vent)),
            "watching_cams": p.watching_cams,
            "visual_task": p.visual_task_active,
            "shifting": p.shifting_until > now,
            "shifted": disguised if (is_viewer_imp or reveal_all or (viewer and p.id == viewer.id)) else False,
        }

    def admin_room_counts(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for p in self.players:
            if not p.alive:
                continue
            r = get_room_at(p.x, p.y)
            if not r.endswith("Hall"):
                counts[r] = counts.get(r, 0) + 1
        for b in self.bodies:
            r = b["room"]
            if not r.endswith("Hall"):
                counts[r] = counts.get(r, 0) + 1
        return counts

    def pos_snapshot_for(self, viewer_id: str) -> dict[str, Any]:
        now = self.now()
        viewer = self.get_player(viewer_id)
        sab_info = None
        if self.sabotage:
            sab = self.sabotage
            sab_info = {
                "kind": sab["kind"],
                "time_left": round(max(0.0, sab["ends_at"] - now), 1) if sab["ends_at"] > 0 else 0.0,
                "fixed_ids": list(sab.get("fixed_ids", [])),
                "held_count": len(sab.get("held_by", {})) if sab["kind"] == "reactor" else 0,
                "switches": list(sab.get("switches", [])) if sab["kind"] == "lights" else None,
                "code": sab.get("code") if sab["kind"] == "o2" else None,
            }
        done, total = self.task_progress()
        return {
            "type": "au_pos",
            "phase": self.phase,
            "players": [self._serialize_player_for(p, viewer, now) for p in self.players],
            "bodies": self.bodies,
            "shift_evidence": self.shift_evidence,
            "closed_doors": {r: round(max(0.0, t - now), 1) for r, t in self.closed_doors.items() if t > now},
            "door_cds": {r: round(max(0.0, t - now), 1) for r, t in self.door_cds.items() if t > now},
            "sabotage": sab_info,
            "sabotage_cd": round(max(0.0, self.sabotage_cd_until - now), 1),
            "cams_active": self.any_cam_active(),
            "admin_counts": self.admin_room_counts(),
            "task_done": done,
            "task_total": total,
            "my_kill_cd": round(max(0.0, viewer.kill_cd_until - now), 1) if viewer else 0.0,
            "my_shift_cd": round(max(0.0, viewer.shift_cd_until - now), 1) if viewer else 0.0,
            "my_shift_left": round(max(0.0, viewer.shift_until - now), 1) if (viewer and viewer.shifted_as_id) else 0.0,
            "my_emerg_cd": round(max(0.0, self.emergency_cd_until - now), 1),
            "meeting_time_left": round(max(0.0, self.meeting["ends_at"] - now), 1) if self.meeting else 0.0,
            "voting_open": bool(self.meeting and now >= self.meeting["voting_starts_at"]),
            "discussion_left": round(max(0.0, self.meeting["voting_starts_at"] - now), 1) if self.meeting else 0.0,
            "votes_count": len(self.meeting["votes"]) if self.meeting else 0,
            "chat_count": len(self.meeting["chat"]) if self.meeting else 0,
            "typing_bot": (
                {"name": self.meeting["typing_lock"]["bot_name"], "color": self.meeting["typing_lock"]["color"]}
                if (self.meeting and self.meeting.get("typing_lock")) else None
            ),
            "events": self.events[-6:],
        }

    def snapshot_for(self, viewer_id: str, include_map: bool = False) -> dict[str, Any]:
        now = self.now()
        viewer = self.get_player(viewer_id)
        done, total = self.task_progress()
        sab_info = None
        if self.sabotage:
            sab = self.sabotage
            sab_info = {
                "kind": sab["kind"],
                "time_left": round(max(0.0, sab["ends_at"] - now), 1) if sab["ends_at"] > 0 else 0.0,
                "fixed_ids": list(sab.get("fixed_ids", [])),
                "held_count": len(sab.get("held_by", {})) if sab["kind"] == "reactor" else 0,
                "switches": list(sab.get("switches", [])) if sab["kind"] == "lights" else None,
                "code": sab.get("code") if sab["kind"] == "o2" else None,
            }

        meeting_pub = None
        if self.meeting:
            m = self.meeting
            # During meeting, show true names & colors on the voting tablet!
            meeting_pub = {
                "kind": m["kind"],
                "reporter_id": m["reporter_id"],
                "reporter_name": m["reporter_name"],
                "reporter_color": m["reporter_color"],
                "victim_id": m["victim_id"],
                "victim_name": m["victim_name"],
                "victim_color": m["victim_color"],
                "body_room": m["body_room"],
                "voting_open": now >= m["voting_starts_at"],
                "discussion_left": round(max(0.0, m["voting_starts_at"] - now), 1),
                "time_left": round(max(0.0, m["ends_at"] - now), 1),
                "voted_ids": list(m["votes"].keys()),
                "my_vote": m["votes"].get(viewer_id) if viewer_id else None,
                "chat": [
                    c for c in m["chat"]
                    if c["alive"] or (viewer is not None and not viewer.alive)
                ],
                "tallied": m["tallied"],
                "votes": m["votes"] if m["tallied"] else None,
                "my_last_pos": (m.get("last_positions") or {}).get(viewer_id) if viewer_id else None,
                "typing_bot": (
                    {"name": m["typing_lock"]["bot_name"], "color": m["typing_lock"]["color"]}
                    if m.get("typing_lock") else None
                ),
            }

        llm_cfg = resolve_llm_config(self)
        llm_err = (self.meeting or {}).get("llm_last_error", "")
        llm_cnt = (self.meeting or {}).get("llm_reply_count", 0)
        out: dict[str, Any] = {
            "type": "au_state",
            "code": self.code,
            "host_id": self.host_id,
            "you_id": viewer_id,
            "you_role": viewer.role if viewer else "crewmate",
            "you_alive": viewer.alive if viewer else True,
            "you_emergencies": viewer.emergencies_left if viewer else 0,
            "you_tasks": viewer.tasks if viewer else [],
            "you_in_vent": viewer.in_vent if viewer else None,
            "you_shifted_as": viewer.shifted_as_id if viewer else None,
            "phase": self.phase,
            "config": self.config,
            "ai_active": (
                {"provider": llm_cfg["provider"], "model": llm_cfg["model"], "live": True, "error": llm_err, "count": llm_cnt}
                if llm_cfg else {"provider": "builtin", "model": "Built-In Smart Deduction", "live": False, "error": "", "count": 0}
            ),
            "players": [self._serialize_player_for(p, viewer, now) for p in self.players],
            "roster": [
                {
                    "id": p.id, "name": p.name, "color": p.color, "alive": p.alive, "is_bot": p.is_bot,
                    "role": p.role if (self.phase in ("gameover",) or (viewer and (viewer.role == "impostor" or not viewer.alive) and p.role == "impostor")) else "crewmate",
                }
                for p in self.players
            ],
            "bodies": self.bodies,
            "shift_evidence": self.shift_evidence,
            "closed_doors": {r: round(max(0.0, t - now), 1) for r, t in self.closed_doors.items() if t > now},
            "door_cds": {r: round(max(0.0, t - now), 1) for r, t in self.door_cds.items() if t > now},
            "sabotage": sab_info,
            "sabotage_cd": round(max(0.0, self.sabotage_cd_until - now), 1),
            "cams_active": self.any_cam_active(),
            "admin_counts": self.admin_room_counts(),
            "task_done": done,
            "task_total": total,
            "my_kill_cd": round(max(0.0, viewer.kill_cd_until - now), 1) if viewer else 0.0,
            "my_shift_cd": round(max(0.0, viewer.shift_cd_until - now), 1) if viewer else 0.0,
            "my_shift_left": round(max(0.0, viewer.shift_until - now), 1) if (viewer and viewer.shifted_as_id) else 0.0,
            "my_emerg_cd": round(max(0.0, self.emergency_cd_until - now), 1),
            "meeting": meeting_pub,
            "ejection": self.ejection,
            "winner": self.winner,
            "win_reason": self.win_reason,
            "events": self.events[-10:],
        }
        if include_map:
            out["map"] = export_map_payload()
        return out
