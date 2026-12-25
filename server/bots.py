"""Balanced, human-paced AI Bot logic for Sanguosha (三国杀)."""
from __future__ import annotations

import random
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from server.engine import Room, Player


def run_bot_step(room: Room) -> bool:
    if room.phase in ("auction", "transfer") and room.auction:
        if room.phase == "transfer" and room.transfer_stage != "auction":
            return False
        return _bot_auction_step(room)

    if room.phase == "battle":
        if room.pending:
            resp = room.get_player(room.pending["responder_id"])
            if resp and resp.is_bot:
                return _bot_respond(room, resp)
            return False

        cur = room.current_player()
        if not cur or not cur.is_bot:
            return False

        if room.turn_phase == "draw":
            with_cards = [p.id for p in room.alive_players() if p.id != cur.id and len(p.hand) > 0]
            if cur.has_skill("tuxi") and len(with_cards) >= 2 and random.random() < 0.6:
                room.choose_draw(cur.id, "tuxi", with_cards[:2])
            else:
                room.choose_draw(cur.id, "normal")
            return True
        if room.turn_phase == "discard":
            return _bot_discard(room, cur)
        if room.turn_phase == "play":
            return _bot_play(room, cur)

    return False


def _bot_auction_step(room: Room) -> bool:
    auc = room.auction
    bid_turn_id = auc.get("bid_turn_id")
    bot = room.get_player(bid_turn_id)
    if not bot or not bot.is_bot:
        return False

    star = auc["player"]
    min_bid = 1 if auc["current_bid"] == 0 else auc["current_bid"] + 1
    max_allowed = bot.max_allowed_bid()

    # Fair, modest bot bidding: once a bot has 2-3 generals it mostly passes so humans can draft freely
    if len(bot.squad) >= 3:
        room.pass_auction(bot.id)
        return True

    base_val = star.get("hidden_reserve", 5)
    cap = max(2, base_val - (1 if len(bot.squad) >= 2 else 0) + random.randint(-1, 1))

    if min_bid <= max_allowed and min_bid <= cap:
        room.place_bid(bot.id, min_bid)
        return True
    else:
        room.pass_auction(bot.id)
        return True


def _bot_respond(room: Room, bot: Player) -> bool:
    pend = room.pending
    ptype = pend["type"]

    if ptype == "kill_capture":
        room.respond(bot.id, None)
        return True

    if ptype == "ganglie_choice":
        if len(bot.hand) >= 3 and bot.hp <= 4:
            room.respond(bot.id, discard_uids=[bot.hand[0]["uid"], bot.hand[1]["uid"]])
        else:
            room.respond(bot.id, None)
        return True

    if ptype == "blade_followup":
        if random.random() < 0.55:
            room.respond(bot.id, "__free_blade_strike__")
        else:
            room.respond(bot.id, None)
        return True

    if ptype == "dodge":
        if pend.get("can_bagua"):
            room.respond(bot.id, use_bagua=True)
            return True
        c = next((x for x in bot.hand if room._can_play_as_dodge(bot, x)), None)
        room.respond(bot.id, c["uid"] if (c and random.random() < 0.75) else None)
        return True

    if ptype == "trick_nullify":
        nullify = next((c for c in bot.hand if c["id"] == "nullification"), None)
        room.respond(bot.id, nullify["uid"] if (nullify and random.random() < 0.65) else None)
        return True

    if ptype == "duel":
        nullify = next((c for c in bot.hand if c["id"] == "nullification"), None)
        if nullify and random.random() < 0.6:
            room.respond(bot.id, nullify["uid"])
            return True
        strike = next((c for c in bot.hand if c["id"] == "strike"), None)
        room.respond(bot.id, strike["uid"] if strike else None)
        return True

    if ptype == "barbarian":
        card = next((c for c in bot.hand if c["id"] in ("strike", "nullification")), None)
        room.respond(bot.id, card["uid"] if card else None)
        return True

    if ptype == "archery":
        if pend.get("can_bagua"):
            room.respond(bot.id, use_bagua=True)
            return True
        card = next((c for c in bot.hand if c["id"] == "nullification" or room._can_play_as_dodge(bot, c)), None)
        room.respond(bot.id, card["uid"] if card else None)
        return True

    if ptype == "dying":
        save = next((c for c in bot.hand if c["id"] == "peach" or (bot.has_skill("qingnang") and c["is_red"])), None)
        room.respond(bot.id, save["uid"] if save else None)
        return True

    room.respond(bot.id, None)
    return True


