from fastapi import FastAPI
from fastapi import WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from app.core.database import Base, engine, SessionLocal
# Import all models to ensure they're registered with SQLAlchemy
from app.models import user, ticket, message, department, admin_alert
from app.models.setting import SystemSetting
from app.routers import telegram_webhook, admin_web, departments, settings
from app.services.websocket_manager import manager
import asyncio
from app.services.escalation_worker import escalation_loop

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


app = FastAPI(
    title="University Helpdesk",
    description="Telegram-based helpdesk backend with anonymous staff relay.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(telegram_webhook.router)
app.include_router(admin_web.router)
app.include_router(departments.router)
app.include_router(settings.router)

escalation_task = None

@app.on_event("startup")
async def startup_event():
    global escalation_task
    _seed_default_settings()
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
