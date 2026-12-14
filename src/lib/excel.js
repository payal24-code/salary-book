import * as XLSX from "xlsx";

/** Exports attendance/OT/advances/payments for the given scope to a real .xlsx file. */
export function downloadExcelReport({ monthLabel, scopeLabel, employees, companies, grossFor, deductionFor, advancesForMonth, paymentsForMonth, month }) {
  const rows = employees.map((e) => {
    const co = companies.find((c) => c.id === e.companyId);
    const g = grossFor(e.id, month);
    const deduction = deductionFor(e.id, month);
    const adv = advancesForMonth(e.id, month).reduce((s, x) => s + x.amount, 0);
    const pay = paymentsForMonth(e.id, month).reduce((s, x) => s + x.amount, 0);
    return {
      "Employee ID": e.code || "",
      Employee: e.name,
      Company: co?.name || "",
      "Present Days": g.presentDays,
      "OT Hours": g.otHours,
      "Basic Salary": g.basic,
      "Overtime Salary": g.ot,
      "Gross Salary": g.gross,
      Deductions: deduction,
      Advances: adv,
      Payments: pay,
      Outstanding: g.gross - deduction - adv - pay,
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Report");
  XLSX.writeFile(workbook, `Salary_Report_${scopeLabel.replace(/\s+/g, "_")}_${monthLabel.replace(/\s+/g, "_")}.xlsx`);
}
