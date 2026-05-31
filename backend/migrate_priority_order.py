"""
migrate_priority_order.py
"""
import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from sqlalchemy import text
from app.core.database import engine

def run_migration():
    with engine.connect() as conn:
        # Check if priority_order exists
        cols = conn.execute(text("""
            SELECT column_name FROM information_schema.columns
            WHERE table_name = 'user_department_link' AND column_name = 'priority_order'
        """)).fetchall()
        
        if not cols:
            print("Adding priority_order column...")
            conn.execute(text("ALTER TABLE user_department_link ADD COLUMN priority_order INTEGER NOT NULL DEFAULT 1"))
            conn.commit()
            print("priority_order column added.")
        else:
            print("priority_order column already exists.")

        # Ensure correct sequential ordering (1, 2, 3...) for existing rows in each department
        print("Populating initial sequential priority_order for each department...")
        depts = conn.execute(text("SELECT DISTINCT department_id FROM user_department_link")).fetchall()
        for (dept_id,) in depts:
            links = conn.execute(
                text("SELECT user_id FROM user_department_link WHERE department_id = :did ORDER BY user_id"),
                {"did": dept_id}
            ).fetchall()
            for idx, (user_id,) in enumerate(links, start=1):
                conn.execute(
                    text("UPDATE user_department_link SET priority_order = :p WHERE department_id = :did AND user_id = :uid"),
                    {"p": idx, "did": dept_id, "uid": user_id}
                )
        conn.commit()
        print("Initial sequencing completed!")

if __name__ == "__main__":
    run_migration()
