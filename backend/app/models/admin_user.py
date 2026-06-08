"""
models/admin_user.py

Web dashboard admin accounts.  Completely separate from the Telegram-based
`User` model (students/staff).  These accounts are created via the
POST /api/v1/auth/register endpoint and authenticate with email + password.
"""

from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, UniqueConstraint, Boolean
from sqlalchemy.orm import relationship
from app.core.database import Base


class AdminUser(Base):
    __tablename__ = "admin_users"

    id = Column(Integer, primary_key=True, index=True)

    # Human-readable display name shown in the topbar
    name = Column(String(120), nullable=False)

    # Unique login identifier
    email = Column(String(255), unique=True, index=True, nullable=False)

    # bcrypt hash — never store plain text
    hashed_password = Column(String(255), nullable=False)

    role = Column(String(50), default="admin", nullable=False)

    # Telegram chat_id of the corresponding bot user (optional, used for data isolation)
    # Stored as String to accommodate large Telegram IDs safely.
    telegram_id = Column(String(100), nullable=True, unique=True, index=True)

    # Profile avatar — relative URL served via /static/avatars/<filename>
    avatar_url = Column(String(500), nullable=True)

    # Phone number of the employee
    phone = Column(String(100), nullable=True)

    # Job title / Unvan
    job_title = Column(String(100), nullable=True)

    # Last login timestamp
    last_login = Column(DateTime, nullable=True)

    # Notifications toggle
    notifications_enabled = Column(Boolean, default=True, nullable=False)

    # Email verification status
    is_verified = Column(Boolean, default=False, nullable=False)

    # Staff department assignment (NULL for admin / all departments)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationship to Department
    department = relationship("Department")

    def __repr__(self) -> str:
        return f"<AdminUser id={self.id} email={self.email} dept={self.department_id} tg={self.telegram_id}>"
