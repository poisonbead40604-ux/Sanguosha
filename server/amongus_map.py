"""1:1 Grand 'The Skeld' Spaceship Map Geometry, Private Rooms, Airlock Doorways, Vents, Doors, Cameras & Waypoints.

Coordinate system: Expanded Grand Skeld 4560 x 2700 world space!
Every room is spacious, enclosed behind real framed airlock vestibules (giving true privacy to
Security, Reactor, Electrical, MedBay, Admin, O2, Comms & Navigation), and major structures
(Engines, Reactor Core, Electrical Breaker Wall, Storage Crates) block line-of-sight!
"""
from __future__ import annotations

import heapq
import math
from typing import Any

MAP_W = 4560
MAP_H = 2700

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
# Walkable Floor Rectangles (14 Spacious Private Rooms + Framed Corridors!)
# Every room is separated by >= 110px of solid ship bulkhead + a dedicated
# framed entry vestibule so hallways NEVER bleed into private rooms!
# =========================================================================
WALKABLE_ZONES: list[dict[str, Any]] = [
    # --- 14 GRAND SKELD ROOMS (first 14 entries = named rooms) ---
    {"id": "cafeteria",    "name": "Cafeteria",      "room": "Cafeteria",      "x": 2020, "y": 180,  "w": 920, "h": 700, "style": "cafe"},
    {"id": "weapons",      "name": "Weapons",        "room": "Weapons",        "x": 3260, "y": 190,  "w": 530, "h": 510, "style": "weapons"},
    {"id": "o2",           "name": "O2",             "room": "O2",             "x": 3040, "y": 810,  "w": 390, "h": 370, "style": "o2"},
    {"id": "navigation",   "name": "Navigation",     "room": "Navigation",     "x": 3980, "y": 860,  "w": 460, "h": 580, "style": "nav"},
    {"id": "shields",      "name": "Shields",        "room": "Shields",        "x": 3390, "y": 1710, "w": 520, "h": 520, "style": "shields"},
    {"id": "comms",        "name": "Communications", "room": "Communications", "x": 2800, "y": 2120, "w": 450, "h": 420, "style": "comms"},
    {"id": "storage",      "name": "Storage",        "room": "Storage",        "x": 2110, "y": 1620, "w": 560, "h": 800, "style": "storage"},
    {"id": "admin",        "name": "Admin",          "room": "Admin",          "x": 2760, "y": 1310, "w": 470, "h": 430, "style": "admin"},
    {"id": "electrical",   "name": "Electrical",     "room": "Electrical",     "x": 1500, "y": 1470, "w": 460, "h": 520, "style": "elec"},
    {"id": "lower_engine", "name": "Lower Engine",   "room": "Lower Engine",   "x": 650,  "y": 1870, "w": 510, "h": 510, "style": "engine"},
    {"id": "reactor",      "name": "Reactor",        "room": "Reactor",        "x": 150,  "y": 920,  "w": 440, "h": 800, "style": "reactor"},
    {"id": "security",     "name": "Security",       "room": "Security",       "x": 1040, "y": 1080, "w": 350, "h": 450, "style": "security"},
    {"id": "upper_engine", "name": "Upper Engine",   "room": "Upper Engine",   "x": 650,  "y": 220,  "w": 510, "h": 510, "style": "engine"},
    {"id": "medbay",       "name": "MedBay",         "room": "MedBay",         "x": 1510, "y": 720,  "w": 410, "h": 470, "style": "medbay"},

    # --- CORRIDORS & PRIVATE ROOM ENTRY VESTIBULES ---
    # Upper West Hall (Upper Engine <-> MedBay Vestibule <-> Cafeteria West)
    {"id": "hall_nw",       "name": "Upper Hall",     "room": "Upper Hall",     "x": 1155, "y": 430,  "w": 870, "h": 110, "style": "hall"},
    {"id": "hall_med_stub", "name": "MedBay Entry",   "room": "Upper Hall",     "x": 1605, "y": 535,  "w": 100, "h": 190, "style": "hall"},

    # West Vertical Spine (Upper Engine <-> Reactor & Security Vestibules <-> Lower Engine)
    {"id": "hall_west",     "name": "West Hall",      "room": "West Hall",      "x": 800,  "y": 725,  "w": 120, "h": 1150, "style": "hall"},
    {"id": "hall_reac_st",  "name": "Reactor Entry",  "room": "West Hall",      "x": 585,  "y": 1270, "w": 220, "h": 100,  "style": "hall"},
    {"id": "hall_sec_st",   "name": "Security Entry", "room": "West Hall",      "x": 915,  "y": 1270, "w": 130, "h": 96,   "style": "hall"},

    # Lower West-Center Hall (Lower Engine <-> Electrical Vestibule <-> Storage West)
    {"id": "hall_sw",       "name": "Lower Hall",     "room": "Lower Hall",     "x": 1155, "y": 2140, "w": 960, "h": 110, "style": "hall"},
    {"id": "hall_elec_st",  "name": "Elec Entry",     "room": "Lower Hall",     "x": 1670, "y": 1985, "w": 100, "h": 160, "style": "hall"},

    # Center Spine (Cafeteria South <-> Admin Vestibule <-> Storage North)
    {"id": "hall_center",   "name": "Central Hall",   "room": "Central Hall",   "x": 2420, "y": 875,  "w": 120, "h": 750, "style": "hall"},
    {"id": "hall_admin_st", "name": "Admin Entry",    "room": "Central Hall",   "x": 2535, "y": 1470, "w": 230, "h": 100, "style": "hall"},

    # Upper East Hall (Cafeteria East <-> Weapons)
    {"id": "hall_ne",       "name": "Weapons Hall",   "room": "Weapons Hall",   "x": 2935, "y": 430,  "w": 330, "h": 110, "style": "hall"},

    # East Vertical Spine (Weapons <-> O2 & Navigation Vestibules <-> Shields)
    {"id": "hall_east",     "name": "East Hall",      "room": "East Hall",      "x": 3590, "y": 695,  "w": 120, "h": 1020, "style": "hall"},
    {"id": "hall_o2_st",    "name": "O2 Entry",       "room": "East Hall",      "x": 3425, "y": 950,  "w": 170, "h": 100,  "style": "hall"},
    {"id": "hall_nav_st",   "name": "Nav Hall",       "room": "East Hall",      "x": 3705, "y": 1100, "w": 280, "h": 105,  "style": "hall"},

    # Lower East-Center Hall (Storage East <-> Comms Vestibule <-> Shields)
    {"id": "hall_se",       "name": "Shields Hall",   "room": "Shields Hall",   "x": 2665, "y": 1870, "w": 730, "h": 110, "style": "hall"},
    {"id": "hall_comms_st", "name": "Comms Entry",    "room": "Shields Hall",   "x": 2970, "y": 1975, "w": 100, "h": 150, "style": "hall"},
]

