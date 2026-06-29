"use client";

import { useState, useEffect } from "react";
import { Search, User as UserIcon, LogOut } from "lucide-react";
import { clientsApi } from "@/lib/axios";
import { useRouter } from "next/navigation";

export default function Header() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    setUser(JSON.parse(localStorage.getItem("user") || "{}"));
  }, []);

  useEffect(() => {
    if (searchQuery.trim().length > 0) {
      const delay = setTimeout(() => {
        // Assume backend search works by ID or Name
        clientsApi.list(1, 5, searchQuery).then(res => {
          setSuggestions(res.data.items);
          setShowDropdown(true);
        }).catch(() => setSuggestions([]));
      }, 300);
      return () => clearTimeout(delay);
    } else {
      setSuggestions([]);
      setShowDropdown(false);
    }
  }, [searchQuery]);

  const handleSelect = (clientId: number) => {
    setShowDropdown(false);
    setSearchQuery("");
    // Route directly to the chat page with the client auto-selected
    router.push(`/dashboard/chat?clientId=${clientId}`);
  };

  const handleLogout = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("user");
    router.push("/login");
  };

  return (
    <header className="h-20 border-b border-surface-border bg-surface/80 backdrop-blur-md flex items-center justify-between px-8 sticky top-0 z-40 shadow-sm">
      
      {/* Global Search */}
      <div className="relative w-full max-w-md">
        <div className="relative group">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
            <Search className="h-5 w-5 text-gray-400 group-focus-within:text-brand-400 transition-colors" />
          </div>
          <input
            type="text"
            className="block w-full pl-11 pr-4 py-2.5 bg-surface-elevated/50 border border-surface-border rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-brand-500/50 focus:ring-1 focus:ring-brand-500/50 transition-all shadow-inner"
            placeholder="Search clients by ID or Name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => suggestions.length > 0 && setShowDropdown(true)}
            onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
          />
        </div>

        {/* Search Dropdown */}
        {showDropdown && (
          <div className="absolute mt-2 w-full bg-surface-card border border-surface-border rounded-xl shadow-2xl overflow-hidden animate-fade-in z-50">
            {suggestions.length > 0 ? (
              <ul className="max-h-80 overflow-y-auto p-2">
                {suggestions.map((client) => (
                  <li 
                    key={client.id}
                    onClick={() => handleSelect(client.id)}
                    className="flex items-center justify-between p-3 hover:bg-surface-elevated rounded-lg cursor-pointer transition-colors group/item"
                  >
                    <div className="flex flex-col">
                      <span className="text-sm font-semibold text-white group-hover/item:text-brand-400 transition-colors">{client.full_name}</span>
                      <span className="text-xs text-gray-400">ID: {client.id} {client.company ? `• ${client.company}` : ''}</span>
                    </div>
                    <div className="bg-brand-500/10 text-brand-400 text-xs px-2 py-1 rounded border border-brand-500/20">
                      {client.document_count} Docs
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="p-4 text-center text-sm text-gray-500">
                No clients found.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right side - Profile */}
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-3 border-surface-border">
          <div className="flex flex-col text-right">
            <span className="text-sm font-bold text-white">{user?.full_name || "User"}</span>
            <span className="text-[10px] text-brand-400 uppercase tracking-wider font-bold">
              {user?.role === "admin" ? "Workspace Admin" : user?.role === "manager" ? "Workspace Manager" : "Viewer"}
            </span>
          </div>
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-brand-500 to-purple-600 p-0.5 shadow-[0_0_15px_rgba(90,111,245,0.3)]">
            <div className="w-full h-full rounded-full bg-surface-elevated flex items-center justify-center overflow-hidden">
              <UserIcon className="w-5 h-5 text-gray-300" />
            </div>
          </div>
          
          <div className="pl-4 ml-2 border-l border-surface-border">
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
              title="Sign Out"
              id="header-logout-btn"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
