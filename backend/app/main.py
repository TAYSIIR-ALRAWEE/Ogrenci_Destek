from fastapi import FastAPI
from fastapi import WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.core.database import Base, engine, SessionLocal
from app.core.config import settings as app_settings
# Import all models to ensure they're registered with SQLAlchemy
from app.models import user, ticket, message, department, admin_alert
from app.models.setting import SystemSetting
from app.models.admin_user import AdminUser  # registers admin_users table
from app.routers import telegram_webhook, admin_web, departments, settings
from app.routers.auth import router as auth_router
from app.routers.profile import router as profile_router
from app.services.websocket_manager import manager
import asyncio
from app.services.escalation_worker import escalation_loop
import pathlib

Base.metadata.create_all(bind=engine)


# ---------------------------------------------------------------------------
# Varsayılan ayarları oluştur (idempotent — yalnızca eksik satırlar eklenir)
# ---------------------------------------------------------------------------
def _seed_default_settings():
    """
    Gerekli sistem ayarlarının veritabanında mevcut olduğundan emin olur.
    Yalnızca eksik anahtarları ekler; mevcut değerlere dokunmaz.
    """
    defaults = {
        "rule_a_idle_hours":   "12",
        "rule_c_grace_hours":  "2",
        "rule_z_zombie_hours": "24",
        "bot_welcome_message": (
            "Sorunuz ilgili destek ekibimize iletilmiştir. "
            "En kısa sürede size geri dönülecektir."
        ),
        # Kural A — öğrenci sessizliği sonrası otomatik kapanış mesajı
        "rule_a_close_message": (
            "✅ Talebiniz otomatik olarak kapatıldı. "
            "Başka sorularınız olursa her zaman yazabilirsiniz."
        ),
        # Kural C — tüm personel tükenmesi sonrası kapanış mesajı
        "rule_c_close_message": (
            "📋 Talebiniz yöneticiye iletildi ve kapatıldı. "
            "En kısa sürede sizinle iletişime geçilecektir."
        ),
        # Çalışma saatleri (UTC+3 yerel saat)
        "work_start_hour": "8",
        "work_end_hour":   "18",
        # Resmi tatil günleri: virgülle ayrılmış YYYY-MM-DD listesi (boş = tatil yok)
        "holiday_dates": "",
    }
    db = SessionLocal()
    try:
        for key, value in defaults.items():
            exists = db.query(SystemSetting).filter(SystemSetting.key == key).first()
            if not exists:
                db.add(SystemSetting(key=key, value=value))
        db.commit()
    finally:
        db.close()


def _seed_default_admin():
    """
    Seeds a default admin account if no admin users exist.
    """
    from app.core.security import hash_password
    db = SessionLocal()
    try:
        exists = db.query(AdminUser).first()
        if not exists:
            admin = AdminUser(
                name="Süper Yönetici",
                email="admin@helpdesk.com",
                hashed_password=hash_password("admin123"),
                role="admin",
                is_verified=True
            )
            db.add(admin)
            db.commit()
    finally:
        db.close()


app = FastAPI(
    title="University Helpdesk",
    description="Telegram-based helpdesk backend with anonymous staff relay.",
    version="2.0.0",
)

# Build allowed origins from FRONTEND_URL in .env plus common localhost/IP entries.
# Strips trailing slashes so matching works regardless of .env formatting.
_frontend_origin = app_settings.FRONTEND_URL.rstrip("/")
_allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    _frontend_origin,
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(telegram_webhook.router)
app.include_router(admin_web.router)
app.include_router(departments.router)
app.include_router(settings.router)
app.include_router(profile_router)

# Serve uploaded avatars and any other static assets
_STATIC_DIR = pathlib.Path(__file__).parent.parent / "static"
_STATIC_DIR.mkdir(parents=True, exist_ok=True)
(pathlib.Path(_STATIC_DIR) / "avatars").mkdir(exist_ok=True)
app.mount("/static", StaticFiles(directory=str(_STATIC_DIR)), name="static")

escalation_task = None

@app.on_event("startup")
async def startup_event():
    global escalation_task
    _seed_default_settings()
    _seed_default_admin()
    escalation_task = asyncio.create_task(escalation_loop())

@app.on_event("shutdown")
async def shutdown_event():
    if escalation_task:
        escalation_task.cancel()

@app.get("/health")
def health_check():
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# WebSocket — admin canlı akış uç noktası
# ---------------------------------------------------------------------------
@app.websocket("/ws/admin")
async def ws_admin(websocket: WebSocket):
    """
    Admin UI WebSocket bağlantı noktası.
    Bağlanma kabul edilir, bağlantı istemci kapayıncaya kadar açık tutulur.
    Tüm broadcast olayları buraya bağlı tüm istemcilere iletilir.
    """
    await manager.connect(websocket)
    try:
        while True:
            # İstemciden gelen ping / metin mesajlarını görmezden gel
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
