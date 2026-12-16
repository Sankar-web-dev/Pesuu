from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import (
    AudioRecording,
    CallSession,
    ConversationRequest,
    FeedbackReport,
    User,
    UserAchievement,
)
from app.repositories.helpers import safe_json_dumps, safe_json_loads, to_user_self
from app.schemas.auth import (
    UserDataExportResponse,
    UserSelfResponse,
    UserStatsResponse,
    UserUpdateRequest,
)
from app.services.auth_service import get_current_user
from app.services.progress_service import get_progress_overview

router = APIRouter(prefix="/api/users", tags=["Users"])


@router.get("/me", response_model=UserSelfResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return to_user_self(current_user)


@router.patch("/me", response_model=UserSelfResponse)
def update_me(
    payload: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.username is not None:
        uname = payload.username.strip().lower()
        existing = db.scalar(select(User).where(User.username == uname, User.id != current_user.id))
        if existing:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username is already taken.")
        current_user.username = uname

    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.avatar_url is not None:
        current_user.avatar_url = payload.avatar_url
    if payload.proficiency_level is not None:
        current_user.proficiency_level = payload.proficiency_level
    if payload.native_language is not None:
        current_user.native_language = payload.native_language.strip() or None
    if payload.communication_goals is not None:
        current_user.communication_goals = safe_json_dumps(payload.communication_goals)
    if payload.preferred_topics is not None:
        current_user.preferred_topics = safe_json_dumps(payload.preferred_topics)
    if payload.timezone is not None:
        current_user.timezone = payload.timezone.strip() or "UTC"
    if payload.daily_goal_minutes is not None:
        current_user.daily_goal_minutes = payload.daily_goal_minutes
    if payload.weekly_goal_sessions is not None:
        current_user.weekly_goal_sessions = payload.weekly_goal_sessions
    if payload.daily_reminder_enabled is not None:
        current_user.daily_reminder_enabled = payload.daily_reminder_enabled
    if payload.daily_reminder_time is not None:
        current_user.daily_reminder_time = payload.daily_reminder_time

    db.commit()
    db.refresh(current_user)
    return to_user_self(current_user)


@router.get("/me/statistics", response_model=UserStatsResponse)
def get_my_statistics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    overview = get_progress_overview(db, current_user)
    return UserStatsResponse(
        today_practice_minutes=overview.today_practice_minutes,
        total_conversations=overview.total_conversations,
        total_practice_minutes=overview.total_practice_minutes,
        total_speaking_minutes=overview.total_speaking_minutes,
        average_score=overview.average_score,
        current_streak_days=overview.current_streak_days,
        longest_streak_days=overview.longest_streak_days,
    )


@router.get("/me/export", response_model=UserDataExportResponse)
def export_my_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    convs = list(
        db.scalars(
            select(ConversationRequest).where(
                or_(
                    ConversationRequest.creator_id == current_user.id,
                    ConversationRequest.accepted_by_id == current_user.id,
                )
            )
        ).all()
    )
    reports = list(
        db.scalars(select(FeedbackReport).where(FeedbackReport.user_id == current_user.id)).all()
    )
    achievements = list(
        db.scalars(select(UserAchievement).where(UserAchievement.user_id == current_user.id)).all()
    )

    return UserDataExportResponse(
        exported_at=datetime.now(timezone.utc),
        user=to_user_self(current_user),
        conversations=[
            {
                "id": c.id,
                "title": c.title,
                "topic": c.topic,
                "preferred_level": c.preferred_level,
                "scheduled_at": c.scheduled_at.isoformat(),
                "status": c.status,
            }
            for c in convs
        ],
        feedback_reports=[
            {
                "id": r.id,
                "session_id": r.session_id,
                "overall_score": r.overall_score,
                "processing_status": r.processing_status,
                "metrics": safe_json_loads(r.metrics_json, {}),
                "scores": safe_json_loads(r.scores_json, {}),
                "feedback": safe_json_loads(r.feedback_json, {}),
                "created_at": r.created_at.isoformat(),
            }
            for r in reports
        ],
        achievements=[
            {
                "type": a.achievement_type,
                "unlocked_at": a.unlocked_at.isoformat(),
            }
            for a in achievements
        ],
    )


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Clean up any user audio recording files on disk before cascading DB deletion
    recordings = list(
        db.scalars(select(AudioRecording).where(AudioRecording.user_id == current_user.id)).all()
    )
    for rec in recordings:
        p = Path(rec.private_file_path)
        try:
            if p.exists():
                p.unlink()
        except Exception:
            pass

    # Cancel any open/confirmed conversations created by or accepted by the user
    open_or_confirmed = list(
        db.scalars(
            select(ConversationRequest).where(
                or_(
                    ConversationRequest.creator_id == current_user.id,
                    ConversationRequest.accepted_by_id == current_user.id,
                ),
                ConversationRequest.status.in_(["OPEN", "CONFIRMED", "WAITING"]),
            )
        ).all()
    )
    for conv in open_or_confirmed:
        if conv.accepted_by_id == current_user.id and conv.creator_id != current_user.id:
            conv.accepted_by_id = None
            conv.accepted_at = None
            conv.status = "CANCELLED"

    # Also remove sessions where user participated so no orphaned personal session refs remain
    sessions = list(
        db.scalars(
            select(CallSession).where(
                or_(
                    CallSession.participant_a_id == current_user.id,
                    CallSession.participant_b_id == current_user.id,
                )
            )
        ).all()
    )
    for sess in sessions:
        db.delete(sess)

    db.delete(current_user)
    db.commit()
