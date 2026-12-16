"""SQLite persistence for accounts, win tracking, and friends in Sanguosha (三国杀)."""
from __future__ import annotations

import hashlib
import os
import secrets
import sqlite3
import time
from pathlib import Path

DB_PATH = Path(__file__).parent.parent / "sanguosha.db"


from contextlib import contextmanager


@contextmanager
def _conn():
    con = sqlite3.connect(str(DB_PATH))
    con.row_factory = sqlite3.Row
    try:
        with con:
            yield con
    finally:
        con.close()


def init_db():
    with _conn() as con:
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                username_lower TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                gender TEXT NOT NULL DEFAULT 'male',
                shirt_color TEXT NOT NULL DEFAULT '#2563eb',
                wins INTEGER NOT NULL DEFAULT 0,
                games_played INTEGER NOT NULL DEFAULT 0,
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at REAL NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS friendships (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                requester_id INTEGER NOT NULL,
                addressee_id INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at REAL NOT NULL,
                UNIQUE(requester_id, addressee_id),
                FOREIGN KEY(requester_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY(addressee_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        )


def _hash_pw(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()


def _user_dict(row: sqlite3.Row | None) -> dict | None:
    if not row:
        return None
    return {
        "id": row["id"],
        "username": row["username"],
        "gender": row["gender"],
        "shirt_color": row["shirt_color"],
        "wins": row["wins"],
        "games_played": row["games_played"],
    }


def register_user(username: str, password: str, gender: str = "male", shirt_color: str = "#2563eb") -> tuple[dict | None, str | None, str | None]:
    uname = username.strip()
    if len(uname) < 2 or len(uname) > 18:
        return None, None, "Username must be 2–18 characters."
    if len(password) < 4:
        return None, None, "Password must be at least 4 characters."
    g = gender if gender in ("male", "female", "neutral") else "male"
    col = shirt_color if (isinstance(shirt_color, str) and shirt_color.startswith("#") and len(shirt_color) == 7) else "#2563eb"

    salt = secrets.token_hex(16)
    pw_hash = _hash_pw(password, salt)
    now = time.time()

    try:
        with _conn() as con:
            cur = con.execute(
                "INSERT INTO users (username, username_lower, password_hash, salt, gender, shirt_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (uname, uname.lower(), pw_hash, salt, g, col, now),
            )
            uid = cur.lastrowid
            token = secrets.token_urlsafe(32)
            con.execute("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)", (token, uid, now))
            row = con.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
            return _user_dict(row), token, None
    except sqlite3.IntegrityError:
        return None, None, "That username is already taken."


def login_user(username: str, password: str) -> tuple[dict | None, str | None, str | None]:
    uname = username.strip().lower()
    with _conn() as con:
        row = con.execute("SELECT * FROM users WHERE username_lower = ?", (uname,)).fetchone()
        if not row:
            return None, None, "Invalid username or password."
        if _hash_pw(password, row["salt"]) != row["password_hash"]:
            return None, None, "Invalid username or password."
        token = secrets.token_urlsafe(32)
        con.execute("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)", (token, row["id"], time.time()))
        return _user_dict(row), token, None


def get_user_by_token(token: str | None) -> dict | None:
    if not token:
        return None
    with _conn() as con:
        row = con.execute(
            """
            SELECT u.* FROM users u
            JOIN sessions s ON s.user_id = u.id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
        return _user_dict(row)


def update_user_avatar(user_id: int, gender: str | None = None, shirt_color: str | None = None) -> dict | None:
    with _conn() as con:
        if gender in ("male", "female", "neutral"):
            con.execute("UPDATE users SET gender = ? WHERE id = ?", (gender, user_id))
        if shirt_color and shirt_color.startswith("#") and len(shirt_color) == 7:
            con.execute("UPDATE users SET shirt_color = ? WHERE id = ?", (shirt_color, user_id))
        row = con.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _user_dict(row)


def record_match_result(participant_user_ids: list[int], winner_user_id: int | None):
    if not participant_user_ids:
        return
    with _conn() as con:
        for uid in set(participant_user_ids):
            if uid == winner_user_id:
                con.execute("UPDATE users SET wins = wins + 1, games_played = games_played + 1 WHERE id = ?", (uid,))
            else:
                con.execute("UPDATE users SET games_played = games_played + 1 WHERE id = ?", (uid,))


def send_friend_request(requester_id: int, target_username: str) -> tuple[int | None, str | None]:
    tname = target_username.strip().lower()
    if not tname:
        return None, "Enter a username."
    with _conn() as con:
        target = con.execute("SELECT * FROM users WHERE username_lower = ?", (tname,)).fetchone()
        if not target:
            return None, "User not found."
        tid = target["id"]
        if tid == requester_id:
            return None, "You cannot add yourself."

        existing = con.execute(
            """
            SELECT * FROM friendships
            WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
            """,
            (requester_id, tid, tid, requester_id),
        ).fetchone()
        if existing:
            if existing["status"] == "accepted":
                return None, "You are already friends."
            if existing["requester_id"] == tid:
                # Mutual request -> auto-accept!
                con.execute("UPDATE friendships SET status = 'accepted' WHERE id = ?", (existing["id"],))
                return tid, None
            return None, "Friend request already sent."

        con.execute(
            "INSERT INTO friendships (requester_id, addressee_id, status, created_at) VALUES (?, ?, 'pending', ?)",
            (requester_id, tid, time.time()),
        )
        return tid, None


def respond_friend_request(user_id: int, request_id: int, accept: bool) -> tuple[int | None, str | None]:
    with _conn() as con:
        row = con.execute("SELECT * FROM friendships WHERE id = ? AND addressee_id = ? AND status = 'pending'", (request_id, user_id)).fetchone()
        if not row:
            return None, "Friend request not found."
        requester_id = row["requester_id"]
        if accept:
            con.execute("UPDATE friendships SET status = 'accepted' WHERE id = ?", (request_id,))
        else:
            con.execute("DELETE FROM friendships WHERE id = ?", (request_id,))
        return requester_id, None


def remove_friend(user_id: int, friend_id: int) -> bool:
    with _conn() as con:
        cur = con.execute(
            """
            DELETE FROM friendships
            WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
            """,
            (user_id, friend_id, friend_id, user_id),
        )
        return cur.rowcount > 0


def get_friends_and_requests(user_id: int, online_user_ids: set[int]) -> dict:
    with _conn() as con:
        f_rows = con.execute(
            """
            SELECT u.id, u.username, u.gender, u.shirt_color, u.wins, u.games_played
            FROM friendships f
            JOIN users u ON (CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END) = u.id
            WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)
            ORDER BY u.wins DESC, u.username ASC
            """,
            (user_id, user_id, user_id),
        ).fetchall()

        in_rows = con.execute(
            """
            SELECT f.id AS request_id, u.id, u.username, u.gender, u.shirt_color, u.wins
            FROM friendships f
            JOIN users u ON f.requester_id = u.id
            WHERE f.status = 'pending' AND f.addressee_id = ?
            ORDER BY f.created_at DESC
            """,
            (user_id,),
        ).fetchall()

        out_rows = con.execute(
            """
            SELECT f.id AS request_id, u.id, u.username
            FROM friendships f
            JOIN users u ON f.addressee_id = u.id
            WHERE f.status = 'pending' AND f.requester_id = ?
            ORDER BY f.created_at DESC
            """,
            (user_id,),
        ).fetchall()

    friends = [
        {
            "id": r["id"],
            "username": r["username"],
            "gender": r["gender"],
            "shirt_color": r["shirt_color"],
            "wins": r["wins"],
            "games_played": r["games_played"],
            "online": r["id"] in online_user_ids,
        }
        for r in f_rows
    ]
    friends.sort(key=lambda x: (not x["online"], -x["wins"], x["username"].lower()))

    return {
        "friends": friends,
        "incoming": [dict(r) for r in in_rows],
        "outgoing": [dict(r) for r in out_rows],
    }


def get_leaderboard(limit: int = 15) -> list[dict]:
    with _conn() as con:
        rows = con.execute(
            """
            SELECT id, username, gender, shirt_color, wins, games_played
            FROM users
            ORDER BY wins DESC, games_played ASC, username ASC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [dict(r) for r in rows]


init_db()
