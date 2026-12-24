import { cycleKeyForDate } from "./attendance.js";

/**
 * Derives advance usage and remaining balance from recorded advances,
 * payments and salary due. Nothing is stored separately: the ledger is
 * recomputed from the underlying rows, so editing or deleting a payment,
 * attendance day, deduction or advance always keeps every total in sync.
 *
 * Rule: when a cycle has at least one payment, any shortfall between salary
 * due (gross − late charges − deductions) and the payments made is covered
 * automatically from advance, capped by the advance received up to that
 * cycle. A cycle with no payment leaves its advance untouched (it stays as
 * outstanding), and unused advance carries forward to later cycles.
 */
export function buildAdvanceLedger({
  employees = [],
  companies = [],
  advances = [],
  payments = [],
  grossFor,
  deductionFor,
}) {
  const ledger = new Map();

  for (const emp of employees) {
    const company = companies.find((c) => c.id === emp.companyId);
    const empAdvances = advances.filter((a) => a.employeeId === emp.id);
    const empPayments = payments.filter((p) => p.employeeId === emp.id);
    const totalReceived = empAdvances.reduce((s, a) => s + Number(a.amount || 0), 0);

    const receivedByMonth = new Map();
    const paidByMonth = new Map();
    for (const a of empAdvances) {
      const month = company ? cycleKeyForDate(company, a.date) : String(a.date || "").slice(0, 7);
      receivedByMonth.set(month, (receivedByMonth.get(month) || 0) + Number(a.amount || 0));
    }
    for (const p of empPayments) {
      const month = company ? cycleKeyForDate(company, p.date) : String(p.date || "").slice(0, 7);
      paidByMonth.set(month, (paidByMonth.get(month) || 0) + Number(p.amount || 0));
    }

    let receivedSoFar = 0;
    let usedAll = 0;
    const usedByMonth = new Map();
    const months = Array.from(new Set([...receivedByMonth.keys(), ...paidByMonth.keys()])).sort();

    for (const month of months) {
      receivedSoFar += receivedByMonth.get(month) || 0;
      const payTotal = paidByMonth.get(month) || 0;
      if (payTotal <= 0) continue;

      const g = grossFor(emp.id, month) || {};
      const deduction = Number(deductionFor(emp.id, month) || 0);
      const payable = Math.max(0, Number(g.netPayable ?? g.gross ?? 0) - deduction);
      const shortfall = Math.max(0, payable - payTotal);
      const available = Math.max(0, receivedSoFar - usedAll);
      const used = Math.min(shortfall, available);

      if (used > 0) usedByMonth.set(month, used);
      usedAll += used;
    }

    ledger.set(emp.id, {
      usedByMonth,
      usedAll,
      totalReceived,
      balance: Math.max(0, totalReceived - usedAll),
    });
  }

  return ledger;
}

export const advanceUsedInMonth = (ledger, employeeId, month) =>
  ledger.get(employeeId)?.usedByMonth.get(month) || 0;

export const advanceUsedAll = (ledger, employeeId) =>
  ledger.get(employeeId)?.usedAll || 0;

export const advanceBalance = (ledger, employeeId) =>
  ledger.get(employeeId)?.balance || 0;

export const advanceTotal = (ledger, employeeId) =>
  ledger.get(employeeId)?.totalReceived || 0;
