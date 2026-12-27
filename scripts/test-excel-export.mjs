import assert from "node:assert/strict";
import {
  DEFAULT_EXCEL_COLUMNS,
  EXCEL_COLUMNS,
  buildEmployeeSummaryRows,
  buildReportTable,
  excelColumnWidths,
  reportColumnWidths,
  selectExcelColumns,
} from "../src/lib/excel.js";

const companies = [{ id: "c1", name: "Company X" }];
const employees = Array.from({ length: 100 }, (_, i) => ({
  id: `e${i}`,
  companyId: "c1",
  code: `X-${i + 1}`,
  name: `Worker ${i + 1}`,
  dailyWage: 500 + i,
  otRate: 60 + i,
}));
const attendanceDays = employees.flatMap((e) =>
  Array.from({ length: 30 }, (_, d) => ({
    employeeId: e.id,
    day: `2026-12-${String(d + 1).padStart(2, "0")}`,
    status: d < 22 ? "present" : "absent",
    otHours: d < 22 ? 2 : 0,
    lateMarks: 0,
  })));
const advances = [
  { employeeId: "e0", date: "2026-12-05", amount: 3000 },
  { employeeId: "e0", date: "2026-12-20", amount: 1500 },
  { employeeId: "e0", date: "2026-11-30", amount: 9000 },
  { employeeId: "e0", date: "2027-01-02", amount: 7000 },
];

const summaryArgs = {
  employees,
  companies,
  attendanceDays,
  holidays: [],
  month: "2026-12",
  advances,
  grossFor: (id) => {
    const days = attendanceDays.filter((d) => d.employeeId === id && d.status === "present");
    const emp = employees.find((e) => e.id === id);
    const presentDays = days.length;
    const otHours = days.reduce((s, d) => s + d.otHours, 0);
    const basic = presentDays * emp.dailyWage;
    const ot = otHours * emp.otRate;
    return { presentDays, otHours, lateMarks: 0, basic, ot, gross: basic + ot, lateCharge: 0, netPayable: basic + ot };
  },
  deductionFor: () => 100,
  advanceAppliedFor: () => 200,
  advanceBalanceFor: () => 50,
  paymentsForMonth: () => [{ amount: 300 }],
};

const rows = buildEmployeeSummaryRows(summaryArgs);
assert.equal(rows.length, 100, "one summary row per employee (100, not 3000)");
assert.equal(rows[0].presentDays, 22);
assert.equal(rows[0].otHours, 44, "combined OT hours for the whole month");
assert.equal(rows[0].absentDays, 8);
assert.equal(rows[0].dailyWage, 500);
assert.equal(rows[0].otRate, 60);
assert.equal(rows[0].basic, 22 * 500);
assert.equal(rows[0].otPay, 44 * 60);
assert.equal(rows[0].advanceGiven, 4500, "advance given counts entries dated inside this cycle only");
assert.equal(rows[1].advanceGiven, 0);
assert.ok(!("advanceUsed" in rows[0]), "advance used column is gone");

assert.deepEqual(DEFAULT_EXCEL_COLUMNS, EXCEL_COLUMNS.map((c) => c.key), "Reports asks for every field by default");
const defaults = selectExcelColumns(rows, DEFAULT_EXCEL_COLUMNS);
assert.equal(defaults.length, 100);
assert.deepEqual(Object.keys(defaults[0]), EXCEL_COLUMNS.map((c) => c.label));
assert.equal(defaults[0]["ID"], "X-1");
assert.equal(defaults[0]["Name"], "Worker 1");
assert.equal(defaults[0]["Present"], 22);
assert.equal(defaults[0]["Absent"], 8);

const custom = selectExcelColumns(rows, ["presentDays", "otHours", "dailyWage", "otRate", "advanceGiven", "advanceBalance"]);
assert.deepEqual(
  Object.keys(custom[0]),
  ["Wage", "OT Rate", "Present", "OT Hrs", "Advance Given", "Adv Bal"],
  "output follows catalog order with short headers",
);
assert.equal(custom[0]["Wage"], 500);
assert.equal(custom[0]["OT Rate"], 60);
assert.equal(custom[0]["Present"], 22);
assert.equal(custom[0]["OT Hrs"], 44);
assert.equal(custom[0]["Advance Given"], 4500);
assert.equal(custom[0]["Adv Bal"], 50);
assert.ok(!("ID" in custom[0]), "ID can be deselected");
assert.ok(!("Name" in custom[0]), "Name can be deselected");

const all = selectExcelColumns(rows, EXCEL_COLUMNS.map((c) => c.key));
assert.equal(Object.keys(all[0]).length, EXCEL_COLUMNS.length);
assert.ok(Object.keys(all[0]).every((h) => h.length <= 13), "every Excel header is short");
assert.equal(all[0]["Due"], rows[0].gross - rows[0].lateCharge - rows[0].deduction - 200 - 300, "outstanding still uses automatic advance deduction");

const widths = excelColumnWidths(all);
assert.equal(widths.length, EXCEL_COLUMNS.length);
assert.ok(widths.every((w) => w.wch >= 8 && w.wch <= 40), "auto-sized column widths stay in a readable range");
assert.ok(widths[Object.keys(all[0]).indexOf("Advance Given")].wch >= 15, "Advance Given column is pre-sized");

const table = buildReportTable(rows, DEFAULT_EXCEL_COLUMNS, { includeTotals: true });
assert.deepEqual(table.headers, EXCEL_COLUMNS.map((c) => c.label));
assert.equal(table.body.length, 100, "clean report stays one row per employee");
assert.equal(table.totals[table.headers.indexOf("TOTAL")] ?? table.totals[0], "TOTAL");
assert.equal(table.totals[table.headers.indexOf("Present")], 2200);
assert.equal(table.totals[table.headers.indexOf("Absent")], 800);
assert.ok(reportColumnWidths([table.headers, ...table.body]).every((w) => w.wch >= 9 && w.wch <= 40));
assert.equal(buildReportTable(rows, DEFAULT_EXCEL_COLUMNS, { includeTotals: false }).totals, null);

console.log("ok  100 employees export as 100 rows with present days and combined OT hours");
console.log("ok  Advance Given counts advances handed out in the cycle (not advance used)");
console.log("ok  defaults to every field in one table, all deselectable, with short Excel headers");
console.log("ok  owner-selected columns control the file and auto-sized widths need no expanding");
console.log("\nAll Excel export tests passed.");
