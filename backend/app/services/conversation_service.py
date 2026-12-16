from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Set

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import CallSession, ConversationRequest, User
from app.repositories.helpers import get_blocked_peer_ids, to_user_public
from app.schemas.conversation import (
    AcceptResponse,
    ConversationCreateRequest,
    ConversationListResponse,
    ConversationResponse,
    ConversationUpdateRequest,
    JoinResponse,
)
from app.services.notification_service import create_notification, dispatch_push_in_background

VALID_TRANSITIONS: Dict[str, Set[str]] = {
    "OPEN": {"CONFIRMED", "CANCELLED", "NO_SHOW"},
    "CONFIRMED": {"WAITING", "CANCELLED", "NO_SHOW"},
    "WAITING": {"IN_PROGRESS", "CANCELLED", "NO_SHOW", "ENDED_EARLY", "FAILED"},
    "IN_PROGRESS": {"COMPLETED", "ENDED_EARLY", "FAILED"},
    "COMPLETED": set(),
    "ENDED_EARLY": set(),
    "CANCELLED": set(),
    "NO_SHOW": set(),
    "FAILED": set(),
}

ACTIVE_SCHEDULE_STATUSES = {"OPEN", "CONFIRMED", "WAITING", "IN_PROGRESS"}
CONFIRMED_OVERLAP_STATUSES = {"CONFIRMED", "WAITING", "IN_PROGRESS"}


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def assert_valid_transition(current_status: str, next_status: str) -> None:
    if next_status == current_status:
        return
    allowed = VALID_TRANSITIONS.get(current_status, set())
    if next_status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Invalid conversation state transition: {current_status} -> {next_status}",
        )


def to_conversation_response(db: Session, conv: ConversationRequest) -> ConversationResponse:
    creator = conv.creator or db.get(User, conv.creator_id)
    acceptor = conv.accepted_by or (db.get(User, conv.accepted_by_id) if conv.accepted_by_id else None)
    session = conv.call_session or db.scalar(
        select(CallSession).where(CallSession.conversation_request_id == conv.id)
    )
    return ConversationResponse(
        id=conv.id,
        creator_id=conv.creator_id,
        accepted_by_id=conv.accepted_by_id,
        creator=to_user_public(creator),
        accepted_by=to_user_public(acceptor) if acceptor else None,
        title=conv.title,
        description=conv.description,
        topic=conv.topic,
        preferred_level=conv.preferred_level,
        scheduled_at=ensure_utc(conv.scheduled_at),
        duration_seconds=conv.duration_seconds,
        status=conv.status,
        accepted_at=ensure_utc(conv.accepted_at) if conv.accepted_at else None,
        session_id=session.id if session else None,
        created_at=ensure_utc(conv.created_at),
        updated_at=ensure_utc(conv.updated_at),
    )


def _has_overlapping_confirmed_schedule(
    db: Session,
    user_id: str,
    scheduled_at: datetime,
    duration_seconds: int,
    exclude_conv_id: Optional[str] = None,
) -> bool:
    start = ensure_utc(scheduled_at)
    end = start + timedelta(seconds=duration_seconds)

    query = select(ConversationRequest).where(
        or_(ConversationRequest.creator_id == user_id, ConversationRequest.accepted_by_id == user_id),
        ConversationRequest.status.in_(CONFIRMED_OVERLAP_STATUSES),
    )
    if exclude_conv_id:
        query = query.where(ConversationRequest.id != exclude_conv_id)

    existing = db.scalars(query).all()
    for item in existing:
        item_start = ensure_utc(item.scheduled_at)
        item_end = item_start + timedelta(seconds=item.duration_seconds)
        if start < item_end and end > item_start:
            return True
    return False


