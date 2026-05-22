"""
migrate_lifecycle.py

Applies schema changes for the Ticket Lifecycle & Admin Escalation feature:

  1. tickets.last_staff_reply_at  — TIMESTAMP, nullable (Rule A anchor)
  2. admin_alerts table           — full table creation (Rule C output)

This script is idempotent — safe to run multiple times.
"""

import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from sqlalchemy import text, inspect
from app.core.database import engine


def column_exists(conn, table: str, column: str) -> bool:
    result = conn.execute(
        text(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name = :t AND column_name = :c"
        ),
        {"t": table, "c": column},
    )
    return result.fetchone() is not None


def table_exists(conn, table: str) -> bool:
    result = conn.execute(
        text(
            "SELECT table_name FROM information_schema.tables "
            "WHERE table_name = :t"
        ),
        {"t": table},
    )
    return result.fetchone() is not None


def run_migration():
    with engine.connect() as conn:
        # ------------------------------------------------------------------ #
        # Step 1: tickets.last_staff_reply_at                                 #
        # ------------------------------------------------------------------ #
        print("Step 1: Adding last_staff_reply_at to tickets...")
        if column_exists(conn, "tickets", "last_staff_reply_at"):
            print("  Column already exists, skipping.")
        else:
            conn.execute(text(
                "ALTER TABLE tickets ADD COLUMN last_staff_reply_at TIMESTAMP WITHOUT TIME ZONE"
            ))
            print("  Column added successfully (nullable — NULL means no reply yet).")

        # ------------------------------------------------------------------ #
        # Step 2: admin_alerts table                                          #
        # ------------------------------------------------------------------ #
        print("Step 2: Creating admin_alerts table...")
        if table_exists(conn, "admin_alerts"):
            print("  Table already exists, skipping.")
        else:
            conn.execute(text("""
                CREATE TABLE admin_alerts (
                    id              SERIAL PRIMARY KEY,
                    ticket_id       INTEGER REFERENCES tickets(id) ON DELETE SET NULL,
                    department_id   BIGINT  REFERENCES departments(id) ON DELETE SET NULL,
                    message_snippet TEXT    NOT NULL,
                    ignored_by_staff TEXT   NOT NULL DEFAULT '[]',
                    created_at      TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW()
                )
            """))
            conn.execute(text("CREATE INDEX ix_admin_alerts_id ON admin_alerts (id)"))
            conn.execute(text("CREATE INDEX ix_admin_alerts_ticket_id ON admin_alerts (ticket_id)"))
            conn.execute(text("CREATE INDEX ix_admin_alerts_department_id ON admin_alerts (department_id)"))
            print("  Table and indexes created successfully.")

        conn.commit()

    print("\n✅ migrate_lifecycle.py complete!")


if __name__ == "__main__":
    run_migration()
