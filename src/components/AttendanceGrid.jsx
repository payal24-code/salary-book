import { useState } from "react";
import {
  autoAbsentFlags, cycleDateStrings, monthDates, dayMonthShort, weekdayName,
  todayISO, isHoliday, attendanceSummary,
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
}) {
  const monthDays = company ? cycleDateStrings(company, month) : monthDates(month);
  const today = todayISO();
  const [pickerDay, setPickerDay] = useState(null);
  const [pickerDraft, setPickerDraft] = useState({ status: "present", otHours: "", lateMarks: "" });
  const byDay = Object.fromEntries(days.map((d) => [d.day, d]));
  const summary = attendanceSummary(days);
  const flags = showFlag
    ? autoAbsentFlags({ attendanceDays: days, holidays, employeeId: employee?.id, companyId, month, company, today })
    : [];
  const holidayCount = holidays.filter((h) => h.companyId === companyId && monthDays.includes(h.date)).length;

  const saveDay = (date, patch) => {
    if (!canEdit || locked) return;
    const current = byDay[date];
    const status = patch.status ?? current?.status ?? "present";
    const present = status === "present";
    onSave?.(date, {
      status,
      otHours: present ? patch.otHours ?? current?.otHours ?? 0 : 0,
      lateMarks: present ? patch.lateMarks ?? current?.lateMarks ?? 0 : 0,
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
    });
    setPickerDay(date);
  };
  const savePicker = () => {
    if (!pickerDay) return;
    const present = pickerDraft.status === "present";
    const otHours = present ? (Number(pickerDraft.otHours) || 0) : 0;
    const lateMarks = present ? Math.max(0, Math.floor(Number(pickerDraft.lateMarks) || 0)) : 0;
    saveDay(pickerDay, { status: pickerDraft.status, otHours, lateMarks });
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
        </div>
        {locked && <span className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950 rounded-lg px-2.5 py-1 flex items-center gap-1"><Icon name="shield" size={13} /> Month locked — read only</span>}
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

      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {monthDays.map((date) => {
          const rec = byDay[date];
          const holiday = isHoliday(holidays, companyId, date);
          const future = date > today;
          const editable = canEdit && !locked && !future;
          const tone = holiday
            ? "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
            : rec?.status === "present"
              ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
              : rec?.status === "absent"
                ? "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                : "bg-white dark:bg-slate-900 text-slate-400 border-slate-200 dark:border-slate-700";

          return (
            <div key={date} className={`min-w-0 rounded-lg border p-1.5 sm:p-2 ${tone} ${editable && !holiday ? "cursor-pointer hover:brightness-95" : ""}`}>
              <button
                type="button"
                disabled={!editable || holiday}
                onClick={() => openPicker(date)}
                className="w-full text-left disabled:cursor-default"
                title={holiday ? "Company holiday" : future ? "Future date" : "Choose status, OT and late marks"}
              >
                <span className="block text-[10px] font-semibold leading-none whitespace-nowrap">{dayMonthShort(date)}</span>
                <span className="block text-[9px] opacity-70 leading-none mt-0.5 truncate">{weekdayName(date)}</span>
                <span className="block text-xs font-bold leading-none mt-1.5">
                  {holiday ? "H" : rec?.status === "present" ? "P" : rec?.status === "absent" ? "A" : "·"}
                </span>
                {(rec?.otHours > 0 || rec?.lateMarks > 0) && (
                  <span className="block text-[9px] leading-none mt-1 truncate">
                    {rec.otHours > 0 ? `OT ${rec.otHours}` : ""}
                    {rec.otHours > 0 && rec.lateMarks > 0 ? " · " : ""}
                    {rec.lateMarks > 0 ? `L${rec.lateMarks}` : ""}
                  </span>
                )}
              </button>
              {rec && canEdit && !locked && onRequestCorrection && (
                <button type="button" onClick={() => onRequestCorrection(date)} className="mt-1 text-[9px] underline opacity-70 hover:opacity-100">
                  Request fix
                </button>
              )}
              {rec && canEdit && !locked && onDelete && (
                <button type="button" onClick={() => onDelete(rec)} className="block text-[9px] opacity-60 hover:opacity-100" title="Remove entry">×</button>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-400">Tap any day to change present/absent, OT hours and late marks directly. Holidays are skipped by the 7-day flag.</p>

      <Modal open={!!pickerDay} onClose={() => setPickerDay(null)} title={pickerDay ? `Mark attendance — ${fmtDate(pickerDay)}` : "Mark attendance"}>
        <p className="text-xs text-slate-400 mb-4">Choose the status, OT hours and late marks for this day.</p>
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
        <p className="text-[11px] text-slate-400 mb-4">
          OT hours are paid at the employee's OT rate. Each late mark is charged as one hour at that same rate and is deducted from salary.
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
