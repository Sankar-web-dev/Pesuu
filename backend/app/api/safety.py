from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import rate_limit_write
from app.models.entities import BlockedUser, User, UserReport
from app.repositories.helpers import to_user_public
from app.schemas.safety import (
    BlockedUserListResponse,
    BlockUserResponse,
    CreateReportRequest,
    ReportListResponse,
    ReportResponse,
    UpdateReportStatusRequest,
)
from app.services.auth_service import get_current_user

router = APIRouter(tags=["Safety & Moderation"])


def _verify_admin_key(x_admin_key: str = Header(..., alias="X-Admin-Key")) -> None:
    settings = get_settings()
    if x_admin_key != settings.ADMIN_API_KEY:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid admin key.")


@router.post("/api/users/{target_user_id}/block", response_model=BlockUserResponse, status_code=status.HTTP_201_CREATED)
def block_user(
    target_user_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if target_user_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot block yourself.")
    target = db.get(User, target_user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    existing = db.scalar(
        select(BlockedUser).where(
            BlockedUser.blocker_id == current_user.id,
            BlockedUser.blocked_user_id == target_user_id,
        )
    )
    if not existing:
        existing = BlockedUser(blocker_id=current_user.id, blocked_user_id=target_user_id)
        db.add(existing)
        db.commit()
        db.refresh(existing)

    return BlockUserResponse(blocked_user=to_user_public(target), created_at=existing.created_at)


@router.delete("/api/users/{target_user_id}/block", status_code=status.HTTP_204_NO_CONTENT)
def unblock_user(
    target_user_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing = db.scalar(
        select(BlockedUser).where(
            BlockedUser.blocker_id == current_user.id,
            BlockedUser.blocked_user_id == target_user_id,
        )
    )
    if existing:
        db.delete(existing)
        db.commit()


@router.get("/api/users/blocked", response_model=BlockedUserListResponse)
def list_blocked_users(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(
            select(BlockedUser)
            .where(BlockedUser.blocker_id == current_user.id)
            .order_by(BlockedUser.created_at.desc())
        ).all()
    )
    items = []
    for row in rows:
        user = db.get(User, row.blocked_user_id)
        if user:
            items.append(BlockUserResponse(blocked_user=to_user_public(user), created_at=row.created_at))
    return BlockedUserListResponse(items=items)


@router.post("/api/reports", response_model=ReportResponse, status_code=status.HTTP_201_CREATED)
def submit_report(
    payload: CreateReportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_write),
):
    if payload.reported_user_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot report yourself.")
    target = db.get(User, payload.reported_user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reported user not found.")

    report = UserReport(
        reporter_id=current_user.id,
        reported_user_id=payload.reported_user_id,
        session_id=payload.session_id,
        reason=payload.reason,
        description=payload.description.strip() if payload.description else None,
        status="OPEN",
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return ReportResponse(
        id=report.id,
        reporter_id=report.reporter_id,
        reported_user_id=report.reported_user_id,
        session_id=report.session_id,
        reason=report.reason,
        description=report.description,
        status=report.status,
        created_at=report.created_at,
    )


@router.get("/api/admin/reports", response_model=ReportListResponse, dependencies=[Depends(_verify_admin_key)])
def admin_list_reports(db: Session = Depends(get_db)):
    rows = list(db.scalars(select(UserReport).order_by(UserReport.created_at.desc())).all())
    return ReportListResponse(
        items=[
            ReportResponse(
                id=r.id,
                reporter_id=r.reporter_id,
                reported_user_id=r.reported_user_id,
                session_id=r.session_id,
                reason=r.reason,
                description=r.description,
                status=r.status,
                created_at=r.created_at,
            )
            for r in rows
        ],
        total=len(rows),
    )


@router.patch("/api/admin/reports/{report_id}", response_model=ReportResponse, dependencies=[Depends(_verify_admin_key)])
def admin_update_report_status(
    report_id: str,
    payload: UpdateReportStatusRequest,
    db: Session = Depends(get_db),
):
    report = db.get(UserReport, report_id)
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")
    report.status = payload.status
    db.commit()
    db.refresh(report)
    return ReportResponse(
        id=report.id,
        reporter_id=report.reporter_id,
        reported_user_id=report.reported_user_id,
        session_id=report.session_id,
        reason=report.reason,
        description=report.description,
        status=report.status,
        created_at=report.created_at,
    )
