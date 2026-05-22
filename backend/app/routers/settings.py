"""
routers/settings.py

Sistem ayarlarını yönetmek için Admin Web API uç noktaları.
Tüm ayarlar veritabanında anahtar-değer çiftleri olarak saklanır ve
AdminPanel'den dinamik olarak güncellenebilir.
"""

from typing import Dict
from fastapi import APIRouter, Depends, HTTPException, Header, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.setting import SystemSetting


router = APIRouter(prefix="/api/v1/web-admin", tags=["Settings"])

ADMIN_TOKEN = "my-secret-admin-token"


def verify_admin_token(x_admin_token: str = Header(...)):
    if x_admin_token != ADMIN_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing admin token.",
        )


# ---------------------------------------------------------------------------
# GET /settings
# ---------------------------------------------------------------------------

@router.get(
    "/settings",
    response_model=Dict[str, str],
    dependencies=[Depends(verify_admin_token)],
)
def get_settings(db: Session = Depends(get_db)) -> Dict[str, str]:
    """Tüm sistem ayarlarını düz bir {anahtar: değer} nesnesi olarak döndürür."""
    rows = db.query(SystemSetting).all()
    return {row.key: row.value for row in rows}


# ---------------------------------------------------------------------------
# PUT /settings
# ---------------------------------------------------------------------------

@router.put(
    "/settings",
    response_model=Dict[str, str],
    dependencies=[Depends(verify_admin_token)],
)
def update_settings(
    payload: Dict[str, str],
    db: Session = Depends(get_db),
) -> Dict[str, str]:
    """
    Bir veya daha fazla ayarı günceller.
    Mevcut satırlar güncellenir; bilinmeyen anahtarlar eklenir (upsert).
    Güncellenen tüm ayarları döndürür.
    """
    for key, value in payload.items():
        row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if row:
            row.value = value
        else:
            db.add(SystemSetting(key=key, value=value))

    db.commit()

    # Güncel durumu döndür
    rows = db.query(SystemSetting).all()
    return {row.key: row.value for row in rows}
