import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { fetchAllRows } from "./fetchAll";
import { AUTO_REFRESH_ENABLED, AUTO_REFRESH_MS } from "./refreshConfig";
import { beginOperation, endOperation, hasPendingOperations } from "./operationGuard";
import {
  toCompany, toEmployee, toRecord, toDeduction, toAdvance,
  toPayment, toHoliday, toAttendanceDay, toLock,
} from "./dataStore";

/**
 * Read-only payroll data plus money-only writes for the accountant role.
 * Only fetches the tables the accountant RLS policies allow, and silently
 * refreshes every 30 seconds so entries made by the owner or operators stay
 * in sync without a loading flash or error toasts.
 */
export function useAccountantData(ownerId, pushToast) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    companies: [], employees: [], monthlyRecords: [], attendanceDays: [],
    deductions: [], advances: [], payments: [], holidays: [], monthLocks: [],
  });

  const notifyError = useCallback((err) => {
    console.error(err);
    pushToast?.(err?.message || "Something went wrong saving that.", "danger");
  }, [pushToast]);

  const reloadInFlight = useRef(false);
  const pendingReload = useRef(false);

  const reloadAll = useCallback(async ({ silent = false } = {}) => {
    if (!ownerId) return;
    if (reloadInFlight.current) {
      if (!silent) pendingReload.current = true;
      return;
    }
    reloadInFlight.current = true;
    try {
      if (!silent) setLoading(true);
      const [c, e, m, d, ded, a, p, h, l] = await Promise.all([
        fetchAllRows(() => supabase.from("companies").select("*").order("created_at")),
        fetchAllRows(() => supabase.from("employees").select("*").order("created_at")),
        fetchAllRows(() => supabase.from("monthly_records").select("*")),
        fetchAllRows(() => supabase.from("attendance_days").select("*").order("day")),
        fetchAllRows(() => supabase.from("deductions").select("*")),
        fetchAllRows(() => supabase.from("advances").select("*").order("date", { ascending: false })),
        fetchAllRows(() => supabase.from("payments").select("*").order("date", { ascending: false })),
        fetchAllRows(() => supabase.from("holidays").select("*").order("holiday_date")),
        fetchAllRows(() => supabase.from("month_locks").select("*")),
      ]);
      const errors = [c, e, m, d, ded, a, p, h, l].filter((r) => r.error);
      if (errors.length) {
        if (silent) console.warn("Accountant refresh failed:", errors.map((r) => r.error.message));
        else errors.forEach((r) => notifyError(r.error));
      }
      setData({
        companies: (c.data || []).map(toCompany),
        employees: (e.data || []).map(toEmployee),
        monthlyRecords: (m.data || []).map(toRecord),
        attendanceDays: (d.data || []).map(toAttendanceDay),
        deductions: (ded.data || []).map(toDeduction),
        advances: (a.data || []).map(toAdvance),
        payments: (p.data || []).map(toPayment),
        holidays: (h.data || []).map(toHoliday),
        monthLocks: (l.data || []).map(toLock),
      });
      if (!silent) setLoading(false);
    } catch (err) {
      if (silent) console.warn("Accountant auto-refresh failed:", err);
      else notifyError(err);
      if (!silent) setLoading(false);
    } finally {
      reloadInFlight.current = false;
      if (pendingReload.current) {
        pendingReload.current = false;
        reloadAll({ silent: true });
      }
    }
  }, [ownerId, notifyError]);
  const reloadRef = useRef(null);
  reloadRef.current = reloadAll;

  useEffect(() => { reloadAll(); }, [reloadAll]);

  // Temporarily disabled while bulk attendance is being worked on.
  useEffect(() => {
    if (!AUTO_REFRESH_ENABLED || !ownerId) return;
    const refresh = () => {
      if (document.visibilityState === "visible" && !hasPendingOperations()) {
        reloadRef.current?.({ silent: true });
      }
    };
    const interval = setInterval(refresh, AUTO_REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [ownerId]);

  /* ---------------- Money writes (only allowed in unlocked cycles) ---------------- */
  const withWrite = useCallback(async (fn) => {
    beginOperation();
    try {
      const result = await fn();
      if (result?.error) {
        notifyError(result.error);
        return null;
      }
      reloadRef.current?.({ silent: true });
      return result?.data ?? true;
    } catch (err) {
      notifyError(err);
      return null;
    } finally {
      endOperation();
    }
  }, [notifyError]);

  const addAdvance = useCallback((employeeId, fields) => withWrite(async () => {
    const { data: authData } = await supabase.auth.getUser();
    const { data, error } = await supabase.from("advances").insert({
      user_id: ownerId, employee_id: employeeId,
      date: fields.date, amount: Number(fields.amount), note: fields.note || null,
      entered_by: authData?.user?.id || null,
    }).select().single();
    return { data: data ? toAdvance(data) : null, error };
  }), [ownerId, withWrite]);

  const updateAdvance = useCallback((id, fields) => withWrite(async () => {
    const { data, error } = await supabase.from("advances").update({
      date: fields.date, amount: Number(fields.amount), note: fields.note || null,
    }).eq("id", id).select().single();
    return { data: data ? toAdvance(data) : null, error };
  }), [withWrite]);

  const deleteAdvance = useCallback((id) => withWrite(async () => {
    const { error } = await supabase.from("advances").delete().eq("id", id);
    return { error };
  }), [withWrite]);

  const addPayment = useCallback((employeeId, fields) => withWrite(async () => {
    const { data, error } = await supabase.from("payments").insert({
      user_id: ownerId, employee_id: employeeId,
      date: fields.date, amount: Number(fields.amount), note: fields.note || null,
    }).select().single();
    return { data: data ? toPayment(data) : null, error };
  }), [ownerId, withWrite]);

  const updatePayment = useCallback((id, fields) => withWrite(async () => {
    const { data, error } = await supabase.from("payments").update({
      date: fields.date, amount: Number(fields.amount), note: fields.note || null,
    }).eq("id", id).select().single();
    return { data: data ? toPayment(data) : null, error };
  }), [withWrite]);

  const deletePayment = useCallback((id) => withWrite(async () => {
    const { error } = await supabase.from("payments").delete().eq("id", id);
    return { error };
  }), [withWrite]);

  const saveDeduction = useCallback((employeeId, month, amount, note = "") => withWrite(async () => {
    const emp = data.employees.find((e) => e.id === employeeId);
    if (!emp) return { error: new Error("Employee not found.") };
    const existing = data.deductions.find((d) => d.employeeId === employeeId && d.month === month);
    if (existing) {
      const { data: row, error } = await supabase.from("deductions")
        .update({ amount: Number(amount) || 0, note: note || null })
        .eq("id", existing.id).select().single();
      return { data: row ? toDeduction(row) : null, error };
    }
    const { data: authData } = await supabase.auth.getUser();
    const { data: row, error } = await supabase.from("deductions").insert({
      owner_id: ownerId, company_id: emp.companyId, employee_id: employeeId, month,
      amount: Number(amount) || 0, note: note || null, created_by: authData?.user?.id || null,
    }).select().single();
    return { data: row ? toDeduction(row) : null, error };
  }), [data.employees, data.deductions, ownerId, withWrite]);

  const deleteDeduction = useCallback((id) => withWrite(async () => {
    const { error } = await supabase.from("deductions").delete().eq("id", id);
    return { error };
  }), [withWrite]);

  return {
    ...data, loading, reloadAll,
    addAdvance, updateAdvance, deleteAdvance,
    addPayment, updatePayment, deletePayment,
    saveDeduction, deleteDeduction,
  };
}
