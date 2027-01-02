"""Starlette + WebSocket server for Sanguosha (三国杀) Auction Edition."""
from __future__ import annotations

import asyncio
from collections import deque
import json
import os
import socket
import time
import urllib.request
from pathlib import Path

import uvicorn
from starlette.applications import Starlette
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import FileResponse, JSONResponse, RedirectResponse, Response
from starlette.routing import Mount, Route, WebSocketRoute
from starlette.staticfiles import StaticFiles
from starlette.websockets import WebSocket, WebSocketDisconnect, WebSocketState

from server import db
from server.duel_engine import DuelRoom, gen_duel_code
from server.kitchen_engine import KitchenRoom, gen_kitchen_code
from server.amongus_engine import AmongUsRoom, gen_amongus_code
from server.engine import Room, gen_room_code
from server.manhunt_engine import ManhuntRoom, gen_manhunt_code
from server.roster import ROSTER_BY_ID

BASE_DIR = Path(__file__).parent
STATIC_DIR = BASE_DIR / "static"
APP_VERSION = "v49"

ROOMS: dict[str, Room] = {}
CONNECTIONS: dict[str, dict[str, WebSocket]] = {}
MANHUNT_ROOMS: dict[str, ManhuntRoom] = {}
MANHUNT_CONNS: dict[str, dict[str, WebSocket]] = {}
MANHUNT_SENDERS: dict[int, "SafeWsSender"] = {}
MANHUNT_WS_LOCKS: dict[int, asyncio.Lock] = {}
MANHUNT_EMPTY_CLEANUP: dict[str, asyncio.Task] = {}
MANHUNT_RETURN_TASKS: dict[str, asyncio.Task] = {}
DUEL_ROOMS: dict[str, DuelRoom] = {}
DUEL_CONNS: dict[str, dict[str, WebSocket]] = {}
KITCHEN_ROOMS: dict[str, KitchenRoom] = {}
KITCHEN_CONNS: dict[str, dict[str, WebSocket]] = {}
AMONGUS_ROOMS: dict[str, AmongUsRoom] = {}
AMONGUS_CONNS: dict[str, dict[str, WebSocket]] = {}
PHOTO_CACHE: dict[str, str | None] = {}
ONLINE_USERS: dict[int, set[WebSocket]] = {}

BOT_NAMES = ["Wei Bot", "Shu Bot", "Wu Bot", "Qun Bot"]


