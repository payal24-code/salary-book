import { useEffect, useState } from "react";
import Icon from "./Icon";
import { Button, Modal } from "./UI";
import {
  DEFAULT_EXCEL_COLUMNS,
  EXCEL_COLUMNS,
  EXCEL_COLUMN_GROUPS,
  buildEmployeeSummaryRows,
  downloadEmployeeSummaryExcel,
} from "../lib/excel";

const STORAGE_KEY = "salary-calci-excel-columns";

function readSavedColumns() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(raw)) {
      // An explicit empty array is respected: the owner chose no columns.
      return raw
        .map((k) => (k === "advanceUsed" ? "advanceGiven" : k))
        .filter((k) => EXCEL_COLUMNS.some((c) => c.key === k));
    }
  } catch {
    // Ignore malformed stored preferences and fall back to the defaults.
  }
  return DEFAULT_EXCEL_COLUMNS;
}

/**
 * Owner-facing column chooser shown whenever an Excel export is requested.
 * Output is always one row per employee (present days + combined OT hours),
 * with the chosen columns in the exact order shown here.
 */
export default function ExcelExportDialog({ open, onClose, scopeLabel, monthLabel, summaryArgs, onExported }) {
  const [selected, setSelected] = useState(readSavedColumns);

  useEffect(() => {
    if (open) setSelected(readSavedColumns());
  }, [open]);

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
    const rows = buildEmployeeSummaryRows(summaryArgs);
    downloadEmployeeSummaryExcel({ rows, columns: selected, scopeLabel, monthLabel });
    onExported?.(rows.length, selected.length);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Choose Excel columns">
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
        One row per employee for {monthLabel} · {scopeLabel}. Check the columns to include in the file.
      </p>

      <div className="flex items-center flex-wrap gap-3 text-xs mb-3">
        <button type="button" onClick={() => setSelected(EXCEL_COLUMNS.map((c) => c.key))} className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
          Select all
        </button>
        <button type="button" onClick={() => setSelected(DEFAULT_EXCEL_COLUMNS)} className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
          Name &amp; ID only
        </button>
        <span className="ml-auto text-slate-400">{selected.length} / {EXCEL_COLUMNS.length} selected</span>
      </div>

      <div className="space-y-3 max-h-[46vh] overflow-y-auto pr-1">
        {EXCEL_COLUMN_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5">{group.label}</p>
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

      <div className="flex items-center justify-between gap-3 pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
        <span className="text-[11px] text-slate-400">
          {selected.length ? `${selected.length} column${selected.length === 1 ? "" : "s"} in file` : "Select at least one column"}
        </span>
        <div className="flex gap-2 shrink-0">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleExport} disabled={!selected.length}>
            <Icon name="download" size={15} /> Export Excel
          </Button>
        </div>
      </div>
    </Modal>
  );
}
