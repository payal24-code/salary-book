import * as XLSX from "xlsx";

function saveSheet(rows, sheetName, fileName) {
  const worksheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Message: "No records for this selection" }]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, fileName);
}

function safeName(value) {
  return String(value || "Report").replace(/\s+/g, "_").replace(/[^A-Za-z0-9_-]/g, "");
}

/** Exports attendance/OT/advances/payments for the given scope to a real .xlsx file. */
export function downloadExcelReport({ monthLabel, scopeLabel, employees, companies, grossFor, deductionFor, advanceAppliedFor, advanceBalanceFor, paymentsForMonth, month }) {
  const rows = employees.map((e) => {
    const co = companies.find((c) => c.id === e.companyId);
    const g = grossFor(e.id, month);
    const deduction = deductionFor(e.id, month);
    const adv = advanceAppliedFor(e.id, month);
    const balance = advanceBalanceFor(e.id);
    const pay = paymentsForMonth(e.id, month).reduce((s, x) => s + x.amount, 0);
    return {
      "Employee ID": e.code || "",
      Employee: e.name,
      Company: co?.name || "",
      "Present Days": g.presentDays,
      "OT Hours": g.otHours,
      "Late Marks": g.lateMarks || 0,
      "Basic Salary": g.basic,
      "Overtime Salary": g.ot,
      "Gross Salary": g.gross,
      "Late Mark Charges": g.lateCharge || 0,
      "Salary After Late Marks": g.netPayable ?? g.gross - (g.lateCharge || 0),
      Deductions: deduction,
      "Advance Used This Cycle": adv,
      "Unused Advance Carried Forward": balance,
      Payments: pay,
      Outstanding: g.gross - (g.lateCharge || 0) - deduction - adv - pay,
    };
  });

  saveSheet(rows, "Report", `Salary_Report_${safeName(scopeLabel)}_${safeName(monthLabel)}.xlsx`);
}

/** Exports the daily/weekly/monthly attendance-and-salary rows shown on screen. */
export function downloadAttendanceReport({ rows, scopeLabel, monthLabel, groupingLabel }) {
  const data = rows.map((r) => ({
    Period: r.periodLabel,
    "Employee ID": r.employeeId,
    Employee: r.employee,
    Company: r.company,
    Status: r.status || "",
    "Present Days": r.presentDays,
    "Absent Days": r.absentDays,
    "OT Hours": r.otHours,
    "Late Marks": r.lateMarks,
    "Basic Salary": r.basic,
    "Overtime Salary": r.otPay,
    "Gross Salary": r.basic + r.otPay,
    "Late Mark Charges": r.lateCharge,
    "Net Salary Earned": r.salaryEarned,
  }));
  saveSheet(data, "Attendance", `Attendance_${safeName(groupingLabel)}_${safeName(scopeLabel)}_${safeName(monthLabel)}.xlsx`);
}

/** Exports a day-by-day attendance sheet for one company or one worker. */
export function downloadAttendanceSheet({ rows, scopeLabel, monthLabel, rangeLabel }) {
  const data = rows.map((r) => ({
    Date: r.period,
    "Employee ID": r.employeeId,
    Employee: r.employee,
    Company: r.company,
    Status: r.status,
    "Present Days": r.presentDays,
    "OT Hours": r.otHours,
    "Late Marks": r.lateMarks,
    "Basic Salary": r.basic,
    "Overtime Salary": r.otPay,
    "Late Mark Charges": r.lateCharge,
    "Net Salary Earned": r.salaryEarned,
  }));
  const rangePart = rangeLabel ? `_${safeName(rangeLabel)}` : "";
  saveSheet(data, "Attendance Sheet", `Attendance_Sheet_${safeName(scopeLabel)}_${safeName(monthLabel)}${rangePart}.xlsx`);
}