def create_conversation(
    db: Session, creator: User, payload: ConversationCreateRequest
) -> ConversationResponse:
    now = datetime.now(timezone.utc)
    scheduled_utc = ensure_utc(payload.scheduled_at)
    if scheduled_utc <= now + timedelta(seconds=30):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Conversation must be scheduled in the future.",
        )

    if _has_overlapping_confirmed_schedule(db, creator.id, scheduled_utc, payload.duration_seconds):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a confirmed conversation overlapping this time slot.",
        )

    conv = ConversationRequest(
        creator_id=creator.id,
        title=payload.title,
        description=payload.description.strip() if payload.description else None,
        topic=payload.topic,
        preferred_level=payload.preferred_level,
        scheduled_at=scheduled_utc,
        duration_seconds=min(payload.duration_seconds, 600),
        status="OPEN",
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return to_conversation_response(db, conv)


def list_public_conversations(
    db: Session,
    current_user: User,
    date_filter: Optional[str] = None,
    level: Optional[str] = None,
    topic: Optional[str] = None,
    page: int = 1,
    page_size: int = 20,
) -> ConversationListResponse:
    now = datetime.now(timezone.utc)
    blocked_ids = get_blocked_peer_ids(db, current_user.id)

    conditions = [
        ConversationRequest.status == "OPEN",
        ConversationRequest.scheduled_at >= now - timedelta(minutes=1),
        ConversationRequest.creator_id != current_user.id,
    ]
    if blocked_ids:
        conditions.append(ConversationRequest.creator_id.notin_(blocked_ids))
    if level:
        conditions.append(ConversationRequest.preferred_level == level)
    if topic:
        conditions.append(ConversationRequest.topic == topic)

    if date_filter == "today":
        day_end = now.replace(hour=23, minute=59, second=59, microsecond=999999)
        conditions.append(ConversationRequest.scheduled_at <= day_end)
    elif date_filter == "tomorrow":
        tmr_start = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
        tmr_end = tmr_start + timedelta(days=1)
        conditions.append(ConversationRequest.scheduled_at >= tmr_start)
        conditions.append(ConversationRequest.scheduled_at < tmr_end)

    all_rows = list(
        db.scalars(
            select(ConversationRequest)
            .where(and_(*conditions))
            .order_by(ConversationRequest.scheduled_at.asc())
        ).all()
    )
    total = len(all_rows)
    offset = (page - 1) * page_size
    sliced = all_rows[offset : offset + page_size]
    return ConversationListResponse(
        items=[to_conversation_response(db, c) for c in sliced],
        total=total,
        page=page,
        page_size=page_size,
    )


def list_upcoming_conversations(db: Session, current_user: User) -> List[ConversationResponse]:
    rows = db.scalars(
        select(ConversationRequest)
        .where(
            or_(
                ConversationRequest.creator_id == current_user.id,
                ConversationRequest.accepted_by_id == current_user.id,
            ),
            ConversationRequest.status.in_(ACTIVE_SCHEDULE_STATUSES),
        )
        .order_by(ConversationRequest.scheduled_at.asc())
    ).all()
    return [to_conversation_response(db, c) for c in rows]


def list_history_conversations(
    db: Session, current_user: User, page: int = 1, page_size: int = 20
) -> ConversationListResponse:
    terminal_statuses = {"COMPLETED", "ENDED_EARLY", "CANCELLED", "NO_SHOW", "FAILED"}
    rows = list(
        db.scalars(
            select(ConversationRequest)
            .where(
                or_(
                    ConversationRequest.creator_id == current_user.id,
                    ConversationRequest.accepted_by_id == current_user.id,
                ),
                ConversationRequest.status.in_(terminal_statuses),
            )
            .order_by(ConversationRequest.scheduled_at.desc())
        ).all()
    )
    total = len(rows)
    offset = (page - 1) * page_size
    return ConversationListResponse(
        items=[to_conversation_response(db, c) for c in rows[offset : offset + page_size]],
        total=total,
        page=page,
        page_size=page_size,
    )


def get_conversation_for_user(
    db: Session, conversation_id: str, current_user: User
) -> ConversationRequest:
    conv = db.get(ConversationRequest, conversation_id)
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")

    is_participant = conv.creator_id == current_user.id or conv.accepted_by_id == current_user.id
    if conv.status != "OPEN" and not is_participant:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    if conv.status == "OPEN" and conv.creator_id != current_user.id:
        if conv.creator_id in get_blocked_peer_ids(db, current_user.id):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Conversation unavailable.")

    return conv


def update_conversation(
    db: Session, conversation_id: str, current_user: User, payload: ConversationUpdateRequest
) -> ConversationResponse:
    conv = db.get(ConversationRequest, conversation_id)
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    if conv.creator_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the creator can edit this conversation request.",
        )
    if conv.status != "OPEN":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only open conversation requests can be edited before acceptance.",
        )

    new_scheduled = ensure_utc(payload.scheduled_at) if payload.scheduled_at else ensure_utc(conv.scheduled_at)
    new_duration = payload.duration_seconds or conv.duration_seconds
    if new_scheduled <= datetime.now(timezone.utc) + timedelta(seconds=30):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Conversation must be scheduled in the future.",
        )
    if _has_overlapping_confirmed_schedule(
        db, current_user.id, new_scheduled, new_duration, exclude_conv_id=conv.id
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Overlaps an existing confirmed conversation.",
        )

    if payload.title is not None:
        conv.title = payload.title.strip()
    if payload.description is not None:
        conv.description = payload.description.strip()
    if payload.topic is not None:
        conv.topic = payload.topic.strip()
    if payload.preferred_level is not None:
        conv.preferred_level = payload.preferred_level
    if payload.scheduled_at is not None:
        conv.scheduled_at = new_scheduled
    if payload.duration_seconds is not None:
        conv.duration_seconds = min(payload.duration_seconds, 600)

    db.commit()
    db.refresh(conv)
    return to_conversation_response(db, conv)


