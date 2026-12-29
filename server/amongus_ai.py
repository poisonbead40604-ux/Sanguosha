"""Smart Human-Like Bot Cognitive Engine for AMONG US · THE SKELD.

Features:
- Real line-of-sight perception (walls, closed doors & Lights Out blind bots fairly — ZERO cheating!)
- Human-like decaying memory (remembers where players were before meetings, imperfect recall so not robotic!)
- Shapeshifter awareness (bots perceive disguised identity & deduce Shapeshifter framing when alibis clash!)
- Visual task clears (MedBay Scan / Weapons Asteroids hard-clear crewmates!)
- Smart Impostor gameplay (fake tasks, isolated kills, vents, doors, Reactor/O2/Lights sabotages, shapeshifting!)
- Conversational Meeting Chat (bots report findings, answer questions, cross-check your claimed location against
  memory, vouch for buddies, call out lies, and lie smoothly when they are the Impostor!)
- Evidence-based reasoned voting (votes on real suspicion scores or skips when proof is weak!).
"""
from __future__ import annotations

import math
import random
import re
from dataclasses import dataclass, field
from typing import Any

from server.amongus_map import (
    DOOR_ROOM_POS,
    EMERGENCY_BUTTON,
    SABOTAGE_STATIONS,
    SECURITY_CAMS,
    SECURITY_CONSOLE,
    VENT_BY_ID,
    VENTS,
    find_path,
    get_room_at,
    has_line_of_sight,
)

# Adjacent / nearby room clusters so bots know if a claimed room is close to or far from a body!
ROOM_NEIGHBORS: dict[str, set[str]] = {
    "Cafeteria":      {"Upper Hall", "Weapons Hall", "Central Hall", "MedBay", "Weapons", "Admin"},
    "Weapons":        {"Weapons Hall", "East Hall", "Cafeteria", "O2", "Navigation"},
    "O2":             {"East Hall", "Weapons", "Navigation", "Shields"},
    "Navigation":     {"East Hall", "O2", "Weapons", "Shields"},
    "Shields":        {"East Hall", "Shields Hall", "O2", "Navigation", "Communications", "Storage"},
    "Communications": {"Shields Hall", "Shields", "Storage"},
    "Storage":        {"Central Hall", "Lower Hall", "Shields Hall", "Admin", "Electrical", "Communications", "Shields"},
    "Admin":          {"Central Hall", "Cafeteria", "Storage"},
    "Electrical":     {"Lower Hall", "Lower Engine", "Storage"},
    "Lower Engine":   {"West Hall", "Lower Hall", "Reactor", "Security", "Electrical"},
    "Reactor":        {"West Hall", "Upper Engine", "Lower Engine", "Security"},
    "Security":       {"West Hall", "Reactor", "Upper Engine", "Lower Engine"},
    "Upper Engine":   {"Upper Hall", "West Hall", "MedBay", "Reactor", "Security"},
    "MedBay":         {"Upper Hall", "Cafeteria", "Upper Engine"},
    "Upper Hall":     {"Cafeteria", "MedBay", "Upper Engine"},
    "West Hall":      {"Upper Engine", "Reactor", "Security", "Lower Engine"},
    "Lower Hall":     {"Lower Engine", "Electrical", "Storage"},
    "Central Hall":   {"Cafeteria", "Admin", "Storage"},
    "Weapons Hall":   {"Cafeteria", "Weapons"},
    "East Hall":      {"Weapons", "O2", "Navigation", "Shields"},
    "Shields Hall":   {"Storage", "Communications", "Shields"},
}

ROOM_ALIASES: dict[str, str] = {
    "cafeteria": "Cafeteria", "cafe": "Cafeteria", "caf": "Cafeteria",
    "weapons": "Weapons", "weap": "Weapons", "wep": "Weapons",
    "o2": "O2", "oxygen": "O2",
    "navigation": "Navigation", "nav": "Navigation", "navs": "Navigation",
    "shields": "Shields", "shield": "Shields",
    "communications": "Communications", "comms": "Communications", "comm": "Communications",
    "storage": "Storage", "stor": "Storage",
    "admin": "Admin",
    "electrical": "Electrical", "elec": "Electrical", "electric": "Electrical",
    "lower engine": "Lower Engine", "lower": "Lower Engine", "l engine": "Lower Engine",
    "reactor": "Reactor", "reac": "Reactor",
    "security": "Security", "sec": "Security", "cams": "Security", "cameras": "Security",
    "upper engine": "Upper Engine", "upper": "Upper Engine", "u engine": "Upper Engine",
    "medbay": "MedBay", "med": "MedBay", "medical": "MedBay",
}

FAKE_TASKS_BY_ROOM: dict[str, str] = {
    "Cafeteria": "Empty Chute",
    "Weapons": "Download Data",
    "O2": "Clean O2 Filter",
    "Navigation": "Chart Course",
    "Shields": "Prime Shields",
    "Communications": "Download Data",
    "Storage": "Fuel Engines",
    "Admin": "Swipe Card",
    "Electrical": "Fix Wiring",
    "Lower Engine": "Fuel Engines",
    "Reactor": "Unlock Manifolds",
    "Security": "Fix Wiring",
    "Upper Engine": "Fuel Engines",
    "MedBay": "Inspect Sample",
}

PERSONALITIES = ("analytical", "vocal", "cautious", "bold")


@dataclass
class Sighting:
    perceived_id: str
    perceived_name: str
    room: str
    ts: float
    kind: str = "seen"  # "seen" | "kill" | "vent" | "shift" | "visual_clear" | "cams_seen"
    extra: str = ""


@dataclass
class BotBrain:
    personality: str = field(default_factory=lambda: random.choice(PERSONALITIES))
    # Navigation state
    path: list[tuple[float, float]] = field(default_factory=list)
    goal_kind: str = "idle"  # "task" | "sabotage" | "cams" | "hunt" | "report" | "emergency" | "roam" | "hide_shift"
    goal_room: str = "Cafeteria"
    goal_data: dict[str, Any] = field(default_factory=dict)
    pause_until: float = 0.0
    next_replan_at: float = 0.0
    stuck_timer: float = 0.0
    last_pos: tuple[float, float] = (0.0, 0.0)
    watching_cams_until: float = 0.0

    # Human-like imperfect memory (stores PERCEIVED identity so Shapeshifters genuinely fool bots!)
    sightings: list[Sighting] = field(default_factory=list)
    own_history: list[tuple[str, str, float]] = field(default_factory=list)  # (room, activity, ts)
    buddy_time: dict[str, list[Any]] = field(default_factory=dict)  # perceived_id -> [accum_sec, room, last_ts]
    hard_cleared: set[str] = field(default_factory=set)             # perceived_ids seen doing visual tasks
    suspicion: dict[str, float] = field(default_factory=dict)       # player_id -> score (-100..+150)

    # Meeting state
    spoke_count: int = 0
    next_speak_at: float = 0.0
    voted: bool = False
    vote_at: float = 0.0
    claimed_alibi_room: str = ""
    fake_alibi_room: str = ""
    defended_this_meeting: bool = False
    ss_suspected: bool = False
    pending_replies: list[tuple[float, str]] = field(default_factory=list)


