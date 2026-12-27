import { useState } from "react";
import {
  autoAbsentFlags, cycleDateStrings, monthDates, dayMonthShort, weekdayName,
  todayISO, isHoliday, attendanceSummary, MAX_EXTRA_DAYS_PER_CYCLE,
} from "../lib/attendance";
import { fmtDate } from "../lib/utils";
import Icon from "./Icon";
import { Modal, Button } from "./UI";

/**
 * Shared day-by-day attendance grid. Used by the owner (inside the employee
 * detail page) and by the operator dashboard. `onSave(day, values)` always
 * writes a single day; no monthly totals are edited here.
 */
export default function AttendanceGrid({
  employee, company = null, companyId, month, days = [], holidays = [], locked = false,
  canEdit = true, onSave, onDelete, onRequestCorrection, showFlag = true,
  onBulkSave, // TEMP: optional bulk mark handler (days[], status) used before 48-hour rule.
}) {
  const monthDays = company ? cycleDateStrings(company, month) : monthDates(month);
  const today = todayISO();
  const [pickerDay, setPickerDay] = useState(null);
  const [pickerDraft, setPickerDraft] = useState({ status: "present", otHours: "", lateMarks: "", extraDay: false });
  const [selectMode, setSelectMode] = useState(false); // TEMP bulk-mark mode
  const [selectedDays, setSelectedDays] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const byDay = Object.fromEntries(days.map((d) => [d.day, d]));
  const summary = attendanceSummary(days);
  const flags = showFlag
    ? autoAbsentFlags({ attendanceDays: days, holidays, employeeId: employee?.id, companyId, month, company, today })
    : [];
  const holidayCount = holidays.filter((h) => h.companyId === companyId && monthDays.includes(h.date)).length;

  const canBulk = !!onBulkSave && canEdit && !locked;
  const isSelectableDay = (date) => canBulk && date <= today && !isHoliday(holidays, companyId, date);
  const toggleSelectDay = (date) => {
    if (!isSelectableDay(date)) return;
    setSelectedDays((prev) => (prev.includes(date) ? prev.filter((d) => d !== date) : [...prev, date]));
  };
  const selectAllEligible = () => {
    const eligible = monthDays.filter(isSelectableDay);
    setSelectedDays((prev) => (prev.length === eligible.length ? [] : eligible));
  };
  const runBulk = async (status) => {
    if (!onBulkSave || selectedDays.length === 0) return;
    setBulkBusy(true);
    try {
      const ok = await onBulkSave([...selectedDays].sort(), status);
      if (ok !== false) {
        setSelectedDays([]);
        setSelectMode(false);
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const saveDay = (date, patch) => {
    if (!canEdit || locked) return;
    const current = byDay[date];
    const status = patch.status ?? current?.status ?? "present";
    const present = status === "present";
    onSave?.(date, {
      status,
      otHours: present ? patch.otHours ?? current?.otHours ?? 0 : 0,
      lateMarks: present ? patch.lateMarks ?? current?.lateMarks ?? 0 : 0,
      extraDay: present ? patch.extraDay ?? current?.extraDay ?? false : false,
      note: current?.note || "",
    });
  };

  const pickerRec = pickerDay ? byDay[pickerDay] : null;
  const openPicker = (date) => {
    const rec = byDay[date];
    setPickerDraft({
      status: rec?.status || "present",
      otHours: rec?.otHours ?? "",
      lateMarks: rec?.lateMarks ?? "",
      extraDay: !!rec?.extraDay,
    });
    setPickerDay(date);
  };
  const savePicker = () => {
    if (!pickerDay) return;
    const present = pickerDraft.status === "present";
    const otHours = present ? (Number(pickerDraft.otHours) || 0) : 0;
    const lateMarks = present ? Math.max(0, Math.floor(Number(pickerDraft.lateMarks) || 0)) : 0;
    const extraDay = present ? !!pickerDraft.extraDay : false;
    saveDay(pickerDay, { status: pickerDraft.status, otHours, lateMarks, extraDay });
    setPickerDay(null);
  };
  const clearDay = () => {
    if (!pickerDay || !pickerRec) return;
    onDelete?.(pickerRec);
    setPickerDay(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Present {summary.presentDays}</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-rose-400" /> Absent {days.filter((d) => d.status === "absent").length}</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-400" /> Holiday {holidayCount}</span>
          <span>OT {summary.otHours} hr</span>
          <span className="text-rose-600 dark:text-rose-400">Late {summary.lateMarks}</span>
          <span className="text-indigo-600 dark:text-indigo-400" title="Extra paid days are included in Present">Extra {summary.extraDays || 0}/{MAX_EXTRA_DAYS_PER_CYCLE}</span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canBulk && (
            <button
              type="button"
              onClick={() => { setSelectMode((v) => !v); setSelectedDays([]); }}
              className={`text-xs font-medium rounded-lg px-2.5 py-1 border ${selectMode ? "border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-950"}`}
            >
              {selectMode ? "Cancel select" : "Select days"}
            </button>
          )}
          {locked && <span className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950 rounded-lg px-2.5 py-1 flex items-center gap-1"><Icon name="shield" size={13} /> Month locked — read only</span>}
        </div>
      </div>

      {flags.length > 0 && (
        <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950 border border-amber-100 dark:border-amber-900 rounded-xl px-3 py-2.5">
          <Icon name="alert" size={15} className="mt-0.5 shrink-0" />
          <span>
            No attendance for {flags[0].count} consecutive eligible days ({flags[0].start} → {flags[0].end}).
            This is only a flag — no absent days were written. Mark the days or add a holiday if the worker was off.
          </span>
        </div>
      )}

      {selectMode && canBulk && (
        <div className="flex items-center justify-between gap-2 flex-wrap rounded-xl border border-indigo-100 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/40 px-3 py-2.5">
          <div>
            <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300">Bulk mark (temp) — {selectedDays.length} selected</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Tap day cells to select, then mark Present or Absent. Holidays/future days can’t be selected.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={selectAllEligible} className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">{selectedDays.length ? "Clear" : "Select all"}</button>
            <Button variant="secondary" disabled={bulkBusy || selectedDays.length === 0} onClick={() => runBulk("present")}>{bulkBusy ? "Saving…" : "Mark Present"}</Button>
            <Button variant="secondary" disabled={bulkBusy || selectedDays.length === 0} onClick={() => runBulk("absent")}>Mark Absent</Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {monthDays.map((date) => {
          const rec = byDay[date];
          const holiday = isHoliday(holidays, companyId, date);
          const future = date > today;
          const editable = canEdit && !locked && !future;
          const selectable = isSelectableDay(date);
          const selected = selectedDays.includes(date);
          const tone = holiday
            ? "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
            : rec?.status === "present"
              ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
              : rec?.status === "absent"
                ? "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                : "bg-white dark:bg-slate-900 text-slate-400 border-slate-200 dark:border-slate-700";

          return (
            <div key={date} className={`min-w-0 rounded-lg border p-1.5 sm:p-2 ${tone} ${selected ? "ring-2 ring-indigo-500" : ""} ${(selectMode ? selectable : (editable && !holiday)) ? "cursor-pointer hover:brightness-95" : ""}`}>
              <button
                type="button"
                disabled={selectMode ? !selectable : (!editable || holiday)}
                onClick={() => (selectMode ? toggleSelectDay(date) : openPicker(date))}
                className="w-full text-left disabled:cursor-default"
                title={selectMode ? (selectable ? "Select this day" : "Not selectable") : (holiday ? "Company holiday" : future ? "Future date" : "Choose status, OT, late marks and extra day")}
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="block text-[10px] font-semibold leading-none whitespace-nowrap">{dayMonthShort(date)}</span>
                  {selectMode && selectable && (
                    <span className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${selected ? "bg-indigo-600 border-indigo-600 text-white" : "border-slate-300 dark:border-slate-600 bg-white/70 dark:bg-slate-900/60"}`}>{selected ? "✓" : ""}</span>
                  )}
                </div>
                <span className="block text-[9px] opacity-70 leading-none mt-0.5 truncate">{weekdayName(date)}</span>
                <div className="mt-1.5 flex items-center gap-1">
                  <span className="block text-xs font-bold leading-none">
                    {holiday ? "H" : rec?.status === "present" ? "P" : rec?.status === "absent" ? "A" : "·"}
                  </span>
                  {rec?.extraDay && rec?.status === "present" && (
                    <span className="inline-flex items-center rounded bg-indigo-100 dark:bg-indigo-900 px-1 py-0.5 text-[8px] font-bold leading-none text-indigo-700 dark:text-indigo-300">+1</span>
                  )}
                </div>
                {(rec?.otHours > 0 || rec?.lateMarks > 0) && (
                  <span className="block text-[9px] leading-none mt-1 truncate">
                    {rec.otHours > 0 ? `OT ${rec.otHours}` : ""}
                    {rec.otHours > 0 && rec.lateMarks > 0 ? " · " : ""}
                    {rec.lateMarks > 0 ? `L${rec.lateMarks}` : ""}
                  </span>
                )}
              </button>
              {!selectMode && rec && canEdit && !locked && onRequestCorrection && (
                <button type="button" onClick={() => onRequestCorrection(date)} className="mt-1 text-[9px] underline opacity-70 hover:opacity-100">
                  Request fix
                </button>
              )}
              {!selectMode && rec && canEdit && !locked && onDelete && (
                <button type="button" onClick={() => onDelete(rec)} className="block text-[9px] opacity-60 hover:opacity-100" title="Remove entry">×</button>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-400">Tap any day to change present/absent, OT hours, late marks and extra paid day. Extra days are included in Present and each adds one day's wage (max {MAX_EXTRA_DAYS_PER_CYCLE} per cycle). Use “Select days” for temporary bulk present/absent marking (removed when the 48-hour rule is added). Holidays are skipped by the 7-day flag.</p>

      <Modal open={!!pickerDay} onClose={() => setPickerDay(null)} title={pickerDay ? `Mark attendance — ${fmtDate(pickerDay)}` : "Mark attendance"}>
        <p className="text-xs text-slate-400 mb-4">Choose the status, OT hours, late marks and whether this was an extra paid day.</p>
        <div className="grid grid-cols-2 gap-2 mb-4">
          <button
            type="button"
            onClick={() => setPickerDraft((d) => ({ ...d, status: "present" }))}
            className={`rounded-xl border px-3 py-3 text-sm font-semibold ${pickerDraft.status === "present" ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950"}`}
          >
            Present
          </button>
          <button
            type="button"
            onClick={() => setPickerDraft((d) => ({ ...d, status: "absent", otHours: "", lateMarks: "" }))}
            className={`rounded-xl border px-3 py-3 text-sm font-semibold ${pickerDraft.status === "absent" ? "border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950"}`}
          >
            Absent
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-2">
          <label className="block">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">OT hours</span>
            <input
              type="number"
              min="0"
              step="0.5"
              disabled={pickerDraft.status !== "present"}
              value={pickerDraft.status === "present" ? pickerDraft.otHours : ""}
              onChange={(e) => setPickerDraft((d) => ({ ...d, otHours: e.target.value }))}
              placeholder="0"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 dark:focus:border-indigo-600 disabled:bg-slate-50 dark:disabled:bg-slate-950 disabled:text-slate-400"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Late marks</span>
            <input
              type="number"
              min="0"
              step="1"
              disabled={pickerDraft.status !== "present"}
              value={pickerDraft.status === "present" ? pickerDraft.lateMarks : ""}
              onChange={(e) => setPickerDraft((d) => ({ ...d, lateMarks: e.target.value }))}
              placeholder="0"
              className="w-full rounded-lg border border-rose-200 dark:border-rose-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-400 dark:focus:border-rose-600 disabled:bg-slate-50 dark:disabled:bg-slate-950 disabled:text-slate-400"
            />
          </label>
        </div>
        <label className={`flex items-start gap-3 rounded-xl border px-3 py-3 mb-3 ${pickerDraft.status === "present" ? "border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40" : "border-slate-200 dark:border-slate-700 opacity-60"}`}>
          <input
            type="checkbox"
            checked={pickerDraft.status === "present" && !!pickerDraft.extraDay}
            disabled={pickerDraft.status !== "present"}
            onChange={(e) => setPickerDraft((d) => ({ ...d, extraDay: e.target.checked }))}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>
            <span className="block text-sm font-medium text-slate-700 dark:text-slate-200">Extra paid day</span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">Mark when the worker did enough work to earn one extra day's wage. Max {MAX_EXTRA_DAYS_PER_CYCLE} per cycle.</span>
          </span>
        </label>
        <p className="text-[11px] text-slate-400 mb-4">
          OT hours are paid at the employee's OT rate. Each late mark is charged as one hour at that same rate and is deducted from salary. Extra day adds one daily wage.
        </p>

        {onDelete && pickerRec && (
          <button type="button" onClick={clearDay} className="mb-4 w-full text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300">Clear this entry</button>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPickerDay(null)}>Cancel</Button>
          <Button onClick={savePicker}>Save</Button>
        </div>
      </Modal>
    </div>
  );
}
