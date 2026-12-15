"""AI Bot decision logic for Sanguosha (三国杀) Auction Edition."""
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

    # Bot values general around its hidden_reserve (+/- 2G) on the 30G scale
    base_val = star.get("hidden_reserve", 5)
    eager = 1 if len(bot.squad) < 5 else -2
    valuation = max(2, base_val + eager + random.randint(-1, 2))

    if min_bid <= max_allowed and min_bid <= valuation:
        bid_amt = min(max_allowed, min_bid + (1 if auc["current_bid"] == 0 and random.random() < 0.5 else 0))
        room.place_bid(bot.id, bid_amt)
        return True
    else:
        room.pass_auction(bot.id)
        return True


def _bot_respond(room: Room, bot: Player) -> bool:
    pend = room.pending
    ptype = pend["type"]

    if ptype == "dodge":
        c = next((x for x in bot.hand if room._can_play_as_dodge(bot, x)), None)
        room.respond(bot.id, c["uid"] if c else None)
        return True

    if ptype == "trick_nullify":
        nullify = next((c for c in bot.hand if c["id"] == "nullification"), None)
        room.respond(bot.id, nullify["uid"] if nullify else None)
        return True

    if ptype == "duel":
        strike = next((c for c in bot.hand if c["id"] in ("strike", "fire_strike")), None)
        room.respond(bot.id, strike["uid"] if strike else None)
        return True

    if ptype == "barbarian":
        card = next((c for c in bot.hand if c["id"] in ("strike", "fire_strike", "nullification")), None)
        room.respond(bot.id, card["uid"] if card else None)
        return True

    if ptype == "archery":
        card = next((c for c in bot.hand if c["id"] == "nullification" or room._can_play_as_dodge(bot, c)), None)
        room.respond(bot.id, card["uid"] if card else None)
        return True

    if ptype == "dying":
        save = next((c for c in bot.hand if c["id"] in ("peach", "wine") or (bot.has_skill("qingnang") and c["is_red"])), None)
        room.respond(bot.id, save["uid"] if save else None)
        return True

    room.respond(bot.id, None)
    return True


def _bot_discard(room: Room, bot: Player) -> bool:
    need = len(bot.hand) - bot.hand_limit()
    if need <= 0:
        return False
    priority = {"peach": 5, "dodge": 4, "nullification": 4, "strike": 3, "fire_strike": 3, "wine": 2}
    ordered = sorted(bot.hand, key=lambda c: priority.get(c["id"], 1))
    uids = [c["uid"] for c in ordered[:need]]
    room.discard_cards(bot.id, uids)
    return True


def _bot_play(room: Room, bot: Player) -> bool:
    enemies = [p for p in room.alive_players() if p.id != bot.id]
    if not enemies:
        room.end_play_phase(bot.id)
        return True
    weakest = min(enemies, key=lambda e: e.hp)

    # 1. Free active skills (Zhuge Liang, Zhen Ji, Zhang Liao)
    for star in bot.squad:
        if star["id"] in bot.skills_used:
            continue
        eff = star["skill_id"]
        if eff in ("guanxing", "luoshen"):
            if room.use_skill(bot.id, star["id"]) is None:
                return True
        if eff == "tuxi":
            with_cards = [e for e in enemies if e.hand]
            if with_cards and room.use_skill(bot.id, star["id"], target_id=with_cards[0].id) is None:
                return True
        if eff == "qingnang" and bot.hp < bot.max_hp and len(bot.hand) >= 2:
            if room.use_skill(bot.id, star["id"], card_uids=[bot.hand[0]["uid"]]) is None:
                return True

    # 2. Heal with Peach if injured
    if bot.hp < bot.max_hp:
        peach = next((c for c in bot.hand if c["id"] == "peach"), None)
        if peach:
            room.play_card(bot.id, peach["uid"])
            return True

    # 3. Draw Two / Peach Garden / Equipment
    for c in list(bot.hand):
        if c["id"] == "draw_two":
            room.play_card(bot.id, c["uid"])
            return True
        if c["id"] == "peach_garden" and bot.hp < bot.max_hp:
            room.play_card(bot.id, c["uid"])
            return True
        if c["category"] == "equip" and not bot.equipment[c["slot"]]:
            room.play_card(bot.id, c["uid"])
            return True

    # 4. Trick cards
    for c in list(bot.hand):
        cid = c["id"]
        if cid in ("barbarian", "archery"):
            room.play_card(bot.id, c["uid"])
            return True
        if cid == "indulgence":
            t = next((e for e in enemies if not e.has_skill("lianying") and not any(j["id"] == "indulgence" for j in e.judgments)), None)
            if t and room.play_card(bot.id, c["uid"], t.id) is None:
                return True
        if cid == "steal":
            t = next((e for e in enemies if not e.has_skill("lianying") and (e.hand or any(e.equipment.values())) and (bot.has_skill("jizhi") or room.distance(bot, e) <= 1)), None)
            if t and room.play_card(bot.id, c["uid"], t.id) is None:
                return True
        if cid == "dismantle":
            t = next((e for e in enemies if e.hand or any(e.equipment.values())), None)
            if t and room.play_card(bot.id, c["uid"], t.id) is None:
                return True
        if cid == "duel" and sum(1 for x in bot.hand if x["id"] in ("strike", "fire_strike")) >= 1:
            t = next((e for e in enemies if not (e.has_skill("guanxing") and len(e.hand) == 0)), None)
            if t and room.play_card(bot.id, c["uid"], t.id) is None:
                return True

    # 5. Wine + Strike
    in_range = [e for e in enemies if room.distance(bot, e) <= bot.attack_range() and not (e.has_skill("guanxing") and len(e.hand) == 0)]
    has_strike = next((c for c in bot.hand if c["id"] in ("strike", "fire_strike")), None)
    if in_range and has_strike and bot.strikes_used < bot.strike_limit():
        if not bot.wine_active:
            wine = next((c for c in bot.hand if c["id"] == "wine"), None)
            if wine:
                room.play_card(bot.id, wine["uid"])
                return True
        target = min(in_range, key=lambda e: e.hp)
        if room.play_card(bot.id, has_strike["uid"], target.id) is None:
            return True

    room.end_play_phase(bot.id)
    return True
