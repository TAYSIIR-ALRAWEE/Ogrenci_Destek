"""
routers/admin_web.py

Read-only REST API endpoints for the React Admin Web Panel.
All endpoints are protected by JWT Bearer token authentication.
This file is completely isolated from telegram_webhook.py.
"""

from datetime import datetime, timezone
from typing import Optional, List
import logging

log = logging.getLogger(__name__)

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.message import Message, MessageDirection
from app.models.ticket import Ticket, TicketStatus
from app.models.user import User, UserRole
from app.models.department import Department
from app.models.admin_alert import AdminAlert
from app.models.admin_user import AdminUser
from app.routers.auth import get_current_admin

router = APIRouter(prefix="/api/v1/web-admin", tags=["Web Admin"])


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

class StatsResponse(BaseModel):
    total_students: int
    total_staff: int
    open_tickets: int
    closed_tickets: int
    avg_response_time: float = 0.0


class TicketRow(BaseModel):
    id: int
    subject: Optional[str]
    status: str
    created_at: datetime
    student_display_name: Optional[str]
    rating: Optional[int] = None
    rating_comment: Optional[str] = None
    closed_at: Optional[datetime] = None
    assigned_staff_name: Optional[str] = None
    escalation_level: int = 1

    class Config:
        from_attributes = True


class MessageResponse(BaseModel):
    id: int
    text: str
    direction: str
    created_at: datetime

    class Config:
        from_attributes = True


class TicketUpdateResponse(BaseModel):
    id: int
    status: str
    updated_at: datetime

    class Config:
        from_attributes = True


class DepartmentBase(BaseModel):
    """Minimal department info embedded in user responses."""
    id: int
    name: str
    priority: int = 1

    class Config:
        from_attributes = True

class DepartmentAssignment(BaseModel):
    department_id: int
    priority: int = 1


class UserResponse(BaseModel):
    id: int
    telegram_chat_id: int
    display_name: Optional[str]
    role: str
    # Many-to-Many: a staff member can belong to multiple departments
    departments: List[DepartmentBase] = []
    is_banned: bool
    created_at: datetime
    email: Optional[str] = None
    phone: Optional[str] = None
    job_title: Optional[str] = None
    last_login: Optional[datetime] = None
    avatar_url: Optional[str] = None
    web_role: Optional[str] = None
    admin_id: Optional[int] = None
    is_verified: Optional[bool] = None

    class Config:
        from_attributes = True


class WebRoleUpdateRequest(BaseModel):
    role: str


class UserEmailUpdateRequest(BaseModel):
    email: str


class StaffCreateRequest(BaseModel):
    telegram_chat_id: int
    display_name: str
    departments: List[DepartmentAssignment] = []


class StaffUpdateRequest(BaseModel):
    display_name: Optional[str] = None
    departments: Optional[List[DepartmentAssignment]] = None  # None = don't change; [] = unassign all
    role: Optional[str] = None


class UserUpdateRequest(BaseModel):
    display_name: Optional[str] = None
    role: Optional[str] = None
    department_ids: Optional[List[int]] = None


# ---------------------------------------------------------------------------
# Helper: build DepartmentBase list from a User's departments relationship
# ---------------------------------------------------------------------------

def _user_dept_list(user: User, db: Session) -> List[DepartmentBase]:
    from app.models.associations import user_department_link
    if not user.departments:
        return []
    
    links = db.query(user_department_link).filter(user_department_link.c.user_id == user.id).all()
    p_map = {link.department_id: getattr(link, 'department_priority', 1) for link in links}
    
    return [DepartmentBase(id=d.id, name=d.name, priority=p_map.get(d.id, 1)) for d in user.departments]


# ---------------------------------------------------------------------------
# Helper: resolve the bot User row that corresponds to an AdminUser (staff)
#
# Resolution order:
#   1. If admin.telegram_id is set → exact match on User.telegram_chat_id
#   2. Fallback → case-insensitive display_name match (backward compat)
# ---------------------------------------------------------------------------

def _resolve_bot_staff(admin: "AdminUser", db: Session) -> Optional[User]:
    """Return the bot User row that maps to this web-dashboard admin, or None."""
    if admin.telegram_id:
        try:
            tg_int = int(admin.telegram_id)
            bot_user = db.query(User).filter(
                User.telegram_chat_id == tg_int,
                User.role == UserRole.STAFF,
            ).first()
            if bot_user:
                return bot_user
        except (ValueError, TypeError):
            pass  # telegram_id stored is not a valid int — fall through to name match

    # Fallback: name-based match
    return db.query(User).filter(
        User.role == UserRole.STAFF,
        func.lower(User.display_name) == func.lower(admin.name),
    ).first()


def _resolve_admin_user(user: User, db: Session) -> Optional[AdminUser]:
    if user.role != UserRole.STAFF:
        return None
    # 1. Match by telegram_id
    admin = db.query(AdminUser).filter(AdminUser.telegram_id == str(user.telegram_chat_id)).first()
    if admin:
        return admin
    # 2. Fallback: match by name
    if user.display_name:
        admin = db.query(AdminUser).filter(func.lower(AdminUser.name) == func.lower(user.display_name)).first()
        if admin:
            return admin
    return None