def memory_horizon(bot_intel: str) -> float:
    return {"casual": 34.0, "smart": 52.0, "detective": 72.0}.get(bot_intel, 52.0)


def glance_forget_chance(bot_intel: str) -> float:
    return {"casual": 0.22, "smart": 0.10, "detective": 0.04}.get(bot_intel, 0.10)


def record_own_room(bot: Any, room: str, activity: str, now: float):
    b: BotBrain = bot.brain
    if not b.own_history or b.own_history[-1][0] != room or (now - b.own_history[-1][2]) > 8.0:
        b.own_history.append((room, activity, now))
        if len(b.own_history) > 8:
            b.own_history = b.own_history[-8:]


def perceive_world(room_obj: Any, bot: Any, dt: float, now: float):
    """Update bot's realistic line-of-sight memory. NEVER cheats through walls, closed doors, or Lights Out!"""
    if not bot.alive or bot.in_vent:
        return
    b: BotBrain = bot.brain
    intel = room_obj.config.get("bot_intelligence", "smart")
    horizon = memory_horizon(intel)

    # Prune old faded memories so bots don't have robotic photographic memory from 5 minutes ago
    if b.sightings and (now - b.sightings[0].ts) > horizon:
        b.sightings = [s for s in b.sightings if (now - s.ts) <= horizon or s.kind in ("kill", "vent", "shift", "visual_clear")]

    # Determine real vision radius (exact same rules as humans!)
    lights_out = room_obj.sabotage and room_obj.sabotage["kind"] == "lights"
    if bot.role == "impostor":
        vis_r = 390.0 * room_obj.config.get("impostor_vision", 1.25)
    else:
        base_v = 115.0 if lights_out else 310.0
        vis_r = base_v * room_obj.config.get("crew_vision", 1.0)

    closed = room_obj.closed_door_rooms(now)
    my_room = get_room_at(bot.x, bot.y)
    record_own_room(bot, my_room, b.goal_data.get("label", "walking"), now)

    # 1. Direct line-of-sight perception of other living players
    for other in room_obj.players:
        if other.id == bot.id or not other.alive or other.in_vent:
            continue
        d = math.hypot(other.x - bot.x, other.y - bot.y)
        seen_directly = d <= vis_r and has_line_of_sight(bot.x, bot.y, other.x, other.y, closed)
        seen_on_cam = False
        if not seen_directly and bot.watching_cams:
            for cam in SECURITY_CAMS:
                if math.hypot(other.x - cam["x"], other.y - cam["y"]) <= 235.0:
                    seen_on_cam = True
                    break
        if not seen_directly and not seen_on_cam:
            continue

        # Bot perceives the SHAPESHIFTED identity if other is currently morphed!
        perc_id = other.shifted_as_id if other.shifted_as_id else other.id
        perc_player = room_obj.get_player(perc_id) or other
        perc_name = perc_player.name
        o_room = get_room_at(other.x, other.y)

        # Track buddy time when walking close in the same area (builds real alibi!)
        if seen_directly and d <= 210.0:
            bt = b.buddy_time.get(perc_id)
            if bt and (now - bt[2]) < 3.0:
                bt[0] = min(25.0, bt[0] + dt)
                bt[1] = o_room
                bt[2] = now
            else:
                b.buddy_time[perc_id] = [dt, o_room, now]

        # Witness visual task (MedBay Scan / Weapons Asteroids) -> HARD CLEAR!
        if other.visual_task_active and room_obj.config.get("visual_tasks", True) and not other.shifted_as_id:
            if perc_id not in b.hard_cleared:
                b.hard_cleared.add(perc_id)
                b.sightings.append(Sighting(perc_id, perc_name, o_room, now, "visual_clear", other.visual_task_active))

        # Witness shapeshift cocoon animation!
        if other.shifting_until > now and seen_directly:
            if not any(s.kind == "shift" and s.perceived_id == other.id and (now - s.ts) < 6.0 for s in b.sightings):
                b.sightings.append(Sighting(other.id, other.name, o_room, now, "shift"))

        # Record regular sighting every ~2.5s (with small human-like glance-miss chance!)
        recent = next((s for s in reversed(b.sightings) if s.perceived_id == perc_id and s.kind in ("seen", "cams_seen")), None)
        if not recent or (now - recent.ts) >= 2.5 or recent.room != o_room:
            if random.random() >= glance_forget_chance(intel):
                b.sightings.append(Sighting(perc_id, perc_name, o_room, now, "cams_seen" if seen_on_cam else "seen"))

    # 2. Spot Dead Bodies (Crewmates report immediately! Impostors ignore or rarely self-report)
    if bot.role == "crewmate" and b.goal_kind != "report":
        for body in room_obj.bodies:
            if body.get("reported"):
                continue
            d = math.hypot(body["x"] - bot.x, body["y"] - bot.y)
            if d <= vis_r * 0.92 and has_line_of_sight(bot.x, bot.y, body["x"], body["y"], closed):
                b.goal_kind = "report"
                b.goal_data = {"body_id": body["id"], "x": body["x"], "y": body["y"]}
                b.path = find_path(bot.x, bot.y, body["x"], body["y"])
                b.pause_until = 0.0
                bot.watching_cams = False
                break


