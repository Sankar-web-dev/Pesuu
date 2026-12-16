import logging
import re
import threading
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional

import librosa
import numpy as np
import soundfile as sf
import webrtcvad

from app.core.config import get_settings
from app.schemas.feedback import CommunicationMetrics

logger = logging.getLogger(__name__)

_lt_lock = threading.Lock()
_lt_tool = None
_lt_init_failed = False

STOPWORDS = {
    "i", "me", "my", "myself", "we", "our", "ours", "you", "your", "yours",
    "he", "him", "his", "she", "her", "hers", "it", "its", "they", "them",
    "their", "what", "which", "who", "whom", "this", "that", "these", "those",
    "am", "is", "are", "was", "were", "be", "been", "being", "have", "has",
    "had", "do", "does", "did", "a", "an", "the", "and", "but", "if", "or",
    "because", "as", "until", "while", "of", "at", "by", "for", "with",
    "about", "against", "between", "into", "through", "during", "before",
    "after", "above", "below", "to", "from", "up", "down", "in", "out",
    "on", "off", "over", "under", "again", "further", "then", "once", "here",
    "there", "when", "where", "why", "how", "all", "any", "both", "each",
    "few", "more", "most", "other", "some", "such", "no", "nor", "not",
    "only", "own", "same", "so", "than", "too", "very", "s", "t", "can",
    "will", "just", "don", "should", "now", "um", "umm", "uh", "ah",
}

OVERUSED_PHRASES = [
    "very good",
    "very nice",
    "very big",
    "very small",
    "a lot of",
    "kind of",
    "sort of",
    "in my opinion",
]

COMMON_ENGLISH_CORE = {
    "the", "be", "to", "of", "and", "a", "in", "that", "have", "i", "it", "for",
    "not", "on", "with", "he", "as", "you", "do", "at", "this", "but", "his",
    "by", "from", "they", "we", "say", "her", "she", "or", "an", "will", "my",
    "one", "all", "would", "there", "their", "what", "so", "up", "out", "if",
    "about", "who", "get", "which", "go", "me", "when", "make", "can", "like",
    "time", "no", "just", "him", "know", "take", "people", "into", "year", "your",
    "good", "some", "could", "them", "see", "other", "than", "then", "now",
    "look", "only", "come", "its", "over", "think", "also", "back", "after",
    "use", "two", "how", "our", "work", "first", "well", "way", "even", "new",
    "want", "because", "any", "these", "give", "day", "most", "us", "is", "are",
    "was", "were", "am", "very", "yes", "hello", "thank", "please", "english",
}


def _get_language_tool():
    global _lt_tool, _lt_init_failed
    if _lt_tool is not None or _lt_init_failed:
        return _lt_tool
    with _lt_lock:
        if _lt_tool is None and not _lt_init_failed:
            try:
                import language_tool_python

                _lt_tool = language_tool_python.LanguageTool("en-US")
            except Exception as exc:
                logger.warning("LanguageTool initialization unavailable: %s", exc)
                _lt_init_failed = True
    return _lt_tool


def _tokenize_words(text: str) -> List[str]:
    try:
        from nltk.tokenize import word_tokenize

        tokens = word_tokenize(text.lower())
        return [re.sub(r"[^a-z']", "", t) for t in tokens if re.search(r"[a-zA-Z]", t)]
    except Exception:
        return [w.lower() for w in re.findall(r"[A-Za-z]+(?:'[A-Za-z]+)?", text)]


