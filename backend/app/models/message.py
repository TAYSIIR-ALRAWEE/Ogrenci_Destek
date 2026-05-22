"""
models/message.py

Sistemden geçen her mesajı saklar.
Yön izleme (direction tracking), gönderen kimliğini karşı tarafa asla ifşa etmeden, 
aktarım (relay) mantığının yanıtları doğru şekilde yönlendirmesini sağlar.
"""

from enum import Enum
from datetime import datetime
from sqlalchemy import Column, BigInteger, Integer, Text, DateTime, ForeignKey, Enum as SAEnum, Boolean
from sqlalchemy.orm import relationship
from app.core.database import Base


class MessageDirection(str, Enum):
    STUDENT_TO_BOT = "student_to_bot"          # İlk öğrenci mesajı
    BOT_TO_N8N = "bot_to_n8n"                  # Yapay zeka iş akışına iletildi
    N8N_TO_STUDENT = "n8n_to_student"          # Yapay zeka doğrudan yanıt verdi
    ESCALATED_TO_STAFF = "escalated_to_staff"  # Personele anonim olarak iletildi
    STAFF_TO_STUDENT = "staff_to_student"      # Personel yanıtı, kimlikten arındırıldı ve aktarıldı


class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, index=True)

    # Bu mesajın hangi talebe (ticket) ait olduğu.
    # n8n'in doğrudan çözdüğü (yönlendirme gerektirmeyen) mesajlar için NULL.
    ticket_id = Column(Integer, ForeignKey("tickets.id"), nullable=True)

    # Bu mesajı kim gönderdiyse (öğrenci veya personel) onun Kullanıcı (User) kaydı.
    sender_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)

    # Düz metin içeriği — taraflar arası aktarılan TEK ŞEY.
    text = Column(Text, nullable=False)

    direction = Column(SAEnum(MessageDirection), nullable=False)

    # Bir personel üyesine GÖNDERİLEN mesaj için Telegram'ın kendi message_id'si.
    # Personelin "yanıtını" doğru taleple (ticket) eşleştirebilmemiz için saklanır.
    # Bu, anonim aktarımın anahtarıdır: personel bu message_id'ye yanıt verir,
    # ve Telegram bize reply_to_message.message_id'yi gönderir, biz de onu buradan ararız.
    telegram_message_id_for_staff = Column(BigInteger, nullable=True, index=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # İlişkiler (Relationships)
    ticket = relationship("Ticket", back_populates="messages")
    sender = relationship("User", back_populates="messages")

    def __repr__(self) -> str:
        return f"<Message id={self.id} direction={self.direction}>"
