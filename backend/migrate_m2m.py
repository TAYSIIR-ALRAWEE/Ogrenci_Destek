"""
migrate_m2m.py

One-time migration script: upgrades the User-Department relationship
from One-to-Many (users.department_id FK) to Many-to-Many (user_department_link table).

Steps:
  1. Read all existing (user_id, department_id) pairs from users WHERE department_id IS NOT NULL
  2. Create the user_department_link table if it does not exist
  3. Insert the migrated pairs into user_department_link
  4. Drop the department_id column from users

Run from the backend/ directory:
    python migrate_m2m.py
"""

import sys
import os

# Ensure the backend app is importable
sys.path.insert(0, os.path.dirname(__file__))

from sqlalchemy import text
from app.core.database import engine


def run_migration():
    with engine.connect() as conn:
        # ── Step 1: Read existing assignments ───────────────────────────────
        print("Step 1: Reading existing department assignments...")
        rows = conn.execute(
            text("SELECT id, department_id FROM users WHERE department_id IS NOT NULL")
        ).fetchall()
        print(f"  Found {len(rows)} existing assignment(s) to migrate.")

        # ── Step 2: Create the link table ───────────────────────────────────
        print("Step 2: Creating user_department_link table...")
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS user_department_link (
                user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
                PRIMARY KEY (user_id, department_id)
            )
        """))
        conn.commit()
        print("  Table created (or already exists).")

        # ── Step 3: Insert migrated pairs ────────────────────────────────────
        if rows:
            print("Step 3: Inserting migrated pairs into user_department_link...")
            inserted = 0
            for user_id, dept_id in rows:
                conn.execute(
                    text("""
                        INSERT INTO user_department_link (user_id, department_id)
                        VALUES (:uid, :did)
                        ON CONFLICT DO NOTHING
                    """),
                    {"uid": user_id, "did": dept_id},
                )
                inserted += 1
            conn.commit()
            print(f"  Inserted {inserted} pair(s).")
        else:
            print("Step 3: No existing assignments to migrate — skipping insert.")

        # ── Step 4: Drop the old department_id column ────────────────────────
        print("Step 4: Dropping users.department_id column...")
        # Check if column still exists before dropping (idempotent)
        cols = conn.execute(text("""
            SELECT column_name FROM information_schema.columns
            WHERE table_name = 'users' AND column_name = 'department_id'
        """)).fetchall()
        if cols:
            conn.execute(text("ALTER TABLE users DROP COLUMN department_id"))
            conn.commit()
            print("  Column dropped.")
        else:
            print("  Column already removed — skipping.")

    print("\n✅ Migration complete!")


if __name__ == "__main__":
    run_migration()
