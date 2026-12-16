from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Set, Tuple

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.entities import (
    CallSession,
    ConversationRequest,
    FeedbackReport,
    User,
    UserAchievement,
)
from app.repositories.helpers import safe_json_loads
from app.schemas.progress import (
    AchievementItem,
    AchievementsResponse,
    CalendarDay,
    PracticeCalendarResponse,
    ProgressHistoryPoint,
    ProgressHistoryResponse,
    ProgressOverviewResponse,
)

ACHIEVEMENT_CATALOG = [
    ("FIRST_CONVERSATION", "First Conversation", "Completed your very first English speaking session."),
    ("THREE_DAY_STREAK", "Three-Day Streak", "Practised English speaking three days in a row."),
    ("SEVEN_DAY_STREAK", "Seven-Day Streak", "Kept an active speaking streak for seven consecutive days."),
    ("TEN_CONVERSATIONS", "Ten Conversations", "Completed 10 real-time English practice conversations."),
    ("FIFTY_CONVERSATIONS", "Fifty Conversations", "Completed 50 real-time English practice conversations."),
    ("ONE_HOUR_PRACTICE", "One Hour of Practice", "Accumulated 60 minutes of spoken practice time."),
    ("VOCABULARY_EXPLORER", "Vocabulary Explorer", "Used 100+ unique words in a single conversation."),
    ("CONSISTENT_LEARNER", "Consistent Learner", "Practised across at least 5 distinct calendar days."),
]

DAILY_CHALLENGES = [
    "Speak for at least 5 minutes using complete past-tense sentences.",
    "Try asking your partner 3 open-ended follow-up questions today.",
    "Aim for fewer than 4 filler words in your next practice conversation.",
    "Use at least 2 new vocabulary words naturally during your session.",
    "Summarise your partner's main point in one sentence before responding.",
]


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def compute_streaks(practice_dates: Set[date]) -> Tuple[int, int]:
    if not practice_dates:
        return 0, 0
    sorted_days = sorted(practice_dates)
    longest = 1
    current_run = 1
    for i in range(1, len(sorted_days)):
        if (sorted_days[i] - sorted_days[i - 1]).days == 1:
            current_run += 1
            longest = max(longest, current_run)
        else:
            current_run = 1

    today = datetime.now(timezone.utc).date()
    yesterday = today - timedelta(days=1)
    if today in practice_dates:
        cursor = today
    elif yesterday in practice_dates:
        cursor = yesterday
    else:
        return 0, longest

    active_streak = 0
    while cursor in practice_dates:
        active_streak += 1
        cursor -= timedelta(days=1)
    return active_streak, max(longest, active_streak)


def evaluate_and_unlock_achievements(db: Session, user_id: str) -> List[str]:
    sessions = list(
        db.scalars(
            select(CallSession).where(
                or_(CallSession.participant_a_id == user_id, CallSession.participant_b_id == user_id),
                CallSession.status.in_(["COMPLETED", "ENDED_EARLY"]),
                CallSession.started_at.is_not(None),
            )
        ).all()
    )
    reports = list(
        db.scalars(select(FeedbackReport).where(FeedbackReport.user_id == user_id)).all()
    )
    existing = {
        a.achievement_type
        for a in db.scalars(
            select(UserAchievement).where(UserAchievement.user_id == user_id)
        ).all()
    }

    practice_dates: Set[date] = {
        _ensure_utc(s.started_at).date() for s in sessions if s.started_at
    }
    current_streak, longest_streak = compute_streaks(practice_dates)
    total_convs = len(sessions)
    total_speaking_sec = 0.0
    max_unique_words = 0

    for rep in reports:
        metrics = safe_json_loads(rep.metrics_json, {})
        total_speaking_sec += float(metrics.get("speaking_duration_seconds", 0.0) or 0.0)
        max_unique_words = max(max_unique_words, int(metrics.get("unique_words", 0) or 0))

    total_practice_sec = sum(s.duration_seconds for s in sessions)
    effective_minutes = max(total_speaking_sec, float(total_practice_sec)) / 60.0

    earned: Set[str] = set()
    if total_convs >= 1:
        earned.add("FIRST_CONVERSATION")
    if longest_streak >= 3:
        earned.add("THREE_DAY_STREAK")
    if longest_streak >= 7:
        earned.add("SEVEN_DAY_STREAK")
    if total_convs >= 10:
        earned.add("TEN_CONVERSATIONS")
    if total_convs >= 50:
        earned.add("FIFTY_CONVERSATIONS")
    if effective_minutes >= 60.0:
        earned.add("ONE_HOUR_PRACTICE")
    if max_unique_words >= 100:
        earned.add("VOCABULARY_EXPLORER")
    if len(practice_dates) >= 5:
        earned.add("CONSISTENT_LEARNER")

    newly_unlocked: List[str] = []
    for ach_type in sorted(earned - existing):
        db.add(UserAchievement(user_id=user_id, achievement_type=ach_type))
        newly_unlocked.append(ach_type)
    if newly_unlocked:
        db.flush()
    return newly_unlocked


