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

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()
