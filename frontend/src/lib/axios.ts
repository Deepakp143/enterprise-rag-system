/**
 * lib/axios.ts
 * ─────────────
 * Axios singleton with:
 *  • Base URL pointing to the FastAPI backend.
 *  • Request interceptor that automatically attaches the JWT Bearer token
 *    stored in localStorage on every outgoing request.
 *  • Response interceptor that redirects to /login on 401 responses.
 */

import axios from "axios";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000",
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 60000, // 60s — allow time for first embedding model load
});

// ── Request Interceptor — attach JWT ─────────────────────────────────────────
api.interceptors.request.use(
  (config) => {
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("access_token");
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ── Response Interceptor — handle auth errors ─────────────────────────────────
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && typeof window !== "undefined") {
      localStorage.removeItem("access_token");
      localStorage.removeItem("user");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export default api;

// ── Typed API helpers ─────────────────────────────────────────────────────────

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user_id: number;
  tenant_id: number;
  full_name: string;
  email: string;
  role: string;
}

export interface Client {
  id: number;
  tenant_id: number;
  full_name: string;
  email: string;
  phone: string | null;
  company: string | null;
  notes: string | null;
  is_active: boolean;
  document_count: number;
}

export interface Document {
  id: number;
  client_id: number;
  file_name: string;
  file_type: string;
  total_pages: number;
  total_chunks: number;
  status: "pending" | "processing" | "completed" | "failed";
  error_message: string | null;
  uploaded_by_name?: string;
}

export interface CitationCard {
  file_name: string;
  page_number: number;
  snippet: string;
  chunk_index: number;
  chunk_size: number;
  relevance_score: number;
}

export interface ChatResponse {
  answer: string;
  citations: CitationCard[];
  model_used: string;
  retrieval_count: number;
}

// ── API Functions ─────────────────────────────────────────────────────────────

export const authApi = {
  login: (email: string, password: string) => {
    const form = new FormData();
    form.append("username", email);
    form.append("password", password);
    return api.post<TokenResponse>("/api/auth/login", form, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
  },
  register: (data: {
    tenant_name: string;
    tenant_slug: string;
    full_name: string;
    email: string;
    password: string;
  }) => api.post<TokenResponse>("/api/auth/register", data),
  me: () => api.get("/api/auth/me"),
};

export const clientsApi = {
  list: (page = 1, pageSize = 20, search = "") =>
    api.get("/api/clients/", { params: { page, page_size: pageSize, search } }),
  get: (id: number) => api.get(`/api/clients/${id}`),
  create: (data: Partial<Client>) => api.post("/api/clients/", data),
  update: (id: number, data: Partial<Client>) => api.patch(`/api/clients/${id}`, data),
  softDelete: (id: number) => api.delete(`/api/clients/${id}`),
  hardDelete: (id: number) => api.delete(`/api/clients/${id}/hard`),
};

export const ingestApi = {
  upload: (clientId: number, files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return api.post(`/api/ingest/${clientId}/upload`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  listDocuments: (clientId: number) =>
    api.get<Document[]>(`/api/ingest/${clientId}/documents`),
  deleteDocument: (clientId: number, docId: number) =>
    api.delete(`/api/ingest/${clientId}/documents/${docId}`),
};

export const chatApi = {
  query: (clientId: number, query: string, history: any[] = []) => api.post<ChatResponse>(`/api/chat/${clientId}/query`, { query, history }),
  getSources: (clientId: number) => api.get(`/api/chat/${clientId}/sources`),
};

// ── Stats ──────────────────────────────────────────────────────────
export const statsApi = {
  getOverview: () => api.get("/api/stats/overview"),
  getChart: (weeksAgo: number = 0) => api.get(`/api/stats/chart?weeks_ago=${weeksAgo}`),
};

// ── Team ──────────────────────────────────────────────────────────
export const teamApi = {
  list: () => api.get("/api/team/"),
  invite: (data: { email: string; full_name: string; role: string }) => api.post("/api/team/invite", data),
  toggleStatus: (userId: number, isActive: boolean) => api.patch(`/api/team/${userId}/status`, { is_active: isActive }),
  remove: (userId: number) => api.delete(`/api/team/${userId}`),
};
