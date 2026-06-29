"use client";

import { useEffect, useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { clientsApi, ingestApi, Client, Document } from "@/lib/axios";
import {
  Upload, FileText, File, Trash2, RefreshCw,
  CheckCircle, Clock, XCircle, Loader2, ChevronDown
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { clsx } from "clsx";

const StatusBadge = ({ status }: { status: Document["status"] }) => {
  const map = {
    completed: { cls: "badge-completed", icon: CheckCircle, label: "Completed" },
    processing: { cls: "badge-processing", icon: Loader2, label: "Processing" },
    pending: { cls: "badge-pending", icon: Clock, label: "Pending" },
    failed: { cls: "badge-failed", icon: XCircle, label: "Failed" },
  };
  const { cls, icon: Icon, label } = map[status] || map.pending;
  return (
    <span className={cls}>
      <Icon className={clsx("w-3 h-3", status === "processing" && "animate-spin")} />
      {label}
    </span>
  );
};

export default function VaultPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [uploading, setUploading] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);

  // Load clients
  useEffect(() => {
    clientsApi.list(1, 100).then((r) => {
      setClients(r.data.items.filter((c: Client) => c.is_active));
    });
  }, []);

  // Load documents when client changes
  const fetchDocs = useCallback(async () => {
    if (!selectedClientId) return;
    setLoadingDocs(true);
    try {
      const res = await ingestApi.listDocuments(selectedClientId);
      setDocuments(res.data);
    } catch {
      toast.error("Failed to load documents.");
    } finally {
      setLoadingDocs(false);
    }
  }, [selectedClientId]);

  useEffect(() => { fetchDocs(); }, [fetchDocs]);

  // Poll for processing documents
  useEffect(() => {
    if (!selectedClientId) return;
    const hasProcessing = documents.some((d) => d.status === "pending" || d.status === "processing");
    if (!hasProcessing) return;
    const timer = setTimeout(fetchDocs, 3000);
    return () => clearTimeout(timer);
  }, [documents, fetchDocs, selectedClientId]);

  // Dropzone
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: {
      "application/pdf": [".pdf"],
      "text/plain": [".txt"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
    },
    onDrop: (accepted) => setQueuedFiles((prev) => [...prev, ...accepted]),
  });

  const handleUpload = async () => {
    if (!selectedClientId) {
      toast.error("Please select a client first.");
      return;
    }
    if (queuedFiles.length === 0) {
      toast.error("No files to upload.");
      return;
    }
    setUploading(true);
    try {
      const res = await ingestApi.upload(selectedClientId, queuedFiles);
      toast.success(`${res.data.queued.length} file(s) queued for processing.`);
      setQueuedFiles([]);
      await fetchDocs();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDoc = async (docId: number) => {
    if (!selectedClientId || !confirm("Delete this document and its vectors?")) return;
    try {
      await ingestApi.deleteDocument(selectedClientId, docId);
      toast.success("Document deleted.");
      fetchDocs();
    } catch { toast.error("Delete failed."); }
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  };

  return (
    <div className="p-8 animate-fade-in">
      <Toaster position="top-right" toastOptions={{ style: { background: "#1e2535", color: "#fff", border: "1px solid #2a3349" } }} />

      <div className="mb-8">
        <h1 className="text-3xl font-extrabold text-white mb-1">Document Vault</h1>
        <p className="text-gray-400 text-sm">Upload and manage documents for each client. Supports PDF, TXT, and DOCX.</p>
      </div>

      {/* Client selector */}
      <div className="glass-card p-5 mb-6">
        <label className="block text-sm font-medium text-gray-300 mb-2">Select Client</label>
        <div className="relative max-w-xs">
          <select
            id="vault-client-select"
            value={selectedClientId || ""}
            onChange={(e) => setSelectedClientId(e.target.value ? Number(e.target.value) : null)}
            className="input-field appearance-none pr-9 cursor-pointer"
          >
            <option value="">— Choose a client —</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.full_name} {c.company ? `(${c.company})` : ""}</option>
            ))}
          </select>
          <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
        </div>
      </div>

      {/* Dropzone */}
      {selectedClientId && (
        <div className="glass-card p-6 mb-6">
          <div
            {...getRootProps()}
            id="file-dropzone"
            className={clsx(
              "border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-all duration-200",
              isDragActive
                ? "border-brand-400 bg-brand-500/10"
                : "border-surface-border hover:border-brand-500/50 hover:bg-surface-elevated/50"
            )}
          >
            <input {...getInputProps()} id="file-input" />
            <Upload className={clsx("w-12 h-12 mx-auto mb-4 transition-colors", isDragActive ? "text-brand-400" : "text-gray-600")} />
            <p className="text-lg font-semibold text-white mb-1">
              {isDragActive ? "Drop files here!" : "Drag & drop files here"}
            </p>
            <p className="text-sm text-gray-400">or click to browse — PDF, TXT, DOCX supported</p>
          </div>

          {/* Queued files */}
          {queuedFiles.length > 0 && (
            <div className="mt-4 space-y-2">
              {queuedFiles.map((f, i) => (
                <div key={i} className="flex items-center gap-3 bg-surface-elevated rounded-lg px-4 py-2.5">
                  <FileText className="w-4 h-4 text-brand-400 flex-shrink-0" />
                  <span className="text-sm text-white flex-1 truncate">{f.name}</span>
                  <span className="text-xs text-gray-500">{formatSize(f.size)}</span>
                  <button
                    onClick={() => setQueuedFiles(queuedFiles.filter((_, j) => j !== i))}
                    className="text-gray-500 hover:text-rose-400 transition-colors"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button
                id="upload-btn"
                onClick={handleUpload}
                disabled={uploading}
                className="btn-primary mt-3"
              >
                {uploading ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Uploading…</>
                ) : (
                  <><Upload className="w-4 h-4" /> Upload {queuedFiles.length} File{queuedFiles.length > 1 ? "s" : ""}</>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Documents table */}
      {selectedClientId && (
        <div className="glass-card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border">
            <h2 className="font-semibold text-white">Ingested Documents</h2>
            <button onClick={fetchDocs} className="btn-secondary px-3 py-1.5 text-xs">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border">
                {["File Name", "Uploaded By", "Type", "Pages", "Chunks", "Status", ""].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-400 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {loadingDocs ? (
                [...Array(3)].map((_, i) => (
                  <tr key={i}>
                    {[...Array(7)].map((_, j) => (
                      <td key={j} className="px-4 py-4"><div className="skeleton h-4 w-full" /></td>
                    ))}
                  </tr>
                ))
              ) : documents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-gray-500">
                    No documents ingested yet. Upload files above.
                  </td>
                </tr>
              ) : (
                documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-surface-elevated/50 group transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <File className="w-4 h-4 text-brand-400 flex-shrink-0" />
                        <span className="text-white font-medium truncate max-w-xs">{doc.file_name}</span>
                      </div>
                      {doc.error_message && (
                        <p className="text-xs text-rose-400 mt-0.5 pl-6">{doc.error_message}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {doc.uploaded_by_name ? (
                        <span className="text-gray-300 text-sm">{doc.uploaded_by_name}</span>
                      ) : (
                        <span className="text-gray-500 text-xs italic">System</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-gray-400 uppercase text-xs">{doc.file_type}</td>
                    <td className="px-4 py-3.5 text-gray-300">{doc.total_pages || "—"}</td>
                    <td className="px-4 py-3.5 text-gray-300">{doc.total_chunks || "—"}</td>
                    <td className="px-4 py-3.5"><StatusBadge status={doc.status} /></td>
                    <td className="px-4 py-3.5">
                      <button
                        onClick={() => handleDeleteDoc(doc.id)}
                        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 transition-all"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
