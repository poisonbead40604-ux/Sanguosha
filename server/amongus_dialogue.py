"""Natural Human-Like Among Us Conversational Dialogue Generator (EN & 中文).

No stiff templates, no em-dashes, no robotic name-echoing, no "before hall" bugs.
Writes short, relaxed, lowercase gamer chat that feels like real friends talking
in an Among Us lobby, deduplicated per meeting.
"""
from __future__ import annotations

import random
from typing import Any


def _fresh_compose(meeting: dict[str, Any], builder, attempts: int = 18) -> str:
    used: set[str] = meeting.setdefault("used_lines", set())
    used_stems: set[str] = meeting.setdefault("used_stems", set())
    fallback = ""
    for _ in range(attempts):
        line, stem = builder()
        fallback = line
        if line not in used and stem not in used_stems:
            used.add(line)
            used_stems.add(stem)
            return line
    used.add(fallback)
    return fallback


# =========================================================================
# 1. REACTIVE AGREE / DISAGREE ON AN ACTIVE PUSH
# =========================================================================

def gen_agree_push(meeting: dict[str, Any], zh: bool, target: str, prev: str, reason: str = "") -> str:
    if zh:
        lines = [
            f"确实，{target}刚才一直没说清楚，我跟投{target}",
            f"有道理，按{prev}这么说确实是{target}",
            f"我也觉得{target}最怪，投{target}吧",
            f"嗯对，时间线对得上，我投{target}",
            f"行吧这波我信{prev}，直接出{target}",
            f"刚才就感觉{target}不对劲，我也投{target}",
        ]
        return _fresh_compose(meeting, lambda: (random.choice(lines), f"zh_ag_{random.randint(0,999)}"))

    lines = [
        f"yeah that actually makes sense, im voting {target}",
        f"true {target} never really explained where they were",
        f"ok yeah im convinced, going {target}",
        f"honestly i was thinking {target} too, lets vote them",
        f"fair enough, ill back {prev} up on {target}",
        f"yeah {target} sounds pretty sketchy here, voting {target}",
        f"makes sense to me, locking in {target}",
        f"alright yeah its gotta be {target}",
    ]
    if reason and random.random() < 0.4:
        lines.append(f"yeah plus {reason}, im voting {target}")
    return _fresh_compose(meeting, lambda: (random.choice(lines), f"en_ag_{random.randint(0,999)}"))


def gen_disagree_push(meeting: dict[str, Any], zh: bool, target: str, prev: str, why_not: str = "") -> str:
    if zh:
        lines = [
            f"等等先别急着投{target}，万一是变形者呢",
            f"我觉得不像{target}啊，再问问别人吧",
            f"慢着，这证据有点太少了吧，我先不投{target}",
            f"先别乱出人啊，{target}刚才看起来挺正常的",
        ]
        if why_not:
            lines.insert(0, f"等等，{why_not}，别投{target}")
        return _fresh_compose(meeting, lambda: (random.choice(lines), f"zh_dis_{random.randint(0,999)}"))

    lines = [
        f"wait hold on, dont rush voting {target} yet",
        f"nah idk if its {target}, could easily be a shapeshifter",
        f"wait thats kinda weak proof tho, let {target} talk first",
        f"idk man {target} seemed normal to me, im not voting them yet",
        f"chill lets not throw a crewmate out on a guess",
        f"hold up i dont buy it on {target} yet",
    ]
    if why_not:
        lines.insert(0, f"wait no {why_not}, dont vote {target}")
        lines.insert(1, f"hold on {why_not} so im definitely not voting {target}")
    return _fresh_compose(meeting, lambda: (random.choice(lines), f"en_dis_{random.randint(0,999)}"))


# =========================================================================
# 2. OPENING A NEW SUSPICION / PUSH
# =========================================================================

