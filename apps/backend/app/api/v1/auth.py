from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
import jwt
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user, get_user_roles_and_permissions, record_audit_log
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_otp,
    hash_otp,
    hash_password,
    verify_password,
)
from app.models.auth import OtpVerification, User, UserSession
from app.models.customer import CustomerPreference, CustomerProfile, Wishlist

router = APIRouter(prefix="/auth", tags=["Authentication"])
settings = get_settings()


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=255)
    email: Optional[EmailStr] = None
    mobile: Optional[str] = Field(default=None, min_length=10, max_length=20)
    password: str = Field(min_length=8, max_length=128)
    customer_type: str = Field(default="individual", pattern="^(individual|business)$")
    gstin: Optional[str] = None


class LoginRequest(BaseModel):
    identifier: str  # email or mobile
    password: str


class OtpRequest(BaseModel):
    target: str
    purpose: str = Field(default="login", pattern="^(login|verify_mobile|reset_password)$")


class OtpVerifyRequest(BaseModel):
    target: str
    otp: str
    purpose: str = "login"


class RefreshRequest(BaseModel):
    refresh_token: str


def _issue_tokens(db: Session, user: User, request: Request) -> dict:
    session_id = secrets.token_hex(24)
    refresh_token = create_refresh_token(str(user.id), session_id)
    refresh_hash = hashlib.sha256(refresh_token.encode("utf-8")).hexdigest()
    sess = UserSession(
        id=session_id,
        user_id=user.id,
        refresh_token_hash=refresh_hash,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(sess)
    roles, perms = get_user_roles_and_permissions(user)
    access_token = create_access_token(
        str(user.id),
        {"roles": sorted(roles), "is_staff": user.is_staff},
    )
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "mobile": user.mobile,
            "is_staff": user.is_staff,
            "roles": sorted(roles),
            "permissions": sorted(perms),
        },
    }


import re


def _normalize_email(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    cleaned = raw.strip().lower()
    return cleaned if cleaned else None


def _normalize_mobile(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    digits = re.sub(r"\D", "", raw.strip())
    if len(digits) == 12 and digits.startswith("91"):
        return digits[2:]
    if len(digits) == 11 and digits.startswith("0"):
        return digits[1:]
    return digits if digits else None


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    norm_email = _normalize_email(str(payload.email)) if payload.email else None
    norm_mobile = _normalize_mobile(payload.mobile)
    if not norm_email and not norm_mobile:
        raise HTTPException(status_code=400, detail="Either email or mobile number is required.")

    filters = []
    if norm_email:
        filters.append(User.email == norm_email)
    if norm_mobile:
        filters.append(User.mobile == norm_mobile)

    if db.execute(select(User).where(or_(*filters))).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="An account with this email or mobile already exists.")

    user = User(
        full_name=payload.full_name.strip(),
        email=norm_email,
        mobile=norm_mobile,
        password_hash=hash_password(payload.password),
        is_active=True,
        is_staff=False,
    )
    db.add(user)
    db.flush()

    customer_code = f"CUST-{user.id:06d}"
    db.add(CustomerProfile(
        user_id=user.id,
        customer_code=customer_code,
        customer_type=payload.customer_type,
        gstin=payload.gstin,
    ))
    db.add(CustomerPreference(user_id=user.id))
    db.add(Wishlist(user_id=user.id))
    record_audit_log(db, user.id, "auth.register", "user", str(user.id), {}, request)

    tokens = _issue_tokens(db, user, request)
    db.commit()
    return tokens


@router.post("/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    raw_ident = payload.identifier.strip()
    ident_email = _normalize_email(raw_ident)
    ident_mobile = _normalize_mobile(raw_ident)
    lookup_clauses = []
    if ident_email:
        lookup_clauses.append(User.email == ident_email)
    if ident_mobile:
        lookup_clauses.append(User.mobile == ident_mobile)
    if raw_ident:
        lookup_clauses.append(User.mobile == raw_ident)
    user = db.execute(select(User).where(or_(*lookup_clauses))).scalar_one_or_none() if lookup_clauses else None

    if not user or not user.password_hash:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials.")

    now = datetime.now(timezone.utc)
    if user.locked_until:
        locked_until = user.locked_until if user.locked_until.tzinfo else user.locked_until.replace(tzinfo=timezone.utc)
        if locked_until > now:
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Account temporarily locked. Try again later.")

    if not verify_password(payload.password, user.password_hash):
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= 5:
            user.locked_until = now + timedelta(minutes=15)
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials.")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is suspended.")

    user.failed_login_attempts = 0
    user.locked_until = None
    tokens = _issue_tokens(db, user, request)
    db.commit()
    return tokens


@router.post("/otp/request")
def request_otp(payload: OtpRequest, db: Session = Depends(get_db)):
    target = payload.target.strip()
    recent_count = len(
        db.execute(
            select(OtpVerification).where(
                OtpVerification.target == target,
                OtpVerification.created_at >= datetime.now(timezone.utc) - timedelta(minutes=10),
            )
        ).scalars().all()
    )
    if recent_count >= 5:
        raise HTTPException(status_code=429, detail="Too many OTP requests. Please wait before retrying.")

    otp = generate_otp(6)
    salt = secrets.token_hex(16)
    record = OtpVerification(
        target=target,
        purpose=payload.purpose,
        otp_hash=hash_otp(otp, salt),
        salt=salt,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
    )
    db.add(record)
    db.commit()

    response = {"message": "OTP dispatched", "expires_in_seconds": 600}
    if settings.OTP_TEST_MODE:
        response["test_mode_otp"] = otp
    return response


@router.post("/otp/verify")
def verify_otp(payload: OtpVerifyRequest, request: Request, db: Session = Depends(get_db)):
    target = payload.target.strip()
    record = db.execute(
        select(OtpVerification)
        .where(
            OtpVerification.target == target,
            OtpVerification.purpose == payload.purpose,
            OtpVerification.verified == False,
        )
        .order_by(OtpVerification.id.desc())
    ).scalar_one_or_none()

    if not record:
        raise HTTPException(status_code=400, detail="No pending OTP found.")
    exp = record.expires_at if record.expires_at.tzinfo else record.expires_at.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="OTP has expired.")
    if record.attempts >= 5:
        raise HTTPException(status_code=429, detail="Maximum OTP verification attempts exceeded.")

    record.attempts += 1
    if hash_otp(payload.otp.strip(), record.salt) != record.otp_hash:
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid OTP.")

    record.verified = True
    user = db.execute(select(User).where(or_(User.mobile == target, User.email == target.lower()))).scalar_one_or_none()
    if user:
        if target == user.mobile:
            user.mobile_verified = True
        if target.lower() == user.email:
            user.email_verified = True
        tokens = _issue_tokens(db, user, request)
        db.commit()
        return {"verified": True, **tokens}

    db.commit()
    return {"verified": True}


