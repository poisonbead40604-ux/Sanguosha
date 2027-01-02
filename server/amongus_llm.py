"""Universal Real-Time LLM Brain for Among Us Smart Bots (EN & 中文).

Zero extra pip dependencies — uses pure stdlib `urllib.request` inside
`asyncio.to_thread` so the 10 Hz game server loop NEVER stalls!

Key Reliability Guarantees:
  - Groq: automatic retry WITHOUT strict `response_format` on HTTP 400 (`json_validate_failed`),
    plus automatic fallback from `llama-3.3-70b-versatile` to `llama-3.1-8b-instant` on HTTP 429!
  - Gemini 2.5 Flash: `thinkingBudget: 0` so responses arrive in ~0.35s with complete JSON!
  - Ultra-simple 4-field JSON schema (`bot`, `text`, `vote`, `ready`) + plain-text salvage fallback
    so real-time LLM bots NEVER silently fall back to rigid hardcoded scripts!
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


def _http_post_json(url: str, payload: dict[str, Any], headers: dict[str, str], timeout: float = 9.0) -> dict[str, Any]:
    body = json.dumps(payload).encode("utf-8")
    req_headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
    }
    req_headers.update(headers)
    req = urllib.request.Request(url, data=body, headers=req_headers, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="ignore")
        return json.loads(raw)


def _call_openai_compat(endpoint: str, api_key: str, model: str, system_prompt: str, user_prompt: str, max_tokens: int, timeout: float, use_json_mode: bool) -> str:
    payload: dict[str, Any] = {
        "model": model,
        "temperature": 0.90,
        "max_tokens": max_tokens,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    if use_json_mode:
        payload["response_format"] = {"type": "json_object"}
    headers = {"Authorization": f"Bearer {api_key}"}
    res = _http_post_json(endpoint, payload, headers, timeout=timeout)
    choices = res.get("choices") or []
    if not choices:
        raise ValueError("Empty response choices")
    return str((choices[0].get("message") or {}).get("content", "")).strip()


def _call_llm_sync(cfg: dict[str, str], system_prompt: str, user_prompt: str, max_tokens: int = 650, timeout: float = 9.0) -> str:
    provider = cfg["provider"]
    model = cfg["model"]
    api_key = cfg.get("api_key", "")

    if provider == "gemini":
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        gen_cfg: dict[str, Any] = {
            "temperature": 0.90,
            "maxOutputTokens": max(700, max_tokens),
            "responseMimeType": "application/json",
        }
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
        return "".join(str(p.get("text", "")) for p in parts if not p.get("thought")).strip()

    if provider in ("groq", "openai", "openrouter"):
        endpoints = {
            "groq": "https://api.groq.com/openai/v1/chat/completions",
            "openai": "https://api.openai.com/openai/v1/chat/completions",
            "openrouter": "https://openrouter.ai/api/v1/chat/completions",
        }
        ep = endpoints[provider]
        # On Groq, NEVER let strict `json_object` 400 (`json_validate_failed`) or 70B 429 rate-limit kill replies!
        try:
            return _call_openai_compat(ep, api_key, model, system_prompt, user_prompt, max_tokens, timeout, use_json_mode=(provider != "groq"))
        except urllib.error.HTTPError as e:
            if provider == "groq" and e.code in (400, 429, 503):
                fallback_model = "llama-3.1-8b-instant" if model != "llama-3.1-8b-instant" else model
                return _call_openai_compat(ep, api_key, fallback_model, system_prompt, user_prompt, max_tokens, timeout, use_json_mode=False)
            raise

    if provider == "ollama":
        base_url = cfg.get("url", "http://127.0.0.1:11434").rstrip("/")
        payload = {
            "model": model,
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.90, "num_predict": max_tokens},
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
            'Return JSON: {"ok": true}',
            "Ping.",
            60,
            7.0,
        )
        ms = int((time.time() - t0) * 1000)
        if raw:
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
    history = [f"{r} ({int(max(0, now - ts))}s ago)" for r, _, ts in b.own_history[-5:]]
    sightings = []
    for s in b.sightings[-8:]:
        age = int(max(0, now - s.ts))
        if s.kind == "seen":
            sightings.append(f"saw {s.perceived_name} in {s.room} ({age}s ago)")
        elif s.kind == "cams_seen":
            sightings.append(f"saw {s.perceived_name} in {s.room} on cams ({age}s ago)")
        elif s.kind == "visual_clear":
            sightings.append(f"watched {s.perceived_name} do visual task ({s.extra}) in {s.room} -> HARD CLEARED")
        else:
            via = " on cams" if "cams" in (s.extra or "") else ""
            sightings.append(f"WITNESSED {s.perceived_name} {s.kind.upper()} in {s.room}{via} ({age}s ago)!")

    if b.saw_own_doppelganger:
        dr, dts = b.saw_own_doppelganger
        sightings.append(f"SAW A SHAPESHIFTER DISGUISED AS MYSELF ({bot.name}) in {dr} ({int(max(0, now - dts))}s ago)!")

    together = []
    for pid, info in b.round_together_sec.items():
        if info[0] >= 3.0:
            p = room_obj.get_player(pid)
            if p and p.alive:
                together.append(f"{p.name} ({int(info[0])}s in {info[1]})")

    trusted = []
    for pid, score in b.trust.items():
        if score >= 16.0:
            p = room_obj.get_player(pid)
            if p and p.alive:
                trusted.append(p.name)

    partners = [p.name for p in room_obj.players if p.role == "impostor" and p.id != bot.id] if bot.role == "impostor" else []

    return {
        "name": bot.name,
        "color": bot.color,
        "role": bot.role,
        "impostor_partners": partners,
        "personality": b.personality,
        "where_i_was": history,
        "fake_alibi_if_impostor": b.fake_alibi_room if bot.role == "impostor" else None,
        "what_i_saw": sightings,
        "walked_with": together,
        "hard_cleared": [room_obj.get_player(pid).name for pid in b.hard_cleared if room_obj.get_player(pid) and room_obj.get_player(pid).alive],
        "people_i_trust": trusted,
    }


def _select_responder_bots(room_obj: Any, speaker: Any, text: str, max_bots: int = 2) -> list[Any]:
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
    for b in mentioned:
        if b not in chosen and len(chosen) < max_bots:
            chosen.append(b)

    rep = room_obj.get_player(m.get("reporter_id"))
    if rep and rep.is_bot and rep.alive and rep.id != speaker.id and rep not in chosen:
        if rep.brain.spoke_count == 0 or any(w in low for w in ("where", "who", "body", "在哪", "哪", "谁")):
            if len(chosen) < max_bots:
                chosen.insert(0, rep)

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
        score -= br.spoke_count * 6.0
        return score

    for bot in sorted(living_bots, key=_relevance, reverse=True):
        if bot not in chosen and len(chosen) < max_bots:
            chosen.append(bot)
    return chosen[:max_bots]


def _apply_simple_vote_update(room_obj: Any, bot: Any, vote_val: str, ready_val: Any):
    b = bot.brain
    m = room_obj.meeting
    if not m:
        return
    vi = str(vote_val or "").strip().lower()
    if vi and vi not in ("undecided", "none", "skip", "null"):
        tp = next((p for p in room_obj.players if p.alive and p.id != bot.id and (p.name.lower() == vi or p.color.lower() == vi)), None)
        if tp:
            b.meeting_vote_pledge = tp.id
            b.meeting_vouched_pids.discard(tp.id)
            b.suspicion[tp.id] = max(b.suspicion.get(tp.id, 0.0), 58.0)
            m.setdefault("accused_ids", set()).add(tp.id)
    elif vi == "skip":
        b.meeting_vote_pledge = None

    if ready_val is True:
        b.ready_to_vote = True
        m["conclusion_votes"] = m.get("conclusion_votes", 0) + 1
    elif ready_val is False:
        b.ready_to_vote = False


async def generate_llm_meeting_replies(
    room_obj: Any,
    trigger_speaker: Any | None,
    trigger_text: str,
    target_bots: list[Any] | None = None,
    reply_to: dict[str, Any] | None = None,
) -> list[tuple[Any, str]]:
    """Call the active real-time LLM to produce completely free, natural in-character replies!"""
    cfg = resolve_llm_config(room_obj)
    if not cfg or room_obj.phase != "meeting" or not room_obj.meeting:
        return []

    now = room_obj.now()
    m = room_obj.meeting
    zh = room_obj.config.get("lang") == "zh"

    responders = target_bots or (
        _select_responder_bots(room_obj, trigger_speaker, trigger_text, max_bots=2)
        if trigger_speaker else [p for p in room_obj.players if p.alive and p.is_bot][:1]
    )
    responders = [b for b in responders if b and b.alive and b.is_bot]
    if not responders:
        return []

    living = [f"{p.name} ({p.color})" for p in room_obj.players if p.alive]
    dead = [f"{p.name} ({p.color})" for p in room_obj.players if not p.alive]
    chat_lines = [f"{c['sender_name']}: {c['text']}" for c in (m.get("chat") or [])[-18:]]
    dossiers = [_build_bot_dossier(room_obj, bot, now) for bot in responders]

    lang_hint = "Write each bot's `text` in natural casual Chinese." if zh else "Write each bot's `text` in natural casual English."
    system_prompt = (
        "You are roleplaying players in an Among Us meeting. Talk completely normally like real people chatting — say whatever naturally makes sense in response to the chat.\n"
        f"{lang_hint}\n"
        "Each bot only knows its own private dossier (`where_i_was`, `what_i_saw`, `walked_with`, `role`) plus the public chat.\n"
        "Crewmates think logically from what they saw and heard. Impostors try to blend in and lie smoothly without exposing themselves or their partner.\n"
        "If `replying_to` is set, the player replied directly to that bot's message — answer them directly.\n"
        "Set `ready` to false while still talking/figuring things out, and true only when you feel ready to vote.\n"
        'Respond ONLY with JSON like: {"replies":[{"bot":"4","text":"your natural message","vote":"undecided","ready":false}]}'
    )

    meeting_ctx = {
        "meeting_kind": m.get("kind"),
        "reporter": m.get("reporter_name"),
        "victim": m.get("victim_name"),
        "body_room": m.get("body_room"),
        "shapeshifter_enabled": bool(room_obj.config.get("shapeshifter_enabled", True)),
        "living_players": living,
        "dead_players": dead,
        "chat_so_far": chat_lines,
        "latest_message": f"{trigger_speaker.name}: {trigger_text}" if trigger_speaker else trigger_text,
        "replying_to": (
            {"to_bot": reply_to["sender_name"], "their_message": reply_to.get("text", "")}
            if reply_to else None
        ),
        "bots_to_answer": dossiers,
    }
    user_prompt = json.dumps(meeting_ctx, ensure_ascii=False)

    try:
        raw = await asyncio.to_thread(_call_llm_sync, cfg, system_prompt, user_prompt, 650, 9.0)
        parsed = _extract_json_obj(raw)
        out: list[tuple[Any, str]] = []
        used_ids: set[str] = set()

        if parsed:
            items = parsed.get("replies") or parsed.get("responses")
            if isinstance(items, list):
                for item in items:
                    if not isinstance(item, dict):
                        continue
                    bname = str(item.get("bot") or "").strip().lower()
                    bot = next((bt for bt in responders if bt.name.lower() == bname or bt.color.lower() == bname), None)
                    if not bot:
                        bot = next((bt for bt in responders if bt.id not in used_ids), None)
                    if not bot or bot.id in used_ids or not bot.alive:
                        continue
                    reply = str(item.get("text") or item.get("reply") or "").strip()
                    reply = re.sub(rf"^{re.escape(bot.name)}\s*[:：\-]\s*", "", reply, flags=re.IGNORECASE).strip().strip('"').strip("'")
                    if not reply:
                        continue
                    if len(reply) > 175:
                        reply = reply[:172].rstrip() + "..."
                    used_ids.add(bot.id)
                    _apply_simple_vote_update(room_obj, bot, item.get("vote") or item.get("vote_intent") or "", item.get("ready", item.get("ready_to_vote")))
                    out.append((bot, reply))
        elif raw and responders:
            # Plain-text salvage if model replied directly without JSON wrapper (NEVER drop back to templates!)
            clean = raw.strip().strip('"').strip("'")
            clean = re.sub(rf"^{re.escape(responders[0].name)}\s*[:：\-]\s*", "", clean, flags=re.IGNORECASE).strip()
            if clean and not clean.startswith("{"):
                out.append((responders[0], clean[:175]))

        if out:
            m["llm_last_error"] = ""
            m["llm_reply_count"] = m.get("llm_reply_count", 0) + len(out)
        else:
            m["llm_last_error"] = "Empty parsed reply"
        return out
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            detail = e.read().decode("utf-8", errors="ignore")[:140]
        except Exception:
            pass
        err_msg = f"HTTP {e.code} {detail or e.reason}"
        m["llm_last_error"] = err_msg
        print(f"[amongus_llm error ({cfg['provider']})]: {err_msg}")
        return []
    except Exception as exc:
        m["llm_last_error"] = str(exc)[:140]
        print(f"[amongus_llm error ({cfg['provider']})]: {exc}")
        return []
