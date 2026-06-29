# Enterprise RAG System

A multi-tenant Enterprise Retrieval-Augmented Generation (RAG) system designed for financial brokers and organizations to securely upload, manage, and query private PDF documents.

## Key Features
- **Multi-Tenant Architecture:** Total data isolation. Documents and vector embeddings are strictly partitioned by `tenant_id` and `client_id`.
- **Advanced RAG Pipeline:** 
  - **Dense Retrieval:** Fast vector search using local HuggingFace embeddings (`all-MiniLM-L6-v2`) via ChromaDB.
  - **Cross-Encoder Re-ranking:** Deep semantic re-ranking using `FlashRank` to surface the absolute top 2 most relevant chunks.
- **Conversational Memory:** AI understands follow-up questions by analyzing recent chat history.
- **Semantic Caching:** Hashes user queries and history to instantly serve cached answers for repeated questions (<100ms response time).
- **LLM Fallback Mechanism:** Implements a Chain-of-Responsibility pattern to route prompts to Groq (Llama-3.1) with an automatic failover to Google Gemini API for 100% uptime.
- **Role-Based Access Control (RBAC):** Supports 3-tier user roles (Admin, Manager, Viewer). Features secure workspace isolation where non-admins have restricted access to workspace settings and file modifications.
- **Audit & Attribution:** Tracks and displays Document ingestion attribution (who uploaded which file) directly in the UI.

## Tech Stack
- **Frontend:** Next.js (App Router), React, TypeScript, TailwindCSS
- **Backend:** FastAPI, Python, SQLAlchemy, aiosqlite
- **AI/ML:** Langchain, ChromaDB, SentenceTransformers, FlashRank, Groq, Gemini

## Local Setup

### 1. Environment Variables
Create a `.env` file in the `backend/` directory (see `backend/.env.example` for required keys).
You will need a JWT Secret, Groq API Key, and Google API Key.

### 2. Backend (FastAPI)
```bash
cd backend
python -m venv venv
source venv/Scripts/activate  # On Windows: .\venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 3. Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```

## Security & Privacy
This system is designed with enterprise security in mind. Embeddings are generated 100% locally on the CPU so sensitive text is never sent to a third-party embedding provider. Vector collections are physically isolated per client to prevent cross-tenant leakage.