def gen_push_suspect(meeting: dict[str, Any], zh: bool, target: str, reason: str = "") -> str:
    if zh:
        lines = [
            f"说实话我觉得{target}最可疑，大家怎么看？",
            f"感觉{target}有点说不过去啊",
            f"{target}你刚才到底在哪？我有点怀疑你",
        ]
        if reason:
            lines = [
                f"我觉得是{target}，因为{reason}",
                f"等下{target}，{reason}，你怎么解释？",
            ]
        return _fresh_compose(meeting, lambda: (random.choice(lines), f"zh_push_{random.randint(0,999)}"))

    if reason:
        lines = [
            f"wait {target} is super sus cuz {reason}",
            f"pretty sure its {target}, {reason}",
            f"yo {target} explain? {reason}",
            f"honestly leaning {target} here, {reason}",
        ]
    else:
        lines = [
            f"idk {target} has been acting kinda weird",
            f"{target} what were u even doing this round?",
            f"lowkey thinking its {target}, anyone vouch for them?",
            f"my money is on {target} ngl, what do u guys think",
        ]
    return _fresh_compose(meeting, lambda: (random.choice(lines), f"en_push_{random.randint(0,999)}"))


# =========================================================================
# 3. ALIBIS (SOLO, SAW SOMEONE, SAW NEAR BODY)
# =========================================================================

def gen_alibi_solo(meeting: dict[str, Any], zh: bool, room: str, task: str, body_room: str | None) -> str:
    if zh:
        lines = [
            f"我刚才一直在{room}{task}，没看到别人",
            f"这轮我都在{room}做{task}，有人看到啥了吗",
            f"刚从{room}过来，一直在{task}",
        ]
        if body_room:
            lines.append(f"我在{room}{task}，离{body_room}很远")
        return _fresh_compose(meeting, lambda: (random.choice(lines), f"zh_solo_{random.randint(0,999)}"))

    lines = [
        f"i was just in {room} doing {task}, didnt see anyone",
        f"been over in {room} working on {task}",
        f"i was solo in {room}, anyone actually see something?",
        f"just finished {task} in {room}, totally blind here",
        f"was stuck in {room} doing {task} the whole time",
    ]
    if body_room:
        lines.append(f"i was all the way in {room} doing {task}, nowhere near {body_room}")
    return _fresh_compose(meeting, lambda: (random.choice(lines), f"en_solo_{random.randint(0,999)}"))


def gen_alibi_saw(meeting: dict[str, Any], zh: bool, room: str, task: str, seen_p: str, seen_room: str, near_body: bool) -> str:
    if zh:
        if near_body:
            lines = [
                f"我刚看到{seen_p}在{seen_room}附近转悠，离尸体挺近的",
                f"{seen_p}你刚才在{seen_room}干嘛呢？我路过刚好看到你",
                f"发现前我看到{seen_p}从{seen_room}那边过去",
            ]
        else:
            lines = [
                f"我在{room}{task}，刚才在{seen_room}碰到{seen_p}了",
                f"刚路过{seen_room}跟{seen_p}打了个照面，我自己在{room}",
                f"我一直在{room}，只看见{seen_p}在{seen_room}",
            ]
        return _fresh_compose(meeting, lambda: (random.choice(lines), f"zh_saw_{random.randint(0,999)}"))

    if near_body:
        lines = [
            f"wait {seen_p} what were u doing over by {seen_room}?",
            f"i passed {seen_p} right near {seen_room} before the body got found",
            f"saw {seen_p} hanging around {seen_room} while i was in {room}",
            f"yo {seen_p} i literally saw u near {seen_room}, u got an alibi?",
        ]
    else:
        lines = [
            f"i was in {room} doing {task}, saw {seen_p} over in {seen_room}",
            f"passed {seen_p} near {seen_room} while heading to {room}",
            f"been in {room} on {task}, only person i saw was {seen_p} in {seen_room}",
            f"me and {seen_p} crossed paths by {seen_room}, i was doing {task} in {room}",
        ]
    return _fresh_compose(meeting, lambda: (random.choice(lines), f"en_saw_{random.randint(0,999)}"))


# =========================================================================
# 4. VISUAL TASK FOLLOW ACCEPTANCE
# =========================================================================

def gen_visual_follow_accept(meeting: dict[str, Any], zh: bool, speaker: str, room: str, vis_label: str, is_second: bool = False) -> str:
    if zh:
        pats = (
            [f"行我也一起去{room}顺便看一眼", f"带我一个，我去{room}作证"]
            if is_second else
            [f"行，开完会我跟你去{room}看你{vis_label}", f"没问题，下轮我陪你去{room}验证一下"]
        )
        return _fresh_compose(meeting, lambda: (random.choice(pats), f"zh_vis_{random.randint(0,999)}"))

    pats = (
        [f"ill come to {room} too, safer with 3", f"aight ill tag along to {room} as well"]
        if is_second else
        [f"bet ill follow u to {room} right after meeting and watch u", f"say less, lead the way to {room} and ill clear u"]
    )
    return _fresh_compose(meeting, lambda: (random.choice(pats), f"en_vis_{random.randint(0,999)}"))