def notify_bots_of_event(room_obj: Any, actor: Any, kind: str, x: float, y: float, extra: str = ""):
    """Called when a kill, vent, or shapeshift happens — ONLY bots with true LOS (or watching the right Cam!) see it!"""
    now = room_obj.now()
    closed = room_obj.closed_door_rooms(now)
    lights_out = room_obj.sabotage and room_obj.sabotage["kind"] == "lights"
    ev_room = get_room_at(x, y)

    perc_id = actor.shifted_as_id if (actor.shifted_as_id and kind != "shift") else actor.id
    perc_p = room_obj.get_player(perc_id) or actor

    for bot in room_obj.players:
        if not bot.is_bot or not bot.alive or bot.id == actor.id or bot.in_vent:
            continue
        if bot.role == "impostor" and actor.role == "impostor":
            continue  # Impostor teammates don't snitch on each other!
        vis_r = (115.0 if lights_out else 325.0) * room_obj.config.get("crew_vision", 1.0)
        d = math.hypot(x - bot.x, y - bot.y)
        saw_direct = d <= vis_r and has_line_of_sight(bot.x, bot.y, x, y, closed)
        saw_cam = False
        if not saw_direct and bot.watching_cams:
            for cam in SECURITY_CAMS:
                if math.hypot(x - cam["x"], y - cam["y"]) <= 240.0:
                    saw_cam = True
                    break
        if not saw_direct and not saw_cam:
            continue

        b: BotBrain = bot.brain
        b.sightings.append(Sighting(perc_id, perc_p.name, ev_room, now, kind, extra if not saw_cam else f"{extra}|cams"))
        if bot.role == "crewmate" and kind in ("kill", "vent", "shift"):
            # Witnessed a hard crime! Rush to Cafeteria Emergency Button (or report body)!
            bot.watching_cams = False
            b.pause_until = 0.0
            if kind == "kill" and d < 240.0:
                b.goal_kind = "report"
                b.goal_data = {"x": x, "y": y}
                b.path = find_path(bot.x, bot.y, x, y)
            else:
                b.goal_kind = "emergency"
                b.goal_data = {"x": EMERGENCY_BUTTON["x"], "y": EMERGENCY_BUTTON["y"] + 82}
                b.path = find_path(bot.x, bot.y, EMERGENCY_BUTTON["x"], EMERGENCY_BUTTON["y"] + 82)


# =========================================================================
# Real-Time Bot Gameplay Movement, Tasks, Sabotages, Vents & Hunting
# =========================================================================

def tick_bot_gameplay(room_obj: Any, bot: Any, dt: float, now: float):
    if not bot.alive or not bot.is_bot:
        return
    b: BotBrain = bot.brain

    # 1. Perceive surroundings fairly
    perceive_world(room_obj, bot, dt, now)

    # 2. If inside a vent (Impostor bot), hop to connected vent & exit safely
    if bot.in_vent:
        if now >= b.pause_until:
            cur_v = VENT_BY_ID.get(bot.in_vent)
            if cur_v and cur_v["links"]:
                target_vid = random.choice(cur_v["links"])
                room_obj.bot_vent_move_and_exit(bot, target_vid, now)
                b.path = []
                b.goal_kind = "idle"
        return

    # 3. Watching Security Cameras temporarily?
    if bot.watching_cams:
        if now >= b.watching_cams_until or (room_obj.sabotage and room_obj.sabotage["kind"] in ("reactor", "o2")):
            bot.watching_cams = False
            b.goal_kind = "idle"
        return

    # 4. Impostor opportunistic actions (Kill / Shapeshift / Sabotage / Doors!)
    if bot.role == "impostor":
        if _try_impostor_bot_actions(room_obj, bot, now):
            return

    # 5. Crewmate Emergency / Sabotage Response
    sab = room_obj.sabotage
    if sab and b.goal_kind not in ("report", "emergency"):
        if sab["kind"] in ("reactor", "o2") and b.goal_kind != "sabotage":
            # Almost all living crewmates rush to Reactor/O2; impostors sometimes pretend to help!
            if bot.role == "crewmate" or random.random() < 0.45:
                stations = SABOTAGE_STATIONS[sab["kind"]]
                # Pick unfixed station (spread across Upper & Lower Reactor so 2-person fix works!)
                unfixed = [st for st in stations if st["id"] not in sab.get("fixed_ids", [])]
                if not unfixed:
                    unfixed = stations
                if sab["kind"] == "reactor":
                    # Check if someone is already holding one scanner -> pick the OTHER one!
                    held = sab.get("held_by", {})
                    other_st = [st for st in stations if not held.get(st["id"])]
                    chosen = other_st[0] if other_st else random.choice(stations)
                else:
                    chosen = min(unfixed, key=lambda st: math.hypot(st["x"] - bot.x, st["y"] - bot.y))
                b.goal_kind = "sabotage"
                b.goal_room = chosen["room"]
                b.goal_data = {"station": chosen, "sab_kind": sab["kind"]}
                b.path = find_path(bot.x, bot.y, chosen["x"], chosen["y"])
                b.pause_until = 0.0
        elif sab["kind"] == "lights" and bot.role == "crewmate" and b.goal_kind != "sabotage":
            st = SABOTAGE_STATIONS["lights"][0]
            if math.hypot(st["x"] - bot.x, st["y"] - bot.y) < 900.0 or random.random() < 0.55:
                b.goal_kind = "sabotage"
                b.goal_room = "Electrical"
                b.goal_data = {"station": st, "sab_kind": "lights"}
                b.path = find_path(bot.x, bot.y, st["x"], st["y"])
                b.pause_until = 0.0

    # Clear sabotage goal once sabotage ends
    if b.goal_kind == "sabotage" and not sab:
        b.goal_kind = "idle"
        b.path = []

    # 6. Paused at a task / fake task / sabotage panel?
    if now < b.pause_until:
        if b.goal_kind == "task" and b.goal_data.get("visual") and bot.role == "crewmate":
            bot.visual_task_active = b.goal_data.get("game", "medscan")
        return
    else:
        if bot.visual_task_active:
            bot.visual_task_active = None
        if b.goal_kind == "task" and b.goal_data.get("doing"):
            b.goal_data["doing"] = False
            if bot.role == "crewmate":
                room_obj.complete_bot_task_step(bot, b.goal_data.get("task_idx", 0))
            b.goal_kind = "idle"
            b.path = []
        elif b.goal_kind == "sabotage" and b.goal_data.get("fixing"):
            b.goal_data["fixing"] = False
            if sab and sab["kind"] in ("o2", "lights"):
                room_obj.fix_sabotage_station(bot, b.goal_data["station"]["id"])
            b.goal_kind = "idle"
            b.path = []

    # 7. Pick a new goal if idle
    if b.goal_kind == "idle" or (not b.path and now > b.next_replan_at):
        _choose_next_bot_goal(room_obj, bot, now)

    # 8. Follow A* Path smoothly
    if b.path:
        tx, ty = b.path[0]
        dx = tx - bot.x
        dy = ty - bot.y
        dist = math.hypot(dx, dy)
        if dist < 24.0:
            b.path.pop(0)
        else:
            spd = 235.0 * room_obj.config.get("player_speed", 1.25)
            step = min(dist, spd * dt)
            nx = bot.x + (dx / dist) * step
            ny = bot.y + (dy / dist) * step
            moved = room_obj.try_move_player(bot, nx, ny, now)
            if not moved:
                b.stuck_timer += dt
                if b.stuck_timer > 1.2:
                    b.stuck_timer = 0.0
                    b.path = []
                    b.goal_kind = "idle"
            else:
                b.stuck_timer = 0.0

    # 9. Reached destination -> trigger arrival action!
    if not b.path:
        if b.goal_kind == "report":
            # Report nearest unreported body!
            for body in room_obj.bodies:
                if not body.get("reported") and math.hypot(body["x"] - bot.x, body["y"] - bot.y) < 160.0:
                    room_obj.start_meeting(bot, body=body)
                    return
            b.goal_kind = "idle"
        elif b.goal_kind == "emergency":
            if math.hypot(EMERGENCY_BUTTON["x"] - bot.x, EMERGENCY_BUTTON["y"] - bot.y) < 155.0:
                if not room_obj.sabotage and bot.emergencies_left > 0 and now >= room_obj.emergency_cd_until:
                    room_obj.start_meeting(bot, body=None)
                    return
            b.goal_kind = "idle"
        elif b.goal_kind == "task":
            b.goal_data["doing"] = True
            b.pause_until = now + random.uniform(2.6, 5.0)
        elif b.goal_kind == "cams":
            bot.watching_cams = True
            b.watching_cams_until = now + random.uniform(6.0, 11.0)
        elif b.goal_kind == "sabotage":
            st = b.goal_data.get("station")
            if st and sab:
                if sab["kind"] == "reactor":
                    # Hold the Reactor scanner until fixed (handled continuously in engine tick!)
                    pass
                else:
                    b.goal_data["fixing"] = True
                    b.pause_until = now + random.uniform(1.8, 3.2)
            else:
                b.goal_kind = "idle"
        else:
            b.pause_until = now + random.uniform(0.5, 1.4)
            b.goal_kind = "idle"


