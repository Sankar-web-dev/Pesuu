from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import User
from app.schemas.progress import (
    AchievementsResponse,
    PracticeCalendarResponse,
    ProgressHistoryResponse,
    ProgressOverviewResponse,
)
from app.services.auth_service import get_current_user
from app.services.progress_service import (
    get_achievements_for_user,
    get_practice_calendar,
    get_progress_history,
    get_progress_overview,
)

router = APIRouter(prefix="/api/progress", tags=["Progress & Gamification"])


@router.get("/overview", response_model=ProgressOverviewResponse)
def progress_overview(
    range_days: Optional[int] = Query(None, ge=1, le=3650),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_progress_overview(db, current_user, range_days=range_days)


@router.get("/history", response_model=ProgressHistoryResponse)
def progress_history(
    range_days: Optional[int] = Query(None, ge=1, le=3650),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_progress_history(db, current_user, range_days=range_days)


@router.get("/calendar", response_model=PracticeCalendarResponse)
def progress_calendar(
    year: int = Query(default_factory=lambda: datetime.now(timezone.utc).year, ge=2020, le=2100),
    month: int = Query(default_factory=lambda: datetime.now(timezone.utc).month, ge=1, le=12),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_practice_calendar(db, current_user, year=year, month=month)


@router.get("/achievements", response_model=AchievementsResponse)
def progress_achievements(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_achievements_for_user(db, current_user)