def analyze_audio_vad_and_fluency(
    audio_path: Optional[Path],
    segments: List[Dict[str, Any]],
    total_words: int,
    session_duration_seconds: float,
) -> Dict[str, Any]:
    """
    Estimate active speaking duration using WebRTC VAD + Librosa,
    and compute WPM & intra-turn pauses without penalizing listening turns.
    """
    speaking_duration = 0.0
    total_audio_duration = session_duration_seconds

    if audio_path and audio_path.exists() and audio_path.stat().st_size > 44:
        try:
            y, sr = sf.read(str(audio_path), dtype="float32")
            if y.ndim > 1:
                y = np.mean(y, axis=1)
            total_audio_duration = max(total_audio_duration, float(len(y) / sr))

            if sr != 16000:
                y = librosa.resample(y, orig_sr=sr, target_sr=16000)
                sr = 16000

            # Trim silent tails, apply WebRTC VAD on 30ms frames (480 samples at 16kHz)
            pcm16 = np.clip(y * 32767.0, -32768, 32767).astype(np.int16)
            vad = webrtcvad.Vad(2)
            frame_samples = 480  # 30ms
            speech_frames = 0
            for i in range(0, len(pcm16) - frame_samples + 1, frame_samples):
                frame_bytes = pcm16[i : i + frame_samples].tobytes()
                try:
                    if vad.is_speech(frame_bytes, 16000):
                        speech_frames += 1
                except Exception:
                    pass
            vad_seconds = speech_frames * 0.03

            # Cross-check with non-silent RMS intervals in librosa
            intervals = librosa.effects.split(y, top_db=30)
            rms_seconds = sum((end - start) / float(sr) for start, end in intervals)

            if vad_seconds > 0 and rms_seconds > 0:
                speaking_duration = round(min(max(vad_seconds, 0.0), rms_seconds * 1.15), 2)
            else:
                speaking_duration = round(max(vad_seconds, rms_seconds), 2)
        except Exception as exc:
            logger.warning("Audio VAD/Librosa analysis failed for %s: %s", audio_path, exc)

    # Fallback/clamp using segment durations if WAV unavailable
    seg_duration = sum(max(0.0, float(s.get("end", 0)) - float(s.get("start", 0))) for s in segments)
    if speaking_duration <= 0.1 and seg_duration > 0:
        speaking_duration = round(seg_duration, 2)

    # Intra-turn pauses: gaps between 1.5s and 6.0s are likely hesitation pauses;
    # gaps > 6.0s are treated conservatively as partner listening turns and excluded.
    pauses: List[float] = []
    for idx in range(1, len(segments)):
        gap = float(segments[idx].get("start", 0)) - float(segments[idx - 1].get("end", 0))
        if 1.5 <= gap <= 6.0:
            pauses.append(gap)

    effective_speaking_min = max(speaking_duration / 60.0, 0.05) if total_words > 0 and speaking_duration > 0 else 0.0
    wpm = round(total_words / effective_speaking_min, 1) if effective_speaking_min > 0 else 0.0

    # Speaking consistency across segments (higher is steadier)
    seg_wpms: List[float] = []
    for seg in segments:
        dur = float(seg.get("end", 0)) - float(seg.get("start", 0))
        wc = len((seg.get("text") or "").split())
        if dur >= 1.5 and wc >= 3:
            seg_wpms.append((wc / dur) * 60.0)

    if len(seg_wpms) >= 2:
        mean_wpm = float(np.mean(seg_wpms))
        std_wpm = float(np.std(seg_wpms))
        cv = std_wpm / max(mean_wpm, 1.0)
        consistency = round(max(0.0, min(100.0, 100.0 * (1.0 - min(cv, 1.0)))), 1)
    elif total_words > 0:
        consistency = 70.0
    else:
        consistency = 0.0

    return {
        "session_duration_seconds": round(total_audio_duration, 2),
        "speaking_duration_seconds": round(speaking_duration, 2),
        "words_per_minute": wpm,
        "long_pauses_count": len(pauses),
        "average_pause_seconds": round(sum(pauses) / len(pauses), 2) if pauses else 0.0,
        "speaking_consistency": consistency,
    }


