"""1:1 Canonical 'The Skeld' Spaceship Map Geometry, Vents, Doors, Cameras, Tasks & Waypoint Graph.

Coordinate system: World space 2800 x 1650 pixels (matches Skeld proportions faithfully!).
All 14 iconic Skeld rooms, corridors, exact 14-vent connectivity loops, 7 sealable blast-door
rooms, 4 live security cameras, and every task console + navigation graph for smooth Bot AI pathing.
"""
from __future__ import annotations

import heapq
import math
from typing import Any

MAP_W = 2800
MAP_H = 1650

# =========================================================================
# 12 Classic Among Us Crewmate Colors
# =========================================================================
CREW_COLORS: list[dict[str, str]] = [
    {"id": "red",    "name": "Red",    "body": "#c51111", "shadow": "#7a0838", "visor": "#95c8d8"},
    {"id": "blue",   "name": "Blue",   "body": "#132ed1", "shadow": "#09158e", "visor": "#95c8d8"},
    {"id": "green",  "name": "Green",  "body": "#117f2d", "shadow": "#0a4d2e", "visor": "#95c8d8"},
    {"id": "pink",   "name": "Pink",   "body": "#ed54ba", "shadow": "#ab2bad", "visor": "#95c8d8"},
    {"id": "orange", "name": "Orange", "body": "#ef7d0d", "shadow": "#b33e15", "visor": "#95c8d8"},
    {"id": "yellow", "name": "Yellow", "body": "#f5f557", "shadow": "#c38823", "visor": "#95c8d8"},
    {"id": "black",  "name": "Black",  "body": "#3f474e", "shadow": "#1e1f26", "visor": "#95c8d8"},
    {"id": "white",  "name": "White",  "body": "#d6e0f0", "shadow": "#8394bf", "visor": "#95c8d8"},
    {"id": "purple", "name": "Purple", "body": "#6b2fbb", "shadow": "#3b177c", "visor": "#95c8d8"},
    {"id": "brown",  "name": "Brown",  "body": "#71491e", "shadow": "#5e2615", "visor": "#95c8d8"},
    {"id": "cyan",   "name": "Cyan",   "body": "#38fedc", "shadow": "#24a8be", "visor": "#95c8d8"},
    {"id": "lime",   "name": "Lime",   "body": "#50ef39", "shadow": "#15a742", "visor": "#95c8d8"},
]
COLOR_BY_ID = {c["id"]: c for c in CREW_COLORS}

