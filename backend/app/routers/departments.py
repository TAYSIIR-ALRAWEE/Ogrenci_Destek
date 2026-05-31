"""
routers/departments.py

CRUD endpoints for Department management via the Admin Web Panel.
Updated for Many-to-Many staff ↔ department relationship.
"""

from typing import Optional, List, Union
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import func

from app.core.database import get_db
from app.models.user import User, UserRole
from app.models.ticket import Ticket, TicketStatus
from app.models.department import Department
from app.models.associations import user_department_link
from app.models.message import Message, MessageDirection
from app.models.admin_user import AdminUser
from app.routers.auth import get_current_admin
# Import admin-only guard (defined in admin_web to avoid circular imports at module level;
# imported lazily where needed inside handlers)
from app.routers.admin_web import _require_admin


router = APIRouter(prefix="/api/v1/web-admin", tags=["Departments"])


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class StaffResponse(BaseModel):
    """Simplified staff member response for nested inclusion in departments"""
    id: int
    display_name: Optional[str]
    telegram_chat_id: int
    priority: int = 1

    class Config:
        from_attributes = True


class TicketRow(BaseModel):
    id: int
    subject: Optional[str]
    status: str
    created_at: str
    student_display_name: Optional[str]

    class Config:
        from_attributes = True


class DepartmentCreate(BaseModel):
    name: str
    description: Optional[str] = None
    escalation_timeout: int = 20

    class Config:
        str_strip_whitespace = True


class DepartmentUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    escalation_timeout: Optional[int] = None
    # staff_id kept for backward compat with the assign-staff endpoint
    staff_id: Optional[int] = None

    class Config:
        str_strip_whitespace = True


class AssignStaffRequest(BaseModel):
    staff_id: Optional[int] = None  # None = unassign this staff member


class StaffPerformance(BaseModel):
    """Per-staff average response time for a specific department, free of cross-dept leakage."""
    staff_id: int
    display_name: Optional[str]
    avg_response_time_minutes: float
    total_intervals_counted: int


class DepartmentResponse(BaseModel):
    id: int
    name: str
    description: Optional[str]
    escalation_timeout: int
    # M2M: a department now has a LIST of staff members
    staff: Optional[StaffResponse] = None        # kept for backward compat (first staff)
    staff_list: List[StaffResponse] = []         # full list
    staff_count: int = 0
    total_tickets_count: int = 0
    open_tickets_count: int = 0
    avg_response_time: Union[float, int, str] = 0.0
    # Per-staff breakdown: isolated to this department's tickets only.
    # A staff member's replies in other departments never appear here.
    staff_performance: List[StaffPerformance] = []
    recent_tickets: List[TicketRow] = []
    created_at: str

    class Config:
        from_attributes = True


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _assign_staff_to_dept(db: Session, staff_id: int, dept_id: int):
    from app.models.associations import user_department_link
    
    # Check if already linked
    existing = db.execute(
        user_department_link.select().where(
            user_department_link.c.user_id == staff_id,
            user_department_link.c.department_id == dept_id
        )
    ).first()
    
    if not existing:
        max_order = db.query(func.max(user_department_link.c.priority_order))\
            .filter(user_department_link.c.department_id == dept_id).scalar()
        next_order = (max_order or 0) + 1
        
        db.execute(
            user_department_link.insert().values(
                user_id=staff_id,
                department_id=dept_id,
                priority_order=next_order,
                department_priority=1
            )
        )
        db.commit()

def _unassign_staff_from_dept(db: Session, staff_id: int, dept_id: int):
    from app.models.associations import user_department_link
    
    link = db.execute(
        user_department_link.select().where(
            user_department_link.c.user_id == staff_id,
            user_department_link.c.department_id == dept_id
        )
    ).first()
    
    if link:
        removed_order = getattr(link, 'priority_order', 1)
        # Delete link
        db.execute(
            user_department_link.delete().where(
                user_department_link.c.user_id == staff_id,
                user_department_link.c.department_id == dept_id
            )
        )
        # Shift remaining ranks down to close the gap
        db.execute(
            user_department_link.update()
            .where(
                user_department_link.c.department_id == dept_id,
                user_department_link.c.priority_order > removed_order
            )
            .values(priority_order=user_department_link.c.priority_order - 1)
        )
        db.commit()

