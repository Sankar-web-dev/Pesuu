import json
from typing import Any, List, Set

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.entities import BlockedUser, User
from app.schemas.auth import UserPublicProfile, UserSelfResponse


def safe_json_loads(raw: str | None, default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except (ValueError, TypeError):
        return default


def safe_json_dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def to_user_public(user: User) -> UserPublicProfile:
    return UserPublicProfile(
        id=user.id,
        full_name=user.full_name,
        username=user.username,
        avatar_url=user.avatar_url or "avatar_1",
        proficiency_level=user.proficiency_level,
    )


def to_user_self(user: User) -> UserSelfResponse:
    goals = safe_json_loads(user.communication_goals, [])
    topics = safe_json_loads(user.preferred_topics, [])
    profile_completed = bool(user.proficiency_level and len(goals) > 0)
    return UserSelfResponse(
        id=user.id,
        full_name=user.full_name,
        username=user.username,
        email=user.email,
        avatar_url=user.avatar_url or "avatar_1",
        proficiency_level=user.proficiency_level,
        native_language=user.native_language,
        communication_goals=goals,
        preferred_topics=topics,
        timezone=user.timezone,
        daily_goal_minutes=user.daily_goal_minutes,
        weekly_goal_sessions=user.weekly_goal_sessions,
        daily_reminder_enabled=user.daily_reminder_enabled,
        daily_reminder_time=user.daily_reminder_time,
        is_active=user.is_active,
        profile_completed=profile_completed,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


def get_blocked_peer_ids(db: Session, user_id: str) -> Set[str]:
    """Return all user IDs that user_id has blocked OR who have blocked user_id."""
    rows: List[BlockedUser] = list(
        db.scalars(
            select(BlockedUser).where(
                or_(BlockedUser.blocker_id == user_id, BlockedUser.blocked_user_id == user_id)
            )
        ).all()
    )
    peers: Set[str] = set()
    for row in rows:
        if row.blocker_id == user_id:
            peers.add(row.blocked_user_id)
        else:
            peers.add(row.blocker_id)
    return peers