# =========================================================================
# Airlock Doorway Thresholds (Rendered at EVERY room entrance so each room
# clearly separates from hallways with metal floor sills & archway jambs!)
# =========================================================================
DOORWAY_FRAMES: list[dict[str, Any]] = [
    {"x": 2012, "y": 430,  "w": 18,  "h": 110, "orient": "v"},  # Cafe W
    {"x": 2930, "y": 430,  "w": 18,  "h": 110, "orient": "v"},  # Cafe E
    {"x": 2420, "y": 872,  "w": 120, "h": 18,  "orient": "h"},  # Cafe S
    {"x": 1150, "y": 430,  "w": 18,  "h": 110, "orient": "v"},  # Upper Engine E
    {"x": 800,  "y": 722,  "w": 120, "h": 18,  "orient": "h"},  # Upper Engine S
    {"x": 1605, "y": 712,  "w": 100, "h": 18,  "orient": "h"},  # MedBay N
    {"x": 582,  "y": 1270, "w": 18,  "h": 100, "orient": "v"},  # Reactor E
    {"x": 1032, "y": 1270, "w": 18,  "h": 96,  "orient": "v"},  # Security W
    {"x": 800,  "y": 1862, "w": 120, "h": 18,  "orient": "h"},  # Lower Engine N
    {"x": 1150, "y": 2140, "w": 18,  "h": 110, "orient": "v"},  # Lower Engine E
    {"x": 1670, "y": 1982, "w": 100, "h": 18,  "orient": "h"},  # Electrical S
    {"x": 2420, "y": 1612, "w": 120, "h": 18,  "orient": "h"},  # Storage N
    {"x": 2102, "y": 2140, "w": 18,  "h": 110, "orient": "v"},  # Storage W
    {"x": 2660, "y": 1870, "w": 18,  "h": 110, "orient": "v"},  # Storage E
    {"x": 2752, "y": 1470, "w": 18,  "h": 100, "orient": "v"},  # Admin W
    {"x": 2970, "y": 2112, "w": 100, "h": 18,  "orient": "h"},  # Comms N
    {"x": 3252, "y": 430,  "w": 18,  "h": 110, "orient": "v"},  # Weapons W
    {"x": 3590, "y": 692,  "w": 120, "h": 18,  "orient": "h"},  # Weapons S
    {"x": 3420, "y": 950,  "w": 18,  "h": 100, "orient": "v"},  # O2 E
    {"x": 3972, "y": 1100, "w": 18,  "h": 105, "orient": "v"},  # Nav W
    {"x": 3590, "y": 1702, "w": 120, "h": 18,  "orient": "h"},  # Shields N
    {"x": 3382, "y": 1870, "w": 18,  "h": 110, "orient": "v"},  # Shields W
]