def _get_staff_for_dept(db: Session, dept: Department) -> List[StaffResponse]:
    """Return StaffResponse objects for all STAFF users in this department, sorted by priority_order."""
    from app.models.associations import user_department_link
    
    links = db.query(user_department_link).filter(user_department_link.c.department_id == dept.id).order_by(user_department_link.c.priority_order).all()
    
    # Ensure priority_order is gap-free and starts at 1
    priority_map = {}
    needs_update = False
    for idx, link in enumerate(links, start=1):
        priority_map[link.user_id] = idx
        if getattr(link, 'priority_order', 1) != idx:
            needs_update = True
            db.execute(
                user_department_link.update()
                .where(
                    user_department_link.c.user_id == link.user_id,
                    user_department_link.c.department_id == dept.id
                )
                .values(priority_order=idx)
            )
    
    if needs_update:
        db.commit()

    staff_list = [
        StaffResponse(
            id=s.id, 
            display_name=s.display_name, 
            telegram_chat_id=s.telegram_chat_id,
            priority=priority_map.get(s.id, 1)
        )
        for s in dept.staff_members
        if s.role == UserRole.STAFF
    ]
    
    staff_list.sort(key=lambda s: s.priority)
    return staff_list


def _count_tickets_for_dept(db: Session, dept_id: int, open_only: bool = False) -> int:
    """
    Count tickets explicitly routed to this department.
    open_only=True counts OPEN + IN_PROGRESS (i.e. any non-closed active ticket).
    """
    q = db.query(func.count(Ticket.id)).filter(Ticket.department_id == dept_id)
    if open_only:
        q = q.filter(Ticket.status.in_([TicketStatus.OPEN, TicketStatus.IN_PROGRESS]))
    return q.scalar() or 0


def _all_tickets_for_dept(db: Session, dept_id: int) -> List[TicketRow]:
    """
    Return ALL tickets for this department ordered newest first.
    No row limit — the UI should display every ticket.
    """
    rows = (
        db.query(Ticket)
        .filter(Ticket.department_id == dept_id)
        .order_by(Ticket.created_at.desc())
        .all()
    )
    return [
        TicketRow(
            id=t.id,
            subject=t.subject,
            status=t.status.value,          # sends "open" / "in_progress" / "closed"
            created_at=t.created_at.isoformat(),
            student_display_name=t.student.display_name if t.student else None,
        )
        for t in rows
    ]


