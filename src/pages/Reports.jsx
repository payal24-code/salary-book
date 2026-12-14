import { useState } from "react";
import Icon from "../components/Icon";
import { Button, Row, FilterChip } from "../components/UI";
import { inr } from "../lib/utils";
import { downloadSalarySlip } from "../lib/pdf";
import { downloadExcelReport } from "../lib/excel";

export default function ReportsPage({ ctx }) {
  const { companies, employees, grossFor, deductionFor, advancesForMonth, paymentsForMonth, outstandingFor, pushToast, months, currentMonth } = ctx;
  const [month, setMonth] = useState(currentMonth);
  const [company, setCompany] = useState("all");
  const [slipEmployee, setSlipEmployee] = useState(employees[0]?.id || "");

  const monthLabel = months.find((m) => m.key === month)?.label || month;
  const scopedEmployees = employees.filter((e) => company === "all" || e.companyId === company);
  const summary = scopedEmployees.reduce((acc, e) => {
    const g = grossFor(e.id, month);
    const d = deductionFor(e.id, month);
    const a = advancesForMonth(e.id, month).reduce((s, x) => s + x.amount, 0);
    const p = paymentsForMonth(e.id, month).reduce((s, x) => s + x.amount, 0);
    acc.gross += g.gross; acc.deductions += d; acc.advances += a; acc.payments += p; acc.outstanding += g.gross - d - a - p;
    return acc;
  }, { gross: 0, deductions: 0, advances: 0, payments: 0, outstanding: 0 });

  const slipEmp = employees.find((e) => e.id === slipEmployee);
  const slipCo = companies.find((c) => c.id === slipEmp?.companyId);
  const slipData = slipEmp ? grossFor(slipEmp.id, month) : null;
  const slipAdv = slipEmp ? advancesForMonth(slipEmp.id, month).reduce((s, x) => s + x.amount, 0) : 0;
  const slipPay = slipEmp ? paymentsForMonth(slipEmp.id, month).reduce((s, x) => s + x.amount, 0) : 0;
  const slipDeduction = slipEmp ? deductionFor(slipEmp.id, month) : 0;

  const handleSlipDownload = () => {
    if (!slipEmp || !slipData) return;
    downloadSalarySlip({
      company: slipCo, employee: slipEmp, monthLabel,
      presentDays: slipData.presentDays, otHours: slipData.otHours,
      basic: slipData.basic, ot: slipData.ot, gross: slipData.gross,
      advances: slipAdv, payments: slipPay, deduction: slipDeduction,
      outstanding: slipData.gross - slipDeduction - slipAdv - slipPay,
    });
    pushToast("Salary slip downloaded");
  };

  const handleExcelDownload = () => {
    const scopeLabel = company === "all" ? "All Companies" : companies.find((c) => c.id === company)?.name || "Report";
    downloadExcelReport({ monthLabel, scopeLabel, employees: scopedEmployees, companies, grossFor, deductionFor, advancesForMonth, paymentsForMonth, month });
    pushToast("Excel report downloaded");
  };

  return (
    <div className="space-y-6">
      <div><h1 className="text-xl font-bold text-slate-800">Reports</h1><p className="text-sm text-slate-400 mt-0.5">Generate salary slips and export summaries</p></div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 flex-wrap">{months.map((m) => <FilterChip key={m.key} active={month === m.key} onClick={() => setMonth(m.key)}>{m.label}</FilterChip>)}</div>
        <span className="text-slate-200 hidden sm:inline">|</span>
        <div className="flex gap-1.5 flex-wrap">
          <FilterChip active={company === "all"} onClick={() => setCompany("all")}>All Companies</FilterChip>
          {companies.map((c) => <FilterChip key={c.id} active={company === c.id} onClick={() => setCompany(c.id)}>{c.name}</FilterChip>)}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <ReportCard icon="fileText" title="Salary Slip (PDF)" desc="Generate a printable salary slip for an individual employee.">
          <select value={slipEmployee} onChange={(e) => setSlipEmployee(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm mb-3">
            {employees.map((e) => <option key={e.id} value={e.id}>{e.name} — {companies.find((c) => c.id === e.companyId)?.name}</option>)}
          </select>
          <Button className="w-full" onClick={handleSlipDownload} disabled={!slipEmp}><Icon name="download" size={15} /> Download Salary Slip</Button>
        </ReportCard>

        <ReportCard icon="fileSheet" title="Excel Report" desc="Export a spreadsheet with attendance, OT, advances and payments.">
          <p className="text-xs text-slate-400 mb-3">Scope: {company === "all" ? "All companies" : companies.find((c) => c.id === company)?.name} · {monthLabel}</p>
          <Button className="w-full" variant="secondary" onClick={handleExcelDownload}><Icon name="download" size={15} /> Export Excel</Button>
        </ReportCard>

        <ReportCard icon="reports" title="Monthly Summary" desc="Aggregate gross salary, advances, payments & outstanding for the month.">
          <div className="space-y-2 text-sm mb-3">
            <Row label="Total Gross" value={inr(summary.gross)} />
            <Row label="Total Deductions" value={inr(summary.deductions)} tone="amber" />
            <Row label="Total Advances" value={inr(summary.advances)} />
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

      {slipEmp && slipData && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 max-w-lg mx-auto">
          <div className="text-center mb-4 pb-4 border-b border-dashed border-slate-200">
            <p className="text-xs text-slate-400 uppercase tracking-wide">Salary Slip Preview</p>
            <h3 className="text-lg font-bold text-slate-800 mt-1">{slipCo?.name}</h3>
            <p className="text-xs text-slate-400">{slipCo?.location}</p>
          </div>
          <div className="grid grid-cols-2 gap-y-2 text-sm mb-4">
            <span className="text-slate-400">Employee</span><span className="text-right font-medium text-slate-700">{slipEmp.name}</span>
            <span className="text-slate-400">Month</span><span className="text-right font-medium text-slate-700">{monthLabel}</span>
            <span className="text-slate-400">Present Days</span><span className="text-right font-medium text-slate-700">{slipData.presentDays}</span>
            <span className="text-slate-400">OT Hours</span><span className="text-right font-medium text-slate-700">{slipData.otHours}</span>
            {slipEmp.code && <><span className="text-slate-400">Employee ID</span><span className="text-right font-medium text-slate-700">{slipEmp.code}</span></>}
          </div>
          <div className="space-y-2 text-sm border-t border-slate-100 pt-3">
            <Row label="Basic Salary" value={inr(slipData.basic)} />
            <Row label="Overtime Salary" value={inr(slipData.ot)} />
            <Row label="Gross Salary" value={inr(slipData.gross)} bold />
            <Row label="Deductions" value={"- " + inr(slipDeduction)} tone="amber" />
            <Row label="Total Advances" value={"- " + inr(slipAdv)} tone="amber" />
            <Row label="Total Payments" value={"- " + inr(slipPay)} tone="green" />
            <div className="border-t border-slate-100 pt-2"><Row label="Net Outstanding" value={inr(slipData.gross - slipDeduction - slipAdv - slipPay)} bold tone="rose" /></div>
          </div>
        </div>
      )}
    </div>
  );
}

function ReportCard({ icon, title, desc, children }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
      <div className="flex items-start gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><Icon name={icon} size={18} /></div>
        <div><h3 className="text-sm font-semibold text-slate-700">{title}</h3><p className="text-xs text-slate-400 mt-0.5">{desc}</p></div>
      </div>
      {children}
    </div>
  );
}