def get_progress_overview(
    db: Session, user: User, range_days: Optional[int] = None
) -> ProgressOverviewResponse:
    now = datetime.now(timezone.utc)
    cutoff = (now - timedelta(days=range_days)) if range_days else None

    all_sessions = list(
        db.scalars(
            select(CallSession)
            .where(
                or_(CallSession.participant_a_id == user.id, CallSession.participant_b_id == user.id),
                CallSession.status.in_(["COMPLETED", "ENDED_EARLY"]),
                CallSession.started_at.is_not(None),
            )
            .order_by(CallSession.started_at.desc())
        ).all()
    )
    all_reports = list(
        db.scalars(
            select(FeedbackReport)
            .where(FeedbackReport.user_id == user.id)
            .order_by(FeedbackReport.created_at.desc())
        ).all()
    )
    report_by_session = {r.session_id: r for r in all_reports}

    # Streaks are always computed across full history
    all_dates = {_ensure_utc(s.started_at).date() for s in all_sessions if s.started_at}
    current_streak, longest_streak = compute_streaks(all_dates)

    today = now.date()
    week_start = today - timedelta(days=6)
    today_practice_sec = sum(
        s.duration_seconds for s in all_sessions if s.started_at and _ensure_utc(s.started_at).date() == today
    )
    weekly_convs = sum(
        1 for s in all_sessions if s.started_at and _ensure_utc(s.started_at).date() >= week_start
    )

    filtered_sessions = [
        s for s in all_sessions if not cutoff or _ensure_utc(s.started_at) >= cutoff
    ]
    total_practice_min = round(sum(s.duration_seconds for s in filtered_sessions) / 60.0, 1)

    speaking_sec_sum = 0.0
    scored_values: List[int] = []
    for s in filtered_sessions:
        rep = report_by_session.get(s.id)
        if rep:
            metrics = safe_json_loads(rep.metrics_json, {})
            speaking_sec_sum += float(metrics.get("speaking_duration_seconds", 0.0) or 0.0)
            if rep.overall_score is not None:
                scored_values.append(rep.overall_score)

    avg_score = round(sum(scored_values) / len(scored_values), 1) if scored_values else None
    recent_score = scored_values[0] if scored_values else None
    highest_score = max(scored_values) if scored_values else None

    day_idx = today.toordinal() % len(DAILY_CHALLENGES)
    today_minutes = round(today_practice_sec / 60.0, 1)

    return ProgressOverviewResponse(
        range_days=range_days,
        total_conversations=len(filtered_sessions),
        total_practice_minutes=total_practice_min,
        total_speaking_minutes=round(speaking_sec_sum / 60.0, 1),
        average_score=avg_score,
        recent_score=recent_score,
        highest_score=highest_score,
        current_streak_days=current_streak,
        longest_streak_days=longest_streak,
        weekly_conversations=weekly_convs,
        weekly_goal_sessions=user.weekly_goal_sessions,
        today_practice_minutes=today_minutes,
        daily_goal_minutes=user.daily_goal_minutes,
        daily_challenge=DAILY_CHALLENGES[day_idx],
        daily_challenge_completed=today_minutes >= min(5.0, float(user.daily_goal_minutes)),
    )