def _bot_discard(room: Room, bot: Player) -> bool:
    need = len(bot.hand) - bot.hand_limit()
    if need <= 0:
        return False
    priority = {"peach": 5, "dodge": 4, "nullification": 4, "strike": 3, "fire_strike": 3}
    ordered = sorted(bot.hand, key=lambda c: priority.get(c["id"], 1))
    uids = [c["uid"] for c in ordered[:need]]
    room.discard_cards(bot.id, uids)
    return True


def _bot_play(room: Room, bot: Player) -> bool:
    enemies = [p for p in room.alive_players() if p.id != bot.id]
    # Role-aware bot targeting so Loyalist protects Emperor, Rebel targets Emperor, Spy balances!
    if room.roles_enabled and bot.role and len(enemies) >= 2:
        if bot.role == "loyalist":
            non_emp = [e for e in enemies if e.role != "emperor"]
            if non_emp:
                enemies = non_emp
        elif bot.role == "rebel":
            enemies.sort(key=lambda e: 0 if e.role == "emperor" else 1)
        elif bot.role == "spy":
            # Spy wants Emperor alive until 1v1!
            non_emp = [e for e in enemies if e.role != "emperor"]
            if non_emp:
                enemies = non_emp
    # Cap bots to at most 2 plays per turn so they never combo-chain 6 cards and overwhelm family players!
    if not enemies or room.bot_actions_this_turn >= 2:
        room.end_play_phase(bot.id)
        return True

    # 1. Heal with Peach if injured
    if bot.hp < bot.max_hp:
        peach = next((c for c in bot.hand if c["id"] == "peach"), None)
        if peach:
            room.bot_actions_this_turn += 1
            room.play_card(bot.id, peach["uid"])
            return True

    # 2. Modest chance to use a simple active skill (Zhuge Liang / Hua Tuo)
    if random.random() < 0.55:
        for star in bot.squad:
            if star["id"] in bot.skills_used:
                continue
            eff = star["skill_id"]
            if eff == "guanxing":
                if room.use_skill(bot.id, star["id"]) is None:
                    room.bot_actions_this_turn += 1
                    return True
            if eff == "qingnang" and bot.hp < bot.max_hp and len(bot.hand) >= 2:
                if room.use_skill(bot.id, star["id"], card_uids=[bot.hand[0]["uid"]]) is None:
                    room.bot_actions_this_turn += 1
                    return True

    # 3. Play Draw Two or equip 1 piece of gear (avoid hoarding every OP gear instantly)
    for c in list(bot.hand):
        if c["id"] == "draw_two":
            room.bot_actions_this_turn += 1
            room.play_card(bot.id, c["uid"])
            return True
        if c["category"] == "equip" and not bot.equipment[c["slot"]] and random.random() < 0.6:
            room.bot_actions_this_turn += 1
            room.play_card(bot.id, c["uid"])
            return True

    # 4. Play 1 Trick card if available
    for c in list(bot.hand):
        cid = c["id"]
        if cid in ("barbarian", "archery"):
            room.bot_actions_this_turn += 1
            room.play_card(bot.id, c["uid"])
            return True
        if cid == "indulgence":
            t = next((e for e in enemies if not e.has_skill("lianying") and not any(j["id"] == "indulgence" for j in e.judgments)), None)
            if t and room.play_card(bot.id, c["uid"], t.id) is None:
                room.bot_actions_this_turn += 1
                return True
        if cid == "steal":
            t = next((e for e in enemies if not e.has_skill("lianying") and any(e.equipment.values()) and (bot.has_skill("jizhi") or room.distance(bot, e) <= 1)), None)
            if t:
                slot = next(k for k, v in t.equipment.items() if v is not None)
                if room.play_card(bot.id, c["uid"], t.id, equip_slot=slot) is None:
                    room.bot_actions_this_turn += 1
                    return True
        if cid == "dismantle":
            t = next((e for e in enemies if any(e.equipment.values())), None)
            if t:
                slot = next(k for k, v in t.equipment.items() if v is not None)
                if room.play_card(bot.id, c["uid"], t.id, equip_slot=slot) is None:
                    room.bot_actions_this_turn += 1
                    return True

    # 5. Play at most 1 Strike per turn (no infinite-Strike spam!)
    in_range = [e for e in enemies if room.distance(bot, e) <= bot.attack_range() and not (e.has_skill("guanxing") and len(e.hand) == 0)]
    has_strike = next((c for c in bot.hand if c["id"] in ("strike", "fire_strike")), None)
    if in_range and has_strike and bot.strikes_used < 1:
        target = random.choice(in_range)
        if room.play_card(bot.id, has_strike["uid"], target.id) is None:
            room.bot_actions_this_turn += 1
            return True

    room.end_play_phase(bot.id)
    return True
