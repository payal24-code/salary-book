import { useEffect, useState, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../lib/AuthContext";
import Icon from "../components/Icon";
import { Badge, ConfirmDialog, FilterChip } from "../components/UI";
import PasswordConfirmDialog from "../components/PasswordConfirmDialog";
import { fmtDate } from "../lib/utils";

const STATUS_META = {
  active: { label: "Active", tone: "green" },
  suspended: { label: "Suspended", tone: "amber" },
  archived: { label: "Archived", tone: "slate" },
};

export default function TeamPage({ ctx }) {
  const { companies } = ctx;
  const { user } = useAuth();
  const [operators, setOperators] = useState([]);
  const [accountants, setAccountants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteAccountantOpen, setInviteAccountantOpen] = useState(false);
  const [editCompaniesFor, setEditCompaniesFor] = useState(null);
  const [tab, setTab] = useState("active");
  const [confirmArchive, setConfirmArchive] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [confirmAccountantArchive, setConfirmAccountantArchive] = useState(null);
  const [confirmAccountantDelete, setConfirmAccountantDelete] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const [operatorsRes, assignmentsRes, accountantsRes] = await Promise.all([
      supabase.from("operators").select("*").order("created_at", { ascending: false }),
      supabase.from("operator_companies").select("operator_id, company_id").order("created_at"),
      supabase.from("accountants").select("*").order("created_at", { ascending: false }),
    ]);
    if (operatorsRes.error) console.error(operatorsRes.error);
    if (assignmentsRes.error) console.error(assignmentsRes.error);
    if (accountantsRes.error) console.error(accountantsRes.error);
    setAccountants(accountantsRes.data || []);
    const assignmentsByOperator = new Map();
    for (const row of assignmentsRes.data || []) {
      if (!assignmentsByOperator.has(row.operator_id)) assignmentsByOperator.set(row.operator_id, []);
      assignmentsByOperator.get(row.operator_id).push(row.company_id);
    }
    setOperators((operatorsRes.data || []).map((op) => ({
      ...op,
      companyIds: assignmentsByOperator.get(op.id) || (op.company_id ? [op.company_id] : []),
    })));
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

  const setArchived = async (op, archived) => {
    const patch = archived
      ? { status: "archived", archived_at: new Date().toISOString(), archived_by: user?.id || null }
      : { status: "active", archived_at: null, archived_by: null };
    const { error } = await supabase.from("operators").update(patch).eq("id", op.id);
    if (error) return showToast(archived ? "Could not archive operator." : "Could not restore operator.");
    showToast(archived ? "Operator archived — login blocked, history kept" : "Operator restored");
    load();
  };

  const deleteOperator = async (op) => {
    setBusyId(op.id);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your session has expired. Log in again.");
      const { data, error } = await supabase.functions.invoke("delete-operator", {
        body: { operatorId: op.id },
        headers: { Authorization: `Bearer ${token}` },
      });
      if (error) throw new Error(error.message || "Could not delete operator.");
      if (data?.error) throw new Error(data.error);
      showToast("Operator deleted permanently");
      load();
    } catch (err) {
      showToast(err.message || "Could not delete operator.");
    } finally {
      setBusyId(null);
    }
  };

  const toggleAccountantStatus = async (acc) => {
    const newStatus = acc.status === "active" ? "suspended" : "active";
    const { error } = await supabase.from("accountants").update({ status: newStatus }).eq("id", acc.id);
    if (error) return showToast("Could not update status.");
    showToast(newStatus === "active" ? "Accountant reactivated" : "Accountant suspended");
    load();
  };

  const setAccountantArchived = async (acc, archived) => {
    const patch = archived
      ? { status: "archived", archived_at: new Date().toISOString(), archived_by: user?.id || null }
      : { status: "active", archived_at: null, archived_by: null };
    const { error } = await supabase.from("accountants").update(patch).eq("id", acc.id);
    if (error) return showToast(archived ? "Could not archive accountant." : "Could not restore accountant.");
    showToast(archived ? "Accountant archived — login blocked" : "Accountant restored");
    load();
  };

  const deleteAccountant = async (acc) => {
    setBusyId(acc.id);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your session has expired. Log in again.");
      const { data, error } = await supabase.functions.invoke("delete-accountant", {
        body: { accountantId: acc.id },
        headers: { Authorization: `Bearer ${token}` },
      });
      if (error) throw new Error(error.message || "Could not delete accountant.");
      if (data?.error) throw new Error(data.error);
      showToast("Accountant deleted permanently");
      load();
    } catch (err) {
      showToast(err.message || "Could not delete accountant.");
    } finally {
      setBusyId(null);
    }
  };

  const activeOperators = operators.filter((op) => op.status !== "archived");
  const archivedOperators = operators.filter((op) => op.status === "archived");
  const visibleOperators = tab === "archived" ? archivedOperators : activeOperators;

  const renderStatus = (status) => {
    const meta = STATUS_META[status] || STATUS_META.suspended;
    return <Badge tone={meta.tone}>{meta.label}</Badge>;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Team</h1>
          <p className="text-sm text-slate-400 mt-0.5">Operator logins for factory/site staff — assign one or more companies; operators switch between them</p>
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

      <div className="flex gap-2 overflow-x-auto pb-1">
        <FilterChip active={tab === "active"} onClick={() => setTab("active")}>Active team ({activeOperators.length})</FilterChip>
        <FilterChip active={tab === "archived"} onClick={() => setTab("archived")}>Archived ({archivedOperators.length})</FilterChip>
      </div>

      {loading && <p className="text-center text-sm text-slate-400 py-10">Loading…</p>}

      {!loading && tab === "active" && activeOperators.length === 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-10 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">No operators added yet.</p>
          <p className="text-xs text-slate-400">Add an operator to let them mark attendance and record advances for one or more of your companies, without seeing anything else. Their password is 11223344.</p>
        </div>
      )}

      {!loading && tab === "archived" && archivedOperators.length === 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-10 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">No archived operators.</p>
          <p className="text-xs text-slate-400">Archiving hides an operator and blocks their login while keeping all attendance, advances and activity history. You can restore them here at any time.</p>
        </div>
      )}

      {!loading && visibleOperators.length > 0 && (
        <div className="space-y-3">
          {visibleOperators.map((op) => {
            const assignedIds = op.companyIds || [];
            const assignedCompanies = assignedIds
              .map((id) => companies.find((c) => c.id === id))
              .filter(Boolean);
            const archived = op.status === "archived";
            return (
              <div key={op.id} className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4 sm:p-5 ${archived ? "opacity-90" : ""}`}>
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{op.email}</p>
                    <p className="text-xs text-slate-400">
                      {assignedCompanies.length > 0
                        ? assignedCompanies.map((c) => c.name).join(" · ")
                        : "No companies assigned"}
                      {archived && op.archived_at ? ` · Archived ${fmtDate(op.archived_at)}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {renderStatus(op.status)}
                    {archived ? (
                      <>
                        <button
                          onClick={() => setArchived(op, false)}
                          disabled={busyId === op.id}
                          className="inline-flex items-center gap-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950 disabled:opacity-50"
                        >
                          <Icon name="restore" size={13} /> Restore
                        </button>
                        <button
                          onClick={() => setConfirmDelete(op)}
                          disabled={busyId === op.id}
                          title="Delete operator permanently"
                          className="inline-flex items-center gap-1 text-xs rounded-lg border border-rose-200 dark:border-rose-900 px-2.5 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950 disabled:opacity-50"
                        >
                          <Icon name="trash" size={13} /> Delete
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => setEditCompaniesFor(op)}
                          title="Edit assigned companies"
                          className="inline-flex items-center gap-1 text-xs rounded-lg border border-indigo-200 dark:border-indigo-900 px-2.5 py-1.5 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950"
                        >
                          <Icon name="building" size={13} /> Edit companies
                        </button>
                        <button
                          onClick={() => toggleStatus(op)}
                          className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950"
                        >
                          {op.status === "active" ? "Suspend" : "Reactivate"}
                        </button>
                        <button
                          onClick={() => setConfirmArchive(op)}
                          title="Archive operator (block login, keep history)"
                          className="inline-flex items-center gap-1 text-xs rounded-lg border border-amber-200 dark:border-amber-900 px-2.5 py-1.5 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950"
                        >
                          <Icon name="archive" size={13} /> Archive
                        </button>
                        <button
                          onClick={() => setConfirmDelete(op)}
                          disabled={busyId === op.id}
                          title="Delete operator permanently"
                          className="inline-flex items-center gap-1 text-xs rounded-lg border border-rose-200 dark:border-rose-900 px-2.5 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950 disabled:opacity-50"
                        >
                          <Icon name="trash" size={13} /> Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {!archived ? (
                  <div className="flex items-center gap-x-5 gap-y-2 flex-wrap mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <PermissionToggle label="Mark attendance" value={op.can_mark_attendance} onChange={() => togglePermission(op, "can_mark_attendance")} />
                    <PermissionToggle label="Add advances" value={op.can_add_advances} onChange={() => togglePermission(op, "can_add_advances")} />
                    <span className="text-[11px] text-slate-400 sm:ml-auto">One permission set for all assigned companies</span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    Login is blocked while archived. Restore this operator to change their permissions.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-slate-400 leading-relaxed">
        Suspend temporarily blocks sign-in. Archive hides the operator from the active team, blocks sign-in and keeps all history so you can restore them later. Delete permanently removes the operator login; attendance, advances, payments and the activity log are kept.
      </p>

      {/* Accountants: money-only logins on the owner web app */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Accountants</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Money-only logins for the owner web app — can add, edit and delete advances, payments and deductions across all your companies, with wages and attendance read-only
            </p>
          </div>
          <button
            onClick={() => setInviteAccountantOpen(true)}
            disabled={companies.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-200 disabled:opacity-50"
          >
            <Icon name="plus" size={16} /> Add Accountant
          </button>
        </div>

        {accountants.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-8 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">No accountants added yet.</p>
            <p className="text-xs text-slate-400">Add an accountant to let them handle advances, payments and deductions without touching attendance, employees or settings. Their password is 11223344.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {accountants.map((acc) => {
              const archived = acc.status === "archived";
              return (
                <div key={acc.id} className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4 sm:p-5 ${archived ? "opacity-90" : ""}`}>
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{acc.email}</p>
                      <p className="text-xs text-slate-400">
                        All owner companies · Advances, payments & deductions{archived && acc.archived_at ? ` · Archived ${fmtDate(acc.archived_at)}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {renderStatus(acc.status)}
                      {archived ? (
                        <>
                          <button onClick={() => setAccountantArchived(acc, false)} disabled={busyId === acc.id} className="inline-flex items-center gap-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950 disabled:opacity-50">
                            <Icon name="restore" size={13} /> Restore
                          </button>
                          <button onClick={() => setConfirmAccountantDelete(acc)} disabled={busyId === acc.id} title="Delete accountant permanently" className="inline-flex items-center gap-1 text-xs rounded-lg border border-rose-200 dark:border-rose-900 px-2.5 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950 disabled:opacity-50">
                            <Icon name="trash" size={13} /> Delete
                          </button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => toggleAccountantStatus(acc)} className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950">
                            {acc.status === "active" ? "Suspend" : "Reactivate"}
                          </button>
                          <button onClick={() => setConfirmAccountantArchive(acc)} title="Archive accountant (block login)" className="inline-flex items-center gap-1 text-xs rounded-lg border border-amber-200 dark:border-amber-900 px-2.5 py-1.5 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950">
                            <Icon name="archive" size={13} /> Archive
                          </button>
                          <button onClick={() => setConfirmAccountantDelete(acc)} disabled={busyId === acc.id} title="Delete accountant permanently" className="inline-flex items-center gap-1 text-xs rounded-lg border border-rose-200 dark:border-rose-900 px-2.5 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950 disabled:opacity-50">
                            <Icon name="trash" size={13} /> Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {inviteOpen && (
        <InviteModal
          companies={companies}
          onClose={() => setInviteOpen(false)}
          onAdded={() => { setInviteOpen(false); showToast("Operator added — log in with password 11223344."); load(); }}
        />
      )}

      {inviteAccountantOpen && (
        <InviteAccountantModal
          onClose={() => setInviteAccountantOpen(false)}
          onAdded={() => { setInviteAccountantOpen(false); showToast("Accountant added — log in with password 11223344."); load(); }}
        />
      )}

      {editCompaniesFor && (
        <EditCompaniesModal
          operator={editCompaniesFor}
          companies={companies}
          onClose={() => setEditCompaniesFor(null)}
          onSaved={() => { setEditCompaniesFor(null); showToast("Companies updated"); load(); }}
        />
      )}

      <ConfirmDialog
        open={!!confirmArchive}
        danger={false}
        title="Archive operator?"
        message={`${confirmArchive?.email || "This operator"} will be blocked from signing in and moved out of the active team. Their attendance, advances and activity history are kept, and you can restore them from the Archived tab.`}
        onCancel={() => setConfirmArchive(null)}
        onConfirm={() => { const op = confirmArchive; setConfirmArchive(null); setArchived(op, true); }}
      />

      <ConfirmDialog
        open={!!confirmAccountantArchive}
        danger={false}
        title="Archive accountant?"
        message={`${confirmAccountantArchive?.email || "This accountant"} will be blocked from signing in and moved out of the active list. Their entered advances, payments and deductions are kept, and you can restore them later.`}
        onCancel={() => setConfirmAccountantArchive(null)}
        onConfirm={() => { const acc = confirmAccountantArchive; setConfirmAccountantArchive(null); setAccountantArchived(acc, true); }}
      />

      <PasswordConfirmDialog
        open={!!confirmDelete}
        name={confirmDelete?.email}
        title="Delete operator permanently?"
        description={(
          <>
            You are about to permanently delete the operator login for <span className="font-semibold text-slate-800 dark:text-slate-100">{confirmDelete?.email}</span>. They will no longer be able to sign in. Attendance, advances, payments and the activity log they recorded are kept.
          </>
        )}
        warning={(
          <>
            <span className="font-semibold">Recommended: archive instead.</span> Archived operators are blocked from signing in but can be restored at any time — nothing is lost.
          </>
        )}
        confirmLabel={busyId ? "Deleting…" : "Delete operator"}
        wrongPasswordHint="Incorrect password. Try again, or archive the operator instead."
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { const op = confirmDelete; setConfirmDelete(null); deleteOperator(op); }}
      />

      <PasswordConfirmDialog
        open={!!confirmAccountantDelete}
        name={confirmAccountantDelete?.email}
        title="Delete accountant permanently?"
        description={(
          <>
            You are about to permanently delete the accountant login for <span className="font-semibold text-slate-800 dark:text-slate-100">{confirmAccountantDelete?.email}</span>. They will no longer be able to sign in. Advances, payments and deductions they recorded are kept.
          </>
        )}
        warning={(
          <>
            <span className="font-semibold">Recommended: archive instead.</span> Archived accountants are blocked from signing in but can be restored at any time — nothing is lost.
          </>
        )}
        confirmLabel={busyId ? "Deleting…" : "Delete accountant"}
        wrongPasswordHint="Incorrect password. Try again, or archive the accountant instead."
        onCancel={() => setConfirmAccountantDelete(null)}
        onConfirm={() => { const acc = confirmAccountantDelete; setConfirmAccountantDelete(null); deleteAccountant(acc); }}
      />

      {toast && (
        <div className="fixed bottom-4 right-4 z-[60] bg-slate-800 text-white text-sm px-4 py-2.5 rounded-lg shadow-lg">{toast}</div>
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

function CompanyChecklist({ companies, selectedIds, onToggle }) {
  return (
    <div className="space-y-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-2 max-h-44 overflow-y-auto">
      {companies.map((c) => (
        <label key={c.id} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900 cursor-pointer">
          <input
            type="checkbox"
            checked={selectedIds.includes(c.id)}
            onChange={() => onToggle(c.id)}
            className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-indigo-600"
          />
          <span className="truncate">{c.name}</span>
        </label>
      ))}
    </div>
  );
}

function InviteModal({ companies, onClose, onAdded }) {
  const [selectedCompanyIds, setSelectedCompanyIds] = useState(() => (companies[0]?.id ? [companies[0].id] : []));
  const [email, setEmail] = useState("");
  const [canMarkAttendance, setCanMarkAttendance] = useState(true);
  const [canAddAdvances, setCanAddAdvances] = useState(true);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const toggleCompany = (id) => {
    setSelectedCompanyIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submit = async () => {
    if (!email.trim() || selectedCompanyIds.length === 0) {
      return setError("Email and at least one company are required.");
    }
    setSending(true);
    setError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const { data, error: fnError } = await supabase.functions.invoke("invite-operator", {
        body: {
          email: email.trim(),
          companyIds: selectedCompanyIds,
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
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-sm sm:rounded-2xl rounded-t-2xl shadow-xl p-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">Add Operator</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"><Icon name="x" size={18} /></button>
        </div>

        <div className="mb-3">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Companies</span>
          <CompanyChecklist companies={companies} selectedIds={selectedCompanyIds} onToggle={toggleCompany} />
          <span className="block text-[11px] text-slate-400 mt-1">Select one or more companies. You can change this later with Edit companies.</span>
        </div>
        <label className="block mb-3">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Operator email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="factory@example.com" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm dark:bg-slate-950 dark:text-slate-100" />
        </label>

        <div className="flex items-center gap-5 mb-4">
          <PermissionToggle label="Mark attendance" value={canMarkAttendance} onChange={() => setCanMarkAttendance((v) => !v)} />
          <PermissionToggle label="Add advances" value={canAddAdvances} onChange={() => setCanAddAdvances((v) => !v)} />
        </div>

        <p className="text-xs text-slate-400 mb-2">
          They'll only see the selected companies and can switch between them in the operator app. They can never see your other companies or any other data, and these permissions apply to every assigned company.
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

function InviteAccountantModal({ onClose, onAdded }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!email.trim()) return setError("Email is required.");
    setSending(true);
    setError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const { data, error: fnError } = await supabase.functions.invoke("invite-accountant", {
        body: { email: email.trim() },
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      onAdded();
    } catch (err) {
      setError(err.message || "Could not add accountant.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-sm sm:rounded-2xl rounded-t-2xl shadow-xl p-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">Add Accountant</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"><Icon name="x" size={18} /></button>
        </div>

        <label className="block mb-3">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Accountant email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="accounts@example.com" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm dark:bg-slate-950 dark:text-slate-100" />
        </label>

        <p className="text-xs text-slate-400 mb-2">
          They'll sign in on the main SalaryBook web app with access to all your companies: read-only wages and attendance, plus full add/edit/delete on advances, payments and deductions in unlocked cycles. They cannot mark attendance or change employees, companies, locks or settings.
        </p>
        <p className="text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950 rounded-lg px-3 py-2 mb-4">
          No email is sent. Give them this password: <span className="font-semibold">11223344</span>.
        </p>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400 mb-4">{error}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-700 dark:text-slate-200">Cancel</button>
          <button onClick={submit} disabled={sending} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-3.5 py-2 disabled:opacity-50">
            {sending ? "Adding…" : "Add Accountant"}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditCompaniesModal({ operator, companies, onClose, onSaved }) {
  const companyIds = new Set(companies.map((c) => c.id));
  const [selectedIds, setSelectedIds] = useState(() => (operator.companyIds || []).filter((id) => companyIds.has(id)));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const toggleCompany = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submit = async () => {
    if (selectedIds.length === 0) return setError("Select at least one company for this operator.");
    setSaving(true);
    setError("");
    try {
      const { error: rpcError } = await supabase.rpc("set_operator_companies", {
        p_operator_id: operator.id,
        p_company_ids: selectedIds,
      });
      if (rpcError) throw rpcError;
      onSaved();
    } catch (err) {
      setError(err.message || "Could not update companies.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-sm sm:rounded-2xl rounded-t-2xl shadow-xl p-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">Edit companies</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"><Icon name="x" size={18} /></button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
          Choose which companies <span className="font-medium text-slate-700 dark:text-slate-200">{operator.email}</span> can access. Their attendance and advance permissions stay the same across all selected companies.
        </p>

        <CompanyChecklist companies={companies} selectedIds={selectedIds} onToggle={toggleCompany} />
        <span className="block text-[11px] text-slate-400 mt-2">Changes take effect the next time the operator opens or refreshes the app. Removing a company only removes access; its data is never deleted.</span>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400 mt-4">{error}</p>}

        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-700 dark:text-slate-200">Cancel</button>
          <button onClick={submit} disabled={saving} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-3.5 py-2 disabled:opacity-50">
            {saving ? "Saving…" : "Save companies"}
          </button>
        </div>
      </div>
    </div>
  );
}
