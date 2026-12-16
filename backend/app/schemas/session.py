from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field

from app.schemas.auth import UserPublicProfile


class IceServerConfig(BaseModel):
    urls: List[str]
    username: Optional[str] = None
    credential: Optional[str] = None


class IceConfigResponse(BaseModel):
    ice_servers: List[IceServerConfig]
    ttl_seconds: int = 3600


class ConsentRequest(BaseModel):
    consent_version: str = Field("1.0", max_length=20)
    accepted: bool = True


class ConsentStatusResponse(BaseModel):
    session_id: str
    participant_a_consented: bool
    participant_b_consented: bool
    both_consented: bool
    withdrawn: bool = False
    session_status: str


class EndCallRequest(BaseModel):
    reason: Optional[str] = Field("user_ended", max_length=64)


class SessionResponse(BaseModel):
    id: str
    conversation_request_id: str
    topic: str
    title: str
    participant_a: UserPublicProfile
    participant_b: UserPublicProfile
    participant_a_joined: bool
    participant_b_joined: bool
    participant_a_consented: bool
    participant_b_consented: bool
    started_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None
    duration_seconds: int
    max_duration_seconds: int
    remaining_seconds: int
    ended_by_id: Optional[str] = None
    end_reason: Optional[str] = None
    status: str
    created_at: datetime
