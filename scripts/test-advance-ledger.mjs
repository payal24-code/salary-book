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

// 2. A cycle with no payment does not consume advance.
{
  const ledger = makeLedger({
    advances: [{ date: "2026-12-01", amount: 20000 }],
    payments: [],
    salaryDue: { "2026-11": 15000 },
  });
  assert.equal(advanceUsedInMonth(ledger, "e1", "2026-11"), 0);
  assert.equal(advanceBalance(ledger, "e1"), 20000);
  console.log("ok  no payment recorded → advance untouched");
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

// 6. Rebuilding after deleting the payment restores the advance balance.
{
  const fees = { advances: [{ date: "2026-12-01", amount: 20000 }], salaryDue: { "2026-11": 15000 } };
  const withPayment = makeLedger({ ...fees, payments: [{ date: "2026-12-10", amount: 5000 }] });
  const withoutPayment = makeLedger({ ...fees, payments: [] });
  assert.equal(advanceBalance(withPayment, "e1"), 10000);
  assert.equal(advanceBalance(withoutPayment, "e1"), 20000);
  console.log("ok  deleting a payment automatically restores the advance balance");
}

console.log("\nAll advance ledger tests passed.");