# =========================================================================
# Walkable Floor Polygons / Rectangles (14 Iconic Rooms + Exact Corridors!)
# Using clean union-of-rectangles gives 100% exact collision, zero corner snagging,
# fast line-of-sight raycasting, and crisp Skeld wall/floor rendering!
# Format: {"id", "name", "room", "x", "y", "w", "h", "floor_style"}
# =========================================================================
WALKABLE_ZONES: list[dict[str, Any]] = [
    # --- 14 ICONIC SKELD ROOMS ---
    {"id": "cafeteria",    "name": "Cafeteria",      "room": "Cafeteria",      "x": 1130, "y": 130,  "w": 560, "h": 430, "style": "cafe"},
    {"id": "weapons",      "name": "Weapons",        "room": "Weapons",        "x": 1910, "y": 150,  "w": 320, "h": 310, "style": "weapons"},
    {"id": "o2",           "name": "O2",             "room": "O2",             "x": 1820, "y": 540,  "w": 230, "h": 220, "style": "o2"},
    {"id": "navigation",   "name": "Navigation",     "room": "Navigation",     "x": 2380, "y": 520,  "w": 280, "h": 340, "style": "nav"},
    {"id": "shields",      "name": "Shields",        "room": "Shields",        "x": 1910, "y": 1000, "w": 310, "h": 310, "style": "shields"},
    {"id": "comms",        "name": "Communications", "room": "Communications", "x": 1570, "y": 1240, "w": 260, "h": 250, "style": "comms"},
    {"id": "storage",      "name": "Storage",        "room": "Storage",        "x": 1190, "y": 960,  "w": 330, "h": 480, "style": "storage"},
    {"id": "admin",        "name": "Admin",          "room": "Admin",          "x": 1580, "y": 760,  "w": 280, "h": 260, "style": "admin"},
    {"id": "electrical",   "name": "Electrical",     "room": "Electrical",     "x": 810,  "y": 870,  "w": 290, "h": 310, "style": "elec"},
    {"id": "lower_engine", "name": "Lower Engine",   "room": "Lower Engine",   "x": 420,  "y": 1010, "w": 300, "h": 310, "style": "engine"},
    {"id": "reactor",      "name": "Reactor",        "room": "Reactor",        "x": 150,  "y": 520,  "w": 250, "h": 460, "style": "reactor"},
    {"id": "security",     "name": "Security",       "room": "Security",       "x": 570,  "y": 620,  "w": 210, "h": 250, "style": "security"},
    {"id": "upper_engine", "name": "Upper Engine",   "room": "Upper Engine",   "x": 420,  "y": 170,  "w": 300, "h": 310, "style": "engine"},
    {"id": "medbay",       "name": "MedBay",         "room": "MedBay",         "x": 820,  "y": 420,  "w": 250, "h": 290, "style": "medbay"},

    # --- EXACT SKELD CORRIDORS & INTERSECTIONS ---
    # Upper West Hall (Upper Engine <-> MedBay entrance <-> Cafeteria West)
    {"id": "hall_nw",       "name": "Upper Hall",     "room": "Upper Hall",     "x": 720,  "y": 280,  "w": 410, "h": 110, "style": "hall"},
    {"id": "hall_med_stub", "name": "MedBay Hall",    "room": "Upper Hall",     "x": 900,  "y": 385,  "w": 90,  "h": 45,  "style": "hall"},

    # West Vertical Spine (Upper Engine <-> Reactor / Security <-> Lower Engine)
    {"id": "hall_west",     "name": "West Hall",      "room": "West Hall",      "x": 455,  "y": 480,  "w": 115, "h": 530, "style": "hall"},
    {"id": "hall_reac_st",  "name": "Reactor Hall",   "room": "West Hall",      "x": 400,  "y": 695,  "w": 65,  "h": 110, "style": "hall"},

    # Lower West-Center Hall (Lower Engine <-> Electrical <-> Storage West)
    {"id": "hall_sw",       "name": "Lower Hall",     "room": "Lower Hall",     "x": 720,  "y": 1220, "w": 470, "h": 110, "style": "hall"},
    {"id": "hall_elec_st",  "name": "Elec Hall",      "room": "Lower Hall",     "x": 910,  "y": 1170, "w": 95,  "h": 60,  "style": "hall"},

    # Center Spine (Cafeteria South <-> Admin <-> Storage North)
    {"id": "hall_center",   "name": "Central Hall",   "room": "Central Hall",   "x": 1360, "y": 560,  "w": 120, "h": 405, "style": "hall"},
    {"id": "hall_admin_st", "name": "Admin Hall",     "room": "Central Hall",   "x": 1475, "y": 820,  "w": 110, "h": 110, "style": "hall"},

    # Upper East Hall (Cafeteria East <-> Weapons)
    {"id": "hall_ne",       "name": "Weapons Hall",   "room": "Weapons Hall",   "x": 1690, "y": 270,  "w": 225, "h": 110, "style": "hall"},

    # East Vertical Spine (Weapons <-> O2 / Navigation <-> Shields)
    {"id": "hall_east",     "name": "East Hall",      "room": "East Hall",      "x": 2090, "y": 460,  "w": 115, "h": 545, "style": "hall"},
    {"id": "hall_o2_st",    "name": "O2 Hall",        "room": "East Hall",      "x": 2045, "y": 610,  "w": 55,  "h": 100, "style": "hall"},
    {"id": "hall_nav_st",   "name": "Nav Hall",       "room": "East Hall",      "x": 2200, "y": 640,  "w": 185, "h": 110, "style": "hall"},

    # Lower East-Center Hall (Storage East <-> Comms <-> Shields)
    {"id": "hall_se",       "name": "Shields Hall",   "room": "Shields Hall",   "x": 1520, "y": 1110, "w": 395, "h": 110, "style": "hall"},
    {"id": "hall_comms_st", "name": "Comms Hall",     "room": "Shields Hall",   "x": 1655, "y": 1210, "w": 105, "h": 40,  "style": "hall"},
]

