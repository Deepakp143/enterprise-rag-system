"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authApi } from "@/lib/axios";
import { Eye, EyeOff, Zap, Shield, Brain } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";

export default function LoginPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);

  // Login form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Register form
  const [regData, setRegData] = useState({
    tenant_name: "",
    tenant_slug: "",
    full_name: "",
    email: "",
    password: "",
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await authApi.login(email, password);
      localStorage.setItem("access_token", res.data.access_token);
      localStorage.setItem("user", JSON.stringify(res.data));
      toast.success(`Welcome back, ${res.data.full_name}!`);
      router.push("/dashboard");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Login failed. Check credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await authApi.register(regData);
      localStorage.setItem("access_token", res.data.access_token);
      localStorage.setItem("user", JSON.stringify(res.data));
      toast.success("Account created! Welcome aboard.");
      router.push("/dashboard");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-surface">
      <Toaster position="top-right" toastOptions={{ style: { background: "#1e2535", color: "#fff", border: "1px solid #2a3349" } }} />

      {/* Left panel */}
      <div className="hidden lg:flex lg:w-1/2 flex-col items-center justify-center p-12 relative overflow-hidden">
        {/* Glow background */}
        <div className="absolute inset-0 bg-hero-glow" />
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-brand-600/20 rounded-full blur-3xl" />

        <div className="relative z-10 text-center max-w-md">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-brand-600/20 border border-brand-500/30 rounded-2xl mb-8">
            <Brain className="w-10 h-10 text-brand-400" />
          </div>
          <h1 className="text-4xl font-extrabold text-white mb-4 leading-tight">
            Enterprise RAG<br />
            <span className="bg-gradient-to-r from-brand-400 to-blue-400 bg-clip-text text-transparent">
              Intelligence Platform
            </span>
          </h1>
          <p className="text-gray-400 text-lg mb-10 leading-relaxed">
            Multi-tenant AI-powered document intelligence with real-time citation tracking.
          </p>
          <div className="space-y-4">
            {[
              { icon: Shield, label: "Zero-trust multi-tenant isolation" },
              { icon: Zap, label: "100% local embeddings — no rate limits" },
              { icon: Brain, label: "Groq Llama-3 + Gemini fallback" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-3 text-left glass-card px-4 py-3">
                <Icon className="w-5 h-5 text-brand-400 flex-shrink-0" />
                <span className="text-sm text-gray-300">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-md group">
          <div className="glass-card p-8 transition-all duration-500 group-hover:border-brand-500/40 group-hover:shadow-[0_0_40px_rgba(var(--color-brand-500),0.15)] relative">
            {/* Ambient inner glow */}
            <div className="absolute inset-0 bg-gradient-to-br from-brand-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl pointer-events-none" />
            {/* Logo on mobile */}
            <div className="flex items-center gap-3 mb-8 lg:hidden">
              <Brain className="w-8 h-8 text-brand-400" />
              <span className="text-xl font-bold text-white">Enterprise RAG</span>
            </div>

            {/* Tab selector */}
            <div className="flex bg-surface-elevated rounded-xl p-1 mb-8">
              {(["login", "register"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`flex-1 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 ${
                    tab === t
                      ? "bg-brand-600 text-white shadow-lg"
                      : "text-gray-400 hover:text-white"
                  }`}
                >
                  {t === "login" ? "Sign In" : "Register"}
                </button>
              ))}
            </div>

            {/* Login Form */}
            {tab === "login" && (
              <form onSubmit={handleLogin} className="space-y-5 animate-fade-in">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Email Address</label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="input-field"
                    placeholder="admin@demo.com"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Password</label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPw ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="input-field pr-11"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(!showPw)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-3 relative overflow-hidden group/btn">
                  {/* Button shine effect */}
                  <div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent group-hover/btn:animate-[shimmer_1.5s_infinite]" />
                  {loading ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : "Sign In"}
                </button>
              </form>
            )}

            {/* Register Form */}
            {tab === "register" && (
              <form onSubmit={handleRegister} className="space-y-4 animate-fade-in">
                {[
                  { label: "Organisation Name", key: "tenant_name", placeholder: "Acme Corp" },
                  { label: "Organisation Slug", key: "tenant_slug", placeholder: "acme-corp" },
                  { label: "Your Full Name", key: "full_name", placeholder: "Jane Smith" },
                  { label: "Email Address", key: "email", placeholder: "jane@acme.com", type: "email" },
                  { label: "Password", key: "password", placeholder: "••••••••", type: "password" },
                ].map((field) => (
                  <div key={field.key}>
                    <label className="block text-sm font-medium text-gray-300 mb-1.5">{field.label}</label>
                    <input
                      id={`reg-${field.key}`}
                      type={field.type || "text"}
                      required
                      value={regData[field.key as keyof typeof regData]}
                      onChange={(e) => setRegData({ ...regData, [field.key]: e.target.value })}
                      className="input-field"
                      placeholder={field.placeholder}
                    />
                  </div>
                ))}
                <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-3 mt-2">
                  {loading ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : "Create Account"}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
