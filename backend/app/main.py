"""
app/main.py
────────────
FastAPI application entry point.

Responsibilities:
  • Create the FastAPI app instance with full OpenAPI metadata.
  • Configure CORS to accept requests from the Next.js frontend.
  • Include all API routers.
  • Run database table creation on startup.
  • Expose a health-check endpoint at GET /health.
  • Bootstrap a default demo tenant + admin user if the DB is empty.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api import auth, clients, ingest, chat, stats, team

from app.core.config import settings
from app.db.relational import AsyncSessionLocal, Tenant, User, init_db
from app.core.security import hash_password

# ── Routers ───────────────────────────────────────────────────────────────────
from app.api.auth import router as auth_router
from app.api.clients import router as clients_router
from app.api.ingest import router as ingest_router
from app.api.chat import router as chat_router

logging.basicConfig(
    level=logging.DEBUG if settings.debug else logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s: %(message)s",
)
log = logging.getLogger(__name__)

# ── Application Factory ───────────────────────────────────────────────────────

app = FastAPI(
    title="Enterprise RAG System API",
    description=(
        "Multi-tenant Client Operations Dashboard with Advanced RAG Pipeline. "
        "Powered by FastAPI, ChromaDB, HuggingFace Embeddings, and ChatGroq/Gemini."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

# ── CORS ──────────────────────────────────────────────────────────────────────

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────────────────

app.include_router(auth_router)
app.include_router(clients_router)
app.include_router(ingest_router)
app.include_router(chat.router)
app.include_router(stats.router)
app.include_router(team.router)


# ── Startup ───────────────────────────────────────────────────────────────────

@app.on_event("startup")
async def on_startup():
    log.info("⚙️  Initialising database tables…")
    await init_db()
    log.info("✅  Database ready.")
    await _seed_demo_data()
    log.info("🚀  Enterprise RAG System is live at http://%s:%s", settings.app_host, settings.app_port)


async def _seed_demo_data():
    """
    Creates a demo tenant + admin user on first run so the frontend has
    something to log in with immediately.
    Credentials:
      Email:    admin@demo.com
      Password: Admin@1234
    """
    from sqlalchemy import select

    async with AsyncSessionLocal() as db:
        existing = (await db.execute(select(Tenant).where(Tenant.slug == "demo"))).scalar_one_or_none()
        if existing:
            return  # already seeded

        tenant = Tenant(name="Demo Organisation", slug="demo")
        db.add(tenant)
        await db.flush()

        user = User(
            tenant_id=tenant.id,
            email="admin@demo.com",
            hashed_password=hash_password("Admin@1234"),
            full_name="Demo Admin",
            role="admin",
        )
        db.add(user)
        await db.commit()
        log.info("🌱  Demo tenant seeded. Login: admin@demo.com / Admin@1234")


# ── Health Check ──────────────────────────────────────────────────────────────

@app.get("/health", tags=["System"])
async def health_check():
    return {
        "status": "ok",
        "env": settings.app_env,
        "primary_llm": settings.primary_llm,
        "embedding_model": settings.embedding_model_name,
    }


# ── Dev Entrypoint ────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=settings.app_host,
        port=settings.app_port,
        reload=settings.debug,
        log_level="debug" if settings.debug else "info",
    )
