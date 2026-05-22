"""
models/department.py

Department model — normalized database structure for departments.
Can manage open tickets, staff members, and statistics per department.

Many-to-Many: A department can have multiple staff members via
the `user_department_link` association table.
"""

from datetime import datetime
from sqlalchemy import Column, BigInteger, Integer, String, DateTime, Text
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.models.associations import user_department_link


class Department(Base):
    __tablename__ = "departments"

    id = Column(BigInteger, primary_key=True, index=True)

    # Department name — unique system-wide identifier
    name = Column(String(120), unique=True, nullable=False, index=True)

    # Optional description
    description = Column(Text, nullable=True)

    # Escalation timeout in minutes. If a ticket is open for longer than this
    # without a response, it automatically escalates to the next priority staff member.
    escalation_timeout = Column(Integer, default=20, server_default="20", nullable=False)

    # Creation date
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Many-to-Many: a department can have many staff members
    staff_members = relationship(
        "User",
        secondary=user_department_link,
        back_populates="departments",
        lazy="selectin",
    )

    def __repr__(self) -> str:
        return f"<Department id={self.id} name={self.name}>"
