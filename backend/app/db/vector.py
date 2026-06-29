"""
db/vector.py
─────────────
Initialises ChromaDB in PERSISTENT LOCAL DISK mode.

Key design decisions:
  • Uses chromadb.PersistentClient — data survives server restarts.
  • One ChromaDB collection per (tenant_id, client_id) pair to provide
    hard isolation between brokers and their customers.
  • Collection names follow the pattern: "t{tenant_id}_c{client_id}"
  • Embeddings use HuggingFaceEmbeddings (all-MiniLM-L6-v2) — 100 % local,
    no API key required, no rate limits on bulk ingestion.
"""

from __future__ import annotations

import json
import hashlib
import chromadb
from chromadb import Collection
from langchain_community.embeddings import HuggingFaceEmbeddings
from flashrank import Ranker, RerankRequest

from app.core.config import settings

# ── Embedding Model (singleton, loaded once on first access) ──────────────────

_embedding_model: HuggingFaceEmbeddings | None = None


def get_embedding_model() -> HuggingFaceEmbeddings:
    """
    Returns the cached HuggingFace embedding model.
    First call downloads the model weights (~90 MB) to the HF cache directory;
    subsequent calls return the in-memory singleton instantly.
    """
    global _embedding_model
    if _embedding_model is None:
        _embedding_model = HuggingFaceEmbeddings(
            model_name=settings.embedding_model_name,
            model_kwargs={"device": "cpu"},
            encode_kwargs={"normalize_embeddings": True},
        )
    return _embedding_model


# ── ChromaDB Persistent Client (singleton) ────────────────────────────────────

_chroma_client: chromadb.PersistentClient | None = None


def get_chroma_client() -> chromadb.PersistentClient:
    """
    Returns the cached ChromaDB PersistentClient.
    Data is stored at CHROMA_PERSIST_PATH on disk.
    """
    global _chroma_client
    if _chroma_client is None:
        _chroma_client = chromadb.PersistentClient(path=settings.chroma_persist_path)
    return _chroma_client


# ── FlashRank Reranker (singleton) ────────────────────────────────────────────

_ranker: Ranker | None = None

def get_ranker() -> Ranker:
    """Returns the cached Flashrank cross-encoder model."""
    global _ranker
    if _ranker is None:
        _ranker = Ranker(model_name="ms-marco-MiniLM-L-12-v2", cache_dir="./flashrank_cache")
    return _ranker


# ── Collection Helpers ────────────────────────────────────────────────────────

def _collection_name(tenant_id: int, client_id: int) -> str:
    """Deterministic collection name encoding both isolation dimensions."""
    return f"t{tenant_id}_c{client_id}"


def get_or_create_collection(tenant_id: int, client_id: int) -> Collection:
    """
    Returns an existing ChromaDB collection or creates a new one.
    Each collection is scoped to a single (tenant, client) pair.
    """
    client = get_chroma_client()
    name = _collection_name(tenant_id, client_id)
    return client.get_or_create_collection(
        name=name,
        metadata={"hnsw:space": "cosine"},  # cosine similarity for semantic search
    )


def delete_collection(tenant_id: int, client_id: int) -> None:
    """Wipes ALL vector data for a given (tenant, client) pair."""
    client = get_chroma_client()
    name = _collection_name(tenant_id, client_id)
    try:
        client.delete_collection(name=name)
    except Exception:
        pass  # collection may not exist; silently ignore


def embed_and_upsert(
    tenant_id: int,
    client_id: int,
    document_id: int,
    chunks: list[str],
    metadatas: list[dict],
) -> int:
    """
    Embeds a list of text chunks (already PII-masked) and upserts them into
    the appropriate ChromaDB collection.

    Returns the number of chunks successfully stored.
    """
    if not chunks:
        return 0

    model = get_embedding_model()
    collection = get_or_create_collection(tenant_id, client_id)

    # Generate embeddings in a single batch call for efficiency
    embeddings = model.embed_documents(chunks)

    # Build unique IDs: doc_{document_id}_chunk_{index}
    ids = [f"doc_{document_id}_chunk_{i}" for i in range(len(chunks))]

    # Enrich metadata with mandatory isolation fields
    enriched_meta = []
    for i, meta in enumerate(metadatas):
        enriched_meta.append(
            {
                **meta,
                "tenant_id": tenant_id,
                "client_id": client_id,
                "document_id": document_id,
                "chunk_index": i,
            }
        )

    collection.upsert(
        ids=ids,
        embeddings=embeddings,
        documents=chunks,
        metadatas=enriched_meta,
    )
    return len(chunks)


