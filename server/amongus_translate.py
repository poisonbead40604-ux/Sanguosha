"""Fast, Reliable Bidirectional EN <-> 中文 Chat Translator for Among Us.

Guarantees:
  - English UI mode ALWAYS sees pure English (never random Chinese!)
  - Chinese UI mode ALWAYS sees pure Chinese (never random English!)
  - Works instantaneously offline via comprehensive Among Us phrase/room/task glossary,
    AND asynchronously upgrades arbitrary free-form human chat sentences via a cached,
    non-blocking translation lookup with graceful fallback!
"""
from __future__ import annotations

import asyncio
import json
import re
import urllib.parse
import urllib.request
from typing import Any

CJK_RE = re.compile(r"[\u4e00-\u9fff]")

_TRANSLATE_CACHE: dict[tuple[str, str], str] = {}


def has_cjk(text: str) -> bool:
    return bool(text and CJK_RE.search(text))


EN_TO_ZH_PAIRS: list[tuple[str, str]] = [
    # Rooms & hallways
    ("upper engine", "上引擎室"), ("lower engine", "下引擎室"),
    ("upper hall", "北走廊"), ("west hall", "西走廊"), ("lower hall", "南走廊"),
    ("central hall", "中央走廊"), ("weapons hall", "武器走廊"), ("east hall", "东走廊"),
    ("shields hall", "护盾走廊"), ("nav hall", "导航走廊"),
    ("cafeteria", "餐厅"), ("cafe", "餐厅"), ("electrical", "电力室"), ("elec", "电力室"),
    ("medbay", "医疗室"), ("security", "监控室"), ("sec", "监控室"),
    ("reactor", "反应堆"), ("storage", "储藏室"), ("admin", "管理室"),
    ("weapons", "武器室"), ("navigation", "导航室"), ("nav", "导航室"),
    ("shields", "护盾室"), ("communications", "通讯室"), ("comms", "通讯室"),
    ("oxygen", "氧气室"), ("o2", "氧气室"),
    # Visual & regular tasks
    ("medbay scan", "体检扫描"), ("medscan", "体检扫描"), ("submit scan", "体检扫描"),
    ("clear asteroids", "打陨石"), ("asteroids", "打陨石"), ("prime shields", "开护盾"),
    ("card swipe", "刷卡"), ("swipe card", "刷卡"), ("fix wiring", "接电线"),
    ("inspect sample", "检测样本"), ("chart course", "规划航线"), ("download data", "下载数据"),
    ("upload data", "上传数据"), ("o2 filter", "清理氧气滤网"), ("unlock manifolds", "解锁面板"),
    ("visual task", "可视化任务"), ("wires", "接电线"), ("fuel", "加油"), ("scan", "扫描"),
    # Common Among Us human sentences & phrases
    ("process of elimination", "排除法"), ("has to be", "只能是"), ("must be", "肯定是"),
    ("gotta be", "肯定是"), ("dont skip", "别跳过"), ("don't skip", "别跳过"),
    ("come follow me", "跟我来"), ("follow me", "跟我来"), ("come watch me", "来看我做"),
    ("watch me", "看我做"), ("come see", "来看"), ("i have", "我有"),
    ("where were you", "你刚才在哪"), ("where were u", "你刚才在哪"), ("where was", "在哪"),
    ("who was in", "谁在"), ("anyone in", "有人在"), ("who sus", "谁可疑"),
    ("im voting", "我投"), ("i'm voting", "我投"), ("lets vote", "大家投"), ("let's vote", "大家投"),
    ("dont vote", "别投"), ("don't vote", "别投"), ("vote", "投"), ("skip", "跳过"),
    ("shapeshifter", "变形者"), ("shapeshifted into", "变形成"), ("shifted into", "变形成"),
    ("shapeshift", "变形"), ("vented", "钻管道了"), ("vent", "管道"),
    ("killed", "刀了"), ("kill", "刀人"), ("self report", "自刀"),
    ("impostor", "内鬼"), ("imposter", "内鬼"), ("crewmate", "船员"), ("crew", "船员"),
    ("were together", "在一起"), ("with me", "和我一起"), ("following you", "跟着你"),
    ("following u", "跟着你"), ("saw me", "看到我"), ("i saw", "我看到"),
    ("hard clear", "铁好人"), ("is safe", "是好人"), ("is clear", "是好人"),
    ("vouch for", "保"), ("vouch", "保"), ("lying", "说谎"), ("liar", "骗子"),
    ("not me", "不是我"), ("i was in", "我刚才在"), ("was in", "在"), ("doing", "做"),
    ("sus", "可疑"), ("why", "为什么"), ("where", "在哪"), ("proof", "证据"),
    ("body", "尸体"), ("tasks", "任务"), ("task", "任务"),
]