def _calc_dept_response_stats(
    db: Session,
    dept_id: int,
) -> tuple[float, "list[StaffPerformance]"]:
    """
    Context-aware average response time calculation for a specific department.

    Strict isolation rules (no cross-department leakage):
      1. Only tickets explicitly routed to `dept_id` (Ticket.department_id == dept_id) are examined.
      2. For each ticket, we walk its chronologically-ordered messages looking for
         consecutive ESCALATED_TO_STAFF → STAFF_TO_STUDENT pairs.
      3. An interval is counted **only when**:
           - ticket.department_id == dept_id  (redundant guard — belt-and-suspenders)
           - next_message.sender_id == ticket.assigned_staff_id
         This means a staff member who is also assigned to another department cannot
         contaminate this department's metrics with replies made under a different ticket.
      4. Results are accumulated per (staff_id, dept_id) so we can return both a
         department-level average AND a per-staff breakdown in one pass.

    Returns:
        (dept_avg_minutes, [StaffPerformance, ...])
        dept_avg is 0.0 when no valid intervals exist.
    """
    # Fetch only tickets routed to this department — this is the primary isolation boundary.
    tickets = (
        db.query(Ticket)
        .filter(Ticket.department_id == dept_id)
        .all()
    )
    if not tickets:
        return 0.0, []

    # Accumulate per-staff: {staff_id: {"name": str, "total_mins": float, "count": int}}
    per_staff: dict[int, dict] = {}

    for ticket in tickets:
        # Belt-and-suspenders: skip tickets not belonging to this dept
        if ticket.department_id != dept_id:
            continue

        # Fetch all messages for this ticket in chronological order
        messages = (
            db.query(Message)
            .filter(Message.ticket_id == ticket.id)
            .order_by(Message.created_at.asc())
            .all()
        )

        # Slide through looking for ESCALATED_TO_STAFF → STAFF_TO_STUDENT pairs
        for i, student_msg in enumerate(messages):
            # Only count intervals that start with an escalated (forwarded) student message
            if student_msg.direction != MessageDirection.ESCALATED_TO_STAFF:
                continue

            # At this point student_msg.direction == ESCALATED_TO_STAFF
            # Find the immediately following STAFF_TO_STUDENT reply
            for next_msg in messages[i + 1:]:
                if next_msg.direction == MessageDirection.STAFF_TO_STUDENT:
                    # --- Strict validation ---
                    # Guard 1: ticket belongs to target department (always true here, but explicit)
                    # Guard 2: the replying staff IS the ticket's assigned staff
                    if (
                        ticket.department_id == dept_id
                        and next_msg.sender_id == ticket.assigned_staff_id
                        and ticket.assigned_staff_id is not None
                    ):
                        reply_time = (
                            next_msg.created_at - student_msg.created_at
                        ).total_seconds() / 60.0

                        sid = ticket.assigned_staff_id
                        if sid not in per_staff:
                            # Resolve display name lazily — only once per staff member
                            staff_user = db.query(User).filter(User.id == sid).first()
                            per_staff[sid] = {
                                "name": staff_user.display_name if staff_user else None,
                                "total_mins": 0.0,
                                "count": 0,
                            }
                        per_staff[sid]["total_mins"] += reply_time
                        per_staff[sid]["count"] += 1

                    # Stop scanning for a reply to THIS student message regardless
                    # (we only count the first valid staff reply to each student message)
                    break
                elif next_msg.direction == MessageDirection.ESCALATED_TO_STAFF:
                    # Another escalated student message before any staff reply → reset trigger
                    break

    # Build per-staff list
    staff_performance: list[StaffPerformance] = []
    total_all_mins = 0.0
    total_all_count = 0

    for sid, data in per_staff.items():
        if data["count"] > 0:
            staff_avg = round(data["total_mins"] / data["count"], 1)
            staff_performance.append(
                StaffPerformance(
                    staff_id=sid,
                    display_name=data["name"],
                    avg_response_time_minutes=staff_avg,
                    total_intervals_counted=data["count"],
                )
            )
            total_all_mins += data["total_mins"]
            total_all_count += data["count"]

    # Sort by best (fastest) response time ascending
    staff_performance.sort(key=lambda x: x.avg_response_time_minutes)

    dept_avg = (
        round(total_all_mins / total_all_count, 1) if total_all_count > 0 else 0.0
    )
    return dept_avg, staff_performance


def _build_dept_response(db: Session, dept: Department) -> DepartmentResponse:
    staff_list = _get_staff_for_dept(db, dept)
    dept_avg, staff_performance = _calc_dept_response_stats(db, dept.id)
    return DepartmentResponse(
        id=dept.id,
        name=dept.name,
        description=dept.description,
        escalation_timeout=dept.escalation_timeout,
        staff=staff_list[0] if staff_list else None,  # backward compat
        staff_list=staff_list,
        staff_count=len(staff_list),
        total_tickets_count=_count_tickets_for_dept(db, dept.id),
        open_tickets_count=_count_tickets_for_dept(db, dept.id, open_only=True),
        avg_response_time=dept_avg,
        staff_performance=staff_performance,
        recent_tickets=_all_tickets_for_dept(db, dept.id),
        created_at=dept.created_at.isoformat(),
    )



# ---------------------------------------------------------------------------
# GET /departments
# ---------------------------------------------------------------------------

