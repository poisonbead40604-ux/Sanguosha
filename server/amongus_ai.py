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
    career_sus: dict[str, float] = field(default_factory=dict)      # persistent cross-meeting suspicion memory!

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

    # Determine real vision radius (matches +10% less fog Grand Skeld FOV & adjustable lobby slider!)
    lights_out = room_obj.sabotage and room_obj.sabotage["kind"] == "lights"
    if bot.role == "impostor":
        vis_r = 305.0 * room_obj.config.get("impostor_vision", 1.35)
    else:
        base_v = 98.0 if lights_out else 228.0
        vis_r = base_v * room_obj.config.get("crew_vision", 1.10)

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

    # 2. Spot Dead Bodies (realistic human pacing — no instant cross-room body report spam!)
    if bot.role == "crewmate" and b.goal_kind != "report":
        for body in room_obj.bodies:
            if body.get("reported"):
                continue
            body_age = now - float(body.get("ts", body.get("time", 0.0)))
            if body_age < 2.2:
                continue  # Brief natural reaction window so killer can flee/vent
            if room_obj.sabotage and room_obj.sabotage["kind"] in ("reactor", "o2") and random.random() < 0.45:
                continue
            d = math.hypot(body["x"] - bot.x, body["y"] - bot.y)
            if d <= vis_r * 0.72 and has_line_of_sight(bot.x, bot.y, body["x"], body["y"], closed):
                b.goal_kind = "report"
                b.goal_data = {"body_id": body["id"], "x": body["x"], "y": body["y"]}
                b.path = find_path(bot.x, bot.y, body["x"], body["y"])
                b.pause_until = now + random.uniform(0.9, 1.8)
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
            spd = 275.0 * room_obj.config.get("player_speed", 1.25)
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
            if math.hypot(EMERGENCY_BUTTON["x"] - bot.x, EMERGENCY_BUTTON["y"] - bot.y) < 195.0:
                if not room_obj.sabotage and bot.emergencies_left > 0 and now >= room_obj.emergency_cd_until:
                    room_obj.start_meeting(bot, body=None)
                    return
            b.goal_kind = "idle"
        elif b.goal_kind == "task":
            b.goal_data["doing"] = True
            b.pause_until = now + random.uniform(1.9, 3.4)
        elif b.goal_kind == "buddy":
            # Stay near buddy briefly, then follow them or go do a task!
            b.pause_until = now + random.uniform(1.1, 2.2)
            b.goal_kind = "idle"
        elif b.goal_kind == "cams":
            bot.watching_cams = True
            b.watching_cams_until = now + random.uniform(6.5, 11.5)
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
        living_imps = sum(1 for p in room_obj.players if p.alive and p.role == "impostor")
        living_total = sum(1 for p in room_obj.players if p.alive)
        high_alert = living_imps >= 2 or living_total <= 5

        # 0. In 2-Impostor / endgame alert: Crewmates buddy up AND proactively watch Security Cams!
        if high_alert and random.random() < 0.34:
            # Prefer shadowing a hard-cleared or trusted player so Impostors can't get effortless solo kills!
            peers = [
                p for p in room_obj.players
                if p.alive and p.id != bot.id and not p.in_vent and b.career_sus.get(p.id, 0.0) < 20.0
            ]
            if peers:
                peers.sort(key=lambda o: (0 if o.id in b.hard_cleared else 1, math.hypot(o.x - bot.x, o.y - bot.y)))
                bud = peers[0]
                if math.hypot(bud.x - bot.x, bud.y - bot.y) > 95.0:
                    b.goal_kind = "buddy"
                    b.goal_room = get_room_at(bud.x, bud.y)
                    b.goal_data = {"buddy_id": bud.id, "label": f"grouping with {bud.name}"}
                    b.path = find_path(bot.x, bot.y, bud.x, bud.y)
                    b.next_replan_at = now + 3.0
                    return

        if high_alert and not room_obj.any_cam_active() and random.random() < 0.20:
            b.goal_kind = "cams"
            b.goal_room = "Security"
            b.goal_data = {"label": "Security Cameras"}
            b.path = find_path(bot.x, bot.y, SECURITY_CONSOLE["x"], SECURITY_CONSOLE["y"] + 45)
            return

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
        # IMPOSTOR BOT: Mix faking tasks & hunting isolated crewmates (don't insta-hunt every second!)
        if now >= bot.kill_cd_until and random.random() < 0.36:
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
            # Natural human timing so Impostor bots don't frame-1 insta-kill every cooldown tick
            if can_strike and random.random() < 0.30:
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

def _short_room(r: str | None) -> str:
    if not r:
        return "hall"
    m = {
        "Cafeteria": "cafe", "Electrical": "elec", "Navigation": "nav",
        "Communications": "comms", "Security": "sec", "MedBay": "medbay",
        "Upper Engine": "upper", "Lower Engine": "lower", "Weapons": "weapons",
        "Reactor": "reactor", "Storage": "storage", "Admin": "admin",
        "Shields": "shields", "O2": "o2", "Upper Hall": "upper hall",
        "West Hall": "west hall", "Lower Hall": "lower hall",
        "Central Hall": "central hall", "Weapons Hall": "weapons hall",
        "East Hall": "east hall", "Shields Hall": "shields hall",
    }
    return m.get(r, r.lower())


def _short_task(r: str | None) -> str:
    t = FAKE_TASKS_BY_ROOM.get(r or "", "tasks").lower()
    t = t.replace("empty chute", "trash").replace("download data", "download").replace("clean o2 filter", "o2 filter")
    t = t.replace("fuel engines", "fuel").replace("fix wiring", "wires").replace("unlock manifolds", "manifolds")
    return t


