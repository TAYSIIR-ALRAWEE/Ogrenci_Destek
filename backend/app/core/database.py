"""
database.py

SQLAlchemy motoru (engine) ve oturum (session) kurulumu.
"""

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import settings

engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,  # kullanmadan önce bağlantıları doğrular (düşen bağlantıları idare eder)
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    """FastAPI bağımlılığı (dependency) — bir DB oturumu sağlar (yield) ve işi bitince kapatıldığından emin olur."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