@router.get(
    "/departments",
    response_model=List[DepartmentResponse],
)
def get_all_departments(
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),
):
    """Fetch departments with nested staff list and ticket counts.
    
    - Admins: see ALL departments.
    - Staff: see ONLY departments they are assigned to.
    """
    if current_admin.role == "admin":
        departments = (
            db.query(Department)
            .options(selectinload(Department.staff_members))
            .order_by(Department.created_at.desc())
            .all()
        )
        return [_build_dept_response(db, dept) for dept in departments]

    # --- Staff role: strict data isolation ---
    # Lazy import to avoid circular dependency
    from app.routers.admin_web import _resolve_bot_staff

    bot_staff = _resolve_bot_staff(current_admin, db)
    dept_ids: list[int] = []
    if bot_staff:
        dept_ids = [dept.id for dept in bot_staff.departments]
    # Also include legacy department_id from AdminUser if present
    if current_admin.department_id and current_admin.department_id not in dept_ids:
        dept_ids.append(current_admin.department_id)

    if not dept_ids:
        return []

    departments = (
        db.query(Department)
        .options(selectinload(Department.staff_members))
        .filter(Department.id.in_(dept_ids))
        .order_by(Department.created_at.desc())
        .all()
    )
    return [_build_dept_response(db, dept) for dept in departments]


# ---------------------------------------------------------------------------
# POST /departments
# ---------------------------------------------------------------------------

@router.post(
    "/departments",
    response_model=DepartmentResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(_require_admin)],
)
def create_department(request: DepartmentCreate, db: Session = Depends(get_db)):
    existing = db.query(Department).filter(Department.name.ilike(request.name)).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Department '{request.name}' already exists.",
        )

    new_dept = Department(
        name=request.name.strip(), 
        description=request.description,
        escalation_timeout=request.escalation_timeout
    )
    db.add(new_dept)
    db.commit()
    db.refresh(new_dept)

    return DepartmentResponse(
        id=new_dept.id,
        name=new_dept.name,
        description=new_dept.description,
        escalation_timeout=new_dept.escalation_timeout,
        staff=None,
        staff_list=[],
        staff_count=0,
        open_tickets_count=0,
        created_at=new_dept.created_at.isoformat(),
    )


# ---------------------------------------------------------------------------
# PUT /departments/{department_id}
# ---------------------------------------------------------------------------

@router.put(
    "/departments/{department_id}",
    response_model=DepartmentResponse,
    dependencies=[Depends(_require_admin)],
)
def update_department(
    department_id: int,
    request: DepartmentUpdate,
    db: Session = Depends(get_db),
):
    """
    Update a department's name/description and optionally assign a single staff member
    (kept for backward compatibility with the frontend Departments tab edit modal).
    Use PUT /users/staff/{id} with department_ids to do full M2M management.
    """
    dept = db.query(Department).filter(Department.id == department_id).first()
    if not dept:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Department with id {department_id} not found.")

    if request.name and request.name.strip() != dept.name:
        existing = db.query(Department).filter(
            Department.name.ilike(request.name),
            Department.id != department_id,
        ).first()
        if existing:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                                detail=f"Department '{request.name}' already exists.")
        dept.name = request.name.strip()

    if request.description is not None:
        dept.description = request.description

    if request.escalation_timeout is not None:
        dept.escalation_timeout = request.escalation_timeout

    # staff_id: optional single-staff assignment via link table
    if request.staff_id is not None:
        if request.staff_id > 0:
            staff = db.query(User).filter(User.id == request.staff_id).first()
            if not staff:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                    detail=f"User with id {request.staff_id} not found.")
            if staff.role != UserRole.STAFF:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                                    detail=f"User {staff.id} is not a staff member.")
            _assign_staff_to_dept(db, staff.id, dept.id)
        else:
            # staff_id <= 0: unassign ALL staff from this department
            for s in list(dept.staff_members):
                _unassign_staff_from_dept(db, s.id, dept.id)

    db.commit()

    dept = (
        db.query(Department)
        .options(selectinload(Department.staff_members))
        .filter(Department.id == department_id)
        .first()
    )
    return _build_dept_response(db, dept)


# ---------------------------------------------------------------------------
# PUT /departments/{department_id}/assign-staff
# ---------------------------------------------------------------------------

