"""
config.py

Çevresel değişkenlerden (veya bir .env dosyasından) yüklenen merkezi ayarlar.
"""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):

    # --- Telegram ---
    TELEGRAM_BOT_TOKEN: str

    # --- n8n ---
    N8N_WEBHOOK_URL: str

    # --- Veritabanı ---
    DATABASE_URL: str

    # --- JWT Auth ---
    JWT_SECRET_KEY: str = "9308d0a297239fe65039c8a6dc5adfdfa2b6368b2089380161ecbb65a72a8f74"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440  # 24 hours

    # --- SMTP Email Settings ---
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "noreply@helpdesk.com"

    # --- Frontend ---
    FRONTEND_URL: str = "http://localhost:5173"

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()