# =========================================================================
# 21 Real Solid Physical Skeld Structures
# `blocks_los: True` means tall industrial machinery/partitions actually cast
# solid shadows & hide players behind them (Engines, Reactor Core, Electrical
# Breaker Wall, Security Privacy Wall, Storage Crates)!
# =========================================================================
SOLID_OBSTACLES: list[dict[str, Any]] = [
    # Cafeteria Center Emergency Table + 4 Corner Dining Tables
    {"id": "cafe_table",    "x": 2380, "y": 440,  "w": 180, "h": 160, "kind": "cafe_center",    "blocks_los": False},
    {"id": "cafe_t1",       "x": 2110, "y": 265,  "w": 92,  "h": 86,  "kind": "cafe_dining",    "blocks_los": False},
    {"id": "cafe_t2",       "x": 2735, "y": 265,  "w": 92,  "h": 86,  "kind": "cafe_dining",    "blocks_los": False},
    {"id": "cafe_t3",       "x": 2115, "y": 695,  "w": 92,  "h": 86,  "kind": "cafe_dining",    "blocks_los": False},
    {"id": "cafe_t4",       "x": 2735, "y": 695,  "w": 92,  "h": 86,  "kind": "cafe_dining",    "blocks_los": False},

    # Twin Huge Thruster Engines (tall solid machinery blocks LOS!)
    {"id": "upper_engine",  "x": 672,  "y": 335,  "w": 152, "h": 270, "kind": "engine_core",    "blocks_los": True},
    {"id": "lower_engine",  "x": 672,  "y": 1985, "w": 152, "h": 270, "kind": "engine_core",    "blocks_los": True},

    # Towering Reactor Plasma Core (blocks sightlines across Reactor!)
    {"id": "reactor_core",  "x": 168,  "y": 1165, "w": 116, "h": 295, "kind": "reactor_core",   "blocks_los": True},

    # MedBay Bio-Pods along West Wall
    {"id": "med_beds",      "x": 1524, "y": 805,  "w": 72,  "h": 245, "kind": "med_pods",       "blocks_los": False},

    # Security 4-Monitor Desk + Internal Privacy Partition!
    {"id": "sec_desk",      "x": 1135, "y": 1094, "w": 152, "h": 62,  "kind": "sec_desk",       "blocks_los": False},
    {"id": "sec_baffle",    "x": 1130, "y": 1350, "w": 115, "h": 28,  "kind": "elec_panel",     "blocks_los": True},

    # Electrical Iconic L-Shaped Tall Breaker Partition Wall (100% blocks LOS into back room!)
    {"id": "elec_divider",  "x": 1675, "y": 1665, "w": 205, "h": 42,  "kind": "elec_panel",     "blocks_los": True},
    {"id": "elec_pillar",   "x": 1675, "y": 1705, "w": 42,  "h": 115, "kind": "elec_panel",     "blocks_los": True},

    # Storage Stacked Cargo Crates (tall blocks LOS!) + Fuel Canister Rack
    {"id": "storage_box",   "x": 2290, "y": 1915, "w": 146, "h": 146, "kind": "crates",         "blocks_los": True},
    {"id": "storage_box2",  "x": 2130, "y": 1720, "w": 92,  "h": 92,  "kind": "crates",         "blocks_los": True},
    {"id": "storage_fuel",  "x": 2135, "y": 2275, "w": 84,  "h": 104, "kind": "fuel_rack",      "blocks_los": False},

    # Admin Green Holographic Radar Table
    {"id": "admin_table",   "x": 2925, "y": 1465, "w": 165, "h": 105, "kind": "admin_table",    "blocks_los": False},

    # Weapons Swivel Laser Turret
    {"id": "weapons_gun",   "x": 3620, "y": 315,  "w": 115, "h": 104, "kind": "weapons_turret", "blocks_los": False},

    # O2 Bubbling Glass Plant Scrubber Tanks
    {"id": "o2_tanks",      "x": 3058, "y": 1020, "w": 88,  "h": 116, "kind": "o2_scrubbers",   "blocks_los": False},

    # Navigation Bridge Pilot Helm
    {"id": "nav_helm",      "x": 4330, "y": 1075, "w": 86,  "h": 145, "kind": "nav_helm",       "blocks_los": False},

    # Shields Golden Hex Capacitor Emitter Bank
    {"id": "shields_core",  "x": 3560, "y": 1825, "w": 116, "h": 84,  "kind": "shields_core",   "blocks_los": True},

    # Communications Radio Oscilloscope & Server Desk
    {"id": "comms_desk",    "x": 2880, "y": 2435, "w": 245, "h": 82,  "kind": "comms_desk",     "blocks_los": False},
]
LOS_OBSTACLES = [ob for ob in SOLID_OBSTACLES if ob.get("blocks_los")]

