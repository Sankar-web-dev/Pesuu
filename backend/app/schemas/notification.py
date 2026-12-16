from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field


class DeviceRegisterRequest(BaseModel):
    expo_push_token: str = Field(..., min_length=10, max_length=255)
    platform: str = Field("android", pattern=r"^(android|ios)$")


class DeviceResponse(BaseModel):
    id: str
    expo_push_token: str
    platform: str
    is_active: bool
    created_at: datetime


class NotificationResponse(BaseModel):
    id: str
    title: str
    message: str
    type: str
    reference_id: Optional[str] = None
    is_read: bool
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: List[NotificationResponse]
    unread_count: int
    total: int
