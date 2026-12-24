// Verifies that a cycle is DISPLAYED under the month in which it ends while
// its stored key remains the month in which it starts. Run with:
//   node scripts/test-cycle-naming.mjs
import assert from "node:assert/strict";
import { cycleDisplayMonth, cycleDisplayLabel, cycleDateRange, cycleKeyForDate, dayMonthShort, weekdayName } from "../src/lib/attendance.js";
import { availableMonthKeys, monthKeysBetween } from "../src/lib/utils.js";

const company = {
  customCycle: true,
  cycleStartDay: 26,
  cycleEndDay: 25,
  cycleEndOffset: 0,
};

const cases = [
  ["2026-10", "November 2026", "2026-10-26", "2026-11-25"],
  ["2026-11", "December 2026", "2026-11-26", "2026-12-25"],
  ["2026-12", "January 2027", "2026-12-26", "2027-01-25"],
  ["2027-01", "February 2027", "2027-01-26", "2027-02-25"],
];

for (const [key, expectedLabel, expectedStart, expectedEnd] of cases) {
  const range = cycleDateRange(company, key);
  assert.equal(range.start, expectedStart, `${key} start date`);
  assert.equal(range.end, expectedEnd, `${key} end date`);
  assert.equal(cycleDisplayMonth(company, key), expectedLabel, `${key} display month`);
  console.log(`ok  ${key} (${range.start} → ${range.end}) displayed as "${cycleDisplayMonth(company, key)}"`);
}

// A cycle starting 25 Nov and ending 26 Dec is labelled December 2026.
const alt = { customCycle: true, cycleStartDay: 25, cycleEndDay: 26, cycleEndOffset: 1 };
assert.equal(cycleDisplayMonth(alt, "2026-11"), "December 2026");
console.log('ok  "2026-11" with 25 Nov → 26 Dec displayed as "December 2026"');

// Plain calendar months keep their existing label.
assert.equal(cycleDisplayMonth({ customCycle: false }, "2026-12"), "December 2026");
console.log('ok  non-custom 2026-12 displayed as "December 2026"');

// Stored keys are unchanged: a date in the cycle still resolves to the START key.
assert.equal(cycleKeyForDate(company, "2026-12-26"), "2026-12");
assert.equal(cycleKeyForDate(company, "2027-01-25"), "2026-12");
console.log("ok  stored cycle keys remain the start month (no records shifted)");

// The long label includes the real dates for custom cycles.
assert.match(cycleDisplayLabel(company, "2026-12"), /^January 2027 \(26 Dec – 25 Jan\)$/);
console.log(`ok  long label: "${cycleDisplayLabel(company, "2026-12")}"`);

// Every cycle from the earliest data to the current month stays selectable,
// including a June 20 advance under a custom 26 → 25 cycle.
const companies = [{ id: "c1", ...company }];
const employees = [{ id: "e1", companyId: "c1" }];
const allKeys = availableMonthKeys({
  companies,
  employees,
  dates: [{ employeeId: "e1", date: "2026-06-20", amount: 3600 }],
  keys: ["2026-02", "2026-12"],
  current: "2026-12",
});
assert.deepEqual(allKeys, monthKeysBetween("2026-02", "2026-12"), "continuous months from earliest data to current");
assert.equal(cycleKeyForDate(company, "2026-06-20"), "2026-05", "June 20 belongs to the cycle labelled June 2026");
assert.ok(allKeys.includes(cycleKeyForDate(company, "2026-06-20")), "June 20 cycle is present in the month list");
assert.equal(allKeys.length - 6, 5, "five earlier months beyond the latest six, available under Show more");
console.log("ok  June 20 advance cycle is included in all selectable months (Feb → Dec)");

assert.equal(dayMonthShort("2026-11-26"), "26 NOV", "calendar cell shows day + short month");
assert.equal(dayMonthShort("2026-12-01"), "1 DEC", "calendar cell handles single-digit days");
assert.equal(weekdayName("2026-11-26"), "Thursday", "calendar cell shows the full weekday name");
console.log("ok  calendar cells show '26 NOV' with full weekday name underneath");

console.log("\nAll cycle-naming tests passed.");