@router.put(
    "/departments/{department_id}/assign-staff",
    response_model=DepartmentResponse,
    dependencies=[Depends(_require_admin)],
)
def assign_staff(
    department_id: int,
    request: AssignStaffRequest,
    db: Session = Depends(get_db),
):
    """
    Toggle a single staff member's assignment to a department.
    If staff_id is None, unassigns all staff from this department.
    """
    dept = db.query(Department).filter(Department.id == department_id).first()
    if not dept:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Department with id {department_id} not found.")

    if request.staff_id is None:
        # Unassign everyone from this department
        for s in list(dept.staff_members):
            _unassign_staff_from_dept(db, s.id, dept.id)
    else:
        staff = db.query(User).filter(User.id == request.staff_id).first()
        if not staff:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"User with id {request.staff_id} not found.")
        if staff.role != UserRole.STAFF:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                                detail=f"User {staff.id} is not a staff member.")
        _assign_staff_to_dept(db, staff.id, dept.id)

    dept = (
        db.query(Department)
        .options(selectinload(Department.staff_members))
        .filter(Department.id == department_id)
        .first()
    )
    return _build_dept_response(db, dept)


# ---------------------------------------------------------------------------
# DELETE /departments/{department_id}
# ---------------------------------------------------------------------------

@router.delete(
    "/departments/{department_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(_require_admin)],
)
def delete_department(department_id: int, db: Session = Depends(get_db)):
    """
    Delete a department. Blocked if any staff members are still assigned to it.
    Link table rows are deleted automatically via CASCADE.
    """
    dept = db.query(Department).options(selectinload(Department.staff_members)).filter(
        Department.id == department_id
    ).first()

    if not dept:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Department with id {department_id} not found.")

    staff_count = sum(1 for s in dept.staff_members if s.role == UserRole.STAFF)
    if staff_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete department '{dept.name}' — it has {staff_count} staff member(s). "
                   "Please reassign staff before deleting.",
        )

    db.delete(dept)
    db.commit()
    return None


# ---------------------------------------------------------------------------
# PUT /departments/{dept_id}/staff/{user_id}/reorder
# ---------------------------------------------------------------------------

@router.put(
    "/departments/{dept_id}/staff/{user_id}/reorder",
    response_model=DepartmentResponse,
    dependencies=[Depends(_require_admin)],
)
def reorder_staff(
    dept_id: int,
    user_id: int,
    direction: str,
    db: Session = Depends(get_db),
):
    """
    Swap priority_order with the adjacent staff member inside this department.
    direction can be 'up' or 'down'.
    """
    from app.models.associations import user_department_link
    
    dept = db.query(Department).filter(Department.id == dept_id).first()
    if not dept:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found")
        
    # Get all current links ordered by priority_order
    links = db.query(user_department_link).filter(user_department_link.c.department_id == dept_id).order_by(user_department_link.c.priority_order).all()
    
    # Find current user link index
    target_idx = -1
    for idx, l in enumerate(links):
        if l.user_id == user_id:
            target_idx = idx
            break
            
    if target_idx == -1:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Staff member not assigned to this department")
        
    # Determine the swap partner index
    swap_idx = -1
    if direction == "up" and target_idx > 0:
        swap_idx = target_idx - 1
    elif direction == "down" and target_idx < len(links) - 1:
        swap_idx = target_idx + 1
        
    if swap_idx != -1:
        # Securely swap the priority_orders
        link_target = links[target_idx]
        link_swap = links[swap_idx]
        
        # Temp update using specific ID matching to swap successfully
        db.execute(
            user_department_link.update()
            .where(
                user_department_link.c.user_id == link_target.user_id,
                user_department_link.c.department_id == dept_id
            )
            .values(priority_order=link_swap.priority_order)
        )
        
        db.execute(
            user_department_link.update()
            .where(
                user_department_link.c.user_id == link_swap.user_id,
                user_department_link.c.department_id == dept_id
            )
            .values(priority_order=link_target.priority_order)
        )
        db.commit()
        
    # Return refreshed department response
    dept = (
        db.query(Department)
        .options(selectinload(Department.staff_members))
        .filter(Department.id == dept_id)
        .first()
    )
    return _build_dept_response(db, dept)
