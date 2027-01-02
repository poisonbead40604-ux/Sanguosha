"""Smart Human-Like Among Us AI Bots — Smooth Pathfinding, True Sight Memory,
Evidence-Listening Deduction, Thread-Aware Replies & High-Variety Compositional Chat (EN / 中文).

Design principles:
  1. ZERO stuck bots: obstacle-aware A* pathing, true displacement stuck recovery,
     safe Cafeteria/roam coordinates, and clean buddy/task transitions.
  2. ZERO cheating: bots only know what enters their line-of-sight or active Security Cams.
  3. REAL evidence listening: bots parse exact player claims (kill, vent, shift, cams,
     faked task, 50/50 "if not X vote me", room occupancy, alibi contradictions, visual clears,
     buddy vouches, "why?") and cross-check against their own memory to adjust suspicion & votes.
  4. HIGH-VARIETY CORRELATED CHAT: compositional sentence builder + per-meeting deduplication +
     thread tracking so the RIGHT bot answers YOUR exact message with natural gamer phrasing!
"""
from __future__ import annotations

import math
import random
import re
from dataclasses import dataclass, field
from typing import Any

from server.amongus_dialogue import (
    gen_agree_push,
    gen_alibi_saw,
    gen_alibi_solo,
    gen_casual_context_reply,
    gen_disagree_push,
    gen_push_suspect,
    gen_skip_remark,
    gen_visual_follow_accept,
    gen_where_answer,
)
from server.amongus_translate import has_cjk
from server.amongus_map import (
    DOOR_ROOM_POS,
    EMERGENCY_BUTTON,
    ROOM_ROAM_SPOTS,
    SABOTAGE_STATIONS,
    SECURITY_CAMS,
    SECURITY_CONSOLE,
    VENTS,
    VENT_BY_ID,
    WAYPOINTS,
    find_path,
    get_room_at,
    has_line_of_sight,
    is_point_walkable,
    nearest_waypoint,
)

# Canonical room adjacency graph for realistic alibi & proximity reasoning
ROOM_NEIGHBORS: dict[str, set[str]] = {
    "Cafeteria":      {"Upper Hall", "Central Hall", "Weapons Hall", "MedBay", "Weapons", "Admin"},
    "Weapons":        {"Weapons Hall", "East Hall", "Cafeteria", "O2", "Navigation"},
    "O2":             {"East Hall", "Weapons", "Navigation", "Shields"},
    "Navigation":     {"East Hall", "Weapons", "O2", "Shields"},
    "Shields":        {"East Hall", "Shields Hall", "Communications", "Storage", "Navigation", "O2"},
    "Communications": {"Shields Hall", "Storage", "Shields"},
    "Storage":        {"Central Hall", "Lower Hall", "Shields Hall", "Admin", "Electrical", "Communications", "Shields"},
    "Admin":          {"Central Hall", "Cafeteria", "Storage"},
    "Electrical":     {"Lower Hall", "Lower Engine", "Storage"},
    "Lower Engine":   {"West Hall", "Lower Hall", "Reactor", "Security", "Electrical"},
    "Reactor":        {"West Hall", "Upper Engine", "Lower Engine", "Security"},
    "Security":       {"West Hall", "Upper Engine", "Lower Engine", "Reactor"},
    "Upper Engine":   {"Upper Hall", "West Hall", "MedBay", "Reactor", "Security"},
    "MedBay":         {"Upper Hall", "Upper Engine", "Cafeteria"},
    "Upper Hall":     {"Upper Engine", "MedBay", "Cafeteria"},
    "West Hall":      {"Upper Engine", "Reactor", "Security", "Lower Engine"},
    "Lower Hall":     {"Lower Engine", "Electrical", "Storage"},
    "Central Hall":   {"Cafeteria", "Admin", "Storage"},
    "Weapons Hall":   {"Cafeteria", "Weapons"},
    "East Hall":      {"Weapons", "O2", "Navigation", "Shields"},
    "Shields Hall":   {"Storage", "Communications", "Shields"},
}

ROOM_ALIASES: dict[str, str] = {
    "cafe": "Cafeteria", "cafeteria": "Cafeteria",
    "med": "MedBay", "medbay": "MedBay",
    "upper": "Upper Engine", "upper engine": "Upper Engine", "top engine": "Upper Engine",
    "lower": "Lower Engine", "lower engine": "Lower Engine", "bottom engine": "Lower Engine",
    "reactor": "Reactor", "reac": "Reactor",
    "sec": "Security", "security": "Security", "cams": "Security",
    "elec": "Electrical", "electrical": "Electrical", "lights": "Electrical",
    "storage": "Storage", "store": "Storage",
    "admin": "Admin",
    "comms": "Communications", "comm": "Communications", "communications": "Communications",
    "shields": "Shields", "shield": "Shields",
    "nav": "Navigation", "navigation": "Navigation",
    "o2": "O2", "oxygen": "O2",
    "weapons": "Weapons", "weap": "Weapons",
    "upper hall": "Upper Hall", "west hall": "West Hall", "lower hall": "Lower Hall",
    "central hall": "Central Hall", "east hall": "East Hall",
}

FAKE_TASKS_BY_ROOM: dict[str, str] = {
    "Cafeteria": "download data", "Weapons": "asteroids", "O2": "o2 filter",
    "Navigation": "chart course", "Shields": "shields", "Communications": "download",
    "Storage": "fuel", "Admin": "card swipe", "Electrical": "wires",
    "Lower Engine": "fuel", "Reactor": "manifolds", "Security": "wires",
    "Upper Engine": "fuel", "MedBay": "inspect sample",
}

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
    goal_kind: str = "idle"  # "task" | "sabotage" | "cams" | "hunt" | "report" | "emergency" | "roam" | "buddy"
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
    buddy_time: dict[str, list[Any]] = field(default_factory=dict)          # perceived_id -> [accum_sec, room, last_ts]
    round_together_sec: dict[str, list[Any]] = field(default_factory=dict)  # perceived_id -> [total_sec_this_round, last_room, last_ts]
    round_epoch: float = 0.0
    hard_cleared: set[str] = field(default_factory=set)
    suspicion: dict[str, float] = field(default_factory=dict)
    career_sus: dict[str, float] = field(default_factory=dict)
    sus_reasons: dict[str, str] = field(default_factory=dict)               # pid -> human-readable reason!

    # Persistent human-like social trust & manipulability across ALL meetings!
    trust: dict[str, float] = field(default_factory=dict)                   # pid -> -50..+90 persistent social trust
    marinate_sec: dict[str, float] = field(default_factory=dict)            # pid -> cumulative safe time spent near bot without killing!
    defended_by: dict[str, int] = field(default_factory=dict)               # pid -> times they defended/vouched for this bot
    vouched_for: set[str] = field(default_factory=set)                      # pids this bot previously vouched for (lingering "still clear" bias!)
    saw_own_doppelganger: tuple[str, float] | None = None                   # (room, ts) if bot literally saw someone disguised as THEM!

    # Meeting state (with STRICT anti-contradiction stance lock!)
    spoke_count: int = 0
    next_speak_at: float = 0.0
    voted: bool = False
    vote_at: float = 0.0
    claimed_alibi_room: str = ""
    fake_alibi_room: str = ""
    defended_this_meeting: bool = False
    ss_suspected: bool = False
    meeting_vote_pledge: str | None = None                                  # pid this bot publicly pledged to vote!
    meeting_vouched_pids: set[str] = field(default_factory=set)             # pids this bot publicly defended THIS meeting!
    ready_to_vote: bool = False                                             # True once this bot feels a real conclusion is reached!
    pending_replies: list[tuple[float, str, int]] = field(default_factory=list)  # (queued_at, text, priority)
    watch_visual_job: dict[str, Any] | None = None                          # {"target_id": pid, "room": "MedBay", "expires_at": ts}


def memory_horizon(bot_intel: str) -> float:
    return {"casual": 36.0, "smart": 56.0, "detective": 78.0}.get(bot_intel, 56.0)


def glance_forget_chance(bot_intel: str) -> float:
    return {"casual": 0.20, "smart": 0.08, "detective": 0.03}.get(bot_intel, 0.08)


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
    return FAKE_TASKS_BY_ROOM.get(r or "", "tasks")


def _zh_room(room: str | None) -> str:
    return ROOM_ZH_AI.get(room or "", room or "走廊")


def _zh_task(room: str | None) -> str:
    return TASK_ZH_AI.get(room or "", "做任务")


def _pick_fresh(meeting: dict[str, Any], candidates: list[str]) -> str:
    """Pick a line that hasn't been used yet in this meeting so bots NEVER sound repetitive."""
    used: set[str] = meeting.setdefault("used_lines", set())
    fresh = [c for c in candidates if c not in used]
    choice = random.choice(fresh if fresh else candidates)
    used.add(choice)
    return choice


def record_own_room(bot: Any, room: str, activity: str, now: float):
    b: BotBrain = bot.brain
    if not b.own_history or b.own_history[-1][0] != room or (now - b.own_history[-1][2]) > 7.5:
        b.own_history.append((room, activity, now))
        if len(b.own_history) > 10:
            b.own_history = b.own_history[-10:]


# =========================================================================
# FAIR LINE-OF-SIGHT PERCEPTION
# =========================================================================

def perceive_world(room_obj: Any, bot: Any, dt: float, now: float):
    if not bot.alive or bot.in_vent:
        return
    b: BotBrain = bot.brain
    intel = room_obj.config.get("bot_intelligence", "smart")
    horizon = memory_horizon(intel)

    if b.sightings and (now - b.sightings[0].ts) > horizon:
        b.sightings = [
            s for s in b.sightings
            if (now - s.ts) <= horizon or s.kind in ("kill", "vent", "shift", "visual_clear")
        ]

    lights_out = room_obj.sabotage and room_obj.sabotage["kind"] == "lights"
    if bot.role == "impostor":
        vis_r = 325.0 * room_obj.config.get("impostor_vision", 1.35)
    else:
        base_v = 110.0 if lights_out else 285.0
        vis_r = base_v * room_obj.config.get("crew_vision", 1.10)

    closed = room_obj.closed_door_rooms(now)
    my_room = get_room_at(bot.x, bot.y)
    record_own_room(bot, my_room, b.goal_data.get("label", "walking"), now)

    for other in room_obj.players:
        if other.id == bot.id or not other.alive or other.in_vent:
            continue
        dist = math.hypot(other.x - bot.x, other.y - bot.y)
        seen_directly = dist <= vis_r and has_line_of_sight(bot.x, bot.y, other.x, other.y, closed)
        # Nearby peripheral awareness (if someone is literally following right behind you around a doorway corner!)
        near_follow = dist <= 165.0 and get_room_at(other.x, other.y) == my_room
        seen_on_cam = False
        if not seen_directly and bot.watching_cams:
            for cam in SECURITY_CAMS:
                if math.hypot(other.x - cam["x"], other.y - cam["y"]) <= 240.0:
                    seen_on_cam = True
                    break
        if not seen_directly and not near_follow and not seen_on_cam:
            continue

        perc_id = other.shifted_as_id or other.id
        perc_p = room_obj.get_player(perc_id) or other
        perc_name = perc_p.name
        o_room = get_room_at(other.x, other.y)

        # CRITICAL: If this bot literally sees someone wearing THIS BOT'S OWN SKIN,
        # they immediately recognize a Shapeshifter — NEVER mistake it for themselves!
        if perc_id == bot.id:
            if seen_directly:
                b.saw_own_doppelganger = (o_room, now)
                b.ss_suspected = True
            continue

        if (seen_directly or near_follow) and dist <= 340.0:
            # Cumulative round-wide following memory (NEVER wiped by a brief corner!)
            rt = b.round_together_sec.get(perc_id)
            if rt:
                rt[0] = min(180.0, rt[0] + dt)
                rt[1] = o_room
                rt[2] = now
            else:
                b.round_together_sec[perc_id] = [dt, o_room, now]

            bt = b.buddy_time.get(perc_id)
            if bt and (now - bt[2]) < 9.5:
                bt[0] = min(60.0, bt[0] + dt)
                bt[1] = o_room
                bt[2] = now
            else:
                b.buddy_time[perc_id] = [dt, o_room, now]

            # MARINATION / HUMAN TRUST: Staying next to a bot for a long time without killing them
            # steadily builds genuine trust ("they had every chance to kill me and didn't!")
            if bot.role == "crewmate":
                # Extra trust gain if they are alone together (classic Among Us marination!)
                alone_with = not any(
                    o2.id not in (bot.id, other.id) and o2.alive and not o2.in_vent
                    and math.hypot(o2.x - bot.x, o2.y - bot.y) <= 280.0
                    for o2 in room_obj.players
                )
                gain = dt * (1.55 if alone_with else 0.90)
                prev_m = b.marinate_sec.get(perc_id, 0.0)
                new_m = min(45.0, prev_m + gain)
                b.marinate_sec[perc_id] = new_m
                # Convert sustained safe proximity (>3.5s) into persistent social trust (up to +58!)
                if new_m >= 3.5:
                    cur_t = b.trust.get(perc_id, 0.0)
                    if cur_t < 58.0:
                        b.trust[perc_id] = min(58.0, cur_t + gain * 2.1)
                if new_m >= 12.0:
                    b.vouched_for.add(perc_id)

        if room_obj.config.get("visual_tasks", True) and other.visual_task_active and seen_directly:
            if perc_id not in b.hard_cleared:
                b.hard_cleared.add(perc_id)
                b.sightings.append(Sighting(perc_id, perc_name, o_room, now, "visual_clear", other.visual_task_active))
            if b.watch_visual_job and b.watch_visual_job.get("target_id") == perc_id:
                b.trust[perc_id] = min(90.0, b.trust.get(perc_id, 0.0) + 32.0)
                b.vouched_for.add(perc_id)
                b.watch_visual_job = None
                if b.goal_kind == "watch_visual":
                    b.goal_kind = "idle"
                    b.path = []

        if other.shifting_until > now and seen_directly:
            if not any(s.kind == "shift" and s.perceived_id == other.id and (now - s.ts) < 6.0 for s in b.sightings):
                b.sightings.append(Sighting(other.id, other.name, o_room, now, "shift"))

        recent = next((s for s in reversed(b.sightings) if s.perceived_id == perc_id and s.kind in ("seen", "cams_seen")), None)
        if not recent or (now - recent.ts) >= 2.4 or recent.room != o_room:
            if random.random() >= glance_forget_chance(intel):
                b.sightings.append(Sighting(perc_id, perc_name, o_room, now, "cams_seen" if seen_on_cam else "seen"))

    # Spot dead bodies with realistic reaction window
    if bot.role == "crewmate" and b.goal_kind != "report":
        for body in room_obj.bodies:
            if body.get("reported"):
                continue
            body_age = now - float(body.get("ts", body.get("time", 0.0)))
            if body_age < 2.2:
                continue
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
            continue
        vis_r = (135.0 if lights_out else 340.0) * room_obj.config.get("crew_vision", 1.10)
        d = math.hypot(x - bot.x, y - bot.y)
        same_room = (not lights_out) and get_room_at(bot.x, bot.y) == ev_room and d <= 420.0
        saw_direct = (d <= vis_r or same_room) and has_line_of_sight(bot.x, bot.y, x, y, closed)
        saw_cam = False
        if not saw_direct and bot.watching_cams:
            for cam in SECURITY_CAMS:
                if math.hypot(x - cam["x"], y - cam["y"]) <= 240.0:
                    saw_cam = True
                    break
        if not saw_direct and not saw_cam:
            continue

        b: BotBrain = bot.brain
        # NEVER record a crime sighting accusing YOURSELF if an impostor shapeshifted into you!
        if perc_id == bot.id:
            b.saw_own_doppelganger = (ev_room, now)
            b.ss_suspected = True
            if bot.role == "crewmate" and kind == "kill" and d < 240.0:
                bot.watching_cams = False
                b.pause_until = 0.0
                b.goal_kind = "report"
                b.goal_data = {"x": x, "y": y}
                b.path = find_path(bot.x, bot.y, x, y)
            continue
        b.sightings.append(Sighting(perc_id, perc_p.name, ev_room, now, kind, extra if not saw_cam else f"{extra}|cams"))
        if bot.role == "crewmate" and kind in ("kill", "vent", "shift"):
            bot.watching_cams = False
            b.pause_until = 0.0
            if kind == "kill" and d < 240.0:
                b.goal_kind = "report"
                b.goal_data = {"x": x, "y": y}
                b.path = find_path(bot.x, bot.y, x, y)
            elif not room_obj.sabotage and bot.emergencies_left > 0 and now >= room_obj.emergency_cd_until:
                # Target open walkable floor below Emergency Table (y=645, NEVER inside cafe_table!)
                ex, ey = EMERGENCY_BUTTON["x"], EMERGENCY_BUTTON["y"] + 128.0
                b.goal_kind = "emergency"
                b.goal_data = {"x": ex, "y": ey}
                b.path = find_path(bot.x, bot.y, ex, ey)


# =========================================================================
# SMOOTH, ZERO-STUCK BOT GAMEPLAY MOVEMENT & ACTIONS
# =========================================================================