def accept_conversation(
    db: Session, conversation_id: str, acceptor: User
) -> AcceptResponse:
    conv = db.get(ConversationRequest, conversation_id)
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    if conv.creator_id == acceptor.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot accept your own conversation request.",
        )
    if conv.creator_id in get_blocked_peer_ids(db, acceptor.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot accept a request from a blocked user.",
        )
    if ensure_utc(conv.scheduled_at) <= datetime.now(timezone.utc) - timedelta(minutes=5):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This conversation request has already expired.",
        )
    if _has_overlapping_confirmed_schedule(
        db, acceptor.id, ensure_utc(conv.scheduled_at), conv.duration_seconds, exclude_conv_id=conv.id
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a confirmed conversation overlapping this time.",
        )

    now = datetime.now(timezone.utc)
    # Atomic conditional update prevents concurrent double-acceptance
    result = db.execute(
        update(ConversationRequest)
        .where(
            ConversationRequest.id == conversation_id,
            ConversationRequest.status == "OPEN",
            ConversationRequest.accepted_by_id.is_(None),
            ConversationRequest.creator_id != acceptor.id,
        )
        .values(
            accepted_by_id=acceptor.id,
            status="CONFIRMED",
            accepted_at=now,
            updated_at=now,
        )
    )
    if result.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This conversation request was already accepted or is no longer open.",
        )

    session = CallSession(
        conversation_request_id=conversation_id,
        participant_a_id=conv.creator_id,
        participant_b_id=acceptor.id,
        status="WAITING",
    )
    db.add(session)
    db.flush()

    title = "Conversation Request Accepted"
    message = f"{acceptor.full_name} accepted your request: {conv.title}"
    create_notification(
        db,
        user_id=conv.creator_id,
        title=title,
        message=message,
        notif_type="request_accepted",
        reference_id=conversation_id,
    )
    db.commit()
    db.expire_all()
    updated_conv = db.get(ConversationRequest, conversation_id)

    dispatch_push_in_background(
        db,
        user_id=conv.creator_id,
        title=title,
        body=message,
        notif_type="request_accepted",
        reference_id=conversation_id,
    )

    return AcceptResponse(
        conversation=to_conversation_response(db, updated_conv),
        session_id=session.id,
    )


