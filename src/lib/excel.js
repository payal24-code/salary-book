import * as XLSX from "xlsx";
import { cycleDateRange } from "./attendance.js";

/** Size every column from its header and values so no manual widening is needed. */
export function excelColumnWidths(rows) {
  const headers = Object.keys(rows[0]);
  return headers.map((header) => {
    const width = Math.max(
      header.length,
      ...rows.map((row) => String(row[header] ?? "").length),
    );
    return { wch: Math.min(Math.max(width + 2, 8), 40) };
  });
}

/** Same auto-sizing for the clean array-of-arrays report table. */
export function reportColumnWidths(aoa) {
  if (!aoa?.length) return [];
  const count = Math.max(...aoa.map((row) => row.length));
  return Array.from({ length: count }, (_, col) => {
    const width = Math.max(...aoa.map((row) => String(row[col] ?? "").length));
    return { wch: Math.min(Math.max(width + 3, 9), 40) };
  });
}

function safeName(value) {
  return String(value || "Report").replace(/\s+/g, "_").replace(/[^A-Za-z0-9_-]/g, "");
}

/** Single source of truth for the Reports field chooser and file output. */
export const EXCEL_COLUMN_GROUPS = [
  {
    label: "Identity",
    columns: [
      { key: "employeeId", label: "ID" },
      { key: "employee", label: "Name" },
      { key: "company", label: "Company" },
    ],
  },
  {
    label: "Employee rates",
    columns: [
      { key: "dailyWage", label: "Wage", numeric: true },
      { key: "otRate", label: "OT Rate", numeric: true },
    ],
  },
  {
    label: "Attendance",
    columns: [
      { key: "presentDays", label: "Present", numeric: true },
      { key: "absentDays", label: "Absent", numeric: true },
      { key: "otHours", label: "OT Hrs", numeric: true },
      { key: "lateMarks", label: "Late", numeric: true },
      { key: "extraDays", label: "Extra Days", numeric: true },
    ],
  },
  {
    label: "Salary",
    columns: [
      { key: "basic", label: "Basic", numeric: true },
      { key: "otPay", label: "OT Pay", numeric: true },
      { key: "extraPay", label: "Extra Pay", numeric: true },
      { key: "gross", label: "Gross", numeric: true },
      { key: "lateCharge", label: "Late Chg", numeric: true },
      { key: "netPayable", label: "Net Pay", numeric: true },
    ],
  },
  {
    label: "Deductions & payments",
    columns: [
      { key: "deduction", label: "Deduct", numeric: true },
      { key: "advanceGiven", label: "Advance Given", numeric: true },
      { key: "advanceBalance", label: "Adv Bal", numeric: true },
      { key: "payments", label: "Paid", numeric: true },
      { key: "outstanding", label: "Due", numeric: true },
    ],
  },
];

export const EXCEL_COLUMNS = EXCEL_COLUMN_GROUPS.flatMap((group) => group.columns);
// First-time default: ID, Name and Company. After a download, the exported
// selection is remembered as the default for the next export.
export const DEFAULT_EXCEL_COLUMNS = ["employeeId", "employee", "company"];

/**
 * Builds one summary row per employee for the selected cycle: present days,
 * combined OT hours, rates, earnings, deductions and balances.
 */
export function buildEmployeeSummaryRows({
  employees,
  companies,
  grossFor,
  deductionFor,
  advanceAppliedFor,
  advanceBalanceFor,
  advances = [],
  paymentsForMonth,
  month,
  attendanceDays = [],
  holidays = [],
}) {
  return employees.map((e) => {
    const co = companies.find((c) => c.id === e.companyId);
    const { start, end } = cycleDateRange(co, month);
    const g = grossFor(e.id, month);
    const deduction = deductionFor(e.id, month);
    const advUsed = advanceAppliedFor(e.id, month);
    const advanceGiven = advances
      .filter((a) => a.employeeId === e.id && a.date >= start && a.date <= end)
      .reduce((s, a) => s + Number(a.amount || 0), 0);
    const balance = advanceBalanceFor(e.id);
    const pay = paymentsForMonth(e.id, month).reduce((s, x) => s + x.amount, 0);
    const holidayDates = new Set(holidays
      .filter((h) => h.companyId === e.companyId)
      .map((h) => h.date));
    const absentDays = attendanceDays.filter((d) =>
      d.employeeId === e.id && d.day >= start && d.day <= end
      && d.status === "absent" && !holidayDates.has(d.day)).length;

    return {
      employeeId: e.code || "",
      employee: e.name,
      company: co?.name || "",
      dailyWage: Number(e.dailyWage) || 0,
      otRate: Number(e.otRate) || 0,
      presentDays: g.presentDays,
      absentDays,
      otHours: g.otHours,
      lateMarks: g.lateMarks || 0,
      extraDays: g.extraDays || 0,
      basic: g.basic,
      otPay: g.ot,
      extraPay: g.extraPay || 0,
      gross: g.gross,
      lateCharge: g.lateCharge || 0,
      netPayable: g.netPayable ?? g.gross - (g.lateCharge || 0),
      deduction,
      advanceGiven,
      advanceBalance: balance,
      payments: pay,
      outstanding: g.gross - (g.lateCharge || 0) - deduction - advUsed - pay,
    };
  });
}

/** Keeps only the chosen columns, in the same order as the chooser. */
export function selectExcelColumns(rows, columns) {
  const chosen = EXCEL_COLUMNS.filter((c) => columns.includes(c.key));
  return rows.map((row) =>
    Object.fromEntries(chosen.map((c) => [c.label, row[c.key] ?? ""])));
}

/**
 * Clean, flat report table used by both Excel and PDF: one row per employee,
 * every chosen field, short headers, numeric cells kept numeric, optional totals.
 */
export function buildReportTable(rows, columns, { includeTotals = true } = {}) {
  const chosen = EXCEL_COLUMNS.filter((c) => columns.includes(c.key));
  const headers = chosen.map((c) => c.label);
  const body = rows.map((row) => chosen.map((c) => row[c.key] ?? ""));
  let totals = null;
  if (includeTotals && body.length > 0) {
    totals = headers.map((_, i) => {
      const col = chosen[i];
      if (!col.numeric) return i === 0 ? "TOTAL" : "";
      return Number(body.reduce((s, r) => s + (Number(r[i]) || 0), 0).toFixed(2));
    });
    // Ensure the totals row always has a visible label.
    const labelIndex = chosen.findIndex((c) => !c.numeric);
    if (labelIndex === -1) totals[0] = "TOTAL";
    else if (labelIndex !== 0) {
      totals[0] = "";
      totals[labelIndex] = "TOTAL";
    }
  }
  return { headers, chosen, body, totals };
}

/** Exports one row per employee with the chosen fields as a clean, auto-sized .xlsx file. */
export function downloadEmployeeSummaryExcel({ rows, columns, scopeLabel, monthLabel, includeTotals = true }) {
  const { headers, body, totals } = buildReportTable(rows, columns, { includeTotals });
  const aoa = [headers, ...body, ...(totals ? [totals] : [])];
  const data = aoa.length > 1 ? aoa : [headers, ["No records for this selection"]];
  const worksheet = XLSX.utils.aoa_to_sheet(data);
  worksheet["!cols"] = reportColumnWidths(data);
  // Filter the employee rows only (keep the totals row out of sorting/filtering).
  worksheet["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, body.length), c: Math.max(0, headers.length - 1) } }) };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Payroll Report");
  XLSX.writeFile(workbook, `Salary_Report_${safeName(scopeLabel)}_${safeName(monthLabel)}.xlsx`);
}
