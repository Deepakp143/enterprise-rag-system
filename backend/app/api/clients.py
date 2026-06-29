"""
api/clients.py
───────────────
Full CRUD endpoints for Client management.
All operations are forcefully scoped to the authenticated user's tenant_id —
no other tenant's clients are ever visible or modifiable.

Routes:
  • POST   /api/clients/          – Create a new client
  • GET    /api/clients/          – List all clients for this tenant (paginated)
  • GET    /api/clients/{id}      – Retrieve a single client
  • PATCH  /api/clients/{id}      – Partial update of a client
  • DELETE /api/clients/{id}      – Soft-delete (sets is_active=False)
  • DELETE /api/clients/{id}/hard – Hard delete + purge all vector data
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.relational import Client, Document, User, get_db
from app.db.vector import delete_collection

router = APIRouter(prefix="/api/clients", tags=["Clients"])


# ── Pydantic Schemas ──────────────────────────────────────────────────────────

class ClientCreate(BaseModel):
    full_name: str
    email: EmailStr
    phone: Optional[str] = None
    company: Optional[str] = None
    notes: Optional[str] = None


class ClientUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    company: Optional[str] = None
    notes: Optional[str] = None
    is_active: Optional[bool] = None


class ClientOut(BaseModel):
    id: int
    tenant_id: int
    full_name: str
    email: str
    phone: Optional[str]
    company: Optional[str]
    notes: Optional[str]
    is_active: bool
    document_count: int = 0

    class Config:
        from_attributes = True


class PaginatedClients(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[ClientOut]


# ── Helper ────────────────────────────────────────────────────────────────────

async def _get_client_or_404(
    client_id: int, tenant_id: int, db: AsyncSession
) -> Client:
    result = await db.execute(
        select(Client).where(Client.id == client_id, Client.tenant_id == tenant_id)
    )
    client = result.scalar_one_or_none()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client {client_id} not found in your organisation.",
        )
    return client


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post(
    "/",
    response_model=ClientOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new client",
)
async def create_client(
    payload: ClientCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ["admin", "manager"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only admins and managers can create clients.")
    client = Client(tenant_id=current_user.tenant_id, **payload.model_dump())
    db.add(client)
    await db.flush()
    await db.refresh(client)
    return ClientOut(**client.__dict__, document_count=0)


@router.get(
    "/",
    response_model=PaginatedClients,
    summary="List all clients (paginated, tenant-scoped)",
)
async def list_clients(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, description="Search by name, email, or company"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    base_query = select(Client).where(Client.tenant_id == current_user.tenant_id)

    if search:
        like = f"%{search}%"
        base_query = base_query.where(
            Client.full_name.ilike(like)
            | Client.email.ilike(like)
            | Client.company.ilike(like)
        )

    total_result = await db.execute(
        select(func.count()).select_from(base_query.subquery())
    )
    total = total_result.scalar_one()

    clients_result = await db.execute(
        base_query.offset((page - 1) * page_size).limit(page_size)
    )
    clients = clients_result.scalars().all()

    # Fetch document counts in a single query
    client_ids = [c.id for c in clients]
    counts: dict[int, int] = {}
    if client_ids:
        count_rows = await db.execute(
            select(Document.client_id, func.count(Document.id))
            .where(Document.client_id.in_(client_ids))
            .group_by(Document.client_id)
        )
        counts = {row[0]: row[1] for row in count_rows}

    items = [
        ClientOut(**c.__dict__, document_count=counts.get(c.id, 0)) for c in clients
    ]
    return PaginatedClients(total=total, page=page, page_size=page_size, items=items)


@router.get(
    "/{client_id}",
    response_model=ClientOut,
    summary="Get a single client by ID",
)
async def get_client(
    client_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    client = await _get_client_or_404(client_id, current_user.tenant_id, db)
    count_result = await db.execute(
        select(func.count(Document.id)).where(Document.client_id == client_id)
    )
    doc_count = count_result.scalar_one()
    return ClientOut(**client.__dict__, document_count=doc_count)


@router.patch(
    "/{client_id}",
    response_model=ClientOut,
    summary="Partially update a client",
)
async def update_client(
    client_id: int,
    payload: ClientUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ["admin", "manager"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only admins and managers can update clients.")
    client = await _get_client_or_404(client_id, current_user.tenant_id, db)

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(client, field, value)

    await db.flush()
    await db.refresh(client)

    count_result = await db.execute(
        select(func.count(Document.id)).where(Document.client_id == client_id)
    )
    doc_count = count_result.scalar_one()
    return ClientOut(**client.__dict__, document_count=doc_count)


@router.delete(
    "/{client_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft-delete a client (sets is_active=False)",
)
async def soft_delete_client(
    client_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ["admin", "manager"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only admins and managers can delete clients.")
    client = await _get_client_or_404(client_id, current_user.tenant_id, db)
    client.is_active = False
    await db.flush()


@router.delete(
    "/{client_id}/hard",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Hard-delete a client and purge all vector data",
)
async def hard_delete_client(
    client_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ["admin", "manager"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only admins and managers can permanently delete clients.")
    client = await _get_client_or_404(client_id, current_user.tenant_id, db)
    # Purge entire ChromaDB collection for this client
    delete_collection(current_user.tenant_id, client_id)
    await db.delete(client)
    await db.flush()