# Real Solid Physical Skeld Structures (Engines, Reactor Core, Cafeteria Tables, Med-Pods, Turret, Helm, Crates!)
# Every single structure is verified clear of all waypoints, vents, doors & spawn circle!
SOLID_OBSTACLES: list[dict[str, Any]] = [
    {"id": "cafe_table",    "x": 1350, "y": 290,  "w": 120, "h": 110, "kind": "cafe_center"},
    {"id": "cafe_t1",       "x": 1162, "y": 205,  "w": 62,  "h": 58,  "kind": "cafe_dining"},
    {"id": "cafe_t2",       "x": 1502, "y": 195,  "w": 62,  "h": 58,  "kind": "cafe_dining"},
    {"id": "cafe_t3",       "x": 1175, "y": 445,  "w": 62,  "h": 58,  "kind": "cafe_dining"},
    {"id": "cafe_t4",       "x": 1505, "y": 455,  "w": 62,  "h": 58,  "kind": "cafe_dining"},
    {"id": "upper_engine",  "x": 430,  "y": 235,  "w": 96,  "h": 165, "kind": "engine_core"},
    {"id": "lower_engine",  "x": 430,  "y": 1085, "w": 96,  "h": 165, "kind": "engine_core"},
    {"id": "reactor_core",  "x": 156,  "y": 670,  "w": 72,  "h": 165, "kind": "reactor_core"},
    {"id": "med_beds",      "x": 826,  "y": 465,  "w": 46,  "h": 148, "kind": "med_pods"},
    {"id": "sec_desk",      "x": 605,  "y": 628,  "w": 92,  "h": 42,  "kind": "sec_desk"},
    {"id": "elec_divider",  "x": 910,  "y": 975,  "w": 115, "h": 30,  "kind": "elec_panel"},
    {"id": "storage_box",   "x": 1305, "y": 1135, "w": 84,  "h": 84,  "kind": "crates"},
    {"id": "storage_fuel",  "x": 1204, "y": 1345, "w": 56,  "h": 68,  "kind": "fuel_rack"},
    {"id": "admin_table",   "x": 1675, "y": 850,  "w": 105, "h": 70,  "kind": "admin_table"},
    {"id": "weapons_gun",   "x": 2112, "y": 222,  "w": 74,  "h": 66,  "kind": "weapons_turret"},
    {"id": "o2_tanks",      "x": 1828, "y": 678,  "w": 56,  "h": 70,  "kind": "o2_scrubbers"},
    {"id": "nav_helm",      "x": 2592, "y": 645,  "w": 54,  "h": 86,  "kind": "nav_helm"},
    {"id": "shields_core",  "x": 2005, "y": 1038, "w": 72,  "h": 54,  "kind": "shields_core"},
    {"id": "comms_desk",    "x": 1612, "y": 1416, "w": 152, "h": 56,  "kind": "comms_desk"},
]

# =========================================================================
# 7 Sealable Sabotage Door Groups (Exact Skeld Doors!)
# Each door is a thin barrier across a doorway; when closed, blocks movement AND vision!
# =========================================================================
DOOR_GROUPS: dict[str, list[dict[str, Any]]] = {
    "Cafeteria": [
        {"id": "door_cafe_w", "room": "Cafeteria", "x": 1118, "y": 280, "w": 24,  "h": 110, "orient": "v"},
        {"id": "door_cafe_e", "room": "Cafeteria", "x": 1678, "y": 270, "w": 24,  "h": 110, "orient": "v"},
        {"id": "door_cafe_s", "room": "Cafeteria", "x": 1360, "y": 548, "w": 120, "h": 24,  "orient": "h"},
    ],
    "MedBay": [
        {"id": "door_med", "room": "MedBay", "x": 900, "y": 408, "w": 90, "h": 24, "orient": "h"},
    ],
    "Upper Engine": [
        {"id": "door_ue_e", "room": "Upper Engine", "x": 708, "y": 280, "w": 24,  "h": 110, "orient": "v"},
        {"id": "door_ue_s", "room": "Upper Engine", "x": 455, "y": 468, "w": 115, "h": 24,  "orient": "h"},
    ],
    "Lower Engine": [
        {"id": "door_le_n", "room": "Lower Engine", "x": 455, "y": 998,  "w": 115, "h": 24,  "orient": "h"},
        {"id": "door_le_e", "room": "Lower Engine", "x": 708, "y": 1220, "w": 24,  "h": 110, "orient": "v"},
    ],
    "Security": [
        {"id": "door_sec", "room": "Security", "x": 558, "y": 695, "w": 24, "h": 110, "orient": "v"},
    ],
    "Electrical": [
        {"id": "door_elec", "room": "Electrical", "x": 910, "y": 1168, "w": 95, "h": 24, "orient": "h"},
    ],
    "Storage": [
        {"id": "door_sto_n", "room": "Storage", "x": 1360, "y": 948,  "w": 120, "h": 24,  "orient": "h"},
        {"id": "door_sto_w", "room": "Storage", "x": 1178, "y": 1220, "w": 24,  "h": 110, "orient": "v"},
        {"id": "door_sto_e", "room": "Storage", "x": 1508, "y": 1110, "w": 24,  "h": 110, "orient": "v"},
    ],
}
ALL_DOORS = [d for group in DOOR_GROUPS.values() for d in group]
DOOR_ROOM_POS = {
    "Cafeteria":    (1410, 345),
    "MedBay":       (945,  555),
    "Upper Engine": (570,  325),
    "Lower Engine": (570,  1165),
    "Security":     (675,  745),
    "Electrical":   (955,  1025),
    "Storage":      (1355, 1190),
}

