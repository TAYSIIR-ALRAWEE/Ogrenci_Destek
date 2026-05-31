"""
models/ticket.py

A Ticket is created when n8n cannot resolve a student's question and escalates it to staff.
It tracks the anonymous relay session between a Student and a Staff member.

`department_id` records which department the ticket was explicitly routed to at creation time.
This is the single source of truth for department-level filtering — NOT the staff member's
current department assignments, which may change after the fact.
"""

from enum import Enum
from datetime import datetime
from sqlalchemy import Column, BigInteger, Integer, String, Text, DateTime, ForeignKey, Enum as SAEnum
from sqlalchemy.orm import relationship
from app.core.database import Base


class TicketStatus(str, Enum):
    OPEN = "open"                # Escalated, waiting for staff response
    IN_PROGRESS = "in_progress"  # Staff has replied at least once
    CLOSED = "closed"            # Resolved


class Ticket(Base):
    __tablename__ = "tickets"

    id = Column(Integer, primary_key=True, index=True)

    # The student who asked the question
    student_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)

    # The staff member assigned to handle this ticket.
    # NULL until a staff member is found during escalation.
    assigned_staff_id = Column(BigInteger, ForeignKey("users.id"), nullable=True)

    # The department this ticket was explicitly routed to at creation time.
    # Nullable for tickets that pre-date this column or came in without a department.
    # This is the canonical field for department-level stats — never infer from staff assignments.
    department_id = Column(BigInteger, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)

    # Brief summary of the original question — filled by n8n before escalation.
    subject = Column(String(255), nullable=True)

    status = Column(SAEnum(TicketStatus), default=TicketStatus.OPEN, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow,
                        onupdate=datetime.utcnow, nullable=False)
    
    # Track when the ticket was last assigned to a staff member for timeout calculations
    last_assigned_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Updated every time a staff member sends a reply to the student.
    # NULL means no staff has ever replied.  Used by Rule A (24-hour idle auto-close).
    last_staff_reply_at = Column(DateTime, nullable=True)

    # CSAT Feedback evaluation
    rating = Column(Integer, nullable=True)
    rating_comment = Column(Text, nullable=True)

    # Relationships
    student = relationship("User", back_populates="tickets",
                           foreign_keys=[student_id])
    assigned_staff = relationship("User", foreign_keys=[assigned_staff_id])
    department = relationship("Department", foreign_keys=[department_id])
    messages = relationship("Message", back_populates="ticket",
                            order_by="Message.created_at")

    def __repr__(self) -> str:
        return f"<Ticket id={self.id} status={self.status} dept={self.department_id}>"
