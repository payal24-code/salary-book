import { useCallback, useMemo, useState } from "react";
import { useAuth } from "../lib/AuthContext";
import { useAccountantData } from "../lib/accountantData";
import { buildAdvanceLedger, advanceUsedInMonth, advanceBalance } from "../lib/advanceLedger";
import { cycleDateRange, cycleKeyForDate, formatCycleRange, todayISO } from "../lib/attendance";
import { availableMonthKeys, inr } from "../lib/utils";
import Icon from "../components/Icon";
import ThemeSelector from "../components/ThemeSelector";
import { Button, ConfirmDialog, Field, Modal, TextInput, inputCls } from "../components/UI";

const MONEY_LABELS = {
  advance: "Advance",
  payment: "Payment",
  deduction: "Deduction",
};

/** Read-only, money-only dashboard for accountant logins on the owner web app. */
export default function AccountantDashboard() {
  const { user, signOut, accountantInfo } = useAuth();
  const [toasts, setToasts] = useState([]);
  const pushToast = useCallback((msg, tone = "success") => {
    const id = `toast_${Date.now()}_${Math.random()}`;
    setToasts((t) => [...t, { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3000);
  }, []);
  const data = useAccountantData(accountantInfo?.owner_id, pushToast);
  const [companyId, setCompanyId] = useState("");
  const [month, setMonth] = useState("");
  const [detailEmployeeId, setDetailEmployeeId] = useState(null);
  const [form, setForm] = useState(null); // { kind, employeeId, entryId?, date, amount, note }
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [saving, setSaving] = useState(false);

  const activeEmployees = useMemo(() => data.employees.filter((e) => !e.archived), [data.employees]);
  const selectedCompany = useMemo(
    () => data.companies.find((c) => c.id === companyId) || data.companies[0] || null,
    [data.companies, companyId],
  );
  const allMonthKeys = useMemo(
    () => availableMonthKeys({
      companies: data.companies,
      employees: activeEmployees,
      dates: [...data.advances, ...data.payments, ...data.attendanceDays],
      keys: [...data.monthlyRecords.map((r) => r.month), ...data.deductions.map((d) => d.month), ...data.monthLocks.map((l) => l.month)],
    }),
    [data.companies, activeEmployees, data.advances, data.payments, data.attendanceDays, data.monthlyRecords, data.deductions, data.monthLocks],
  );
  const activeMonth = month && allMonthKeys.includes(month)
    ? month
    : (selectedCompany ? cycleKeyForDate(selectedCompany, todayISO()) : allMonthKeys[allMonthKeys.length - 1] || "");

  const inCycle = useCallback((employeeId, key, date) => {
    const emp = activeEmployees.find((e) => e.id === employeeId);
    const company = data.companies.find((c) => c.id === emp?.companyId);
    if (!company) return false;
    const { start, end } = cycleDateRange(company, key);
    return date >= start && date <= end;
  }, [activeEmployees, data.companies]);

  const deductionFor = useCallback((employeeId, key) => {
    return data.deductions.find((d) => d.employeeId === employeeId && d.month === key)?.amount
      ?? data.monthlyRecords.find((r) => r.employeeId === employeeId && r.month === key)?.deduction
      ?? 0;
  }, [data.deductions, data.monthlyRecords]);

  // Mirrors the owner app's gross/payable calculation exactly (including
  // extra paid days and late charges), only without any edit controls.
  const grossFor = useCallback((employeeId, key) => {
    const rec = data.monthlyRecords.find((r) => r.employeeId === employeeId && r.month === key);
    const emp = activeEmployees.find((e) => e.id === employeeId);
    if (!emp) return { gross: 0, lateCharge: 0, netPayable: 0, presentDays: 0, regularDays: 0, otHours: 0, extraDays: 0, lateMarks: 0 };
    const company = data.companies.find((c) => c.id === emp.companyId);
    const { start, end } = cycleDateRange(company, key);
    const daily = data.attendanceDays.filter((d) => d.employeeId === employeeId && d.day >= start && d.day <= end);
    const regularDays = daily.length ? daily.filter((d) => d.status === "present").length : (rec?.presentDays || 0);
    const otHours = daily.length
      ? daily.filter((d) => d.status === "present").reduce((s, d) => s + (d.otHours || 0), 0)
      : (rec?.otHours || 0);
    const lateMarks = daily.filter((d) => d.status === "present").reduce((s, d) => s + (d.lateMarks || 0), 0);
    const extraDays = daily.filter((d) => d.status === "present" && d.extraDay).length;
    const presentDays = regularDays + extraDays;
    const basic = regularDays * emp.dailyWage;
    const ot = otHours * emp.otRate;
    const extraPay = extraDays * emp.dailyWage;
    const gross = basic + ot + extraPay;
    const lateCharge = lateMarks * emp.otRate;
    return { presentDays, regularDays, otHours, lateMarks, extraDays, basic, ot, extraPay, gross, lateCharge, netPayable: gross - lateCharge };
  }, [data.attendanceDays, data.monthlyRecords, activeEmployees, data.companies]);

  const advanceLedger = useMemo(
    () => buildAdvanceLedger({
      employees: activeEmployees, companies: data.companies,
      advances: data.advances, payments: data.payments, grossFor, deductionFor,
    }),
    [activeEmployees, data.companies, data.advances, data.payments, grossFor, deductionFor],
  );
  const advanceAppliedFor = useCallback((id, key) => advanceUsedInMonth(advanceLedger, id, key), [advanceLedger]);
  const advanceBalanceFor = useCallback((id) => advanceBalance(advanceLedger, id), [advanceLedger]);

  const companyEmployees = useMemo(
    () => activeEmployees.filter((e) => e.companyId === selectedCompany?.id),
    [activeEmployees, selectedCompany],
  );

  const rows = useMemo(() => companyEmployees.map((emp) => {
    const g = grossFor(emp.id, activeMonth);
    const deduction = deductionFor(emp.id, activeMonth);
    const advApplied = advanceAppliedFor(emp.id, activeMonth);
    const paid = data.payments
      .filter((p) => p.employeeId === emp.id && inCycle(emp.id, activeMonth, p.date))
      .reduce((s, p) => s + p.amount, 0);
    const advancesGiven = data.advances
      .filter((a) => a.employeeId === emp.id && inCycle(emp.id, activeMonth, a.date))
      .reduce((s, a) => s + a.amount, 0);
    const outstanding = g.netPayable - deduction - advApplied - paid;
    return {
      emp, gross: g, deduction, advApplied, paid, advancesGiven,
      outstanding, balance: advanceBalanceFor(emp.id),
    };
  }), [companyEmployees, grossFor, activeMonth, deductionFor, advanceAppliedFor, data.payments, data.advances, inCycle, advanceBalanceFor]);

  const totals = useMemo(() => rows.reduce((acc, r) => ({
    payable: acc.payable + r.gross.netPayable,
    deduction: acc.deduction + r.deduction,
    paid: acc.paid + r.paid,
    advanceGiven: acc.advanceGiven + r.advancesGiven,
    outstanding: acc.outstanding + r.outstanding,
    balance: acc.balance + r.balance,
  }), { payable: 0, deduction: 0, paid: 0, advanceGiven: 0, outstanding: 0, balance: 0 }), [rows]);

  const isLocked = (key) => !!data.monthLocks.find((l) => l.companyId === selectedCompany?.id && l.month === key);
  const locked = isLocked(activeMonth);

  const openForm = (kind, employeeId, entry = null) => {
    const entryMonth = entry?.date ? cycleKeyForDate(selectedCompany, entry.date) : null;
    if (entryMonth && entryMonth !== activeMonth) {
      setMonth(entryMonth);
      setDetailEmployeeId(null);
    }
    const { start, end } = cycleDateRange(selectedCompany, entryMonth || activeMonth);
    let today = todayISO();
    if (today < start || today > end) today = end;
    setForm({
      kind, employeeId, entryId: entry?.id || null,
      date: entry?.date || today,
      amount: entry?.amount != null ? String(entry.amount) : "",
      note: entry?.note || "",
      minDate: start, maxDate: end,
      targetMonth: entryMonth || activeMonth,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form || saving) return;
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      pushToast?.("Enter an amount greater than 0.", "danger");
      return;
    }
    if (form.kind !== "deduction" && (form.date < form.minDate || form.date > form.maxDate)) {
      pushToast?.("Date must be inside the selected cycle.", "danger");
      return;
    }
    if (isLocked(form.targetMonth)) {
      pushToast?.("That cycle is locked. Ask the owner to unlock it first.", "danger");
      return;
    }
    setSaving(true);
    const fields = { date: form.date, amount, note: form.note.trim() };
    let ok = null;
    if (form.kind === "advance") {
      ok = form.entryId
        ? await data.updateAdvance(form.entryId, fields)
        : await data.addAdvance(form.employeeId, fields);
    } else if (form.kind === "payment") {
      ok = form.entryId
        ? await data.updatePayment(form.entryId, fields)
        : await data.addPayment(form.employeeId, fields);
    } else {
      ok = await data.saveDeduction(form.employeeId, form.targetMonth, amount, fields.note);
    }
    setSaving(false);
    if (ok !== null && ok !== false) {
      pushToast?.(`${MONEY_LABELS[form.kind]} ${form.entryId ? "updated" : "saved"} ✅`);
      setForm(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete || saving) return;
    setSaving(true);
    const { kind, entryId } = confirmDelete;
    let ok = null;
    if (kind === "advance") ok = await data.deleteAdvance(entryId);
    else if (kind === "payment") ok = await data.deletePayment(entryId);
    else ok = await data.deleteDeduction(entryId);
    setSaving(false);
    if (ok !== null && ok !== false) {
      pushToast?.(`${MONEY_LABELS[kind]} removed`, "danger");
      setConfirmDelete(null);
    }
  };

  const entriesFor = useCallback((employeeId) => {
    const advances = data.advances
      .filter((a) => a.employeeId === employeeId && inCycle(employeeId, activeMonth, a.date))
      .map((a) => ({ ...a, kind: "advance", label: "Advance given" }));
    const payments = data.payments
      .filter((p) => p.employeeId === employeeId && inCycle(employeeId, activeMonth, p.date))
      .map((p) => ({ ...p, kind: "payment", label: "Payment" }));
    const deductions = data.deductions
      .filter((d) => d.employeeId === employeeId && d.month === activeMonth)
      .map((d) => ({ ...d, date: `${d.month}-01`, kind: "deduction", label: "Deduction" }));
    return [...advances, ...payments, ...deductions].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [data.advances, data.payments, data.deductions, activeMonth, inCycle]);

  if (data.loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">Loading your data…</div>;
  }

  const formEmployee = form ? activeEmployees.find((e) => e.id === form.employeeId) : null;
  const detailEmployee = detailEmployeeId ? activeEmployees.find((e) => e.id === detailEmployeeId) : null;
  const detailRow = detailEmployee ? rows.find((r) => r.emp.id === detailEmployee.id) : null;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex">
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 sticky top-0 h-screen">
        <div className="flex items-center gap-2.5 px-5 h-16 border-b border-slate-100 dark:border-slate-800">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0 font-bold text-sm">₹</div>
          <div className="leading-tight">
            <p className="text-sm font-bold">SalaryBook</p>
            <p className="text-[11px] text-slate-400">Accountant</p>
          </div>
        </div>
        <div className="px-3 py-4">
          <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-sm font-medium">
            <Icon name="wallet" size={18} /> Accounts
          </div>
          <p className="px-3 mt-4 text-[11px] text-slate-400 leading-relaxed">
            Advances, payments and deductions only. Attendance, employees and settings are read-only.
          </p>
        </div>
        <div className="mt-auto p-3 space-y-2">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
          </div>
          <div className="px-1 pb-1">
            <p className="text-[11px] text-slate-400 mb-1.5">Appearance</p>
            <ThemeSelector />
          </div>
          <button onClick={signOut} className="w-full flex items-center gap-2 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-950 rounded-lg px-3 py-2 text-left transition-colors">
            <Icon name="logout" size={14} /> Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 px-4 sm:px-6 h-16">
            <div className="lg:hidden w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shrink-0">₹</div>
            <div className="min-w-0">
              <h1 className="text-base font-bold truncate">Accounts</h1>
              <p className="text-[11px] text-slate-400 truncate">
                {selectedCompany ? `${selectedCompany.name} · ${formatCycleRange(selectedCompany, activeMonth)}` : "No companies yet"}
              </p>
            </div>
            <div className="ml-auto">
              <ThemeSelector compact />
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Summary label="Net payable" value={inr(totals.payable)} sub="Wages after late charges" />
            <Summary label="Payments" value={inr(totals.paid)} sub="Recorded this cycle" />
            <Summary label="Deductions" value={inr(totals.deduction)} sub="This cycle" />
            <Summary label="Advance balance" value={inr(totals.balance)} sub={`${inr(totals.advanceGiven)} given this cycle`} />
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4 flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] flex-1 max-w-xs">
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Company</label>
              <select value={selectedCompany?.id || ""} onChange={(e) => { setCompanyId(e.target.value); setDetailEmployeeId(null); }} className={inputCls}>
                {data.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="min-w-[160px] flex-1 max-w-xs">
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Cycle / Month</label>
              <select value={activeMonth} onChange={(e) => { setMonth(e.target.value); setDetailEmployeeId(null); }} className={inputCls}>
                {[...allMonthKeys].reverse().map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            {locked && (
              <div className="flex items-center gap-1.5 rounded-lg bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200">
                <Icon name="lock" size={14} /> This cycle is locked — ask the owner to unlock it before making changes.
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <p className="text-sm font-semibold">Employees · {rows.length}</p>
              <p className="text-xs text-slate-400">Outstanding: <span className="font-semibold text-slate-700 dark:text-slate-200">{inr(totals.outstanding)}</span></p>
            </div>
            {rows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400">No active employees in this company.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-[11px] uppercase tracking-wide text-slate-400">
                    <tr>
                      <Th>Employee</Th><Th>Wage</Th><Th>Attendance</Th><Th>Gross</Th><Th>Deduction</Th>
                      <Th>Adv used</Th><Th>Paid</Th><Th>Outstanding</Th><Th>Adv balance</Th><Th className="text-right">Actions</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((r) => (
                      <tr key={r.emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-950/40">
                        <td className="px-3 py-2.5">
                          <button onClick={() => setDetailEmployeeId(r.emp.id)} className="text-left font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
                            {r.emp.name}
                            {r.emp.code && <span className="block text-[11px] text-slate-400 font-normal">{r.emp.code}</span>}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{inr(r.emp.dailyWage)}<span className="text-[11px] text-slate-400">/day</span></td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-500">
                          {r.gross.presentDays}d · OT {r.gross.otHours}h{r.gross.extraDays ? ` · +${r.gross.extraDays}x` : ""}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{inr(r.gross.netPayable)}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{r.deduction ? inr(r.deduction) : "—"}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-slate-500">{r.advApplied ? inr(r.advApplied) : "—"}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{r.paid ? inr(r.paid) : "—"}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap font-semibold">{inr(r.outstanding)}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-emerald-600 dark:text-emerald-400">{inr(r.balance)}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <ActionButton label="Advance" disabled={locked} onClick={() => openForm("advance", r.emp.id)} />
                            <ActionButton label="Payment" disabled={locked} onClick={() => openForm("payment", r.emp.id)} />
                            <ActionButton label="Deduction" disabled={locked} onClick={() => openForm("deduction", r.emp.id)} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Read-only employee breakdown + money entry history with edit/delete */}
      <Modal open={!!detailEmployee} onClose={() => setDetailEmployeeId(null)} title={detailEmployee ? `${detailEmployee.name} · ${activeMonth}` : ""}>
        {detailEmployee && detailRow && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <Detail label="Daily wage" value={inr(detailEmployee.dailyWage)} />
              <Detail label="OT rate" value={inr(detailEmployee.otRate)} />
              <Detail label="Present / OT / Extra" value={`${detailRow.gross.presentDays}d · ${detailRow.gross.otHours}h · ${detailRow.gross.extraDays}`} />
              <Detail label="Gross (incl. extra pay)" value={inr(detailRow.gross.gross)} />
              <Detail label="Late charge" value={inr(detailRow.gross.lateCharge)} />
              <Detail label="Net payable" value={inr(detailRow.gross.netPayable)} />
              <Detail label="Deduction" value={inr(detailRow.deduction)} />
              <Detail label="Advance applied" value={inr(detailRow.advApplied)} />
              <Detail label="Payments" value={inr(detailRow.paid)} />
              <Detail label="Outstanding" value={inr(detailRow.outstanding)} />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold">Money entries this cycle</h3>
                {locked && <span className="text-[11px] text-amber-600"><Icon name="lock" size={12} /> Locked</span>}
              </div>
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {entriesFor(detailEmployee.id).length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center">No advances, payments or deductions in this cycle.</p>
                ) : entriesFor(detailEmployee.id).map((entry) => (
                  <div key={`${entry.kind}_${entry.id}`} className="flex items-center gap-2 rounded-lg border border-slate-100 dark:border-slate-800 px-3 py-2 text-xs">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium">{entry.label} · {inr(entry.amount)}</p>
                      <p className="text-slate-400 truncate">
                        {entry.kind === "deduction" ? entry.month : entry.date}{entry.note ? ` · ${entry.note}` : ""}
                      </p>
                    </div>
                    <button disabled={locked} onClick={() => openForm(entry.kind, detailEmployee.id, entry)} className="p-1.5 rounded text-slate-500 hover:text-indigo-600 disabled:opacity-30" title="Edit">
                      <Icon name="edit" size={14} />
                    </button>
                    <button disabled={locked} onClick={() => setConfirmDelete({ kind: entry.kind, entryId: entry.id, label: entry.label })} className="p-1.5 rounded text-slate-500 hover:text-rose-600 disabled:opacity-30" title="Delete">
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button disabled={locked} onClick={() => openForm("advance", detailEmployee.id)}>Add advance</Button>
              <Button disabled={locked} onClick={() => openForm("payment", detailEmployee.id)}>Add payment</Button>
              <Button variant="secondary" disabled={locked} onClick={() => openForm("deduction", detailEmployee.id)}>Set deduction</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / edit money entry */}
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form ? `${form.entryId ? "Edit" : "Add"} ${MONEY_LABELS[form.kind]}${formEmployee ? ` · ${formEmployee.name}` : ""}` : ""}
      >
        {form && (
          <form onSubmit={handleSubmit} className="space-y-3">
            {form.kind !== "deduction" ? (
              <Field label="Date (within cycle)">
                <TextInput type="date" value={form.date} min={form.minDate} max={form.maxDate} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
              </Field>
            ) : (
              <p className="text-xs text-slate-500">Deduction applies to cycle <strong>{form.targetMonth}</strong>.</p>
            )}
            <Field label={form.kind === "deduction" ? "Deduction amount" : "Amount"}>
              <TextInput type="number" min="1" step="0.01" placeholder="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
            </Field>
            <Field label="Note (optional)">
              <TextInput placeholder="e.g. cash advance" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : form.entryId ? "Save changes" : "Save"}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmDelete}
        title={`Delete ${confirmDelete?.label || "entry"}?`}
        message="This removes the money entry and recalculates the employee's balance."
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />

      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white ${t.tone === "danger" ? "bg-rose-600" : "bg-slate-800"}`} style={{ animation: "fadeIn .15s ease-out" }}>
            <Icon name={t.tone === "danger" ? "alert" : "check"} size={16} className={t.tone === "danger" ? "" : "text-emerald-400"} />
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}

function Th({ children, className = "" }) {
  return <th className={`px-3 py-2 text-left font-semibold ${className}`}>{children}</th>;
}

function Summary({ label, value, sub }) {
  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-sm p-4">
      <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">{label}</p>
      <p className="text-xl font-bold mt-1">{value}</p>
      <p className="text-[11px] text-slate-400 mt-0.5 truncate">{sub}</p>
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 px-3 py-2">
      <p className="text-slate-400">{label}</p>
      <p className="font-semibold text-slate-800 dark:text-slate-100">{value}</p>
    </div>
  );
}

function ActionButton({ label, disabled, onClick }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
    >
      {label}
    </button>
  );
}
