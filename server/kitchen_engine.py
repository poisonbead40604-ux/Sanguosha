"""Overcooked! 2-style Co-op Kitchen Simulation Engine (2-Player & 3-Player).

18 Handcrafted Kitchens across 6 Themed Worlds (all playable in 2P & 3P):
  World 1 — Onion Kingdom Bistro (Soups & Salads)
  World 2 — Coastal Harbor (Split-Gap Throwing & Burgers)
  World 3 — Kyoto Sushi Dojo (Fish & Cucumber Maki + Soups)
  World 4 — Italian Trattoria (Bolognese & Mushroom Pasta)
  World 5 — Neon Night Market (High-Speed Alleyways & Bridges)
  World 6 — Royal Banquet Hall (Full 10-Recipe Master Challenges)

10 Authentic Overcooked! 2 Recipes:
  - Onion Soup, Tomato Soup, Mushroom Soup (3 chopped veggies boiled in Pot)
  - Garden Salad (chopped lettuce + tomato on Plate)
  - Classic Burger, Deluxe Burger (seared meat in Pan + bun + optional toppings)
  - Fish Sushi Maki, Cucumber Sushi Maki (boiled rice in Pot + nori + chopped fish/cucumber)
  - Bolognese Pasta, Mushroom Pasta (boiled pasta in Pot + seared meat/mushroom in Pan)
"""
from __future__ import annotations

import math
import random
import string
from dataclasses import dataclass

# =========================================================================
# Recipes & Ingredients
# =========================================================================

CHOPPABLE = {"onion", "tomato", "mushroom", "lettuce", "meat", "fish", "cucumber"}
SOUP_INGREDIENTS = {"onion", "tomato", "mushroom"}
BOIL_SOLO_INGREDIENTS = {"rice", "pasta"}  # Raw straight into pot -> rice_cooked / pasta_cooked!
FRY_INGREDIENTS = {"meat_chopped", "mushroom_chopped"}  # -> meat_cooked / mushroom_fried

RECIPES: dict[str, dict] = {
    "onion_soup": {
        "id": "onion_soup",
        "name": "Onion Soup",
        "base_points": 60,
        "duration": 72.0,
        "method": "pot",
        "icons": ["onion", "onion", "onion"],
        "requires": [("onion_soup_cooked", 1)],
    },
    "tomato_soup": {
        "id": "tomato_soup",
        "name": "Tomato Soup",
        "base_points": 60,
        "duration": 72.0,
        "method": "pot",
        "icons": ["tomato", "tomato", "tomato"],
        "requires": [("tomato_soup_cooked", 1)],
    },
    "mushroom_soup": {
        "id": "mushroom_soup",
        "name": "Mushroom Soup",
        "base_points": 65,
        "duration": 74.0,
        "method": "pot",
        "icons": ["mushroom", "mushroom", "mushroom"],
        "requires": [("mushroom_soup_cooked", 1)],
    },
    "salad": {
        "id": "salad",
        "name": "Garden Salad",
        "base_points": 45,
        "duration": 58.0,
        "method": "chop",
        "icons": ["lettuce", "tomato"],
        "requires": [("lettuce_chopped", 1), ("tomato_chopped", 1)],
    },
    "plain_burger": {
        "id": "plain_burger",
        "name": "Classic Burger",
        "base_points": 65,
        "duration": 72.0,
        "method": "pan",
        "icons": ["bun", "meat_cooked"],
        "requires": [("bun", 1), ("meat_cooked", 1)],
    },
    "deluxe_burger": {
        "id": "deluxe_burger",
        "name": "Deluxe Burger",
        "base_points": 95,
        "duration": 86.0,
        "method": "pan",
        "icons": ["bun", "meat_cooked", "lettuce", "tomato"],
        "requires": [("bun", 1), ("meat_cooked", 1), ("lettuce_chopped", 1), ("tomato_chopped", 1)],
    },
    "fish_sushi": {
        "id": "fish_sushi",
        "name": "Salmon Maki",
        "base_points": 75,
        "duration": 76.0,
        "method": "sushi",
        "icons": ["nori", "rice_cooked", "fish"],
        "requires": [("nori", 1), ("rice_cooked", 1), ("fish_chopped", 1)],
    },
    "cucumber_sushi": {
        "id": "cucumber_sushi",
        "name": "Kappa Maki",
        "base_points": 70,
        "duration": 74.0,
        "method": "sushi",
        "icons": ["nori", "rice_cooked", "cucumber"],
        "requires": [("nori", 1), ("rice_cooked", 1), ("cucumber_chopped", 1)],
    },
    "bolognese_pasta": {
        "id": "bolognese_pasta",
        "name": "Bolognese",
        "base_points": 85,
        "duration": 82.0,
        "method": "pasta",
        "icons": ["pasta_cooked", "meat_cooked"],
        "requires": [("pasta_cooked", 1), ("meat_cooked", 1)],
    },
    "mushroom_pasta": {
        "id": "mushroom_pasta",
        "name": "Fungi Pasta",
        "base_points": 85,
        "duration": 82.0,
        "method": "pasta",
        "icons": ["pasta_cooked", "mushroom_fried"],
        "requires": [("pasta_cooked", 1), ("mushroom_fried", 1)],
    },
}

# =========================================================================
# 18 Handcrafted Kitchen Maps (13 cols x 8 rows — ALL verified walkable!)
# Tile legend:
#   . = floor   # = counter   C = chopping board   S = stove+pot   F = stove+pan
#   D = serving conveyor      R = plate return     W = sink        T = trash
#   X = fire extinguisher     G = throwable gap    P = clean plate counter
# Crates:
#   O = Onion   A = Tomato    M = Mushroom   L = Lettuce   B = Bun   K = Meat
#   E = Rice    N = Nori      I = Fish       U = Cucumber  V = Pasta
# =========================================================================

