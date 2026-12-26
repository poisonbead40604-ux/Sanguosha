"""Lightweight, rock-solid multiplayer room manager for DUEL ARENA (2-Player Arcade).

Supports 5 games:
  - soccer_pool : Turn-based billiards-style 5v5 puck soccer
  - air_hockey  : High-speed real-time air hockey
  - ping_pong   : 3D-arc table tennis with spin
  - tennis      : Court movement, single-bounce + volley & lob tennis
  - connect4    : Gravity-physics 7x6 Connect Four

Design:
  - 4-letter Room Code matching Sanguosha & NIGHTFALL
  - Host (Seat 0 / P1) is authoritative for real-time physics games (Air Hockey,
    Ping Pong, Tennis) and broadcasts compact 30 Hz state frames via relay, while
    Guest (Seat 1 / P2) streams low-latency input packets (~40 Hz).
  - Turn-based games (Soccer Pool, Connect 4) validate turn ownership on server
    and broadcast exact move/shot packets to both players for silky 60 FPS local
    physics with zero lag!
  - Tracks persistent Series Scoreboard (P1 wins vs P2 wins) across all 5 games!
"""
from __future__ import annotations

import random
import string
import time
from dataclasses import dataclass, field


VALID_GAMES = ("soccer_pool", "blade_ball", "air_hockey", "ping_pong", "tennis", "connect4")


def gen_duel_code(existing: set[str]) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(200):
        code = "".join(random.choices(alphabet, k=4))
        if code not in existing:
            return code
    return "".join(random.choices(alphabet, k=5))


@dataclass
class DuelPlayer:
    id: str
    name: str
    seat: int  # 0 = P1 (Blue / Host), 1 = P2 (Red / Guest)
    user_id: int | None = None
    connected: bool = True
    wins: int = 0


@dataclass
class DuelRoom:
    code: str
    host_id: str = ""
    game_id: str = "soccer_pool"
    phase: str = "lobby"  # "lobby" | "playing" | "gameover"
    players: list[DuelPlayer] = field(default_factory=list)
    winner_seat: int | None = None  # 0, 1, or -1 for draw
    win_reason: str = ""
    round_seq: int = 0
    created_at: float = field(default_factory=time.time)

    def add_player(self, name: str, user_id: int | None = None) -> DuelPlayer | None:
        if len(self.players) >= 2:
            return None
        used_seats = {p.seat for p in self.players}
        seat = 0 if 0 not in used_seats else 1
        pid = "d" + "".join(random.choices(string.ascii_lowercase + string.digits, k=8))
        clean_name = (name or f"Player {seat + 1}").strip()[:20] or f"Player {seat + 1}"
        p = DuelPlayer(id=pid, name=clean_name, seat=seat, user_id=user_id)
        self.players.append(p)
        if not self.host_id:
            self.host_id = p.id
        return p

    def get_player(self, pid: str) -> DuelPlayer | None:
        for p in self.players:
            if p.id == pid:
                return p
        return None

    def remove_player(self, pid: str):
        self.players = [p for p in self.players if p.id != pid]
        if self.host_id == pid:
            self.host_id = self.players[0].id if self.players else ""
        # Re-assign host to seat 0 if lobby
        if self.phase == "lobby" and len(self.players) == 1:
            self.players[0].seat = 0
            self.host_id = self.players[0].id

    def set_game(self, game_id: str) -> str | None:
        if game_id not in VALID_GAMES:
            return "Unknown game."
        self.game_id = game_id
        return None

    def start_match(self, game_id: str | None = None) -> str | None:
        if game_id and game_id in VALID_GAMES:
            self.game_id = game_id
        if len(self.players) < 2:
            return "Wait for Player 2 to join the room first!"
        self.phase = "playing"
        self.winner_seat = None
        self.win_reason = ""
        self.round_seq += 1
        return None

    def record_result(self, winner_seat: int, reason: str = ""):
        if self.phase != "playing":
            return
        self.phase = "gameover"
        self.winner_seat = winner_seat
        self.win_reason = reason
        if winner_seat in (0, 1):
            for p in self.players:
                if p.seat == winner_seat:
                    p.wins += 1

    def return_to_lobby(self):
        self.phase = "lobby"
        self.winner_seat = None
        self.win_reason = ""

    def snapshot_for(self, pid: str) -> dict:
        me = self.get_player(pid)
        return {
            "type": "duel_state",
            "code": self.code,
            "host_id": self.host_id,
            "you_id": pid,
            "you_seat": me.seat if me else 0,
            "game_id": self.game_id,
            "phase": self.phase,
            "round_seq": self.round_seq,
            "winner_seat": self.winner_seat,
            "win_reason": self.win_reason,
            "players": [
                {
                    "id": p.id,
                    "name": p.name,
                    "seat": p.seat,
                    "connected": p.connected,
                    "wins": p.wins,
                }
                for p in sorted(self.players, key=lambda x: x.seat)
            ],
        }
