from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.auth import UserPublicProfile

ConversationStatus = Literal[
    "OPEN",
    "CONFIRMED",
    "WAITING",
    "IN_PROGRESS",
    "COMPLETED",
    "ENDED_EARLY",
    "CANCELLED",
    "NO_SHOW",
    "FAILED",
]

ALLOWED_TOPICS = [
    "General conversation",
    "Self-introduction",
    "Interview preparation",
    "Technology",
    "Education",
    "Career goals",
    "Travel",
    "Movies and entertainment",
    "Hobbies",
    "Group discussion practice",
    "Random topic",
    "Custom topic",
]

ALLOWED_LEVELS = ["Beginner", "Intermediate", "Advanced"]


class ConversationCreateRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=140)
    description: Optional[str] = Field(None, max_length=500)
    topic: str = Field(..., min_length=2, max_length=80)
    preferred_level: Literal["Beginner", "Intermediate", "Advanced"]
    scheduled_at: datetime
    duration_seconds: int = Field(600, ge=60, le=600)

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        return v.strip()

    @field_validator("topic")
    @classmethod
    def validate_topic(cls, v: str) -> str:
        v = v.strip()
        if v not in ALLOWED_TOPICS:
            raise ValueError(f"Topic must be one of: {', '.join(ALLOWED_TOPICS)}")
        return v


class ConversationUpdateRequest(BaseModel):
    title: Optional[str] = Field(None, min_length=3, max_length=140)
    description: Optional[str] = Field(None, max_length=500)
    topic: Optional[str] = Field(None, min_length=2, max_length=80)
    preferred_level: Optional[Literal["Beginner", "Intermediate", "Advanced"]] = None
    scheduled_at: Optional[datetime] = None
    duration_seconds: Optional[int] = Field(None, ge=60, le=600)


class ConversationResponse(BaseModel):
    id: str
    creator_id: str
    accepted_by_id: Optional[str] = None
    creator: UserPublicProfile
    accepted_by: Optional[UserPublicProfile] = None
    title: str
    description: Optional[str] = None
    topic: str
    preferred_level: str
    scheduled_at: datetime
    duration_seconds: int
    status: str
    accepted_at: Optional[datetime] = None
    session_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class ConversationListResponse(BaseModel):
    items: List[ConversationResponse]
    total: int
    page: int
    page_size: int


class AcceptResponse(BaseModel):
    conversation: ConversationResponse
    session_id: str


class JoinResponse(BaseModel):
    conversation: ConversationResponse
    session_id: str
    session_status: str
    both_joined: bool
    both_consented: bool
    max_duration_seconds: int