def tick_bot_gameplay(room_obj: Any, bot: Any, dt: float, now: float):
    if not bot.alive or not bot.is_bot:
        return
    b: BotBrain = bot.brain

    perceive_world(room_obj, bot, dt, now)

    # 1. Inside vent -> hop & exit safely
    if bot.in_vent:
        if now >= b.pause_until:
            cur_v = VENT_BY_ID.get(bot.in_vent)
            if cur_v and cur_v["links"]:
                target_vid = random.choice(cur_v["links"])
                room_obj.bot_vent_move_and_exit(bot, target_vid, now)
                b.path = []
                b.goal_kind = "idle"
        return

    # 2. Watching Security Cameras temporarily
    if bot.watching_cams:
        if now >= b.watching_cams_until or (room_obj.sabotage and room_obj.sabotage["kind"] in ("reactor", "o2")):
            bot.watching_cams = False
            b.goal_kind = "idle"
        return

    # 3. Impostor actions (Kill / Shapeshift / Sabotage / Doors)
    if bot.role == "impostor":
        if _try_impostor_bot_actions(room_obj, bot, now):
            return

    # 4. Cancel stale emergency goal if emergency button can't be pressed right now!
    if b.goal_kind == "emergency" and (room_obj.sabotage or bot.emergencies_left <= 0 or now < room_obj.emergency_cd_until):
        b.goal_kind = "idle"
        b.path = []

    # 5. Sabotage response
    sab = room_obj.sabotage
    if sab and b.goal_kind not in ("report", "emergency"):
        if sab["kind"] in ("reactor", "o2") and b.goal_kind != "sabotage":
            if bot.role == "crewmate" or random.random() < 0.45:
                stations = SABOTAGE_STATIONS[sab["kind"]]
                unfixed = [st for st in stations if st["id"] not in sab.get("fixed_ids", [])] or stations
                if sab["kind"] == "reactor":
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
            if math.hypot(st["x"] - bot.x, st["y"] - bot.y) < 1100.0 or random.random() < 0.55:
                b.goal_kind = "sabotage"
                b.goal_room = "Electrical"
                b.goal_data = {"station": st, "sab_kind": "lights"}
                b.path = find_path(bot.x, bot.y, st["x"], st["y"])
                b.pause_until = 0.0

    if b.goal_kind == "sabotage" and not sab:
        b.goal_kind = "idle"
        b.path = []

    # 5b. Follow a player who asked us in chat to watch their visual task (MedBay Scan / Weapons / Shields)!
    if b.watch_visual_job and bot.role == "crewmate" and b.goal_kind not in ("report", "emergency", "sabotage"):
        job = b.watch_visual_job
        if job.get("expires_at", 0.0) <= 0.0:
            job["expires_at"] = now + 75.0
        tgt = room_obj.get_player(job.get("target_id"))
        if not tgt or not tgt.alive or now >= job["expires_at"] or tgt.id in b.hard_cleared:
            b.watch_visual_job = None
            if b.goal_kind == "watch_visual":
                b.goal_kind = "idle"
                b.path = []
        else:
            dist_to_tgt = math.hypot(tgt.x - bot.x, tgt.y - bot.y)
            b.goal_kind = "watch_visual"
            b.goal_room = job.get("room") or get_room_at(tgt.x, tgt.y)
            b.goal_data = {"target_id": tgt.id, "label": f"watching {tgt.name} do visual"}
            if dist_to_tgt <= 95.0:
                # Stand politely nearby and actually WATCH them complete the scan!
                b.path = []
                b.next_replan_at = now + 1.1
            elif not b.path or now >= b.next_replan_at:
                b.path = find_path(bot.x, bot.y, tgt.x, tgt.y)
                b.next_replan_at = now + 1.4

    # 6. Paused at a task / sabotage / brief stop
    if now < b.pause_until:
        if b.goal_kind == "task" and b.goal_data.get("visual") and bot.role == "crewmate":
            bot.visual_task_active = b.goal_data.get("game", "medscan")
        return
    else:
        if bot.visual_task_active:
            bot.visual_task_active = None
        if b.goal_kind == "task" and b.goal_data.get("doing"):
            # Realistic human task failure ONLY SOMETIMES (~22% on tricky tasks -> retry once cleanly!)
            if b.goal_data.get("will_fail_once") and not b.goal_data.get("retried"):
                b.goal_data["retried"] = True
                b.pause_until = now + random.uniform(3.2, 5.4)
                return
            b.goal_data["doing"] = False
            if bot.role == "crewmate":
                room_obj.complete_bot_task_step(bot, b.goal_data.get("task_idx", 0))
            b.goal_kind = "idle"
            b.path = []
            # Natural calm human breather after finishing a task (so bots don't frantically sprint nonstop!)
            b.pause_until = now + random.uniform(2.0, 4.6)
        elif b.goal_kind == "sabotage" and b.goal_data.get("fixing"):
            b.goal_data["fixing"] = False
            if sab and sab["kind"] in ("o2", "lights"):
                room_obj.fix_sabotage_station(bot, b.goal_data["station"]["id"])
            b.goal_kind = "idle"
            b.path = []

    # 7. Keep moving targets ("buddy" / "hunt") fresh without freezing!
    if b.goal_kind == "buddy" and now >= b.next_replan_at:
        bud = room_obj.get_player(b.goal_data.get("buddy_id", ""))
        if not bud or not bud.alive or bud.in_vent or math.hypot(bud.x - bot.x, bud.y - bot.y) < 95.0:
            b.goal_kind = "idle"
            b.path = []
        else:
            b.path = find_path(bot.x, bot.y, bud.x, bud.y)
            b.next_replan_at = now + 2.4
    elif b.goal_kind == "hunt" and now >= b.next_replan_at:
        prey = room_obj.get_player(b.goal_data.get("prey_id", ""))
        if not prey or not prey.alive:
            b.goal_kind = "idle"
            b.path = []
        else:
            b.path = find_path(bot.x, bot.y, prey.x, prey.y)
            b.next_replan_at = now + 2.0

    # 8. Pick a new goal if idle or path empty
    if b.goal_kind == "idle" or (not b.path and now > b.next_replan_at):
        _choose_next_bot_goal(room_obj, bot, now)

    # 9. Follow A* Path smoothly with TRUE displacement stuck-recovery!
    if b.path:
        tx, ty = b.path[0]
        dx = tx - bot.x
        dy = ty - bot.y
        dist = math.hypot(dx, dy)
        if dist < 26.0:
            b.path.pop(0)
            b.stuck_timer = 0.0
        else:
            prev_x, prev_y = bot.x, bot.y
            spd = 242.0 * room_obj.config.get("player_speed", 1.25)
            step = min(dist, spd * dt)
            nx = bot.x + (dx / dist) * step
            ny = bot.y + (dy / dist) * step
            room_obj.try_move_player(bot, nx, ny, now)
            actual_move = math.hypot(bot.x - prev_x, bot.y - prev_y)
            if actual_move < 2.2:
                b.stuck_timer += dt
                # Corner slide nudge if stuck against a table/doorway edge!
                if b.stuck_timer > 0.25:
                    # Try perpendicular slide step
                    perp_x = bot.x + (-dy / dist) * step * 0.85
                    perp_y = bot.y + (dx / dist) * step * 0.85
                    if not room_obj.try_move_player(bot, perp_x, perp_y, now):
                        room_obj.try_move_player(bot, bot.x + (dy / dist) * step * 0.85, bot.y + (-dx / dist) * step * 0.85, now)
                if b.stuck_timer > 0.70:
                    # Snap cleanly onto nearest walkable waypoint & pick a fresh goal!
                    b.stuck_timer = 0.0
                    wx, wy, _ = WAYPOINTS[nearest_waypoint(bot.x, bot.y)]
                    b.path = [(wx, wy)]
                    b.goal_kind = "roam"
                    b.next_replan_at = now + 1.5
            else:
                b.stuck_timer = 0.0
        b.last_pos = (bot.x, bot.y)

    # 10. Arrival action when path finishes
    if not b.path:
        if b.goal_kind == "report":
            for body in room_obj.bodies:
                if not body.get("reported") and math.hypot(body["x"] - bot.x, body["y"] - bot.y) < 175.0:
                    room_obj.start_meeting(bot, body=body)
                    return
            b.goal_kind = "idle"
        elif b.goal_kind == "emergency":
            if math.hypot(EMERGENCY_BUTTON["x"] - bot.x, EMERGENCY_BUTTON["y"] - bot.y) < 200.0:
                if not room_obj.sabotage and bot.emergencies_left > 0 and now >= room_obj.emergency_cd_until:
                    room_obj.start_meeting(bot, body=None)
                    return
            b.goal_kind = "idle"
        elif b.goal_kind == "task":
            b.goal_data["doing"] = True
            b.goal_data["retried"] = False
            game_kind = b.goal_data.get("game", "")
            # Realistic human task durations (NO instant 2s bot task-bar rush!)
            if game_kind in ("download", "medscan", "simon", "asteroids"):
                dur = random.uniform(8.0, 12.5)
            elif game_kind in ("card_swipe", "distributor", "manifold", "sample"):
                dur = random.uniform(5.8, 9.2)
            else:
                dur = random.uniform(4.8, 8.0)
            # Fail tricky tasks ONLY SOMETIMES (24% card swipe/simon/distributor, 8% others -> human retry!)
            fail_p = 0.24 if game_kind in ("card_swipe", "simon", "distributor", "manifold") else 0.08
            b.goal_data["will_fail_once"] = (bot.role == "crewmate" and random.random() < fail_p)
            b.pause_until = now + dur
        elif b.goal_kind == "buddy":
            b.pause_until = now + random.uniform(1.8, 3.6)
            b.goal_kind = "idle"
        elif b.goal_kind == "cams":
            bot.watching_cams = True
            b.watching_cams_until = now + random.uniform(7.5, 13.5)
        elif b.goal_kind == "sabotage":
            st = b.goal_data.get("station")
            if st and sab:
                if sab["kind"] != "reactor":
                    b.goal_data["fixing"] = True
                    b.pause_until = now + random.uniform(2.8, 4.6)
            else:
                b.goal_kind = "idle"
        else:
            b.pause_until = now + random.uniform(2.2, 5.2)
            b.goal_kind = "idle"


def _choose_next_bot_goal(room_obj: Any, bot: Any, now: float):
    b: BotBrain = bot.brain
    b.next_replan_at = now + 3.8

    if bot.role == "crewmate":
        living_imps = sum(1 for p in room_obj.players if p.alive and p.role == "impostor")
        living_total = sum(1 for p in room_obj.players if p.alive)
        high_alert = living_imps >= 2 or living_total <= 5

        if high_alert and random.random() < 0.30:
            peers = [
                p for p in room_obj.players
                if p.alive and p.id != bot.id and not p.in_vent and b.career_sus.get(p.id, 0.0) < 20.0
                and math.hypot(p.x - bot.x, p.y - bot.y) > 120.0
            ]
            if peers:
                peers.sort(key=lambda o: (0 if o.id in b.hard_cleared else 1, math.hypot(o.x - bot.x, o.y - bot.y)))
                bud = peers[0]
                b.goal_kind = "buddy"
                b.goal_room = get_room_at(bud.x, bud.y)
                b.goal_data = {"buddy_id": bud.id, "label": f"grouping with {bud.name}"}
                b.path = find_path(bot.x, bot.y, bud.x, bud.y)
                b.next_replan_at = now + 2.6
                return

        if high_alert and not room_obj.any_cam_active() and random.random() < 0.20:
            b.goal_kind = "cams"
            b.goal_room = "Security"
            b.goal_data = {"label": "Security Cameras"}
            b.path = find_path(bot.x, bot.y, SECURITY_CONSOLE["x"], SECURITY_CONSOLE["y"] + 45)
            return

        unfinished = [(idx, t) for idx, t in enumerate(bot.tasks) if not t["done"]]
        if unfinished:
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
                "task_idx": t_idx, "label": st["label"], "game": st["game"],
                "visual": bool(task.get("visual")), "doing": False,
            }
            b.path = find_path(bot.x, bot.y, st["x"], st["y"])
            return

        if random.random() < 0.35:
            b.goal_kind = "cams"
            b.goal_room = "Security"
            b.goal_data = {"label": "Security Cameras"}
            b.path = find_path(bot.x, bot.y, SECURITY_CONSOLE["x"], SECURITY_CONSOLE["y"] + 45)
            return
    else:
        if now >= bot.kill_cd_until and random.random() < 0.36:
            targets = [p for p in room_obj.players if p.alive and p.role == "crewmate"]
            if targets:
                def isolation_score(t):
                    nearby = sum(1 for o in targets if o.id != t.id and math.hypot(o.x - t.x, o.y - t.y) < 380.0)
                    return nearby * 650.0 + math.hypot(t.x - bot.x, t.y - bot.y)
                targets.sort(key=isolation_score)
                prey = targets[0]
                b.goal_kind = "hunt"
                b.goal_room = get_room_at(prey.x, prey.y)
                b.goal_data = {"prey_id": prey.id, "label": "patrolling"}
                b.path = find_path(bot.x, bot.y, prey.x, prey.y)
                b.next_replan_at = now + 2.2
                return

        fake_pool = [t for t in bot.tasks if not t.get("visual")]
        if fake_pool and random.random() < 0.72:
            task = random.choice(fake_pool)
            st = task["steps"][0]
            b.goal_kind = "task"
            b.goal_room = st["room"]
            b.goal_data = {"label": st["label"], "game": st["game"], "visual": False, "doing": False}
            b.path = find_path(bot.x, bot.y, st["x"], st["y"])
            return

    # Roam across ALL 14 verified walkable room spots (preferring rooms other than current!)
    cur_r = get_room_at(bot.x, bot.y)
    roam_choices = [(rn, pos) for rn, pos in ROOM_ROAM_SPOTS.items() if rn != cur_r and rn != "Cafeteria"]
    rname, (rx, ry) = random.choice(roam_choices or list(ROOM_ROAM_SPOTS.items()))
    b.goal_kind = "roam"
    b.goal_room = rname
    b.goal_data = {"label": f"walking in {rname}"}
    b.path = find_path(bot.x, bot.y, rx, ry)


def _try_impostor_bot_actions(room_obj: Any, bot: Any, now: float) -> bool:
    b: BotBrain = bot.brain
    closed = room_obj.closed_door_rooms(now)
    lights_out = room_obj.sabotage and room_obj.sabotage["kind"] == "lights"
    kill_range = {"short": 105.0, "medium": 140.0, "long": 180.0}.get(room_obj.config.get("kill_distance", "medium"), 140.0)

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
            room_obj.trigger_shapeshift(bot, random.choice(living_crew).id, now)
            return False

    if not room_obj.sabotage and now >= room_obj.sabotage_cd_until and random.random() < 0.012:
        sab_choice = random.choices(["lights", "reactor", "o2"], weights=[0.46, 0.30, 0.24])[0]
        room_obj.trigger_sabotage(bot, sab_choice, now)

    if now >= bot.kill_cd_until:
        crew_in_range = [
            p for p in room_obj.players
            if p.alive and p.role == "crewmate" and math.hypot(p.x - bot.x, p.y - bot.y) <= kill_range
            and has_line_of_sight(bot.x, bot.y, p.x, p.y, closed)
        ]
        if crew_in_range:
            prey = crew_in_range[0]
            witness_r = 125.0 if lights_out else 340.0
            witnesses = [
                p for p in room_obj.players
                if p.alive and p.role == "crewmate" and p.id != prey.id
                and math.hypot(p.x - prey.x, p.y - prey.y) <= witness_r
                and has_line_of_sight(p.x, p.y, prey.x, prey.y, closed)
            ]
            on_active_cam = room_obj.any_cam_active() and any(
                math.hypot(prey.x - c["x"], prey.y - c["y"]) < 220.0 for c in SECURITY_CAMS
            )
            can_strike = (len(witnesses) == 0 and (not on_active_cam or bool(bot.shifted_as_id))) or (bool(bot.shifted_as_id) and len(witnesses) <= 1)
            if can_strike and random.random() < 0.30:
                room_obj.execute_kill(bot, prey, now)
                my_room = get_room_at(bot.x, bot.y)
                if my_room in DOOR_ROOM_POS and random.random() < 0.55:
                    room_obj.trigger_close_doors(bot, my_room, now)
                near_vent = next((v for v in VENTS if math.hypot(v["x"] - bot.x, v["y"] - bot.y) < 155.0), None)
                if near_vent and len(witnesses) == 0 and random.random() < 0.65:
                    room_obj.bot_enter_vent(bot, near_vent["id"], now)
                    b.pause_until = now + random.uniform(0.6, 1.3)
                else:
                    far_rooms = [r for r in ROOM_ROAM_SPOTS if r != my_room and r not in ROOM_NEIGHBORS.get(my_room, set())]
                    dest = random.choice(far_rooms or list(ROOM_ROAM_SPOTS.keys()))
                    dx, dy = ROOM_ROAM_SPOTS[dest]
                    b.goal_kind = "roam"
                    b.goal_room = dest
                    b.path = find_path(bot.x, bot.y, dx, dy)
                return True

    return False


# =========================================================================
# CORRELATED EVIDENCE-LISTENING MEETING AI & COMPOSITIONAL CHAT ENGINE
# =========================================================================

def init_bots_for_meeting(room_obj: Any, now: float):
    m = room_obj.meeting
    m["used_lines"] = set()
    m["used_stems"] = set()
    m["last_speaker_id"] = None
    m["last_accuser_by_target"] = {}  # target_id -> (bot_id, reason_str)
    m["human_claims"] = {}            # pid -> {"room": ..., "evidence": ...}
    m["ss_framed_ids"] = set()        # pids proven framed by a shapeshifter!
    m["elim_suspect_id"] = None       # pid deduced by strict process-of-elimination!
    m["active_push"] = None           # {"target_id", "target_name", "by_id", "by_name", "reason"}
    m["typing_lock"] = None           # {"bot_id", "bot_name", "color", "started_at", "ready_at", "text", "priority"}
    m["chat_quiet_until"] = now + 1.1 # Natural human reading pause between messages!

    body_room = m.get("body_room")
    reporter_id = m.get("reporter_id")
    living = [p for p in room_obj.players if p.alive]
    far_rooms = [r for r in FAKE_TASKS_BY_ROOM if r != body_room and r not in ROOM_NEIGHBORS.get(body_room or "", set())] or list(FAKE_TASKS_BY_ROOM.keys())

    for idx, bot in enumerate(living):
        if not bot.is_bot:
            continue
        b: BotBrain = bot.brain
        b.spoke_count = 0
        b.voted = False
        b.defended_this_meeting = False
        b.ss_suspected = False
        b.meeting_vote_pledge = None
        b.meeting_vouched_pids = set()
        b.ready_to_vote = False
        b.pending_replies = []
        b.sus_reasons = {}
        b.suspicion = {
            p.id: round(max(-35.0, min(35.0, b.career_sus.get(p.id, 0.0) * 0.32)), 1)
            for p in living if p.id != bot.id
        }
        # Apply persistent human-like social trust, marination & previous vouches!
        # ("part of their brain still says you're clear" & players who defended/marinated them earn loyalty!)
        for pid in list(b.suspicion.keys()):
            t_score = b.trust.get(pid, 0.0)
            if t_score > 0.0:
                b.suspicion[pid] -= min(46.0, t_score * 0.68)
            if pid in b.vouched_for:
                b.suspicion[pid] -= 20.0
            if b.defended_by.get(pid, 0) > 0:
                b.suspicion[pid] -= min(30.0, b.defended_by[pid] * 14.0)

        real_room = b.own_history[-1][0] if b.own_history else get_room_at(bot.x, bot.y)
        b.claimed_alibi_room = real_room
        if bot.role == "impostor":
            b.fake_alibi_room = random.choice(far_rooms) if (real_room == body_room or real_room in ROOM_NEIGHBORS.get(body_room or "", set())) else real_room
        else:
            b.fake_alibi_room = real_room

        for pid in b.hard_cleared:
            if pid in b.suspicion:
                b.suspicion[pid] = -95.0

        zh = room_obj.config.get("lang") == "zh"
        for s in b.sightings:
            if s.perceived_id == bot.id or s.perceived_id not in b.suspicion:
                continue
            age = now - s.ts
            sr = _zh_room(s.room) if zh else _short_room(s.room)
            if s.kind == "kill" and age < 90.0:
                # Hard red-handed proof breaks marination/trust!
                b.trust[s.perceived_id] = min(b.trust.get(s.perceived_id, 0.0), -25.0)
                b.vouched_for.discard(s.perceived_id)
                b.suspicion[s.perceived_id] += 115.0
                b.sus_reasons[s.perceived_id] = f"看到你在{sr}刀人" if zh else f"literally saw u kill in {sr}"
            elif s.kind == "vent" and age < 90.0:
                b.trust[s.perceived_id] = min(b.trust.get(s.perceived_id, 0.0), -20.0)
                b.vouched_for.discard(s.perceived_id)
                b.suspicion[s.perceived_id] += 105.0
                b.sus_reasons[s.perceived_id] = f"看到你在{sr}钻管道" if zh else f"saw u vent in {sr}"
            elif s.kind == "shift" and age < 90.0:
                b.trust[s.perceived_id] = min(b.trust.get(s.perceived_id, 0.0), -25.0)
                b.vouched_for.discard(s.perceived_id)
                b.suspicion[s.perceived_id] += 115.0
                b.sus_reasons[s.perceived_id] = f"看到你在{sr}变形" if zh else f"caught u shapeshifting in {sr}"
            elif body_room and age < 26.0:
                if s.room == body_room:
                    b.suspicion[s.perceived_id] += 36.0 if s.perceived_id != reporter_id else 8.0
                    b.sus_reasons.setdefault(s.perceived_id, f"在尸体所在的{sr}见过你" if zh else f"saw u right in {sr} right before the body got found")
                elif s.room in ROOM_NEIGHBORS.get(body_room, set()):
                    b.suspicion[s.perceived_id] += 18.0
                    b.sus_reasons.setdefault(s.perceived_id, f"在{sr}附近看到你经过" if zh else f"passed u around {sr} right near the body")
                elif age < 14.0:
                    b.suspicion[s.perceived_id] -= 22.0

        for pid, (sec_tog, broom, bts) in b.buddy_time.items():
            if pid in b.suspicion and sec_tog >= 3.0 and (now - bts) < 35.0:
                if not body_room or (broom != body_room and broom not in ROOM_NEIGHBORS.get(body_room, set())):
                    b.suspicion[pid] -= 44.0
                    b.vouched_for.add(pid)
        # Also honor full-round following memory (if someone walked with you the whole round!)
        for pid, (tot_sec, broom, bts) in b.round_together_sec.items():
            if pid in b.suspicion and tot_sec >= 6.0 and (now - bts) < 50.0:
                b.suspicion[pid] -= min(38.0, tot_sec * 2.2)
                b.vouched_for.add(pid)

        for pid, sc in b.suspicion.items():
            if sc > 18.0:
                b.career_sus[pid] = max(b.career_sus.get(pid, 0.0), sc)

        if bot.role == "impostor":
            for other in living:
                if other.role == "impostor" and other.id in b.suspicion:
                    b.suspicion[other.id] = -120.0

        # Natural, lively human-paced turn timing (50-70 WPM, zero spam!)
        if bot.id == reporter_id:
            b.next_speak_at = now + random.uniform(1.4, 2.5)
        else:
            b.next_speak_at = now + random.uniform(2.8, 6.2) + idx * 1.4

        # Bots wait for a real conclusion — initial vote_at is just a staggered offset once ready!
        b.vote_at = m["voting_starts_at"] + random.uniform(4.5, 11.5)

    # Automatic Process-of-Elimination Check right at meeting start!
    _run_auto_elimination_deduction(room_obj, now)

    # GUARANTEE: If a bot reported the body (or called emergency), THEY ALWAYS TYPE FIRST!
    # Assigned priority=3 (uninterruptible) so even if a player immediately types "where",
    # the reporter's opening callout (including eyewitness kills!) is NEVER cancelled or dropped!
    rep_bot = room_obj.get_player(reporter_id)
    if rep_bot and rep_bot.is_bot and rep_bot.alive:
        if getattr(room_obj, "_on_meeting_llm_hook", None) and getattr(room_obj, "has_live_llm", lambda: False)():
            # Live LLM will generate the reporter's real-time opening report!
            m["typing_lock"] = {
                "bot_id": rep_bot.id,
                "bot_name": rep_bot.name,
                "color": rep_bot.color,
                "started_at": now,
                "ready_at": now + 8.5,
                "text": "",
                "priority": 3,
                "llm_pending": True,
            }
            rep_bot.brain.spoke_count = 1
            rep_bot.brain.next_speak_at = now + random.uniform(16.0, 24.0)
            for idx, other in enumerate(living):
                if other.is_bot and other.id != rep_bot.id:
                    other.brain.next_speak_at = max(other.brain.next_speak_at, now + 6.0 + idx * 1.4)
        else:
            rep_line = _compose_bot_remark(room_obj, rep_bot, now)
            rep_bot.brain.spoke_count = 1
            rep_bot.brain.next_speak_at = now + random.uniform(14.0, 22.0)
            if rep_line:
                rep_dur = _typing_duration_50wpm(rep_line, is_direct=False)
                m["typing_lock"] = {
                    "bot_id": rep_bot.id,
                    "bot_name": rep_bot.name,
                    "color": rep_bot.color,
                    "started_at": now,
                    "ready_at": now + rep_dur,
                    "text": rep_line,
                    "priority": 3,
                }
                # Ensure every other bot waits until AFTER the reporter finishes speaking!
                for idx, other in enumerate(living):
                    if other.is_bot and other.id != rep_bot.id:
                        other.brain.next_speak_at = max(
                            other.brain.next_speak_at,
                            now + rep_dur + random.uniform(1.5, 3.2) + idx * 1.1,
                        )


