"""
models/associations.py

Pure join table for the Many-to-Many relationship between Users (staff) and Departments.
No ORM class is needed — SQLAlchemy uses the Table object directly as the `secondary`
argument in the relationship() calls on User and Department.
"""

from sqlalchemy import Table, Column, BigInteger, Integer, ForeignKey
from app.core.database import Base

# Association table: one row per (staff_member, department) pair.
# Both FKs cascade on delete so that removing a User or Department
# automatically cleans up orphaned link rows.
user_department_link = Table(
    "user_department_link",
    Base.metadata,
    Column(
        "user_id",
        BigInteger,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "department_id",
        BigInteger,
        ForeignKey("departments.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "department_priority",
        Integer,
        default=1,
        server_default="1",
        nullable=False,
    ),
    Column(
        "priority_order",
        Integer,
        default=1,
        server_default="1",
        nullable=False,
    ),
)