def _choose_next_bot_goal(room_obj: Any, bot: Any, now: float):
    b: BotBrain = bot.brain
    b.next_replan_at = now + 4.0

    if bot.role == "crewmate":
        # 1. Pick next unfinished real task!
        unfinished = [(idx, t) for idx, t in enumerate(bot.tasks) if not t["done"]]
        if unfinished:
            # Prefer nearby tasks ~65% of the time so bots move naturally!
            if random.random() < 0.65:
                unfinished.sort(key=lambda pair: math.hypot(
                    pair[1]["steps"][pair[1]["step_idx"]]["x"] - bot.x,
                    pair[1]["steps"][pair[1]["step_idx"]]["y"] - bot.y,
                ))
                t_idx, task = unfinished[0]
            else:
                t_idx, task = random.choice(unfinished)
            st = task["steps"][task["step_idx"]]
            b.goal_kind = "task"
            b.goal_room = st["room"]
            b.goal_data = {
                "task_idx": t_idx,
                "label": st["label"],
                "game": st["game"],
                "visual": bool(task.get("visual")),
                "doing": False,
            }
            b.path = find_path(bot.x, bot.y, st["x"], st["y"])
            return

        # 2. All tasks done -> patrol Security Cams or walk around checking rooms!
        if random.random() < 0.35:
            b.goal_kind = "cams"
            b.goal_room = "Security"
            b.goal_data = {"label": "Security Cameras"}
            b.path = find_path(bot.x, bot.y, SECURITY_CONSOLE["x"], SECURITY_CONSOLE["y"] + 45)
            return

    else:
        # IMPOSTOR BOT: Hunt isolated crewmates OR fake tasks naturally!
        if now >= bot.kill_cd_until and random.random() < 0.62:
            targets = [p for p in room_obj.players if p.alive and p.role == "crewmate"]
            if targets:
                # Pick a crewmate who is relatively isolated from other crewmates!
                def isolation_score(t):
                    nearby = sum(1 for o in targets if o.id != t.id and math.hypot(o.x - t.x, o.y - t.y) < 340.0)
                    return nearby * 600.0 + math.hypot(t.x - bot.x, t.y - bot.y)
                targets.sort(key=isolation_score)
                prey = targets[0]
                b.goal_kind = "hunt"
                b.goal_room = get_room_at(prey.x, prey.y)
                b.goal_data = {"prey_id": prey.id, "label": "patrolling"}
                b.path = find_path(bot.x, bot.y, prey.x, prey.y)
                b.next_replan_at = now + 2.2
                return

        # Fake a non-visual task so they look 100% legit!
        fake_pool = [t for t in bot.tasks if not t.get("visual")]
        if fake_pool and random.random() < 0.72:
            task = random.choice(fake_pool)
            st = task["steps"][0]
            b.goal_kind = "task"
            b.goal_room = st["room"]
            b.goal_data = {"label": st["label"], "game": st["game"], "visual": False, "doing": False}
            b.path = find_path(bot.x, bot.y, st["x"], st["y"])
            return

    # Fallback roam to a random Skeld room
    rooms = list(DOOR_ROOM_POS.items())
    rname, (rx, ry) = random.choice(rooms)
    b.goal_kind = "roam"
    b.goal_room = rname
    b.goal_data = {"label": f"walking in {rname}"}
    b.path = find_path(bot.x, bot.y, rx, ry)