def _run_auto_elimination_deduction(room_obj: Any, now: float):
    """Deduce the ONLY remaining suspect when shapeshifter/alibi math narrows living players down!"""
    m = room_obj.meeting
    if not m:
        return
    living = [p for p in room_obj.players if p.alive]
    living_ids = {p.id for p in living}
    living_imps = sum(1 for p in living if p.role == "impostor")
    zh = room_obj.config.get("lang") == "zh"

    for bot in living:
        if not bot.is_bot or bot.role != "crewmate":
            continue
        b: BotBrain = bot.brain
        # Build this bot's verified-cleared set (self + hard_cleared + strong round buddies/visuals!)
        cleared = {bot.id}
        for pid in b.hard_cleared:
            if pid in living_ids:
                cleared.add(pid)
        for pid, (tot_sec, _, bts) in b.round_together_sec.items():
            if pid in living_ids and tot_sec >= 8.0 and (now - bts) < 35.0 and b.suspicion.get(pid, 0.0) < 40.0:
                cleared.add(pid)
        for pid in m.get("ss_framed_ids", set()):
            if pid in living_ids:
                cleared.add(pid)
        # If there was a doppelgänger / shapeshift proven, or <= 4 players left, check exact elimination!
        unaccounted = [p for p in living if p.id not in cleared]
        if len(unaccounted) == living_imps and len(unaccounted) >= 1 and (len(living) <= 5 or b.ss_suspected or b.saw_own_doppelganger):
            for u in unaccounted:
                if u.id in b.suspicion:
                    b.suspicion[u.id] = max(b.suspicion[u.id], 118.0)
                    b.meeting_vote_pledge = u.id
                    b.meeting_vouched_pids.discard(u.id)
                    b.sus_reasons[u.id] = "排除法只剩他一个人不在场" if zh else "process of elimination — everyone else is accounted for together"
                    m["elim_suspect_id"] = u.id


def _typing_duration_50wpm(text: str, is_direct: bool = False) -> float:
    """Authentic human typing speed: ~70 WPM general, ~50-70 WPM for direct replies (never instant, never sluggish!)."""
    eff_chars = sum(2.1 if has_cjk(ch) else 1.0 for ch in (text or ""))
    if is_direct:
        # 50-70 WPM = ~4.2 to 5.83 chars/sec + quick human reading beat (0.55..1.05s)
        cps = random.uniform(4.4, 5.9)
        return max(1.7, min(7.2, (eff_chars / cps) + random.uniform(0.55, 1.05)))
    # General chat: ~70 WPM (~5.83 chars/sec) + brief pause (0.45..0.90s)
    cps = random.uniform(5.5, 6.4)
    return max(1.4, min(6.4, (eff_chars / cps) + random.uniform(0.45, 0.90)))


def queue_llm_replies(room_obj: Any, replies: list[tuple[Any, str]], now: float, priority: int = 3):
    """Hand off real-time LLM replies cleanly into the 70 WPM turn-taking typing system."""
    m = room_obj.meeting
    if not m or not replies:
        return
    first_bot, first_txt = replies[0]
    # Trim typing duration slightly since the LLM already spent ~0.4-1.0s generating in real time!
    eff_chars = sum(2.1 if has_cjk(ch) else 1.0 for ch in first_txt)
    rem_dur = max(0.65, min(3.2, eff_chars / random.uniform(7.0, 9.5)))
    m["typing_lock"] = {
        "bot_id": first_bot.id,
        "bot_name": first_bot.name,
        "color": first_bot.color,
        "started_at": now,
        "ready_at": now + rem_dur,
        "text": first_txt,
        "priority": priority,
        "llm_pending": False,
    }
    first_bot.brain.spoke_count = max(first_bot.brain.spoke_count, 1)
    first_bot.brain.next_speak_at = max(first_bot.brain.next_speak_at, now + random.uniform(14.0, 22.0))
    for idx, (bot, txt) in enumerate(replies[1:], start=1):
        bot.brain.pending_replies.append((now + idx * 0.1, txt, max(2, priority - 1)))
        bot.brain.spoke_count = max(bot.brain.spoke_count, 1)
        bot.brain.next_speak_at = max(bot.brain.next_speak_at, now + random.uniform(14.0, 22.0))


def tick_bots_in_meeting(room_obj: Any, now: float) -> bool:
    m = room_obj.meeting
    if not m:
        return False
    living_bots = [p for p in room_obj.players if p.alive and p.is_bot]
    changed = False

    # 1. GLOBAL TURN-TAKING TYPING LOCK: only ONE bot types at a time at ~50-70 WPM!
    lock = m.get("typing_lock")
    if lock:
        typer = room_obj.get_player(lock["bot_id"])
        if not typer or not typer.alive:
            m["typing_lock"] = None
            lock = None
        elif lock.get("llm_pending"):
            # Waiting on real-time async LLM call (hard safety timeout clears lock if slow!)
            if now >= lock["ready_at"]:
                m["typing_lock"] = None
                lock = None
                changed = True
        elif now >= lock["ready_at"]:
            msg_txt = lock["text"]
            m["typing_lock"] = None
            # Natural human reading pause before the NEXT bot starts typing!
            m["chat_quiet_until"] = now + random.uniform(0.65, 1.25)
            if msg_txt:
                room_obj.post_chat(typer, msg_txt, from_ai=True)
            if lock.get("priority", 0) >= 2:
                # Direct answers push back spontaneous chatter so bots don't double-text!
                typer.brain.next_speak_at = max(typer.brain.next_speak_at, now + random.uniform(12.0, 18.0))
            changed = True
            lock = None

    # 2. If nobody is currently typing AND no real-time LLM task is in flight, pick the NEXT speaker!
    if lock is None and not m.get("llm_busy") and now >= m.get("chat_quiet_until", 0.0) and now < m["ends_at"] - 1.8:
        # 2a. Direct replies to humans (priority >= 2) ALWAYS go first!
        best_reply = None  # (priority_neg, queued_at, bot, item)
        for bot in living_bots:
            if bot.brain.pending_replies:
                item = bot.brain.pending_replies[0]
                cand = (-item[2], item[0], bot, item)
                if best_reply is None or (cand[0], cand[1]) < (best_reply[0], best_reply[1]):
                    best_reply = cand
        if best_reply is not None:
            _, _, rbot, item = best_reply
            rbot.brain.pending_replies.pop(0)
            dur = _typing_duration_50wpm(item[1], is_direct=(item[2] >= 2))
            m["typing_lock"] = {
                "bot_id": rbot.id,
                "bot_name": rbot.name,
                "color": rbot.color,
                "started_at": now,
                "ready_at": now + dur,
                "text": item[1],
                "priority": item[2],
            }
            changed = True
        else:
            # 2b. Calm, low-spam spontaneous/reactive turn (max 2 remarks total; 2nd only if reacting/voting!)
            ready_spont = [
                bot for bot in living_bots
                if bot.brain.spoke_count < 2 and now >= bot.brain.next_speak_at
            ]
            if ready_spont:
                ready_spont.sort(key=lambda bt: bt.brain.next_speak_at)
                sbot = ready_spont[0]
                if getattr(room_obj, "_on_meeting_llm_hook", None) and getattr(room_obj, "has_live_llm", lambda: False)():
                    # In Live LLM mode, NEVER leak hardcoded built-in templates into spontaneous chat!
                    if m.get("llm_spont_count", 0) < 4:
                        m["llm_spont_count"] = m.get("llm_spont_count", 0) + 1
                        sbot.brain.spoke_count += 1
                        sbot.brain.next_speak_at = now + random.uniform(14.0, 22.0)
                        room_obj._on_meeting_llm_hook(room_obj, None, f"spontaneous_turn:{sbot.id}")
                        changed = True
                else:
                    line = _compose_bot_remark(room_obj, sbot, now)
                    sbot.brain.spoke_count += 1
                    sbot.brain.next_speak_at = now + random.uniform(11.0, 18.0)
                    if line:
                        dur = _typing_duration_50wpm(line, is_direct=False)
                        m["typing_lock"] = {
                            "bot_id": sbot.id,
                            "bot_name": sbot.name,
                            "color": sbot.color,
                            "started_at": now,
                            "ready_at": now + dur,
                            "text": line,
                            "priority": 0,
                        }
                        changed = True

    # 3. CONCLUSION-GATED VOTING: Bots WAIT for a real conclusion (and NEVER vote while you're mid-chat!)
    if now >= m["voting_starts_at"]:
        time_left = max(0.0, m["ends_at"] - now)
        any_typing = bool(m.get("typing_lock") or m.get("llm_busy") or any(bt.brain.pending_replies for bt in living_bots))
        last_human_chat = m.get("last_human_chat_at", 0.0)
        last_any_chat = m.get("last_chat_at", m.get("started_at", now))
        human_active_chat = last_human_chat > 0.0 and (now - last_human_chat) < 10.5
        chat_just_happened = (now - last_any_chat) < 3.6
        living_humans = [p for p in room_obj.players if p.alive and not p.is_bot]
        human_voted = bool(living_humans) and all(h.id in m["votes"] for h in living_humans)

        # Check whether the lobby actually reached a real conclusion!
        pledge_counts: dict[str, int] = {}
        hard_proof_ready = bool(m.get("elim_suspect_id"))
        llm_ready_cnt = 0
        for bt in living_bots:
            if bt.brain.ready_to_vote:
                llm_ready_cnt += 1
            if bt.brain.meeting_vote_pledge:
                pledge_counts[bt.brain.meeting_vote_pledge] = pledge_counts.get(bt.brain.meeting_vote_pledge, 0) + 1
            if max(bt.brain.suspicion.values(), default=0.0) >= 92.0:
                hard_proof_ready = True
        consensus_target = any(cnt >= 2 for cnt in pledge_counts.values())
        skip_agreed = bool(m.get("skip_consensus"))
        has_conclusion = hard_proof_ready or consensus_target or skip_agreed or (llm_ready_cnt >= 2) or bool(m.get("human_called_vote"))

        # Hold ALL votes while people are still talking or before a conclusion — until final 11s countdown!
        allow_votes_now = False
        if time_left <= 10.5:
            allow_votes_now = True
        elif human_voted and not any_typing:
            allow_votes_now = True
        elif has_conclusion and not any_typing and not chat_just_happened and (now - last_human_chat >= 5.5 or last_human_chat == 0.0):
            allow_votes_now = True
        elif not human_active_chat and not any_typing and time_left <= 16.0:
            allow_votes_now = True

        if allow_votes_now:
            # Stagger bot votes smoothly (never all 7 clicking on the exact same millisecond!)
            if m.get("vote_wave_started_at") is None:
                m["vote_wave_started_at"] = now
                for idx, bt in enumerate(living_bots):
                    if not bt.brain.voted:
                        spread = min(4.8, max(1.2, time_left - 2.2))
                        bt.brain.vote_at = now + random.uniform(0.4, spread) + idx * 0.28
            for bot in living_bots:
                b: BotBrain = bot.brain
                if not b.voted and (now >= b.vote_at or time_left <= 2.4):
                    target = choose_bot_vote(room_obj, bot, now)
                    b.voted = True
                    room_obj.cast_vote(bot, target)
                    changed = True
    return changed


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


