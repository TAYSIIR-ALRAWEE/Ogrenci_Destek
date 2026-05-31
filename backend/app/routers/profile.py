import os
import shutil
import time
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import hash_password, verify_password
from app.models.admin_user import AdminUser
from app.routers.auth import get_current_admin
from app.routers.admin_web import AdminUserResponse

router = APIRouter(prefix="/api/v1/web-admin", tags=["Profile"])

class PasswordChangeRequest(BaseModel):
    old_password: str
    new_password: str

def _populate_departments(admin: AdminUser, db: Session) -> AdminUser:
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
    admin.departments = dept_names
    return admin


@router.get("/users/me", response_model=AdminUserResponse)
def get_me(db: Session = Depends(get_db), current_admin: AdminUser = Depends(get_current_admin)):
    """
    Get the currently logged-in user's profile information.
    """
    return _populate_departments(current_admin, db)


@router.put("/users/me/password")
def change_password(
    body: PasswordChangeRequest,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin)
):
    """
    Change the currently logged-in user's password after verifying the old password.
    """
    if not verify_password(body.old_password, current_admin.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mevcut şifreniz yanlış."
        )

    if len(body.new_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yeni şifre en az 6 karakter olmalıdır."
        )

    current_admin.hashed_password = hash_password(body.new_password)
    db.commit()
    return {"message": "Şifreniz başarıyla güncellendi."}


@router.post("/users/me/avatar", response_model=AdminUserResponse)
def upload_avatar(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin)
):
    """
    Upload a profile picture for the currently logged-in user.
    Saves to static/avatars/ directory and updates avatar_url in the database.
    """
    # Validate file type
    if not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yalnızca görsel dosyaları yüklenebilir."
        )

    # Get extension
    filename = file.filename
    ext = "jpg"
    if "." in filename:
        ext = filename.split(".")[-1].lower()
        if ext not in ["jpg", "jpeg", "png", "gif", "webp"]:
            ext = "jpg"

    # Define paths
    static_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "static")
    avatars_dir = os.path.join(static_dir, "avatars")
    
    # Ensure directory exists
    os.makedirs(avatars_dir, exist_ok=True)

    # Clean up old avatars for this user to save space
    for f in os.listdir(avatars_dir):
        if f.startswith(f"avatar_{current_admin.id}_"):
            try:
                os.remove(os.path.join(avatars_dir, f))
            except Exception:
                pass

    # Save file with unique timestamp to prevent client caching
    new_filename = f"avatar_{current_admin.id}_{int(time.time())}.{ext}"
    dest_path = os.path.join(avatars_dir, new_filename)

    try:
        with open(dest_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Dosya kaydedilemedi: {str(e)}"
        )

    # Update database
    avatar_url = f"/static/avatars/{new_filename}"
    current_admin.avatar_url = avatar_url
    db.commit()
    db.refresh(current_admin)

    return _populate_departments(current_admin, db)


class ProfileUpdateRequest(BaseModel):
    phone: Optional[str] = None


@router.put("/users/me/profile", response_model=AdminUserResponse)
def update_profile(
    body: ProfileUpdateRequest,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin)
):
    """
    Update profile information (like phone number) for the currently logged-in user.
    """
    current_admin.phone = body.phone
    db.commit()
    db.refresh(current_admin)
    return _populate_departments(current_admin, db)


class SettingsUpdateRequest(BaseModel):
    notifications_enabled: bool


@router.put("/users/me/settings", response_model=AdminUserResponse)
def update_settings(
    body: SettingsUpdateRequest,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin)
):
    """
    Update user-specific settings like notification preferences.
    """
    current_admin.notifications_enabled = body.notifications_enabled
    db.commit()
    db.refresh(current_admin)
    return _populate_departments(current_admin, db)
