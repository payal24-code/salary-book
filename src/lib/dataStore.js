import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { attendanceSummary } from "./attendance";

/* Maps between the DB's snake_case columns and the app's camelCase objects. */
const toCompany = (r) => ({ id: r.id, name: r.name, location: r.location || "", type: r.type || "", codePrefix: r.code_prefix || "" });
const toEmployee = (r) => ({ id: r.id, companyId: r.company_id, code: r.employee_code || "", name: r.name, dailyWage: Number(r.daily_wage), otRate: Number(r.ot_rate) });
const toRecord = (r) => ({ id: r.id, employeeId: r.employee_id, month: r.month, presentDays: Number(r.present_days), otHours: Number(r.ot_hours), deduction: Number(r.deduction_amount || 0) });
const toDeduction = (r) => ({ id: r.id, employeeId: r.employee_id, companyId: r.company_id, month: r.month, amount: Number(r.amount || 0), note: r.note || "" });
const toAdvance = (r) => ({ id: r.id, employeeId: r.employee_id, date: r.date, amount: Number(r.amount), note: r.note || "" });
const toPayment = (r) => ({ id: r.id, employeeId: r.employee_id, date: r.date, amount: Number(r.amount), note: r.note || "" });
const toHoliday = (r) => ({ id: r.id, companyId: r.company_id, date: r.holiday_date, label: r.label || "Holiday" });
const toAttendanceDay = (r) => ({
  id: r.id, employeeId: r.employee_id, companyId: r.company_id, day: r.day,
  status: r.status, otHours: Number(r.ot_hours || 0), note: r.note || "", enteredBy: r.entered_by,
});
const toLock = (r) => ({ companyId: r.company_id, month: r.month, lockedBy: r.locked_by, lockedAt: r.locked_at });
const toCorrection = (r) => ({
  id: r.id, employeeId: r.employee_id, companyId: r.company_id, month: r.month, day: r.day,
  entityType: r.entity_type, entityId: r.entity_id,
  requestedValue: typeof r.requested_value === "string" ? JSON.parse(r.requested_value) : r.requested_value,
  reason: r.reason, status: r.status, requestedBy: r.requested_by,
  reviewNote: r.review_note || "", createdAt: r.created_at,
});
const toActivity = (r) => ({
  id: r.id, ownerId: r.owner_id, companyId: r.company_id, actorId: r.actor_id,
  actorEmail: r.actor_email || "", action: r.action, entityType: r.entity_type,
  entityId: r.entity_id || "", details: r.details, createdAt: r.created_at,
});

/**
 * Loads all payroll data for the logged-in user from Supabase and exposes
 * CRUD helpers that mirror the original localStorage-based app logic,
 * except every read/write now goes to the shared database instead of one browser.
 */
