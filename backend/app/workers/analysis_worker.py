import asyncio
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy import select

from app.ai.metrics_engine import compute_communication_metrics
from app.ai.openrouter_client import generate_openrouter_feedback
from app.ai.transcription import transcribe_audio_file
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models.entities import (
    AnalysisJob,
    AudioRecording,
    CallSession,
    ConversationRequest,
    FeedbackReport,
    Transcript,
    User,
)
from app.repositories.helpers import safe_json_dumps
from app.services.notification_service import create_notification, dispatch_push_in_background
from app.services.progress_service import evaluate_and_unlock_achievements
from app.websocket.manager import ws_manager

logger = logging.getLogger(__name__)

RETRY_BACKOFF_SECONDS = [30, 120, 300, 600]


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def recover_interrupted_analysis_jobs() -> int:
    """Reset any jobs left in RUNNING state after a backend crash/restart."""
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        stuck = db.scalars(
            select(AnalysisJob).where(AnalysisJob.status == "RUNNING")
        ).all()
        count = 0
        for job in stuck:
            job.status = "QUEUED"
            job.next_attempt_at = now
            count += 1
        if count:
            db.commit()
            logger.info("Recovered %d interrupted analysis jobs on startup.", count)
        return count


def _delete_recording_safely(db, recording: Optional[AudioRecording]) -> None:
    if not recording or recording.deleted_at is not None:
        return
    path = Path(recording.private_file_path)
    try:
        if path.exists():
            path.unlink()
        parent = path.parent
        if parent.exists() and not any(parent.iterdir()):
            parent.rmdir()
    except Exception as exc:
        logger.warning("Could not delete temporary recording %s: %s", path, exc)
    recording.deleted_at = datetime.now(timezone.utc)
    recording.processing_status = "DELETED"


async def _emit_progress(user_id: str, session_id: str, stage: str, status: str) -> None:
    await ws_manager.send_to_user(
        user_id,
        "analysis_progress",
        {
            "session_id": session_id,
            "stage": stage,
            "status": status,
        },
    )


