import { useState } from "react";
import Icon from "../components/Icon";
import { Button, Row } from "../components/UI";
import { inr } from "../lib/utils";
import { cycleDisplayLabel, cycleDisplayMonth } from "../lib/attendance";
import { downloadSalarySlip } from "../lib/pdf";
import ExcelExportDialog from "../components/ExcelExportDialog";

export default function ReportsPage({ ctx }) {
  const {
    companies, employees, attendanceDays, holidays, grossFor, deductionFor,
    advances, advanceAppliedFor, advanceBalanceFor, paymentsForMonth, outstandingFor, pushToast,
    allMonths, currentMonth,
  } = ctx;
  const [month, setMonth] = useState(currentMonth);
  const [company, setCompany] = useState("all");
  const [slipEmployee, setSlipEmployee] = useState(employees[0]?.id || "");
  const [exportDialog, setExportDialog] = useState(null);

  const selectedCompany = companies.find((c) => c.id === company);
  const labelCompany = selectedCompany || companies[0];
  const scopedEmployees = employees.filter((e) => company === "all" || e.companyId === company);

  const summary = scopedEmployees.reduce((acc, e) => {
    const g = grossFor(e.id, month);
    const d = deductionFor(e.id, month);
    const a = advanceAppliedFor(e.id, month);
    const p = paymentsForMonth(e.id, month).reduce((s, x) => s + x.amount, 0);
    acc.gross += g.gross;
    acc.lateCharges += g.lateCharge || 0;
    acc.deductions += d;
    acc.advances += a;
    acc.payments += p;
    acc.outstanding += g.gross - (g.lateCharge || 0) - d - a - p;
    return acc;
  }, { gross: 0, lateCharges: 0, deductions: 0, advances: 0, payments: 0, outstanding: 0 });

  const slipEmp = employees.find((e) => e.id === slipEmployee);
  const slipCo = companies.find((c) => c.id === slipEmp?.companyId);
  const slipData = slipEmp ? grossFor(slipEmp.id, month) : null;
  const slipAdv = slipEmp ? advanceAppliedFor(slipEmp.id, month) : 0;
  const slipAdvanceBalance = slipEmp ? advanceBalanceFor(slipEmp.id) : 0;
  const slipPay = slipEmp ? paymentsForMonth(slipEmp.id, month).reduce((s, x) => s + x.amount, 0) : 0;
  const slipDeduction = slipEmp ? deductionFor(slipEmp.id, month) : 0;

  const companyLabel = company === "all" ? "All Companies" : companies.find((c) => c.id === company)?.name || "Report";
  const scopeMonthLabel = cycleDisplayLabel(labelCompany, month);
  const slipMonthLabel = cycleDisplayLabel(slipCo || labelCompany, month);

  const summaryArgs = {
    companies, grossFor, deductionFor, advanceAppliedFor, advanceBalanceFor, advances,
    paymentsForMonth, month, attendanceDays, holidays,
  };

  const handleSlipDownload = () => {
    if (!slipEmp || !slipData) return;
    downloadSalarySlip({
      company: slipCo, employee: slipEmp, monthLabel: slipMonthLabel,
      presentDays: slipData.presentDays, regularDays: slipData.regularDays,
      extraDays: slipData.extraDays, extraPay: slipData.extraPay,
      otHours: slipData.otHours, lateMarks: slipData.lateMarks,
      basic: slipData.basic, ot: slipData.ot, gross: slipData.gross, lateCharge: slipData.lateCharge,
      advances: slipAdv, advanceBalance: slipAdvanceBalance, payments: slipPay, deduction: slipDeduction,
      outstanding: slipData.gross - (slipData.lateCharge || 0) - slipDeduction - slipAdv - slipPay,
    });
    pushToast("Salary slip downloaded");
  };

  const handleExcelDownload = () => {
    setExportDialog({
      scopeLabel: companyLabel,
      monthLabel: scopeMonthLabel,
      summaryArgs: { ...summaryArgs, employees: scopedEmployees },
    });
  };

  return (
    <div className="space-y-6">
      <div><h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Reports</h1><p className="text-sm text-slate-400 mt-0.5">Attendance sheets, salary summaries and printable slips</p></div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          Month
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200">
            {allMonths.slice().reverse().map((m) => (
              <option key={m.key} value={m.key}>{cycleDisplayMonth(labelCompany, m.key)}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          Company
          <select value={company} onChange={(e) => setCompany(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200">
            <option value="all">All Companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <ReportCard icon="fileSheet" title="Excel Report" desc="One row per employee with present days, combined OT hours and the columns you choose.">
          <p className="text-xs text-slate-400 mb-3">Scope: {companyLabel} · {scopeMonthLabel}</p>
          <Button className="w-full" variant="secondary" onClick={handleExcelDownload}><Icon name="download" size={15} /> Export Excel</Button>
        </ReportCard>

        <ReportCard icon="reports" title="Monthly Summary" desc="Aggregate gross salary, late charges, advances, payments & outstanding for the month.">
          <div className="space-y-2 text-sm mb-3">
            <Row label="Total Gross" value={inr(summary.gross)} />
            <Row label="Late Mark Charges" value={"- " + inr(summary.lateCharges)} tone="rose" />
            <Row label="Total Deductions" value={"- " + inr(summary.deductions)} tone="amber" />
            <Row label="Advance Used This Cycle" value={inr(summary.advances)} />
            <Row label="Total Payments" value={inr(summary.payments)} />
            <Row label="Total Outstanding" value={inr(summary.outstanding)} bold tone="rose" />
          </div>
        </ReportCard>

        <ReportCard icon="building" title="Company Breakdown" desc="Per-company breakdown of workforce cost and outstanding balances.">
          <div className="space-y-2 text-sm mb-3 max-h-32 overflow-y-auto pr-1">
            {companies.map((c) => {
              const emps = employees.filter((e) => e.companyId === c.id);
              const out = emps.reduce((s, e) => s + outstandingFor(e.id, month), 0);
              return <Row key={c.id} label={c.name} value={inr(out)} />;
            })}
          </div>
        </ReportCard>
      </div>

      <ReportCard icon="fileText" title="Salary Slip (PDF)" desc="Generate a printable salary slip for an individual employee.">
        <select value={slipEmployee} onChange={(e) => setSlipEmployee(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm mb-3">
          {employees.map((e) => <option key={e.id} value={e.id}>{e.name} — {companies.find((c) => c.id === e.companyId)?.name}</option>)}
        </select>
        <Button className="w-full" onClick={handleSlipDownload} disabled={!slipEmp}><Icon name="download" size={15} /> Download Salary Slip</Button>
      </ReportCard>

      {slipEmp && slipData && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6 max-w-lg mx-auto">
          <div className="text-center mb-4 pb-4 border-b border-dashed border-slate-200 dark:border-slate-700">
            <p className="text-xs text-slate-400 uppercase tracking-wide">Salary Slip Preview</p>
            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mt-1">{slipCo?.name}</h3>
            <p className="text-xs text-slate-400">{slipCo?.location}</p>
          </div>
          <div className="grid grid-cols-2 gap-y-2 text-sm mb-4">
            <span className="text-slate-400">Employee</span><span className="text-right font-medium text-slate-700 dark:text-slate-200">{slipEmp.name}</span>
            <span className="text-slate-400">Month</span><span className="text-right font-medium text-slate-700 dark:text-slate-200">{slipMonthLabel}</span>
            <span className="text-slate-400">Present Days</span><span className="text-right font-medium text-slate-700 dark:text-slate-200">{slipData.presentDays}</span>
            <span className="text-slate-400">OT Hours</span><span className="text-right font-medium text-slate-700 dark:text-slate-200">{slipData.otHours}</span>
            <span className="text-slate-400">Late Marks</span><span className="text-right font-medium text-rose-600 dark:text-rose-400">{slipData.lateMarks}</span>
            {slipEmp.code && <><span className="text-slate-400">Employee ID</span><span className="text-right font-medium text-slate-700 dark:text-slate-200">{slipEmp.code}</span></>}
          </div>
          <div className="space-y-2 text-sm border-t border-slate-100 dark:border-slate-800 pt-3">
            <Row label="Basic Salary" value={inr(slipData.basic)} />
            <Row label="Overtime Salary" value={inr(slipData.ot)} />
            <Row label="Gross Salary" value={inr(slipData.gross)} bold />
            <Row label="Late Mark Charges" value={"- " + inr(slipData.lateCharge || 0)} tone="rose" />
            <Row label="Salary After Late Marks" value={inr(slipData.netPayable ?? slipData.gross - (slipData.lateCharge || 0))} />
            <Row label="Other Deductions" value={"- " + inr(slipDeduction)} tone="amber" />
            <Row label="Advance Used This Cycle" value={"- " + inr(slipAdv)} tone="amber" />
            <Row label="Unused Advance Carried Forward" value={inr(slipAdvanceBalance)} tone="amber" />
            <Row label="Payments This Cycle" value={"- " + inr(slipPay)} tone="green" />
            <div className="border-t border-slate-100 dark:border-slate-800 pt-2"><Row label="Net Outstanding" value={inr(slipData.gross - (slipData.lateCharge || 0) - slipDeduction - slipAdv - slipPay)} bold tone="rose" /></div>
          </div>
        </div>
      )}

      {exportDialog && (
        <ExcelExportDialog
          open
          onClose={() => setExportDialog(null)}
          scopeLabel={exportDialog.scopeLabel}
          monthLabel={exportDialog.monthLabel}
          summaryArgs={exportDialog.summaryArgs}
          onExported={(rowCount, columnCount) =>
            pushToast(`Excel downloaded · ${rowCount} employee${rowCount === 1 ? "" : "s"} · ${columnCount} column${columnCount === 1 ? "" : "s"}`)}
        />
      )}
    </div>
  );
}

function ReportCard({ icon, title, desc, children }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm">
      <div className="flex items-start gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0"><Icon name={icon} size={18} /></div>
        <div><h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</h3><p className="text-xs text-slate-400 mt-0.5">{desc}</p></div>
      </div>
      {children}
    </div>
  );
}