def init_bots_for_meeting(room_obj: Any, now: float):
    """Initialize every living bot's suspicion table, real/fake alibi, and staggered speaking schedule."""
    body_room = room_obj.meeting.get("body_room")
    victim_id = room_obj.meeting.get("victim_id")
    reporter_id = room_obj.meeting.get("reporter_id")
    living = [p for p in room_obj.players if p.alive]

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
        # Carry over 32% of solid prior-round suspicion so repeat suspects don't get infinite free passes!
        b.suspicion = {
            p.id: round(max(-35.0, min(35.0, b.career_sus.get(p.id, 0.0) * 0.32)), 1)
            for p in living if p.id != bot.id
        }

        real_room = b.own_history[-1][0] if b.own_history else get_room_at(bot.x, bot.y)
        b.claimed_alibi_room = real_room
        if bot.role == "impostor":
            b.fake_alibi_room = random.choice(far_rooms) if (real_room == body_room or real_room in ROOM_NEIGHBORS.get(body_room or "", set())) else real_room
        else:
            b.fake_alibi_room = real_room

        for pid in b.hard_cleared:
            if pid in b.suspicion:
                b.suspicion[pid] = -95.0

        # Sharper human-like suspicion weights (real pressure on careless Impostors, especially in 2-Imp mode!)
        for s in b.sightings:
            if s.perceived_id == bot.id or s.perceived_id not in b.suspicion:
                continue
            age = now - s.ts
            if s.kind == "kill" and age < 90.0:
                b.suspicion[s.perceived_id] += 110.0
            elif s.kind == "vent" and age < 90.0:
                b.suspicion[s.perceived_id] += 100.0
            elif s.kind == "shift" and age < 90.0:
                b.suspicion[s.perceived_id] += 110.0
            elif body_room and age < 26.0:
                if s.room == body_room:
                    b.suspicion[s.perceived_id] += 36.0 if s.perceived_id != reporter_id else 8.0
                elif s.room in ROOM_NEIGHBORS.get(body_room, set()):
                    b.suspicion[s.perceived_id] += 18.0
                elif age < 14.0:
                    b.suspicion[s.perceived_id] -= 22.0

        for pid, (sec_tog, broom, bts) in b.buddy_time.items():
            if pid in b.suspicion and sec_tog >= 3.5 and (now - bts) < 20.0:
                if body_room and broom != body_room and broom not in ROOM_NEIGHBORS.get(body_room, set()):
                    b.suspicion[pid] -= 44.0

        # Save solid positive suspicion into career_sus for next round memory
        for pid, sc in b.suspicion.items():
            if sc > 18.0:
                b.career_sus[pid] = max(b.career_sus.get(pid, 0.0), sc)

        if bot.role == "impostor":
            for other in living:
                if other.role == "impostor" and other.id in b.suspicion:
                    b.suspicion[other.id] = -120.0

        if bot.id == reporter_id:
            b.next_speak_at = now + random.uniform(0.9, 1.6)
        else:
            b.next_speak_at = now + random.uniform(2.6, 6.8) + (idx % 4) * 1.2

        disc_end = room_obj.meeting["voting_starts_at"]
        b.vote_at = disc_end + random.uniform(3.0, 12.0)


def tick_bots_in_meeting(room_obj: Any, now: float) -> bool:
    m = room_obj.meeting
    if not m:
        return False
    living_bots = [p for p in room_obj.players if p.alive and p.is_bot]
    changed = False

    for bot in living_bots:
        b: BotBrain = bot.brain

        if b.pending_replies:
            ready = [item for item in b.pending_replies if now >= item[0]]
            if ready:
                b.pending_replies = [item for item in b.pending_replies if now < item[0]]
                _, msg_txt = ready[0]
                room_obj.post_chat(bot, msg_txt.lower(), from_ai=True)
                b.spoke_count += 1
                b.next_speak_at = max(b.next_speak_at, now + random.uniform(4.5, 8.0))
                changed = True
                continue

        if b.spoke_count < 2 and now >= b.next_speak_at and now < m["ends_at"] - 3.0:
            line = _compose_bot_remark(room_obj, bot, now)
            if line:
                room_obj.post_chat(bot, line.lower(), from_ai=True)
                changed = True
            b.spoke_count += 1
            b.next_speak_at = now + random.uniform(9.0, 16.0)

        if not b.voted and now >= m["voting_starts_at"] and now >= b.vote_at:
            target = choose_bot_vote(room_obj, bot, now)
            b.voted = True
            room_obj.cast_vote(bot, target)
            changed = True
    return changed