KITCHENS: dict[str, dict] = {
    # --- WORLD 1: ONION KINGDOM BISTRO ---
    "bistro": {
        "id": "bistro", "code": "1-1", "world": "Onion Bistro",
        "name": "Onion Kingdom Bistro",
        "subtitle": "Soups & Salads • 3 Pots • Classic Open Kitchen",
        "duration": 180.0, "theme": "bistro",
        "recipes": ["onion_soup", "tomato_soup", "mushroom_soup", "salad"],
        "stars_2p": [180, 320, 480], "stars_3p": [240, 420, 620],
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
    "soup_express": {
        "id": "soup_express", "code": "1-2", "world": "Onion Bistro",
        "name": "Broth Street Express",
        "subtitle": "All 3 Soups • 4 Pots • High-Speed Boiling Line",
        "duration": 180.0, "theme": "bistro",
        "recipes": ["onion_soup", "tomato_soup", "mushroom_soup"],
        "stars_2p": [200, 350, 520], "stars_3p": [270, 460, 680],
        "grid": [
            "#S#S#S#S##D#D",
            "O...........R",
            "A..C.....C..W",
            "M..#.....#..#",
            "#..C.....C..P",
            "#...........P",
            "#...........#",
            "##X###P###T##",
        ],
        "spawns": [(5.5, 3.5), (7.5, 3.5), (6.5, 5.5)],
    },
    "salad_courtyard": {
        "id": "salad_courtyard", "code": "1-3", "world": "Onion Bistro",
        "name": "Garden Courtyard",
        "subtitle": "Salads & Tomato Soup • Central Prep Square",
        "duration": 175.0, "theme": "bistro",
        "recipes": ["salad", "tomato_soup", "onion_soup"],
        "stars_2p": [190, 340, 500], "stars_3p": [260, 450, 650],
        "grid": [
            "##S#S#####D#D",
            "L...........R",
            "A...C#P#C...W",
            "O...#...#...#",
            "#...C#P#C...P",
            "#...........P",
            "#...........#",
            "##X#######T##",
        ],
        "spawns": [(2.5, 3.5), (10.5, 3.5), (6.5, 5.5)],
    },

    # --- WORLD 2: COASTAL HARBOR ---
    "split_throw": {
        "id": "split_throw", "code": "2-1", "world": "Coastal Harbor",
        "name": "Throw Pass Kitchen",
        "subtitle": "Divided Gap — THROW across! • 2 Pots & 2 Pans",
        "duration": 180.0, "theme": "coastal",
        "recipes": ["onion_soup", "tomato_soup", "plain_burger", "deluxe_burger"],
        "stars_2p": [180, 320, 480], "stars_3p": [240, 430, 640],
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
        "spawns": [(3.0, 2.2), (9.5, 2.2), (3.0, 5.8)],
    },
    "pier_grill": {
        "id": "pier_grill", "code": "2-2", "world": "Coastal Harbor",
        "name": "Harbor Burger Pier",
        "subtitle": "Classic & Deluxe Burgers • 3 Sizzling Pans",
        "duration": 180.0, "theme": "coastal",
        "recipes": ["plain_burger", "deluxe_burger", "salad"],
        "stars_2p": [200, 350, 520], "stars_3p": [270, 460, 680],
        "grid": [
            "##F#F#F###D#D",
            "K...........R",
            "B...C#C#C...W",
            "L...........P",
            "A...........P",
            "#....#P#....#",
            "#...........#",
            "##X#######T##",
        ],
        "spawns": [(3.5, 4.5), (9.5, 4.5), (6.5, 6.5)],
    },
    "twin_islands": {
        "id": "twin_islands", "code": "2-3", "world": "Coastal Harbor",
        "name": "Twin Pier Islands",
        "subtitle": "Double Pass Counter + Wide Throw Lanes • Burgers & Soups",
        "duration": 185.0, "theme": "coastal",
        "recipes": ["plain_burger", "deluxe_burger", "tomato_soup"],
        "stars_2p": [190, 340, 510], "stars_3p": [260, 450, 660],
        "grid": [
            "#S#S##G##F#F#",
            "K.....G.....D",
            "A.....#.....D",
            "L..C..G..C..R",
            "B..C..#..C..W",
            "#.....G.....P",
            "#.....G.....P",
            "##X###G###T##",
        ],
        "spawns": [(3.5, 1.5), (9.5, 1.5), (9.5, 5.5)],
    },

    # --- WORLD 3: KYOTO SUSHI DOJO ---
    "dojo_roll": {
        "id": "dojo_roll", "code": "3-1", "world": "Sushi Dojo",
        "name": "Kyoto Sushi Counter",
        "subtitle": "NEW! Salmon & Kappa Maki • Boil Rice + Chop Fish & Nori",
        "duration": 180.0, "theme": "dojo",
        "recipes": ["fish_sushi", "cucumber_sushi"],
        "stars_2p": [200, 360, 540], "stars_3p": [280, 480, 700],
        "grid": [
            "##S#S#S###D#D",
            "E...........R",
            "N...C#C#C...W",
            "I...........P",
            "U...........P",
            "#....#P#....#",
            "#...........#",
            "##X#######T##",
        ],
        "spawns": [(3.5, 4.5), (9.5, 4.5), (6.5, 6.5)],
    },
    "tea_house": {
        "id": "tea_house", "code": "3-2", "world": "Sushi Dojo",
        "name": "Bamboo Tea House",
        "subtitle": "Sushi + Mushroom & Onion Soups • Zen Split Throw",
        "duration": 185.0, "theme": "dojo",
        "recipes": ["fish_sushi", "cucumber_sushi", "mushroom_soup", "onion_soup"],
        "stars_2p": [200, 360, 540], "stars_3p": [280, 490, 720],
        "grid": [
            "#S#S##G##S#S#",
            "E.....G.....D",
            "I.....#.....D",
            "U..C..G..C..R",
            "N..C..#..C..W",
            "M.....G.....P",
            "O.....G.....P",
            "##X###G###T##",
        ],
        "spawns": [(3.5, 1.5), (9.5, 1.5), (3.5, 5.5)],
    },
    "shogun_kitchen": {
        "id": "shogun_kitchen", "code": "3-3", "world": "Sushi Dojo",
        "name": "Shogun's Iron Kitchen",
        "subtitle": "Sushi + Burgers • 2 Rice Pots + 2 Grill Pans",
        "duration": 190.0, "theme": "dojo",
        "recipes": ["fish_sushi", "cucumber_sushi", "plain_burger", "deluxe_burger"],
        "stars_2p": [210, 380, 560], "stars_3p": [290, 500, 740],
        "grid": [
            "##S#S#F#F#D#D",
            "E...........R",
            "N..C..#..C..W",
            "I..#..P..#..P",
            "U..C..#..C..P",
            "K...........#",
            "B...........#",
            "#X#L##A###T##",
        ],
        "spawns": [(4.5, 1.5), (8.5, 1.5), (6.5, 6.5)],
    },

    # --- WORLD 4: ITALIAN TRATTORIA ---
    "pasta_alley": {
        "id": "pasta_alley", "code": "4-1", "world": "Italian Trattoria",
        "name": "Trattoria Pasta Bar",
        "subtitle": "NEW! Bolognese & Fungi Pasta • Boil Pasta + Sear Toppings",
        "duration": 180.0, "theme": "trattoria",
        "recipes": ["bolognese_pasta", "mushroom_pasta"],
        "stars_2p": [210, 370, 550], "stars_3p": [290, 500, 730],
        "grid": [
            "##S#S#F#F#D#D",
            "V...........R",
            "K...C#C#C...W",
            "M...........P",
            "#...........P",
            "#....#P#....#",
            "#...........#",
            "##X#######T##",
        ],
        "spawns": [(3.5, 4.5), (9.5, 4.5), (6.5, 6.5)],
    },
    "pizza_oven": {
        "id": "pizza_oven", "code": "4-2", "world": "Italian Trattoria",
        "name": "Little Italy Courtyard",
        "subtitle": "Pasta + Garden Salad + Tomato Soup • Cozy Prep Island",
        "duration": 185.0, "theme": "trattoria",
        "recipes": ["bolognese_pasta", "mushroom_pasta", "salad", "tomato_soup"],
        "stars_2p": [210, 380, 560], "stars_3p": [290, 510, 750],
        "grid": [
            "#S#S#S#F#F#DD",
            "V...........R",
            "K...C#P#C...W",
            "M...#...#...#",
            "A...C#P#C...P",
            "L...........P",
            "#...........#",
            "##X#######T##",
        ],
        "spawns": [(2.5, 3.5), (10.5, 3.5), (6.5, 6.5)],
    },
    "vesuvio_pass": {
        "id": "vesuvio_pass", "code": "4-3", "world": "Italian Trattoria",
        "name": "Vesuvio Throw Pass",
        "subtitle": "Throw Pasta & Veggies Over Gap • 2 Pots + 2 Pans",
        "duration": 190.0, "theme": "trattoria",
        "recipes": ["bolognese_pasta", "mushroom_pasta", "plain_burger"],
        "stars_2p": [210, 380, 560], "stars_3p": [290, 500, 740],
        "grid": [
            "#S#S##G##F#F#",
            "V.....G.....D",
            "K.....#.....D",
            "M..C..G..C..R",
            "B..C..#..C..W",
            "#.....G.....P",
            "#.....G.....P",
            "##X###G###T##",
        ],
        "spawns": [(3.5, 1.5), (9.5, 1.5), (3.5, 5.5)],
    },

    # --- WORLD 5: NEON NIGHT MARKET ---
    "neon_alley": {
        "id": "neon_alley", "code": "5-1", "world": "Neon Night Market",
        "name": "Neon Wok Alley",
        "subtitle": "4 Pots + 2 Pans • High-Tempo Soups & Pasta Corridor",
        "duration": 190.0, "theme": "nightmarket",
        "recipes": ["onion_soup", "mushroom_soup", "bolognese_pasta", "mushroom_pasta"],
        "stars_2p": [220, 400, 590], "stars_3p": [310, 530, 780],
        "grid": [
            "#S#S#S#S#F#F#",
            "O...........D",
            "M..C#C#C#C..D",
            "V...........R",
            "K...........W",
            "#...P###P...P",
            "#...........#",
            "##X#######T##",
        ],
        "spawns": [(3.5, 4.5), (9.5, 4.5), (6.5, 6.5)],
    },
    "street_grill": {
        "id": "street_grill", "code": "5-2", "world": "Neon Night Market",
        "name": "Midnight Grill & Roll",
        "subtitle": "Sushi + Deluxe Burgers + Salads • Nonstop Night Rush",
        "duration": 195.0, "theme": "nightmarket",
        "recipes": ["fish_sushi", "cucumber_sushi", "deluxe_burger", "salad"],
        "stars_2p": [230, 410, 610], "stars_3p": [320, 550, 810],
        "grid": [
            "#S#S##F#F##DD",
            "E...........R",
            "N..C..#..C..W",
            "I..#..P..#..P",
            "U..C..#..C..P",
            "K...........#",
            "B...........#",
            "#X#L##A###T##",
        ],
        "spawns": [(4.5, 1.5), (8.5, 1.5), (6.5, 6.5)],
    },
    "sky_bridge": {
        "id": "sky_bridge", "code": "5-3", "world": "Neon Night Market",
        "name": "Skybridge Throwway",
        "subtitle": "Narrow Central Bridge + Dual Throw Chasms • Soups & Sushi",
        "duration": 190.0, "theme": "nightmarket",
        "recipes": ["fish_sushi", "cucumber_sushi", "tomato_soup", "onion_soup"],
        "stars_2p": [210, 380, 560], "stars_3p": [290, 500, 740],
        "grid": [
            "#S#S##G##S#S#",
            "E.....G.....D",
            "N.....G.....D",
            "I..C.....C..R",
            "U..C.....C..W",
            "A.....G.....P",
            "O.....G.....P",
            "##X###G###T##",
        ],
        "spawns": [(3.5, 1.5), (9.5, 1.5), (6.5, 3.5)],
    },

    # --- WORLD 6: GRAND ROYAL BANQUET ---
    "grand_rush": {
        "id": "grand_rush", "code": "6-1", "world": "Royal Banquet",
        "name": "Grand Banquet Rush",
        "subtitle": "Soups, Burgers & Salads • 3 Pots + 2 Pans",
        "duration": 200.0, "theme": "banquet",
        "recipes": ["onion_soup", "tomato_soup", "mushroom_soup", "salad", "plain_burger", "deluxe_burger"],
        "stars_2p": [220, 380, 560], "stars_3p": [300, 500, 740],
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
    "king_feast": {
        "id": "king_feast", "code": "6-2", "world": "Royal Banquet",
        "name": "Onion King's Feast",
        "subtitle": "Soups + Pasta + Sushi • 4 Pots + 2 Frying Pans",
        "duration": 200.0, "theme": "banquet",
        "recipes": ["onion_soup", "fish_sushi", "cucumber_sushi", "bolognese_pasta", "mushroom_pasta"],
        "stars_2p": [240, 420, 620], "stars_3p": [330, 560, 820],
        "grid": [
            "#S#S#S#S#F#F#",
            "O...........D",
            "E..C#C#C#C..D",
            "N...........R",
            "I...........W",
            "U....#P#....P",
            "V...........P",
            "#X#K##M###T##",
        ],
        "spawns": [(3.5, 4.5), (9.5, 4.5), (6.5, 6.5)],
    },
    "master_chaos": {
        "id": "master_chaos", "code": "6-3", "world": "Royal Banquet",
        "name": "Master Chef Finale",
        "subtitle": "ULTIMATE FINALE • 3 Pots + 3 Pans • Soups, Burgers, Pasta & Sushi!",
        "duration": 210.0, "theme": "banquet",
        "recipes": [
            "onion_soup", "tomato_soup", "salad", "plain_burger", "deluxe_burger",
            "fish_sushi", "bolognese_pasta", "mushroom_pasta",
        ],
        "stars_2p": [260, 460, 680], "stars_3p": [360, 620, 900],
        "grid": [
            "#S#S#S#F#F#F#",
            "O...........D",
            "A..C#C#C#C..D",
            "M...........R",
            "L....#P#....W",
            "K...........P",
            "B...........P",
            "#X#V#E#N#I#T#",
        ],
        "spawns": [(3.5, 3.5), (9.5, 3.5), (6.5, 6.5)],
    },
}

CHEF_COLORS = ["#38bdf8", "#fb7185", "#4ade80", "#facc15"]

CHOP_TIME = 1.9
COOK_SOUP_TIME = 8.4
COOK_BOIL_SOLO_TIME = 6.5  # Rice / Pasta boil time
COOK_PAN_TIME = 5.8
BURN_GRACE_TIME = 16.0     # Generous DONE window before burning starts!
WASH_TIME = 1.9
EXTINGUISH_TIME = 1.5
PLATE_RETURN_DELAY = 6.2
DASH_SPEED = 7.4
WALK_SPEED = 3.95
DASH_DURATION = 0.17
DASH_COOLDOWN = 0.70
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
        "contents": [],      # e.g. ["onion_chopped" x3] OR ["rice"] OR ["pasta"]
        "cook": 0.0,
        "burn": 0.0,
        "cooked_soup": None, # e.g. "onion_soup_cooked", "rice_cooked", "pasta_cooked"
        "extra_items": [],   # Direct toppings/combos added without needing a plate!
        "burnt": False,
    }


def _make_pan() -> dict:
    return {
        "kind": "pan",
        "contents": [],      # max 1 ("meat_chopped" or "mushroom_chopped")
        "cook": 0.0,
        "burn": 0.0,
        "cooked_item": None, # "meat_cooked" or "mushroom_fried"
        "extra_items": [],   # Direct toppings/combos (bun, lettuce, tomato, pasta) without needing a plate!
        "burnt": False,
    }


def _make_plate(dirty: bool = False) -> dict:
    return {
        "kind": "plate",
        "dirty": dirty,
        "items": [],
    }


def _identify_plate_recipe(plate_items: list[str]) -> str | None:
    if not plate_items:
        return None
    counts: dict[str, int] = {}
    for x in plate_items:
        counts[x] = counts.get(x, 0) + 1
    for rid, rec in RECIPES.items():
        if counts == dict(rec["requires"]):
            return rid
    return None


def _item_physics(kind: str) -> dict:
    """Physical properties (radius, bounciness, floor rolling friction, mass) per kitchen item."""
    if kind in ("pot", "pan", "plate", "extinguisher"):
        return {
            "radius": 0.25, "restitution": 0.20, "wall_bounce": 0.40,
            "drag": 5.5, "mass": 2.6, "rollable": False,
        }
    if kind in ("onion", "tomato", "bun", "lettuce", "mushroom", "cucumber"):
        return {
            "radius": 0.19, "restitution": 0.52, "wall_bounce": 0.64,
            "drag": 1.85, "mass": 1.0, "rollable": True,
        }
    return {
        "radius": 0.17, "restitution": 0.34, "wall_bounce": 0.50,
        "drag": 3.1, "mass": 1.15, "rollable": False,
    }


def _can_add_to_plate(plate: dict, food_token: str) -> bool:
    if plate.get("dirty"):
        return False
    items = plate["items"]
    if food_token.endswith("_soup_cooked"):
        return len(items) == 0
    if any(x.endswith("_soup_cooked") for x in items):
        return False
    if food_token in items:
        return False
    allowed = {
        "bun", "meat_cooked", "lettuce_chopped", "tomato_chopped",
        "nori", "rice_cooked", "fish_chopped", "cucumber_chopped",
        "pasta_cooked", "mushroom_fried",
    }
    if food_token not in allowed:
        return False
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
    active_chef_idx: int = 0


@dataclass
class ChefActor:
    idx: int
    owner_seat: int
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
    in_dx: float = 0.0
    in_dz: float = 0.0


class KitchenRoom:
    def __init__(self, code: str, host_id: str = ""):
        self.code = code
        self.host_id = host_id
        self.kitchen_id = "bistro"
        self.player_mode = 2
        self.control_mode = "online"
        self.phase = "lobby"
        self.players: list[KitchenPlayer] = []
        self.chefs: list[ChefActor] = []

        self.cols = 13
        self.rows = 8
        self.tiles: dict[str, dict] = {}
        self.floor_items: list[dict] = []
        self.thrown_items: list[dict] = []
        self.pending_plate_returns: list[float] = []
        self.orders: list[dict] = []
        self.events: list[dict] = []

        self.time_left = 180.0
        self.score = 0
        self.tips_earned = 0
        self.delivered_count = 0
        self.failed_count = 0
        self.tip_multiplier = 1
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
            "E": "rice",
            "N": "nori",
            "I": "fish",
            "U": "cucumber",
            "V": "pasta",
        }

        for r, row_str in enumerate(grid):
            for c, ch in enumerate(row_str):
                t = {
                    "c": c, "r": r, "type": "floor", "item": None, "crate_kind": None,
                    "fire": 0.0, "wash": 0.0, "dirty_stack": 0, "clean_stack": 0,
                }
                if ch == ".": t["type"] = "floor"
                elif ch == "G": t["type"] = "gap"
                elif ch == "#": t["type"] = "counter"
                elif ch == "C": t["type"] = "chop"
                elif ch == "S": t["type"] = "stove"; t["item"] = _make_pot()
                elif ch == "F": t["type"] = "stove"; t["item"] = _make_pan()
                elif ch == "D": t["type"] = "serve"
                elif ch == "R": t["type"] = "plate_return"
                elif ch == "W": t["type"] = "sink"
                elif ch == "T": t["type"] = "trash"
                elif ch == "X": t["type"] = "counter"; t["item"] = _new_item("extinguisher")
                elif ch == "P": t["type"] = "counter"; t["item"] = _make_plate(dirty=False)
                elif ch in crate_map: t["type"] = "crate"; t["crate_kind"] = crate_map[ch]
                self.tiles[f"{c},{r}"] = t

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
                ChefActor(idx=i, owner_seat=owner_seat, name=cname, color=CHEF_COLORS[i % len(CHEF_COLORS)], x=sx, z=sz)
            )

        self._spawn_order()
        self._spawn_order()
        self.order_spawn_timer = 9.0
        self.phase = "playing"
        self._push_event("shift_start")
        return None

    def return_to_lobby(self):
        self.phase = "lobby"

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

    def _chef_for_player(self, pid: str, chef_slot: int | None = None) -> ChefActor | None:
        if self.phase != "playing" or not self.chefs:
            return None
        p = self.get_player(pid)
        if not p:
            return None
        if chef_slot is not None and 0 <= chef_slot < len(self.chefs):
            if self.control_mode in ("local2p", "solo"):
                return self.chefs[chef_slot]
        if len(self.players) == 1:
            return self.chefs[p.active_chef_idx % len(self.chefs)]
        for ch in self.chefs:
            if ch.owner_seat == p.seat:
                return ch
        return self.chefs[p.seat % len(self.chefs)]

    def handle_input(self, pid: str, data: dict) -> bool:
        """Process player input; returns True if an immediate broadcast should fire (0ms tick wait!)."""
        if self.phase != "playing":
            return False
        p = self.get_player(pid)
        if not p:
            return False

        urgent = False

        if data.get("swap") and len(self.players) < len(self.chefs):
            taken = {pl.active_chef_idx for pl in self.players if pl.id != pid}
            for step in range(1, len(self.chefs) + 1):
                cand = (p.active_chef_idx + step) % len(self.chefs)
                if cand not in taken:
                    p.active_chef_idx = cand
                    break
            self._push_event("swap", seat=p.seat, chef=p.active_chef_idx)
            return True

        chef_slot = data.get("chef_idx")
        chef = self._chef_for_player(pid, int(chef_slot) if chef_slot is not None else None)
        if not chef:
            return False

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
            new_held = bool(data["action_held"])
            if new_held != chef.action_held:
                urgent = True
            chef.action_held = new_held
        if data.get("dash"):
            self._trigger_dash(chef)
            urgent = True
        if data.get("grab"):
            self._trigger_grab_or_place(chef)
            urgent = True
        if data.get("throw"):
            self._trigger_throw(chef)
            urgent = True
        return urgent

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
        tx = chef.x + chef.facing_x * 0.68
        tz = chef.z + chef.facing_z * 0.68
        c = int(math.floor(tx))
        r = int(math.floor(tz))
        t = self.tiles.get(f"{c},{r}")
        if t and t["type"] != "floor":
            return t
        for dist in (0.52, 0.86):
            c2 = int(math.floor(chef.x + chef.facing_x * dist))
            r2 = int(math.floor(chef.z + chef.facing_z * dist))
            t2 = self.tiles.get(f"{c2},{r2}")
            if t2 and t2["type"] != "floor":
                return t2
        return t

    def _try_combine_into_container(self, container: dict, item: dict) -> bool:
        ckind = container["kind"]
        ikind = item["kind"]

        # 1. Pot: accepts 3 matching chopped soup veggies OR 1 raw rice OR 1 dry pasta
        #    AND when cooked, accepts direct plating toppings (no plate needed!)
        if ckind == "pot":
            if container["burnt"]:
                return False
            if self._is_cookware_ready(container) and self._can_add_extra_to_cookware(container, ikind):
                container.setdefault("extra_items", []).append(ikind)
                container["burn"] = 0.0
                self._push_event("plate_add")
                return True
            if ikind in BOIL_SOLO_INGREDIENTS and len(container["contents"]) == 0:
                container["contents"].append(ikind)
                container["cook"] = 0.0
                container["burn"] = 0.0
                container["cooked_soup"] = None
                container["extra_items"] = []
                self._push_event("plop", ingredient=ikind)
                return True
            if ikind.endswith("_chopped"):
                base = ikind.replace("_chopped", "")
                if base in SOUP_INGREDIENTS and len(container["contents"]) < 3:
                    if not container["contents"] or container["contents"][0] == ikind:
                        container["contents"].append(ikind)
                        # Progress stays continuous (never resets!)
                        container["burn"] = 0.0
                        container["cooked_soup"] = None
                        container["extra_items"] = []
                        self._push_event("plop", ingredient=base)
                        return True
            return False

        # 2. Frying Pan: accepts 1 chopped meat OR 1 chopped mushroom
        #    AND when cooked, accepts bun/lettuce/tomato/pasta directly (no plate needed!)
        if ckind == "pan":
            if container["burnt"]:
                return False
            if self._is_cookware_ready(container) and self._can_add_extra_to_cookware(container, ikind):
                container.setdefault("extra_items", []).append(ikind)
                container["burn"] = 0.0
                self._push_event("plate_add")
                return True
            if ikind in FRY_INGREDIENTS and len(container["contents"]) == 0:
                container["contents"].append(ikind)
                container["cook"] = 0.0
                container["burn"] = 0.0
                container["cooked_item"] = None
                container["extra_items"] = []
                self._push_event("sizzle")
                return True
            return False

        # 3. Clean Plate
        if ckind == "plate" and not container["dirty"]:
            if _can_add_to_plate(container, ikind):
                container["items"].append(ikind)
                self._push_event("plate_add")
                return True
            return False

        return False

    def _is_cookware_ready(self, item: dict | None) -> bool:
        if not item or item.get("burnt"):
            return False
        if item["kind"] == "pot":
            if item.get("cooked_soup"):
                return True
            if item.get("cook", 0.0) >= 1.0 and item.get("contents"):
                first_ing = item["contents"][0]
                is_solo = first_ing in BOIL_SOLO_INGREDIENTS
                item["cooked_soup"] = f"{first_ing}_cooked" if is_solo else f"{first_ing.replace('_chopped', '')}_soup_cooked"
                return True
        if item["kind"] == "pan":
            if item.get("cooked_item"):
                return True
            if item.get("cook", 0.0) >= 1.0 and item.get("contents"):
                first_ing = item["contents"][0]
                item["cooked_item"] = "meat_cooked" if first_ing == "meat_chopped" else "mushroom_fried"
                return True
        return False

    def _reset_cookware(self, cw: dict):
        cw["contents"] = []
        cw["cook"] = 0.0
        cw["burn"] = 0.0
        cw["burnt"] = False
        cw["extra_items"] = []
        if "cooked_soup" in cw:
            cw["cooked_soup"] = None
        if "cooked_item" in cw:
            cw["cooked_item"] = None

    def _cookware_dish_items(self, cw: dict | None) -> list[str]:
        if not self._is_cookware_ready(cw):
            return []
        base = cw.get("cooked_soup") if cw["kind"] == "pot" else cw.get("cooked_item")
        if not base:
            return []
        return [base] + list(cw.get("extra_items") or [])

    def _can_add_extra_to_cookware(self, cw: dict, token: str) -> bool:
        if not self._is_cookware_ready(cw):
            return False
        cur = self._cookware_dish_items(cw)
        if not cur or token in cur or len(cur) >= 4:
            return False
        base = cur[0]
        if base.endswith("_soup_cooked"):
            return False
        if base == "meat_cooked":
            return token in ("bun", "lettuce_chopped", "tomato_chopped", "pasta_cooked")
        if base == "mushroom_fried":
            return token in ("pasta_cooked",)
        if base == "pasta_cooked":
            return token in ("meat_cooked", "mushroom_fried")
        if base == "rice_cooked":
            return token in ("nori", "fish_chopped", "cucumber_chopped")
        return False

    def _try_transfer_cookware_to_cookware(self, src: dict, dst: dict) -> bool:
        """Allow pouring a ready Pan into a ready Pasta Pot (or vice versa) with ZERO plates!"""
        if not src or not dst or src["kind"] not in ("pot", "pan") or dst["kind"] not in ("pot", "pan"):
            return False
        if not self._is_cookware_ready(src) or not self._is_cookware_ready(dst):
            return False
        src_items = self._cookware_dish_items(src)
        if not src_items:
            return False
        for tok in src_items:
            if not self._can_add_extra_to_cookware(dst, tok):
                return False
        dst.setdefault("extra_items", []).extend(src_items)
        dst["burn"] = 0.0
        self._reset_cookware(src)
        self._push_event("pour")
        return True

    def _try_transfer_cookware_to_plate(self, cookware: dict, plate: dict) -> bool:
        if not cookware or not plate or plate["kind"] != "plate" or plate.get("dirty"):
            return False
        if not self._is_cookware_ready(cookware):
            return False
        dish_items = self._cookware_dish_items(cookware)
        if not dish_items:
            return False
        # Verify all items from cookware fit on this clean plate before mutating
        sim_plate = {"dirty": False, "items": list(plate["items"])}
        for tok in dish_items:
            if not _can_add_to_plate(sim_plate, tok):
                return False
            sim_plate["items"].append(tok)
        plate["items"].extend(dish_items)
        self._reset_cookware(cookware)
        self._push_event("pour" if cookware["kind"] == "pot" else "plate_add")
        return True

    def _explain_plate_failure(self, cookware: dict, plate: dict) -> str:
        if cookware.get("burnt"):
            return "🔥 BURNT · TRASH!"
        if plate.get("dirty"):
            return "🫧 WASH PLATE FIRST!"
        if cookware["kind"] == "pot":
            if not cookware["contents"]:
                return "🍲 POT IS EMPTY!"
            if not self._is_cookware_ready(cookware):
                return "⏳ STILL COOKING!"
            if cookware.get("cooked_soup", "").endswith("_soup_cooked") and len(plate["items"]) > 0:
                return "🍽️ NEED EMPTY PLATE!"
            if cookware.get("cooked_soup") in plate["items"]:
                return "🍽️ ALREADY ON PLATE!"
        elif cookware["kind"] == "pan":
            if not cookware["contents"]:
                return "🍳 PAN IS EMPTY!"
            if not self._is_cookware_ready(cookware):
                return "⏳ STILL FRYING!"
            if cookware.get("cooked_item") in plate["items"]:
                return "🍽️ ALREADY ON PLATE!"
        return "🍽️ CAN'T PLATE THAT!"

    def _try_auto_plate(self, chef: ChefActor, primary_tile: dict | None) -> bool:
        """Bulletproof Overcooked! 2 plating: works holding Pot/Pan OR Plate, across stoves,
        counters, crates, sinks (clean_stack), and floor items, with generous cone targeting & hints!"""
        held = chef.holding
        if not held:
            return False

        # Case 1: Holding Pot or Pan -> serve directly at Serve Pass, combine cookware, or pour onto clean Plate!
        if held["kind"] in ("pot", "pan"):
            if self._is_cookware_ready(held):
                # 1a. PRIORITY: Facing the Serving Pass -> serve DIRECTLY from Pot/Pan (NO PLATE NEEDED!)
                if primary_tile and primary_tile["type"] == "serve":
                    self._deliver_cookware(held, primary_tile)
                    return True
                # 1b. Primary faced tile is a Plate
                if primary_tile and primary_tile["item"] and primary_tile["item"]["kind"] == "plate":
                    if self._try_transfer_cookware_to_plate(held, primary_tile["item"]):
                        return True
                    self._push_event("hint", x=primary_tile["c"] + 0.5, z=primary_tile["r"] + 0.5, text=self._explain_plate_failure(held, primary_tile["item"]))
                    return True
                # 1c. Primary faced tile is another ready Pot/Pan (e.g. Pasta + Seared Meat/Mushroom -> Bolognese/Fungi!)
                if primary_tile and primary_tile["item"] and primary_tile["item"]["kind"] in ("pot", "pan"):
                    if self._try_transfer_cookware_to_cookware(primary_tile["item"], held) or self._try_transfer_cookware_to_cookware(held, primary_tile["item"]):
                        return True
                # 1d. Clean plate stack sitting on a Sink!
                if primary_tile and primary_tile["type"] == "sink" and primary_tile["clean_stack"] > 0 and primary_tile["item"] is None:
                    fresh_plate = _make_plate(dirty=False)
                    if self._try_transfer_cookware_to_plate(held, fresh_plate):
                        primary_tile["clean_stack"] -= 1
                        primary_tile["item"] = fresh_plate
                        return True
                # 1e. Nearby counter/crate/sink tile in front cone
                best_t = None
                best_sc = 999.0
                for t in self.tiles.values():
                    if t["type"] in ("floor", "gap"):
                        continue
                    has_plate = t["item"] is not None and t["item"]["kind"] == "plate" and not t["item"].get("dirty")
                    has_sink_plate = t["type"] == "sink" and t["clean_stack"] > 0 and t["item"] is None
                    if not has_plate and not has_sink_plate:
                        continue
                    dx = (t["c"] + 0.5) - chef.x
                    dz = (t["r"] + 0.5) - chef.z
                    d = math.hypot(dx, dz)
                    if d <= 1.35:
                        dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                        if dot >= 0.20:
                            sc = d - dot * 0.45
                            if sc < best_sc:
                                best_sc = sc
                                best_t = t
                if best_t:
                    if best_t["item"] and best_t["item"]["kind"] == "plate":
                        if self._try_transfer_cookware_to_plate(held, best_t["item"]):
                            return True
                    elif best_t["type"] == "sink" and best_t["clean_stack"] > 0 and best_t["item"] is None:
                        fresh_plate = _make_plate(dirty=False)
                        if self._try_transfer_cookware_to_plate(held, fresh_plate):
                            best_t["clean_stack"] -= 1
                            best_t["item"] = fresh_plate
                            return True
                # 1f. Clean Plate sitting on the FLOOR!
                for fi in self.floor_items:
                    if fi["item"]["kind"] == "plate" and not fi["item"].get("dirty"):
                        if math.hypot(fi["x"] - chef.x, fi["z"] - chef.z) <= 1.35:
                            if self._try_transfer_cookware_to_plate(held, fi["item"]):
                                return True
                # 1g. Nearby ready Pot <-> ready Pan in front cone
                for t in self.tiles.values():
                    if not t["item"] or t["item"]["kind"] not in ("pot", "pan") or not self._is_cookware_ready(t["item"]):
                        continue
                    dx, dz = (t["c"] + 0.5) - chef.x, (t["r"] + 0.5) - chef.z
                    d = math.hypot(dx, dz)
                    if d <= 1.32 and (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d) >= 0.22:
                        if self._try_transfer_cookware_to_cookware(t["item"], held) or self._try_transfer_cookware_to_cookware(held, t["item"]):
                            return True
            else:
                # Holding UNREADY pot/pan directly facing a plate -> explain WHY it can't plate yet!
                if primary_tile and primary_tile["item"] and primary_tile["item"]["kind"] == "plate" and held["contents"]:
                    self._push_event("hint", x=primary_tile["c"] + 0.5, z=primary_tile["r"] + 0.5, text=self._explain_plate_failure(held, primary_tile["item"]))
                    return True
            return False

        # Case 2: Holding clean Plate -> scoop out of READY Pot or Pan (on stove, counter, crate, or floor!)
        if held["kind"] == "plate" and not held.get("dirty"):
            if primary_tile and primary_tile["item"] and primary_tile["item"]["kind"] in ("pot", "pan"):
                if self._try_transfer_cookware_to_plate(primary_tile["item"], held):
                    return True
                if primary_tile["item"]["contents"]:
                    self._push_event("hint", x=primary_tile["c"] + 0.5, z=primary_tile["r"] + 0.5, text=self._explain_plate_failure(primary_tile["item"], held))
                    return True
            best_t = None
            best_sc = 999.0
            for t in self.tiles.values():
                if not t["item"] or t["item"]["kind"] not in ("pot", "pan"):
                    continue
                if not self._is_cookware_ready(t["item"]):
                    continue
                dx = (t["c"] + 0.5) - chef.x
                dz = (t["r"] + 0.5) - chef.z
                d = math.hypot(dx, dz)
                if d <= 1.35:
                    dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                    if dot >= 0.20:
                        sc = d - dot * 0.45
                        if sc < best_sc:
                            best_sc = sc
                            best_t = t
            if best_t and self._try_transfer_cookware_to_plate(best_t["item"], held):
                return True
            for fi in self.floor_items:
                if fi["item"]["kind"] in ("pot", "pan") and self._is_cookware_ready(fi["item"]):
                    if math.hypot(fi["x"] - chef.x, fi["z"] - chef.z) <= 1.35:
                        if self._try_transfer_cookware_to_plate(fi["item"], held):
                            return True
            return False

        return False

    def _deliver_cookware(self, cookware: dict, tile: dict):
        """Serve a finished dish DIRECTLY from a Pot or Pan (no plate needed; cookware stays clean in hand!)."""
        items = self._cookware_dish_items(cookware)
        if not items:
            self._push_event("hint", x=tile["c"] + 0.5, z=tile["r"] + 0.5, text="⏳ NOT COOKED YET!")
            return
        rid = _identify_plate_recipe(items)
        if not rid:
            base = items[0]
            if base == "meat_cooked":
                msg = "🍔 ADD BUN TO PAN!"
            elif base == "pasta_cooked":
                msg = "🍝 ADD COOKED MEAT / MUSHROOM!"
            elif base == "mushroom_fried":
                msg = "🍝 ADD COOKED PASTA!"
            elif base == "rice_cooked":
                msg = "🍣 ADD NORI + FISH/CUCUMBER!"
            else:
                msg = "🍳 FINISH RECIPE FIRST!"
            self._push_event("hint", x=tile["c"] + 0.5, z=tile["r"] + 0.5, text=msg)
            return

        match_idx = -1
        for idx, o in enumerate(self.orders):
            if o["recipe_id"] == rid:
                match_idx = idx
                break

        if match_idx >= 0:
            order = self.orders.pop(match_idx)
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
                x=tile["c"] + 0.5, z=tile["r"] + 0.5,
                points=gained, tip=tip_bonus, mult=self.tip_multiplier, name=order["name"],
            )
            if len(self.orders) < 2:
                self._spawn_order()
        else:
            self.streak = 0
            self.tip_multiplier = 1
            self._push_event("serve_bad", x=tile["c"] + 0.5, z=tile["r"] + 0.5)

        # Clean empty pot/pan stays in chef's hands (no dirty plate!)
        self._reset_cookware(cookware)

    def _deliver_plate(self, plate: dict, tile: dict):
        rid = _identify_plate_recipe(plate["items"])
        match_idx = -1
        if rid:
            for idx, o in enumerate(self.orders):
                if o["recipe_id"] == rid:
                    match_idx = idx
                    break

        if match_idx >= 0:
            order = self.orders.pop(match_idx)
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
                x=tile["c"] + 0.5, z=tile["r"] + 0.5,
                points=gained, tip=tip_bonus, mult=self.tip_multiplier, name=order["name"],
            )
            if len(self.orders) < 2:
                self._spawn_order()
        else:
            self.streak = 0
            self.tip_multiplier = 1
            self._push_event("serve_bad", x=tile["c"] + 0.5, z=tile["r"] + 0.5)

        self.pending_plate_returns.append(PLATE_RETURN_DELAY)

    def _find_nearest_floor_item(self, chef: ChefActor, max_dist: float = 1.25) -> tuple[int, float]:
        best_i = -1
        best_score = 999.0
        best_dist = 999.0
        for i, fi in enumerate(self.floor_items):
            dx = fi["x"] - chef.x
            dz = fi["z"] - chef.z
            d = math.hypot(dx, dz)
            if d <= max_dist:
                # Slight priority for items in front of chef's facing direction
                dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                score = d - dot * 0.28
                if score < best_score:
                    best_score = score
                    best_i = i
                    best_dist = d
        return best_i, best_dist

    def _explain_combine_failure(self, container: dict, item: dict) -> str | None:
        """Returns a clear short hint if the player tried to put an incompatible item in a pot/pan/plate."""
        ckind = container["kind"]
        ikind = item["kind"]
        if ckind in ("pot", "pan") and container.get("burnt"):
            return "🔥 BURNT · TRASH!"
        if ckind == "pot":
            if ikind in CHOPPABLE:
                return "🔪 CHOP FIRST!"
            if ikind in FRY_INGREDIENTS:
                return "🍳 USE FRY PAN!"
            if ikind in ("bun", "nori", "lettuce_chopped", "fish_chopped", "cucumber_chopped"):
                return "🍽️ PUT ON PLATE!"
            if container.get("cooked_soup"):
                return "✅ READY · PLATE!"
            if len(container["contents"]) >= 3 or (container["contents"] and container["contents"][0] in BOIL_SOLO_INGREDIENTS):
                return "🍲 POT FULL!"
            if container["contents"] and ikind.endswith("_chopped") and container["contents"][0] != ikind:
                return "🥣 SAME VEGGIE ONLY!"
        elif ckind == "pan":
            if ikind in ("meat", "mushroom"):
                return "🔪 CHOP FIRST!"
            if ikind in BOIL_SOLO_INGREDIENTS or ikind in ("onion", "tomato", "onion_chopped", "tomato_chopped"):
                return "🍲 USE BOIL POT!"
            if container.get("cooked_item"):
                return "✅ READY · PLATE!"
            if len(container["contents"]) >= 1:
                return "🍳 PAN FULL!"
        elif ckind == "plate":
            if container.get("dirty"):
                return "🫧 WASH PLATE FIRST!"
            if ikind in CHOPPABLE:
                return "🔪 CHOP FIRST!"
            if ikind in ("onion_chopped", "tomato_chopped", "mushroom_chopped", "rice", "pasta"):
                return "🍲 COOK IN POT!"
            if ikind == "meat_chopped":
                return "🍳 FRY IN PAN!"
        return None

    def _can_combine_into_container(self, container: dict, item: dict) -> bool:
        """Pure check without mutating state (for smart cone target prioritization)."""
        if not container or not item:
            return False
        ckind = container["kind"]
        ikind = item["kind"]
        if ckind == "pot":
            if container.get("burnt"):
                return False
            if self._is_cookware_ready(container) and self._can_add_extra_to_cookware(container, ikind):
                return True
            if ikind in BOIL_SOLO_INGREDIENTS and len(container["contents"]) == 0:
                return True
            if ikind.endswith("_chopped"):
                base = ikind.replace("_chopped", "")
                if base in SOUP_INGREDIENTS and len(container["contents"]) < 3:
                    if not container["contents"] or container["contents"][0] == ikind:
                        return True
            return False
        if ckind == "pan":
            if container.get("burnt"):
                return False
            if self._is_cookware_ready(container) and self._can_add_extra_to_cookware(container, ikind):
                return True
            return ikind in FRY_INGREDIENTS and len(container["contents"]) == 0
        if ckind == "plate" and not container.get("dirty"):
            return _can_add_to_plate(container, ikind)
        return False

    def _try_smart_combine(self, chef: ChefActor, primary_tile: dict | None) -> bool:
        """Bulletproof Ingredient <-> Pot/Pan/Plate combining across stoves, counters, crates & floor!"""
        held = chef.holding
        if not held:
            return False

        # Case A: Chef is holding an INGREDIENT -> find compatible Pot, Pan, or Plate in front!
        if held["kind"] not in ("pot", "pan", "plate", "extinguisher"):
            # 1. Exact primary tile first
            if primary_tile and primary_tile["item"] and primary_tile["item"]["kind"] in ("pot", "pan", "plate"):
                if self._try_combine_into_container(primary_tile["item"], held):
                    chef.holding = None
                    return True
            # 2. Generous front cone scan for ANY compatible Pot/Pan/Plate (fixes 10-15 deg missed-stove bugs!)
            best_t = None
            best_sc = 999.0
            for t in self.tiles.values():
                if not t["item"] or t["item"]["kind"] not in ("pot", "pan", "plate"):
                    continue
                if not self._can_combine_into_container(t["item"], held):
                    continue
                dx = (t["c"] + 0.5) - chef.x
                dz = (t["r"] + 0.5) - chef.z
                d = math.hypot(dx, dz)
                if d <= 1.32:
                    dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                    if dot >= 0.22:
                        sc = d - dot * 0.45
                        if sc < best_sc:
                            best_sc = sc
                            best_t = t
            if best_t and self._try_combine_into_container(best_t["item"], held):
                chef.holding = None
                return True
            # 3. Also allow dropping into a compatible Pot/Pan/Plate sitting on the FLOOR!
            for fi in self.floor_items:
                if fi["item"]["kind"] in ("pot", "pan", "plate"):
                    if math.hypot(fi["x"] - chef.x, fi["z"] - chef.z) <= 1.32:
                        if self._try_combine_into_container(fi["item"], held):
                            chef.holding = None
                            return True
            # 4. If primary tile IS a pot/pan/plate that rejected the item, emit clear helpful hint!
            if primary_tile and primary_tile["item"] and primary_tile["item"]["kind"] in ("pot", "pan", "plate"):
                msg = self._explain_combine_failure(primary_tile["item"], held)
                if msg:
                    self._push_event("hint", x=primary_tile["c"] + 0.5, z=primary_tile["r"] + 0.5, text=msg)
                    return True
            return False

        # Case B: Chef is holding a POT, PAN, or PLATE -> scoop compatible loose ingredient from counter or floor!
        if held["kind"] in ("pot", "pan", "plate"):
            if primary_tile and primary_tile["item"] and primary_tile["item"]["kind"] not in ("pot", "pan", "plate", "extinguisher"):
                if self._try_combine_into_container(held, primary_tile["item"]):
                    primary_tile["item"] = None
                    return True
            best_t = None
            best_sc = 999.0
            for t in self.tiles.values():
                if not t["item"] or t["item"]["kind"] in ("pot", "pan", "plate", "extinguisher"):
                    continue
                if not self._can_combine_into_container(held, t["item"]):
                    continue
                dx = (t["c"] + 0.5) - chef.x
                dz = (t["r"] + 0.5) - chef.z
                d = math.hypot(dx, dz)
                if d <= 1.30:
                    dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                    if dot >= 0.25:
                        sc = d - dot * 0.45
                        if sc < best_sc:
                            best_sc = sc
                            best_t = t
            if best_t and self._try_combine_into_container(held, best_t["item"]):
                best_t["item"] = None
                return True
            # Floor ingredient scoop into held pot/pan/plate (works even near counters!)
            for idx_fi, fi in enumerate(self.floor_items):
                if fi["item"]["kind"] not in ("pot", "pan", "plate", "extinguisher"):
                    if math.hypot(fi["x"] - chef.x, fi["z"] - chef.z) <= 1.25:
                        if self._try_combine_into_container(held, fi["item"]):
                            self.floor_items.pop(idx_fi)
                            return True
            return False

        return False

    def _get_highlight_tile_coords(self, chef: ChefActor) -> list[int] | None:
        """Returns the exact [c, r] tile that pressing Grab will target so 3D highlight matches 100%."""
        primary = self._get_target_tile(chef)
        held = chef.holding
        if held:
            # Mirror exact priority of _try_auto_plate & _try_smart_combine
            if held["kind"] in ("pot", "pan") and self._is_cookware_ready(held):
                if primary and primary["type"] == "serve":
                    return [primary["c"], primary["r"]]
                if primary and ((primary["item"] and primary["item"]["kind"] == "plate" and not primary["item"].get("dirty")) or (primary["type"] == "sink" and primary["clean_stack"] > 0 and primary["item"] is None)):
                    return [primary["c"], primary["r"]]
                best_t, best_sc = None, 999.0
                for t in self.tiles.values():
                    if t["type"] in ("floor", "gap"): continue
                    ok = (t["item"] and t["item"]["kind"] == "plate" and not t["item"].get("dirty")) or (t["type"] == "sink" and t["clean_stack"] > 0 and t["item"] is None)
                    if not ok: continue
                    dx, dz = (t["c"] + 0.5) - chef.x, (t["r"] + 0.5) - chef.z
                    d = math.hypot(dx, dz)
                    if d <= 1.32:
                        dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                        if dot >= 0.22 and (d - dot * 0.45) < best_sc:
                            best_sc, best_t = d - dot * 0.45, t
                if best_t: return [best_t["c"], best_t["r"]]
            elif held["kind"] == "plate" and not held.get("dirty"):
                if primary and primary["item"] and primary["item"]["kind"] in ("pot", "pan") and self._is_cookware_ready(primary["item"]):
                    return [primary["c"], primary["r"]]
                best_t, best_sc = None, 999.0
                for t in self.tiles.values():
                    if not t["item"] or t["item"]["kind"] not in ("pot", "pan") or not self._is_cookware_ready(t["item"]): continue
                    dx, dz = (t["c"] + 0.5) - chef.x, (t["r"] + 0.5) - chef.z
                    d = math.hypot(dx, dz)
                    if d <= 1.32:
                        dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                        if dot >= 0.22 and (d - dot * 0.45) < best_sc:
                            best_sc, best_t = d - dot * 0.45, t
                if best_t: return [best_t["c"], best_t["r"]]
            elif held["kind"] not in ("pot", "pan", "plate", "extinguisher"):
                if primary and primary["item"] and self._can_combine_into_container(primary["item"], held):
                    return [primary["c"], primary["r"]]
                best_t, best_sc = None, 999.0
                for t in self.tiles.values():
                    if not t["item"] or not self._can_combine_into_container(t["item"], held): continue
                    dx, dz = (t["c"] + 0.5) - chef.x, (t["r"] + 0.5) - chef.z
                    d = math.hypot(dx, dz)
                    if d <= 1.32:
                        dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                        if dot >= 0.22 and (d - dot * 0.45) < best_sc:
                            best_sc, best_t = d - dot * 0.45, t
                if best_t: return [best_t["c"], best_t["r"]]
        if primary and primary["type"] not in ("floor", "gap"):
            return [primary["c"], primary["r"]]
        return None

    def _trigger_grab_or_place(self, chef: ChefActor):
        tile = self._get_target_tile(chef)
        fi_idx, fi_dist = self._find_nearest_floor_item(chef, 1.25)

        # 0a. PRIORITY: Pouring/Plating out of a ready Pot/Pan onto a Plate (works on stove, counter, sink, crate, OR floor!)
        if chef.holding is not None and chef.holding["kind"] in ("pot", "pan", "plate"):
            if self._try_auto_plate(chef, tile):
                return

        # 0b. PRIORITY: Smart Ingredient <-> Pot/Pan/Plate combining across all stations & floor (with clear hints!)
        if chef.holding is not None:
            if self._try_smart_combine(chef, tile):
                return

        # 1. Hands empty: reliably pick up ground items whether facing open floor, near a wall, or facing an empty counter!
        if chef.holding is None and fi_idx >= 0:
            tile_has_pickup = (
                tile is not None
                and tile["type"] not in ("floor", "gap")
                and (
                    tile["item"] is not None
                    or tile["type"] == "crate"
                    or (tile["type"] == "plate_return" and tile["dirty_stack"] > 0)
                    or (tile["type"] == "sink" and tile["clean_stack"] > 0)
                )
            )
            # Pick up from floor if facing floor/gap, OR counter has nothing to grab, OR item is right at chef's feet!
            if not tile_has_pickup or fi_dist <= 0.68:
                chef.holding = self.floor_items.pop(fi_idx)["item"]
                self._push_event("pickup")
                return

        # 2. Holding a Plate/Pot/Pan near a floor item -> allow scooping floor ingredient straight into it!
        if chef.holding is not None and chef.holding["kind"] in ("plate", "pot", "pan") and fi_idx >= 0 and (not tile or tile["type"] in ("floor", "gap")):
            if self._try_combine_into_container(chef.holding, self.floor_items[fi_idx]["item"]):
                self.floor_items.pop(fi_idx)
                return

        if not tile or tile["type"] in ("floor", "gap"):
            if chef.holding is not None:
                # Place on walkable floor right in front of chef (never embedded inside a wall!)
                dx = chef.x + chef.facing_x * 0.42
                dz = chef.z + chef.facing_z * 0.42
                c = int(math.floor(dx))
                r = int(math.floor(dz))
                drop_tile = self.tiles.get(f"{c},{r}")
                if not drop_tile or drop_tile["type"] != "floor":
                    dx, dz = chef.x, chef.z
                phys = _item_physics(chef.holding["kind"])
                self.floor_items.append({
                    "id": self._uid(),
                    "x": round(dx, 3),
                    "y": 0.36,
                    "z": round(dz, 3),
                    "vx": chef.facing_x * 1.15 + chef.vx * 0.45,
                    "vy": 0.45,
                    "vz": chef.facing_z * 1.15 + chef.vz * 0.45,
                    "item": chef.holding,
                    "falling": False,
                    **phys,
                })
                chef.holding = None
                self._push_event("place")
            return

        ttype = tile["type"]
        titem = tile["item"]
        held = chef.holding

        if ttype == "trash" and held is not None:
            if held["kind"] in ("pot", "pan"):
                self._reset_cookware(held)
                self._push_event("trash")
            elif held["kind"] == "plate":
                held["items"] = []
                self._push_event("trash")
            elif held["kind"] != "extinguisher":
                chef.holding = None
                self._push_event("trash")
            return

        if ttype == "serve":
            if held and held["kind"] == "plate" and not held["dirty"] and held["items"]:
                self._deliver_plate(held, tile)
                chef.holding = None
            elif held and held["kind"] in ("pot", "pan") and self._is_cookware_ready(held):
                self._deliver_cookware(held, tile)
            return

        if ttype == "plate_return":
            if held is None and tile["dirty_stack"] > 0:
                tile["dirty_stack"] -= 1
                chef.holding = _make_plate(dirty=True)
                self._push_event("pickup")
            return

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

        if ttype == "crate":
            if held is None:
                if titem is not None:
                    chef.holding = titem
                    tile["item"] = None
                else:
                    chef.holding = _new_item(tile["crate_kind"], chop=0.0)
                self._push_event("pickup")
                return
            if titem is None:
                tile["item"] = held
                chef.holding = None
                self._push_event("place")
                return

        if held is None:
            if titem is not None:
                chef.holding = titem
                tile["item"] = None
                self._push_event("pickup")
            return

        if titem is None:
            if ttype == "stove" and held["kind"] not in ("pot", "pan"):
                return
            tile["item"] = held
            chef.holding = None
            self._push_event("place")
            return

        if held["kind"] in ("pot", "pan") and titem["kind"] == "plate":
            if self._try_transfer_cookware_to_plate(held, titem):
                return
        if held["kind"] == "plate" and titem["kind"] in ("pot", "pan"):
            if self._try_transfer_cookware_to_plate(titem, held):
                return
        if self._try_combine_into_container(titem, held):
            chef.holding = None
            return
        if self._try_combine_into_container(held, titem):
            tile["item"] = None
            return

    def _trigger_throw(self, chef: ChefActor):
        held = chef.holding
        if held is None:
            return
        if held["kind"] in ("pot", "pan", "plate"):
            # Pressing Action/Throw (F / Left-Click / X) while holding cookware or a plate also pours/plates!
            if self._try_auto_plate(chef, self._get_target_tile(chef)):
                return
            self._push_event("cannot_throw")
            return
        if held["kind"] == "extinguisher":
            self._push_event("cannot_throw")
            return

        phys = _item_physics(held["kind"])
        spd = 6.2
        self.thrown_items.append({
            "id": self._uid(),
            "x": chef.x + chef.facing_x * 0.44,
            "y": 0.94,
            "z": chef.z + chef.facing_z * 0.44,
            "vx": chef.facing_x * spd + chef.vx * 0.45,
            "vy": 3.35,
            "vz": chef.facing_z * spd + chef.vz * 0.45,
            "item": held,
            "thrower_idx": chef.idx,
            "age": 0.0,
            "bounces": 0,
            "falling_gap": False,
            **phys,
        })
        chef.holding = None
        self._push_event("throw", x=round(chef.x, 2), z=round(chef.z, 2))

    def tick(self, dt: float):
        if self.phase != "playing":
            return

        self.match_elapsed += dt
        self.time_left = max(0.0, self.time_left - dt)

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

            nx = chef.x + vx * dt
            if self._is_walkable(nx, chef.z):
                chef.x = nx
            nz = chef.z + vz * dt
            if self._is_walkable(chef.x, nz):
                chef.z = nz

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

        for chef in self.chefs:
            if not chef.action_held:
                continue
            tile = self._get_target_tile(chef)

            if chef.holding and chef.holding["kind"] == "extinguisher":
                chef.spraying = True
                for t in self.tiles.values():
                    if t["fire"] > 0:
                        d = math.hypot((t["c"] + 0.5) - chef.x, (t["r"] + 0.5) - chef.z)
                        if d < 2.2:
                            t["fire"] = max(0.0, t["fire"] - dt / EXTINGUISH_TIME)
                            if t["fire"] == 0.0:
                                self._push_event("fire_out", x=t["c"] + 0.5, z=t["r"] + 0.5)
                continue

            if chef.holding is None:
                # Find chopping board (exact target first, or generous front-cone fallback!)
                chop_t = tile if (tile and tile["type"] == "chop" and tile["item"] and tile["item"]["kind"] in CHOPPABLE) else None
                if not chop_t:
                    best_sc = 999.0
                    for t in self.tiles.values():
                        if t["type"] == "chop" and t["item"] and t["item"]["kind"] in CHOPPABLE:
                            dx, dz = (t["c"] + 0.5) - chef.x, (t["r"] + 0.5) - chef.z
                            d = math.hypot(dx, dz)
                            if d <= 1.28:
                                dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                                if dot >= 0.25 and (d - dot * 0.45) < best_sc:
                                    best_sc, chop_t = d - dot * 0.45, t
                if chop_t:
                    it = chop_t["item"]
                    chef.chopping = True
                    it["chop"] = min(1.0, it.get("chop", 0.0) + dt / CHOP_TIME)
                    if it["chop"] >= 1.0:
                        it["kind"] = f"{it['kind']}_chopped"
                        it["chop"] = 1.0
                        self._push_event("chop_done", x=chop_t["c"] + 0.5, z=chop_t["r"] + 0.5)
                    continue

                # Find sink with dirty plates (exact target first, or generous front-cone fallback!)
                wash_t = tile if (tile and tile["type"] == "sink" and tile["dirty_stack"] > 0) else None
                if not wash_t:
                    best_sc = 999.0
                    for t in self.tiles.values():
                        if t["type"] == "sink" and t["dirty_stack"] > 0:
                            dx, dz = (t["c"] + 0.5) - chef.x, (t["r"] + 0.5) - chef.z
                            d = math.hypot(dx, dz)
                            if d <= 1.28:
                                dot = (dx * chef.facing_x + dz * chef.facing_z) / max(0.001, d)
                                if dot >= 0.25 and (d - dot * 0.45) < best_sc:
                                    best_sc, wash_t = d - dot * 0.45, t
                if wash_t:
                    chef.washing = True
                    wash_t["wash"] = min(1.0, wash_t["wash"] + dt / WASH_TIME)
                    if wash_t["wash"] >= 1.0:
                        wash_t["wash"] = 0.0
                        wash_t["dirty_stack"] -= 1
                        wash_t["clean_stack"] += 1
                        self._push_event("wash_done", x=wash_t["c"] + 0.5, z=wash_t["r"] + 0.5)
                    continue

        # =====================================================================
        # RIGID-BODY 3D THROWN ITEMS (Sub-stepped Arc, Counter-Side Ricochets,
        # Top Landings, Multi-Bounce Floor Impacts -> Seamless Rolling!)
        # =====================================================================
        sub_steps = 2
        sub_dt = dt / sub_steps
        for i in range(len(self.thrown_items) - 1, -1, -1):
            th = self.thrown_items[i]
            removed = False
            rad = th.get("radius", 0.18)
            rest = th.get("restitution", 0.45)
            wb = th.get("wall_bounce", 0.58)

            for _ in range(sub_steps):
                th["age"] += sub_dt
                prev_x, prev_y, prev_z = th["x"], th["y"], th["z"]

                # Mild air drag + crisp gravity
                air_drag = max(0.0, 1.0 - 0.14 * sub_dt)
                th["vx"] *= air_drag
                th["vz"] *= air_drag
                th["vy"] -= 14.8 * sub_dt

                nx = prev_x + th["vx"] * sub_dt
                ny = prev_y + th["vy"] * sub_dt
                nz = prev_z + th["vz"] * sub_dt

                # Outer kitchen wall ricochet
                if nx < rad:
                    nx = rad
                    th["vx"] = abs(th["vx"]) * wb
                    self._push_event("bounce", x=round(nx, 2), y=round(max(0.15, ny), 2), z=round(nz, 2), strength=0.6)
                elif nx > self.cols - rad:
                    nx = self.cols - rad
                    th["vx"] = -abs(th["vx"]) * wb
                    self._push_event("bounce", x=round(nx, 2), y=round(max(0.15, ny), 2), z=round(nz, 2), strength=0.6)
                if nz < rad:
                    nz = rad
                    th["vz"] = abs(th["vz"]) * wb
                    self._push_event("bounce", x=round(nx, 2), y=round(max(0.15, ny), 2), z=round(nz, 2), strength=0.6)
                elif nz > self.rows - rad:
                    nz = self.rows - rad
                    th["vz"] = -abs(th["vz"]) * wb
                    self._push_event("bounce", x=round(nx, 2), y=round(max(0.15, ny), 2), z=round(nz, 2), strength=0.6)

                # Teammate mid-air catch (or thrower self-catch off a wall rebound!)
                caught = False
                if th["age"] > 0.08 and not th.get("falling_gap"):
                    for ch in self.chefs:
                        if ch.holding is not None:
                            continue
                        if ch.idx == th["thrower_idx"] and th["age"] < 0.38:
                            continue
                        if math.hypot(ch.x - nx, ch.z - nz) < 0.62 and 0.05 <= ny <= 1.45:
                            ch.holding = th["item"]
                            self.thrown_items.pop(i)
                            self._push_event("catch", x=round(ch.x, 2), z=round(ch.z, 2))
                            caught = True
                            removed = True
                            break
                if caught:
                    break

                prev_c, prev_r = int(math.floor(prev_x)), int(math.floor(prev_z))
                c, r = int(math.floor(nx)), int(math.floor(nz))
                tile = self.tiles.get(f"{c},{r}")
                if not tile:
                    self.thrown_items.pop(i)
                    removed = True
                    break

                # Magnetic splash into Pot / Pan / Plate when flying over it!
                if (
                    tile["item"] is not None
                    and tile["item"]["kind"] in ("pot", "pan", "plate")
                    and 0.65 <= ny <= 1.45
                    and th["age"] > 0.05
                ):
                    if self._try_combine_into_container(tile["item"], th["item"]):
                        self.thrown_items.pop(i)
                        removed = True
                        break

                is_solid = tile["type"] not in ("floor", "gap")

                # Case A: Hitting the SIDE FACE of a counter/cabinet below counter height -> REAL WALL RICOCHET!
                if is_solid and prev_y < 0.78 and ny < 0.84 and (prev_c != c or prev_r != r):
                    if prev_c != c:
                        nx = (c - rad) if prev_c < c else (c + 1.0 + rad)
                        th["vx"] = -th["vx"] * wb
                    if prev_r != r:
                        nz = (r - rad) if prev_r < r else (r + 1.0 + rad)
                        th["vz"] = -th["vz"] * wb
                    th["x"], th["y"], th["z"] = nx, ny, nz
                    self._push_event("bounce", x=round(nx, 2), y=round(max(0.2, ny), 2), z=round(nz, 2), strength=0.7)
                    continue

                # Case B: Landing ON TOP of a counter / station from above!
                if is_solid and prev_y >= 0.76 and ny <= 0.89 and th["vy"] < 0:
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
                        removed = True
                        break
                    else:
                        # Bounces playfully off occupied counter / stove top!
                        ny = 0.90
                        th["vy"] = max(1.65, abs(th["vy"]) * rest)
                        th["vx"] = th["vx"] * 0.62 + (random.random() - 0.5) * 1.1
                        th["vz"] = th["vz"] * 0.62 + (random.random() - 0.5) * 1.1
                        self._push_event("bounce", x=round(nx, 2), y=0.9, z=round(nz, 2), strength=0.55)

                # Case C: Floor Impact -> Multi-Bounce -> Seamless Rolling Floor Item! (Or tumble down Gap!)
                if ny <= 0.16:
                    if tile["type"] == "gap":
                        th["falling_gap"] = True
                        if ny < -2.4:
                            self.thrown_items.pop(i)
                            removed = True
                            break
                    elif not is_solid:
                        impact_vy = abs(th["vy"])
                        if impact_vy > 1.35 and th["bounces"] < 3:
                            ny = 0.16
                            th["vy"] = impact_vy * rest
                            th["vx"] *= 0.84
                            th["vz"] *= 0.84
                            th["bounces"] += 1
                            self._push_event(
                                "bounce",
                                x=round(nx, 2), y=0.16, z=round(nz, 2),
                                strength=round(min(1.0, impact_vy / 5.5), 2),
                            )
                        else:
                            # Transition to LIVE ROLLING floor item keeping full horizontal momentum!
                            self.floor_items.append({
                                "id": self._uid(),
                                "x": max(rad, min(self.cols - rad, nx)),
                                "y": 0.0,
                                "z": max(rad, min(self.rows - rad, nz)),
                                "vx": th["vx"] * 0.92,
                                "vy": 0.0,
                                "vz": th["vz"] * 0.92,
                                "item": th["item"],
                                "falling": False,
                                "radius": rad,
                                "restitution": rest,
                                "wall_bounce": wb,
                                "drag": th.get("drag", 2.2),
                                "mass": th.get("mass", 1.0),
                                "rollable": th.get("rollable", True),
                            })
                            self.thrown_items.pop(i)
                            self._push_event("bounce", x=round(nx, 2), y=0.12, z=round(nz, 2), strength=0.32)
                            removed = True
                            break

                th["x"], th["y"], th["z"] = nx, ny, nz
            if removed:
                continue

        # =====================================================================
        # LIVE PHYSICAL FLOOR ITEMS (Rolling, Sliding, Bouncing, Counter Rebounds,
        # Item-to-Item Billiard Collisions & Chef Foot-Nudging/Kicking!)
        # =====================================================================
        for fi in self.floor_items:
            if "vx" not in fi:
                phys = _item_physics(fi["item"]["kind"])
                fi.update({"y": 0.0, "vx": 0.0, "vy": 0.0, "vz": 0.0, "falling": False, **phys})

        for _ in range(sub_steps):
            for idx_f in range(len(self.floor_items) - 1, -1, -1):
                fi = self.floor_items[idx_f]
                rad = fi["radius"]
                wb = fi["wall_bounce"]

                if fi.get("falling"):
                    fi["vy"] -= 15.0 * sub_dt
                    fi["y"] += fi["vy"] * sub_dt
                    fi["x"] += fi["vx"] * sub_dt * 0.5
                    fi["z"] += fi["vz"] * sub_dt * 0.5
                    if fi["y"] < -2.4:
                        self.floor_items.pop(idx_f)
                    continue

                # Vertical drop / micro-bounce physics
                if fi["y"] > 0.0 or fi["vy"] > 0.0:
                    fi["vy"] -= 14.8 * sub_dt
                    fi["y"] += fi["vy"] * sub_dt
                    if fi["y"] <= 0.0:
                        fi["y"] = 0.0
                        if abs(fi["vy"]) > 1.15:
                            fi["vy"] = abs(fi["vy"]) * fi["restitution"]
                            self._push_event("bounce", x=round(fi["x"], 2), y=0.1, z=round(fi["z"], 2), strength=0.35)
                        else:
                            fi["vy"] = 0.0

                # Check if item is over a chasm gap (even if stationary!)
                cur_t = self.tiles.get(f"{int(math.floor(fi['x']))},{int(math.floor(fi['z']))}")
                if cur_t and cur_t["type"] == "gap":
                    fi["falling"] = True
                    fi["vy"] = min(fi["vy"], -0.3)
                    continue

                # Smooth rolling / sliding friction
                decay = math.exp(-fi["drag"] * sub_dt)
                fi["vx"] *= decay
                fi["vz"] *= decay
                if abs(fi["vx"]) < 0.035 and abs(fi["vz"]) < 0.035:
                    fi["vx"] = 0.0
                    fi["vz"] = 0.0
                    continue

                # Horizontal X movement + counter/wall rebound
                nx = fi["x"] + fi["vx"] * sub_dt
                if nx < rad:
                    nx = rad
                    fi["vx"] = abs(fi["vx"]) * wb
                elif nx > self.cols - rad:
                    nx = self.cols - rad
                    fi["vx"] = -abs(fi["vx"]) * wb
                elif self._hits_solid_tile(nx, fi["z"], rad):
                    fi["vx"] = -fi["vx"] * wb
                    if abs(fi["vx"]) > 0.8:
                        self._push_event("bounce", x=round(fi["x"], 2), y=0.12, z=round(fi["z"], 2), strength=0.35)
                    nx = fi["x"]
                fi["x"] = nx

                # Horizontal Z movement + counter/wall rebound
                nz = fi["z"] + fi["vz"] * sub_dt
                if nz < rad:
                    nz = rad
                    fi["vz"] = abs(fi["vz"]) * wb
                elif nz > self.rows - rad:
                    nz = self.rows - rad
                    fi["vz"] = -abs(fi["vz"]) * wb
                elif self._hits_solid_tile(fi["x"], nz, rad):
                    fi["vz"] = -fi["vz"] * wb
                    if abs(fi["vz"]) > 0.8:
                        self._push_event("bounce", x=round(fi["x"], 2), y=0.12, z=round(fi["z"], 2), strength=0.35)
                    nz = fi["z"]
                fi["z"] = nz

                # Check if item just rolled off into a chasm gap!
                cur_t2 = self.tiles.get(f"{int(math.floor(fi['x']))},{int(math.floor(fi['z']))}")
                if cur_t2 and cur_t2["type"] == "gap":
                    fi["falling"] = True
                    fi["vy"] = -0.3

            # Item-to-Item Elastic Collisions (Billiard-style physical scatter!)
            n_fl = len(self.floor_items)
            for a_i in range(n_fl):
                a = self.floor_items[a_i]
                if a.get("falling"):
                    continue
                for b_i in range(a_i + 1, n_fl):
                    b = self.floor_items[b_i]
                    if b.get("falling"):
                        continue
                    dx = b["x"] - a["x"]
                    dz = b["z"] - a["z"]
                    d = math.hypot(dx, dz)
                    min_d = a["radius"] + b["radius"]
                    if 0.0001 < d < min_d:
                        nx_u, nz_u = dx / d, dz / d
                        overlap = (min_d - d) * 0.5
                        if not self._hits_solid_tile(a["x"] - nx_u * overlap, a["z"] - nz_u * overlap, a["radius"]):
                            a["x"] -= nx_u * overlap
                            a["z"] -= nz_u * overlap
                        if not self._hits_solid_tile(b["x"] + nx_u * overlap, b["z"] + nz_u * overlap, b["radius"]):
                            b["x"] += nx_u * overlap
                            b["z"] += nz_u * overlap
                        rvx = b["vx"] - a["vx"]
                        rvz = b["vz"] - a["vz"]
                        vn = rvx * nx_u + rvz * nz_u
                        if vn < 0:
                            inv_ma = 1.0 / a["mass"]
                            inv_mb = 1.0 / b["mass"]
                            j_imp = -(1.55) * vn / (inv_ma + inv_mb)
                            a["vx"] -= j_imp * inv_ma * nx_u
                            a["vz"] -= j_imp * inv_ma * nz_u
                            b["vx"] += j_imp * inv_mb * nx_u
                            b["vz"] += j_imp * inv_mb * nz_u

            # Chef Foot-Nudge / Dash-Kick Interaction (Items feel solid under your feet!)
            for ch in self.chefs:
                ch_spd = math.hypot(ch.vx, ch.vz)
                if ch_spd < 0.35:
                    continue
                for fi in self.floor_items:
                    if fi.get("falling"):
                        continue
                    dx = fi["x"] - ch.x
                    dz = fi["z"] - ch.z
                    d = math.hypot(dx, dz)
                    touch_d = CHEF_RADIUS + fi["radius"] * 0.85
                    if 0.001 < d < touch_d:
                        nx_u, nz_u = dx / d, dz / d
                        kick = (4.0 if ch.dash_timer > 0 else 1.55) / fi["mass"]
                        fi["vx"] += nx_u * kick + ch.vx * 0.25
                        fi["vz"] += nz_u * kick + ch.vz * 0.25
                        if ch.dash_timer > 0 and fi["y"] == 0.0:
                            fi["vy"] = 1.35 / fi["mass"]
                        push = (touch_d - d) * 0.7
                        tx_p, tz_p = fi["x"] + nx_u * push, fi["z"] + nz_u * push
                        if not self._hits_solid_tile(tx_p, tz_p, fi["radius"]):
                            fi["x"], fi["z"] = tx_p, tz_p

        # Stoves: Boil Soups, Rice, Pasta & Sear Meat / Mushrooms!
        burning_tiles = []
        for t in self.tiles.values():
            if t["fire"] > 0:
                burning_tiles.append(t)
                t["fire"] = min(1.0, t["fire"] + dt * 0.08)
                continue

            if t["type"] != "stove" or not t["item"]:
                continue

            it = t["item"]
            if it["kind"] == "pot" and len(it["contents"]) > 0 and not it["burnt"]:
                first_ing = it["contents"][0]
                is_solo_boil = first_ing in BOIL_SOLO_INGREDIENTS
                if it["cook"] < 1.0:
                    dur = COOK_BOIL_SOLO_TIME if is_solo_boil else COOK_SOUP_TIME
                    it["cook"] = min(1.0, it["cook"] + dt / dur)
                    if it["cook"] >= 1.0 and not it.get("cooked_soup"):
                        it["cooked_soup"] = f"{first_ing}_cooked" if is_solo_boil else f"{first_ing.replace('_chopped', '')}_soup_cooked"
                        self._push_event("cook_done", x=t["c"] + 0.5, z=t["r"] + 0.5)
                else:
                    if not it.get("cooked_soup"):
                        it["cooked_soup"] = f"{first_ing}_cooked" if is_solo_boil else f"{first_ing.replace('_chopped', '')}_soup_cooked"
                        self._push_event("cook_done", x=t["c"] + 0.5, z=t["r"] + 0.5)
                    it["burn"] = min(1.0, it["burn"] + dt / BURN_GRACE_TIME)
                    if it["burn"] >= 1.0:
                        it["burnt"] = True
                        it["cooked_soup"] = None
                        t["fire"] = 1.0
                        self._push_event("fire_start", x=t["c"] + 0.5, z=t["r"] + 0.5)

            elif it["kind"] == "pan" and len(it["contents"]) > 0 and not it["burnt"]:
                first_ing = it["contents"][0]
                if it["cook"] < 1.0:
                    it["cook"] = min(1.0, it["cook"] + dt / COOK_PAN_TIME)
                    if it["cook"] >= 1.0 and not it.get("cooked_item"):
                        it["cooked_item"] = "meat_cooked" if first_ing == "meat_chopped" else "mushroom_fried"
                        self._push_event("cook_done", x=t["c"] + 0.5, z=t["r"] + 0.5)
                else:
                    if not it.get("cooked_item"):
                        it["cooked_item"] = "meat_cooked" if first_ing == "meat_chopped" else "mushroom_fried"
                        self._push_event("cook_done", x=t["c"] + 0.5, z=t["r"] + 0.5)
                    it["burn"] = min(1.0, it["burn"] + dt / BURN_GRACE_TIME)
                    if it["burn"] >= 1.0:
                        it["burnt"] = True
                        it["cooked_item"] = None
                        t["fire"] = 1.0
                        self._push_event("fire_start", x=t["c"] + 0.5, z=t["r"] + 0.5)

        if burning_tiles and random.random() < dt * 0.045:
            src = random.choice(burning_tiles)
            for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nb = self.tiles.get(f"{src['c'] + dc},{src['r'] + dr}")
                if nb and nb["type"] not in ("floor", "gap", "serve", "sink") and nb["fire"] == 0:
                    nb["fire"] = 0.7
                    self._push_event("fire_start", x=nb["c"] + 0.5, z=nb["r"] + 0.5)
                    break

        for i in range(len(self.pending_plate_returns) - 1, -1, -1):
            self.pending_plate_returns[i] -= dt
            if self.pending_plate_returns[i] <= 0:
                self.pending_plate_returns.pop(i)
                ret_tile = next((t for t in self.tiles.values() if t["type"] == "plate_return"), None)
                if ret_tile:
                    ret_tile["dirty_stack"] += 1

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

        if self.time_left <= 0:
            self._finish_shift()

    def _hits_solid_tile(self, x: float, z: float, r: float) -> bool:
        for ox, oz in ((-r, -r), (r, -r), (-r, r), (r, r)):
            c = int(math.floor(x + ox))
            row = int(math.floor(z + oz))
            if c < 0 or c >= self.cols or row < 0 or row >= self.rows:
                return True
            t = self.tiles.get(f"{c},{row}")
            if not t or t["type"] not in ("floor", "gap"):
                return True
        return False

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
            "kitchen_name": f"{kdef['code']} {kdef['name']}",
            "player_mode": self.player_mode,
            "score": self.score,
            "tips": self.tips_earned,
            "delivered": self.delivered_count,
            "failed": self.failed_count,
            "stars": stars,
            "thresholds": thresholds,
        }
        self._push_event("shift_end", stars=stars, score=self.score)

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
            "kitchen_code": kdef["code"],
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
                    "id": p.id, "name": p.name, "seat": p.seat,
                    "connected": p.connected, "active_chef": p.active_chef_idx,
                }
                for p in sorted(self.players, key=lambda x: x.seat)
            ],
            "chefs": [
                {
                    "idx": ch.idx, "owner_seat": ch.owner_seat, "name": ch.name, "color": ch.color,
                    "x": round(ch.x, 3), "z": round(ch.z, 3),
                    "fx": round(ch.facing_x, 2), "fz": round(ch.facing_z, 2),
                    "vx": round(ch.vx, 2), "vz": round(ch.vz, 2),
                    "holding": ch.holding,
                    "chopping": ch.chopping, "washing": ch.washing, "spraying": ch.spraying,
                    "dashing": ch.dash_timer > 0,
                    "tt": self._get_highlight_tile_coords(ch),
                }
                for ch in self.chefs
            ],
            "tiles": [
                {
                    "c": t["c"], "r": t["r"], "type": t["type"], "crate_kind": t["crate_kind"],
                    "item": t["item"], "fire": round(t["fire"], 2), "wash": round(t["wash"], 2),
                    "dirty_stack": t["dirty_stack"], "clean_stack": t["clean_stack"],
                }
                for t in self.tiles.values()
                if t["type"] != "floor"
            ],
            "floor_items": [
                {
                    "id": fi["id"],
                    "x": round(fi["x"], 3),
                    "y": round(fi.get("y", 0.0), 3),
                    "z": round(fi["z"], 3),
                    "vx": round(fi.get("vx", 0.0), 2),
                    "vz": round(fi.get("vz", 0.0), 2),
                    "rollable": bool(fi.get("rollable", False)),
                    "item": fi["item"],
                }
                for fi in self.floor_items
            ],
            "thrown_items": [
                {
                    "id": th["id"],
                    "x": round(th["x"], 3),
                    "y": round(th["y"], 3),
                    "z": round(th["z"], 3),
                    "vx": round(th["vx"], 2),
                    "vy": round(th["vy"], 2),
                    "vz": round(th["vz"], 2),
                    "kind": th["item"]["kind"],
                }
                for th in self.thrown_items
            ],
            "events": self.events[-10:],
            "summary": self.last_summary,
        }
