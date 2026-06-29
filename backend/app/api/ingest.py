"""
api/ingest.py
──────────────
Asynchronous batch document ingestion pipeline.

Supported formats: PDF (text-based + scanned via OCR), TXT, DOCX.

Flow per file:
  1.  Upload handler validates file type/size and creates a Document DB record.
  2.  FastAPI BackgroundTask triggers the processing pipeline asynchronously.
  3.  Pipeline:
      a. Parse text from file (PyMuPDF → fallback PyPDF → OCR for scanned pages).
      b. Split text into overlapping chunks (LangChain RecursiveCharacterTextSplitter).
      c. Mask PII in all chunks (custom Regex engine in core/security.py).
      d. Embed chunks locally via HuggingFaceEmbeddings.
      e. Upsert into the tenant+client-scoped ChromaDB collection.
      f. Update Document.status to "completed" or "failed" in SQLite.

Routes:
  • POST /api/ingest/{client_id}/upload  – batch upload (multipart, up to 20 files)
  • GET  /api/ingest/{client_id}/documents – list all documents for a client
  • DELETE /api/ingest/{client_id}/documents/{doc_id} – delete a document + its vectors
"""

from __future__ import annotations

import io
import os
import tempfile
from pathlib import Path
from typing import List

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    UploadFile,
    status,
)
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import get_current_user, mask_pii_in_chunks
from app.db.relational import Client, Document, User, get_db, AsyncSessionLocal
from app.db.vector import embed_and_upsert

router = APIRouter(prefix="/api/ingest", tags=["Document Ingestion"])

# ── Allowed MIME types ────────────────────────────────────────────────────────

ALLOWED_TYPES = {
    "application/pdf",
    "text/plain",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}
ALLOWED_EXTENSIONS = {".pdf", ".txt", ".docx"}


# ── Pydantic Schemas ──────────────────────────────────────────────────────────

class DocumentOut(BaseModel):
    id: int
    client_id: int
    file_name: str
    file_type: str
    total_pages: int
    total_chunks: int
    status: str
    error_message: str | None
    uploaded_by_name: str | None = None

    class Config:
        from_attributes = True


class UploadResponse(BaseModel):
    queued: list[DocumentOut]
    message: str


# ── Text Extraction Helpers ───────────────────────────────────────────────────

def _extract_text_from_pdf(file_bytes: bytes) -> list[dict]:
    """
    Extracts text page-by-page from a PDF.
    Strategy: PyMuPDF (fastest) → fallback to pypdf → OCR for image-only pages.
    Returns list of {"page": int, "text": str}.
    """
    pages: list[dict] = []

    try:
        import fitz  # PyMuPDF

        doc = fitz.open(stream=file_bytes, filetype="pdf")
        for i, page in enumerate(doc):
            text = page.get_text().strip()
            if not text:
                # Scanned page — render as image and OCR
                try:
                    import pytesseract
                    from PIL import Image

                    pix = page.get_pixmap(dpi=200)
                    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                    text = pytesseract.image_to_string(img).strip()
                except Exception:
                    text = ""
            pages.append({"page": i + 1, "text": text})
        doc.close()
        return pages
    except Exception:
        pass

    # Fallback: pypdf
    try:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(file_bytes))
        for i, page in enumerate(reader.pages):
            text = (page.extract_text() or "").strip()
            pages.append({"page": i + 1, "text": text})
        return pages
    except Exception as e:
        raise RuntimeError(f"PDF extraction failed: {e}") from e


def _extract_text_from_txt(file_bytes: bytes) -> list[dict]:
    text = file_bytes.decode("utf-8", errors="replace")
    return [{"page": 1, "text": text}]


def _extract_text_from_docx(file_bytes: bytes) -> list[dict]:
    try:
        import docx

        with tempfile.NamedTemporaryFile(suffix=".docx", delete=False) as tmp:
            tmp.write(file_bytes)
            tmp_path = tmp.name
        doc = docx.Document(tmp_path)
        os.unlink(tmp_path)
        text = "\n".join([p.text for p in doc.paragraphs])
        return [{"page": 1, "text": text}]
    except Exception as e:
        raise RuntimeError(f"DOCX extraction failed: {e}") from e


def extract_pages(file_bytes: bytes, ext: str) -> list[dict]:
    if ext == ".pdf":
        return _extract_text_from_pdf(file_bytes)
    elif ext == ".txt":
        return _extract_text_from_txt(file_bytes)
    elif ext == ".docx":
        return _extract_text_from_docx(file_bytes)
    else:
        raise ValueError(f"Unsupported file type: {ext}")


# ── Background Processing Pipeline ───────────────────────────────────────────

