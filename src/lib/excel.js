import * as XLSX from "xlsx";
import { cycleDateRange } from "./attendance.js";

function saveSheet(rows, sheetName, fileName) {
  const worksheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Message: "No records for this selection" }]);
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
      { key: "employeeId", label: "Employee ID" },
      { key: "employee", label: "Employee Name" },
      { key: "company", label: "Company" },
    ],
  },
  {
    label: "Employee rates",
    columns: [
      { key: "dailyWage", label: "Daily Wage" },
      { key: "otRate", label: "OT Rate" },
    ],
  },
  {
    label: "Attendance",
    columns: [
      { key: "presentDays", label: "Present Days" },
      { key: "absentDays", label: "Absent Days" },
      { key: "otHours", label: "OT Hours" },
      { key: "lateMarks", label: "Late Marks" },
    ],
  },
  {
    label: "Salary",
    columns: [
      { key: "basic", label: "Basic Salary" },
      { key: "otPay", label: "Overtime Salary" },
      { key: "gross", label: "Gross Salary" },
      { key: "lateCharge", label: "Late Mark Charges" },
      { key: "netPayable", label: "Salary After Late Marks" },
    ],
  },
  {
    label: "Deductions & payments",
    columns: [
      { key: "deduction", label: "Deductions" },
      { key: "advanceUsed", label: "Advance Used This Cycle" },
      { key: "advanceBalance", label: "Unused Advance Carried Forward" },
      { key: "payments", label: "Payments" },
      { key: "outstanding", label: "Outstanding" },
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
  paymentsForMonth,
  month,
  attendanceDays = [],
  holidays = [],
}) {
  return employees.map((e) => {
    const co = companies.find((c) => c.id === e.companyId);
    const g = grossFor(e.id, month);
    const deduction = deductionFor(e.id, month);
    const adv = advanceAppliedFor(e.id, month);
    const balance = advanceBalanceFor(e.id);
    const pay = paymentsForMonth(e.id, month).reduce((s, x) => s + x.amount, 0);
    const holidayDates = new Set(holidays
      .filter((h) => h.companyId === e.companyId)
      .map((h) => h.date));
    const { start, end } = cycleDateRange(co, month);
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
      basic: g.basic,
      otPay: g.ot,
      gross: g.gross,
      lateCharge: g.lateCharge || 0,
      netPayable: g.netPayable ?? g.gross - (g.lateCharge || 0),
      deduction,
      advanceUsed: adv,
      advanceBalance: balance,
      payments: pay,
      outstanding: g.gross - (g.lateCharge || 0) - deduction - adv - pay,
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