def _try_impostor_bot_actions(room_obj: Any, bot: Any, now: float) -> bool:
    b: BotBrain = bot.brain
    closed = room_obj.closed_door_rooms(now)
    lights_out = room_obj.sabotage and room_obj.sabotage["kind"] == "lights"
    kill_range = {"short": 105.0, "medium": 140.0, "long": 180.0}.get(room_obj.config.get("kill_distance", "medium"), 140.0)

    # 1. Opportunistic Shapeshift when secluded (0 crewmates nearby!)
    if (
        room_obj.config.get("shapeshifter_enabled", True)
        and not bot.shifted_as_id
        and now >= bot.shift_cd_until
        and now >= bot.kill_cd_until - 6.0
        and random.random() < 0.025
    ):
        crew_near = any(
            p.alive and p.role == "crewmate" and math.hypot(p.x - bot.x, p.y - bot.y) < 380.0
            and has_line_of_sight(bot.x, bot.y, p.x, p.y, closed)
            for p in room_obj.players
        )
        living_crew = [p for p in room_obj.players if p.alive and p.role == "crewmate"]
        if not crew_near and living_crew:
            target_disguise = random.choice(living_crew)
            room_obj.trigger_shapeshift(bot, target_disguise.id, now)
            return False

    # 2. Opportunistic Sabotage (Lights to mask kills, Reactor/O2 to pull crew away from a body!)
    if not room_obj.sabotage and now >= room_obj.sabotage_cd_until and random.random() < 0.012:
        sab_choice = random.choices(["lights", "reactor", "o2"], weights=[0.46, 0.30, 0.24])[0]
        room_obj.trigger_sabotage(bot, sab_choice, now)

    # 3. Opportunistic Kill on an isolated Crewmate!
    if now >= bot.kill_cd_until:
        crew_in_range = [
            p for p in room_obj.players
            if p.alive and p.role == "crewmate" and math.hypot(p.x - bot.x, p.y - bot.y) <= kill_range
            and has_line_of_sight(bot.x, bot.y, p.x, p.y, closed)
        ]
        if crew_in_range:
            prey = crew_in_range[0]
            # Check for witnesses (skip if another crewmate has direct LOS — unless shifted or lights out!)
            witness_r = 125.0 if lights_out else 340.0
            witnesses = [
                p for p in room_obj.players
                if p.alive and p.role == "crewmate" and p.id != prey.id
                and math.hypot(p.x - prey.x, p.y - prey.y) <= witness_r
                and has_line_of_sight(p.x, p.y, prey.x, prey.y, closed)
            ]
            # Also check if a red camera is actively blinking right over us!
            on_active_cam = room_obj.any_cam_active() and any(
                math.hypot(prey.x - c["x"], prey.y - c["y"]) < 220.0 for c in SECURITY_CAMS
            )
            can_strike = (len(witnesses) == 0 and (not on_active_cam or bool(bot.shifted_as_id))) or (bool(bot.shifted_as_id) and len(witnesses) <= 1)
            if can_strike:
                room_obj.execute_kill(bot, prey, now)
                # After killing: close room doors behind us, OR hop into a nearby vent if unseen, OR flee cleanly!
                my_room = get_room_at(bot.x, bot.y)
                if my_room in DOOR_ROOM_POS and random.random() < 0.55:
                    room_obj.trigger_close_doors(bot, my_room, now)
                near_vent = next((v for v in VENTS if math.hypot(v["x"] - bot.x, v["y"] - bot.y) < 155.0), None)
                if near_vent and len(witnesses) == 0 and random.random() < 0.65:
                    room_obj.bot_enter_vent(bot, near_vent["id"], now)
                    b.pause_until = now + random.uniform(0.6, 1.3)
                else:
                    # Flee far from the body!
                    far_rooms = [r for r in DOOR_ROOM_POS if r != my_room and r not in ROOM_NEIGHBORS.get(my_room, set())]
                    dest = random.choice(far_rooms or list(DOOR_ROOM_POS.keys()))
                    dx, dy = DOOR_ROOM_POS[dest]
                    b.goal_kind = "roam"
                    b.goal_room = dest
                    b.path = find_path(bot.x, bot.y, dx, dy)
                return True

    return False


# =========================================================================
# MEETING DEDUCTION, CONVERSATIONAL CHAT & REASONED VOTING!
# =========================================================================

def init_bots_for_meeting(room_obj: Any, now: float):
    """Initialize every living bot's suspicion table, real/fake alibi, and staggered speaking schedule."""
    body_room = room_obj.meeting.get("body_room")
    victim_id = room_obj.meeting.get("victim_id")
    reporter_id = room_obj.meeting.get("reporter_id")
    living = [p for p in room_obj.players if p.alive]

    # Pick a clean safe-looking room far from the body for Impostor bots to lie about!
    far_rooms = [r for r in FAKE_TASKS_BY_ROOM if r != body_room and r not in ROOM_NEIGHBORS.get(body_room or "", set())]
    if not far_rooms:
        far_rooms = list(FAKE_TASKS_BY_ROOM.keys())

    for idx, bot in enumerate(living):
        if not bot.is_bot:
            continue
        b: BotBrain = bot.brain
        b.spoke_count = 0
        b.voted = False
        b.defended_this_meeting = False
        b.ss_suspected = False
        b.pending_replies = []
        b.suspicion = {p.id: 0.0 for p in living if p.id != bot.id}

        # Record bot's own last real room (or fabricate a plausible fake alibi if Impostor!)
        real_room = b.own_history[-1][0] if b.own_history else get_room_at(bot.x, bot.y)
        b.claimed_alibi_room = real_room
        if bot.role == "impostor":
            b.fake_alibi_room = random.choice(far_rooms) if (real_room == body_room or real_room in ROOM_NEIGHBORS.get(body_room or "", set())) else real_room
        else:
            b.fake_alibi_room = real_room

        # Evaluate personal sightings into evidence scores!
        for pid in b.hard_cleared:
            if pid in b.suspicion:
                b.suspicion[pid] = -95.0

        # Check recent sightings before the meeting
        for s in b.sightings:
            if s.perceived_id == bot.id or s.perceived_id not in b.suspicion:
                continue
            age = now - s.ts
            if s.kind == "kill" and age < 90.0:
                b.suspicion[s.perceived_id] += 105.0
            elif s.kind == "vent" and age < 90.0:
                b.suspicion[s.perceived_id] += 95.0
            elif s.kind == "shift" and age < 90.0:
                b.suspicion[s.perceived_id] += 105.0
            elif body_room and age < 26.0:
                if s.room == body_room:
                    b.suspicion[s.perceived_id] += 48.0 if s.perceived_id != reporter_id else 8.0
                elif s.room in ROOM_NEIGHBORS.get(body_room, set()):
                    b.suspicion[s.perceived_id] += 22.0
                else:
                    # Saw them FAR away from the body right before the meeting -> soft clear!
                    if age < 14.0:
                        b.suspicion[s.perceived_id] -= 28.0

        # Buddy alibi bonus (walking with someone right before the meeting clears them for far kills!)
        for pid, (sec_tog, broom, bts) in b.buddy_time.items():
            if pid in b.suspicion and sec_tog >= 4.0 and (now - bts) < 18.0:
                if body_room and broom != body_room and broom not in ROOM_NEIGHBORS.get(body_room, set()):
                    b.suspicion[pid] -= 45.0

        # Impostor bots never vote out their fellow impostor teammate unless forced
        if bot.role == "impostor":
            for other in living:
                if other.role == "impostor" and other.id in b.suspicion:
                    b.suspicion[other.id] = -120.0

        # Stagger speaking & voting times naturally!
        if bot.id == reporter_id:
            b.next_speak_at = now + random.uniform(1.0, 1.8)
        else:
            b.next_speak_at = now + random.uniform(2.8, 7.5) + (idx % 4) * 1.4

        disc_end = room_obj.meeting["voting_starts_at"]
        b.vote_at = disc_end + random.uniform(2.5, 11.0)


