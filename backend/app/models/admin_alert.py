"""
models/admin_alert.py

Stores a notification record for the admin panel when a ticket has cycled through
ALL staff members in a department and no one replied within the grace period.

Created by Rule C of the background escalation worker.
"""

import json
from datetime import datetime
from typing import List

from sqlalchemy import Column, Integer, BigInteger, Text, DateTime, ForeignKey, Boolean
from sqlalchemy.orm import relationship
from app.core.database import Base


class AdminAlert(Base):
    __tablename__ = "admin_alerts"

    id = Column(Integer, primary_key=True, index=True)

    # The ticket that went unanswered by all staff
    ticket_id = Column(Integer, ForeignKey("tickets.id", ondelete="SET NULL"), nullable=True, index=True)

    # The department the ticket belonged to
    department_id = Column(BigInteger, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)

    # First 200 characters of the student's original message
    message_snippet = Column(Text, nullable=False)

    # JSON-encoded list of display names of staff who were assigned but never replied
    # e.g. '["Ali Veli", "Ahmet Mehmet"]'
    ignored_by_staff = Column(Text, nullable=False, default="[]")

    is_read = Column(Boolean, default=False, nullable=False)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    ticket = relationship("Ticket", foreign_keys=[ticket_id])
    department = relationship("Department", foreign_keys=[department_id])

    # ------------------------------------------------------------------ #
    # Convenience helpers                                                  #
    # ------------------------------------------------------------------ #

    def get_ignored_staff_list(self) -> List[str]:
        """Deserialize the JSON list of ignored staff names or parse as comma-separated string."""
        if not self.ignored_by_staff:
            return []
        try:
            parsed = json.loads(self.ignored_by_staff)
            if isinstance(parsed, list):
                return parsed
            if isinstance(parsed, str):
                return [s.strip() for s in parsed.split(",") if s.strip()]
        except (TypeError, ValueError):
            pass
        return [s.strip() for s in self.ignored_by_staff.split(",") if s.strip()]

    @staticmethod
    def encode_staff_list(names: List[str]) -> str:
        """Serialize a list of staff names to a comma-separated string for storage as per requirements."""
        return ", ".join(names)

    def __repr__(self) -> str:
        return f"<AdminAlert id={self.id} ticket_id={self.ticket_id} dept={self.department_id}>"
