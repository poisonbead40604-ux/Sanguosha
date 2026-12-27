"""Overcooked! 2-style Co-op Kitchen Simulation Engine (2-Player & 3-Player).

Authentic mechanics implemented cleanly & deterministically at 20 Hz:
  - 3 Kitchens (Classic Bistro, Split-Counter Throw Kitchen, Grand Rush Banquet)
    playable in BOTH 2-Player and 3-Player configurations (Online Co-op, Local 2P,
    or Solo multi-chef swap via Tab!).
  - Multiple Soup Pots (boil 3 chopped veggies -> soup) & Frying Pans (sear chopped meat).
  - Chopping Boards (hold Interact to slice raw veggies/meat).
  - Throwing Ingredients (press Throw -> parabolic 3D flight across gaps/counters,
    auto-catch by teammates, auto-drop into Pots/Pans/Plates/Chopping Boards!).
  - Clean & Dirty Plates + Serving Conveyor Belt + Dishwashing Sink.
  - Burning & Fire Hazard + Red Fire Extinguisher + Trash Bin.
  - Left-to-Right Order Queue with Green/Yellow/Red timers, x1..x4 Fiery Tip
    Multiplier, and dynamic 2P vs 3P Star Thresholds!
"""
from __future__ import annotations

import math
import random
import string
import time
from dataclasses import dataclass, field

# =========================================================================
# Recipes & Ingredients
# =========================================================================

# Raw ingredients that can be chopped
CHOPPABLE = {"onion", "tomato", "mushroom", "lettuce", "meat"}
# Ingredients that can go directly into a Soup Pot (once chopped)
SOUP_INGREDIENTS = {"onion", "tomato", "mushroom"}

RECIPES: dict[str, dict] = {
    "onion_soup": {
        "id": "onion_soup",
        "name": "Onion Soup",
        "base_points": 60,
        "duration": 72.0,
        "needs_plate": True,
        "method": "pot",
        "icons": ["onion", "onion", "onion"],
        "requires": [("onion_soup_cooked", 1)],
    },
    "tomato_soup": {
        "id": "tomato_soup",
        "name": "Tomato Soup",
        "base_points": 60,
        "duration": 72.0,
        "needs_plate": True,
        "method": "pot",
        "icons": ["tomato", "tomato", "tomato"],
        "requires": [("tomato_soup_cooked", 1)],
    },
    "mushroom_soup": {
        "id": "mushroom_soup",
        "name": "Mushroom Soup",
        "base_points": 65,
        "duration": 74.0,
        "needs_plate": True,
        "method": "pot",
        "icons": ["mushroom", "mushroom", "mushroom"],
        "requires": [("mushroom_soup_cooked", 1)],
    },
    "salad": {
        "id": "salad",
        "name": "Garden Salad",
        "base_points": 45,
        "duration": 58.0,
        "needs_plate": True,
        "method": "chop",
        "icons": ["lettuce", "tomato"],
        "requires": [("lettuce_chopped", 1), ("tomato_chopped", 1)],
    },
    "plain_burger": {
        "id": "plain_burger",
        "name": "Classic Burger",
        "base_points": 65,
        "duration": 72.0,
        "needs_plate": True,
        "method": "pan",
        "icons": ["bun", "meat_cooked"],
        "requires": [("bun", 1), ("meat_cooked", 1)],
    },
    "deluxe_burger": {
        "id": "deluxe_burger",
        "name": "Deluxe Burger",
        "base_points": 90,
        "duration": 84.0,
        "needs_plate": True,
        "method": "pan",
        "icons": ["bun", "meat_cooked", "lettuce", "tomato"],
        "requires": [("bun", 1), ("meat_cooked", 1), ("lettuce_chopped", 1), ("tomato_chopped", 1)],
    },
}

# =========================================================================
# Kitchen Maps (13 cols x 8 rows — crisp Overcooked! 2 layout!)
# Tile legend:
#   . = walkable floor
#   # = plain wooden counter
#   C = chopping board counter
#   S = stove (pot placed automatically on setup)
#   F = stove (frying pan placed automatically on setup)
#   D = serving pass conveyor belt
#   R = dirty plate return counter
#   W = dishwashing sink
#   T = trash bin
#   X = fire extinguisher counter
#   G = open gap/pass-through (chefs cannot walk, but CAN THROW OVER!)
#   O = Onion crate, M = Mushroom crate, A = Tomato crate, L = Lettuce crate
#   B = Burger Bun crate, K = Raw Meat crate
#   P = counter starting with a clean plate
# =========================================================================

KITCHENS: dict[str, dict] = {
    "bistro": {
        "id": "bistro",
        "name": "Onion Kingdom Bistro",
        "subtitle": "Soups & Salads • 3 Pots • Classic Open Kitchen",
        "duration": 180.0,
        "recipes": ["onion_soup", "tomato_soup", "mushroom_soup", "salad"],
        "stars_2p": [180, 320, 480],
        "stars_3p": [240, 420, 620],
        "theme": "bistro",
        "grid": [
            "##S#S#S###D#D",
            "O...........R",
            "A...C#C#C...W",
            "M...........#",
            "L...........#",
            "#...........P",
            "#...........P",
            "##X###P###T##",
        ],
        "spawns": [(3.5, 4.5), (9.5, 4.5), (6.5, 5.5)],
    },
    "split_throw": {
        "id": "split_throw",
        "name": "Throw Pass Kitchen",
        "subtitle": "Soups & Burgers • Divided Kitchen — THROW across the gap!",
        "duration": 180.0,
        "recipes": ["onion_soup", "tomato_soup", "plain_burger", "deluxe_burger"],
        "stars_2p": [180, 320, 480],
        "stars_3p": [240, 430, 640],
        "theme": "coastal",
        "grid": [
            "##S#S#G#F#F##",
            "O.....G.....D",
            "A.....G.....D",
            "K..C..#..C..R",
            "L..C..G..C..W",
            "B.....G.....P",
            "#.....G.....P",
            "##X###G###T##",
        ],
        # Spawns put P1 on Left (Crates/Pots), P2 on Right (Frying/Plating/Serving), P3 flexibly on Left/Center!
        "spawns": [(3.0, 2.2), (9.5, 2.2), (3.0, 5.8)],
    },
    "grand_rush": {
        "id": "grand_rush",
        "name": "Grand Banquet Rush",
        "subtitle": "Full Menu • 3 Pots + 2 Pans • Ultimate 2P/3P Chaos",
        "duration": 200.0,
        "recipes": ["onion_soup", "tomato_soup", "mushroom_soup", "salad", "plain_burger", "deluxe_burger"],
        "stars_2p": [220, 380, 560],
        "stars_3p": [300, 500, 740],
        "theme": "banquet",
        "grid": [
            "##S#S#S#F#F##",
            "O...........D",
            "A...C#C#C...D",
            "M...........R",
            "L...........W",
            "K....#P#....P",
            "B...........P",
            "##X###C###T##",
        ],
        "spawns": [(3.5, 3.5), (9.5, 3.5), (6.5, 6.5)],
    },
}

