import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { fetchAllRows } from "./fetchAll";
import { attendanceSummary, cycleDateRange, cycleKeyForDate, MAX_EXTRA_DAYS_PER_CYCLE } from "./attendance";
import { AUTO_REFRESH_ENABLED, AUTO_REFRESH_MS } from "./refreshConfig";
import { beginOperation, endOperation, hasPendingOperations } from "./operationGuard";

/* Maps between the DB's snake_case columns and the app's camelCase objects. */
export const toCompany = (r) => ({
  id: r.id,
  name: r.name,
  location: r.location || "",
  type: r.type || "",
  customCycle: !!r.custom_cycle,
  cycleStartDay: r.cycle_start_day || 1,
  cycleEndDay: r.cycle_end_day || 1,
  cycleEndOffset: Number(r.cycle_end_offset || 0),
});
export const toEmployee = (r) => ({
  id: r.id,
  companyId: r.company_id,
  code: r.employee_code || "",
  name: r.name,
  dailyWage: Number(r.daily_wage),
  otRate: Number(r.ot_rate),
  archived: !!r.archived,
  archivedAt: r.archived_at || null,
});
export const toRecord = (r) => ({ id: r.id, employeeId: r.employee_id, month: r.month, presentDays: Number(r.present_days), otHours: Number(r.ot_hours), deduction: Number(r.deduction_amount || 0) });
export const toDeduction = (r) => ({ id: r.id, employeeId: r.employee_id, companyId: r.company_id, month: r.month, amount: Number(r.amount || 0), note: r.note || "" });
export const toAdvance = (r) => ({ id: r.id, employeeId: r.employee_id, date: r.date, amount: Number(r.amount), note: r.note || "" });
export const toPayment = (r) => ({ id: r.id, employeeId: r.employee_id, date: r.date, amount: Number(r.amount), note: r.note || "" });
export const toHoliday = (r) => ({ id: r.id, companyId: r.company_id, date: r.holiday_date, label: r.label || "Holiday" });
export const toAttendanceDay = (r) => ({
  id: r.id, employeeId: r.employee_id, companyId: r.company_id, day: r.day,
  status: r.status, otHours: Number(r.ot_hours || 0), lateMarks: Number(r.late_marks || 0),
  extraDay: !!r.extra_day,
  note: r.note || "", enteredBy: r.entered_by,
});
export const toLock = (r) => ({ companyId: r.company_id, month: r.month, lockedBy: r.locked_by, lockedAt: r.locked_at });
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

function companyPayload(data) {
  return {
    name: data.name,
    location: data.location,
    type: data.type,
    custom_cycle: !!data.customCycle,
    cycle_start_day: data.customCycle ? Number(data.cycleStartDay) || 1 : null,
    cycle_end_day: data.customCycle ? Number(data.cycleEndDay) || 1 : null,
    cycle_end_offset: data.customCycle ? Number(data.cycleEndOffset) || 0 : 0,
  };
}

/**
 * Loads all payroll data for the logged-in user from Supabase and exposes
 * CRUD helpers that mirror the original localStorage-based app logic,
 * except every read/write now goes to the shared database instead of one browser.
 */
