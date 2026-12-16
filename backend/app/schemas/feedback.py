from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator


class GrammarCorrection(BaseModel):
    original: str
    corrected: str
    explanation: str


class VocabularySuggestion(BaseModel):
    original_word: str
    suggested_word: str
    example: str


class PracticeExercise(BaseModel):
    title: str
    description: str


class AIScores(BaseModel):
    grammar: int = Field(..., ge=0, le=100)
    vocabulary: int = Field(..., ge=0, le=100)
    fluency: int = Field(..., ge=0, le=100)
    sentence_formation: int = Field(..., ge=0, le=100)
    english_usage: int = Field(..., ge=0, le=100)


class AIFeedbackPayload(BaseModel):
    """Strict schema matching required OpenRouter JSON output."""
    overall_score: int = Field(..., ge=0, le=100)
    performance_level: str
    summary: str
    scores: AIScores
    strengths: List[str] = Field(default_factory=list)
    grammar_corrections: List[GrammarCorrection] = Field(default_factory=list)
    vocabulary_suggestions: List[VocabularySuggestion] = Field(default_factory=list)
    areas_to_improve: List[str] = Field(default_factory=list)
    practice_exercises: List[PracticeExercise] = Field(default_factory=list)
    encouragement: str
    next_session_focus: Optional[str] = None

    @field_validator("performance_level")
    @classmethod
    def normalize_level(cls, v: str) -> str:
        cleaned = v.strip()
        if cleaned in {"Beginner", "Intermediate", "Upper-Intermediate", "Advanced"}:
            return cleaned
        return cleaned[:40] if cleaned else "Intermediate"


class CommunicationMetrics(BaseModel):
    session_duration_seconds: float = 0.0
    speaking_duration_seconds: float = 0.0
    total_words: int = 0
    unique_words: int = 0
    vocabulary_diversity: float = 0.0
    words_per_minute: float = 0.0
    long_pauses_count: int = 0
    average_pause_seconds: float = 0.0
    speaking_consistency: float = 0.0
    filler_word_count: int = 0
    filler_words_breakdown: Dict[str, int] = Field(default_factory=dict)
    repeated_words: List[Dict[str, Any]] = Field(default_factory=list)
    overused_expressions: List[str] = Field(default_factory=list)
    english_usage_estimate_pct: float = 100.0
    non_english_segments_count: int = 0
    language_switching_detected: bool = False
    grammar_issues_count: int = 0
    grammar_issue_categories: Dict[str, int] = Field(default_factory=dict)
    detected_language: Optional[str] = None
    sufficient_audio: bool = False
    insufficient_audio_reason: Optional[str] = None


class FeedbackReportResponse(BaseModel):
    id: str
    session_id: str
    conversation_id: str
    conversation_title: str
    topic: str
    user_id: str
    overall_score: Optional[int] = None
    processing_status: str
    metrics: CommunicationMetrics
    scores: Dict[str, int] = Field(default_factory=dict)
    feedback: Optional[AIFeedbackPayload] = None
    transcript: str = ""
    segments: List[Dict[str, Any]] = Field(default_factory=list)
    detected_language: Optional[str] = None
    ai_unavailable_reason: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class FeedbackReportListResponse(BaseModel):
    items: List[FeedbackReportResponse]
    total: int
    page: int
    page_size: int


class AnalysisStatusResponse(BaseModel):
    session_id: str
    job_status: str
    stage: str
    processing_status: str
    attempts: int
    error_message: Optional[str] = None
    report_id: Optional[str] = None