def tick_bots_in_meeting(room_obj: Any, now: float):
    m = room_obj.meeting
    if not m:
        return
    living_bots = [p for p in room_obj.players if p.alive and p.is_bot]

    for bot in living_bots:
        b: BotBrain = bot.brain

        # 1. Deliver any queued direct replies to human/bot chat!
        if b.pending_replies:
            ready = [item for item in b.pending_replies if now >= item[0]]
            if ready:
                b.pending_replies = [item for item in b.pending_replies if now < item[0]]
                _, msg_txt = ready[0]
                room_obj.post_chat(bot, msg_txt, from_ai=True)
                b.spoke_count += 1
                b.next_speak_at = max(b.next_speak_at, now + random.uniform(5.0, 9.0))
                continue

        # 2. Scheduled natural meeting commentary (up to 2 organic remarks per meeting)
        if b.spoke_count < 2 and now >= b.next_speak_at and now < m["ends_at"] - 3.0:
            line = _compose_bot_remark(room_obj, bot, now)
            if line:
                room_obj.post_chat(bot, line, from_ai=True)
            b.spoke_count += 1
            b.next_speak_at = now + random.uniform(9.5, 17.0)

        # 3. Cast reasoned vote once voting phase opens!
        if not b.voted and now >= m["voting_starts_at"] and now >= b.vote_at:
            target = choose_bot_vote(room_obj, bot, now)
            b.voted = True
            room_obj.cast_vote(bot, target)


