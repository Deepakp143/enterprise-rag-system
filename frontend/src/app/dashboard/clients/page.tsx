"use client";

import { useEffect, useState, useCallback } from "react";
import { clientsApi, Client } from "@/lib/axios";
import Link from "next/link";
import {
  Plus, Pencil, Trash2, Trash, Search, ChevronLeft, ChevronRight,
  User, Mail, Phone, Building2, FileText, CheckCircle, XCircle, MessageSquare
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { clsx } from "clsx";

/* ── Modal ─────────────────────────────────────────────────────────────────── */
function ClientModal({
  client,
  onClose,
  onSaved,
}: {
  client: Partial<Client> | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    full_name: client?.full_name || "",
    email: client?.email || "",
    phone: client?.phone || "",
    company: client?.company || "",
    notes: client?.notes || "",
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (client?.id) {
        await clientsApi.update(client.id, form);
        toast.success("Client updated successfully.");
      } else {
        await clientsApi.create(form);
        toast.success("Client created successfully.");
      }
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Operation failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="glass-card w-full max-w-lg p-6 animate-slide-up">
        <h2 className="text-xl font-bold text-white mb-6">
          {client?.id ? "Edit Client" : "New Client"}
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          {[
            { label: "Full Name *", key: "full_name", icon: User, type: "text", required: true },
            { label: "Email *", key: "email", icon: Mail, type: "email", required: true },
            { label: "Phone", key: "phone", icon: Phone, type: "tel", required: false },
            { label: "Company", key: "company", icon: Building2, type: "text", required: false },
          ].map((f) => (
            <div key={f.key}>
              <label className="block text-sm font-medium text-gray-300 mb-1.5">{f.label}</label>
              <div className="relative">
                <f.icon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input
                  type={f.type}
                  required={f.required}
                  value={form[f.key as keyof typeof form]}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                  className="input-field pl-10"
                />
              </div>
            </div>
          ))}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">Notes</label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={3}
              className="input-field resize-none"
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1 justify-center">
              Cancel
            </button>
            <button type="submit" disabled={loading} className="btn-primary flex-1 justify-center">
              {loading ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : client?.id ? "Save Changes" : "Create Client"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Main Page ──────────────────────────────────────────────────────────────── */
export default function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [modalClient, setModalClient] = useState<Partial<Client> | null | undefined>(undefined);
  const [user, setUser] = useState<any>(null);
  const PAGE_SIZE = 10;

  useEffect(() => {
    setUser(JSON.parse(localStorage.getItem("user") || "{}"));
  }, []);

  const fetchClients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await clientsApi.list(page, PAGE_SIZE, search);
      setClients(res.data.items);
      setTotal(res.data.total);
    } catch {
      toast.error("Failed to load clients.");
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => { fetchClients(); }, [fetchClients]);

  const handleSoftDelete = async (id: number) => {
    if (!confirm("Soft-delete this client?")) return;
    try {
      await clientsApi.softDelete(id);
      toast.success("Client deactivated.");
      fetchClients();
    } catch { toast.error("Delete failed."); }
  };

  const handleHardDelete = async (id: number) => {
    if (!confirm("PERMANENTLY delete this client and all their documents + vectors?")) return;
    try {
      await clientsApi.hardDelete(id);
      toast.success("Client permanently deleted.");
      fetchClients();
    } catch { toast.error("Delete failed."); }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="p-8 animate-fade-in">
      <Toaster position="top-right" toastOptions={{ style: { background: "#1e2535", color: "#fff", border: "1px solid #2a3349" } }} />

      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-extrabold text-white mb-1">Client Manager</h1>
          <p className="text-gray-400 text-sm">{total} client{total !== 1 ? "s" : ""} in your organisation</p>
        </div>
        {["admin", "manager"].includes(user?.role) && (
          <button id="new-client-btn" onClick={() => setModalClient({})} className="btn-primary">
            <Plus className="w-4 h-4" /> New Client
          </button>
        )}
      </div>

      {/* Search */}
      <div className="relative mb-6">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
        <input
          id="client-search"
          type="text"
          placeholder="Search by name, email, or company…"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="input-field pl-11 max-w-md"
        />
      </div>

      {/* Table */}
      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border">
                {["Client", "Company", "Contact", "Docs", "Status", "Actions"].map((h) => (
                  <th key={h} className="px-4 py-3.5 text-left text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i}>
                    {[...Array(6)].map((_, j) => (
                      <td key={j} className="px-4 py-4">
                        <div className="skeleton h-4 w-full" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-16 text-center text-gray-500">
                    No clients found. Create your first client to get started.
                  </td>
                </tr>
              ) : (
                clients.map((client) => (
                  <tr key={client.id} className="hover:bg-surface-elevated/50 transition-colors group">
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-500 to-blue-500 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                          {client.full_name[0].toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium text-white">{client.full_name}</p>
                          <p className="text-xs text-gray-500">{client.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-gray-300">{client.company || "—"}</td>
                    <td className="px-4 py-4 text-gray-300">{client.phone || "—"}</td>
                    <td className="px-4 py-4">
                      <span className="flex items-center gap-1.5 text-gray-300">
                        <FileText className="w-3.5 h-3.5 text-gray-500" />
                        {client.document_count}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      {client.is_active ? (
                        <span className="badge-completed"><CheckCircle className="w-3 h-3" /> Active</span>
                      ) : (
                        <span className="badge-failed"><XCircle className="w-3 h-3" /> Inactive</span>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/dashboard/chat?clientId=${client.id}`}
                          title="Chat with Client Data"
                          className="p-1.5 rounded-lg text-gray-400 hover:text-violet-400 hover:bg-violet-500/10 transition-all"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </Link>
                        {["admin", "manager"].includes(user?.role) && (
                          <>
                            <button
                              title="Edit"
                              onClick={() => setModalClient(client)}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-brand-400 hover:bg-brand-500/10 transition-all"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              title="Soft Delete"
                              onClick={() => handleSoftDelete(client.id)}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-amber-400 hover:bg-amber-500/10 transition-all"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <button
                              title="Hard Delete"
                              onClick={() => handleHardDelete(client.id)}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 transition-all"
                            >
                              <Trash className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-surface-border">
            <p className="text-sm text-gray-400">
              Page {page} of {totalPages} — {total} total
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="btn-secondary px-3 py-1.5 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="btn-secondary px-3 py-1.5 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal */}
      {modalClient !== undefined && (
        <ClientModal
          client={modalClient}
          onClose={() => setModalClient(undefined)}
          onSaved={fetchClients}
        />
      )}
    </div>
  );
}
