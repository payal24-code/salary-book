import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import { Button, Badge, Row, FilterChip, StatCard, Modal, ConfirmDialog, ListTable, Field, TextInput, inputCls } from "../components/UI";
import PasswordConfirmDialog from "../components/PasswordConfirmDialog";
import { MonthlyRecordForm, AdvanceForm, PaymentForm, EmployeeForm, DeductionForm } from "../components/Forms";
import AttendanceGrid from "../components/AttendanceGrid";
import { inr, fmtDate } from "../lib/utils";
import { cycleDisplayLabel, cycleDisplayMonth, todayISO } from "../lib/attendance";

export default function EmployeeDetailPage({ ctx, employeeId, back }) {
  const {
    employees, companies, grossFor, deductionFor, outstandingFor, advances, payments,
    advancesForMonth, paymentsForMonth, advanceAppliedFor, advanceAppliedAll, advanceBalanceFor,
    attendanceDays, holidays, monthLockFor, cycleForCompany, activeCycleForCompany,
    upsertMonthlyRecord, addAdvance, deleteAdvance, addPayment, deletePayment,
    deleteEmployee, archiveEmployee, updateEmployee, transferEmployee,
    saveAttendanceDay, deleteAttendanceDay, bulkSaveAttendanceDays, fillAttendanceManually, setDeduction,
    months, allMonths, currentMonth,
  } = ctx;

  const employee = employees.find((e) => e.id === employeeId);
  const employeeCompanyId = employee?.companyId;
  const [month, setMonth] = useState(() => activeCycleForCompany(employeeCompanyId) || currentMonth);
  useEffect(() => {
    if (employeeCompanyId) setMonth(activeCycleForCompany(employeeCompanyId));
  }, [employeeCompanyId, activeCycleForCompany]);
  const [tab, setTab] = useState("overview");
  const [monthModal, setMonthModal] = useState(false);
  const [advModal, setAdvModal] = useState(false);
  const [payModal, setPayModal] = useState(false);
  const [editModal, setEditModal] = useState(false);
  const [transferTo, setTransferTo] = useState("");
  const [confirmArchiveEmp, setConfirmArchiveEmp] = useState(false);
  const [confirmDeleteEmp, setConfirmDeleteEmp] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(null);
  const [advScope, setAdvScope] = useState("all");
  const [dedModal, setDedModal] = useState(false);
  const [confirmDeleteDay, setConfirmDeleteDay] = useState(null);
  const [extraMonths, setExtraMonths] = useState([]);
  const [fillModal, setFillModal] = useState(false);
  const [fillCycle, setFillCycle] = useState("");
  const [fillPresentDays, setFillPresentDays] = useState("");
  const [fillOtHours, setFillOtHours] = useState("");
  const [confirmFillReplace, setConfirmFillReplace] = useState(false);

  if (!employee) {
    return (
      <div className="text-center py-20 text-slate-400">
        Employee not found.
        <div className="mt-3"><Button variant="secondary" onClick={back}><Icon name="arrowLeft" size={16} /> Back to Employees</Button></div>
      </div>
    );
  }

  const company = companies.find((c) => c.id === employee.companyId);
  const range = cycleForCompany(employee.companyId, month);
  const monthLabel = cycleDisplayLabel(company, month);
  const inRangeDate = (date) => (date < range.start ? range.start : date > range.end ? range.end : date);
  const { presentDays, regularDays, otHours, lateMarks, extraDays, extraPay, basic, ot, gross, lateCharge, netPayable } = grossFor(employee.id, month);
  const monthAdvances = advancesForMonth(employee.id, month);
  const monthPayments = paymentsForMonth(employee.id, month);
  const advTotal = monthAdvances.reduce((s, a) => s + a.amount, 0);
  const advApplied = advanceAppliedFor(employee.id, month);
  const advAppliedAll = advanceAppliedAll(employee.id);
  const advanceBalance = advanceBalanceFor(employee.id);
  const payTotal = monthPayments.reduce((s, p) => s + p.amount, 0);
  const deduction = deductionFor(employee.id, month);
  const outstanding = outstandingFor(employee.id, month);
  const lock = monthLockFor(employee.companyId, month);
  const employeeDays = attendanceDays.filter((d) => d.employeeId === employee.id && d.day >= range.start && d.day <= range.end);

  const empAdvancesAll = advances.filter((a) => a.employeeId === employee.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const empPaymentsAll = payments.filter((p) => p.employeeId === employee.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const totalAdvancesAll = empAdvancesAll.reduce((s, a) => s + a.amount, 0);
  const totalPaymentsAll = empPaymentsAll.reduce((s, p) => s + p.amount, 0);
  const recentKeys = months.map((m) => m.key);
  const olderMonths = allMonths.filter((m) => !recentKeys.includes(m.key));
  const chipKeys = [...new Set([...recentKeys, ...(recentKeys.includes(month) ? [] : [month])])].sort();
  const historyKeys = [...new Set([...recentKeys, ...extraMonths, ...(recentKeys.includes(month) ? [] : [month])])].sort();

  // Owner-only "Fill manually": pick any known cycle and enter its totals.
  const fillCycleOptions = [...new Set([...allMonths.map((m) => m.key), month])].sort().reverse();
  const activeFillCycle = fillCycle || month;
  const fillRange = cycleForCompany(employee.companyId, activeFillCycle);
  const fillLock = monthLockFor(employee.companyId, activeFillCycle);
  const fillDayCount = attendanceDays.filter((d) =>
    d.employeeId === employee.id && d.day >= fillRange.start && d.day <= fillRange.end).length;

  const openFillModal = () => {
    setFillCycle(month);
    const totals = grossFor(employee.id, month);
    setFillPresentDays(String(totals.presentDays));
    setFillOtHours(String(totals.otHours));
    setFillModal(true);
  };
  const changeFillCycle = (key) => {
    setFillCycle(key);
    const totals = grossFor(employee.id, key);
    setFillPresentDays(String(totals.presentDays));
    setFillOtHours(String(totals.otHours));
  };
  const submitFill = async () => {
    if (fillLock) return;
    const ok = await fillAttendanceManually(employee.id, activeFillCycle, {
      presentDays: Number(fillPresentDays) || 0,
      otHours: Number(fillOtHours) || 0,
    });
    if (ok !== false) {
      setFillModal(false);
      setConfirmFillReplace(false);
      if (activeFillCycle !== month) setMonth(activeFillCycle);
    }
  };

  return (
    <div className="space-y-6">
      <button onClick={back} className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"><Icon name="arrowLeft" size={15} /> Back to Employees</button>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center gap-4 sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-base font-semibold">
            {employee.name.split(" ").map((n) => n[0]).slice(0, 2).join("")}
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-800 dark:text-slate-100">{employee.name}</h1>
            <p className="text-sm text-slate-400">{[employee.code, company?.name].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="text-right"><p className="text-xs text-slate-400">Daily Wage</p><p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{inr(employee.dailyWage)}</p></div>
          <div className="text-right"><p className="text-xs text-slate-400">OT Rate</p><p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{inr(employee.otRate)}/hr</p></div>
          <div className="flex items-center gap-2">
            <select value={transferTo} onChange={(e) => setTransferTo(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-600 dark:text-slate-300">
              <option value="">Transfer to…</option>
              {companies.filter((c) => c.id !== employee.companyId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <Button variant="secondary" disabled={!transferTo} onClick={() => { transferEmployee(employee.id, transferTo); setTransferTo(""); }}>
              <Icon name="building" size={14} /> Transfer
            </Button>
          </div>
          <Button variant="secondary" onClick={() => setEditModal(true)}><Icon name="edit" size={14} /> Edit</Button>
          <Button variant="secondary" onClick={() => setConfirmArchiveEmp(true)} title="Archive (freeze and hide)"><Icon name="archive" size={14} /> Archive</Button>
          <Button variant="danger" onClick={() => setConfirmDeleteEmp(true)} title="Delete permanently"><Icon name="trash" size={14} /></Button>
        </div>
      </div>

      <div className="flex items-center gap-1 border-b border-slate-100 dark:border-slate-800 overflow-x-auto">
        {[{ key: "overview", label: "Overview" }, { key: "daily", label: "Daily Attendance" }, { key: "monthly", label: "Monthly Salary" }, { key: "advances", label: "Advances" }, { key: "payments", label: "Payments" }, { key: "history", label: "Monthly History" }].map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${tab === t.key ? "border-indigo-600 dark:border-indigo-400 text-indigo-700 dark:text-indigo-300" : "border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {(tab === "overview" || tab === "daily" || tab === "monthly" || tab === "advances" || tab === "payments") && (
        <div className="flex items-center gap-2 flex-wrap">
          <Icon name="calendar" size={15} className="text-slate-400" />
          <span className="text-xs text-slate-400 mr-1">Viewing:</span>
          <div className="flex gap-1.5 flex-wrap">
            {chipKeys.map((key) => <FilterChip key={key} active={month === key} onClick={() => setMonth(key)}>{cycleDisplayMonth(company, key)}</FilterChip>)}
          </div>
          {olderMonths.length > 0 && (
            <select
              aria-label="More months"
              value={recentKeys.includes(month) ? "" : month}
              onChange={(e) => { if (e.target.value) setMonth(e.target.value); }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300"
            >
              <option value="">More months…</option>
              {olderMonths.slice().reverse().map((m) => (
                <option key={m.key} value={m.key}>{cycleDisplayMonth(company, m.key)}</option>
              ))}
            </select>
          )}
          <span className="text-[11px] text-slate-400">{range.start} → {range.end}</span>
        </div>
      )}

      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard icon="clock" label="Present Days" value={presentDays} tone="sky" />
            <StatCard icon="trending" label="OT Hours" value={otHours} tone="indigo" />
            <StatCard icon="alert" label="Late Marks" value={lateMarks} tone="rose" />
            <StatCard icon="wallet" label="Gross Salary" value={inr(gross)} tone="amber" />
            <StatCard icon="receipt" label="Outstanding" value={inr(outstanding)} tone="rose" />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">Salary Breakdown — {monthLabel}</h3>
              <div className="space-y-2.5 text-sm">
                <Row label={`Basic Salary (${regularDays ?? presentDays} days × ${inr(employee.dailyWage)})`} value={inr(basic)} />
                <Row label={`Overtime (${otHours} hrs × ${inr(employee.otRate)})`} value={inr(ot)} />
                <Row label={`Extra Paid Days (${extraDays || 0} × ${inr(employee.dailyWage)})`} value={inr(extraPay || 0)} tone={extraDays ? "indigo" : undefined} />
                <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5"><Row label="Gross Salary" value={inr(gross)} bold /></div>
                <Row label={`Late Marks (${lateMarks} × ${inr(employee.otRate)})`} value={"- " + inr(lateCharge)} tone="amber" />
                <Row label="Salary After Late Marks" value={inr(netPayable)} />
                <Row label="Other Deductions" value={"- " + inr(deduction)} tone="amber" />
                <Row label="Advance Used This Cycle" value={"- " + inr(advApplied)} tone="amber" />
                <Row label="Payments This Cycle" value={"- " + inr(payTotal)} tone="green" />
                <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5"><Row label="Outstanding Salary" value={inr(outstanding)} bold tone={outstanding > 0 ? "rose" : "green"} /></div>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">All-time Summary</h3>
              <div className="space-y-2.5 text-sm">
                <Row label="Advance Given (all cycles)" value={inr(totalAdvancesAll)} />
                <Row label="Advance Used (all cycles)" value={inr(advAppliedAll)} />
                <Row label="Unused Advance Carried Forward" value={inr(advanceBalance)} bold tone="amber" />
                <Row label="Payments Made (all cycles)" value={inr(totalPaymentsAll)} />
                <Row label="Advance Entries" value={empAdvancesAll.length} />
                <Row label="Payment Entries" value={empPaymentsAll.length} />
              </div>
              <p className="text-xs text-slate-400 mt-4 leading-relaxed">Advance already given reduces outstanding. Any shortfall between salary due and payments is covered from advance automatically, and if you pay more than the remaining due the extra becomes advance carried forward.</p>
            </div>
          </div>
        </div>
      )}

      {tab === "daily" && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Day-by-day attendance — {monthLabel}</h3>
              <p className="text-xs text-slate-400 mt-0.5">Totals come from these day entries, or use “Fill manually” to enter a cycle&apos;s totals directly.</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {lock && <Badge tone="rose">Locked {lock.month}</Badge>}
              <Button variant="secondary" onClick={openFillModal} title="Owner only: enter total Present Days and OT Hours for a cycle">
                <Icon name="edit" size={14} /> Fill manually
              </Button>
            </div>
          </div>
          <AttendanceGrid
            employee={employee}
            company={company}
            companyId={employee.companyId}
            month={month}
            days={employeeDays}
            holidays={holidays}
            locked={!!lock}
            canEdit={!lock}
            onSave={(date, values) => saveAttendanceDay(employee.id, date, values)}
            onDelete={(day) => setConfirmDeleteDay(day)}
            onBulkSave={async (selectedDays, status) => bulkSaveAttendanceDays(
              selectedDays.map((day) => ({ employeeId: employee.id, day })), status
            )}
          />
          {lock && <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950 rounded-lg px-3 py-2">This month is locked. Unlock it from Calendar &amp; Month Locks to change attendance.</p>}
        </div>
      )}

      {tab === "monthly" && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{monthLabel} Attendance & Overtime</h3>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setDedModal(true)} disabled={!!lock}><Icon name="wallet" size={14} /> Deduction: {inr(deduction)}</Button>
              <Button onClick={() => setMonthModal(true)} disabled={!!lock || employeeDays.length > 0}><Icon name="edit" size={14} /> Update Record</Button>
            </div>
          </div>
          {employeeDays.length > 0 && <p className="text-xs text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950 rounded-lg px-3 py-2">This month has day-level records. Totals come from Daily Attendance — edit individual days there instead.</p>}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-4"><p className="text-xs text-slate-400 mb-1">Present Days</p><p className="text-2xl font-bold text-slate-800 dark:text-slate-100">{presentDays}</p></div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-4"><p className="text-xs text-slate-400 mb-1">Overtime Hours</p><p className="text-2xl font-bold text-slate-800 dark:text-slate-100">{otHours}</p></div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-4"><p className="text-xs text-slate-400 mb-1">Late Marks</p><p className="text-2xl font-bold text-rose-600 dark:text-rose-400">{lateMarks}</p></div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-4"><p className="text-xs text-slate-400 mb-1">Other Deductions</p><p className="text-2xl font-bold text-amber-600 dark:text-amber-400">{inr(deduction)}</p></div>
          </div>
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-2.5 text-sm">
            <Row label="Basic Salary = Present Days × Daily Wage" value={`${presentDays} × ${inr(employee.dailyWage)} = ${inr(basic)}`} />
            <Row label="Overtime Salary = OT Hours × OT Rate" value={`${otHours} × ${inr(employee.otRate)} = ${inr(ot)}`} />
            <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5"><Row label="Gross Salary" value={inr(gross)} bold tone="indigo" /></div>
            <Row label={`Late Mark Charge = ${lateMarks} × ${inr(employee.otRate)}`} value={"- " + inr(lateCharge)} tone="amber" />
            <Row label="Salary After Late Marks" value={inr(netPayable)} bold />
          </div>
        </div>
      )}

      {tab === "advances" && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Advances — {advScope === "all" ? "all cycles" : monthLabel}</h3>
              <p className="text-xs text-slate-400 mt-0.5">Added in this cycle: <span className="font-semibold text-amber-600 dark:text-amber-400">{inr(advTotal)}</span> · Used in salary this cycle: <span className="font-semibold text-amber-600 dark:text-amber-400">{inr(advApplied)}</span></p>
            </div>
            <Button onClick={() => setAdvModal(true)} disabled={!!lock}><Icon name="plus" size={14} /> Add Advance</Button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3"><p className="text-[11px] text-slate-400">Advance Given (all cycles)</p><p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{inr(totalAdvancesAll)}</p></div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3"><p className="text-[11px] text-slate-400">Used in this cycle</p><p className="text-sm font-semibold text-amber-600 dark:text-amber-400">{inr(advApplied)}</p></div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3"><p className="text-[11px] text-slate-400">Used (all cycles)</p><p className="text-sm font-semibold text-amber-600 dark:text-amber-400">{inr(advAppliedAll)}</p></div>
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950 p-3"><p className="text-[11px] text-amber-600 dark:text-amber-400">Carried forward</p><p className="text-sm font-semibold text-amber-700 dark:text-amber-300">{inr(advanceBalance)}</p></div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">Advance already given reduces outstanding. Any shortfall between salary due and payments is covered from advance automatically. If you pay more than the remaining due, the extra is treated as advance carried forward.</p>
          <div className="flex gap-2 flex-wrap">
            <FilterChip active={advScope === "all"} onClick={() => setAdvScope("all")}>All entries ({empAdvancesAll.length})</FilterChip>
            <FilterChip active={advScope === "cycle"} onClick={() => setAdvScope("cycle")}>This cycle ({monthAdvances.length})</FilterChip>
          </div>
          <ListTable
            rows={advScope === "all" ? empAdvancesAll : monthAdvances}
            empty={advScope === "all" ? "No advance entries recorded." : "No advances added in this cycle."}
            onDelete={lock ? undefined : (id) => setConfirmDeleteItem({ type: "advance", id })}
            fmtDate={fmtDate}
            inr={inr}
            badgeFor={(a) => !monthAdvances.some((m) => m.id === a.id) ? <Badge tone="slate">Other cycle</Badge> : null}
          />
        </div>
      )}

      {tab === "payments" && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Payment History — {monthLabel}</h3>
              <p className="text-xs text-slate-400 mt-0.5">Total paid this month: <span className="font-semibold text-emerald-600 dark:text-emerald-400">{inr(payTotal)}</span></p>
            </div>
            <Button onClick={() => setPayModal(true)} disabled={!!lock}><Icon name="plus" size={14} /> Add Payment</Button>
          </div>
          <ListTable rows={monthPayments} empty="No payments recorded for this month." onDelete={lock ? undefined : (id) => setConfirmDeleteItem({ type: "payment", id })} fmtDate={fmtDate} inr={inr} />
        </div>
      )}

      {tab === "history" && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between gap-3 flex-wrap px-5 py-3 border-b border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-400">Showing {historyKeys.length} month{historyKeys.length === 1 ? "" : "s"} · latest 6 by default</p>
            <div className="flex items-center gap-2">
              {extraMonths.length > 0 && (
                <button type="button" onClick={() => setExtraMonths([])} className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline">Last 6 only</button>
              )}
              {olderMonths.length > 0 && (
                <select
                  aria-label="Show more months"
                  value=""
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === "all") setExtraMonths(olderMonths.map((m) => m.key));
                    else if (value) setExtraMonths((prev) => [...new Set([...prev, value])].sort());
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300"
                >
                  <option value="">Show more months…</option>
                  {olderMonths.slice().reverse().map((m) => (
                    <option key={m.key} value={m.key}>{cycleDisplayMonth(company, m.key)}</option>
                  ))}
                  <option value="all">All earlier months</option>
                </select>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 border-b border-slate-100 dark:border-slate-800">
                  <th className="px-5 py-3 font-medium">Month</th>
                  <th className="px-5 py-3 font-medium">Present</th>
                  <th className="px-5 py-3 font-medium">OT Hrs</th>
                  <th className="px-5 py-3 font-medium">Late</th>
                  <th className="px-5 py-3 font-medium">Extra</th>
                  <th className="px-5 py-3 font-medium">Gross</th>
                  <th className="px-5 py-3 font-medium">Late Charge</th>
                  <th className="px-5 py-3 font-medium">Deduction</th>
                  <th className="px-5 py-3 font-medium">Advance Given</th>
                  <th className="px-5 py-3 font-medium">Payments</th>
                  <th className="px-5 py-3 font-medium">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {historyKeys.slice().reverse().map((key) => {
                  const g = grossFor(employee.id, key);
                  const a = advancesForMonth(employee.id, key).reduce((s, x) => s + x.amount, 0);
                  const p = paymentsForMonth(employee.id, key).reduce((s, x) => s + x.amount, 0);
                  const o = outstandingFor(employee.id, key);
                  return (
                    <tr key={key} className="border-b border-slate-50 dark:border-slate-800 last:border-0">
                      <td className="px-5 py-3.5 font-medium text-slate-700 dark:text-slate-200">{cycleDisplayMonth(company, key)}</td>
                      <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">{g.presentDays}</td>
                      <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">{g.otHours}</td>
                      <td className="px-5 py-3.5 text-rose-600 dark:text-rose-400">{g.lateMarks}</td>
                      <td className="px-5 py-3.5 text-indigo-600 dark:text-indigo-400">{g.extraDays || 0}</td>
                      <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{inr(g.gross)}</td>
                      <td className="px-5 py-3.5 text-rose-600 dark:text-rose-400">{inr(g.lateCharge)}</td>
                      <td className="px-5 py-3.5 text-amber-600 dark:text-amber-400">{inr(g.deduction)}</td>
                      <td className="px-5 py-3.5 text-amber-600 dark:text-amber-400">{inr(a)}</td>
                      <td className="px-5 py-3.5 text-emerald-600 dark:text-emerald-400">{inr(p)}</td>
                      <td className="px-5 py-3.5"><Badge tone={o > 0 ? "rose" : "green"}>{inr(o)}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-400 px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800">Advance Given is the total handed out in each cycle. Any shortfall on a payment automatically uses from advance, and unused advance carries forward.</p>
        </div>
      )}

      <Modal open={fillModal} onClose={() => setFillModal(false)} title="Fill manually — attendance totals">
        <p className="text-xs text-slate-400 mb-4">
          Owner-only: choose a cycle, then enter its total Present Days and OT Hours. No per-day marking needed.
        </p>
        <Field label="Cycle">
          <select value={activeFillCycle} onChange={(e) => changeFillCycle(e.target.value)} className={inputCls}>
            {fillCycleOptions.map((key) => (
              <option key={key} value={key}>{cycleDisplayMonth(company, key)}</option>
            ))}
          </select>
        </Field>
        <p className="text-[11px] text-slate-400 -mt-2 mb-4">{cycleDisplayLabel(company, activeFillCycle)} · {fillRange.start} → {fillRange.end}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Present Days (total)">
            <TextInput type="number" min="0" max="31" value={fillPresentDays} onChange={(e) => setFillPresentDays(e.target.value)} />
          </Field>
          <Field label="OT Hours (total)">
            <TextInput type="number" min="0" step="0.5" value={fillOtHours} onChange={(e) => setFillOtHours(e.target.value)} />
          </Field>
        </div>
        {fillLock && (
          <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950 rounded-lg px-3 py-2 mb-3">
            This cycle is locked. Unlock it from Calendar &amp; Month Locks to change totals.
          </p>
        )}
        {!fillLock && fillDayCount > 0 && (
          <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950 rounded-lg px-3 py-2 mb-3">
            This cycle has {fillDayCount} day-by-day attendance entr{fillDayCount === 1 ? "y" : "ies"}. Saving these totals will replace those entries so the totals take effect everywhere.
          </p>
        )}
        <div className="flex justify-end gap-2 mt-2">
          <Button variant="secondary" onClick={() => setFillModal(false)}>Cancel</Button>
          <Button disabled={!!fillLock} onClick={() => (fillDayCount > 0 ? setConfirmFillReplace(true) : submitFill())}>Save Totals</Button>
        </div>
      </Modal>
      <ConfirmDialog
        open={confirmFillReplace}
        danger={false}
        title="Replace day-by-day entries?"
        message={`This removes ${fillDayCount} day-level attendance entr${fillDayCount === 1 ? "y" : "ies"} for ${cycleDisplayLabel(company, activeFillCycle)} and saves ${Number(fillPresentDays) || 0} Present Days and ${Number(fillOtHours) || 0} OT Hours as the cycle totals instead.`}
        onCancel={() => setConfirmFillReplace(false)}
        onConfirm={submitFill}
      />
      <Modal open={monthModal} onClose={() => setMonthModal(false)} title={`Update ${monthLabel} Record`}>
        <MonthlyRecordForm initial={{ presentDays, otHours }} onClose={() => setMonthModal(false)} onSubmit={(data) => upsertMonthlyRecord(employee.id, month, data)} />
      </Modal>
      <Modal open={advModal} onClose={() => setAdvModal(false)} title="Add Advance">
        <AdvanceForm defaultDate={inRangeDate(todayISO())} cycleRange={{ start: range.start, end: range.end }} onClose={() => setAdvModal(false)} onSubmit={(data) => addAdvance(employee.id, data)} />
      </Modal>
      <Modal open={payModal} onClose={() => setPayModal(false)} title="Add Payment">
        <PaymentForm defaultDate={inRangeDate(todayISO())} cycleRange={{ start: range.start, end: range.end }} onClose={() => setPayModal(false)} onSubmit={(data) => addPayment(employee.id, data)} />
      </Modal>
      <Modal open={editModal} onClose={() => setEditModal(false)} title="Edit Employee">
        <EmployeeForm initial={employee} companies={companies} employees={employees} onClose={() => setEditModal(false)} onSubmit={(data) => updateEmployee(employee.id, data)} />
      </Modal>
      <Modal open={dedModal} onClose={() => setDedModal(false)} title={`Deduction — ${monthLabel}`}>
        {dedModal && <DeductionForm initial={deduction} onClose={() => setDedModal(false)} onSubmit={(data) => setDeduction(employee.id, month, data.deduction)} />}
      </Modal>
      <ConfirmDialog open={!!confirmDeleteDay} title="Remove attendance entry?" message="The day will become unmarked again." onCancel={() => setConfirmDeleteDay(null)} onConfirm={() => { deleteAttendanceDay(confirmDeleteDay.id); setConfirmDeleteDay(null); }} />
      <ConfirmDialog
        open={confirmArchiveEmp}
        danger={false}
        title="Archive employee?"
        message={`"${employee.name}" will be frozen and removed from every normal screen. You can restore them from the Archive tile at any time.`}
        onCancel={() => setConfirmArchiveEmp(false)}
        onConfirm={() => { setConfirmArchiveEmp(false); archiveEmployee(employee.id); back(); }}
      />
      <PasswordConfirmDialog
        open={confirmDeleteEmp}
        name={employee.name}
        onCancel={() => setConfirmDeleteEmp(false)}
        onConfirm={() => { setConfirmDeleteEmp(false); deleteEmployee(employee.id); back(); }}
      />
      <ConfirmDialog
        open={!!confirmDeleteItem}
        title={confirmDeleteItem?.type === "advance" ? "Delete advance?" : "Delete payment?"}
        message="This entry will be permanently removed."
        onCancel={() => setConfirmDeleteItem(null)}
        onConfirm={() => { if (confirmDeleteItem.type === "advance") deleteAdvance(confirmDeleteItem.id); else deletePayment(confirmDeleteItem.id); setConfirmDeleteItem(null); }}
      />
    </div>
  );
}