# =========================================================================
# ALL 14 Sealable Sabotage Door Groups (Every Single Room on The Skeld!)
# =========================================================================
DOOR_GROUPS: dict[str, list[dict[str, Any]]] = {
    "Cafeteria": [
        {"id": "door_cafe_w", "room": "Cafeteria", "x": 2008, "y": 430,  "w": 24,  "h": 110, "orient": "v"},
        {"id": "door_cafe_e", "room": "Cafeteria", "x": 2928, "y": 430,  "w": 24,  "h": 110, "orient": "v"},
        {"id": "door_cafe_s", "room": "Cafeteria", "x": 2420, "y": 868,  "w": 120, "h": 24,  "orient": "h"},
    ],
    "MedBay": [
        {"id": "door_med",    "room": "MedBay",    "x": 1605, "y": 708,  "w": 100, "h": 24,  "orient": "h"},
    ],
    "Upper Engine": [
        {"id": "door_ue_e",   "room": "Upper Engine", "x": 1148, "y": 430,  "w": 24,  "h": 110, "orient": "v"},
        {"id": "door_ue_s",   "room": "Upper Engine", "x": 800,  "y": 718,  "w": 120, "h": 24,  "orient": "h"},
    ],
    "Lower Engine": [
        {"id": "door_le_n",   "room": "Lower Engine", "x": 800,  "y": 1858, "w": 120, "h": 24,  "orient": "h"},
        {"id": "door_le_e",   "room": "Lower Engine", "x": 1148, "y": 2140, "w": 24,  "h": 110, "orient": "v"},
    ],
    "Reactor": [
        {"id": "door_reactor","room": "Reactor",      "x": 578,  "y": 1270, "w": 24,  "h": 100, "orient": "v"},
    ],
    "Security": [
        {"id": "door_sec",    "room": "Security",     "x": 1028, "y": 1270, "w": 24,  "h": 96,  "orient": "v"},
    ],
    "Electrical": [
        {"id": "door_elec",   "room": "Electrical",   "x": 1670, "y": 1978, "w": 100, "h": 24,  "orient": "h"},
    ],
    "Storage": [
        {"id": "door_sto_n",  "room": "Storage",      "x": 2420, "y": 1608, "w": 120, "h": 24,  "orient": "h"},
        {"id": "door_sto_w",  "room": "Storage",      "x": 2098, "y": 2140, "w": 24,  "h": 110, "orient": "v"},
        {"id": "door_sto_e",  "room": "Storage",      "x": 2658, "y": 1870, "w": 24,  "h": 110, "orient": "v"},
    ],
    "Admin": [
        {"id": "door_admin",  "room": "Admin",        "x": 2748, "y": 1470, "w": 24,  "h": 100, "orient": "v"},
    ],
    "Communications": [
        {"id": "door_comms",  "room": "Communications","x": 2970, "y": 2108, "w": 100, "h": 24, "orient": "h"},
    ],
    "Weapons": [
        {"id": "door_weap_w", "room": "Weapons",      "x": 3248, "y": 430,  "w": 24,  "h": 110, "orient": "v"},
        {"id": "door_weap_s", "room": "Weapons",      "x": 3590, "y": 688,  "w": 120, "h": 24,  "orient": "h"},
    ],
    "O2": [
        {"id": "door_o2",     "room": "O2",           "x": 3418, "y": 950,  "w": 24,  "h": 100, "orient": "v"},
    ],
    "Navigation": [
        {"id": "door_nav",    "room": "Navigation",   "x": 3968, "y": 1100, "w": 24,  "h": 105, "orient": "v"},
    ],
    "Shields": [
        {"id": "door_sh_n",   "room": "Shields",      "x": 3590, "y": 1698, "w": 120, "h": 24,  "orient": "h"},
        {"id": "door_sh_w",   "room": "Shields",      "x": 3378, "y": 1870, "w": 24,  "h": 110, "orient": "v"},
    ],
}
ALL_DOORS = [d for group in DOOR_GROUPS.values() for d in group]
DOOR_ROOM_POS = {
    "Cafeteria":      (2480, 530),
    "MedBay":         (1715, 955),
    "Upper Engine":   (905,  475),
    "Lower Engine":   (905,  2125),
    "Reactor":        (370,  1320),
    "Security":       (1215, 1305),
    "Electrical":     (1730, 1730),
    "Storage":        (2390, 2020),
    "Admin":          (2995, 1525),
    "Communications": (3025, 2330),
    "Weapons":        (3525, 445),
    "O2":             (3235, 995),
    "Navigation":     (4210, 1150),
    "Shields":        (3650, 1970),
}
ROOM_ROAM_SPOTS: dict[str, tuple[float, float]] = {
    "Cafeteria":      (2480, 745),
    "Weapons":        (3485, 485),
    "O2":             (3255, 1000),
    "Navigation":     (4215, 1150),
    "Shields":        (3650, 2030),
    "Communications": (3020, 2275),
    "Storage":        (2555, 1925),
    "Admin":          (3005, 1395),
    "Electrical":     (1720, 1920),
    "Lower Engine":   (970,  2125),
    "Reactor":        (435,  1320),
    "Security":       (1180, 1265),
    "Upper Engine":   (970,  485),
    "MedBay":         (1735, 965),
}

# =========================================================================
# Rich 22-Vent Local Skeld Network (NO Crossmap Teleports!)
# Every edge vent has 2-3 local options; every central hub vent has 3-4 options!
# =========================================================================
VENTS: list[dict[str, Any]] = [
    # --- WEST WING ---
    {"id": "v_ueng",   "room": "Upper Engine",   "x": 1080, "y": 295,  "links": ["v_ureac", "v_whall", "v_medbay"]},
    {"id": "v_ureac",  "room": "Reactor",        "x": 490,  "y": 1020, "links": ["v_ueng", "v_lreac", "v_whall"]},
    {"id": "v_lreac",  "room": "Reactor",        "x": 490,  "y": 1615, "links": ["v_ureac", "v_whall", "v_leng"]},
    {"id": "v_whall",  "room": "West Hall",      "x": 860,  "y": 1140, "links": ["v_ueng", "v_ureac", "v_lreac", "v_sec"]},
    {"id": "v_leng",   "room": "Lower Engine",   "x": 1080, "y": 2305, "links": ["v_lreac", "v_sec", "v_lhall"]},
    {"id": "v_sec",    "room": "Security",       "x": 1095, "y": 1465, "links": ["v_medbay", "v_elec", "v_whall", "v_leng"]},

    # --- CENTRAL HUBS (3-4 Local Options Each!) ---
    {"id": "v_medbay", "room": "MedBay",         "x": 1575, "y": 1125, "links": ["v_sec", "v_elec", "v_ueng", "v_cafe_w"]},
    {"id": "v_elec",   "room": "Electrical",     "x": 1560, "y": 1535, "links": ["v_medbay", "v_sec", "v_lhall", "v_sto_n"]},
    {"id": "v_lhall",  "room": "Lower Hall",     "x": 1560, "y": 2195, "links": ["v_leng", "v_elec", "v_sto_s"]},
    {"id": "v_cafe_w", "room": "Cafeteria",      "x": 2090, "y": 560,  "links": ["v_medbay", "v_cafe_e", "v_chall"]},
    {"id": "v_cafe_e", "room": "Cafeteria",      "x": 2865, "y": 790,  "links": ["v_cafe_w", "v_chall", "v_admin", "v_weap"]},
    {"id": "v_chall",  "room": "Central Hall",   "x": 2480, "y": 1190, "links": ["v_cafe_w", "v_cafe_e", "v_admin", "v_sto_n"]},
    {"id": "v_admin",  "room": "Admin",          "x": 2825, "y": 1675, "links": ["v_cafe_e", "v_chall", "v_sto_n", "v_o2"]},
    {"id": "v_sto_n",  "room": "Storage",        "x": 2575, "y": 1735, "links": ["v_chall", "v_admin", "v_elec", "v_sto_s"]},
    {"id": "v_sto_s",  "room": "Storage",        "x": 2490, "y": 2345, "links": ["v_sto_n", "v_lhall", "v_comms"]},

    # --- EAST WING ---
    {"id": "v_weap",   "room": "Weapons",        "x": 3350, "y": 285,  "links": ["v_cafe_e", "v_o2", "v_unav"]},
    {"id": "v_o2",     "room": "O2",             "x": 3355, "y": 875,  "links": ["v_weap", "v_admin", "v_ehall", "v_unav"]},
    {"id": "v_ehall",  "room": "East Hall",      "x": 3650, "y": 1350, "links": ["v_o2", "v_unav", "v_lnav", "v_shld"]},
    {"id": "v_unav",   "room": "Navigation",     "x": 4065, "y": 950,  "links": ["v_weap", "v_o2", "v_ehall", "v_lnav"]},
    {"id": "v_lnav",   "room": "Navigation",     "x": 4065, "y": 1355, "links": ["v_unav", "v_ehall", "v_shld"]},
    {"id": "v_shld",   "room": "Shields",        "x": 3475, "y": 2145, "links": ["v_ehall", "v_lnav", "v_comms"]},
    {"id": "v_comms",  "room": "Communications", "x": 2865, "y": 2195, "links": ["v_sto_s", "v_shld"]},
]
VENT_BY_ID = {v["id"]: v for v in VENTS}

