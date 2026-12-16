import asyncio
import json
import wave
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import numpy as np

from app.ai.metrics_engine import compute_communication_metrics, detect_fillers_contextually
from app.ai.openrouter_client import generate_openrouter_feedback, redact_pii
from app.ai.transcription import transcribe_audio_file
from app.core.database import SessionLocal
from app.models.entities import AnalysisJob, AudioRecording, CallSession, ConversationRequest, FeedbackReport
from app.schemas.feedback import AIFeedbackPayload
from app.workers.analysis_worker import process_due_analysis_jobs, recover_interrupted_analysis_jobs
from tests.conftest import TEST_REC_DIR, register_and_login


def _write_tone_wav(path: Path, seconds: float = 8.0) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    sr = 16000
    t = np.linspace(0, seconds, int(sr * seconds), endpoint=False)
    pcm = (np.sin(2 * np.pi * 220 * t) * 6000).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def test_pii_redaction_and_contextual_fillers():
    raw = "Reach me at alex@example.com or +1 555-234-5678 and visit https://example.com"
    redacted = redact_pii(raw)
    assert "alex@example.com" not in redacted
    assert "555-234-5678" not in redacted
    assert "https://example.com" not in redacted

    # 'I like coffee' must NOT be counted as a filler, while 'umm' and ', like,' are counted
    fillers = detect_fillers_contextually("I like coffee and umm, like, I went to work.")
    assert fillers.get("umm") == 1
    assert fillers.get("like") == 1


def test_transcription_missing_file_never_fabricates():
    res = transcribe_audio_file(TEST_REC_DIR / "does_not_exist.wav")
    assert res.success is False
    assert res.transcript == ""


def test_metrics_insufficient_audio_guard():
    metrics, _ = compute_communication_metrics(
        audio_path=None,
        transcript="Hello",
        segments=[{"start": 0.0, "end": 1.0, "text": "Hello"}],
        detected_language="en",
        language_probability=0.95,
        session_duration_seconds=5.0,
    )
    assert metrics.sufficient_audio is False
    assert metrics.insufficient_audio_reason is not None


def test_openrouter_missing_key_and_valid_schema(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    from app.core.config import get_settings

    get_settings.cache_clear()
    metrics, hints = compute_communication_metrics(
        audio_path=None,
        transcript="Yesterday I go to the office and we discussed our upcoming technology project together in detail.",
        segments=[{"start": 0.0, "end": 8.0, "text": "Yesterday I go to the office and we discussed our upcoming technology project together in detail."}],
        detected_language="en",
        language_probability=0.99,
        session_duration_seconds=10.0,
    )
    payload, err, retryable = generate_openrouter_feedback(
        transcript="Yesterday I go to the office...",
        metrics=metrics,
        grammar_hints=hints,
        topic="Technology",
    )
    assert payload is None
    assert retryable is False
    assert "not configured" in (err or "").lower()


def test_analysis_worker_pipeline_recovery_and_report_ownership(client):
    u1 = register_and_login(client, 40)
    u2 = register_and_login(client, 41)
    h1 = {"Authorization": f"Bearer {u1['access_token']}"}
    h2 = {"Authorization": f"Bearer {u2['access_token']}"}

    c = client.post(
        "/api/conversations",
        headers=h1,
        json={
            "title": "Worker Pipeline Test",
            "topic": "Career goals",
            "preferred_level": "Intermediate",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(minutes=2)).isoformat(),
            "duration_seconds": 600,
        },
    )
    conv_id = c.json()["id"]
    session_id = client.post(f"/api/conversations/{conv_id}/accept", headers=h2).json()["session_id"]

    wav_a = TEST_REC_DIR / session_id / "participant_a.wav"
    _write_tone_wav(wav_a, seconds=9.0)

    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        sess = db.get(CallSession, session_id)
        sess.started_at = now - timedelta(seconds=120)
        sess.ended_at = now
        sess.duration_seconds = 120
        sess.status = "COMPLETED"
        conv = db.get(ConversationRequest, conv_id)
        conv.status = "COMPLETED"

        db.add(
            AudioRecording(
                session_id=session_id,
                user_id=u1["user"]["id"],
                private_file_path=str(wav_a),
                duration_seconds=9.0,
                processing_status="QUEUED",
                expires_at=now + timedelta(hours=24),
            )
        )
        db.add(FeedbackReport(session_id=session_id, user_id=u1["user"]["id"], processing_status="PENDING"))
        # Simulate an interrupted RUNNING job recovered on restart
        db.add(
            AnalysisJob(
                session_id=session_id,
                user_id=u1["user"]["id"],
                status="RUNNING",
                stage="PROCESSING_AUDIO",
                attempts=0,
                next_attempt_at=now,
            )
        )
        db.commit()

    recovered = recover_interrupted_analysis_jobs()
    assert recovered == 1

    sample_ai = AIFeedbackPayload(
        overall_score=78,
        performance_level="Intermediate",
        summary="You communicated your career goals clearly.",
        scores={
            "grammar": 74,
            "vocabulary": 80,
            "fluency": 76,
            "sentence_formation": 78,
            "english_usage": 95,
        },
        strengths=["Clear explanation of goals"],
        grammar_corrections=[
            {
                "original": "Yesterday I go to office",
                "corrected": "Yesterday I went to the office",
                "explanation": "Use past tense for completed events.",
            }
        ],
        vocabulary_suggestions=[],
        areas_to_improve=["Past tense consistency"],
        practice_exercises=[{"title": "Past Tense Story", "description": "Speak 5 sentences about yesterday."}],
        encouragement="Great progress!",
    )

    fake_transcript = (
        "My main career goal is to become a backend engineer and build reliable cloud services for students around the world."
    )
    from app.ai.transcription import TranscriptionResult

    with (
        patch(
            "app.workers.analysis_worker.transcribe_audio_file",
            return_value=TranscriptionResult(
                success=True,
                transcript=fake_transcript,
                segments=[{"start": 0.0, "end": 8.5, "text": fake_transcript, "confidence": 0.92}],
                detected_language="en",
                language_probability=0.98,
                confidence=0.92,
            ),
        ),
        patch(
            "app.workers.analysis_worker.generate_openrouter_feedback",
            return_value=(sample_ai, None, False),
        ),
    ):
        asyncio.run(process_due_analysis_jobs(asyncio.Semaphore(2)))

    # Owner can view report; other user cannot!
    rep_resp = client.get(f"/api/sessions/{session_id}/feedback", headers=h1)
    assert rep_resp.status_code == 200
    report_data = rep_resp.json()
    assert report_data["overall_score"] == 78
    assert report_data["processing_status"] == "COMPLETED"
    assert not wav_a.exists()  # Temporary WAV deleted after successful analysis

    other_access = client.get(f"/api/feedback/{report_data['id']}", headers=h2)
    assert other_access.status_code == 403

    # Progress & achievements reflect real completed session
    ov = client.get("/api/progress/overview", headers=h1).json()
    assert ov["total_conversations"] == 1
    assert ov["average_score"] == 78.0

    ach = client.get("/api/progress/achievements", headers=h1).json()
    unlocked = {a["type"] for a in ach["items"] if a["unlocked"]}
    assert "FIRST_CONVERSATION" in unlocked
