"""
services/telegram_service.py

Telegram Bot API'si etrafında ince bir sarıcı wrapper.
Tüm giden mesajlar bu servis üzerinden geçer.
"""

import asyncio
import logging
from typing import Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

TELEGRAM_API_BASE = f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}"


async def _post_with_retry(
    url: str,
    json_data: dict,
    timeout: float = 20.0,
    max_retries: int = 3,
) -> httpx.Response:
    """
    Tries posting to URL with exponential backoff:
    1st try: wait 1s on failure
    2nd try: wait 2s on failure
    3rd try: raise the exception
    """
    last_exc = None
    for attempt in range(max_retries):
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.post(url, json=json_data)
                response.raise_for_status()
                return response
        except (httpx.RequestError, httpx.HTTPStatusError) as exc:
            last_exc = exc
            logger.warning(
                "POST %s failed (attempt %s/%s): %s",
                url.split("/")[-1], attempt + 1, max_retries, exc
            )
            if attempt < max_retries - 1:
                # Exponential backoff: 1s, 2s...
                await asyncio.sleep(attempt + 1)
    
    if last_exc:
        raise last_exc
    raise Exception("Unknown connection error")


async def send_message(
    chat_id: int,
    text: str,
    parse_mode: Optional[str] = "HTML",
    reply_markup: Optional[dict] = None,
) -> dict:
    """
    Herhangi bir Telegram chat_id'sine düz metin mesajı gönderir.
    Başarısız olursa Exception fırlatır böylece ana dosya hatayı yakalayıp bildirim gönderebilir.
    """
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": parse_mode,
    }
    
    if reply_markup:
        payload["reply_markup"] = reply_markup

    try:
        response = await _post_with_retry(
            f"{TELEGRAM_API_BASE}/sendMessage",
            json_data=payload,
        )
        data = response.json()

        if not data.get("ok"):
            error_msg = f"Telegram API hatası: {data}"
            logger.error(error_msg)
            raise Exception(error_msg)

        logger.info("Mesaj gönderildi chat_id=%s", chat_id)
        return data.get("result")

    except httpx.HTTPStatusError as exc:
        error_msg = f"HTTP hatası {exc.response.status_code}: {exc.response.text}"
        logger.error(error_msg)
        raise Exception(error_msg)
        
    except httpx.RequestError as exc:
        error_msg = f"Ağ hatası: {exc}"
        logger.error(error_msg)
        raise Exception(error_msg)


async def forward_to_staff(
    staff_chat_id: int,
    student_text: str,
    ticket_id: int,
    reply_markup: Optional[dict] = None,
) -> Optional[int]:
    """
    Bir öğrencinin sorusunu bir Personel üyesine gönderir.
    reply_markup — optional inline keyboard (e.g. Close Ticket button).
    """
    text = (
        f"📩 <b>Yeni Destek Talebi #{ticket_id}</b>\n\n"
        f"Bir öğrencinin şu konuda yardıma ihtiyacı var:\n"
        f"<i>{student_text}</i>\n\n"
        f"↩️ Anonim olarak yanıtlamak için <b>bu mesaja yanıt verin</b>."
    )

    result = await send_message(staff_chat_id, text, reply_markup=reply_markup)
    if result:
        return result.get("message_id")
    return None


async def relay_staff_reply_to_student(
    student_chat_id: int,
    staff_reply_text: str,
    original_question_text: str,
) -> dict:
    """
    Personel yanıtını, orijinal soruyu da ekleyerek öğrenciye iletir.
    """
    text = (
        f"📝 <b>Sorunuz:</b>\n"
        f"<i>{original_question_text}</i>\n\n"
        f"💬 <b>Destek Ekibinden Yanıt:</b>\n"
        f"{staff_reply_text}"
    )
    return await send_message(student_chat_id, text)


async def answer_callback_query(
    callback_query_id: str,
    text: str = "",
    show_alert: bool = False,
) -> None:
    """
    Telegram'a bir inline-keyboard callback query'sinin işlendiğini bildirir.
    Bu çağrı yapılmazsa kullanıcı buton üzerinde dönen animasyon görür.
    Hata durumunda sessizce loglar — asla exception fırlatmaz.
    """
    payload: dict = {"callback_query_id": callback_query_id}
    if text:
        payload["text"] = text
    if show_alert:
        payload["show_alert"] = show_alert

    try:
        await _post_with_retry(
            f"{TELEGRAM_API_BASE}/answerCallbackQuery",
            json_data=payload,
            timeout=10.0,
        )
    except Exception as exc:
        logger.warning("answerCallbackQuery başarısız (id=%s): %s", callback_query_id, exc)


async def edit_message_reply_markup(
    chat_id: int,
    message_id: int,
    reply_markup: Optional[dict] = None,
) -> dict:
    """
    Edits the reply markup (inline keyboard) of a message.
    Pass reply_markup=None or {"inline_keyboard": []} to remove buttons.
    """
    payload = {
        "chat_id": chat_id,
        "message_id": message_id,
    }
    if reply_markup:
        payload["reply_markup"] = reply_markup
    else:
        payload["reply_markup"] = {"inline_keyboard": []}

    try:
        response = await _post_with_retry(
            f"{TELEGRAM_API_BASE}/editMessageReplyMarkup",
            json_data=payload,
        )
        return response.json()
    except Exception as exc:
        logger.warning("editMessageReplyMarkup failed for chat_id=%s message_id=%s: %s", chat_id, message_id, exc)
        raise exc


async def send_delayed_rating_prompt(ticket_id: int, student_chat_id: int) -> None:
    """
    Waits 10 seconds, then queries the ticket to verify if it is still closed
    and hasn't been rated yet. If so, sends the rating prompt with inline buttons.
    """
    import asyncio
    await asyncio.sleep(10)

    from app.core.database import SessionLocal
    from app.models.ticket import Ticket, TicketStatus

    db = SessionLocal()
    try:
        ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket or ticket.status != TicketStatus.CLOSED or ticket.rating is not None:
            return

        rating_keyboard = {
            "inline_keyboard": [[
                {"text": "⭐️", "callback_data": f"rate_ticket:{ticket_id}:1"},
                {"text": "⭐️⭐️", "callback_data": f"rate_ticket:{ticket_id}:2"},
                {"text": "⭐️⭐️⭐️", "callback_data": f"rate_ticket:{ticket_id}:3"},
                {"text": "⭐️⭐️⭐️⭐️", "callback_data": f"rate_ticket:{ticket_id}:4"},
                {"text": "⭐️⭐️⭐️⭐️⭐️", "callback_data": f"rate_ticket:{ticket_id}:5"},
            ]]
        }

        await send_message(
            chat_id=student_chat_id,
            text=(
                "🌟 <b>Hizmet Değerlendirmesi</b>\n\n"
                "Destek talebiniz sonlandırıldı. Hizmet kalitemizi artırmak adına deneyiminizi oylar mısınız?"
            ),
            reply_markup=rating_keyboard
        )
    except Exception as exc:
        logger.error("Error sending delayed rating prompt for ticket #%s: %s", ticket_id, exc)
    finally:
        db.close()


def trigger_delayed_rating(ticket_id: int, student_chat_id: int) -> None:
    """
    Triggers send_delayed_rating_prompt asynchronously without blocking.
    """
    import asyncio
    asyncio.create_task(send_delayed_rating_prompt(ticket_id, student_chat_id))
