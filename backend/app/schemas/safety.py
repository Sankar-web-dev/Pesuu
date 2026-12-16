from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.auth import UserPublicProfile

ReportReason = Literal[
    "Inappropriate language",
    "Harassment",
    "Abusive behaviour",
    "Spam",
    "Inappropriate conversation",
    "Other",
]


class BlockUserResponse(BaseModel):
    blocked_user: UserPublicProfile
    created_at: datetime


class BlockedUserListResponse(BaseModel):
    items: List[BlockUserResponse]


class CreateReportRequest(BaseModel):
    reported_user_id: str
    session_id: Optional[str] = None
    reason: ReportReason
    description: Optional[str] = Field(None, max_length=1000)


class ReportResponse(BaseModel):
    id: str
    reporter_id: str
    reported_user_id: str
    session_id: Optional[str] = None
    reason: str
    description: Optional[str] = None
    status: str
    created_at: datetime


class ReportListResponse(BaseModel):
    items: List[ReportResponse]
    total: int


class UpdateReportStatusRequest(BaseModel):
    status: Literal["OPEN", "REVIEWING", "RESOLVED", "DISMISSED"]