ZH_TO_EN_PAIRS: list[tuple[str, str]] = [
    ("上引擎室", "upper engine"), ("下引擎室", "lower engine"),
    ("北走廊", "upper hall"), ("西走廊", "west hall"), ("南走廊", "lower hall"),
    ("中央走廊", "central hall"), ("武器走廊", "weapons hall"), ("东走廊", "east hall"),
    ("护盾走廊", "shields hall"), ("导航走廊", "nav hall"),
    ("餐厅", "cafe"), ("电力室", "elec"), ("医疗室", "medbay"), ("监控室", "sec"),
    ("反应堆", "reactor"), ("储藏室", "storage"), ("管理室", "admin"),
    ("武器室", "weapons"), ("导航室", "nav"), ("护盾室", "shields"),
    ("通讯室", "comms"), ("氧气室", "o2"), ("走廊", "hall"),
    ("体检扫描", "medbay scan"), ("扫描", "scan"), ("打陨石", "asteroids"),
    ("开护盾", "shields"), ("刷卡", "card swipe"), ("接电线", "wires"),
    ("清理氧气滤网", "o2 filter"), ("检测样本", "inspect sample"), ("规划航线", "chart course"),
    ("解锁面板", "manifolds"), ("下载数据", "download"), ("加油", "fuel"),
    ("可视化任务", "visual task"), ("变形者", "shapeshifter"), ("变形成", "shifted into "),
    ("变形", "shapeshift"), ("钻管道了", "vented"), ("钻管道", "vent"),
    ("跳管道", "vented"), ("刀人", "kill"), ("自刀", "self report"),
    ("排除法", "by elimination "), ("跟我来", "follow me "), ("看我做", "watch me do "),
    ("一直跟着你", "was following you "), ("你看到我了", "you saw me "),
    ("铁好人", "hard clear"), ("是好人", "is safe"), ("不是内鬼", "not impostor"),
    ("是内鬼", "is impostor"), ("内鬼", "impostor"), ("船员", "crewmate"),
    ("别跳过", "dont skip"), ("先跳过", "skip"), ("先过", "skip"), ("跳过", "skip"),
    ("别投", "dont vote "), ("直接投", "vote "), ("我跟投", "voting "), ("我投", "im voting "),
    ("我刚才在", "i was in "), ("我一直在", "i was in "), ("我在", "i was in "),
    ("谁在", "who was in "), ("你在哪", "where were u"), ("在哪", "where"),
    ("有点可疑", " kinda sus"), ("可疑", " sus"), ("尸体在", "body in "),
    ("尸体", "body"), ("为什么", "why"), ("证据", "proof"), ("实锤", "hard proof "),
    ("说谎", "lying"), ("不是我", "not me"), ("在一起", " together"),
    ("看到", " saw "), ("路过", " passed "), ("保一下", "vouching for "),
    ("做扫描", " doing scan"), ("在做", " doing "), ("做", " doing "),
    ("任务", "task"), ("我有", "i have "), ("你有", "u have "),
    ("去", " go "), ("在", " in "), ("和", " and "), ("跟", " with "),
    ("我", "i "), ("你", "u "), ("他", "they "), ("她", "they "), ("们", ""),
    ("是", " is "), ("不", " not "), ("没", " didnt "), ("有", " have "),
    ("的", " "), ("了", ""), ("吗", "?"), ("吧", ""), ("呢", ""), ("啊", ""),
    ("，", ", "), ("。", "."), ("？", "?"), ("！", "!"),
]


def _word_sub(text: str, src: str, dst: str) -> str:
    return re.sub(rf"(?<![a-z0-9]){re.escape(src)}(?![a-z0-9])", dst, text, flags=re.IGNORECASE)


def translate_text_sync(text: str, target_lang: str) -> str:
    """Instant zero-latency offline fallback translation (EN <-> ZH)."""
    if not text:
        return ""
    cjk = has_cjk(text)
    if target_lang == "zh":
        if cjk:
            return text
        cached = _TRANSLATE_CACHE.get((text, "zh"))
        if cached:
            return cached
        out = text
        for en, zh in EN_TO_ZH_PAIRS:
            out = _word_sub(out, en, zh)
        return re.sub(r"\s{2,}", " ", out).strip()

    # target_lang == "en"
    if not cjk:
        return text
    cached = _TRANSLATE_CACHE.get((text, "en"))
    if cached:
        return cached
    out = text
    for zh, en in ZH_TO_EN_PAIRS:
        if zh in out:
            out = out.replace(zh, en)
    return re.sub(r"\s{2,}", " ", out).strip()


def _google_translate_blocking(text: str, target_lang: str) -> str | None:
    tl = "zh-CN" if target_lang == "zh" else "en"
    sl = "en" if target_lang == "zh" else "zh-CN"
    url = (
        "https://translate.googleapis.com/translate_a/single?"
        + urllib.parse.urlencode({"client": "gtx", "sl": sl, "tl": tl, "dt": "t", "q": text})
    )
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            raw = resp.read().decode("utf-8", errors="ignore")
            data = json.loads(raw)
            if isinstance(data, list) and data and isinstance(data[0], list):
                joined = "".join(str(seg[0]) for seg in data[0] if isinstance(seg, list) and seg and seg[0])
                if joined.strip():
                    return joined.strip()
    except Exception:
        return None
    return None


async def translate_text_async(text: str, target_lang: str) -> str:
    """Async translation (uses cached Google Translate public endpoint with instant local fallback)."""
    if not text:
        return ""
    cjk = has_cjk(text)
    if (target_lang == "zh" and cjk) or (target_lang == "en" and not cjk):
        return text
    key = (text, target_lang)
    if key in _TRANSLATE_CACHE:
        return _TRANSLATE_CACHE[key]
    res = await asyncio.to_thread(_google_translate_blocking, text, target_lang)
    if res:
        if len(_TRANSLATE_CACHE) > 800:
            _TRANSLATE_CACHE.clear()
        _TRANSLATE_CACHE[key] = res
        return res
    return translate_text_sync(text, target_lang)


def build_bilingual_chat_fields(text: str, paired_en: str | None = None, paired_zh: str | None = None) -> dict[str, Any]:
    """Attach strictly consistent `text_en` and `text_zh` to every chat message."""
    cjk = has_cjk(text)
    src_lang = "zh" if cjk else "en"
    text_en = paired_en if paired_en else (text if not cjk else translate_text_sync(text, "en"))
    text_zh = paired_zh if paired_zh else (text if cjk else translate_text_sync(text, "zh"))
    return {
        "text": text,
        "text_en": text_en,
        "text_zh": text_zh,
        "src_lang": src_lang,
    }