# ---------------------------------------------------------------------------
# Helper: build a UserResponse from a User ORM object
# ---------------------------------------------------------------------------

def _user_response(user: User, db: Session) -> UserResponse:
    admin = _resolve_admin_user(user, db)
    return UserResponse(
        id=user.id,
        telegram_chat_id=user.telegram_chat_id,
        display_name=user.display_name,
        role=user.role.value,
        departments=_user_dept_list(user, db),
        is_banned=user.is_banned,
        created_at=user.created_at,
        email=admin.email if admin else None,
        phone=admin.phone if admin else None,
        job_title=admin.job_title if admin else None,
        last_login=admin.last_login if admin else None,
        avatar_url=admin.avatar_url if admin else None,
        web_role=admin.role if admin else None,
        admin_id=admin.id if admin else None,
        is_verified=admin.is_verified if admin else None,
    )


# ---------------------------------------------------------------------------
# Dependency: raise 403 if the caller is not an admin
# ---------------------------------------------------------------------------

def _require_admin(
    current_admin: AdminUser = Depends(get_current_admin),
) -> AdminUser:
    """FastAPI dependency — raises HTTP 403 when a staff account tries to call
    a mutation endpoint that is reserved for admins only."""
    if current_admin.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bu işlem yalnızca yöneticiler tarafından gerçekleştirilebilir.",
        )
    return current_admin


def _calculate_staff_response_time(db: Session, staff_id: int = None, dept_ids: list[int] = None) -> float:
    query = db.query(Ticket)
    if staff_id:
        query = query.filter(Ticket.assigned_staff_id == staff_id)
    if dept_ids:
        query = query.filter(Ticket.department_id.in_(dept_ids))
    tickets = query.all()
    
    total_mins = 0.0
    count = 0
    
    for ticket in tickets:
        messages = (
            db.query(Message)
            .filter(Message.ticket_id == ticket.id)
            .order_by(Message.created_at.asc())
            .all()
        )
        for i, student_msg in enumerate(messages):
            if student_msg.direction != MessageDirection.ESCALATED_TO_STAFF:
                continue
            for next_msg in messages[i + 1:]:
                if next_msg.direction == MessageDirection.STAFF_TO_STUDENT:
                    if staff_id and next_msg.sender_id != staff_id:
                        break
                    reply_time = (next_msg.created_at - student_msg.created_at).total_seconds() / 60.0
                    total_mins += reply_time
                    count += 1
                    break
                    
    return round(total_mins / count, 1) if count > 0 else 0.0


# ---------------------------------------------------------------------------
# GET /stats
# ---------------------------------------------------------------------------

@router.get(
    "/stats",
    response_model=StatsResponse,
)
def get_stats(
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin)
):
    if current_admin.role == "admin":
        total_students = db.query(User).filter(User.role == UserRole.STUDENT).count()
        total_staff    = db.query(User).filter(User.role == UserRole.STAFF).count()
        open_tickets   = db.query(Ticket).filter(Ticket.status == TicketStatus.OPEN).count()
        closed_tickets = db.query(Ticket).filter(Ticket.status == TicketStatus.CLOSED).count()
        avg_response   = _calculate_staff_response_time(db)
        
        return StatsResponse(
            total_students=total_students,
            total_staff=total_staff,
            open_tickets=open_tickets,
            closed_tickets=closed_tickets,
            avg_response_time=avg_response,
        )
    else:
        # Staff role -> personalized stats
        # Resolve the corresponding bot staff user via telegram_id (preferred) or name match
        dept_ids = []
        bot_staff = _resolve_bot_staff(current_admin, db)
        if bot_staff:
            dept_ids = [dept.id for dept in bot_staff.departments]
        if current_admin.department_id and current_admin.department_id not in dept_ids:
            dept_ids.append(current_admin.department_id)
            
        open_tickets = 0
        closed_tickets = 0
        avg_response = 0.0
        
        if dept_ids:
            open_tickets = db.query(Ticket).filter(
                Ticket.department_id.in_(dept_ids),
                Ticket.status == TicketStatus.OPEN
            ).count()
            
            if bot_staff:
                closed_tickets = db.query(Ticket).filter(
                    Ticket.department_id.in_(dept_ids),
                    Ticket.assigned_staff_id == bot_staff.id,
                    Ticket.status == TicketStatus.CLOSED
                ).count()
                
                avg_response = _calculate_staff_response_time(db, staff_id=bot_staff.id, dept_ids=dept_ids)
                
        return StatsResponse(
            total_students=0,
            total_staff=0,
            open_tickets=open_tickets,
            closed_tickets=closed_tickets,
            avg_response_time=avg_response,
        )


# ---------------------------------------------------------------------------
# GET /tickets
# ---------------------------------------------------------------------------

