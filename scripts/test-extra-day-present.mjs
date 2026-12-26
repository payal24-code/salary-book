import assert from "node:assert/strict";
import { attendanceSummary, MAX_EXTRA_DAYS_PER_CYCLE } from "../src/lib/attendance.js";

assert.equal(MAX_EXTRA_DAYS_PER_CYCLE, 4, "extra paid days are capped at 4 per employee per cycle");
import { buildAttendanceReportRows, summarizeAttendanceRows } from "../src/lib/attendanceReport.js";

const companies = [{
  id: "c1", name: "Sunfresh Agro Turbhe",
  customCycle: true, cycleStartDay: 26, cycleEndDay: 25, cycleEndOffset: 1,
}];
const employees = [{ id: "e1", companyId: "c1", code: "PRAJ-001", name: "Test Worker", dailyWage: 500, otRate: 60 }];

// A 30-day cycle (26 Nov – 25 Dec) with 30 regular present days, 4 of them
// also marked as extra paid days, and the last 5 days absent.
const days = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 26 + i));
  const day = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  const present = i < 25;
  return {
    employeeId: "e1",
    day,
    status: present ? "present" : "absent",
    otHours: 0,
    lateMarks: 0,
    extraDay: i < 4,
  };
});

const summary = attendanceSummary(days);
assert.equal(summary.regularDays, 25, "regular calendar present days");
assert.equal(summary.extraDays, 4, "extra paid days counted separately");
assert.equal(summary.presentDays, 29, "Present includes the 4 extra paid days");

for (const grouping of ["monthly", "daily"]) {
  const rows = buildAttendanceReportRows({
    employees, companies, attendanceDays: days, holidays: [], month: "2026-11", grouping,
  });
  const totals = summarizeAttendanceRows(rows);
  assert.equal(totals.presentDays, 29, `${grouping} report includes extra days in Present`);
  assert.equal(totals.absentDays, 5, `${grouping} report keeps absent days unchanged`);
  assert.equal(totals.extraDays, 4);
  assert.equal(totals.basic, 25 * 500, "Basic pays only regular present days");
  assert.equal(totals.extraPay, 4 * 500, "Extra Pay pays the 4 extra days once");
  assert.equal(totals.salaryEarned, 29 * 500, "total pay equals 29 days of wage, with no double counting");
}

console.log("ok  extra paid days are included in Present (25 regular + 4 extra = 29)");
console.log("ok  Basic (25 days) and Extra Pay (4 days) stay separate so pay is not doubled");
console.log("\nAll extra-day Present tests passed.");