# =========================================================================
# EXACT 1:1 Skeld 14-Vent Layout & Canonical Disconnected Loops!
# =========================================================================
VENTS: list[dict[str, Any]] = [
    # Loop A: The Famous Triangle (Electrical <-> MedBay <-> Security)
    {"id": "v_elec",   "room": "Electrical",   "x": 850,  "y": 915,  "links": ["v_medbay", "v_sec"]},
    {"id": "v_medbay", "room": "MedBay",       "x": 855,  "y": 665,  "links": ["v_elec", "v_sec"]},
    {"id": "v_sec",    "room": "Security",     "x": 610,  "y": 825,  "links": ["v_elec", "v_medbay"]},

    # Loop B: Cafeteria <-> Admin <-> East Hallway
    {"id": "v_cafe",   "room": "Cafeteria",    "x": 1635, "y": 465,  "links": ["v_admin", "v_ehall"]},
    {"id": "v_admin",  "room": "Admin",        "x": 1625, "y": 970,  "links": ["v_cafe", "v_ehall"]},
    {"id": "v_ehall",  "room": "East Hall",    "x": 2145, "y": 825,  "links": ["v_cafe", "v_admin"]},

    # Loop C: Upper Engine <-> Upper Reactor
    {"id": "v_ueng",   "room": "Upper Engine", "x": 660,  "y": 215,  "links": ["v_ureac"]},
    {"id": "v_ureac",  "room": "Reactor",      "x": 345,  "y": 585,  "links": ["v_ueng"]},

    # Loop D: Lower Engine <-> Lower Reactor
    {"id": "v_leng",   "room": "Lower Engine", "x": 660,  "y": 1275, "links": ["v_lreac"]},
    {"id": "v_lreac",  "room": "Reactor",      "x": 345,  "y": 915,  "links": ["v_leng"]},

    # Loop E: Weapons <-> Upper Navigation
    {"id": "v_weap",   "room": "Weapons",      "x": 1975, "y": 215,  "links": ["v_unav"]},
    {"id": "v_unav",   "room": "Navigation",   "x": 2440, "y": 575,  "links": ["v_weap"]},

    # Loop F: Shields <-> Lower Navigation
    {"id": "v_shld",   "room": "Shields",      "x": 1965, "y": 1255, "links": ["v_lnav"]},
    {"id": "v_lnav",   "room": "Navigation",   "x": 2440, "y": 805,  "links": ["v_shld"]},
]
VENT_BY_ID = {v["id"]: v for v in VENTS}

# =========================================================================
# 4 Canonical Skeld Security Cameras!
# =========================================================================
SECURITY_CAMS: list[dict[str, Any]] = [
    {"id": "cam_nw",     "name": "Upper Hall / MedBay",  "x": 945,  "y": 335},
    {"id": "cam_west",   "name": "Security / Reactor",   "x": 512,  "y": 750},
    {"id": "cam_center", "name": "Admin / Cafeteria",    "x": 1420, "y": 755},
    {"id": "cam_east",   "name": "Navigation / O2",      "x": 2145, "y": 690},
]

# Special Utility Stations
EMERGENCY_BUTTON = {"x": 1410, "y": 345, "room": "Cafeteria"}
SECURITY_CONSOLE = {"x": 650,  "y": 665, "room": "Security"}
ADMIN_MAP_CONSOLE = {"x": 1725, "y": 885, "room": "Admin"}

# Sabotage Fix Stations
SABOTAGE_STATIONS: dict[str, list[dict[str, Any]]] = {
    "reactor": [
        {"id": "sab_reac_top", "room": "Reactor", "x": 225, "y": 595, "label": "Upper Reactor Scanner"},
        {"id": "sab_reac_bot", "room": "Reactor", "x": 225, "y": 905, "label": "Lower Reactor Scanner"},
    ],
    "o2": [
        {"id": "sab_o2_main",  "room": "O2",    "x": 1955, "y": 605, "label": "O2 Oxygen Keypad"},
        {"id": "sab_o2_admin", "room": "Admin", "x": 1805, "y": 805, "label": "Admin Oxygen Keypad"},
    ],
    "lights": [
        {"id": "sab_lights", "room": "Electrical", "x": 855, "y": 965, "label": "Electrical Breaker Panel"},
    ],
}

