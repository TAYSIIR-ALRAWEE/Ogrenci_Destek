"""
services/escalation_worker.py

Background loop implementing three lifecycle rules for all non-closed tickets:

  Rule A — Auto-close after 24-hour idle following a staff reply.
  Rule B — Reassign to next-priority staff if no reply within dept escalation_timeout.
  Rule C — Final admin alert + close when all staff exhausted and 24 h have passed.
"""

import asyncio
import logging
import json
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session
from app.core.database import SessionLocal
from app.models.ticket import Ticket, TicketStatus
from app.models.department import Department
from app.models.user import User, UserRole
from app.models.associations import user_department_link
from app.models.message import Message, MessageDirection
from app.models.admin_alert import AdminAlert
from app.models.setting import SystemSetting
from app.services import telegram_service
from app.services.websocket_manager import manager

logger = logging.getLogger(__name__)

# Varsayılan SLA değerleri — yalnızca veritabanında ilgili satır eksikse kullanılır.
_DEFAULT_RULE_A = 12.0
_DEFAULT_RULE_C = 2.0
_DEFAULT_RULE_Z = 24.0


def _get_setting_float(db, key: str, default: float) -> float:
    """Bir SystemSetting değerini float olarak okur; eksik veya geçersizse varsayılanı döndürür."""
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if row is None:
        return default
    try:
        return float(row.value)
    except (ValueError, TypeError):
        logger.warning("Geçersiz ayar değeri key=%s value=%r — varsayılan kullanılıyor: %s", key, row.value, default)
        return default


def _get_setting_str(db, key: str, default: str) -> str:
    """Bir SystemSetting değerini ham dize olarak okur; eksikse varsayılanı döndürür."""
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    return row.value if row else default


def _is_working_time(db, now_utc: datetime) -> bool:
    """
    Şu anki UTC zamanının çalışma saatlerine girip girmediğini kontrol eder.
    Kontroller UTC+3 (Türkiye yerel saati) cinsinden yapılır.

    Aşağıdaki durumlarda False döner (yani SLA sayacı duraklatılır):
      - Cumartesi veya Pazar günü
      - Resmi tatil olarak kayıtlı gün (holiday_dates ayarı)
      - Mesai başlangıcından önce veya mesai bitişinde/sonrasında
    """
    TZ_OFFSET = timedelta(hours=3)  # UTC+3
    now_local = now_utc + TZ_OFFSET

    # Hafta sonu kontrolü (Monday=0 … Sunday=6)
    if now_local.weekday() >= 5:
        return False

    # Resmi tatil kontrolü
    holiday_str = _get_setting_str(db, "holiday_dates", "")
    if holiday_str.strip():
        today_str = now_local.strftime("%Y-%m-%d")
        holidays = {d.strip() for d in holiday_str.split(",") if d.strip()}
        if today_str in holidays:
            return False

    # Mesai saati kontrolü
    try:
        start_h = int(_get_setting_str(db, "work_start_hour", "8"))
        end_h   = int(_get_setting_str(db, "work_end_hour",   "18"))
    except (ValueError, TypeError):
        start_h, end_h = 8, 18

    if not (start_h <= now_local.hour < end_h):
        return False

    return True


def _get_current_priority(db: Session, ticket: Ticket) -> int:
    """Return the department_priority of the currently assigned staff member."""
    if not ticket.assigned_staff_id:
        return 0
    link = db.query(user_department_link).filter(
        user_department_link.c.user_id == ticket.assigned_staff_id,
        user_department_link.c.department_id == ticket.department_id,
    ).first()
    return getattr(link, "department_priority", 1) if link else 1


def _get_next_staff(db: Session, ticket: Ticket, current_priority: int) -> User | None:
    """Return the next staff member with a higher priority number in the same department."""
    return (
        db.query(User)
        .join(user_department_link,
              (user_department_link.c.user_id == User.id) &
              (user_department_link.c.department_id == ticket.department_id))
        .filter(
            User.role == UserRole.STAFF,
            user_department_link.c.department_priority > current_priority,
        )
        .order_by(user_department_link.c.department_priority.asc())
        .first()
    )


