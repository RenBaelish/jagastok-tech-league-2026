import re
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.models import User
from app.rate_limit import SlidingWindowRateLimiter
from app.schemas import LoginRequest, RegisterRequest, TokenResponse, UserResponse
from app.security import create_access_token, hash_password, verify_password
from app.seed import ensure_seed_user_and_policy, ensure_user_policy


router = APIRouter(prefix="/auth", tags=["auth"])
auth_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60)
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _serialize_user(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        email=user.email,
        role=user.role,
        name=user.name,
        is_demo=(user.email.lower() == settings.demo_manager_email.lower()),
    )


@router.post("/login", response_model=TokenResponse)
def login(
    request: Request,
    payload: LoginRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    client_ip = request.client.host if request.client else "unknown"
    auth_limiter.check(f"login:{client_ip}")
    normalized_email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email atau kata sandi tidak valid.",
        )
    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=_serialize_user(user))


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(
    request: Request,
    payload: RegisterRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    client_ip = request.client.host if request.client else "unknown"
    auth_limiter.check(f"register:{client_ip}")
    normalized_email = payload.email.strip().lower()
    if not EMAIL_PATTERN.match(normalized_email):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Format email tidak valid.",
        )
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email sudah terdaftar. Silakan masuk.",
        )
    user = User(
        email=normalized_email,
        password_hash=hash_password(payload.password),
        role="STORE_MANAGER",
        name=payload.name.strip(),
    )
    db.add(user)
    db.flush()
    ensure_user_policy(db, user.id)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=_serialize_user(user))


@router.post("/demo", response_model=TokenResponse)
def login_demo(db: Session = Depends(get_db)) -> TokenResponse:
    user, _ = ensure_seed_user_and_policy(db)
    db.commit()
    if user.email != settings.demo_manager_email:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Konfigurasi akun demo tidak sesuai.",
        )
    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=_serialize_user(user))
