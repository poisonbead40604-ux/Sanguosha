"""Combinatorial Human-Like Among Us Dialogue Generator (1,000+ Unique Variations, EN & 中文).

Instead of repeating the same 3 hardcoded lines, this module composes casual,
lowercase, human-like Among Us lobby messages from orthogonal parts
(openers x core stances x reasons/hedges x closers) and deduplicates against
`meeting["used_lines"]` and `meeting["used_stems"]` so bots NEVER echo each
other word-for-word!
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
# 1. REACTIVE AGREE / DISAGREE ON AN ACTIVE PUSH (ZERO ECHOING!)
# =========================================================================

def gen_agree_push(meeting: dict[str, Any], zh: bool, target: str, prev: str, reason: str = "") -> str:
    if zh:
        openers = ["确实", "同意", "有道理", "嗯对", "没毛病", "我也觉得", "听下来确实", "这波我信", "支持", "我也站你"]
        mids = [
            f"{prev}说得挺合理",
            f"时间线确实对得上",
            f"{target}刚才一直没解释清楚",
            f"证据链很完整了",
            f"我也一直怀疑{target}",
            f"{target}确实最可疑",
            f"刚才就觉得{target}怪怪的",
            f"按{prev}这么推确实只能是{target}",
        ]
        closers = [
            f"这轮我跟投{target}",
            f"我锁票{target}了",
            f"直接出{target}吧",
            f"行我也投{target}",
            f"不犹豫了投{target}",
            f"我站{prev}投{target}",
        ]
        def _b():
            o, m, c = random.choice(openers), random.choice(mids), random.choice(closers)
            rsn = f"（{reason}）" if reason and random.random() < 0.4 else ""
            return f"{o}，{m}{rsn}，{c}", f"zh_ag_{o}_{m[:4]}"
        return _fresh_compose(meeting, _b)

    openers = [
        "yeah", "true", "honestly", "facts", "fr", "wait yeah", "ngl", "lowkey",
        "ok yeah", "valid", "makes sense", "for real", "i mean yeah", "fair point",
    ]
    mids = [
        f"that actually lines up with what {prev} said",
        f"the timeline checks out",
        f"{target} never really gave a solid alibi either",
        f"evidence kinda points straight at {target}",
        f"{prev}'s logic tracks tbh",
        f"i was already side-eyeing {target} anyway",
        f"nobody vouched for {target} at all",
        f"it really does add up against {target}",
        f"{target}'s story sounds super shaky",
        f"cant even defend {target} on that one",
    ]
    closers = [
        f"im voting {target}",
        f"count me in on {target}",
        f"locking in {target} too",
        f"ill back {prev} up on {target}",
        f"yeah lets get {target} out",
        f"im down to vote {target}",
        f"putting my vote on {target}",
        f"same, going {target}",
    ]
    def _b():
        o, m, c = random.choice(openers), random.choice(mids), random.choice(closers)
        if reason and random.random() < 0.42:
            return f"{o} {m}, plus {reason} — {c}", f"en_ag_{o}_{c[:9]}"
        return f"{o} {m}, {c}", f"en_ag_{o}_{m[:12]}"
    return _fresh_compose(meeting, _b)


def gen_disagree_push(meeting: dict[str, Any], zh: bool, target: str, prev: str, why_not: str = "") -> str:
    if zh:
        openers = ["等等", "先别急", "不太对吧", "慢着", "我不太同意", "先别乱投", "停一下", "我觉得不是"]
        mids = [
            f"{prev}你这证据有点牵强",
            f"感觉太草率了，{target}不像内鬼",
            f"万一是变形者嫁祸{target}呢",
            f"我这边看{target}还挺正常的",
            f"仅凭这个出{target}风险太大",
            f"{target}刚才跟我碰过面没动手",
            f"逻辑对不太上啊{prev}",
        ]
        closers = [
            f"这轮我不投{target}",
            f"先别投{target}吧",
            f"我暂且保一手{target}",
            f"我觉得别出{target}",
            f"再问问别人别急着投{target}",
        ]
        def _b():
            o, m, c = random.choice(openers), random.choice(mids), random.choice(closers)
            extra = f"而且{why_not}，" if why_not else ""
            return f"{o}，{extra}{m}，{c}", f"zh_dis_{o}_{m[:5]}"
        return _fresh_compose(meeting, _b)

    openers = [
        "wait", "hold on", "nah", "hold up", "idk", "wait a sec", "nah chill",
        "pause", "not sure about that", "honestly nah", "eh idk", "hang on",
    ]
    mids = [
        f"that doesnt really add up {prev}",
        f"feels way too rushed to throw {target} out",
        f"we dont have hard proof on {target} yet",
        f"could easily be a shapeshifter framing {target}",
        f"{target} seemed pretty normal to me this round",
        f"ur jumping the gun on {target} tbh",
        f"that sounds kinda weak as proof",
        f"i dont buy the case on {target} yet",
    ]
    closers = [
        f"im not voting {target}",
        f"dont vote {target} off a guess",
        f"holding off on {target} for now",
        f"im keeping my vote off {target}",
        f"lets not throw by ejecting {target}",
        f"i'd rather hear more before voting {target}",
    ]
    def _b():
        o, m, c = random.choice(openers), random.choice(mids), random.choice(closers)
        if why_not:
            return f"{o} {why_not}, {c}", f"en_dis_{o}_{c[:10]}"
        return f"{o} {m}, {c}", f"en_dis_{o}_{m[:12]}"
    return _fresh_compose(meeting, _b)


# =========================================================================
# 2. OPENING A NEW SUSPICION / PUSH
# =========================================================================

def gen_push_suspect(meeting: dict[str, Any], zh: bool, target: str, reason: str = "") -> str:
    if zh:
        openers = ["说实话", "感觉", "我觉得", "目前看", "综合下来", "仔细想想", "这轮", "老实说"]
        bodies = [
            f"{target}嫌疑最大",
            f"还是{target}最可疑",
            f"{target}有点说不过去",
            f"我最怀疑{target}",
            f"{target}这里很奇怪",
        ]
        tails = [
            f"我准备投{target}",
            f"大家觉得出{target}怎么样",
            f"我投{target}一票",
            f"这轮要不直接投{target}",
        ]
        def _b():
            o, bd, tl = random.choice(openers), random.choice(bodies), random.choice(tails)
            rsn = f"，因为{reason}" if reason else ""
            return f"{o}{bd}{rsn}，{tl}", f"zh_push_{o}_{bd[:4]}"
        return _fresh_compose(meeting, _b)

    openers = [
        "tbh", "honestly", "ngl", "lowkey", "ok so", "idk guys", "rn",
        "from what we know", "gotta say", "real talk", "wait", "looking at it",
    ]
    bodies = [
        f"{target} is looking super sus",
        f"{target} is my main suspect",
        f"im leaning heavily toward {target}",
        f"{target} has the worst story here",
        f"gotta go {target} this round",
        f"{target} is really sketchy rn",
        f"everything points to {target}",
        f"my vote is going on {target}",
    ]
    tails = [
        "anyone got a counter?",
        "what do u guys think?",
        "unless someone can vouch",
        "pretty confident on this",
        "lets not let them slip",
        "im locking that in",
        "feels like the cleanest vote",
    ]
    def _b():
        o, bd, tl = random.choice(openers), random.choice(bodies), random.choice(tails)
        if reason:
            return f"{o} {bd} — {reason}", f"en_push_{o}_{bd[:10]}"
        return f"{o} {bd}, {tl}", f"en_push_{o}_{tl[:10]}"
    return _fresh_compose(meeting, _b)


# =========================================================================
# 3. ALIBIS (SOLO, SAW SOMEONE, SAW NEAR BODY)
# =========================================================================

def gen_alibi_solo(meeting: dict[str, Any], zh: bool, room: str, task: str, body_room: str) -> str:
    if zh:
        starts = ["我刚才一直在", "这轮我都在", "刚刚一个人在", "我全程都在", "我一直在", "刚忙着在", "我刚从"]
        ends = [
            f"{room}{task}，离{body_room}很远",
            f"{room}做{task}，周围没看到人",
            f"{room}{task}，有线索吗",
            f"{room}那边{task}，啥也没看见",
            f"{room}搞{task}，大家都在哪",
            f"{room}{task}，离案发现场十万八千里",
        ]
        def _b():
            s, e = random.choice(starts), random.choice(ends)
            return f"{s}{e}", f"zh_solo_{s[:3]}_{e[:5]}"
        return _fresh_compose(meeting, _b)

    starts = [
        "i was solo in", "been over in", "was stuck in", "i was all the way in",
        "spent the round in", "was chilling in", "just finished in", "i was working in",
        "been camping in", "was knocking out stuff in",
    ]
    mids = [
        f"{room} doing {task}",
        f"{room} trying to finish {task}",
        f"{room} on {task}",
        f"{room} working on {task}",
    ]
    ends = [
        f"nowhere near {body_room}",
        "didnt pass a single person",
        "anyone actually got info?",
        f"way across from {body_room}",
        "so im kinda blind here",
        "who was near the body?",
        "didnt see anyone at all",
    ]
    def _b():
        s, m, e = random.choice(starts), random.choice(mids), random.choice(ends)
        return f"{s} {m}, {e}", f"en_solo_{s[:8]}_{e[:10]}"
    return _fresh_compose(meeting, _b)


def gen_alibi_saw(meeting: dict[str, Any], zh: bool, room: str, task: str, seen_p: str, seen_room: str, near_body: bool) -> str:
    if zh:
        if near_body:
            pats = [
                f"我在{room}{task}，刚看到{seen_p}在{seen_room}附近转悠",
                f"刚从{room}出来，撞见{seen_p}往{seen_room}走，离尸体挺近的",
                f"{seen_p}你刚才在{seen_room}干嘛呢？我路过刚好看见你",
                f"我在{room}做{task}的时候，瞥见{seen_p}在{seen_room}那边",
                f"说一下，发现前我看到{seen_p}在{seen_room}附近，有点巧啊",
                f"我一直在{room}，不过刚才看到{seen_p}从{seen_room}那边经过",
            ]
        else:
            pats = [
                f"我在{room}{task}，刚才路过{seen_room}碰到{seen_p}了",
                f"刚在{seen_room}跟{seen_p}打了个照面，我自己在{room}{task}",
                f"我一直在{room}忙{task}，顺便在{seen_room}见过{seen_p}",
                f"刚刚去{room}{task}的路上看到{seen_p}在{seen_room}",
                f"我和{seen_p}在{seen_room}擦肩而过，我后面去了{room}",
            ]
        def _b():
            p = random.choice(pats)
            return p, f"zh_saw_{p[:8]}"
        return _fresh_compose(meeting, _b)

    if near_body:
        intros = ["fyi", "wait", "yo", "uh", "hold on", "so", "tbh"]
        bodies = [
            f"i was in {room} doing {task} and saw {seen_p} right over by {seen_room}",
            f"just passed {seen_p} heading around {seen_room} right before this",
            f"{seen_p} what were u doing near {seen_room}? saw u right by there",
            f"was finishing {task} in {room}, spotted {seen_p} close to {seen_room}",
            f"saw {seen_p} lingering near {seen_room} while i was in {room}",
        ]
        tails = ["kinda sus ngl", "pretty close to the body", "u got an alibi?", "explain?", "just saying"]
        def _b():
            i, b, t = random.choice(intros), random.choice(bodies), random.choice(tails)
            return f"{i} {b}, {t}", f"en_sawn_{i}_{t[:8]}"
        return _fresh_compose(meeting, _b)

    intros = ["i was in", "was doing", "been in", "just worked on"]
    def _b():
        choices = [
            f"i was in {room} doing {task}, crossed paths with {seen_p} in {seen_room}",
            f"saw {seen_p} over in {seen_room} while i was knocking out {task} in {room}",
            f"me and {seen_p} passed each other by {seen_room}, i was headed to {room}",
            f"been in {room} on {task} — spotted {seen_p} walking through {seen_room}",
            f"was finishing {task} in {room}, only person i saw was {seen_p} near {seen_room}",
            f"quick update i was in {room}, saw {seen_p} over by {seen_room} looking normal",
        ]
        c = random.choice(choices)
        return c, f"en_saw_{c[:14]}"
    return _fresh_compose(meeting, _b)


# =========================================================================
# 4. VISUAL TASK FOLLOW ACCEPTANCE & NEXT-MEETING VOUCH!
# =========================================================================

def gen_visual_follow_accept(meeting: dict[str, Any], zh: bool, speaker: str, room: str, vis_label: str, is_second: bool = False) -> str:
    if zh:
        if is_second:
            pats = [
                f"我也一起去{room}顺便看一眼吧，两三个人走安全点",
                f"行我也跟着去{room}看{speaker}{vis_label}",
                f"带我一个，我跟你们一起去{room}作证",
            ]
        else:
            pats = [
                f"行！开完会我跟你去{room}看你{vis_label}，做完直接给你保铁好人",
                f"没问题{speaker}，下轮我跟着你去{room}看你做{vis_label}",
                f"好呀，开完会别跑太快，我陪你去{room}看{vis_label}",
                f"收到{speaker}，等下我跟你走去{room}验证一下",
            ]
        return _fresh_compose(meeting, lambda: (random.choice(pats), f"zh_vis_{is_second}_{random.randint(0,99)}"))

    if is_second:
        pats = [
            f"ill tag along to {room} too just in case, safer with 3",
            f"aight ill walk over to {room} with u guys too",
            f"count me in too, ill watch {speaker} do {vis_label} in {room}",
            f"bet me too, two witnesses is even better",
        ]
    else:
        pats = [
            f"bet {speaker}, ill follow u straight to {room} after meeting and watch u do {vis_label}",
            f"aight gotchu {speaker}, lead the way to {room} next round and ill watch u",
            f"say less, ill stick with u to {room} so i can hard clear u",
            f"ok bet ill come watch u do {vis_label} in {room} right when this ends",
            f"sure {speaker}, follow me or ill follow u to {room} and verify ur visual",
        ]
    return _fresh_compose(meeting, lambda: (random.choice(pats), f"en_vis_{is_second}_{random.randint(0,99)}"))


# =========================================================================
# 5. DIRECT ANSWERS TO "WHERE WERE YOU?" / "SKIP?" / CASUAL CHAT
# =========================================================================

def gen_where_answer(meeting: dict[str, Any], zh: bool, room: str, task: str, buddy_name: str = "", buddy_room: str = "") -> str:
    if zh:
        if buddy_name:
            pats = [
                f"我刚才在{room}{task}，顺便在{buddy_room}撞见{buddy_name}了",
                f"一直在{room}做{task}呢，刚才路过{buddy_room}看到{buddy_name}",
                f"刚在{room}忙着{task}，{buddy_name}在{buddy_room}那边见过我",
            ]
        else:
            pats = [
                f"我一直在{room}{task}，没碰到别人",
                f"刚从{room}回来，在那边做{task}呢",
                f"全程都在{room}做{task}，一个人都没看见",
                f"就在{room}忙{task}，怎么了？",
            ]
        return _fresh_compose(meeting, lambda: (random.choice(pats), f"zh_wh_{random.randint(0,999)}"))

    openers = ["i was in", "been in", "was over in", "just finished in", "spent the whole time in"]
    if buddy_name:
        def _b():
            o = random.choice(openers)
            mid = random.choice([f"doing {task}", f"working on {task}", f"finishing {task}"])
            end = random.choice([
                f"passed {buddy_name} over in {buddy_room}",
                f"saw {buddy_name} near {buddy_room} too",
                f"{buddy_name} walked past me by {buddy_room}",
            ])
            return f"{o} {room} {mid}, {end}", f"en_whb_{o[:6]}_{end[:8]}"
        return _fresh_compose(meeting, _b)

    def _b():
        o = random.choice(openers)
        mid = random.choice([f"doing {task}", f"working on {task}", f"stuck on {task}"])
        end = random.choice(["didnt see anyone", "place was empty", "nobody walked by", "why u asking?", "solo the whole time"])
        return f"{o} {room} {mid}, {end}", f"en_whs_{o[:6]}_{end[:8]}"
    return _fresh_compose(meeting, _b)


def gen_skip_remark(meeting: dict[str, Any], zh: bool) -> str:
    if zh:
        pats = [
            "目前证据太少了，我先跳过吧",
            "没实锤别瞎投，先过，下轮抱团走",
            "信息不够我先过，大家注意看谁单走",
            "感觉投错就亏了，先跳过观察一轮",
            "没啥头绪，我跳了",
            "先过吧，下轮两两一起走",
        ]
        return _fresh_compose(meeting, lambda: (random.choice(pats), f"zh_sk_{random.randint(0,999)}"))

    openers = ["honestly", "idk", "tbh", "feels like", "probably", "ngl", "yeah"]
    bodies = [
        "not enough proof to eject anyone yet",
        "too risky to vote blind right now",
        "nobody has solid evidence yet",
        "we're just guessing if we vote here",
        "better to skip than throw a crewmate out",
    ]
    ends = [
        "im skipping", "skip for now?", "lets skip and group up", "skipping this one",
        "gonna skip and stay paired next round", "skip?",
    ]
    def _b():
        o, b, e = random.choice(openers), random.choice(bodies), random.choice(ends)
        return f"{o} {b}, {e}", f"en_sk_{o}_{e[:8]}"
    return _fresh_compose(meeting, _b)


def gen_casual_context_reply(
    meeting: dict[str, Any], zh: bool, speaker: str,
    top_target: str | None, top_reason: str, cleared: list[str], n_alive: int, body_room: str
) -> str:
    if zh:
        if top_target:
            pats = [
                f"嗯我在听{speaker}，目前我主要盯着{top_target}" + (f"（{top_reason}）" if top_reason else "") + "，你怎么看？",
                f"有道理{speaker}，不过{top_target}还是有点可疑，你准备投谁？",
                f"明白，现在还剩{n_alive}个人，你觉得这轮出{top_target}还是跳过？",
                f"好，那你刚才在附近有没有碰到{top_target}？",
            ]
        else:
            clr = "、".join(cleared[:2]) if cleared else "还没人铁好"
            pats = [
                f"收到{speaker}，现在剩{n_alive}个人，我这边保的是{clr}，你有怀疑对象吗？",
                f"嗯行，话说{speaker}你刚才在哪个房间？离{body_room}远吗？",
                f"听起来有道理，目前线索不多，{speaker}你觉得谁最奇怪？",
            ]
        return _fresh_compose(meeting, lambda: (random.choice(pats), f"zh_cas_{random.randint(0,999)}"))

    if top_target:
        openers = ["fair enough", "hear u", "gotcha", "ok im listening", "yeah makes sense", "alright", "true"]
        mids = [
            f"im still eyeing {top_target}" + (f" ({top_reason})" if top_reason else ""),
            f"my biggest question mark is still {top_target}",
            f"between {top_target} and skipping idk which way u leaning",
            f"did u happen to see {top_target} anywhere near {body_room}?",
            f"what's ur read on {top_target} right now?",
        ]
        def _b():
            o, m = random.choice(openers), random.choice(mids)
            return f"{o} {speaker}, {m}", f"en_cast_{o[:6]}_{m[:12]}"
        return _fresh_compose(meeting, _b)

    clr_str = ", ".join(cleared[:2]) if cleared else "nobody yet"
    openers = ["gotcha", "fair point", "noted", "alright", "hear u", "ok bet"]
    mids = [
        f"theres {n_alive} of us left and i only clear {clr_str} — who u pointing at?",
        f"drop who u were near before {body_room} so we can narrow it down",
        f"u got a lean on anyone or should we skip?",
        f"who seemed weirdest to u this round?",
        f"anybody else near {body_room} that hasnt spoken yet?",
    ]
    def _b():
        o, m = random.choice(openers), random.choice(mids)
        return f"{o} {speaker}, {m}", f"en_casn_{o[:6]}_{m[:12]}"
    return _fresh_compose(meeting, _b)