def similarity_search(
    tenant_id: int,
    client_id: int,
    query: str,
    top_k: int | None = None,
) -> list[dict]:
    """
    Performs cosine-similarity search strictly within a single (tenant, client)
    collection. Cross-tenant leakage is impossible by design since each
    collection is physically separate.

    Returns a list of result dicts with keys:
      • text       – the retrieved chunk text
      • metadata   – dict (file_name, page_number, chunk_index, …)
      • distance   – float (lower = more similar for cosine)
    """
    k = top_k or settings.rag_top_k
    model = get_embedding_model()
    collection = get_or_create_collection(tenant_id, client_id)

    query_embedding = model.embed_query(query)

    # 1. First Pass: Fast dense retrieval (fetch 10 chunks)
    fetch_k = 10
    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=fetch_k,
        include=["documents", "metadatas", "distances"],
    )

    output: list[dict] = []
    docs = results.get("documents", [[]])[0]
    metas = results.get("metadatas", [[]])[0]
    distances = results.get("distances", [[]])[0]

    for doc, meta, dist in zip(docs, metas, distances):
        output.append({"text": doc, "metadata": meta, "distance": dist})

    # 2. Second Pass: Deep cross-encoder reranking (return top_k, default 2)
    if output:
        ranker = get_ranker()
        passages = [
            {"id": i, "text": chunk["text"], "meta": chunk}
            for i, chunk in enumerate(output)
        ]
        rerank_req = RerankRequest(query=query, passages=passages)
        reranked_results = ranker.rerank(rerank_req)
        
        # Flashrank returns sorted passages
        output = [res["meta"] for res in reranked_results[:k]]

    return output


# ── Semantic Caching ──────────────────────────────────────────────────────────

def get_semantic_cache_collection() -> Collection:
    client = get_chroma_client()
    return client.get_or_create_collection(
        name="semantic_cache",
        metadata={"hnsw:space": "cosine"},
    )

def check_semantic_cache(tenant_id: int, client_id: int, query: str, history: list[dict] = [], threshold: float = 0.05) -> dict | None:
    model = get_embedding_model()
    collection = get_semantic_cache_collection()
    
    # Hash the history so we only get a semantic hit if the history is identical
    history_hash = hashlib.md5(json.dumps(history, sort_keys=True).encode("utf-8")).hexdigest()
    
    query_embedding = model.embed_query(query)
    
    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=1,
        where={"$and": [{"tenant_id": tenant_id}, {"client_id": client_id}, {"history_hash": history_hash}]},
        include=["metadatas", "distances"]
    )
    
    distances = results.get("distances", [[]])[0]
    metas = results.get("metadatas", [[]])[0]
    
    if distances and distances[0] < threshold:
        meta = metas[0]
        return {
            "answer": meta.get("answer"),
            "citations": json.loads(str(meta.get("citations", "[]")))
        }
    return None

def add_to_semantic_cache(tenant_id: int, client_id: int, query: str, answer: str, citations: list, history: list[dict] = []):
    model = get_embedding_model()
    collection = get_semantic_cache_collection()
    query_embedding = model.embed_query(query)
    
    history_hash = hashlib.md5(json.dumps(history, sort_keys=True).encode("utf-8")).hexdigest()
    query_hash = hashlib.sha256(f"{query}_{history_hash}".encode("utf-8")).hexdigest()
    cache_id = f"t{tenant_id}_c{client_id}_{query_hash}"
    
    # Convert CitationCard objects to dicts if needed
    citations_list = [c.model_dump() if hasattr(c, "model_dump") else c for c in citations]
    
    collection.upsert(
        ids=[cache_id],
        embeddings=[query_embedding],
        documents=[query],
        metadatas=[{
            "tenant_id": tenant_id,
            "client_id": client_id,
            "history_hash": history_hash,
            "answer": answer,
            "citations": json.dumps(citations_list)
        }]
    )

def clear_semantic_cache(tenant_id: int, client_id: int):
    collection = get_semantic_cache_collection()
    try:
        collection.delete(where={"$and": [{"tenant_id": tenant_id}, {"client_id": client_id}]})
    except Exception:
        pass