@router.get(
    "/tickets",
    response_model=list[TicketRow],
)
def get_tickets(
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin)
):
    query = db.query(Ticket).join(User, Ticket.student_id == User.id)

    if current_admin.role == "staff":
        # --- Strict data isolation for staff ---
        # Collect ALL department IDs this staff member is assigned to.
        # Primary lookup: exact telegram_id match (most reliable).
        # Fallback: case-insensitive display_name match (backward compat).
        dept_ids: list[int] = []
        bot_staff = _resolve_bot_staff(current_admin, db)
        if bot_staff:
            dept_ids = [dept.id for dept in bot_staff.departments]
            log.debug(
                "get_tickets: admin_id=%s (%s) matched bot_user_id=%s depts=%s",
                current_admin.id, current_admin.name, bot_staff.id, dept_ids,
            )
        else:
            log.warning(
                "get_tickets: admin_id=%s (%s) could not be matched to a bot staff user "
                "(telegram_id=%s). No tickets will be returned unless department_id is set.",
                current_admin.id, current_admin.name, current_admin.telegram_id,
            )

        # Also honour the legacy single department_id stored directly on AdminUser
        if current_admin.department_id and current_admin.department_id not in dept_ids:
            dept_ids.append(current_admin.department_id)

        if not dept_ids:
            return []

        # Return ALL tickets (any status) from the staff's assigned departments.
        # Do NOT filter by status — staff need to see open, in_progress AND closed tickets.
        query = query.filter(Ticket.department_id.in_(dept_ids))

        rows = (
            query
            .order_by(Ticket.created_at.desc())
            .limit(200)   # higher cap for multi-department staff
            .all()
        )
    else:
        # Admin: return the most recent 50 tickets across all departments
        rows = (
            query
            .order_by(Ticket.created_at.desc())
            .limit(50)
            .all()
        )

    from app.models.associations import user_department_link as udl

    # Build a set of (user_id, department_id) pairs that represent direct
    # department assignments. A ticket is a true escalation (level 2) only when
    # the assigned staff member has NO direct link to the ticket's department —
    # meaning they were pulled in as a fallback (Smart Admin Escalation or
    # timeout worker), NOT because they own that department.
    direct_links: set[tuple[int, int]] = {
        (row.user_id, row.department_id)
        for row in db.execute(udl.select()).fetchall()
    }

    def _escalation_level(ticket) -> int:
        if not ticket.assigned_staff_id or not ticket.department_id:
            return 1  # can't determine — treat as normal
        # Level 1 = assignee is directly linked to this department
        if (int(ticket.assigned_staff_id), int(ticket.department_id)) in direct_links:
            return 1
        # Level 2 = assignee has no link to this department → fallback routing
        return 2

    return [
        TicketRow(
            id=ticket.id,
            subject=ticket.subject,
            status=ticket.status.value,
            created_at=ticket.created_at,
            student_display_name=ticket.student.display_name if ticket.student else None,
            rating=ticket.rating,
            rating_comment=ticket.rating_comment,
            closed_at=ticket.updated_at if ticket.status == TicketStatus.CLOSED else None,
            assigned_staff_name=(
                ticket.assigned_staff.display_name
                if ticket.assigned_staff and ticket.assigned_staff.display_name
                else None
            ),
            escalation_level=_escalation_level(ticket),
        )
        for ticket in rows
    ]



# ---------------------------------------------------------------------------
# GET /tickets/{ticket_id}/messages
# ---------------------------------------------------------------------------

@router.get(
    "/tickets/{ticket_id}/messages",
    response_model=list[MessageResponse],
    dependencies=[Depends(get_current_admin)],
)
def get_ticket_messages(ticket_id: int, db: Session = Depends(get_db)):
    # Only return genuine conversational messages.
    # ESCALATED_TO_STAFF and BOT_TO_N8N are internal routing artifacts — the
    # student's first message text is already stored as STUDENT_TO_BOT, so
    # including ESCALATED_TO_STAFF would duplicate it in the chat view.
    _DISPLAY_DIRECTIONS = {
        MessageDirection.STUDENT_TO_BOT,
        MessageDirection.STAFF_TO_STUDENT,
    }
    messages = (
        db.query(Message)
        .filter(
            Message.ticket_id == ticket_id,
            Message.direction.in_(_DISPLAY_DIRECTIONS),
        )
        .order_by(Message.created_at.asc())
        .all()
    )

    return [
        MessageResponse(
            id=msg.id,
            text=msg.text,
            direction=msg.direction.value,
            created_at=msg.created_at,
        )
        for msg in messages
    ]


# ---------------------------------------------------------------------------
# PUT /tickets/{ticket_id}/close
# ---------------------------------------------------------------------------

