import asyncio
import logging
from collections import defaultdict
from typing import Any, Dict, Optional, Set

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class WebSocketManager:
    """Manages authenticated user WebSocket connections and conversation/session rooms."""

    def __init__(self) -> None:
        self._user_sockets: Dict[str, Set[WebSocket]] = defaultdict(set)
        self._session_users: Dict[str, Set[str]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect(self, user_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._user_sockets[user_id].add(websocket)
        logger.info("WS connected for user %s", user_id)

    async def disconnect(self, user_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            sockets = self._user_sockets.get(user_id)
            if sockets and websocket in sockets:
                sockets.remove(websocket)
                if not sockets:
                    self._user_sockets.pop(user_id, None)
        logger.info("WS disconnected for user %s", user_id)

    async def join_session_room(self, session_id: str, user_id: str) -> None:
        async with self._lock:
            self._session_users[session_id].add(user_id)

    async def leave_session_room(self, session_id: str, user_id: str) -> None:
        async with self._lock:
            users = self._session_users.get(session_id)
            if users and user_id in users:
                users.remove(user_id)
                if not users:
                    self._session_users.pop(session_id, None)

    async def send_to_user(self, user_id: str, event: str, data: Dict[str, Any]) -> None:
        async with self._lock:
            sockets = list(self._user_sockets.get(user_id, set()))
        if not sockets:
            return
        payload = {"event": event, "data": data}
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._user_sockets.get(user_id, set()).discard(ws)

    async def broadcast_to_users(
        self, user_ids: list[str], event: str, data: Dict[str, Any]
    ) -> None:
        for uid in set(user_ids):
            if uid:
                await self.send_to_user(uid, event, data)

    async def broadcast_to_session(
        self,
        session_id: str,
        event: str,
        data: Dict[str, Any],
        exclude_user_id: Optional[str] = None,
    ) -> None:
        async with self._lock:
            users = list(self._session_users.get(session_id, set()))
        for uid in users:
            if exclude_user_id and uid == exclude_user_id:
                continue
            await self.send_to_user(uid, event, data)


ws_manager = WebSocketManager()