def _compose_bot_remark(room_obj: Any, bot: Any, now: float) -> str | None:
    if room_obj.config.get("lang") == "zh":
        return _compose_zh_remark(room_obj, bot, now)
    b: BotBrain = bot.brain
    m = room_obj.meeting
    body_room = m.get("body_room")
    br = _short_room(body_room)
    vn = (m.get("victim_name") or "them").lower()
    is_rep = bot.id == m.get("reporter_id")

    if is_rep and b.spoke_count == 0:
        if bot.role == "impostor":
            sg = _pick_plausible_scapegoat(room_obj, bot, body_room)
            if sg and random.random() < 0.45:
                sn = sg.name.lower()
                m["last_accuser_by_target"][sg.id] = (bot.id, f"thought i saw {sn} leaving {br}")
                return _pick_fresh(m, [
                    f"body in {br}, pretty sure i saw {sn} walking out of there",
                    f"found {vn} in {br} and {sn} was right nearby",
                    f"{br}, walked in right after {sn} left tbh",
                ])
            return _pick_fresh(m, [
                f"found {vn} dead in {br}, anyone around there?",
                f"body is in {br}, didnt catch who did it",
                f"{br} body, where was everybody at?",
            ])

        # FIRST: If the reporter literally saw a Shapeshifter disguised as THEMSELVES, call out the SS immediately (NEVER vote self!)
        if b.saw_own_doppelganger and (now - b.saw_own_doppelganger[1]) < 75.0:
            dr = _short_room(b.saw_own_doppelganger[0])
            b.ss_suspected = True
            return _pick_fresh(m, [
                f"WAIT body in {br} — someone literally shapeshifted into ME in {dr}!! dont vote me its a shapeshifter",
                f"yo heads up there is a shapeshifter disguised as ME! saw fake me in {dr}, body is in {br}",
                f"found {vn} in {br} and theres 100% an ss framing me, literally saw my own clone in {dr}",
            ])

        crime = next((s for s in reversed(b.sightings) if s.perceived_id != bot.id and s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            cn, cr = crime.perceived_name.lower(), _short_room(crime.room)
            via = " on cams" if "cams" in crime.extra else ""
            b.meeting_vote_pledge = crime.perceived_id
            b.meeting_vouched_pids.discard(crime.perceived_id)
            m["last_accuser_by_target"][crime.perceived_id] = (bot.id, b.sus_reasons.get(crime.perceived_id, f"saw {cn} in {cr}"))
            m["active_push"] = {"target_id": crime.perceived_id, "target_name": cn, "by_id": bot.id, "by_name": bot.name.lower(), "reason": b.sus_reasons.get(crime.perceived_id, f"saw {cn} {crime.kind} in {cr}")}
            if crime.kind == "kill":
                return _pick_fresh(m, [
                    f"its {cn}!! literally watched {cn} kill in {cr}{via}",
                    f"vote {cn} right now i just saw them kill {vn} in {cr}{via}",
                    f"caught {cn} red handed killing in {cr}{via}, easy vote",
                ])
            if crime.kind == "vent":
                return _pick_fresh(m, [
                    f"yo {cn} literally vented in {cr}{via}",
                    f"watched {cn} hop straight into a vent in {cr}{via}, vote {cn}",
                ])
            return _pick_fresh(m, [
                f"saw {cn} shapeshift in {cr}{via}!! vote {cn}",
                f"{cn} morphed right in front of me in {cr}{via}",
            ])

        if body_room:
            near_s = next((s for s in reversed(b.sightings) if s.perceived_id != bot.id and s.kind == "seen" and (now - s.ts) < 25.0 and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), None)
            if near_s:
                pn, pr = near_s.perceived_name.lower(), _short_room(near_s.room)
                m["last_accuser_by_target"][near_s.perceived_id] = (bot.id, f"saw u around {pr} right before finding the body in {br}")
                return _pick_fresh(m, [
                    f"body in {br}, i saw {pn} over by {pr} right before reporting",
                    f"found {vn} in {br} — {pn} what were u doing around {pr}?",
                    f"{br}, passed {pn} near {pr} seconds before finding it",
                ])
            return _pick_fresh(m, [
                f"found {vn} in {br}, place was totally empty",
                f"body in {br}, anybody see someone heading away from there?",
                f"stumbled on {vn} in {br}, no one around",
            ])
        return _pick_fresh(m, ["called button, anyone got info?", "emergency — just wanted to check where everyone is"])

    if bot.role == "crewmate" and b.spoke_count == 0:
        if b.saw_own_doppelganger and (now - b.saw_own_doppelganger[1]) < 75.0:
            dr = _short_room(b.saw_own_doppelganger[0])
            b.ss_suspected = True
            return _pick_fresh(m, [
                f"yo wait someone shifted into ME in {dr}!! if anyone saw me near {br} it was 100% shapeshifter",
                f"heads up i just saw a clone of myself in {dr}, theres a shapeshifter framing me",
            ])

        crime = next((s for s in reversed(b.sightings) if s.perceived_id != bot.id and s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            cn, cr = crime.perceived_name.lower(), _short_room(crime.room)
            via = " on cams" if "cams" in crime.extra else ""
            b.meeting_vote_pledge = crime.perceived_id
            b.meeting_vouched_pids.discard(crime.perceived_id)
            m["last_accuser_by_target"][crime.perceived_id] = (bot.id, b.sus_reasons.get(crime.perceived_id, f"saw {cn} in {cr}"))
            m["active_push"] = {"target_id": crime.perceived_id, "target_name": cn, "by_id": bot.id, "by_name": bot.name.lower(), "reason": b.sus_reasons.get(crime.perceived_id, f"saw {cn} {crime.kind} in {cr}")}
            if crime.kind == "kill":
                return _pick_fresh(m, [f"bro its {cn} i literally watched them kill in {cr}{via}", f"100% {cn}, saw them drop a body in {cr}{via}"])
            if crime.kind == "vent":
                return _pick_fresh(m, [f"hold on {cn} vented in {cr}{via}!", f"saw {cn} jump in a vent in {cr}{via}"])
            return _pick_fresh(m, [f"yo i caught {cn} shapeshifting in {cr}{via}", f"{cn} literally shifted in {cr}{via}, vote {cn}"])

        # Proactively defend someone accused if we trust them (marinated / they defended us / we vouched for them)!
        for pid in m.get("accused_ids", set()):
            if pid == bot.id or b.meeting_vote_pledge == pid:
                continue
            p_obj = room_obj.get_player(pid)
            if not p_obj or not p_obj.alive:
                continue
            pn = p_obj.name.lower()
            bt = b.buddy_time.get(pid)
            if bt and bt[0] >= 3.5 and (now - bt[2]) < 20.0 and body_room and bt[1] != body_room:
                b.ss_suspected = True
                b.vouched_for.add(pid)
                b.meeting_vouched_pids.add(pid)
                brm = _short_room(bt[1])
                return _pick_fresh(m, [
                    f"wait pause {pn} was literally with me in {brm}, gotta be shapeshifter",
                    f"nah hold up {pn} never left {brm} with me, could be ss",
                ])
            if b.marinate_sec.get(pid, 0.0) >= 10.0 and b.suspicion.get(pid, 0.0) < 40.0:
                b.vouched_for.add(pid)
                b.meeting_vouched_pids.add(pid)
                return _pick_fresh(m, [
                    f"wait nah i dont think its {pn}, they walked with me forever and never killed me",
                    f"honestly {pn} had like 5 chances to kill me earlier and didnt, im vouching for {pn}",
                ])
            if (b.defended_by.get(pid, 0) >= 1 or pid in b.vouched_for) and b.suspicion.get(pid, 0.0) < 35.0:
                b.meeting_vouched_pids.add(pid)
                return _pick_fresh(m, [
                    f"idk guys {pn} had my back earlier, part of me still thinks {pn} is clear",
                    f"hold on im siding with {pn} here, i already vouched for them and they seem safe",
                ])

        # Proactively mention someone who marinated us safely!
        marinated_bud = next(
            (pid for pid, sec in b.marinate_sec.items() if sec >= 11.0 and pid != bot.id and b.suspicion.get(pid, 0.0) < 15.0 and room_obj.get_player(pid) and room_obj.get_player(pid).alive),
            None,
        )
        if marinated_bud and random.random() < 0.35:
            p_obj = room_obj.get_player(marinated_bud)
            pn = p_obj.name.lower()
            b.vouched_for.add(marinated_bud)
            return _pick_fresh(m, [
                f"fyi {pn} stayed right by me forever and never killed me so i trust {pn}",
                f"pretty sure {pn} is safe ngl, we walked around together so long and they didnt touch me",
            ])

        for pid in b.hard_cleared:
            p_obj = room_obj.get_player(pid)
            if p_obj and p_obj.alive and random.random() < 0.42:
                pn = p_obj.name.lower()
                b.vouched_for.add(pid)
                return _pick_fresh(m, [
                    f"fyi {pn} did a visual task in front of me so {pn} is hard clear",
                    f"i can vouch for {pn}, watched them do a visual earlier",
                ])

        my_r, my_t = _short_room(b.claimed_alibi_room), _short_task(b.claimed_alibi_room)
        recent_seen = [s for s in reversed(b.sightings) if s.perceived_id != bot.id and s.kind in ("seen", "cams_seen") and (now - s.ts) < 35.0]
        if recent_seen:
            pick = next((s for s in recent_seen if body_room and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), recent_seen[0])
            pn, pr = pick.perceived_name.lower(), _short_room(pick.room)
            is_near = bool(body_room and (pick.room == body_room or pick.room in ROOM_NEIGHBORS.get(body_room, set())))
            if is_near:
                m["last_accuser_by_target"][pick.perceived_id] = (bot.id, f"saw u near {pr} right before the body in {br}")
                m["active_push"] = {"target_id": pick.perceived_id, "target_name": pn, "by_id": bot.id, "by_name": bot.name.lower(), "reason": f"saw {pn} near {pr}"}
            return gen_alibi_saw(m, False, my_r, my_t, pn, pr, is_near)

        return gen_alibi_solo(m, False, my_r, my_t, br if body_room else None)

    if bot.role == "impostor" and b.spoke_count == 0:
        fr, ft = _short_room(b.fake_alibi_room), _short_task(b.fake_alibi_room)
        push = m.get("active_push")
        if push and push["by_id"] != bot.id:
            pt = room_obj.get_player(push["target_id"])
            if pt and pt.alive and pt.role == "crewmate" and random.random() < 0.55:
                return gen_agree_push(m, False, pt.name.lower(), push["by_name"], "")
        return gen_alibi_solo(m, False, fr, ft, br if body_room else None)

    if b.spoke_count == 1:
        # REACTIVE CONVERSATION: if someone ALREADY pushed a suspect, react directly (agree OR push back) instead of echoing!
        push = m.get("active_push")
        if push and push["by_id"] != bot.id and push["target_id"] != bot.id:
            pt = room_obj.get_player(push["target_id"])
            if pt and pt.alive:
                ptn = pt.name.lower()
                sc_pt = b.suspicion.get(pt.id, 0.0)
                if (sc_pt >= 24.0 or b.meeting_vote_pledge == pt.id) and pt.id not in b.meeting_vouched_pids and pt.id not in b.hard_cleared:
                    b.meeting_vote_pledge = pt.id
                    return gen_agree_push(m, False, ptn, push["by_name"], b.sus_reasons.get(pt.id, ""))
                if pt.id in b.hard_cleared or pt.id in b.meeting_vouched_pids or sc_pt < 8.0:
                    why_not = f"{ptn} did a visual in front of me" if pt.id in b.hard_cleared else ""
                    if b.meeting_vote_pledge != pt.id:
                        b.meeting_vouched_pids.add(pt.id)
                        return gen_disagree_push(m, False, ptn, push["by_name"], why_not)

        top_id, top_sc = _top_suspect(b)
        if top_sc >= 32.0 and top_id and top_id not in b.meeting_vouched_pids:
            t_obj = room_obj.get_player(top_id)
            if t_obj and t_obj.alive:
                b.meeting_vote_pledge = top_id
                tn = t_obj.name.lower()
                rsn = b.sus_reasons.get(top_id, "")
                m["active_push"] = {"target_id": top_id, "target_name": tn, "by_id": bot.id, "by_name": bot.name.lower(), "reason": rsn}
                return gen_push_suspect(m, False, tn, rsn)
        if random.random() < 0.28:
            return gen_skip_remark(m, False)
    return None


def _compose_zh_remark(room_obj: Any, bot: Any, now: float) -> str | None:
    b: BotBrain = bot.brain
    m = room_obj.meeting
    body_room = m.get("body_room")
    br = _zh_room(body_room)
    vn = m.get("victim_name") or "有人"
    is_rep = bot.id == m.get("reporter_id")

    if is_rep and b.spoke_count == 0:
        if bot.role == "impostor":
            sg = _pick_plausible_scapegoat(room_obj, bot, body_room)
            if sg and random.random() < 0.40:
                m["last_accuser_by_target"][sg.id] = (bot.id, f"感觉刚才看到{sg.name}从{br}那边走出去")
                return _pick_fresh(m, [f"尸体在{br}，刚好像看到{sg.name}从那边跑过去", f"在{br}发现{vn}，{sg.name}刚才离得很近"])
            return _pick_fresh(m, [f"尸体在{br}，附近有人吗", f"在{br}找到{vn}的尸体，大家报下位置"])
        if b.saw_own_doppelganger and (now - b.saw_own_doppelganger[1]) < 75.0:
            dr = _zh_room(b.saw_own_doppelganger[0])
            b.ss_suspected = True
            return _pick_fresh(m, [f"等等有变形者变我的样子了！！刚在{dr}看到假冒我的人，尸体在{br}，千万别投错我！"])
        crime = next((s for s in reversed(b.sightings) if s.perceived_id != bot.id and s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            cn, cr = crime.perceived_name, _zh_room(crime.room)
            via = "监控里看到" if "cams" in crime.extra else "亲眼看到"
            b.meeting_vote_pledge = crime.perceived_id
            b.meeting_vouched_pids.discard(crime.perceived_id)
            m["last_accuser_by_target"][crime.perceived_id] = (bot.id, b.sus_reasons.get(crime.perceived_id, f"在{cr}看到你"))
            m["active_push"] = {"target_id": crime.perceived_id, "target_name": cn, "by_id": bot.id, "by_name": bot.name, "reason": b.sus_reasons.get(crime.perceived_id, f"看到{cn}在{cr}动手")}
            if crime.kind == "kill":
                return _pick_fresh(m, [f"实锤{cn}！我{via}他在{cr}刀人，直接投{cn}", f"别犹豫了就是{cn}，刚{via}他在{cr}动手"])
            if crime.kind == "vent":
                return _pick_fresh(m, [f"{cn}刚在{cr}钻管道了！我{via}的，直接投", f"投{cn}，他刚才在{cr}跳管道"])
            return _pick_fresh(m, [f"看到{cn}在{cr}变形了！直接投{cn}"])
        if body_room:
            near_s = next((s for s in reversed(b.sightings) if s.perceived_id != bot.id and s.kind == "seen" and (now - s.ts) < 25.0 and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), None)
            if near_s:
                pn, pr = near_s.perceived_name, _zh_room(near_s.room)
                m["last_accuser_by_target"][near_s.perceived_id] = (bot.id, f"发现尸体前看到你在{pr}附近")
                return _pick_fresh(m, [f"尸体在{br}，刚在{pr}撞见{pn}，你去哪了？", f"在{br}发现{vn}，报告前刚好看到{pn}在{pr}"])
            return _pick_fresh(m, [f"尸体在{br}，周围没人", f"在{br}踩到{vn}的尸体，大家刚才都在哪"])
        return _pick_fresh(m, ["按铃了，大家对下位置吧", "开会了，有人有线索吗"])

    if bot.role == "crewmate" and b.spoke_count == 0:
        if b.saw_own_doppelganger and (now - b.saw_own_doppelganger[1]) < 75.0:
            dr = _zh_room(b.saw_own_doppelganger[0])
            b.ss_suspected = True
            return _pick_fresh(m, [f"注意有变形者伪装成我！刚在{dr}撞见另一个我，别被骗了"])
        crime = next((s for s in reversed(b.sightings) if s.perceived_id != bot.id and s.kind in ("kill", "vent", "shift") and (now - s.ts) < 75.0), None)
        if crime:
            cn, cr = crime.perceived_name, _zh_room(crime.room)
            m["last_accuser_by_target"][crime.perceived_id] = (bot.id, b.sus_reasons.get(crime.perceived_id, f"在{cr}看到你"))
            if crime.kind == "kill": return _pick_fresh(m, [f"就是{cn}，我刚看到他在{cr}刀人"])
            if crime.kind == "vent": return _pick_fresh(m, [f"{cn}在{cr}钻管道了，快投他"])
            return _pick_fresh(m, [f"抓到{cn}在{cr}变形！"])
        for pid in m.get("accused_ids", set()):
            if pid == bot.id or b.meeting_vote_pledge == pid:
                continue
            p_obj = room_obj.get_player(pid)
            if p_obj and p_obj.alive and (b.marinate_sec.get(pid, 0.0) >= 10.0 or b.defended_by.get(pid, 0) >= 1 or pid in b.vouched_for) and b.suspicion.get(pid, 0.0) < 38.0:
                b.vouched_for.add(pid)
                b.meeting_vouched_pids.add(pid)
                return _pick_fresh(m, [f"等等我觉得{p_obj.name}挺安全的，跟我待了那么久都没刀我，我保{p_obj.name}", f"先别投{p_obj.name}，之前他帮过我我还是信他"])
        for pid in b.hard_cleared:
            p_obj = room_obj.get_player(pid)
            if p_obj and p_obj.alive and random.random() < 0.42:
                b.vouched_for.add(pid)
                return _pick_fresh(m, [f"保一下{p_obj.name}，刚看他做了可视化任务", f"{p_obj.name}是铁好人，亲眼看他做完扫描/打陨石"])
        my_r, my_t = _zh_room(b.claimed_alibi_room), _zh_task(b.claimed_alibi_room)
        recent_seen = [s for s in reversed(b.sightings) if s.perceived_id != bot.id and s.kind in ("seen", "cams_seen") and (now - s.ts) < 35.0]
        if recent_seen:
            pick = next((s for s in recent_seen if body_room and (s.room == body_room or s.room in ROOM_NEIGHBORS.get(body_room, set()))), recent_seen[0])
            pn, pr = pick.perceived_name, _zh_room(pick.room)
            is_near = bool(body_room and (pick.room == body_room or pick.room in ROOM_NEIGHBORS.get(body_room, set())))
            if is_near:
                m["last_accuser_by_target"][pick.perceived_id] = (bot.id, f"刚在{pr}看到你")
                m["active_push"] = {"target_id": pick.perceived_id, "target_name": pn, "by_id": bot.id, "by_name": bot.name, "reason": f"刚在{pr}见过{pn}"}
            return gen_alibi_saw(m, True, my_r, my_t, pn, pr, is_near)
        return gen_alibi_solo(m, True, my_r, my_t, br)

    if bot.role == "impostor" and b.spoke_count == 0:
        fr, ft = _zh_room(b.fake_alibi_room), _zh_task(b.fake_alibi_room)
        push = m.get("active_push")
        if push and push["by_id"] != bot.id:
            pt = room_obj.get_player(push["target_id"])
            if pt and pt.alive and pt.role == "crewmate" and random.random() < 0.55:
                return gen_agree_push(m, True, pt.name, push["by_name"], "")
        return gen_alibi_solo(m, True, fr, ft, br)

    if b.spoke_count == 1:
        push = m.get("active_push")
        if push and push["by_id"] != bot.id and push["target_id"] != bot.id:
            pt = room_obj.get_player(push["target_id"])
            if pt and pt.alive:
                sc_pt = b.suspicion.get(pt.id, 0.0)
                if (sc_pt >= 24.0 or b.meeting_vote_pledge == pt.id) and pt.id not in b.meeting_vouched_pids and pt.id not in b.hard_cleared:
                    b.meeting_vote_pledge = pt.id
                    return gen_agree_push(m, True, pt.name, push["by_name"], b.sus_reasons.get(pt.id, ""))
                if pt.id in b.hard_cleared or pt.id in b.meeting_vouched_pids or sc_pt < 8.0:
                    why_not = f"{pt.name}在我面前做过可视化任务" if pt.id in b.hard_cleared else ""
                    if b.meeting_vote_pledge != pt.id:
                        b.meeting_vouched_pids.add(pt.id)
                        return gen_disagree_push(m, True, pt.name, push["by_name"], why_not)

        top_id, top_sc = _top_suspect(b)
        if top_sc >= 32.0 and top_id and top_id not in b.meeting_vouched_pids:
            t_obj = room_obj.get_player(top_id)
            if t_obj and t_obj.alive:
                b.meeting_vote_pledge = top_id
                rsn = b.sus_reasons.get(top_id, "")
                m["active_push"] = {"target_id": top_id, "target_name": t_obj.name, "by_id": bot.id, "by_name": bot.name, "reason": rsn}
                return gen_push_suspect(m, True, t_obj.name, rsn)
        if random.random() < 0.28:
            return gen_skip_remark(m, True)
    return None


# =========================================================================
# STRUCTURED EVIDENCE PARSER & CORRELATED MULTI-BOT RESPONSE ENGINE!
# =========================================================================

def _extract_mentioned_players(room_obj: Any, text_low: str, include_dead: bool = False) -> list[Any]:
    # Strip player-count phrases ("only 4 left", "all 3", "on 4", "50/50") when matching digit-named bots like "1", "2", "3"!
    cleaned_for_digits = re.sub(
        r"\b(?:only\s+\d+|\d+\s+(?:left|people|players|alive|imps?|impostors?)|all\s+\d+|on\s+\d+|50\s*/\s*50|50\s+50)\b",
        " ",
        text_low,
    )
    found = []
    for p in room_obj.players:
        if not include_dead and not p.alive:
            continue
        nm = p.name.lower()
        col = p.color.lower()
        col_zh = COLOR_ZH_AI.get(col, "")
        haystack = cleaned_for_digits if nm.isdigit() else text_low
        matched = bool(re.search(rf"\b{re.escape(nm)}\b", haystack) or re.search(rf"\b{re.escape(col)}\b", text_low))
        if not matched and col_zh and col_zh in text_low:
            matched = True
        if not matched and nm in haystack and has_cjk(text_low) and not nm.isdigit():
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


def _parse_chat_intent(room_obj: Any, speaker: Any, text: str) -> dict[str, Any]:
    low = text.lower().strip()
    # STRICT SINGLE-LANGUAGE FIX: ALWAYS honor the room's language setting!
    # Never flip to Chinese just because of an em-dash or emoji (ord > 127)!
    zh = room_obj.config.get("lang") == "zh"
    mentioned_all = _extract_mentioned_players(room_obj, low, include_dead=True)
    targets = [p for p in mentioned_all if p.alive and p.id != speaker.id]
    dead_targets = [p for p in mentioned_all if not p.alive and p.id != speaker.id]
    room = _extract_mentioned_room(low)

    # Detect visual task watch invitation ("i have medbay scan someone come follow and see", "watch me do asteroids")
    vis_room = None
    vis_kind = None
    vis_label_en, vis_label_zh = "visual task", "可视化任务"
    if any(w in low for w in ("medbay scan", "medscan", "submit scan", "scan", "扫描", "体检")):
        vis_room, vis_kind, vis_label_en, vis_label_zh = "MedBay", "medscan", "medbay scan", "体检扫描"
    elif any(w in low for w in ("asteroids", "clear asteroids", "weapons", "打陨石", "陨石")):
        vis_room, vis_kind, vis_label_en, vis_label_zh = "Weapons", "asteroids", "asteroids", "打陨石"
    elif any(w in low for w in ("prime shields", "shields", "开护盾", "护盾")):
        vis_room, vis_kind, vis_label_en, vis_label_zh = "Shields", "shields", "shields", "开护盾"
    is_visual_offer = bool(
        vis_room
        and any(w in low for w in (
            "i have", "i got", "watch me", "come watch", "come follow", "follow me", "come see",
            "come with me", "verify me", "clear me", "can watch", "someone come", "someone follow",
            "我有", "跟我来", "来看我", "看我做", "陪我去", "帮我看",
        ))
        and not any(w in low for w in ("faked", "didnt", "didn't", "假"))
    )

    # Detect SARCASM / JOKING tone ("yeah sure totally me lol", "obviously i vented /s", "jk", "haha sure buddy")
    is_sarcastic = any(w in low for w in (
        "/s", "jk", "joking", "kidding", "sarcasm", "sarcastic", "yeah sure", "oh sure", "sure buddy",
        "sure bro", "yeah right", "totally me", "definitely me", "obviously me", "totally killed",
        "totally vented", "haha", "lmao", "lmfao", "lol", "bro thinks", "nice try", "keep dreaming",
        "开玩笑", "骗你的", "哈哈", "对对对", "当然是我啦",
    ))

    # Detect SELF-CONFESSION ("im the imposter", "i am imp", "yeah i killed him", "it was me", "vote me im imp")
    is_self_confess = bool(
        re.search(r"\b(i\s*am|im|i'm)\s+(the\s+)?(imp|impostor|imposter|killer)\b", low)
        or any(w in low for w in (
            "i killed", "i did it", "it was me", "yeah it was me", "ok fine it was me", "fine it was me",
            "i vented", "i shapeshifted", "i shifted", "vote me out", "just vote me", "i give up",
            "admit it", "im guilty", "i'm guilty", "catch me", "you caught me", "u caught me",
            "我是内鬼", "我是狼", "就是我刀的", "是我杀的", "投我吧", "我承认", "我钻的管道",
        ))
    ) and not any(w in low for w in ("not me", "wasnt me", "wasn't me", "im not", "i'm not", "i didnt", "i didn't", "不是我", "我不是"))

    ev_kill = any(w in low for w in ("killed", "kill", "murder", "stabbed", "knifed", "self report", "selfed", "刀", "杀", "自刀"))
    ev_vent = any(w in low for w in ("vent", "vented", "venting", "hopped in", "jumped in", "管道", "钻管道", "跳管"))
    is_negated_shift = bool(
        re.search(r"\b(not|wasnt|wasn't|isnt|isn't|no|never|cant|can't|couldn't|couldnt|doubt)\s+(a\s+|an\s+|the\s+|even\s+a\s+)?(ss|shapeshift\w*|shift\w*|morph\w*|disguis\w*)\b", low)
        or any(w in low for w in ("不是变形", "没有变形", "不可能变形", "肯定不是变形", "no ss", "not ss", "wasnt ss", "wasn't ss", "isnt ss", "isn't ss"))
    )
    ev_shift = (not is_negated_shift) and bool(
        re.search(r"\bss\b", low)
        or any(w in low for w in ("shapeshift", "shifted", "morphed", "disguise", "trick everyone", "tricked", "framed", "pretend", "变形", "伪装", "假扮"))
    )
    ev_cams = any(w in low for w in ("on cams", "cameras", "security cam", "watched cams", "监控"))
    ev_fake = any(w in low for w in ("faked", "fake task", "task bar", "didnt go up", "didn't go up", "假任务", "进度条"))
    ev_fled = any(w in low for w in ("ran from", "ran out", "left the body", "standing over", "walked away from", "came out of", "跑出", "刚从", "站在尸体"))
    ev_chase = any(w in low for w in ("chased", "chasing", "following me", "followed me", "追我", "跟着我"))
    ev_5050 = any(w in low for w in ("vote me next", "if not ", "if its not", "if it's not", "50/50", "50 50", "trust me vote", "不是投我", "错了投我", "下轮投我"))
    ev_lying = any(w in low for w in ("lying", "liar", "wasnt in", "wasn't in", "not in ", "cap", "capping", "never saw", "trick", "tricking", "说谎", "撒谎", "没在", "骗人"))

    # CRITICAL SUBJECT/OBJECT CHECK:
    # Distinguish "<X> thinks im clear / <X> cleared me / do u trust me" from "I think <X> is clear"!
    is_asking_self_clear = bool(
        re.search(r"\b(thinks?|says?|knows?|said)\s+(im|i'm|i\s+am)\s+(clear|safe|good|innocent|crew)\b", low)
        or re.search(r"\b(cleared|clears|vouched\s+for|vouches\s+for|trusts?)\s+me\b", low)
        or re.search(r"\b(am\s+i|do\s+(?:u|you)\s+think\s+(?:im|i'm|i\s+am))\s+(clear|safe|good|innocent|crew)\b", low)
        or re.search(r"\b(do\s+(?:u|you)|u|you)\s+(trust|clear|vouch\s+for)\s+me\b", low)
        or any(w in low for w in ("觉得我是好人", "保我", "信我吗", "我安全吗", "说我清白", "能保我"))
    )

    is_visual_clear = any(w in low for w in ("scanned", "medbay scan", "medscan", "asteroids", "did shields", "visual", "扫描", "打陨石", "开护盾", "可视化"))
    is_vouch = (not is_asking_self_clear) and (is_visual_clear or any(w in low for w in (
        "safe", "clear", "vouch", "innocent", "hard clear", "with me", "w me", "was with", "good",
        "dont vote", "don't vote", "leave ", "trust ", "not ", "didnt do it", "didn't do it", "defend", "back up",
        "好人", "清白", "保", "和我一起", "别投", "信", "不是他",
    )))
    is_self_alibi = (
        any(w in low for w in ("i was", "i'm in", "im in", "been in", "doing ", "my task", "not me", "im crew", "i'm crew", "我在", "我刚在", "不是我", "我是好人", "我是船员"))
        or bool(room and not targets and "?" not in low and "？" not in low and len(low.split()) <= 5)
    )
    is_accuse = (not is_self_confess) and (not is_asking_self_clear) and (not (is_vouch and not any(w in low for w in ("killed", "vented", "shifted", "faked", "lying", "sus")))) and bool(ev_kill or ev_vent or ev_shift or ev_fake or ev_fled or ev_chase or ev_5050 or ev_lying or any(
        w in low for w in ("sus", "vote ", "eject", "impostor", "imposter", "imp", "did it", "its ", "it's ", "可疑", "投", "内鬼", "狼")
    ))
    is_why = any(w in low for w in ("why", "proof", "evidence", "how do u know", "how do you know", "explain", "为什么", "证据", "实锤", "凭什么"))
    is_ask_room = bool(room and any(w in low for w in ("who was in", "anyone in", "anybody in", "was anyone", "who went", "谁在", "有人在", "去过")))
    is_ask_where = any(w in low for w in ("where", "what room", "u see", "anyone see", "did u see", "did you see", "在哪", "哪里", "去哪", "看到"))
    is_skip = any(w in low for w in ("skip", "no proof", "dont vote", "don't vote", "跳过", "先过", "过吧", "不投"))

    ev_type = None
    if ev_kill: ev_type = "kill"
    elif ev_vent: ev_type = "vent"
    elif ev_shift: ev_type = "shift"
    elif ev_fake: ev_type = "fake_task"
    elif ev_fled: ev_type = "fled_body"
    elif ev_chase: ev_type = "chasing"
    elif ev_lying: ev_type = "lying"
    elif ev_cams: ev_type = "cams"
    elif ev_5050: ev_type = "5050"

    return {
        "low": low, "zh": zh, "targets": targets, "dead_targets": dead_targets, "room": room,
        "is_sarcastic": is_sarcastic, "is_self_confess": is_self_confess,
        "is_visual_offer": is_visual_offer, "vis_room": vis_room, "vis_kind": vis_kind,
        "vis_label_en": vis_label_en, "vis_label_zh": vis_label_zh,
        "ev_type": ev_type, "ev_5050": ev_5050, "ev_cams": ev_cams,
        "ev_shift": ev_shift, "is_negated_shift": is_negated_shift,
        "is_asking_self_clear": is_asking_self_clear,
        "is_visual_clear": is_visual_clear, "is_vouch": is_vouch, "is_self_alibi": is_self_alibi,
        "is_accuse": is_accuse, "is_why": is_why, "is_ask_room": is_ask_room,
        "is_ask_where": is_ask_where, "is_skip": is_skip,
    }


def _queue_reply(bot: Any, now: float, text: str, delay_min: float = 2.1, delay_max: float = 3.8, priority: int = 2):
    """Queue a bot reply into the global 50 WPM turn-taking meeting engine.

    When priority >= 2 (direct response to a human), stale lower-priority chatter on
    this bot is cleared and its next spontaneous remark is pushed back so it NEVER
    sends 1-2 unrelated texts before answering you!
    """
    b: BotBrain = bot.brain
    if not text:
        return
    if priority >= 2:
        b.pending_replies = [item for item in b.pending_replies if item[2] >= 2]
        b.next_speak_at = max(b.next_speak_at, now + 24.0)
    if len(b.pending_replies) < 3:
        b.pending_replies.append((now, text, priority))


def on_chat_message(room_obj: Any, speaker: Any, text: str, now: float, reply_to: dict[str, Any] | None = None):
    """Deeply correlated, evidence-listening chat handler — EVERY reply directly addresses WHAT you said!"""
    m = room_obj.meeting
    if not m:
        return

    info = _parse_chat_intent(room_obj, speaker, text)
    zh = info["zh"]
    targets = info["targets"]
    room_m = info["room"]
    ev_type = info["ev_type"]
    body_room = m.get("body_room")
    br = _zh_room(body_room) if zh else _short_room(body_room)
    rm_lbl = (_zh_room(room_m) if zh else _short_room(room_m)) if room_m else br
    sp_nm = speaker.name if zh else speaker.name.lower()

    # If the user explicitly clicked Reply on a specific bot, lock THAT bot as the guaranteed primary responder!
    replied_bot = None
    if reply_to and reply_to.get("sender_id"):
        cand = room_obj.get_player(reply_to["sender_id"])
        if cand and cand.is_bot and cand.alive and cand.id != speaker.id:
            replied_bot = cand

    m["last_speaker_id"] = speaker.id
    if info["is_accuse"] and targets:
        for t in targets:
            m.setdefault("accused_ids", set()).add(t.id)
            m.setdefault("last_accuser_by_target", {})[t.id] = (speaker.id, text[:60])
        primary_t = targets[0]
        m["active_push"] = {
            "target_id": primary_t.id,
            "target_name": primary_t.name if zh else primary_t.name.lower(),
            "by_id": speaker.id,
            "by_name": sp_nm,
            "reason": ev_type or "sus",
        }

    # Bots don't over-react to other bots' routine remarks; still update suspicion on bot hard-evidence,
    # AND let loyal/marinated/vouching bots push back when someone they trust gets accused!
    living_bots = [p for p in room_obj.players if p.alive and p.is_bot and p.id != speaker.id]
    if speaker.is_bot:
        defended_pairs = m.setdefault("bot_defended_pairs", set())
        best_defender = None  # (loyalty_score, bot, target)
        for bot in living_bots:
            b: BotBrain = bot.brain
            if info["is_accuse"] and targets:
                for t in targets:
                    if t.id in b.suspicion and t.id not in b.hard_cleared:
                        bump = 46.0 if ev_type in ("kill", "vent", "shift") else 16.0
                        # Lingering vouch/marination/defense bias softens accusations from others
                        t_trust = b.trust.get(t.id, 0.0)
                        t_vouched = t.id in b.vouched_for
                        t_def = b.defended_by.get(t.id, 0)
                        t_mar = b.marinate_sec.get(t.id, 0.0)
                        if t_vouched or t_trust >= 20.0 or t_def >= 1 or t_mar >= 10.0:
                            bump *= 0.38 if ev_type not in ("kill", "vent", "shift") else 0.62
                        b.suspicion[t.id] += bump
                        b.sus_reasons.setdefault(t.id, f"{sp_nm}说你{ev_type or '可疑'}" if zh else f"{sp_nm} called u out")

                        # STRICT ANTI-CONTRADICTION LOCK:
                        # NEVER jump in to defend someone we ALREADY pledged to vote or strongly suspect!
                        if (
                            bot.role == "crewmate"
                            and t.id != bot.id
                            and b.meeting_vote_pledge != t.id
                            and b.suspicion.get(t.id, 0.0) < 32.0
                            and (bot.id, t.id) not in defended_pairs
                            and not any(s.perceived_id == t.id and s.kind in ("kill", "vent", "shift") for s in b.sightings)
                        ):
                            loyalty = t_trust + (18.0 if t_vouched else 0.0) + t_def * 18.0 + min(22.0, t_mar * 1.1)
                            if loyalty >= 26.0 and (best_defender is None or loyalty > best_defender[0]):
                                best_defender = (loyalty, bot, t)
            elif info["is_vouch"] and targets and not info["is_accuse"]:
                for t in targets:
                    if t.id == bot.id and speaker.id != bot.id:
                        b.defended_by[speaker.id] = b.defended_by.get(speaker.id, 0) + 1
                        b.trust[speaker.id] = min(75.0, b.trust.get(speaker.id, 0.0) + 16.0)
                        b.vouched_for.add(speaker.id)
                    elif t.id in b.suspicion:
                        b.suspicion[t.id] -= 32.0 if info["is_visual_clear"] else 18.0

        if best_defender is not None:
            _, def_bot, t = best_defender
            db: BotBrain = def_bot.brain
            defended_pairs.add((def_bot.id, t.id))
            db.vouched_for.add(t.id)
            db.meeting_vouched_pids.add(t.id)
            if db.meeting_vote_pledge == t.id:
                db.meeting_vote_pledge = None
            tnm = t.name if zh else t.name.lower()
            t_mar = db.marinate_sec.get(t.id, 0.0)
            t_def = db.defended_by.get(t.id, 0)
            if t_def >= 1:
                rep = (
                    _pick_fresh(m, [
                        f"等等{sp_nm}，我不觉得是{tnm}，之前{tnm}还帮我说话，我直觉他还是好人",
                        f"别急着投{tnm}啊{sp_nm}，{tnm}一直站我这边，我还是偏信{tnm}",
                    ])
                    if zh else
                    _pick_fresh(m, [
                        f"hold up {sp_nm} i really dont think its {tnm}, they had my back earlier and part of me still trusts them",
                        f"nah chill {sp_nm} im defending {tnm} here, they stood up for me before i think theyre clear",
                    ])
                )
            elif t_mar >= 10.0:
                rep = (
                    _pick_fresh(m, [
                        f"等等{sp_nm}，{tnm}跟我一起走了好久都没刀我，我真觉得{tnm}是好人",
                        f"别投{tnm}吧{sp_nm}，刚才我俩独处那么久他要动手早动了",
                    ])
                    if zh else
                    _pick_fresh(m, [
                        f"wait {sp_nm} i dont buy it, {tnm} stayed with me forever and never killed me",
                        f"nah dont vote {tnm} {sp_nm}, they had like 5 chances to kill me earlier and didnt",
                    ])
                )
            else:
                rep = (
                    _pick_fresh(m, [
                        f"等等{sp_nm}，我之前保过{tnm}，我心里还是觉得{tnm}更像好人",
                        f"确定吗{sp_nm}？我挺信{tnm}的，会不会是变形者嫁祸的？",
                    ])
                    if zh else
                    _pick_fresh(m, [
                        f"wait {sp_nm} u sure? i vouched for {tnm} earlier and i still feel like theyre safe",
                        f"hold on {sp_nm} i trust {tnm}, could that have been a shapeshifter framing them?",
                    ])
                )
            _queue_reply(def_bot, now, rep, 0.85, 1.65, priority=1)
        return

    # ================= HUMAN SPOKE -> LISTEN CAREFULLY & ALWAYS RESPOND FIRST! =================
    # Immediately preempt any low-priority spontaneous bot typing lock so bots react to YOU
    # instead of blurting out 1-2 unrelated spontaneous lines before answering!
    lock = m.get("typing_lock")
    if lock and lock.get("priority", 0) == 0:
        preempted = room_obj.get_player(lock["bot_id"])
        if preempted and preempted.brain:
            preempted.brain.spoke_count = max(0, preempted.brain.spoke_count - 1)
        m["typing_lock"] = None
    m["chat_quiet_until"] = now + 0.35
    for t in targets:
        if t.is_bot and t.alive:
            t.brain.pending_replies = [item for item in t.brain.pending_replies if item[2] >= 2]
            t.brain.next_speak_at = max(t.brain.next_speak_at, now + 26.0)

    random.shuffle(living_bots)
    if replied_bot and replied_bot in living_bots:
        living_bots.remove(replied_bot)
        living_bots.insert(0, replied_bot)
    if not living_bots:
        return
    replies_sent = 0
    dead_targets = info["dead_targets"]

    # --- 0. DIRECT SUBJECT/OBJECT CHECK: "<X> thinks im clear" / "am i clear?" / "do u trust me?" ---
    # NEVER misread "<bot> thinks im clear" as "thanks for defending me"!
    if info.get("is_asking_self_clear"):
        chk_bot = replied_bot or next((t for t in targets if t.is_bot and t.alive), None) or living_bots[0]
        cb: BotBrain = chk_bot.brain
        rt = cb.round_together_sec.get(speaker.id)
        last_s = next((s for s in reversed(cb.sightings) if s.perceived_id == speaker.id and (now - s.ts) < 70.0), None)
        sus_on_sp = cb.suspicion.get(speaker.id, 0.0)
        is_cleared_by_bot = (
            speaker.id in cb.hard_cleared
            or speaker.id in cb.vouched_for
            or speaker.id in cb.meeting_vouched_pids
            or cb.trust.get(speaker.id, 0.0) >= 16.0
            or cb.marinate_sec.get(speaker.id, 0.0) >= 5.0
            or (rt is not None and rt[0] >= 2.5 and sus_on_sp < 25.0)
        )
        if is_cleared_by_bot and sus_on_sp < 35.0:
            cb.vouched_for.add(speaker.id)
            cb.meeting_vouched_pids.add(speaker.id)
            for ob in living_bots:
                if ob.role == "crewmate" and speaker.id in ob.brain.suspicion:
                    ob.brain.suspicion[speaker.id] -= 20.0
            if last_s or rt:
                rm_c = _zh_room(rt[1] if rt else last_s.room) if zh else _short_room(rt[1] if rt else last_s.room)
                rep = (
                    f"对，我刚才在{rm_c}见过你，感觉你没问题，我这边保你"
                    if zh else
                    _pick_fresh(m, [
                        f"yeah true i saw u around {rm_c}, ur clear to me",
                        f"yeah i can vouch for u, u seemed totally fine over in {rm_c}",
                    ])
                )
            else:
                rep = (
                    f"嗯对，我这边确实觉得你是好人"
                    if zh else
                    _pick_fresh(m, ["yeah i trust u ngl, ur clear to me", "yeah facts im clearing u"])
                )
        elif sus_on_sp >= 25.0:
            rsn = cb.sus_reasons.get(speaker.id, "")
            rep = (
                f"啊？我可没保你啊，{rsn or '我还有点怀疑你呢'}"
                if zh else
                (f"wait what no im not clearing u, {rsn}" if rsn else "wait nah i never cleared u, ur actually kinda sus to me")
            )
        else:
            rep = (
                f"啊？我刚才压根没看到你啊，怎么就保你了哈哈"
                if zh else
                _pick_fresh(m, [
                    "wait what? i never said ur clear lol i didnt even see u",
                    "huh? i didnt clear u, where were u even at?",
                ])
            )
        _queue_reply(chk_bot, now, rep, 0.7, 1.35, priority=3 if replied_bot else 2)
        return

    # --- 0.1 NEGATED SHAPESHIFTER ("it wasnt a shapeshifter", "not ss", "cant be ss") ---
    if info.get("is_negated_shift"):
        for bot in living_bots:
            if not bot.brain.saw_own_doppelganger:
                bot.brain.ss_suspected = False
        rbot = replied_bot or living_bots[0]
        push = m.get("active_push")
        if push and push["target_id"] != rbot.id:
            ptn = push["target_name"]
            rep = (
                f"如果确定不是变形者的话，那{ptn}就跑不掉了，你为啥这么确定？"
                if zh else
                _pick_fresh(m, [
                    f"wait if it wasnt a shapeshifter then {ptn} is cooked, how do u know it wasnt ss?",
                    f"fr? if theres no ss involved here then {ptn} has to be it, why u say that?",
                ])
            )
        else:
            rep = (
                "哦？你为啥确定不是变形者？刚才一直盯着人了？"
                if zh else
                _pick_fresh(m, [
                    "wait why do u say it wasnt a shapeshifter? did u track everyone?",
                    "oh word how do u know it wasnt ss? u see the actual kill?",
                ])
            )
        _queue_reply(rbot, now, rep, 0.7, 1.35, priority=3 if replied_bot else 2)
        return

    # --- 0.2 DIRECT QUESTION TO A SPECIFIC BOT (especially when using Reply-To!) ---
    if replied_bot is not None:
        rb: BotBrain = replied_bot.brain
        low_r = info["low"]
        # "are u imp?" / "are u impostor?"
        if re.search(r"\b(are\s+(?:u|you)|r\s+u|u\s+the)\s+(an?\s+)?(imp|impostor|imposter|killer|ss|shapeshifter)\b", low_r) or any(w in low_r for w in ("你是内鬼", "你是狼", "是你刀的吗")):
            my_r = _zh_room(rb.fake_alibi_room if replied_bot.role == "impostor" else rb.claimed_alibi_room) if zh else _short_room(rb.fake_alibi_room if replied_bot.role == "impostor" else rb.claimed_alibi_room)
            if replied_bot.role == "impostor":
                rep = f"当然不是啊，我一直在{my_r}做任务呢" if zh else _pick_fresh(m, [f"lol no? i was literally in {my_r} doing tasks", f"bro no why u randomly accusing me, i was in {my_r}"])
            else:
                rep = f"真不是我啊，我是好人一直在{my_r}" if zh else _pick_fresh(m, [f"nah im crewmate fr, been over in {my_r}", f"no way im literally crew, i was in {my_r}"])
            _queue_reply(replied_bot, now, rep, 0.7, 1.35, priority=3)
            return
        # "did u see <target>?" / "where was <target>?"
        other_t = next((t for t in targets if t.id != replied_bot.id), None)
        if other_t and any(w in low_r for w in ("did u see", "did you see", "u see", "see ", "saw ", "where was", "where is", "看到", "见过", "在哪")):
            otn = other_t.name if zh else other_t.name.lower()
            sight = next((s for s in reversed(rb.sightings) if s.perceived_id == other_t.id and (now - s.ts) < 65.0), None)
            if sight and replied_bot.role == "crewmate":
                sr = _zh_room(sight.room) if zh else _short_room(sight.room)
                rep = f"看到了，大概刚在{sr}碰到{otn}" if zh else f"yeah i saw {otn} over in {sr} a bit ago"
            else:
                rep = f"没看到{otn}，这轮一直没碰上" if zh else f"nah didnt see {otn} at all this round"
            _queue_reply(replied_bot, now, rep, 0.7, 1.35, priority=3)
            return
        # "who do u sus / vote / think?"
        if any(w in low_r for w in ("who do u", "who do you", "who u", "who are u", "who r u", "what do u think", "what do you think", "who sus", "你觉得谁", "你投谁", "你怀疑谁")):
            tid, tsc = _top_suspect(rb)
            if tid and tsc >= 22.0:
                tobj = room_obj.get_player(tid)
                tn2 = tobj.name if zh else tobj.name.lower()
                rsn = rb.sus_reasons.get(tid, "")
                rep = (f"我现在最怀疑{tn2}，{rsn}" if rsn else f"我目前偏向{tn2}") if zh else (f"rn im leaning {tn2} cuz {rsn}" if rsn else f"honestly eyeing {tn2} rn, still waiting to see what they say")
            else:
                rep = "老实说现在还没头绪，先听听大家怎么说吧" if zh else "honestly still undecided, havent seen enough proof to vote anyone yet"
            _queue_reply(replied_bot, now, rep, 0.7, 1.35, priority=3)
            return
        # Direct disagreement / skepticism ("no", "nah", "cap", "ur lying", "bs")
        if re.fullmatch(r"(no|nah|cap|bs|lies|ur lying|youre lying|you're lying|wrong|false|不|不对|骗人|撒谎)[!?. ]*", low_r):
            my_r = _zh_room(rb.fake_alibi_room if replied_bot.role == "impostor" else rb.claimed_alibi_room) if zh else _short_room(rb.fake_alibi_room if replied_bot.role == "impostor" else rb.claimed_alibi_room)
            rep = f"我没瞎说啊，我刚真的在{my_r}" if zh else _pick_fresh(m, [f"im dead serious tho, i was literally in {my_r}", "why would i lie about that? explain ur side then"])
            _queue_reply(replied_bot, now, rep, 0.7, 1.35, priority=3)
            return
        # Direct agreement ("yes", "yeah", "true", "ok", "bet", "agreed")
        if re.fullmatch(r"(yes|yeah|yep|yup|true|facts|ok|okay|bet|agreed|fr|对|嗯|行|同意)[!?. ]*", low_r):
            if rb.meeting_vote_pledge:
                tobj = room_obj.get_player(rb.meeting_vote_pledge)
                if tobj and tobj.alive:
                    m["human_called_vote"] = True
                    tn2 = tobj.name if zh else tobj.name.lower()
                    rep = f"行那咱们就一起投{tn2}" if zh else f"aight bet lets vote {tn2} then"
                    _queue_reply(replied_bot, now, rep, 0.65, 1.25, priority=3)
                    return
            rep = "嗯那咱再看看其他人怎么说" if zh else "aight cool so we're on the same page, anyone else got info?"
            _queue_reply(replied_bot, now, rep, 0.65, 1.25, priority=3)
            return

    # --- 0a. SELF-CONFESSION & SARCASM ("im the imposter", "yeah totally me lol", "vote me i killed him") ---
    if info["is_self_confess"]:
        if info["is_sarcastic"]:
            # Bots GET THE SARCASM and banter right back like real humans!
            b1 = living_bots[0]
            r1 = (
                _pick_fresh(m, [
                    f"哈哈行行行{sp_nm}别阴阳怪气了，说正经的你刚才在哪？",
                    f"笑死，{sp_nm}这反话说的，不过你还没报位置呢",
                    f"别搞笑啦{sp_nm}，认真点你觉得谁可疑？",
                ])
                if zh else
                _pick_fresh(m, [
                    f"lmao ok chill {sp_nm} we get the sarcasm, seriously tho where were u?",
                    f"haha ok comedian {sp_nm}, nice sarcasm but u still didnt give an alibi",
                    f"lol sure bro very funny, who do u actually think did it {sp_nm}?",
                    f"lmao {sp_nm} being sarcastic doesnt clear u tho, drop ur real room",
                ])
            )
            _queue_reply(b1, now, r1, 0.65, 1.35)
            if len(living_bots) >= 2:
                b2 = living_bots[1]
                r2 = (
                    _pick_fresh(m, ["哈哈真的，别带偏了抓紧找内鬼", "虽然是开玩笑但莫名有点可疑哈哈"])
                    if zh else
                    _pick_fresh(m, ["fr haha watch him actually be imposter joking like that", "lol careful joking like that ur gonna get voted out"])
                )
                _queue_reply(b2, now, r2, 1.25, 2.15)
            return

        # Serious confession ("im the imposter", "yeah i killed him vote me")!
        cleared_witness = next((b for b in living_bots if b.role == "crewmate" and speaker.id in b.brain.hard_cleared), None)
        if cleared_witness:
            rep = (
                f"别闹了{sp_nm}，我亲眼看你做完可视化任务你是铁好人"
                if zh else
                f"bro stop trolling {sp_nm} i literally watched u do a visual task earlier u cant be imp"
            )
            _queue_reply(cleared_witness, now, rep, 0.65, 1.35)
            return

        imp_partner = next((b for b in living_bots if b.role == "impostor" and speaker.role == "impostor"), None)
        crew_bots = [b for b in living_bots if b.role == "crewmate"]
        for bot in crew_bots:
            if speaker.id in bot.brain.suspicion:
                bot.brain.suspicion[speaker.id] += 92.0
                bot.brain.sus_reasons[speaker.id] = "自己承认是内鬼了" if zh else "u literally admitted to being imposter in chat"
        if crew_bots:
            c1 = crew_bots[0]
            r1 = (
                _pick_fresh(m, [
                    f"等等{sp_nm}你直接自爆了？？行那我直接投{sp_nm}",
                    f"啊？{sp_nm}自己承认是内鬼了，这把最轻松的一票",
                    f"不管是不是开玩笑，自爆直接投{sp_nm}吧",
                ])
                if zh else
                _pick_fresh(m, [
                    f"wait WHAT did {sp_nm} just confess in chat?? easiest vote ever",
                    f"bro {sp_nm} literally just admitted it lmao ok voting {sp_nm}",
                    f"wait is {sp_nm} giving up or trolling? either way im voting {sp_nm}",
                    f"ok bet if {sp_nm} is literally saying theyre imp im locking in {sp_nm}",
                ])
            )
            _queue_reply(c1, now, r1, 0.6, 1.25)
        if imp_partner:
            rp = (
                _pick_fresh(m, [f"别瞎开玩笑啊{sp_nm}，大家别信他在搞节目效果", f"哈哈{sp_nm}明显在开玩笑吧，别浪费票"])
                if zh else
                _pick_fresh(m, [f"bro {sp_nm} stop trolling ur gonna get voted out for nothing lol", f"wait guys {sp_nm} is obviously joking dont waste a vote"])
            )
            _queue_reply(imp_partner, now, rp, 1.15, 1.95)
        elif len(crew_bots) >= 2:
            r2 = (
                _pick_fresh(m, [f"行那我也投{sp_nm}，谢谢自爆", f"好家伙直接自首，投{sp_nm}"])
                if zh else
                _pick_fresh(m, [f"yeah im not taking chances voting {sp_nm}", f"alright thanks for the free win {sp_nm} lmao"])
            )
            _queue_reply(crew_bots[1], now, r2, 1.25, 2.1)
        return

    # --- 0b. HUMAN NAMED SOMEONE WHO IS ALREADY DEAD ("luna where were u" when Luna is dead) ---
    if not targets and dead_targets:
        dt = dead_targets[0]
        dn = dt.name if zh else dt.name.lower()
        b1 = living_bots[0]
        rep = (
            f"兄弟，{dn}已经阵亡了啊哈哈"
            if zh else
            _pick_fresh(m, [f"bro {dn} is literally dead lol", f"uh {sp_nm} {dn} is already dead..."])
        )
        _queue_reply(b1, now, rep, 1.8, 3.0)
        return

    # --- 0b2. HUMAN OFFERED TO DO A VISUAL TASK ("i have medbay scan someone come follow and see")! ---
    # Pick ONLY 1 or 2 living crewmate bots (NEVER the whole lobby!) to follow & watch!
    if info["is_visual_offer"] and info["vis_room"]:
        vis_r = info["vis_room"]
        vis_r_lbl = _zh_room(vis_r) if zh else _short_room(vis_r)
        vis_lbl = info["vis_label_zh"] if zh else info["vis_label_en"]
        # Prefer named target bots first, otherwise pick 1 or 2 living crewmates!
        named_crew = [t for t in targets if t.is_bot and t.alive and t.role == "crewmate"]
        other_crew = [b for b in living_bots if b.role == "crewmate" and b not in named_crew]
        pool = named_crew + other_crew
        if not pool:
            pool = living_bots[:1]
        want_n = 1 if len(pool) == 1 else (min(2, len(named_crew)) if named_crew else random.choice([1, 2]))
        watchers = pool[:want_n]
        for w_idx, wbot in enumerate(watchers):
            wbot.brain.watch_visual_job = {
                "target_id": speaker.id,
                "room": vis_r,
                "task_kind": info["vis_kind"] or "medscan",
                "expires_at": 0.0,
            }
            rep = gen_visual_follow_accept(m, zh, sp_nm, vis_r_lbl, vis_lbl, is_second=(w_idx > 0))
            _queue_reply(wbot, now, rep, 2.0, 3.4, priority=2)
        return

    # --- 0c. DIRECT "YOU SAW ME / I WAS FOLLOWING YOU" RECALL CHECK! ---
    low_t = info["low"]
    living_all = [p for p in room_obj.players if p.alive]
    living_imps = sum(1 for p in living_all if p.role == "impostor")
    has_elim_word = any(w in low_t for w in (
        "only 4", "4 left", "four left", "only 3", "3 left", "three left",
        "has to be", "must be", "gotta be", "only one left", "process of elimination",
        "by elimination", "shapeshifted into", "shifted into", "排除法", "只剩",
    ))
    if not has_elim_word and any(w in low_t for w in (
        "saw me", "following u", "following you", "followed u", "followed you",
        "right behind u", "right behind you", "whole round", "entire round",
        "一直跟着你", "你看到我了", "一整局",
    )):
        check_bots = [t for t in targets if t.is_bot] if targets else living_bots
        best_match = None  # (total_sec, bot, room)
        for bot in check_bots:
            b: BotBrain = bot.brain
            rt = b.round_together_sec.get(speaker.id)
            tot_s = rt[0] if rt else 0.0
            last_s = next((s for s in reversed(b.sightings) if s.perceived_id == speaker.id and (now - s.ts) < 75.0), None)
            if tot_s >= 2.2 or last_s:
                rm = rt[1] if rt else last_s.room
                if best_match is None or tot_s > best_match[0]:
                    best_match = (tot_s, bot, rm)
        if best_match:
            tot_s, mbot, mrm = best_match
            mb: BotBrain = mbot.brain
            if speaker.id in mb.suspicion:
                mb.suspicion[speaker.id] -= min(55.0, 28.0 + tot_s * 1.8)
            mb.vouched_for.add(speaker.id)
            mb.meeting_vouched_pids.add(speaker.id)
            if mb.meeting_vote_pledge == speaker.id:
                mb.meeting_vote_pledge = None
            mrm_s = _zh_room(mrm) if zh else _short_room(mrm)
            rep = (
                f"哦对对！不好意思{sp_nm}，你刚才一直在{mrm_s}跟着我，你确实安全"
                if zh else
                f"oh yeah my bad {sp_nm} facts, u were literally right with me around {mrm_s} — ur clear to me"
            )
            _queue_reply(mbot, now, rep, 2.0, 3.3)
            return

    # --- 0d. GENUINE PROCESS-OF-ELIMINATION & SHAPESHIFTER GROUP DEDUCTION! ---
    # Handles nuanced multi-player explanations like:
    #   "A, B and C were together and someone shapeshifted into C so it has to be D"
    #   "there's only 4 left, me nova and luna were together so it must be astro"
    #   "me and vega were with orbit, only pixel wasn't there"
    has_group_cue = bool(
        re.search(r"\b(w\s+me|on\s+4|on\s+3)\b", low_t)
        or any(w in low_t for w in (
            "together", "with me", "were with", "was with", "all three", "all 3",
            "only 4", "4 left", "four left", "only 3", "3 left", "three left",
            "has to be", "must be", "gotta be", "only one left", "process of elimination", "by elimination",
            "last one", "rest of us", "everyone else", "we were all", "在一起", "一起走", "排除法", "只剩", "肯定是", "只能是",
        ))
    )
    if has_group_cue and (len(targets) >= 2 or (len(targets) >= 1 and len(living_all) <= 5)):
        # Distinguish who is claimed CLEAR/TOGETHER vs who is accused/concluded ("has to be D" / "so it's D")!
        concluded_target = None
        for concl_match in re.finditer(
            r"(?:has to be|must be|gotta be|so its|so it's|so it is|only|vote|then its|then it's|肯定是|只能是|一定是|只剩)\s+([a-z0-9_\u4e00-\u9fff]+)",
            low_t,
        ):
            word = concl_match.group(1)
            for p in living_all:
                if p.id != speaker.id and (p.name.lower() == word or p.color.lower() == word or COLOR_ZH_AI.get(p.color, "") == word):
                    concluded_target = p
                    break
            if concluded_target:
                break
        # Detect who was framed by shapeshifter ("shapeshifted into C" / "shifted into C" / "ss as C")
        ss_framed_p = None
        for ss_match in re.finditer(
            r"(?:shapeshifted into|shifted into|ss into|ss as|disguised as|morphed into|fake|变形成|假扮|伪装成)\s+([a-z0-9_\u4e00-\u9fff]+)",
            low_t,
        ):
            word = ss_match.group(1)
            for p in living_all:
                if p.name.lower() == word or p.color.lower() == word or COLOR_ZH_AI.get(p.color, "") == word:
                    ss_framed_p = p
                    m.setdefault("ss_framed_ids", set()).add(p.id)
                    break
            if ss_framed_p:
                break

        # Build the cleared group claimed together: speaker (if "me/i/we/us") + mentioned non-concluded living players!
        group_ids: set[str] = set()
        if any(w in low_t for w in ("me", "i ", "we ", "us", "my", "我", "咱")):
            group_ids.add(speaker.id)
        for p in targets:
            if concluded_target and p.id == concluded_target.id:
                continue
            group_ids.add(p.id)
        if ss_framed_p:
            group_ids.add(ss_framed_p.id)

        unaccounted = [p for p in living_all if p.id not in group_ids]
        if concluded_target and concluded_target not in unaccounted:
            unaccounted = [concluded_target]

        # Cross-check with living crewmate bots! Did ANY bot in that group actually walk with them?
        confirming_bots = []
        for bot in living_bots:
            if bot.role != "crewmate":
                continue
            b: BotBrain = bot.brain
            in_group = bot.id in group_ids
            saw_group = any(
                (b.round_together_sec.get(gid, [0])[0] >= 2.5 or any(s.perceived_id == gid and (now - s.ts) < 60.0 for s in b.sightings))
                for gid in group_ids if gid != bot.id
            )
            # Only reject if bot actually caught someone IN the group killing/venting directly without SS
            saw_hard_crime_in_group = any(
                s.perceived_id in group_ids and s.kind in ("kill", "vent") and (now - s.ts) < 75.0
                and (not ss_framed_p or s.perceived_id != ss_framed_p.id)
                for s in b.sightings
            )
            if not saw_hard_crime_in_group and (in_group or saw_group or len(unaccounted) == living_imps):
                confirming_bots.append(bot)

        if unaccounted and confirming_bots:
            suspect = concluded_target or unaccounted[0]
            sn = suspect.name if zh else suspect.name.lower()
            framed_nm = (ss_framed_p.name if zh else ss_framed_p.name.lower()) if ss_framed_p else ""
            # Apply strong mathematical deduction to ALL confirming crewmate bots!
            for bot in confirming_bots:
                b: BotBrain = bot.brain
                b.ss_suspected = b.ss_suspected or bool(ss_framed_p or info["ev_shift"])
                for gid in group_ids:
                    if gid in b.suspicion:
                        b.suspicion[gid] = min(b.suspicion[gid], -55.0)
                        b.meeting_vouched_pids.add(gid)
                        if b.meeting_vote_pledge == gid:
                            b.meeting_vote_pledge = None
                for u in unaccounted:
                    if u.id in b.suspicion:
                        boost = 130.0 if len(unaccounted) <= living_imps else 72.0
                        b.suspicion[u.id] = max(b.suspicion[u.id], boost)
                        b.meeting_vote_pledge = u.id
                        b.meeting_vouched_pids.discard(u.id)
                        b.sus_reasons[u.id] = (
                            f"排除法，其他人都在一起，只剩{sn}不在场"
                            if zh else
                            f"process of elimination — everyone else was together so it has to be {sn}"
                        )
            m["elim_suspect_id"] = suspect.id

            # Responder #1: Crewmate bot confirms the EXACT logic out loud!
            cbot = next((b for b in confirming_bots if b.id in group_ids), confirming_bots[0])
            if zh:
                if ss_framed_p and len(unaccounted) <= living_imps:
                    rep1 = f"对！！我刚确实跟大家在一起，既然有人变形成{framed_nm}，排除法就只能是{sn}了！别跳过直接投{sn}"
                elif len(unaccounted) <= living_imps:
                    rep1 = f"算得太准了{sp_nm}，我们就剩{len(living_all)}个人，其他人都在一起的话排除法100%是{sn}！我锁票投{sn}"
                else:
                    un_str = "和".join(p.name for p in unaccounted[:2])
                    rep1 = f"有道理！既然那几位在一起，内鬼肯定在{un_str}里面，我先投{sn}"
            else:
                if ss_framed_p and len(unaccounted) <= living_imps:
                    rep1 = f"wait ur 100% right!! we were literally together and someone shifted into {framed_nm}, so by process of elimination it HAS to be {sn} — dont skip, voting {sn}"
                elif len(unaccounted) <= living_imps:
                    rep1 = f"oh facts {sp_nm}!! theres only {len(living_all)} of us left and if we were together then literally only {sn} is left — locking in {sn}"
                else:
                    un_str = " or ".join(p.name.lower() for p in unaccounted[:2])
                    rep1 = f"yeah that actually makes total sense {sp_nm}, that clears our group and narrows it down to {un_str} — voting {sn}"
            _queue_reply(cbot, now, rep1, 2.0, 3.6)

            # Responder #2: If the deduced suspect is a bot, let THEM panic / counter-argue realistically!
            if suspect.is_bot and suspect.alive and suspect.id != cbot.id:
                my_r = _zh_room(suspect.brain.fake_alibi_room if suspect.role == "impostor" else suspect.brain.claimed_alibi_room) if zh else _short_room(suspect.brain.fake_alibi_room if suspect.role == "impostor" else suspect.brain.claimed_alibi_room)
                if suspect.role == "impostor":
                    rep2 = (
                        f"等等别听{sp_nm}带节奏啊！我一直在{my_r}做任务，说不定是你们抱团里有人自导自演呢"
                        if zh else
                        f"wait hold on dont fall for {sp_nm}'s math im literally crew, i was doing tasks in {my_r} — one of u in that group is lying!"
                    )
                else:
                    rep2 = (
                        f"不是我啊！我真一直在{my_r}做任务，你们抱团里肯定混了内鬼！"
                        if zh else
                        f"bro im actually innocent i was solo in {my_r}, someone in ur group has to be lying!"
                    )
                _queue_reply(suspect, now, rep2, 3.4, 5.0)
            return

    # --- 1. HUMAN GAVE HARD EVIDENCE / ACCUSATION / DIRECT TRICK QUESTION AGAINST SPECIFIC TARGET(S)! ---
    if info["is_accuse"] and targets:
        target = targets[0]
        tn = target.name if zh else target.name.lower()

        # 1a. If the accused target is a BOT -> THEY respond directly to your specific evidence!
        if target.is_bot and target.alive:
            tb: BotBrain = target.brain
            tb.defended_this_meeting = True
            my_r = _zh_room(tb.fake_alibi_room if target.role == "impostor" else tb.claimed_alibi_room) if zh else _short_room(tb.fake_alibi_room if target.role == "impostor" else tb.claimed_alibi_room)
            my_t = _zh_task(tb.fake_alibi_room if target.role == "impostor" else tb.claimed_alibi_room) if zh else _short_task(tb.fake_alibi_room if target.role == "impostor" else tb.claimed_alibi_room)
            if target.role == "impostor":
                if speaker.id in tb.suspicion:
                    tb.suspicion[speaker.id] += 35.0
                if zh:
                    if ev_type == "shift":
                        rep = _pick_fresh(m, [f"笑死我哪会变形啊，我一直在{my_r}{my_t}，{sp_nm}别乱甩锅", f"不是我变的！我全程在{my_r}，{sp_nm}你是不是自己在嫁祸我"])
                    elif ev_type == "vent":
                        rep = _pick_fresh(m, [f"啥？？我根本没去过{rm_lbl}，一直在{my_r}{my_t}，{sp_nm}别乱污蔑人", f"怎么可能钻管道，我一直在{my_r}，要么变形者要么{sp_nm}在带节奏"])
                    elif ev_type == "kill":
                        rep = _pick_fresh(m, [f"别胡说{sp_nm}！我全程在{my_r}{my_t}，是不是有变形者变我了", f"纯属污蔑，我根本没去{rm_lbl}，反而感觉{sp_nm}在自导自演"])
                    else:
                        rep = _pick_fresh(m, [f"不是我啊，我刚一直在{my_r}{my_t}，{sp_nm}别瞎推", f"我真在{my_r}做任务，{sp_nm}你这么急着推我才可疑吧"])
                else:
                    if ev_type == "shift":
                        rep = _pick_fresh(m, [
                            f"lmao what no?? why would i ss to trick anyone i was literally in {my_r} doing {my_t}",
                            f"bro i didnt shapeshift at all, been in {my_r} the whole time — nice try pinning it on me {sp_nm}",
                            f"nah {sp_nm} thats cap i cant even ss, i was knocking out {my_t} in {my_r}",
                        ])
                    elif ev_type == "vent":
                        rep = _pick_fresh(m, [
                            f"yo what?? i wasnt even near {rm_lbl}, i was literally in {my_r} doing {my_t}",
                            f"bro i didnt vent in {rm_lbl} i was in {my_r} the whole time, {sp_nm} is making stuff up",
                        ])
                    elif ev_type == "kill":
                        rep = _pick_fresh(m, [
                            f"wait nah {sp_nm} thats cap i was literally in {my_r}, could be shapeshifter framing me",
                            f"bro how did i kill in {rm_lbl} when i was doing {my_t} in {my_r}?? {sp_nm} might be selfing",
                        ])
                    elif ev_type == "fake_task":
                        rep = _pick_fresh(m, [
                            f"it was a multi part task bro thats why the bar didnt move lol, i was in {my_r}",
                            f"nah i actually finished {my_t} in {my_r}, stop reaching {sp_nm}",
                        ])
                    elif info["ev_5050"]:
                        rep = _pick_fresh(m, [
                            f"aight bet vote me if u want but remember {sp_nm} pushed this hard when it says im not imp",
                            f"dont fall for {sp_nm}'s 50/50 im literally crew, been in {my_r}",
                        ])
                    else:
                        rep = _pick_fresh(m, [
                            f"huh why me {sp_nm}? i was literally doing {my_t} in {my_r}",
                            f"nah thats cap i wasnt even near {rm_lbl}, been in {my_r} the whole time",
                            f"bro stop throwing i was doing {my_t} in {my_r}, check if its ss",
                        ])
                _queue_reply(target, now, rep, 0.65, 1.35)
            else:
                # Innocent crewmate bot defends using REAL witness or exact alibi!
                wit = next((s for s in reversed(tb.sightings) if s.perceived_id != speaker.id and (now - s.ts) < 32.0), None)
                if zh:
                    if ev_type == "shift":
                        rep = _pick_fresh(m, [f"我是船员根本没变形技能啊{sp_nm}！我一直在{my_r}{my_t}", f"真不是我变形的，我全程在{my_r}，肯定是内鬼变我的样子骗人"])
                    elif wit:
                        rep = _pick_fresh(m, [f"真不是我！我一直在{my_r}{my_t}，{wit.perceived_name}可以作证", f"别投错好人啊，刚在{my_r}碰到{wit.perceived_name}了，小心是变形者"])
                    else:
                        rep = _pick_fresh(m, [f"我是真船员，刚一直在{my_r}{my_t}，别投错了", f"真不是我{sp_nm}，会不会是变形者变成我的样子？"])
                else:
                    if ev_type == "shift":
                        rep = _pick_fresh(m, [
                            f"bro i cant even shapeshift im literally crewmate lol, i was in {my_r} doing {my_t}",
                            f"nah {sp_nm} i didnt ss to trick anyone, been doing {my_t} in {my_r} — someone else is framing me",
                        ])
                    elif wit:
                        wn = wit.perceived_name.lower()
                        rep = _pick_fresh(m, [
                            f"yo im literally crewmate i was in {my_r} doing {my_t}, ask {wn} they saw me",
                            f"wait {sp_nm} if u saw me in {rm_lbl} that HAD to be shapeshifter, i was in {my_r} with {wn}",
                        ])
                    else:
                        rep = _pick_fresh(m, [
                            f"bro im actually crewmate i was stuck doing {my_t} in {my_r}, has to be ss if u saw me",
                            f"nah dont throw the round im innocent, been in {my_r} doing {my_t}",
                        ])
                _queue_reply(target, now, rep, 0.65, 1.35)
            replies_sent += 1

        # 1b. EVERY OTHER BOT ACTUALLY LISTENS TO YOUR EVIDENCE & UPDATES SUSPICION / VOTES!
        strong_ev = ev_type in ("kill", "vent", "shift", "5050") or info["ev_5050"]
        med_ev = ev_type in ("fake_task", "fled_body", "lying", "cams", "chasing")
        corroborator = None
        contradictor = None
        believer = None

        for bot in living_bots:
            if bot.id == target.id:
                continue
            b: BotBrain = bot.brain
            if target.id not in b.suspicion:
                continue

            # Check if bot HARD-CLEARED target or was literally WITH target elsewhere!
            bt = b.buddy_time.get(target.id)
            if target.id in b.hard_cleared:
                if bot.role == "crewmate" and not contradictor:
                    contradictor = (bot, "visual", None)
                continue
            if bt and bt[0] >= 3.2 and (now - bt[2]) < 24.0:
                check_r = room_m or body_room
                if check_r and bt[1] != check_r and bt[1] not in ROOM_NEIGHBORS.get(check_r, set()):
                    b.ss_suspected = True
                    if bot.role == "crewmate" and not contradictor:
                        contradictor = (bot, "buddy", bt[1])
                    # Don't blindly vote someone we literally had an alibi for!
                    b.suspicion[target.id] += 10.0
                    continue

            # Check if bot's memory CORROBORATES your claim (saw target near that room/body)!
            check_r = room_m or body_room
            corr_s = next(
                (s for s in reversed(b.sightings) if s.perceived_id == target.id and (now - s.ts) < 35.0
                 and (not check_r or s.room == check_r or s.room in ROOM_NEIGHBORS.get(check_r, set()))),
                None,
            )

            # Weight YOUR evidence heavily — AND if this bot trusts YOU (from marinating or defending them!),
            # they are MUCH easier to sway / manipulate into voting whoever you push!!
            if bot.role == "crewmate":
                trust_bonus = 1.0 + max(-0.2, min(0.55, b.trust.get(speaker.id, 0.0) / 85.0))
                if speaker.id in b.vouched_for:
                    trust_bonus += 0.15
                if b.defended_by.get(speaker.id, 0) > 0:
                    trust_bonus += 0.15
                cred = (1.18 if speaker.id in b.hard_cleared else 0.95) * trust_bonus
                # If this bot strongly trusts/marinated the TARGET instead, they resist voting the target!
                if b.trust.get(target.id, 0.0) >= 32.0 or target.id in b.vouched_for:
                    cred *= 0.55
                if strong_ev:
                    delta = 64.0 * cred
                elif med_ev:
                    delta = 46.0 * cred
                else:
                    delta = 26.0 * cred
                if corr_s:
                    delta += 24.0
                    if not corroborator:
                        corroborator = (bot, corr_s.room)
                elif not believer:
                    believer = bot
                b.suspicion[target.id] += delta
                # Remember WHY we suspect target now (so "why?" gets a correlated answer!)
                if zh:
                    ev_zh = {"kill": "刀人", "vent": "钻管道", "shift": "变形", "fake_task": "做假任务", "fled_body": "从尸体旁跑开", "chasing": "追人", "lying": "说谎", "cams": "被监控拍到", "5050": "立下赌约"}.get(ev_type or "", "嫌疑很大")
                    b.sus_reasons[target.id] = f"{sp_nm}说看到{tn}{ev_zh}"
                else:
                    ev_en = {"kill": f"u saw {tn} kill", "vent": f"u saw {tn} vent", "shift": f"u saw {tn} shift", "fake_task": f"{tn} faked a task", "fled_body": f"{tn} ran from the body", "chasing": f"{tn} was chasing u", "lying": f"{tn} got caught lying", "cams": f"u caught {tn} on cams", "5050": f"u called a 50/50 on {tn}"}.get(ev_type or "", f"u called {tn} out")
                    b.sus_reasons[target.id] = ev_en
            elif bot.role == "impostor" and target.role == "impostor" and not believer and random.random() < 0.55:
                # Impostor partner subtly casts doubt without blowing cover!
                believer = bot

        # Pick ONE highly correlated reaction from a third-party bot (contradict > corroborate > believe)!
        if contradictor:
            cbot, ckind, croom = contradictor
            cbot.brain.meeting_vouched_pids.add(target.id)
            if cbot.brain.meeting_vote_pledge == target.id:
                cbot.brain.meeting_vote_pledge = None
            if zh:
                cmsg = f"等等，{tn}刚做过可视化任务是铁好人啊" if ckind == "visual" else f"等等{sp_nm}，{tn}一直和我待在{_zh_room(croom)}，根本没去{rm_lbl}，肯定是变形者！"
            else:
                cmsg = (
                    f"hold up {sp_nm} {tn} did a visual task earlier theyre 100% clear, must be ss"
                    if ckind == "visual" else
                    f"wait stop {sp_nm}, {tn} was literally next to me in {_short_room(croom)} — has to be shapeshifter"
                )
            _queue_reply(cbot, now, cmsg, 2.0, 3.4)
            replies_sent += 1
        elif corroborator:
            cbot, croom = corroborator
            cbot.brain.meeting_vote_pledge = target.id
            cbot.brain.meeting_vouched_pids.discard(target.id)
            cr_lbl = _zh_room(croom) if zh else _short_room(croom)
            if zh:
                cmsg = _pick_fresh(m, [f"对！我刚也在{cr_lbl}看到{tn}了，信{sp_nm}这轮投{tn}", f"时间线对得上，刚看到{tn}往{cr_lbl}走，我跟投{tn}"])
            else:
                cmsg = _pick_fresh(m, [
                    f"wait that actually lines up, i saw {tn} over by {cr_lbl} right before — voting {tn}",
                    f"oh yeah i literally passed {tn} near {cr_lbl} too, im backing {sp_nm} up voting {tn}",
                ])
            _queue_reply(cbot, now, cmsg, 2.1, 3.5)
            replies_sent += 1
        elif believer:
            if believer.role == "impostor" and target.role == "impostor":
                bmsg = (
                    f"确定是{tn}吗？这局有变形者别投错了"
                    if zh else
                    f"u sure it was actually {tn} and not a shapeshifter?"
                )
            elif info["ev_5050"]:
                believer.brain.meeting_vote_pledge = target.id
                believer.brain.meeting_vouched_pids.discard(target.id)
                bmsg = (
                    f"行，既然{sp_nm}拿命保这票我就投{tn}，投错下轮出你"
                    if zh else
                    f"alright bet {sp_nm} im voting {tn} with u, if hes crew ur getting voted next"
                )
            elif strong_ev:
                believer.brain.meeting_vote_pledge = target.id
                believer.brain.meeting_vouched_pids.discard(target.id)
                if zh:
                    act = {"kill": "刀人", "vent": "钻管道", "shift": "变形"}.get(ev_type or "", "动手")
                    bmsg = _pick_fresh(m, [f"亲眼看到{tn}{act}？行我信你，这轮投{tn}", f"有这实锤直接投{tn}吧，我跟你投"])
                else:
                    act = {"kill": "kill", "vent": "vent", "shift": "shapeshift"}.get(ev_type or "", "do it")
                    bmsg = _pick_fresh(m, [
                        f"wait u literally saw {tn} {act} in {rm_lbl}? ok im trusting u voting {tn}",
                        f"solid enough for me, if {tn} really did that in {rm_lbl} im voting {tn}",
                    ])
            elif med_ev:
                believer.brain.meeting_vote_pledge = target.id
                believer.brain.meeting_vouched_pids.discard(target.id)
                if zh:
                    bmsg = _pick_fresh(m, [f"听起来挺实锤的，我也倾向投{tn}", f"{tn}确实解释不清楚，我跟投{tn}"])
                else:
                    bmsg = _pick_fresh(m, [
                        f"yeah that sounds pretty damning for {tn}, im leaning {tn} too",
                        f"good catch {sp_nm}, {tn} has no vouch either so im voting {tn}",
                    ])
            else:
                bmsg = (
                    f"行我先记着{tn}，还有别人看到他吗？"
                    if zh else
                    f"alright keeping an eye on {tn}, anyone else see where {tn} went?"
                )
            _queue_reply(believer, now, bmsg, 2.2, 3.6)
            replies_sent += 1
        return

    # --- 2. HUMAN VOUCHED / DEFENDED / CLEARED SOMEONE ("dont vote luna", "luna is safe", "i was with orbit") ---
    if info["is_vouch"] and targets and not info["is_accuse"]:
        t = targets[0]
        tn = t.name if zh else t.name.lower()
        was_under_heat = t.id in m.get("accused_ids", set())
        for bot in living_bots:
            b: BotBrain = bot.brain
            if t.id in b.suspicion:
                trust_mult = 1.0 + max(0.0, min(0.45, b.trust.get(speaker.id, 0.0) / 90.0))
                b.suspicion[t.id] -= (80.0 if info["is_visual_clear"] else 36.0) * trust_mult
                if info["is_visual_clear"]:
                    b.hard_cleared.add(t.id)
        # RECIPROCAL HUMAN MANIPULATION: Defending a bot makes them LOYAL to you on this & future votes!
        if t.is_bot and t.alive:
            tb: BotBrain = t.brain
            tb.defended_by[speaker.id] = tb.defended_by.get(speaker.id, 0) + 1
            gain = 38.0 if was_under_heat else 26.0
            tb.trust[speaker.id] = min(90.0, tb.trust.get(speaker.id, 0.0) + gain)
            tb.vouched_for.add(speaker.id)
            if speaker.id in tb.suspicion:
                tb.suspicion[speaker.id] -= 34.0
        # If human claimed "i was with <bot>", THAT SPECIFIC BOT checks FULL ROUND following memory!
        if t.is_bot and any(w in info["low"] for w in ("with", "w ", "together", "follow", "和我", "一起", "跟着")):
            tb: BotBrain = t.brain
            bt = tb.buddy_time.get(speaker.id)
            rt = tb.round_together_sec.get(speaker.id)
            last_s = next((s for s in reversed(tb.sightings) if s.perceived_id == speaker.id and (now - s.ts) < 70.0), None)
            was_together = (
                (bt and bt[0] >= 1.5 and (now - bt[2]) < 45.0)
                or (rt and rt[0] >= 2.2)
                or (last_s is not None)
            )
            if was_together:
                if speaker.id in tb.suspicion:
                    tb.suspicion[speaker.id] -= 46.0
                tb.trust[speaker.id] = min(90.0, tb.trust.get(speaker.id, 0.0) + 24.0)
                tb.vouched_for.add(speaker.id)
                tb.meeting_vouched_pids.add(speaker.id)
                if tb.meeting_vote_pledge == speaker.id:
                    tb.meeting_vote_pledge = None
                rm_pick = (rt[1] if rt else (bt[1] if bt else last_s.room))
                br_t = _zh_room(rm_pick) if zh else _short_room(rm_pick)
                rep = f"对，我和{sp_nm}刚才一直在{br_t}一起，他也安全" if zh else f"yeah facts me and {sp_nm} were together around {br_t}, {sp_nm} is safe too"
            else:
                if t.role == "crewmate" and speaker.id in tb.suspicion:
                    tb.suspicion[speaker.id] += 45.0
                    tb.trust[speaker.id] = max(-50.0, tb.trust.get(speaker.id, 0.0) - 35.0)
                    tb.vouched_for.discard(speaker.id)
                    tb.sus_reasons[speaker.id] = "撒谎说和我在一起" if zh else "lied about being with me"
                my_r = _zh_room(tb.claimed_alibi_room) if zh else _short_room(tb.claimed_alibi_room)
                rep = f"啊？{sp_nm}你刚才没跟我一起啊，我一个人在{my_r}" if zh else f"wait huh?? {sp_nm} u were NOT with me i was over in {my_r}..."
            _queue_reply(t, now, rep, 1.8, 3.2)
            return
        # If you defended a bot (especially under accusation), THAT BOT thanks you & pledges loyalty!
        if t.is_bot and t.alive:
            rep = (
                _pick_fresh(m, [f"谢了{sp_nm}帮我说话！这轮和下轮我都站你这边", f"还是{sp_nm}明事理，我也保你"])
                if zh else
                _pick_fresh(m, [
                    f"appreciate u having my back {sp_nm}, ill remember that — im on ur side",
                    f"thx for vouching {sp_nm}, i got ur back next votes too",
                    f"respect {sp_nm} for defending me, definitely trusting u more now",
                ])
            )
            _queue_reply(t, now, rep, 0.75, 1.45)
            return
        # Otherwise a Crewmate bot acknowledges the clear!
        ack_bot = next((b for b in living_bots if b.id != t.id), None)
        if ack_bot:
            if info["is_visual_clear"]:
                rep = f"好的，既然{tn}做了可视化任务那他铁好人，不投{tn}" if zh else f"oh word if {tn} did a visual task then {tn} is 100% cleared, taking them off my list"
            else:
                rep = f"行，既然你保{tn}那我先不投他" if zh else f"aight good to know, if ur vouching for {tn} ill hold off on them"
            _queue_reply(ack_bot, now, rep, 0.9, 1.7)
        return

    # --- 3. HUMAN ASKED "WHY?" / "PROOF?" -> THE REPLIED BOT OR ACCUSER ANSWERS! ---
    if info["is_why"]:
        accuser_bot = replied_bot
        accuser_reason = ""
        lookup_id = targets[0].id if targets else speaker.id
        if accuser_bot:
            tid = lookup_id if accuser_bot.brain.suspicion.get(lookup_id, 0) > 15 else (_top_suspect(accuser_bot.brain)[0] or lookup_id)
            accuser_reason = accuser_bot.brain.sus_reasons.get(tid, "")
        if not accuser_bot:
            pair = m.get("last_accuser_by_target", {}).get(lookup_id)
            if pair:
                cand = room_obj.get_player(pair[0])
                if cand and cand.is_bot and cand.alive:
                    accuser_bot = cand
                    accuser_reason = cand.brain.sus_reasons.get(lookup_id, pair[1])
        if not accuser_bot:
            scored_bots = sorted(
                living_bots,
                key=lambda bt: bt.brain.suspicion.get(lookup_id, _top_suspect(bt.brain)[1]),
                reverse=True,
            )
            if scored_bots:
                accuser_bot = scored_bots[0]
                tid = lookup_id if accuser_bot.brain.suspicion.get(lookup_id, 0) > 15 else (_top_suspect(accuser_bot.brain)[0] or lookup_id)
                accuser_reason = accuser_bot.brain.sus_reasons.get(tid, "")
        if accuser_bot:
            if accuser_reason:
                rep = f"因为我{accuser_reason}" if zh else f"cuz {accuser_reason}"
            else:
                my_r = _zh_room(accuser_bot.brain.fake_alibi_room if accuser_bot.role == "impostor" else accuser_bot.brain.claimed_alibi_room) if zh else _short_room(accuser_bot.brain.fake_alibi_room if accuser_bot.role == "impostor" else accuser_bot.brain.claimed_alibi_room)
                rep = f"目前其实还没实锤，我刚一直在{my_r}，只是觉得有点怪" if zh else f"honestly no hard proof yet, i was just in {my_r} and it felt sketchy"
            _queue_reply(accuser_bot, now, rep, 0.7, 1.35, priority=3 if replied_bot else 2)
        return

    # --- 4. HUMAN ASKED "WHO WAS IN <ROOM>?" -> ONLY BOTS WITH REAL INFO ABOUT <ROOM> ANSWER! ---
    if info["is_ask_room"] and room_m:
        rm_s = _zh_room(room_m) if zh else _short_room(room_m)
        answered = 0
        for bot in living_bots:
            b: BotBrain = bot.brain
            was_there = any(r == room_m for r, _, ts in b.own_history if (now - ts) < 42.0) or (b.claimed_alibi_room == room_m and bot.role == "crewmate")
            saw_there = next((s for s in reversed(b.sightings) if s.room == room_m and (now - s.ts) < 40.0), None)
            if was_there and answered < 2:
                tsk = _zh_task(room_m) if zh else _short_task(room_m)
                cur_alibi = b.fake_alibi_room if bot.role == "impostor" else b.claimed_alibi_room
                cur_lbl = _zh_room(cur_alibi) if zh else _short_room(cur_alibi)
                if cur_alibi != room_m:
                    if saw_there:
                        sn = saw_there.perceived_name if zh else saw_there.perceived_name.lower()
                        rep = f"我早点路过{rm_s}去{cur_lbl}的时候看到{sn}了" if zh else f"i swung through {rm_s} earlier on my way to {cur_lbl}, saw {sn} there"
                    else:
                        rep = f"我早点顺路去过{rm_s}，后来去了{cur_lbl}，当时没看到别人" if zh else f"i passed through {rm_s} earlier before heading to {cur_lbl}, didnt see anyone there"
                elif saw_there:
                    sn = saw_there.perceived_name if zh else saw_there.perceived_name.lower()
                    rep = f"我刚才在{rm_s}{tsk}，里面还看到{sn}了" if zh else f"i was in {rm_s} doing {tsk}, saw {sn} in there too"
                else:
                    rep = f"我刚去过{rm_s}{tsk}，当时里面没别人" if zh else f"i was in {rm_s} doing {tsk}, didnt see anyone else there"
                _queue_reply(bot, now, rep, 2.0, 3.3)
                answered += 1
            elif saw_there and answered < 2:
                sn = saw_there.perceived_name if zh else saw_there.perceived_name.lower()
                rep = f"我路过的时候看到{sn}在{rm_s}" if zh else f"i saw {sn} over in {rm_s} a bit ago"
                _queue_reply(bot, now, rep, 0.9, 1.7)
                answered += 1
        if answered == 0 and living_bots:
            bot = living_bots[0]
            my_r = _zh_room(bot.brain.fake_alibi_room if bot.role == "impostor" else bot.brain.claimed_alibi_room) if zh else _short_room(bot.brain.fake_alibi_room if bot.role == "impostor" else bot.brain.claimed_alibi_room)
            rep = f"我没去过{rm_s}，一直在{my_r}" if zh else f"wasnt near {rm_s}, i was over in {my_r} the whole time"
            _queue_reply(bot, now, rep, 0.8, 1.5)
        return

    # --- 5. HUMAN QUESTIONED A SPECIFIC BOT ("red where were u?", "anyone see blue?", OR clicked Reply + "where were u?") ---
    if (targets or replied_bot) and info["is_ask_where"]:
        t = targets[0] if targets else replied_bot
        tn = t.name if zh else t.name.lower()
        asking_others = bool(targets) and any(w in info["low"] for w in ("anyone see", "anybody see", "did anyone", "who saw", "谁看到", "有人看到"))
        if t.is_bot and not asking_others:
            tb: BotBrain = t.brain
            rr = _zh_room(tb.fake_alibi_room if t.role == "impostor" else tb.claimed_alibi_room) if zh else _short_room(tb.fake_alibi_room if t.role == "impostor" else tb.claimed_alibi_room)
            rt = _zh_task(tb.fake_alibi_room if t.role == "impostor" else tb.claimed_alibi_room) if zh else _short_task(tb.fake_alibi_room if t.role == "impostor" else tb.claimed_alibi_room)
            buddy = next((s for s in reversed(tb.sightings) if s.perceived_id != speaker.id and (now - s.ts) < 30.0), None)
            if t.role == "crewmate" and buddy:
                bn, br2 = (buddy.perceived_name, _zh_room(buddy.room)) if zh else (buddy.perceived_name.lower(), _short_room(buddy.room))
                rep = gen_where_answer(m, zh, rr, rt, bn, br2)
            else:
                rep = gen_where_answer(m, zh, rr, rt)
            _queue_reply(t, now, rep, 1.0, 2.0, priority=3 if replied_bot else 2)
            return
        # Asking others if anyone saw target!
        for bot in living_bots:
            if bot.id == t.id:
                continue
            last_t = next((s for s in reversed(bot.brain.sightings) if s.perceived_id == t.id and (now - s.ts) < 42.0), None)
            if last_t and bot.role == "crewmate":
                lr = _zh_room(last_t.room) if zh else _short_room(last_t.room)
                rep = f"我刚在{lr}看到{tn}了" if zh else f"yeah i saw {tn} over in {lr} not long ago"
                _queue_reply(bot, now, rep, 0.8, 1.5)
                return
        if living_bots:
            rep = f"没看到{tn}，不知道他去哪了" if zh else f"didnt see {tn} at all this round tbh"
            _queue_reply(living_bots[0], now, rep, 0.9, 1.6)
        return

    # --- 6. HUMAN GAVE THEIR OWN ALIBI ("i was in medbay doing scan") -> CROSS-CHECK MEMORY! ---
    if info["is_self_alibi"] and room_m:
        mr = _zh_room(room_m) if zh else _short_room(room_m)
        for bot in living_bots:
            b: BotBrain = bot.brain
            last_s = next((s for s in reversed(b.sightings) if s.perceived_id == speaker.id and (now - s.ts) < 32.0), None)
            if not last_s:
                continue
            lr = _zh_room(last_s.room) if zh else _short_room(last_s.room)
            if last_s.room == room_m or last_s.room in ROOM_NEIGHBORS.get(room_m, set()):
                if speaker.id in b.suspicion:
                    b.suspicion[speaker.id] -= 32.0
                if bot.role == "crewmate" and replies_sent < 1:
                    rep = f"确实，我刚也在{lr}看到{sp_nm}了" if zh else f"yeah true i can vouch for {sp_nm}, passed them in {lr}"
                    _queue_reply(bot, now, rep, 0.85, 1.6)
                    replies_sent += 1
            else:
                if speaker.id in b.suspicion:
                    b.suspicion[speaker.id] += 58.0 if (body_room and last_s.room == body_room) else 38.0
                    b.sus_reasons[speaker.id] = f"明明在{lr}看到你，你却说在{mr}" if zh else f"u said {mr} when i literally saw u in {lr}"
                if bot.role == "crewmate" and replies_sent < 1:
                    rep = f"不对啊{sp_nm}，我明明刚在{lr}看到你，怎么变成{mr}了？" if zh else f"wait nah {sp_nm} ur lying, i literally saw u in {lr} not {mr}"
                    _queue_reply(bot, now, rep, 0.85, 1.6)
                    replies_sent += 1
        if replies_sent == 0 and living_bots:
            bot = living_bots[0]
            rep = f"好吧，没人在{mr}看到你，先听听别人怎么说" if zh else f"alright didnt see u over in {mr} myself, anyone else pass {sp_nm}?"
            _queue_reply(bot, now, rep, 1.0, 1.8)
        return

    # --- 7. HUMAN PUSHED SKIP OR MENTIONED SHAPESHIFTER ---
    if info["ev_shift"]:
        for bot in living_bots:
            bot.brain.ss_suspected = True
        if living_bots:
            rep = "对，这局有变形者，没交叉验证别乱投" if zh else "true shapeshifter is on so we shouldnt auto vote without checking alibis"
            _queue_reply(living_bots[0], now, rep, 0.85, 1.6)
        return

    if info["is_skip"]:
        m["skip_consensus"] = True
        for bot in living_bots:
            for pid in list(bot.brain.suspicion.keys()):
                if bot.brain.suspicion[pid] < 76.0:
                    bot.brain.suspicion[pid] -= 15.0
        if living_bots:
            top_id, top_sc = _top_suspect(living_bots[0].brain)
            if top_id and top_sc >= 78.0:
                t_obj = room_obj.get_player(top_id)
                tn = t_obj.name if zh else t_obj.name.lower()
                m["skip_consensus"] = False
                rep = f"不行啊，我亲眼看到{tn}了，别跳过直接投{tn}" if zh else f"nah dont skip i literally caught {tn}, vote {tn}"
            else:
                rep = _pick_fresh(m, ["同意，信息不够先过吧", "行，我也跳过，下轮大家一起走"]) if zh else _pick_fresh(m, ["yeah im down to skip", "aight skipping, lets stay grouped next round", "bet skip"])
            _queue_reply(living_bots[0], now, rep, 0.75, 1.5, priority=2)
        return

    # --- 7b. HUMAN ASKED BOTS TO WAIT / HOLD VOTES / LISTEN / FOLLOW / GREET / CONVERSE! ---
    low_c = info["low"]
    if any(w in low_c for w in ("wait", "hold on", "hold up", "dont vote yet", "don't vote yet", "listen", "let me explain", "one sec", "等等", "别急", "听我说")):
        m["last_human_chat_at"] = now + 6.0  # Give extra time before bots vote!
        b1 = living_bots[0]
        rep = (
            _pick_fresh(m, ["行我不急着投，你说吧", "好，我在听，发生啥了？"])
            if zh else
            _pick_fresh(m, ["aight im holding my vote, go ahead", "ok chill im listening, what happened?", "gotchu waiting, explain what u saw"])
        )
        _queue_reply(b1, now, rep, 0.65, 1.25, priority=2)
        return

    if any(w in low_c for w in ("follow me", "come with me", "walk with me", "stick together", "group up", "跟我走", "一起走", "抱团")):
        crew_b = [bt for bt in living_bots if bt.role == "crewmate"] or living_bots
        b1 = crew_b[0]
        b1.brain.watch_visual_job = {"target_id": speaker.id, "room": "Cafeteria", "task_kind": "buddy", "expires_at": 0.0}
        rep = (
            _pick_fresh(m, ["行，下轮我跟着你走", "好啊一起走安全点"])
            if zh else
            _pick_fresh(m, ["bet ill stick with u next round", "aight im following u after this, dont kill me lol", "down, safer to stick together"])
        )
        _queue_reply(b1, now, rep, 0.7, 1.35, priority=2)
        return

    if any(w in low_c for w in ("trust me", "im innocent", "i'm innocent", "im crew", "i'm crew", "not me", "didnt do it", "didn't do it", "信我", "我是好人", "不是我")) and not room_m:
        b1 = living_bots[0]
        rep = (
            _pick_fresh(m, ["那你刚才在哪个房间啊？有人看到你吗", "行，那你觉得谁最可疑？"])
            if zh else
            _pick_fresh(m, ["ok sell me on it, where were u?", "i wanna believe u ngl, who do u think it is then?", "alright where were u at and did anyone pass u?"])
        )
        _queue_reply(b1, now, rep, 0.7, 1.35, priority=2)
        return

    if re.fullmatch(r"(hi|hey|yo|hello|sup|hola|what'?s up|whats up|你好|嗨|在吗)[!?. ]*", low_c):
        b1 = living_bots[0]
        is_human_rep = speaker.id == m.get("reporter_id")
        if is_human_rep and not body_room:
            rep = "嗨，你按按钮是看到啥了吗？" if zh else _pick_fresh(m, ["yo whats up, why'd u call button?", "hey, u got info or just checking in?"])
        else:
            rep = "嗨，你刚才在哪看到谁没？" if zh else _pick_fresh(m, ["yo whats up, u see anything?", "hey, got any leads?"])
        _queue_reply(b1, now, rep, 0.65, 1.25, priority=2)
        return

    # --- 8. GENERAL "WHERE?" / "WHO SUS?" / DIRECT MENTION / CASUAL BANTER (NEVER SILENT!) ---
    if info["is_ask_where"] and living_bots:
        bot = living_bots[0]
        my_loc = _zh_room(bot.brain.fake_alibi_room if bot.role == "impostor" else bot.brain.claimed_alibi_room) if zh else _short_room(bot.brain.fake_alibi_room if bot.role == "impostor" else bot.brain.claimed_alibi_room)
        if body_room:
            rep = f"尸体在{br}，我刚才在{my_loc}" if zh else f"body was in {br}, i was over in {my_loc}"
        elif speaker.id == m.get("reporter_id"):
            rep = f"没尸体呀，是你按的紧急按钮哈哈，我刚在{my_loc}" if zh else f"no body lol u hit the button, i was over in {my_loc}"
        else:
            rep = f"没尸体，是紧急会议，我刚才在{my_loc}" if zh else f"no body just an emergency meeting, i was in {my_loc}"
        _queue_reply(bot, now, rep, 0.65, 1.25, priority=2)
        return

    # Direct mention of a living bot in casual chat ("yo luna", "nice try orbit", "luna what do u think?")
    if targets and targets[0].is_bot:
        tbot = targets[0]
        tb: BotBrain = tbot.brain
        if info["is_sarcastic"]:
            rep = (
                _pick_fresh(m, [f"哈哈别阴阳我啊{sp_nm}，我真是清白的", f"笑死{sp_nm}你这语气，我真没干啥啊"])
                if zh else
                _pick_fresh(m, [f"lmao chill {sp_nm} why u coming at me like that", f"haha alright {sp_nm} very funny, im literally innocent tho"])
            )
        else:
            top_id, top_sc = _top_suspect(tb)
            if top_id and top_sc >= 24.0:
                tobj = room_obj.get_player(top_id)
                tn2 = tobj.name if zh else tobj.name.lower()
                rep = f"嗯我在听，目前觉得{tn2}最可疑，{sp_nm}你怎么看？" if zh else f"yeah whats up {sp_nm}? rn im kinda eyeing {tn2} tbh, what do u think?"
            else:
                my_r = _zh_room(tb.fake_alibi_room if tbot.role == "impostor" else tb.claimed_alibi_room) if zh else _short_room(tb.fake_alibi_room if tbot.role == "impostor" else tb.claimed_alibi_room)
                rep = f"咋了{sp_nm}？我刚一直在{my_r}，你有什么线索吗？" if zh else f"yo whats up {sp_nm}? i was over in {my_r}, u got anything on someone?"
        _queue_reply(tbot, now, rep, 0.65, 1.35)
        return

    if ("who" in info["low"] or "谁" in info["low"] or "?" in info["low"] or "？" in info["low"]) and living_bots:
        best_bot = max(living_bots, key=lambda bt: _top_suspect(bt.brain)[1])
        tid, tsc = _top_suspect(best_bot.brain)
        if tid and tsc >= 26.0:
            t_obj = room_obj.get_player(tid)
            tn = t_obj.name if zh else t_obj.name.lower()
            rsn = best_bot.brain.sus_reasons.get(tid, "")
            if zh:
                rep = f"感觉{tn}最可疑，{rsn}" if rsn else f"目前觉得{tn}有点可疑"
            else:
                rep = f"eyeing {tn} rn — {rsn}" if rsn else f"kinda sus of {tn} rn tbh"
        else:
            rep = "暂时没啥铁证，大家再报下位置？" if zh else "nobody stands out yet tbh, everyone drop where u were"
        _queue_reply(best_bot, now, rep, 0.7, 1.4)
        return

    # --- 9. SMART CONTEXT-AWARE CONVERSATIONAL RESPONSE (ALWAYS USE REPLIED BOT IF SELECTED!) ---
    b1 = replied_bot if (replied_bot and replied_bot.alive) else max(living_bots, key=lambda bt: _top_suspect(bt.brain)[1])
    tid, tsc = _top_suspect(b1.brain)
    top_obj = room_obj.get_player(tid) if (tid and tsc >= 22.0) else None
    cleared_names = [
        room_obj.get_player(pid).name if zh else room_obj.get_player(pid).name.lower()
        for pid in (b1.brain.hard_cleared | b1.brain.meeting_vouched_pids)
        if room_obj.get_player(pid) and room_obj.get_player(pid).alive and pid != b1.id
    ]
    if info["is_sarcastic"]:
        rep = (
            _pick_fresh(m, [f"哈哈{sp_nm}别开玩笑了，快说你刚才在哪", f"笑死，不过认真点这轮到底投谁啊"])
            if zh else
            _pick_fresh(m, [
                f"lmao {sp_nm} quit playing around, who do u actually sus?",
                f"haha alright {sp_nm}, sarcasm aside where were u when the body dropped?",
                f"lol bro this lobby is cooked, seriously tho skip or vote?",
            ])
        )
    else:
        tn = (top_obj.name if zh else top_obj.name.lower()) if (top_obj and top_obj.alive) else None
        rsn = b1.brain.sus_reasons.get(top_obj.id, "") if (top_obj and top_obj.alive) else ""
        rep = gen_casual_context_reply(m, zh, sp_nm, tn, rsn, cleared_names, len(living_all), br if body_room else None)
    _queue_reply(b1, now, rep, 1.2, 2.2, priority=2)


def choose_bot_vote(room_obj: Any, bot: Any, now: float) -> str:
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
            if tally[best_t] >= 2 and random.random() < 0.82:
                return best_t
        top_id, top_sc = _top_suspect(b)
        if top_id and top_sc >= 34.0:
            t_obj = room_obj.get_player(top_id)
            if t_obj and t_obj.role == "crewmate":
                return top_id
        return "skip"

    # 1. Honor public vote pledge (anti-contradiction consistency!) if target is still suspected!
    if b.meeting_vote_pledge:
        p_obj = room_obj.get_player(b.meeting_vote_pledge)
        if p_obj and p_obj.alive and b.suspicion.get(p_obj.id, 0.0) >= 28.0:
            return p_obj.id

    scored = sorted(
        [(p.id, b.suspicion.get(p.id, 0.0) + random.uniform(-2.5, 2.5)) for p in living],
        key=lambda kv: -kv[1],
    )
    top_id, top_sc = scored[0]
    second_sc = scored[1][1] if len(scored) > 1 else -50.0

    # NEVER vote someone we publicly vouched for this meeting unless overwhelming fresh evidence (>95)!
    if top_id in b.meeting_vouched_pids and top_sc < 95.0:
        return "skip"

    living_imps = sum(1 for p in room_obj.players if p.alive and p.role == "impostor")
    living_crew = sum(1 for p in room_obj.players if p.alive and p.role == "crewmate")
    elim_id = room_obj.meeting.get("elim_suspect_id")
    if elim_id and elim_id != bot.id and b.suspicion.get(elim_id, 0.0) >= 60.0:
        return elim_id

    # Critical end-game (3 or 4 players left -> DO NOT foolishly skip when there's a clear suspect!)
    # Also tuned ~20% more decisive across normal rounds so bots don't over-skip!
    critical_vote = (living_crew <= living_imps + 1) or (len(living) + 1 <= 4 and top_sc >= 24.0)
    if critical_vote:
        threshold = 16.0
    else:
        threshold = 43.0 if b.ss_suspected else 33.0
        if top_id in b.vouched_for or b.trust.get(top_id, 0.0) >= 24.0:
            threshold += 11.0
    if top_sc >= threshold and (top_sc - second_sc >= 6.5 or top_sc >= 68.0 or critical_vote):
        return top_id

    # Slight decisive bandwagon on an active push with real suspicion (~20% fewer skips!)
    push = room_obj.meeting.get("active_push")
    if push and push["target_id"] != bot.id and push["target_id"] not in b.meeting_vouched_pids and push["target_id"] not in b.hard_cleared:
        pt = room_obj.get_player(push["target_id"])
        if pt and pt.alive and b.suspicion.get(pt.id, 0.0) >= 25.0 and random.random() < 0.36:
            return pt.id
    return "skip"
