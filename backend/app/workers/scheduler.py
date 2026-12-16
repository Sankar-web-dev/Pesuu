import asyncio
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models.entities import AudioRecording, CallSession, ConversationRequest, User
from app.services.notification_service import create_notification, dispatch_push_in_background
from app.workers.analysis_worker import process_due_analysis_jobs, recover_interrupted_analysis_jobs

logger = logging.getLogger(__name__)


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def run_reminder_and_noshow_checks() -> None:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    grace = timedelta(seconds=settings.CALL_JOIN_GRACE_SECONDS)

    with SessionLocal() as db:
        confirmed_convs = list(
            db.scalars(
                select(ConversationRequest).where(
                    ConversationRequest.status.in_(["OPEN", "CONFIRMED", "WAITING"])
                )
            ).all()
        )

        for conv in confirmed_convs:
            sched = _ensure_utc(conv.scheduled_at)
            delta = (sched - now).total_seconds()

            # 15-minute reminder
            if conv.status == "CONFIRMED" and not conv.reminder_15_sent and 300 < delta <= 900:
                conv.reminder_15_sent = True
                for uid in (conv.creator_id, conv.accepted_by_id):
                    if uid:
                        title = "Upcoming Session in 15 Minutes"
                        msg = f"'{conv.title}' starts in about 15 minutes."
                        create_notification(db, uid, title, msg, "conversation_reminder_15", conv.id)
                        dispatch_push_in_background(db, uid, title, msg, "conversation_reminder_15", conv.id)

            # 5-minute reminder
            if conv.status == "CONFIRMED" and not conv.reminder_5_sent and 0 < delta <= 300:
                conv.reminder_5_sent = True
                for uid in (conv.creator_id, conv.accepted_by_id):
                    if uid:
                        title = "Upcoming Session in 5 Minutes"
                        msg = f"Get ready! '{conv.title}' starts in 5 minutes."
                        create_notification(db, uid, title, msg, "conversation_reminder_5", conv.id)
                        dispatch_push_in_background(db, uid, title, msg, "conversation_reminder_5", conv.id)

            # Ready to join notification at scheduled time
            if conv.status in {"CONFIRMED", "WAITING"} and not conv.ready_notification_sent and delta <= 0:
                conv.ready_notification_sent = True
                for uid in (conv.creator_id, conv.accepted_by_id):
                    if uid:
                        title = "Conversation Ready to Join"
                        msg = f"'{conv.title}' is ready! Tap to enter the waiting room."
                        create_notification(db, uid, title, msg, "conversation_ready", conv.id)
                        dispatch_push_in_background(db, uid, title, msg, "conversation_ready", conv.id)

            # Grace-period No-Show handling
            if now > sched + grace:
                if conv.status == "OPEN":
                    conv.status = "NO_SHOW"
                elif conv.status in {"CONFIRMED", "WAITING"}:
                    session = db.scalar(
                        select(CallSession).where(CallSession.conversation_request_id == conv.id)
                    )
                    if session and session.started_at is None:
                        conv.status = "NO_SHOW"
                        session.status = "NO_SHOW"
                        session.end_reason = "no_show_grace_expired"
                        session.ended_at = now
                        for uid in (session.participant_a_id, session.participant_b_id):
                            create_notification(
                                db,
                                uid,
                                "Session Marked as No-Show",
                                f"'{conv.title}' expired because both participants did not connect within the grace period.",
                                "conversation_no_show",
                                conv.id,
                            )

        db.commit()


def cleanup_expired_recordings() -> int:
    now = datetime.now(timezone.utc)
    cleaned = 0
    with SessionLocal() as db:
        expired = list(
            db.scalars(
                select(AudioRecording).where(
                    AudioRecording.deleted_at.is_(None),
                    AudioRecording.expires_at <= now,
                )
            ).all()
        )
        for rec in expired:
            path = Path(rec.private_file_path)
            try:
                if path.exists():
                    path.unlink()
                if path.parent.exists() and not any(path.parent.iterdir()):
                    path.parent.rmdir()
            except Exception as exc:
                logger.warning("Failed cleanup for %s: %s", path, exc)
            rec.deleted_at = now
            rec.processing_status = "EXPIRED_DELETED"
            cleaned += 1
        if cleaned:
            db.commit()
            logger.info("Cleaned up %d expired temporary recordings.", cleaned)
    return cleaned


def send_daily_practice_reminders() -> None:
    now = datetime.now(timezone.utc)
    hhmm = now.strftime("%H:%M")
    with SessionLocal() as db:
        users = list(
            db.scalars(
                select(User).where(
                    User.is_active.is_(True),
                    User.daily_reminder_enabled.is_(True),
                )
            ).all()
        )
        for user in users:
            # Match user's configured HH:MM window conservatively (within current minute)
            if user.daily_reminder_time == hhmm:
                title = "Daily English Practice Reminder"
                msg = "Take 10 minutes today to practise speaking English with a partner on SpeakMate!"
                create_notification(db, user.id, title, msg, "daily_reminder", None)
                dispatch_push_in_background(db, user.id, title, msg, "daily_reminder", None)
        db.commit()


class BackgroundCoordinator:
    def __init__(self, run_analysis_inline: bool = True) -> None:
        settings = get_settings()
        self.scheduler = AsyncIOScheduler()
        self.semaphore = asyncio.Semaphore(settings.MAX_CONCURRENT_ANALYSIS_JOBS)
        self.run_analysis_inline = run_analysis_inline

    def start(self) -> None:
        recover_interrupted_analysis_jobs()
        self.scheduler.add_job(
            run_reminder_and_noshow_checks,
            "interval",
            seconds=30,
            id="reminders_and_noshow",
            replace_existing=True,
        )
        self.scheduler.add_job(
            cleanup_expired_recordings,
            "interval",
            minutes=15,
            id="recording_cleanup",
            replace_existing=True,
        )
        self.scheduler.add_job(
            send_daily_practice_reminders,
            "interval",
            minutes=1,
            id="daily_reminders",
            replace_existing=True,
        )
        if self.run_analysis_inline:
            self.scheduler.add_job(
                process_due_analysis_jobs,
                "interval",
                seconds=3,
                args=[self.semaphore],
                id="analysis_poller",
                replace_existing=True,
            )
        self.scheduler.start()
        logger.info("BackgroundCoordinator started (inline_analysis=%s).", self.run_analysis_inline)

    def shutdown(self) -> None:
        if self.scheduler.running:
            self.scheduler.shutdown(wait=False)