def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def _fetch_wiki_thumb_sync(wiki_slug: str) -> str | None:
    try:
        url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{wiki_slug}"
        req = urllib.request.Request(url, headers={"User-Agent": "SanguoshaAuctionGame/1.0 (https://localhost)"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            thumb = data.get("thumbnail", {}).get("source")
            if thumb:
                return thumb
            return data.get("originalimage", {}).get("source")
    except Exception:
        return None


async def player_photo(request):
    rid = request.path_params.get("roster_id", "")
    star = ROSTER_BY_ID.get(rid)
    if not star:
        return Response(status_code=404)
    local_file = STATIC_DIR / "portraits" / f"{rid}.jpg"
    if local_file.exists():
        return FileResponse(local_file, media_type="image/jpeg")
    if rid not in PHOTO_CACHE:
        PHOTO_CACHE[rid] = await asyncio.to_thread(_fetch_wiki_thumb_sync, star["wiki"])
    url = PHOTO_CACHE.get(rid)
    if url:
        return RedirectResponse(url=url, status_code=302)
    return Response(status_code=404)


def _auth_token_from_request(request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return request.query_params.get("token")


async def notify_user(user_id: int, payload: dict):
    sockets = list(ONLINE_USERS.get(user_id, set()))
    dead = []
    txt = json.dumps(payload)
    for ws in sockets:
        try:
            await ws.send_text(txt)
        except Exception:
            dead.append(ws)
    for ws in dead:
        ONLINE_USERS.get(user_id, set()).discard(ws)


async def notify_friends_presence(user_id: int):
    info = db.get_friends_and_requests(user_id, set(ONLINE_USERS.keys()))
    for f in info["friends"]:
        if f["id"] in ONLINE_USERS:
            await notify_user(f["id"], {"type": "friend_update"})


# ================= AUTH & FRIENDS REST API =================

async def api_register(request):
    body = await request.json()
    user, token, err = db.register_user(
        str(body.get("username", "")),
        str(body.get("password", "")),
        str(body.get("gender", "male")),
        str(body.get("shirt_color", "#2563eb")),
    )
    if err:
        return JSONResponse({"error": err}, status_code=400)
    return JSONResponse({"user": user, "token": token})


async def api_login(request):
    body = await request.json()
    user, token, err = db.login_user(str(body.get("username", "")), str(body.get("password", "")))
    if err:
        return JSONResponse({"error": err}, status_code=401)
    return JSONResponse({"user": user, "token": token})


async def api_me(request):
    user = db.get_user_by_token(_auth_token_from_request(request))
    if not user:
        return JSONResponse({"error": "Not authenticated."}, status_code=401)
    return JSONResponse({"user": user})


async def api_update_avatar(request):
    user = db.get_user_by_token(_auth_token_from_request(request))
    if not user:
        return JSONResponse({"error": "Not authenticated."}, status_code=401)
    body = await request.json()
    updated = db.update_user_avatar(user["id"], body.get("gender"), body.get("shirt_color"))
    return JSONResponse({"user": updated})


async def api_friends_list(request):
    user = db.get_user_by_token(_auth_token_from_request(request))
    if not user:
        return JSONResponse({"error": "Not authenticated."}, status_code=401)
    data = db.get_friends_and_requests(user["id"], set(ONLINE_USERS.keys()))
    return JSONResponse(data)


async def api_friend_request(request):
    user = db.get_user_by_token(_auth_token_from_request(request))
    if not user:
        return JSONResponse({"error": "Not authenticated."}, status_code=401)
    body = await request.json()
    tid, err = db.send_friend_request(user["id"], str(body.get("username", "")))
    if err:
        return JSONResponse({"error": err}, status_code=400)
    if tid:
        await notify_user(tid, {"type": "friend_update"})
    return JSONResponse({"ok": True})


async def api_friend_respond(request):
    user = db.get_user_by_token(_auth_token_from_request(request))
    if not user:
        return JSONResponse({"error": "Not authenticated."}, status_code=401)
    body = await request.json()
    req_id = int(body.get("request_id", 0))
    accept = bool(body.get("accept", False))
    requester_id, err = db.respond_friend_request(user["id"], req_id, accept)
    if err:
        return JSONResponse({"error": err}, status_code=400)
    if requester_id:
        await notify_user(requester_id, {"type": "friend_update"})
    return JSONResponse({"ok": True})


async def api_friend_remove(request):
    user = db.get_user_by_token(_auth_token_from_request(request))
    if not user:
        return JSONResponse({"error": "Not authenticated."}, status_code=401)
    body = await request.json()
    fid = int(body.get("friend_id", 0))
    db.remove_friend(user["id"], fid)
    await notify_user(fid, {"type": "friend_update"})
    return JSONResponse({"ok": True})


async def api_invite_friend(request):
    user = db.get_user_by_token(_auth_token_from_request(request))
    if not user:
        return JSONResponse({"error": "Not authenticated."}, status_code=401)
    body = await request.json()
    friend_id = int(body.get("friend_id", 0))
    room_code = str(body.get("room_code", "")).strip().upper()

    room = ROOMS.get(room_code)
    if not room or room.phase != "lobby":
        return JSONResponse({"error": "Party is not open in lobby."}, status_code=400)
    if friend_id not in ONLINE_USERS:
        return JSONResponse({"error": "Friend is currently offline."}, status_code=400)

    await notify_user(
        friend_id,
        {
            "type": "party_invite",
            "room_code": room_code,
            "from_user": {
                "id": user["id"],
                "username": user["username"],
                "gender": user["gender"],
                "shirt_color": user["shirt_color"],
                "wins": user["wins"],
            },
        },
    )
    return JSONResponse({"ok": True})


async def api_leaderboard(request):
    return JSONResponse({"leaderboard": db.get_leaderboard(15)})


# ================= PRESENCE & INVITES WEBSOCKET =================

async def ws_user_endpoint(ws: WebSocket):
    await ws.accept()
    token = ws.query_params.get("token")
    user = db.get_user_by_token(token)
    if not user:
        await ws.close(code=4001)
        return
    uid = user["id"]
    ONLINE_USERS.setdefault(uid, set()).add(ws)
    await notify_friends_presence(uid)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        if uid in ONLINE_USERS:
            ONLINE_USERS[uid].discard(ws)
            if not ONLINE_USERS[uid]:
                ONLINE_USERS.pop(uid, None)
        await notify_friends_presence(uid)


# ================= GAME ROOMS & WEBSOCKET =================

async def broadcast_room(room: Room):
    conns = CONNECTIONS.get(room.code, {})
    dead = []
    for pid, ws in list(conns.items()):
        try:
            payload = {"type": "state", "state": room.serialize(pid)}
            await ws.send_text(json.dumps(payload))
        except Exception:
            dead.append(pid)
    for pid in dead:
        conns.pop(pid, None)
        p = room.get_player(pid)
        if p and not p.is_bot:
            p.connected = False


async def landing_page(request):
    # Preserve shared party invite links like /?room=ABCD by opening Sanguosha directly!
    if request.query_params.get("room"):
        return FileResponse(STATIC_DIR / "index.html")
    return FileResponse(STATIC_DIR / "landing.html")


async def sanguosha_app(request):
    return FileResponse(STATIC_DIR / "index.html")


async def soccer_app(request):
    return FileResponse(STATIC_DIR / "soccer" / "index.html")


async def duel_app(request):
    return FileResponse(STATIC_DIR / "duel.html")


async def bladeball_app(request):
    return FileResponse(STATIC_DIR / "duel.html")


async def kitchen_app(request):
    return FileResponse(STATIC_DIR / "kitchen.html")


async def bus_app(request):
    return FileResponse(STATIC_DIR / "bus.html")


async def amongus_app(request):
    return FileResponse(STATIC_DIR / "amongus.html")


async def server_info(request):
    port = int(os.environ.get("PORT", "8000"))
    return JSONResponse({"lan_ip": get_lan_ip(), "port": port, "app_version": APP_VERSION})


async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    room: Room | None = None
    player_id: str | None = None

    async def send_error(msg: str):
        await ws.send_text(json.dumps({"type": "error", "message": msg}))

    try:
        while True:
            raw = await ws.receive_text()
            try:
                data = json.loads(raw)
            except Exception:
                continue
            action = data.get("action")

            if action == "create_room":
                auth_user = db.get_user_by_token(data.get("auth_token"))
                name = auth_user["username"] if auth_user else str(data.get("name", "Player"))[:18]
                gender = auth_user["gender"] if auth_user else data.get("gender", "male")
                shirt_color = auth_user["shirt_color"] if auth_user else data.get("shirt_color", "#2563eb")
                user_id = auth_user["id"] if auth_user else None
                wins = auth_user["wins"] if auth_user else 0

                code = gen_room_code(set(ROOMS.keys()))
                room = Room(code, broadcast_room)
                ROOMS[code] = room
                CONNECTIONS[code] = {}
                p = room.add_player(name, is_bot=False, gender=gender, shirt_color=shirt_color, user_id=user_id, wins=wins)
                p.connected = True
                player_id = p.id
                CONNECTIONS[code][player_id] = ws
                await ws.send_text(json.dumps({
                    "type": "joined",
                    "room_code": code,
                    "player_id": p.id,
                    "token": p.token,
                }))
                await broadcast_room(room)
                continue

            if action == "join_room":
                code = str(data.get("code", "")).strip().upper()
                auth_user = db.get_user_by_token(data.get("auth_token"))
                name = auth_user["username"] if auth_user else str(data.get("name", "Player"))[:18]
                gender = auth_user["gender"] if auth_user else data.get("gender", "male")
                shirt_color = auth_user["shirt_color"] if auth_user else data.get("shirt_color")
                user_id = auth_user["id"] if auth_user else None
                wins = auth_user["wins"] if auth_user else 0
                token = data.get("token")

                target_room = ROOMS.get(code)
                if not target_room:
                    await send_error("Room not found. Check the 4-letter code.")
                    continue
                async with target_room._lock:
                    existing = target_room.get_player_by_token(token) if token else None
                    if not existing:
                        # Allow reconnecting by same account or same player name within 5 minutes of disconnecting!
                        now_ts = time.time()
                        uname_low = name.strip().lower()
                        for cand in target_room.players:
                            if cand.is_bot or cand.connected:
                                continue
                            if cand.disconnected_at and (now_ts - cand.disconnected_at) > 300:
                                continue
                            same_acct = user_id is not None and cand.user_id == user_id
                            same_name = cand.name.strip().lower() == uname_low
                            if same_acct or same_name:
                                existing = cand
                                break
                    if existing:
                        p = existing
                        p.connected = True
                        p.disconnected_at = None
                    else:
                        if target_room.phase != "lobby":
                            await send_error("Match already in progress (to rejoin, use the same account/name within 5 min).")
                            continue
                        p = target_room.add_player(name, is_bot=False, gender=gender, shirt_color=shirt_color, user_id=user_id, wins=wins)
                        if not p:
                            await send_error("Room is full (max 4 players).")
                            continue
                        p.connected = True
                        p.disconnected_at = None
                    room = target_room
                    player_id = p.id
                    CONNECTIONS.setdefault(code, {})[player_id] = ws
                await ws.send_text(json.dumps({
                    "type": "joined",
                    "room_code": code,
                    "player_id": p.id,
                    "token": p.token,
                }))
                await broadcast_room(room)
                continue

            if not room or not player_id:
                await send_error("Not connected to a room.")
                continue

            err: str | None = None
            async with room._lock:
                if action == "update_avatar":
                    err = room.update_avatar(player_id, data.get("gender"), data.get("shirt_color"))
                    p_obj = room.get_player(player_id)
                    if not err and p_obj and p_obj.user_id is not None:
                        db.update_user_avatar(p_obj.user_id, data.get("gender"), data.get("shirt_color"))

                elif action == "add_bot":
                    if player_id != room.host_id:
                        err = "Only the host can add bots."
                    else:
                        used = {p.name for p in room.players}
                        bname = next((n for n in BOT_NAMES if n not in used), f"Bot {len(room.players)+1}")
                        if not room.add_player(bname, is_bot=True):
                            err = "Room is full."

                elif action == "remove_bot":
                    if player_id != room.host_id:
                        err = "Only the host can remove bots."
                    else:
                        if not room.remove_bot(str(data.get("bot_id", ""))):
                            err = "Could not remove bot."

                elif action == "start_game":
                    err = room.start_game(player_id)

                elif action == "set_lobby_config":
                    if player_id != room.host_id or room.phase != "lobby":
                        err = "Only host can change settings in lobby."
                    else:
                        if "roles_enabled" in data:
                            room.roles_enabled = bool(data.get("roles_enabled"))

                elif action == "bid":
                    try:
                        amt = int(data.get("amount", 0))
                    except (ValueError, TypeError):
                        amt = 0
                    err = room.place_bid(player_id, amt)

                elif action == "pass_auction":
                    err = room.pass_auction(player_id)

                elif action == "quick_draft":
                    err = room.quick_draft_finish(player_id)

                elif action == "sell_player":
                    err = room.sell_player(
                        player_id,
                        str(data.get("roster_id", "")),
                        bool(data.get("from_bench", False)),
                    )

                elif action == "transfer_ready":
                    err = room.set_transfer_ready(player_id)

                elif action == "choose_draw":
                    err = room.choose_draw(
                        player_id,
                        str(data.get("mode", "normal")),
                        data.get("target_ids") or [],
                    )

                elif action == "play_card":
                    err = room.play_card(
                        player_id,
                        str(data.get("card_uid", "")),
                        data.get("target_id"),
                        data.get("equip_slot"),
                    )

                elif action == "use_skill":
                    err = room.use_skill(
                        player_id,
                        str(data.get("roster_id", "")),
                        data.get("card_uids") or [],
                        data.get("target_id"),
                        data.get("equip_slot"),
                    )

                elif action == "sub_player":
                    err = room.sub_player(
                        player_id,
                        str(data.get("bench_id", "")),
                        str(data.get("active_id", "")),
                    )

                elif action == "undo_sub":
                    err = room.undo_sub(player_id)

                elif action == "reorder_squad":
                    err = room.reorder_squad(player_id, data.get("order_ids") or [])

                elif action == "toggle_transfer_list":
                    ap = data.get("asking_price")
                    err = room.toggle_transfer_list(
                        player_id,
                        str(data.get("roster_id", "")),
                        int(ap) if ap is not None and str(ap).strip() != "" else None,
                    )

                elif action == "propose_trade":
                    err = room.propose_trade(
                        player_id,
                        str(data.get("to_pid", "")),
                        str(data.get("want_general_id", "")),
                        int(data.get("offer_cash") or 0),
                        data.get("offer_general_id") or None,
                        int(data.get("request_cash") or 0),
                    )

                elif action == "respond_trade":
                    err = room.respond_trade(
                        player_id,
                        str(data.get("trade_id", "")),
                        str(data.get("decision", "decline")),
                        int(data["offer_cash"]) if data.get("offer_cash") is not None else None,
                        int(data["request_cash"]) if data.get("request_cash") is not None else None,
                        data.get("offer_general_id") if "offer_general_id" in data else None,
                    )

                elif action == "respond":
                    err = room.respond(
                        player_id,
                        data.get("card_uid"),
                        bool(data.get("use_bagua", False)),
                        data.get("discard_uids") or None,
                    )

                elif action == "discard_cards":
                    err = room.discard_cards(player_id, data.get("card_uids") or [])

                elif action == "end_turn":
                    err = room.end_play_phase(player_id)

                elif action == "chat":
                    err = room.add_chat(player_id, str(data.get("text", "")))

                elif action == "rematch":
                    if player_id != room.host_id:
                        err = "Only host can start a rematch."
                    else:
                        room.stop_loop()
                        room.phase = "lobby"
                        room.winner_id = None
                        room.winning_role = None
                        room.winner_ids = []
                        room.pending = None
                        room.auction = {}
                        for pl in room.players:
                            pl.role = None
                            pl.role_revealed = False
                        room.log("Back to lobby for a rematch!", "返回大厅准备下一局！", "system")

                else:
                    err = f"Unknown action: {action}"

            if err:
                await send_error(err)
            else:
                await broadcast_room(room)

    except WebSocketDisconnect:
        pass
    finally:
        if room and player_id:
            conns = CONNECTIONS.get(room.code, {})
            if conns.get(player_id) is ws:
                conns.pop(player_id, None)
            p = room.get_player(player_id)
            if p and not p.is_bot:
                p.connected = False
                p.disconnected_at = time.time()
            await broadcast_room(room)


async def manhunt_app(request):
    return FileResponse(STATIC_DIR / "manhunt.html", media_type="text/html")


def _get_ws_lock(ws: WebSocket) -> asyncio.Lock:
    wid = id(ws)
    lock = MANHUNT_WS_LOCKS.get(wid)
    if lock is None:
        lock = asyncio.Lock()
        MANHUNT_WS_LOCKS[wid] = lock
    return lock


class SafeWsSender:
    """Dedicated non-blocking sender coroutine per WebSocket.
    - NEVER wraps ws.send_text() in asyncio.wait_for() (zero mid-frame ASGI/protocol corruption!)
    - Overwrites stale position ticks when Wi-Fi hiccups (zero queue bloat, zero head-of-line lag!)
    - Always delivers reliable packets (manhunt_state / GPS pings / pong / error) in order!"""
    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.latest_pos: str | None = None
        self.reliable: deque[str] = deque(maxlen=24)
        self.event = asyncio.Event()
        self.closed = False
        self.task = asyncio.create_task(self._run())

    def send_pos(self, payload: str):
        if self.closed:
            return
        self.latest_pos = payload
        self.event.set()

    def send_reliable(self, payload: str):
        if self.closed:
            return
        self.reliable.append(payload)
        self.event.set()

    async def _run(self):
        try:
            while not self.closed:
                await self.event.wait()
                self.event.clear()
                while not self.closed:
                    if self.reliable:
                        msg = self.reliable.popleft()
                    elif self.latest_pos is not None:
                        msg = self.latest_pos
                        self.latest_pos = None
                    else:
                        break
                    if self.ws.client_state != WebSocketState.CONNECTED:
                        self.closed = True
                        break
                    await self.ws.send_text(msg)
        except asyncio.CancelledError:
            self.closed = True
        except Exception:
            self.closed = True

    def stop(self):
        self.closed = True
        self.event.set()
        if not self.task.done():
            self.task.cancel()


def _get_manhunt_sender(ws: WebSocket) -> SafeWsSender:
    wid = id(ws)
    sender = MANHUNT_SENDERS.get(wid)
    if sender is None:
        sender = SafeWsSender(ws)
        MANHUNT_SENDERS[wid] = sender
    return sender


def _stop_manhunt_sender(ws: WebSocket):
    sender = MANHUNT_SENDERS.pop(id(ws), None)
    if sender is not None:
        sender.stop()


async def _send_ws_safe(ws: WebSocket, payload_str: str) -> str:
    """Serialized per-socket send WITHOUT wait_for cancellation (never corrupts WebSocket frames!)."""
    if ws.client_state != WebSocketState.CONNECTED:
        return "dead"
    lock = _get_ws_lock(ws)
    try:
        async with lock:
            if ws.client_state != WebSocketState.CONNECTED:
                return "dead"
            await ws.send_text(payload_str)
        return "ok"
    except Exception:
        return "dead"


async def broadcast_manhunt(room: ManhuntRoom):
    conns = MANHUNT_CONNS.get(room.code, {})
    for pid, ws in list(conns.items()):
        sender = _get_manhunt_sender(ws)
        if sender.closed or ws.client_state != WebSocketState.CONNECTED:
            if conns.get(pid) is ws:
                conns.pop(pid, None)
            _stop_manhunt_sender(ws)
            continue
        sender.send_reliable(json.dumps(room.snapshot_for(pid)))


async def broadcast_manhunt_pos(room: ManhuntRoom):
    """Zero-wait non-blocking broadcast — 1 slow Wi-Fi device can NEVER freeze or kick anyone!"""
    conns = MANHUNT_CONNS.get(room.code, {})
    for pid, ws in list(conns.items()):
        sender = _get_manhunt_sender(ws)
        if sender.closed or ws.client_state != WebSocketState.CONNECTED:
            if conns.get(pid) is ws:
                conns.pop(pid, None)
            _stop_manhunt_sender(ws)
            continue
        sender.send_pos(json.dumps(room.pos_snapshot_for(pid)))


def _schedule_return_to_lobby(room: ManhuntRoom, delay_sec: float = 2.5):
    """After showing the win/loss result briefly, send EVERYONE in the room back to the Lobby Menu!"""
    prev = MANHUNT_RETURN_TASKS.pop(room.code, None)
    if prev and not prev.done():
        prev.cancel()

    async def _back():
        try:
            await asyncio.sleep(delay_sec)
            if room.code in MANHUNT_ROOMS and room.phase == "gameover":
                if room._loop_task and not room._loop_task.done():
                    room._loop_task.cancel()
                room._loop_task = None
                room.return_to_lobby()
                await broadcast_manhunt(room)
        except asyncio.CancelledError:
            pass
        finally:
            MANHUNT_RETURN_TASKS.pop(room.code, None)

    MANHUNT_RETURN_TASKS[room.code] = asyncio.create_task(_back())


def _cancel_empty_cleanup(code: str):
    task = MANHUNT_EMPTY_CLEANUP.pop(code, None)
    if task and not task.done():
        task.cancel()


def _schedule_empty_cleanup(code: str, grace_sec: float = 120.0):
    """Give players 2 minutes to seamlessly reconnect if Wi-Fi flickers before deleting room!"""
    _cancel_empty_cleanup(code)

    async def _cleanup():
        await asyncio.sleep(grace_sec)
        conns = MANHUNT_CONNS.get(code, {})
        if not conns:
            room = MANHUNT_ROOMS.pop(code, None)
            MANHUNT_CONNS.pop(code, None)
            if room and room._loop_task and not room._loop_task.done():
                room._loop_task.cancel()
        MANHUNT_EMPTY_CLEANUP.pop(code, None)

    MANHUNT_EMPTY_CLEANUP[code] = asyncio.create_task(_cleanup())


def _ensure_manhunt_loop(room: ManhuntRoom):
    if room._loop_task and not room._loop_task.done() and not getattr(room._loop_task, "cancelling", lambda: 0)():
        return

    async def _loop():
        last_t = time.time()
        try:
            while room.phase == "playing" and room.code in MANHUNT_ROOMS:
                await asyncio.sleep(0.15)  # Clean ~6.7 Hz rock-solid tick (gentle on Render Free Tier & shared Wi-Fi!)
                try:
                    now = time.time()
                    dt = min(0.35, max(0.0, now - last_t))
                    last_t = now
                    major_event = room.tick(dt)
                    if major_event or room.phase != "playing":
                        await broadcast_manhunt(room)
                        if room.phase == "gameover":
                            _schedule_return_to_lobby(room, 2.5)
                    else:
                        await broadcast_manhunt_pos(room)
                except Exception as exc:
                    # NEVER let the match loop die silently (keeps GPS timer & clock running!)
                    print(f"[manhunt loop error in {room.code}]: {exc}")
        except asyncio.CancelledError:
            pass
        finally:
            if room._loop_task is asyncio.current_task():
                room._loop_task = None

    room._loop_task = asyncio.create_task(_loop())


async def ws_manhunt_endpoint(ws: WebSocket):
    await ws.accept()
    sender = _get_manhunt_sender(ws)
    room: ManhuntRoom | None = None
    player_id: str | None = None

    async def send_err(msg: str):
        sender.send_reliable(json.dumps({"type": "error", "message": msg}))

    try:
        while True:
            raw = await ws.receive_text()
            try:
                data = json.loads(raw)
            except Exception:
                continue
            action = data.get("action")

            if action == "ping":
                if room and room.phase == "playing":
                    _ensure_manhunt_loop(room)
                sender.send_reliable(json.dumps({"type": "pong"}))
                continue

            if action == "sync_state":
                if room and player_id:
                    if room.phase == "playing":
                        _ensure_manhunt_loop(room)
                    sender.send_reliable(json.dumps(room.snapshot_for(player_id)))
                continue

            if action == "rejoin_room":
                code = str(data.get("code", "")).strip().upper()
                pid = str(data.get("player_id", "")).strip()
                target = MANHUNT_ROOMS.get(code)
                if not target:
                    await send_err("Room expired.")
                    continue
                pl = target.get_player(pid)
                if not pl:
                    await send_err("Session expired. Please rejoin the room.")
                    continue
                room = target
                player_id = pl.id
                pl.connected = True
                _cancel_empty_cleanup(code)
                old_ws = MANHUNT_CONNS.setdefault(code, {}).get(player_id)
                if old_ws and old_ws is not ws:
                    _stop_manhunt_sender(old_ws)
                MANHUNT_CONNS[code][player_id] = ws
                if room.phase == "playing":
                    _ensure_manhunt_loop(room)
                sender.send_reliable(json.dumps(room.snapshot_for(player_id)))
                continue

            if action == "create_room":
                code = gen_manhunt_code(set(MANHUNT_ROOMS.keys()))
                room = ManhuntRoom(code=code, host_id="")
                auth_user = db.get_user_by_token(data.get("auth_token"))
                pname = auth_user["username"] if auth_user else str(data.get("name", "Player"))
                uid = auth_user["id"] if auth_user else None
                p = room.add_player(
                    pname,
                    user_id=uid,
                    coat_color=data.get("coat_color"),
                    skin_style=data.get("skin_style"),
                )
                player_id = p.id
                MANHUNT_ROOMS[code] = room
                MANHUNT_CONNS[code] = {player_id: ws}
                await broadcast_manhunt(room)
                continue

            if action == "join_room":
                code = str(data.get("code", "")).strip().upper()
                target = MANHUNT_ROOMS.get(code)
                if not target:
                    await send_err(f"Room '{code}' not found.")
                    continue
                if target.phase != "lobby":
                    await send_err("Match already in progress.")
                    continue
                if len(target.players) >= 6:
                    await send_err("Room is full (max 6 players).")
                    continue
                room = target
                auth_user = db.get_user_by_token(data.get("auth_token"))
                pname = auth_user["username"] if auth_user else str(data.get("name", "Player"))
                uid = auth_user["id"] if auth_user else None
                p = room.add_player(
                    pname,
                    user_id=uid,
                    coat_color=data.get("coat_color"),
                    skin_style=data.get("skin_style"),
                )
                player_id = p.id
                _cancel_empty_cleanup(code)
                MANHUNT_CONNS.setdefault(code, {})[player_id] = ws
                await broadcast_manhunt(room)
                continue

            if not room or not player_id:
                await send_err("Join or create a room first.")
                continue

            if action == "move":
                if room.phase == "playing":
                    _ensure_manhunt_loop(room)
                major = room.update_player_state(player_id, data)
                if major:
                    if room.phase == "gameover":
                        part_ids = [pl.user_id for pl in room.players if pl.user_id is not None]
                        if part_ids:
                            winner_p = next((pl for pl in room.players if pl.name == room.spotted_by_name and pl.user_id is not None), None)
                            db.record_match_result(part_ids, winner_p.user_id if winner_p else None)
                        _schedule_return_to_lobby(room, 2.5)
                    await broadcast_manhunt(room)
                continue

            if action == "leave_room":
                leaving_p = room.get_player(player_id)
                leaving_name = leaving_p.name if leaving_p else "A player"
                conns = MANHUNT_CONNS.get(room.code, {})
                if conns.get(player_id) is ws:
                    conns.pop(player_id, None)
                room.remove_player(player_id)
                player_id = None
                if not conns:
                    if room._loop_task and not room._loop_task.done():
                        room._loop_task.cancel()
                    MANHUNT_ROOMS.pop(room.code, None)
                    MANHUNT_CONNS.pop(room.code, None)
                    _cancel_empty_cleanup(room.code)
                else:
                    if room.phase == "playing":
                        remaining_runners = room.get_runners(include_caught=False)
                        remaining_hunters = [pl for pl in room.players if pl.role == "hunter"]
                        if not remaining_runners or not remaining_hunters:
                            if room._loop_task and not room._loop_task.done():
                                room._loop_task.cancel()
                            room.phase = "gameover"
                            room.ended_at = time.time()
                            room.winner_team = "hunters" if not remaining_runners else "runner"
                            room.win_reason = f"{leaving_name} left the match — returning everyone to the lobby!"
                            _schedule_return_to_lobby(room, 2.2)
                    await broadcast_manhunt(room)
                room = None
                continue

            err = None
            if action == "configure":
                if player_id != room.host_id:
                    err = "Only host can change room settings."
                else:
                    err = room.configure(data)
            elif action == "set_appearance":
                err = room.set_appearance(player_id, data.get("coat_color"), data.get("skin_style"))
            elif action == "add_bot":
                if player_id != room.host_id:
                    err = "Only host can add AI bots."
                else:
                    err = room.add_ai_bot()
            elif action == "remove_bot":
                if player_id != room.host_id:
                    err = "Only host can remove AI bots."
                else:
                    err = room.remove_ai_bot()
            elif action == "start_match":
                if player_id != room.host_id:
                    err = "Only host can start the match."
                else:
                    err = room.start_match(solo_role=data.get("solo_role"))
                    if not err:
                        _ensure_manhunt_loop(room)
            elif action == "toggle_door":
                room.toggle_door(player_id, str(data.get("door_id", "")))
            elif action == "pickup":
                err = room.pickup_item(
                    player_id,
                    str(data.get("pickup_id", "")),
                    px=data.get("x"),
                    pz=data.get("z"),
                )
            elif action == "reload_battery":
                err = room.reload_battery(player_id)
            elif action == "use_powerup":
                err = room.use_powerup(player_id)
            elif action == "add_waypoint":
                err = room.add_hunter_waypoint(player_id, float(data.get("x", 0)), float(data.get("z", 0)), str(data.get("label", "")))
            elif action == "phone_chat":
                err = room.send_phone_chat(player_id, str(data.get("text", "")))
            elif action == "spot_runner":
                err = room.attempt_spot(player_id, float(data.get("dist", 999)), data.get("runner_id"))
                if not err and room.phase == "gameover":
                    part_ids = [pl.user_id for pl in room.players if pl.user_id is not None]
                    spotter = room.get_player(player_id)
                    if part_ids:
                        db.record_match_result(part_ids, spotter.user_id if spotter else None)
                    _schedule_return_to_lobby(room, 2.5)
            elif action == "rematch":
                if room._loop_task and not room._loop_task.done():
                    room._loop_task.cancel()
                room._loop_task = None
                prev = MANHUNT_RETURN_TASKS.pop(room.code, None)
                if prev and not prev.done():
                    prev.cancel()
                room.return_to_lobby()

            if err:
                await send_err(err)
            else:
                await broadcast_manhunt(room)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        print(f"[ws_manhunt error]: {exc}")
    finally:
        _stop_manhunt_sender(ws)
        MANHUNT_WS_LOCKS.pop(id(ws), None)
        if room and player_id:
            conns = MANHUNT_CONNS.get(room.code, {})
            was_active = conns.get(player_id) is ws
            if was_active:
                conns.pop(player_id, None)
                p = room.get_player(player_id)
                if p:
                    p.connected = False
                if not conns:
                    # Keep room alive for 3 minutes so Wi-Fi flickers reconnect seamlessly!
                    _schedule_empty_cleanup(room.code, 180.0)
                else:
                    await broadcast_manhunt(room)


async def broadcast_duel(room: DuelRoom):
    conns = DUEL_CONNS.get(room.code, {})
    items = list(conns.items())
    if not items:
        return
    results = await asyncio.gather(
        *(_send_ws_safe(ws, json.dumps(room.snapshot_for(pid))) for pid, ws in items),
        return_exceptions=True,
    )
    for (pid, ws), status in zip(items, results):
        if status == "dead":
            if conns.get(pid) is ws:
                conns.pop(pid, None)
            MANHUNT_WS_LOCKS.pop(id(ws), None)


async def relay_duel_packet(room: DuelRoom, sender_pid: str, payload: dict, include_sender: bool = False):
    conns = DUEL_CONNS.get(room.code, {})
    txt = json.dumps(payload)
    targets = [(pid, ws) for pid, ws in list(conns.items()) if include_sender or pid != sender_pid]
    if not targets:
        return
    results = await asyncio.gather(
        *(_send_ws_safe(ws, txt) for _, ws in targets),
        return_exceptions=True,
    )
    for (pid, ws), status in zip(targets, results):
        if status == "dead":
            if conns.get(pid) is ws:
                conns.pop(pid, None)
            MANHUNT_WS_LOCKS.pop(id(ws), None)


async def ws_duel_endpoint(ws: WebSocket):
    await ws.accept()
    room: DuelRoom | None = None
    player_id: str | None = None

    async def send_err(msg: str):
        await _send_ws_safe(ws, json.dumps({"type": "error", "message": msg}))

    try:
        while True:
            raw = await ws.receive_text()
            try:
                data = json.loads(raw)
            except Exception:
                continue
            action = data.get("action")

            if action == "ping":
                if room and room.phase == "playing":
                    _ensure_manhunt_loop(room)
                await _send_ws_safe(ws, json.dumps({"type": "pong"}))
                continue

            if action == "sync_state":
                if room and player_id:
                    if room.phase == "playing":
                        _ensure_manhunt_loop(room)
                    await _send_ws_safe(ws, json.dumps(room.snapshot_for(player_id)), timeout=2.5)
                continue

            if action == "create_room":
                code = gen_duel_code(set(DUEL_ROOMS.keys()))
                room = DuelRoom(code=code)
                if data.get("game_id"):
                    room.set_game(str(data.get("game_id")))
                auth_user = db.get_user_by_token(data.get("auth_token"))
                pname = auth_user["username"] if auth_user else str(data.get("name", "Player 1"))
                uid = auth_user["id"] if auth_user else None
                p = room.add_player(pname, user_id=uid)
                player_id = p.id
                DUEL_ROOMS[code] = room
                DUEL_CONNS[code] = {player_id: ws}
                await broadcast_duel(room)
                continue

            if action == "join_room":
                code = str(data.get("code", "")).strip().upper()
                target = DUEL_ROOMS.get(code)
                if not target:
                    await send_err(f"Room '{code}' not found.")
                    continue
                if len(target.players) >= 2:
                    await send_err("Room is full (2 players max).")
                    continue
                room = target
                auth_user = db.get_user_by_token(data.get("auth_token"))
                pname = auth_user["username"] if auth_user else str(data.get("name", "Player 2"))
                uid = auth_user["id"] if auth_user else None
                p = room.add_player(pname, user_id=uid)
                player_id = p.id
                DUEL_CONNS.setdefault(code, {})[player_id] = ws
                await broadcast_duel(room)
                continue

            if not room or not player_id:
                await send_err("Create or join a room first.")
                continue

            if action == "leave_room":
                conns = DUEL_CONNS.get(room.code, {})
                if conns.get(player_id) is ws:
                    conns.pop(player_id, None)
                room.remove_player(player_id)
                player_id = None
                if not conns or not room.players:
                    DUEL_ROOMS.pop(room.code, None)
                    DUEL_CONNS.pop(room.code, None)
                else:
                    room.return_to_lobby()
                    await broadcast_duel(room)
                room = None
                continue

            if action == "select_game":
                err = room.set_game(str(data.get("game_id", "")))
                if err:
                    await send_err(err)
                else:
                    await broadcast_duel(room)
                continue

            if action == "start_match":
                err = room.start_match(data.get("game_id"))
                if err:
                    await send_err(err)
                else:
                    await broadcast_duel(room)
                continue

            if action == "return_lobby":
                room.return_to_lobby()
                await broadcast_duel(room)
                continue

            if action == "report_result":
                # Only host reports authoritative match completion (or any player in turn-based)
                winner_seat = int(data.get("winner_seat", -1))
                reason = str(data.get("reason", ""))[:120]
                if room.phase == "playing":
                    room.record_result(winner_seat, reason)
                    await broadcast_duel(room)
                continue

            if action == "game_event":
                # Relay low-latency game input/state/shot/move packet!
                me = room.get_player(player_id)
                payload = {
                    "type": "game_event",
                    "from_seat": me.seat if me else 0,
                    "kind": data.get("kind", ""),
                    "data": data.get("data", {}),
                }
                include_self = bool(data.get("echo", False))
                await relay_duel_packet(room, player_id, payload, include_sender=include_self)
                continue

    except WebSocketDisconnect:
        pass
    except Exception as exc:
        print(f"[ws_duel error]: {exc}")
    finally:
        MANHUNT_WS_LOCKS.pop(id(ws), None)
        if room and player_id:
            conns = DUEL_CONNS.get(room.code, {})
            if conns.get(player_id) is ws:
                conns.pop(player_id, None)
            room.remove_player(player_id)
            if not conns or not room.players:
                DUEL_ROOMS.pop(room.code, None)
                DUEL_CONNS.pop(room.code, None)
            else:
                room.return_to_lobby()
                await broadcast_duel(room)


# ================= OVERCOOKED! CO-OP KITCHEN WEBSOCKET =================

async def broadcast_kitchen(room: KitchenRoom):
    conns = KITCHEN_CONNS.get(room.code, {})
    items = list(conns.items())
    if not items:
        return
    results = await asyncio.gather(
        *(_send_ws_safe(ws, json.dumps(room.snapshot_for(pid))) for pid, ws in items),
        return_exceptions=True,
    )
    for (pid, ws), status in zip(items, results):
        if status == "dead":
            if conns.get(pid) is ws:
                conns.pop(pid, None)
            MANHUNT_WS_LOCKS.pop(id(ws), None)


def _ensure_kitchen_loop(room: KitchenRoom):
    if room._loop_task and not room._loop_task.done():
        return

    async def _loop():
        last_t = time.time()
        try:
            while room.phase == "playing" and room.code in KITCHEN_ROOMS:
                await asyncio.sleep(0.033)  # Crisp 30 Hz authoritative kitchen tick!
                try:
                    now = time.time()
                    dt = min(0.12, max(0.0, now - last_t))
                    last_t = now
                    room.tick(dt)
                    await broadcast_kitchen(room)
                    room.events.clear()
                except Exception as exc:
                    print(f"[kitchen loop error in {room.code}]: {exc}")
        except asyncio.CancelledError:
            pass

    room._loop_task = asyncio.create_task(_loop())


async def ws_kitchen_endpoint(ws: WebSocket):
    await ws.accept()
    room: KitchenRoom | None = None
    player_id: str | None = None

    async def send_err(msg: str):
        await _send_ws_safe(ws, json.dumps({"type": "error", "message": msg}))

    try:
        while True:
            raw = await ws.receive_text()
            try:
                data = json.loads(raw)
            except Exception:
                continue
            action = data.get("action")

            if action == "ping":
                if room and room.phase == "playing":
                    _ensure_manhunt_loop(room)
                await _send_ws_safe(ws, json.dumps({"type": "pong"}))
                continue

            if action == "sync_state":
                if room and player_id:
                    if room.phase == "playing":
                        _ensure_manhunt_loop(room)
                    await _send_ws_safe(ws, json.dumps(room.snapshot_for(player_id)), timeout=2.5)
                continue

            if action == "create_room":
                code = gen_kitchen_code(set(KITCHEN_ROOMS.keys()))
                room = KitchenRoom(code=code)
                room.configure(data)
                auth_user = db.get_user_by_token(data.get("auth_token"))
                pname = auth_user["username"] if auth_user else str(data.get("name", "Chef 1"))
                uid = auth_user["id"] if auth_user else None
                p = room.add_player(pname, user_id=uid)
                player_id = p.id
                KITCHEN_ROOMS[code] = room
                KITCHEN_CONNS[code] = {player_id: ws}
                if data.get("auto_start"):
                    room.start_match()
                    _ensure_kitchen_loop(room)
                await broadcast_kitchen(room)
                continue

            if action == "join_room":
                code = str(data.get("code", "")).strip().upper()
                target = KITCHEN_ROOMS.get(code)
                if not target:
                    await send_err(f"Kitchen room '{code}' not found.")
                    continue
                if len(target.players) >= 3:
                    await send_err("Kitchen is full (max 3 chefs).")
                    continue
                if target.phase != "lobby":
                    await send_err("Shift already in progress.")
                    continue
                room = target
                auth_user = db.get_user_by_token(data.get("auth_token"))
                pname = auth_user["username"] if auth_user else str(data.get("name", "Chef"))
                uid = auth_user["id"] if auth_user else None
                p = room.add_player(pname, user_id=uid)
                player_id = p.id
                KITCHEN_CONNS.setdefault(code, {})[player_id] = ws
                await broadcast_kitchen(room)
                continue

            if not room or not player_id:
                await send_err("Create or join a kitchen first.")
                continue

            if action == "leave_room":
                conns = KITCHEN_CONNS.get(room.code, {})
                if conns.get(player_id) is ws:
                    conns.pop(player_id, None)
                room.remove_player(player_id)
                player_id = None
                if not conns or not room.players:
                    if room._loop_task and not room._loop_task.done():
                        room._loop_task.cancel()
                    KITCHEN_ROOMS.pop(room.code, None)
                    KITCHEN_CONNS.pop(room.code, None)
                else:
                    await broadcast_kitchen(room)
                room = None
                continue

            if action == "configure":
                err = room.configure(data)
                if err:
                    await send_err(err)
                else:
                    await broadcast_kitchen(room)
                continue

            if action == "start_match":
                err = room.start_match(
                    override_kitchen=data.get("kitchen_id"),
                    override_player_mode=data.get("player_mode"),
                    override_control=data.get("control_mode"),
                )
                if err:
                    await send_err(err)
                else:
                    _ensure_kitchen_loop(room)
                    await broadcast_kitchen(room)
                continue

            if action == "return_lobby":
                if room._loop_task and not room._loop_task.done():
                    room._loop_task.cancel()
                room._loop_task = None
                room.return_to_lobby()
                await broadcast_kitchen(room)
                continue

            if action == "input":
                if room.handle_input(player_id, data):
                    await broadcast_kitchen(room)
                    room.events.clear()
                continue

    except WebSocketDisconnect:
        pass
    except Exception as exc:
        print(f"[ws_kitchen error]: {exc}")
    finally:
        MANHUNT_WS_LOCKS.pop(id(ws), None)
        if room and player_id:
            conns = KITCHEN_CONNS.get(room.code, {})
            if conns.get(player_id) is ws:
                conns.pop(player_id, None)
            room.remove_player(player_id)
            if not conns or not room.players:
                if room._loop_task and not room._loop_task.done():
                    room._loop_task.cancel()
                KITCHEN_ROOMS.pop(room.code, None)
                KITCHEN_CONNS.pop(room.code, None)
            else:
                await broadcast_kitchen(room)


# ================= AMONG US · THE SKELD (1:1 EDITION + SMART AI BOTS) =================

AMONGUS_EMPTY_CLEANUP: dict[str, asyncio.Task] = {}


def _cancel_amongus_cleanup(code: str):
    t = AMONGUS_EMPTY_CLEANUP.pop(code, None)
    if t and not t.done():
        t.cancel()


def _schedule_amongus_cleanup(code: str, delay: float = 180.0):
    _cancel_amongus_cleanup(code)

    async def _job():
        try:
            await asyncio.sleep(delay)
            if not AMONGUS_CONNS.get(code):
                r = AMONGUS_ROOMS.pop(code, None)
                AMONGUS_CONNS.pop(code, None)
                if r and r._loop_task and not r._loop_task.done():
                    r._loop_task.cancel()
        except asyncio.CancelledError:
            pass
        finally:
            if AMONGUS_EMPTY_CLEANUP.get(code) is asyncio.current_task():
                AMONGUS_EMPTY_CLEANUP.pop(code, None)

    AMONGUS_EMPTY_CLEANUP[code] = asyncio.create_task(_job())


async def broadcast_amongus(room: AmongUsRoom, include_map: bool = False):
    conns = AMONGUS_CONNS.get(room.code, {})
    for pid, ws in list(conns.items()):
        sender = _get_manhunt_sender(ws)
        if sender.closed or ws.client_state != WebSocketState.CONNECTED:
            if conns.get(pid) is ws:
                conns.pop(pid, None)
            _stop_manhunt_sender(ws)
            continue
        sender.send_reliable(json.dumps(room.snapshot_for(pid, include_map=include_map)))


async def broadcast_amongus_pos(room: AmongUsRoom):
    conns = AMONGUS_CONNS.get(room.code, {})
    for pid, ws in list(conns.items()):
        sender = _get_manhunt_sender(ws)
        if sender.closed or ws.client_state != WebSocketState.CONNECTED:
            if conns.get(pid) is ws:
                conns.pop(pid, None)
            _stop_manhunt_sender(ws)
            continue
        sender.send_pos(json.dumps(room.pos_snapshot_for(pid)))


def _ensure_amongus_loop(room: AmongUsRoom):
    if room._loop_task and not room._loop_task.done() and not getattr(room._loop_task, "cancelling", lambda: 0)():
        return

    async def _loop():
        last_t = time.time()
        try:
            while room.phase in ("intro", "playing", "meeting", "ejecting") and room.code in AMONGUS_ROOMS:
                await asyncio.sleep(0.10)  # Silky 10 Hz tick for smooth bots, vision & meetings!
                try:
                    now = time.time()
                    dt = min(0.25, max(0.0, now - last_t))
                    last_t = now
                    major = room.tick(dt)
                    if major or room.phase in ("gameover", "lobby"):
                        await broadcast_amongus(room)
                    else:
                        await broadcast_amongus_pos(room)
                except Exception as exc:
                    print(f"[amongus loop error in {room.code}]: {exc}")
        except asyncio.CancelledError:
            pass
        finally:
            if room._loop_task is asyncio.current_task():
                room._loop_task = None

    room._loop_task = asyncio.create_task(_loop())


def _schedule_amongus_chat_translation(room: AmongUsRoom, msg: dict):
    """Non-blocking bidirectional EN <-> ZH translation upgrade for both bots & real players."""
    from server.amongus_translate import translate_text_async

    async def _run():
        try:
            src = msg.get("src_lang", "en")
            target_lang = "en" if src == "zh" else "zh"
            translated = await translate_text_async(msg.get("text", ""), target_lang)
            if not translated:
                return
            field = "text_en" if target_lang == "en" else "text_zh"
            if msg.get(field) != translated:
                msg[field] = translated
                msg["translated"] = True
                if room.phase == "meeting" and room.meeting:
                    await broadcast_amongus(room)
        except Exception:
            pass

    try:
        asyncio.get_running_loop().create_task(_run())
    except RuntimeError:
        pass


def _schedule_amongus_llm_reply(room: AmongUsRoom, speaker: Any | None, text: str, reply_to: dict | None = None):
    """Real-time non-blocking LLM bot responder with instant typing indicator & zero-fail fallback!"""
    from server.amongus_ai import _compose_bot_remark, _typing_duration_50wpm, on_chat_message, queue_llm_replies
    from server.amongus_llm import _select_responder_bots, generate_llm_meeting_replies

    m = room.meeting
    if not m or room.phase != "meeting":
        return

    now = room.now()
    # Pick target responders immediately so the right bot's live typing indicator appears right away!
    replied_bot = None
    if reply_to and reply_to.get("sender_id"):
        cand = room.get_player(reply_to["sender_id"])
        if cand and cand.is_bot and cand.alive and (not speaker or cand.id != speaker.id):
            replied_bot = cand

    if speaker is None:
        if isinstance(text, str) and text.startswith("spontaneous_turn:"):
            sid = text.split(":", 1)[1]
            sb = room.get_player(sid)
            responders = [sb] if (sb and sb.is_bot and sb.alive) else []
            text = "(Share your thoughts, alibi, or react naturally to the meeting so far.)"
        else:
            rep = room.get_player(m.get("reporter_id"))
            responders = [rep] if (rep and rep.is_bot and rep.alive) else []
    elif replied_bot is not None:
        # User explicitly clicked Reply on this bot -> ONLY this bot answers directly!
        responders = [replied_bot]
    else:
        responders = _select_responder_bots(room, speaker, text, max_bots=2)

    if not responders:
        return

    m["llm_busy"] = True
    req_seq = m.get("llm_req_seq", 0) + 1
    m["llm_req_seq"] = req_seq
    cur_lock = m.get("typing_lock")
    # Preempt low-priority chatter so the bot answering YOU starts typing immediately!
    if (not cur_lock) or cur_lock.get("priority", 0) < 3 or speaker is None:
        m["typing_lock"] = {
            "bot_id": responders[0].id,
            "bot_name": responders[0].name,
            "color": responders[0].color,
            "started_at": now,
            "ready_at": now + 8.5,
            "text": "",
            "priority": 3,
            "llm_pending": True,
        }

    async def _run():
        try:
            await broadcast_amongus_pos(room)
            replies = await generate_llm_meeting_replies(room, speaker, text, target_bots=responders, reply_to=reply_to)
            if room.phase != "meeting" or room.meeting is not m or m.get("llm_req_seq") != req_seq:
                return
            if replies:
                queue_llm_replies(room, replies, room.now(), priority=3)
                await broadcast_amongus(room)
            else:
                # Seamless zero-gap fallback to built-in smart deduction if LLM returned empty/errored!
                if m.get("typing_lock") and m["typing_lock"].get("llm_pending"):
                    m["typing_lock"] = None
                if speaker is not None:
                    on_chat_message(room, speaker, text, room.now(), reply_to=reply_to)
                elif responders:
                    rb = responders[0]
                    fb_line = _compose_bot_remark(room, rb, room.now())
                    if fb_line:
                        dur = _typing_duration_50wpm(fb_line, is_direct=False)
                        m["typing_lock"] = {
                            "bot_id": rb.id, "bot_name": rb.name, "color": rb.color,
                            "started_at": room.now(), "ready_at": room.now() + dur,
                            "text": fb_line, "priority": 3, "llm_pending": False,
                        }
                await broadcast_amongus(room)
        except Exception as exc:
            print(f"[amongus llm task error]: {exc}")
            if room.phase == "meeting" and room.meeting is m:
                if m.get("typing_lock") and m["typing_lock"].get("llm_pending"):
                    m["typing_lock"] = None
                if speaker is not None:
                    on_chat_message(room, speaker, text, room.now())
        finally:
            if m.get("llm_req_seq") == req_seq:
                m["llm_busy"] = False

    try:
        asyncio.get_running_loop().create_task(_run())
    except RuntimeError:
        m["llm_busy"] = False
        if speaker is not None:
            on_chat_message(room, speaker, text, now)


async def api_amongus_ai_status(request):
    from server.amongus_llm import get_server_ai_capabilities
    return JSONResponse(get_server_ai_capabilities())


async def api_amongus_test_ai(request):
    from server.amongus_llm import test_llm_connection
    try:
        body = await request.json()
    except Exception:
        body = {}
    res = await test_llm_connection(
        provider=str(body.get("provider", "auto")),
        api_key=str(body.get("api_key", "")),
        model=str(body.get("model", "")),
        ollama_url=str(body.get("ollama_url", "")),
    )
    return JSONResponse(res)


async def ws_amongus_endpoint(ws: WebSocket):
    await ws.accept()
    sender = _get_manhunt_sender(ws)
    room: AmongUsRoom | None = None
    player_id: str | None = None

    def send_err(msg: str):
        sender.send_reliable(json.dumps({"type": "error", "message": msg}))

    try:
        while True:
            raw = await ws.receive_text()
            try:
                data = json.loads(raw)
            except Exception:
                continue
            action = data.get("action")

            if action == "ping":
                if room and room.phase in ("intro", "playing", "meeting", "ejecting"):
                    _ensure_amongus_loop(room)
                sender.send_reliable(json.dumps({"type": "pong"}))
                continue

            if action == "sync_state":
                if room and player_id:
                    sender.send_reliable(json.dumps(room.snapshot_for(player_id, include_map=False)))
                continue

            if action == "rejoin_room":
                code = str(data.get("code", "")).strip().upper()
                pid = str(data.get("player_id", "")).strip()
                target = AMONGUS_ROOMS.get(code)
                if not target or not target.get_player(pid):
                    send_err("Room expired.")
                    continue
                room = target
                player_id = pid
                _cancel_amongus_cleanup(code)
                old_ws = AMONGUS_CONNS.setdefault(code, {}).get(player_id)
                if old_ws and old_ws is not ws:
                    _stop_manhunt_sender(old_ws)
                AMONGUS_CONNS[code][player_id] = ws
                if room.phase in ("intro", "playing", "meeting", "ejecting"):
                    _ensure_amongus_loop(room)
                sender.send_reliable(json.dumps(room.snapshot_for(player_id, include_map=True)))
                continue

            if action == "create_room":
                code = gen_amongus_code(set(AMONGUS_ROOMS.keys()))
                room = AmongUsRoom(code=code, host_id="")
                room._on_chat_hook = _schedule_amongus_chat_translation
                room._on_meeting_llm_hook = _schedule_amongus_llm_reply
                if isinstance(data.get("config"), dict):
                    room.configure(data["config"])
                p = room.add_player(str(data.get("name", "Wreavo")), color=data.get("color"))
                player_id = p.id
                AMONGUS_ROOMS[code] = room
                AMONGUS_CONNS[code] = {player_id: ws}
                if data.get("auto_start"):
                    err = room.start_match()
                    if err:
                        send_err(err)
                    else:
                        _ensure_amongus_loop(room)
                await broadcast_amongus(room, include_map=True)
                continue

            if action == "join_room":
                code = str(data.get("code", "")).strip().upper()
                target = AMONGUS_ROOMS.get(code)
                if not target:
                    send_err(f"Room '{code}' not found.")
                    continue
                if target.phase != "lobby":
                    send_err("Match already in progress.")
                    continue
                p = target.add_player(str(data.get("name", "Crewmate")), color=data.get("color"))
                if not p:
                    send_err("Room is full (max 10 players).")
                    continue
                room = target
                player_id = p.id
                _cancel_amongus_cleanup(code)
                AMONGUS_CONNS.setdefault(code, {})[player_id] = ws
                sender.send_reliable(json.dumps(room.snapshot_for(player_id, include_map=True)))
                await broadcast_amongus(room)
                continue

            if not room or not player_id:
                send_err("Create or join a room first.")
                continue

            if action == "move":
                if room.phase in ("intro", "playing", "meeting", "ejecting"):
                    _ensure_amongus_loop(room)
                room.handle_human_move(player_id, data)
                continue

            if action == "leave_room":
                conns = AMONGUS_CONNS.get(room.code, {})
                if conns.get(player_id) is ws:
                    conns.pop(player_id, None)
                room.remove_player(player_id)
                player_id = None
                if not conns:
                    _cancel_amongus_cleanup(room.code)
                    if room._loop_task and not room._loop_task.done():
                        room._loop_task.cancel()
                    AMONGUS_ROOMS.pop(room.code, None)
                    AMONGUS_CONNS.pop(room.code, None)
                else:
                    await broadcast_amongus(room)
                room = None
                continue

            err = None
            me = room.get_player(player_id)
            if action == "configure":
                if player_id != room.host_id:
                    err = "Only host can change match settings."
                else:
                    err = room.configure(data)
            elif action == "set_color":
                err = room.set_color(player_id, str(data.get("color", "")))
            elif action == "set_lang":
                room.config["lang"] = "zh" if data.get("lang") == "zh" else "en"
            elif action == "start_match":
                if player_id != room.host_id:
                    err = "Only host can launch The Skeld."
                else:
                    err = room.start_match()
                    if not err:
                        _ensure_amongus_loop(room)
            elif action == "return_lobby":
                if room._loop_task and not room._loop_task.done():
                    room._loop_task.cancel()
                room._loop_task = None
                room.return_to_lobby()
            elif action == "complete_task":
                err = room.complete_task_step(player_id, int(data.get("task_idx", -1)))
            elif action == "visual_task":
                room.set_visual_task(player_id, data.get("active"))
            elif action == "set_cams":
                if me:
                    me.watching_cams = bool(data.get("active")) and me.alive
            elif action == "kill":
                err = room.attempt_kill(player_id, data.get("target_id"))
            elif action == "vent":
                err = room.handle_vent(player_id, str(data.get("op", "")), data.get("vent_id"))
            elif action == "shapeshift":
                if me:
                    err = room.trigger_shapeshift(me, data.get("target_id"), room.now())
            elif action == "sabotage":
                if me:
                    err = room.trigger_sabotage(me, str(data.get("kind", "")), room.now())
            elif action == "close_doors":
                if me:
                    err = room.trigger_close_doors(me, str(data.get("room", "")), room.now())
            elif action == "fix_sabotage":
                if me:
                    err = room.fix_sabotage_station(me, str(data.get("station_id", "")), data)
            elif action == "report":
                err = room.attempt_report_or_emergency(player_id, emergency=False)
            elif action == "emergency":
                err = room.attempt_report_or_emergency(player_id, emergency=True)
            elif action == "chat":
                if me:
                    rt_id = data.get("reply_to_id")
                    rt_id_int = int(rt_id) if isinstance(rt_id, (int, float)) or (isinstance(rt_id, str) and rt_id.isdigit()) else None
                    err = room.post_chat(
                        me,
                        str(data.get("text", "")),
                        reply_to_id=rt_id_int,
                        reply_to_bot_id=str(data.get("reply_to_bot_id") or "").strip() or None,
                    )
            elif action == "vote":
                if me:
                    err = room.cast_vote(me, str(data.get("target_id", "skip")))

            if err:
                send_err(err)
            else:
                await broadcast_amongus(room)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        print(f"[ws_amongus error]: {exc}")
    finally:
        _stop_manhunt_sender(ws)
        MANHUNT_WS_LOCKS.pop(id(ws), None)
        if room and player_id:
            conns = AMONGUS_CONNS.get(room.code, {})
            if conns.get(player_id) is ws:
                conns.pop(player_id, None)
                if not conns:
                    # Keep room alive for 3 full minutes so Wi-Fi flickers reconnect with zero progress lost!
                    _schedule_amongus_cleanup(room.code, 180.0)


class NoCacheMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        if request.url.path in ("/", "/sanguosha", "/manhunt", "/soccer", "/soccer/", "/duel", "/bladeball", "/kitchen", "/amongus", "/bus") or (request.url.path.startswith("/static/") and not request.url.path.endswith(".jpg")):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
            response.headers["Pragma"] = "no-cache"
            response.headers["Expires"] = "0"
        return response


app = Starlette(
    routes=[
        Route("/", landing_page),
        Route("/sanguosha", sanguosha_app),
        Route("/manhunt", manhunt_app),
        Route("/soccer", soccer_app),
        Route("/soccer/", soccer_app),
        Route("/duel", duel_app),
        Route("/bladeball", bladeball_app),
        Route("/kitchen", kitchen_app),
        Route("/amongus", amongus_app),
        Route("/bus", bus_app),
        Route("/api/server-info", server_info),
        Route("/api/amongus/ai-status", api_amongus_ai_status, methods=["GET"]),
        Route("/api/amongus/test-ai", api_amongus_test_ai, methods=["POST"]),
        Route("/api/player-photo/{roster_id}", player_photo),
        Route("/api/auth/register", api_register, methods=["POST"]),
        Route("/api/auth/login", api_login, methods=["POST"]),
        Route("/api/auth/me", api_me, methods=["GET"]),
        Route("/api/auth/avatar", api_update_avatar, methods=["POST"]),
        Route("/api/friends", api_friends_list, methods=["GET"]),
        Route("/api/friends/request", api_friend_request, methods=["POST"]),
        Route("/api/friends/respond", api_friend_respond, methods=["POST"]),
        Route("/api/friends/remove", api_friend_remove, methods=["POST"]),
        Route("/api/invite", api_invite_friend, methods=["POST"]),
        Route("/api/leaderboard", api_leaderboard, methods=["GET"]),
        WebSocketRoute("/ws/user", ws_user_endpoint),
        WebSocketRoute("/ws", ws_endpoint),
        WebSocketRoute("/ws/manhunt", ws_manhunt_endpoint),
        WebSocketRoute("/ws/duel", ws_duel_endpoint),
        WebSocketRoute("/ws/kitchen", ws_kitchen_endpoint),
        WebSocketRoute("/ws/amongus", ws_amongus_endpoint),
        Mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static"),
    ]
)
app.add_middleware(NoCacheMiddleware)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    lan = get_lan_ip()
    print("=" * 56)
    print("  SANGUOSHA (三国杀) Auction Server Running!")
    print(f"  This PC:       http://localhost:{port}")
    print(f"  Phones (WiFi): http://{lan}:{port}")
    print("=" * 56)
    uvicorn.run(app, host="0.0.0.0", port=port, log_level="warning")