def detect_fillers_contextually(transcript: str) -> Dict[str, int]:
    """
    Detect filler expressions conservatively using surrounding context so valid uses
    like 'I like reading' or 'I mean well' are not falsely penalized.
    """
    lower = f" {transcript.lower()} "
    counts: Dict[str, int] = {}

    # Unambiguous vocal hesitation tokens
    for tok in ("umm", "um", "uh", "ah"):
        matches = re.findall(rf"\b{tok}\b", lower)
        if matches:
            counts[tok] = len(matches)

    # 'like' as filler: comma-bound or paired with hesitation cues ('and like', 'is like,')
    like_matches = re.findall(r"(?:,\s*like\b|\blike,\s*|\band\s+like\b|\bso\s+like\b)", lower)
    if like_matches:
        counts["like"] = len(like_matches)

    # 'actually' / 'basically' at sentence/clause boundaries
    for adv in ("actually", "basically"):
        adv_matches = re.findall(rf"(?:^|[,.!?]\s+)\s*{adv}\b|\b{adv},", lower)
        if adv_matches:
            counts[adv] = len(adv_matches)

    # 'you know' / 'i mean' as discourse fillers when surrounded by pauses/commas or repeated
    for phrase in ("you know", "i mean"):
        p_matches = re.findall(rf"(?:,\s*{phrase}\b|\b{phrase},|^\s*{phrase}\b)", lower)
        if p_matches:
            counts[phrase] = len(p_matches)

    return counts


def analyze_grammar(transcript: str) -> Dict[str, Any]:
    if not transcript.strip():
        return {"issues_count": 0, "categories": {}, "sample_matches": []}

    tool = _get_language_tool()
    if tool is None:
        return {"issues_count": 0, "categories": {}, "sample_matches": []}

    ignored_rules = {
        "UPPERCASE_SENTENCE_START",
        "WHITESPACE_RULE",
        "PUNCTUATION_PARAGRAPH_END",
        "COMMA_PARENTHESIS_WHITESPACE",
        "EN_QUOTES",
    }
    categories: Counter[str] = Counter()
    samples: List[Dict[str, str]] = []

    try:
        matches = tool.check(transcript)
        for m in matches:
            rule_id = getattr(m, "ruleId", "") or ""
            if rule_id in ignored_rules:
                continue
            cat = getattr(m, "category", "Grammar") or "Grammar"
            categories[cat] += 1
            if len(samples) < 8:
                samples.append(
                    {
                        "rule": rule_id,
                        "category": cat,
                        "message": getattr(m, "message", ""),
                        "context": getattr(m, "context", ""),
                        "replacements": ", ".join((getattr(m, "replacements", []) or [])[:3]),
                    }
                )
    except Exception as exc:
        logger.warning("LanguageTool check failed: %s", exc)

    return {
        "issues_count": sum(categories.values()),
        "categories": dict(categories),
        "sample_matches": samples,
    }


def analyze_vocabulary(transcript: str, tokens: List[str]) -> Dict[str, Any]:
    total = len(tokens)
    if total == 0:
        return {
            "total_words": 0,
            "unique_words": 0,
            "vocabulary_diversity": 0.0,
            "repeated_words": [],
            "overused_expressions": [],
        }

    unique = len(set(tokens))
    diversity = round(unique / float(total), 3)

    content_tokens = [t for t in tokens if t not in STOPWORDS and len(t) > 2]
    freq = Counter(content_tokens)
    repeated = [
        {"word": word, "count": count}
        for word, count in freq.most_common(6)
        if count >= 3
    ]

    lower = transcript.lower()
    overused = [
        phrase for phrase in OVERUSED_PHRASES if len(re.findall(re.escape(phrase), lower)) >= 2
    ]

    return {
        "total_words": total,
        "unique_words": unique,
        "vocabulary_diversity": diversity,
        "repeated_words": repeated,
        "overused_expressions": overused,
    }