export function useSalaryData(userId, pushToast) {
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [monthlyRecords, setMonthlyRecords] = useState([]);
  const [deductions, setDeductions] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [payments, setPayments] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [attendanceDays, setAttendanceDays] = useState([]);
  const [monthLocks, setMonthLocks] = useState([]);
  const [corrections, setCorrections] = useState([]);
  const [activityLog, setActivityLog] = useState([]);

  const notifyError = useCallback((err) => {
    console.error(err);
    pushToast?.(err.message || "Something went wrong saving that.", "danger");
  }, [pushToast]);

  const reloadAll = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    const [c, e, m, ded, a, p, h, d, l, r, act] = await Promise.all([
      supabase.from("companies").select("*").order("created_at"),
      supabase.from("employees").select("*").order("created_at"),
      supabase.from("monthly_records").select("*"),
      supabase.from("deductions").select("*"),
      supabase.from("advances").select("*"),
      supabase.from("payments").select("*"),
      supabase.from("holidays").select("*").order("holiday_date"),
      supabase.from("attendance_days").select("*").order("day"),
      supabase.from("month_locks").select("*"),
      supabase.from("correction_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("activity_log").select("*").order("created_at", { ascending: false }).limit(300),
    ]);
    [c, e, m, a, p, h, d, l, r, act].forEach((res) => { if (res.error) notifyError(res.error); });
    // The deductions table is added by a follow-up migration. If it has not
    // been applied (or PostgREST's cache is stale), fall back to the mirrored
    // monthly-record value instead of interrupting the whole app.
    if (ded.error) console.warn("deductions unavailable:", ded.error.message);
    setCompanies((c.data || []).map(toCompany));
    setEmployees((e.data || []).map(toEmployee));
    setMonthlyRecords((m.data || []).map(toRecord));
    setDeductions((ded.data || []).map(toDeduction));
    setAdvances((a.data || []).map(toAdvance));
    setPayments((p.data || []).map(toPayment));
    setHolidays((h.data || []).map(toHoliday));
    setAttendanceDays((d.data || []).map(toAttendanceDay));
    setMonthLocks((l.data || []).map(toLock));
    setCorrections((r.data || []).map(toCorrection));
    setActivityLog((act.data || []).map(toActivity));
    setLoading(false);
  }, [userId, notifyError]);

  useEffect(() => { reloadAll(); }, [reloadAll]);

  /* ---------------- Companies ---------------- */
  const addCompany = useCallback(async (data) => {
    const cleanPrefix = String(data.codePrefix || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || null;
    const { data: row, error } = await supabase.from("companies").insert({
      name: data.name, location: data.location, type: data.type,
      code_prefix: cleanPrefix, user_id: userId,
    }).select().single();
    if (error) return notifyError(error);
    setCompanies((c) => [...c, toCompany(row)]);
    pushToast("Company added");
  }, [userId, notifyError, pushToast]);

  const updateCompany = useCallback(async (id, data) => {
    const cleanPrefix = String(data.codePrefix || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || null;
    const { data: row, error } = await supabase.from("companies").update({
      name: data.name, location: data.location, type: data.type, code_prefix: cleanPrefix,
    }).eq("id", id).select().single();
    if (error) { notifyError(error); reloadAll(); return; }
    setCompanies((c) => c.map((x) => (x.id === id ? toCompany(row) : x)));
    if (cleanPrefix !== (data.oldCodePrefix || null)) reloadAll();
    pushToast("Company updated");
  }, [notifyError, pushToast, reloadAll]);

  const deleteCompany = useCallback(async (id) => {
    const empIds = employees.filter((e) => e.companyId === id).map((e) => e.id);
    setCompanies((c) => c.filter((x) => x.id !== id));
    setEmployees((e) => e.filter((x) => x.companyId !== id));
    setMonthlyRecords((r) => r.filter((x) => !empIds.includes(x.employeeId)));
    setAdvances((a) => a.filter((x) => !empIds.includes(x.employeeId)));
    setPayments((p) => p.filter((x) => !empIds.includes(x.employeeId)));
    // DB cascades: deleting the company row auto-deletes its employees/records/advances/payments (see schema.sql "on delete cascade")
    const { error } = await supabase.from("companies").delete().eq("id", id);
    if (error) { notifyError(error); reloadAll(); return; }
    // Holidays, attendance days, locks and corrections cascade too.
    reloadAll();
    pushToast("Company deleted", "danger");
  }, [employees, notifyError, pushToast, reloadAll]);

  /* ---------------- Employees ---------------- */
  const addEmployee = useCallback(async (data) => {
    // A custom ID is saved exactly as typed; only a blank ID is generated by
    // the database trigger.
    const code = String(data.code || "").trim() || null;
    const { data: row, error } = await supabase.from("employees").insert({
      user_id: userId, company_id: data.companyId, name: data.name, daily_wage: data.dailyWage, ot_rate: data.otRate,
      employee_code: code,
    }).select().single();
    if (error) return notifyError(error);
    setEmployees((e) => [...e, toEmployee(row)]);
    pushToast("Employee added");
  }, [userId, notifyError, pushToast]);

  const updateEmployee = useCallback(async (id, data) => {
    const code = String(data.code || "").trim() || null;
    setEmployees((e) => e.map((x) => (x.id === id ? { ...x, code: code || x.code } : x)));
    const { data: row, error } = await supabase.from("employees").update({
      company_id: data.companyId, name: data.name, daily_wage: data.dailyWage, ot_rate: data.otRate,
      employee_code: code,
    }).eq("id", id).select().single();
    if (error) { notifyError(error); reloadAll(); return; }
    // Use the returned row so a newly generated ID (blank field) shows up
    // immediately. A custom ID is preserved by the trigger.
    setEmployees((e) => e.map((x) => (x.id === id ? toEmployee(row) : x)));
    pushToast("Employee updated");
  }, [notifyError, pushToast, reloadAll]);

  const deleteEmployee = useCallback(async (id) => {
    setEmployees((e) => e.filter((x) => x.id !== id));
    setMonthlyRecords((r) => r.filter((x) => x.employeeId !== id));
    setAdvances((a) => a.filter((x) => x.employeeId !== id));
    setPayments((p) => p.filter((x) => x.employeeId !== id));
    const { error } = await supabase.from("employees").delete().eq("id", id);
    if (error) { notifyError(error); reloadAll(); return; }
    reloadAll();
    pushToast("Employee deleted", "danger");
  }, [notifyError, pushToast, reloadAll]);

  /* ---------------- Monthly records ---------------- */
  const upsertMonthlyRecord = useCallback(async (employeeId, month, data) => {
    setMonthlyRecords((r) => {
      const exists = r.find((x) => x.employeeId === employeeId && x.month === month);
      if (exists) return r.map((x) => (x.employeeId === employeeId && x.month === month ? { ...x, ...data, deduction: data.deduction ?? x.deduction } : x));
      return [...r, { id: `temp_${Date.now()}`, employeeId, month, deduction: 0, ...data }];
    });
    // Deductions live in their own table; never overwrite the mirrored total
    // when only the monthly present-days/OT summary is being edited.
    const payload = {
      user_id: userId, employee_id: employeeId, month,
      present_days: data.presentDays, ot_hours: data.otHours,
    };
    if (data.deduction !== undefined) payload.deduction_amount = data.deduction;
    const { error } = await supabase.from("monthly_records").upsert(payload, { onConflict: "employee_id,month" });
    if (error) { notifyError(error); reloadAll(); return; }
    pushToast("Monthly record saved");
  }, [userId, notifyError, pushToast, reloadAll]);

  /* ---------------- Advances ---------------- */
  const addAdvance = useCallback(async (employeeId, data) => {
    const { data: row, error } = await supabase.from("advances").insert({
      user_id: userId, employee_id: employeeId, date: data.date, amount: data.amount, note: data.note,
    }).select().single();
    if (error) return notifyError(error);
    setAdvances((a) => [...a, toAdvance(row)]);
    pushToast("Advance recorded");
  }, [userId, notifyError, pushToast]);

  const deleteAdvance = useCallback(async (id) => {
    setAdvances((a) => a.filter((x) => x.id !== id));
    const { error } = await supabase.from("advances").delete().eq("id", id);
    if (error) { notifyError(error); reloadAll(); return; }
    pushToast("Advance removed", "danger");
  }, [notifyError, pushToast, reloadAll]);

  /* ---------------- Payments ---------------- */
  const addPayment = useCallback(async (employeeId, data) => {
    const { data: row, error } = await supabase.from("payments").insert({
      user_id: userId, employee_id: employeeId, date: data.date, amount: data.amount, note: data.note,
    }).select().single();
    if (error) return notifyError(error);
    setPayments((p) => [...p, toPayment(row)]);
    pushToast("Payment recorded");
  }, [userId, notifyError, pushToast]);

  const deletePayment = useCallback(async (id) => {
    setPayments((p) => p.filter((x) => x.id !== id));
    const { error } = await supabase.from("payments").delete().eq("id", id);
    if (error) { notifyError(error); reloadAll(); return; }
    pushToast("Payment removed", "danger");
  }, [notifyError, pushToast, reloadAll]);

  /* ---------------- Phase 2: daily attendance ---------------- */
  const syncLocalMonthly = useCallback((nextDays, employeeId, day) => {
    const month = day.slice(0, 7);
    const summary = attendanceSummary(nextDays.filter((d) => d.employeeId === employeeId && d.day.slice(0, 7) === month));
    setMonthlyRecords((rows) => {
      const exists = rows.find((r) => r.employeeId === employeeId && r.month === month);
      if (exists) return rows.map((r) => (r === exists ? { ...r, ...summary } : r));
      return [...rows, { id: `temp_${Date.now()}`, employeeId, month, deduction: 0, ...summary }];
    });
  }, []);

  const saveAttendanceDay = useCallback(async (employeeId, day, { status = "present", otHours = 0, note = "" } = {}) => {
    const emp = employees.find((e) => e.id === employeeId);
    if (!emp) return;
    const { data, error } = await supabase.from("attendance_days").upsert({
      owner_id: userId,
      company_id: emp.companyId,
      employee_id: employeeId,
      day,
      status,
      ot_hours: Number(otHours) || 0,
      note: note || null,
      entered_by: userId,
      updated_at: new Date().toISOString(),
    }, { onConflict: "employee_id,day" }).select().single();
    if (error) { notifyError(error); reloadAll(); return; }
    const next = [...attendanceDays.filter((d) => !(d.employeeId === employeeId && d.day === day)), toAttendanceDay(data)];
    setAttendanceDays(next);
    syncLocalMonthly(next, employeeId, day);
    pushToast("Attendance saved");
  }, [employees, userId, attendanceDays, notifyError, reloadAll, syncLocalMonthly, pushToast]);

  const deleteAttendanceDay = useCallback(async (id) => {
    const target = attendanceDays.find((d) => d.id === id);
    if (!target) return;
    const { error } = await supabase.from("attendance_days").delete().eq("id", id);
    if (error) { notifyError(error); reloadAll(); return; }
    const next = attendanceDays.filter((d) => d.id !== id);
    setAttendanceDays(next);
    syncLocalMonthly(next, target.employeeId, target.day);
    pushToast("Attendance entry removed", "danger");
  }, [attendanceDays, notifyError, reloadAll, syncLocalMonthly, pushToast]);

  /* ---------------- Phase 2: holidays ---------------- */
  const addHoliday = useCallback(async ({ companyId, date, label }) => {
    const { data, error } = await supabase.from("holidays").insert({
      owner_id: userId, company_id: companyId, holiday_date: date, label: label || "Holiday",
    }).select().single();
    if (error) { notifyError(error); return; }
    setHolidays((h) => [...h, toHoliday(data)].sort((a, b) => a.date.localeCompare(b.date)));
    pushToast("Holiday added");
  }, [userId, notifyError, pushToast]);

  const deleteHoliday = useCallback(async (id) => {
    setHolidays((h) => h.filter((x) => x.id !== id));
    const { error } = await supabase.from("holidays").delete().eq("id", id);
    if (error) { notifyError(error); reloadAll(); return; }
    pushToast("Holiday removed", "danger");
  }, [notifyError, reloadAll, pushToast]);

  /* ---------------- Phase 2: deductions + month locks ---------------- */
  const setDeduction = useCallback(async (employeeId, month, amount) => {
    const value = Number(amount) || 0;
    const emp = employees.find((e) => e.id === employeeId);
    if (!emp) return;
    // Deductions live in their own table; the DB trigger mirrors the total
    // back to monthly_records.deduction_amount for older reports/queries.
    const { data, error } = await supabase.from("deductions").upsert({
      owner_id: userId, company_id: emp.companyId, employee_id: employeeId, month,
      amount: value, created_by: userId,
    }, { onConflict: "employee_id,month" }).select().single();
    if (error) { notifyError(error); reloadAll(); return; }
    const row = toDeduction(data);
    setDeductions((rows) => rows.some((r) => r.employeeId === employeeId && r.month === month)
      ? rows.map((r) => (r.employeeId === employeeId && r.month === month ? row : r))
      : [...rows, row]);
    setMonthlyRecords((rows) => rows.some((r) => r.employeeId === employeeId && r.month === month)
      ? rows.map((r) => (r.employeeId === employeeId && r.month === month ? { ...r, deduction: value } : r))
      : [...rows, { id: `temp_${Date.now()}`, employeeId, month, presentDays: 0, otHours: 0, deduction: value }]);
    pushToast("Deduction saved");
  }, [employees, userId, notifyError, reloadAll, pushToast]);

  const lockMonth = useCallback(async (companyId, month) => {
    const { error } = await supabase.from("month_locks").insert({
      company_id: companyId, month, owner_id: userId, locked_by: userId,
    });
    if (error) { notifyError(error); reloadAll(); return; }
    setMonthLocks((l) => [...l, { companyId, month, lockedBy: userId, lockedAt: new Date().toISOString() }]);
    pushToast(`${month} locked for this company`);
  }, [userId, notifyError, reloadAll, pushToast]);

  const unlockMonth = useCallback(async (companyId, month) => {
    setMonthLocks((l) => l.filter((x) => !(x.companyId === companyId && x.month === month)));
    const { error } = await supabase.from("month_locks").delete().eq("company_id", companyId).eq("month", month);
    if (error) { notifyError(error); reloadAll(); return; }
    pushToast(`${month} unlocked`, "danger");
  }, [notifyError, reloadAll, pushToast]);

  /* ---------------- Phase 2: correction requests + codes ---------------- */
  const submitCorrectionRequest = useCallback(async ({ employeeId, month, day = null, entityType, entityId = null, requestedValue, reason }) => {
    const emp = employees.find((e) => e.id === employeeId);
    if (!emp) return;
    const { data, error } = await supabase.from("correction_requests").insert({
      owner_id: userId, company_id: emp.companyId, employee_id: employeeId, month, day,
      entity_type: entityType, entity_id: entityId, requested_value: requestedValue,
      reason, requested_by: userId, status: "pending",
    }).select().single();
    if (error) { notifyError(error); return; }
    setCorrections((r) => [toCorrection(data), ...r]);
    pushToast("Correction request sent to the owner");
  }, [employees, userId, notifyError, pushToast]);

  const reviewCorrectionRequest = useCallback(async (requestId, decision, note = "") => {
    const { error } = await supabase.rpc("review_correction_request", {
      p_request_id: requestId, p_decision: decision, p_note: note || null,
    });
    if (error) { notifyError(error); reloadAll(); return; }
    setCorrections((rows) => rows.map((r) => (r.id === requestId
      ? { ...r, status: decision, reviewNote: note || "", reviewedAt: new Date().toISOString() }
      : r)));
    reloadAll();
    pushToast(decision === "approved" ? "Correction applied" : "Request rejected", decision === "approved" ? "success" : "danger");
  }, [notifyError, reloadAll, pushToast]);

  const setCompanyPrefix = useCallback(async (companyId, prefix) => {
    const clean = String(prefix || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || null;
    const { error } = await supabase.from("companies").update({ code_prefix: clean }).eq("id", companyId);
    if (error) { notifyError(error); return; }
    pushToast(clean ? `Employee IDs will use ${clean}-` : "Custom prefix removed");
    reloadAll();
  }, [notifyError, pushToast, reloadAll]);

  return {
    loading, companies, employees, monthlyRecords, deductions, advances, payments,
    holidays, attendanceDays, monthLocks, corrections, activityLog,
    addCompany, updateCompany, deleteCompany,
    addEmployee, updateEmployee, deleteEmployee,
    upsertMonthlyRecord, addAdvance, deleteAdvance, addPayment, deletePayment,
    saveAttendanceDay, deleteAttendanceDay,
    addHoliday, deleteHoliday,
    setDeduction, lockMonth, unlockMonth,
    submitCorrectionRequest, reviewCorrectionRequest, setCompanyPrefix,
    reloadAll,
  };
}