CHEF_COLORS = ["#38bdf8", "#fb7185", "#4ade80", "#facc15"]
CHEF_HATS = ["classic", "tall", "bandana", "classic"]

CHOP_TIME = 2.1
COOK_SOUP_TIME = 9.5
COOK_PAN_TIME = 6.5
BURN_GRACE_TIME = 6.8   # Seconds after cooking finishes before catching fire!
WASH_TIME = 2.0
EXTINGUISH_TIME = 1.6
PLATE_RETURN_DELAY = 6.5
DASH_SPEED = 7.4
WALK_SPEED = 3.95
DASH_DURATION = 0.17
DASH_COOLDOWN = 0.72
CHEF_RADIUS = 0.34


def gen_kitchen_code(existing: set[str]) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(200):
        c = "".join(random.choices(alphabet, k=4))
        if c not in existing:
            return c
    return "".join(random.choices(alphabet, k=5))


def _new_item(kind: str, **extra) -> dict:
    item = {"kind": kind}
    item.update(extra)
    return item


def _make_pot() -> dict:
    return {
        "kind": "pot",
        "contents": [],      # e.g. ["onion_chopped", "onion_chopped", "onion_chopped"]
        "cook": 0.0,         # 0..1
        "burn": 0.0,         # 0..1 (at 1 -> burnt + fire!)
        "cooked_soup": None, # e.g. "onion_soup_cooked"
        "burnt": False,
    }


def _make_pan() -> dict:
    return {
        "kind": "pan",
        "contents": [],      # max 1 chopped meat
        "cook": 0.0,
        "burn": 0.0,
        "cooked_item": None, # "meat_cooked"
        "burnt": False,
    }


def _make_plate(dirty: bool = False) -> dict:
    return {
        "kind": "plate",
        "dirty": dirty,
        "items": [],  # list of ready food strings: "bun", "meat_cooked", "lettuce_chopped", "tomato_chopped", "onion_soup_cooked", etc.
    }


def _identify_plate_recipe(plate_items: list[str]) -> str | None:
    if not plate_items:
        return None
    counts: dict[str, int] = {}
    for x in plate_items:
        counts[x] = counts.get(x, 0) + 1
    for rid, rec in RECIPES.items():
        req = dict(rec["requires"])
        if counts == req:
            return rid
    return None


def _can_add_to_plate(plate: dict, food_token: str) -> bool:
    if plate.get("dirty"):
        return False
    items = plate["items"]
    # Soups take the whole plate alone!
    if food_token.endswith("_soup_cooked"):
        return len(items) == 0
    if any(x.endswith("_soup_cooked") for x in items):
        return False
    # Can't duplicate same burger/salad ingredient on one plate
    if food_token in items:
        return False
    # Valid plated tokens
    allowed = {"bun", "meat_cooked", "lettuce_chopped", "tomato_chopped"}
    if food_token not in allowed:
        return False
    # Don't mix salad-only and burger? Actually lettuce+tomato can become salad OR deluxe burger once bun+meat added!
    if len(items) >= 4:
        return False
    return True


@dataclass
class KitchenPlayer:
    id: str
    name: str
    seat: int
    user_id: int | None = None
    connected: bool = True
    is_local_p2: bool = False
    active_chef_idx: int = 0  # Used in Solo / multi-chef swap


@dataclass
class ChefActor:
    idx: int
    owner_seat: int  # 0, 1, 2
    name: str
    color: str
    x: float
    z: float
    facing_x: float = 0.0
    facing_z: float = 1.0
    vx: float = 0.0
    vz: float = 0.0
    holding: dict | None = None
    dash_timer: float = 0.0
    dash_cd: float = 0.0
    dash_dx: float = 0.0
    dash_dz: float = 0.0
    action_held: bool = False
    chopping: bool = False
    washing: bool = False
    spraying: bool = False
    # Latest movement input from controlling client
    in_dx: float = 0.0
    in_dz: float = 0.0


