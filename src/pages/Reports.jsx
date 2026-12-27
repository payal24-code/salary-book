import { useCallback, useState } from "react";
import Icon from "../components/Icon";
import { Badge, Button, Row } from "../components/UI";
import { inr } from "../lib/utils";
import { cycleDisplayLabel, cycleDisplayMonth } from "../lib/attendance";
import ReportExportDialog from "../components/ReportExportDialog";
import { EXCEL_COLUMNS } from "../lib/excel";

export default function ReportsPage({ ctx }) {
  const {
    companies, employees, attendanceDays, holidays, grossFor, deductionFor,
    advances, advanceAppliedFor, advanceBalanceFor, paymentsForMonth, outstandingFor, pushToast,
    allMonths, currentMonth,
  } = ctx;
  const [month, setMonth] = useState(currentMonth);
  const [company, setCompany] = useState("all");
  const [exportSetup, setExportSetup] = useState(null);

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

  const companyLabel = company === "all" ? "All Companies" : selectedCompany?.name || "Report";
  const scopeMonthLabel = cycleDisplayLabel(labelCompany, month);

  const buildSummaryArgs = useCallback((monthKey, companyId) => ({
    employees: employees.filter((e) => companyId === "all" || e.companyId === companyId),
    companies, grossFor, deductionFor, advanceAppliedFor, advanceBalanceFor, advances,
    paymentsForMonth, month: monthKey, attendanceDays, holidays,
  }), [employees, companies, grossFor, deductionFor, advanceAppliedFor, advanceBalanceFor, advances, paymentsForMonth, attendanceDays, holidays]);

  const openExport = (format) => setExportSetup({ format });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Reports</h1>
        <p className="text-sm text-slate-400 mt-0.5">Choose scope and fields, then export everything in one clean Excel or PDF report</p>
      </div>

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

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Export Report</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Choose format, month, company, fields (Present, Absent, OT, Late, Extra Days, earnings, advances, payments, dues) and totals before exporting. Defaults to ID, Name &amp; Company; your last download&apos;s fields become the new default.
            </p>
          </div>
          <Badge tone="indigo">{EXCEL_COLUMNS.length} fields available</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <Button onClick={() => openExport("excel")}><Icon name="fileSheet" size={15} /> Export Excel</Button>
          <Button variant="secondary" onClick={() => openExport("pdf")}><Icon name="fileText" size={15} /> Export PDF</Button>
          <span className="text-xs text-slate-400">{companyLabel} · {scopeMonthLabel} · {scopedEmployees.length} employee{scopedEmployees.length === 1 ? "" : "s"}</span>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <ReportCard icon="reports" title="Monthly Summary" desc="Aggregate gross salary, late charges, advances, payments & outstanding for the month.">
          <div className="space-y-2 text-sm">
            <Row label="Total Gross" value={inr(summary.gross)} />
            <Row label="Late Mark Charges" value={"- " + inr(summary.lateCharges)} tone="rose" />
            <Row label="Total Deductions" value={"- " + inr(summary.deductions)} tone="amber" />
            <Row label="Advance Used This Cycle" value={inr(summary.advances)} />
            <Row label="Total Payments" value={inr(summary.payments)} />
            <Row label="Total Outstanding" value={inr(summary.outstanding)} bold tone="rose" />
          </div>
        </ReportCard>

        <ReportCard icon="building" title="Company Breakdown" desc="Per-company breakdown of workforce cost and outstanding balances.">
          <div className="space-y-2 text-sm max-h-48 overflow-y-auto pr-1">
            {companies.map((c) => {
              const emps = employees.filter((e) => e.companyId === c.id);
              const out = emps.reduce((s, e) => s + outstandingFor(e.id, month), 0);
              return <Row key={c.id} label={c.name} value={inr(out)} />;
            })}
            {companies.length === 0 && <p className="text-xs text-slate-400">No companies yet.</p>}
          </div>
        </ReportCard>
      </div>

      {exportSetup && (
        <ReportExportDialog
          open
          initialFormat={exportSetup.format}
          onClose={() => setExportSetup(null)}
          month={month}
          company={company}
          onMonthChange={setMonth}
          onCompanyChange={setCompany}
          companies={companies}
          allMonths={allMonths}
          labelCompany={labelCompany}
          buildSummaryArgs={buildSummaryArgs}
          onExported={(rowCount, columnCount, format) =>
            pushToast(`${format === "pdf" ? "PDF" : "Excel"} downloaded · ${rowCount} employee${rowCount === 1 ? "" : "s"} · ${columnCount} field${columnCount === 1 ? "" : "s"}`)}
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
