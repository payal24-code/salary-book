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

function saveSheet(rows, sheetName, fileName) {
  const data = rows.length ? rows : [{ Message: "No records for this selection" }];
  const worksheet = XLSX.utils.json_to_sheet(data);
  worksheet["!cols"] = excelColumnWidths(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, fileName);
}

function safeName(value) {
  return String(value || "Report").replace(/\s+/g, "_").replace(/[^A-Za-z0-9_-]/g, "");
}

/** Single source of truth for the owner's Excel column chooser and file output. */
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
      { key: "dailyWage", label: "Wage" },
      { key: "otRate", label: "OT Rate" },
    ],
  },
  {
    label: "Attendance",
    columns: [
      { key: "presentDays", label: "Present" },
      { key: "absentDays", label: "Absent" },
      { key: "otHours", label: "OT Hrs" },
      { key: "lateMarks", label: "Late" },
      { key: "extraDays", label: "Extra Days" },
    ],
  },
  {
    label: "Salary",
    columns: [
      { key: "basic", label: "Basic" },
      { key: "otPay", label: "OT Pay" },
      { key: "extraPay", label: "Extra Pay" },
      { key: "gross", label: "Gross" },
      { key: "lateCharge", label: "Late Chg" },
      { key: "netPayable", label: "Net Pay" },
    ],
  },
  {
    label: "Deductions & payments",
    columns: [
      { key: "deduction", label: "Deduct" },
      { key: "advanceGiven", label: "Advance Given" },
      { key: "advanceBalance", label: "Adv Bal" },
      { key: "payments", label: "Paid" },
      { key: "outstanding", label: "Due" },
    ],
  },
];

export const EXCEL_COLUMNS = EXCEL_COLUMN_GROUPS.flatMap((group) => group.columns);
export const DEFAULT_EXCEL_COLUMNS = ["employeeId", "employee"];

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

/** Exports one row per employee with only the selected columns to a real .xlsx file. */
export function downloadEmployeeSummaryExcel({ rows, columns, scopeLabel, monthLabel }) {
  const data = selectExcelColumns(rows, columns);
  saveSheet(data, "Employee Summary", `Salary_Report_${safeName(scopeLabel)}_${safeName(monthLabel)}.xlsx`);
}