@router.put(
    "/tickets/{ticket_id}/close",
    response_model=TicketUpdateResponse,
    dependencies=[Depends(get_current_admin)],
)
async def close_ticket(ticket_id: int, db: Session = Depends(get_db)):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()

    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ticket with id {ticket_id} not found.",
        )

    # Snapshot student chat_id before commit to avoid lazy-load issues post-flush
    student_chat_id: int | None = (
        int(ticket.student.telegram_chat_id)
        if ticket.student and ticket.student.telegram_chat_id
        else None
    )
    ticket_id_snapshot = ticket.id

    ticket.status = TicketStatus.CLOSED
    ticket.updated_at = datetime.utcnow()
    db.commit()

    # Notify student and trigger CSAT rating prompt — mirrors the Telegram
    # inline-button close handler exactly.
    if student_chat_id:
        import asyncio
        from app.services import telegram_service

        try:
            # Await directly so the message is guaranteed to be sent before
            # we return. The old code used asyncio.create_task() from a sync
            # (def) route which had no running event loop and silently failed.
            await telegram_service.send_message(
                chat_id=student_chat_id,
                text=(
                    f"✅ <b>Talebiniz Kapatıldı</b>\n\n"
                    f"Destek talebiniz (#{ticket_id_snapshot}) yönetici tarafından "
                    "çözüme kavuşturularak kapatılmıştır. "
                    "Yardımcı olabildiğimiz için memnunuz! "
                    "Başka bir sorunuz olursa her zaman yazabilirsiniz."
                ),
            )
        except Exception as exc:
            log.warning("Kapanma bildirimi gönderilemedi (ticket=#%s): %s", ticket_id_snapshot, exc)

        # Fire-and-forget: send the 5-star rating keyboard after a 10-second delay.
        # This is safe to create_task from an async route.
        try:
            asyncio.create_task(
                telegram_service.send_delayed_rating_prompt(ticket_id_snapshot, student_chat_id)
            )
        except Exception as exc:
            log.warning("Rating görevi başlatılamadı (ticket=#%s): %s", ticket_id_snapshot, exc)

    return TicketUpdateResponse(
        id=ticket_id_snapshot,
        status=ticket.status.value,
        updated_at=ticket.updated_at,
    )


# ---------------------------------------------------------------------------
# GET /users
# ---------------------------------------------------------------------------

@router.get(
    "/users",
    response_model=list[UserResponse],
    dependencies=[Depends(get_current_admin)],
)
def get_users(role: Optional[str] = None, db: Session = Depends(get_db)):
    """
    Fetch users from the User table.
    Optional query parameter 'role' filters by 'student' or 'staff'.
    Returns users ordered by created_at DESC.
    Each user includes a `departments` list (empty for students).
    """
    query = db.query(User)

    if role:
        try:
            role_enum = UserRole(role.lower())
            query = query.filter(User.role == role_enum)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid role. Must be one of: {', '.join([r.value for r in UserRole])}",
            )

    users = query.order_by(User.created_at.desc()).all()
    return [_user_response(u, db) for u in users]


# ---------------------------------------------------------------------------
# POST /users
# ---------------------------------------------------------------------------

class AdminUserCreateRequest(BaseModel):
    name: str
    email: str
    password: str
    role: str
    department_id: Optional[int] = None
    telegram_id: Optional[str] = None  # Telegram chat_id for bot-user linkage

class AdminUserResponse(BaseModel):
    id: int
    name: str
    email: str
    role: str
    department_id: Optional[int] = None
    telegram_id: Optional[str] = None
    avatar_url: Optional[str] = None
    phone: Optional[str] = None
    job_title: Optional[str] = None
    last_login: Optional[datetime] = None
    notifications_enabled: bool = True
    created_at: Optional[datetime] = None
    departments: List[str] = []

    class Config:
        from_attributes = True

