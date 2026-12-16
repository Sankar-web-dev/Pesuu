from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import DeviceToken, Notification, User
from app.schemas.notification import (
    DeviceRegisterRequest,
    DeviceResponse,
    NotificationListResponse,
    NotificationResponse,
)
from app.services.auth_service import get_current_user

router = APIRouter(tags=["Notifications & Devices"])


@router.get("/api/notifications", response_model=NotificationListResponse)
def list_notifications(
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(
            select(Notification)
            .where(Notification.user_id == current_user.id)
            .order_by(Notification.created_at.desc())
            .limit(limit)
        ).all()
    )
    unread_count = sum(1 for r in rows if not r.is_read)
    return NotificationListResponse(
        items=[
            NotificationResponse(
                id=r.id,
                title=r.title,
                message=r.message,
                type=r.type,
                reference_id=r.reference_id,
                is_read=r.is_read,
                created_at=r.created_at,
            )
            for r in rows
        ],
        unread_count=unread_count,
        total=len(rows),
    )


@router.patch("/api/notifications/{notification_id}/read", response_model=NotificationResponse)
def mark_notification_read(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.get(Notification, notification_id)
    if not notif or notif.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return NotificationResponse(
        id=notif.id,
        title=notif.title,
        message=notif.message,
        type=notif.type,
        reference_id=notif.reference_id,
        is_read=notif.is_read,
        created_at=notif.created_at,
    )


@router.post("/api/notifications/read-all", status_code=status.HTTP_204_NO_CONTENT)
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Notification).where(
            Notification.user_id == current_user.id, Notification.is_read.is_(False)
        )
    ).all()
    for r in rows:
        r.is_read = True
    db.commit()


@router.post("/api/devices/register", response_model=DeviceResponse, status_code=status.HTTP_201_CREATED)
def register_device(
    payload: DeviceRegisterRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing = db.scalar(
        select(DeviceToken).where(DeviceToken.expo_push_token == payload.expo_push_token)
    )
    if existing:
        existing.user_id = current_user.id
        existing.platform = payload.platform
        existing.is_active = True
        db.commit()
        db.refresh(existing)
        token_row = existing
    else:
        token_row = DeviceToken(
            user_id=current_user.id,
            expo_push_token=payload.expo_push_token,
            platform=payload.platform,
            is_active=True,
        )
        db.add(token_row)
        db.commit()
        db.refresh(token_row)

    return DeviceResponse(
        id=token_row.id,
        expo_push_token=token_row.expo_push_token,
        platform=token_row.platform,
        is_active=token_row.is_active,
        created_at=token_row.created_at,
    )


@router.delete("/api/devices/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
def unregister_device(
    device_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.get(DeviceToken, device_id)
    if not row or row.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found.")
    db.delete(row)
    db.commit()
