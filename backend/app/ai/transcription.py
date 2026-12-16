import logging
import math
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_whisper_lock = threading.Lock()
_whisper_model = None


@dataclass
class TranscriptionResult:
    success: bool
    transcript: str = ""
    segments: List[Dict[str, Any]] = field(default_factory=list)
    detected_language: Optional[str] = None
    language_probability: Optional[float] = None
    confidence: Optional[float] = None
    error: Optional[str] = None


def _get_whisper_model():
    global _whisper_model
    if _whisper_model is not None:
        return _whisper_model
    with _whisper_lock:
        if _whisper_model is None:
            from faster_whisper import WhisperModel

            settings = get_settings()
            logger.info(
                "Loading Faster Whisper model=%s device=%s compute_type=%s",
                settings.WHISPER_MODEL,
                settings.WHISPER_DEVICE,
                settings.WHISPER_COMPUTE_TYPE,
            )
            _whisper_model = WhisperModel(
                settings.WHISPER_MODEL,
                device=settings.WHISPER_DEVICE,
                compute_type=settings.WHISPER_COMPUTE_TYPE,
            )
    return _whisper_model


def transcribe_audio_file(audio_path: Path) -> TranscriptionResult:
    """
    Transcribe a single participant's isolated audio file using Faster Whisper.
    Never fabricates transcripts if the recording is missing, silent, or invalid.
    """
    if not audio_path.exists() or not audio_path.is_file():
        return TranscriptionResult(success=False, error="Recording file does not exist.")

    if audio_path.stat().st_size <= 44:
        return TranscriptionResult(
            success=True,
            transcript="",
            segments=[],
            detected_language=None,
            confidence=0.0,
        )

    settings = get_settings()
    try:
        model = _get_whisper_model()
        segments_iter, info = model.transcribe(
            str(audio_path),
            language=None,  # Auto-detect language conservatively
            beam_size=settings.WHISPER_BEAM_SIZE,
            vad_filter=True,
            word_timestamps=True,
        )

        segments_out: List[Dict[str, Any]] = []
        text_parts: List[str] = []
        probs: List[float] = []

        for seg in segments_iter:
            seg_text = (seg.text or "").strip()
            if not seg_text:
                continue
            words_out = []
            if getattr(seg, "words", None):
                for w in seg.words:
                    w_prob = float(getattr(w, "probability", 0.0) or 0.0)
                    words_out.append(
                        {
                            "start": round(float(w.start), 2),
                            "end": round(float(w.end), 2),
                            "word": (w.word or "").strip(),
                            "probability": round(w_prob, 3),
                        }
                    )
                    if w_prob > 0:
                        probs.append(w_prob)

            avg_logprob = float(getattr(seg, "avg_logprob", -0.5) or -0.5)
            seg_conf = round(min(1.0, max(0.0, math.exp(avg_logprob))), 3)
            segments_out.append(
                {
                    "start": round(float(seg.start), 2),
                    "end": round(float(seg.end), 2),
                    "text": seg_text,
                    "confidence": seg_conf,
                    "no_speech_prob": round(float(getattr(seg, "no_speech_prob", 0.0) or 0.0), 3),
                    "words": words_out,
                }
            )
            text_parts.append(seg_text)

        full_text = " ".join(text_parts).strip()
        mean_conf = (
            round(sum(probs) / len(probs), 3)
            if probs
            else (round(sum(s["confidence"] for s in segments_out) / len(segments_out), 3) if segments_out else 0.0)
        )

        return TranscriptionResult(
            success=True,
            transcript=full_text,
            segments=segments_out,
            detected_language=getattr(info, "language", None),
            language_probability=round(float(getattr(info, "language_probability", 0.0) or 0.0), 3),
            confidence=mean_conf,
        )
    except Exception as exc:
        logger.exception("Whisper transcription failed for %s", audio_path.name)
        return TranscriptionResult(success=False, error=f"Transcription failed: {exc}")
