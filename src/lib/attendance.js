// Date and attendance helpers shared by the owner and operator views.
// All dates are ISO `YYYY-MM-DD` strings; cycle keys are `YYYY-MM` strings
// representing the calendar month in which a company's cycle starts.

/** Maximum extra paid days allowed per employee per cycle. */
export const MAX_EXTRA_DAYS_PER_CYCLE = 4;

export function isoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isoUTC(d) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function lastDayOfMonth(year, monthIndex) {
  // monthIndex is 1-based here.
  return new Date(year, monthIndex, 0).getDate();
}

function clampDay(year, monthIndex, day) {
  const value = Number(day);
  if (!Number.isFinite(value) || value < 1) return 1;
  return Math.min(Math.floor(value), lastDayOfMonth(year, monthIndex));
}

export function monthDates(month) {
  const [y, m] = month.split("-").map(Number);
  const count = lastDayOfMonth(y, m);
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function shiftMonthKey(month, offset) {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + offset;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/**
 * Returns the inclusive date range for a company's attendance cycle.
 * Without a custom cycle this is the ordinary calendar month. With one, the
 * key names the month in which the cycle starts, e.g. 25 Dec -> 26 Jan is
 * stored under `2026-12`.
 */
export function cycleDateRange(company, month) {
  const [y, m] = month.split("-").map(Number);
  const fallback = {
    start: `${month}-01`,
    end: `${month}-${String(lastDayOfMonth(y, m)).padStart(2, "0")}`,
    custom: false,
    month,
  };

  if (!company?.customCycle) return fallback;

  const startDay = clampDay(y, m, company.cycleStartDay || 1);
  const endOffset = Number(company.cycleEndOffset) || 0;
  let endKey = shiftMonthKey(month, endOffset);
  let [ey, em] = endKey.split("-").map(Number);
  let endDay = clampDay(ey, em, company.cycleEndDay || lastDayOfMonth(ey, em));
  let end = `${endKey}-${String(endDay).padStart(2, "0")}`;
  const start = `${month}-${String(startDay).padStart(2, "0")}`;

  // A same-month cycle whose end day is earlier than its start day is always
  // interpreted as crossing into the following month.
  if (end < start) {
    endKey = shiftMonthKey(month, endOffset + 1);
    [ey, em] = endKey.split("-").map(Number);
    endDay = clampDay(ey, em, company.cycleEndDay || lastDayOfMonth(ey, em));
    end = `${endKey}-${String(endDay).padStart(2, "0")}`;
  }

  return { start, end, custom: true, month };
}

export function cycleDateStrings(company, month) {
  const { start, end } = cycleDateRange(company, month);
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  const dates = [];
  while (cursor <= last) {
    dates.push(isoUTC(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

/** Finds which cycle key contains a date, including cycles that straddle years. */
export function cycleKeyForDate(company, date) {
  if (!date) return "";
  if (!company?.customCycle) return date.slice(0, 7);
  const base = date.slice(0, 7);
  for (const offset of [0, -1, 1, -2, 2, -3, 3]) {
    const key = shiftMonthKey(base, offset);
    const { start, end } = cycleDateRange(company, key);
    if (date >= start && date <= end) return key;
  }
  return base;
}

export function formatDateShort(date) {
  if (!date) return "";
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function formatCycleRange(company, month) {
  const { start, end } = cycleDateRange(company, month);
  return `${formatDateShort(start)} – ${formatDateShort(end)}`;
}

/**
 * Cycles are still STORED under the month in which they start, but they are
 * DISPLAYED under the month in which they end: 26 Oct – 25 Nov is "November
 * 2026". Derived from the real end date, so December → January year changes
 * work and no stored record or cycle key is ever shifted.
 */
export function cycleEndMonthKey(company, month) {
  return cycleDateRange(company, month).end.slice(0, 7);
}

export function cycleDisplayMonth(company, month) {
  if (!month) return "";
  const key = cycleEndMonthKey(company, month);
  const [year, monthNumber] = key.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(monthNumber)) return month;
  return new Date(year, monthNumber - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

// Month name plus the real start → end dates, for custom-cycle companies.
export function cycleDisplayLabel(company, month) {
  const label = cycleDisplayMonth(company, month);
  const { start, end, custom } = cycleDateRange(company, month);
  return custom ? `${label} (${formatDateShort(start)} – ${formatDateShort(end)})` : label;
}

export function shortDay(date) {
  const d = new Date(`${date}T00:00:00`);
  return String(d.getDate());
}

export function weekdayShort(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short" }).slice(0, 2);
}

/** Compact calendar date for a cell, e.g. `26 NOV`. */
export function dayMonthShort(date) {
  const d = new Date(`${date}T00:00:00`);
  const month = d.toLocaleDateString("en-IN", { month: "short" }).toUpperCase();
  return `${d.getDate()} ${month}`;
}

/** Full weekday name for a calendar cell, e.g. `Thursday`. */
export function weekdayName(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long" });
}

export function todayISO() {
  return isoDate(new Date());
}

export function isHoliday(holidays, companyId, date) {
  return holidays.some((h) => h.companyId === companyId && h.date === date);
}

export function attendanceSummary(days) {
  const present = days.filter((d) => d.status === "present");
  const extraDays = present.reduce((s, d) => s + (d.extraDay ? 1 : 0), 0);
  return {
    // Extra paid days count toward Present (matching the owner's register),
    // while Basic pay uses only regular calendar-day present rows so nothing is paid twice.
    presentDays: present.length + extraDays,
    regularDays: present.length,
    otHours: present.reduce((s, d) => s + (Number(d.otHours) || 0), 0),
    lateMarks: present.reduce((s, d) => s + (Number(d.lateMarks) || 0), 0),
    extraDays,
  };
}

/**
 * The 7-day rule is a FLAG only: after seven consecutive eligible days with
 * no attendance entry, we surface a warning. Holidays break a run and are
 * never counted; future days are ignored. Nothing is written to the database.
 */
export function autoAbsentFlags({
  attendanceDays,
  holidays,
  employeeId,
  companyId,
  month,
  company = null,
  today = todayISO(),
}) {
  const dates = company ? cycleDateStrings(company, month) : monthDates(month);
  const runs = [];
  let runStart = null;
  let runEnd = null;
  let runLength = 0;

  const closeRun = () => {
    if (runStart && runLength >= 7) runs.push({ start: runStart, end: runEnd, count: runLength });
    runStart = null;
    runEnd = null;
    runLength = 0;
  };

  for (const date of dates.filter((d) => d <= today)) {
    const isHolidayDay = isHoliday(holidays, companyId, date);
    const hasEntry = attendanceDays.some((d) => d.employeeId === employeeId && d.day === date);
    if (isHolidayDay || hasEntry) {
      closeRun();
      continue;
    }
    if (!runStart) runStart = date;
    runEnd = date;
    runLength += 1;
  }
  closeRun();

  return runs;
}
