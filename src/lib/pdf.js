import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { inr } from "./utils";

/** Generates a real, downloadable salary-slip PDF for one employee/month. */
export function downloadSalarySlip({ company, employee, monthLabel, presentDays, regularDays, extraDays = 0, extraPay = 0, otHours, lateMarks = 0, basic, ot, gross, lateCharge = 0, deduction = 0, advances, advanceBalance = 0, payments, outstanding }) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFontSize(16);
  doc.text(company?.name || "Company", pageWidth / 2, 50, { align: "center" });
  doc.setFontSize(10);
  doc.setTextColor(120);
  doc.text(company?.location || "", pageWidth / 2, 66, { align: "center" });
  doc.setTextColor(0);
  doc.setFontSize(12);
  doc.text("Salary Slip", pageWidth / 2, 88, { align: "center" });

  doc.setFontSize(10);
  doc.text(`Employee: ${employee.name}${employee.code ? ` (${employee.code})` : ""}`, 40, 120);
  doc.text(`Month: ${monthLabel}`, 40, 136);
  doc.text(`Present Days: ${presentDays}${extraDays ? ` (${regularDays} regular + ${extraDays} extra)` : ""}`, 40, 152);
  doc.text(`OT Hours: ${otHours}`, 40, 168);
  doc.text(`Late Marks: ${lateMarks}`, 40, 184);

  autoTable(doc, {
    startY: 202,
    head: [["Description", "Amount"]],
    body: [
      [regularDays !== undefined ? `Basic Salary (${regularDays} days)` : "Basic Salary", inr(basic)],
      ["Overtime Salary", inr(ot)],
      ...(extraDays ? [[`Extra Paid Days (${extraDays} × daily wage)`, inr(extraPay)]] : []),
      ["Gross Salary", inr(gross)],
      [`Late Mark Charges (${lateMarks} × OT rate)`, "- " + inr(lateCharge)],
      ["Salary After Late Marks", inr(gross - lateCharge)],
      ["Other Deductions", "- " + inr(deduction)],
      ["Advance Used This Cycle", "- " + inr(advances)],
      ["Unused Advance Carried Forward", inr(advanceBalance)],
      ["Payments This Cycle", "- " + inr(payments)],
      ["Net Outstanding", inr(outstanding)],
    ],
    theme: "grid",
    headStyles: { fillColor: [79, 70, 229] },
  });

  doc.save(`Salary_Slip_${employee.name.replace(/\s+/g, "_")}_${monthLabel.replace(/\s+/g, "_")}.pdf`);
}
