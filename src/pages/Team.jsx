import { useEffect, useState, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";
import Icon from "../components/Icon";

export default function TeamPage({ ctx }) {
  const { companies } = ctx;
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [toast, setToast] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("operators").select("*").order("created_at", { ascending: false });
    if (error) console.error(error);
    setOperators(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2500); };

  const toggleStatus = async (op) => {
    const newStatus = op.status === "active" ? "suspended" : "active";
    const { error } = await supabase.from("operators").update({ status: newStatus }).eq("id", op.id);
    if (error) return showToast("Could not update status.");
    showToast(newStatus === "active" ? "Operator reactivated" : "Operator suspended");
    load();
  };

  const togglePermission = async (op, field) => {
    const { error } = await supabase.from("operators").update({ [field]: !op[field] }).eq("id", op.id);
    if (error) return showToast("Could not update permission.");
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Team</h1>
          <p className="text-sm text-slate-400 mt-0.5">Operator logins for factory/site staff — restricted to one company each</p>
        </div>
        <button
          onClick={() => setInviteOpen(true)}
          disabled={companies.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-200 disabled:opacity-50"
        >
          <Icon name="plus" size={16} /> Add Operator
        </button>
      </div>

      {companies.length === 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950 rounded-lg px-4 py-2.5">Add a company first before adding an operator for it.</p>
      )}

      {loading && <p className="text-center text-sm text-slate-400 py-10">Loading…</p>}

      {!loading && operators.length === 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-10 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">No operators added yet.</p>
          <p className="text-xs text-slate-400">Add an operator to let them mark attendance and record advances for one of your companies, without seeing anything else. Their password is 11223344.</p>
        </div>
      )}

      <div className="space-y-3">
        {operators.map((op) => {
          const company = companies.find((c) => c.id === op.companyId || c.id === op.company_id);
          return (
            <div key={op.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4 sm:p-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{op.email}</p>
                  <p className="text-xs text-slate-400">{company?.name || "Unknown company"}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${op.status === "active" ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" : "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300"}`}>
                    {op.status === "active" ? "Active" : "Suspended"}
                  </span>
                  <button
                    onClick={() => toggleStatus(op)}
                    className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950"
                  >
                    {op.status === "active" ? "Suspend" : "Reactivate"}
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-5 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <PermissionToggle label="Mark attendance" value={op.can_mark_attendance} onChange={() => togglePermission(op, "can_mark_attendance")} />
                <PermissionToggle label="Add advances" value={op.can_add_advances} onChange={() => togglePermission(op, "can_add_advances")} />
              </div>
            </div>
          );
        })}
      </div>

      {inviteOpen && (
        <InviteModal
          companies={companies}
          onClose={() => setInviteOpen(false)}
          onAdded={() => { setInviteOpen(false); showToast("Operator added — log in with password 11223344."); load(); }}
        />
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 bg-slate-800 text-white text-sm px-4 py-2.5 rounded-lg shadow-lg">{toast}</div>
      )}
    </div>
  );
}

function PermissionToggle({ label, value, onChange }) {
  return (
    <button onClick={onChange} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
      <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${value ? "bg-indigo-600" : "bg-slate-200 dark:bg-slate-700"}`}>
        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white dark:bg-slate-900 transition-transform ${value ? "translate-x-4.5" : "translate-x-1"}`} style={{ transform: value ? "translateX(18px)" : "translateX(2px)" }} />
      </span>
      {label}
    </button>
  );
}

function InviteModal({ companies, onClose, onAdded }) {
  const [companyId, setCompanyId] = useState(companies[0]?.id || "");
  const [email, setEmail] = useState("");
  const [canMarkAttendance, setCanMarkAttendance] = useState(true);
  const [canAddAdvances, setCanAddAdvances] = useState(true);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!email.trim() || !companyId) return setError("Email and company are required.");
    setSending(true);
    setError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const { data, error: fnError } = await supabase.functions.invoke("invite-operator", {
        body: {
          email: email.trim(),
          companyId,
          canMarkAttendance,
          canAddAdvances,
          redirectTo: window.location.origin,
        },
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      onAdded();
    } catch (err) {
      setError(err.message || "Could not add operator.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-sm sm:rounded-2xl rounded-t-2xl shadow-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">Add Operator</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"><Icon name="x" size={18} /></button>
        </div>

        <label className="block mb-3">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Company</span>
          <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm">
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="block mb-3">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Operator email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="factory@example.com" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm" />
        </label>

        <div className="flex items-center gap-5 mb-4">
          <PermissionToggle label="Mark attendance" value={canMarkAttendance} onChange={() => setCanMarkAttendance((v) => !v)} />
          <PermissionToggle label="Add advances" value={canAddAdvances} onChange={() => setCanAddAdvances((v) => !v)} />
        </div>

        <p className="text-xs text-slate-400 mb-2">
          They'll be locked to this one company only, and can never see your other companies or any other data.
        </p>
        <p className="text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950 rounded-lg px-3 py-2 mb-4">
          No email is sent. Give them this password: <span className="font-semibold">11223344</span>. They cannot change or reset it.
        </p>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400 mb-4">{error}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-700 dark:text-slate-200">Cancel</button>
          <button onClick={submit} disabled={sending} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-3.5 py-2 disabled:opacity-50">
            {sending ? "Adding…" : "Add Operator"}
          </button>
        </div>
      </div>
    </div>
  );
}