# =========================================================================
# 4 Canonical Skeld Security Cameras (Hallway Intersections!)
# =========================================================================
SECURITY_CAMS: list[dict[str, Any]] = [
    {"id": "cam_nw",     "name": "Upper Hall / MedBay", "x": 1655, "y": 485},
    {"id": "cam_west",   "name": "Security / Reactor",  "x": 860,  "y": 1320},
    {"id": "cam_center", "name": "Admin / Cafeteria",   "x": 2480, "y": 1320},
    {"id": "cam_east",   "name": "Navigation / O2",     "x": 3650, "y": 1150},
]

# Special Utility Stations
EMERGENCY_BUTTON = {"x": 2470, "y": 520,  "room": "Cafeteria"}
SECURITY_CONSOLE = {"x": 1210, "y": 1182, "room": "Security"}
ADMIN_MAP_CONSOLE = {"x": 3005, "y": 1520, "room": "Admin"}

# Sabotage Fix Stations
SABOTAGE_STATIONS: dict[str, list[dict[str, Any]]] = {
    "reactor": [
        {"id": "sab_reac_top", "room": "Reactor", "x": 260,  "y": 1035, "label": "Upper Reactor Scanner"},
        {"id": "sab_reac_bot", "room": "Reactor", "x": 260,  "y": 1605, "label": "Lower Reactor Scanner"},
    ],
    "o2": [
        {"id": "sab_o2_main",  "room": "O2",      "x": 3260, "y": 910,  "label": "O2 Oxygen Keypad"},
        {"id": "sab_o2_admin", "room": "Admin",   "x": 3130, "y": 1380, "label": "Admin Oxygen Keypad"},
    ],
    "lights": [
        {"id": "sab_lights", "room": "Electrical", "x": 1575, "y": 1665, "label": "Electrical Breaker Panel"},
    ],
}

