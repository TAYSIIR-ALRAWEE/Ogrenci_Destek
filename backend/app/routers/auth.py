"""
routers/auth.py

Authentication endpoints for the React Admin Web Panel.

POST /api/v1/auth/register  — create a new AdminUser account
POST /api/v1/auth/login     — verify credentials, return JWT
"""

from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session
from typing import Optional, List

import jwt

from app.core.database import get_db
from app.core.security import hash_password, verify_password, create_access_token, decode_access_token
from app.models.admin_user import AdminUser

router = APIRouter(prefix="/api/v1/auth", tags=["Auth"])

# ---------------------------------------------------------------------------
# OAuth2 scheme — reads `Authorization: Bearer <token>` header
# ---------------------------------------------------------------------------
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


# ---------------------------------------------------------------------------
# Request / Response schemas
# ---------------------------------------------------------------------------

class RegisterRequest(BaseModel):
    name: str
    email: EmailStr
    password: str


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    id: Optional[int] = None
    name: str
    email: str
    role: str
    department_id: Optional[int] = None
    avatar_url: Optional[str] = None
    phone: Optional[str] = None
    job_title: Optional[str] = None
    last_login: Optional[datetime] = None
    notifications_enabled: bool = True
    created_at: Optional[datetime] = None
    departments: List[str] = []


# ---------------------------------------------------------------------------
# Shared auth dependency  (imported by other routers)
# ---------------------------------------------------------------------------

def get_current_admin(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> AdminUser:
    """
    FastAPI dependency that validates the Bearer JWT and returns the AdminUser.
    Raises 401 if the token is missing, expired, or invalid.
    """
    credentials_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Geçersiz veya süresi dolmuş oturum. Lütfen tekrar giriş yapın.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_access_token(token)
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exc
    except Exception:
        raise credentials_exc

    admin = db.query(AdminUser).filter(AdminUser.id == int(user_id)).first()
    if admin is None:
        raise credentials_exc
    return admin


# ---------------------------------------------------------------------------
# POST /register
# ---------------------------------------------------------------------------

@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    """Create a new web-dashboard admin account."""
    # Duplicate email check
    existing = db.query(AdminUser).filter(AdminUser.email == body.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu e-posta adresi zaten kullanılıyor.",
        )

    if len(body.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Şifre en az 6 karakter olmalıdır.",
        )

    admin = AdminUser(
        name=body.name,
        email=body.email,
        hashed_password=hash_password(body.password),
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return {"message": "Hesap başarıyla oluşturuldu.", "id": admin.id}


# ---------------------------------------------------------------------------
# POST /login
# ---------------------------------------------------------------------------

@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    """Verify credentials and return a JWT access token."""
    admin = db.query(AdminUser).filter(AdminUser.email == body.email).first()

    if not admin or not verify_password(body.password, admin.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Yanlış e-posta veya şifre.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Set last_login timestamp
    admin.last_login = datetime.utcnow()
    db.commit()
    db.refresh(admin)

    # Fetch assigned department names
    from app.models.department import Department
    from app.routers.admin_web import _resolve_bot_staff
    dept_names = []
    if admin.role == "admin":
        dept_names = [d[0] for d in db.query(Department.name).all()]
    else:
        bot_staff = _resolve_bot_staff(admin, db)
        if bot_staff:
            dept_names = [dept.name for dept in bot_staff.departments]
        if admin.department_id:
            legacy_dept = db.query(Department).filter(Department.id == admin.department_id).first()
            if legacy_dept and legacy_dept.name not in dept_names:
                dept_names.append(legacy_dept.name)

    token = create_access_token(
        data={
            "sub": str(admin.id),
            "email": admin.email,
            "name": admin.name,
            "role": admin.role,
            "department_id": admin.department_id,
        }
    )

    return TokenResponse(
        access_token=token,
        id=admin.id,
        name=admin.name,
        email=admin.email,
        role=admin.role,
        department_id=admin.department_id,
        avatar_url=admin.avatar_url,
        phone=admin.phone,
        job_title=admin.job_title,
        last_login=admin.last_login,
        notifications_enabled=admin.notifications_enabled,
        created_at=admin.created_at,
        departments=dept_names,
    )
