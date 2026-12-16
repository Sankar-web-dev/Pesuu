from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import rate_limit_write
from app.models.entities import User
from app.schemas.conversation import (
    AcceptResponse,
    ConversationCreateRequest,
    ConversationListResponse,
    ConversationResponse,
    ConversationUpdateRequest,
    JoinResponse,
)
from app.services.auth_service import get_current_user
from app.services.conversation_service import (
    accept_conversation,
    cancel_conversation,
    create_conversation,
    get_conversation_for_user,
    join_conversation,
    list_history_conversations,
    list_public_conversations,
    list_upcoming_conversations,
    to_conversation_response,
    update_conversation,
)
from app.websocket.manager import ws_manager

router = APIRouter(prefix="/api/conversations", tags=["Conversations"])


@router.post("", response_model=ConversationResponse, status_code=status.HTTP_201_CREATED)
def create_conv(
    payload: ConversationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_write),
):
    return create_conversation(db, current_user, payload)


@router.get("", response_model=ConversationListResponse)
def explore_conversations(
    date_filter: Optional[str] = Query(None, pattern="^(today|tomorrow|upcoming)$"),
    level: Optional[str] = Query(None, pattern="^(Beginner|Intermediate|Advanced)$"),
    topic: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return list_public_conversations(db, current_user, date_filter, level, topic, page, page_size)


@router.get("/upcoming", response_model=List[ConversationResponse])
def upcoming_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return list_upcoming_conversations(db, current_user)


@router.get("/history", response_model=ConversationListResponse)
def history_conversations(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return list_history_conversations(db, current_user, page, page_size)


@router.get("/{conversation_id}", response_model=ConversationResponse)
def get_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = get_conversation_for_user(db, conversation_id, current_user)
    return to_conversation_response(db, conv)


@router.patch("/{conversation_id}", response_model=ConversationResponse)
def patch_conversation(
    conversation_id: str,
    payload: ConversationUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return update_conversation(db, conversation_id, current_user, payload)


@router.post("/{conversation_id}/accept", response_model=AcceptResponse)
async def accept_conv(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    res = accept_conversation(db, conversation_id, current_user)
    await ws_manager.send_to_user(
        res.conversation.creator_id,
        "request_accepted",
        {
            "conversation_id": res.conversation.id,
            "session_id": res.session_id,
            "accepted_by": res.conversation.accepted_by.model_dump(mode="json")
            if res.conversation.accepted_by
            else None,
        },
    )
    return res


@router.post("/{conversation_id}/cancel", response_model=ConversationResponse)
async def cancel_conv(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    res = cancel_conversation(db, conversation_id, current_user)
    other_id = res.accepted_by_id if current_user.id == res.creator_id else res.creator_id
    if other_id:
        await ws_manager.send_to_user(
            other_id,
            "conversation_cancelled",
            {"conversation_id": res.id, "cancelled_by_id": current_user.id},
        )
    return res


@router.post("/{conversation_id}/join", response_model=JoinResponse)
async def join_conv(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    res = join_conversation(db, conversation_id, current_user)
    other_id = (
        res.conversation.accepted_by_id
        if current_user.id == res.conversation.creator_id
        else res.conversation.creator_id
    )
    if other_id:
        await ws_manager.send_to_user(
            other_id,
            "participant_joined",
            {
                "conversation_id": res.conversation.id,
                "session_id": res.session_id,
                "user_id": current_user.id,
                "both_joined": res.both_joined,
                "both_consented": res.both_consented,
            },
        )
    if res.both_joined and res.both_consented:
        await ws_manager.broadcast_to_users(
            [res.conversation.creator_id, res.conversation.accepted_by_id or ""],
            "call_ready",
            {
                "session_id": res.session_id,
                "conversation_id": res.conversation.id,
                "topic": res.conversation.topic,
            },
        )
    return res
