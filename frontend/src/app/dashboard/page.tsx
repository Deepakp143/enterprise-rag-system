"use client";

import { useEffect, useState } from "react";
import { Users, FileText, MessageSquare, TrendingUp, BarChart3, Activity } from "lucide-react";
import { statsApi } from "@/lib/axios";
import Link from "next/link";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const statsConfig = [
  { label: "Total Clients", key: "total_clients", icon: Users, color: "from-brand-500 to-blue-500", glow: "shadow-[0_0_20px_rgba(90,111,245,0.2)]", href: "/dashboard/clients" },
  { label: "Documents Ingested", key: "documents_ingested", icon: FileText, color: "from-emerald-500 to-teal-500", glow: "shadow-[0_0_20px_rgba(16,185,129,0.2)]", href: "/dashboard/vault" },
  { label: "AI Queries Run", key: "queries_run", icon: MessageSquare, color: "from-violet-500 to-purple-500", glow: "shadow-[0_0_20px_rgba(139,92,246,0.2)]", href: "/dashboard/chat" },
  { label: "Active Team Members", key: "active_users", icon: TrendingUp, color: "from-amber-500 to-orange-500", glow: "shadow-[0_0_20px_rgba(245,158,11,0.2)]", href: "/dashboard" },
];

export default function DashboardOverview() {
  const [metrics, setMetrics] = useState<Record<string, number> | null>(null);
  const [chartData, setChartData] = useState<any[]>([]);
  const [timeRange, setTimeRange] = useState("This Week");

  useEffect(() => {
    statsApi.getOverview().then((r) => setMetrics(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    const weeksAgo = timeRange === "Last Week" ? 1 : 0;
    statsApi.getChart(weeksAgo).then((r) => setChartData(r.data)).catch(() => {});
  }, [timeRange]);



  return (
    <div className="p-8 animate-fade-in max-w-7xl mx-auto relative">
      {/* Ambient background glow */}
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-brand-600/10 rounded-full blur-[100px] pointer-events-none -z-10"></div>
      <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-emerald-600/5 rounded-full blur-[100px] pointer-events-none -z-10"></div>

      {/* Header */}
      <div className="mb-10 flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-extrabold text-white mb-2 tracking-tight">
            System Overview
          </h1>
          <p className="text-gray-400">Enterprise AI Operations Center</p>
        </div>
        <div className="hidden sm:flex items-center gap-2 bg-brand-500/10 border border-brand-500/20 px-4 py-2 rounded-full text-brand-400 text-sm font-bold shadow-[0_0_15px_rgba(90,111,245,0.1)]">
          <Activity className="w-4 h-4" />
          Pipeline Optimal
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
        {statsConfig.map((stat) => (
          <Link href={stat.href} key={stat.label}>
            <div className={`relative overflow-hidden bg-surface-card/60 backdrop-blur-xl border border-white/5 rounded-2xl p-6 transition-all duration-500 cursor-pointer group hover:-translate-y-1 ${stat.glow} hover:border-white/10`}>
              <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                <stat.icon className="w-16 h-16" />
              </div>
              <div className={`inline-flex w-10 h-10 rounded-xl bg-gradient-to-br ${stat.color} items-center justify-center mb-6 shadow-inner group-hover:scale-110 transition-transform duration-500`}>
                <stat.icon className="w-5 h-5 text-white" />
              </div>
              <p className="text-3xl font-black text-white mb-1 tracking-tighter">
                {metrics ? metrics[stat.key] : "—"}
              </p>
              <p className="text-sm font-semibold text-gray-400 tracking-wide uppercase">{stat.label}</p>
            </div>
          </Link>
        ))}
      </div>

      {/* Main Content Area */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column: Data Visualization (Chart) */}
        <div className="lg:col-span-2 space-y-8">
          <div className="bg-surface-card/60 backdrop-blur-xl border border-white/5 rounded-2xl p-6 h-full flex flex-col relative overflow-hidden shadow-2xl shadow-black/50">
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-brand-500/10 rounded-lg">
                  <BarChart3 className="w-5 h-5 text-brand-400" />
                </div>
                <h2 className="text-xl font-bold text-white">Query Volume (7 Days)</h2>
              </div>
              <select 
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                className="bg-surface-elevated/50 border border-white/5 text-xs text-gray-400 rounded-lg px-3 py-1.5 focus:outline-none focus:border-brand-500/50"
              >
                <option value="This Week">This Week</option>
                <option value="Last Week">Last Week</option>
              </select>
            </div>
            
            {/* Recharts Area Chart */}
            <div className="flex-1 min-h-[250px] w-full pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorQueries" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#7b95fa" stopOpacity={0.8}/>
                      <stop offset="95%" stopColor="#7b95fa" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a3349" vertical={false} />
                  <XAxis dataKey="name" stroke="#6b7280" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#6b7280" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#1e2535', borderColor: '#2a3349', borderRadius: '8px' }}
                    itemStyle={{ color: '#fff' }}
                    cursor={{ stroke: '#4150e8', strokeWidth: 1, strokeDasharray: '4 4' }}
                  />
                  <Area type="monotone" dataKey="queries" stroke="#7b95fa" strokeWidth={3} fillOpacity={1} fill="url(#colorQueries)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right Column: Quick Links */}
        <div className="lg:col-span-1">
          <div className="bg-surface-card/60 backdrop-blur-xl border border-white/5 rounded-2xl p-6 h-full shadow-2xl shadow-black/50">
            <h2 className="text-xl font-bold text-white mb-6">Quick Actions</h2>
            <div className="space-y-4">
              {[
                {
                  step: "1",
                  title: "Add a Client",
                  desc: "Create a new client profile.",
                  href: "/dashboard/clients",
                  color: "brand",
                  icon: Users
                },
                {
                  step: "2",
                  title: "Upload Documents",
                  desc: "Ingest PDFs to the Vector DB.",
                  href: "/dashboard/vault",
                  color: "emerald",
                  icon: FileText
                },
                {
                  step: "3",
                  title: "Ask AI",
                  desc: "Chat securely with your data.",
                  href: "/dashboard/chat",
                  color: "violet",
                  icon: MessageSquare
                },
              ].map((item) => (
                <Link href={item.href} key={item.step} className="block">
                  <div className="relative overflow-hidden bg-surface-elevated/40 border border-white/5 rounded-xl p-5 hover:border-white/20 transition-all cursor-pointer group">
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite]" />
                    <div className="relative z-10">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-4 shadow-inner ${
                        item.color === 'brand' ? 'bg-brand-500/10 text-brand-400 border border-brand-500/20' :
                        item.color === 'emerald' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                        'bg-violet-500/10 text-violet-400 border border-violet-500/20'
                      }`}>
                        <item.icon className="w-5 h-5" />
                      </div>
                      <h3 className="font-semibold text-white text-base mb-1 group-hover:text-brand-400 transition-colors">{item.title}</h3>
                      <p className="text-sm text-gray-400">{item.desc}</p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
        
      </div>
    </div>
  );
}
