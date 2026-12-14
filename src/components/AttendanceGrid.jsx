import { useState } from "react";
import { autoAbsentFlags, monthDates, shortDay, weekdayShort, todayISO, isHoliday, attendanceSummary } from "../lib/attendance";
import { fmtDate } from "../lib/utils";
import Icon from "./Icon";
import { Modal, Button } from "./UI";

/**
 * Shared day-by-day attendance grid. Used by the owner (inside the employee
 * detail page) and by the operator dashboard. `onSave(day, values)` always
 * writes a single day; no monthly totals are edited here.
 */
export default function AttendanceGrid({
  employee, companyId, month, days = [], holidays = [], locked = false,
  canEdit = true, onSave, onDelete, onRequestCorrection, showFlag = true,
}) {
  const monthDays = monthDates(month);
  const today = todayISO();
  const [otDrafts, setOtDrafts] = useState({});
  const [pickerDay, setPickerDay] = useState(null);
  const byDay = Object.fromEntries(days.map((d) => [d.day, d]));
  const summary = attendanceSummary(days);
  const flags = showFlag
    ? autoAbsentFlags({ attendanceDays: days, holidays, employeeId: employee?.id, companyId, month, today })
    : [];

  const saveDay = (date, patch) => {
    if (!canEdit || locked) return;
    const current = byDay[date];
    onSave?.(date, {
      status: patch.status ?? current?.status ?? "present",
      otHours: patch.otHours ?? current?.otHours ?? 0,
      note: current?.note || "",
    });
  };

  const pickerRec = pickerDay ? byDay[pickerDay] : null;
  const chooseStatus = (status) => {
    if (!pickerDay) return;
    saveDay(pickerDay, { status });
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
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Present {summary.presentDays}</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-rose-400" /> Absent {days.filter((d) => d.status === "absent").length}</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-400" /> Holiday {holidays.filter((h) => h.companyId === companyId && h.date.startsWith(month)).length}</span>
          <span>OT {summary.otHours} hr</span>
        </div>
        {locked && <span className="text-xs font-medium text-rose-600 bg-rose-50 rounded-lg px-2.5 py-1 flex items-center gap-1"><Icon name="shield" size={13} /> Month locked — read only</span>}
      </div>

      {flags.length > 0 && (
        <div className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2.5">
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
            ? "bg-amber-50 text-amber-700 border-amber-200"
            : rec?.status === "present"
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : rec?.status === "absent"
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : "bg-white text-slate-400 border-slate-200";

          return (
            <div key={date} className={`min-w-0 rounded-lg border p-1.5 sm:p-2 ${tone} ${editable && !holiday ? "cursor-pointer hover:brightness-95" : ""}`}>
              <button
                type="button"
                disabled={!editable || holiday}
                onClick={() => setPickerDay(date)}
                className="w-full text-left disabled:cursor-default"
                title={holiday ? "Company holiday" : future ? "Future date" : "Choose present or absent"}
              >
                <span className="block text-[10px] font-semibold leading-none">{shortDay(date)}</span>
                <span className="block text-[9px] opacity-70 leading-none mt-0.5">{weekdayShort(date)}</span>
                <span className="block text-xs font-bold leading-none mt-1.5">
                  {holiday ? "H" : rec?.status === "present" ? "P" : rec?.status === "absent" ? "A" : "·"}
                </span>
              </button>
              {rec && !holiday && rec.status === "present" && (
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  disabled={!editable}
                  value={otDrafts[date] ?? rec.otHours ?? ""}
                  placeholder="OT"
                  onChange={(e) => setOtDrafts((d) => ({ ...d, [date]: e.target.value }))}
                  onBlur={(e) => {
                    const value = Number(e.target.value) || 0;
                    if (value !== (rec.otHours || 0)) saveDay(date, { otHours: value });
                    setOtDrafts((d) => {
                      const next = { ...d };
                      delete next[date];
                      return next;
                    });
                  }}
                  className="mt-1 w-full rounded border border-current/20 bg-white/70 px-1 py-0.5 text-[10px] disabled:opacity-60"
                />
              )}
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
      <p className="text-[11px] text-slate-400">Tap a day to choose present or absent. Holidays are skipped by the 7-day flag and never counted as present.</p>

      <Modal open={!!pickerDay} onClose={() => setPickerDay(null)} title={pickerDay ? `Mark attendance — ${fmtDate(pickerDay)}` : "Mark attendance"}>
        <p className="text-xs text-slate-400 mb-4">Choose the status for this day.</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => chooseStatus("present")}
            className={`rounded-xl border px-3 py-3 text-sm font-semibold ${pickerRec?.status === "present" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
          >
            Present
          </button>
          <button
            type="button"
            onClick={() => chooseStatus("absent")}
            className={`rounded-xl border px-3 py-3 text-sm font-semibold ${pickerRec?.status === "absent" ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
          >
            Absent
          </button>
        </div>
        {onDelete && pickerRec && (
          <button type="button" onClick={clearDay} className="mt-3 w-full text-xs text-rose-600 hover:text-rose-700">Clear this entry</button>
        )}
        <div className="flex justify-end mt-5">
          <Button variant="secondary" onClick={() => setPickerDay(null)}>Cancel</Button>
        </div>
      </Modal>
    </div>
  );
}