# =========================================================================
# ALL Authentic Skeld Task Definitions (Common, Short & Multi-Stage Long!)
# =========================================================================
TASK_DEFS: dict[str, dict[str, Any]] = {
    # --- COMMON TASKS ---
    "swipe_card": {
        "id": "swipe_card", "title": "Swipe Card", "tier": "common", "visual": False,
        "steps": [{"room": "Admin", "x": 1795, "y": 920, "game": "swipe_card", "label": "Admin: Swipe Card"}],
    },
    "fix_wiring": {
        "id": "fix_wiring", "title": "Fix Wiring", "tier": "common", "visual": False,
        "multi_pool": [
            {"room": "Electrical", "x": 965,  "y": 910,  "game": "wiring", "label": "Electrical: Fix Wiring"},
            {"room": "Storage",    "x": 1245, "y": 1005, "game": "wiring", "label": "Storage: Fix Wiring"},
            {"room": "Admin",      "x": 1620, "y": 795,  "game": "wiring", "label": "Admin: Fix Wiring"},
            {"room": "Navigation", "x": 2430, "y": 690,  "game": "wiring", "label": "Navigation: Fix Wiring"},
            {"room": "Cafeteria",  "x": 1215, "y": 170,  "game": "wiring", "label": "Cafeteria: Fix Wiring"},
            {"room": "Security",   "x": 735,  "y": 670,  "game": "wiring", "label": "Security: Fix Wiring"},
        ],
        "pick_count": 3,
    },

    # --- SHORT / SINGULAR TASKS ---
    "clear_asteroids": {
        "id": "clear_asteroids", "title": "Clear Asteroids", "tier": "short", "visual": True,
        "steps": [{"room": "Weapons", "x": 2095, "y": 245, "game": "asteroids", "label": "Weapons: Clear Asteroids"}],
    },
    "submit_scan": {
        "id": "submit_scan", "title": "Submit Scan", "tier": "short", "visual": True,
        "steps": [{"room": "MedBay", "x": 950, "y": 565, "game": "medscan", "label": "MedBay: Submit Scan"}],
    },
    "prime_shields": {
        "id": "prime_shields", "title": "Prime Shields", "tier": "short", "visual": True,
        "steps": [{"room": "Shields", "x": 2070, "y": 1245, "game": "shields", "label": "Shields: Prime Shields"}],
    },
    "clean_o2": {
        "id": "clean_o2", "title": "Clean O2 Filter", "tier": "short", "visual": False,
        "steps": [{"room": "O2", "x": 1875, "y": 665, "game": "o2_filter", "label": "O2: Clean O2 Filter"}],
    },
    "unlock_manifolds": {
        "id": "unlock_manifolds", "title": "Unlock Manifolds", "tier": "short", "visual": False,
        "steps": [{"room": "Reactor", "x": 265, "y": 660, "game": "manifolds", "label": "Reactor: Unlock Manifolds"}],
    },
    "stabilize_steering": {
        "id": "stabilize_steering", "title": "Stabilize Steering", "tier": "short", "visual": False,
        "steps": [{"room": "Navigation", "x": 2574, "y": 685, "game": "steering", "label": "Navigation: Stabilize Steering"}],
    },
    "chart_course": {
        "id": "chart_course", "title": "Chart Course", "tier": "short", "visual": False,
        "steps": [{"room": "Navigation", "x": 2535, "y": 575, "game": "chart_course", "label": "Navigation: Chart Course"}],
    },
    "calibrate_distributor": {
        "id": "calibrate_distributor", "title": "Calibrate Distributor", "tier": "short", "visual": False,
        "steps": [{"room": "Electrical", "x": 1055, "y": 925, "game": "distributor", "label": "Electrical: Calibrate Distributor"}],
    },

    # --- MULTI-STAGE / LONG TASKS ---
    "download_upload": {
        "id": "download_upload", "title": "Upload Data", "tier": "long", "visual": False,
        "start_pool": [
            {"room": "Cafeteria",      "x": 1595, "y": 175,  "game": "download", "label": "Cafeteria: Download Data"},
            {"room": "Weapons",        "x": 2175, "y": 350,  "game": "download", "label": "Weapons: Download Data"},
            {"room": "Navigation",     "x": 2535, "y": 795,  "game": "download", "label": "Navigation: Download Data"},
            {"room": "Communications", "x": 1755, "y": 1320, "game": "download", "label": "Comms: Download Data"},
            {"room": "Electrical",     "x": 1030, "y": 1045, "game": "download", "label": "Electrical: Download Data"},
        ],
        "end_step": {"room": "Admin", "x": 1735, "y": 795, "game": "upload", "label": "Admin: Upload Data"},
    },
    "fuel_engines": {
        "id": "fuel_engines", "title": "Fuel Engines", "tier": "long", "visual": False,
        "steps": [
            {"room": "Storage",      "x": 1445, "y": 1355, "game": "fuel_can",    "label": "Storage: Fill Gas Can (1/4)"},
            {"room": "Upper Engine", "x": 548,  "y": 255,  "game": "fuel_engine", "label": "Upper Engine: Refuel (2/4)"},
            {"room": "Storage",      "x": 1445, "y": 1355, "game": "fuel_can",    "label": "Storage: Fill Gas Can (3/4)"},
            {"room": "Lower Engine", "x": 548,  "y": 1230, "game": "fuel_engine", "label": "Lower Engine: Refuel (4/4)"},
        ],
    },
    "start_reactor": {
        "id": "start_reactor", "title": "Start Reactor", "tier": "long", "visual": False,
        "steps": [{"room": "Reactor", "x": 255, "y": 755, "game": "simon_reactor", "label": "Reactor: Start Reactor"}],
    },
    "empty_garbage": {
        "id": "empty_garbage", "title": "Empty Garbage", "tier": "long", "visual": False,
        "start_pool": [
            {"room": "Cafeteria", "x": 1635, "y": 205, "game": "garbage", "label": "Cafeteria: Empty Chute (1/2)"},
            {"room": "O2",        "x": 1885, "y": 580, "game": "garbage", "label": "O2: Empty Garbage (1/2)"},
        ],
        "end_step": {"room": "Storage", "x": 1465, "y": 1235, "game": "garbage", "label": "Storage: Empty Trash (2/2)"},
    },
    "divert_power": {
        "id": "divert_power", "title": "Divert Power", "tier": "long", "visual": False,
        "start_step": {"room": "Electrical", "x": 900, "y": 905, "game": "divert_start", "label": "Electrical: Divert Power (1/2)"},
        "end_pool": [
            {"room": "Weapons",        "x": 2010, "y": 185,  "game": "divert_end", "label": "Weapons: Accept Power (2/2)"},
            {"room": "O2",             "x": 1995, "y": 710,  "game": "divert_end", "label": "O2: Accept Power (2/2)"},
            {"room": "Shields",        "x": 2145, "y": 1055, "game": "divert_end", "label": "Shields: Accept Power (2/2)"},
            {"room": "Communications", "x": 1625, "y": 1310, "game": "divert_end", "label": "Comms: Accept Power (2/2)"},
            {"room": "Security",       "x": 730,  "y": 790,  "game": "divert_end", "label": "Security: Accept Power (2/2)"},
            {"room": "Upper Engine",   "x": 635,  "y": 410,  "game": "divert_end", "label": "Upper Engine: Accept Power (2/2)"},
            {"room": "Lower Engine",   "x": 635,  "y": 1075, "game": "divert_end", "label": "Lower Engine: Accept Power (2/2)"},
        ],
    },
    "inspect_sample": {
        "id": "inspect_sample", "title": "Inspect Sample", "tier": "long", "visual": False,
        "steps": [{"room": "MedBay", "x": 1020, "y": 630, "game": "sample", "label": "MedBay: Inspect Sample"}],
    },
}

