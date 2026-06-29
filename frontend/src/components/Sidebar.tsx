"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Brain,
  Users,
  FolderOpen,
  MessageSquare,
  ChevronRight,
  LayoutDashboard,
  Settings,
} from "lucide-react";
import { clsx } from "clsx";

const navItems = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/clients", label: "Client Manager", icon: Users },
  { href: "/dashboard/vault", label: "Document Vault", icon: FolderOpen },
  { href: "/dashboard/chat", label: "AI Search & Chat", icon: MessageSquare },
  { href: "/dashboard/team", label: "Team Settings", icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [userRole, setUserRole] = useState<string>("agent");

  useEffect(() => {
    const stored = localStorage.getItem("user");
    if (stored) {
      setUserRole(JSON.parse(stored).role);
    }
  }, []);


  return (
    <aside className="w-64 flex-shrink-0 h-screen sticky top-0 flex flex-col bg-surface-card border-r border-surface-border">
      {/* Logo */}
      <div className="flex items-center gap-3 px-6 py-5 border-b border-surface-border">
        <div className="w-9 h-9 rounded-xl bg-brand-600/20 border border-brand-500/30 flex items-center justify-center">
          <Brain className="w-5 h-5 text-brand-400" />
        </div>
        <div>
          <p className="text-sm font-bold text-white leading-tight">Enterprise RAG</p>
          <p className="text-xs text-gray-500 leading-tight">AI Intelligence</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          if (item.href === "/dashboard/team" && userRole !== "admin") {
            return null;
          }
          const active = item.exact
            ? pathname === item.href
            : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                "group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200",
                active
                  ? "bg-brand-600/20 text-brand-300 border border-brand-500/20"
                  : "text-gray-400 hover:bg-surface-elevated hover:text-white"
              )}
            >
              <item.icon
                className={clsx(
                  "w-5 h-5 transition-colors",
                  active ? "text-brand-400" : "text-gray-500 group-hover:text-gray-300"
                )}
              />
              <span className="flex-1">{item.label}</span>
              {active && <ChevronRight className="w-4 h-4 text-brand-400" />}
            </Link>
          );
        })}
      </nav>

    </aside>
  );
}
