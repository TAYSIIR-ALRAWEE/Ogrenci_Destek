"""
migrate_escalation.py

Adds the necessary schema updates for the staff priority and ticket escalation system:
1. `department_priority` to `user_department_link` table (default 1)
2. `escalation_timeout` to `departments` table (default 20 minutes)
3. `last_assigned_at` to `tickets` table (backfilled with `created_at`)
"""

import sys
import os

# Ensure the backend app is importable
sys.path.insert(0, os.path.dirname(__file__))

from sqlalchemy import text
from app.core.database import engine

def run_migration():
    with engine.connect() as conn:
        print("Step 1: Adding department_priority to user_department_link...")
        try:
            conn.execute(text("ALTER TABLE user_department_link ADD COLUMN department_priority INTEGER NOT NULL DEFAULT 1"))
            print("  Column added successfully.")
        except Exception as e:
            if "already exists" in str(e).lower():
                print("  Column already exists, skipping.")
            else:
                print(f"  Error: {e}")

        print("Step 2: Adding escalation_timeout to departments...")
        try:
            conn.execute(text("ALTER TABLE departments ADD COLUMN escalation_timeout INTEGER NOT NULL DEFAULT 20"))
            print("  Column added successfully.")
        except Exception as e:
            if "already exists" in str(e).lower():
                print("  Column already exists, skipping.")
            else:
                print(f"  Error: {e}")

        print("Step 3: Adding last_assigned_at to tickets...")
        try:
            conn.execute(text("ALTER TABLE tickets ADD COLUMN last_assigned_at TIMESTAMP WITHOUT TIME ZONE"))
            print("  Column added successfully.")
            
            # Backfill with created_at where last_assigned_at is null
            print("  Backfilling last_assigned_at with created_at...")
            conn.execute(text("UPDATE tickets SET last_assigned_at = created_at WHERE last_assigned_at IS NULL"))
            
            # Make column NOT NULL
            print("  Setting last_assigned_at to NOT NULL...")
            conn.execute(text("ALTER TABLE tickets ALTER COLUMN last_assigned_at SET NOT NULL"))
        except Exception as e:
            if "already exists" in str(e).lower():
                print("  Column already exists, skipping.")
            else:
                print(f"  Error: {e}")
                
        conn.commit()

    print("\n✅ Migration complete!")

if __name__ == "__main__":
    run_migration()
