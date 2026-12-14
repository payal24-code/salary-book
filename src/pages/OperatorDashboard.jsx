import { useEffect, useState, useCallback } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../lib/AuthContext";
import { inr, currentMonthKey } from "../lib/utils";
import Icon from "../components/Icon";

export default function OperatorDashboard() {
  const { operatorInfo, signOut, user } = useAuth();
  const [company, setCompany] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [records, setRecords] = useState([]); // this month's monthly_records
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [advanceFor, setAdvanceFor] = useState(null); // employee being given an advance

  const month = currentMonthKey();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [co, emps, recs] = await Promise.all([
      supabase.from("companies").select("id, name, location").eq("id", operatorInfo.company_id).single(),
      supabase.from("employees").select("id, name, daily_wage, ot_rate").eq("company_id", operatorInfo.company_id).order("name"),
      supabase.from("monthly_records").select("*").eq("month", month),
    ]);
    if (co.error) setError(co.error.message);
    setCompany(co.data || null);
    setEmployees(emps.data || []);
    setRecords(recs.data || []);
    setLoading(false);
  }, [operatorInfo.company_id, month]);

  useEffect(() => { load(); }, [load]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  };

  const saveAttendance = async (employeeId, presentDays, otHours) => {
    const existing = records.find((r) => r.employee_id === employeeId && r.month === month);
    let result;
    if (existing) {
      result = await supabase
        .from("monthly_records")
        .update({ present_days: presentDays, ot_hours: otHours })
        .eq("id", existing.id);
    } else {
      result = await supabase.from("monthly_records").insert({
        employee_id: employeeId,
        month,
        present_days: presentDays,
        ot_hours: otHours,
        entered_by: user.id,
        user_id: operatorInfo.owner_id,
      });
    }
    if (result.error) {
      // Most likely cause: this entry is outside the editable window and
      // is now locked, or the owner has turned this permission off.
      setError("Could not save: " + result.error.message);
      return;
    }
    showToast("Attendance saved");
    load();
  };

  const addAdvance = async (employeeId, date, amount, note) => {
    const { error } = await supabase.from("advances").insert({
      employee_id: employeeId,
      date,
      amount,
      note: note || "Advance payment",
      entered_by: user.id,
      user_id: operatorInfo.owner_id,
    });
    if (error) {
      setError("Could not save advance: " + error.message);
      return;
    }
    setAdvanceFor(null);
    showToast("Advance recorded");
  };

  if (operatorInfo.status === "suspended") {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
        <div className="max-w-sm text-center">
          <p className="text-sm text-rose-600 font-medium mb-2">This login has been suspended.</p>
          <p className="text-xs text-slate-400 mb-5">Contact your company owner if you believe this is a mistake.</p>
          <button onClick={signOut} className="text-sm text-indigo-600 hover:text-indigo-700">Sign out</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-100">
        <div className="flex items-center justify-between px-4 sm:px-6 h-16 max-w-3xl mx-auto">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0 font-bold text-sm">₹</div>
            <div className="leading-tight">
              <p className="text-sm font-bold text-slate-800">{company?.name || "Loading…"}</p>
              <p className="text-[11px] text-slate-400">Attendance & Advances</p>
            </div>
          </div>
          <button onClick={signOut} className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1">
            <Icon name="logout" size={14} /> Sign out
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-4">
        {loading && <p className="text-center text-sm text-slate-400 py-10">Loading…</p>}
        {error && <p className="text-sm text-rose-600 bg-rose-50 rounded-lg px-4 py-2.5">{error}</p>}

        {!loading && employees.length === 0 && (
          <p className="text-center text-sm text-slate-400 py-10">No employees have been added to this company yet.</p>
        )}

        {employees.map((e) => {
          const rec = records.find((r) => r.employee_id === e.id);
          return (
            <EmployeeRow
              key={e.id}
              employee={e}
              record={rec}
              canMarkAttendance={operatorInfo.can_mark_attendance}
              canAddAdvances={operatorInfo.can_add_advances}
              onSaveAttendance={saveAttendance}
              onOpenAdvance={() => setAdvanceFor(e)}
            />
          );
        })}
      </main>

      {advanceFor && (
        <AdvanceModal
          employee={advanceFor}
          onClose={() => setAdvanceFor(null)}
          onSubmit={(date, amount, note) => addAdvance(advanceFor.id, date, amount, note)}
        />
      )}

      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-sm px-4 py-2 rounded-lg shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

function EmployeeRow({ employee, record, canMarkAttendance, canAddAdvances, onSaveAttendance, onOpenAdvance }) {
  const [presentDays, setPresentDays] = useState(record?.present_days ?? "");
  const [otHours, setOtHours] = useState(record?.ot_hours ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPresentDays(record?.present_days ?? "");
    setOtHours(record?.ot_hours ?? "");
  }, [record?.present_days, record?.ot_hours]);

  const save = async () => {
    setSaving(true);
    await onSaveAttendance(employee.id, Number(presentDays) || 0, Number(otHours) || 0);
    setSaving(false);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-semibold shrink-0">
            {employee.name.split(" ").map((n) => n[0]).slice(0, 2).join("")}
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-800">{employee.name}</p>
            <p className="text-xs text-slate-400">{inr(employee.daily_wage)}/day · {inr(employee.ot_rate)}/hr OT</p>
          </div>
        </div>
        {canAddAdvances && (
          <button onClick={onOpenAdvance} className="text-xs text-indigo-600 hover:text-indigo-700 font-medium flex items-center gap-1">
            <Icon name="plus" size={13} /> Advance
          </button>
        )}
      </div>

      {canMarkAttendance ? (
        <div className="flex items-end gap-3 flex-wrap">
          <label className="block">
            <span className="block text-[11px] font-medium text-slate-500 mb-1">Present days</span>
            <input
              type="number" min="0" max="31" value={presentDays}
              onChange={(e) => setPresentDays(e.target.value)}
              className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </label>
          <label className="block">
            <span className="block text-[11px] font-medium text-slate-500 mb-1">OT hours</span>
            <input
              type="number" min="0" value={otHours}
              onChange={(e) => setOtHours(e.target.value)}
              className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </label>
          <button
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium px-3.5 py-2 transition-colors disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-400">You don't have permission to mark attendance.</p>
      )}
    </div>
  );
}

function AdvanceModal({ employee, onClose, onSubmit }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!amount || Number(amount) <= 0) return setError("Enter a valid amount.");
    setSaving(true);
    await onSubmit(date, Number(amount), note.trim());
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-sm sm:rounded-2xl rounded-t-2xl shadow-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-800">Advance — {employee.name}</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 text-slate-400"><Icon name="x" size={18} /></button>
        </div>
        <label className="block mb-3">
          <span className="block text-xs font-medium text-slate-500 mb-1.5">Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        </label>
        <label className="block mb-3">
          <span className="block text-xs font-medium text-slate-500 mb-1.5">Amount (₹)</span>
          <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        </label>
        <label className="block mb-3">
          <span className="block text-xs font-medium text-slate-500 mb-1.5">Note</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Medical expense" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        </label>
        {error && <p className="text-xs text-rose-600 mb-3">{error}</p>}
        <div className="flex justify-end gap-2 mt-2">
          <button onClick={onClose} className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-700">Cancel</button>
          <button onClick={submit} disabled={saving} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-3.5 py-2 disabled:opacity-50">
            {saving ? "Saving…" : "Add Advance"}
          </button>
        </div>
      </div>
    </div>
  );
}
