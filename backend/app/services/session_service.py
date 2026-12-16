from datetime import datetime, timezone
from typing import Tuple

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import generate_ephemeral_turn_credentials
from app.models.entities import (
    CallSession,
    ConversationRequest,
    RecordingConsent,
    User,
)
from app.repositories.helpers import to_user_public
from app.schemas.session import (
    ConsentRequest,
    ConsentStatusResponse,
    IceConfigResponse,
    IceServerConfig,
    SessionResponse,
)
from app.webrtc.room_manager import room_manager
from app.websocket.manager import ws_manager


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def get_authorized_session(db: Session, session_id: str, user_id: str) -> Tuple[CallSession, ConversationRequest]:
    session = db.get(CallSession, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call session not found.")
    if user_id not in (session.participant_a_id, session.participant_b_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a participant of this session.")
    conv = db.get(ConversationRequest, session.conversation_request_id)
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    return session, conv


def build_session_response(db: Session, session: CallSession, conv: ConversationRequest) -> SessionResponse:
    settings = get_settings()
    user_a = db.get(User, session.participant_a_id)
    user_b = db.get(User, session.participant_b_id)

    consents = db.scalars(
        select(RecordingConsent).where(
            RecordingConsent.session_id == session.id,
            RecordingConsent.withdrawn_at.is_(None),
        )
    ).all()
    consented_ids = {c.user_id for c in consents}

    max_dur = min(conv.duration_seconds, settings.MAX_CALL_DURATION_SECONDS)
    if session.started_at and session.status == "IN_PROGRESS":
        elapsed = int((datetime.now(timezone.utc) - _ensure_utc(session.started_at)).total_seconds())
        remaining = max(0, max_dur - elapsed)
        elapsed_clamped = min(max_dur, max(0, elapsed))
    else:
        elapsed_clamped = session.duration_seconds
        remaining = 0 if session.ended_at else max_dur

    return SessionResponse(
        id=session.id,
        conversation_request_id=conv.id,
        topic=conv.topic,
        title=conv.title,
        participant_a=to_user_public(user_a),
        participant_b=to_user_public(user_b),
        participant_a_joined=session.participant_a_joined_at is not None,
        participant_b_joined=session.participant_b_joined_at is not None,
        participant_a_consented=session.participant_a_id in consented_ids,
        participant_b_consented=session.participant_b_id in consented_ids,
        started_at=_ensure_utc(session.started_at) if session.started_at else None,
        ended_at=_ensure_utc(session.ended_at) if session.ended_at else None,
        duration_seconds=elapsed_clamped,
        max_duration_seconds=max_dur,
        remaining_seconds=remaining,
        ended_by_id=session.ended_by_id,
        end_reason=session.end_reason,
        status=session.status,
        created_at=_ensure_utc(session.created_at),
    )


def get_ice_config_for_user(user_id: str) -> IceConfigResponse:
    settings = get_settings()
    servers = [IceServerConfig(urls=[settings.STUN_SERVER_URL])]
    turn = generate_ephemeral_turn_credentials(user_id)
    if turn:
        servers.append(
            IceServerConfig(
                urls=turn["urls"],
                username=turn["username"],
                credential=turn["credential"],
            )
        )
    return IceConfigResponse(ice_servers=servers, ttl_seconds=settings.TURN_CREDENTIAL_TTL_SECONDS)


async def record_consent(
    db: Session, session_id: str, current_user: User, payload: ConsentRequest
) -> ConsentStatusResponse:
    session, conv = get_authorized_session(db, session_id, current_user.id)
    if session.status in {"COMPLETED", "ENDED_EARLY", "CANCELLED", "NO_SHOW", "FAILED"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Session is already {session.status}.",
        )

    now = datetime.now(timezone.utc)
    existing = db.scalar(
        select(RecordingConsent).where(
            RecordingConsent.session_id == session.id,
            RecordingConsent.user_id == current_user.id,
        )
    )
    if not payload.accepted:
        return await withdraw_consent(db, session_id, current_user)

    if existing:
        existing.consent_version = payload.consent_version
        existing.consented_at = now
        existing.withdrawn_at = None
    else:
        db.add(
            RecordingConsent(
                session_id=session.id,
                user_id=current_user.id,
                consent_version=payload.consent_version,
                consented_at=now,
            )
        )
    db.commit()

    consents = db.scalars(
        select(RecordingConsent).where(
            RecordingConsent.session_id == session.id,
            RecordingConsent.withdrawn_at.is_(None),
        )
    ).all()
    consented_ids = {c.user_id for c in consents}
    a_ok = session.participant_a_id in consented_ids
    b_ok = session.participant_b_id in consented_ids
    both_ok = a_ok and b_ok

    await ws_manager.broadcast_to_users(
        [session.participant_a_id, session.participant_b_id],
        "consent_updated",
        {
            "session_id": session.id,
            "user_id": current_user.id,
            "participant_a_consented": a_ok,
            "participant_b_consented": b_ok,
            "both_consented": both_ok,
            "withdrawn": False,
        },
    )

    if both_ok and session.participant_a_joined_at and session.participant_b_joined_at:
        await ws_manager.broadcast_to_users(
            [session.participant_a_id, session.participant_b_id],
            "call_ready",
            {
                "session_id": session.id,
                "conversation_id": conv.id,
                "topic": conv.topic,
            },
        )

    return ConsentStatusResponse(
        session_id=session.id,
        participant_a_consented=a_ok,
        participant_b_consented=b_ok,
        both_consented=both_ok,
        withdrawn=False,
        session_status=session.status,
    )


async def withdraw_consent(
    db: Session, session_id: str, current_user: User
) -> ConsentStatusResponse:
    session, conv = get_authorized_session(db, session_id, current_user.id)
    now = datetime.now(timezone.utc)
    existing = db.scalar(
        select(RecordingConsent).where(
            RecordingConsent.session_id == session.id,
            RecordingConsent.user_id == current_user.id,
        )
    )
    if existing:
        existing.withdrawn_at = now
    else:
        db.add(
            RecordingConsent(
                session_id=session.id,
                user_id=current_user.id,
                consent_version="1.0",
                consented_at=now,
                withdrawn_at=now,
            )
        )
    db.commit()

    await ws_manager.broadcast_to_users(
        [session.participant_a_id, session.participant_b_id],
        "consent_updated",
        {
            "session_id": session.id,
            "user_id": current_user.id,
            "both_consented": False,
            "withdrawn": True,
        },
    )

    if session.status in {"WAITING", "IN_PROGRESS"}:
        await room_manager.end_session(
            session.id, ended_by_id=current_user.id, reason="consent_withdrawn"
        )

    db.refresh(session)
    return ConsentStatusResponse(
        session_id=session.id,
        participant_a_consented=False,
        participant_b_consented=False,
        both_consented=False,
        withdrawn=True,
        session_status=session.status,
    )
