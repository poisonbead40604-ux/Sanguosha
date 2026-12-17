"""SQLite / PostgreSQL persistence for accounts, win tracking, and friends in Sanguosha (三国杀).

Uses PostgreSQL automatically when DATABASE_URL is set (for permanent storage on Render),
and falls back to local SQLite (sanguosha.db) when running locally.
"""
from __future__ import annotations

import hashlib
import os
import secrets
import sqlite3
import ssl
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

ROOT_DIR = Path(__file__).parent.parent
DB_PATH = ROOT_DIR / "sanguosha.db"


def _load_dotenv_if_present():
    for fname in (".env.local", ".env"):
        p = ROOT_DIR / fname
        if not p.exists():
            continue
        try:
            for raw in p.read_text(encoding="utf-8").splitlines():
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and k not in os.environ:
                    os.environ[k] = v
        except Exception:
            pass


_load_dotenv_if_present()
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
USE_PG = DATABASE_URL.startswith(("postgres://", "postgresql://"))

if USE_PG:
    import pg8000.dbapi as pg_dbapi


class _DBWrapper:
    """Unified thin wrapper so SQLite and PostgreSQL share the exact same query code."""

    def __init__(self, raw_con, is_pg: bool):
        self._con = raw_con
        self.is_pg = is_pg

    def _prep(self, sql: str) -> str:
        return sql.replace("?", "%s") if self.is_pg else sql

    def execute(self, sql: str, params: tuple = ()):
        cur = self._con.cursor()
        cur.execute(self._prep(sql), params)
        return cur

    def fetchone(self, sql: str, params: tuple = ()) -> dict | None:
        cur = self.execute(sql, params)
        row = cur.fetchone()
        if row is None:
            return None
        if self.is_pg:
            cols = [d[0] for d in cur.description]
            return dict(zip(cols, row))
        return dict(row)

    def fetchall(self, sql: str, params: tuple = ()) -> list[dict]:
        cur = self.execute(sql, params)
        rows = cur.fetchall()
        if not rows:
            return []
        if self.is_pg:
            cols = [d[0] for d in cur.description]
            return [dict(zip(cols, r)) for r in rows]
        return [dict(r) for r in rows]


def _pg_connect():
    u = urlparse(DATABASE_URL)
    qs = parse_qs(u.query)
    sslmode = (qs.get("sslmode", ["require"])[0] or "require").lower()
    ssl_ctx = None
    if sslmode != "disable":
        ssl_ctx = ssl.create_default_context()
        if sslmode in ("require", "prefer", "allow"):
            ssl_ctx.check_hostname = False
            ssl_ctx.verify_mode = ssl.CERT_NONE
    return pg_dbapi.connect(
        user=unquote(u.username or ""),
        password=unquote(u.password or ""),
        host=u.hostname or "localhost",
        port=u.port or 5432,
        database=(u.path or "/").lstrip("/"),
        ssl_context=ssl_ctx,
        timeout=15,
    )


@contextmanager
def _conn():
    if USE_PG:
        raw = _pg_connect()
        try:
            wrapper = _DBWrapper(raw, True)
            yield wrapper
            raw.commit()
        except Exception:
            raw.rollback()
            raise
        finally:
            raw.close()
    else:
        raw = sqlite3.connect(str(DB_PATH))
        raw.row_factory = sqlite3.Row
        try:
            with raw:
                yield _DBWrapper(raw, False)
        finally:
            raw.close()