# =========================================================================
# 5. DIRECT ANSWERS TO "WHERE WERE YOU?" / "SKIP?" / NATURAL CASUAL CHAT
# =========================================================================

def gen_where_answer(meeting: dict[str, Any], zh: bool, room: str, task: str, buddy_name: str = "", buddy_room: str = "") -> str:
    if zh:
        if buddy_name:
            pats = [f"我刚在{room}{task}，路过{buddy_room}看到{buddy_name}了", f"一直在{room}做{task}，{buddy_name}在{buddy_room}见过我"]
        else:
            pats = [f"我一直在{room}{task}，没碰到人", f"就在{room}做{task}呢，怎么了？"]
        return _fresh_compose(meeting, lambda: (random.choice(pats), f"zh_wh_{random.randint(0,999)}"))

    if buddy_name:
        pats = [
            f"i was in {room} doing {task}, passed {buddy_name} in {buddy_room}",
            f"been in {room} on {task}, saw {buddy_name} over by {buddy_room}",
        ]
    else:
        pats = [
            f"i was in {room} doing {task}, didnt see anyone",
            f"just in {room} working on {task}, why?",
            f"been stuck in {room} on {task} the whole time",
        ]
    return _fresh_compose(meeting, lambda: (random.choice(pats), f"en_wh_{random.randint(0,999)}"))


def gen_skip_remark(meeting: dict[str, Any], zh: bool) -> str:
    if zh:
        pats = ["证据不够先跳过吧", "没实锤别瞎投，先过观察一轮", "先跳过吧，下轮一起走"]
        return _fresh_compose(meeting, lambda: (random.choice(pats), f"zh_sk_{random.randint(0,999)}"))

    pats = [
        "honestly we dont have enough proof yet, maybe skip?",
        "idk feels risky to vote blind, im fine skipping if nobody saw anything",
        "probably a skip unless someone has a real lead",
        "lets not guess, skip and group up next round?",
    ]
    return _fresh_compose(meeting, lambda: (random.choice(pats), f"en_sk_{random.randint(0,999)}"))


def gen_casual_context_reply(
    meeting: dict[str, Any], zh: bool, speaker: str,
    top_target: str | None, top_reason: str, cleared: list[str], n_alive: int, body_room: str | None
) -> str:
    if zh:
        if top_target:
            pats = [
                f"嗯我在听，目前觉得{top_target}有点怪，你怎么看？",
                f"那你觉得这轮出{top_target}还是再等等？",
                f"话说你刚才有没有碰到{top_target}？",
            ]
        elif body_room:
            pats = [
                f"话说你刚才离{body_room}远吗？看到谁没？",
                f"线索太少了，你觉得谁比较可疑？",
                f"行，那大家再聊聊，先别急着乱投",
            ]
        else:
            pats = [
                "行，那咱们先聊聊看谁不对劲",
                "你刚才有没有看到什么奇怪的事？",
                "感觉大家都在乱猜，你怀疑谁啊？",
            ]
        return _fresh_compose(meeting, lambda: (random.choice(pats), f"zh_cas_{random.randint(0,999)}"))

    if top_target:
        pats = [
            f"idk im still kinda eyeing {top_target}, what do u think?",
            f"did u see {top_target} at all this round?",
            f"wait should we actually go {top_target} or wait?",
            f"tbh {top_target} is the only one looking weird to me rn",
        ]
    elif body_room:
        pats = [
            f"were u anywhere near {body_room}?",
            "idk nobody has solid proof yet, who do u think it is?",
            "wait who hasnt said where they were yet?",
            "yeah let's talk it out before anyone votes",
        ]
    else:
        pats = [
            "so whats the plan, did u see someone acting weird?",
            "idk nobody really stands out yet, who u thinking?",
            "yeah lets talk first before voting anything",
            "wait did u catch someone faking tasks or venting?",
            "haha fair, anyway anyone actually sus to u?",
        ]
    return _fresh_compose(meeting, lambda: (random.choice(pats), f"en_cas_{random.randint(0,999)}"))