# =========================================================================
# ALL Authentic Skeld Task Definitions (Common, Short & Multi-Stage Long!)
# =========================================================================
TASK_DEFS: dict[str, dict[str, Any]] = {
    # --- COMMON TASKS ---
    "swipe_card": {
        "id": "swipe_card", "title": "Swipe Card", "tier": "common", "visual": False,
        "steps": [{"room": "Admin", "x": 3135, "y": 1585, "game": "swipe_card", "label": "Admin: Swipe Card"}],
    },
    "fix_wiring": {
        "id": "fix_wiring", "title": "Fix Wiring", "tier": "common", "visual": False,
        "multi_pool": [
            {"room": "Electrical", "x": 1745, "y": 1525, "game": "wiring", "label": "Electrical: Fix Wiring"},
            {"room": "Storage",    "x": 2255, "y": 1675, "game": "wiring", "label": "Storage: Fix Wiring"},
            {"room": "Admin",      "x": 2835, "y": 1365, "game": "wiring", "label": "Admin: Fix Wiring"},
            {"room": "Navigation", "x": 4060, "y": 1150, "game": "wiring", "label": "Navigation: Fix Wiring"},
            {"room": "Cafeteria",  "x": 2245, "y": 235,  "game": "wiring", "label": "Cafeteria: Fix Wiring"},
            {"room": "Security",   "x": 1335, "y": 1185, "game": "wiring", "label": "Security: Fix Wiring"},
        ],
        "pick_count": 3,
    },

    # --- SHORT / SINGULAR TASKS ---
    "clear_asteroids": {
        "id": "clear_asteroids", "title": "Clear Asteroids", "tier": "short", "visual": True,
        "steps": [{"room": "Weapons", "x": 3575, "y": 365, "game": "asteroids", "label": "Weapons: Clear Asteroids"}],
    },
    "submit_scan": {
        "id": "submit_scan", "title": "Submit Scan", "tier": "short", "visual": True,
        "steps": [{"room": "MedBay", "x": 1805, "y": 980, "game": "medscan", "label": "MedBay: Submit Scan"}],
    },
    "prime_shields": {
        "id": "prime_shields", "title": "Prime Shields", "tier": "short", "visual": True,
        "steps": [{"room": "Shields", "x": 3665, "y": 2135, "game": "shields", "label": "Shields: Prime Shields"}],
    },
    "clean_o2": {
        "id": "clean_o2", "title": "Clean O2 Filter", "tier": "short", "visual": False,
        "steps": [{"room": "O2", "x": 3130, "y": 955, "game": "o2_filter", "label": "O2: Clean O2 Filter"}],
    },
    "unlock_manifolds": {
        "id": "unlock_manifolds", "title": "Unlock Manifolds", "tier": "short", "visual": False,
        "steps": [{"room": "Reactor", "x": 335, "y": 1135, "game": "manifolds", "label": "Reactor: Unlock Manifolds"}],
    },
    "stabilize_steering": {
        "id": "stabilize_steering", "title": "Stabilize Steering", "tier": "short", "visual": False,
        "steps": [{"room": "Navigation", "x": 4295, "y": 1150, "game": "steering", "label": "Navigation: Stabilize Steering"}],
    },
    "chart_course": {
        "id": "chart_course", "title": "Chart Course", "tier": "short", "visual": False,
        "steps": [{"room": "Navigation", "x": 4235, "y": 945, "game": "chart_course", "label": "Navigation: Chart Course"}],
    },
    "calibrate_distributor": {
        "id": "calibrate_distributor", "title": "Calibrate Distributor", "tier": "short", "visual": False,
        "steps": [{"room": "Electrical", "x": 1895, "y": 1545, "game": "distributor", "label": "Electrical: Calibrate Distributor"}],
    },

    # --- MULTI-STAGE / LONG TASKS ---
    "download_upload": {
        "id": "download_upload", "title": "Upload Data", "tier": "long", "visual": False,
        "start_pool": [
            {"room": "Cafeteria",      "x": 2670, "y": 235,  "game": "download", "label": "Cafeteria: Download Data"},
            {"room": "Weapons",        "x": 3715, "y": 545,  "game": "download", "label": "Weapons: Download Data"},
            {"room": "Navigation",     "x": 4235, "y": 1350, "game": "download", "label": "Navigation: Download Data"},
            {"room": "Communications", "x": 3145, "y": 2255, "game": "download", "label": "Comms: Download Data"},
            {"room": "Electrical",     "x": 1895, "y": 1795, "game": "download", "label": "Electrical: Download Data"},
        ],
        "end_step": {"room": "Admin", "x": 3005, "y": 1365, "game": "upload", "label": "Admin: Upload Data"},
    },
    "fuel_engines": {
        "id": "fuel_engines", "title": "Fuel Engines", "tier": "long", "visual": False,
        "steps": [
            {"room": "Storage",      "x": 2555, "y": 2295, "game": "fuel_can",    "label": "Storage: Fill Gas Can (1/4)"},
            {"room": "Upper Engine", "x": 862,  "y": 395,  "game": "fuel_engine", "label": "Upper Engine: Refuel (2/4)"},
            {"room": "Storage",      "x": 2555, "y": 2295, "game": "fuel_can",    "label": "Storage: Fill Gas Can (3/4)"},
            {"room": "Lower Engine", "x": 862,  "y": 2195, "game": "fuel_engine", "label": "Lower Engine: Refuel (4/4)"},
        ],
    },
    "start_reactor": {
        "id": "start_reactor", "title": "Start Reactor", "tier": "long", "visual": False,
        "steps": [{"room": "Reactor", "x": 330, "y": 1315, "game": "simon_reactor", "label": "Reactor: Start Reactor"}],
    },
    "empty_garbage": {
        "id": "empty_garbage", "title": "Empty Garbage", "tier": "long", "visual": False,
        "start_pool": [
            {"room": "Cafeteria", "x": 2865, "y": 310, "game": "garbage", "label": "Cafeteria: Empty Chute (1/2)"},
            {"room": "O2",        "x": 3125, "y": 865, "game": "garbage", "label": "O2: Empty Garbage (1/2)"},
        ],
        "end_step": {"room": "Storage", "x": 2595, "y": 2085, "game": "garbage", "label": "Storage: Empty Trash (2/2)"},
    },
    "divert_power": {
        "id": "divert_power", "title": "Divert Power", "tier": "long", "visual": False,
        "start_step": {"room": "Electrical", "x": 1650, "y": 1525, "game": "divert_start", "label": "Electrical: Divert Power (1/2)"},
        "end_pool": [
            {"room": "Weapons",        "x": 3440, "y": 245,  "game": "divert_end", "label": "Weapons: Accept Power (2/2)"},
            {"room": "O2",             "x": 3350, "y": 1110, "game": "divert_end", "label": "O2: Accept Power (2/2)"},
            {"room": "Shields",        "x": 3795, "y": 1825, "game": "divert_end", "label": "Shields: Accept Power (2/2)"},
            {"room": "Communications", "x": 2895, "y": 2255, "game": "divert_end", "label": "Comms: Accept Power (2/2)"},
            {"room": "Security",       "x": 1330, "y": 1415, "game": "divert_end", "label": "Security: Accept Power (2/2)"},
            {"room": "Upper Engine",   "x": 1025, "y": 640,  "game": "divert_end", "label": "Upper Engine: Accept Power (2/2)"},
            {"room": "Lower Engine",   "x": 1025, "y": 1955, "game": "divert_end", "label": "Lower Engine: Accept Power (2/2)"},
        ],
    },
    "inspect_sample": {
        "id": "inspect_sample", "title": "Inspect Sample", "tier": "long", "visual": False,
        "steps": [{"room": "MedBay", "x": 1855, "y": 1085, "game": "sample", "label": "MedBay: Inspect Sample"}],
    },
}

# =========================================================================
# Collision, Room Lookup & Solid-Wall Line-of-Sight Helpers
# =========================================================================

