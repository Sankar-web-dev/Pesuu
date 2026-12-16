import logging
from typing import Optional

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models.entities import CallSession, ConversationRequest, RecordingConsent
from app.services.auth_service import authenticate_access_token
from app.services.session_service import build_session_response
from app.webrtc.room_manager import room_manager
from app.websocket.manager import ws_manager

logger = logging.getLogger(__name__)
router = APIRouter()


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: Optional[str] = Query(default=None),
) -> None:
    auth_token = token
    if not auth_token:
        auth_header = websocket.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            auth_token = auth_header[7:].strip()

    if not auth_token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    with SessionLocal() as db:
        try:
            user = authenticate_access_token(db, auth_token)
            user_id = user.id
        except Exception:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

    await ws_manager.connect(user_id, websocket)
    joined_sessions: set[str] = set()

    try:
        while True:
            payload = await websocket.receive_json()
            event = payload.get("event")
            data = payload.get("data") or {}

            if event == "ping":
                await websocket.send_json({"event": "pong", "data": {}})
                continue

            session_id = data.get("session_id")
            if not session_id:
                await websocket.send_json(
                    {"event": "error", "data": {"message": "session_id is required"}}
                )
                continue

            # Authorize session membership on every session-scoped message
            with SessionLocal() as db:
                session = db.get(CallSession, session_id)
                if not session or user_id not in (session.participant_a_id, session.participant_b_id):
                    await websocket.send_json(
                        {"event": "error", "data": {"message": "Unauthorized session access"}}
                    )
                    continue
                conv = db.get(ConversationRequest, session.conversation_request_id)
                consents = db.scalars(
                    select(RecordingConsent).where(
                        RecordingConsent.session_id == session_id,
                        RecordingConsent.withdrawn_at.is_(None),
                    )
                ).all()
                both_consented = len({c.user_id for c in consents}) >= 2
                participant_a_id = session.participant_a_id
                participant_b_id = session.participant_b_id
                settings = get_settings()
                max_duration = min(
                    conv.duration_seconds if conv else settings.MAX_CALL_DURATION_SECONDS,
                    settings.MAX_CALL_DURATION_SECONDS,
                )
                session_snapshot = build_session_response(db, session, conv).model_dump(mode="json") if conv else {}

            if event == "join_room":
                await ws_manager.join_session_room(session_id, user_id)
                joined_sessions.add(session_id)
                await websocket.send_json({"event": "call_status", "data": session_snapshot})

            elif event == "resync_session":
                await websocket.send_json({"event": "call_status", "data": session_snapshot})

            elif event == "webrtc_offer":
                if not both_consented:
                    await websocket.send_json(
                        {
                            "event": "error",
                            "data": {"message": "Both participants must accept recording consent before starting the call."},
                        }
                    )
                    continue
                room = await room_manager.get_or_create_room(
                    session_id=session_id,
                    participant_a_id=participant_a_id,
                    participant_b_id=participant_b_id,
                    max_duration_seconds=max_duration,
                )
                answer = await room.handle_offer(
                    user_id=user_id,
                    sdp=data["sdp"],
                    sdp_type=data.get("type", "offer"),
                )
                await ws_manager.send_to_user(
                    user_id,
                    "webrtc_answer",
                    {
                        "session_id": session_id,
                        "sdp": answer["sdp"],
                        "type": answer["type"],
                    },
                )

            elif event == "ice_candidate":
                room = room_manager.get_room(session_id)
                if room:
                    await room.handle_ice_candidate(user_id, data)

            elif event == "end_call":
                await room_manager.end_session(
                    session_id=session_id,
                    ended_by_id=user_id,
                    reason=data.get("reason", "user_ended"),
                )

            elif event == "leave_room":
                await ws_manager.leave_session_room(session_id, user_id)
                joined_sessions.discard(session_id)
                await ws_manager.broadcast_to_session(
                    session_id,
                    "participant_left",
                    {"session_id": session_id, "user_id": user_id},
                    exclude_user_id=user_id,
                )

    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.warning("WebSocket loop error for user %s: %s", user_id, exc)
    finally:
        await ws_manager.disconnect(user_id, websocket)
        for sid in joined_sessions:
            await ws_manager.leave_session_room(sid, user_id)
            await ws_manager.broadcast_to_session(
                sid,
                "participant_left",
                {"session_id": sid, "user_id": user_id},
                exclude_user_id=user_id,
            )
