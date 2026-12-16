from fastapi import APIRouter, Body, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import User
from app.schemas.session import (
    ConsentRequest,
    ConsentStatusResponse,
    EndCallRequest,
    IceConfigResponse,
    SessionResponse,
)
from app.services.auth_service import get_current_user
from app.services.session_service import (
    build_session_response,
    get_authorized_session,
    get_ice_config_for_user,
    record_consent,
    withdraw_consent,
)
from app.webrtc.room_manager import room_manager

router = APIRouter(prefix="/api/sessions", tags=["Call Sessions"])


@router.get("/{session_id}", response_model=SessionResponse)
def get_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session, conv = get_authorized_session(db, session_id, current_user.id)
    return build_session_response(db, session, conv)


@router.get("/{session_id}/status", response_model=SessionResponse)
def get_session_status(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session, conv = get_authorized_session(db, session_id, current_user.id)
    return build_session_response(db, session, conv)


@router.get("/{session_id}/ice-config", response_model=IceConfigResponse)
def get_ice_config(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_authorized_session(db, session_id, current_user.id)
    return get_ice_config_for_user(current_user.id)


@router.post("/{session_id}/consent", response_model=ConsentStatusResponse)
async def submit_consent(
    session_id: str,
    payload: ConsentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await record_consent(db, session_id, current_user, payload)


@router.post("/{session_id}/withdraw-consent", response_model=ConsentStatusResponse)
async def withdraw_session_consent(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await withdraw_consent(db, session_id, current_user)


@router.post("/{session_id}/end")
async def end_call_session(
    session_id: str,
    payload: EndCallRequest = Body(default_factory=EndCallRequest),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_authorized_session(db, session_id, current_user.id)
    result = await room_manager.end_session(
        session_id=session_id,
        ended_by_id=current_user.id,
        reason=payload.reason or "user_ended",
    )
    return result
