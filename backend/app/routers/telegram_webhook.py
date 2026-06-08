"""
routers/telegram_webhook.py — full lifecycle support (inline close button + callback handler)
"""

import logging
import re
from typing import Optional
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.message import Message, MessageDirection
from app.models.ticket import Ticket, TicketStatus
from app.models.user import User, UserRole
from app.models.department import Department
from app.models.associations import user_department_link
from app.services import telegram_service
from app.services.websocket_manager import manager
from app.core.config import settings

import httpx

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/telegram", tags=["Telegram"])

ADMIN_CHAT_ID = 275519782

# ---------------------------------------------------------------------------
# In-memory store: maps student_chat_id → message_id of the feedback prompt
# (the "Puanın için teşekkür ederiz" message that carries the Skip button).
# Keyed by chat_id so we can remove the keyboard when the student types a
# comment. Data is intentionally ephemeral — the 5-minute comment window
# makes loss on restart harmless.
# ---------------------------------------------------------------------------
_feedback_prompt_msg_ids: dict[int, int] = {}


# ---------------------------------------------------------------------------
# Pydantic schemas
# ---------------------------------------------------------------------------

class TelegramUser(BaseModel):
    id: int
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    username: Optional[str] = None


class TelegramMessageReplyTo(BaseModel):
    message_id: int


class TelegramMessage(BaseModel):
    message_id: int
    from_: Optional[TelegramUser] = Field(default=None, alias="from")
    text: Optional[str] = None
    reply_to_message: Optional[TelegramMessageReplyTo] = None

    model_config = {"populate_by_name": True}


class TelegramCallbackQuery(BaseModel):
    """Inline keyboard button press from a staff member."""
    id: str
    from_: Optional[TelegramUser] = Field(default=None, alias="from")
    data: Optional[str] = None           # e.g. "close_ticket:42"
    message: Optional[TelegramMessage] = None

    model_config = {"populate_by_name": True}


class TelegramUpdate(BaseModel):
    update_id: int
    message: Optional[TelegramMessage] = None
    callback_query: Optional[TelegramCallbackQuery] = None


class N8NCallbackPayload(BaseModel):
    student_chat_id: int
    ticket_id: Optional[int] = None
    # Legacy structured fields (kept for backward compatibility)
    action: Optional[str] = None
    answer_text: Optional[str] = None
    subject: Optional[str] = None
    department: Optional[str] = None
    # New: raw LLM output string containing XML-tagged Chain-of-Thought response
    raw_llm_output: Optional[str] = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def parse_llm_response(raw_response: str) -> dict:
    """Safely parse XML-tagged Chain-of-Thought output from the LLM.

    Expected LLM format:
        <action>escalate</action>
        <department>IT</department>
        <subject>Ağ bağlantı sorunu</subject>

    Falls back to action="reject" when the response is malformed or the
    action value is not one of the two recognised verbs.
    """
    def extract_tag(tag: str) -> str:
        pattern = rf"<{tag}>\s*(.*?)\s*</{tag}>"
        match = re.search(pattern, raw_response, re.DOTALL | re.IGNORECASE)
        return match.group(1).strip() if match else ""

    action = extract_tag("action")
    department = extract_tag("department")
    subject = extract_tag("subject")

    if action not in ("escalate", "reject"):
        action = "reject"
        department = "Unknown"
    if action == "escalate" and (not department or department == "Unknown"):
        action = "reject"
        department = "Unknown"

    return {
        "action": action,
        "department": department,
        "subject": subject or "Konu belirtilmedi",
    }


async def _notify_admin(error_context: str, target_chat_id: int, exc: Exception) -> None:
    alert_text = (
        "🚨 <b>Helpdesk Sistem Hatası</b>\n\n"
        f"📍 <b>Konum:</b> {error_context}\n"
        f"🎯 <b>Hedef Chat ID:</b> <code>{target_chat_id}</code>\n"
        f"❌ <b>Hata:</b> <code>{type(exc).__name__}: {exc}</code>"
    )
    try:
        await telegram_service.send_message(chat_id=ADMIN_CHAT_ID, text=alert_text)
    except Exception as notify_exc:
        logger.critical("Admin bildirimi gönderilemedi (chat_id=%s): %s", ADMIN_CHAT_ID, notify_exc)


