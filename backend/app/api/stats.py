from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from datetime import datetime, timedelta, timezone
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.relational import Client, Document, User, QueryLog, get_db

router = APIRouter(prefix="/api/stats", tags=["Dashboard Statistics"])

@router.get("/overview")
async def get_overview_stats(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Returns dashboard overview metrics scoped to the current user's tenant.
    """
    tenant_id = current_user.tenant_id

    # 1. Total Clients
    clients_count = await db.scalar(
        select(func.count(Client.id)).where(Client.tenant_id == tenant_id)
    )

    # 2. Documents Ingested (completed status only)
    docs_count = await db.scalar(
        select(func.count(Document.id)).where(
            Document.tenant_id == tenant_id,
            Document.status == "completed"
        )
    )

    # 3. AI Queries Run
    queries_count = await db.scalar(
        select(func.count(QueryLog.id)).where(QueryLog.tenant_id == tenant_id)
    )

    # 4. Active Users in this Tenant (Excluding the current user/broker)
    users_count = await db.scalar(
        select(func.count(User.id)).where(
            User.tenant_id == tenant_id,
            User.is_active == True,
            User.id != current_user.id
        )
    )

    return {
        "total_clients": clients_count or 0,
        "documents_ingested": docs_count or 0,
        "queries_run": queries_count or 0,
        "active_users": users_count or 0,
    }

@router.get("/chart")
async def get_chart_stats(
    weeks_ago: int = 0,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Returns query volume for a 7 day period."""
    tenant_id = current_user.tenant_id
    
    # Generate the 7 days
    now = datetime.now(timezone.utc)
    end_date = now - timedelta(days=weeks_ago * 7)
    
    date_labels = [(end_date - timedelta(days=i)).strftime("%a") for i in range(6, -1, -1)]
    date_dates = [(end_date - timedelta(days=i)).date() for i in range(6, -1, -1)]
    
    start_date = end_date - timedelta(days=7)
    
    query = select(QueryLog.created_at).where(
        QueryLog.tenant_id == tenant_id,
        QueryLog.created_at > start_date,
        QueryLog.created_at <= end_date
    )
    
    # Needs to be executed as scalars to get the datetimes directly
    result = await db.scalars(query)
    all_dates = result.all()
    
    counts = {d: 0 for d in date_dates}
    for dt in all_dates:
        # Convert UTC datetime to date
        d = dt.date()
        if d in counts:
            counts[d] += 1
            
    chart_data = [{"name": date_labels[i], "queries": counts[date_dates[i]]} for i in range(7)]
    
    return chart_data