async def _process_document(
    document_id: int,
    tenant_id: int,
    client_id: int,
    file_bytes: bytes,
    file_name: str,
) -> None:
    """
    Runs asynchronously after the HTTP response is returned.
    Uses a fresh DB session since the request session is already closed.
    """
    from langchain_text_splitters import RecursiveCharacterTextSplitter

    async with AsyncSessionLocal() as db:
        try:
            # Mark as processing
            result = await db.execute(
                select(Document).where(Document.id == document_id)
            )
            doc_record = result.scalar_one()
            doc_record.status = "processing"
            await db.commit()

            ext = Path(file_name).suffix.lower()
            pages = extract_pages(file_bytes, ext)
            total_pages = len(pages)

            # Combine all page text for splitting
            full_text = "\n\n".join(
                f"[Page {p['page']}]\n{p['text']}" for p in pages if p["text"].strip()
            )

            if not full_text.strip():
                raise RuntimeError("No extractable text found in document.")

            # Chunk the text
            splitter = RecursiveCharacterTextSplitter(
                chunk_size=settings.chunk_size,
                chunk_overlap=settings.chunk_overlap,
                separators=["\n\n", "\n", " ", ""],
            )
            raw_chunks = splitter.split_text(full_text)

            # PII masking — happens BEFORE embedding
            clean_chunks = mask_pii_in_chunks(raw_chunks)

            # Build metadata per chunk (used for citation cards in frontend)
            metadatas = []
            for i, chunk in enumerate(clean_chunks):
                # Heuristically detect page number from chunk content
                page_num = 1
                for p in pages:
                    if f"[Page {p['page']}]" in chunk:
                        page_num = p["page"]
                        break
                metadatas.append(
                    {
                        "file_name": file_name,
                        "page_number": page_num,
                        "chunk_index": i,
                        "source": file_name,
                    }
                )

            # Embed + store in ChromaDB
            stored = embed_and_upsert(
                tenant_id=tenant_id,
                client_id=client_id,
                document_id=document_id,
                chunks=clean_chunks,
                metadatas=metadatas,
            )

            # Update SQLite record
            doc_record.status = "completed"
            doc_record.total_pages = total_pages
            doc_record.total_chunks = stored
            await db.commit()

        except Exception as exc:
            async with AsyncSessionLocal() as err_db:
                err_result = await err_db.execute(
                    select(Document).where(Document.id == document_id)
                )
                err_doc = err_result.scalar_one_or_none()
                if err_doc:
                    err_doc.status = "failed"
                    err_doc.error_message = str(exc)[:512]
                    await err_db.commit()


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post(
    "/{client_id}/upload",
    response_model=UploadResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Batch upload documents (PDF / TXT / DOCX) — processed asynchronously",
)
async def upload_documents(
    client_id: int,
    files: List[UploadFile] = File(...),
    background_tasks: BackgroundTasks = BackgroundTasks(),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ["admin", "manager"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only admins and managers can upload documents.")

    # Verify the client belongs to this tenant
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

    queued: list[DocumentOut] = []

    for file in files:
        ext = Path(file.filename or "").suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail=f"'{file.filename}' has unsupported extension. Allowed: {ALLOWED_EXTENSIONS}",
            )

        file_bytes = await file.read()

        if len(file_bytes) > settings.max_upload_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"'{file.filename}' exceeds the {settings.max_upload_size_mb} MB limit.",
            )

        # Create the DB record immediately (status=pending)
        doc_record = Document(
            tenant_id=current_user.tenant_id,
            client_id=client_id,
            file_name=file.filename or "unknown",
            file_type=ext.lstrip("."),
            uploaded_by_name=current_user.full_name,
        )
        db.add(doc_record)
        await db.flush()
        await db.refresh(doc_record)

        # Schedule async processing — returns 202 immediately
        background_tasks.add_task(
            _process_document,
            document_id=doc_record.id,
            tenant_id=current_user.tenant_id,
            client_id=client_id,
            file_bytes=file_bytes,
            file_name=file.filename or "unknown",
        )

        queued.append(DocumentOut.model_validate(doc_record))

    return UploadResponse(
        queued=queued,
        message=f"{len(queued)} file(s) accepted and queued for processing.",
    )


@router.get(
    "/{client_id}/documents",
    response_model=list[DocumentOut],
    summary="List all documents for a client",
)
async def list_documents(
    client_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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

    docs = (
        await db.execute(
            select(Document)
            .where(
                Document.client_id == client_id,
                Document.tenant_id == current_user.tenant_id,
            )
            .order_by(Document.created_at.desc())
        )
    ).scalars().all()
    return [DocumentOut.model_validate(d) for d in docs]


@router.delete(
    "/{client_id}/documents/{doc_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a document record and its vector chunks",
)
async def delete_document(
    client_id: int,
    doc_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ["admin", "manager"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only admins and managers can delete documents.")

    doc = (
        await db.execute(
            select(Document).where(
                Document.id == doc_id,
                Document.client_id == client_id,
                Document.tenant_id == current_user.tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    # Remove vectors from ChromaDB
    from app.db.vector import get_or_create_collection, clear_semantic_cache

    try:
        # 1. Clear semantic cache for this client to prevent outdated answers
        clear_semantic_cache(current_user.tenant_id, client_id)
        
        # 2. Delete all chunks belonging to this document
        collection = get_or_create_collection(current_user.tenant_id, client_id)
        # Delete all chunks belonging to this document
        existing = collection.get(where={"document_id": doc_id})
        if existing and existing.get("ids"):
            collection.delete(ids=existing["ids"])
    except Exception:
        pass  # Don't block DB deletion if vector cleanup fails

    await db.delete(doc)
    await db.flush()
