"use client";

import { useEffect, useState, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { clientsApi, chatApi, Client, ChatResponse, CitationCard } from "@/lib/axios";
import {
  Send, Brain, FileText, ChevronDown, BookOpen,
  Loader2, Sparkles, AlertCircle, Trash2
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { clsx } from "clsx";

/* ── Source Inspector Card ─────────────────────────────────────────── */
function SourceCard({ citation, index }: { citation: CitationCard; index: number }) {
  const [expanded, setExpanded] = useState(false);
  const score = Math.round(citation.relevance_score * 100);
  const scoreColor =
    score >= 80 ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/20"
    : score >= 60 ? "text-amber-400 bg-amber-500/10 border-amber-500/20"
    : "text-gray-400 bg-gray-500/10 border-gray-500/20";

  return (
    <div className="bg-surface-elevated border border-surface-border rounded-xl overflow-hidden transition-all duration-200 hover:border-brand-500/30 animate-slide-up"
      style={{ animationDelay: `${index * 60}ms` }}>
      <button
        className="w-full flex items-center gap-3 px-4 py-3 text-left"
        onClick={() => setExpanded(!expanded)}
        id={`citation-card-${index}`}
      >
        <div className="w-6 h-6 rounded-md bg-brand-600/20 flex items-center justify-center flex-shrink-0">
          <FileText className="w-3.5 h-3.5 text-brand-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-white truncate">{citation.file_name}</p>
          <p className="text-xs text-gray-500">Page {citation.page_number}</p>
        </div>
        <span className={clsx("text-xs font-semibold px-2 py-0.5 rounded-full border", scoreColor)}>
          {score}%
        </span>
        <ChevronDown className={clsx("w-4 h-4 text-gray-500 transition-transform", expanded && "rotate-180")} />
      </button>
      {expanded && (
        <div className="px-4 pb-4 border-t border-surface-border">
          <p className="text-xs text-gray-400 font-mono leading-relaxed mt-3 bg-surface rounded-lg p-3">
            {citation.snippet}
          </p>
        </div>
      )}
    </div>
  );
}

/* ── Chat Bubble ───────────────────────────────────────────────────── */
function ChatBubble({ role, content, model, citations }: { role: "user" | "assistant"; content: string; model?: string; citations?: CitationCard[] }) {
  const [showSources, setShowSources] = useState(false);

  return (
    <div className={clsx("flex gap-3", role === "user" ? "flex-row-reverse" : "flex-row")}>
      <div className={clsx(
        "w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold mt-1",
        role === "user" ? "bg-gradient-to-br from-brand-500 to-blue-500 text-white" : "bg-surface-elevated border border-surface-border text-brand-400"
      )}>
        {role === "user" ? "U" : <Brain className="w-4 h-4" />}
      </div>
      <div className="flex flex-col gap-2 max-w-[85%]">
        <div className={clsx(
          "rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm",
          role === "user"
            ? "bg-brand-600 text-white rounded-tr-sm"
            : "bg-surface-elevated border border-surface-border text-gray-200 rounded-tl-sm"
        )}>
          <p className="whitespace-pre-wrap">{content}</p>
          
          {role === "assistant" && citations && citations.length > 0 && (
            <div className="mt-4 pt-3 border-t border-surface-border/50">
              <button 
                onClick={() => setShowSources(!showSources)}
                className="flex items-center gap-2 text-xs text-brand-400 hover:text-brand-300 transition-colors font-medium"
              >
                <BookOpen className="w-3.5 h-3.5" />
                This information can be found in the following document sources ({citations.length})
                <ChevronDown className={clsx("w-3.5 h-3.5 transition-transform", showSources && "rotate-180")} />
              </button>
              
              {showSources && (
                <div className="mt-3 flex flex-col gap-2 animate-fade-in">
                  {citations.map((c, idx) => (
                    <div key={idx} className="bg-surface/50 rounded-lg p-3 border border-surface-border/50 text-xs">
                      <div className="flex items-center gap-2 text-gray-300 font-medium mb-2">
                        <FileText className="w-3.5 h-3.5 text-brand-400" />
                        [Source {idx + 1}: {c.file_name} — Page {c.page_number}]
                      </div>
                      <div className="text-gray-500 mb-2 flex items-center gap-3">
                        <span className="flex items-center gap-1"><Sparkles className="w-3 h-3"/> Relevance: {Math.round(c.relevance_score * 100)}%</span>
                        <span>•</span>
                        <span>Chunk Size: {c.chunk_size} chars</span>
                        <span>•</span>
                        <span>Chunk #{c.chunk_index}</span>
                      </div>
                      <p className="text-gray-400 font-mono bg-surface p-2 rounded border border-surface-border/30 line-clamp-3 hover:line-clamp-none transition-all">
                        {c.snippet}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {model && (
            <p className="text-xs text-gray-500 mt-3 flex items-center gap-1 opacity-70">
              <Sparkles className="w-3 h-3" /> Generated by {model}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Main Page ──────────────────────────────────────────────────────── */
interface Message {
  role: "user" | "assistant";
  content: string;
  citations?: CitationCard[];
  model?: string;
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="p-8 text-white">Loading chat...</div>}>
      <ChatPageContent />
    </Suspense>
  );
}

function ChatPageContent() {
  const searchParams = useSearchParams();
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<number | null>(
    searchParams.get("clientId") ? Number(searchParams.get("clientId")) : null
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeCitations, setActiveCitations] = useState<CitationCard[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    clientsApi.list(1, 100).then((r) => {
      setClients(r.data.items.filter((c: Client) => c.is_active));
    });
  }, []);

  // Load chat history from localStorage when client changes
  useEffect(() => {
    if (selectedClientId) {
      const stored = localStorage.getItem(`chat_history_${selectedClientId}`);
      if (stored) {
        try {
          setMessages(JSON.parse(stored));
        } catch {
          setMessages([]);
        }
      } else {
        setMessages([]);
      }
    } else {
      setMessages([]);
    }
    setActiveCitations([]);
  }, [selectedClientId]);

  // Save chat history to localStorage when messages update
  useEffect(() => {
    if (selectedClientId) {
      if (messages.length > 0) {
        localStorage.setItem(`chat_history_${selectedClientId}`, JSON.stringify(messages));
      } else {
        localStorage.removeItem(`chat_history_${selectedClientId}`);
      }
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, selectedClientId]);

  const clearChat = () => {
    if (confirm("Are you sure you want to clear this chat history?")) {
      setMessages([]);
      setActiveCitations([]);
      if (selectedClientId) {
        localStorage.removeItem(`chat_history_${selectedClientId}`);
      }
    }
  };

  const handleSend = async () => {
    if (!query.trim()) return;
    if (!selectedClientId) {
      toast.error("Please select a client first.");
      return;
    }

    const userMsg: Message = { role: "user", content: query };
    setMessages((prev) => [...prev, userMsg]);
    setQuery("");
    setLoading(true);
    setActiveCitations([]);

    try {
      // Send the last 6 messages as context memory
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await chatApi.query(selectedClientId, query, historyPayload);
      const data: ChatResponse = res.data;
      const assistantMsg: Message = {
        role: "assistant",
        content: data.answer,
        citations: data.citations,
        model: data.model_used,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      setActiveCitations(data.citations);
    } catch (err: any) {
      const errMsg: Message = {
        role: "assistant",
        content: `⚠️ Error: ${err.response?.data?.detail || "AI inference failed. Check LLM API keys."}`,
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const showCitations = (citations: CitationCard[]) => {
    setActiveCitations(citations);
  };

  return (
    <div className="flex h-full animate-fade-in">
      <Toaster position="top-right" toastOptions={{ style: { background: "#1e2535", color: "#fff", border: "1px solid #2a3349" } }} />

      {/* ── Left: Chat Panel ──────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="flex items-center gap-4 px-6 py-4 border-b border-surface-border bg-surface-card flex-shrink-0">
          <div className="w-9 h-9 rounded-xl bg-brand-600/20 border border-brand-500/30 flex items-center justify-center">
            <Brain className="w-5 h-5 text-brand-400" />
          </div>
          <div className="flex-1">
            <h1 className="text-lg font-bold text-white">AI Search & Chat</h1>
            <p className="text-xs text-gray-500">RAG-powered document intelligence</p>
          </div>
          {/* Client selector */}
          <div className="relative">
            <select
              id="chat-client-select"
              value={selectedClientId || ""}
              onChange={(e) => {
                setSelectedClientId(e.target.value ? Number(e.target.value) : null);
              }}
              className="input-field py-2 pr-8 text-sm cursor-pointer appearance-none"
            >
              <option value="">— Select client —</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.full_name}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
          
          {selectedClientId && messages.length > 0 && (
            <button
              onClick={clearChat}
              title="Clear Chat History"
              className="p-2 ml-2 rounded-lg text-gray-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center py-20">
              <div className="w-16 h-16 rounded-2xl bg-brand-600/20 border border-brand-500/20 flex items-center justify-center mb-4">
                <Brain className="w-8 h-8 text-brand-400" />
              </div>
              <h2 className="text-xl font-bold text-white mb-2">Ask anything about your documents</h2>
              <p className="text-gray-400 text-sm max-w-sm">
                Select a client, then type a question. The AI will search through their uploaded documents and provide cited answers.
              </p>
            </div>
          )}
          {messages.map((msg, i) => (
            <div key={i}>
              <ChatBubble 
                role={msg.role} 
                content={msg.content} 
                model={msg.model} 
                citations={msg.citations} 
              />
            </div>
          ))}
          {loading && (
            <div className="flex gap-3">
              <div className="w-8 h-8 rounded-full bg-surface-elevated border border-surface-border flex items-center justify-center">
                <Brain className="w-4 h-4 text-brand-400" />
              </div>
              <div className="bg-surface-elevated border border-surface-border rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-2">
                <Loader2 className="w-4 h-4 text-brand-400 animate-spin" />
                <span className="text-sm text-gray-400">Thinking…</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="px-6 py-4 border-t border-surface-border bg-surface-card flex-shrink-0">
          <div className="relative">
            <textarea
              id="chat-input"
              rows={1}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={selectedClientId ? "Ask a question about the documents… (Enter to send)" : "Select a client to start chatting"}
              disabled={!selectedClientId || loading}
              className="input-field pr-14 resize-none disabled:opacity-50"
            />
            <button
              id="send-btn"
              onClick={handleSend}
              disabled={!selectedClientId || loading || !query.trim()}
              className="absolute right-2.5 bottom-2.5 w-8 h-8 rounded-lg bg-brand-600 hover:bg-brand-500 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-all"
            >
              <Send className="w-4 h-4 text-white" />
            </button>
          </div>
          <p className="text-xs text-gray-600 mt-1.5">Shift+Enter for newline • Enter to send</p>
        </div>
      </div>

      {/* ── Right: Source Inspector ───────────────────────────────────── */}
      <div className="w-80 flex-shrink-0 border-l border-surface-border bg-surface-card flex flex-col">
        <div className="px-4 py-4 border-b border-surface-border flex-shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-brand-400" />
            <h2 className="font-semibold text-white text-sm">Source Citations</h2>
            {activeCitations.length > 0 && (
              <span className="ml-auto badge-completed">{activeCitations.length}</span>
            )}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
          {activeCitations.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full py-10 text-center">
              <AlertCircle className="w-8 h-8 text-gray-600 mb-3" />
              <p className="text-sm text-gray-500">Source citations will appear here after your first AI response.</p>
            </div>
          ) : (
            activeCitations.map((c, i) => (
              <SourceCard key={i} citation={c} index={i} />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