def _compose_bot_remark(room_obj: Any, bot: Any, now: float) -> str | None:
    if room_obj.config.get("lang") == "zh":
        return _build_zh_remark(room_obj, bot, now)
    b: BotBrain = bot.brain
    m = room_obj.meeting
    body_room = m.get("body_room")
    br = _short_room(body_room)
    victim_name = (m.get("victim_name") or "them").lower()
    reporter_id = m.get("reporter_id")

    # 1. REPORTER opens naturally like a real player!
    if bot.id == reporter_id and b.spoke_count == 0:
        if bot.role == "impostor":
            sg = _pick_plausible_scapegoat(room_obj, bot, body_room)
            if sg and random.random() < 0.50:
                return random.choice([
                    f"{br}, i think i saw {sg.name.lower()} running out",
                    f"body in {br} saw {sg.name.lower()} near there",
                ])
            return random.choice([f"body in {br} anyone near?", f"{br}, walked in and found {victim_name}"])

        crime = next((s for s in reversed(b.sightings) if s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            cn = crime.perceived_name.lower()
            cr = _short_room(crime.room)
            via = " on cams" if "cams" in crime.extra else ""
            if crime.kind == "kill":
                return random.choice([f"its {cn}!! literally watched {cn} kill in {cr}{via}", f"vote {cn} i saw them kill in {cr}{via}"])
            if crime.kind == "vent":
                return f"yo {cn} just vented in {cr}{via}"
            if crime.kind == "shift":
                return f"saw {cn} shapeshift in {cr}{via} vote {cn}"

        if body_room:
            near_s = next((s for s in reversed(b.sightings) if s.kind == "seen" and (now - s.ts) < 25.0 and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), None)
            if near_s:
                return f"body in {br}, saw {near_s.perceived_name.lower()} around {_short_room(near_s.room)} right before"
            return random.choice([f"{br}, didnt see anyone", f"found {victim_name} in {br} where was everyone"])
        return "called meeting any info?"

    # 2. CREWMATE shares real memory in casual lowercase gamer style!
    if bot.role == "crewmate" and b.spoke_count == 0:
        crime = next((s for s in reversed(b.sightings) if s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            cn = crime.perceived_name.lower()
            cr = _short_room(crime.room)
            via = " on cams" if "cams" in crime.extra else ""
            if crime.kind == "kill":
                return f"bro its {cn} i saw them kill in {cr}{via}"
            if crime.kind == "vent":
                return f"wait {cn} vented in {cr}{via}!"
            if crime.kind == "shift":
                return f"yo i caught {cn} shifting in {cr}"

        # Shapeshifter alibi clash check!
        for pid, (sec_tog, broom, bts) in b.buddy_time.items():
            if sec_tog >= 4.0 and (now - bts) < 20.0 and pid in m.get("accused_ids", set()):
                p_obj = room_obj.get_player(pid)
                if p_obj and p_obj.alive and body_room and broom != body_room:
                    b.ss_suspected = True
                    pn = p_obj.name.lower()
                    if room_obj.config.get("shapeshifter_enabled", True):
                        return f"wait nah {pn} was w me in {_short_room(broom)} might be ss"
                    return f"nah {pn} was with me in {_short_room(broom)} the whole time"

        for pid in b.hard_cleared:
            p_obj = room_obj.get_player(pid)
            if p_obj and p_obj.alive and random.random() < 0.45:
                return f"{p_obj.name.lower()} did visual task earlier theyre safe"

        recent_seen = [s for s in reversed(b.sightings) if s.kind in ("seen", "cams_seen") and (now - s.ts) < 35.0]
        my_r = _short_room(b.claimed_alibi_room)
        if recent_seen:
            pick = next((s for s in recent_seen if body_room and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), recent_seen[0])
            pn = pick.perceived_name.lower()
            pr = _short_room(pick.room)
            if body_room and (pick.room == body_room or pick.room in ROOM_NEIGHBORS.get(body_room, set())):
                return random.choice([
                    f"i was in {my_r}, saw {pn} over by {pr} tho",
                    f"{pn} where were u? i saw u near {pr}",
                ])
            return random.choice([
                f"i was in {my_r}, passed {pn} in {pr}",
                f"saw {pn} in {pr}, i was doing tasks in {my_r}",
            ])

        return random.choice([
            f"i was in {my_r} doing {_short_task(b.claimed_alibi_room)}",
            f"was over in {my_r} didnt see anyone near {br}",
            f"where?" if not body_room else f"i was in {my_r} nowhere near {br}",
        ])

    # 3. IMPOSTOR blends in with short casual lowercase lies!
    if bot.role == "impostor" and b.spoke_count == 0:
        fr = _short_room(b.fake_alibi_room)
        ft = _short_task(b.fake_alibi_room)
        accused = list(m.get("accused_ids", set()))
        if accused and random.random() < 0.45:
            t_obj = room_obj.get_player(accused[0])
            if t_obj and t_obj.alive and t_obj.role == "crewmate":
                return f"i was doing {ft} in {fr}, {t_obj.name.lower()} does seem kinda sus ngl"
        return random.choice([
            f"i was in {fr} doing {ft}",
            f"was in {fr} the whole time, anyone got proof?",
            f"just did {ft} in {fr}, skip?",
        ])

    if b.spoke_count == 1:
        top_id, top_sc = _top_suspect(b)
        if top_sc >= 54.0 and top_id:
            t_obj = room_obj.get_player(top_id)
            if t_obj and t_obj.alive:
                return random.choice([f"im voting {t_obj.name.lower()}", f"yeah voting {t_obj.name.lower()}"])
        if random.random() < 0.45:
            return random.choice(["idk skip?", "no solid proof yet im skipping", "skip on this one?"])
    return None


def _pick_plausible_scapegoat(room_obj: Any, imp_bot: Any, body_room: str | None):
    candidates = [p for p in room_obj.players if p.alive and p.role == "crewmate" and p.id != imp_bot.id]
    if not candidates:
        return None
    soft = [p for p in candidates if p.id not in imp_bot.brain.hard_cleared]
    return random.choice(soft or candidates)


def _top_suspect(b: BotBrain) -> tuple[str | None, float]:
    best_id, best_sc = None, -999.0
    for pid, sc in b.suspicion.items():
        if sc > best_sc:
            best_sc = sc
            best_id = pid
    return best_id, best_sc


ROOM_ZH_AI: dict[str, str] = {
    "Cafeteria": "餐厅", "Weapons": "武器室", "O2": "氧气室", "Navigation": "导航室",
    "Shields": "护盾室", "Communications": "通讯室", "Storage": "储藏室", "Admin": "管理室",
    "Electrical": "电力室", "Lower Engine": "下引擎室", "Reactor": "反应堆", "Security": "监控室",
    "Upper Engine": "上引擎室", "MedBay": "医疗室",
    "Upper Hall": "北走廊", "West Hall": "西走廊", "Lower Hall": "南走廊",
    "Central Hall": "中央走廊", "Weapons Hall": "武器走廊", "East Hall": "东走廊", "Shields Hall": "护盾走廊",
}
COLOR_ZH_AI: dict[str, str] = {
    "red": "红", "blue": "蓝", "green": "绿", "pink": "粉", "orange": "橙", "yellow": "黄",
    "black": "黑", "white": "白", "purple": "紫", "brown": "棕", "cyan": "青", "lime": "浅绿",
}
TASK_ZH_AI: dict[str, str] = {
    "Cafeteria": "下载数据", "Weapons": "打陨石", "O2": "清理氧气滤网", "Navigation": "规划航线",
    "Shields": "开护盾", "Communications": "下载数据", "Storage": "加油", "Admin": "刷卡",
    "Electrical": "接电线", "Lower Engine": "给引擎加油", "Reactor": "解锁面板",
    "Security": "看监控", "Upper Engine": "给引擎加油", "MedBay": "检测样本",
}


def _zh_room(room: str | None) -> str:
    if not room:
        return "走廊"
    return ROOM_ZH_AI.get(room, room)


def _zh_task(room: str | None) -> str:
    if not room:
        return "做任务"
    return TASK_ZH_AI.get(room, "做任务")


def _build_zh_remark(room_obj: Any, bot: Any, now: float) -> str | None:
    b: BotBrain = bot.brain
    m = room_obj.meeting
    if not m:
        return None
    body_room = m.get("body_room")
    br = _zh_room(body_room)
    victim_name = m.get("victim_name") or "有人"
    is_reporter = m.get("reporter_id") == bot.id

    if is_reporter and b.spoke_count == 0:
        if bot.role == "impostor":
            if random.random() < 0.35:
                sc = _pick_plausible_scapegoat(room_obj, bot, body_room)
                if sc:
                    return f"尸体在{br}，刚刚好像看到{sc.name}从那边跑过去"
            return random.choice([f"尸体在{br}，附近有人吗", f"在{br}发现{victim_name}的尸体"])
        crime = next((s for s in reversed(b.sightings) if s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            cn, cr = crime.perceived_name, _zh_room(crime.room)
            via = "监控看到" if "cams" in crime.extra else "亲眼看到"
            if crime.kind == "kill":
                return f"就是{cn}！！我{via}他在{cr}刀人，直接投{cn}"
            if crime.kind == "vent":
                return f"{cn}刚才在{cr}钻管道了，直接投他"
            if crime.kind == "shift":
                return f"我看到{cn}在{cr}变形了，投{cn}"
        if body_room:
            near_s = next((s for s in reversed(b.sightings) if s.kind == "seen" and (now - s.ts) < 25.0 and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), None)
            if near_s:
                return f"尸体在{br}，刚才看到{near_s.perceived_name}在{_zh_room(near_s.room)}附近"
            return random.choice([f"尸体在{br}，没看到人", f"在{br}找到{victim_name}，大家都在哪"])
        return "开会了，大家有什么信息吗"

    if bot.role == "crewmate" and b.spoke_count == 0:
        crime = next((s for s in reversed(b.sightings) if s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            cn, cr = crime.perceived_name, _zh_room(crime.room)
            if crime.kind == "kill":
                return f"实锤{cn}，我刚看到他在{cr}刀人"
            if crime.kind == "vent":
                return f"{cn}在{cr}钻管道了！"
            if crime.kind == "shift":
                return f"看到{cn}在{cr}变形了"
        for pid, (sec_tog, broom, bts) in b.buddy_time.items():
            if sec_tog >= 4.0 and (now - bts) < 20.0 and pid in m.get("accused_ids", set()):
                p_obj = room_obj.get_player(pid)
                if p_obj and p_obj.alive and body_room and broom != body_room:
                    b.ss_suspected = True
                    return f"等等，{p_obj.name}一直和我待在{_zh_room(broom)}，可能是变形者"
        for pid in b.hard_cleared:
            p_obj = room_obj.get_player(pid)
            if p_obj and p_obj.alive and random.random() < 0.45:
                return f"{p_obj.name}刚才做过可视化任务，他是好人"
        recent_seen = [s for s in reversed(b.sightings) if s.kind in ("seen", "cams_seen") and (now - s.ts) < 35.0]
        my_r = _zh_room(b.claimed_alibi_room)
        if recent_seen:
            pick = next((s for s in recent_seen if body_room and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), recent_seen[0])
            pn, pr = pick.perceived_name, _zh_room(pick.room)
            if body_room and (pick.room == body_room or pick.room in ROOM_NEIGHBORS.get(body_room, set())):
                return f"我在{my_r}，刚才看到{pn}在{pr}附近"
            return random.choice([f"我在{my_r}做任务，路过{pr}看到{pn}", f"在{pr}见过{pn}，我一直在{my_r}"])
        return random.choice([f"我在{my_r}{_zh_task(b.claimed_alibi_room)}", f"我一直在{my_r}，没去过{br}"])

    if bot.role == "impostor" and b.spoke_count == 0:
        fr, ft = _zh_room(b.fake_alibi_room), _zh_task(b.fake_alibi_room)
        accused = list(m.get("accused_ids", set()))
        if accused and random.random() < 0.45:
            t_obj = room_obj.get_player(accused[0])
            if t_obj and t_obj.alive and t_obj.role == "crewmate":
                return f"我刚才在{fr}{ft}，感觉{t_obj.name}确实有点可疑"
        return random.choice([f"我在{fr}{ft}", f"一直在{fr}做任务，有实锤吗", f"刚在{fr}做完{ft}，先过？"])

    if b.spoke_count == 1:
        top_id, top_sc = _top_suspect(b)
        if top_sc >= 54.0 and top_id:
            t_obj = room_obj.get_player(top_id)
            if t_obj and t_obj.alive:
                return f"我投{t_obj.name}"
        if random.random() < 0.45:
            return random.choice(["没实锤先过吧", "信息不够，我先跳过", "这轮过吧"])
    return None


def _extract_mentioned_players(room_obj: Any, text_low: str, speaker_id: str) -> list[Any]:
    found = []
    for p in room_obj.players:
        if not p.alive:
            continue
        nm = p.name.lower()
        col = p.color.lower()
        col_zh = COLOR_ZH_AI.get(col, "")
        matched = bool(re.search(rf"\b{re.escape(nm)}\b", text_low) or re.search(rf"\b{re.escape(col)}\b", text_low))
        if not matched and col_zh and col_zh in text_low:
            matched = True
        if not matched and nm in text_low and any(ord(ch) > 127 for ch in text_low):
            matched = True
        if matched and p not in found:
            found.append(p)
    return found


def _extract_mentioned_room(text_low: str) -> str | None:
    for canonical, zh in ROOM_ZH_AI.items():
        if zh in text_low:
            return canonical
    for alias, canonical in sorted(ROOM_ALIASES.items(), key=lambda kv: -len(kv[0])):
        if re.search(rf"\b{re.escape(alias)}\b", text_low):
            return canonical
    return None


def on_chat_message(room_obj: Any, speaker: Any, text: str, now: float):
    """EVERY message (Human OR Bot!) is understood & replied to properly in casual lowercase gamer chat!"""
    m = room_obj.meeting
    if not m:
        return
    low = text.lower().strip()
    mentioned = _extract_mentioned_players(room_obj, low, speaker.id)
    room_mentioned = _extract_mentioned_room(low)
    body_room = m.get("body_room")
    br = _short_room(body_room)
    sp_nm = speaker.name.lower()

    zh = room_obj.config.get("lang") == "zh" or any(ord(ch) > 127 for ch in text)
    is_accuse = any(w in low for w in ("sus", "vote", "killed", "kill", "vent", "vented", "impostor", "imp", "shifted", "shapeshift", "faked", "lying", "liar", "cap", "self", "it's ", "its ", "eject", "did it", "可疑", "投", "刀", "钻管道", "管道", "内鬼", "狼", "说谎", "假任务", "自刀"))
    is_defend = any(w in low for w in ("safe", "clear", "vouch", "trust", "innocent", "not ", "scanned", "was with", "with me", "w me", "alibi", "wasnt", "wasn't", "didn't", "didnt", "好人", "清白", "保", "相信", "不是", "扫描", "和我一起"))
    is_self_alibi = any(w in low for w in ("i was", "im in", "i'm in", "doing ", "my task", "not me", "trust me", "was with", "w ", "i scanned", "im crew", "i'm crew", "我在", "我刚才在", "我在做", "不是我", "我是好人", "我是船员"))
    is_question = "?" in low or "？" in low or any(w in low for w in ("where", "who", "what", "why", "proof", "anyone see", "did u", "did you", "u see", "info", "在哪", "哪里", "谁", "为什么", "证据", "实锤", "看到", "信息"))
    is_skip = any(w in low for w in ("skip", "no proof", "dont vote", "don't vote", "跳过", "先过", "过吧", "不投"))
    mentions_ss = any(w in low for w in ("shapeshifter", "shifter", " ss", "ss ", "shifted", "disguise", "framed", "fake ", "变形", "伪装", "嫁祸"))
    is_casual = any(w in low for w in ("hi", "yo", "hey", "hello", "lol", "lmao", "bruh", "bro", "ok", "okay", "aight", "bet", "wait", "idk", "哈哈", "好的", "行", "等等", "不知道"))

    if zh and not speaker.is_bot:
        targets = [p for p in mentioned if p.id != speaker.id]
        if is_accuse and targets:
            for t in targets:
                m.setdefault("accused_ids", set()).add(t.id)
        living_bots = [p for p in room_obj.players if p.alive and p.is_bot and p.id != speaker.id]
        random.shuffle(living_bots)
        rq = 0
        for bot in living_bots:
            b: BotBrain = bot.brain
            if bot in targets and is_question and not is_accuse and len(b.pending_replies) < 2:
                loc = _zh_room(b.fake_alibi_room if bot.role == "impostor" else b.claimed_alibi_room)
                tsk = _zh_task(b.fake_alibi_room if bot.role == "impostor" else b.claimed_alibi_room)
                b.pending_replies.append((now + random.uniform(0.7, 1.4), f"我刚才在{loc}{tsk}"))
                rq += 1
                continue
            if is_accuse and bot in targets and len(b.pending_replies) < 2:
                b.defended_this_meeting = True
                loc = _zh_room(b.fake_alibi_room if bot.role == "impostor" else b.claimed_alibi_room)
                if bot.role == "impostor":
                    rep = random.choice([f"不是我啊，我一直在{loc}做任务", f"别乱推我啊{speaker.name}，可能是变形者"])
                    if speaker.id in b.suspicion:
                        b.suspicion[speaker.id] += 26.0
                else:
                    rep = random.choice([f"真不是我，我刚一直在{loc}", f"我是船员啊，刚才在{loc}做任务"])
                b.pending_replies.append((now + random.uniform(0.8, 1.5), rep))
                rq += 1
                continue
            if is_accuse and targets:
                for t in targets:
                    if t.id in b.suspicion and t.id not in b.hard_cleared:
                        b.suspicion[t.id] += 22.0
                if rq < 1:
                    b.pending_replies.append((now + random.uniform(0.9, 1.7), f"真的吗？那我盯着点{targets[0].name}"))
                    rq += 1
                    continue
            if is_defend and targets:
                for t in targets:
                    if t.id in b.suspicion:
                        b.suspicion[t.id] -= 20.0
                if rq < 1:
                    b.pending_replies.append((now + random.uniform(0.9, 1.7), f"行，既然你保{targets[0].name}那我先不投他"))
                    rq += 1
                    continue
            if mentions_ss:
                b.ss_suspected = True
                if rq < 1:
                    b.pending_replies.append((now + random.uniform(0.9, 1.6), "对，这局有变形者，没实锤别乱投"))
                    rq += 1
                    continue
            if is_skip and rq < 1:
                for pid in list(b.suspicion.keys()):
                    if b.suspicion[pid] < 72.0:
                        b.suspicion[pid] *= 0.80
                b.pending_replies.append((now + random.uniform(0.9, 1.6), "同意，信息不够先跳过吧"))
                rq += 1
                continue
            if is_question and rq < 1:
                if ("在哪" in low or "哪里" in low) and body_room:
                    loc = _zh_room(b.fake_alibi_room if bot.role == "impostor" else b.claimed_alibi_room)
                    b.pending_replies.append((now + random.uniform(0.7, 1.3), f"尸体在{_zh_room(body_room)}，我刚才在{loc}"))
                    rq += 1
                elif "证据" in low or "实锤" in low or "为什么" in low:
                    b.pending_replies.append((now + random.uniform(0.8, 1.5), "目前还没有实锤，感觉可以先过"))
                    rq += 1
                else:
                    top_id, top_sc = _top_suspect(b)
                    if top_id and top_sc >= 26.0:
                        t_obj = room_obj.get_player(top_id)
                        if t_obj and t_obj.alive:
                            b.pending_replies.append((now + random.uniform(0.8, 1.5), f"感觉{t_obj.name}有点可疑"))
                            rq += 1
                    else:
                        b.pending_replies.append((now + random.uniform(0.8, 1.5), "暂时没啥线索，先听听大家怎么说"))
                        rq += 1
        return

    targets = [p for p in mentioned if p.id != speaker.id]
    if is_accuse and targets:
        for t in targets:
            m.setdefault("accused_ids", set()).add(t.id)

    living_bots = [p for p in room_obj.players if p.alive and p.is_bot and p.id != speaker.id]
    random.shuffle(living_bots)
    responders_queued = 0

    for bot in living_bots:
        b: BotBrain = bot.brain
        speaker_cred = 1.0 if speaker.id in b.hard_cleared else (0.78 if not speaker.is_bot else 0.70)

        # 1. Direct question TO THIS SPECIFIC BOT ("red where were u?", "blue what task?", "nova did u kill?")
        if not speaker.is_bot and bot in targets and is_question and not is_accuse and len(b.pending_replies) < 2:
            if bot.role == "impostor":
                fr = _short_room(b.fake_alibi_room)
                ft = _short_task(b.fake_alibi_room)
                reply = random.choice([f"i was in {fr} doing {ft}", f"was doing {ft} in {fr}, didnt see anything"])
            else:
                rr = _short_room(b.claimed_alibi_room)
                rt = _short_task(b.claimed_alibi_room)
                buddy = next((s for s in reversed(b.sightings) if s.perceived_id != speaker.id and (now - s.ts) < 28.0), None)
                if buddy:
                    reply = f"i was in {rr} doing {rt}, saw {buddy.perceived_name.lower()} in {_short_room(buddy.room)}"
                else:
                    reply = f"was in {rr} doing {rt}"
            b.pending_replies.append((now + random.uniform(0.7, 1.4), reply))
            responders_queued += 1
            continue

        # 2. Human or Bot ACCUSED THIS BOT directly -> Defend or LIE (allows multi-turn back-and-forth!)
        if is_accuse and bot in targets and len(b.pending_replies) < 2:
            if not b.defended_this_meeting or not speaker.is_bot:
                b.defended_this_meeting = True
                if bot.role == "impostor":
                    fr = _short_room(b.fake_alibi_room)
                    ft = _short_task(b.fake_alibi_room)
                    reply = random.choice([
                        f"bro what i was literally in {fr} doing {ft}",
                        f"cap i wasnt even near {br}, why u pushing me {sp_nm}",
                        f"nah thats cap i was in {fr}, u acting kinda sus {sp_nm}",
                        f"wait could be ss? i was literally in {fr} the whole time",
                    ])
                    if speaker.id in b.suspicion:
                        b.suspicion[speaker.id] += 28.0
                else:
                    rr = _short_room(b.claimed_alibi_room)
                    rt = _short_task(b.claimed_alibi_room)
                    buddy = next((s for s in reversed(b.sightings) if s.perceived_id != speaker.id and (now - s.ts) < 28.0), None)
                    if buddy:
                        reply = random.choice([
                            f"bro its not me i was in {rr} ask {buddy.perceived_name.lower()}",
                            f"nah i was doing {rt} in {rr}, {buddy.perceived_name.lower()} saw me",
                        ])
                    else:
                        reply = random.choice([
                            f"wait what im crewmate i was in {rr} doing {rt}",
                            f"nah bro dont throw i was literally in {rr}",
                        ])
                b.pending_replies.append((now + random.uniform(0.8, 1.6), reply))
                responders_queued += 1
                continue

        # 3. Human asked "anyone see <player>?" or "where was <player>?" -> Bots check memory!
        if not speaker.is_bot and targets and ("see" in low or "saw" in low or "where" in low) and bot not in targets and responders_queued < 2:
            t = targets[0]
            last_t = next((s for s in reversed(b.sightings) if s.perceived_id == t.id and (now - s.ts) < 40.0), None)
            if last_t and bot.role == "crewmate":
                b.pending_replies.append((now + random.uniform(0.8, 1.6), f"yeah i saw {t.name.lower()} in {_short_room(last_t.room)}"))
                responders_queued += 1
                continue

        # 4. Human gave their OWN alibi ("i was in medbay", "i was with blue") -> CROSS-CHECK MEMORY!
        if is_self_alibi and not speaker.is_bot:
            if room_mentioned:
                last_s = next((s for s in reversed(b.sightings) if s.perceived_id == speaker.id and (now - s.ts) < 30.0), None)
                if last_s:
                    lr = _short_room(last_s.room)
                    mr = _short_room(room_mentioned)
                    if last_s.room == room_mentioned or last_s.room in ROOM_NEIGHBORS.get(room_mentioned, set()):
                        if speaker.id in b.suspicion:
                            b.suspicion[speaker.id] -= 26.0
                        if responders_queued < 1 and bot.role == "crewmate":
                            b.pending_replies.append((now + random.uniform(0.9, 1.8), f"yeah true i saw {sp_nm} in {lr}"))
                            responders_queued += 1
                    else:
                        if speaker.id in b.suspicion:
                            b.suspicion[speaker.id] += 54.0 if (body_room and last_s.room == body_room) else 34.0
                        if responders_queued < 1 and bot.role == "crewmate":
                            b.pending_replies.append((now + random.uniform(0.9, 1.7), f"nah ur lying {sp_nm} i literally saw u in {lr} not {mr}"))
                            responders_queued += 1
                elif responders_queued < 1 and random.random() < 0.35:
                    b.pending_replies.append((now + random.uniform(1.1, 2.0), f"aight i didnt see u in {_short_room(room_mentioned)} but ok"))
                    responders_queued += 1
            if bot in targets and ("with" in low or "w " in low or "vouch" in low):
                bt = b.buddy_time.get(speaker.id)
                if bt and bt[0] >= 2.2 and (now - bt[2]) < 26.0:
                    if speaker.id in b.suspicion:
                        b.suspicion[speaker.id] -= 34.0
                    if responders_queued < 2:
                        b.pending_replies.append((now + random.uniform(0.8, 1.6), f"yeah i can vouch for {sp_nm} we were in {_short_room(bt[1])}"))
                        responders_queued += 1
                elif responders_queued < 2 and bot.role == "crewmate":
                    if speaker.id in b.suspicion:
                        b.suspicion[speaker.id] += 32.0
                    b.pending_replies.append((now + random.uniform(0.8, 1.6), f"huh?? u were not w me {sp_nm} i was in {_short_room(b.claimed_alibi_room)}"))
                    responders_queued += 1

        # 5. Speaker accused ANOTHER player -> weigh accusation + react naturally!
        if is_accuse and targets:
            for t in targets:
                if t.id not in b.suspicion:
                    continue
                if t.id in b.hard_cleared:
                    if not speaker.is_bot and responders_queued < 2 and bot.role == "crewmate":
                        b.pending_replies.append((now + random.uniform(0.9, 1.8), f"nah {t.name.lower()} is clear i watched them do a visual task"))
                        responders_queued += 1
                    continue
                delta = (34.0 if ("kill" in low or "vent" in low or "shift" in low) else 18.0) * speaker_cred
                bt = b.buddy_time.get(t.id)
                if bt and bt[0] >= 4.0 and (now - bt[2]) < 20.0 and body_room and bt[1] != body_room:
                    b.ss_suspected = True
                    delta *= 0.25
                    if not speaker.is_bot and responders_queued < 2 and bot.role == "crewmate":
                        b.pending_replies.append((now + random.uniform(1.0, 1.9), f"wait {t.name.lower()} was w me in {_short_room(bt[1])} could be ss"))
                        responders_queued += 1
                b.suspicion[t.id] += delta
                if not speaker.is_bot and responders_queued < 1 and delta >= 16.0 and random.random() < 0.60:
                    if bot.role == "impostor" and t.role == "impostor":
                        b.pending_replies.append((now + random.uniform(1.0, 2.0), f"u sure its {t.name.lower()}? might be ss"))
                    else:
                        b.pending_replies.append((now + random.uniform(1.0, 2.0), random.choice([f"wait u saw {t.name.lower()}? ok voting {t.name.lower()}", f"yeah {t.name.lower()} kinda sus ngl"])))
                    responders_queued += 1

        # 6. Speaker DEFENDED someone -> acknowledge & adjust suspicion!
        if is_defend and targets and not is_accuse:
            for t in targets:
                if t.id in b.suspicion:
                    b.suspicion[t.id] -= 22.0 * speaker_cred
                    if not speaker.is_bot and responders_queued < 1 and random.random() < 0.70:
                        if b.suspicion[t.id] > 65.0:
                            b.pending_replies.append((now + random.uniform(0.9, 1.8), f"nah {sp_nm} i literally saw {t.name.lower()} do it unless ss"))
                        else:
                            b.pending_replies.append((now + random.uniform(0.9, 1.8), f"ok if u vouch for {t.name.lower()} ill hold off"))
                        responders_queued += 1

        # 7. General questions ("where?", "who?", "proof?", "why?") -> ALWAYS give a real answer!
        if is_question and not speaker.is_bot and responders_queued < 1:
            if "where" in low and body_room:
                my_loc = _short_room(b.fake_alibi_room if bot.role == "impostor" else b.claimed_alibi_room)
                b.pending_replies.append((now + random.uniform(0.7, 1.3), f"body was in {br}, i was in {my_loc}"))
                responders_queued += 1
            elif "why" in low or "proof" in low:
                top_id, top_sc = _top_suspect(b)
                if top_id and top_sc >= 28.0:
                    t_obj = room_obj.get_player(top_id)
                    last_s = next((s for s in reversed(b.sightings) if s.perceived_id == top_id), None)
                    if t_obj and last_s:
                        b.pending_replies.append((now + random.uniform(0.8, 1.6), f"saw {t_obj.name.lower()} around {_short_room(last_s.room)} right before"))
                    else:
                        b.pending_replies.append((now + random.uniform(0.8, 1.6), "just vibes ngl nobody else had an alibi"))
                    responders_queued += 1
                else:
                    b.pending_replies.append((now + random.uniform(0.8, 1.5), "no hard proof yet thats why im thinking skip"))
                    responders_queued += 1
            elif "who" in low or "sus" in low or "info" in low:
                top_id, top_sc = _top_suspect(b)
                if top_id and top_sc >= 26.0:
                    t_obj = room_obj.get_player(top_id)
                    if t_obj and t_obj.alive:
                        b.pending_replies.append((now + random.uniform(0.8, 1.6), f"kinda eyeing {t_obj.name.lower()} rn tbh"))
                        responders_queued += 1
                else:
                    last_s = next((s for s in reversed(b.sightings) if (now - s.ts) < 35.0), None)
                    if last_s:
                        b.pending_replies.append((now + random.uniform(0.8, 1.6), f"idk yet saw {last_s.perceived_name.lower()} in {_short_room(last_s.room)}"))
                        responders_queued += 1

        # 8. Shapeshifter / Skip / Casual acknowledgement!
        if mentions_ss:
            b.ss_suspected = True
            if not speaker.is_bot and responders_queued < 1:
                b.pending_replies.append((now + random.uniform(0.9, 1.7), "true ss is on so careful voting without alibi"))
                responders_queued += 1
        if is_skip and not speaker.is_bot:
            for pid in list(b.suspicion.keys()):
                if b.suspicion[pid] < 78.0:
                    b.suspicion[pid] -= 12.0
            if responders_queued < 1:
                b.pending_replies.append((now + random.uniform(0.8, 1.6), random.choice(["yeah skip", "aight skipping", "bet skip"])))
                responders_queued += 1
        elif is_casual and not speaker.is_bot and responders_queued < 1 and not is_accuse and not is_defend and not is_question:
            b.pending_replies.append((now + random.uniform(0.9, 1.7), random.choice(["fr", "yeah idk whos imp yet", "stay grouped next round maybe", "watch cams if u finish tasks"])))
            responders_queued += 1


def choose_bot_vote(room_obj: Any, bot: Any, now: float) -> str:
    """Smart, fair evidence-based vote decision — skips on weak proof instead of throwing Round 1!"""
    b: BotBrain = bot.brain
    living = [p for p in room_obj.players if p.alive and p.id != bot.id]
    if not living:
        return "skip"

    if bot.role == "impostor":
        tally: dict[str, int] = {}
        for _, target_id in room_obj.meeting.get("votes", {}).items():
            if target_id != "skip":
                t_obj = room_obj.get_player(target_id)
                if t_obj and t_obj.role == "crewmate":
                    tally[target_id] = tally.get(target_id, 0) + 1
        if tally:
            best_t = max(tally.items(), key=lambda kv: kv[1])[0]
            if tally[best_t] >= 2 and random.random() < 0.78:
                return best_t
        top_id, top_sc = _top_suspect(b)
        if top_id and top_sc >= 46.0:
            t_obj = room_obj.get_player(top_id)
            if t_obj and t_obj.role == "crewmate":
                return top_id
        return "skip"

    scored = sorted(
        [(p.id, b.suspicion.get(p.id, 0.0) + random.uniform(-4.0, 4.0)) for p in living],
        key=lambda kv: -kv[1],
    )
    top_id, top_sc = scored[0]
    second_sc = scored[1][1] if len(scored) > 1 else -50.0

    # Sharper voting discipline:
    # - Normal rounds: needs real evidence (>=44, or >=58 if Shapeshifter suspected)
    # - Critical endgame (e.g. 2v2 / 2v3 / 1v2): Crewmates MUST vote on their top suspect instead of passively losing!
    living_imps = sum(1 for p in room_obj.players if p.alive and p.role == "impostor")
    living_crew = sum(1 for p in room_obj.players if p.alive and p.role == "crewmate")
    critical_vote = living_crew <= living_imps + 1
    if critical_vote:
        threshold = 22.0
    else:
        threshold = 58.0 if b.ss_suspected else 44.0
    if top_sc >= threshold and (top_sc - second_sc >= 11.0 or top_sc >= 82.0 or critical_vote):
        return top_id
    return "skip"
