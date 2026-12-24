import { useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon";
import { Button, Row, FilterChip } from "../components/UI";
import { inr } from "../lib/utils";
import { cycleDisplayLabel, cycleDisplayMonth } from "../lib/attendance";
import { buildAttendanceReportRows, summarizeAttendanceRows } from "../lib/attendanceReport";
import { downloadSalarySlip } from "../lib/pdf";
import ExcelExportDialog from "../components/ExcelExportDialog";

export default function ReportsPage({ ctx }) {
  const {
    companies, employees, attendanceDays, holidays, grossFor, deductionFor,
    advances, advanceAppliedFor, advanceBalanceFor, paymentsForMonth, outstandingFor, pushToast, months, currentMonth,
  } = ctx;
  const [month, setMonth] = useState(currentMonth);
  const [company, setCompany] = useState("all");
  const [worker, setWorker] = useState("all");
  const [grouping, setGrouping] = useState("daily");
  const [slipEmployee, setSlipEmployee] = useState(employees[0]?.id || "");
  const [exportDialog, setExportDialog] = useState(null);

  useEffect(() => { setWorker("all"); }, [company]);

  const selectedCompany = companies.find((c) => c.id === company);
  const labelCompany = selectedCompany || companies[0];
  const scopedEmployees = employees.filter((e) => company === "all" || e.companyId === company);
  const workerOptions = company === "all" ? employees : scopedEmployees;

  const attendanceRows = useMemo(() => buildAttendanceReportRows({
    employees, companies, attendanceDays, holidays, month, grouping,
    scopeCompanyId: company, scopeEmployeeId: worker,
  }), [employees, companies, attendanceDays, holidays, month, grouping, company, worker]);
  const attendanceTotals = useMemo(() => summarizeAttendanceRows(attendanceRows), [attendanceRows]);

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
  const workerLabel = worker === "all" ? "All Workers" : employees.find((e) => e.id === worker)?.name || "Worker";
  const scopeMonthLabel = cycleDisplayLabel(labelCompany, month);
  const slipMonthLabel = cycleDisplayLabel(slipCo || labelCompany, month);

  const summaryArgs = {
    companies, grossFor, deductionFor, advanceAppliedFor, advanceBalanceFor, advances,
    paymentsForMonth, month, attendanceDays, holidays,
  };

  const handleAttendanceDownload = () => {
    setExportDialog({
      scopeLabel: `${companyLabel}_${workerLabel}`,
      monthLabel: scopeMonthLabel,
      summaryArgs: {
        ...summaryArgs,
        employees: worker === "all" ? scopedEmployees : scopedEmployees.filter((e) => e.id === worker),
      },
    });
  };

  const handleSlipDownload = () => {
    if (!slipEmp || !slipData) return;
    downloadSalarySlip({
      company: slipCo, employee: slipEmp, monthLabel: slipMonthLabel,
      presentDays: slipData.presentDays, otHours: slipData.otHours, lateMarks: slipData.lateMarks,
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

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 flex-wrap">{months.map((m) => <FilterChip key={m.key} active={month === m.key} onClick={() => setMonth(m.key)}>{cycleDisplayMonth(labelCompany, m.key)}</FilterChip>)}</div>
        <span className="text-slate-200 hidden sm:inline">|</span>
        <div className="flex gap-1.5 flex-wrap">
          <FilterChip active={company === "all"} onClick={() => setCompany("all")}>All Companies</FilterChip>
          {companies.map((c) => <FilterChip key={c.id} active={company === c.id} onClick={() => setCompany(c.id)}>{c.name}</FilterChip>)}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Attendance & Salary Sheet</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {workerLabel} · {companyLabel} · {scopeMonthLabel}
            </p>
          </div>
          <Button variant="secondary" onClick={handleAttendanceDownload}><Icon name="download" size={15} /> Export Attendance</Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <span className="text-[11px] text-slate-400 mr-1">View</span>
          {[{ key: "daily", label: "Daily" }, { key: "weekly", label: "Weekly" }, { key: "monthly", label: "Monthly" }].map((g) => (
            <FilterChip key={g.key} active={grouping === g.key} onClick={() => setGrouping(g.key)}>{g.label}</FilterChip>
          ))}
          <span className="text-slate-200 hidden sm:inline mx-1">|</span>
          <select value={worker} onChange={(e) => setWorker(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
            <option value="all">All workers</option>
            {workerOptions.map((e) => <option key={e.id} value={e.id}>{e.name}{e.code ? ` (${e.code})` : ""}</option>)}
          </select>
          <span className="text-[11px] text-slate-400 ml-auto">{attendanceRows.length} rows</span>
        </div>

        <div className="overflow-auto max-h-[28rem] border border-slate-100 dark:border-slate-800 rounded-xl">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 text-slate-400">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">{grouping === "daily" ? "Date" : "Period"}</th>
                <th className="px-3 py-2.5 text-left font-medium">Worker</th>
                <th className="px-3 py-2.5 text-left font-medium">Company</th>
                {grouping === "daily" && <th className="px-3 py-2.5 text-left font-medium">Status</th>}
                <th className="px-3 py-2.5 text-right font-medium">Days</th>
                <th className="px-3 py-2.5 text-right font-medium">OT</th>
                <th className="px-3 py-2.5 text-right font-medium">Late</th>
                <th className="px-3 py-2.5 text-right font-medium">Basic</th>
                <th className="px-3 py-2.5 text-right font-medium">OT Pay</th>
                <th className="px-3 py-2.5 text-right font-medium">Late Charge</th>
                <th className="px-3 py-2.5 text-right font-medium">Net Earned</th>
              </tr>
            </thead>
            <tbody>
              {attendanceRows.slice(0, 200).map((r, i) => (
                <tr key={`${r.period}_${r.employee}_${i}`} className="border-t border-slate-50 dark:border-slate-800">
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-300 whitespace-nowrap">{r.periodLabel}</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-300 whitespace-nowrap">{r.employee}{r.employeeId ? ` · ${r.employeeId}` : ""}</td>
                  <td className="px-3 py-2 text-slate-400 whitespace-nowrap">{r.company}</td>
                  {grouping === "daily" && <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{r.status}</td>}
                  <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{r.presentDays}</td>
                  <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{r.otHours}</td>
                  <td className="px-3 py-2 text-right text-rose-600 dark:text-rose-400">{r.lateMarks}</td>
                  <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{inr(r.basic)}</td>
                  <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{inr(r.otPay)}</td>
                  <td className="px-3 py-2 text-right text-amber-600 dark:text-amber-400">{inr(r.lateCharge)}</td>
                  <td className="px-3 py-2 text-right font-semibold text-slate-800 dark:text-slate-100">{inr(r.salaryEarned)}</td>
                </tr>
              ))}
              {attendanceRows.length === 0 && (
                <tr><td colSpan={grouping === "daily" ? 11 : 10} className="px-3 py-8 text-center text-slate-400">No attendance rows for this selection.</td></tr>
              )}
            </tbody>
            {attendanceRows.length > 0 && (
              <tfoot className="sticky bottom-0 bg-indigo-50/80 dark:bg-indigo-950/80 text-slate-700 dark:text-slate-200 font-semibold">
                <tr>
                  <td className="px-3 py-2.5" colSpan={grouping === "daily" ? 4 : 3}>Total</td>
                  <td className="px-3 py-2.5 text-right">{attendanceTotals.presentDays}</td>
                  <td className="px-3 py-2.5 text-right">{attendanceTotals.otHours}</td>
                  <td className="px-3 py-2.5 text-right text-rose-600 dark:text-rose-400">{attendanceTotals.lateMarks}</td>
                  <td className="px-3 py-2.5 text-right">{inr(attendanceTotals.basic)}</td>
                  <td className="px-3 py-2.5 text-right">{inr(attendanceTotals.otPay)}</td>
                  <td className="px-3 py-2.5 text-right text-amber-600 dark:text-amber-400">{inr(attendanceTotals.lateCharge)}</td>
                  <td className="px-3 py-2.5 text-right">{inr(attendanceTotals.salaryEarned)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {attendanceRows.length > 200 && <p className="text-[11px] text-slate-400 mt-2">Showing the first 200 daily rows on screen. Excel export is one summary row per employee.</p>}
        {company === "all" && selectedCompany?.customCycle === undefined && (
          <p className="text-[11px] text-slate-400 mt-2">Each company follows its own attendance cycle when one is configured.</p>
        )}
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