export function useSalaryData(userId, pushToast) {
  const [loading, setLoading] = useState(true);
  const [ownerCode, setOwnerCodeState] = useState("");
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

  const reloadInFlight = useRef(false);
  const pendingReload = useRef(false);
  const reloadAllRef = useRef(null);

  // Keeps the 30-second poll from replacing data mid-save or while a form is open.
  const runWrite = useCallback(async (fn) => {
    beginOperation();
    try { return await fn(); } finally { endOperation(); }
  }, []);

  const reloadAll = useCallback(async ({ silent = false } = {}) => {
    if (!userId) return;
    if (reloadInFlight.current) {
      // Never overlap requests. A silent poll simply skips; an explicit reload
      // after a write is queued so it still picks up the latest data.
      if (!silent) pendingReload.current = true;
      return;
    }
    reloadInFlight.current = true;
    try {
      if (!silent) setLoading(true);
      const [pr, c, e, m, ded, a, p, h, d, l, r, act] = await Promise.all([
        supabase.from("profiles").select("owner_code").eq("id", userId).maybeSingle(),
        fetchAllRows(() => supabase.from("companies").select("*").order("created_at")),
        fetchAllRows(() => supabase.from("employees").select("*").order("created_at")),
        fetchAllRows(() => supabase.from("monthly_records").select("*")),
        fetchAllRows(() => supabase.from("deductions").select("*")),
        fetchAllRows(() => supabase.from("advances").select("*")),
        fetchAllRows(() => supabase.from("payments").select("*")),
        fetchAllRows(() => supabase.from("holidays").select("*").order("holiday_date")),
        fetchAllRows(() => supabase.from("attendance_days").select("*").order("day")),
        fetchAllRows(() => supabase.from("month_locks").select("*")),
        fetchAllRows(() => supabase.from("correction_requests").select("*").order("created_at", { ascending: false })),
        supabase.from("activity_log").select("*").order("created_at", { ascending: false }).limit(300),
      ]);
      [pr, c, e, m, a, p, h, d, l, r, act].forEach((res) => { if (res.error) notifyError(res.error); });
      // These arrive in follow-up migrations. If one has not been applied (or
      // PostgREST's cache is stale), fall back instead of breaking the app.
      if (ded.error) console.warn("deductions unavailable:", ded.error.message);
      if (pr.error) console.warn("owner code unavailable:", pr.error.message);
      setOwnerCodeState(pr.data?.owner_code || "");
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
    } catch (err) {
      if (silent) console.warn("Auto-refresh failed:", err);
      else notifyError(err);
      setLoading(false);
    } finally {
      reloadInFlight.current = false;
      if (pendingReload.current) {
        pendingReload.current = false;
        reloadAllRef.current?.();
      }
    }
  }, [userId, notifyError]);
  reloadAllRef.current = reloadAll;

  useEffect(() => { reloadAll(); }, [reloadAll]);

  // Silently pull the latest data every 30 seconds so changes made on another
  // device (or by an operator) appear without a manual refresh or loading flash.
  // Temporarily disabled while bulk attendance is being worked on.
  useEffect(() => {
    if (!AUTO_REFRESH_ENABLED || !userId) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (hasPendingOperations()) return;
      if (document.querySelector('[data-modal="open"]')) return;
      reloadAll({ silent: true });
    };
    const interval = setInterval(refresh, AUTO_REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [userId, reloadAll]);

  const archivedGuard = useCallback((employeeId) => {
    const employee = employees.find((e) => e.id === employeeId);
    if (!employee?.archived) return false;
    notifyError(new Error("This employee is archived and frozen. Restore them from Archive first."));
    return true;
  }, [employees, notifyError]);

  /* ---------------- Companies ---------------- */
  const addCompany = useCallback(async (data) => {
    const { data: row, error } = await supabase.from("companies").insert({
      ...companyPayload(data), user_id: userId,
    }).select().single();
    if (error) return notifyError(error);
    setCompanies((c) => [...c, toCompany(row)]);
    pushToast("Company added");
  }, [userId, notifyError, pushToast]);

  const updateCompany = useCallback(async (id, data) => {
    const { data: row, error } = await supabase.from("companies").update(companyPayload(data))
      .eq("id", id).select().single();
    if (error) { notifyError(error); reloadAll(); return; }
    setCompanies((c) => c.map((x) => (x.id === id ? toCompany(row) : x)));
    // A database trigger renumbers only auto-generated employee IDs when the
    // prefix changes; custom IDs typed by the owner are never touched.
    reloadAll();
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
    // One code per owner: the database assigns CODE-001, CODE-002, … from the
    // owner's code, across all of that owner's companies.
    const { data: row, error } = await supabase.from("employees").insert({
      user_id: userId, company_id: data.companyId, name: data.name, daily_wage: data.dailyWage, ot_rate: data.otRate,
    }).select().single();
    if (error) return notifyError(error);
    setEmployees((e) => [...e, toEmployee(row)]);
    pushToast("Employee added");
  }, [userId, notifyError, pushToast]);

  const updateEmployee = useCallback(async (id, data) => {
    if (archivedGuard(id)) return;
    const { data: row, error } = await supabase.from("employees").update({
      company_id: data.companyId, name: data.name, daily_wage: data.dailyWage, ot_rate: data.otRate,
    }).eq("id", id).select().single();
    if (error) { notifyError(error); reloadAll(); return; }
    setEmployees((e) => e.map((x) => (x.id === id ? toEmployee(row) : x)));
    pushToast("Employee updated");
  }, [archivedGuard, notifyError, pushToast, reloadAll]);

  // Moves an employee to another company. The database function keeps the same
  // employee row (so the ID/code and all history stay attached) and moves the
  // company tag on company-scoped child rows in one atomic transaction.
  const transferEmployee = useCallback(async (id, newCompanyId) => {
    if (archivedGuard(id)) return;
    const emp = employees.find((e) => e.id === id);
    if (!emp || !newCompanyId || emp.companyId === newCompanyId) return;
    const { error } = await supabase.rpc("transfer_employee", {
      p_employee_id: id, p_new_company_id: newCompanyId,
    });
    if (error) { notifyError(error); reloadAll(); return; }
    reloadAll();
    pushToast(`${emp.name} transferred to another company`);
  }, [archivedGuard, employees, notifyError, pushToast, reloadAll]);

  const deleteEmployee = useCallback(async (id) => {
    setEmployees((e) => e.filter((x) => x.id !== id));
    setMonthlyRecords((r) => r.filter((x) => x.employeeId !== id));
    setAdvances((a) => a.filter((x) => x.employeeId !== id));
    setPayments((p) => p.filter((x) => x.employeeId !== id));
    // Unfreeze first so cascading child-row deletes pass the archive guard.
    await supabase.from("employees").update({ archived: false }).eq("id", id);
    const { error } = await supabase.from("employees").delete().eq("id", id);
    if (error) { notifyError(error); reloadAll(); return; }
    reloadAll();
    pushToast("Employee deleted", "danger");
  }, [notifyError, pushToast, reloadAll]);

  const setEmployeeArchived = useCallback(async (id, archived) => {
    const { data: row, error } = await supabase.from("employees").update({
      archived,
      archived_at: archived ? new Date().toISOString() : null,
      archived_by: archived ? userId : null,
    }).eq("id", id).select().single();
    if (error) { notifyError(error); reloadAll(); return; }
    setEmployees((rows) => rows.map((x) => (x.id === id ? toEmployee(row) : x)));
    reloadAll();
    pushToast(archived ? "Employee archived — all records frozen" : "Employee restored", archived ? "danger" : "success");
  }, [userId, notifyError, pushToast, reloadAll]);

  const archiveEmployee = useCallback((id) => setEmployeeArchived(id, true), [setEmployeeArchived]);
  const unarchiveEmployee = useCallback((id) => setEmployeeArchived(id, false), [setEmployeeArchived]);

  /* ---------------- Monthly records ---------------- */
  const upsertMonthlyRecord = useCallback(async (employeeId, month, data) => {
    if (archivedGuard(employeeId)) return;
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
    const { error } = await runWrite(() => supabase.from("monthly_records").upsert(payload, { onConflict: "employee_id,month" }));
    if (error) { notifyError(error); reloadAll(); return; }
    pushToast("Monthly record saved");
  }, [userId, archivedGuard, notifyError, pushToast, reloadAll, runWrite]);

  /**
   * Owner-only "Fill manually" for a cycle: stores total Present Days and OT
   * Hours directly. If the cycle has day-by-day rows, they are replaced so the
   * manual totals actually drive salary, reports and outstanding (daily rows
   * take precedence over monthly summaries).
   */
  const fillAttendanceManually = useCallback(async (employeeId, month, data) => {
    if (archivedGuard(employeeId)) return false;
    const emp = employees.find((e) => e.id === employeeId);
    const company = companies.find((c) => c.id === emp?.companyId);
    if (!emp || !company) return false;
    const { start, end } = cycleDateRange(company, month);
    if (monthLocks.some((l) => l.companyId === emp.companyId && l.month === month)) {
      notifyError(new Error("This cycle is locked. Unlock it from Calendar & Month Locks first."));
      return false;
    }
    const existingDays = attendanceDays.filter((d) =>
      d.employeeId === employeeId && d.day >= start && d.day <= end);
    if (existingDays.length) {
      const { error: delError } = await runWrite(() => supabase
        .from("attendance_days")
        .delete()
        .eq("employee_id", employeeId)
        .gte("day", start)
        .lte("day", end));
      if (delError) { notifyError(delError); reloadAll(); return false; }
      setAttendanceDays((rows) => rows.filter((d) =>
        !(d.employeeId === employeeId && d.day >= start && d.day <= end)));
    }
    const totals = {
      presentDays: Math.max(0, Number(data.presentDays) || 0),
      otHours: Math.max(0, Number(data.otHours) || 0),
    };
    const { error } = await runWrite(() => supabase.from("monthly_records").upsert({
      user_id: userId, employee_id: employeeId, month,
      present_days: totals.presentDays, ot_hours: totals.otHours,
    }, { onConflict: "employee_id,month" }));
    if (error) { notifyError(error); reloadAll(); return false; }
    setMonthlyRecords((rows) => rows.some((r) => r.employeeId === employeeId && r.month === month)
      ? rows.map((r) => (r.employeeId === employeeId && r.month === month ? { ...r, ...totals } : r))
      : [...rows, { id: `temp_${Date.now()}`, employeeId, month, deduction: 0, ...totals }]);
    pushToast(existingDays.length
      ? `Manual totals saved · ${existingDays.length} day entries replaced`
      : "Manual totals saved");
    return true;
  }, [employees, companies, monthLocks, attendanceDays, userId, archivedGuard, notifyError, reloadAll, runWrite, pushToast]);

  /* ---------------- Advances ---------------- */
  const addAdvance = useCallback(async (employeeId, data) => {
    if (archivedGuard(employeeId)) return;
    const { data: row, error } = await runWrite(() => supabase.from("advances").insert({
      user_id: userId, employee_id: employeeId, date: data.date, amount: data.amount, note: data.note,
    }).select().single());
    if (error) return notifyError(error);
    setAdvances((a) => [...a, toAdvance(row)]);
    pushToast("Advance recorded");
  }, [userId, archivedGuard, notifyError, pushToast, runWrite]);

  const deleteAdvance = useCallback(async (id) => {
    const target = advances.find((x) => x.id === id);
    if (!target || archivedGuard(target.employeeId)) return;
    setAdvances((a) => a.filter((x) => x.id !== id));
    const { error } = await runWrite(() => supabase.from("advances").delete().eq("id", id));
    if (error) { notifyError(error); reloadAll(); return; }
    pushToast("Advance removed", "danger");
  }, [advances, archivedGuard, notifyError, pushToast, reloadAll, runWrite]);

  /* ---------------- Payments ---------------- */
  const addPayment = useCallback(async (employeeId, data) => {
    if (archivedGuard(employeeId)) return;
    const { data: row, error } = await runWrite(() => supabase.from("payments").insert({
      user_id: userId, employee_id: employeeId, date: data.date, amount: data.amount, note: data.note,
    }).select().single());
    if (error) return notifyError(error);
    setPayments((p) => [...p, toPayment(row)]);
    pushToast("Payment recorded");
  }, [userId, archivedGuard, notifyError, pushToast, runWrite]);

  const deletePayment = useCallback(async (id) => {
    const target = payments.find((x) => x.id === id);
    if (!target || archivedGuard(target.employeeId)) return;
    setPayments((p) => p.filter((x) => x.id !== id));
    const { error } = await runWrite(() => supabase.from("payments").delete().eq("id", id));
    if (error) { notifyError(error); reloadAll(); return; }
    pushToast("Payment removed", "danger");
  }, [payments, archivedGuard, notifyError, pushToast, reloadAll, runWrite]);

  /* ---------------- Phase 2: daily attendance ---------------- */
  const syncLocalMonthly = useCallback((nextDays, employeeId, deletedDay = null) => {
    const emp = employees.find((e) => e.id === employeeId);
    const company = companies.find((c) => c.id === emp?.companyId);
    if (!company) return;
    const touched = new Set();
    nextDays.filter((d) => d.employeeId === employeeId)
      .forEach((d) => touched.add(cycleKeyForDate(company, d.day)));
    if (deletedDay) touched.add(cycleKeyForDate(company, deletedDay));

    setMonthlyRecords((rows) => {
      const kept = rows.filter((r) => !(r.employeeId === employeeId && touched.has(r.month)));
      const rebuilt = Array.from(touched).map((month) => {
        const prior = rows.find((r) => r.employeeId === employeeId && r.month === month);
        const summary = attendanceSummary(nextDays.filter((d) =>
          d.employeeId === employeeId && cycleKeyForDate(company, d.day) === month));
        return {
          id: prior?.id || `temp_${Date.now()}_${month}`,
          employeeId, month, deduction: prior?.deduction || 0, ...summary,
          // monthly_records.present_days mirrors regular calendar-day P rows.
          presentDays: summary.regularDays,
        };
      });
      return [...kept, ...rebuilt];
    });
  }, [employees, companies]);

  const saveAttendanceDay = useCallback(async (employeeId, day, { status = "present", otHours = 0, lateMarks = 0, extraDay = false, note = "" } = {}, opts = {}) => {
    const emp = employees.find((e) => e.id === employeeId);
    if (!emp || archivedGuard(employeeId)) return false;
    const mark = status === "absent" ? "absent" : "present";
    const company = companies.find((c) => c.id === emp.companyId);
    const month = cycleKeyForDate(company, day);
    const { start, end } = cycleDateRange(company, month);
    // Enforce the per-cycle extra paid day cap (counting this day).
    let finalExtra = mark === "present" && !!extraDay;
    if (finalExtra) {
      const used = attendanceDays.filter((d) =>
        d.employeeId === employeeId && d.day >= start && d.day <= end && d.day !== day && d.status === "present" && d.extraDay
      ).length;
      if (used >= MAX_EXTRA_DAYS_PER_CYCLE) {
        notifyError(new Error(`This employee already has ${MAX_EXTRA_DAYS_PER_CYCLE} extra paid days in this cycle.`));
        return false;
      }
    }
    const { data, error } = await runWrite(() => supabase.from("attendance_days").upsert({
      owner_id: userId,
      company_id: emp.companyId,
      employee_id: employeeId,
      day,
      status: mark,
      ot_hours: mark === "present" ? Number(otHours) || 0 : 0,
      late_marks: mark === "present" ? Math.max(0, Math.floor(Number(lateMarks) || 0)) : 0,
      extra_day: finalExtra,
      note: note || null,
      entered_by: userId,
    }, { onConflict: "employee_id,day" }).select().single());
    if (error) { notifyError(error); reloadAll(); return false; }
    const next = [...attendanceDays.filter((d) => !(d.employeeId === employeeId && d.day === day)), toAttendanceDay(data)];
    setAttendanceDays(next);
    syncLocalMonthly(next, employeeId, day);
    if (!opts.silent) pushToast("Attendance saved");
    return true;
  }, [employees, companies, archivedGuard, userId, attendanceDays, notifyError, reloadAll, syncLocalMonthly, pushToast, runWrite]);

  const deleteAttendanceDay = useCallback(async (id) => {
    const target = attendanceDays.find((d) => d.id === id);
    if (!target || archivedGuard(target.employeeId)) return;
    const { error } = await runWrite(() => supabase.from("attendance_days").delete().eq("id", id));
    if (error) { notifyError(error); reloadAll(); return; }
    const next = attendanceDays.filter((d) => d.id !== id);
    setAttendanceDays(next);
    syncLocalMonthly(next, target.employeeId, target.day);
    pushToast("Attendance entry removed", "danger");
  }, [attendanceDays, archivedGuard, notifyError, reloadAll, syncLocalMonthly, pushToast, runWrite]);

  // TEMP: bulk mark selected days present/absent (remove when 48-hour rule is added).
  // Remove this once the 48-hour attendance entry rule is introduced.
  const bulkSaveAttendanceDays = useCallback(async (items, status) => {
    const mark = status === "absent" ? "absent" : "present";
    const clean = (items || []).filter((it) => it?.employeeId && it?.day);
    if (clean.length === 0) return false;
    // Validate all rows belong to unlocked, non-archived employees.
    for (const it of clean) {
      const emp = employees.find((e) => e.id === it.employeeId);
      if (!emp || archivedGuard(it.employeeId)) return false;
      const company = companies.find((c) => c.id === emp.companyId);
      const month = cycleKeyForDate(company, it.day);
      if (monthLocks.some((l) => l.companyId === emp.companyId && l.month === month)) {
        notifyError(new Error("One of the selected days is in a locked month."));
        return false;
      }
    }
    const payload = clean.map((it) => {
      const emp = employees.find((e) => e.id === it.employeeId);
      const existing = attendanceDays.find((d) => d.employeeId === it.employeeId && d.day === it.day);
      return {
        owner_id: userId,
        company_id: emp.companyId,
        employee_id: it.employeeId,
        day: it.day,
        status: mark,
        ot_hours: mark === "present" ? Number(existing?.otHours || 0) : 0,
        late_marks: mark === "present" ? Math.max(0, Math.floor(Number(existing?.lateMarks || 0))) : 0,
        extra_day: mark === "present" ? !!existing?.extraDay : false,
        note: existing?.note || null,
        entered_by: userId,
      };
    });
    const { data, error } = await runWrite(() => supabase
      .from("attendance_days")
      .upsert(payload, { onConflict: "employee_id,day" })
      .select());
    if (error) { notifyError(error); reloadAll(); return false; }
    const saved = (data || []).map(toAttendanceDay);
    const savedKeys = new Set(saved.map((d) => `${d.employeeId}__${d.day}`));
    const next = [...attendanceDays.filter((d) => !savedKeys.has(`${d.employeeId}__${d.day}`)), ...saved];
    setAttendanceDays(next);
    // Rebuild monthly summaries for each touched employee.
    const touchedEmployees = [...new Set(clean.map((it) => it.employeeId))];
    const nextByEmp = new Map();
    for (const id of touchedEmployees) nextByEmp.set(id, next.filter((d) => d.employeeId === id));
    setMonthlyRecords((rows) => {
      let out = rows;
      for (const empId of touchedEmployees) {
        const emp = employees.find((e) => e.id === empId);
        const company = companies.find((c) => c.id === emp?.companyId);
        if (!company) continue;
        const empDays = nextByEmp.get(empId) || [];
        const touchedMonths = new Set(clean.filter((it) => it.employeeId === empId).map((it) => cycleKeyForDate(company, it.day)));
        const kept = out.filter((r) => !(r.employeeId === empId && touchedMonths.has(r.month)));
        const rebuilt = Array.from(touchedMonths).map((month) => {
          const prior = out.find((r) => r.employeeId === empId && r.month === month);
          const summary = attendanceSummary(empDays.filter((d) => cycleKeyForDate(company, d.day) === month));
          return {
            id: prior?.id || `temp_${Date.now()}_${month}_${empId}`,
            employeeId: empId, month, deduction: prior?.deduction || 0, ...summary,
            presentDays: summary.regularDays,
          };
        });
        out = [...kept, ...rebuilt];
      }
      return out;
    });
    pushToast(`${saved.length} day${saved.length === 1 ? "" : "s"} marked ${mark}`);
    return true;
  }, [employees, companies, attendanceDays, monthLocks, archivedGuard, userId, notifyError, pushToast, reloadAll, runWrite]);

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
    if (!emp || archivedGuard(employeeId)) return;
    // Deductions live in their own table; the DB trigger mirrors the total
    // back to monthly_records.deduction_amount for older reports/queries.
    const { data, error } = await runWrite(() => supabase.from("deductions").upsert({
      owner_id: userId, company_id: emp.companyId, employee_id: employeeId, month,
      amount: value, created_by: userId,
    }, { onConflict: "employee_id,month" }).select().single());
    if (error) { notifyError(error); reloadAll(); return; }
    const row = toDeduction(data);
    setDeductions((rows) => rows.some((r) => r.employeeId === employeeId && r.month === month)
      ? rows.map((r) => (r.employeeId === employeeId && r.month === month ? row : r))
      : [...rows, row]);
    setMonthlyRecords((rows) => rows.some((r) => r.employeeId === employeeId && r.month === month)
      ? rows.map((r) => (r.employeeId === employeeId && r.month === month ? { ...r, deduction: value } : r))
      : [...rows, { id: `temp_${Date.now()}`, employeeId, month, presentDays: 0, otHours: 0, deduction: value }]);
    pushToast("Deduction saved");
  }, [employees, archivedGuard, userId, notifyError, reloadAll, pushToast, runWrite]);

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
    if (!emp || archivedGuard(employeeId)) return;
    const { data, error } = await supabase.from("correction_requests").insert({
      owner_id: userId, company_id: emp.companyId, employee_id: employeeId, month, day,
      entity_type: entityType, entity_id: entityId, requested_value: requestedValue,
      reason, requested_by: userId, status: "pending",
    }).select().single();
    if (error) { notifyError(error); return; }
    setCorrections((r) => [toCorrection(data), ...r]);
    pushToast("Correction request sent to the owner");
  }, [employees, archivedGuard, userId, notifyError, pushToast]);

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

  // The owner's single code drives every employee ID (CODE-001, CODE-002, …).
  // A database trigger renumbers all their workers when this changes.
  const setOwnerCode = useCallback(async (code) => {
    const clean = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
    if (clean && clean.length < 4) {
      notifyError(new Error("Employee code needs at least 4 letters or numbers."));
      return false;
    }
    const { error } = await supabase.from("profiles").update({ owner_code: clean || null })
      .eq("id", userId);
    if (error) { notifyError(error); return false; }
    pushToast(clean ? `Employee IDs now use ${clean}-` : "Employee code removed");
    await reloadAll();
    return true;
  }, [userId, notifyError, pushToast, reloadAll]);

  return {
    loading, ownerCode, companies, employees, monthlyRecords, deductions, advances, payments,
    holidays, attendanceDays, monthLocks, corrections, activityLog,
    addCompany, updateCompany, deleteCompany,
    addEmployee, updateEmployee, deleteEmployee, archiveEmployee, unarchiveEmployee, transferEmployee,
    upsertMonthlyRecord, fillAttendanceManually, addAdvance, deleteAdvance, addPayment, deletePayment,
    saveAttendanceDay, deleteAttendanceDay, bulkSaveAttendanceDays,
    addHoliday, deleteHoliday,
    setDeduction, lockMonth, unlockMonth,
    submitCorrectionRequest, reviewCorrectionRequest, setOwnerCode,
    reloadAll,
  };
}
