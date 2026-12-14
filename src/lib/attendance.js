// Date and attendance helpers shared by the owner and operator views.
// All dates are ISO `YYYY-MM-DD` strings; months are `YYYY-MM`.

export function isoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function monthDates(month) {
  const [y, m] = month.split("-").map(Number);
  const count = new Date(y, m, 0).getDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function shortDay(date) {
  const d = new Date(`${date}T00:00:00`);
  return String(d.getDate());
}

export function weekdayShort(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short" }).slice(0, 2);
}

export function todayISO() {
  return isoDate(new Date());
}

export function isHoliday(holidays, companyId, date) {
  return holidays.some((h) => h.companyId === companyId && h.date === date);
}

export function attendanceSummary(days) {
  const present = days.filter((d) => d.status === "present");
  return {
    presentDays: present.length,
    otHours: present.reduce((s, d) => s + (Number(d.otHours) || 0), 0),
  };
}

/**
 * The 7-day rule is a FLAG only: after seven consecutive eligible days with
 * no attendance entry, we surface a warning. Holidays break a run and are
 * never counted; future days are ignored. Nothing is written to the database.
 */
export function autoAbsentFlags({ attendanceDays, holidays, employeeId, companyId, month, today = todayISO() }) {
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

  for (const date of monthDates(month).filter((d) => d <= today)) {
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