@router.post("/refresh")
def refresh_token(payload: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    try:
        decoded = decode_token(payload.refresh_token)
        if decoded.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Invalid refresh token.")
        sid = decoded.get("sid")
        user_id = int(decoded.get("sub"))
    except (jwt.PyJWTError, ValueError, TypeError):
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token.")

    sess = db.execute(select(UserSession).where(UserSession.id == sid, UserSession.user_id == user_id)).scalar_one_or_none()
    if not sess or sess.revoked_at is not None:
        raise HTTPException(status_code=401, detail="Session revoked.")
    token_hash = hashlib.sha256(payload.refresh_token.encode("utf-8")).hexdigest()
    if token_hash != sess.refresh_token_hash:
        raise HTTPException(status_code=401, detail="Invalid session token.")

    sess.revoked_at = datetime.now(timezone.utc)
    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User inactive.")

    tokens = _issue_tokens(db, user, request)
    db.commit()
    return tokens


@router.post("/logout")
def logout(payload: RefreshRequest, db: Session = Depends(get_db)):
    try:
        decoded = decode_token(payload.refresh_token)
        sid = decoded.get("sid")
        if sid:
            sess = db.get(UserSession, sid)
            if sess:
                sess.revoked_at = datetime.now(timezone.utc)
                db.commit()
    except jwt.PyJWTError:
        pass
    return {"message": "Logged out"}


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=400, detail="New password must be different from current password.")
    user.password_hash = hash_password(payload.new_password)
    record_audit_log(db, user.id, "auth.change_password", "user", str(user.id), {}, request)
    db.commit()
    return {"message": "Password changed successfully."}


@router.get("/me")
def get_me(user: User = Depends(get_current_user)):
    roles, perms = get_user_roles_and_permissions(user)
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "mobile": user.mobile,
        "email_verified": user.email_verified,
        "mobile_verified": user.mobile_verified,
        "is_staff": user.is_staff,
        "roles": sorted(roles),
        "permissions": sorted(perms),
    }
