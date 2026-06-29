"""
api/chat.py
────────────
RAG (Retrieval-Augmented Generation) chat endpoint.

Flow:
  1.  Receive user's query + client_id.
  2.  Embed the query locally (same HuggingFace model used during ingest).
  3.  Retrieve top-K semantically similar chunks from the tenant+client-scoped
      ChromaDB collection.
  4.  Build a structured prompt containing all retrieved context.
  5.  Send prompt to the primary LLM (ChatGroq or Gemini).
      On failure, gracefully fall back to the other provider.
  6.  Return the AI answer + rich citation metadata (file name, page, snippet)
      for rendering in the frontend Source Inspector panel.

Routes:
  • POST /api/chat/{client_id}/query  – single Q&A call (JSON response)
  • GET  /api/chat/{client_id}/history – conversation history (stored in SQLite)
"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import get_current_user
from app.db.relational import Client, User, QueryLog, get_db
from app.db.vector import similarity_search, check_semantic_cache, add_to_semantic_cache

router = APIRouter(prefix="/api/chat", tags=["RAG Chat"])


# ── Pydantic Schemas ──────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    query: str
    history: list[dict] = []
    conversation_id: str | None = None  # optional; for future history tracking


class CitationCard(BaseModel):
    file_name: str
    page_number: int
    snippet: str
    chunk_index: int
    chunk_size: int
    relevance_score: float  # 1 - distance (cosine)


class ChatResponse(BaseModel):
    answer: str
    citations: list[CitationCard]
    model_used: str
    retrieval_count: int


# ── LLM Builder ──────────────────────────────────────────────────────────────

def _build_groq_llm():
    from langchain_groq import ChatGroq

    # llama3-8b-8192 was decommissioned June 2025.
    # Current supported models: llama-3.1-8b-instant | llama-3.3-70b-versatile
    return ChatGroq(
        model="llama-3.1-8b-instant",
        api_key=settings.groq_api_key,
        temperature=0.2,
        max_tokens=2048,
    )


def _build_gemini_llm():
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(
        model="gemini-1.5-flash",
        google_api_key=settings.google_api_key,
        temperature=0.2,
        max_output_tokens=2048,
    )


def get_llm_with_fallback():
    """
    Returns (llm_instance, model_name).
    Tries the primary LLM first; falls back to the other on init failure.
    Validates API keys are present before attempting to build the LLM.
    """
    primary = settings.primary_llm.lower()

    builders = {
        "groq": ("groq / llama-3.1-8b-instant", _build_groq_llm),
        "gemini": ("gemini-1.5-flash", _build_gemini_llm),
    }
    fallback = "gemini" if primary == "groq" else "groq"

    # Skip providers with missing/placeholder API keys only
    def key_is_valid(provider: str) -> bool:
        if provider == "groq":
            k = settings.groq_api_key
            return bool(k) and "REPLACE" not in k and len(k) > 20
        if provider == "gemini":
            k = settings.google_api_key
            return bool(k) and "PASTE" not in k and "REPLACE" not in k and len(k) > 10
        return False

    for key in [primary, fallback]:
        if not key_is_valid(key):
            continue
        try:
            name, builder = builders[key]
            llm = builder()
            return llm, name
        except Exception:
            continue

    raise RuntimeError(
        "All LLM providers failed to initialise. "
        "Check your API keys in backend/.env:\n"
        "  GROQ_API_KEY   → get from https://console.groq.com/keys\n"
        "  GOOGLE_API_KEY → get from https://aistudio.google.com/app/apikey (must start with 'AIza')\n"
        "  PRIMARY_LLM    → set to 'groq' or 'gemini'"
    )


# ── Prompt Template ───────────────────────────────────────────────────────────

def _build_rag_prompt(query: str, history: list[dict], context_chunks: list[dict]) -> str:
    context_text = ""
    for i, chunk in enumerate(context_chunks, start=1):
        meta = chunk["metadata"]
        context_text += (
            f"\n[Source {i}: {meta.get('file_name', 'unknown')} "
            f"— Page {meta.get('page_number', '?')}]\n"
            f"{chunk['text']}\n"
        )

    history_text = ""
    if history:
        history_text = "\n─────────── CHAT HISTORY ───────────\n"
        for msg in history:
            role = "User" if msg.get("role") == "user" else "Assistant"
            history_text += f"{role}: {msg.get('content')}\n\n"
        history_text += "────────────────────────────────────────\n"

    return f"""You are a professional document analyst assistant.
Answer the user's question based SOLELY on the provided document context.
If the answer is not found in the context, say so clearly.
Do NOT fabricate information.
CRITICAL INSTRUCTION: DO NOT include source citations or references (e.g., "[Source 1]") in your text response. Provide ONLY the clean answer text.