def _get_or_create_user(db: Session, chat_id: int, display_name: str = "") -> User:
    user = db.query(User).filter(User.telegram_chat_id == chat_id).first()
    if not user:
        user = User(
            telegram_chat_id=chat_id,
            display_name=display_name or None,
            role=UserRole.STUDENT,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        logger.info("Yeni kullanıcı oluşturuldu: chat_id=%s", chat_id)
    return user


def _resolve_staff_chat_id(db: Session, department: Optional[str]):
    """Strict single-department staff lookup.

    Returns (staff_chat_id, dept.id) for the HIGHEST-priority staff member
    (lowest priority_order value, i.e. Sıra 1 before Sıra 2) in the
    requested department, or (None, dept.id) when the department has no staff.

    Column mapping in user_department_link:
      - department_priority : legacy field, same value for all staff in a dept
      - priority_order      : the actual Sıra number (1 = first, 2 = second …)

    All fallback logic (→ Admin) is owned by _escalate_to_staff so that the
    Smart Admin Escalation block triggers correctly.
    """
    if not department:
        logger.warning("[ROUTING] _resolve_staff_chat_id called with no department name.")
        return None, None

    dept = db.query(Department).filter(Department.name.ilike(department)).first()
    if not dept:
        logger.warning("[ROUTING] Department '%s' not found in the database.", department)
        return None, None

    # Join User ↔ user_department_link for this specific department.
    # Filter to staff who have their Telegram linked (telegram_chat_id is not NULL).
    # Order by priority_order ASC so Sıra 1 always comes before Sıra 2.
    # .first() deterministically returns the highest-priority available staff member.
    staff_user = (
        db.query(User)
        .join(
            user_department_link,
            (user_department_link.c.user_id == User.id)
            & (user_department_link.c.department_id == dept.id),
        )
        .filter(
            User.role == UserRole.STAFF,
            User.telegram_chat_id.isnot(None),
        )
        .order_by(user_department_link.c.priority_order.asc())
        .first()
    )

    if staff_user:
        logger.info(
            "[ROUTING] '%s' departmanı için personel seçildi: id=%s ('%s').",
            department, staff_user.id, staff_user.display_name,
        )
        return int(staff_user.telegram_chat_id), dept.id

    # Department exists but has NO eligible staff → signal Smart Admin Escalation.
    logger.warning(
        "[ROUTING] '%s' departmanında (id=%s) Telegram bağlı personel bulunamadı "
        "— Smart Admin Escalation için (None, dept.id) döndürülüyor.",
        department, dept.id,
    )
    return None, dept.id





def _build_close_button(ticket_id: int) -> dict:
    """Return an InlineKeyboardMarkup with a single Close Ticket button."""
    return {
        "inline_keyboard": [[
            {"text": "✅ Talebi Kapat", "callback_data": f"close_ticket:{ticket_id}"}
        ]]
    }


# ---------------------------------------------------------------------------
# Main webhook
# ---------------------------------------------------------------------------

@router.post("/webhook", status_code=status.HTTP_200_OK)
async def telegram_webhook(update: TelegramUpdate, db: Session = Depends(get_db)):
    # ------------------------------------------------------------------
    # Branch 0: Inline keyboard callback (button press)
    # ------------------------------------------------------------------
    if update.callback_query:
        await _handle_callback_query(db=db, callback_query=update.callback_query)
        return {"ok": True}

    message = update.message
    if not message or not message.text or not message.from_:
        return {"ok": True}

    sender_chat_id: int = message.from_.id
    text: str = message.text.strip()
    display_name = f"{message.from_.first_name or ''} {message.from_.last_name or ''}".strip()

    sender: User = _get_or_create_user(db, sender_chat_id, display_name)
    logger.info(f"DEBUG: User {sender_chat_id} role is: {sender.role}")

    if sender.is_banned:
        await telegram_service.send_message(
            chat_id=sender_chat_id,
            text="🚫 <b>Hesabınız yönetim tarafından engellenmiştir.</b>\n\nBir hata olduğunu düşünüyorsanız, lütfen yönetimle iletişime geçin.",
        )
        return {"ok": True}

    if text == "/start":
        if sender_chat_id == ADMIN_CHAT_ID:
            admin_keyboard = {
                "keyboard": [[{"text": "📢 Duyuru Yap"}]],
                "resize_keyboard": True,
                "persistent": True,
            }
            await telegram_service.send_message(
                chat_id=sender_chat_id,
                text="👑 <b>Admin Paneline Hoş Geldiniz!</b>\n\nAşağıdaki butonları kullanarak sistemi yönetebilirsiniz.",
                reply_markup=admin_keyboard,
            )
        else:
            remove_keyboard = {"remove_keyboard": True}
            await telegram_service.send_message(
                chat_id=sender_chat_id,
                text=(
                    "<b>Merhaba! 🎓</b>\n\n"
                    "Üniversite Destek Botuna hoş geldiniz. Size daha hızlı yardımcı olabilmemiz için lütfen şu kurallara uyun:\n\n"
                    "✅ Sorununuzu <b>tek bir mesajda</b> detaylıca yazın.\n"
                    "✅ Birden fazla mesaj yerine tüm bilgileri tek seferde gönderin.\n"
                    "✅ Mesajınız doğrudan ilgili departmana (BT, Kayıt, Finans) iletilecektir.\n\n"
                    "Şimdi lütfen sorununuzu yazın 👇"
                ),
                reply_markup=remove_keyboard,
            )
        return {"ok": True}

    if text == "📢 Duyuru Yap" and sender_chat_id == ADMIN_CHAT_ID:
        await telegram_service.send_message(
            chat_id=sender_chat_id,
            text=(
                "📢 <b>Duyuru Göndermek İçin:</b>\n\n"
                "Aşağıdaki formatı kullanın:\n"
                "<code>/broadcast MESAJINIZ</code>\n\n"
                "<b>Örnek:</b>\n"
                "<code>/broadcast Yarın sistem bakımda olacaktır.</code>"
            ),
        )
        return {"ok": True}

    if text.startswith("/broadcast ") and sender_chat_id == ADMIN_CHAT_ID:
        broadcast_text = text[len("/broadcast "):].strip()
        if not broadcast_text:
            await telegram_service.send_message(
                chat_id=sender_chat_id,
                text="⚠️ Duyuru metni boş olamaz. Kullanım: <code>/broadcast MESAJINIZ</code>",
            )
            return {"ok": True}
        await _handle_broadcast(db=db, admin_chat_id=sender_chat_id, broadcast_text=broadcast_text)
        return {"ok": True}

    # Branch A: Staff reply
    if sender.role == UserRole.STAFF and message.reply_to_message:
        await _handle_staff_reply(
            db=db,
            staff_user=sender,
            reply_to_message_id=message.reply_to_message.message_id,
            reply_text=text,
        )
        return {"ok": True}

    # Branch B: Student message
    if sender.role == UserRole.STUDENT:
        await _handle_student_message(db=db, student=sender, text=text)
        return {"ok": True}

    if sender.role == UserRole.STAFF:
        await telegram_service.send_message(
            sender_chat_id,
            "👋 Personel paneli aktif. Yanıt vermek için doğrudan bir öğrenci destek mesajını (ticket) yanıtlayın."
        )

    return {"ok": True}


# ---------------------------------------------------------------------------
# n8n callback endpoint
# ---------------------------------------------------------------------------

@router.post("/n8n-callback", status_code=status.HTTP_200_OK)
async def n8n_callback(payload: N8NCallbackPayload, db: Session = Depends(get_db)):
    # ------------------------------------------------------------------
    # If n8n sends the raw LLM output (XML Chain-of-Thought format),
    # parse it here and synthesise the structured action fields.
    # ------------------------------------------------------------------
    if payload.raw_llm_output:
        logger.info("[N8N-CALLBACK] raw_llm_output received, parsing XML tags...")
        parsed = parse_llm_response(payload.raw_llm_output)
        logger.info("[N8N-CALLBACK] Parsed result: %s", parsed)
        # Overlay the parsed values onto the payload fields so the rest of
        # the handler is unchanged.
        payload.action = parsed["action"]
        payload.department = parsed["department"]
        if not payload.subject:
            payload.subject = parsed["subject"]

    # ------------------------------------------------------------------
    # Dispatch based on resolved action.
    # ------------------------------------------------------------------
    if not payload.action:
        raise HTTPException(status_code=400, detail="'action' alanı veya 'raw_llm_output' gereklidir")

    if payload.action == "reject" or payload.department == "Unknown":
        await telegram_service.send_message(
            chat_id=payload.student_chat_id,
            text="Üzgünüm, bu bot sadece üniversiteyle ilgili sorular (Kayıt, Finans ve BT desteği gibi) içindir.\n\n"
        )
        return {"ok": True}

    elif payload.action == "answer":
        if not payload.answer_text:
            raise HTTPException(status_code=400, detail="action=answer için answer_text gereklidir")
        await telegram_service.send_message(chat_id=payload.student_chat_id, text=payload.answer_text)

    elif payload.action == "escalate":
        await _escalate_to_staff(db=db, payload=payload)

    else:
        raise HTTPException(status_code=400, detail=f"Bilinmeyen eylem: {payload.action}")

    return {"ok": True}


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

async def _handle_rate_callback(db: Session, callback_query: TelegramCallbackQuery) -> None:
    cq_id = callback_query.id
    data = callback_query.data or ""
    student_tg = callback_query.from_

    if not student_tg:
        await telegram_service.answer_callback_query(cq_id, text="Kullanıcı bulunamadı.")
        return

    try:
        parts = data.split(":")
        ticket_id = int(parts[1])
        stars = int(parts[2])
    except (IndexError, ValueError):
        await telegram_service.answer_callback_query(cq_id, text="Geçersiz veri.")
        return

    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        await telegram_service.answer_callback_query(cq_id, text="Talep bulunamadı.")
        return

    # Idempotency check
    if ticket.rating is not None:
        await telegram_service.answer_callback_query(cq_id, text="Bu talebi zaten oyladınız.", show_alert=True)
        try:
            await telegram_service.edit_message_reply_markup(
                chat_id=student_tg.id,
                message_id=callback_query.message.message_id,
                reply_markup=None
            )
        except Exception:
            pass
        return

    # Save rating
    ticket.rating = stars
    ticket.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(ticket)

    # Edit message markup to remove inline buttons
    try:
        await telegram_service.edit_message_reply_markup(
            chat_id=student_tg.id,
            message_id=callback_query.message.message_id,
            reply_markup=None
        )
    except Exception as exc:
        logger.warning("Oylama butonları kaldırılırken hata: %s", exc)

    # Acknowledge
    await telegram_service.answer_callback_query(cq_id, text=f"Aldığımız puan: {stars} ⭐️")

    # Thank-you message with a Skip button so the user is never trapped
    # in a "waiting for comment" state they cannot escape.
    skip_keyboard = {
        "inline_keyboard": [[
            {"text": "⏭ Yorum Eklemeden Geç", "callback_data": "skip_feedback_comment"}
        ]]
    }
    prompt_result = await telegram_service.send_message(
        chat_id=student_tg.id,
        text="Puanınız için teşekkür ederiz! Dilerseniz eklemek istediğiniz yorumu mesaj olarak gönderebilirsiniz (İsteğe bağlı).",
        reply_markup=skip_keyboard,
    )
    # Persist the message_id so Step 0 can remove the keyboard if the
    # student replies with a text comment instead of clicking Skip.
    if prompt_result and isinstance(prompt_result, dict):
        _feedback_prompt_msg_ids[student_tg.id] = prompt_result.get("message_id")

    # Broadcast updates to Admin panel
    await manager.broadcast({"type": "TICKET_UPDATED"})
    await manager.broadcast({"type": "STATS_CHANGED"})


async def _handle_skip_feedback_comment(
    db: Session, callback_query: TelegramCallbackQuery
) -> None:
    """
    Handles the 'Yorum Eklemeden Geç' inline button.
    Seals the comment window by writing an empty-string sentinel to
    rating_comment so Step 0 no longer intercepts the student's next message.
    """
    cq_id = callback_query.id
    student_tg = callback_query.from_
    if not student_tg:
        await telegram_service.answer_callback_query(cq_id, text="Kullanıcı bulunamadı.")
        return

    # Find the most recent rated-but-uncommented ticket for this student.
    # Use the same 5-minute window used by the comment catcher in Step 0.
    from datetime import timedelta
    student = db.query(User).filter(User.telegram_chat_id == student_tg.id).first()
    if student:
        pending = (
            db.query(Ticket)
            .filter(
                Ticket.student_id == student.id,
                Ticket.status == TicketStatus.CLOSED,
                Ticket.rating.isnot(None),
                Ticket.rating_comment.is_(None),
            )
            .order_by(Ticket.updated_at.desc())
            .first()
        )
        if pending and datetime.utcnow() - pending.updated_at < timedelta(minutes=5):
            # Empty-string sentinel closes the comment window
            pending.rating_comment = ""
            pending.updated_at = datetime.utcnow()
            db.commit()

    # Acknowledge button press and remove keyboard
    await telegram_service.answer_callback_query(cq_id, text="Geri bildiriminiz tamamlandı.")
    try:
        await telegram_service.edit_message_reply_markup(
            chat_id=student_tg.id,
            message_id=callback_query.message.message_id,
            reply_markup=None,
        )
    except Exception as exc:
        logger.warning("skip_feedback_comment: buton kaldırılamadı: %s", exc)

    await telegram_service.send_message(
        chat_id=student_tg.id,
        text=(
            "✅ Geri bildiriminiz tamamlandı. "
            "Yeni bir sorununuz olduğunda bana yazabilirsiniz."
        ),
    )


async def _handle_callback_query(db: Session, callback_query: TelegramCallbackQuery) -> None:
    """
    Handle inline keyboard button presses.
    Supported callback_data:
      - "close_ticket:{ticket_id}"
      - "rate_ticket:{ticket_id}:{stars}"
      - "skip_feedback_comment"
    """
    cq_id = callback_query.id
    data = callback_query.data or ""

    if data.startswith("rate_ticket:"):
        await _handle_rate_callback(db=db, callback_query=callback_query)
        return

    if data == "skip_feedback_comment":
        await _handle_skip_feedback_comment(db=db, callback_query=callback_query)
        return

    if not data.startswith("close_ticket:"):
        await telegram_service.answer_callback_query(cq_id, text="Bilinmeyen işlem.")
        return

    staff_user_tg = callback_query.from_
    try:
        ticket_id = int(data.split(":", 1)[1])
    except (IndexError, ValueError):
        await telegram_service.answer_callback_query(cq_id, text="Geçersiz talep ID.")
        return

    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        await telegram_service.answer_callback_query(cq_id, text="Talep bulunamadı.")
        return

    if ticket.status == TicketStatus.CLOSED:
        await telegram_service.answer_callback_query(cq_id, text="Bu talep zaten kapatılmış.")
        return

    # --- Snapshot student chat_id BEFORE commit (avoid lazy-load after session flush) ---
    student_chat_id_snapshot: Optional[int] = None
    if ticket.student and ticket.student.telegram_chat_id:
        student_chat_id_snapshot = int(ticket.student.telegram_chat_id)

    # Close the ticket — explicit try/commit so failures surface in logs
    try:
        ticket.status = TicketStatus.CLOSED
        ticket.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(ticket)   # invalidate session cache so subsequent reads see CLOSED
        logger.info("Talep #%s veritabanında CLOSED olarak işaretlendi.", ticket_id)
    except Exception as db_exc:
        db.rollback()
        logger.error("Talep #%s kapatılırken DB hatası: %s", ticket_id, db_exc)
        await telegram_service.answer_callback_query(cq_id, text="❌ Talep kapatılamadı, lütfen tekrar deneyin.")
        return

    # Acknowledge the button press (dismisses loading spinner)
    await telegram_service.answer_callback_query(
        cq_id,
        text="✅ Talep kapatıldı.",
        show_alert=False,
    )

    # Notify staff
    if staff_user_tg:
        try:
            await telegram_service.send_message(
                chat_id=staff_user_tg.id,
                text=f"✅ <b>Talep #{ticket_id} kapatıldı.</b>\n\nTalebi başarıyla kapattınız.",
            )
        except Exception as exc:
            logger.warning("Personele kapanma bildirimi gönderilemedi: %s", exc)

    # Notify student (use snapshot — no lazy-load risk after commit)
    if student_chat_id_snapshot:
        try:
            await telegram_service.send_message(
                chat_id=student_chat_id_snapshot,
                text=(
                    f"✅ <b>Talebiniz Kapatıldı</b>\n\n"
                    f"Destek talebiniz (#{ticket_id}) çözüme kavuşturularak kapatılmıştır. "
                    "Yardımcı olabildiğimiz için memnunuz! Başka bir sorunuz olursa her zaman yazabilirsiniz."
                ),
            )
            # Trigger delayed evaluation rating prompt (CSAT)
            telegram_service.trigger_delayed_rating(ticket_id, student_chat_id_snapshot)
        except Exception as exc:
            logger.warning("Öğrenciye kapanma bildirimi gönderilemedi: %s", exc)

    logger.info("Talep #%s personel tarafından kapatıldı (callback).", ticket_id)
    await manager.broadcast({"type": "TICKET_UPDATED"})
    await manager.broadcast({"type": "STATS_CHANGED"})


async def _handle_broadcast(db: Session, admin_chat_id: int, broadcast_text: str) -> None:
    students = db.query(User).filter(User.role == UserRole.STUDENT).all()
    success_count = 0
    for student in students:
        try:
            await telegram_service.send_message(
                chat_id=student.telegram_chat_id,
                text=f"📢 <b>Üniversite Duyurusu:</b>\n\n{broadcast_text}",
            )
            success_count += 1
        except Exception as exc:
            logger.warning("Duyuru öğrenciye gönderilemedi (chat_id=%s): %s", student.telegram_chat_id, exc)

    await telegram_service.send_message(
        chat_id=admin_chat_id,
        text=f"📢 Duyuru <b>{success_count}</b> öğrenciye başarıyla gönderildi.",
    )


async def _handle_student_message(db: Session, student: User, text: str) -> None:
    # ------------------------------------------------------------------
    # Step 0: Check for recently closed ticket awaiting optional rating comment.
    # ------------------------------------------------------------------
    if not text.startswith("/"):
        recently_closed_ticket = (
            db.query(Ticket)
            .filter(
                Ticket.student_id == student.id,
                Ticket.status == TicketStatus.CLOSED,
                Ticket.rating.isnot(None),
                Ticket.rating_comment.is_(None),
            )
            .order_by(Ticket.updated_at.desc())
            .first()
        )
        if recently_closed_ticket:
            from datetime import timedelta
            # Allow comment if closed/rated within the last 5 minutes
            if datetime.utcnow() - recently_closed_ticket.updated_at < timedelta(minutes=5):
                recently_closed_ticket.rating_comment = text
                # Touch updated_at so the 5-minute window is now closed —
                # any subsequent message is treated as a new ticket query.
                recently_closed_ticket.updated_at = datetime.utcnow()
                db.commit()

                # Remove the Skip-button keyboard from the feedback prompt
                # message so it doesn't linger after the student typed a comment.
                student_chat_id_int = int(student.telegram_chat_id)
                prompt_msg_id = _feedback_prompt_msg_ids.pop(student_chat_id_int, None)
                if prompt_msg_id:
                    try:
                        await telegram_service.edit_message_reply_markup(
                            chat_id=student_chat_id_int,
                            message_id=prompt_msg_id,
                            reply_markup=None,
                        )
                    except Exception as exc:
                        logger.warning(
                            "Geri bildirim prompt klavyesi kaldırılamadı "
                            "(chat_id=%s msg_id=%s): %s",
                            student_chat_id_int, prompt_msg_id, exc,
                        )

                await telegram_service.send_message(
                    chat_id=student_chat_id_int,
                    text=(
                        "💬 Yorumunuz başarıyla kaydedildi. Teşekkür ederiz!\n\n"
                        "✅ Geri bildiriminiz tamamlandı. "
                        "Yeni bir sorununuz olduğunda bana yazabilirsiniz."
                    ),
                )
                await manager.broadcast({"type": "TICKET_UPDATED"})
                await manager.broadcast({"type": "STATS_CHANGED"})
                return

    # ------------------------------------------------------------------
    # Step 1: Check for an active (open or in-progress) ticket first.
    # ------------------------------------------------------------------
    print(f"[SESSION] Checking active tickets for student user_id={student.id} (chat_id={student.telegram_chat_id})")
    logger.info("[SESSION] Checking active tickets for student user_id=%s (chat_id=%s)", student.id, student.telegram_chat_id)

    active_ticket = (
        db.query(Ticket)
        .filter(
            Ticket.student_id == student.id,
            Ticket.status.in_([TicketStatus.OPEN, TicketStatus.IN_PROGRESS]),
        )
        .order_by(Ticket.created_at.desc())
        .first()
    )

    if active_ticket:
        print(f"[SESSION] Found active ticket #{active_ticket.id} (status={active_ticket.status.value}) — routing follow-up to staff directly.")
        logger.info("[SESSION] Found active ticket #%s (status=%s) — bypassing n8n.", active_ticket.id, active_ticket.status.value)

        follow_up_msg = Message(
            ticket_id=active_ticket.id,
            sender_id=student.id,
            text=text,
            direction=MessageDirection.STUDENT_TO_BOT,
        )
        db.add(follow_up_msg)
        db.commit()
        db.refresh(follow_up_msg)

        # Create AdminAlert record for new message notification
        from app.models.admin_alert import AdminAlert
        alert = AdminAlert(
            ticket_id=active_ticket.id,
            department_id=active_ticket.department_id,
            message_snippet=f"Yeni mesaj: {text[:100]}",
            ignored_by_staff="[]",
            created_at=datetime.utcnow()
        )
        db.add(alert)
        db.commit()

        await manager.broadcast({
            "type": "NEW_MESSAGE",
            "ticket_id": active_ticket.id,
            "message": {
                "id": follow_up_msg.id,
                "text": follow_up_msg.text,
                "direction": follow_up_msg.direction.value,
                "created_at": follow_up_msg.created_at.strftime("%H:%M")
            }
        })
        await manager.broadcast({"type": "ALERT_TRIGGERED"})
        await manager.broadcast({"type": "TICKET_UPDATED"})

        if not active_ticket.assigned_staff_id:
            print(f"[SESSION] Ticket #{active_ticket.id} has no assigned staff — cannot forward.")
            logger.warning("[SESSION] Active ticket #%s has no assigned_staff_id.", active_ticket.id)
            await telegram_service.send_message(
                int(student.telegram_chat_id),
                "⚠️ Talebiniz şu an bir destek temsilcisine atanmamış. Lütfen bekleyin.",
            )
            return

        staff = db.query(User).filter(User.id == active_ticket.assigned_staff_id).first()
        if not staff or not staff.telegram_chat_id:
            print(f"[SESSION] Staff id={active_ticket.assigned_staff_id} not found or missing chat_id.")
            logger.error("[SESSION] Assigned staff id=%s not found or has no telegram_chat_id.", active_ticket.assigned_staff_id)
            await telegram_service.send_message(
                int(student.telegram_chat_id),
                "⚠️ Destek temsilcinize ulaşılamıyor. Ekibimiz en kısa sürede sizinle iletişime geçecek.",
            )
            return

        print(f"[SESSION] Forwarding follow-up to staff id={staff.id} (chat_id={staff.telegram_chat_id}) for ticket #{active_ticket.id}.")
        logger.info("[SESSION] Forwarding follow-up to staff id=%s for ticket #%s.", staff.id, active_ticket.id)

        close_keyboard = _build_close_button(active_ticket.id)
        try:
            tg_message_id = await telegram_service.forward_to_staff(
                staff_chat_id=int(staff.telegram_chat_id),
                student_text=text,
                ticket_id=active_ticket.id,
                reply_markup=close_keyboard,
            )
            if tg_message_id:
                follow_up_msg.telegram_message_id_for_staff = tg_message_id
                db.commit()
            print(f"[SESSION] Follow-up delivered. tg_message_id={tg_message_id}")
            logger.info("[SESSION] Follow-up delivered for ticket #%s. tg_message_id=%s", active_ticket.id, tg_message_id)
        except Exception as exc:
            print(f"[SESSION] ERROR forwarding follow-up for ticket #{active_ticket.id}: {exc}")
            logger.error("[SESSION] Failed to forward follow-up for ticket #%s: %s", active_ticket.id, exc)
            await telegram_service.send_message(
                int(student.telegram_chat_id),
                "⚠️ Mesajınız destek temsilcinize iletilemedi. Lütfen kısa süre sonra tekrar deneyin.",
            )

        # Active session — stop here, do NOT call n8n
        return

    # ------------------------------------------------------------------
    # Step 2: No active ticket → brand-new query → forward to n8n.
    # ------------------------------------------------------------------
    print(f"[N8N] No active ticket for student user_id={student.id}. Sending to n8n for classification...")
    logger.info("[N8N] No active ticket for student user_id=%s — forwarding new message to n8n.", student.id)

    departments = db.query(Department).all()
    
    # Build rich department context for AI routing — include descriptions so the LLM can
    # pick the correct department based on the student's message semantics, not just name matching.
    if departments:
        dept_context_parts = []
        for dept in departments:
            if dept.description:
                dept_context_parts.append(f"- {dept.name}: {dept.description}")
            else:
                dept_context_parts.append(f"- {dept.name}")
        available_departments = "\n".join(dept_context_parts)
        available_department_names = ", ".join([d.name for d in departments])
    else:
        available_departments = "- IT"
        available_department_names = "IT"

    msg = Message(sender_id=student.id, text=text, direction=MessageDirection.STUDENT_TO_BOT)
    db.add(msg)
    db.commit()
    print(f"[N8N] Message saved (id={msg.id}). POSTing to: {settings.N8N_WEBHOOK_URL}")
    logger.info("[N8N] Message id=%s saved. POSTing to n8n at %s", msg.id, settings.N8N_WEBHOOK_URL)

    n8n_payload = {
        "student_chat_id": student.telegram_chat_id,
        "message_id": msg.id,
        "text": text,
        # Legacy flat list for n8n nodes that expect a comma-separated string
        "available_departments": available_department_names,
        # Rich structured context with descriptions for LLM prompt injection
        # (renamed to available_departments_with_descriptions for clarity in n8n)
        "available_departments_with_descriptions": available_departments,
    }

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(settings.N8N_WEBHOOK_URL, json=n8n_payload)
        print(f"[N8N] n8n responded HTTP {response.status_code} for message id={msg.id}.")
        logger.info("[N8N] n8n responded HTTP %s for message id=%s.", response.status_code, msg.id)
    except httpx.RequestError as exc:
        print(f"[N8N] ERROR: Cannot reach n8n — {exc}")
        logger.error("[N8N] Cannot reach n8n: %s", exc)
        try:
            await telegram_service.send_message(
                student.telegram_chat_id,
                "⚠️ Sistemimiz geçici olarak hizmet dışıdır. Lütfen bir süre sonra tekrar deneyin."
            )
        except Exception as tg_exc:
            logger.error("Kullanıcıya sistem dışı bildirimi gönderilemedi: %s", tg_exc)






async def _escalate_to_staff(db: Session, payload: N8NCallbackPayload) -> None:
    student = db.query(User).filter(User.telegram_chat_id == payload.student_chat_id).first()
    if not student:
        logger.error("Yönlendirme başarısız: bilinmeyen öğrenci chat_id=%s", payload.student_chat_id)
        return

    staff_chat_id, resolved_dept_id = _resolve_staff_chat_id(db, payload.department)
    staff = db.query(User).filter(User.telegram_chat_id == staff_chat_id).first() if staff_chat_id else None

    # ------------------------------------------------------------------
    # Smart Admin Escalation: if no staff is available for the matched
    # department (including the IT fallback), route to the first Admin
    # user rather than dropping the ticket silently.
    # ------------------------------------------------------------------
    admin_escalation = False
    if not staff:
        logger.warning(
            "[ROUTING] '%s' departmanı için personel bulunamadı — "
            "Smart Admin Escalation devreye giriyor.",
            payload.department,
        )
        # AdminUser table is the source of truth for web-dashboard admins.
        # Find the first AdminUser that has a telegram_id linked, then load
        # the corresponding bot User row so we can forward the ticket.
        from app.models.admin_user import AdminUser
        admin_account = (
            db.query(AdminUser)
            .filter(
                AdminUser.telegram_id.isnot(None),
                AdminUser.role == "admin",
            )
            .order_by(AdminUser.id)
            .first()
        )
        admin_user = None
        if admin_account and admin_account.telegram_id:
            try:
                tg_int = int(admin_account.telegram_id)
                admin_user = db.query(User).filter(
                    User.telegram_chat_id == tg_int
                ).first()
            except (ValueError, TypeError):
                pass

        if not admin_user:
            logger.error(
                "[ROUTING] Kritik Hata: Bağlanmış Telegram hesabı olan hiçbir Admin bulunamadı!"
            )
            await telegram_service.send_message(
                payload.student_chat_id,
                "⚠️ Şu anda müsait destek temsilcisi bulunmamaktadır. Lütfen daha sonra tekrar deneyiniz.",
            )
            return
        staff = admin_user
        admin_escalation = True
        logger.info(
            "[ROUTING] Admin kullanıcısı (id=%s, chat_id=%s) fallback olarak seçildi.",
            admin_user.id, admin_user.telegram_chat_id,
        )

    # Explicitly query the database for that department and assign its ID
    # (ticket is always stored under the ORIGINAL department for dashboard consistency)
    resolved_dept = None
    if payload.department:
        resolved_dept = db.query(Department).filter(Department.name.ilike(payload.department.strip())).first()

    dept_id = resolved_dept.id if resolved_dept else resolved_dept_id
    if resolved_dept:
        logger.info("[ROUTING] Querying department '%s' found ID=%s, explicitly assigning to ticket.", payload.department, resolved_dept.id)
        print(f"[ROUTING] Querying department '{payload.department}' found ID={resolved_dept.id}, explicitly assigning to ticket.")
    else:
        logger.warning("[ROUTING] Department '%s' not found by query, using resolved_dept_id=%s", payload.department, resolved_dept_id)
        print(f"[ROUTING] Department '{payload.department}' not found, using resolved_dept_id={resolved_dept_id}")

    ticket = Ticket(
        student_id=student.id,
        assigned_staff_id=staff.id,
        department_id=dept_id,
        subject=payload.subject or "Konu yok",
        status=TicketStatus.OPEN,
        last_assigned_at=datetime.utcnow(),
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)

    latest_msg = (
        db.query(Message)
        .filter(Message.sender_id == student.id, Message.direction == MessageDirection.STUDENT_TO_BOT)
        .order_by(Message.created_at.desc())
        .first()
    )
    if latest_msg:
        latest_msg.ticket_id = ticket.id
        db.commit()
        db.refresh(latest_msg)
    student_text = latest_msg.text if latest_msg else "(metin bulunamadı)"

    # --- Notify the student ---
    dept_name = payload.department or "IT"
    if admin_escalation:
        # Transparent message: let the student know they've been escalated to an admin
        await telegram_service.send_message(
            payload.student_chat_id,
            f"Şu anda <b>{dept_name}</b> departmanında müsait personel bulunmamaktadır. "
            "Talebiniz sistem yöneticisine (Admin) aktarılmıştır. "
            "En kısa sürede size dönüş yapılacaktır.",
        )
    else:
        await telegram_service.send_message(
            payload.student_chat_id,
            f"🙋 Sorunuz <b>{dept_name}</b> destek ekibimize iletilmiştir. "
            "Kısa süre içinde buradan bir yanıt alacaksınız.",
        )

    # --- Forward to staff / admin ---
    close_keyboard = _build_close_button(ticket.id)

    # When escalating to admin, prepend a clear system warning to the message
    forward_text = student_text
    if admin_escalation:
        forward_text = (
            f"⚠️ [SİSTEM UYARISI] '<b>{dept_name}</b>' departmanında personel "
            f"bulunmadığı için bu talep otomatik olarak size (Admin) yönlendirildi.\n\n"
            + student_text
        )

    try:
        tg_message_id = await telegram_service.forward_to_staff(
            staff_chat_id=staff.telegram_chat_id,
            student_text=forward_text,
            ticket_id=ticket.id,
            reply_markup=close_keyboard,
        )
    except Exception as exc:
        logger.error("Talep id=%s personele/admin'e iletilemedi: %s", ticket.id, exc)
        await _notify_admin(
            error_context=f"_escalate_to_staff → forward_to_staff (ticket_id={ticket.id})",
            target_chat_id=int(staff.telegram_chat_id),
            exc=exc,
        )
        # Student already notified above — just log and return
        return

    escalated_msg = Message(
        ticket_id=ticket.id,
        sender_id=student.id,
        text=student_text,
        direction=MessageDirection.ESCALATED_TO_STAFF,
        telegram_message_id_for_staff=tg_message_id,
    )
    db.add(escalated_msg)
    db.commit()
    db.refresh(escalated_msg)

    # Create AdminAlert record for new ticket escalation
    from app.models.admin_alert import AdminAlert
    alert = AdminAlert(
        ticket_id=ticket.id,
        department_id=ticket.department_id,
        message_snippet=f"Yeni talep: {ticket.subject}",
        ignored_by_staff="[]",
        created_at=datetime.utcnow()
    )
    db.add(alert)
    db.commit()

    await manager.broadcast({
        "type": "NEW_MESSAGE",
        "ticket_id": ticket.id,
        "message": {
            "id": escalated_msg.id,
            "text": escalated_msg.text,
            "direction": escalated_msg.direction.value,
            "created_at": escalated_msg.created_at.strftime("%H:%M")
        }
    })
    await manager.broadcast({"type": "ALERT_TRIGGERED"})
    await manager.broadcast({"type": "TICKET_UPDATED"})

    if admin_escalation:
        logger.info(
            "[ROUTING] Talep id=%s, '%s' için personel bulunamadığından Admin'e yönlendirildi (tg_msg_id=%s).",
            ticket.id, dept_name, tg_message_id,
        )
    else:
        logger.info("Talep id=%s, %s personeline yönlendirildi (tg_msg_id=%s)", ticket.id, payload.department, tg_message_id)


async def _handle_staff_reply(
    db: Session,
    staff_user: User,
    reply_to_message_id: int,
    reply_text: str,
) -> None:
    original_msg = (
        db.query(Message)
        .filter(Message.telegram_message_id_for_staff == reply_to_message_id)
        .first()
    )

    if not original_msg or not original_msg.ticket_id:
        logger.warning("Personel chat_id=%s, bilinmeyen tg_msg_id=%s'ye yanıt verdi — yoksayılıyor.",
                       staff_user.telegram_chat_id, reply_to_message_id)
        try:
            await telegram_service.send_message(
                staff_user.telegram_chat_id,
                "⚠️ <b>Hata:</b> Yanıtladığınız mesaj sistemde bulunamadı veya süresi dolmuş. "
                "Yanıtınız öğrenciye İLETİLEMEDİ."
            )
        except Exception:
            pass
        return

    ticket: Ticket = original_msg.ticket
    student: User = ticket.student

    if ticket.status == TicketStatus.CLOSED:
        try:
            await telegram_service.send_message(
                staff_user.telegram_chat_id,
                f"⚠️ Talep #{ticket.id} zaten kapatılmış. Mesajınız öğrenciye iletilmedi."
            )
        except Exception:
            pass
        return

    try:
        await telegram_service.relay_staff_reply_to_student(
            student_chat_id=student.telegram_chat_id,
            staff_reply_text=reply_text,
            original_question_text=original_msg.text,
        )
    except Exception as exc:
        logger.error("Talep id=%s için personel yanıtı öğrenciye iletilemedi: %s", ticket.id, exc)
        await _notify_admin(
            error_context=f"_handle_staff_reply → relay_staff_reply_to_student (ticket_id={ticket.id})",
            target_chat_id=student.telegram_chat_id,
            exc=exc,
        )
        try:
            await telegram_service.send_message(
                staff_user.telegram_chat_id,
                "❌ <b>Gönderim Başarısız!</b>\n"
                "Mesajınız öğrenciye İLETİLEMEDİ (Öğrenci botu engellemiş veya ağ hatası oluşmuş olabilir)."
            )
        except Exception:
            pass
        return

    relay_msg = Message(
        ticket_id=ticket.id,
        sender_id=staff_user.id,
        text=reply_text,
        direction=MessageDirection.STAFF_TO_STUDENT,
    )
    db.add(relay_msg)

    ticket.status = TicketStatus.IN_PROGRESS
    ticket.last_staff_reply_at = datetime.utcnow()   # ← Rule A anchor
    db.commit()
    db.refresh(relay_msg)
    await manager.broadcast({
        "type": "NEW_MESSAGE",
        "ticket_id": ticket.id,
        "message": {
            "id": relay_msg.id,
            "text": relay_msg.text,
            "direction": relay_msg.direction.value,
            "created_at": relay_msg.created_at.strftime("%H:%M")
        }
    })
    await manager.broadcast({"type": "TICKET_UPDATED"})

    logger.info("Talep id=%s için personel yanıtı iletildi → öğrenci chat_id=%s.", ticket.id, student.telegram_chat_id)