def cancel_conversation(
    db: Session, conversation_id: str, current_user: User
) -> ConversationResponse:
    conv = db.get(ConversationRequest, conversation_id)
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    if conv.creator_id != current_user.id and conv.accepted_by_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if conv.status not in {"OPEN", "CONFIRMED", "WAITING"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot cancel conversation in status {conv.status}.",
        )

    assert_valid_transition(conv.status, "CANCELLED")
    conv.status = "CANCELLED"

    session = db.scalar(
        select(CallSession).where(CallSession.conversation_request_id == conv.id)
    )
    if session and session.status in {"WAITING"}:
        session.status = "CANCELLED"
        session.end_reason = "cancelled"
        session.ended_by_id = current_user.id
        session.ended_at = datetime.now(timezone.utc)

    other_user_id = (
        conv.accepted_by_id if current_user.id == conv.creator_id else conv.creator_id
    )
    if other_user_id:
        title = "Conversation Cancelled"
        message = f"{current_user.full_name} cancelled '{conv.title}'."
        create_notification(
            db,
            user_id=other_user_id,
            title=title,
            message=message,
            notif_type="conversation_cancelled",
            reference_id=conv.id,
        )
        dispatch_push_in_background(
            db,
            user_id=other_user_id,
            title=title,
            body=message,
            notif_type="conversation_cancelled",
            reference_id=conv.id,
        )

    db.commit()
    db.refresh(conv)
    return to_conversation_response(db, conv)


def join_conversation(
    db: Session, conversation_id: str, current_user: User
) -> JoinResponse:
    settings = get_settings()
    conv = db.get(ConversationRequest, conversation_id)
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    if conv.creator_id != current_user.id and conv.accepted_by_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if conv.status not in {"CONFIRMED", "WAITING", "IN_PROGRESS"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Conversation cannot be joined when status is {conv.status}.",
        )

    now = datetime.now(timezone.utc)
    scheduled_utc = ensure_utc(conv.scheduled_at)
    # Allow entering waiting room starting 10 minutes before scheduled time
    earliest_join = scheduled_utc - timedelta(minutes=10)
    latest_join = scheduled_utc + timedelta(seconds=settings.CALL_JOIN_GRACE_SECONDS + conv.duration_seconds)
    if now < earliest_join:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You can join the waiting room up to 10 minutes before the scheduled start time.",
        )
    if now > latest_join and conv.status != "IN_PROGRESS":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The join grace period for this conversation has expired.",
        )

    session = db.scalar(select(CallSession).where(CallSession.conversation_request_id == conv.id))
    if not session:
        session = CallSession(
            conversation_request_id=conv.id,
            participant_a_id=conv.creator_id,
            participant_b_id=conv.accepted_by_id,
            status="WAITING",
        )
        db.add(session)
        db.flush()

    if current_user.id == session.participant_a_id and not session.participant_a_joined_at:
        session.participant_a_joined_at = now
    elif current_user.id == session.participant_b_id and not session.participant_b_joined_at:
        session.participant_b_joined_at = now

    if conv.status == "CONFIRMED":
        assert_valid_transition(conv.status, "WAITING")
        conv.status = "WAITING"

    other_user_id = (
        session.participant_b_id
        if current_user.id == session.participant_a_id
        else session.participant_a_id
    )
    if other_user_id:
        create_notification(
            db,
            user_id=other_user_id,
            title="Speaking Partner Joined",
            message=f"{current_user.full_name} is waiting in '{conv.title}'.",
            notif_type="participant_joined",
            reference_id=conv.id,
        )
        dispatch_push_in_background(
            db,
            user_id=other_user_id,
            title="Speaking Partner Joined",
            body=f"{current_user.full_name} is waiting in '{conv.title}'.",
            notif_type="participant_joined",
            reference_id=conv.id,
        )

    db.commit()
    db.refresh(conv)
    db.refresh(session)

    from app.models.entities import RecordingConsent

    consents = db.scalars(
        select(RecordingConsent).where(
            RecordingConsent.session_id == session.id,
            RecordingConsent.withdrawn_at.is_(None),
        )
    ).all()
    consented_ids = {c.user_id for c in consents}
    both_joined = bool(session.participant_a_joined_at and session.participant_b_joined_at)
    both_consented = (
        session.participant_a_id in consented_ids and session.participant_b_id in consented_ids
    )

    return JoinResponse(
        conversation=to_conversation_response(db, conv),
        session_id=session.id,
        session_status=session.status,
        both_joined=both_joined,
        both_consented=both_consented,
        max_duration_seconds=min(conv.duration_seconds, settings.MAX_CALL_DURATION_SECONDS),
    )
