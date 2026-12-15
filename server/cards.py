"""Sanguosha card definitions and deck builder for Pitch Kill (足球杀)."""
import random

CARD_DEFS = {
    # Basic cards
    "strike": {
        "id": "strike",
        "category": "basic",
        "name_en": "Strike",
        "name_zh": "杀",
        "desc_en": "Deal 1 damage to a target within Attack Range (1/turn).",
        "desc_zh": "对攻击范围内的一名对手造成1点伤害（每回合限1次）。",
        "icon": "⚔️",
        "needs_target": True,
    },
    "fire_strike": {
        "id": "fire_strike",
        "category": "basic",
        "name_en": "Fire Strike",
        "name_zh": "火杀",
        "desc_en": "Deal 1 fire damage to a target within Attack Range.",
        "desc_zh": "对攻击范围内的一名对手造成1点火焰伤害。",
        "icon": "🔥",
        "needs_target": True,
    },
    "dodge": {
        "id": "dodge",
        "category": "basic",
        "name_en": "Dodge",
        "name_zh": "闪",
        "desc_en": "Played in response to negate a Strike or Archery Attack.",
        "desc_zh": "响应【杀】或【万箭齐发】，抵消其效果。",
        "icon": "💨",
        "needs_target": False,
    },
    "peach": {
        "id": "peach",
        "category": "basic",
        "name_en": "Peach",
        "name_zh": "桃",
        "desc_en": "Restore +1 HP (or save yourself when dying).",
        "desc_zh": "回复1点体力（濒死时可自救）。",
        "icon": "🍑",
        "needs_target": False,
    },
    "wine": {
        "id": "wine",
        "category": "basic",
        "name_en": "Wine",
        "name_zh": "酒",
        "desc_en": "Your next Strike this turn deals +1 damage (or save at 0 HP).",
        "desc_zh": "本回合下一张【杀】伤害+1（濒死时可自救）。",
        "icon": "🍶",
        "needs_target": False,
    },

    # Trick / Scroll cards
    "duel": {
        "id": "duel",
        "category": "trick",
        "name_en": "Duel",
        "name_zh": "决斗",
        "desc_en": "Target and you alternate playing Strike; first unable takes 1 dmg.",
        "desc_zh": "目标与你轮流出【杀】，先不出者受1点伤害。",
        "icon": "🤺",
        "needs_target": True,
    },
    "draw_two": {
        "id": "draw_two",
        "category": "trick",
        "name_en": "Ex Nihilo",
        "name_zh": "无中生有",
        "desc_en": "Draw 2 cards immediately.",
        "desc_zh": "立即摸2张牌。",
        "icon": "✨",
        "needs_target": False,
    },
    "dismantle": {
        "id": "dismantle",
        "category": "trick",
        "name_en": "Dismantle",
        "name_zh": "过河拆桥",
        "desc_en": "Discard 1 random card or equipment from any opponent.",
        "desc_zh": "弃置任意一名对手的1张牌（手牌或装备）。",
        "icon": "🌉",
        "needs_target": True,
    },
    "steal": {
        "id": "steal",
        "category": "trick",
        "name_en": "Steal",
        "name_zh": "顺手牵羊",
        "desc_en": "Take 1 card from an opponent within distance 1.",
        "desc_zh": "获得距离1以内对手的1张牌。",
        "icon": "🐑",
        "needs_target": True,
    },
    "barbarian": {
        "id": "barbarian",
        "category": "trick",
        "name_en": "Barbarian Invasion",
        "name_zh": "南蛮入侵",
        "desc_en": "All other players must play a Strike or take 1 damage.",
        "desc_zh": "所有其他角色须打出一张【杀】，否则受1点伤害。",
        "icon": "🐘",
        "needs_target": False,
    },
    "archery": {
        "id": "archery",
        "category": "trick",
        "name_en": "Archery Attack",
        "name_zh": "万箭齐发",
        "desc_en": "All other players must play a Dodge or take 1 damage.",
        "desc_zh": "所有其他角色须打出一张【闪】，否则受1点伤害。",
        "icon": "🏹",
        "needs_target": False,
    },
    "peach_garden": {
        "id": "peach_garden",
        "category": "trick",
        "name_en": "Peach Garden",
        "name_zh": "桃园结义",
        "desc_en": "All injured players restore +1 HP.",
        "desc_zh": "所有已受伤的角色各回复1点体力。",
        "icon": "🌸",
        "needs_target": False,
    },
    "nullification": {
        "id": "nullification",
        "category": "trick",
        "name_en": "Nullification",
        "name_zh": "无懈可击",
        "desc_en": "Played in response to cancel a Trick card targeting you.",
        "desc_zh": "抵消一张对你生效的锦囊牌。",
        "icon": "🛡️",
        "needs_target": False,
    },
    "indulgence": {
        "id": "indulgence",
        "category": "trick",
        "name_en": "Indulgence",
        "name_zh": "乐不思蜀",
        "desc_en": "Target skips Play Phase next turn unless Judgment is ♥ Heart.",
        "desc_zh": "目标下回合判定若不为红桃，跳过出牌阶段。",
        "icon": "🎭",
        "needs_target": True,
    },

    # Equipment cards
    "crossbow": {
        "id": "crossbow",
        "category": "equip",
        "slot": "weapon",
        "range": 1,
        "name_en": "Zhuge Crossbow",
        "name_zh": "诸葛连弩",
        "desc_en": "Weapon (Range 1): Unlimited Strikes per turn!",
        "desc_zh": "武器（距离1）：出牌阶段可使用任意张【杀】！",
        "icon": "🏹",
        "needs_target": False,
    },
    "blade": {
        "id": "blade",
        "category": "equip",
        "slot": "weapon",
        "range": 3,
        "name_en": "Green Dragon Blade",
        "name_zh": "青龙偃月刀",
        "desc_en": "Weapon (Range 3): Extended reach.",
        "desc_zh": "武器（距离3）：超远攻击距离。",
        "icon": "🗡️",
        "needs_target": False,
    },
    "halberd": {
        "id": "halberd",
        "category": "equip",
        "slot": "weapon",
        "range": 4,
        "name_en": "Sky Piercer",
        "name_zh": "方天画戟",
        "desc_en": "Weapon (Range 4): Longest attack range in the game.",
        "desc_zh": "武器（距离4）：全场最远攻击距离。",
        "icon": "🔱",
        "needs_target": False,
    },
    "bagua": {
        "id": "bagua",
        "category": "equip",
        "slot": "armor",
        "name_en": "Eight Trigrams",
        "name_zh": "八卦阵",
        "desc_en": "Armor: When needing Dodge, flip judgment — Red = auto Dodge!",
        "desc_zh": "防具：需要出【闪】时进行判定，红色视为打出【闪】。",
        "icon": "☯️",
        "needs_target": False,
    },
    "silver_lion": {
        "id": "silver_lion",
        "category": "equip",
        "slot": "armor",
        "name_en": "Silver Lion",
        "name_zh": "白银狮子",
        "desc_en": "Armor: Max 1 damage taken per hit; heal +1 HP if removed.",
        "desc_zh": "防具：每次最多受1点伤害；失去此装备时回复1点体力。",
        "icon": "🦁",
        "needs_target": False,
    },
    "plus_horse": {
        "id": "plus_horse",
        "category": "equip",
        "slot": "plus_horse",
        "name_en": "+1 Horse (Jueying)",
        "name_zh": "+1马 绝影",
        "desc_en": "Defensive Horse: Opponents' distance to you +1.",
        "desc_zh": "防御坐骑：其他角色计算与你的距离+1。",
        "icon": "🐴",
        "needs_target": False,
    },
    "minus_horse": {
        "id": "minus_horse",
        "category": "equip",
        "slot": "minus_horse",
        "name_en": "-1 Horse (Red Hare)",
        "name_zh": "-1马 赤兔",
        "desc_en": "Offensive Horse: Your distance to opponents -1.",
        "desc_zh": "进攻坐骑：你计算与其他角色的距离-1。",
        "icon": "🐎",
        "needs_target": False,
    },
}