─────────── DOCUMENT CONTEXT ───────────
{context_text.strip()}
────────────────────────────────────────
{history_text}
User Question: {query}

Provide a clear, concise, and factual answer based on the context above."""


# ── Endpoint ──────────────────────────────────────────────────────────────────

@router.post(
    "/{client_id}/query",
    response_model=ChatResponse,
    summary="Ask a question about a client's documents (RAG pipeline)",
)
async def rag_query(
    client_id: int,
    request: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not request.query.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Query cannot be empty.",
        )

    # Verify client belongs to tenant
    client = (
        await db.execute(
            select(Client).where(
                Client.id == client_id,
                Client.tenant_id == current_user.tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found.")

    # 0. Check Semantic Cache
    cached_res = check_semantic_cache(
        tenant_id=current_user.tenant_id,
        client_id=client_id,
        query=request.query,
        history=request.history,
    )
    if cached_res:
        # Log the cached query
        log_entry = QueryLog(
            tenant_id=current_user.tenant_id,
            client_id=client_id,
            query_text=request.query,
            model_used="semantic_cache",
        )
        db.add(log_entry)
        
        return ChatResponse(
            answer=cached_res["answer"],
            citations=cached_res["citations"],
            model_used="semantic_cache",
            retrieval_count=len(cached_res["citations"]),
        )

    # 1. Retrieve relevant chunks from ChromaDB (tenant+client scoped)
    retrieved = similarity_search(
        tenant_id=current_user.tenant_id,
        client_id=client_id,
        query=request.query,
        top_k=settings.rag_top_k,
    )

    # Filter out highly irrelevant chunks (distance > 0.70 means relevance < 30%)
    filtered_retrieved = []
    for chunk in retrieved:
        if float(chunk.get("distance", 0)) < 0.70:
            filtered_retrieved.append(chunk)
    
    retrieved = filtered_retrieved

    if not retrieved:
        # Avoid caching greetings as full RAG failures if we can
        answer = "I couldn't find any information in the documents related to your query."
        if request.query.strip().lower() in ["hi", "hello", "hey"]:
            answer = "Hello! I am your AI document analyst. How can I help you with your documents today?"

        return ChatResponse(
            answer=answer,
            citations=[],
            model_used="none",
            retrieval_count=0,
        )

    # 2. Build prompt
    prompt = _build_rag_prompt(request.query, request.history, retrieved)

    # 3. Call LLM with fallback
    try:
        llm, model_name = get_llm_with_fallback()
        response = llm.invoke(prompt)
        answer = response.content if hasattr(response, "content") else str(response)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"LLM inference failed: {str(e)}",
        )

    # 4. Build citation cards
    citations: list[CitationCard] = []
    
    # Check if the LLM explicitly stated it couldn't find the answer
    answer_lower = answer.lower()
    is_rejected = any(
        phrase in answer_lower for phrase in [
            "not found in the context",
            "not found in the provided context",
            "i don't see a question related",
            "does not contain",
            "cannot answer",
            "unable to answer",
            "no information",
            "not mention",
        ]
    )

    if not is_rejected:
        for chunk in retrieved:
            meta = chunk["metadata"]
            relevance = round(1.0 - float(chunk.get("distance", 0)), 4)
            citations.append(
                CitationCard(
                    file_name=meta.get("file_name", "unknown"),
                    page_number=int(meta.get("page_number", 0)),
                    snippet=chunk["text"][:300] + ("…" if len(chunk["text"]) > 300 else ""),
                    chunk_index=int(meta.get("chunk_index", 0)),
                    chunk_size=len(chunk["text"]),
                    relevance_score=relevance,
                )
            )

    # 4.5 Save to Semantic Cache
    add_to_semantic_cache(
        tenant_id=current_user.tenant_id,
        client_id=client_id,
        query=request.query,
        history=request.history,
        answer=answer,
        citations=citations,
    )

    # 5. Log the query
    log_entry = QueryLog(
        tenant_id=current_user.tenant_id,
        client_id=client_id,
        query_text=request.query,
        model_used=model_name,
    )
    db.add(log_entry)
    # The session is committed automatically by the get_db dependency.

    return ChatResponse(
        answer=answer,
        citations=citations,
        model_used=model_name,
        retrieval_count=len(retrieved),
    )


@router.get(
    "/{client_id}/sources",
    summary="Return the list of source documents available for a client",
)
async def list_sources(
    client_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.db.relational import Document

    docs = (
        await db.execute(
            select(Document).where(
                Document.client_id == client_id,
                Document.tenant_id == current_user.tenant_id,
                Document.status == "completed",
            )
        )
    ).scalars().all()

    return [
        {
            "id": d.id,
            "file_name": d.file_name,
            "total_pages": d.total_pages,
            "total_chunks": d.total_chunks,
        }
        for d in docs
    ]
