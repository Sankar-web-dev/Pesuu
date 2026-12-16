from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import rate_limit_auth
from app.models.entities import User
from app.repositories.helpers import to_user_self
from app.schemas.auth import (
    AuthResponse,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    UserSelfResponse,
)
from app.services.auth_service import (
    get_current_user,
    login_user,
    refresh_user_tokens,
    register_user,
    revoke_refresh_token,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_auth),
):
    return register_user(db, payload)


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_auth),
):
    return login_user(db, payload)


@router.post("/refresh", response_model=AuthResponse)
def refresh(
    payload: RefreshRequest,
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_auth),
):
    return refresh_user_tokens(db, payload.refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    payload: LogoutRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    revoke_refresh_token(db, current_user.id, payload.refresh_token)


@router.get("/me", response_model=UserSelfResponse)
def auth_me(current_user: User = Depends(get_current_user)):
    return to_user_self(current_user)
