"""Universal Real-Time LLM Brain for Among Us Smart Bots (EN & 中文).

Zero extra pip dependencies — uses pure stdlib `urllib.request` inside
`asyncio.to_thread` so the 10 Hz game server loop NEVER stalls!

Supported Providers:
  - Google Gemini (gemini-2.5-flash) — Free tier via Google AI Studio
  - Groq (llama-3.3-70b-versatile)   — Ultra-fast (~0.3s) free tier
  - OpenAI (gpt-4o-mini)             — OpenAI API
  - OpenRouter (openrouter/auto)     — OpenRouter API
  - Local Ollama (http://127.0.0.1:11434) — 100% free & offline on user's PC!
  - Built-in fallback if no provider is active or on transient network error.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Any

# Cached local Ollama probe so we don't hit localhost every chat message
_OLLAMA_CACHE: dict[str, Any] = {"checked_at": 0.0, "available": False, "model": ""}

DEFAULT_MODELS = {
    "gemini": "gemini-2.5-flash",
    "groq": "llama-3.3-70b-versatile",
    "openai": "gpt-4o-mini",
    "openrouter": "google/gemini-2.0-flash-001",
    "ollama": "qwen2.5:7b",
}


def detect_provider_from_key(api_key: str) -> str:
    k = (api_key or "").strip()
    if not k:
        return ""
    if k.startswith("AIza"):
        return "gemini"
    if k.startswith("gsk_"):
        return "groq"
    if k.startswith("sk-or-"):
        return "openrouter"
    if k.startswith("sk-"):
        return "openai"
    return "gemini"


def _probe_ollama_sync(base_url: str) -> tuple[bool, str]:
    now = time.time()
    if now - _OLLAMA_CACHE["checked_at"] < 25.0 and _OLLAMA_CACHE.get("url") == base_url:
        return bool(_OLLAMA_CACHE["available"]), str(_OLLAMA_CACHE["model"])
    try:
        req = urllib.request.Request(f"{base_url.rstrip('/')}/api/tags", method="GET")
        with urllib.request.urlopen(req, timeout=0.45) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="ignore"))
            models = [m.get("name", "") for m in (data.get("models") or []) if m.get("name")]
            if models:
                # Prefer fast chat-strong models if available
                preferred = ("qwen2.5", "llama3.2", "llama3.1", "llama3", "gemma2", "mistral")
                chosen = models[0]
                for pref in preferred:
                    hit = next((mn for mn in models if pref in mn.lower()), None)
                    if hit:
                        chosen = hit
                        break
                _OLLAMA_CACHE.update({"checked_at": now, "url": base_url, "available": True, "model": chosen})
                return True, chosen
    except Exception:
        pass
    _OLLAMA_CACHE.update({"checked_at": now, "url": base_url, "available": False, "model": ""})
    return False, ""


def resolve_llm_config(room_obj: Any) -> dict[str, str] | None:
    """Resolve active LLM provider/key/model/url for a room, or None for Built-In mode."""
    cfg = getattr(room_obj, "config", {}) or {}
    mode = str(cfg.get("ai_provider", "auto")).strip().lower()
    if mode == "builtin":
        return None

    room_key = str(getattr(room_obj, "_ai_api_key", "") or "").strip()
    custom_model = str(cfg.get("ai_model", "") or "").strip()
    ollama_url = str(cfg.get("ai_ollama_url", "") or os.environ.get("OLLAMA_URL") or "http://127.0.0.1:11434").strip()

    env_gemini = os.environ.get("GEMINI_API_KEY", "").strip()
    env_groq = os.environ.get("GROQ_API_KEY", "").strip()
    env_openai = os.environ.get("OPENAI_API_KEY", "").strip()
    env_openrouter = os.environ.get("OPENROUTER_API_KEY", "").strip()

    if mode == "gemini":
        key = room_key or env_gemini
        return {"provider": "gemini", "api_key": key, "model": custom_model or DEFAULT_MODELS["gemini"]} if key else None
    if mode == "groq":
        key = room_key or env_groq
        return {"provider": "groq", "api_key": key, "model": custom_model or DEFAULT_MODELS["groq"]} if key else None
    if mode == "openai":
        key = room_key or env_openai
        return {"provider": "openai", "api_key": key, "model": custom_model or DEFAULT_MODELS["openai"]} if key else None
    if mode == "openrouter":
        key = room_key or env_openrouter
        return {"provider": "openrouter", "api_key": key, "model": custom_model or DEFAULT_MODELS["openrouter"]} if key else None
    if mode == "ollama":
        ok, detected = _probe_ollama_sync(ollama_url)
        model = custom_model or detected or DEFAULT_MODELS["ollama"]
        return {"provider": "ollama", "api_key": "", "model": model, "url": ollama_url} if (ok or custom_model) else None

    # Auto mode: room key -> server env keys -> local Ollama
    if room_key:
        prov = detect_provider_from_key(room_key)
        return {"provider": prov, "api_key": room_key, "model": custom_model or DEFAULT_MODELS.get(prov, "gemini-2.5-flash")}
    if env_groq:
        return {"provider": "groq", "api_key": env_groq, "model": custom_model or DEFAULT_MODELS["groq"]}
    if env_gemini:
        return {"provider": "gemini", "api_key": env_gemini, "model": custom_model or DEFAULT_MODELS["gemini"]}
    if env_openai:
        return {"provider": "openai", "api_key": env_openai, "model": custom_model or DEFAULT_MODELS["openai"]}
    if env_openrouter:
        return {"provider": "openrouter", "api_key": env_openrouter, "model": custom_model or DEFAULT_MODELS["openrouter"]}
    ok, detected = _probe_ollama_sync(ollama_url)
    if ok:
        return {"provider": "ollama", "api_key": "", "model": custom_model or detected, "url": ollama_url}
    return None


def get_server_ai_capabilities() -> dict[str, Any]:
    """Return non-secret status of which server-side AI providers are ready right now."""
    ollama_url = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
    ol_ok, ol_model = _probe_ollama_sync(ollama_url)
    return {
        "has_env_gemini": bool(os.environ.get("GEMINI_API_KEY", "").strip()),
        "has_env_groq": bool(os.environ.get("GROQ_API_KEY", "").strip()),
        "has_env_openai": bool(os.environ.get("OPENAI_API_KEY", "").strip()),
        "has_env_openrouter": bool(os.environ.get("OPENROUTER_API_KEY", "").strip()),
        "ollama_available": ol_ok,
        "ollama_model": ol_model,
    }


def _http_post_json(url: str, payload: dict[str, Any], headers: dict[str, str], timeout: float = 7.5) -> dict[str, Any]:
    body = json.dumps(payload).encode("utf-8")
    req_headers = {"Content-Type": "application/json", "User-Agent": "WreavoAmongUs/1.0"}
    req_headers.update(headers)
    req = urllib.request.Request(url, data=body, headers=req_headers, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="ignore")
        return json.loads(raw)


def _call_llm_sync(cfg: dict[str, str], system_prompt: str, user_prompt: str, max_tokens: int = 800, timeout: float = 8.5) -> str:
    provider = cfg["provider"]
    model = cfg["model"]
    api_key = cfg.get("api_key", "")

    if provider == "gemini":
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        gen_cfg: dict[str, Any] = {
            "temperature": 0.78,
            "maxOutputTokens": max(700, max_tokens),
            "responseMimeType": "application/json",
        }
        # CRITICAL: Gemini 2.5 Flash defaults to thinking mode ON which eats maxOutputTokens & adds 5s latency!
        # Disable thinking budget so replies arrive in ~0.35s with 100% complete JSON!
        if "2.5" in model:
            gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": gen_cfg,
        }
        res = _http_post_json(url, payload, {}, timeout=timeout)
        cands = res.get("candidates") or []
        if not cands:
            raise ValueError("Empty Gemini response")
        parts = ((cands[0].get("content") or {}).get("parts")) or []
        # Skip any thought parts if present
        return "".join(str(p.get("text", "")) for p in parts if not p.get("thought")).strip()

    if provider in ("groq", "openai", "openrouter"):
        endpoints = {
            "groq": "https://api.groq.com/openai/v1/chat/completions",
            "openai": "https://api.openai.com/v1/chat/completions",
            "openrouter": "https://openrouter.ai/api/v1/chat/completions",
        }
        payload = {
            "model": model,
            "temperature": 0.72,
            "max_tokens": max_tokens,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        headers = {"Authorization": f"Bearer {api_key}"}
        res = _http_post_json(endpoints[provider], payload, headers, timeout=timeout)
        choices = res.get("choices") or []
        if not choices:
            raise ValueError(f"Empty {provider} response")
        return str((choices[0].get("message") or {}).get("content", "")).strip()

    if provider == "ollama":
        base_url = cfg.get("url", "http://127.0.0.1:11434").rstrip("/")
        payload = {
            "model": model,
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.72, "num_predict": max_tokens},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        res = _http_post_json(f"{base_url}/api/chat", payload, {}, timeout=max(timeout, 12.0))
        return str((res.get("message") or {}).get("content", "")).strip()

    raise ValueError(f"Unsupported AI provider: {provider}")


def _extract_json_obj(text: str) -> dict[str, Any] | None:
    if not text:
        return None
    s = text.strip()
    if s.startswith("```"):
        s = re.sub(r"^```(?:json)?\s*", "", s)
        s = re.sub(r"\s*```$", "", s)
    try:
        obj = json.loads(s)
        return obj if isinstance(obj, dict) else None
    except Exception:
        pass
    m = re.search(r"\{[\s\S]*\}", s)
    if m:
        try:
            obj = json.loads(m.group(0))
            return obj if isinstance(obj, dict) else None
        except Exception:
            return None
    return None


async def test_llm_connection(provider: str, api_key: str = "", model: str = "", ollama_url: str = "") -> dict[str, Any]:
    """Quick connectivity test called from the Lobby 'Test AI' button."""
    t0 = time.time()
    prov = (provider or "auto").strip().lower()
    if prov == "builtin":
        return {"ok": True, "provider": "builtin", "model": "Built-In Deduction Engine", "ms": 0}

    key = (api_key or "").strip()
    if prov == "auto":
        if key:
            prov = detect_provider_from_key(key)
        elif os.environ.get("GROQ_API_KEY"):
            prov, key = "groq", os.environ["GROQ_API_KEY"].strip()
        elif os.environ.get("GEMINI_API_KEY"):
            prov, key = "gemini", os.environ["GEMINI_API_KEY"].strip()
        elif os.environ.get("OPENAI_API_KEY"):
            prov, key = "openai", os.environ["OPENAI_API_KEY"].strip()
        else:
            prov = "ollama"
    elif not key and prov != "ollama":
        env_map = {"gemini": "GEMINI_API_KEY", "groq": "GROQ_API_KEY", "openai": "OPENAI_API_KEY", "openrouter": "OPENROUTER_API_KEY"}
        key = os.environ.get(env_map.get(prov, ""), "").strip()

    if prov != "ollama" and not key:
        return {"ok": False, "error": f"Paste a free {prov.upper()} API key first (or switch to Ollama / Built-In)."}

    url = (ollama_url or os.environ.get("OLLAMA_URL") or "http://127.0.0.1:11434").strip()
    chosen_model = (model or "").strip()
    if prov == "ollama" and not chosen_model:
        ok, detected = await asyncio.to_thread(_probe_ollama_sync, url)
        if not ok:
            return {"ok": False, "error": f"Ollama not detected at {url}. Start Ollama or paste a free Gemini/Groq API key."}
        chosen_model = detected
    elif not chosen_model:
        chosen_model = DEFAULT_MODELS.get(prov, "gemini-2.5-flash")

    cfg = {"provider": prov, "api_key": key, "model": chosen_model, "url": url}
    try:
        raw = await asyncio.to_thread(
            _call_llm_sync,
            cfg,
            'Return strict JSON: {"ok": true, "msg": "ready"}',
            "Ping test.",
            60,
            6.5,
        )
        ms = int((time.time() - t0) * 1000)
        parsed = _extract_json_obj(raw)
        if parsed is not None or raw:
            return {"ok": True, "provider": prov, "model": chosen_model, "ms": ms}
        return {"ok": False, "error": "Empty response from provider."}
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            detail = e.read().decode("utf-8", errors="ignore")[:180]
        except Exception:
            pass
        return {"ok": False, "error": f"HTTP {e.code}: {detail or e.reason}"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:180]}


# =========================================================================
# PRIVATE BOT DOSSIER BUILDER (STRICT ANTI-CHEAT — ONLY WHAT EACH BOT SAW!)
# =========================================================================

def _build_bot_dossier(room_obj: Any, bot: Any, now: float) -> dict[str, Any]:
    b = bot.brain
    history = [f"{r} ({int(max(0, now - ts))}s ago)" for r, _, ts in b.own_history[-6:]]
    sightings = []
    for s in b.sightings[-10:]:
        age = int(max(0, now - s.ts))
        tag = s.kind.upper()
        if s.kind == "seen":
            sightings.append(f"saw {s.perceived_name} in {s.room} ({age}s ago)")
        elif s.kind == "cams_seen":
            sightings.append(f"saw {s.perceived_name} in {s.room} ON CAMS ({age}s ago)")
        elif s.kind == "visual_clear":
            sightings.append(f"WATCHED {s.perceived_name} do visual task ({s.extra}) in {s.room} -> 100% HARD CLEARED")
        else:
            via = " ON CAMS" if "cams" in (s.extra or "") else ""
            sightings.append(f"WITNESSED {s.perceived_name} {tag} in {s.room}{via} ({age}s ago)!")

    if b.saw_own_doppelganger:
        dr, dts = b.saw_own_doppelganger
        sightings.append(f"SAW A SHAPESHIFTER DISGUISED AS MYSELF ({bot.name}) in {dr} ({int(max(0, now - dts))}s ago)!")

    together = []
    for pid, info in b.round_together_sec.items():
        if info[0] >= 3.0:
            p = room_obj.get_player(pid)
            if p and p.alive:
                together.append(f"{p.name} ({int(info[0])}s around {info[1]})")

    trusted = []
    for pid, score in b.trust.items():
        if score >= 16.0:
            p = room_obj.get_player(pid)
            if p and p.alive:
                why = []
                if b.defended_by.get(pid, 0) > 0:
                    why.append("defended me before")
                if b.marinate_sec.get(pid, 0.0) >= 8.0:
                    why.append("stayed near me without killing")
                if pid in b.vouched_for:
                    why.append("i vouched for them")
                trusted.append(f"{p.name} (trust {int(score)}: {', '.join(why) or 'safe'})")

    sus_list = []
    for pid, sc in sorted(b.suspicion.items(), key=lambda kv: -kv[1])[:4]:
        if sc >= 12.0:
            p = room_obj.get_player(pid)
            if p and p.alive:
                rsn = b.sus_reasons.get(pid, "")
                sus_list.append(f"{p.name} ({int(sc)}" + (f": {rsn}" if rsn else "") + ")")

    partners = []
    if bot.role == "impostor":
        partners = [p.name for p in room_obj.players if p.role == "impostor" and p.id != bot.id]

    return {
        "name": bot.name,
        "color": bot.color,
        "role": bot.role,
        "impostor_partners": partners,
        "personality": b.personality,
        "alibi_room": b.fake_alibi_room if bot.role == "impostor" else b.claimed_alibi_room,
        "room_timeline": history,
        "eyewitness_memory": sightings,
        "walked_with_this_round": together,
        "hard_cleared": [room_obj.get_player(pid).name for pid in b.hard_cleared if room_obj.get_player(pid) and room_obj.get_player(pid).alive],
        "trusted_allies": trusted,
        "current_suspicions": sus_list,
        "already_pledged_vote": room_obj.get_player(b.meeting_vote_pledge).name if (b.meeting_vote_pledge and room_obj.get_player(b.meeting_vote_pledge)) else None,
        "already_vouched_this_meeting": [room_obj.get_player(pid).name for pid in b.meeting_vouched_pids if room_obj.get_player(pid)],
    }


def _select_responder_bots(room_obj: Any, speaker: Any, text: str, max_bots: int = 2) -> list[Any]:
    """Choose the exact 1-2 living bots who SHOULD reply to `text` right now."""
    m = room_obj.meeting or {}
    living_bots = [p for p in room_obj.players if p.alive and p.is_bot and p.id != speaker.id]
    if not living_bots:
        return []

    low = text.lower()
    mentioned: list[Any] = []
    for bot in living_bots:
        nm = bot.name.lower()
        col = bot.color.lower()
        if re.search(rf"(?<![a-z0-9]){re.escape(nm)}(?![a-z0-9])", low) or re.search(rf"\b{re.escape(col)}\b", low):
            mentioned.append(bot)

    chosen: list[Any] = []
    # 1. Directly named / questioned / accused bot ALWAYS responds first!
    for b in mentioned:
        if b not in chosen and len(chosen) < max_bots:
            chosen.append(b)

    # 2. If asking "where" and reporter is a bot who hasn't spoken yet, reporter responds!
    rep = room_obj.get_player(m.get("reporter_id"))
    if rep and rep.is_bot and rep.alive and rep.id != speaker.id and rep not in chosen:
        if rep.brain.spoke_count == 0 or any(w in low for w in ("where", "who", "body", "在哪", "哪", "谁")):
            if len(chosen) < max_bots:
                chosen.insert(0, rep)

    # 3. Any bot with hard crime sightings / strong suspicion / high trust reaction!
    def _relevance(bot: Any) -> float:
        br = bot.brain
        score = 0.0
        if any(s.kind in ("kill", "vent", "shift") for s in br.sightings[-6:]):
            score += 45.0
        if br.saw_own_doppelganger:
            score += 40.0
        if speaker.id in br.round_together_sec and br.round_together_sec[speaker.id][0] >= 3.0:
            score += 22.0
        if br.trust.get(speaker.id, 0.0) >= 18.0:
            score += 14.0
        top_sus = max(br.suspicion.values(), default=0.0)
        score += min(28.0, top_sus * 0.35)
        score -= br.spoke_count * 7.0
        return score

    for bot in sorted(living_bots, key=_relevance, reverse=True):
        if bot not in chosen and len(chosen) < max_bots:
            chosen.append(bot)
    return chosen[:max_bots]


def _apply_llm_updates(room_obj: Any, bot: Any, item: dict[str, Any], zh: bool, now: float):
    """Apply structured deduction, suspicion, vouch, visual-watch, and vote updates from the LLM."""
    b = bot.brain
    m = room_obj.meeting
    if not m:
        return

    def _find_player(label: str) -> Any | None:
        if not label:
            return None
        s = str(label).strip().lower()
        for p in room_obj.players:
            if p.name.lower() == s or p.color.lower() == s:
                return p
        return None

    # 1. Suspicion deltas
    sus_deltas = item.get("sus_deltas")
    reasons = item.get("reason") if isinstance(item.get("reason"), dict) else {}
    if isinstance(sus_deltas, dict):
        for pname, delta in sus_deltas.items():
            tp = _find_player(pname)
            if not tp or tp.id == bot.id or not tp.alive:
                continue
            try:
                dval = max(-65.0, min(85.0, float(delta)))
            except Exception:
                continue
            # Never let a bot frame a hard-cleared crewmate lightly
            if tp.id in b.hard_cleared and dval > 0:
                dval *= 0.2
            b.suspicion[tp.id] = max(-60.0, min(140.0, b.suspicion.get(tp.id, 0.0) + dval))
            if pname in reasons and str(reasons[pname]).strip():
                b.sus_reasons[tp.id] = str(reasons[pname]).strip()[:90]
            if dval >= 28.0:
                m.setdefault("accused_ids", set()).add(tp.id)
                m.setdefault("last_accuser_by_target", {})[tp.id] = (bot.id, b.sus_reasons.get(tp.id, "sus in chat"))
                m["active_push"] = {
                    "target_id": tp.id,
                    "target_name": tp.name if zh else tp.name.lower(),
                    "by_id": bot.id,
                    "by_name": bot.name if zh else bot.name.lower(),
                    "reason": b.sus_reasons.get(tp.id, ""),
                }

    # 2. Vouches / clears
    vouch_list = item.get("vouch")
    if isinstance(vouch_list, list):
        for pname in vouch_list:
            tp = _find_player(pname)
            if tp and tp.id != bot.id and tp.alive:
                b.vouched_for.add(tp.id)
                b.meeting_vouched_pids.add(tp.id)
                b.suspicion[tp.id] = min(b.suspicion.get(tp.id, 0.0), 8.0)
                if b.meeting_vote_pledge == tp.id:
                    b.meeting_vote_pledge = None

    # 3. Vote intent & conclusion readiness (bots WAIT until there's a real conclusion before voting!)
    vi = str(item.get("vote_intent") or "").strip().lower()
    if vi and vi not in ("undecided", "none", "skip"):
        tp = _find_player(vi)
        if tp and tp.id != bot.id and tp.alive:
            b.meeting_vote_pledge = tp.id
            b.meeting_vouched_pids.discard(tp.id)
            b.suspicion[tp.id] = max(b.suspicion.get(tp.id, 0.0), 48.0)
    elif vi == "skip":
        b.meeting_vote_pledge = None

    if item.get("ready_to_vote") is True:
        b.ready_to_vote = True
        m["conclusion_votes"] = m.get("conclusion_votes", 0) + 1
    elif item.get("ready_to_vote") is False:
        b.ready_to_vote = False

    # 4. Visual task watch offer ("come watch me medbay scan!")
    wv = item.get("watch_visual")
    if isinstance(wv, dict) and bot.role == "crewmate":
        tp = _find_player(wv.get("target", ""))
        rm = str(wv.get("room", "")).strip()
        if tp and tp.alive and rm in ("MedBay", "Weapons", "Shields", "Storage"):
            b.watch_visual_job = {"target_id": tp.id, "room": rm, "task_kind": "medscan", "expires_at": 0.0}


async def generate_llm_meeting_replies(
    room_obj: Any,
    trigger_speaker: Any | None,
    trigger_text: str,
    target_bots: list[Any] | None = None,
    reply_to: dict[str, Any] | None = None,
) -> list[tuple[Any, str]]:
    """Call the active real-time LLM to produce genuine, in-character Among Us replies + deduction updates."""
    cfg = resolve_llm_config(room_obj)
    if not cfg or room_obj.phase != "meeting" or not room_obj.meeting:
        return []

    now = room_obj.now()
    m = room_obj.meeting
    zh = room_obj.config.get("lang") == "zh"

    responders = target_bots or (
        _select_responder_bots(room_obj, trigger_speaker, trigger_text, max_bots=2)
        if trigger_speaker else [p for p in room_obj.players if p.alive and p.is_bot][:2]
    )
    responders = [b for b in responders if b and b.alive and b.is_bot]
    if not responders:
        return []

    living = [f"{p.name} ({p.color})" for p in room_obj.players if p.alive]
    dead = [f"{p.name} ({p.color})" for p in room_obj.players if not p.alive]
    chat_lines = [f"{c['sender_name']}: {c['text']}" for c in (m.get("chat") or [])[-16:]]
    dossiers = [_build_bot_dossier(room_obj, bot, now) for bot in responders]

    lang_rule = (
        "只用自然随意的中文玩家口语直接回复（像真人在游戏里聊天，不要用破折号、括号备注、播报腔或格式化模板，直接回答对方的问题和观点）."
        if zh else
        "Talk like a real friend playing Among Us! Casual lowercase chat, natural length (short or detailed as needed to directly answer what the player asked). STRICTLY NO em-dashes (—), NO robotic summaries, NO generic template filler."
    )

    system_prompt = (
        "You are playing Among Us (The Skeld) in real time with a human player. Respond DIRECTLY and naturally to what they actually said!\n"
        f"{lang_rule}\n"
        "CORE RULES:\n"
        "1. NEVER cheat! Each bot ONLY knows its own private dossier + the public chat.\n"
        "2. ANSWER DIRECTLY — ZERO MISREADING: Pay careful attention to WHO is talking about WHOM and negations! "
        "For example, if player says '4 thinks im clear', player is asking 4 to confirm whether player is clear (NOT defending 4!). "
        "If player says 'it wasnt a shapeshifter', engage with why it wasn't a shapeshifter instead of repeating 'watch out for shapeshifter'.\n"
        "3. If `replying_to` is present, the player specifically replied to THAT bot's earlier message — respond directly to that thread!\n"
        "4. Crewmates deduce honestly from memory (timelines, alibi lies, elimination, shapeshifter frames, marination trust). Impostors lie smoothly and blend in.\n"
        "5. WAIT FOR CONCLUSION BEFORE VOTING: keep ready_to_vote=false while discussing; set ready_to_vote=true only when there is a real conclusion.\n"
        "6. Output STRICT JSON ONLY:\n"
        '{"responses":[{"bot":"EXACT_BOT_NAME","reply":"direct natural chat reply","sus_deltas":{"PlayerName":25},"reason":{"PlayerName":"why"},"vouch":["PlayerName"],"vote_intent":"PlayerName|skip|undecided","ready_to_vote":false,"watch_visual":null}]}'
    )

    meeting_ctx = {
        "meeting_kind": m.get("kind"),
        "reporter": m.get("reporter_name"),
        "victim": m.get("victim_name"),
        "body_room": m.get("body_room"),
        "shapeshifter_enabled": bool(room_obj.config.get("shapeshifter_enabled", True)),
        "impostor_count_setting": int(room_obj.config.get("impostor_count", 1)),
        "living_players": living,
        "dead_players": dead,
        "chat_so_far": chat_lines,
        "latest_message": f"{trigger_speaker.name}: {trigger_text}" if trigger_speaker else "(Meeting just started — reporter should report first!)",
        "replying_to": (
            {"to_bot": reply_to["sender_name"], "their_previous_message": reply_to.get("text", "")}
            if reply_to else None
        ),
        "bots_to_respond_in_order": dossiers,
    }
    user_prompt = json.dumps(meeting_ctx, ensure_ascii=False)

    try:
        raw = await asyncio.to_thread(_call_llm_sync, cfg, system_prompt, user_prompt, 800, 8.5)
        parsed = _extract_json_obj(raw)
        if not parsed:
            return []
        items = parsed.get("responses")
        if not isinstance(items, list):
            return []

        out: list[tuple[Any, str]] = []
        used_ids: set[str] = set()
        for item in items:
            if not isinstance(item, dict):
                continue
            bname = str(item.get("bot") or "").strip().lower()
            bot = next((bt for bt in responders if bt.name.lower() == bname or bt.color.lower() == bname), None)
            if not bot:
                bot = next((bt for bt in responders if bt.id not in used_ids), None)
            if not bot or bot.id in used_ids or not bot.alive:
                continue
            reply = str(item.get("reply") or "").strip()
            # Strip accidental quotes or bot-name prefixes like "Luna: ..."
            reply = re.sub(rf"^{re.escape(bot.name)}\s*[:：\-]\s*", "", reply, flags=re.IGNORECASE).strip().strip('"').strip("'")
            if not reply:
                continue
            if len(reply) > 165:
                reply = reply[:162].rstrip() + "..."
            used_ids.add(bot.id)
            _apply_llm_updates(room_obj, bot, item, zh, now)
            out.append((bot, reply))
        return out
    except Exception as exc:
        print(f"[amongus_llm error ({cfg['provider']})]: {exc}")
        return []
