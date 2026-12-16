import asyncio
import logging
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import DeviceToken, Notification

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def create_notification(
    db: Session,
    user_id: str,
    title: str,
    message: str,
    notif_type: str,
    reference_id: Optional[str] = None,
    commit: bool = False,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        title=title[:160],
        message=message,
        type=notif_type,
        reference_id=reference_id,
        is_read=False,
    )
    db.add(notif)
    if commit:
        db.commit()
        db.refresh(notif)
    else:
        db.flush()
    return notif


def get_active_push_tokens(db: Session, user_id: str) -> List[str]:
    rows = db.scalars(
        select(DeviceToken).where(DeviceToken.user_id == user_id, DeviceToken.is_active.is_(True))
    ).all()
    return [r.expo_push_token for r in rows]


async def send_expo_push_notifications(
    tokens: List[str],
    title: str,
    body: str,
    data: Optional[Dict[str, Any]] = None,
) -> List[str]:
    """Send Expo push notifications and return any invalid tokens to deactivate."""
    valid_tokens = [
        t for t in tokens if t.startswith("ExponentPushToken[") or t.startswith("ExpoPushToken[")
    ]
    if not valid_tokens:
        return []

    settings = get_settings()
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if settings.EXPO_ACCESS_TOKEN:
        headers["Authorization"] = f"Bearer {settings.EXPO_ACCESS_TOKEN}"

    messages = [
        {
            "to": token,
            "sound": "default",
            "title": title,
            "body": body,
            "data": data or {},
        }
        for token in valid_tokens
    ]

    invalid_tokens: List[str] = []
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(EXPO_PUSH_URL, json=messages, headers=headers)
            if resp.status_code == 200:
                payload = resp.json()
                for token, ticket in zip(valid_tokens, payload.get("data", [])):
                    if ticket.get("status") == "error":
                        details = ticket.get("details", {})
                        if details.get("error") == "DeviceNotRegistered":
                            invalid_tokens.append(token)
            else:
                logger.warning("Expo push API returned status %s", resp.status_code)
    except Exception as exc:
        logger.warning("Failed to send Expo push notification: %s", exc)

    return invalid_tokens


def dispatch_push_in_background(
    db: Session,
    user_id: str,
    title: str,
    body: str,
    notif_type: str,
    reference_id: Optional[str] = None,
) -> None:
    tokens = get_active_push_tokens(db, user_id)
    if not tokens:
        return
    data = {"type": notif_type, "reference_id": reference_id}
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(send_expo_push_notifications(tokens, title, body, data))
    except RuntimeError:
        # Called outside an event loop (e.g., background thread/worker)
        try:
            asyncio.run(send_expo_push_notifications(tokens, title, body, data))
        except Exception:
            pass
