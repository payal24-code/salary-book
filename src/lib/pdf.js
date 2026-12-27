import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { buildReportTable } from "./excel";

function safeName(value) {
  return String(value || "Report").replace(/\s+/g, "_").replace(/[^A-Za-z0-9_-]/g, "");
}

/**
 * Generates a clean landscape PDF report with one row per employee and the
 * fields chosen in the Reports export dialog.
 */
export function downloadEmployeeSummaryPdf({ rows, columns, scopeLabel, monthLabel, includeTotals = true }) {
  const { headers, chosen, body, totals } = buildReportTable(rows, columns, { includeTotals });
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  const addHeader = () => {
    doc.setTextColor(30, 41, 59);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("SalaryBook — Payroll Report", 28, 30);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`${monthLabel}  ·  ${scopeLabel}  ·  ${rows.length} employee${rows.length === 1 ? "" : "s"}`, 28, 44);
  };

  const numericAlign = (colIndex) => (chosen[colIndex]?.numeric ? "right" : "left");

  autoTable(doc, {
    startY: 56,
    head: [headers],
    body: body.length ? body : [["No records for this selection"]],
    foot: totals ? [totals] : undefined,
    theme: "striped",
    margin: { left: 28, right: 28, bottom: 34 },
    styles: { font: "helvetica", fontSize: 7.5, cellPadding: 3.5, lineColor: [226, 232, 240], lineWidth: 0.4, textColor: [30, 41, 59] },
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.5 },
    footStyles: { fillColor: [238, 242, 255], textColor: [30, 41, 59], fontStyle: "bold", fontSize: 7.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: Object.fromEntries(chosen.map((_, i) => [i, { halign: numericAlign(i) }])),
    didDrawPage: () => addHeader(),
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`Page ${i} of ${pages}`, pageWidth - 28, doc.internal.pageSize.getHeight() - 16, { align: "right" });
  }

  doc.save(`Salary_Report_${safeName(scopeLabel)}_${safeName(monthLabel)}.pdf`);
}
