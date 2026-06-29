from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
import secrets
import string

from app.core.security import get_current_user, hash_password
from app.db.relational import User, get_db

router = APIRouter(prefix="/api/team", tags=["Team Management"])

class InviteRequest(BaseModel):
    email: EmailStr
    full_name: str
    role: str = "viewer"

class ToggleStatusRequest(BaseModel):
    is_active: bool

def generate_secure_password(length=12):
    alphabet = string.ascii_letters + string.digits + "!@#$%^&*"
    while True:
        password = ''.join(secrets.choice(alphabet) for i in range(length))
        if (any(c.islower() for c in password)
                and any(c.isupper() for c in password)
                and sum(c.isdigit() for c in password) >= 2):
            break
    return password

@router.get("/")
async def list_team_members(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all users in the current tenant's workspace."""
    users = (
        await db.execute(
            select(User).where(User.tenant_id == current_user.tenant_id)
        )
    ).scalars().all()
    
    return [
        {
            "id": u.id,
            "email": u.email,
            "full_name": u.full_name,
            "role": u.role,
            "is_active": u.is_active,
            "created_at": u.created_at
        }
        for u in users
    ]

@router.post("/invite")
async def invite_team_member(
    request: InviteRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Invite a new team member.
    Generates a secure password and returns it in the response for manual sharing.
    """
    # Only admins can invite
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can invite team members.")
        
    if request.role not in ["admin", "manager", "viewer"]:
        raise HTTPException(status_code=400, detail="Invalid role. Must be admin, manager, or viewer.")
        
    # Check if user already exists across the system
    existing_user = (
        await db.execute(select(User).where(User.email == request.email))
    ).scalar_one_or_none()
    
    if existing_user:
        raise HTTPException(status_code=400, detail="User with this email already exists.")
        
    generated_password = generate_secure_password()
    
    new_user = User(
        tenant_id=current_user.tenant_id,
        email=request.email,
        full_name=request.full_name,
        role=request.role,
        hashed_password=hash_password(generated_password),
        is_active=True
    )
    
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    
    return {
        "message": "Team member invited successfully.",
        "user_id": new_user.id,
        "temporary_password": generated_password
    }

@router.patch("/{user_id}/status")
async def toggle_member_status(
    user_id: int,
    request: ToggleStatusRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Activate or suspend a team member."""
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can manage team members.")
        
    if current_user.id == user_id:
        raise HTTPException(status_code=400, detail="You cannot suspend your own account.")
        
    user = (
        await db.execute(
            select(User).where(User.id == user_id, User.tenant_id == current_user.tenant_id)
        )
    ).scalar_one_or_none()
    
    if not user:
        raise HTTPException(status_code=404, detail="Team member not found.")
        
    user.is_active = request.is_active
    await db.commit()
    
    return {"message": f"User status updated to {'active' if request.is_active else 'suspended'}."}

@router.delete("/{user_id}")
async def delete_team_member(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Permanently delete a team member."""
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can manage team members.")
        
    if current_user.id == user_id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account.")
        
    user = (
        await db.execute(
            select(User).where(User.id == user_id, User.tenant_id == current_user.tenant_id)
        )
    ).scalar_one_or_none()
    
    if not user:
        raise HTTPException(status_code=404, detail="Team member not found.")
        
    await db.delete(user)
    await db.commit()
    
    return {"message": "User permanently deleted."}