def _all_dept_staff_names(db: Session, department_id) -> list[str]:
    """Return display names of all staff members in the department."""
    staff_list = (
        db.query(User)
        .join(user_department_link,
              (user_department_link.c.user_id == User.id) &
              (user_department_link.c.department_id == department_id))
        .filter(User.role == UserRole.STAFF)
        .all()
    )
    return [s.display_name or f"Staff#{s.id}" for s in staff_list]


async def process_escalations() -> None:
    """
    Scans all non-closed tickets and applies Rules Z, A, B, and C.
    SLA saat eşikleri her çalıştırmada veritabanından dinamik olarak okunur;
    UI üzerinden değiştirildikten sonra yeniden başlatma gerekmez.
    """
    db: Session = SessionLocal()
    try:
        now = datetime.utcnow()

        # --- Dinamik SLA eşiklerini ve ayarlarını oku ---
        rule_a_idle_hours   = _get_setting_float(db, "rule_a_idle_hours",  _DEFAULT_RULE_A)
        rule_c_grace_hours  = _get_setting_float(db, "rule_c_grace_hours", _DEFAULT_RULE_C)
        rule_z_zombie_hours = _get_setting_float(db, "rule_z_zombie_hours", _DEFAULT_RULE_Z)

        rule_a_close_msg = _get_setting_str(
            db, "rule_a_close_message",
            "✅ Talebiniz otomatik olarak kapatıldı. Başka sorularınız olursa her zaman yazabilirsiniz.",
        )
        rule_c_close_msg = _get_setting_str(
            db, "rule_c_close_message",
            "📋 Talebiniz yöneticiye iletildi ve kapatıldı. En kısa sürede sizinle iletişime geçilecektir.",
        )

        working_now = _is_working_time(db, now)

        print(
            f"\n--- 🔄 Escalation Worker Running "
            f"[A={rule_a_idle_hours}h C={rule_c_grace_hours}h Z={rule_z_zombie_hours}h "
            f"| {'🟢 Mesai içi' if working_now else '🔴 Mesai dışı'}] ---"
        )

        non_closed = db.query(Ticket).filter(
            Ticket.status != TicketStatus.CLOSED,
        ).all()

        for ticket in non_closed:
            try:
                # ----------------------------------------------------------
                # Rule Z — Zombie garbage collector
                # Close any ticket with no messages for RULE_Z_ZOMBIE_HOURS.
                # This is the ultimate safety net against stuck sessions.
                # ----------------------------------------------------------
                latest_msg = (
                    db.query(Message)
                    .filter(Message.ticket_id == ticket.id)
                    .order_by(Message.created_at.desc())
                    .first()
                )
                # Anchor: use latest message time if exists, else ticket creation time
                activity_anchor = latest_msg.created_at if latest_msg else ticket.created_at
                hours_idle = (now - activity_anchor).total_seconds() / 3600.0

                print(f"🎫 Checking Ticket #{ticket.id} | Status: {ticket.status} | Hours Idle: {hours_idle}")

                if hours_idle >= rule_z_zombie_hours:
                    logger.warning(
                        "Rule Z: Zombie ticket #%s (status=%s) has been idle %.1f hours — force-closing.",
                        ticket.id, ticket.status.value, hours_idle,
                    )
                    ticket.status = TicketStatus.CLOSED
                    ticket.updated_at = now
                    db.commit()
                    logger.info("Rule Z: Ticket #%s force-closed successfully.", ticket.id)
                    await manager.broadcast({"type": "STATS_CHANGED"})
                    continue  # Skip all further rules for this ticket

                # ----------------------------------------------------------
                # Rule A — Auto-close after 24h idle post-reply
                # ----------------------------------------------------------
                if (
                    ticket.status == TicketStatus.IN_PROGRESS
                    and ticket.last_staff_reply_at is not None
                    and (now - ticket.last_staff_reply_at).total_seconds() / 3600.0 >= rule_a_idle_hours
                ):
                    logger.info("Rule A: Closing idle ticket #%s (last reply %s)", ticket.id, ticket.last_staff_reply_at)
                    ticket.status = TicketStatus.CLOSED
                    ticket.updated_at = now
                    db.commit()
                    await manager.broadcast({"type": "STATS_CHANGED"})

                    # Öğrenciyi dinamik kapanış mesajıyla bilgilendir
                    if ticket.student and ticket.student.telegram_chat_id:
                        try:
                            await telegram_service.send_message(
                                int(ticket.student.telegram_chat_id),
                                rule_a_close_msg,
                            )
                            # Trigger delayed CSAT rating prompt
                            telegram_service.trigger_delayed_rating(ticket.id, int(ticket.student.telegram_chat_id))
                        except Exception as e:
                            logger.warning("Rule A student notify failed for ticket #%s: %s", ticket.id, e)
                    continue   # No further rules for this ticket

                # Rules B and C only apply to OPEN tickets with no staff reply yet
                if ticket.status != TicketStatus.OPEN or ticket.last_staff_reply_at is not None:
                    continue

                if not ticket.department_id or not ticket.assigned_staff_id:
                    continue

                department = db.query(Department).filter(Department.id == ticket.department_id).first()
                if not department:
                    continue

                hours_since_assigned = (now - ticket.last_assigned_at).total_seconds() / 3600.0

                # ----------------------------------------------------------
                # Rule B — Intra-department escalation
                # Mesai saatleri dışında veya tatil günlerinde SLA sayacı durdurulur.
                # ----------------------------------------------------------
                if not working_now:
                    print(f"⏸️  Ticket #{ticket.id}: Mesai dışı — Rule B/C atlandı.")
                    continue

                if hours_since_assigned >= department.escalation_timeout:
                    current_priority = _get_current_priority(db, ticket)
                    next_staff = _get_next_staff(db, ticket, current_priority)

                    if next_staff and next_staff.telegram_chat_id:
                        print(f"➡️ Escalating Ticket #{ticket.id} to next staff.")
                        logger.info("Rule B: Escalating ticket #%s → staff #%s (priority>%s)",
                                    ticket.id, next_staff.id, current_priority)

                        ticket.assigned_staff_id = next_staff.id
                        ticket.last_assigned_at = now
                        db.commit()
                        await manager.broadcast({"type": "TICKET_UPDATED"})

                        # Notify new staff with close button
                        try:
                            latest_student_msg = (
                                db.query(Message)
                                .filter(Message.ticket_id == ticket.id,
                                        Message.direction == MessageDirection.STUDENT_TO_BOT)
                                .order_by(Message.created_at.desc())
                                .first()
                            )
                            student_text = latest_student_msg.text if latest_student_msg else "(metin bulunamadı)"

                            await telegram_service.send_message(
                                int(next_staff.telegram_chat_id),
                                f"🔔 <b>OTOMATİK YÖNLENDİRME</b>\n\n"
                                f"Talep #{ticket.id} önceki temsilcinin zamanında yanıt vermemesi sebebiyle size yönlendirildi.\n"
                                f"<i>{student_text}</i>\n\n"
                                f"↩️ Yanıtlamak için bu mesaja yanıt verin.",
                                reply_markup={
                                    "inline_keyboard": [[
                                        {"text": "✅ Talebi Kapat", "callback_data": f"close_ticket:{ticket.id}"}
                                    ]]
                                },
                            )

                            # Log new forwarded message for reply-tracking
                            tg_message_id = None
                            try:
                                tg_message_id = await telegram_service.forward_to_staff(
                                    staff_chat_id=int(next_staff.telegram_chat_id),
                                    student_text=student_text,
                                    ticket_id=ticket.id,
                                    reply_markup={
                                        "inline_keyboard": [[
                                            {"text": "✅ Talebi Kapat", "callback_data": f"close_ticket:{ticket.id}"}
                                        ]]
                                    },
                                )
                            except Exception:
                                pass

                            if tg_message_id:
                                escalated_msg = Message(
                                    ticket_id=ticket.id,
                                    sender_id=ticket.student_id,
                                    text=student_text,
                                    direction=MessageDirection.ESCALATED_TO_STAFF,
                                    telegram_message_id_for_staff=tg_message_id,
                                )
                                db.add(escalated_msg)
                                db.commit()
                                db.refresh(escalated_msg)
                                try:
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
                                    await manager.broadcast({"type": "TICKET_UPDATED"})
                                except Exception:
                                    pass

                        except Exception as e:
                            logger.error("Rule B: Failed to notify next staff for ticket #%s: %s", ticket.id, e)

                        # Notify student of re-routing
                        if ticket.student and ticket.student.telegram_chat_id:
                            try:
                                await telegram_service.send_message(
                                    int(ticket.student.telegram_chat_id),
                                    "🔄 Talebiniz daha hızlı yanıt alabilmeniz için başka bir uzmana yönlendirildi.",
                                )
                            except Exception:
                                pass

                    else:
                        # --------------------------------------------------
                        # Rule C — All staff exhausted; check 24h grace period
                        # --------------------------------------------------
                        hours_since_assigned = (now - ticket.last_assigned_at).total_seconds() / 3600.0

                        if hours_since_assigned >= rule_c_grace_hours:
                            print(f"🚨 Triggering Admin Alert for Ticket #{ticket.id}!")
                            logger.info("Rule C: All staff exhausted for ticket #%s; creating AdminAlert.", ticket.id)

                            # Gather all staff names in this department
                            staff_names = _all_dept_staff_names(db, ticket.department_id)

                            # Build message snippet (first 100 chars of the first message of this ticket)
                            first_msg = db.query(Message).filter(Message.ticket_id == ticket.id).order_by(Message.created_at.asc()).first()
                            if first_msg:
                                snippet = first_msg.text[:100] + "..."
                            else:
                                snippet = "Mesaj yok"

                            # Create AdminAlert record
                            alert = AdminAlert(
                                ticket_id=ticket.id,
                                department_id=ticket.department_id,
                                message_snippet=snippet,
                                ignored_by_staff=AdminAlert.encode_staff_list(staff_names),
                                created_at=now,
                            )
                            db.add(alert)

                            # Close the ticket
                            ticket.status = TicketStatus.CLOSED
                            ticket.updated_at = now
                            db.commit()
                            await manager.broadcast({"type": "ALERT_TRIGGERED"})
                            await manager.broadcast({"type": "STATS_CHANGED"})

                            # Öğrenciyi dinamik kapanış mesajıyla bilgilendir
                            if ticket.student and ticket.student.telegram_chat_id:
                                try:
                                    await telegram_service.send_message(
                                        int(ticket.student.telegram_chat_id),
                                        rule_c_close_msg,
                                    )
                                    # Trigger delayed CSAT rating prompt
                                    telegram_service.trigger_delayed_rating(ticket.id, int(ticket.student.telegram_chat_id))
                                except Exception as e:
                                    logger.warning("Rule C student notify failed for ticket #%s: %s", ticket.id, e)
            except Exception as e:
                print(f"❌ Error processing ticket #{ticket.id}: {e}")
                logger.error("Error processing ticket #%s: %s", ticket.id, e, exc_info=True)
    except Exception as e:
        logger.error("Error in escalation worker: %s", e, exc_info=True)
    finally:
        db.close()


async def escalation_loop() -> None:
    """Background loop — runs every 60 seconds."""
    while True:
        try:
            await process_escalations()
        except Exception as e:
            logger.error("Escalation loop error: %s", e)
        await asyncio.sleep(60)