def get_progress_history(
    db: Session, user: User, range_days: Optional[int] = None
) -> ProgressHistoryResponse:
    now = datetime.now(timezone.utc)
    cutoff = (now - timedelta(days=range_days)) if range_days else None

    reports = list(
        db.scalars(
            select(FeedbackReport)
            .where(
                FeedbackReport.user_id == user.id,
                FeedbackReport.overall_score.is_not(None),
            )
            .order_by(FeedbackReport.created_at.asc())
        ).all()
    )

    points: List[ProgressHistoryPoint] = []
    for rep in reports:
        session = db.get(CallSession, rep.session_id)
        if not session:
            continue
        event_dt = _ensure_utc(session.started_at or rep.created_at)
        if cutoff and event_dt < cutoff:
            continue
        conv = db.get(ConversationRequest, session.conversation_request_id)
        scores = safe_json_loads(rep.scores_json, {})
        metrics = safe_json_loads(rep.metrics_json, {})
        points.append(
            ProgressHistoryPoint(
                session_id=session.id,
                report_id=rep.id,
                date=event_dt,
                topic=conv.topic if conv else "Conversation",
                overall_score=rep.overall_score or 0,
                grammar_score=int(scores.get("grammar", 0)),
                vocabulary_score=int(scores.get("vocabulary", 0)),
                fluency_score=int(scores.get("fluency", 0)),
                sentence_formation_score=int(scores.get("sentence_formation", 0)),
                practice_minutes=round(session.duration_seconds / 60.0, 1),
                speaking_minutes=round(float(metrics.get("speaking_duration_seconds", 0.0)) / 60.0, 1),
                filler_word_count=int(metrics.get("filler_word_count", 0)),
            )
        )
    return ProgressHistoryResponse(items=points)


def get_practice_calendar(
    db: Session, user: User, year: int, month: int
) -> PracticeCalendarResponse:
    sessions = list(
        db.scalars(
            select(CallSession).where(
                or_(CallSession.participant_a_id == user.id, CallSession.participant_b_id == user.id),
                CallSession.status.in_(["COMPLETED", "ENDED_EARLY"]),
                CallSession.started_at.is_not(None),
            )
        ).all()
    )
    reports = {
        r.session_id: r
        for r in db.scalars(select(FeedbackReport).where(FeedbackReport.user_id == user.id)).all()
    }

    buckets: Dict[str, Dict] = {}
    for s in sessions:
        dt = _ensure_utc(s.started_at)
        if dt.year != year or dt.month != month:
            continue
        key = dt.date().isoformat()
        bucket = buckets.setdefault(key, {"count": 0, "seconds": 0, "scores": []})
        bucket["count"] += 1
        bucket["seconds"] += s.duration_seconds
        rep = reports.get(s.id)
        if rep and rep.overall_score is not None:
            bucket["scores"].append(rep.overall_score)

    days = [
        CalendarDay(
            date=day_str,
            sessions_count=info["count"],
            practice_minutes=round(info["seconds"] / 60.0, 1),
            average_score=round(sum(info["scores"]) / len(info["scores"]), 1) if info["scores"] else None,
        )
        for day_str, info in sorted(buckets.items())
    ]
    return PracticeCalendarResponse(year=year, month=month, days=days)


def get_achievements_for_user(db: Session, user: User) -> AchievementsResponse:
    evaluate_and_unlock_achievements(db, user.id)
    db.commit()
    unlocked_rows = {
        a.achievement_type: _ensure_utc(a.unlocked_at)
        for a in db.scalars(
            select(UserAchievement).where(UserAchievement.user_id == user.id)
        ).all()
    }
    items = [
        AchievementItem(
            type=ach_type,
            title=title,
            description=desc,
            unlocked=ach_type in unlocked_rows,
            unlocked_at=unlocked_rows.get(ach_type),
        )
        for ach_type, title, desc in ACHIEVEMENT_CATALOG
    ]
    return AchievementsResponse(
        items=items,
        unlocked_count=len(unlocked_rows),
        total_count=len(ACHIEVEMENT_CATALOG),
    )
