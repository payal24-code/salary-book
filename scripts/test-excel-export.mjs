import assert from "node:assert/strict";
import {
  DEFAULT_EXCEL_COLUMNS,
  EXCEL_COLUMNS,
  buildEmployeeSummaryRows,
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

const summaryArgs = {
  employees,
  companies,
  attendanceDays,
  holidays: [],
  month: "2026-12",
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

assert.deepEqual(DEFAULT_EXCEL_COLUMNS, ["employeeId", "employee"]);
const defaults = selectExcelColumns(rows, DEFAULT_EXCEL_COLUMNS);
assert.equal(defaults.length, 100);
assert.deepEqual(Object.keys(defaults[0]), ["Employee ID", "Employee Name"]);
assert.equal(defaults[0]["Employee ID"], "X-1");
assert.equal(defaults[0]["Employee Name"], "Worker 1");

const custom = selectExcelColumns(rows, ["presentDays", "otHours", "dailyWage", "otRate"]);
assert.deepEqual(Object.keys(custom[0]), ["Daily Wage", "OT Rate", "Present Days", "OT Hours"], "output follows catalog order");
assert.equal(custom[0]["Daily Wage"], 500);
assert.equal(custom[0]["OT Rate"], 60);
assert.equal(custom[0]["Present Days"], 22);
assert.equal(custom[0]["OT Hours"], 44);
assert.ok(!("Employee Name" in custom[0]), "Employee Name can be deselected");
assert.ok(!("Employee ID" in custom[0]), "Employee ID can be deselected");

const all = selectExcelColumns(rows, EXCEL_COLUMNS.map((c) => c.key));
assert.equal(Object.keys(all[0]).length, EXCEL_COLUMNS.length);

console.log("ok  100 employees export as 100 rows with present days and combined OT hours");
console.log("ok  defaults are Employee ID + Employee Name, both deselectable");
console.log("ok  owner-selected columns (including Daily Wage and OT Rate) control the file");
console.log("\nAll Excel export tests passed.");
