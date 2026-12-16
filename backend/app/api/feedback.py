from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import (
    AnalysisJob,
    CallSession,
    ConversationRequest,
    FeedbackReport,
    Transcript,
    User,
)
from app.repositories.helpers import safe_json_loads
from app.schemas.feedback import (
    AIFeedbackPayload,
    AnalysisStatusResponse,
    CommunicationMetrics,
    FeedbackReportListResponse,
    FeedbackReportResponse,
)
from app.services.auth_service import get_current_user

router = APIRouter(tags=["AI Feedback"])


def _to_feedback_response(db: Session, report: FeedbackReport) -> FeedbackReportResponse:
    session = db.get(CallSession, report.session_id)
    conv = db.get(ConversationRequest, session.conversation_request_id) if session else None
    transcript_row = db.scalar(
        select(Transcript).where(
            Transcript.session_id == report.session_id,
            Transcript.user_id == report.user_id,
        )
    )
    job = db.scalar(
        select(AnalysisJob).where(
            AnalysisJob.session_id == report.session_id,
            AnalysisJob.user_id == report.user_id,
        )
    )

    metrics_dict = safe_json_loads(report.metrics_json, {})
    scores_dict = safe_json_loads(report.scores_json, {})
    feedback_dict = safe_json_loads(report.feedback_json, {})

    metrics = CommunicationMetrics(**metrics_dict) if metrics_dict else CommunicationMetrics()
    feedback_obj = AIFeedbackPayload(**feedback_dict) if feedback_dict else None
    segments = safe_json_loads(transcript_row.segments_json, []) if transcript_row else []

    return FeedbackReportResponse(
        id=report.id,
        session_id=report.session_id,
        conversation_id=conv.id if conv else "",
        conversation_title=conv.title if conv else "Practice Conversation",
        topic=conv.topic if conv else "General conversation",
        user_id=report.user_id,
        overall_score=report.overall_score,
        processing_status=report.processing_status,
        metrics=metrics,
        scores={k: int(v) for k, v in scores_dict.items()} if scores_dict else {},
        feedback=feedback_obj,
        transcript=transcript_row.transcript if transcript_row else "",
        segments=segments,
        detected_language=transcript_row.detected_language if transcript_row else None,
        ai_unavailable_reason=job.error_message if job and report.processing_status in {"PARTIAL", "FAILED"} else None,
        created_at=report.created_at,
        updated_at=report.updated_at,
    )


@router.get("/api/feedback", response_model=FeedbackReportListResponse)
def list_my_feedback(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(
            select(FeedbackReport)
            .where(FeedbackReport.user_id == current_user.id)
            .order_by(FeedbackReport.created_at.desc())
        ).all()
    )
    total = len(rows)
    offset = (page - 1) * page_size
    return FeedbackReportListResponse(
        items=[_to_feedback_response(db, r) for r in rows[offset : offset + page_size]],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/api/feedback/{report_id}", response_model=FeedbackReportResponse)
def get_feedback_by_id(
    report_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = db.get(FeedbackReport, report_id)
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback report not found.")
    if report.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only access your own feedback reports.")
    return _to_feedback_response(db, report)


@router.get("/api/sessions/{session_id}/feedback", response_model=FeedbackReportResponse)
def get_session_feedback(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = db.scalar(
        select(FeedbackReport).where(
            FeedbackReport.session_id == session_id,
            FeedbackReport.user_id == current_user.id,
        )
    )
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback report not found for this session.")
    return _to_feedback_response(db, report)


@router.get("/api/sessions/{session_id}/analysis-status", response_model=AnalysisStatusResponse)
def get_analysis_status(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = db.get(CallSession, session_id)
    if not session or current_user.id not in (session.participant_a_id, session.participant_b_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    job = db.scalar(
        select(AnalysisJob).where(
            AnalysisJob.session_id == session_id,
            AnalysisJob.user_id == current_user.id,
        )
    )
    report = db.scalar(
        select(FeedbackReport).where(
            FeedbackReport.session_id == session_id,
            FeedbackReport.user_id == current_user.id,
        )
    )
    return AnalysisStatusResponse(
        session_id=session_id,
        job_status=job.status if job else "NOT_FOUND",
        stage=job.stage if job else "SAVING",
        processing_status=report.processing_status if report else "PENDING",
        attempts=job.attempts if job else 0,
        error_message=job.error_message if job else None,
        report_id=report.id if report else None,
    )
