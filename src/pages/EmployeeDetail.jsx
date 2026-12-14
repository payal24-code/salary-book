import { useState } from "react";
import Icon from "../components/Icon";
import { Button, Badge, Row, FilterChip, StatCard, Modal, ConfirmDialog, ListTable } from "../components/UI";
import { MonthlyRecordForm, AdvanceForm, PaymentForm, EmployeeForm, DeductionForm, CorrectionRequestForm } from "../components/Forms";
import AttendanceGrid from "../components/AttendanceGrid";
import { inr, fmtDate } from "../lib/utils";

export default function EmployeeDetailPage({ ctx, employeeId, back }) {
  const {
    employees, companies, grossFor, deductionFor, outstandingFor, advances, payments,
    advancesForMonth, paymentsForMonth, attendanceDays, holidays, monthLockFor,
    upsertMonthlyRecord, addAdvance, deleteAdvance, addPayment, deletePayment, deleteEmployee, updateEmployee,
    saveAttendanceDay, deleteAttendanceDay, setDeduction, submitCorrectionRequest,
    months, currentMonth,
  } = ctx;

  const employee = employees.find((e) => e.id === employeeId);
  const [month, setMonth] = useState(currentMonth);
  const [tab, setTab] = useState("overview");
  const [monthModal, setMonthModal] = useState(false);
  const [advModal, setAdvModal] = useState(false);
  const [payModal, setPayModal] = useState(false);
  const [editModal, setEditModal] = useState(false);
  const [confirmDeleteEmp, setConfirmDeleteEmp] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(null);
  const [dedModal, setDedModal] = useState(false);
  const [correctionFor, setCorrectionFor] = useState(null);
  const [confirmDeleteDay, setConfirmDeleteDay] = useState(null);

  if (!employee) {
    return (
      <div className="text-center py-20 text-slate-400">
        Employee not found.
        <div className="mt-3"><Button variant="secondary" onClick={back}><Icon name="arrowLeft" size={16} /> Back to Employees</Button></div>
      </div>
    );
  }

  const company = companies.find((c) => c.id === employee.companyId);
  const { presentDays, otHours, basic, ot, gross } = grossFor(employee.id, month);
  const monthAdvances = advancesForMonth(employee.id, month);
  const monthPayments = paymentsForMonth(employee.id, month);
  const advTotal = monthAdvances.reduce((s, a) => s + a.amount, 0);
  const payTotal = monthPayments.reduce((s, p) => s + p.amount, 0);
  const deduction = deductionFor(employee.id, month);
  const outstanding = outstandingFor(employee.id, month);
  const lock = monthLockFor(employee.companyId, month);
  const employeeDays = attendanceDays.filter((d) => d.employeeId === employee.id && d.day.startsWith(month));

  const empAdvancesAll = advances.filter((a) => a.employeeId === employee.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const empPaymentsAll = payments.filter((p) => p.employeeId === employee.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const totalAdvancesAll = empAdvancesAll.reduce((s, a) => s + a.amount, 0);
  const totalPaymentsAll = empPaymentsAll.reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-6">
      <button onClick={back} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700"><Icon name="arrowLeft" size={15} /> Back to Employees</button>

      <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center gap-4 sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-base font-semibold">
            {employee.name.split(" ").map((n) => n[0]).slice(0, 2).join("")}
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-800">{employee.name}</h1>
            <p className="text-sm text-slate-400">{[employee.code, company?.name].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="text-right"><p className="text-xs text-slate-400">Daily Wage</p><p className="text-sm font-semibold text-slate-700">{inr(employee.dailyWage)}</p></div>
          <div className="text-right"><p className="text-xs text-slate-400">OT Rate</p><p className="text-sm font-semibold text-slate-700">{inr(employee.otRate)}/hr</p></div>
          <Button variant="secondary" onClick={() => setEditModal(true)}><Icon name="edit" size={14} /> Edit</Button>
          <Button variant="danger" onClick={() => setConfirmDeleteEmp(true)}><Icon name="trash" size={14} /></Button>
        </div>
      </div>

      <div className="flex items-center gap-1 border-b border-slate-100 overflow-x-auto">
        {[{ key: "overview", label: "Overview" }, { key: "daily", label: "Daily Attendance" }, { key: "monthly", label: "Monthly Salary" }, { key: "advances", label: "Advances" }, { key: "payments", label: "Payments" }, { key: "history", label: "Monthly History" }].map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${tab === t.key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-400 hover:text-slate-600"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {(tab === "overview" || tab === "daily" || tab === "monthly" || tab === "advances" || tab === "payments") && (
        <div className="flex items-center gap-2 flex-wrap">
          <Icon name="calendar" size={15} className="text-slate-400" />
          <span className="text-xs text-slate-400 mr-1">Viewing:</span>
          <div className="flex gap-1.5 flex-wrap">
            {months.map((m) => <FilterChip key={m.key} active={month === m.key} onClick={() => setMonth(m.key)}>{m.label}</FilterChip>)}
          </div>
        </div>
      )}

      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard icon="clock" label="Present Days" value={presentDays} tone="sky" />
            <StatCard icon="trending" label="OT Hours" value={otHours} tone="indigo" />
            <StatCard icon="wallet" label="Gross Salary" value={inr(gross)} tone="amber" />
            <StatCard icon="receipt" label="Outstanding" value={inr(outstanding)} tone="rose" />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700 mb-3">Salary Breakdown — {months.find((m) => m.key === month)?.label}</h3>
              <div className="space-y-2.5 text-sm">
                <Row label={`Basic Salary (${presentDays} days × ${inr(employee.dailyWage)})`} value={inr(basic)} />
                <Row label={`Overtime (${otHours} hrs × ${inr(employee.otRate)})`} value={inr(ot)} />
                <div className="border-t border-slate-100 pt-2.5"><Row label="Gross Salary" value={inr(gross)} bold /></div>
                <Row label="Deductions" value={"- " + inr(deduction)} tone="amber" />
                <Row label="Total Advances" value={"- " + inr(advTotal)} tone="amber" />
                <Row label="Total Payments" value={"- " + inr(payTotal)} tone="green" />
                <div className="border-t border-slate-100 pt-2.5"><Row label="Outstanding Salary" value={inr(outstanding)} bold tone={outstanding > 0 ? "rose" : "green"} /></div>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700 mb-3">All-time Summary</h3>
              <div className="space-y-2.5 text-sm">
                <Row label="Total Advances (all months)" value={inr(totalAdvancesAll)} />
                <Row label="Total Payments (all months)" value={inr(totalPaymentsAll)} />
                <Row label="Advance Entries" value={empAdvancesAll.length} />
                <Row label="Payment Entries" value={empPaymentsAll.length} />
              </div>
              <p className="text-xs text-slate-400 mt-4 leading-relaxed">Each month is calculated independently — outstanding balances are never carried over to the next month.</p>
            </div>
          </div>
        </div>
      )}

      {tab === "daily" && (
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-700">Day-by-day attendance — {months.find((m) => m.key === month)?.label}</h3>
              <p className="text-xs text-slate-400 mt-0.5">Monthly totals are calculated from these entries.</p>
            </div>
            {lock && <Badge tone="rose">Locked {lock.month}</Badge>}
          </div>
          <AttendanceGrid
            employee={employee}
            companyId={employee.companyId}
            month={month}
            days={employeeDays}
            holidays={holidays}
            locked={!!lock}
            canEdit={!lock}
            onSave={(date, values) => saveAttendanceDay(employee.id, date, values)}
            onDelete={(day) => setConfirmDeleteDay(day)}
            onRequestCorrection={(day) => setCorrectionFor({ day, entityType: "attendance" })}
          />
          {lock && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">This month is locked. Unlock it from Calendar &amp; Month Locks to change attendance.</p>}
        </div>
      )}

      {tab === "monthly" && (
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700">{months.find((m) => m.key === month)?.label} Attendance & Overtime</h3>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setDedModal(true)} disabled={!!lock}><Icon name="wallet" size={14} /> Deduction: {inr(deduction)}</Button>
              <Button onClick={() => setMonthModal(true)} disabled={!!lock || employeeDays.length > 0}><Icon name="edit" size={14} /> Update Record</Button>
            </div>
          </div>
          {employeeDays.length > 0 && <p className="text-xs text-indigo-600 bg-indigo-50 rounded-lg px-3 py-2">This month has day-level records. Totals come from Daily Attendance — edit individual days there instead.</p>}
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-400 mb-1">Present Days</p><p className="text-2xl font-bold text-slate-800">{presentDays}</p></div>
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-400 mb-1">Overtime Hours</p><p className="text-2xl font-bold text-slate-800">{otHours}</p></div>
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-400 mb-1">Deductions</p><p className="text-2xl font-bold text-amber-600">{inr(deduction)}</p></div>
          </div>
          <div className="rounded-xl border border-slate-100 p-4 space-y-2.5 text-sm">
            <Row label="Basic Salary = Present Days × Daily Wage" value={`${presentDays} × ${inr(employee.dailyWage)} = ${inr(basic)}`} />
            <Row label="Overtime Salary = OT Hours × OT Rate" value={`${otHours} × ${inr(employee.otRate)} = ${inr(ot)}`} />
            <div className="border-t border-slate-100 pt-2.5"><Row label="Gross Salary" value={inr(gross)} bold tone="indigo" /></div>
          </div>
        </div>
      )}

      {tab === "advances" && (
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-700">Advance History — {months.find((m) => m.key === month)?.label}</h3>
              <p className="text-xs text-slate-400 mt-0.5">Total this month: <span className="font-semibold text-amber-600">{inr(advTotal)}</span></p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setCorrectionFor({ entityType: "advance", entries: monthAdvances })}><Icon name="flag" size={14} /> Request correction</Button>
              <Button onClick={() => setAdvModal(true)} disabled={!!lock}><Icon name="plus" size={14} /> Add Advance</Button>
            </div>
          </div>
          <ListTable rows={monthAdvances} empty="No advances recorded for this month." onDelete={lock ? undefined : (id) => setConfirmDeleteItem({ type: "advance", id })} fmtDate={fmtDate} inr={inr} />
        </div>
      )}

      {tab === "payments" && (
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-700">Payment History — {months.find((m) => m.key === month)?.label}</h3>
              <p className="text-xs text-slate-400 mt-0.5">Total paid this month: <span className="font-semibold text-emerald-600">{inr(payTotal)}</span></p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setCorrectionFor({ entityType: "payment", entries: monthPayments })}><Icon name="flag" size={14} /> Request correction</Button>
              <Button onClick={() => setPayModal(true)} disabled={!!lock}><Icon name="plus" size={14} /> Add Payment</Button>
            </div>
          </div>
          <ListTable rows={monthPayments} empty="No payments recorded for this month." onDelete={lock ? undefined : (id) => setConfirmDeleteItem({ type: "payment", id })} fmtDate={fmtDate} inr={inr} />
        </div>
      )}

      {tab === "history" && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 border-b border-slate-100">
                  <th className="px-5 py-3 font-medium">Month</th>
                  <th className="px-5 py-3 font-medium">Present Days</th>
                  <th className="px-5 py-3 font-medium">OT Hours</th>
                  <th className="px-5 py-3 font-medium">Gross Salary</th>
                  <th className="px-5 py-3 font-medium">Deduction</th>
                  <th className="px-5 py-3 font-medium">Advances</th>
                  <th className="px-5 py-3 font-medium">Payments</th>
                  <th className="px-5 py-3 font-medium">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {months.slice().reverse().map((m) => {
                  const g = grossFor(employee.id, m.key);
                  const a = advancesForMonth(employee.id, m.key).reduce((s, x) => s + x.amount, 0);
                  const p = paymentsForMonth(employee.id, m.key).reduce((s, x) => s + x.amount, 0);
                  const o = outstandingFor(employee.id, m.key);
                  return (
                    <tr key={m.key} className="border-b border-slate-50 last:border-0">
                      <td className="px-5 py-3.5 font-medium text-slate-700">{m.label}</td>
                      <td className="px-5 py-3.5 text-slate-500">{g.presentDays}</td>
                      <td className="px-5 py-3.5 text-slate-500">{g.otHours}</td>
                      <td className="px-5 py-3.5 text-slate-600">{inr(g.gross)}</td>
                      <td className="px-5 py-3.5 text-amber-600">{inr(g.deduction)}</td>
                      <td className="px-5 py-3.5 text-amber-600">{inr(a)}</td>
                      <td className="px-5 py-3.5 text-emerald-600">{inr(p)}</td>
                      <td className="px-5 py-3.5"><Badge tone={o > 0 ? "rose" : "green"}>{inr(o)}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-400 px-5 py-3 bg-slate-50 border-t border-slate-100">Every month is independent — outstanding balances do not carry forward.</p>
        </div>
      )}

      <Modal open={monthModal} onClose={() => setMonthModal(false)} title={`Update ${months.find((m) => m.key === month)?.label} Record`}>
        <MonthlyRecordForm initial={{ presentDays, otHours }} onClose={() => setMonthModal(false)} onSubmit={(data) => upsertMonthlyRecord(employee.id, month, data)} />
      </Modal>
      <Modal open={advModal} onClose={() => setAdvModal(false)} title="Add Advance">
        <AdvanceForm defaultDate={`${month}-10`} onClose={() => setAdvModal(false)} onSubmit={(data) => addAdvance(employee.id, data)} />
      </Modal>
      <Modal open={payModal} onClose={() => setPayModal(false)} title="Add Payment">
        <PaymentForm defaultDate={`${month}-20`} onClose={() => setPayModal(false)} onSubmit={(data) => addPayment(employee.id, data)} />
      </Modal>
      <Modal open={editModal} onClose={() => setEditModal(false)} title="Edit Employee">
        <EmployeeForm initial={employee} companies={companies} onClose={() => setEditModal(false)} onSubmit={(data) => updateEmployee(employee.id, data)} />
      </Modal>
      <Modal open={dedModal} onClose={() => setDedModal(false)} title={`Deduction — ${months.find((m) => m.key === month)?.label}`}>
        {dedModal && <DeductionForm initial={deduction} onClose={() => setDedModal(false)} onSubmit={(data) => setDeduction(employee.id, month, data.deduction)} />}
      </Modal>
      {correctionFor && (
        <Modal open onClose={() => setCorrectionFor(null)} title="Request a Correction">
          <CorrectionRequestForm
            initial={{
              employeeId: employee.id, month,
              day: correctionFor.day, date: correctionFor.day,
              entityType: correctionFor.entityType,
              status: employeeDays.find((d) => d.day === correctionFor.day)?.status || "present",
              otHours: employeeDays.find((d) => d.day === correctionFor.day)?.otHours || 0,
              note: employeeDays.find((d) => d.day === correctionFor.day)?.note || "",
            }}
            entries={correctionFor.entries || []}
            onClose={() => setCorrectionFor(null)}
            onSubmit={(data) => submitCorrectionRequest(data)}
          />
        </Modal>
      )}

      <ConfirmDialog open={!!confirmDeleteDay} title="Remove attendance entry?" message="The day will become unmarked again." onCancel={() => setConfirmDeleteDay(null)} onConfirm={() => { deleteAttendanceDay(confirmDeleteDay.id); setConfirmDeleteDay(null); }} />
      <ConfirmDialog open={confirmDeleteEmp} title="Delete employee?" message={`This will permanently remove "${employee.name}" and all related records.`} onCancel={() => setConfirmDeleteEmp(false)} onConfirm={() => { setConfirmDeleteEmp(false); deleteEmployee(employee.id); back(); }} />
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
