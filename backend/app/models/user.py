"""
models/user.py

User model for both Students and Staff.
Authentication is handled entirely via Telegram — no email/password fields.

Many-to-Many: A staff member can be assigned to multiple departments via
the `user_department_link` association table.
"""

from enum import Enum
from datetime import datetime
from sqlalchemy import Column, BigInteger, String, DateTime, Enum as SAEnum, Boolean
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.models.associations import user_department_link


class UserRole(str, Enum):
    STUDENT = "student"
    STAFF = "staff"


class User(Base):
    __tablename__ = "users"

    id = Column(BigInteger, primary_key=True, index=True)

    # Unique identifier — Telegram's unique chat/user ID.
    # BigInteger because Telegram IDs can exceed 32-bit int range.
    telegram_chat_id = Column(BigInteger, unique=True, nullable=False, index=True)

    # Human-readable display name pulled from Telegram (first + last name).
    # Optional — used only for Staff internal dashboards, never shown to students.
    display_name = Column(String(120), nullable=True)

    role = Column(SAEnum(UserRole), nullable=False, default=UserRole.STUDENT)

    # Ban status — used to restrict user access without deleting their data
    is_banned = Column(Boolean, default=False, nullable=False)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    tickets = relationship("Ticket", back_populates="student",
                           foreign_keys="Ticket.student_id")
    messages = relationship("Message", back_populates="sender")

    # Many-to-Many: staff members ↔ departments
    # `lazy="selectin"` avoids N+1 queries when loading lists of users.
    departments = relationship(
        "Department",
        secondary=user_department_link,
        back_populates="staff_members",
        lazy="selectin",
    )

    def __repr__(self) -> str:
        return f"<User id={self.id} role={self.role} tg={self.telegram_chat_id}>"