@router.post(
    "/users",
    response_model=AdminUserResponse,
)
def create_admin_user(
    request: AdminUserCreateRequest,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin)
):
    """
    Create a new Admin/Staff account for the web dashboard.
    Only users with 'admin' role can hit this endpoint.
    """
    if current_admin.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Yalnızca yöneticiler yeni kullanıcı ekleyebilir."
        )
        
    # Check if duplicate email exists
    existing = db.query(AdminUser).filter(AdminUser.email == request.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu e-posta adresi zaten kayıtlı."
        )
        
    if len(request.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Şifre en az 6 karakter olmalıdır."
        )
        
    from app.core.security import hash_password
    
    # role normalization
    role = request.role.lower()
    if role not in ["admin", "staff"]:
        role = "staff"
        
    # Validate telegram_id uniqueness if provided
    tg_id = request.telegram_id.strip() if request.telegram_id and request.telegram_id.strip() else None
    if tg_id:
        existing_tg = db.query(AdminUser).filter(AdminUser.telegram_id == tg_id).first()
        if existing_tg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Bu Telegram ID zaten başka bir hesaba kayıtlı."
            )

    new_user = AdminUser(
        name=request.name,
        email=request.email,
        hashed_password=hash_password(request.password),
        role=role,
        department_id=request.department_id,
        telegram_id=tg_id,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    return new_user


# ---------------------------------------------------------------------------
# POST /users/staff
# ---------------------------------------------------------------------------

@router.post(
    "/users/staff",
    response_model=UserResponse,
    dependencies=[Depends(_require_admin)],
)
def create_or_upgrade_staff(request: StaffCreateRequest, db: Session = Depends(get_db)):
    """
    Create a new staff member or upgrade an existing user to staff.
    Accepts `departments` — a list of {department_id, priority} to assign.
    """
    from app.models.associations import user_department_link

    # Verify all requested departments exist
    dept_ids = [d.department_id for d in (request.departments or [])]
    if dept_ids:
        found = db.query(Department).filter(Department.id.in_(dept_ids)).count()
        if found != len(dept_ids):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="One or more departments not found.")

    existing_user = db.query(User).filter(User.telegram_chat_id == request.telegram_chat_id).first()

    if existing_user:
        existing_user.role = UserRole.STAFF
        existing_user.display_name = request.display_name
        db.commit()
        user_id = existing_user.id
    else:
        new_staff = User(
            telegram_chat_id=request.telegram_chat_id,
            display_name=request.display_name,
            role=UserRole.STAFF,
        )
        db.add(new_staff)
        db.commit()
        db.refresh(new_staff)
        user_id = new_staff.id

    # Update M2M assignments
    db.execute(user_department_link.delete().where(user_department_link.c.user_id == user_id))
    for d_assign in (request.departments or []):
        db.execute(user_department_link.insert().values(
            user_id=user_id,
            department_id=d_assign.department_id,
            department_priority=d_assign.priority
        ))
    db.commit()

    user = db.query(User).filter(User.id == user_id).first()
    return _user_response(user, db)


# ---------------------------------------------------------------------------
# PUT /users/staff/{user_id}
# ---------------------------------------------------------------------------

@router.put(
    "/users/staff/{user_id}",
    response_model=UserResponse,
    dependencies=[Depends(_require_admin)],
)
def update_staff(user_id: int, request: StaffUpdateRequest, db: Session = Depends(get_db)):
    """
    Update an existing staff member's name, department assignments, or role.
    `departments`: if provided (even as []), replaces all current assignments.
                      If omitted (None), department assignments are left unchanged.
    """
    from app.models.associations import user_department_link
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with id {user_id} not found.",
        )

    if request.display_name is not None:
        user.display_name = request.display_name

    # departments = None → don't touch assignments
    # departments = []   → unassign all
    # departments = [{...}] → replace with these
    if request.departments is not None:
        dept_ids = [d.department_id for d in request.departments]
        if dept_ids:
            found = db.query(Department).filter(Department.id.in_(dept_ids)).count()
            if found != len(dept_ids):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="One or more departments not found.")
        
        db.execute(user_department_link.delete().where(user_department_link.c.user_id == user.id))
        for d_assign in request.departments:
            db.execute(user_department_link.insert().values(
                user_id=user.id,
                department_id=d_assign.department_id,
                department_priority=d_assign.priority
            ))

    if request.role is not None:
        try:
            user.role = UserRole(request.role.lower())
            # If demoted to student, clear all department assignments
            if user.role == UserRole.STUDENT:
                db.execute(user_department_link.delete().where(user_department_link.c.user_id == user.id))
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid role. Must be one of: {', '.join([r.value for r in UserRole])}",
            )

    db.commit()
    db.refresh(user)
    return _user_response(user, db)


# ---------------------------------------------------------------------------
# POST /users/staff/{user_id}/make-student
# ---------------------------------------------------------------------------

@router.post(
    "/users/staff/{user_id}/make-student",
    dependencies=[Depends(_require_admin)],
)
def make_student(user_id: int, db: Session = Depends(get_db)):
    """
    Demote a staff member to student:
    1. Sets User.role to student.
    2. Clears all department assignments from user_department_link.
    3. Permanently deletes the corresponding web admin dashboard account from admin_users.
    """
    from app.models.associations import user_department_link
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with id {user_id} not found.",
        )

    # IMPORTANT: resolve the AdminUser BEFORE changing the role.
    # _resolve_admin_user() returns None when user.role != STAFF, so the
    # lookup must happen while the user is still flagged as staff.
    admin_user = _resolve_admin_user(user, db)

    # 1. Update role to student
    user.role = UserRole.STUDENT

    # 2. Clear department assignments
    db.execute(user_department_link.delete().where(user_department_link.c.user_id == user.id))

    # 3. Permanently delete web admin account (if one exists)
    if admin_user:
        db.delete(admin_user)

    db.commit()
    return {"message": "Personel başarıyla öğrenciye dönüştürüldü ve yetkileri silindi."}


# ---------------------------------------------------------------------------
# PATCH /users/{user_id}/role
# ---------------------------------------------------------------------------

