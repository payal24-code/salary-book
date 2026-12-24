import { cycleKeyForDate, shiftMonthKey } from "./attendance.js";

export const inr = (n) => "₹" + Math.round(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });

// Builds the last `count` months ending at the current month, e.g. [{key:'2026-06',label:'June 2026'}, ...]
// This replaces the old hardcoded MONTHS array so the app keeps working correctly every month.
export function getRecentMonths(count = 6) {
  const months = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    months.push({ key, label });
  }
  return months;
}

export function currentMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Continuous ascending month keys from `from` to `to` inclusive. */
export function monthKeysBetween(from, to) {
  if (!from || !to || from > to) return [];
  const keys = [];
  for (let key = from; key <= to; key = shiftMonthKey(key, 1)) keys.push(key);
  return keys;
}

/**
 * Every cycle from the earliest recorded data to the current month, so older
 * months (e.g. a June advance) remain selectable in reports and history.
 * Dates are mapped to their company's cycle key; keys from monthly records,
 * deductions, locks and corrections are used directly.
 */
export function availableMonthKeys({
  companies = [],
  employees = [],
  dates = [],
  keys = [],
  current = currentMonthKey(),
} = {}) {
  const companyById = new Map(companies.map((c) => [c.id, c]));
  const employeeById = new Map(employees.map((e) => [e.id, e]));
  const found = keys.filter(Boolean);
  for (const row of dates) {
    const date = row?.date || row?.day;
    if (!date || typeof date !== "string" || date.length < 7) continue;
    const company = companyById.get(row.companyId || employeeById.get(row.employeeId)?.companyId);
    found.push(company ? cycleKeyForDate(company, date) : date.slice(0, 7));
  }
  return monthKeysBetween(found.sort()[0] || current, current);
}

export function fmtDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export const CHART_COLORS = ["#4f46e5", "#0ea5e9", "#f59e0b", "#10b981", "#ec4899"];
