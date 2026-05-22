"""
migrate_alerts_is_read.py

Applies schema changes for the Admin alerts is_read column:
  1. Add is_read BOOLEAN NOT NULL DEFAULT FALSE to admin_alerts table

This script is idempotent — safe to run multiple times.
"""

import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from sqlalchemy import text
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


def run_migration():
    with engine.connect() as conn:
        print("Checking if is_read column exists in admin_alerts...")
        if column_exists(conn, "admin_alerts", "is_read"):
            print("  Column 'is_read' already exists, skipping.")
        else:
            print("  Adding 'is_read' column...")
            conn.execute(text(
                "ALTER TABLE admin_alerts ADD COLUMN is_read BOOLEAN NOT NULL DEFAULT FALSE"
            ))
            print("  Column 'is_read' added successfully.")
        conn.commit()

    print("\n✅ migrate_alerts_is_read.py complete!")


if __name__ == "__main__":
    run_migration()