def get_room_at(x: float, y: float) -> str:
    for z in WALKABLE_ZONES:
        if z["x"] <= x <= z["x"] + z["w"] and z["y"] <= y <= z["y"] + z["h"]:
            return z["room"]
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
    """Strict step-marching LOS check: walls, closed doors, AND tall room partitions block sight!"""
    dist = math.hypot(x2 - x1, y2 - y1)
    if dist < 20.0:
        return True
    steps = max(6, int(dist / 16.0))
    for i in range(1, steps):
        t = i / steps
        px = x1 + (x2 - x1) * t
        py = y1 + (y2 - y1) * t
        inside = False
        for z in WALKABLE_ZONES:
            if z["x"] <= px <= z["x"] + z["w"] and z["y"] <= py <= z["y"] + z["h"]:
                inside = True
                break
        if not inside:
            return False
        for ob in LOS_OBSTACLES:
            if ob["x"] <= px <= ob["x"] + ob["w"] and ob["y"] <= py <= ob["y"] + ob["h"]:
                return False
        if closed_door_rooms:
            for room_name in closed_door_rooms:
                for d in DOOR_GROUPS.get(room_name, ()):
                    if d["x"] <= px <= d["x"] + d["w"] and d["y"] <= py <= d["y"] + d["h"]:
                        return False
    return True


# =========================================================================
# Smooth Grand Skeld Navigation Waypoint Graph (A* Shortest Path for Bots!)
# =========================================================================
WAYPOINTS: dict[str, tuple[float, float, str]] = {
    "cafe_top":    (2470, 340,  "Cafeteria"),
    "cafe_left":   (2220, 485,  "Cafeteria"),
    "cafe_right":  (2730, 485,  "Cafeteria"),
    "cafe_bot":    (2480, 745,  "Cafeteria"),

    "hall_nw_e":   (1940, 485,  "Upper Hall"),
    "hall_nw_mid": (1655, 485,  "Upper Hall"),
    "hall_nw_w":   (1260, 485,  "Upper Hall"),

    "med_neck":    (1655, 635,  "Upper Hall"),
    "med_door":    (1655, 780,  "MedBay"),
    "med_mid":     (1735, 965,  "MedBay"),

    "ue_mid":      (970,  485,  "Upper Engine"),
    "ue_bot":      (860,  670,  "Upper Engine"),

    "west_top":    (860,  940,  "West Hall"),
    "west_mid":    (860,  1320, "West Hall"),
    "west_bot":    (860,  1690, "West Hall"),

    "reac_neck":   (690,  1320, "West Hall"),
    "reac_mid":    (435,  1320, "Reactor"),
    "reac_top":    (410,  1065, "Reactor"),
    "reac_bot":    (410,  1575, "Reactor"),

    "sec_neck":    (985,  1318, "West Hall"),
    "sec_mid":     (1180, 1265, "Security"),
    "sec_bot":     (1285, 1415, "Security"),

    "le_top":      (860,  1935, "Lower Engine"),
    "le_mid":      (970,  2125, "Lower Engine"),
    "le_east":     (1090, 2195, "Lower Engine"),

    "hall_sw_w":   (1320, 2195, "Lower Hall"),
    "hall_sw_mid": (1720, 2195, "Lower Hall"),
    "hall_sw_e":   (2010, 2195, "Lower Hall"),

    "elec_neck":   (1720, 2060, "Lower Hall"),
    "elec_door":   (1720, 1920, "Electrical"),
    "elec_left":   (1585, 1790, "Electrical"),
    "elec_nw":     (1585, 1575, "Electrical"),
    "elec_top":    (1745, 1575, "Electrical"),
    "elec_ne":     (1915, 1575, "Electrical"),
    "elec_right":  (1915, 1785, "Electrical"),

    "hall_c_top":  (2480, 1020, "Central Hall"),
    "hall_c_mid":  (2480, 1520, "Central Hall"),
    "admin_neck":  (2660, 1520, "Central Hall"),
    "admin_door":  (2830, 1520, "Admin"),
    "admin_top":   (3005, 1395, "Admin"),
    "admin_bot":   (3005, 1650, "Admin"),

    "sto_top":     (2480, 1725, "Storage"),
    "sto_left":    (2200, 2165, "Storage"),
    "sto_right":   (2555, 1925, "Storage"),
    "sto_bot":     (2390, 2245, "Storage"),

    "hall_se_w":   (2760, 1925, "Shields Hall"),
    "hall_se_mid": (3020, 1925, "Shields Hall"),
    "hall_se_e":   (3290, 1925, "Shields Hall"),
    "comms_neck":  (3020, 2050, "Shields Hall"),
    "comms_mid":   (3020, 2275, "Communications"),

    "shld_mid":    (3650, 2030, "Shields"),
    "shld_east":   (3745, 1895, "Shields"),
    "shld_top":    (3650, 1765, "Shields"),

    "east_bot":    (3650, 1510, "East Hall"),
    "east_mid":    (3650, 1150, "East Hall"),
    "east_o2":     (3650, 1000, "East Hall"),
    "east_top":    (3650, 810,  "East Hall"),

    "o2_neck":     (3510, 1000, "East Hall"),
    "o2_mid":      (3255, 1000, "O2"),
    "nav_neck":    (3850, 1150, "East Hall"),
    "nav_door":    (4050, 1150, "Navigation"),
    "nav_mid":     (4215, 1150, "Navigation"),

    "weap_mid":    (3485, 485,  "Weapons"),
    "weap_bot":    (3650, 645,  "Weapons"),
    "hall_ne_mid": (3100, 485,  "Weapons Hall"),
}

