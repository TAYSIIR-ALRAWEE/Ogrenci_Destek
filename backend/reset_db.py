from app.core.database import engine, Base
from app.models.user import User
from app.models.ticket import Ticket
from app.models.message import Message

def reset_database():
    print("⏳ جاري مسح الجداول القديمة وبناء الجداول الجديدة...")
    try:
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)
        print("✅ تم تجهيز قاعدة البيانات بنجاح لنظام التلغرام!")
    except Exception as e:
        print(f"❌ حدث خطأ: {e}")

if __name__ == "__main__":
    reset_database()
