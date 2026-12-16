from datetime import datetime, timezone
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.entities import RefreshToken, User
from app.repositories.helpers import to_user_self
from app.schemas.auth import AuthResponse, LoginRequest, RegisterRequest

bearer_scheme = HTTPBearer(auto_error=False)


def _issue_token_pair(db: Session, user: User) -> AuthResponse:
    settings = get_settings()
    access_token = create_access_token(user.id)
    refresh_token, refresh_exp = create_refresh_token(user.id)

    db_token = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(refresh_token),
        expires_at=refresh_exp,
    )
    db.add(db_token)
    db.commit()

    return AuthResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=to_user_self(user),
    )


def register_user(db: Session, payload: RegisterRequest) -> AuthResponse:
    email_norm = payload.email.strip().lower()
    username_norm = payload.username.strip().lower()

    existing_email = db.scalar(select(User).where(User.email == email_norm))
    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    existing_username = db.scalar(select(User).where(User.username == username_norm))
    if existing_username:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This username is already taken.",
        )

    user = User(
        full_name=payload.full_name.strip(),
        username=username_norm,
        email=email_norm,
        password_hash=hash_password(payload.password),
        avatar_url="avatar_1",
        timezone="UTC",
    )
    db.add(user)
    db.flush()
    return _issue_token_pair(db, user)


def login_user(db: Session, payload: LoginRequest) -> AuthResponse:
    ident = payload.email_or_username.strip().lower()
    user = db.scalar(
        select(User).where(or_(User.email == ident, User.username == ident))
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated.",
        )
    return _issue_token_pair(db, user)


def refresh_user_tokens(db: Session, raw_refresh_token: str) -> AuthResponse:
    try:
        decoded = decode_token(raw_refresh_token, expected_type="refresh")
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token.",
        )

    token_digest = hash_token(raw_refresh_token)
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_digest))
    now = datetime.now(timezone.utc)
    if not stored or stored.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has been revoked.",
        )
    exp = stored.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has expired.",
        )

    user = db.get(User, decoded["sub"])
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive.",
        )

    # Rotate refresh token
    stored.revoked_at = now
    db.flush()
    return _issue_token_pair(db, user)


def revoke_refresh_token(db: Session, user_id: str, raw_refresh_token: Optional[str]) -> None:
    now = datetime.now(timezone.utc)
    if raw_refresh_token:
        digest = hash_token(raw_refresh_token)
        stored = db.scalar(
            select(RefreshToken).where(
                RefreshToken.token_hash == digest, RefreshToken.user_id == user_id
            )
        )
        if stored and stored.revoked_at is None:
            stored.revoked_at = now
    else:
        tokens = db.scalars(
            select(RefreshToken).where(
                RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None)
            )
        ).all()
        for tok in tokens:
            tok.revoked_at = now
    db.commit()


def authenticate_access_token(db: Session, token: str) -> User:
    try:
        payload = decode_token(token, expected_type="access")
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
        )
    user = db.get(User, payload.get("sub"))
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return user


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication credentials.",
        )
    return authenticate_access_token(db, credentials.credentials)
