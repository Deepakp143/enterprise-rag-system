"""
core/security.py
─────────────────
Responsibilities:
  1. Password hashing/verification via Passlib + Bcrypt.
  2. JWT creation & decoding (python-jose).
  3. Custom Regex PII Masking Engine — strips SSNs, emails, and
     password-like strings BEFORE text is embedded or stored.
  4. FastAPI dependency `get_current_user` — validates Bearer token
     on every protected route.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.relational import get_db, User

# ── Password Hashing ──────────────────────────────────────────────────────────

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(plain: str) -> str:
    return pwd_context.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


# ── JWT ───────────────────────────────────────────────────────────────────────

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


class TokenData(BaseModel):
    user_id: int
    tenant_id: int
    email: str


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.jwt_access_token_expire_minutes)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> TokenData:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(
            token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm]
        )
        user_id: int = payload.get("sub")
        tenant_id: int = payload.get("tenant_id")
        email: str = payload.get("email")
        if user_id is None or tenant_id is None:
            raise credentials_exception
        return TokenData(user_id=int(user_id), tenant_id=int(tenant_id), email=email)
    except JWTError:
        raise credentials_exception


# ── FastAPI Dependency — Authenticated Current User ───────────────────────────

async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    from sqlalchemy import select

    token_data = decode_token(token)
    result = await db.execute(select(User).where(User.id == token_data.user_id))
    user = result.scalar_one_or_none()
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or deactivated.",
        )
    return user


# ── PII Masking Engine ────────────────────────────────────────────────────────

# Compiled once at import time for performance across thousands of documents.
_PII_PATTERNS: list[tuple[re.Pattern, str]] = [
    # Social Security Numbers  e.g. 123-45-6789 | 123 45 6789 | 123456789
    (
        re.compile(r"\b(?!000|666|9\d{2})\d{3}[-\s]?\d{2}[-\s]?\d{4}\b"),
        "[SSN-REDACTED]",
    ),
    # Email addresses  e.g. user@domain.com
    (
        re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b"),
        "[EMAIL-REDACTED]",
    ),
    # Password-like patterns  e.g. password: MyP@ss123
    (
        re.compile(
            r"(?i)\b(?:password|passwd|pwd|secret|token|api[_\-]?key)\s*[:=]\s*\S+",
        ),
        "[CREDENTIAL-REDACTED]",
    ),
    # Credit card numbers  e.g. 4111 1111 1111 1111
    (
        re.compile(r"\b(?:\d{4}[-\s]?){3}\d{4}\b"),
        "[CARD-REDACTED]",
    ),
    # Phone numbers  e.g. +1 (800) 555-1234 | 800-555-1234
    (
        re.compile(
            r"\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b"
        ),
        "[PHONE-REDACTED]",
    ),
]


def mask_pii(text: str) -> str:
    """
    Intercepts raw document text and redacts all identified PII categories
    before the data is chunked or embedded into ChromaDB.

    Returns the sanitised string. All replacements are idempotent —
    calling twice produces the same result.
    """
    for pattern, replacement in _PII_PATTERNS:
        text = pattern.sub(replacement, text)
    return text


def mask_pii_in_chunks(chunks: list[str]) -> list[str]:
    """Convenience wrapper that applies mask_pii to a list of text chunks."""
    return [mask_pii(chunk) for chunk in chunks]