@router.patch(
    "/users/{user_id}/role",
    response_model=UserResponse,
    dependencies=[Depends(get_current_admin)],
)
def update_user_web_role(
    user_id: int,
    payload: WebRoleUpdateRequest,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),
):
    """
    Promote a staff member to an admin, or demote an admin to staff on the web panel.
    """
    bot_user = db.query(User).filter(User.id == user_id).first()
    if not bot_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )
    
    admin = _resolve_admin_user(bot_user, db)
    if not admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This user does not have a web admin dashboard account to change their role.",
        )
        
    if current_admin.id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Self-lockout prevention: You cannot change your own role.",
        )
        
    requested_role = payload.role.lower()
    if requested_role not in ["admin", "staff"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid role. Must be 'admin' or 'staff'.",
        )
        
    admin.role = requested_role
    db.commit()
    db.refresh(bot_user)
    return _user_response(bot_user, db)


# ---------------------------------------------------------------------------
# PUT /admin/users/{user_id}/email
# ---------------------------------------------------------------------------

@router.put(
    "/admin/users/{user_id}/email",
    response_model=UserResponse,
    dependencies=[Depends(get_current_admin)],
)
def update_user_email(
    user_id: int,
    payload: UserEmailUpdateRequest,
    db: Session = Depends(get_db),
):
    """
    Allow an Admin to edit a staff member's email address,
    setting is_verified to False and sending a new verification email.
    """
    bot_user = db.query(User).filter(User.id == user_id).first()
    if not bot_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )
        
    admin = _resolve_admin_user(bot_user, db)
    if not admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This user does not have a web admin dashboard account to change their email.",
        )
        
    new_email = payload.email.strip().lower()
    if not new_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="E-posta adresi boş olamaz.",
        )
        
    if admin.email.lower() != new_email:
        # Check if the new email is already in use by another AdminUser
        exists = db.query(AdminUser).filter(
            func.lower(AdminUser.email) == new_email,
            AdminUser.id != admin.id
        ).first()
        if exists:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Bu e-posta adresi zaten başka bir kullanıcı tarafından kullanılıyor.",
            )

        admin.email = new_email
        admin.is_verified = False
        db.commit()

    db.refresh(bot_user)
    return _user_response(bot_user, db)


# ---------------------------------------------------------------------------
# POST /admin/users/{user_id}/resend-verification
# ---------------------------------------------------------------------------

@router.post(
    "/admin/users/{user_id}/resend-verification",
    dependencies=[Depends(get_current_admin)],
)
def resend_verification_email(
    user_id: int,
    db: Session = Depends(get_db),
):
    """Resend a verification email to a staff member's registered email address."""
    from datetime import timedelta
    from app.routers.auth import create_access_token
    from app.services.email import send_verification_email

    bot_user = db.query(User).filter(User.id == user_id).first()
    if not bot_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    admin = _resolve_admin_user(bot_user, db)
    if not admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu kullanıcının bir web paneli hesabı yok.",
        )

    if admin.is_verified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu kullanıcının e-posta adresi zaten doğrulanmış.",
        )

    token = create_access_token(
        data={"sub": str(admin.id), "email": admin.email, "type": "verification"},
        expires_delta=timedelta(hours=24),
    )
    try:
        send_verification_email(admin.email, token)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"E-posta gönderilirken hata oluştu: {e}",
        )

    return {"message": f"Doğrulama e-postası {admin.email} adresine gönderildi."}


# ---------------------------------------------------------------------------
# PUT /users/{user_id}
# ---------------------------------------------------------------------------

@router.put(
    "/users/{user_id}",
    response_model=UserResponse,
    dependencies=[Depends(_require_admin)],
)
def update_user(user_id: int, request: UserUpdateRequest, db: Session = Depends(get_db)):
    """
    Update an existing user's display name, role, or department assignments.
    """
    from app.models.associations import user_department_link
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with id {user_id} not found.",
        )

    if request.display_name is not None:
        user.display_name = request.display_name

    if request.role is not None:
        try:
            user.role = UserRole(request.role.lower())
            # If demoted to student, clear all department assignments
            if user.role == UserRole.STUDENT:
                db.execute(user_department_link.delete().where(user_department_link.c.user_id == user.id))
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid role. Must be one of: {', '.join([r.value for r in UserRole])}",
            )

    if request.department_ids is not None:
        if request.department_ids:
            found = db.query(Department).filter(Department.id.in_(request.department_ids)).count()
            if found != len(request.department_ids):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="One or more departments not found."
                )
        
        # Get old department IDs
        old_dept_ids = {row.department_id for row in db.execute(
            user_department_link.select().where(user_department_link.c.user_id == user.id)
        ).fetchall()}
        
        new_dept_ids = set(request.department_ids)
        
        # Departments to remove
        for dept_id in (old_dept_ids - new_dept_ids):
            # Shift remaining ranks down in the removed department before deleting
            link = db.execute(
                user_department_link.select().where(
                    user_department_link.c.user_id == user.id,
                    user_department_link.c.department_id == dept_id
                )
            ).first()
            if link:
                removed_order = getattr(link, 'priority_order', 1)
                db.execute(user_department_link.delete().where(
                    user_department_link.c.user_id == user.id,
                    user_department_link.c.department_id == dept_id
                ))
                db.execute(
                    user_department_link.update()
                    .where(
                        user_department_link.c.department_id == dept_id,
                        user_department_link.c.priority_order > removed_order
                    )
                    .values(priority_order=user_department_link.c.priority_order - 1)
                )

        # Departments to add
        for dept_id in (new_dept_ids - old_dept_ids):
            max_order = db.query(func.max(user_department_link.c.priority_order))\
                .filter(user_department_link.c.department_id == dept_id).scalar()
            next_order = (max_order or 0) + 1
            db.execute(user_department_link.insert().values(
                user_id=user.id,
                department_id=dept_id,
                priority_order=next_order,
                department_priority=1
            ))

    db.commit()
    db.refresh(user)
    return _user_response(user, db)


