import { cycleDateStrings, formatDateShort, todayISO } from "./attendance.js";

function emptyTotals() {
  return { presentDays: 0, absentDays: 0, otHours: 0, lateMarks: 0, extraDays: 0, basic: 0, otPay: 0, extraPay: 0, lateCharge: 0, salaryEarned: 0 };
}

function addDay(totals, emp, { present = false, absent = false, otHours = 0, lateMarks = 0, extraDay = false } = {}) {
  const basic = present ? Number(emp.dailyWage) || 0 : 0;
  const otPay = present ? (Number(otHours) || 0) * (Number(emp.otRate) || 0) : 0;
  const extraPay = present && extraDay ? Number(emp.dailyWage) || 0 : 0;
  const lateCharge = present ? (Number(lateMarks) || 0) * (Number(emp.otRate) || 0) : 0;
  // Extra paid days are included in Present; Basic and Extra Pay stay separate.
  totals.presentDays += present ? 1 + (extraDay ? 1 : 0) : 0;
  totals.absentDays += absent ? 1 : 0;
  totals.otHours += Number(otHours) || 0;
  totals.lateMarks += Number(lateMarks) || 0;
  totals.extraDays += present && extraDay ? 1 : 0;
  totals.basic += basic;
  totals.otPay += otPay;
  totals.extraPay += extraPay;
  totals.lateCharge += lateCharge;
  totals.salaryEarned += basic + otPay + extraPay - lateCharge;
}

function makeRow(period, periodLabel, emp, company, totals, status = "", meta = {}) {
  return {
    period,
    periodLabel,
    employeeDbId: emp.id,
    companyDbId: company?.id || "",
    employeeId: emp.code || "",
    employee: emp.name,
    company: company?.name || "",
    status,
    ...totals,
    ...meta,
  };
}

/**
 * Builds daily / weekly / monthly attendance-and-salary rows for one worker,
 * one company, or all companies. Each company uses its own attendance cycle.
 * Only explicit present/absent marks affect earnings or absence totals —
 * unmarked and future days stay neutral.
 */
export function buildAttendanceReportRows({
  employees,
  companies,
  attendanceDays,
  holidays,
  month,
  grouping = "daily",
  scopeCompanyId = "all",
  scopeEmployeeId = "all",
}) {
  const scoped = employees.filter((e) =>
    (scopeCompanyId === "all" || e.companyId === scopeCompanyId)
    && (scopeEmployeeId === "all" || e.id === scopeEmployeeId));
  const rows = [];
  const today = todayISO();

  for (const emp of scoped) {
    const company = companies.find((c) => c.id === emp.companyId);
    const dates = cycleDateStrings(company, month);
    const byDay = new Map(attendanceDays
      .filter((d) => d.employeeId === emp.id && dates.includes(d.day))
      .map((d) => [d.day, d]));
    const companyHolidays = new Set(holidays
      .filter((h) => h.companyId === emp.companyId && dates.includes(h.date))
      .map((h) => h.date));

    if (grouping === "daily") {
      for (const date of dates) {
        const rec = byDay.get(date);
        const holiday = companyHolidays.has(date);
        const present = rec?.status === "present";
        const absent = rec?.status === "absent";
        const totals = emptyTotals();
        if (!holiday) {
          if (present) {
            addDay(totals, emp, { present: true, otHours: rec.otHours || 0, lateMarks: rec.lateMarks || 0, extraDay: !!rec.extraDay });
          } else if (absent) {
            addDay(totals, emp, { absent: true });
          }
        }
        rows.push(makeRow(
          date,
          date,
          emp,
          company,
          totals,
          holiday ? "Holiday" : present ? "Present" : absent ? "Absent" : "—",
          { rowKind: "day", editable: !holiday && date <= today, holiday },
        ));
      }
      continue;
    }

    const chunks = grouping === "weekly"
      ? Array.from({ length: Math.ceil(dates.length / 7) }, (_, i) => dates.slice(i * 7, i * 7 + 7))
      : [dates];

    chunks.forEach((chunk, index) => {
      const totals = emptyTotals();
      for (const date of chunk) {
        if (date > today || companyHolidays.has(date)) continue;
        const rec = byDay.get(date);
        if (rec?.status === "present") {
          addDay(totals, emp, { present: true, otHours: rec.otHours || 0, lateMarks: rec.lateMarks || 0, extraDay: !!rec.extraDay });
        } else if (rec?.status === "absent") {
          addDay(totals, emp, { absent: true });
        }
      }
      const periodLabel = grouping === "weekly"
        ? `Week ${index + 1} · ${formatDateShort(chunk[0])}–${formatDateShort(chunk[chunk.length - 1])}`
        : month;
      rows.push(makeRow(
        grouping === "weekly" ? String(index + 1).padStart(2, "0") : month,
        periodLabel,
        emp,
        company,
        totals,
      ));
    });
  }

  return rows.sort((a, b) =>
    a.period.localeCompare(b.period)
    || a.company.localeCompare(b.company)
    || a.employee.localeCompare(b.employee));
}

export function summarizeAttendanceRows(rows) {
  return rows.reduce((acc, row) => {
    acc.presentDays += row.presentDays;
    acc.absentDays += row.absentDays;
    acc.otHours += row.otHours;
    acc.lateMarks += row.lateMarks;
    acc.extraDays += row.extraDays || 0;
    acc.basic += row.basic;
    acc.otPay += row.otPay;
    acc.extraPay += row.extraPay || 0;
    acc.lateCharge += row.lateCharge;
    acc.salaryEarned += row.salaryEarned;
    return acc;
  }, emptyTotals());
}
