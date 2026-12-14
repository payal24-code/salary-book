import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

/**
 * Loads data across ALL users. This only returns more than one user's rows
 * when the logged-in account has is_admin = true in the `profiles` table —
 * enforced server-side by the RLS policies in supabase/admin-migration.sql,
 * not by anything in this file. A non-admin calling this just gets their
 * own rows back, same as the normal app.
 */
export function useAdminOverview(enabled) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [monthlyRecords, setMonthlyRecords] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [payments, setPayments] = useState([]);

  const reload = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    const [p, c, e, m, a, pay] = await Promise.all([
      supabase.from("profiles").select("id, email, is_admin, created_at"),
      supabase.from("companies").select("*").order("created_at"),
      supabase.from("employees").select("*").order("created_at"),
      supabase.from("monthly_records").select("*"),
      supabase.from("advances").select("*"),
      supabase.from("payments").select("*"),
    ]);
    const firstError = p.error || c.error || e.error || m.error || a.error || pay.error;
    if (firstError) {
      console.error(firstError);
      setError(firstError.message || "Could not load admin data.");
    }
    setProfiles(p.data || []);
    setCompanies((c.data || []).map((r) => ({ id: r.id, userId: r.user_id, name: r.name, location: r.location || "", type: r.type || "" })));
    setEmployees((e.data || []).map((r) => ({ id: r.id, userId: r.user_id, companyId: r.company_id, name: r.name, dailyWage: Number(r.daily_wage), otRate: Number(r.ot_rate) })));
    setMonthlyRecords((m.data || []).map((r) => ({ id: r.id, employeeId: r.employee_id, month: r.month, presentDays: Number(r.present_days), otHours: Number(r.ot_hours), deduction: Number(r.deduction_amount || 0) })));
    setAdvances((a.data || []).map((r) => ({ id: r.id, employeeId: r.employee_id, date: r.date, amount: Number(r.amount), note: r.note || "" })));
    setPayments((pay.data || []).map((r) => ({ id: r.id, employeeId: r.employee_id, date: r.date, amount: Number(r.amount), note: r.note || "" })));
    setLoading(false);
  }, [enabled]);

  useEffect(() => { reload(); }, [reload]);

  return { loading, error, profiles, companies, employees, monthlyRecords, advances, payments, reload };
}