# ---------------------------------------------------------------------------
# DELETE /users/{user_id}
# ---------------------------------------------------------------------------

@router.delete(
    "/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(_require_admin)],
)
def delete_user(user_id: int, db: Session = Depends(get_db)):
    """
    Permanently delete a user (student or staff) from the database.
    The user_department_link rows are removed automatically via CASCADE.
    """
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with id {user_id} not found.",
        )

    # Delete all messages from this user
    db.query(Message).filter(Message.sender_id == user_id).delete()

    # Delete all tickets where user is the student
    db.query(Ticket).filter(Ticket.student_id == user_id).delete()

    # Delete the user (link table rows cascade automatically)
    db.delete(user)
    db.commit()

    return None


# ---------------------------------------------------------------------------
# PUT /users/{user_id}/toggle-ban
# ---------------------------------------------------------------------------

@router.put(
    "/users/{user_id}/toggle-ban",
    response_model=UserResponse,
    dependencies=[Depends(_require_admin)],
)
def toggle_user_ban(user_id: int, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with id {user_id} not found.",
        )

    user.is_banned = not user.is_banned
    db.commit()
    db.refresh(user)
    return _user_response(user, db)


# ---------------------------------------------------------------------------
# GET /weekly-ticket-flow
# ---------------------------------------------------------------------------

class DayTicketFlow(BaseModel):
    day: str
    date: str
    open: int
    closed: int


@router.get(
    "/weekly-ticket-flow",
    response_model=list[DayTicketFlow],
    dependencies=[Depends(get_current_admin)],
)
def get_weekly_ticket_flow(db: Session = Depends(get_db)):
    from datetime import timedelta

    day_names = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]
    seven_days_ago = datetime.utcnow() - timedelta(days=7)
    tickets = db.query(Ticket).filter(Ticket.created_at >= seven_days_ago).all()

    daily_data = {i: {"open": 0, "closed": 0} for i in range(7)}
    for ticket in tickets:
        day_of_week = ticket.created_at.weekday()
        if ticket.status == TicketStatus.OPEN:
            daily_data[day_of_week]["open"] += 1
        elif ticket.status == TicketStatus.CLOSED:
            daily_data[day_of_week]["closed"] += 1

    result = []
    today = datetime.utcnow()
    for i in range(7):
        date = today - timedelta(days=6 - i)
        day_of_week = date.weekday()
        result.append(DayTicketFlow(
            day=day_names[day_of_week],
            date=date.strftime("%d/%m"),
            open=daily_data[day_of_week]["open"],
            closed=daily_data[day_of_week]["closed"],
        ))

    return result


# ---------------------------------------------------------------------------
# GET /department-distribution
# ---------------------------------------------------------------------------

class DepartmentTicketCount(BaseModel):
    name: str
    value: int


class DepartmentResponse(BaseModel):
    id: int
    name: str
    color: str
    openTickets: int
    staff: Optional[str]
    assignedDate: Optional[str]
    department_id: Optional[int] = None


@router.get(
    "/department-distribution",
    response_model=list[DepartmentTicketCount],
    dependencies=[Depends(get_current_admin)],
)
def get_department_distribution(db: Session = Depends(get_db)):
    """
    Return ticket distribution by department for the past 7 days.
    Uses Ticket.department_id — the department the ticket was explicitly routed to.
    """
    from datetime import timedelta

    seven_days_ago = datetime.utcnow() - timedelta(days=7)

    departments = db.query(Department).all()
    result = []

    for dept in departments:
        count = (
            db.query(func.count(Ticket.id))
            .filter(
                Ticket.department_id == dept.id,
                Ticket.created_at >= seven_days_ago,
            )
            .scalar()
        ) or 0

        if count > 0:
            result.append(DepartmentTicketCount(name=dept.name, value=count))

    result.sort(key=lambda x: x.value, reverse=True)
    return result


# ---------------------------------------------------------------------------
# GET /alerts  — AdminAlert records produced by Rule C
# ---------------------------------------------------------------------------

class AlertResponse(BaseModel):
    id: int
    ticket_id: Optional[int]
    department_id: Optional[int]
    department_name: Optional[str]
    message_snippet: str
    ignored_by_staff: List[str]
    is_read: bool
    created_at: datetime

    class Config:
        from_attributes = True