WAYPOINT_EDGES: list[tuple[str, str]] = [
    ("cafe_top", "cafe_left"), ("cafe_top", "cafe_right"),
    ("cafe_left", "cafe_bot"), ("cafe_right", "cafe_bot"),
    ("cafe_left", "hall_nw_e"), ("hall_nw_e", "hall_nw_mid"), ("hall_nw_mid", "hall_nw_w"),
    ("hall_nw_mid", "med_neck"), ("med_neck", "med_door"), ("med_door", "med_mid"),
    ("hall_nw_w", "ue_mid"), ("ue_mid", "ue_bot"),
    ("ue_bot", "west_top"), ("west_top", "west_mid"), ("west_mid", "west_bot"),
    ("west_mid", "reac_neck"), ("reac_neck", "reac_mid"), ("reac_mid", "reac_top"), ("reac_mid", "reac_bot"),
    ("west_mid", "sec_neck"), ("sec_neck", "sec_mid"), ("sec_mid", "sec_bot"),
    ("west_bot", "le_top"), ("le_top", "le_mid"), ("le_mid", "le_east"),
    ("le_east", "hall_sw_w"), ("hall_sw_w", "hall_sw_mid"), ("hall_sw_mid", "hall_sw_e"),
    ("hall_sw_mid", "elec_neck"), ("elec_neck", "elec_door"),
    ("elec_door", "elec_left"), ("elec_left", "elec_nw"), ("elec_nw", "elec_top"),
    ("elec_top", "elec_ne"), ("elec_ne", "elec_right"), ("elec_right", "elec_door"),
    ("hall_sw_e", "sto_left"), ("sto_left", "sto_bot"), ("sto_bot", "sto_right"), ("sto_right", "sto_top"),
    ("cafe_bot", "hall_c_top"), ("hall_c_top", "hall_c_mid"), ("hall_c_mid", "sto_top"),
    ("hall_c_mid", "admin_neck"), ("admin_neck", "admin_door"), ("admin_door", "admin_top"), ("admin_door", "admin_bot"),
    ("sto_right", "hall_se_w"), ("hall_se_w", "hall_se_mid"), ("hall_se_mid", "hall_se_e"),
    ("hall_se_mid", "comms_neck"), ("comms_neck", "comms_mid"),
    ("hall_se_e", "shld_mid"), ("shld_mid", "shld_east"), ("shld_east", "shld_top"), ("shld_top", "east_bot"),
    ("east_bot", "east_mid"), ("east_mid", "east_o2"), ("east_o2", "east_top"),
    ("east_o2", "o2_neck"), ("o2_neck", "o2_mid"),
    ("east_mid", "nav_neck"), ("nav_neck", "nav_door"), ("nav_door", "nav_mid"),
    ("east_top", "weap_bot"), ("weap_bot", "weap_mid"), ("weap_mid", "hall_ne_mid"), ("hall_ne_mid", "cafe_right"),
]

WP_ADJ: dict[str, list[tuple[str, float]]] = {k: [] for k in WAYPOINTS}
for _a, _b in WAYPOINT_EDGES:
    _ax, _ay, _ = WAYPOINTS[_a]
    _bx, _by, _ = WAYPOINTS[_b]
    _d = math.hypot(_bx - _ax, _by - _ay)
    WP_ADJ[_a].append((_b, _d))
    WP_ADJ[_b].append((_a, _d))


def _segment_walkable(x1: float, y1: float, x2: float, y2: float, radius: float = 14.0) -> bool:
    dist = math.hypot(x2 - x1, y2 - y1)
    if dist < 18.0:
        return True
    steps = max(3, int(dist / 22.0))
    for i in range(1, steps):
        t = i / steps
        if not is_point_walkable(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, radius=radius):
            return False
    return True


def nearest_waypoint(x: float, y: float) -> str:
    """Prefer the closest waypoint that has a clear walkable straight line (never cuts through tables/walls!)."""
    best_clear = None
    best_clear_d = 1e12
    best_any = "cafe_bot"
    best_any_d = 1e12
    for wid, (wx, wy, _) in WAYPOINTS.items():
        d = (x - wx) ** 2 + (y - wy) ** 2
        if d < best_any_d:
            best_any_d = d
            best_any = wid
        if d < best_clear_d and d < 360000.0 and _segment_walkable(x, y, wx, wy, radius=12.0):
            best_clear_d = d
            best_clear = wid
    return best_clear if best_clear is not None else best_any


def find_path(x1: float, y1: float, x2: float, y2: float) -> list[tuple[float, float]]:
    """Fast A* path through Grand Skeld corridors so bots glide cleanly around every table, crate & doorway."""
    # Never target an unwalkable spot (like inside a table or wall!)
    if not is_point_walkable(x2, y2, radius=14.0):
        gw = WAYPOINTS[nearest_waypoint(x2, y2)]
        x2, y2 = gw[0], gw[1]

    if _segment_walkable(x1, y1, x2, y2, radius=14.0):
        return [(x2, y2)]

    start = nearest_waypoint(x1, y1)
    goal = nearest_waypoint(x2, y2)
    if start == goal:
        wx, wy, _ = WAYPOINTS[goal]
        return [(wx, wy), (x2, y2)]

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
        return [(WAYPOINTS[start][0], WAYPOINTS[start][1])]

    chain: list[str] = []
    cur: str | None = goal
    while cur is not None:
        chain.append(cur)
        cur = came[cur]
    chain.reverse()
    pts = [(WAYPOINTS[w][0], WAYPOINTS[w][1]) for w in chain]
    if len(pts) > 1 and math.hypot(pts[0][0] - x1, pts[0][1] - y1) < 55 and _segment_walkable(x1, y1, pts[1][0], pts[1][1], radius=14.0):
        pts.pop(0)
    if math.hypot(pts[-1][0] - x2, pts[-1][1] - y2) > 22.0:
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
        "doorways": DOORWAY_FRAMES,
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
