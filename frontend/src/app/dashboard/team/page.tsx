"use client";

import { useEffect, useState } from "react";
import { teamApi } from "@/lib/axios";
import { Users, Mail, CheckCircle, XCircle, Shield, Plus, X, Copy, Trash2, Eye } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";

export default function TeamPage() {
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteData, setInviteData] = useState({ email: "", full_name: "", role: "viewer" });
  const [generatedCredentials, setGeneratedCredentials] = useState<{ email: string, password: string } | null>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);

  const fetchMembers = async () => {
    setLoading(true);
    try {
      const res = await teamApi.list();
      setMembers(res.data);
    } catch (e) {
      toast.error("Failed to load team members.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const stored = localStorage.getItem("user");
    if (stored) {
      setCurrentUser(JSON.parse(stored));
    }
    fetchMembers();
  }, []);

  const handleToggleStatus = async (id: number, currentStatus: boolean) => {
    try {
      await teamApi.toggleStatus(id, !currentStatus);
      toast.success(`User ${!currentStatus ? 'activated' : 'suspended'}`);
      fetchMembers();
    } catch (e: any) {
      const err = e.response?.data?.detail;
      toast.error(typeof err === 'string' ? err : (Array.isArray(err) ? err[0].msg : "Failed to update status"));
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to permanently delete this team member?")) return;
    try {
      await teamApi.remove(id);
      toast.success("Team member deleted permanently");
      fetchMembers();
    } catch (e: any) {
      const err = e.response?.data?.detail;
      toast.error(typeof err === 'string' ? err : (Array.isArray(err) ? err[0].msg : "Failed to delete team member"));
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await teamApi.invite(inviteData);
      setGeneratedCredentials({
        email: inviteData.email,
        password: res.data.temporary_password
      });
      setShowInvite(false);
      setInviteData({ email: "", full_name: "", role: "viewer" });
      fetchMembers();
    } catch (e: any) {
      const err = e.response?.data?.detail;
      toast.error(typeof err === 'string' ? err : (Array.isArray(err) ? err[0].msg : "Failed to invite user"));
    }
  };

  const copyToClipboard = () => {
    if (generatedCredentials) {
      navigator.clipboard.writeText(`Email: ${generatedCredentials.email}\nPassword: ${generatedCredentials.password}`);
      toast.success("Credentials copied to clipboard!");
    }
  };

  return (
    <div className="p-8 max-w-6xl mx-auto animate-fade-in relative">
      <Toaster position="top-right" toastOptions={{ style: { background: '#1e2535', color: '#fff' } }} />
      
      {/* Background Glow */}
      <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-600/10 rounded-full blur-[100px] pointer-events-none -z-10"></div>
      
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-extrabold text-white mb-2 tracking-tight">Team Settings</h1>
          <p className="text-gray-400">Manage your workspace members and access control.</p>
        </div>
        <button
          onClick={() => setShowInvite(true)}
          className="bg-brand-600 hover:bg-brand-500 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-all shadow-[0_0_20px_rgba(90,111,245,0.4)]"
        >
          <Plus className="w-5 h-5" />
          Invite Colleague
        </button>
      </div>

      <div className="bg-surface-card/60 backdrop-blur-xl border border-white/5 rounded-2xl overflow-hidden shadow-2xl shadow-black/50">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-elevated/40 border-b border-surface-border">
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">Member</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">Role</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">Status</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border/50">
              {loading ? (
                <tr><td colSpan={4} className="p-8 text-center text-gray-500">Loading...</td></tr>
              ) : members.length === 0 ? (
                <tr><td colSpan={4} className="p-8 text-center text-gray-500">No team members found.</td></tr>
              ) : (
                members.map((m) => (
                  <tr key={m.id} className="hover:bg-white/[0.02] transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-brand-500/20 to-blue-500/20 border border-brand-500/30 flex items-center justify-center font-bold text-brand-300">
                          {m.full_name[0].toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-white group-hover:text-brand-300 transition-colors">{m.full_name}</p>
                          <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                            <Mail className="w-3 h-3" /> {m.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                        m.role === 'admin' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' : 
                        m.role === 'manager' ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' : 
                        'bg-slate-500/10 text-slate-400 border-slate-500/20'
                      }`}>
                        {m.role === 'admin' ? <Shield className="w-3 h-3" /> : 
                         m.role === 'manager' ? <Users className="w-3 h-3" /> :
                         <Eye className="w-3 h-3" />}
                        {m.role.toUpperCase()}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {m.is_active ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 text-sm font-semibold">
                          <CheckCircle className="w-4 h-4" /> Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-gray-500 text-sm font-semibold">
                          <XCircle className="w-4 h-4" /> Suspended
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      {m.role !== 'admin' && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleToggleStatus(m.id, m.is_active)}
                            className={`text-sm font-bold px-3 py-1.5 rounded-lg transition-all ${m.is_active ? 'text-gray-400 hover:text-amber-400 hover:bg-amber-500/10' : 'text-gray-400 hover:text-emerald-400 hover:bg-emerald-500/10'}`}
                          >
                            {m.is_active ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            onClick={() => handleDelete(m.id)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 transition-all"
                            title="Permanently Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invite Modal */}
      {showInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-surface-card border border-surface-border rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-surface-border">
              <h3 className="text-xl font-bold text-white">Invite Colleague</h3>
              <button onClick={() => setShowInvite(false)} className="text-gray-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleInvite} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-300 mb-1.5">Full Name</label>
                <input required type="text" value={inviteData.full_name} onChange={e => setInviteData({...inviteData, full_name: e.target.value})} className="input-field" placeholder="Jane Doe" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-300 mb-1.5">Email Address</label>
                <input required type="email" value={inviteData.email} onChange={e => setInviteData({...inviteData, email: e.target.value})} className="input-field" placeholder="jane@company.com" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-300 mb-1.5">Role</label>
                <select value={inviteData.role} onChange={e => setInviteData({...inviteData, role: e.target.value})} className="input-field">
                  <option value="viewer">Viewer (Chat only)</option>
                  <option value="manager">Manager (Manage Clients & Docs)</option>
                  <option value="admin">Admin (Full Access)</option>
                </select>
              </div>
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setShowInvite(false)} className="flex-1 py-2.5 rounded-xl font-bold text-gray-300 hover:bg-surface-elevated transition-colors border border-surface-border">Cancel</button>
                <button type="submit" className="flex-1 bg-brand-600 hover:bg-brand-500 text-white py-2.5 rounded-xl font-bold transition-all shadow-[0_0_15px_rgba(90,111,245,0.4)]">Send Invite</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Success Modal with Credentials */}
      {generatedCredentials && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-surface-card border border-brand-500/30 rounded-2xl w-full max-w-md shadow-[0_0_50px_rgba(90,111,245,0.2)]">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-4 border border-emerald-500/30">
                <CheckCircle className="w-8 h-8" />
              </div>
              <h3 className="text-2xl font-bold text-white mb-2">Member Invited!</h3>
              <p className="text-sm text-gray-400 mb-6">
                Because we do not use email delivery in this demo, please manually share these secure credentials with your colleague.
              </p>
              
              <div className="bg-surface-elevated rounded-xl p-4 mb-6 border border-white/5 text-left space-y-3 relative group">
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Email</p>
                  <p className="text-white font-medium">{generatedCredentials.email}</p>
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Temporary Password</p>
                  <p className="text-brand-400 font-mono text-lg font-bold">{generatedCredentials.password}</p>
                </div>
                <button 
                  onClick={copyToClipboard}
                  className="absolute top-4 right-4 p-2 bg-surface-card hover:bg-brand-600/20 text-gray-400 hover:text-brand-400 rounded-lg border border-surface-border transition-all"
                  title="Copy to Clipboard"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>

              <button 
                onClick={() => setGeneratedCredentials(null)}
                className="w-full bg-surface-elevated hover:bg-surface-border text-white py-3 rounded-xl font-bold transition-all border border-surface-border"
              >
                I have copied the credentials
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