def init_db():
    if USE_PG:
        stmts = [
            """
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username TEXT NOT NULL,
                username_lower TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                gender TEXT NOT NULL DEFAULT 'male',
                shirt_color TEXT NOT NULL DEFAULT '#2563eb',
                wins INTEGER NOT NULL DEFAULT 0,
                games_played INTEGER NOT NULL DEFAULT 0,
                created_at DOUBLE PRECISION NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at DOUBLE PRECISION NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS friendships (
                id SERIAL PRIMARY KEY,
                requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at DOUBLE PRECISION NOT NULL,
                UNIQUE(requester_id, addressee_id)
            )
            """,
        ]
        with _conn() as con:
            for s in stmts:
                con.execute(s)
    else:
        with _conn() as con:
            con._con.executescript(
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


def _user_dict(row: dict | None) -> dict | None:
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


def _is_unique_violation(exc: Exception) -> bool:
    if isinstance(exc, sqlite3.IntegrityError):
        return True
    msg = str(exc).lower()
    return "23505" in msg or "unique" in msg or "duplicate" in msg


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
            if con.is_pg:
                row = con.fetchone(
                    "INSERT INTO users (username, username_lower, password_hash, salt, gender, shirt_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *",
                    (uname, uname.lower(), pw_hash, salt, g, col, now),
                )
                uid = row["id"]
            else:
                cur = con.execute(
                    "INSERT INTO users (username, username_lower, password_hash, salt, gender, shirt_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (uname, uname.lower(), pw_hash, salt, g, col, now),
                )
                uid = cur.lastrowid
                row = con.fetchone("SELECT * FROM users WHERE id = ?", (uid,))
            token = secrets.token_urlsafe(32)
            con.execute("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)", (token, uid, now))
            return _user_dict(row), token, None
    except Exception as exc:
        if _is_unique_violation(exc):
            return None, None, "That username is already taken."
        raise


def login_user(username: str, password: str) -> tuple[dict | None, str | None, str | None]:
    uname = username.strip().lower()
    with _conn() as con:
        row = con.fetchone("SELECT * FROM users WHERE username_lower = ?", (uname,))
        if not row:
            return None, None, f"Account '{username.strip()}' not found. Check spelling or click Create Account."
        if _hash_pw(password, row["salt"]) != row["password_hash"] and _hash_pw(password.strip(), row["salt"]) != row["password_hash"]:
            return None, None, "Wrong password. Check capitalization or click Show to verify."
        token = secrets.token_urlsafe(32)
        con.execute("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)", (token, row["id"], time.time()))
        return _user_dict(row), token, None


def get_user_by_token(token: str | None) -> dict | None:
    if not token:
        return None
    with _conn() as con:
        row = con.fetchone(
            """
            SELECT u.* FROM users u
            JOIN sessions s ON s.user_id = u.id
            WHERE s.token = ?
            """,
            (token,),
        )
        return _user_dict(row)


def update_user_avatar(user_id: int, gender: str | None = None, shirt_color: str | None = None) -> dict | None:
    with _conn() as con:
        if gender in ("male", "female", "neutral"):
            con.execute("UPDATE users SET gender = ? WHERE id = ?", (gender, user_id))
        if shirt_color and shirt_color.startswith("#") and len(shirt_color) == 7:
            con.execute("UPDATE users SET shirt_color = ? WHERE id = ?", (shirt_color, user_id))
        row = con.fetchone("SELECT * FROM users WHERE id = ?", (user_id,))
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
        target = con.fetchone("SELECT * FROM users WHERE username_lower = ?", (tname,))
        if not target:
            return None, "User not found."
        tid = target["id"]
        if tid == requester_id:
            return None, "You cannot add yourself."

        existing = con.fetchone(
            """
            SELECT * FROM friendships
            WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
            """,
            (requester_id, tid, tid, requester_id),
        )
        if existing:
            if existing["status"] == "accepted":
                return None, "You are already friends."
            if existing["requester_id"] == tid:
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
        row = con.fetchone("SELECT * FROM friendships WHERE id = ? AND addressee_id = ? AND status = 'pending'", (request_id, user_id))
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
        f_rows = con.fetchall(
            """
            SELECT u.id, u.username, u.gender, u.shirt_color, u.wins, u.games_played
            FROM friendships f
            JOIN users u ON (CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END) = u.id
            WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)
            ORDER BY u.wins DESC, u.username ASC
            """,
            (user_id, user_id, user_id),
        )

        in_rows = con.fetchall(
            """
            SELECT f.id AS request_id, u.id, u.username, u.gender, u.shirt_color, u.wins
            FROM friendships f
            JOIN users u ON f.requester_id = u.id
            WHERE f.status = 'pending' AND f.addressee_id = ?
            ORDER BY f.created_at DESC
            """,
            (user_id,),
        )

        out_rows = con.fetchall(
            """
            SELECT f.id AS request_id, u.id, u.username
            FROM friendships f
            JOIN users u ON f.addressee_id = u.id
            WHERE f.status = 'pending' AND f.requester_id = ?
            ORDER BY f.created_at DESC
            """,
            (user_id,),
        )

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
        "incoming": in_rows,
        "outgoing": out_rows,
    }


def get_leaderboard(limit: int = 15) -> list[dict]:
    with _conn() as con:
        rows = con.fetchall(
            """
            SELECT id, username, gender, shirt_color, wins, games_played
            FROM users
            ORDER BY wins DESC, games_played ASC, username ASC
            LIMIT ?
            """,
            (limit,),
        )
    return rows


init_db()
