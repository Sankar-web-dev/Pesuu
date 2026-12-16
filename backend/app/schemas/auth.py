from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

ProficiencyLevel = Literal["Beginner", "Intermediate", "Advanced"]

ALLOWED_GOALS = {
    "Improve grammar",
    "Improve fluency",
    "Interview preparation",
    "Improve vocabulary",
    "Improve confidence",
    "Professional communication",
    "Everyday conversation",
}


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    username: str = Field(..., min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_]+$")
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("full_name", "username")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return v.strip()

    @field_validator("confirm_password")
    @classmethod
    def passwords_match(cls, v: str, info) -> str:
        if "password" in info.data and v != info.data["password"]:
            raise ValueError("Passwords do not match")
        return v


class LoginRequest(BaseModel):
    email_or_username: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(..., min_length=10)


class LogoutRequest(BaseModel):
    refresh_token: Optional[str] = None


class UserPublicProfile(BaseModel):
    """Publicly visible participant profile — never includes email, phone, or private settings."""
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    username: str
    avatar_url: Optional[str] = "avatar_1"
    proficiency_level: Optional[str] = None


class UserSelfResponse(BaseModel):
    id: str
    full_name: str
    username: str
    email: str
    avatar_url: Optional[str] = "avatar_1"
    proficiency_level: Optional[str] = None
    native_language: Optional[str] = None
    communication_goals: List[str] = []
    preferred_topics: List[str] = []
    timezone: str = "UTC"
    daily_goal_minutes: int = 10
    weekly_goal_sessions: int = 5
    daily_reminder_enabled: bool = True
    daily_reminder_time: str = "20:00"
    is_active: bool = True
    profile_completed: bool = False
    created_at: datetime
    updated_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserSelfResponse


class UserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=120)
    username: Optional[str] = Field(None, min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_]+$")
    avatar_url: Optional[str] = Field(None, max_length=255)
    proficiency_level: Optional[ProficiencyLevel] = None
    native_language: Optional[str] = Field(None, max_length=64)
    communication_goals: Optional[List[str]] = None
    preferred_topics: Optional[List[str]] = None
    timezone: Optional[str] = Field(None, max_length=64)
    daily_goal_minutes: Optional[int] = Field(None, ge=5, le=120)
    weekly_goal_sessions: Optional[int] = Field(None, ge=1, le=21)
    daily_reminder_enabled: Optional[bool] = None
    daily_reminder_time: Optional[str] = Field(None, pattern=r"^\d{2}:\d{2}$")

    @field_validator("communication_goals")
    @classmethod
    def validate_goals(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        for goal in v:
            if goal not in ALLOWED_GOALS:
                raise ValueError(f"Unsupported communication goal: {goal}")
        return v


class UserStatsResponse(BaseModel):
    today_practice_minutes: float
    total_conversations: int
    total_practice_minutes: float
    total_speaking_minutes: float
    average_score: Optional[float] = None
    current_streak_days: int
    longest_streak_days: int


class UserDataExportResponse(BaseModel):
    exported_at: datetime
    user: UserSelfResponse
    conversations: List[Dict[str, Any]]
    feedback_reports: List[Dict[str, Any]]
    achievements: List[Dict[str, Any]]
