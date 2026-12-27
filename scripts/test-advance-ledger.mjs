import assert from "node:assert/strict";
import {
  buildAdvanceLedger,
  advanceUsedInMonth,
  advanceUsedAll,
  advanceBalance,
} from "../src/lib/advanceLedger.js";

const company = {
  id: "c1",
  customCycle: true,
  cycleStartDay: 26,
  cycleEndDay: 25,
  cycleEndOffset: 1,
};
const employees = [{ id: "e1", companyId: "c1", name: "Chandrkesh" }];

function makeLedger({ advances, payments, salaryDue }) {
  return buildAdvanceLedger({
    employees,
    companies: [company],
    advances: advances.map((a, i) => ({ id: `a${i}`, employeeId: "e1", ...a })),
    payments: payments.map((p, i) => ({ id: `p${i}`, employeeId: "e1", ...p })),
    grossFor: (_id, month) => ({ gross: salaryDue[month] ?? 0, netPayable: salaryDue[month] ?? 0 }),
    deductionFor: () => 0,
  });
}

// 1. Owner's example: ₹15,000 salary, ₹20,000 advance, ₹5,000 paid → ₹10,000 used, ₹10,000 left.
{
  const ledger = makeLedger({
    advances: [{ date: "2026-12-01", amount: 20000 }],
    payments: [{ date: "2026-12-10", amount: 5000 }],
    salaryDue: { "2026-11": 15000 },
  });
  assert.equal(advanceUsedInMonth(ledger, "e1", "2026-11"), 10000);
  assert.equal(advanceUsedAll(ledger, "e1"), 10000);
  assert.equal(advanceBalance(ledger, "e1"), 10000);
  const outstanding = 15000 - 10000 - 5000;
  assert.equal(outstanding, 0);
  console.log("ok  ₹15,000 salary + ₹20,000 advance + ₹5,000 payment → ₹10,000 advance left, ₹0 outstanding");
}

// 2. Advance already given reduces outstanding even before any payment is recorded.
{
  const ledger = makeLedger({
    advances: [{ date: "2026-12-01", amount: 20000 }],
    payments: [],
    salaryDue: { "2026-11": 15000 },
  });
  assert.equal(advanceUsedInMonth(ledger, "e1", "2026-11"), 15000);
  assert.equal(advanceBalance(ledger, "e1"), 5000);
  // outstanding = payable - deduction(0) - advUsed - payments(0)
  assert.equal(15000 - 15000 - 0, 0);
  console.log("ok  advance given covers salary due even with no payment recorded");
}

// 2b. Sonveer case: 600 advance on 4855 due => 4255 outstanding; paying 4500 later converts 245 extra into advance.
{
  const base = { advances: [{ date: "2026-12-01", amount: 600 }], salaryDue: { "2026-11": 4855 } };
  const noPayment = makeLedger({ ...base, payments: [] });
  assert.equal(advanceUsedInMonth(noPayment, "e1", "2026-11"), 600);
  assert.equal(advanceBalance(noPayment, "e1"), 0);
  assert.equal(4855 - 0 - 600 - 0, 4255);

  const fullishPayment = makeLedger({ ...base, payments: [{ date: "2026-12-15", amount: 4500 }] });
  assert.equal(advanceUsedInMonth(fullishPayment, "e1", "2026-11"), 355);
  assert.equal(advanceBalance(fullishPayment, "e1"), 245);
  assert.equal(4855 - 0 - 355 - 4500, 0);
  console.log("ok  Sonveer case: 600 advance => 4255 due; 4500 payment leaves 245 as carried advance");
}

// 3. Late charges and deductions reduce salary due before the shortfall is computed.
{
  const ledger = buildAdvanceLedger({
    employees,
    companies: [company],
    advances: [{ id: "a1", employeeId: "e1", date: "2026-12-01", amount: 20000 }],
    payments: [{ id: "p1", employeeId: "e1", date: "2026-12-10", amount: 5000 }],
    grossFor: () => ({ gross: 15000, netPayable: 14000 }),
    deductionFor: () => 500,
  });
  // payable = 14,000 − 500 = 13,500; shortfall = 8,500
  assert.equal(advanceUsedInMonth(ledger, "e1", "2026-11"), 8500);
  assert.equal(advanceBalance(ledger, "e1"), 11500);
  console.log("ok  shortfall uses net payable after late charges and deductions");
}

// 4. Usage is capped by the advance received up to that cycle; leftover stays outstanding.
{
  const ledger = makeLedger({
    advances: [{ date: "2026-12-01", amount: 4000 }],
    payments: [{ date: "2026-12-10", amount: 5000 }],
    salaryDue: { "2026-11": 15000 },
  });
  assert.equal(advanceUsedInMonth(ledger, "e1", "2026-11"), 4000);
  assert.equal(advanceBalance(ledger, "e1"), 0);
  const outstanding = 15000 - 4000 - 5000;
  assert.equal(outstanding, 6000);
  console.log("ok  shortfall capped at advance balance, remainder stays outstanding");
}

// 5. Multiple cycles in chronological order, including a later advance top-up.
{
  const ledger = makeLedger({
    advances: [
      { date: "2026-12-01", amount: 20000 }, // cycle 2026-11
      { date: "2027-01-05", amount: 5000 },  // cycle 2026-12
    ],
    payments: [
      { date: "2026-12-10", amount: 5000 },  // cycle 2026-11 → uses 10,000
      { date: "2027-01-10", amount: 10000 }, // cycle 2026-12 → uses 5,000
      { date: "2027-02-10", amount: 5000 },  // cycle 2027-01 → uses 10,000
    ],
    salaryDue: { "2026-11": 15000, "2026-12": 15000, "2027-01": 15000 },
  });
  assert.equal(advanceUsedInMonth(ledger, "e1", "2026-11"), 10000);
  assert.equal(advanceUsedInMonth(ledger, "e1", "2026-12"), 5000);
  assert.equal(advanceUsedInMonth(ledger, "e1", "2027-01"), 10000);
  assert.equal(advanceUsedAll(ledger, "e1"), 25000);
  assert.equal(advanceBalance(ledger, "e1"), 0);
  console.log("ok  multi-cycle allocation respects custom cycles and later top-ups");
}

// 6. Deleting a payment rebalances advance usage (extra payment becomes carried advance; removing it uses advance again).
{
  const fees = { advances: [{ date: "2026-12-01", amount: 20000 }], salaryDue: { "2026-11": 15000 } };
  const withPayment = makeLedger({ ...fees, payments: [{ date: "2026-12-10", amount: 5000 }] });
  const withoutPayment = makeLedger({ ...fees, payments: [] });
  assert.equal(advanceUsedInMonth(withPayment, "e1", "2026-11"), 10000);
  assert.equal(advanceBalance(withPayment, "e1"), 10000);
  assert.equal(advanceUsedInMonth(withoutPayment, "e1", "2026-11"), 15000);
  assert.equal(advanceBalance(withoutPayment, "e1"), 5000);
  console.log("ok  deleting a payment rebalances advance usage automatically");
}

console.log("\nAll advance ledger tests passed.");
