// Verifies that a cycle is DISPLAYED under the month in which it ends while
// its stored key remains the month in which it starts. Run with:
//   node scripts/test-cycle-naming.mjs
import assert from "node:assert/strict";
import { cycleDisplayMonth, cycleDisplayLabel, cycleDateRange, cycleKeyForDate } from "../src/lib/attendance.js";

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

console.log("\nAll cycle-naming tests passed.");
