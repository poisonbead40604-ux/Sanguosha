"""Standard Base Sanguosha (标准版三国杀) card definitions and deck builder."""
import random

CARD_DEFS = {
    # === BASIC CARDS (基本牌) ===
    "strike": {
        "id": "strike",
        "category": "basic",
        "name_en": "Strike",
        "name_zh": "杀",
        "desc_en": "Attack 1 opponent within your Attack Range for 1 damage. Limit 1 per turn (unless Zhang Fei or Zhuge Crossbow).",
        "desc_zh": "对攻击范围内1名对手造成1点伤害（每回合限1次，张飞或诸葛连弩除外）。",
        "icon": "⚔️",
        "needs_target": True,
    },
    "dodge": {
        "id": "dodge",
        "category": "basic",
        "name_en": "Dodge",
        "name_zh": "闪",
        "desc_en": "Played when attacked to completely block a Strike (杀) or Archery Attack (万箭齐发).",
        "desc_zh": "受到【杀】或【万箭齐发】时打出，抵消该攻击。",
        "icon": "💨",
        "needs_target": False,
    },
    "peach": {
        "id": "peach",
        "category": "basic",
        "name_en": "Peach",
        "name_zh": "桃",
        "desc_en": "Heal +1 HP on your turn, OR play it when dropping to 0 HP to save yourself from elimination.",
        "desc_zh": "出牌阶段回复1点体力；濒死（0血）时可打出保命。",
        "icon": "🍑",
        "needs_target": False,
    },

    # === SCROLL / TRICK CARDS (锦囊牌) ===
    "duel": {
        "id": "duel",
        "category": "trick",
        "name_en": "Duel",
        "name_zh": "决斗",
        "desc_en": "Target and you take turns playing Strike (杀). First player who cannot play Strike takes 1 damage. Can be cancelled by Nullification (无懈可击).",
        "desc_zh": "目标与你轮流出【杀】，先不出者受1点伤害（可用【无懈可击】抵消）。",
        "icon": "🤺",
        "needs_target": True,
    },
    "draw_two": {
        "id": "draw_two",
        "category": "trick",
        "name_en": "Ex Nihilo",
        "name_zh": "无中生有",
        "desc_en": "Immediately draw 2 cards from the deck.",
        "desc_zh": "立即从牌堆摸2张牌。",
        "icon": "✨",
        "needs_target": False,
    },
    "dismantle": {
        "id": "dismantle",
        "category": "trick",
        "name_en": "Dismantle",
        "name_zh": "过河拆桥",
        "desc_en": "Choose and discard 1 equipped Weapon, Armor, or Horse from any opponent (ignores distance).",
        "desc_zh": "无视距离，选择并弃置任意一名对手装备区的1张武器、防具或坐骑。",
        "icon": "🌉",
        "needs_target": True,
    },
    "steal": {
        "id": "steal",
        "category": "trick",
        "name_en": "Steal",
        "name_zh": "顺手牵羊",
        "desc_en": "Choose and take 1 equipped Weapon, Armor, or Horse from an opponent within Distance 1.",
        "desc_zh": "选择并拿走距离1以内对手装备区的1张武器、防具或坐骑。",
        "icon": "🐑",
        "needs_target": True,
    },
    "barbarian": {
        "id": "barbarian",
        "category": "trick",
        "name_en": "Barbarian Invasion",
        "name_zh": "南蛮入侵",
        "desc_en": "Every other player must play a Strike (杀) or Nullification (无懈可击), otherwise they take 1 damage.",
        "desc_zh": "所有其他玩家须打出【杀】或【无懈可击】，否则受到1点伤害。",
        "icon": "🐘",
        "needs_target": False,
    },
    "archery": {
        "id": "archery",
        "category": "trick",
        "name_en": "Archery Attack",
        "name_zh": "万箭齐发",
        "desc_en": "Every other player must play a Dodge (闪) or Nullification (无懈可击), otherwise they take 1 damage.",
        "desc_zh": "所有其他玩家须打出【闪】或【无懈可击】，否则受到1点伤害。",
        "icon": "🏹",
        "needs_target": False,
    },
    "peach_garden": {
        "id": "peach_garden",
        "category": "trick",
        "name_en": "Peach Garden",
        "name_zh": "桃园结义",
        "desc_en": "Every injured player on the board heals +1 HP.",
        "desc_zh": "全场所有已受伤的玩家各回复1点体力。",
        "icon": "🌸",
        "needs_target": False,
    },
    "nullification": {
        "id": "nullification",
        "category": "trick",
        "name_en": "Nullification",
        "name_zh": "无懈可击",
        "desc_en": "Played in response to cancel any Trick card targeting you (Duel, Steal, Dismantle, Barbarian, Archery).",
        "desc_zh": "抵消一张对你生效的锦囊牌（决斗、顺手牵羊、过河拆桥、南蛮入侵、万箭齐发）。",
        "icon": "🛡️",
        "needs_target": False,
    },
    "indulgence": {
        "id": "indulgence",
        "category": "trick",
        "name_en": "Indulgence",
        "name_zh": "乐不思蜀",
        "desc_en": "Placed on an opponent. At the start of their next turn they flip a card: if NOT Heart (♥), their Play Phase is skipped!",
        "desc_zh": "置于目标判定区。下回合判定若不为红桃（♥），则跳过其出牌阶段！",
        "icon": "🎭",
        "needs_target": True,
    },

    # === STANDARD EQUIPMENT CARDS (装备牌) ===
    "crossbow": {
        "id": "crossbow",
        "category": "equip",
        "slot": "weapon",
        "range": 1,
        "name_en": "Zhuge Crossbow",
        "name_zh": "诸葛连弩",
        "desc_en": "Weapon (Range 1): You may play unlimited Strikes (杀) during your turn.",
        "desc_zh": "武器（距离1）：出牌阶段可使用任意张【杀】。",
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
        "desc_en": "Weapon (Range 3): Whenever your Strike is Dodged (or blocked by Eight Trigrams), you immediately get a FREE follow-up Strike on the same target (no card spent, repeatable!).",
        "desc_zh": "武器（距离3）：你的【杀】被【闪】或【八卦阵】抵消时，可立即免费对同一目标追加一次【杀】（不消耗手牌，可连续触发！）。",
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
        "desc_en": "Weapon (Range 4): Longest reach on the board. If Strike is your last hand card, it deals +1 bonus damage.",
        "desc_zh": "武器（距离4）：最远攻击范围；打出最后一张手牌【杀】时伤害+1。",
        "icon": "🔱",
        "needs_target": False,
    },
    "bagua": {
        "id": "bagua",
        "category": "equip",
        "slot": "armor",
        "name_en": "Eight Trigrams",
        "name_zh": "八卦阵",
        "desc_en": "Armor: When attacked by Strike or Archery Attack, you may choose to flip a judgment card — Red (♥/♦) automatically Dodges!",
        "desc_zh": "防具：需要出【闪】时可选择进行判定，红色（♥/♦）视为打出【闪】。",
        "icon": "☯️",
        "needs_target": False,
    },
    "plus_horse": {
        "id": "plus_horse",
        "category": "equip",
        "slot": "plus_horse",
        "name_en": "+1 Horse (Jueying)",
        "name_zh": "+1马 绝影",
        "desc_en": "Defensive Horse: Opponents' distance to reach you is increased by +1.",
        "desc_zh": "防御坐骑：其他玩家计算与你的距离+1（更难打到你）。",
        "icon": "🐴",
        "needs_target": False,
    },
    "minus_horse": {
        "id": "minus_horse",
        "category": "equip",
        "slot": "minus_horse",
        "name_en": "-1 Horse (Red Hare)",
        "name_zh": "-1马 赤兔",
        "desc_en": "Offensive Horse: Your distance to reach all opponents is reduced by -1.",
        "desc_zh": "进攻坐骑：你计算与其他玩家的距离-1（更容易打到别人）。",
        "icon": "🐎",
        "needs_target": False,
    },
}

SUITS = ["♠", "♥", "♣", "♦"]
RED_SUITS = {"♥", "♦"}
RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]


def build_deck() -> list[dict]:
    """Build a pure Standard Base Sanguosha deck (no expansion cards)."""
    composition = [
        ("strike", 30),
        ("dodge", 16),
        ("peach", 10),
        ("duel", 4),
        ("draw_two", 5),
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
        ("plus_horse", 3),
        ("minus_horse", 3),
    ]
    deck = []
    uid = 1
    for card_id, count in composition:
        base = CARD_DEFS[card_id]
        for i in range(count):
            suit = SUITS[(uid + i) % 4]
            if card_id in ("peach", "dodge") and i % 3 != 0:
                suit = "♥" if i % 2 == 0 else "♦"
            elif card_id == "strike" and i % 3 != 0:
                suit = "♠" if i % 2 == 0 else "♣"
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