SUITS = ["♠", "♥", "♣", "♦"]
RED_SUITS = {"♥", "♦"}
RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]


def build_deck() -> list[dict]:
    """Build a balanced 108-card Sanguosha deck."""
    composition = [
        ("strike", 24),
        ("fire_strike", 6),
        ("dodge", 18),
        ("peach", 10),
        ("wine", 6),
        ("duel", 4),
        ("draw_two", 6),
        ("dismantle", 6),
        ("steal", 5),
        ("barbarian", 3),
        ("archery", 2),
        ("peach_garden", 2),
        ("nullification", 4),
        ("indulgence", 3),
        ("crossbow", 2),
        ("blade", 2),
        ("halberd", 1),
        ("bagua", 2),
        ("silver_lion", 1),
        ("plus_horse", 2),
        ("minus_horse", 2),
    ]
    deck = []
    uid = 1
    for card_id, count in composition:
        base = CARD_DEFS[card_id]
        for i in range(count):
            suit = SUITS[(uid + i) % 4]
            # Make Peach & Dodge lean red, Strike lean black like real Sanguosha
            if card_id in ("peach", "dodge") and i % 3 != 0:
                suit = "♥" if i % 2 == 0 else "♦"
            elif card_id == "strike" and i % 3 != 0:
                suit = "♠" if i % 2 == 0 else "♣"
            elif card_id == "fire_strike":
                suit = "♥" if i % 2 == 0 else "♦"
            rank = RANKS[(uid * 3 + i) % len(RANKS)]
            deck.append({
                "uid": f"c{uid}",
                "id": card_id,
                "suit": suit,
                "rank": rank,
                "is_red": suit in RED_SUITS,
                **base,
            })
            uid += 1
    random.shuffle(deck)
    return deck
