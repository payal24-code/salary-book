import { useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import { Button, Modal } from "./UI";
import {
  DEFAULT_EXCEL_COLUMNS,
  EXCEL_COLUMNS,
  EXCEL_COLUMN_GROUPS,
  buildEmployeeSummaryRows,
  downloadEmployeeSummaryExcel,
} from "../lib/excel";
import { downloadEmployeeSummaryPdf } from "../lib/pdf";
import { cycleDisplayLabel } from "../lib/attendance";

const STORAGE_KEY = "salary-calci-excel-columns";

function readSavedColumns() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(raw)) {
      const valid = raw
        .map((k) => (k === "advanceUsed" ? "advanceGiven" : k))
        .filter((k) => EXCEL_COLUMNS.some((c) => c.key === k));
      if (valid.length) return valid;
    }
  } catch {
    // Ignore malformed stored preferences and include everything.
  }
  return DEFAULT_EXCEL_COLUMNS;
}

/**
 * Single pre-export chooser for both Excel and PDF reports.
 * Everything is asked up front: format, month, company, fields (all by default)
 * and whether to include a totals row. Output is one clean row per employee.
 */
export default function ReportExportDialog({
  open, onClose, initialFormat = "excel",
  month, company, onMonthChange, onCompanyChange,
  companies, allMonths, labelCompany, buildSummaryArgs, onExported,
}) {
  const [format, setFormat] = useState(initialFormat);
  const [selected, setSelected] = useState(readSavedColumns);
  const [includeTotals, setIncludeTotals] = useState(true);

  useEffect(() => {
    if (open) {
      setFormat(initialFormat);
      setSelected(readSavedColumns());
      setIncludeTotals(true);
    }
  }, [open, initialFormat]);

  const monthLabel = cycleDisplayLabel(labelCompany, month);
  const scopeLabel = company === "all" ? "All Companies" : companies.find((c) => c.id === company)?.name || "Report";

  const rows = useMemo(() => {
    if (!open) return [];
    try {
      return buildEmployeeSummaryRows(buildSummaryArgs(month, company));
    } catch {
      return [];
    }
  }, [open, buildSummaryArgs, month, company]);

  if (!open) return null;

  const toggle = (key) =>
    setSelected((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]);

  const handleExport = () => {
    if (!selected.length) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(selected));
    } catch {
      // Storage may be unavailable; the current export still works.
    }
    const args = { rows, columns: selected, scopeLabel, monthLabel, includeTotals };
    if (format === "pdf") downloadEmployeeSummaryPdf(args);
    else downloadEmployeeSummaryExcel(args);
    onExported?.(rows.length, selected.length, format);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Export Report">
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
        Choose the format, scope and fields you want — all in one clean table, one row per employee.
        Starts with ID, Name &amp; Company; the fields you download become the default next time.
      </p>

      <div className="space-y-4 max-h-[62vh] overflow-y-auto pr-1">
        {/* Format */}
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5">Format</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { key: "excel", label: "Excel (.xlsx)", icon: "fileSheet" },
              { key: "pdf", label: "PDF (.pdf)", icon: "fileText" },
            ].map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFormat(opt.key)}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium ${format === opt.key ? "border-indigo-400 bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
              >
                <Icon name={opt.icon} size={15} /> {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scope */}
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5">Month</span>
            <select value={month} onChange={(e) => onMonthChange(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200">
              {allMonths.slice().reverse().map((m) => (
                <option key={m.key} value={m.key}>{cycleDisplayLabel(labelCompany, m.key)}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5">Company</span>
            <select value={company} onChange={(e) => onCompanyChange(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200">
              <option value="all">All Companies</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        </div>

        {/* Fields */}
        <div>
          <div className="flex items-center flex-wrap gap-3 text-xs mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Fields</span>
            <button type="button" onClick={() => setSelected(EXCEL_COLUMNS.map((c) => c.key))} className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              Everything
            </button>
            <button type="button" onClick={() => setSelected([])} className="font-medium text-slate-500 dark:text-slate-400 hover:underline">
              Clear
            </button>
            <span className="ml-auto text-slate-400">{selected.length} / {EXCEL_COLUMNS.length} selected</span>
          </div>
          <div className="space-y-3">
            {EXCEL_COLUMN_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="text-[11px] font-semibold text-slate-400 mb-1.5">{group.label}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {group.columns.map((column) => (
                    <label
                      key={column.key}
                      className="flex items-center gap-2 rounded-lg border border-slate-100 dark:border-slate-800 px-3 py-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <input
                        type="checkbox"
                        checked={selected.includes(column.key)}
                        onChange={() => toggle(column.key)}
                        className="w-4 h-4 accent-indigo-600 rounded"
                      />
                      <span className="text-xs text-slate-700 dark:text-slate-200">{column.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" checked={includeTotals} onChange={(e) => setIncludeTotals(e.target.checked)} className="w-4 h-4 accent-indigo-600 rounded" />
          Include a totals row at the bottom
        </label>
      </div>

      <div className="flex items-center justify-between gap-3 pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
        <span className="text-[11px] text-slate-400">
          {rows.length} employee{rows.length === 1 ? "" : "s"} · {selected.length} field{selected.length === 1 ? "" : "s"} · {scopeLabel} · {monthLabel}
        </span>
        <div className="flex gap-2 shrink-0">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleExport} disabled={!selected.length}>
            <Icon name="download" size={15} /> Export {format === "pdf" ? "PDF" : "Excel"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
