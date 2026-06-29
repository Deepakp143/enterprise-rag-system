"use client";

import { useEffect, useState } from "react";
import { Users, FileText, MessageSquare, TrendingUp } from "lucide-react";
import { statsApi } from "@/lib/axios";
import Link from "next/link";

const statsConfig = [
  { label: "Total Clients", key: "total_clients", icon: Users, color: "from-brand-500 to-blue-500", href: "/dashboard/clients" },
  { label: "Documents Ingested", key: "documents_ingested", icon: FileText, color: "from-emerald-500 to-teal-500", href: "/dashboard/vault" },
  { label: "AI Queries Run", key: "queries_run", icon: MessageSquare, color: "from-violet-500 to-purple-500", href: "/dashboard/chat" },
  { label: "Active Team Members", key: "active_users", icon: TrendingUp, color: "from-amber-500 to-orange-500", href: "/dashboard" },
];

export default function DashboardOverview() {
  const [metrics, setMetrics] = useState<Record<string, number> | null>(null);

  const [user, setUser] = useState<any>({});

  useEffect(() => {
    statsApi.getOverview().then((r) => setMetrics(r.data)).catch(() => {});
    setUser(JSON.parse(localStorage.getItem("user") || "{}"));
  }, []);

  return (
    <div className="p-8 animate-fade-in">
      {/* Header */}
      <div className="mb-10">
        <h1 className="text-3xl font-extrabold text-white mb-2">
          Welcome back, {user.full_name?.split(" ")[0] || "Admin"} 👋
        </h1>
        <p className="text-gray-400">Here's your enterprise AI operations overview.</p>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
        {statsConfig.map((stat) => (
          <Link href={stat.href} key={stat.label}>
            <div className="glass-card p-5 hover:border-brand-500/40 transition-all duration-200 cursor-pointer group">
              <div className={`inline-flex w-11 h-11 rounded-xl bg-gradient-to-br ${stat.color} items-center justify-center mb-4 group-hover:scale-110 transition-transform`}>
                <stat.icon className="w-5 h-5 text-white" />
              </div>
              <p className="text-2xl font-bold text-white mb-1">
                {metrics ? metrics[stat.key] : "—"}
              </p>
              <p className="text-sm text-gray-400">{stat.label}</p>
            </div>
          </Link>
        ))}
      </div>

      {/* Quick actions */}
      <div className="glass-card p-6">
        <h2 className="text-lg font-semibold text-white mb-5">Quick Start</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              step: "1",
              title: "Add a Client",
              desc: "Create a new client profile in the Client Manager.",
              href: "/dashboard/clients",
              color: "brand",
            },
            {
              step: "2",
              title: "Upload Documents",
              desc: "Drag & drop PDFs to the Document Vault for ingestion.",
              href: "/dashboard/vault",
              color: "emerald",
            },
            {
              step: "3",
              title: "Ask AI",
              desc: "Query the AI and get cited answers from your documents.",
              href: "/dashboard/chat",
              color: "violet",
            },
          ].map((item) => (
            <Link href={item.href} key={item.step}>
              <div className="bg-surface-elevated border border-surface-border rounded-xl p-4 hover:border-brand-500/30 transition-all cursor-pointer">
                <div className="w-8 h-8 rounded-lg bg-brand-600/20 text-brand-400 font-bold text-sm flex items-center justify-center mb-3">
                  {item.step}
                </div>
                <h3 className="font-semibold text-white text-sm mb-1">{item.title}</h3>
                <p className="text-xs text-gray-400">{item.desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
