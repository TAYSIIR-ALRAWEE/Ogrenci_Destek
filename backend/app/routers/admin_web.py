"""
routers/admin_web.py

Read-only REST API endpoints for the React Admin Web Panel.
All endpoints are protected by a simple token header (MVP).
This file is completely isolated from telegram_webhook.py.
"""

from datetime import datetime, timezone
from typing import Optional, List

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.message import Message, MessageDirection
from app.models.ticket import Ticket, TicketStatus
from app.models.user import User, UserRole
from app.models.department import Department
from app.models.admin_alert import AdminAlert

router = APIRouter(prefix="/api/v1/web-admin", tags=["Web Admin"])

# ---------------------------------------------------------------------------
# Simple token security dependency (replace with JWT in production)
# ---------------------------------------------------------------------------

ADMIN_TOKEN = "my-secret-admin-token"


def verify_admin_token(x_admin_token: str = Header(...)):
    if x_admin_token != ADMIN_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing admin token.",
        )


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

class StatsResponse(BaseModel):
    total_students: int
    total_staff: int
    open_tickets: int
    closed_tickets: int


class TicketRow(BaseModel):
    id: int
    subject: Optional[str]
    status: str
    created_at: datetime
    student_display_name: Optional[str]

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

    class Config:
        from_attributes = True


class StaffCreateRequest(BaseModel):
    telegram_chat_id: int
    display_name: str
    departments: List[DepartmentAssignment] = []


class StaffUpdateRequest(BaseModel):
    display_name: Optional[str] = None
    departments: Optional[List[DepartmentAssignment]] = None  # None = don't change; [] = unassign all
    role: Optional[str] = None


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
# Helper: build a UserResponse from a User ORM object
# ---------------------------------------------------------------------------

def _user_response(user: User, db: Session) -> UserResponse:
    return UserResponse(
        id=user.id,
        telegram_chat_id=user.telegram_chat_id,
        display_name=user.display_name,
        role=user.role.value,
        departments=_user_dept_list(user, db),
        is_banned=user.is_banned,
        created_at=user.created_at,
    )


# ---------------------------------------------------------------------------
# GET /stats
# ---------------------------------------------------------------------------

@router.get(
    "/stats",
    response_model=StatsResponse,
    dependencies=[Depends(verify_admin_token)],
)
def get_stats(db: Session = Depends(get_db)):
    total_students = db.query(User).filter(User.role == UserRole.STUDENT).count()
    total_staff    = db.query(User).filter(User.role == UserRole.STAFF).count()
    open_tickets   = db.query(Ticket).filter(Ticket.status == TicketStatus.OPEN).count()
    closed_tickets = db.query(Ticket).filter(Ticket.status == TicketStatus.CLOSED).count()

    return StatsResponse(
        total_students=total_students,
        total_staff=total_staff,
        open_tickets=open_tickets,
        closed_tickets=closed_tickets,
    )


# ---------------------------------------------------------------------------
# GET /tickets
# ---------------------------------------------------------------------------

@router.get(
    "/tickets",
    response_model=list[TicketRow],
    dependencies=[Depends(verify_admin_token)],
)
def get_tickets(db: Session = Depends(get_db)):
    rows = (
        db.query(Ticket)
        .join(User, Ticket.student_id == User.id)
        .order_by(Ticket.created_at.desc())
        .limit(50)
        .all()
    )

    return [
        TicketRow(
            id=ticket.id,
            subject=ticket.subject,
            status=ticket.status.value,
            created_at=ticket.created_at,
            student_display_name=ticket.student.display_name if ticket.student else None,
        )
        for ticket in rows
    ]


# ---------------------------------------------------------------------------
# GET /tickets/{ticket_id}/messages
# ---------------------------------------------------------------------------

@router.get(
    "/tickets/{ticket_id}/messages",
    response_model=list[MessageResponse],
    dependencies=[Depends(verify_admin_token)],
)
def get_ticket_messages(ticket_id: int, db: Session = Depends(get_db)):
    messages = (
        db.query(Message)
        .filter(Message.ticket_id == ticket_id)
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
    dependencies=[Depends(verify_admin_token)],
)
def close_ticket(ticket_id: int, db: Session = Depends(get_db)):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()

    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ticket with id {ticket_id} not found.",
        )

    ticket.status = TicketStatus.CLOSED
    ticket.updated_at = datetime.utcnow()
    db.commit()

    return TicketUpdateResponse(
        id=ticket.id,
        status=ticket.status.value,
        updated_at=ticket.updated_at,
    )


# ---------------------------------------------------------------------------
# GET /users
# ---------------------------------------------------------------------------

@router.get(
    "/users",
    response_model=list[UserResponse],
    dependencies=[Depends(verify_admin_token)],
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
# POST /users/staff
# ---------------------------------------------------------------------------

@router.post(
    "/users/staff",
    response_model=UserResponse,
    dependencies=[Depends(verify_admin_token)],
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
    dependencies=[Depends(verify_admin_token)],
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
# DELETE /users/{user_id}
# ---------------------------------------------------------------------------

@router.delete(
    "/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_admin_token)],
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
    dependencies=[Depends(verify_admin_token)],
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
    dependencies=[Depends(verify_admin_token)],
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
    dependencies=[Depends(verify_admin_token)],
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
    dependencies=[Depends(verify_admin_token)],
)
def get_alerts(db: Session = Depends(get_db)):
    """
    Return all AdminAlert records (Rule C output) ordered by most recent first, limit to 20.
    Each record describes a ticket that was ignored by every staff member in its department.
    """
    alerts = (
        db.query(AdminAlert)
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
    dependencies=[Depends(verify_admin_token)],
)
def mark_alert_read(alert_id: int, db: Session = Depends(get_db)):
    """Mark a specific alert as read."""
    alert = db.query(AdminAlert).filter(AdminAlert.id == alert_id).first()
    if not alert:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert not found."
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
    dependencies=[Depends(verify_admin_token)],
)
def mark_all_alerts_read(db: Session = Depends(get_db)):
    """Mark all unread alerts as read."""
    db.query(AdminAlert).filter(AdminAlert.is_read == False).update({AdminAlert.is_read: True})
    db.commit()
    return {"message": "All alerts marked as read successfully."}


@router.get(
    "/tickets/{ticket_id}",
    response_model=TicketRow,
    dependencies=[Depends(verify_admin_token)],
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
    )

