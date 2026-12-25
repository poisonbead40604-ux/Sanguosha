"""Core multiplayer Sanguosha (三国杀) Auction & Battle engine."""
from __future__ import annotations

import asyncio
import copy
import math
import random
import string
import time
from typing import Any, Callable, Awaitable

from server.cards import build_deck, CARD_DEFS
from server.roster import ROSTER, ROSTER_BY_ID
from server import db

ROLE_LABELS = {
    "emperor": ("Emperor", "主公", "👑"),
    "loyalist": ("Loyalist", "忠臣", "🛡️"),
    "rebel": ("Rebel", "反贼", "🗡️"),
    "spy": ("Spy", "内奸", "🐍"),
}

MAX_PLAYERS = 4
STARTING_BUDGET = 30
SQUAD_SIZE = 5
MAX_BENCH = 4
TRANSFER_INTERVAL_ROUNDS = 3
AUCTION_CHANCE_CURVE = [1.0, 1.0, 1.0, 0.9, 0.7, 0.5, 0.4, 0.3, 0.1, 0.1, 0.1, 0.0]
AUCTION_TURN_SECONDS = 25
RESPONSE_TIMEOUT_SECONDS = 25

DEFAULT_SHIRT_COLORS = ["#dc2626", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#ea580c"]


def gen_room_code(existing: set[str]) -> str:
    chars = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    for _ in range(100):
        code = "".join(random.choices(chars, k=4))
        if code not in existing:
            return code
    return "".join(random.choices(string.ascii_uppercase, k=5))


def gen_id(prefix: str = "p") -> str:
    return f"{prefix}_{''.join(random.choices(string.ascii_lowercase + string.digits, k=8))}"


class Player:
    def __init__(
        self,
        pid: str,
        name: str,
        is_bot: bool = False,
        gender: str = "male",
        shirt_color: str = "#2563eb",
        user_id: int | None = None,
        wins: int = 0,
    ):
        self.id = pid
        self.token = gen_id("tok")
        self.name = name
        self.is_bot = is_bot
        self.connected = is_bot
        self.disconnected_at: float | None = None
        self.gender = gender if gender in ("male", "female", "neutral") else "male"
        self.shirt_color = shirt_color or "#2563eb"
        self.role: str | None = None  # emperor | loyalist | rebel | spy
        self.role_revealed: bool = False
        self.user_id = user_id
        self.wins = wins

        self.budget = STARTING_BUDGET
        self.squad: list[dict] = []  # up to 5 active generals
        self.bench: list[dict] = []  # up to 2 reserve generals

        self.hp = 0
        self.max_hp = 0
        self.alive = True

        self.hand: list[dict] = []
        self.equipment: dict[str, dict | None] = {
            "weapon": None,
            "armor": None,
            "plus_horse": None,
            "minus_horse": None,
        }
        self.judgments: list[dict] = []

        # Per-turn flags
        self.strikes_used = 0
        self.wine_active = False
        self.luoyi_active = False
        self.skills_used: set[str] = set()  # roster ids used this turn
        self.sub_used = False
        self.last_sub: dict | None = None
        self.listed_generals: dict[str, int] = {}  # {roster_id: asking_price}
        self.ready_transfer = False

    def has_skill(self, skill_id: str) -> bool:
        return any(p["skill_id"] == skill_id for p in self.squad)

    def ensure_general_hps(self):
        for s in self.squad:
            if "cur_hp" not in s:
                s["cur_hp"] = s["hp"]
        for s in self.bench:
            if "cur_hp" not in s:
                s["cur_hp"] = s["hp"]

    def recalc_max_hp(self, heal_delta: bool = False):
        self.ensure_general_hps()
        self.max_hp = sum(p["hp"] for p in self.squad)
        self.hp = sum(p["cur_hp"] for p in self.squad)

    def heal_hp(self, amount: int = 1):
        self.ensure_general_hps()
        rem = amount
        for s in self.squad:
            if rem <= 0:
                break
            missing = s["hp"] - s["cur_hp"]
            if missing > 0:
                add = min(missing, rem)
                s["cur_hp"] += add
                rem -= add
        self.recalc_max_hp()

    def hand_limit(self) -> int:
        # Classic 4-card max hand limit (or current HP if below 4)
        return max(1, min(4, self.hp))

    def attack_range(self) -> int:
        if self.equipment["weapon"]:
            return self.equipment["weapon"].get("range", 1)
        return 1

    def strike_limit(self) -> int:
        if self.has_skill("paoxiao"):
            return 99
        if self.equipment["weapon"] and self.equipment["weapon"]["id"] == "crossbow":
            return 99
        return 1

    def reset_turn_flags(self):
        self.strikes_used = 0
        self.wine_active = False
        self.luoyi_active = False
        self.skills_used = set()
        self.sub_used = False
        self.last_sub = None

    def max_allowed_bid(self) -> int:
        total_club = len(self.squad) + len(self.bench)
        if total_club >= SQUAD_SIZE + MAX_BENCH:
            return 0
        # Flexible squad size (1-5): players can spend their full budget however they like!
        return self.budget

    def serialize(self, viewer_id: str | None = None, reveal_all: bool = False) -> dict:
        is_self = viewer_id == self.id
        can_see_role = is_self or reveal_all or self.role == "emperor" or self.role_revealed
        visible_role = self.role if can_see_role else ("hidden" if self.role else None)
        return {
            "id": self.id,
            "name": self.name,
            "is_bot": self.is_bot,
            "connected": self.connected,
            "gender": self.gender,
            "shirt_color": self.shirt_color,
            "role": visible_role,
            "role_revealed": bool(self.role and (reveal_all or self.role == "emperor" or self.role_revealed)),
            "user_id": self.user_id,
            "wins": self.wins,
            "budget": self.budget,
            "squad": self.squad,
            "bench": self.bench,
            "hp": self.hp,
            "max_hp": self.max_hp,
            "alive": self.alive,
            "hand_count": len(self.hand),
            "hand": self.hand if is_self else [],
            "hand_limit": self.hand_limit(),
            "attack_range": self.attack_range(),
            "equipment": self.equipment,
            "judgments": self.judgments,
            "strikes_used": self.strikes_used,
            "strike_limit": self.strike_limit(),
            "wine_active": self.wine_active,
            "luoyi_active": self.luoyi_active,
            "skills_used": list(self.skills_used),
            "sub_used": self.sub_used,
            "can_undo_sub": bool(self.last_sub),
            "listed_generals": dict(self.listed_generals),
            "max_bid": self.max_allowed_bid(),
            "ready_transfer": self.ready_transfer,
            "has_longdan": self.has_skill("longdan"),
            "has_luoshen": self.has_skill("luoshen"),
            "has_qingnang": self.has_skill("qingnang"),
        }


class Room:
    def __init__(self, code: str, on_state_change: Callable[[Room], Awaitable[None]]):
        self.code = code
        self.on_state_change = on_state_change
        self.host_id: str | None = None
        self.roles_enabled: bool = True
        self.winning_role: str | None = None
        self.winner_ids: list[str] = []
        self.phase = "lobby"  # lobby | auction | battle | transfer | gameover
        self.players: list[Player] = []
        self.deck: list[dict] = []
        self.discard_pile: list[dict] = []
        self.free_agents: list[dict] = []
        self.dead_generals: set[str] = set()
        self.trades: list[dict[str, Any]] = []
        self.pending_transfers: list[dict[str, Any]] = []  # agreed deals that settle at the next Transfer Window!
        self._trade_cooldowns: dict[tuple[str, str], float] = {}
        self._trade_seq: int = 0
        self._queued_capture: dict[str, Any] | None = None
        self.transfer_checks: int = 0
        self.logs: list[dict] = []
        self.winner_id: str | None = None

        self.auction: dict[str, Any] = {}
        self.last_sale: dict[str, Any] | None = None
        self.first_bidder_counter: int = 0
        self.transfer_stage: str = "sell"  # sell | auction
        self.transfer_ends_at: float = 0.0

        self.round_num = 1
        self.turn_idx = 0
        self.turn_phase = "draw"  # draw | play | discard | waiting_response
        self.pending: dict[str, Any] | None = None
        self.last_played: dict[str, Any] | None = None
        self.card_history: list[dict[str, Any]] = []
        self.chat_messages: list[dict[str, Any]] = []
        self._chat_seq: int = 0
        self._pending_seq: int = 0
        self.events: list[dict[str, Any]] = []
        self._event_seq: int = 0
        self.bot_actions_this_turn: int = 0
        self._skip_play_after_draw: bool = False

        self._lock = asyncio.Lock()
        self._task: asyncio.Task | None = None
        self._bot_next_action_at: float = 0.0

    def start_loop(self):
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._tick_loop())

    def stop_loop(self):
        if self._task and not self._task.done():
            self._task.cancel()

    def log(self, en: str, zh: str, kind: str = "info"):
        self.logs.append({
            "en": en,
            "zh": zh,
            "kind": kind,
            "ts": round(time.time(), 2),
        })
        if len(self.logs) > 45:
            self.logs = self.logs[-45:]

    def record_card_history(self, card: dict, en: str, zh: str, kind: str = "card"):
        self._event_seq += 1
        entry = {
            "seq": self._event_seq,
            "kind": kind,
            "card": card,
            "en": en,
            "zh": zh,
            "round": self.round_num,
        }
        self.card_history.append(entry)
        if len(self.card_history) > 60:
            self.card_history = self.card_history[-60:]
        self.last_played = {
            "seq": entry["seq"],
            "player": "",
            "card": card,
            "en": en,
            "zh": zh,
        }

    def add_chat(self, pid: str, text: str) -> str | None:
        p = self.get_player(pid)
        if not p:
            return "Player not found."
        msg = text.strip()[:200]
        if not msg:
            return None
        self._chat_seq += 1
        self.chat_messages.append({
            "seq": self._chat_seq,
            "player_id": p.id,
            "name": p.name,
            "color": p.shirt_color,
            "gender": p.gender,
            "text": msg,
            "ts": round(time.time(), 2),
        })
        if len(self.chat_messages) > 60:
            self.chat_messages = self.chat_messages[-60:]
        return None

    def emit_event(self, kind: str, en: str, zh: str, card: dict | None = None):
        """Emit a major game event so all clients show it and play the right sound/voice."""
        self._event_seq += 1
        evt = {
            "seq": self._event_seq,
            "kind": kind,  # card | skill | bagua | indulgence | lightning | kill | sold | blade | judgment | discard
            "en": en,
            "zh": zh,
            "card": card,
        }
        self.events.append(evt)
        if len(self.events) > 15:
            self.events = self.events[-15:]
        if card is not None:
            entry = {
                "seq": self._event_seq,
                "kind": kind,
                "card": card,
                "en": en,
                "zh": zh,
                "round": self.round_num,
            }
            self.card_history.append(entry)
            if len(self.card_history) > 60:
                self.card_history = self.card_history[-60:]
            self.last_played = {
                "seq": self._event_seq,
                "player": "",
                "card": card,
                "en": en,
                "zh": zh,
            }

    def get_player(self, pid: str | None) -> Player | None:
        if not pid:
            return None
        for p in self.players:
            if p.id == pid:
                return p
        return None

    def get_player_by_token(self, token: str) -> Player | None:
        for p in self.players:
            if p.token == token:
                return p
        return None

    def alive_players(self) -> list[Player]:
        return [p for p in self.players if p.alive]

    def current_player(self) -> Player | None:
        if not self.players or self.turn_idx >= len(self.players):
            return None
        return self.players[self.turn_idx]

    def distance(self, src: Player, dst: Player) -> int:
        if src.id == dst.id:
            return 0
        alive = self.alive_players()
        if src not in alive or dst not in alive:
            return 99
        i = alive.index(src)
        j = alive.index(dst)
        n = len(alive)
        raw = min((i - j) % n, (j - i) % n)
        d = raw
        if src.equipment["minus_horse"]:
            d -= 1
        if src.has_skill("tieqi"):  # Ma Chao Horsemanship (-1)
            d -= 1
        if dst.equipment["plus_horse"]:
            d += 1
        return max(1, d)

    def draw_cards(self, player: Player, count: int) -> list[dict]:
        drawn = []
        for _ in range(count):
            if not self.deck:
                if not self.discard_pile:
                    self.deck = build_deck()
                else:
                    self.deck = self.discard_pile[:]
                    self.discard_pile.clear()
                    random.shuffle(self.deck)
            card = self.deck.pop()
            player.hand.append(card)
            drawn.append(card)
        return drawn

    def flip_judgment(self) -> dict:
        if not self.deck:
            if not self.discard_pile:
                self.deck = build_deck()
            else:
                self.deck = self.discard_pile[:]
                self.discard_pile.clear()
                random.shuffle(self.deck)
        card = self.deck.pop()
        self.discard_pile.append(card)
        return card

    def _check_lianying(self, player: Player):
        """Lu Xun (陆逊) Linked Camps: draw 1 whenever hand becomes empty."""
        if player.alive and len(player.hand) == 0 and player.has_skill("lianying"):
            self.draw_cards(player, 1)
            self.log(
                f"{player.name}'s Lu Xun [Linked Camps] draws 1 card!",
                f"{player.name} 的陆逊发动【连营】，摸1张牌！",
                "skill",
            )

    def _on_lose_equipment(self, player: Player, eq: dict):
        if player.alive and player.has_skill("xiaoji"):
            self.draw_cards(player, 2)
            en_m = f"{player.name}'s Sun Shangxiang [Warrior Maiden] drew 2 cards!"
            zh_m = f"{player.name} 的孙尚香发动【枭姬】，摸2张牌！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("skill", en_m, zh_m)

    def remove_card_from_hand(self, player: Player, uid: str) -> dict | None:
        for idx, c in enumerate(player.hand):
            if c["uid"] == uid:
                card = player.hand.pop(idx)
                self._check_lianying(player)
                return card
        return None

    def pop_random_hand_card(self, player: Player) -> dict | None:
        if not player.hand:
            return None
        card = player.hand.pop(random.randrange(len(player.hand)))
        self._check_lianying(player)
        return card

    # ================= LOBBY =================

    def add_player(
        self,
        name: str,
        is_bot: bool = False,
        gender: str | None = None,
        shirt_color: str | None = None,
        user_id: int | None = None,
        wins: int = 0,
    ) -> Player | None:
        if self.phase != "lobby" or len(self.players) >= MAX_PLAYERS:
            return None
        used_colors = {p.shirt_color for p in self.players}
        default_color = next((c for c in DEFAULT_SHIRT_COLORS if c not in used_colors), DEFAULT_SHIRT_COLORS[len(self.players) % len(DEFAULT_SHIRT_COLORS)])
        chosen_gender = gender or (random.choice(["male", "female"]) if is_bot else "male")
        chosen_color = shirt_color or default_color
        p = Player(
            gen_id("bot" if is_bot else "p"),
            name.strip() or "Player",
            is_bot=is_bot,
            gender=chosen_gender,
            shirt_color=chosen_color,
            user_id=user_id,
            wins=wins,
        )
        self.players.append(p)
        if not self.host_id and not is_bot:
            self.host_id = p.id
        self.log(f"{p.name} joined the party.", f"{p.name} 加入了房间。", "system")
        return p

    def update_avatar(self, pid: str, gender: str | None = None, shirt_color: str | None = None) -> str | None:
        p = self.get_player(pid)
        if not p:
            return "Invalid player."
        if gender in ("male", "female", "neutral"):
            p.gender = gender
        if shirt_color and isinstance(shirt_color, str) and shirt_color.startswith("#") and len(shirt_color) == 7:
            p.shirt_color = shirt_color
        return None

    def remove_bot(self, bot_id: str) -> bool:
        if self.phase != "lobby":
            return False
        for i, p in enumerate(self.players):
            if p.id == bot_id and p.is_bot:
                self.players.pop(i)
                self.log(f"Removed bot {p.name}.", f"移除了电脑玩家 {p.name}。", "system")
                return True
        return False

    # ================= AUCTION =================

    def start_game(self, requester_id: str) -> str | None:
        if requester_id != self.host_id:
            return "Only the host can start."
        if len(self.players) < 2:
            return "Need at least 2 players."
        self.deck = build_deck()
        self.discard_pile = []
        self.free_agents = [copy.deepcopy(p) for p in ROSTER]
        random.shuffle(self.free_agents)
        self.winner_id = None
        self.winning_role = None
        self.winner_ids = []

        # Assign authentic Sanguosha Identity Roles (3p: Emperor/Rebel/Spy, 4p: +Loyalist, 2p: Emperor/Rebel)
        if self.roles_enabled:
            n = len(self.players)
            if n == 2:
                role_pool = ["emperor", "rebel"]
            elif n == 3:
                role_pool = ["emperor", "rebel", "spy"]
            else:
                role_pool = ["emperor", "loyalist", "rebel", "spy"]
            random.shuffle(role_pool)
        else:
            role_pool = [None] * len(self.players)

        emperor_player = None
        for idx, p in enumerate(self.players):
            p.role = role_pool[idx] if idx < len(role_pool) else None
            p.role_revealed = (p.role == "emperor")
            if p.role == "emperor":
                emperor_player = p
            p.budget = STARTING_BUDGET
            p.squad = []
            p.bench = []
            p.hp = 0
            p.max_hp = 0
            p.alive = True
            p.hand = []
            p.equipment = {"weapon": None, "armor": None, "plus_horse": None, "minus_horse": None}
            p.judgments = []

        self.phase = "auction"
        self.last_sale = None
        self.first_bidder_counter = 0
        if self.roles_enabled and emperor_player:
            self.log(
                f"Roles dealt! {emperor_player.name} is the Emperor (public). All other roles are secret!",
                f"身份已分配！{emperor_player.name} 是【主公】（明置），其余玩家身份保密！",
                "highlight",
            )
        self.log(
            "Auction begins! 30 each — recruit 1 to 5 generals.",
            "武将拍卖开始！每人 30 — 自由竞拍 1 至 5 名武将。",
            "highlight",
        )
        self._start_next_auction_lot(mode="initial", lot_index=0, total_lots=min(14, len(self.players) * 3 + 3))
        self.start_loop()
        return None

    def _next_bidder_id(self, after_pid: str | None = None) -> str | None:
        if not self.auction:
            return None
        alive = [p for p in self.players if p.alive]
        if not alive:
            return None
        min_next = 1 if self.auction["current_bid"] == 0 else self.auction["current_bid"] + 1
        start_idx = 0
        if after_pid:
            ids = [p.id for p in alive]
            if after_pid in ids:
                start_idx = (ids.index(after_pid) + 1) % len(alive)
        else:
            start_idx = self.first_bidder_counter % len(alive)
            self.first_bidder_counter += 1

        for offset in range(len(alive)):
            cand = alive[(start_idx + offset) % len(alive)]
            if cand.id in self.auction["passed"]:
                continue
            if cand.id == self.auction["highest_bidder"]:
                continue
            if cand.max_allowed_bid() < min_next:
                # Auto-pass players who cannot afford to outbid
                if cand.id not in self.auction["passed"]:
                    self.auction["passed"].append(cand.id)
                continue
            return cand.id
        return None

    def _start_next_auction_lot(self, mode: str, lot_index: int, total_lots: int):
        if mode == "initial" and all(len(p.squad) >= SQUAD_SIZE for p in self.players):
            self._finish_initial_auction()
            return
        if lot_index >= total_lots or not self.free_agents:
            if mode == "initial":
                self._finish_initial_auction()
            else:
                self._finish_transfer_window()
            return

        candidate = self.free_agents.pop(0)
        self.auction = {
            "mode": mode,
            "player": candidate,
            "current_bid": 0,
            "highest_bidder": None,
            "player_bids": {},
            "passed": [],
            "bid_turn_id": None,
            "ends_at": time.time() + AUCTION_TURN_SECONDS,
            "lot_index": lot_index,
            "total_lots": total_lots,
        }
        first_bidder = self._next_bidder_id(after_pid=None)
        if not first_bidder:
            self._resolve_current_lot()
            return
        self.auction["bid_turn_id"] = first_bidder
        self.auction["ends_at"] = time.time() + AUCTION_TURN_SECONDS
        self._bot_next_action_at = time.time() + 1.4

    def place_bid(self, pid: str, amount: int) -> str | None:
        if self.phase not in ("auction", "transfer") or not self.auction:
            return "No active auction."
        if self.phase == "transfer" and self.transfer_stage != "auction":
            return "Bidding hasn't started yet."
        if self.auction.get("bid_turn_id") != pid:
            return "Wait for your turn to bid."
        p = self.get_player(pid)
        if not p or not p.alive:
            return "Invalid player."
        if pid in self.auction["passed"]:
            return "You already passed on this general."

        min_bid = 1 if self.auction["current_bid"] == 0 else self.auction["current_bid"] + 1
        if amount < min_bid:
            return f"Bid must be at least {min_bid}."
        max_bid = p.max_allowed_bid()
        if amount > max_bid:
            return f"You only have {max_bid} left."

        self.auction["current_bid"] = amount
        self.auction["highest_bidder"] = pid
        self.auction["player_bids"][pid] = amount

        star = self.auction["player"]
        self.log(
            f"{p.name} bids {amount} for {star['name_en']}.",
            f"{p.name} 出价 {amount} 竞拍 {star['name_zh']}。",
            "auction",
        )
        self._advance_bid_turn(after_pid=pid)
        return None

    def pass_auction(self, pid: str) -> str | None:
        if self.phase not in ("auction", "transfer") or not self.auction:
            return "No active auction."
        if self.auction.get("bid_turn_id") != pid:
            return "Wait for your turn."
        if pid not in self.auction["passed"]:
            self.auction["passed"].append(pid)
        self._advance_bid_turn(after_pid=pid)
        return None

    def _advance_bid_turn(self, after_pid: str):
        if not self.auction:
            return
        nxt = self._next_bidder_id(after_pid=after_pid)
        if not nxt:
            self._resolve_current_lot()
        else:
            self.auction["bid_turn_id"] = nxt
            self.auction["ends_at"] = time.time() + AUCTION_TURN_SECONDS
            self._bot_next_action_at = time.time() + 1.3

    def _resolve_current_lot(self):
        if not self.auction:
            return
        star = self.auction["player"]
        winner_id = self.auction["highest_bidder"]
        bid = self.auction["current_bid"]
        mode = self.auction["mode"]
        lot_index = self.auction["lot_index"]
        total_lots = self.auction["total_lots"]

        if winner_id:
            winner = self.get_player(winner_id)
            if winner:
                # Hidden Reserve Price anti-hoarding check:
                # No starting price is shown, but if someone tries to buy below the hidden reserve,
                # they must pay at least the hidden reserve (capped at their max allowed budget).
                hidden_reserve = star.get("hidden_reserve", 4)
                reserve_triggered = False
                final_price = bid
                if bid < hidden_reserve:
                    final_price = max(bid, min(hidden_reserve, winner.max_allowed_bid()))
                    if final_price > bid:
                        reserve_triggered = True

                winner.budget -= final_price
                signed = copy.deepcopy(star)
                signed["bought_price"] = final_price
                signed["cur_hp"] = signed["hp"]
                if len(winner.squad) < SQUAD_SIZE:
                    winner.squad.append(signed)
                    if mode == "transfer":
                        winner.recalc_max_hp(heal_delta=True)
                else:
                    winner.bench.append(signed)

                if reserve_triggered:
                    en_msg = f"{winner.name} got {star['name_en']} for {final_price} (Hidden Reserve)!"
                    zh_msg = f"{winner.name} 以隐藏底价 {final_price} 获得了 {star['name_zh']}！"
                else:
                    en_msg = f"{winner.name} got {star['name_en']} for {final_price}!"
                    zh_msg = f"{winner.name} 以 {final_price} 获得了 {star['name_zh']}！"
                self.log(en_msg, zh_msg, "highlight")
                self.emit_event("sold", en_msg, zh_msg)

                self.last_sale = {
                    "unsold": False,
                    "player_name_en": star["name_en"],
                    "player_name_zh": star["name_zh"],
                    "player_badge": star["badge"],
                    "winner_name": winner.name,
                    "winner_color": winner.shirt_color,
                    "winner_gender": winner.gender,
                    "price": final_price,
                    "reserve_triggered": reserve_triggered,
                }
        else:
            self.free_agents.append(star)
            self.log(f"{star['name_en']} went unsold.", f"{star['name_zh']} 流拍。", "info")
            self.last_sale = {
                "unsold": True,
                "player_name_en": star["name_en"],
                "player_name_zh": star["name_zh"],
                "player_badge": star["badge"],
            }

        self.auction = {}
        self._start_next_auction_lot(mode=mode, lot_index=lot_index + 1, total_lots=total_lots)

    def quick_draft_finish(self, requester_id: str) -> str | None:
        if requester_id != self.host_id:
            return "Only the host can quick-fill."
        if self.phase != "auction":
            return "Not in initial auction."
        if self.auction and self.auction.get("player"):
            self.free_agents.insert(0, self.auction["player"])
            self.auction = {}
        self._finish_initial_auction()
        return None

    def _finish_initial_auction(self):
        # Flexible squad: keep whatever generals you bought (1-5).
        # Only give 1 starter general if someone finished with 0 generals!
        for p in self.players:
            if len(p.squad) == 0 and self.free_agents:
                star = self.free_agents.pop(0)
                cost = min(p.budget, star.get("hidden_reserve", 4))
                p.budget -= cost
                signed = copy.deepcopy(star)
                signed["bought_price"] = cost
                signed["cur_hp"] = signed["hp"]
                p.squad.append(signed)
            for s in p.squad:
                s["cur_hp"] = s["hp"]
            for s in p.bench:
                s["cur_hp"] = s["hp"]
            p.recalc_max_hp()
            p.alive = True
            self.draw_cards(p, 4)

        self.auction = {}
        self.last_played = None
        self.phase = "battle"
        self.round_num = 1
        # In Roles Mode, the Emperor always acts first!
        emp_idx = next((i for i, p in enumerate(self.players) if p.role == "emperor" and p.alive), 0)
        self.turn_idx = emp_idx
        self.log(
            "Auction complete! Round 1 begins!",
            "拍卖结束！第 1 轮开始！",
            "highlight",
        )
        self._start_turn()

    # ================= REINFORCEMENT / TRANSFER WINDOW =================

    def _settle_agreed_transfers(self):
        """Execute all agreed player-to-player transfer deals as the Transfer Window closes (new signings go to bench!)."""
        if not self.pending_transfers:
            return
        settled = []
        for deal in self.pending_transfers:
            src = self.get_player(deal["from_id"])
            dst = self.get_player(deal["to_id"])
            if not src or not dst or not src.alive or not dst.alive:
                continue
            loc_w, idx_w, want_star = self._find_owned_general(dst, deal["want_general_id"])
            if not want_star:
                continue
            oc = deal["offer_cash"]
            rc = deal["request_cash"]
            if oc > src.budget or rc > dst.budget:
                continue
            og = deal.get("offer_general_id")
            if og:
                loc_o, idx_o, offer_star = self._find_owned_general(src, og)
                if not offer_star:
                    continue
                (src.squad if loc_o == "squad" else src.bench).pop(idx_o)
                (dst.squad if loc_w == "squad" else dst.bench).pop(idx_w)
                src.bench.append(want_star)
                dst.bench.append(offer_star)
                if not src.squad and src.bench:
                    src.squad.append(src.bench.pop(0))
                if not dst.squad and dst.bench:
                    dst.squad.append(dst.bench.pop(0))
                src.listed_generals.pop(og, None)
                dst.listed_generals.pop(deal["want_general_id"], None)
            else:
                if len(dst.squad) + len(dst.bench) <= 1 or len(src.squad) + len(src.bench) >= SQUAD_SIZE + MAX_BENCH:
                    continue
                (dst.squad if loc_w == "squad" else dst.bench).pop(idx_w)
                if loc_w == "squad" and not dst.squad and dst.bench:
                    dst.squad.append(dst.bench.pop(0))
                src.bench.append(want_star)
                dst.listed_generals.pop(deal["want_general_id"], None)
            src.budget = src.budget - oc + rc
            dst.budget = dst.budget + oc - rc
            src.recalc_max_hp()
            dst.recalc_max_hp()
            settled.append((src.name, dst.name, want_star))
        self.pending_transfers.clear()
        for s_name, d_name, star in settled:
            en_m = f"TRANSFER WINDOW ARRIVAL! {s_name} signed {star['name_en']} from {d_name} (now on bench)!"
            zh_m = f"转会窗口到队！{s_name} 签下 {d_name} 的 {star['name_zh']}（已加入替补席）！"
            self.log(en_m, zh_m, "highlight")
            self.emit_event("sold", en_m, zh_m)

    def _start_transfer_window(self):
        self.phase = "transfer"
        self.transfer_stage = "sell"
        self.transfer_ends_at = time.time() + 25
        # Clear open mid-battle negotiations so the Transfer Window stays clean & uncluttered!
        self.trades.clear()
        for p in self.players:
            p.ready_transfer = p.is_bot or not p.alive
        self.log(
            "REINFORCEMENT AUCTION! Dismiss generals (70% refund) before bidding on 5 new generals!",
            "增援拍卖开启！可遣散武将（返还70%资金），随后拍卖 5 名新武将！",
            "highlight",
        )

    def sell_player(self, pid: str, roster_id: str, from_bench: bool = False) -> str | None:
        if self.phase != "transfer" or self.transfer_stage != "sell":
            return "You can only dismiss generals during the Reinforcement prep phase."
        p = self.get_player(pid)
        if not p or not p.alive:
            return "Invalid player."
        if len(p.squad) + len(p.bench) <= 1:
            return "You must keep at least 1 general."

        source = p.bench if from_bench else p.squad
        idx = next((i for i, s in enumerate(source) if s["id"] == roster_id), None)
        if idx is None:
            return "General not found."
        sold = source.pop(idx)
        refund = max(1, round(sold.get("bought_price", sold.get("hidden_reserve", 4)) * 0.7))
        p.budget += refund
        if not from_bench and p.bench and len(p.squad) < SQUAD_SIZE:
            p.squad.append(p.bench.pop(0))
        p.recalc_max_hp(heal_delta=False)
        self.free_agents.append(copy.deepcopy(ROSTER_BY_ID[sold["id"]]))
        self.log(
            f"{p.name} dismissed {sold['name_en']} (+{refund}).",
            f"{p.name} 遣散了 {sold['name_zh']}（+{refund}）。",
            "auction",
        )
        return None

    def set_transfer_ready(self, pid: str) -> str | None:
        if self.phase != "transfer" or self.transfer_stage != "sell":
            return "Not in prep phase."
        p = self.get_player(pid)
        if p:
            p.ready_transfer = True
        if all(pl.ready_transfer or not pl.alive for pl in self.players):
            self._begin_transfer_auction()
        return None

    def _begin_transfer_auction(self):
        self.transfer_stage = "auction"
        random.shuffle(self.free_agents)
        self._start_next_auction_lot(mode="transfer", lot_index=0, total_lots=min(5, len(self.free_agents)))

    def _finish_transfer_window(self):
        self.auction = {}
        self._settle_agreed_transfers()
        self.phase = "battle"
        self.log(
            f"Reinforcement Auction closed! Round {self.round_num} begins!",
            f"增援拍卖结束！第 {self.round_num} 轮开始！",
            "highlight",
        )
        self._start_turn()

    # ================= BATTLE TURN FLOW =================

    def _start_turn(self):
        if self._check_victory():
            return

        while not self.players[self.turn_idx].alive:
            self.turn_idx = (self.turn_idx + 1) % len(self.players)

        p = self.players[self.turn_idx]
        p.reset_turn_flags()
        self.pending = None
        self.turn_phase = "play"
        self.bot_actions_this_turn = 0

        self.log(
            f"— {p.name}'s Turn (Round {self.round_num}) —",
            f"— {p.name} 的回合（第 {self.round_num} 轮）—",
            "turn",
        )

        # 1. Judgment phase (Indulgence / 乐不思蜀)
        skip_play = False
        while p.judgments:
            jcard = p.judgments.pop(0)
            self.discard_pile.append(jcard)
            if jcard["id"] == "indulgence":
                flipped = self.flip_judgment()
                if flipped["suit"] == "♥":
                    en_m = f"{p.name} flipped {flipped['suit']}{flipped['rank']} Heart — escaped Indulgence!"
                    zh_m = f"{p.name} 判定 {flipped['suit']}{flipped['rank']}（红桃），躲过了【乐不思蜀】！"
                    self.log(en_m, zh_m, "info")
                    self.emit_event("judgment", en_m, zh_m, card=flipped)
                else:
                    skip_play = True
                    en_m = f"{p.name} was silenced by Indulgence! Turn skipped!"
                    zh_m = f"{p.name} 【乐不思蜀】生效，跳过出牌阶段！"
                    self.log(en_m, zh_m, "damage")
                    self.emit_event("indulgence", en_m, zh_m, card=jcard)

        # 2. Manual Draw Phase! Every player grabs cards manually from the physical deck
        # (or chooses Zhang Liao Sudden Strike if they own Zhang Liao).
        self._skip_play_after_draw = skip_play
        if p.is_bot:
            # Bots draw automatically on their next tick
            self.turn_phase = "draw"
            self._bot_next_action_at = time.time() + 1.2
        else:
            self.turn_phase = "draw"

    def _do_normal_draw(self, p: Player, skip_play: bool = False):
        draw_n = 2 + (1 if p.has_skill("yingzi") else 0)
        self.draw_cards(p, draw_n)
        if p.has_skill("yingzi"):
            en_m = f"{p.name} drew {draw_n} cards (Zhou Yu +1)!"
            zh_m = f"{p.name} 摸了 {draw_n} 张牌（周瑜【英姿】+1）！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("skill", en_m, zh_m)
        if skip_play:
            self._enter_discard_phase(p)
        else:
            self.turn_phase = "play"
            self._bot_next_action_at = time.time() + 0.85

    def choose_draw(self, pid: str, mode: str, target_ids: list[str] | None = None) -> str | None:
        if self.phase != "battle" or self.turn_phase != "draw":
            return "Not in draw phase."
        p = self.current_player()
        if not p or p.id != pid:
            return "Not your turn."
        skip_play = self._skip_play_after_draw
        self._skip_play_after_draw = False
        if mode == "normal":
            self._do_normal_draw(p, skip_play=skip_play)
            return None
        if mode == "tuxi":
            if not p.has_skill("tuxi"):
                return "You do not have Zhang Liao."
            tids = list(target_ids or [])[:2]
            if not tids:
                # Auto-pick up to 2 different opponents with cards (or 1 twice if only 1 has >=2 cards)
                cands = [pl for pl in self.alive_players() if pl.id != p.id and len(pl.hand) > 0]
                if len(cands) >= 2:
                    tids = [cands[0].id, cands[1].id]
                elif len(cands) == 1:
                    tids = [cands[0].id, cands[0].id] if len(cands[0].hand) >= 2 else [cands[0].id]
            stolen_parts_en = []
            stolen_parts_zh = []
            last_stolen_card = None
            for tid in tids:
                tgt = self.get_player(tid)
                if not tgt or not tgt.alive or tgt.id == p.id or len(tgt.hand) == 0:
                    continue
                stolen = self.pop_random_hand_card(tgt)
                if stolen:
                    p.hand.append(stolen)
                    last_stolen_card = stolen
                    en_s = f"{p.name} stole {stolen['name_en']} from {tgt.name} (Zhang Liao)"
                    zh_s = f"{p.name} 发动【突袭】偷走了 {tgt.name} 的【{stolen['name_zh']}】"
                    self.record_card_history(stolen, en_s, zh_s, kind="skill")
                    stolen_parts_en.append(f"{stolen['name_en']} from {tgt.name}")
                    stolen_parts_zh.append(f"{tgt.name} 的【{stolen['name_zh']}】")
            if not stolen_parts_en:
                self._do_normal_draw(p, skip_play=skip_play)
                return None
            p.skills_used.add("zhangliao")
            en_m = f"{p.name}'s Zhang Liao stole {' and '.join(stolen_parts_en)}!"
            zh_m = f"{p.name} 的张辽发动【突袭】，偷走了 {' 和 '.join(stolen_parts_zh)}！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("skill", en_m, zh_m, card=None)
            if last_stolen_card is not None:
                self.last_played = {
                    "seq": self._event_seq,
                    "player": p.name,
                    "card": last_stolen_card,
                    "en": en_m,
                    "zh": zh_m,
                }
            if skip_play:
                self._enter_discard_phase(p)
            else:
                self.turn_phase = "play"
                self._bot_next_action_at = time.time() + 1.4
            return None
        return "Invalid draw choice."

    def _enter_discard_phase(self, p: Player):
        # Lü Meng Self-Control (克己): skip discard if no Strike played
        if p.has_skill("keji") and p.strikes_used == 0:
            en_m = f"{p.name}'s Lü Meng [Self-Control] skips Discard Phase!"
            zh_m = f"{p.name} 的吕蒙发动【克己】，跳过弃牌阶段！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("skill", en_m, zh_m)
            self._finish_turn_end(p)
            return

        if len(p.hand) > p.hand_limit():
            self.turn_phase = "discard"
            self._bot_next_action_at = time.time() + 0.95
        else:
            self._finish_turn_end(p)

    def _finish_turn_end(self, p: Player):
        # Diaochan Eclipse (闭月): triggers AFTER discard phase so you keep the drawn card!
        if p.alive and p.has_skill("biyue"):
            self.draw_cards(p, 1)
            en_m = f"{p.name}'s Diaochan [Eclipse] drew 1 card!"
            zh_m = f"{p.name} 的貂蝉发动【闭月】，摸1张牌！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("skill", en_m, zh_m)
        self._advance_to_next_turn()

    def _advance_to_next_turn(self):
        if self._check_victory():
            return

        prev_idx = self.turn_idx
        self.turn_idx = (self.turn_idx + 1) % len(self.players)
        wrapped = self.turn_idx <= prev_idx
        while not self.players[self.turn_idx].alive:
            next_i = (self.turn_idx + 1) % len(self.players)
            if next_i <= self.turn_idx:
                wrapped = True
            self.turn_idx = next_i

        if wrapped:
            for pl in self.alive_players():
                pl.budget += 3
            self.log(
                f"End of Round {self.round_num} — all survivors earn +3.",
                f"第 {self.round_num} 轮结束 — 所有存活玩家 +3。",
                "auction",
            )
            finished_round = self.round_num
            self.round_num += 1
            if finished_round % TRANSFER_INTERVAL_ROUNDS == 0:
                idx = min(self.transfer_checks, len(AUCTION_CHANCE_CURVE) - 1)
                chance = AUCTION_CHANCE_CURVE[idx]
                self.transfer_checks += 1
                if len(self.free_agents) >= 1 and random.random() < chance:
                    self._start_transfer_window()
                    return
                elif self.pending_transfers:
                    # Even if no auction triggers late-game, still settle agreed transfers at the window boundary!
                    self._settle_agreed_transfers()

        self._start_turn()

    def _check_victory(self) -> bool:
        alive = self.alive_players()
        if not self.roles_enabled:
            if len(alive) <= 1:
                self._end_game(alive[0] if alive else None)
                return True
            return False

        emp = next((p for p in self.players if p.role == "emperor"), None)
        if emp and not emp.alive:
            # Emperor fell! If ONLY the Spy survived -> Spy wins! Otherwise Rebel wins!
            if len(alive) == 1 and alive[0].role == "spy":
                self._end_game(alive[0], winning_role="spy", winners=[alive[0]])
                return True
            rebels = [p for p in self.players if p.role == "rebel"]
            lead = next((p for p in rebels if p.alive), rebels[0] if rebels else (alive[0] if alive else None))
            self._end_game(lead, winning_role="rebel", winners=rebels or ([lead] if lead else []))
            return True

        # Emperor is still alive: if ALL Rebels and Spies are eliminated -> Emperor (+ Loyalist) wins!
        if emp and emp.alive and not any(p.role in ("rebel", "spy") for p in alive):
            team = [p for p in self.players if p.role in ("emperor", "loyalist")]
            self._end_game(emp, winning_role="emperor", winners=team)
            return True

        if len(alive) <= 1:
            self._end_game(alive[0] if alive else None)
            return True
        return False

    def _end_game(self, winner: Player | None, winning_role: str | None = None, winners: list[Player] | None = None):
        if self.phase == "gameover":
            return
        self.phase = "gameover"
        win_list = winners if winners is not None else ([winner] if winner else [])
        self.winner_id = winner.id if winner else (win_list[0].id if win_list else None)
        self.winning_role = winning_role
        self.winner_ids = [p.id for p in win_list]
        self.pending = None
        for p in self.players:
            p.role_revealed = True
        # Persist wins/games for logged-in accounts
        participant_uids = [p.user_id for p in self.players if p.user_id is not None]
        if participant_uids:
            if len(win_list) <= 1:
                winner_uid = win_list[0].user_id if (win_list and win_list[0].user_id is not None) else None
                db.record_match_result(participant_uids, winner_uid)
                if win_list and win_list[0].user_id is not None:
                    win_list[0].wins += 1
            else:
                # Team win (Emperor + Loyalist): record match once and award win to each winning account!
                first_uid = next((w.user_id for w in win_list if w.user_id is not None), None)
                db.record_match_result(participant_uids, first_uid)
                for w in win_list:
                    if w.user_id is not None:
                        w.wins += 1
                        if w.user_id != first_uid:
                            db.record_match_result([], w.user_id)
        if winning_role == "emperor":
            has_loy = any(p.role == "loyalist" for p in win_list)
            self.log(
                "Emperor & Loyalist win Sanguosha!" if has_loy else "Emperor wins Sanguosha!",
                "主公与忠臣赢得胜利！" if has_loy else "主公赢得胜利！",
                "highlight",
            )
        elif winning_role == "rebel":
            self.log("Rebels overthrew the Emperor and win!", "反贼击杀主公，赢得胜利！", "highlight")
        elif winning_role == "spy":
            self.log("The Spy outlasted everyone and wins!", "内奸笑到最后，赢得胜利！", "highlight")
        elif winner:
            self.log(
                f"{winner.name} wins Sanguosha!",
                f"{winner.name} 赢得了《三国杀》胜利！",
                "highlight",
            )

    # ================= PLAY ACTIONS =================

    def end_play_phase(self, pid: str) -> str | None:
        if self.phase != "battle" or self.turn_phase != "play":
            return "Cannot end turn right now."
        p = self.current_player()
        if not p or p.id != pid:
            return "Not your turn."
        self._enter_discard_phase(p)
        return None

    def discard_cards(self, pid: str, card_uids: list[str]) -> str | None:
        if self.phase != "battle" or self.turn_phase != "discard":
            return "Not in discard phase."
        p = self.current_player()
        if not p or p.id != pid:
            return "Not your turn."
        need = len(p.hand) - p.hand_limit()
        if len(card_uids) != need:
            return f"Select exactly {need} card(s) to discard."
        discarded_cards = []
        for uid in card_uids:
            c = self.remove_card_from_hand(p, uid)
            if c:
                self.discard_pile.append(c)
                discarded_cards.append(c)
                self.record_card_history(
                    c,
                    f"{p.name} discarded {c['name_en']}",
                    f"{p.name} 弃置了【{c['name_zh']}】",
                    kind="discard",
                )
        names_en = ", ".join(c["name_en"] for c in discarded_cards)
        names_zh = "、".join(f"【{c['name_zh']}】" for c in discarded_cards)
        en_d = f"{p.name} discarded {names_en}."
        zh_d = f"{p.name} 弃置了 {names_zh}。"
        self.log(en_d, zh_d, "info")
        self.emit_event("discard", en_d, zh_d, card=None)
        self._finish_turn_end(p)
        return None

    def reorder_squad(self, pid: str, order_ids: list[str]) -> str | None:
        if self.phase not in ("battle", "transfer"):
            return "Cannot reorder right now."
        p = self.get_player(pid)
        if not p or not p.alive:
            return "Invalid player."
        if self.phase == "battle":
            if self.pending is not None:
                return "Cannot reorder while an attack or response is in progress."
            cur = self.current_player()
            if not cur or cur.id != pid:
                return "You can only reorder your lineup during your own turn."
        cur_ids = [s["id"] for s in p.squad]
        if len(order_ids) != len(cur_ids) or set(order_ids) != set(cur_ids):
            return "Invalid squad order."
        by_id = {s["id"]: s for s in p.squad}
        p.squad = [by_id[i] for i in order_ids]
        return None

    def sub_player(self, pid: str, bench_id: str, active_id: str | None = None) -> str | None:
        if self.phase != "battle" or self.turn_phase != "play":
            return "You can only swap during your Play phase."
        p = self.current_player()
        if not p or p.id != pid:
            return "Not your turn."
        if p.sub_used:
            return "Already swapped a general this turn (use Undo Swap first if you want to change it)."
        b_idx = next((i for i, s in enumerate(p.bench) if s["id"] == bench_id), None)
        if b_idx is None:
            return "Invalid bench general selection."

        # Bring bench general into an EMPTY active slot (up to SQUAD_SIZE = 5)!
        if not active_id or active_id == "__empty__":
            if len(p.squad) >= SQUAD_SIZE:
                return "Active squad is full (5/5) — pick an active general to swap with."
            sub_in = p.bench.pop(b_idx)
            p.squad.append(sub_in)
            p.sub_used = True
            p.last_sub = {"active_id": sub_in["id"], "bench_id": None}
            p.recalc_max_hp()
            self.log(
                f"{p.name} brought {sub_in['name_en']} off the bench into an empty slot!",
                f"{p.name} 从替补席派上了 {sub_in['name_zh']}！",
                "skill",
            )
            return None

        a_idx = next((i for i, s in enumerate(p.squad) if s["id"] == active_id), None)
        if a_idx is None:
            return "Invalid swap selection."

        sub_in = p.bench[b_idx]
        sub_out = p.squad[a_idx]
        p.squad[a_idx] = sub_in
        p.bench[b_idx] = sub_out
        p.sub_used = True
        p.last_sub = {"active_id": sub_in["id"], "bench_id": sub_out["id"]}
        p.recalc_max_hp()
        self.log(
            f"{p.name} swapped in {sub_in['name_en']} for {sub_out['name_en']}.",
            f"{p.name} 换上 {sub_in['name_zh']}，换下 {sub_out['name_zh']}。",
            "skill",
        )
        return None

    def undo_sub(self, pid: str) -> str | None:
        if self.phase != "battle" or self.turn_phase != "play":
            return "Can only undo swap during your Play phase."
        p = self.current_player()
        if not p or p.id != pid:
            return "Not your turn."
        if not p.last_sub:
            return "No swap to undo this turn."
        a_idx = next((i for i, s in enumerate(p.squad) if s["id"] == p.last_sub["active_id"]), None)
        if a_idx is None:
            p.last_sub = None
            return "Cannot undo swap."

        # Undo bringing someone into an empty slot -> send them back to bench
        if p.last_sub["bench_id"] is None:
            prev_in = p.squad.pop(a_idx)
            p.bench.append(prev_in)
            p.sub_used = False
            p.last_sub = None
            p.recalc_max_hp()
            self.log(
                f"{p.name} undid sub ({prev_in['name_en']} returned to bench).",
                f"{p.name} 撤销换人（{prev_in['name_zh']} 回到替补席）。",
                "info",
            )
            return None

        b_idx = next((i for i, s in enumerate(p.bench) if s["id"] == p.last_sub["bench_id"]), None)
        if b_idx is None:
            p.last_sub = None
            return "Cannot undo swap."
        prev_in = p.squad[a_idx]
        prev_out = p.bench[b_idx]
        p.squad[a_idx] = prev_out
        p.bench[b_idx] = prev_in
        p.sub_used = False
        p.last_sub = None
        p.recalc_max_hp()
        self.log(
            f"{p.name} undid swap ({prev_out['name_en']} returned to squad).",
            f"{p.name} 撤销换人（{prev_out['name_zh']} 回到场上）。",
            "info",
        )
        return None

    # ================= LIVE TRANSFER LIST & PLAYER-TO-PLAYER NEGOTIATIONS =================

    def _find_owned_general(self, p: Player, roster_id: str) -> tuple[str | None, int, dict | None]:
        for i, s in enumerate(p.squad):
            if s["id"] == roster_id:
                return "squad", i, s
        for i, s in enumerate(p.bench):
            if s["id"] == roster_id:
                return "bench", i, s
        return None, -1, None

    def toggle_transfer_list(self, pid: str, roster_id: str, asking_price: int | None = None) -> str | None:
        if self.phase not in ("battle", "transfer"):
            return "Transfers are only open during Battle or Transfer Window."
        p = self.get_player(pid)
        if not p or not p.alive:
            return "Invalid player."
        loc, _, star = self._find_owned_general(p, roster_id)
        if not star:
            return "You do not own this general."
        if roster_id in p.listed_generals and asking_price is None:
            p.listed_generals.pop(roster_id, None)
            self.log(
                f"{p.name} removed {star['name_en']} from the Transfer List.",
                f"{p.name} 将 {star['name_zh']} 撤出转会名单。",
                "info",
            )
            return None
        price = max(1, int(asking_price)) if asking_price is not None else max(1, int(star.get("bought_price", star.get("hidden_reserve", 5))))
        p.listed_generals[roster_id] = price
        en_m = f"{p.name} listed {star['name_en']} on the Transfer Market (asking {price})!"
        zh_m = f"{p.name} 将 {star['name_zh']} 挂牌转会市场（标价 {price}）！"
        self.log(en_m, zh_m, "auction")
        return None

    def propose_trade(
        self,
        pid: str,
        to_pid: str,
        want_general_id: str,
        offer_cash: int = 0,
        offer_general_id: str | None = None,
        request_cash: int = 0,
    ) -> str | None:
        if self.phase != "battle":
            return "Negotiations happen during Battle (not inside the Transfer Window) — agreed deals arrive after the next Transfer Window!"
        src = self.get_player(pid)
        dst = self.get_player(to_pid)
        if not src or not dst or not src.alive or not dst.alive or src.id == dst.id:
            return "Invalid trade partner."
        # Anti-spam: cannot have multiple simultaneous open offers to the same player, nor spam right after a decline
        if any(tr["from_id"] == src.id and tr["to_id"] == dst.id for tr in self.trades):
            return f"Wait for {dst.name} to respond to your current offer first."
        cd_until = self._trade_cooldowns.get((src.id, dst.id), 0)
        if time.time() < cd_until:
            wait_s = max(1, math.ceil(cd_until - time.time()))
            return f"Wait {wait_s}s before sending another offer to {dst.name}."
        _, _, want_star = self._find_owned_general(dst, want_general_id)
        if not want_star:
            return "That player does not own that general."
        offer_cash = max(0, int(offer_cash or 0))
        request_cash = max(0, int(request_cash or 0))
        if offer_cash > src.budget:
            return f"You only have {src.budget}."
        if request_cash > dst.budget:
            return f"{dst.name} only has {dst.budget}."

        offer_star = None
        if offer_general_id:
            _, _, offer_star = self._find_owned_general(src, offer_general_id)
            if not offer_star:
                return "You do not own the general you offered to swap."
        else:
            if len(dst.squad) + len(dst.bench) <= 1:
                return f"{dst.name} only has 1 general left (must be a swap deal!)."
            if len(src.squad) + len(src.bench) >= SQUAD_SIZE + MAX_BENCH:
                return f"Your club is full (max {SQUAD_SIZE + MAX_BENCH} generals — offer a swap deal instead!)."

        self._trade_seq += 1
        tid = f"tr_{self._trade_seq}"
        summary = self._trade_summary_text(src.name, offer_star, offer_cash, want_star, request_cash)
        trade = {
            "id": tid,
            "from_id": src.id,
            "to_id": dst.id,
            "awaiting_id": dst.id,
            "want_general_id": want_general_id,
            "offer_general_id": offer_general_id or None,
            "offer_cash": offer_cash,
            "request_cash": request_cash,
            "history": [summary],
            "created_at": time.time(),
        }
        self.trades.append(trade)
        if len(self.trades) > 12:
            self.trades = self.trades[-12:]
        self.log(f"Transfer Offer: {summary}", f"转会报价：{summary}", "auction")

        # Smart instant bot negotiation response!
        if dst.is_bot:
            self._bot_evaluate_trade(trade)
        return None

    def _trade_summary_text(self, actor_name: str, offer_star: dict | None, offer_cash: int, want_star: dict, request_cash: int) -> str:
        give_parts = []
        if offer_star:
            give_parts.append(offer_star["name_en"])
        if offer_cash > 0:
            give_parts.append(str(offer_cash))
        give_txt = " + ".join(give_parts) if give_parts else "0"
        get_parts = [want_star["name_en"]]
        if request_cash > 0:
            get_parts.append(str(request_cash))
        get_txt = " + ".join(get_parts)
        return f"{actor_name}: {give_txt} ⇄ {get_txt}"

    def _bot_evaluate_trade(self, trade: dict):
        src = self.get_player(trade["from_id"])
        dst = self.get_player(trade["to_id"])
        if not src or not dst:
            return
        _, _, want_star = self._find_owned_general(dst, trade["want_general_id"])
        if not want_star:
            return
        offer_star = self._find_owned_general(src, trade["offer_general_id"])[2] if trade["offer_general_id"] else None
        want_val = want_star.get("hidden_reserve", 5) + 1
        offer_val = (offer_star.get("hidden_reserve", 5) if offer_star else 0) + trade["offer_cash"] - trade["request_cash"]

        if offer_val >= want_val:
            self.respond_trade(dst.id, trade["id"], "accept")
        elif offer_val >= want_val - 2 and len(trade["history"]) < 3:
            need_more = want_val - offer_val
            new_cash = min(src.budget, trade["offer_cash"] + need_more)
            if new_cash > trade["offer_cash"]:
                self.respond_trade(dst.id, trade["id"], "counter", offer_cash=new_cash, request_cash=trade["request_cash"], offer_general_id=trade["offer_general_id"])
            else:
                self.respond_trade(dst.id, trade["id"], "decline")
        else:
            self.respond_trade(dst.id, trade["id"], "decline")

    def respond_trade(
        self,
        pid: str,
        trade_id: str,
        decision: str,
        offer_cash: int | None = None,
        request_cash: int | None = None,
        offer_general_id: str | None = None,
    ) -> str | None:
        trade = next((tr for tr in self.trades if tr["id"] == trade_id), None)
        if not trade:
            return "Trade offer no longer exists."
        if pid not in (trade["from_id"], trade["to_id"]):
            return "Not your negotiation."

        src = self.get_player(trade["from_id"])
        dst = self.get_player(trade["to_id"])
        actor = self.get_player(pid)
        if not src or not dst or not actor:
            self.trades = [tr for tr in self.trades if tr["id"] != trade_id]
            return "Player not found."

        if decision in ("decline", "cancel"):
            self.trades = [tr for tr in self.trades if tr["id"] != trade_id]
            if decision == "decline" and pid == trade["to_id"]:
                self._trade_cooldowns[(trade["from_id"], trade["to_id"])] = time.time() + 10
            self.log(f"{actor.name} declined the transfer offer.", f"{actor.name} 拒绝了转会报价。", "info")
            return None

        if trade["awaiting_id"] != pid:
            return "Waiting for the other player to respond."

        if decision == "counter":
            oc = max(0, int(offer_cash if offer_cash is not None else trade["offer_cash"]))
            rc = max(0, int(request_cash if request_cash is not None else trade["request_cash"]))
            og = offer_general_id if offer_general_id is not None else trade["offer_general_id"]
            if og == "":
                og = None
            if oc > src.budget:
                return f"{src.name} only has {src.budget}."
            if rc > dst.budget:
                return f"{dst.name} only has {dst.budget}."
            if og and not self._find_owned_general(src, og)[2]:
                return f"{src.name} no longer owns that general."
            _, _, want_star = self._find_owned_general(dst, trade["want_general_id"])
            if not want_star:
                self.trades = [tr for tr in self.trades if tr["id"] != trade_id]
                return "General is no longer available."
            offer_star = self._find_owned_general(src, og)[2] if og else None

            trade["offer_cash"] = oc
            trade["request_cash"] = rc
            trade["offer_general_id"] = og
            trade["awaiting_id"] = dst.id if pid == src.id else src.id
            summary = self._trade_summary_text(f"{actor.name} countered", offer_star, oc, want_star, rc)
            trade["history"].append(summary)
            self.log(f"Counter-Offer — {summary}", f"还价 — {summary}", "auction")
            other = self.get_player(trade["awaiting_id"])
            if other and other.is_bot:
                self._bot_evaluate_trade(trade)
            return None

        if decision == "accept":
            loc_w, idx_w, want_star = self._find_owned_general(dst, trade["want_general_id"])
            if not want_star:
                self.trades = [tr for tr in self.trades if tr["id"] != trade_id]
                return "General is no longer available."
            oc = trade["offer_cash"]
            rc = trade["request_cash"]
            if oc > src.budget or rc > dst.budget:
                return "Insufficient funds to complete transfer."
            og = trade["offer_general_id"]
            if og:
                if not self._find_owned_general(src, og)[2]:
                    self.trades = [tr for tr in self.trades if tr["id"] != trade_id]
                    return "Offered general is no longer available."
            else:
                if len(dst.squad) + len(dst.bench) <= 1:
                    return f"{dst.name} cannot sell their last general."
                if len(src.squad) + len(src.bench) >= SQUAD_SIZE + MAX_BENCH:
                    return f"{src.name}'s club is full."

            # Queue agreed transfer to arrive on the bench right after the next Transfer Window!
            self.pending_transfers.append({
                "from_id": src.id,
                "to_id": dst.id,
                "want_general_id": trade["want_general_id"],
                "offer_general_id": og,
                "offer_cash": oc,
                "request_cash": rc,
                "want_name_en": want_star["name_en"],
                "want_name_zh": want_star["name_zh"],
            })
            self.trades = [tr for tr in self.trades if tr["id"] != trade_id]

            en_done = f"DEAL AGREED! {src.name} will sign {want_star['name_en']} from {dst.name} after the next Transfer Window!"
            zh_done = f"转会达成！{src.name} 将在下个转会窗口后签下 {dst.name} 的 {want_star['name_zh']}（进入替补席）！"
            self.log(en_done, zh_done, "highlight")
            self.emit_event("sold", en_done, zh_done)
            return None

        return "Invalid trade action."

    def _try_bagua_dodge(self, defender: Player, attacker: Player | None, resume_aoe: dict | None = None) -> bool:
        """Unified Eight Trigrams (八卦阵) judgment for Strike and Archery Attack."""
        if not defender.equipment["armor"] or defender.equipment["armor"]["id"] != "bagua":
            return False
        flipped = self.flip_judgment()
        if flipped["is_red"]:
            en_m = f"{defender.name}'s Eight Trigrams flipped {flipped['suit']}{flipped['rank']} Red — Auto-Dodged!"
            zh_m = f"{defender.name} 的【八卦阵】判定 {flipped['suit']}{flipped['rank']}（红），自动【闪】避！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("bagua", en_m, zh_m, card=defender.equipment["armor"])
            self.pending = None
            self.turn_phase = "play"
            self._trigger_leiji(defender, attacker, resume_aoe=resume_aoe)
            return True
        else:
            en_m = f"{defender.name}'s Eight Trigrams flipped {flipped['suit']}{flipped['rank']} Black — failed!"
            zh_m = f"{defender.name} 的【八卦阵】判定 {flipped['suit']}{flipped['rank']}（黑），判定失败！"
            self.log(en_m, zh_m, "info")
            self.emit_event("judgment", en_m, zh_m, card=flipped)
            return False

    def _maybe_trigger_blade_followup(self, attacker: Player | None, target: Player | None) -> bool:
        """Green Dragon Crescent Blade (青龙偃月刀): if Strike was Dodged, attacker gets a FREE follow-up Strike (infinite)!"""
        if not attacker or not attacker.alive or not target or not target.alive:
            return False
        if not attacker.equipment["weapon"] or attacker.equipment["weapon"]["id"] != "blade":
            return False
        if target.has_skill("guanxing") and len(target.hand) == 0:
            return False
        en_m = f"{attacker.name}'s Green Dragon Blade triggers! Free follow-up Strike available on {target.name}!"
        zh_m = f"{attacker.name} 触发【青龙偃月刀】！可免费对 {target.name} 追加一次【杀】！"
        self.log(en_m, zh_m, "skill")
        self.emit_event("blade", en_m, zh_m, card=attacker.equipment["weapon"])
        self._set_pending({
            "type": "blade_followup",
            "responder_id": attacker.id,
            "source_id": attacker.id,
            "target_id": target.id,
            "card": attacker.equipment["weapon"],
            "damage": 1,
        })
        return True

    def _execute_strike(
        self,
        p: Player,
        target: Player,
        card: dict,
        via_skill_en: str = "",
        via_skill_zh: str = "",
        is_followup: bool = False,
        consume_hand_card: bool = True,
    ) -> str | None:
        if not is_followup and p.strikes_used >= p.strike_limit():
            return "Strike limit reached this turn."
        if target.has_skill("guanxing") and len(target.hand) == 0:
            return "Cannot target Zhuge Liang when his hand is empty (Empty Fort)!"
        dist = self.distance(p, target)
        if not is_followup and dist > p.attack_range():
            return f"Out of range (Distance {dist}, your Range {p.attack_range()})."

        was_last_card = consume_hand_card and len(p.hand) == 1
        if consume_hand_card:
            self.remove_card_from_hand(p, card["uid"])
            self.discard_pile.append(card)
        p.strikes_used += 1

        dmg = 1
        if p.has_skill("wushuang"):  # Lü Bu Matchless (2× dmg, stacks!)
            dmg *= 2
        if p.luoyi_active:  # Xu Chu Bare Chest (2× dmg, stacks with Lü Bu → 4 dmg!)
            dmg *= 2
            p.luoyi_active = False
        if was_last_card and p.equipment["weapon"] and p.equipment["weapon"]["id"] == "halberd":
            dmg += 1
            self.emit_event(
                "skill",
                f"{p.name}'s Sky Piercer Halberd boosts last-card Strike +1 damage!",
                f"{p.name} 的【方天画戟】最后一击伤害+1！",
                card=p.equipment["weapon"],
            )

        suffix_en = f" ({via_skill_en})" if via_skill_en else (" (Green Dragon Follow-up)" if is_followup else "")
        suffix_zh = f"（{via_skill_zh}）" if via_skill_zh else ("（青龙偃月刀追杀）" if is_followup else "")
        en_m = f"{p.name} played Strike{suffix_en} on {target.name}"
        zh_m = f"{p.name} 对 {target.name} 打出了【杀】{suffix_zh}"
        self.log(en_m, zh_m, "action")
        self.emit_event("card", en_m, zh_m, card=card)

        # Ma Chao Iron Cavalry (铁骑): Always flip judgment! Red = undodgeable, Black = may Dodge!
        if p.has_skill("tieqi"):
            flipped = self.flip_judgment()
            if flipped["is_red"]:
                en_t = f"{p.name}'s Ma Chao [Iron Cavalry] flipped {flipped['suit']}{flipped['rank']} Red — Undodgeable!"
                zh_t = f"{p.name} 的马超【铁骑】判定 {flipped['suit']}{flipped['rank']}（红），不可【闪】避！"
                self.log(en_t, zh_t, "skill")
                self.emit_event("judgment", en_t, zh_t, card=flipped)
                self._apply_damage(target, p, dmg)
                return None
            else:
                en_t = f"{p.name}'s Ma Chao [Iron Cavalry] flipped {flipped['suit']}{flipped['rank']} Black — {target.name} may Dodge."
                zh_t = f"{p.name} 的马超【铁骑】判定 {flipped['suit']}{flipped['rank']}（黑），{target.name} 可以出【闪】。"
                self.log(en_t, zh_t, "info")
                self.emit_event("judgment", en_t, zh_t, card=flipped)

        # Present Dodge prompt (with interactive Eight Trigrams choice if defender has Bagua!)
        has_bagua = bool(target.equipment["armor"] and target.equipment["armor"]["id"] == "bagua")
        self._set_pending({
            "type": "dodge",
            "responder_id": target.id,
            "source_id": p.id,
            "card": card,
            "damage": dmg,
            "can_bagua": has_bagua,
            "bagua_tried": False,
        })
        return None

    def _trigger_leiji(self, dodger: Player, attacker: Player | None, resume_aoe: dict | None = None):
        """Zhang Jiao (张角) Lightning Strike: when playing Dodge, Black judgment = 2 dmg to attacker."""
        if not attacker or not attacker.alive or not dodger.has_skill("leiji"):
            return
        flipped = self.flip_judgment()
        if not flipped["is_red"]:
            en_m = f"STRUCK BY LIGHTNING! {dodger.name}'s Zhang Jiao deals 2 lightning damage to {attacker.name}!"
            zh_m = f"天雷轰顶！{dodger.name} 的张角【雷击】对 {attacker.name} 造成2点雷电伤害！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("lightning", en_m, zh_m, card=flipped)
            self._apply_damage(attacker, dodger, 2, resume_aoe=resume_aoe)
        else:
            en_m = f"{dodger.name}'s Zhang Jiao Lightning flipped Red — missed."
            zh_m = f"{dodger.name} 的张角【雷击】判定红色，未命中。"
            self.log(en_m, zh_m, "info")
            self.emit_event("judgment", en_m, zh_m, card=flipped)

    def play_card(self, pid: str, card_uid: str, target_id: str | None = None, equip_slot: str | None = None) -> str | None:
        if self.phase != "battle" or self.turn_phase != "play":
            return "Cannot play cards right now."
        p = self.current_player()
        if not p or p.id != pid:
            return "Not your turn."
        card = next((c for c in p.hand if c["uid"] == card_uid), None)
        if not card:
            return "Card not in hand."

        cid = card["id"]
        target = self.get_player(target_id) if (card.get("needs_target") and target_id) else None

        if card.get("needs_target"):
            if not target or not target.alive or target.id == p.id:
                return "Select a valid opponent target."

        if cid in ("strike", "fire_strike"):
            return self._execute_strike(p, target, card)

        if cid == "dodge":
            return "Dodge is played in response (or use Zhao Yun's Dragon Courage)."

        if cid == "peach":
            if p.hp >= p.max_hp:
                return "HP is already full."
            self.remove_card_from_hand(p, card_uid)
            self.discard_pile.append(card)
            p.heal_hp(1)
            en_m = f"{p.name} used Peach (+1 HP)"
            zh_m = f"{p.name} 使用了【桃】（+1 体力）"
            self.log(en_m, zh_m, "heal")
            self.emit_event("card", en_m, zh_m, card=card)
            return None

        # Equipment
        if card["category"] == "equip":
            slot = card["slot"]
            self.remove_card_from_hand(p, card_uid)
            old = p.equipment[slot]
            if old:
                self.discard_pile.append(old)
                self._on_lose_equipment(p, old)
            p.equipment[slot] = card
            en_m = f"{p.name} equipped {card['name_en']}"
            zh_m = f"{p.name} 装备了【{card['name_zh']}】"
            self.log(en_m, zh_m, "action")
            self.emit_event("card", en_m, zh_m, card=card)
            return None

        # Trick cards
        if card["category"] == "trick":
            if cid == "nullification":
                return "Nullification can only be played in response to a Trick."

            if cid == "steal":
                if target.has_skill("lianying"):
                    return "Lu Xun (Humility) is immune to Steal!"
                if not p.has_skill("jizhi") and self.distance(p, target) > 1:
                    return "Steal requires distance 1."
                if not any(target.equipment.values()):
                    return "Target has no equipped Weapons, Armor, or Horses to steal."
                if equip_slot and not target.equipment.get(equip_slot):
                    return "Selected equipment slot is empty."

            if cid == "dismantle":
                if not any(target.equipment.values()):
                    return "Target has no equipped Weapons, Armor, or Horses to dismantle."
                if equip_slot and not target.equipment.get(equip_slot):
                    return "Selected equipment slot is empty."

            if cid == "indulgence":
                if target.has_skill("lianying"):
                    return "Lu Xun (Humility) is immune to Indulgence!"
                if any(j["id"] == "indulgence" for j in target.judgments):
                    return "Target already has Indulgence."

            if cid == "duel":
                if target.has_skill("guanxing") and len(target.hand) == 0:
                    return "Cannot Duel Zhuge Liang when his hand is empty (Empty Fort)!"

            self.remove_card_from_hand(p, card_uid)
            if cid != "indulgence":
                self.discard_pile.append(card)
            en_tr = f"{p.name} played {card['name_en']}" + (f" on {target.name}" if target else "")
            zh_tr = f"{p.name} " + (f"对 {target.name} " if target else "") + f"打出了【{card['name_zh']}】"
            self.emit_event("card", en_tr, zh_tr, card=card)

            # Huang Yueying Wisdom (集智): draw 1 on EVERY Trick!
            if p.has_skill("jizhi"):
                self.draw_cards(p, 1)
                self.log(f"{p.name}'s Huang Yueying [Wisdom] draws 1 card!", f"{p.name} 的黄月英发动【集智】，摸1张牌！", "skill")

            if cid == "draw_two":
                self.draw_cards(p, 2)
                self.log(f"{p.name} plays Ex Nihilo and draws 2 cards.", f"{p.name} 使用【无中生有】，摸2张牌。", "action")
                return None

            if cid == "peach_garden":
                for pl in self.alive_players():
                    if pl.hp < pl.max_hp:
                        pl.heal_hp(1)
                self.log(f"{p.name} plays Peach Garden! All injured heal +1 HP.", f"{p.name} 使用【桃园结义】！所有受伤玩家回1血。", "heal")
                return None

            if cid == "indulgence":
                target.judgments.append(card)
                self.log(f"{p.name} places Indulgence on {target.name}.", f"{p.name} 对 {target.name} 使用【乐不思蜀】。", "action")
                return None

            if cid in ("steal", "dismantle"):
                chosen_slot = equip_slot or next((k for k, v in target.equipment.items() if v is not None), None)
                if any(c["id"] == "nullification" for c in target.hand):
                    self._set_pending({
                        "type": "trick_nullify",
                        "responder_id": target.id,
                        "source_id": p.id,
                        "card": card,
                        "trick_action": cid,
                        "equip_slot": chosen_slot,
                    })
                else:
                    self._resolve_steal_or_dismantle(p, target, cid, chosen_slot)
                return None

            if cid == "duel":
                self._start_duel(p, target, card)
                return None

            if cid in ("barbarian", "archery"):
                others = self._others_in_turn_order(p)
                self.log(f"{p.name} unleashes {card['name_en']}!", f"{p.name} 发动了【{card['name_zh']}】！", "action")
                if others:
                    self._start_aoe_next(p.id, card, others)
                return None

        return "Card cannot be played."

    def _start_duel(self, p: Player, target: Player, card: dict):
        dmg = 1
        if p.has_skill("wushuang"):
            dmg *= 2
        if p.luoyi_active:
            dmg *= 2
            p.luoyi_active = False
        self.log(f"{p.name} challenges {target.name} to a Duel!", f"{p.name} 对 {target.name} 发动【决斗】！", "action")
        self._set_pending({
            "type": "duel",
            "responder_id": target.id,
            "source_id": p.id,
            "other_id": p.id,
            "card": card,
            "damage": dmg,
        })

    def _others_in_turn_order(self, source: Player) -> list[str]:
        res = []
        n = len(self.players)
        start = self.players.index(source)
        for offset in range(1, n):
            pl = self.players[(start + offset) % n]
            if pl.alive:
                res.append(pl.id)
        return res

    def _start_aoe_next(self, source_id: str, card: dict, queue: list[str]):
        while queue:
            nxt_id = queue.pop(0)
            nxt = self.get_player(nxt_id)
            if not nxt or not nxt.alive:
                continue
            has_bagua = card["id"] == "archery" and bool(nxt.equipment["armor"] and nxt.equipment["armor"]["id"] == "bagua")
            self._set_pending({
                "type": card["id"],
                "responder_id": nxt.id,
                "source_id": source_id,
                "card": card,
                "damage": 1,
                "queue": queue,
                "can_bagua": has_bagua,
                "bagua_tried": False,
            })
            return
        self.pending = None
        self.turn_phase = "play"
        self._bot_next_action_at = time.time() + 1.4

    def _resolve_steal_or_dismantle(self, src: Player, dst: Player, action: str, equip_slot: str | None = None):
        slot = equip_slot if (equip_slot and dst.equipment.get(equip_slot)) else next((k for k, v in dst.equipment.items() if v is not None), None)
        if not slot:
            return
        taken = dst.equipment[slot]
        dst.equipment[slot] = None
        self._on_lose_equipment(dst, taken)

        if action == "steal":
            src.hand.append(taken)
            en_m = f"{src.name} stole {taken['name_en']} from {dst.name}!"
            zh_m = f"{src.name} 偷走了 {dst.name} 的【{taken['name_zh']}】！"
            self.log(en_m, zh_m, "action")
            self.emit_event("card", en_m, zh_m, card=taken)
        else:
            self.discard_pile.append(taken)
            en_m = f"{src.name} dismantled {taken['name_en']} from {dst.name}!"
            zh_m = f"{src.name} 拆除了 {dst.name} 的【{taken['name_zh']}】！"
            self.log(en_m, zh_m, "action")
            self.emit_event("card", en_m, zh_m, card=taken)

    # ================= UNIVERSAL ABILITY ENGINE (ALL 27 GENERALS) =================

    def use_skill(self, pid: str, roster_id: str, card_uids: list[str] | None = None, target_id: str | None = None, equip_slot: str | None = None) -> str | None:
        if self.phase != "battle" or self.turn_phase != "play":
            return "Abilities can only be activated during your Play phase."
        p = self.current_player()
        if not p or p.id != pid:
            return "Not your turn."
        star = next((s for s in p.squad if s["id"] == roster_id), None)
        if not star:
            return "General not in your active squad."
        if star["skill_type"] not in ("active", "passive_use"):
            return f"{star['name_en']}'s ability is Always On (triggers automatically)."

        effect = star["skill_id"]
        # Unlimited passive conversions: NO 1/turn cap; active skills (including Huang Gai): 1/turn!
        if star["skill_type"] != "passive_use" and roster_id in p.skills_used:
            return f"{star['skill_name_en']} was already used this turn."

        card_uids = card_uids or []
        target = self.get_player(target_id) if target_id else None

        def get_selected(n: int) -> list[dict] | None:
            if len(card_uids) < n:
                return None
            chosen = [c for c in p.hand if c["uid"] in card_uids[:n]]
            return chosen if len(chosen) == n else None

        def discard_cards_list(cards: list[dict], reason_en: str = "", reason_zh: str = ""):
            for c in cards:
                self.remove_card_from_hand(p, c["uid"])
                self.discard_pile.append(c)
                en_r = f"{p.name} discarded {c['name_en']}" + (f" ({reason_en})" if reason_en else "")
                zh_r = f"{p.name} 弃置了【{c['name_zh']}】" + (f"（{reason_zh}）" if reason_zh else "")
                self.record_card_history(c, en_r, zh_r, kind="discard")

        # 1. Liu Bei — Benevolence (仁德): Discard 2 -> +1 HP & draw 1
        if effect == "rende":
            chosen = get_selected(2)
            if not chosen:
                return "Select 2 cards in your hand for Benevolence."
            p.skills_used.add(roster_id)
            discard_cards_list(chosen)
            p.heal_hp(1)
            self.draw_cards(p, 1)
            self.log(f"{p.name}'s Liu Bei [Benevolence]: +1 HP & drew 1 card.", f"{p.name} 的刘备发动【仁德】：回1血并摸1张牌。", "skill")
            return None

        # 2. Guan Yu — Saint of War (武圣): Any Red card as Strike
        if effect == "wusheng":
            chosen = get_selected(1)
            if not chosen or not chosen[0]["is_red"]:
                return "Select 1 Red card (♥ or ♦) + Target for Saint of War."
            if not target or not target.alive or target.id == p.id:
                return "Select an opponent target."
            return self._execute_strike(p, target, chosen[0], "Saint of War", "【武圣】")

        # 3. Zhuge Liang — Stargaze (观星): Draw 1
        if effect == "guanxing":
            p.skills_used.add(roster_id)
            self.draw_cards(p, 1)
            self.log(f"{p.name}'s Zhuge Liang [Stargaze]: drew 1 card.", f"{p.name} 的诸葛亮发动【观星】：摸1张牌。", "skill")
            return None

        # 4. Zhao Yun — Dragon Courage (龙胆): Dodge as Strike
        if effect == "longdan":
            chosen = get_selected(1)
            if not chosen or chosen[0]["id"] != "dodge":
                return "Select a Dodge (闪) card + Target for Dragon Courage."
            if not target or not target.alive or target.id == p.id:
                return "Select an opponent target."
            return self._execute_strike(p, target, chosen[0], "Dragon Courage", "【龙胆】")

        # 5. Zhang Liao — Sudden Strike (突袭): triggers during Draw Phase instead of drawing 2!
        if effect == "tuxi":
            return "Zhang Liao's Sudden Strike is chosen at the start of your Draw Phase instead of drawing 2 cards."

        # 6. Xu Chu — Bare Chest (裸衣): Discard 1 -> next Strike/Duel deals 2× damage (stacks with Lü Bu → 4!)
        if effect == "luoyi":
            chosen = get_selected(1)
            if not chosen:
                return "Select 1 card to discard for Bare Chest."
            p.skills_used.add(roster_id)
            discard_cards_list(chosen, "Xu Chu Bare Chest", "许褚【裸衣】")
            p.luoyi_active = True
            en_l = f"{p.name}'s Xu Chu activated Bare Chest! Next Strike or Duel deals 2× damage!"
            zh_l = f"{p.name} 的许褚发动【裸衣】！下张【杀】或【决斗】伤害翻倍！"
            self.log(en_l, zh_l, "skill")
            self.emit_event("skill", en_l, zh_l)
            return None

        # 7. Zhen Ji — Goddess of Luo (洛神): Flip judgment -> Black = keep & draw 1
        if effect == "luoshen":
            p.skills_used.add(roster_id)
            flipped = self.flip_judgment()
            if not flipped["is_red"]:
                if flipped in self.discard_pile:
                    self.discard_pile.remove(flipped)
                p.hand.append(flipped)
                self.draw_cards(p, 1)
                self.log(
                    f"{p.name}'s Zhen Ji [Goddess of Luo] flipped {flipped['suit']}{flipped['rank']} (Black) — kept + drew 1!",
                    f"{p.name} 的甄姬发动【洛神】判定 {flipped['suit']}{flipped['rank']}（黑），获得之并再摸1张！",
                    "skill",
                )
            else:
                self.log(
                    f"{p.name}'s Zhen Ji [Goddess of Luo] flipped {flipped['suit']}{flipped['rank']} (Red).",
                    f"{p.name} 的甄姬发动【洛神】判定 {flipped['suit']}{flipped['rank']}（红），未命中。",
                    "info",
                )
            return None

        # 8. Sun Quan — Balance of Power (制衡): Discard 1-4 -> draw that many + 1
        if effect == "zhiheng":
            if not card_uids:
                return "Select 1 to 4 cards to exchange for Balance of Power."
            chosen = [c for c in p.hand if c["uid"] in card_uids[:4]]
            if not chosen:
                return "Invalid card selection."
            p.skills_used.add(roster_id)
            n = len(chosen)
            discard_cards_list(chosen)
            self.draw_cards(p, n + 1)
            en_m = f"{p.name}'s Sun Quan [Balance of Power]: exchanged {n} cards for {n + 1}!"
            zh_m = f"{p.name} 的孙权发动【制衡】：弃{n}摸{n + 1}！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("skill", en_m, zh_m)
            return None

        # 9. Gan Ning — Surprise Raid (奇袭): Black card as Dismantle on equipped gear (UNLIMITED!)
        if effect == "qixi":
            chosen = get_selected(1)
            if not chosen or chosen[0]["is_red"]:
                return "Select 1 Black card (♠ or ♣) + Target for Surprise Raid."
            if not target or not target.alive or target.id == p.id:
                return "Select an opponent target."
            if not any(target.equipment.values()):
                return "Target has no equipped Weapons, Armor, or Horses to dismantle."
            discard_cards_list(chosen)
            self._resolve_steal_or_dismantle(p, target, "dismantle", equip_slot)
            self.log(f"{p.name}'s Gan Ning used [Surprise Raid] on {target.name}!", f"{p.name} 的甘宁对 {target.name} 发动【奇袭】！", "skill")
            return None

        # 10. Huang Gai — Bitter Flesh (苦肉): Once per turn, lose 1 HP -> draw 2
        if effect == "kurou":
            if p.hp <= 1:
                return "Need more than 1 HP to use Bitter Flesh."
            p.skills_used.add(roster_id)
            self._deduct_hp_left_to_right(p, 1)
            self.draw_cards(p, 2)
            en_k = f"{p.name}'s Huang Gai used Bitter Flesh (-1 HP, drew 2 cards)!"
            zh_k = f"{p.name} 的黄盖发动【苦肉】，失去1血并摸2张牌！"
            self.log(en_k, zh_k, "skill")
            self.emit_event("skill", en_k, zh_k)
            return None

        # 11. Zhou Yu — Sow Discord (反间): Discard 1 + Target -> 1 dmg
        if effect == "yingzi":
            chosen = get_selected(1)
            if not chosen:
                return "Select 1 card + Target for Sow Discord."
            if not target or not target.alive or target.id == p.id:
                return "Select an opponent target."
            p.skills_used.add(roster_id)
            discard_cards_list(chosen)
            self.log(f"{p.name}'s Zhou Yu [Sow Discord] deals 1 dmg to {target.name}!", f"{p.name} 的周瑜发动【反间】，对 {target.name} 造成1点伤害！", "skill")
            self._apply_damage(target, p, 1)
            return None

        # 12. Da Qiao — National Beauty (国色): Diamond card as Indulgence (UNLIMITED!)
        if effect == "guose":
            chosen = get_selected(1)
            if not chosen or chosen[0]["suit"] != "♦":
                return "Select 1 Diamond (♦) card + Target for National Beauty."
            if not target or not target.alive or target.id == p.id:
                return "Select an opponent target."
            if target.has_skill("lianying"):
                return "Lu Xun is immune to Indulgence!"
            if any(j["id"] == "indulgence" for j in target.judgments):
                return "Target already has Indulgence."
            self.remove_card_from_hand(p, chosen[0]["uid"])
            ind_card = {**chosen[0], **CARD_DEFS["indulgence"]}
            target.judgments.append(ind_card)
            en_m = f"{p.name}'s Da Qiao [National Beauty] placed Indulgence on {target.name}!"
            zh_m = f"{p.name} 的大乔发动【国色】，对 {target.name} 使用【乐不思蜀】！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("card", en_m, zh_m, card=ind_card)
            return None

        # 13. Sun Shangxiang — Marriage (结姻): Discard 2 -> +1 HP
        if effect == "xiaoji":
            if p.hp >= p.max_hp:
                return "HP is already full."
            chosen = get_selected(2)
            if not chosen:
                return "Select 2 cards to discard for Marriage."
            p.skills_used.add(roster_id)
            discard_cards_list(chosen)
            p.heal_hp(1)
            self.log(f"{p.name}'s Sun Shangxiang [Marriage]: healed +1 HP!", f"{p.name} 的孙尚香发动【结姻】：回复1点体力！", "skill")
            return None

        # 14. Hua Tuo — Green Bag (青囊): Discard 1 -> +1 HP
        if effect == "qingnang":
            if p.hp >= p.max_hp:
                return "HP is already full."
            chosen = get_selected(1)
            if not chosen:
                return "Select 1 card to discard for Green Bag."
            p.skills_used.add(roster_id)
            discard_cards_list(chosen)
            p.heal_hp(1)
            self.log(f"{p.name}'s Hua Tuo [Green Bag]: healed +1 HP!", f"{p.name} 的华佗发动【青囊】：回复1点体力！", "skill")
            return None

        # 15. Diaochan — Alienation (离间): Discard 1 + Target -> Duel
        if effect == "biyue":
            chosen = get_selected(1)
            if not chosen:
                return "Select 1 card + Target for Alienation."
            if not target or not target.alive or target.id == p.id:
                return "Select an opponent target."
            if target.has_skill("guanxing") and len(target.hand) == 0:
                return "Cannot Duel Zhuge Liang when his hand is empty!"
            p.skills_used.add(roster_id)
            discard_cards_list(chosen)
            duel_card = {**chosen[0], **CARD_DEFS["duel"]}
            self.log(f"{p.name}'s Diaochan uses [Alienation]!", f"{p.name} 的貂蝉发动【离间】！", "skill")
            self._start_duel(p, target, duel_card)
            return None

        # 16. Yuan Shao — Arrow Barrage (乱击): Discard 2 same-color cards -> Archery Attack (UNLIMITED!)
        if effect == "luanji":
            chosen = get_selected(2)
            if not chosen or chosen[0]["is_red"] != chosen[1]["is_red"]:
                return "Select 2 cards of the SAME color (both Red or both Black) for Arrow Barrage."
            discard_cards_list(chosen)
            arch_card = {**chosen[0], **CARD_DEFS["archery"]}
            others = self._others_in_turn_order(p)
            en_m = f"{p.name}'s Yuan Shao unleashes [Arrow Barrage] (Archery Attack)!"
            zh_m = f"{p.name} 的袁绍发动【乱击】（视为【万箭齐发】）！"
            self.log(en_m, zh_m, "skill")
            self.emit_event("card", en_m, zh_m, card=arch_card)
            if others:
                self._start_aoe_next(p.id, arch_card, others)
            return None

        return "Ability cannot be activated."

    # ================= RESPONSES & DAMAGE =================

    def _set_pending(self, pending: dict):
        self._pending_seq += 1
        pending["pending_id"] = self._pending_seq
        pending["expires_at"] = time.time() + RESPONSE_TIMEOUT_SECONDS
        self.pending = pending
        self.turn_phase = "waiting_response"
        self._bot_next_action_at = time.time() + 0.75

    def _can_play_as_dodge(self, responder: Player, card: dict) -> bool:
        if card["id"] == "dodge":
            return True
        if responder.has_skill("longdan") and card["id"] == "strike":
            return True
        if responder.has_skill("luoshen") and not card["is_red"]:
            return True
        return False

    def respond(self, pid: str, card_uid: str | None = None, use_bagua: bool = False, discard_uids: list[str] | None = None) -> str | None:
        if not self.pending or self.pending["responder_id"] != pid:
            return "No response expected from you."
        pend = self.pending
        responder = self.get_player(pid)
        source = self.get_player(pend.get("source_id"))
        if not responder:
            return "Invalid player."

        ptype = pend["type"]

        # Interactive Eight Trigrams (八卦阵) choice!
        if use_bagua and ptype in ("dodge", "archery"):
            if not pend.get("can_bagua") or pend.get("bagua_tried"):
                return "Eight Trigrams already tried or not equipped."
            pend["bagua_tried"] = True
            pend["can_bagua"] = False
            aoe_ctx = {"source_id": pend["source_id"], "card": pend["card"], "queue": pend["queue"]} if ptype == "archery" else None
            if self._try_bagua_dodge(responder, source, resume_aoe=aoe_ctx):
                if self.pending is not None:
                    # A triggered skill (e.g. Zhang Jiao -> Xiahou Dun Unyielding or Dying) opened a new prompt; don't overwrite it!
                    return None
                if ptype == "dodge":
                    self.turn_phase = "play"
                    if self._maybe_trigger_blade_followup(source, responder):
                        return None
                    self._bot_next_action_at = time.time() + 1.4
                else:
                    self._start_aoe_next(pend["source_id"], pend["card"], pend["queue"])
                return None
            else:
                # Failed flip -> keep prompt open so player can still play Dodge from hand or Take Damage!
                self._set_pending(pend)
                return None

        # Interactive Xiahou Dun Unyielding (刚烈) choice: discard 2 cards OR take 1 dmg!
        if ptype == "ganglie_choice":
            if discard_uids and len(discard_uids) == 2:
                chosen = [c for c in responder.hand if c["uid"] in discard_uids[:2]]
                if len(chosen) != 2:
                    return "Select exactly 2 cards to discard."
                for c in chosen:
                    self.remove_card_from_hand(responder, c["uid"])
                    self.discard_pile.append(c)
                    self.record_card_history(
                        c,
                        f"{responder.name} discarded {c['name_en']} (Xiahou Dun Unyielding)",
                        f"{responder.name} 弃置了【{c['name_zh']}】（夏侯惇【刚烈】）",
                        kind="discard",
                    )
                en_m = f"{responder.name} discarded 2 cards to avoid Xiahou Dun's Unyielding!"
                zh_m = f"{responder.name} 弃置2张手牌，免受夏侯惇【刚烈】伤害！"
                self.log(en_m, zh_m, "info")
                self.emit_event("skill", en_m, zh_m)
                after_aoe = pend.get("resume_aoe")
                self.pending = None
                if after_aoe:
                    self._start_aoe_next(after_aoe["source_id"], after_aoe["card"], after_aoe["queue"])
                else:
                    self.turn_phase = "play"
                    self._bot_next_action_at = time.time() + 1.4
                return None
            # Otherwise decline -> take 1 recoil damage!
            self._resolve_decline()
            return None

        # Kill-Capture (Recruit/Replace defeated general for FREE!)
        if ptype == "kill_capture":
            captured = pend.get("captured_general")
            after_aoe = pend.get("resume_aoe")
            if captured and card_uid:
                recruited = copy.deepcopy(captured)
                recruited["cur_hp"] = recruited["hp"]
                recruited["bought_price"] = 0
                if card_uid == "__direct_recruit__":
                    if len(responder.squad) + len(responder.bench) >= SQUAD_SIZE + MAX_BENCH:
                        return "Your club is full — pick a general to sell & replace instead."
                    if len(responder.squad) < SQUAD_SIZE:
                        responder.squad.append(recruited)
                    else:
                        responder.bench.append(recruited)
                    responder.recalc_max_hp()
                    en_c = f"{responder.name} captured & recruited {recruited['name_en']} for FREE!"
                    zh_c = f"{responder.name} 免费收降了 {recruited['name_zh']}！"
                    self.log(en_c, zh_c, "highlight")
                    self.emit_event("sold", en_c, zh_c)
                else:
                    loc, idx, sold = self._find_owned_general(responder, card_uid)
                    if not sold:
                        return "Select one of your generals to sell and replace."
                    refund = max(1, round(sold.get("bought_price", sold.get("hidden_reserve", 4)) * 0.7))
                    responder.budget += refund
                    responder.listed_generals.pop(sold["id"], None)
                    (responder.squad if loc == "squad" else responder.bench)[idx] = recruited
                    self.free_agents.append(copy.deepcopy(ROSTER_BY_ID[sold["id"]]))
                    responder.recalc_max_hp()
                    en_c = f"{responder.name} sold {sold['name_en']} (+{refund}) and replaced them with {recruited['name_en']} for FREE!"
                    zh_c = f"{responder.name} 卖掉 {sold['name_zh']}（+{refund}），免费换上了 {recruited['name_zh']}！"
                    self.log(en_c, zh_c, "highlight")
                    self.emit_event("sold", en_c, zh_c)
                self.pending = None
                if after_aoe:
                    self._start_aoe_next(after_aoe["source_id"], after_aoe["card"], after_aoe["queue"])
                else:
                    self.turn_phase = "play"
                    self._bot_next_action_at = time.time() + 1.2
                return None
            # Declined capture -> permanent death!
            self._resolve_decline()
            return None

        # Green Dragon Blade FREE follow-up Strike (no card spent from hand, repeatable!)
        if ptype == "blade_followup" and card_uid == "__free_blade_strike__":
            tgt = self.get_player(pend.get("target_id"))
            weapon = responder.equipment.get("weapon") or pend.get("card") or CARD_DEFS["blade"]
            free_strike = {
                **CARD_DEFS["strike"],
                "uid": gen_id("bld"),
                "suit": weapon.get("suit", "♠"),
                "rank": weapon.get("rank", "5"),
                "is_red": bool(weapon.get("is_red", False)),
            }
            self.pending = None
            self.turn_phase = "play"
            if tgt and tgt.alive:
                return self._execute_strike(responder, tgt, free_strike, is_followup=True, consume_hand_card=False)
            return None

        if card_uid:
            card = next((c for c in responder.hand if c["uid"] == card_uid), None)
            if not card:
                return "Card not in hand."
            cid = card["id"]

            if ptype == "blade_followup":
                valid_strike = cid == "strike" or (responder.has_skill("wusheng") and card["is_red"]) or (responder.has_skill("longdan") and cid == "dodge")
                if not valid_strike:
                    return "Select a Strike (杀) for Green Dragon Blade follow-up."
                tgt = self.get_player(pend.get("target_id"))
                self.pending = None
                self.turn_phase = "play"
                if tgt and tgt.alive:
                    return self._execute_strike(responder, tgt, card, is_followup=True)
                return None

            if ptype == "dodge":
                if not self._can_play_as_dodge(responder, card):
                    return "Must play Dodge (or Strike with Zhao Yun / Black card with Zhen Ji)."
                self.remove_card_from_hand(responder, card_uid)
                self.discard_pile.append(card)
                en_m = f"{responder.name} dodged with {card['name_en']}!"
                zh_m = f"{responder.name} 打出了【闪】！"
                self.log(en_m, zh_m, "info")
                self.emit_event("card", en_m, zh_m, card=card)
                self.pending = None
                self.turn_phase = "play"
                self._trigger_leiji(responder, source)
                # Green Dragon Blade (青龙偃月刀) follow-up if attacker still alive!
                if not self.pending and self._maybe_trigger_blade_followup(source, responder):
                    return None
                self._bot_next_action_at = time.time() + 2.4
                return None

            if ptype == "trick_nullify":
                if cid != "nullification":
                    return "Must play Nullification (无懈可击)."
                self.remove_card_from_hand(responder, card_uid)
                self.discard_pile.append(card)
                en_n = f"{responder.name} played Nullification!"
                zh_n = f"{responder.name} 打出了【无懈可击】！"
                self.log(en_n, zh_n, "skill")
                self.emit_event("skill", en_n, zh_n, card=card)
                self.pending = None
                self.turn_phase = "play"
                self._bot_next_action_at = time.time() + 1.2
                return None

            if ptype == "duel":
                # Nullification (无懈可击) cancels Duel!
                if cid == "nullification":
                    self.remove_card_from_hand(responder, card_uid)
                    self.discard_pile.append(card)
                    en_m = f"{responder.name} played Nullification — Duel cancelled!"
                    zh_m = f"{responder.name} 打出了【无懈可击】，【决斗】失效！"
                    self.log(en_m, zh_m, "skill")
                    self.emit_event("skill", en_m, zh_m, card=card)
                    self.pending = None
                    self.turn_phase = "play"
                    self._bot_next_action_at = time.time() + 1.4
                    return None
                valid_strike = cid == "strike" or (responder.has_skill("wusheng") and card["is_red"]) or (responder.has_skill("longdan") and cid == "dodge")
                if not valid_strike:
                    return "Must play Strike (杀) or Nullification (无懈可击) in a Duel."
                self.remove_card_from_hand(responder, card_uid)
                self.discard_pile.append(card)
                if responder == self.current_player():
                    responder.strikes_used += 1
                en_m = f"{responder.name} answered the Duel with Strike!"
                zh_m = f"{responder.name} 打出【杀】响应【决斗】！"
                self.log(en_m, zh_m, "action")
                self.emit_event("card", en_m, zh_m, card=card)
                next_resp = pend["other_id"]
                pend["other_id"] = responder.id
                pend["responder_id"] = next_resp
                self._set_pending(pend)
                return None

            if ptype == "barbarian":
                valid = cid in ("strike", "fire_strike", "nullification") or (responder.has_skill("wusheng") and card["is_red"]) or (responder.has_skill("longdan") and cid == "dodge")
                if not valid:
                    return "Must play Strike (杀) or Nullification."
                self.remove_card_from_hand(responder, card_uid)
                self.discard_pile.append(card)
                if cid == "nullification":
                    en_b = f"{responder.name} played Nullification against Barbarian Invasion!"
                    zh_b = f"{responder.name} 打出【无懈可击】抵御了【南蛮入侵】！"
                else:
                    en_b = f"{responder.name} played Strike against Barbarian Invasion!"
                    zh_b = f"{responder.name} 打出【杀】抵御了【南蛮入侵】！"
                self.log(en_b, zh_b, "info")
                self.emit_event("card", en_b, zh_b, card=card)
                self._start_aoe_next(pend["source_id"], pend["card"], pend["queue"])
                return None

            if ptype == "archery":
                valid = cid == "nullification" or self._can_play_as_dodge(responder, card)
                if not valid:
                    return "Must play Dodge (闪) or Nullification."
                self.remove_card_from_hand(responder, card_uid)
                self.discard_pile.append(card)
                if cid == "nullification":
                    en_a = f"{responder.name} played Nullification against Archery Attack!"
                    zh_a = f"{responder.name} 打出【无懈可击】抵御了【万箭齐发】！"
                else:
                    en_a = f"{responder.name} played Dodge against Archery Attack!"
                    zh_a = f"{responder.name} 打出【闪】抵御了【万箭齐发】！"
                self.log(en_a, zh_a, "info")
                self.emit_event("card", en_a, zh_a, card=card)
                aoe_ctx = {"source_id": pend["source_id"], "card": pend["card"], "queue": pend["queue"]}
                self.pending = None
                if cid != "nullification":
                    self._trigger_leiji(responder, source, resume_aoe=aoe_ctx)
                if self.pending is None:
                    self._start_aoe_next(aoe_ctx["source_id"], aoe_ctx["card"], aoe_ctx["queue"])
                return None

            if ptype == "dying":
                valid = cid == "peach" or (responder.has_skill("qingnang") and card["is_red"])
                if not valid:
                    return "Must play Peach (or any Red card with Hua Tuo)!"
                self.remove_card_from_hand(responder, card_uid)
                self.discard_pile.append(card)
                responder.heal_hp(1)
                en_s = f"{responder.name} saved themselves with Peach!"
                zh_s = f"{responder.name} 使用【桃】自救成功！"
                self.log(f"{responder.name} saved themselves! (HP → {responder.hp})", f"{responder.name} 自救成功！（体力 → {responder.hp}）", "heal")
                self.emit_event("card", en_s, zh_s, card=card)
                if responder.hp > 0:
                    after_aoe = pend.get("resume_aoe")
                    self.pending = None
                    if after_aoe:
                        self._start_aoe_next(after_aoe["source_id"], after_aoe["card"], after_aoe["queue"])
                    else:
                        self.turn_phase = "play"
                        self._bot_next_action_at = time.time() + 0.9
                else:
                    self._set_pending(pend)
                return None

        self._resolve_decline()
        return None

    def _resolve_decline(self):
        if not self.pending:
            return
        pend = self.pending
        ptype = pend["type"]
        responder = self.get_player(pend["responder_id"])
        source = self.get_player(pend.get("source_id"))

        if ptype == "kill_capture":
            captured = pend.get("captured_general")
            after_aoe = pend.get("resume_aoe")
            if captured:
                self.dead_generals.add(captured["id"])
            self.pending = None
            if after_aoe:
                self._start_aoe_next(after_aoe["source_id"], after_aoe["card"], after_aoe["queue"])
            else:
                self.turn_phase = "play"
                self._bot_next_action_at = time.time() + 1.2
            return

        if ptype == "ganglie_choice":
            after_aoe = pend.get("resume_aoe")
            self.pending = None
            self.turn_phase = "play"
            if responder:
                dying = self._apply_damage(responder, source, 1, resume_aoe=after_aoe, is_recoil=True)
                if dying:
                    return
            if after_aoe and self.pending is None:
                self._start_aoe_next(after_aoe["source_id"], after_aoe["card"], after_aoe["queue"])
            return

        if ptype == "blade_followup":
            self.pending = None
            self.turn_phase = "play"
            self._bot_next_action_at = time.time() + 2.2
            return

        if ptype == "trick_nullify":
            self.pending = None
            self.turn_phase = "play"
            if source and responder:
                self._resolve_steal_or_dismantle(source, responder, pend["trick_action"], pend.get("equip_slot"))
            self._bot_next_action_at = time.time() + 0.9
            return

        if ptype == "dodge":
            self.pending = None
            self.turn_phase = "play"
            if responder:
                self._apply_damage(responder, source, pend["damage"])
            return

        if ptype == "duel":
            self.pending = None
            self.turn_phase = "play"
            winner = self.get_player(pend["other_id"])
            if responder:
                self._apply_damage(responder, winner, pend["damage"])
            return

        if ptype in ("barbarian", "archery"):
            resume_aoe = {"source_id": pend["source_id"], "card": pend["card"], "queue": pend["queue"]}
            self.pending = None
            if responder:
                dying = self._apply_damage(responder, source, 1, resume_aoe=resume_aoe)
                if dying:
                    return
            self._start_aoe_next(resume_aoe["source_id"], resume_aoe["card"], resume_aoe["queue"])
            return

        if ptype == "dying":
            resume_aoe = pend.get("resume_aoe")
            self.pending = None
            if responder:
                last_gen = responder.squad[0] if responder.squad else None
                responder.alive = False
                responder.role_revealed = True
                self.discard_pile.extend(responder.hand)
                responder.hand.clear()
                r_tag_en = ""
                r_tag_zh = ""
                if self.roles_enabled and responder.role in ROLE_LABELS:
                    ren, rzh, remo = ROLE_LABELS[responder.role]
                    r_tag_en = f" ({remo} {ren})"
                    r_tag_zh = f"（{remo}{rzh}）"
                en_k = f"{source.name} eliminated {responder.name}{r_tag_en}!" if (source and source.id != responder.id) else f"{responder.name}{r_tag_en} has been eliminated!"
                zh_k = f"{source.name} 击杀了 {responder.name}{r_tag_zh}！" if (source and source.id != responder.id) else f"{responder.name}{r_tag_zh} 阵亡出局！"
                self.log(en_k, zh_k, "damage")
                self.emit_event("kill", en_k, zh_k)
                if source and source.alive and source.id != responder.id:
                    # Classic Sanguosha: Emperor killing Loyalist discards all hand & equipment!
                    if self.roles_enabled and source.role == "emperor" and responder.role == "loyalist":
                        self.discard_pile.extend(source.hand)
                        source.hand.clear()
                        for slot_k, eq_c in list(source.equipment.items()):
                            if eq_c:
                                self.discard_pile.append(eq_c)
                                source.equipment[slot_k] = None
                        self.log(
                            f"Emperor {source.name} killed a Loyalist and discards all cards & equipment!",
                            f"主公 {source.name} 误杀忠臣，弃置所有手牌与装备！",
                            "damage",
                        )
                    else:
                        draw_n = 3 if (self.roles_enabled and responder.role == "rebel") else 2
                        source.budget += 6
                        self.draw_cards(source, draw_n)
                        bounty_en = "Rebel Bounty!" if draw_n == 3 else "Bounty!"
                        bounty_zh = "击杀反贼奖赏！" if draw_n == 3 else "击杀奖赏！"
                        self.log(
                            f"{bounty_en} {source.name} earns +6 & draws {draw_n} cards.",
                            f"{bounty_zh}{source.name} 获得 +6 并摸 {draw_n} 张牌。",
                            "highlight",
                        )
            if self._check_victory():
                return
            if responder and last_gen and source and source.alive and source.id != responder.id and not source.is_bot:
                self._set_pending({
                    "type": "kill_capture",
                    "responder_id": source.id,
                    "source_id": responder.id,
                    "captured_general": last_gen,
                    "resume_aoe": resume_aoe,
                })
                return
            if resume_aoe:
                self._start_aoe_next(resume_aoe["source_id"], resume_aoe["card"], resume_aoe["queue"])
            else:
                cur = self.current_player()
                if not cur or not cur.alive:
                    self._advance_to_next_turn()
                else:
                    self.turn_phase = "play"
                    self._bot_next_action_at = time.time() + 0.9

    def _deduct_hp_left_to_right(self, target: Player, amount: int) -> list[dict]:
        """Deduct HP starting from the leftmost general. Returns list of fallen generals."""
        target.ensure_general_hps()
        fallen_list: list[dict] = []
        if not target.squad:
            target.hp -= amount
            return fallen_list
        # If this damage kills ALL remaining active generals, keep the final general at <= 0 so Dying/Peach can save them!
        total_after = target.hp - amount
        if total_after <= 0:
            while len(target.squad) > 1:
                fallen = target.squad.pop(0)
                fallen_list.append(fallen)
                target.listed_generals.pop(fallen["id"], None)
                en_f = f"💀 {target.name}'s {fallen['name_en']} has fallen!"
                zh_f = f"💀 {target.name} 的 {fallen['name_zh']} 阵亡！"
                self.log(en_f, zh_f, "damage")
                self.emit_event("kill", en_f, zh_f)
            target.squad[0]["cur_hp"] = total_after
            target.recalc_max_hp()
            return fallen_list

        rem = amount
        while rem > 0 and target.squad:
            front = target.squad[0]
            if rem >= front["cur_hp"]:
                rem -= front["cur_hp"]
                front["cur_hp"] = 0
                fallen = target.squad.pop(0)
                fallen_list.append(fallen)
                target.listed_generals.pop(fallen["id"], None)
                en_f = f"💀 {target.name}'s {fallen['name_en']} has fallen!"
                zh_f = f"💀 {target.name} 的 {fallen['name_zh']} 阵亡！"
                self.log(en_f, zh_f, "damage")
                self.emit_event("kill", en_f, zh_f)
            else:
                front["cur_hp"] -= rem
                rem = 0
        target.recalc_max_hp()
        return fallen_list

    def _apply_damage(
        self,
        target: Player,
        source: Player | None,
        amount: int,
        resume_aoe: dict | None = None,
        is_recoil: bool = False,
    ) -> bool:
        fallen_list = self._deduct_hp_left_to_right(target, amount)
        en_dmg = f"{target.name} lost {amount} HP! ({max(0, target.hp)} left)"
        zh_dmg = f"{target.name} 失去了 {amount} 点体力（剩余 {max(0, target.hp)}）！"
        self.log(en_dmg, zh_dmg, "damage")
        self.emit_event("damage", en_dmg, zh_dmg)

        if source and source.id != target.id and source.alive:
            source.budget += amount * 2

        # On-damage classic Wei passives (Cao Cao, Guo Jia, Sima Yi, Xiahou Dun)
        if target.hp > 0:
            if target.has_skill("jianxiong"):
                self.draw_cards(target, 1)
                target.budget += 2
                en_m = f"{target.name}'s Cao Cao [Villainous Hero]: +1 card & +2!"
                zh_m = f"{target.name} 的曹操发动【奸雄】：摸1牌并 +2！"
                self.log(en_m, zh_m, "skill")
                self.emit_event("skill", en_m, zh_m)
            if target.has_skill("yiji"):
                self.draw_cards(target, 2)
                en_m = f"{target.name}'s Guo Jia [Bequeathed Strategy]: drew 2 cards!"
                zh_m = f"{target.name} 的郭嘉发动【遗计】：摸2张牌！"
                self.log(en_m, zh_m, "skill")
                self.emit_event("skill", en_m, zh_m)
            if target.has_skill("fankui") and source and source.id != target.id and source.hand:
                stolen = self.pop_random_hand_card(source)
                if stolen:
                    target.hand.append(stolen)
                    en_m = f"{target.name}'s Sima Yi [Retaliation] stole 1 card from {source.name}!"
                    zh_m = f"{target.name} 的司马懿发动【反馈】，偷取了 {source.name} 1张牌！"
                    self.log(en_m, zh_m, "skill")
                    self.emit_event("skill", en_m, zh_m)
            if not is_recoil and target.has_skill("ganglie") and source and source.id != target.id and source.alive:
                flipped = self.flip_judgment()
                if flipped["suit"] != "♥":
                    if len(source.hand) >= 2:
                        en_m = f"Xiahou Dun [Unyielding]! Flipped {flipped['suit']}{flipped['rank']} — {source.name} must discard 2 cards or take 1 damage!"
                        zh_m = f"{target.name} 的夏侯惇发动【刚烈】！判定 {flipped['suit']}{flipped['rank']}，{source.name} 须弃2张牌或受1点伤害！"
                        self.log(en_m, zh_m, "skill")
                        self.emit_event("judgment", en_m, zh_m, card=flipped)
                        self._set_pending({
                            "type": "ganglie_choice",
                            "responder_id": source.id,
                            "source_id": target.id,
                            "card": flipped,
                            "damage": 1,
                            "resume_aoe": resume_aoe,
                        })
                        return True
                    else:
                        en_m = f"Xiahou Dun [Unyielding]! Flipped {flipped['suit']}{flipped['rank']} — {source.name} takes 1 recoil damage!"
                        zh_m = f"{target.name} 的夏侯惇发动【刚烈】！判定 {flipped['suit']}{flipped['rank']}，{source.name} 受到1点反伤！"
                        self.log(en_m, zh_m, "skill")
                        self.emit_event("judgment", en_m, zh_m, card=flipped)
                        self._apply_damage(source, target, 1, is_recoil=True)
                else:
                    en_m = f"Xiahou Dun [Unyielding] flipped {flipped['suit']}{flipped['rank']} Heart — avoided."
                    zh_m = f"{target.name} 的夏侯惇【刚烈】判定红桃，未触发反伤。"
                    self.log(en_m, zh_m, "info")
                    self.emit_event("judgment", en_m, zh_m, card=flipped)

        if target.hp <= 0:
            has_save = any(
                c["id"] == "peach" or (target.has_skill("qingnang") and c["is_red"])
                for c in target.hand
            )
            if has_save:
                self._set_pending({
                    "type": "dying",
                    "responder_id": target.id,
                    "source_id": source.id if source else None,
                    "resume_aoe": resume_aoe,
                })
                return True
            else:
                self.pending = {
                    "type": "dying",
                    "responder_id": target.id,
                    "source_id": source.id if source else None,
                    "resume_aoe": resume_aoe,
                }
                self._resolve_decline()
                return True

        # If an enemy killed one of target's generals, offer full-screen Kill-Capture (or queue if another prompt is open)!
        if fallen_list:
            if source and source.alive and source.id != target.id and not source.is_bot:
                for prev_f in fallen_list[:-1]:
                    self.dead_generals.add(prev_f["id"])
                cap = fallen_list[-1]
                cap_pend = {
                    "type": "kill_capture",
                    "responder_id": source.id,
                    "source_id": target.id,
                    "captured_general": cap,
                    "resume_aoe": resume_aoe,
                }
                if self.pending is None:
                    self._set_pending(cap_pend)
                    return True
                else:
                    self._queued_capture = cap_pend
            else:
                for f in fallen_list:
                    self.dead_generals.add(f["id"])

        self._bot_next_action_at = time.time() + 0.9
        return False

    # ================= BACKGROUND LOOP =================

    async def _tick_loop(self):
        from server.bots import run_bot_step

        try:
            last_t = time.time()
            while self.phase != "gameover":
                await asyncio.sleep(0.2)
                now = time.time()
                dt_real = max(0.05, min(0.5, now - last_t))
                last_t = now
                changed = False
                async with self._lock:
                    if self.phase == "transfer" and self.transfer_stage == "sell":
                        if now >= self.transfer_ends_at:
                            self._begin_transfer_auction()
                            changed = True
                    elif self.phase in ("auction", "transfer") and self.auction:
                        if now >= self.auction["ends_at"]:
                            # Current bidder timed out -> auto-pass
                            cur_bidder = self.auction.get("bid_turn_id")
                            if cur_bidder:
                                self.pass_auction(cur_bidder)
                            else:
                                self._resolve_current_lot()
                            changed = True
                        elif now >= self._bot_next_action_at:
                            if run_bot_step(self):
                                changed = True
                            self._bot_next_action_at = now + 1.5

                    elif self.phase == "battle":
                        if self.pending is None and self._queued_capture is not None:
                            self._set_pending(self._queued_capture)
                            self._queued_capture = None
                            changed = True
                        elif self.turn_phase == "waiting_response" and self.pending is None:
                            self.turn_phase = "play"
                            changed = True
                        elif self.pending and now >= self.pending["expires_at"]:
                            self._resolve_decline()
                            changed = True
                        elif now >= self._bot_next_action_at:
                            if run_bot_step(self):
                                changed = True
                            self._bot_next_action_at = now + 0.85

                if changed:
                    await self.on_state_change(self)
        except asyncio.CancelledError:
            pass

    # ================= SERIALIZATION =================

    def serialize(self, viewer_id: str | None = None) -> dict:
        now = time.time()
        auction_view = None
        if self.auction:
            # Strip hidden_reserve so clients cannot peek at it!
            public_star = {k: v for k, v in self.auction["player"].items() if k != "hidden_reserve"}
            auction_view = {
                **self.auction,
                "player": public_star,
                "seconds_left": max(0, round(self.auction["ends_at"] - now, 1)),
                "lot_duration": AUCTION_TURN_SECONDS,
            }

        pending_view = None
        if self.pending:
            pending_view = {
                "pending_id": self.pending.get("pending_id", 0),
                "type": self.pending["type"],
                "responder_id": self.pending["responder_id"],
                "source_id": self.pending.get("source_id"),
                "target_id": self.pending.get("target_id"),
                "card": self.pending.get("card"),
                "captured_general": self.pending.get("captured_general"),
                "damage": self.pending.get("damage", 1),
                "can_bagua": bool(self.pending.get("can_bagua")),
                "seconds_left": max(0, round(self.pending["expires_at"] - now, 1)),
            }

        viewer = self.get_player(viewer_id)
        distances = {}
        if viewer and viewer.alive and self.phase == "battle":
            for p in self.players:
                if p.alive and p.id != viewer.id:
                    distances[p.id] = self.distance(viewer, p)

        reveal_all = self.phase == "gameover"
        return {
            "app_version": "v48",
            "code": self.code,
            "host_id": self.host_id,
            "roles_enabled": self.roles_enabled,
            "winning_role": self.winning_role,
            "winner_ids": self.winner_ids,
            "phase": self.phase,
            "players": [p.serialize(viewer_id, reveal_all=reveal_all) for p in self.players],
            "free_agents_left": len(self.free_agents),
            "deck_count": len(self.deck),
            "auction": auction_view,
            "last_sale": self.last_sale,
            "transfer_stage": self.transfer_stage,
            "transfer_seconds_left": max(0, round(self.transfer_ends_at - now, 1)) if self.phase == "transfer" else 0,
            "round_num": self.round_num,
            "next_transfer_round": ((self.round_num - 1) // TRANSFER_INTERVAL_ROUNDS + 1) * TRANSFER_INTERVAL_ROUNDS,
            "turn_player_id": self.players[self.turn_idx].id if self.players and self.phase == "battle" else None,
            "turn_phase": self.turn_phase,
            "pending": pending_view,
            "last_played": self.last_played,
            "card_history": self.card_history[-40:],
            "chat": self.chat_messages[-50:],
            "trades": self.trades,
            "pending_transfers": self.pending_transfers,
            "events": self.events,
            "distances": distances,
            "logs": self.logs[-30:],
            "winner_id": self.winner_id,
        }