def _process_single_job_sync(job_id: str) -> dict:
    """
    Execute CPU-bound Faster Whisper + Python NLP + OpenRouter feedback for one job.
    Returns an event payload dict for async WS notification.
    """
    settings = get_settings()
    now = datetime.now(timezone.utc)

    with SessionLocal() as db:
        job = db.get(AnalysisJob, job_id)
        if not job:
            return {}
        session = db.get(CallSession, job.session_id)
        conv = db.get(ConversationRequest, session.conversation_request_id) if session else None
        user = db.get(User, job.user_id)
        recording = db.scalar(
            select(AudioRecording).where(
                AudioRecording.session_id == job.session_id,
                AudioRecording.user_id == job.user_id,
            )
        )
        report = db.scalar(
            select(FeedbackReport).where(
                FeedbackReport.session_id == job.session_id,
                FeedbackReport.user_id == job.user_id,
            )
        )
        if not report:
            report = FeedbackReport(session_id=job.session_id, user_id=job.user_id)
            db.add(report)
            db.flush()

        job.status = "RUNNING"
        job.stage = "PROCESSING_AUDIO"
        job.attempts += 1
        report.processing_status = "TRANSCRIBING"
        db.commit()

        user_id = job.user_id
        session_id = job.session_id
        rec_path = Path(recording.private_file_path) if recording else None
        session_dur = float(session.duration_seconds if session else 0.0)
        topic = conv.topic if conv else "General conversation"
        user_level = user.proficiency_level if user else None
        attempt_num = job.attempts

    # Stage 1: Transcription (reuse existing transcript on retry so Whisper isn't re-run needlessly)
    with SessionLocal() as db:
        existing_transcript = db.scalar(
            select(Transcript).where(
                Transcript.session_id == session_id,
                Transcript.user_id == user_id,
            )
        )

    if existing_transcript is not None:
        transcript_text = existing_transcript.transcript
        import json

        segments = json.loads(existing_transcript.segments_json or "[]")
        detected_lang = existing_transcript.detected_language
        lang_prob = 0.9 if detected_lang == "en" else 0.5
        trans_error = None
    else:
        if rec_path is None or not rec_path.exists():
            transcript_text = ""
            segments = []
            detected_lang = None
            lang_prob = None
            trans_error = "Audio recording unavailable or empty."
        else:
            tr = transcribe_audio_file(rec_path)
            transcript_text = tr.transcript
            segments = tr.segments
            detected_lang = tr.detected_language
            lang_prob = tr.language_probability
            trans_error = tr.error if not tr.success else None

            with SessionLocal() as db:
                db.add(
                    Transcript(
                        session_id=session_id,
                        user_id=user_id,
                        transcript=transcript_text,
                        segments_json=safe_json_dumps(segments),
                        detected_language=detected_lang,
                        confidence=tr.confidence,
                    )
                )
                db.commit()

    # Stage 2: Python communication analysis engine
    with SessionLocal() as db:
        job = db.get(AnalysisJob, job_id)
        report = db.scalar(
            select(FeedbackReport).where(
                FeedbackReport.session_id == session_id, FeedbackReport.user_id == user_id
            )
        )
        if job:
            job.stage = "ANALYSING"
        if report:
            report.processing_status = "ANALYSING"
        db.commit()

    metrics, grammar_hints = compute_communication_metrics(
        audio_path=rec_path,
        transcript=transcript_text,
        segments=segments,
        detected_language=detected_lang,
        language_probability=lang_prob,
        session_duration_seconds=session_dur,
    )

    if trans_error and not metrics.sufficient_audio:
        metrics.insufficient_audio_reason = f"{trans_error} {metrics.insufficient_audio_reason or ''}".strip()

    # If audio is insufficient, finalize immediately without unreliable scores or OpenRouter call
    if not metrics.sufficient_audio:
        with SessionLocal() as db:
            job = db.get(AnalysisJob, job_id)
            report = db.scalar(
                select(FeedbackReport).where(
                    FeedbackReport.session_id == session_id, FeedbackReport.user_id == user_id
                )
            )
            recording = db.scalar(
                select(AudioRecording).where(
                    AudioRecording.session_id == session_id, AudioRecording.user_id == user_id
                )
            )
            if report:
                report.overall_score = None
                report.metrics_json = metrics.model_dump_json()
                report.scores_json = "{}"
                report.feedback_json = "{}"
                report.processing_status = "INSUFFICIENT_AUDIO"
            if job:
                job.status = "COMPLETED"
                job.stage = "DONE"
                job.error_message = None
            _delete_recording_safely(db, recording)
            evaluate_and_unlock_achievements(db, user_id)
            db.commit()
            return {
                "event": "analysis_completed",
                "user_id": user_id,
                "session_id": session_id,
                "report_id": report.id if report else None,
                "status": "INSUFFICIENT_AUDIO",
            }

    # Stage 3: OpenRouter personalised AI feedback
    with SessionLocal() as db:
        job = db.get(AnalysisJob, job_id)
        report = db.scalar(
            select(FeedbackReport).where(
                FeedbackReport.session_id == session_id, FeedbackReport.user_id == user_id
            )
        )
        if job:
            job.stage = "GENERATING_FEEDBACK"
        if report:
            report.metrics_json = metrics.model_dump_json()
            report.processing_status = "GENERATING"
        db.commit()

    ai_payload, ai_error, retryable = generate_openrouter_feedback(
        transcript=transcript_text,
        metrics=metrics,
        grammar_hints=grammar_hints,
        topic=topic,
        user_level=user_level,
    )

    with SessionLocal() as db:
        job = db.get(AnalysisJob, job_id)
        report = db.scalar(
            select(FeedbackReport).where(
                FeedbackReport.session_id == session_id, FeedbackReport.user_id == user_id
            )
        )
        recording = db.scalar(
            select(AudioRecording).where(
                AudioRecording.session_id == session_id, AudioRecording.user_id == user_id
            )
        )

        if ai_payload is not None:
            if report:
                report.overall_score = ai_payload.overall_score
                report.metrics_json = metrics.model_dump_json()
                report.scores_json = ai_payload.scores.model_dump_json()
                report.feedback_json = ai_payload.model_dump_json()
                report.processing_status = "COMPLETED"
            if job:
                job.status = "COMPLETED"
                job.stage = "DONE"
                job.error_message = None

            _delete_recording_safely(db, recording)
            evaluate_and_unlock_achievements(db, user_id)
            title = "Your AI Feedback Is Ready"
            msg = f"Your communication report for '{topic}' (Score: {ai_payload.overall_score}/100) is ready to view."
            create_notification(
                db,
                user_id=user_id,
                title=title,
                message=msg,
                notif_type="ai_feedback_ready",
                reference_id=report.id if report else session_id,
            )
            db.commit()
            dispatch_push_in_background(
                db,
                user_id=user_id,
                title=title,
                body=msg,
                notif_type="ai_feedback_ready",
                reference_id=report.id if report else session_id,
            )
            return {
                "event": "analysis_completed",
                "user_id": user_id,
                "session_id": session_id,
                "report_id": report.id if report else None,
                "status": "COMPLETED",
            }

        # Handle retryable vs terminal AI failure — always preserve locally calculated metrics!
        max_retries = settings.OPENROUTER_MAX_RETRIES
        if retryable and attempt_num <= max_retries:
            backoff = RETRY_BACKOFF_SECONDS[min(attempt_num - 1, len(RETRY_BACKOFF_SECONDS) - 1)]
            if report:
                report.metrics_json = metrics.model_dump_json()
                report.processing_status = "PARTIAL"
            if job:
                job.status = "RETRY_WAIT"
                job.next_attempt_at = now + timedelta(seconds=backoff)
                job.error_message = ai_error
            db.commit()
            return {
                "event": "analysis_progress",
                "user_id": user_id,
                "session_id": session_id,
                "stage": "GENERATING_FEEDBACK",
                "status": "RETRY_WAIT",
                "error": ai_error,
            }

        # Retries exhausted or non-retryable (e.g. missing API key): save local metrics as PARTIAL
        if report:
            report.metrics_json = metrics.model_dump_json()
            report.processing_status = "PARTIAL"
        if job:
            job.status = "FAILED"
            job.stage = "DONE"
            job.error_message = ai_error
        _delete_recording_safely(db, recording)
        evaluate_and_unlock_achievements(db, user_id)
        db.commit()
        return {
            "event": "analysis_failed",
            "user_id": user_id,
            "session_id": session_id,
            "report_id": report.id if report else None,
            "error": ai_error or "AI feedback unavailable.",
        }


async def process_due_analysis_jobs(semaphore: asyncio.Semaphore) -> None:
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        due_jobs = list(
            db.scalars(
                select(AnalysisJob)
                .where(
                    AnalysisJob.status.in_(["QUEUED", "RETRY_WAIT"]),
                    AnalysisJob.next_attempt_at <= now,
                )
                .order_by(AnalysisJob.created_at.asc())
                .limit(4)
            ).all()
        )
        job_ids = [j.id for j in due_jobs]

    if not job_ids:
        return

    async def run_one(jid: str) -> None:
        async with semaphore:
            result = await asyncio.to_thread(_process_single_job_sync, jid)
            if result and result.get("user_id"):
                ev = result.pop("event")
                uid = result.pop("user_id")
                await ws_manager.send_to_user(uid, ev, result)

    await asyncio.gather(*(run_one(jid) for jid in job_ids), return_exceptions=True)