# =========================================================================
# Collision, Room Lookup & Line-of-Sight Helpers (Fast & Zero Wall-Clipping!)
# =========================================================================

def get_room_at(x: float, y: float) -> str:
    for z in WALKABLE_ZONES:
        if z["x"] <= x <= z["x"] + z["w"] and z["y"] <= y <= z["y"] + z["h"]:
            return z["room"]
    # Fallback to nearest room center so players on a seam always get a valid room name
    best = "Cafeteria"
    best_d = 1e9
    for z in WALKABLE_ZONES[:14]:
        cx = z["x"] + z["w"] * 0.5
        cy = z["y"] + z["h"] * 0.5
        d = (x - cx) ** 2 + (y - cy) ** 2
        if d < best_d:
            best_d = d
            best = z["room"]
    return best


def is_point_walkable(x: float, y: float, closed_door_rooms: set[str] | None = None, radius: float = 16.0) -> bool:
    """Check if circle (x, y, radius) lies cleanly inside walkable Skeld floor & clear of obstacles/closed doors."""
    # Check 5 sample points (center + 4 corners of inner square)
    r = radius * 0.72
    pts = ((x, y), (x - r, y - r), (x + r, y - r), (x - r, y + r), (x + r, y + r))
    for px, py in pts:
        inside = False
        for z in WALKABLE_ZONES:
            if z["x"] <= px <= z["x"] + z["w"] and z["y"] <= py <= z["y"] + z["h"]:
                inside = True
                break
        if not inside:
            return False
        for ob in SOLID_OBSTACLES:
            if ob["x"] <= px <= ob["x"] + ob["w"] and ob["y"] <= py <= ob["y"] + ob["h"]:
                return False
        if closed_door_rooms:
            for room_name in closed_door_rooms:
                for d in DOOR_GROUPS.get(room_name, ()):
                    if d["x"] <= px <= d["x"] + d["w"] and d["y"] <= py <= d["y"] + d["h"]:
                        return False
    return True


def has_line_of_sight(x1: float, y1: float, x2: float, y2: float, closed_door_rooms: set[str] | None = None) -> bool:
    """Fast step-marching line-of-sight check (used by Smart Bots so they NEVER cheat through walls/doors!)."""
    dist = math.hypot(x2 - x1, y2 - y1)
    if dist < 24.0:
        return True
    steps = max(4, int(dist / 26.0))
    for i in range(1, steps):
        t = i / steps
        px = x1 + (x2 - x1) * t
        py = y1 + (y2 - y1) * t
        inside = False
        for z in WALKABLE_ZONES:
            if z["x"] - 4 <= px <= z["x"] + z["w"] + 4 and z["y"] - 4 <= py <= z["y"] + z["h"] + 4:
                inside = True
                break
        if not inside:
            return False
        if closed_door_rooms:
            for room_name in closed_door_rooms:
                for d in DOOR_GROUPS.get(room_name, ()):
                    if d["x"] <= px <= d["x"] + d["w"] and d["y"] <= py <= d["y"] + d["h"]:
                        return False
    return True


