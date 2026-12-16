from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel


class ProgressOverviewResponse(BaseModel):
    range_days: Optional[int] = None
    total_conversations: int
    total_practice_minutes: float
    total_speaking_minutes: float
    average_score: Optional[float] = None
    recent_score: Optional[int] = None
    highest_score: Optional[int] = None
    current_streak_days: int
    longest_streak_days: int
    weekly_conversations: int
    weekly_goal_sessions: int
    today_practice_minutes: float
    daily_goal_minutes: int
    daily_challenge: str
    daily_challenge_completed: bool


class ProgressHistoryPoint(BaseModel):
    session_id: str
    report_id: str
    date: datetime
    topic: str
    overall_score: int
    grammar_score: int
    vocabulary_score: int
    fluency_score: int
    sentence_formation_score: int
    practice_minutes: float
    speaking_minutes: float
    filler_word_count: int


class ProgressHistoryResponse(BaseModel):
    items: List[ProgressHistoryPoint]


class CalendarDay(BaseModel):
    date: str
    sessions_count: int
    practice_minutes: float
    average_score: Optional[float] = None


class PracticeCalendarResponse(BaseModel):
    year: int
    month: int
    days: List[CalendarDay]


class AchievementItem(BaseModel):
    type: str
    title: str
    description: str
    unlocked: bool
    unlocked_at: Optional[datetime] = None


class AchievementsResponse(BaseModel):
    items: List[AchievementItem]
    unlocked_count: int
    total_count: int
