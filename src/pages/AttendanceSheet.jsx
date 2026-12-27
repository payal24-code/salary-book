import { useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon";
import { Badge, Button, FilterChip, StatCard } from "../components/UI";
import { inr } from "../lib/utils";
import { cycleDisplayLabel, cycleDisplayMonth, formatCycleRange, todayISO } from "../lib/attendance";
import { buildAttendanceReportRows, summarizeAttendanceRows } from "../lib/attendanceReport";
import ExcelExportDialog from "../components/ExcelExportDialog";

export default function AttendanceSheetPage({ ctx }) {
  const {
    companies, employees, attendanceDays, holidays, months, allMonths, activeCycleForCompany,
    cycleForCompany, monthLockFor, pushToast, grossFor, deductionFor,
    advances, advanceAppliedFor, advanceBalanceFor, paymentsForMonth, bulkSaveAttendanceDays,
  } = ctx;
  const [companyId, setCompanyId] = useState(companies[0]?.id || "all");
  const [employeeId, setEmployeeId] = useState("all");
  const [month, setMonth] = useState(() => activeCycleForCompany(companies[0]?.id) || ctx.currentMonth);
  const [exportDialog, setExportDialog] = useState(null);
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    setEmployeeId("all");
    setSelectedKeys([]);
    if (companyId !== "all") setMonth(activeCycleForCompany(companyId));
  }, [companyId, activeCycleForCompany]);

  useEffect(() => {
    setSelectedKeys([]);
  }, [month, employeeId]);

  const company = companies.find((c) => c.id === companyId);
  const labelCompany = company || companies[0];
  const calendarLabel = cycleDisplayMonth(labelCompany, month);
  const monthLabel = cycleDisplayLabel(labelCompany, month);
  const range = company ? cycleForCompany(company.id, month) : null;
  const lock = companyId === "all" ? null : monthLockFor(companyId, month);
  const workerOptions = companyId === "all" ? employees : employees.filter((e) => e.companyId === companyId);

  const rows = useMemo(() => buildAttendanceReportRows({
    employees, companies, attendanceDays, holidays, month,
    grouping: "daily", scopeCompanyId: companyId, scopeEmployeeId: employeeId,
  }), [employees, companies, attendanceDays, holidays, month, companyId, employeeId]);
  const totals = useMemo(() => summarizeAttendanceRows(rows), [rows]);

  const today = todayISO();
  const rowKey = (r) => `${r.employeeDbId}__${r.period}`;
  const isRowSelectable = (r) => {
    if (!r.rowKind || r.rowKind !== "day") return false;
    if (!r.editable) return false;
    if (companyId === "all" || employeeId === "all") return false;
    if (monthLockFor(companyId, month)) return false;
    // future/holiday guarded by editable, but keep explicit guard
    if (r.holiday || r.period > today) return false;
    return true;
  };
  const selectableRows = rows.filter(isRowSelectable);
  const selectableKeys = new Set(selectableRows.map(rowKey));
  const selectedCount = selectedKeys.filter((k) => selectableKeys.has(k)).length;
  const allSelected = selectableRows.length > 0 && selectedCount === selectableRows.length;

  const toggleRow = (r) => {
    const k = rowKey(r);
    setSelectedKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  };
  const toggleAll = () => {
    if (allSelected) setSelectedKeys([]);
    else setSelectedKeys(selectableRows.map(rowKey));
  };

  const bulkMark = async (status) => {
    const keys = new Set(selectedKeys.filter((k) => selectableKeys.has(k)));
    const items = selectableRows.filter((r) => keys.has(rowKey(r))).map((r) => ({ employeeId: r.employeeDbId, day: r.period }));
    if (items.length === 0) {
      pushToast("Select at least one editable day first.", "danger");
      return;
    }
    setBulkBusy(true);
    try {
      const ok = await bulkSaveAttendanceDays(items, status);
      if (ok) setSelectedKeys([]);
    } finally {
      setBulkBusy(false);
    }
  };

  if (companies.length === 0) {
    return <p className="text-sm text-slate-400">Add a company first, then use the attendance sheet.</p>;
  }

  const scopeLabel = companyId === "all"
    ? "All_Companies"
    : `${company?.name || "Company"}_${employeeId === "all" ? "All_Workers" : employees.find((e) => e.id === employeeId)?.name || "Worker"}`;

  const handleExport = () => {
    setExportDialog({
      scopeLabel,
      monthLabel,
      summaryArgs: {
        employees: employeeId === "all" ? workerOptions : workerOptions.filter((e) => e.id === employeeId),
        companies, grossFor, deductionFor, advanceAppliedFor, advanceBalanceFor, advances,
        paymentsForMonth, month, attendanceDays, holidays,
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Attendance Sheet</h1>
          <p className="text-sm text-slate-400 mt-0.5">Owner view of daily attendance, OT, late marks and wages earned</p>
        </div>
        <Button variant="secondary" onClick={handleExport}><Icon name="download" size={15} /> Export Sheet</Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 flex-wrap">
          <FilterChip active={companyId === "all"} onClick={() => setCompanyId("all")}>All Companies</FilterChip>
          {companies.map((c) => <FilterChip key={c.id} active={companyId === c.id} onClick={() => setCompanyId(c.id)}>{c.name}</FilterChip>)}
        </div>
        <span className="text-slate-200 hidden sm:inline">|</span>
        <div className="flex gap-1.5 flex-wrap">
          {[...new Set([...months.map((m) => m.key), month])].sort().map((key) => (
            <FilterChip key={key} active={month === key} onClick={() => setMonth(key)}>{cycleDisplayMonth(labelCompany, key)}</FilterChip>
          ))}
        </div>
        {allMonths.some((m) => !months.some((r) => r.key === m.key)) && (
          <select
            aria-label="More months"
            value={months.some((r) => r.key === month) ? "" : month}
            onChange={(e) => { if (e.target.value) setMonth(e.target.value); }}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300"
          >
            <option value="">More months…</option>
            {allMonths.filter((m) => !months.some((r) => r.key === m.key)).slice().reverse().map((m) => (
              <option key={m.key} value={m.key}>{cycleDisplayMonth(labelCompany, m.key)}</option>
            ))}
          </select>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-600 dark:text-slate-300">
          <option value="all">All workers</option>
          {workerOptions.map((e) => <option key={e.id} value={e.id}>{e.name}{e.code ? ` (${e.code})` : ""}</option>)}
        </select>
        {company?.customCycle && <Badge tone="indigo">{calendarLabel} cycle: {formatCycleRange(company, month)}</Badge>}
        {lock && <Badge tone="rose">Locked</Badge>}
        {range && <span className="text-[11px] text-slate-400">{range.start} → {range.end}</span>}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <StatCard icon="check" label="Present Days" value={totals.presentDays} tone="sky" />
        <StatCard icon="trending" label="OT Hours" value={totals.otHours} tone="indigo" />
        <StatCard icon="alert" label="Late Marks" value={totals.lateMarks} tone="rose" />
        <StatCard icon="plus" label="Extra Days" value={totals.extraDays || 0} tone="indigo" />
        <StatCard icon="wallet" label="Wages Earned" value={inr(totals.salaryEarned)} tone="amber" />
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Bulk mark attendance <span className="text-[11px] font-normal text-amber-600 dark:text-amber-400">(temp — removed when 48-hour rule is added)</span></p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {companyId === "all" || employeeId === "all"
                ? "Select a specific company and worker to mark days directly."
                : lock
                  ? "This month is locked."
                  : "Select day rows, then mark them Present or Absent. Holidays and future days can’t be selected."}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-slate-400">{selectedCount} selected</span>
            <Button variant="secondary" disabled={bulkBusy || selectedCount === 0} onClick={() => bulkMark("present")}>
              {bulkBusy ? "Saving…" : "Mark Present"}
            </Button>
            <Button variant="secondary" disabled={bulkBusy || selectedCount === 0} onClick={() => bulkMark("absent")}>
              Mark Absent
            </Button>
            {selectedCount > 0 && (
              <button type="button" onClick={() => setSelectedKeys([])} className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-200">Clear</button>
            )}
          </div>
        </div>
        <div className="overflow-auto max-h-[32rem]">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 text-slate-400">
              <tr>
                <th className="px-3 py-3 text-left font-medium w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all editable days"
                    checked={allSelected}
                    disabled={selectableRows.length === 0}
                    onChange={toggleAll}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                </th>
                <th className="px-4 py-3 text-left font-medium">Date</th>
                <th className="px-4 py-3 text-left font-medium">Worker</th>
                <th className="px-4 py-3 text-left font-medium">Company</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">OT</th>
                <th className="px-4 py-3 text-right font-medium">Late</th>
                <th className="px-4 py-3 text-right font-medium">Extra</th>
                <th className="px-4 py-3 text-right font-medium">Basic</th>
                <th className="px-4 py-3 text-right font-medium">OT Pay</th>
                <th className="px-4 py-3 text-right font-medium">Extra Pay</th>
                <th className="px-4 py-3 text-right font-medium">Late Charge</th>
                <th className="px-4 py-3 text-right font-medium">Net Earned</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const key = rowKey(r);
                const selectable = isRowSelectable(r);
                const checked = selectedKeys.includes(key);
                return (
                <tr key={`${r.period}_${r.employee}_${i}`} className={`border-t border-slate-50 dark:border-slate-800 ${checked ? "bg-indigo-50/60 dark:bg-indigo-950/30" : ""}`}>
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.employee} ${r.period}`}
                      checked={checked}
                      disabled={!selectable}
                      onChange={() => toggleRow(r)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 disabled:opacity-40"
                    />
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">{r.period}</td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">{r.employee}{r.employeeId ? ` · ${r.employeeId}` : ""}</td>
                  <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">{r.company}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={r.status === "Present" ? "green" : r.status === "Absent" ? "rose" : r.status === "Holiday" ? "amber" : "slate"}>{r.status}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-300">{r.otHours}</td>
                  <td className="px-4 py-2.5 text-right text-rose-600 dark:text-rose-400">{r.lateMarks}</td>
                  <td className="px-4 py-2.5 text-right text-indigo-600 dark:text-indigo-400">{r.extraDays || 0}</td>
                  <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-300">{inr(r.basic)}</td>
                  <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-300">{inr(r.otPay)}</td>
                  <td className="px-4 py-2.5 text-right text-indigo-600 dark:text-indigo-400">{inr(r.extraPay || 0)}</td>
                  <td className="px-4 py-2.5 text-right text-amber-600 dark:text-amber-400">{inr(r.lateCharge)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-slate-800 dark:text-slate-100">{inr(r.salaryEarned)}</td>
                </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={13} className="px-4 py-10 text-center text-slate-400">No attendance rows for this selection.</td></tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0 bg-indigo-50/80 dark:bg-indigo-950/80 text-slate-700 dark:text-slate-200 font-semibold">
                <tr>
                  <td className="px-4 py-3" colSpan={5}>Total</td>
                  <td className="px-4 py-3 text-right">{totals.otHours}</td>
                  <td className="px-4 py-3 text-right text-rose-600 dark:text-rose-400">{totals.lateMarks}</td>
                  <td className="px-4 py-3 text-right text-indigo-600 dark:text-indigo-400">{totals.extraDays || 0}</td>
                  <td className="px-4 py-3 text-right">{inr(totals.basic)}</td>
                  <td className="px-4 py-3 text-right">{inr(totals.otPay)}</td>
                  <td className="px-4 py-3 text-right text-indigo-600 dark:text-indigo-400">{inr(totals.extraPay || 0)}</td>
                  <td className="px-4 py-3 text-right text-amber-600 dark:text-amber-400">{inr(totals.lateCharge)}</td>
                  <td className="px-4 py-3 text-right">{inr(totals.salaryEarned)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="text-[11px] text-slate-400 px-4 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800">
          Present Days include extra paid days. One late mark is charged as one hour at the worker's existing OT rate. Company holidays are excluded from earnings and the 7-day flag. Bulk mark is temporary and only available for one worker in an unlocked cycle.
        </p>
      </div>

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