class KitchenRoom:
    def __init__(self, code: str, host_id: str = ""):
        self.code = code
        self.host_id = host_id
        self.kitchen_id = "bistro"
        self.player_mode = 2          # 2 = 2-Player version, 3 = 3-Player version!
        self.control_mode = "online"  # "online" | "local2p" | "solo"
        self.phase = "lobby"          # "lobby" | "playing" | "gameover"
        self.players: list[KitchenPlayer] = []
        self.chefs: list[ChefActor] = []

        # Grid & tiles
        self.cols = 13
        self.rows = 8
        self.tiles: dict[str, dict] = {}   # "c,r" -> tile dict
        self.floor_items: list[dict] = []  # items dropped on floor: { id, x, z, item }
        self.thrown_items: list[dict] = [] # flying items: { id, x, y, z, vx, vy, vz, item, thrower_idx }
        self.pending_plate_returns: list[float] = []
        self.orders: list[dict] = []
        self.events: list[dict] = []       # transient SFX/popup events for clients

        # Match scoring & timers
        self.time_left = 180.0
        self.score = 0
        self.tips_earned = 0
        self.delivered_count = 0
        self.failed_count = 0
        self.tip_multiplier = 1  # 1..4!
        self.streak = 0
        self.order_spawn_timer = 0.0
        self.next_uid = 1
        self.match_elapsed = 0.0
        self._loop_task = None
        self.last_summary: dict | None = None

    def _uid(self) -> int:
        v = self.next_uid
        self.next_uid += 1
        return v

    def _push_event(self, kind: str, **payload):
        ev = {"id": self._uid(), "kind": kind}
        ev.update(payload)
        self.events.append(ev)
        if len(self.events) > 24:
            self.events = self.events[-24:]

    # ---------------------------------------------------------------------
    # Lobby & Room Configuration
    # ---------------------------------------------------------------------
    def add_player(self, name: str, user_id: int | None = None) -> KitchenPlayer | None:
        if len(self.players) >= 3:
            return None
        used = {p.seat for p in self.players}
        seat = next(s for s in range(3) if s not in used)
        pid = "k" + "".join(random.choices(string.ascii_lowercase + string.digits, k=8))
        clean = (name or f"Chef {seat + 1}").strip()[:18] or f"Chef {seat + 1}"
        p = KitchenPlayer(id=pid, name=clean, seat=seat, user_id=user_id, active_chef_idx=seat)
        self.players.append(p)
        if not self.host_id:
            self.host_id = p.id
        # Auto-bump room mode to 3P when a 3rd player joins!
        if len(self.players) == 3:
            self.player_mode = 3
        return p

    def get_player(self, pid: str) -> KitchenPlayer | None:
        for p in self.players:
            if p.id == pid:
                return p
        return None

    def remove_player(self, pid: str):
        self.players = [p for p in self.players if p.id != pid]
        if self.host_id == pid:
            self.host_id = self.players[0].id if self.players else ""
        if self.phase == "lobby":
            for i, p in enumerate(self.players):
                p.seat = i
                p.active_chef_idx = i

    def configure(self, data: dict) -> str | None:
        if self.phase != "lobby":
            return "Cannot change settings mid-shift."
        if "kitchen_id" in data and data["kitchen_id"] in KITCHENS:
            self.kitchen_id = data["kitchen_id"]
        if "player_mode" in data:
            pm = int(data["player_mode"])
            if pm in (2, 3):
                self.player_mode = pm
        if "control_mode" in data and data["control_mode"] in ("online", "local2p", "solo"):
            self.control_mode = data["control_mode"]
        return None

    # ---------------------------------------------------------------------
    # Match Setup
    # ---------------------------------------------------------------------
    def start_match(self, override_kitchen: str | None = None, override_player_mode: int | None = None, override_control: str | None = None) -> str | None:
        if override_kitchen and override_kitchen in KITCHENS:
            self.kitchen_id = override_kitchen
        if override_player_mode in (2, 3):
            self.player_mode = override_player_mode
        if override_control in ("online", "local2p", "solo"):
            self.control_mode = override_control

        if len(self.players) >= 3:
            self.player_mode = 3

        kdef = KITCHENS[self.kitchen_id]
        grid = kdef["grid"]
        self.rows = len(grid)
        self.cols = len(grid[0])
        self.tiles = {}
        self.floor_items = []
        self.thrown_items = []
        self.pending_plate_returns = []
        self.orders = []
        self.events = []

        self.time_left = float(kdef["duration"])
        self.score = 0
        self.tips_earned = 0
        self.delivered_count = 0
        self.failed_count = 0
        self.tip_multiplier = 1
        self.streak = 0
        self.order_spawn_timer = 1.0
        self.match_elapsed = 0.0

        crate_map = {
            "O": "onion",
            "M": "mushroom",
            "A": "tomato",
            "L": "lettuce",
            "B": "bun",
            "K": "meat",
        }

        for r, row_str in enumerate(grid):
            for c, ch in enumerate(row_str):
                t = {
                    "c": c,
                    "r": r,
                    "type": "floor",
                    "item": None,
                    "crate_kind": None,
                    "fire": 0.0,     # 0 = none, >0..1 = active fire intensity!
                    "wash": 0.0,     # sink progress 0..1
                    "dirty_stack": 0,
                    "clean_stack": 0,
                }
                if ch == ".":
                    t["type"] = "floor"
                elif ch == "G":
                    t["type"] = "gap"
                elif ch == "#":
                    t["type"] = "counter"
                elif ch == "C":
                    t["type"] = "chop"
                elif ch == "S":
                    t["type"] = "stove"
                    t["item"] = _make_pot()
                elif ch == "F":
                    t["type"] = "stove"
                    t["item"] = _make_pan()
                elif ch == "D":
                    t["type"] = "serve"
                elif ch == "R":
                    t["type"] = "plate_return"
                elif ch == "W":
                    t["type"] = "sink"
                elif ch == "T":
                    t["type"] = "trash"
                elif ch == "X":
                    t["type"] = "counter"
                    t["item"] = _new_item("extinguisher")
                elif ch == "P":
                    t["type"] = "counter"
                    t["item"] = _make_plate(dirty=False)
                elif ch in crate_map:
                    t["type"] = "crate"
                    t["crate_kind"] = crate_map[ch]
                self.tiles[f"{c},{r}"] = t

        # Spawn 2 or 3 Chefs cleanly!
        num_chefs = self.player_mode
        spawns = kdef["spawns"]
        self.chefs = []
        sorted_players = sorted(self.players, key=lambda p: p.seat)
        for i in range(num_chefs):
            sx, sz = spawns[i % len(spawns)]
            if i < len(sorted_players):
                owner_seat = sorted_players[i].seat
                cname = sorted_players[i].name
                sorted_players[i].active_chef_idx = i
            else:
                owner_seat = i
                cname = f"Chef {i + 1}"
            self.chefs.append(
                ChefActor(
                    idx=i,
                    owner_seat=owner_seat,
                    name=cname,
                    color=CHEF_COLORS[i % len(CHEF_COLORS)],
                    x=sx,
                    z=sz,
                )
            )

        # Spawn 2 initial orders right away (classic Overcooked! 2 start!)
        self._spawn_order()
        self._spawn_order()
        self.order_spawn_timer = 9.0
        self.phase = "playing"
        self._push_event("shift_start")
        return None

    def return_to_lobby(self):
        self.phase = "lobby"

    # ---------------------------------------------------------------------
    # Order Queue Management
    # ---------------------------------------------------------------------
    def _spawn_order(self):
        if len(self.orders) >= 5:
            return
        kdef = KITCHENS[self.kitchen_id]
        rid = random.choice(kdef["recipes"])
        rec = RECIPES[rid]
        self.orders.append({
            "id": self._uid(),
            "recipe_id": rid,
            "name": rec["name"],
            "icons": rec["icons"],
            "method": rec["method"],
            "base_points": rec["base_points"],
            "time_left": float(rec["duration"]),
            "duration": float(rec["duration"]),
        })
        self._push_event("new_order", name=rec["name"])

    # ---------------------------------------------------------------------
    # Chef Input & Actions
    # ---------------------------------------------------------------------
    def _chef_for_player(self, pid: str, chef_slot: int | None = None) -> ChefActor | None:
        if self.phase != "playing" or not self.chefs:
            return None
        p = self.get_player(pid)
        if not p:
            return None
        if chef_slot is not None and 0 <= chef_slot < len(self.chefs):
            # Local 2P allows player 0's socket to control chef 0 and chef 1 simultaneously!
            if self.control_mode == "local2p" or self.control_mode == "solo":
                return self.chefs[chef_slot]
        # Solo / single-client swap mode
        if len(self.players) == 1:
            return self.chefs[p.active_chef_idx % len(self.chefs)]
        # Online multi-player: map player seat to chef
        for ch in self.chefs:
            if ch.owner_seat == p.seat:
                return ch
        return self.chefs[p.seat % len(self.chefs)]

    def handle_input(self, pid: str, data: dict):
        if self.phase != "playing":
            return
        p = self.get_player(pid)
        if not p:
            return

        if data.get("swap") and len(self.players) < len(self.chefs):
            # Classic Overcooked Tab chef-swap when playing solo or 2 humans in 3P kitchen!
            taken = {pl.active_chef_idx for pl in self.players if pl.id != pid}
            for step in range(1, len(self.chefs) + 1):
                cand = (p.active_chef_idx + step) % len(self.chefs)
                if cand not in taken:
                    p.active_chef_idx = cand
                    break
            self._push_event("swap", seat=p.seat, chef=p.active_chef_idx)
            return

        chef_slot = data.get("chef_idx")
        chef = self._chef_for_player(pid, int(chef_slot) if chef_slot is not None else None)
        if not chef:
            return

        if "dx" in data and "dz" in data:
            dx = max(-1.0, min(1.0, float(data.get("dx", 0.0))))
            dz = max(-1.0, min(1.0, float(data.get("dz", 0.0))))
            mag = math.hypot(dx, dz)
            if mag > 1.0:
                dx /= mag
                dz /= mag
            chef.in_dx = dx
            chef.in_dz = dz
            if mag > 0.15:
                chef.facing_x = dx / mag
                chef.facing_z = dz / mag

        if "action_held" in data:
            chef.action_held = bool(data["action_held"])

        if data.get("dash"):
            self._trigger_dash(chef)
        if data.get("grab"):
            self._trigger_grab_or_place(chef)
        if data.get("throw"):
            self._trigger_throw(chef)

    def _trigger_dash(self, chef: ChefActor):
        if chef.dash_cd > 0 or chef.dash_timer > 0:
            return
        chef.dash_timer = DASH_DURATION
        chef.dash_cd = DASH_COOLDOWN
        dx = chef.in_dx if math.hypot(chef.in_dx, chef.in_dz) > 0.15 else chef.facing_x
        dz = chef.in_dz if math.hypot(chef.in_dx, chef.in_dz) > 0.15 else chef.facing_z
        m = math.hypot(dx, dz) or 1.0
        chef.dash_dx = dx / m
        chef.dash_dz = dz / m
        self._push_event("dash", x=round(chef.x, 2), z=round(chef.z, 2), color=chef.color)

    def _get_target_tile(self, chef: ChefActor) -> dict | None:
        # Look 0.68 tiles in front of the chef
        tx = chef.x + chef.facing_x * 0.68
        tz = chef.z + chef.facing_z * 0.68
        c = int(math.floor(tx))
        r = int(math.floor(tz))
        t = self.tiles.get(f"{c},{r}")
        if t and t["type"] != "floor":
            return t
        # Fallback: check slightly closer or slightly further
        for dist in (0.52, 0.86):
            c2 = int(math.floor(chef.x + chef.facing_x * dist))
            r2 = int(math.floor(chef.z + chef.facing_z * dist))
            t2 = self.tiles.get(f"{c2},{r2}")
            if t2 and t2["type"] != "floor":
                return t2
        return t

    # ---------------------------------------------------------------------
    # Core Overcooked! 2 Grab / Place / Combine / Serve Logic!
    # ---------------------------------------------------------------------
    def _try_combine_into_container(self, container: dict, item: dict) -> bool:
        """Attempt to put `item` into `container` (pot, pan, or plate). Returns True if consumed."""
        ckind = container["kind"]
        ikind = item["kind"]

        # 1. Into a Soup Pot (accepts up to 3 matching chopped soup veggies, or pours into plate handled elsewhere)
        if ckind == "pot":
            if container["burnt"]:
                return False
            if ikind.endswith("_chopped"):
                base = ikind.replace("_chopped", "")
                if base in SOUP_INGREDIENTS and len(container["contents"]) < 3:
                    # All 3 soup ingredients in a pot must match (or pot is empty)
                    if not container["contents"] or container["contents"][0] == ikind:
                        container["contents"].append(ikind)
                        # Adding a fresh ingredient slows cook progress proportionally (classic Overcooked!)
                        container["cook"] = container["cook"] * ((len(container["contents"]) - 1) / len(container["contents"]))
                        container["burn"] = 0.0
                        container["cooked_soup"] = None
                        self._push_event("plop", ingredient=base)
                        return True
            return False

        # 2. Into a Frying Pan (accepts 1 chopped meat!)
        if ckind == "pan":
            if container["burnt"]:
                return False
            if ikind == "meat_chopped" and len(container["contents"]) == 0:
                container["contents"].append(ikind)
                container["cook"] = 0.0
                container["burn"] = 0.0
                container["cooked_item"] = None
                self._push_event("sizzle")
                return True
            return False

        # 3. Into a Clean Plate!
        if ckind == "plate" and not container["dirty"]:
            # Direct chopped veggie, bun, or cooked meat
            if _can_add_to_plate(container, ikind):
                container["items"].append(ikind)
                self._push_event("plate_add")
                return True
            return False

        return False

    def _try_transfer_cookware_to_plate(self, cookware: dict, plate: dict) -> bool:
        """Pour finished soup from pot OR cooked patty from pan onto a clean plate!"""
        if plate["kind"] != "plate" or plate.get("dirty"):
            return False
        if cookware["kind"] == "pot" and cookware.get("cooked_soup") and not cookware.get("burnt"):
            if _can_add_to_plate(plate, cookware["cooked_soup"]):
                plate["items"].append(cookware["cooked_soup"])
                # Empty the pot!
                cookware["contents"] = []
                cookware["cook"] = 0.0
                cookware["burn"] = 0.0
                cookware["cooked_soup"] = None
                self._push_event("pour")
                return True
        if cookware["kind"] == "pan" and cookware.get("cooked_item") and not cookware.get("burnt"):
            if _can_add_to_plate(plate, cookware["cooked_item"]):
                plate["items"].append(cookware["cooked_item"])
                cookware["contents"] = []
                cookware["cook"] = 0.0
                cookware["burn"] = 0.0
                cookware["cooked_item"] = None
                self._push_event("plate_add")
                return True
        return False

    def _deliver_plate(self, plate: dict, tile: dict):
        """Deliver a plated dish on the Serving Pass Conveyor Belt!"""
        rid = _identify_plate_recipe(plate["items"])
        # Match leftmost matching order first (Overcooked! 2 streak rule!)
        match_idx = -1
        if rid:
            for idx, o in enumerate(self.orders):
                if o["recipe_id"] == rid:
                    match_idx = idx
                    break

        if match_idx >= 0:
            order = self.orders.pop(match_idx)
            # Serving the LEFTMOST order (idx == 0) builds the Tip Multiplier up to x4!
            if match_idx == 0:
                self.streak += 1
                self.tip_multiplier = min(4, 1 + self.streak)
            else:
                self.streak = 0
                self.tip_multiplier = 1

            patience = order["time_left"] / max(1.0, order["duration"])
            raw_tip = 16 if patience > 0.55 else (10 if patience > 0.25 else 4)
            tip_bonus = raw_tip * self.tip_multiplier
            gained = order["base_points"] + tip_bonus
            self.score += gained
            self.tips_earned += tip_bonus
            self.delivered_count += 1
            self._push_event(
                "serve_ok",
                x=tile["c"] + 0.5,
                z=tile["r"] + 0.5,
                points=gained,
                tip=tip_bonus,
                mult=self.tip_multiplier,
                name=order["name"],
            )
            if len(self.orders) < 2:
                self._spawn_order()
        else:
            # Wrong dish served! Resets multiplier & gives buzz!
            self.streak = 0
            self.tip_multiplier = 1
            self._push_event("serve_bad", x=tile["c"] + 0.5, z=tile["r"] + 0.5)

        # Schedule plate to return DIRTY on the Plate Return counter!
        self.pending_plate_returns.append(PLATE_RETURN_DELAY)

    def _trigger_grab_or_place(self, chef: ChefActor):
        tile = self._get_target_tile(chef)

        # 1. If chef hands are empty -> try picking up nearby floor item if facing floor!
        if chef.holding is None and (not tile or tile["type"] == "floor"):
            best_i = -1
            best_d = 0.95
            for i, fi in enumerate(self.floor_items):
                d = math.hypot(fi["x"] - chef.x, fi["z"] - chef.z)
                if d < best_d:
                    best_d = d
                    best_i = i
            if best_i >= 0:
                chef.holding = self.floor_items.pop(best_i)["item"]
                self._push_event("pickup")
                return

        if not tile or tile["type"] in ("floor", "gap"):
            # Drop held non-cookware item gently on floor (never drop extinguisher/pot accidentally into void)
            if chef.holding is not None:
                self.floor_items.append({
                    "id": self._uid(),
                    "x": chef.x + chef.facing_x * 0.42,
                    "z": chef.z + chef.facing_z * 0.42,
                    "item": chef.holding,
                })
                chef.holding = None
                self._push_event("place")
            return

        ttype = tile["type"]
        titem = tile["item"]
        held = chef.holding

        # --- TRASH BIN ---
        if ttype == "trash" and held is not None:
            if held["kind"] in ("pot", "pan"):
                # Empty contents / burnt ruin from pot or pan while keeping cookware!
                held["contents"] = []
                held["cook"] = 0.0
                held["burn"] = 0.0
                held["burnt"] = False
                if "cooked_soup" in held:
                    held["cooked_soup"] = None
                if "cooked_item" in held:
                    held["cooked_item"] = None
                self._push_event("trash")
            elif held["kind"] == "plate":
                held["items"] = []
                self._push_event("trash")
            elif held["kind"] != "extinguisher":
                chef.holding = None
                self._push_event("trash")
            return

        # --- SERVING PASS CONVEYOR BELT ---
        if ttype == "serve":
            if held and held["kind"] == "plate" and not held["dirty"] and held["items"]:
                self._deliver_plate(held, tile)
                chef.holding = None
                return
            return

        # --- DIRTY PLATE RETURN COUNTER ---
        if ttype == "plate_return":
            if held is None and tile["dirty_stack"] > 0:
                tile["dirty_stack"] -= 1
                chef.holding = _make_plate(dirty=True)
                self._push_event("pickup")
            return

        # --- DISHWASHING SINK ---
        if ttype == "sink":
            if held and held["kind"] == "plate" and held["dirty"]:
                tile["dirty_stack"] += 1
                chef.holding = None
                self._push_event("place")
                return
            if held is None and tile["clean_stack"] > 0:
                tile["clean_stack"] -= 1
                chef.holding = _make_plate(dirty=False)
                self._push_event("pickup")
                return
            return

        # --- INGREDIENT CRATE ---
        if ttype == "crate":
            if held is None:
                if titem is not None:
                    chef.holding = titem
                    tile["item"] = None
                else:
                    chef.holding = _new_item(tile["crate_kind"], chop=0.0)
                self._push_event("pickup")
                return
            # Allow resting an item on top of an empty crate or combining!
            if titem is None:
                tile["item"] = held
                chef.holding = None
                self._push_event("place")
                return

        # --- GENERIC COUNTER / CHOPPING BOARD / STOVE ---
        # A. Hands Empty -> Pick up item from counter/board/stove!
        if held is None:
            if titem is not None:
                chef.holding = titem
                tile["item"] = None
                self._push_event("pickup")
            return

        # B. Tile Empty -> Place held item onto tile (Stoves ONLY accept Pots & Pans!)
        if titem is None:
            if ttype == "stove" and held["kind"] not in ("pot", "pan"):
                return
            tile["item"] = held
            chef.holding = None
            self._push_event("place")
            return

        # C. Both Chef AND Tile have items -> Smart Overcooked! 2 Combining & Pouring!
        # Case 1: Pour/serve held pot/pan onto plate on counter!
        if held["kind"] in ("pot", "pan") and titem["kind"] == "plate":
            if self._try_transfer_cookware_to_plate(held, titem):
                return
        # Case 2: Bring held plate directly to pot/pan on stove to scoop it out!
        if held["kind"] == "plate" and titem["kind"] in ("pot", "pan"):
            if self._try_transfer_cookware_to_plate(titem, held):
                return
        # Case 3: Drop held ingredient into pot/pan/plate on counter!
        if self._try_combine_into_container(titem, held):
            chef.holding = None
            return
        # Case 4: Scoop ingredient from counter onto held plate/pot/pan!
        if self._try_combine_into_container(held, titem):
            tile["item"] = None
            return

    # ---------------------------------------------------------------------
    # Overcooked! 2 THROWING MECHANIC (Arcing Throw across gaps & into pots!)
    # ---------------------------------------------------------------------
    def _trigger_throw(self, chef: ChefActor):
        held = chef.holding
        if held is None:
            return
        # Only raw/chopped ingredients and buns can be thrown (classic Overcooked! 2 rule: can't throw heavy pots/extinguishers/plates with soup!)
        if held["kind"] in ("pot", "pan", "extinguisher", "plate"):
            # Gently drop plates if empty? In Overcooked 2 you can only throw raw/chopped ingredients!
            self._push_event("cannot_throw")
            return

        spd = 5.4
        self.thrown_items.append({
            "id": self._uid(),
            "x": chef.x + chef.facing_x * 0.42,
            "y": 0.92,
            "z": chef.z + chef.facing_z * 0.42,
            "vx": chef.facing_x * spd,
            "vy": 2.55,
            "vz": chef.facing_z * spd,
            "item": held,
            "thrower_idx": chef.idx,
            "age": 0.0,
        })
        chef.holding = None
        self._push_event("throw", x=round(chef.x, 2), z=round(chef.z, 2))

    # ---------------------------------------------------------------------
    # 20 Hz Server Tick
    # ---------------------------------------------------------------------
    def tick(self, dt: float):
        if self.phase != "playing":
            return

        self.match_elapsed += dt
        self.time_left = max(0.0, self.time_left - dt)

        # 1. Move Chefs + Solid Counter/Gap Collision + Chef-to-Chef Bumping
        for chef in self.chefs:
            chef.dash_cd = max(0.0, chef.dash_cd - dt)
            chef.chopping = False
            chef.washing = False
            chef.spraying = False

            if chef.dash_timer > 0:
                chef.dash_timer = max(0.0, chef.dash_timer - dt)
                vx = chef.dash_dx * DASH_SPEED
                vz = chef.dash_dz * DASH_SPEED
            else:
                vx = chef.in_dx * WALK_SPEED
                vz = chef.in_dz * WALK_SPEED

            chef.vx = vx
            chef.vz = vz

            # Sub-step movement so chefs slide smoothly along counters without snagging
            nx = chef.x + vx * dt
            if self._is_walkable(nx, chef.z):
                chef.x = nx
            nz = chef.z + vz * dt
            if self._is_walkable(chef.x, nz):
                chef.z = nz

        # Soft chef-to-chef bump separation (fun Overcooked! 2 pushing!)
        for i in range(len(self.chefs)):
            for j in range(i + 1, len(self.chefs)):
                a, b = self.chefs[i], self.chefs[j]
                dx, dz = b.x - a.x, b.z - a.z
                d = math.hypot(dx, dz)
                min_d = CHEF_RADIUS * 1.95
                if 0.001 < d < min_d:
                    push = (min_d - d) * 0.5
                    ux, uz = dx / d, dz / d
                    if self._is_walkable(a.x - ux * push, a.z - uz * push):
                        a.x -= ux * push
                        a.z -= uz * push
                    if self._is_walkable(b.x + ux * push, b.z + uz * push):
                        b.x += ux * push
                        b.z += uz * push

        # 2. Hold-Action Interactions: Chopping, Dishwashing & Fire Extinguishing!
        for chef in self.chefs:
            if not chef.action_held:
                continue
            tile = self._get_target_tile(chef)
            if not tile:
                continue

            # A. Spray Fire Extinguisher!
            if chef.holding and chef.holding["kind"] == "extinguisher":
                chef.spraying = True
                # Extinguish fire on target tile or adjacent tiles in spray cone!
                for t in self.tiles.values():
                    if t["fire"] > 0:
                        d = math.hypot((t["c"] + 0.5) - chef.x, (t["r"] + 0.5) - chef.z)
                        if d < 2.1:
                            t["fire"] = max(0.0, t["fire"] - dt / EXTINGUISH_TIME)
                            if t["fire"] == 0.0:
                                self._push_event("fire_out", x=t["c"] + 0.5, z=t["r"] + 0.5)
                continue

            # B. Chop raw ingredient on Chopping Board (hands must be empty!)
            if chef.holding is None and tile["type"] == "chop" and tile["item"] is not None:
                it = tile["item"]
                if it["kind"] in CHOPPABLE:
                    chef.chopping = True
                    it["chop"] = min(1.0, it.get("chop", 0.0) + dt / CHOP_TIME)
                    if it["chop"] >= 1.0:
                        it["kind"] = f"{it['kind']}_chopped"
                        it["chop"] = 1.0
                        self._push_event("chop_done", x=tile["c"] + 0.5, z=tile["r"] + 0.5)
                continue

            # C. Wash dirty plate at Sink (hands must be empty!)
            if chef.holding is None and tile["type"] == "sink" and tile["dirty_stack"] > 0:
                chef.washing = True
                tile["wash"] = min(1.0, tile["wash"] + dt / WASH_TIME)
                if tile["wash"] >= 1.0:
                    tile["wash"] = 0.0
                    tile["dirty_stack"] -= 1
                    tile["clean_stack"] += 1
                    self._push_event("wash_done", x=tile["c"] + 0.5, z=tile["r"] + 0.5)
                continue

        # 3. Parabolic 3D Thrown Ingredients (Auto-Catch, Auto-Pot, Auto-Counter!)
        for i in range(len(self.thrown_items) - 1, -1, -1):
            th = self.thrown_items[i]
            th["age"] += dt
            th["x"] += th["vx"] * dt
            th["z"] += th["vz"] * dt
            th["vy"] -= 13.5 * dt
            th["y"] += th["vy"] * dt

            # Check mid-air teammate AUTO-CATCH!
            caught = False
            if th["age"] > 0.08:
                for ch in self.chefs:
                    if ch.idx == th["thrower_idx"] or ch.holding is not None:
                        continue
                    if math.hypot(ch.x - th["x"], ch.z - th["z"]) < 0.58 and th["y"] < 1.35:
                        ch.holding = th["item"]
                        self.thrown_items.pop(i)
                        self._push_event("catch", x=round(ch.x, 2), z=round(ch.z, 2))
                        caught = True
                        break
            if caught:
                continue

            # Bounce off outer kitchen walls so thrown items NEVER vanish into outer space!
            if th["x"] < 0.12 or th["x"] > self.cols - 0.12:
                th["x"] = max(0.12, min(self.cols - 0.12, th["x"]))
                th["vx"] *= -0.35
                th["vy"] = min(th["vy"], -0.4)
            if th["z"] < 0.12 or th["z"] > self.rows - 0.12:
                th["z"] = max(0.12, min(self.rows - 0.12, th["z"]))
                th["vz"] *= -0.35
                th["vy"] = min(th["vy"], -0.4)

            c = int(math.floor(th["x"]))
            r = int(math.floor(th["z"]))
            tile = self.tiles.get(f"{c},{r}")

            if not tile:
                self.thrown_items.pop(i)
                continue

            # Authentic Overcooked! 2 pot/pan/plate magnetic catch: passing over a pot/pan/plate drops right in!
            if tile["item"] is not None and tile["item"]["kind"] in ("pot", "pan", "plate") and th["y"] <= 1.38 and th["age"] > 0.05:
                if self._try_combine_into_container(tile["item"], th["item"]):
                    self.thrown_items.pop(i)
                    continue

            if tile["type"] != "floor" and tile["type"] != "gap" and th["y"] <= 0.86 and th["vy"] < 0:
                landed = False
                if tile["type"] == "trash":
                    self._push_event("trash")
                    landed = True
                elif tile["item"] is not None:
                    if self._try_combine_into_container(tile["item"], th["item"]):
                        landed = True
                elif tile["type"] in ("counter", "chop", "crate"):
                    tile["item"] = th["item"]
                    self._push_event("place")
                    landed = True

                if landed:
                    self.thrown_items.pop(i)
                    continue
                else:
                    th["vx"] *= -0.35
                    th["vz"] *= -0.35
                    th["vy"] = 1.4

            if th["y"] <= 0.16:
                if tile["type"] == "gap":
                    # Fell into the gap!
                    self.thrown_items.pop(i)
                else:
                    self.floor_items.append({
                        "id": self._uid(),
                        "x": max(0.5, min(self.cols - 0.5, th["x"])),
                        "z": max(0.5, min(self.rows - 0.5, th["z"])),
                        "item": th["item"],
                    })
                    self.thrown_items.pop(i)
                    self._push_event("place")

        # 4. Stoves: Boil Soup Pots, Sear Frying Pans, Overheat Warnings & Fire Spread!
        burning_tiles = []
        for t in self.tiles.values():
            if t["fire"] > 0:
                burning_tiles.append(t)
                t["fire"] = min(1.0, t["fire"] + dt * 0.08)
                continue

            if t["type"] != "stove" or not t["item"]:
                continue

            it = t["item"]
            # --- SOUP POT ---
            if it["kind"] == "pot" and len(it["contents"]) > 0 and not it["burnt"]:
                if it["cook"] < 1.0:
                    # Cooks smoothly; 3 ingredients take full soup cook time
                    rate = 1.0 / (COOK_SOUP_TIME * (len(it["contents"]) / 3.0))
                    it["cook"] = min(1.0, it["cook"] + dt * rate)
                    if it["cook"] >= 1.0 and len(it["contents"]) == 3:
                        base = it["contents"][0].replace("_chopped", "")
                        it["cooked_soup"] = f"{base}_soup_cooked"
                        self._push_event("cook_done", x=t["c"] + 0.5, z=t["r"] + 0.5)
                elif len(it["contents"]) == 3:
                    # Finished soup left on burner -> starts overheating & catches fire!
                    it["burn"] = min(1.0, it["burn"] + dt / BURN_GRACE_TIME)
                    if it["burn"] >= 1.0:
                        it["burnt"] = True
                        it["cooked_soup"] = None
                        t["fire"] = 1.0
                        self._push_event("fire_start", x=t["c"] + 0.5, z=t["r"] + 0.5)

            # --- FRYING PAN ---
            elif it["kind"] == "pan" and len(it["contents"]) > 0 and not it["burnt"]:
                if it["cook"] < 1.0:
                    it["cook"] = min(1.0, it["cook"] + dt / COOK_PAN_TIME)
                    if it["cook"] >= 1.0:
                        it["cooked_item"] = "meat_cooked"
                        self._push_event("cook_done", x=t["c"] + 0.5, z=t["r"] + 0.5)
                else:
                    it["burn"] = min(1.0, it["burn"] + dt / (BURN_GRACE_TIME * 0.85))
                    if it["burn"] >= 1.0:
                        it["burnt"] = True
                        it["cooked_item"] = None
                        t["fire"] = 1.0
                        self._push_event("fire_start", x=t["c"] + 0.5, z=t["r"] + 0.5)

        # Gentle fire spread if left completely unextinguished for a long time
        if burning_tiles and random.random() < dt * 0.045:
            src = random.choice(burning_tiles)
            for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nb = self.tiles.get(f"{src['c'] + dc},{src['r'] + dr}")
                if nb and nb["type"] not in ("floor", "gap", "serve", "sink") and nb["fire"] == 0:
                    nb["fire"] = 0.7
                    self._push_event("fire_start", x=nb["c"] + 0.5, z=nb["r"] + 0.5)
                    break

        # 5. Dirty Plate Returns
        for i in range(len(self.pending_plate_returns) - 1, -1, -1):
            self.pending_plate_returns[i] -= dt
            if self.pending_plate_returns[i] <= 0:
                self.pending_plate_returns.pop(i)
                ret_tile = next((t for t in self.tiles.values() if t["type"] == "plate_return"), None)
                if ret_tile:
                    ret_tile["dirty_stack"] += 1

        # 6. Order Timers & Spawning
        for i in range(len(self.orders) - 1, -1, -1):
            o = self.orders[i]
            o["time_left"] -= dt
            if o["time_left"] <= 0:
                self.orders.pop(i)
                self.score = max(0, self.score - 10)
                self.failed_count += 1
                self.streak = 0
                self.tip_multiplier = 1
                self._push_event("order_expired", name=o["name"])

        self.order_spawn_timer -= dt
        spawn_interval = 11.5 if self.player_mode == 2 else 9.0
        if self.order_spawn_timer <= 0 or len(self.orders) == 0:
            self._spawn_order()
            self.order_spawn_timer = spawn_interval

        # 7. End of Shift!
        if self.time_left <= 0:
            self._finish_shift()

    def _is_walkable(self, x: float, z: float) -> bool:
        r = CHEF_RADIUS
        for ox, oz in ((-r, -r), (r, -r), (-r, r), (r, r)):
            c = int(math.floor(x + ox))
            row = int(math.floor(z + oz))
            if c < 0 or c >= self.cols or row < 0 or row >= self.rows:
                return False
            t = self.tiles.get(f"{c},{row}")
            if not t or t["type"] != "floor":
                return False
        return True

    def _finish_shift(self):
        self.phase = "gameover"
        kdef = KITCHENS[self.kitchen_id]
        thresholds = kdef["stars_3p"] if self.player_mode == 3 else kdef["stars_2p"]
        stars = sum(1 for th in thresholds if self.score >= th)
        self.last_summary = {
            "kitchen_name": kdef["name"],
            "player_mode": self.player_mode,
            "score": self.score,
            "tips": self.tips_earned,
            "delivered": self.delivered_count,
            "failed": self.failed_count,
            "stars": stars,
            "thresholds": thresholds,
        }
        self._push_event("shift_end", stars=stars, score=self.score)

    # ---------------------------------------------------------------------
    # Compact Network Snapshot for 60 FPS Smooth Client Rendering
    # ---------------------------------------------------------------------
    def snapshot_for(self, pid: str) -> dict:
        me = self.get_player(pid)
        kdef = KITCHENS[self.kitchen_id]
        thresholds = kdef["stars_3p"] if self.player_mode == 3 else kdef["stars_2p"]
        return {
            "type": "kitchen_state",
            "code": self.code,
            "host_id": self.host_id,
            "you_id": pid,
            "you_seat": me.seat if me else 0,
            "you_active_chef": me.active_chef_idx if me else 0,
            "phase": self.phase,
            "kitchen_id": self.kitchen_id,
            "kitchen_name": kdef["name"],
            "theme": kdef["theme"],
            "player_mode": self.player_mode,
            "control_mode": self.control_mode,
            "cols": self.cols,
            "rows": self.rows,
            "time_left": round(self.time_left, 1),
            "score": self.score,
            "tips_earned": self.tips_earned,
            "tip_multiplier": self.tip_multiplier,
            "thresholds": thresholds,
            "orders": [
                {
                    "id": o["id"],
                    "recipe_id": o["recipe_id"],
                    "name": o["name"],
                    "icons": o["icons"],
                    "method": o["method"],
                    "pct": round(max(0.0, o["time_left"] / max(1.0, o["duration"])), 3),
                }
                for o in self.orders
            ],
            "players": [
                {
                    "id": p.id,
                    "name": p.name,
                    "seat": p.seat,
                    "connected": p.connected,
                    "active_chef": p.active_chef_idx,
                }
                for p in sorted(self.players, key=lambda x: x.seat)
            ],
            "chefs": [
                {
                    "idx": ch.idx,
                    "owner_seat": ch.owner_seat,
                    "name": ch.name,
                    "color": ch.color,
                    "x": round(ch.x, 3),
                    "z": round(ch.z, 3),
                    "fx": round(ch.facing_x, 2),
                    "fz": round(ch.facing_z, 2),
                    "vx": round(ch.vx, 2),
                    "vz": round(ch.vz, 2),
                    "holding": ch.holding,
                    "chopping": ch.chopping,
                    "washing": ch.washing,
                    "spraying": ch.spraying,
                    "dashing": ch.dash_timer > 0,
                }
                for ch in self.chefs
            ],
            "tiles": [
                {
                    "c": t["c"],
                    "r": t["r"],
                    "type": t["type"],
                    "crate_kind": t["crate_kind"],
                    "item": t["item"],
                    "fire": round(t["fire"], 2),
                    "wash": round(t["wash"], 2),
                    "dirty_stack": t["dirty_stack"],
                    "clean_stack": t["clean_stack"],
                }
                for t in self.tiles.values()
                if t["type"] != "floor"
            ],
            "floor_items": self.floor_items,
            "thrown_items": [
                {
                    "id": th["id"],
                    "x": round(th["x"], 2),
                    "y": round(th["y"], 2),
                    "z": round(th["z"], 2),
                    "kind": th["item"]["kind"],
                }
                for th in self.thrown_items
            ],
            "events": self.events[-10:],
            "summary": self.last_summary,
        }