def _compose_bot_remark(room_obj: Any, bot: Any, now: float) -> str | None:
    b: BotBrain = bot.brain
    m = room_obj.meeting
    body_room = m.get("body_room")
    victim_name = m.get("victim_name")
    reporter_id = m.get("reporter_id")
    living = [p for p in room_obj.players if p.alive and p.id != bot.id]

    # Case 1: Bot is the REPORTER!
    if bot.id == reporter_id and b.spoke_count == 0:
        if bot.role == "impostor":
            # Self-report bluff: blame someone nearby or play confused!
            scapegoat = _pick_plausible_scapegoat(room_obj, bot, body_room)
            if scapegoat and random.random() < 0.55:
                return f"Body in {body_room}! I just walked in and saw {scapegoat.name} heading away from there!"
            return f"Found {victim_name}'s body in {body_room}! Didn't see who did it — where was everyone?"

        # Crewmate reporter with hard witness evidence!
        crime = next((s for s in reversed(b.sightings) if s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            via = " on Security Cams" if "cams" in crime.extra else ""
            if crime.kind == "kill":
                return f"IT'S {crime.perceived_name.upper()}! I literally saw {crime.perceived_name} kill {victim_name or 'someone'} in {crime.room}{via}!"
            if crime.kind == "vent":
                return f"Emergency! I saw {crime.perceived_name} vent in {crime.room}{via}!"
            if crime.kind == "shift":
                return f"SHAPESHIFTER! I caught {crime.perceived_name} transforming in {crime.room}{via}!"

        if body_room:
            near_s = next((s for s in reversed(b.sightings) if s.kind == "seen" and (now - s.ts) < 25.0 and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), None)
            if near_s:
                return f"Body in {body_room}! I saw {near_s.perceived_name} near {near_s.room} right before I found {victim_name}."
            return f"Found {victim_name} dead in {body_room}. Nobody else was in the room — where were you guys?"
        return "Called a meeting to check in — anyone see anything sus?"

    # Case 2: Crewmate bot checks if they have HARD EVIDENCE (saw kill/vent/shift)
    if bot.role == "crewmate" and b.spoke_count == 0:
        crime = next((s for s in reversed(b.sightings) if s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            via = " on Cams" if "cams" in crime.extra else ""
            if crime.kind == "kill":
                return f"Hold up — I saw {crime.perceived_name} kill in {crime.room}{via}! Vote {crime.perceived_name}!"
            if crime.kind == "vent":
                return f"I watched {crime.perceived_name} hop into a vent in {crime.room}{via}!"
            if crime.kind == "shift":
                return f"Wait, I literally saw {crime.perceived_name} shapeshift in {crime.room}!"

        # Check for SHAPESHIFTER CONTRADICTION! (If chat accused X, but this bot was WITH X far away!)
        for pid, (sec_tog, broom, bts) in b.buddy_time.items():
            if sec_tog >= 4.0 and (now - bts) < 20.0 and pid in m.get("accused_ids", set()):
                p_obj = room_obj.get_player(pid)
                if p_obj and p_obj.alive and body_room and broom != body_room:
                    b.ss_suspected = True
                    if room_obj.config.get("shapeshifter_enabled", True):
                        return f"WAIT A SECOND! {p_obj.name} was literally with me in {broom}! That has to be a Shapeshifter framing {p_obj.name}!"
                    return f"No way it's {p_obj.name} — they were with me in {broom} the whole time!"

        # Share visual task clear if relevant
        for pid in b.hard_cleared:
            p_obj = room_obj.get_player(pid)
            if p_obj and p_obj.alive and random.random() < 0.45:
                return f"FYI {p_obj.name} is 100% safe, I watched them do a visual task."

        # Share where they last saw someone (especially a human or someone near the body!)
        recent_seen = [s for s in reversed(b.sightings) if s.kind in ("seen", "cams_seen") and (now - s.ts) < 35.0]
        if recent_seen:
            # Prefer mentioning someone near the body room first!
            pick = next((s for s in recent_seen if body_room and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), recent_seen[0])
            my_r = b.claimed_alibi_room
            if body_room and (pick.room == body_room or pick.room in ROOM_NEIGHBORS.get(body_room, set())):
                return f"I was in {my_r}, and I saw {pick.perceived_name} over by {pick.room} right before the meeting. Kinda sus..."
            return f"I was in {my_r}. Last person I saw was {pick.perceived_name} in {pick.room}."

        return f"I was doing tasks in {b.claimed_alibi_room}, didn't pass anyone near {body_room or 'there'}."

    # Case 3: Impostor bot blends in with plausible lies & deflections!
    if bot.role == "impostor" and b.spoke_count == 0:
        fake_r = b.fake_alibi_room
        fake_t = FAKE_TASKS_BY_ROOM.get(fake_r, "tasks")
        accused = list(m.get("accused_ids", set()))
        if accused and random.random() < 0.50:
            t_obj = room_obj.get_player(accused[0])
            if t_obj and t_obj.alive and t_obj.role == "crewmate":
                return f"I was doing {fake_t} in {fake_r}. Honestly {t_obj.name} does sound pretty sus."
        return random.choice([
            f"I was in {fake_r} doing {fake_t}. Anyone see who was near {body_room or 'that side'}?",
            f"I was over at {fake_r} the whole time. Any solid proof or should we skip?",
            f"Just finished {fake_t} in {fake_r}, didn't see anyone near {body_room or 'the body'}.",
        ])

    # Second remark: summarize voting lean cleanly!
    if b.spoke_count == 1:
        top_id, top_sc = _top_suspect(b)
        if top_sc >= 48.0 and top_id:
            t_obj = room_obj.get_player(top_id)
            if t_obj and t_obj.alive:
                return f"I'm voting {t_obj.name} — the evidence lines up."
        if random.random() < 0.45:
            return "Not enough hard proof yet, I'm leaning Skip so we don't vote out a crewmate."
    return None


def _pick_plausible_scapegoat(room_obj: Any, imp_bot: Any, body_room: str | None):
    candidates = [p for p in room_obj.players if p.alive and p.role == "crewmate" and p.id != imp_bot.id]
    if not candidates:
        return None
    # Prefer someone who wasn't hard-cleared
    soft = [p for p in candidates if p.id not in imp_bot.brain.hard_cleared]
    return random.choice(soft or candidates)


def _top_suspect(b: BotBrain) -> tuple[str | None, float]:
    best_id, best_sc = None, -999.0
    for pid, sc in b.suspicion.items():
        if sc > best_sc:
            best_sc = sc
            best_id = pid
    return best_id, best_sc


def _extract_mentioned_players(room_obj: Any, text_low: str, speaker_id: str) -> list[Any]:
    found = []
    for p in room_obj.players:
        if not p.alive:
            continue
        nm = p.name.lower()
        col = p.color.lower()
        if re.search(rf"\b{re.escape(nm)}\b", text_low) or re.search(rf"\b{re.escape(col)}\b", text_low):
            if p not in found:
                found.append(p)
    return found


def _extract_mentioned_room(text_low: str) -> str | None:
    for alias, canonical in sorted(ROOM_ALIASES.items(), key=lambda kv: -len(kv[0])):
        if re.search(rf"\b{re.escape(alias)}\b", text_low):
            return canonical
    return None


def on_chat_message(room_obj: Any, speaker: Any, text: str, now: float):
    """EVERY message (Human OR Bot!) is read & understood by living bots — drives real conversations & deductions!"""
    m = room_obj.meeting
    if not m:
        return
    low = text.lower().strip()
    mentioned = _extract_mentioned_players(room_obj, low, speaker.id)
    room_mentioned = _extract_mentioned_room(low)
    body_room = m.get("body_room")

    is_accuse = any(w in low for w in ("sus", "vote", "killed", "kill", "vent", "vented", "impostor", "imp", "shifted", "shapeshift", "faked", "lying", "liar", "self", "it's ", "its ", "eject"))
    is_defend = any(w in low for w in ("safe", "clear", "vouch", "trust", "innocent", "not ", "scanned", "was with", "with me", "alibi", "wasnt", "wasn't", "didn't", "didnt"))
    is_self_alibi = any(w in low for w in ("i was", "im in", "i'm in", "doing ", "my task", "not me", "trust me", "was with", "i scanned"))
    is_question = "?" in low or any(w in low for w in ("where", "who", "what happened", "any info", "alibi", "why"))
    is_skip = any(w in low for w in ("skip", "no proof", "dont vote", "don't vote"))
    mentions_ss = any(w in low for w in ("shapeshifter", "shifter", " ss", "ss ", "shifted", "disguise", "framed", "fake "))

    targets = [p for p in mentioned if p.id != speaker.id]
    if is_accuse and targets:
        for t in targets:
            m.setdefault("accused_ids", set()).add(t.id)

    living_bots = [p for p in room_obj.players if p.alive and p.is_bot and p.id != speaker.id]
    responders_queued = 0

    for bot in living_bots:
        b: BotBrain = bot.brain
        speaker_cred = 1.0 if speaker.id in b.hard_cleared else (0.75 if not speaker.is_bot else 0.70)

        # 1. Human or Bot ACCUSED THIS BOT directly! -> Immediately defend (or LIE if Impostor!)
        if is_accuse and bot in targets and not b.defended_this_meeting:
            b.defended_this_meeting = True
            if bot.role == "impostor":
                fake_r = b.fake_alibi_room
                fake_t = FAKE_TASKS_BY_ROOM.get(fake_r, "tasks")
                reply = random.choice([
                    f"Bro what?? I was literally doing {fake_t} in {fake_r}! Why are you pushing me, {speaker.name}?",
                    f"Cap! I wasn't even near {body_room or 'there'}, I was in {fake_r}. {speaker.name} is trying to frame me!",
                    f"Wait hold on, I was in {fake_r} doing {fake_t}! Could be a Shapeshifter or {speaker.name} is lying!",
                ])
                if speaker.id in b.suspicion:
                    b.suspicion[speaker.id] += 35.0
            else:
                real_r = b.claimed_alibi_room
                task_lbl = b.own_history[-1][1] if b.own_history else "tasks"
                # Name a real witness if this bot saw someone recently!
                buddy = next((s for s in reversed(b.sightings) if s.perceived_id != speaker.id and (now - s.ts) < 28.0), None)
                if buddy:
                    reply = f"No it's NOT me! I was in {real_r} ({task_lbl}) — ask {buddy.perceived_name}, I literally saw them in {buddy.room}!"
                else:
                    reply = f"Wait what?! I'm Crewmate, I was just in {real_r} doing {task_lbl}! Don't throw the vote on me!"
            b.pending_replies.append((now + random.uniform(0.9, 1.8), reply))
            responders_queued += 1
            continue

        # 2. Speaker claimed their OWN location ("I was in MedBay" / "I was with Blue") -> CROSS-CHECK AGAINST MEMORY!
        if is_self_alibi and not speaker.is_bot:
            if room_mentioned:
                # Check where this bot ACTUALLY saw the human recently!
                last_s = next((s for s in reversed(b.sightings) if s.perceived_id == speaker.id and (now - s.ts) < 28.0), None)
                if last_s:
                    if last_s.room == room_mentioned or last_s.room in ROOM_NEIGHBORS.get(room_mentioned, set()):
                        if speaker.id in b.suspicion:
                            b.suspicion[speaker.id] -= 26.0
                        if responders_queued < 2 and bot.role == "crewmate":
                            b.pending_replies.append((now + random.uniform(1.1, 2.2), f"Can confirm! I actually saw {speaker.name} in {last_s.room} right before the meeting."))
                            responders_queued += 1
                    else:
                        # CAUGHT IN A LIE!!
                        if speaker.id in b.suspicion:
                            b.suspicion[speaker.id] += 55.0 if (body_room and last_s.room == body_room) else 36.0
                        if responders_queued < 2 and bot.role == "crewmate":
                            b.pending_replies.append((now + random.uniform(1.0, 2.0), f"WAIT A MINUTE {speaker.name}, you're lying!! I literally saw you in {last_s.room}, NOT {room_mentioned}!"))
                            responders_queued += 1
            if bot in targets and ("with " in low or "vouch" in low):
                bt = b.buddy_time.get(speaker.id)
                if bt and bt[0] >= 2.5 and (now - bt[2]) < 24.0:
                    if speaker.id in b.suspicion:
                        b.suspicion[speaker.id] -= 32.0
                    if responders_queued < 2:
                        b.pending_replies.append((now + random.uniform(1.0, 1.9), f"Yeah I can vouch for {speaker.name}, we were together in {bt[1]}!"))
                        responders_queued += 1
                elif responders_queued < 2 and bot.role == "crewmate":
                    if speaker.id in b.suspicion:
                        b.suspicion[speaker.id] += 30.0
                    b.pending_replies.append((now + random.uniform(1.0, 1.9), f"Huh? You were NOT with me, {speaker.name}! I was in {b.claimed_alibi_room}!"))
                    responders_queued += 1

        # 3. Speaker accused ANOTHER player -> weigh accusation against own memory & hard clears!
        if is_accuse and targets:
            for t in targets:
                if t.id not in b.suspicion:
                    continue
                if t.id in b.hard_cleared:
                    # Contradicts a visual task clear!
                    if not speaker.is_bot and responders_queued < 2 and bot.role == "crewmate":
                        b.pending_replies.append((now + random.uniform(1.2, 2.3), f"Hold on {speaker.name}, {t.name} is hard-cleared! I watched them do a visual task earlier."))
                        responders_queued += 1
                    continue
                delta = (36.0 if ("kill" in low or "vent" in low or "shift" in low) else 20.0) * speaker_cred
                # Reduce if bot has buddy alibi for target (Shapeshifter awareness!)
                bt = b.buddy_time.get(t.id)
                if bt and bt[0] >= 4.0 and (now - bt[2]) < 20.0 and body_room and bt[1] != body_room:
                    b.ss_suspected = True
                    delta *= 0.25
                    if not speaker.is_bot and responders_queued < 2 and bot.role == "crewmate":
                        b.pending_replies.append((now + random.uniform(1.2, 2.3), f"Wait, {t.name} was with me in {bt[1]}! If you saw {t.name}, it might be a Shapeshifter!"))
                        responders_queued += 1
                b.suspicion[t.id] += delta
                if not speaker.is_bot and responders_queued < 1 and delta >= 22.0 and random.random() < 0.55:
                    if bot.role == "impostor" and t.role == "impostor":
                        b.pending_replies.append((now + random.uniform(1.3, 2.4), f"Are you sure it's {t.name}? Could easily be a Shapeshifter, don't rush it."))
                    else:
                        b.pending_replies.append((now + random.uniform(1.3, 2.4), f"Good call {speaker.name} — {t.name} is looking pretty sus to me too."))
                    responders_queued += 1

        # 4. Speaker DEFENDED a teammate -> acknowledge vouch & adjust suspicion!
        if is_defend and targets and not is_accuse:
            for t in targets:
                if t.id in b.suspicion:
                    b.suspicion[t.id] -= 22.0 * speaker_cred
                    if not speaker.is_bot and responders_queued < 1 and random.random() < 0.65:
                        if b.suspicion[t.id] > 60.0:
                            b.pending_replies.append((now + random.uniform(1.1, 2.0), f"Sorry {speaker.name}, I literally saw {t.name} do it — unless it was a Shapeshifter!"))
                        else:
                            b.pending_replies.append((now + random.uniform(1.1, 2.0), f"Okay, if you're vouching for {t.name} I'll trust them for now."))
                        responders_queued += 1

        # 5. Speaker asked a question ("where?", "who?", "any info?") -> helpful bot answers!
        if is_question and not speaker.is_bot and responders_queued < 1:
            if "where" in low and body_room:
                b.pending_replies.append((now + random.uniform(0.8, 1.5), f"Body was in {body_room}! I was over in {b.fake_alibi_room if bot.role == 'impostor' else b.claimed_alibi_room}."))
                responders_queued += 1
            elif ("who" in low or "sus" in low or "info" in low):
                top_id, top_sc = _top_suspect(b)
                if top_id and top_sc >= 30.0:
                    t_obj = room_obj.get_player(top_id)
                    if t_obj and t_obj.alive:
                        b.pending_replies.append((now + random.uniform(1.0, 1.9), f"Right now I'm mostly eyeing {t_obj.name}, haven't cleared them yet."))
                        responders_queued += 1
                else:
                    last_s = next((s for s in reversed(b.sightings) if (now - s.ts) < 35.0), None)
                    if last_s:
                        b.pending_replies.append((now + random.uniform(1.0, 1.9), f"Not sure yet — I saw {last_s.perceived_name} in {last_s.room} before the meeting."))
                        responders_queued += 1

        # 6. Shapeshifter or Skip callouts
        if mentions_ss:
            b.ss_suspected = True
        if is_skip and not speaker.is_bot:
            for pid in list(b.suspicion.keys()):
                if b.suspicion[pid] < 75.0:
                    b.suspicion[pid] -= 10.0


def choose_bot_vote(room_obj: Any, bot: Any, now: float) -> str:
    """Smart, evidence-based vote decision! Returns player_id or 'skip'."""
    b: BotBrain = bot.brain
    living = [p for p in room_obj.players if p.alive and p.id != bot.id]
    if not living:
        return "skip"

    # Impostor bot strategy: pile on framed crewmate if crewmates are voting someone, else skip!
    if bot.role == "impostor":
        # Check current votes cast so far by crewmates
        tally: dict[str, int] = {}
        for voter_id, target_id in room_obj.meeting.get("votes", {}).items():
            if target_id != "skip":
                t_obj = room_obj.get_player(target_id)
                if t_obj and t_obj.role == "crewmate":
                    tally[target_id] = tally.get(target_id, 0) + 1
        if tally:
            best_t = max(tally.items(), key=lambda kv: kv[1])[0]
            if tally[best_t] >= 1 and random.random() < 0.78:
                return best_t
        top_id, top_sc = _top_suspect(b)
        if top_id and top_sc >= 35.0:
            t_obj = room_obj.get_player(top_id)
            if t_obj and t_obj.role == "crewmate":
                return top_id
        return "skip"

    # Crewmate bot strategy: vote top suspect ONLY if suspicion clears evidence threshold!
    scored = sorted(
        [(p.id, b.suspicion.get(p.id, 0.0) + random.uniform(-4.0, 4.0)) for p in living],
        key=lambda kv: -kv[1],
    )
    top_id, top_sc = scored[0]
    second_sc = scored[1][1] if len(scored) > 1 else -50.0

    # Higher bar when Shapeshifter framing is suspected so bots don't recklessly eject an alibi'd crewmate!
    threshold = 56.0 if b.ss_suspected else 38.0
    if top_sc >= threshold and (top_sc - second_sc >= 12.0 or top_sc >= 85.0):
        return top_id
    return "skip"