def estimate_english_usage(
    tokens: List[str],
    detected_language: Optional[str],
    language_probability: Optional[float],
    segments: List[Dict[str, Any]],
) -> Dict[str, Any]:
    if not tokens:
        return {
            "english_usage_estimate_pct": 0.0,
            "non_english_segments_count": 0,
            "language_switching_detected": False,
        }

    ascii_alpha = sum(1 for t in tokens if re.fullmatch(r"[a-z']+", t))
    core_hits = sum(1 for t in tokens if t in COMMON_ENGLISH_CORE)
    ascii_ratio = ascii_alpha / float(len(tokens))

    if detected_language == "en":
        lang_pct = round(min(100.0, max(70.0, ascii_ratio * 100.0)), 1)
        non_en_segs = sum(
            1
            for s in segments
            if s.get("text") and not re.search(r"[a-zA-Z]{2,}", s["text"])
        )
    elif detected_language is None:
        lang_pct = round(ascii_ratio * 100.0, 1)
        non_en_segs = 0
    else:
        # Multilingual or non-English detected: estimate conservatively
        core_ratio = min(1.0, (core_hits * 2.5) / float(len(tokens)))
        prob = language_probability or 0.5
        lang_pct = round(min(95.0, max(10.0, (ascii_ratio * 0.6 + core_ratio * 0.4) * (1.0 - prob * 0.4) * 100.0)), 1)
        non_en_segs = max(1, len(segments) // 2)

    return {
        "english_usage_estimate_pct": lang_pct,
        "non_english_segments_count": non_en_segs,
        "language_switching_detected": bool(detected_language and detected_language != "en" and core_hits >= 3),
    }


def compute_communication_metrics(
    audio_path: Optional[Path],
    transcript: str,
    segments: List[Dict[str, Any]],
    detected_language: Optional[str],
    language_probability: Optional[float],
    session_duration_seconds: float,
) -> tuple[CommunicationMetrics, Dict[str, Any]]:
    settings = get_settings()
    tokens = _tokenize_words(transcript)
    vocab = analyze_vocabulary(transcript, tokens)
    fluency = analyze_audio_vad_and_fluency(
        audio_path=audio_path,
        segments=segments,
        total_words=vocab["total_words"],
        session_duration_seconds=session_duration_seconds,
    )
    fillers = detect_fillers_contextually(transcript)
    grammar = analyze_grammar(transcript)
    english_usage = estimate_english_usage(
        tokens=tokens,
        detected_language=detected_language,
        language_probability=language_probability,
        segments=segments,
    )

    speaking_sec = fluency["speaking_duration_seconds"]
    total_words = vocab["total_words"]

    sufficient = True
    reason: Optional[str] = None
    if total_words < settings.MIN_WORDS_FOR_AI or speaking_sec < settings.MIN_SPEECH_SECONDS_FOR_AI:
        sufficient = False
        reason = (
            f"Insufficient speech detected for a reliable communication score "
            f"({total_words} words, {speaking_sec:.1f}s speaking time). "
            f"Try speaking at least {settings.MIN_WORDS_FOR_AI} words over {int(settings.MIN_SPEECH_SECONDS_FOR_AI)}+ seconds."
        )

    metrics = CommunicationMetrics(
        session_duration_seconds=fluency["session_duration_seconds"],
        speaking_duration_seconds=speaking_sec,
        total_words=total_words,
        unique_words=vocab["unique_words"],
        vocabulary_diversity=vocab["vocabulary_diversity"],
        words_per_minute=fluency["words_per_minute"],
        long_pauses_count=fluency["long_pauses_count"],
        average_pause_seconds=fluency["average_pause_seconds"],
        speaking_consistency=fluency["speaking_consistency"],
        filler_word_count=sum(fillers.values()),
        filler_words_breakdown=fillers,
        repeated_words=vocab["repeated_words"],
        overused_expressions=vocab["overused_expressions"],
        english_usage_estimate_pct=english_usage["english_usage_estimate_pct"],
        non_english_segments_count=english_usage["non_english_segments_count"],
        language_switching_detected=english_usage["language_switching_detected"],
        grammar_issues_count=grammar["issues_count"],
        grammar_issue_categories=grammar["categories"],
        detected_language=detected_language,
        sufficient_audio=sufficient,
        insufficient_audio_reason=reason,
    )
    return metrics, grammar