# =========================================================================
# Smooth Skeld Navigation Waypoint Graph (A* Shortest Path for Smart Bots!)
# =========================================================================
WAYPOINTS: dict[str, tuple[float, float, str]] = {
    "cafe_top":    (1410, 225, "Cafeteria"),
    "cafe_left":   (1250, 340, "Cafeteria"),
    "cafe_right":  (1570, 340, "Cafeteria"),
    "cafe_bot":    (1410, 485, "Cafeteria"),

    "hall_nw_e":   (1050, 335, "Upper Hall"),
    "hall_nw_mid": (945,  335, "Upper Hall"),
    "hall_nw_w":   (770,  335, "Upper Hall"),

    "med_door":    (945,  450, "MedBay"),
    "med_mid":     (945,  565, "MedBay"),

    "ue_mid":      (570,  335, "Upper Engine"),
    "ue_bot":      (512,  445, "Upper Engine"),

    "west_top":    (512,  565, "West Hall"),
    "west_mid":    (512,  750, "West Hall"),
    "west_bot":    (512,  945, "West Hall"),

    "reac_mid":    (315,  750, "Reactor"),
    "reac_top":    (290,  605, "Reactor"),
    "reac_bot":    (290,  900, "Reactor"),

    "sec_mid":     (660,  750, "Security"),

    "le_top":      (512,  1060, "Lower Engine"),
    "le_mid":      (570,  1180, "Lower Engine"),
    "le_east":     (680,  1270, "Lower Engine"),

    "hall_sw_w":   (820,  1270, "Lower Hall"),
    "hall_sw_mid": (955,  1270, "Lower Hall"),
    "hall_sw_e":   (1135, 1270, "Lower Hall"),

    "elec_door":   (955,  1120, "Electrical"),
    "elec_left":   (865,  1040, "Electrical"),
    "elec_top":    (955,  930,  "Electrical"),
    "elec_right":  (1055, 1040, "Electrical"),

    "hall_c_top":  (1420, 620, "Central Hall"),
    "hall_c_mid":  (1420, 870, "Central Hall"),
    "admin_door":  (1615, 875, "Admin"),
    "admin_top":   (1725, 800, "Admin"),
    "admin_bot":   (1725, 965, "Admin"),

    "sto_top":     (1415, 1020, "Storage"),
    "sto_left":    (1255, 1185, "Storage"),
    "sto_right":   (1465, 1165, "Storage"),
    "sto_bot":     (1355, 1345, "Storage"),

    "hall_se_w":   (1570, 1165, "Shields Hall"),
    "hall_se_mid": (1705, 1165, "Shields Hall"),
    "hall_se_e":   (1865, 1165, "Shields Hall"),
    "comms_mid":   (1705, 1335, "Communications"),

    "shld_mid":    (2065, 1165, "Shields"),
    "shld_top":    (2145, 1045, "Shields"),

    "east_bot":    (2145, 910,  "East Hall"),
    "east_mid":    (2145, 690,  "East Hall"),
    "east_top":    (2145, 515,  "East Hall"),

    "o2_mid":      (1945, 655,  "O2"),
    "nav_door":    (2420, 690,  "Navigation"),
    "nav_mid":     (2530, 690,  "Navigation"),

    "weap_mid":    (2070, 325,  "Weapons"),
    "hall_ne_mid": (1800, 325,  "Weapons Hall"),
}

WAYPOINT_EDGES: list[tuple[str, str]] = [
    ("cafe_top", "cafe_left"), ("cafe_top", "cafe_right"),
    ("cafe_left", "cafe_bot"), ("cafe_right", "cafe_bot"),
    ("cafe_left", "hall_nw_e"), ("hall_nw_e", "hall_nw_mid"), ("hall_nw_mid", "hall_nw_w"),
    ("hall_nw_mid", "med_door"), ("med_door", "med_mid"),
    ("hall_nw_w", "ue_mid"), ("ue_mid", "ue_bot"),
    ("ue_bot", "west_top"), ("west_top", "west_mid"), ("west_mid", "west_bot"),
    ("west_mid", "reac_mid"), ("reac_mid", "reac_top"), ("reac_mid", "reac_bot"),
    ("west_mid", "sec_mid"),
    ("west_bot", "le_top"), ("le_top", "le_mid"), ("le_mid", "le_east"),
    ("le_east", "hall_sw_w"), ("hall_sw_w", "hall_sw_mid"), ("hall_sw_mid", "hall_sw_e"),
    ("hall_sw_mid", "elec_door"), ("elec_door", "elec_left"), ("elec_door", "elec_right"),
    ("elec_left", "elec_top"), ("elec_right", "elec_top"),
    ("hall_sw_e", "sto_left"), ("sto_left", "sto_top"), ("sto_left", "sto_bot"),
    ("sto_top", "sto_right"), ("sto_right", "sto_bot"),
    ("cafe_bot", "hall_c_top"), ("hall_c_top", "hall_c_mid"), ("hall_c_mid", "sto_top"),
    ("hall_c_mid", "admin_door"), ("admin_door", "admin_top"), ("admin_door", "admin_bot"),
    ("admin_top", "admin_bot"),
    ("sto_right", "hall_se_w"), ("hall_se_w", "hall_se_mid"), ("hall_se_mid", "hall_se_e"),
    ("hall_se_mid", "comms_mid"),
    ("hall_se_e", "shld_mid"), ("shld_mid", "shld_top"), ("shld_top", "east_bot"),
    ("east_bot", "east_mid"), ("east_mid", "east_top"),
    ("east_mid", "o2_mid"), ("east_mid", "nav_door"), ("nav_door", "nav_mid"),
    ("east_top", "weap_mid"), ("weap_mid", "hall_ne_mid"), ("hall_ne_mid", "cafe_right"),
]