@router.get(
    "/alerts",
    response_model=list[AlertResponse],
)
def get_alerts(db: Session = Depends(get_db), current_admin: AdminUser = Depends(get_current_admin)):
    """
    Return filtered AdminAlert records ordered by most recent first, limit to 20.
    - Admins see everything.
    - Staff see ONLY "New Ticket / New Message" (ignored_by_staff is empty '[]' or '')
      and ONLY in their assigned departments.
    """
    if current_admin.role == "admin":
        alerts = (
            db.query(AdminAlert)
            .order_by(AdminAlert.created_at.desc())
            .limit(20)
            .all()
        )
    else:
        # Resolve staff assigned departments
        dept_ids = []
        bot_staff = _resolve_bot_staff(current_admin, db)
        if bot_staff:
            dept_ids = [dept.id for dept in bot_staff.departments]
        if current_admin.department_id and current_admin.department_id not in dept_ids:
            dept_ids.append(current_admin.department_id)

        if not dept_ids:
            alerts = []
        else:
            alerts = (
                db.query(AdminAlert)
                .filter(
                    AdminAlert.department_id.in_(dept_ids),
                    (AdminAlert.ignored_by_staff == "[]") | (AdminAlert.ignored_by_staff == "")
                )
                .order_by(AdminAlert.created_at.desc())
                .limit(20)
                .all()
            )

    result = []
    for alert in alerts:
        dept_name: Optional[str] = None
        if alert.department:
            dept_name = alert.department.name

        result.append(AlertResponse(
            id=alert.id,
            ticket_id=alert.ticket_id,
            department_id=alert.department_id,
            department_name=dept_name,
            message_snippet=alert.message_snippet,
            ignored_by_staff=alert.get_ignored_staff_list(),
            is_read=alert.is_read,
            created_at=alert.created_at,
        ))

    return result


@router.put(
    "/alerts/{alert_id}/read",
    response_model=AlertResponse,
)
def mark_alert_read(
    alert_id: int, 
    db: Session = Depends(get_db), 
    current_admin: AdminUser = Depends(get_current_admin)
):
    """Mark a specific alert as read."""
    alert = db.query(AdminAlert).filter(AdminAlert.id == alert_id).first()
    if not alert:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert not found."
        )

    # Permissions check
    if current_admin.role != "admin":
        dept_ids = []
        bot_staff = _resolve_bot_staff(current_admin, db)
        if bot_staff:
            dept_ids = [dept.id for dept in bot_staff.departments]
        if current_admin.department_id and current_admin.department_id not in dept_ids:
            dept_ids.append(current_admin.department_id)

        # Staff can only read "New Ticket / New Message" in their departments
        is_escalation = len(alert.get_ignored_staff_list()) > 0
        if is_escalation or alert.department_id not in dept_ids:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to access this notification."
            )

    alert.is_read = True
    db.commit()
    db.refresh(alert)

    dept_name: Optional[str] = None
    if alert.department:
        dept_name = alert.department.name

    return AlertResponse(
        id=alert.id,
        ticket_id=alert.ticket_id,
        department_id=alert.department_id,
        department_name=dept_name,
        message_snippet=alert.message_snippet,
        ignored_by_staff=alert.get_ignored_staff_list(),
        is_read=alert.is_read,
        created_at=alert.created_at,
    )


@router.put(
    "/alerts/mark-all-read",
)
def mark_all_alerts_read(
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin)
):
    """Mark all unread alerts as read."""
    if current_admin.role == "admin":
        db.query(AdminAlert).filter(AdminAlert.is_read == False).update({AdminAlert.is_read: True})
    else:
        dept_ids = []
        bot_staff = _resolve_bot_staff(current_admin, db)
        if bot_staff:
            dept_ids = [dept.id for dept in bot_staff.departments]
        if current_admin.department_id and current_admin.department_id not in dept_ids:
            dept_ids.append(current_admin.department_id)

        db.query(AdminAlert).filter(
            AdminAlert.is_read == False,
            AdminAlert.department_id.in_(dept_ids),
            (AdminAlert.ignored_by_staff == "[]") | (AdminAlert.ignored_by_staff == "")
        ).update({AdminAlert.is_read: True}, synchronize_session=False)

    db.commit()
    return {"message": "All alerts marked as read successfully."}


@router.get(
    "/tickets/{ticket_id}",
    response_model=TicketRow,
    dependencies=[Depends(get_current_admin)],
)
def get_single_ticket(ticket_id: int, db: Session = Depends(get_db)):
    """Fetch metadata for a single ticket by its ID."""
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ticket not found."
        )
    return TicketRow(
        id=ticket.id,
        subject=ticket.subject,
        status=ticket.status.value,
        created_at=ticket.created_at,
        student_display_name=ticket.student.display_name if ticket.student else None,
        rating=ticket.rating,
        rating_comment=ticket.rating_comment,
        closed_at=ticket.updated_at if ticket.status == TicketStatus.CLOSED else None,
    )