WP_ADJ: dict[str, list[tuple[str, float]]] = {k: [] for k in WAYPOINTS}
for _a, _b in WAYPOINT_EDGES:
    _ax, _ay, _ = WAYPOINTS[_a]
    _bx, _by, _ = WAYPOINTS[_b]
    _d = math.hypot(_bx - _ax, _by - _ay)
    WP_ADJ[_a].append((_b, _d))
    WP_ADJ[_b].append((_a, _d))


def nearest_waypoint(x: float, y: float) -> str:
    best = "cafe_bot"
    best_d = 1e9
    for wid, (wx, wy, _) in WAYPOINTS.items():
        d = (x - wx) ** 2 + (y - wy) ** 2
        if d < best_d:
            best_d = d
            best = wid
    return best


def find_path(x1: float, y1: float, x2: float, y2: float) -> list[tuple[float, float]]:
    """Fast A* path through Skeld corridors so bots glide cleanly through doorways without snagging."""
    if has_line_of_sight(x1, y1, x2, y2):
        return [(x2, y2)]
    start = nearest_waypoint(x1, y1)
    goal = nearest_waypoint(x2, y2)
    if start == goal:
        return [(WAYPOINTS[goal][0], WAYPOINTS[goal][1]), (x2, y2)]

    gx, gy, _ = WAYPOINTS[goal]
    pq: list[tuple[float, float, str]] = [(0.0, 0.0, start)]
    came: dict[str, str | None] = {start: None}
    g_score: dict[str, float] = {start: 0.0}

    while pq:
        _, cur_g, cur = heapq.heappop(pq)
        if cur == goal:
            break
        if cur_g > g_score.get(cur, 1e9) + 0.01:
            continue
        for nb, w in WP_ADJ[cur]:
            ng = cur_g + w
            if ng < g_score.get(nb, 1e9):
                g_score[nb] = ng
                came[nb] = cur
                nx, ny, _ = WAYPOINTS[nb]
                h = math.hypot(gx - nx, gy - ny)
                heapq.heappush(pq, (ng + h, ng, nb))

    if goal not in came:
        return [(x2, y2)]

    chain: list[str] = []
    cur: str | None = goal
    while cur is not None:
        chain.append(cur)
        cur = came[cur]
    chain.reverse()
    pts = [(WAYPOINTS[w][0], WAYPOINTS[w][1]) for w in chain]
    # Skip first waypoint if we're already practically on top of it
    if len(pts) > 1 and math.hypot(pts[0][0] - x1, pts[0][1] - y1) < 55:
        pts.pop(0)
    pts.append((x2, y2))
    return pts


def _collect_all_task_props() -> list[dict[str, Any]]:
    """Collect every physical wall/floor task station so the renderer draws REAL physical consoles for every task!"""
    seen: set[tuple[int, int, str]] = set()
    props: list[dict[str, Any]] = []
    for td in TASK_DEFS.values():
        buckets = []
        if "steps" in td: buckets.extend(td["steps"])
        if "multi_pool" in td: buckets.extend(td["multi_pool"])
        if "start_pool" in td: buckets.extend(td["start_pool"])
        if "end_pool" in td: buckets.extend(td["end_pool"])
        if "start_step" in td: buckets.append(td["start_step"])
        if "end_step" in td: buckets.append(td["end_step"])
        for st in buckets:
            key = (int(st["x"]), int(st["y"]), st["game"])
            if key in seen:
                continue
            seen.add(key)
            props.append({"x": st["x"], "y": st["y"], "room": st["room"], "game": st["game"]})
    return props


def export_map_payload() -> dict[str, Any]:
    return {
        "w": MAP_W,
        "h": MAP_H,
        "zones": WALKABLE_ZONES,
        "obstacles": SOLID_OBSTACLES,
        "doors": ALL_DOORS,
        "door_rooms": DOOR_ROOM_POS,
        "vents": VENTS,
        "cameras": SECURITY_CAMS,
        "emergency": EMERGENCY_BUTTON,
        "security_console": SECURITY_CONSOLE,
        "admin_console": ADMIN_MAP_CONSOLE,
        "sabotage_stations": SABOTAGE_STATIONS,
        "task_props": _collect_all_task_props(),
        "colors": CREW_COLORS,
    }
