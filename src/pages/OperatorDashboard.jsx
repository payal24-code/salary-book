import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { fetchAllRows } from "../lib/fetchAll";
import { useAuth } from "../lib/AuthContext";
import { currentMonthKey, inr } from "../lib/utils";
import { cycleDateRange, cycleDisplayMonth, cycleKeyForDate, shiftMonthKey, todayISO, MAX_EXTRA_DAYS_PER_CYCLE, isHoliday } from "../lib/attendance";
import Icon from "../components/Icon";
import ThemeSelector from "../components/ThemeSelector";
import AttendanceGrid from "../components/AttendanceGrid";
import { Modal, Badge } from "../components/UI";
import { beginOperation, endOperation, hasPendingOperations } from "../lib/operationGuard";
import { AUTO_REFRESH_ENABLED, AUTO_REFRESH_MS } from "../lib/refreshConfig";
import { AdvanceForm, CorrectionRequestForm } from "../components/Forms";

function addOneDay(date) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function mapCompanyRow(co) {
  return {
    id: co.id,
    name: co.name,
    location: co.location || "",
    customCycle: !!co.custom_cycle,
    cycleStartDay: co.cycle_start_day || 1,
    cycleEndDay: co.cycle_end_day || 1,
    cycleEndOffset: Number(co.cycle_end_offset || 0),
  };
}

export default function OperatorDashboard() {
  const { operatorInfo, signOut, user } = useAuth();
  const [allCompanies, setAllCompanies] = useState([]);
  const [companiesLoading, setCompaniesLoading] = useState(true);
  const [companiesError, setCompaniesError] = useState("");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [monthOverride, setMonthOverride] = useState("");
  const [availableMonths, setAvailableMonths] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [days, setDays] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [locks, setLocks] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [advanceFor, setAdvanceFor] = useState(null);
  const [correctionFor, setCorrectionFor] = useState(null);
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  // Daily attendance marking (by date): select employees and mark one date at once.
  const [markDate, setMarkDate] = useState("");
  const [markSelectedIds, setMarkSelectedIds] = useState([]);
  const [markBusy, setMarkBusy] = useState(false);

  const requestSeq = useRef(0);
  const selectedCompanyIdRef = useRef("");
  const loadInFlight = useRef(false);
  const advanceForRef = useRef(null);
  const correctionForRef = useRef(null);
  advanceForRef.current = advanceFor;
  correctionForRef.current = correctionFor;
  const storageKey = `salarycalci.operator.company.${operatorInfo.id}`;

  const company = allCompanies.find((c) => c.id === selectedCompanyId) || null;
  const activeCycle = company ? cycleKeyForDate(company, todayISO()) : currentMonthKey();
  const cycleMonth = monthOverride || activeCycle;
  const { start, end } = cycleDateRange(company, cycleMonth);
  const locked = locks.some((l) => l.month === cycleMonth);
  const today = todayISO();
  const defaultAdvanceDate = today < start ? start : today > end ? end : today;
  const defaultMarkDate = today < start ? start : today > end ? end : today;
  const effectiveMarkDate = (markDate && markDate >= start && markDate <= end) ? markDate : defaultMarkDate;

  useEffect(() => {
    selectedCompanyIdRef.current = selectedCompanyId;
  }, [selectedCompanyId]);

  // Assigned companies are returned by RLS (only companies linked through
  // operator_companies for this active operator).
  const loadCompanies = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setCompaniesLoading(true);
      setCompaniesError("");
    }
    try {
      const { data, error: companiesQueryError } = await supabase
        .from("companies")
        .select("id, name, location, custom_cycle, cycle_start_day, cycle_end_day, cycle_end_offset")
        .order("created_at");
      if (companiesQueryError) {
        if (silent) { console.warn("Auto-refresh failed:", companiesQueryError.message); return; }
        setCompaniesError(companiesQueryError.message);
        setAllCompanies([]);
        setSelectedCompanyId("");
        return;
      }
      const mapped = (data || []).map(mapCompanyRow);
      let stored = "";
      try { stored = localStorage.getItem(storageKey) || ""; } catch { /* storage unavailable */ }
      setAllCompanies(mapped);
      setSelectedCompanyId((prev) => {
        if (mapped.some((c) => c.id === prev)) return prev;
        if (mapped.some((c) => c.id === stored)) return stored;
        return mapped[0]?.id || "";
      });
    } catch (err) {
      if (silent) console.warn("Auto-refresh failed:", err);
      else setCompaniesError(err.message || "Could not load companies.");
    } finally {
      if (!silent) setCompaniesLoading(false);
    }
  }, [storageKey]);

  useEffect(() => { loadCompanies(); }, [loadCompanies]);

  const load = useCallback(async (companyToLoad, { silent = false, month = null } = {}) => {
    if (!companyToLoad) return;
    if (silent && loadInFlight.current) return;
    loadInFlight.current = true;
    const seq = ++requestSeq.current;
    const companyId = companyToLoad.id;
    if (!silent) {
      setLoading(true);
      setError("");
    }

    try {
      const selectedMonth = month || cycleKeyForDate(companyToLoad, todayISO());
      const activeMonth = cycleKeyForDate(companyToLoad, todayISO());
      const range = cycleDateRange(companyToLoad, selectedMonth);
      const upper = addOneDay(range.end);

      // This RPC exposes only identity fields. The operator policy on the base
      // employees table is removed by the phase 3 migration, so wage/rate
      // columns cannot be fetched directly either.
      const [empRows, dayRows, holidayRows, lockRows, advanceRows, requestRows, dayIndexRows] = await Promise.all([
        fetchAllRows(() => supabase.rpc("get_operator_employees", { p_company_id: companyId })),
        fetchAllRows(() => supabase.from("attendance_days").select("*").eq("company_id", companyId).gte("day", range.start).lt("day", upper)),
        fetchAllRows(() => supabase.from("holidays").select("*").eq("company_id", companyId).gte("holiday_date", range.start).lt("holiday_date", upper)),
        fetchAllRows(() => supabase.from("month_locks").select("*").eq("company_id", companyId)),
        fetchAllRows(() => supabase.from("advances").select("*").eq("user_id", operatorInfo.owner_id).gte("date", range.start).lt("date", upper)),
        fetchAllRows(() => supabase.from("correction_requests").select("*").eq("company_id", companyId).eq("month", selectedMonth).order("created_at", { ascending: false })),
        fetchAllRows(() => supabase.from("attendance_days").select("day").eq("company_id", companyId)),
      ]);

      if (seq !== requestSeq.current) return;

      const err = [empRows, dayRows, holidayRows, lockRows, advanceRows, requestRows, dayIndexRows].find((r) => r.error);
      if (err) {
        if (silent) console.warn("Auto-refresh failed:", err.error.message);
        else setError(err.error.message);
      }
      const safeEmployees = (empRows.data || []).slice().sort((a, b) => String(a.employee_code || "").localeCompare(String(b.employee_code || "")));
      const employeeIds = new Set(safeEmployees.map((e) => e.id));

      if (!err || !silent) {
        const monthSet = new Set([activeMonth, selectedMonth]);
        for (let i = 1; i <= 6; i += 1) monthSet.add(shiftMonthKey(activeMonth, -i));
        (dayIndexRows.data || []).forEach((d) => monthSet.add(cycleKeyForDate(companyToLoad, d.day)));
        (lockRows.data || []).forEach((l) => monthSet.add(l.month));
        setAvailableMonths(Array.from(monthSet).filter(Boolean).sort().reverse());
        setEmployees(safeEmployees);
        setDays(dayRows.data || []);
        setHolidays((holidayRows.data || []).map((h) => ({ ...h, companyId: h.company_id, date: h.holiday_date })));
        setLocks(lockRows.data || []);
        setAdvances((advanceRows.data || []).filter((a) => employeeIds.has(a.employee_id)));
        setRequests(requestRows.data || []);
      }
      setLoading(false);
    } catch (err) {
      if (silent) console.warn("Auto-refresh failed:", err);
      else setError(err.message || "Could not load data.");
      setLoading(false);
    } finally {
      loadInFlight.current = false;
    }
  }, [operatorInfo.owner_id]);

  useEffect(() => {
    setExpandedId(null);
    setAdvanceFor(null);
    setCorrectionFor(null);
    setSearch("");
    setMarkSelectedIds([]);
    setMarkDate("");
    setDays([]);
    setHolidays([]);
    setLocks([]);
    setAdvances([]);
    setRequests([]);
    setEmployees([]);
    setError("");
    if (!company) {
      requestSeq.current += 1;
      setLoading(false);
      return;
    }
    load(company, { month: cycleMonth });
  }, [company, cycleMonth, load]);

  // Silently pull the latest company data every 30 seconds so owner edits and
  // other operators' changes appear without manual refresh or a loading flash.
  // Temporarily disabled while bulk attendance is being worked on.
  useEffect(() => {
    if (!AUTO_REFRESH_ENABLED || !company) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (hasPendingOperations()) return;
      if (advanceForRef.current || correctionForRef.current) return;
      loadCompanies({ silent: true });
      load(company, { silent: true, month: cycleMonth });
    };
    const interval = setInterval(refresh, AUTO_REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [company, cycleMonth, load, loadCompanies]);

  const switchCompany = (id) => {
    if (id === selectedCompanyId) return;
    requestSeq.current += 1;
    selectedCompanyIdRef.current = id;
    setLoading(true);
    setMonthOverride("");
    setAvailableMonths([]);
    setSelectedCompanyId(id);
    try { localStorage.setItem(storageKey, id); } catch { /* storage unavailable */ }
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  };

  // Keep OTA from swapping the running bundle while a write is in flight.
  const guarded = async (run) => {
    beginOperation();
    try {
      return await run();
    } finally {
      endOperation();
    }
  };

  const saveAttendance = async (employeeId, day, { status, otHours, lateMarks, extraDay, note }) => {
    if (!company || loading || locked || !operatorInfo.can_mark_attendance) return;
    const activeCompany = company;
    const companyId = activeCompany.id;
    return guarded(async () => {
      const mark = status === "absent" ? "absent" : "present";
      let finalExtra = mark === "present" && !!extraDay;
      if (finalExtra) {
        const used = days.filter((d) =>
          d.employee_id === employeeId && d.day >= start && d.day <= end && d.day !== day && d.status === "present" && !!d.extra_day
        ).length;
        if (used >= MAX_EXTRA_DAYS_PER_CYCLE) { setError(`This employee already has ${MAX_EXTRA_DAYS_PER_CYCLE} extra paid days in this cycle.`); return; }
      }
      const { error: saveError } = await supabase.from("attendance_days").upsert({
        owner_id: operatorInfo.owner_id,
        company_id: companyId,
        employee_id: employeeId,
        day,
        status: mark,
        ot_hours: mark === "present" ? Number(otHours) || 0 : 0,
        late_marks: mark === "present" ? Math.max(0, Math.floor(Number(lateMarks) || 0)) : 0,
        extra_day: finalExtra,
        note: note || null,
        entered_by: user.id,
      }, { onConflict: "employee_id,day" });
      if (selectedCompanyIdRef.current !== companyId) return;
      if (saveError) { setError("Could not save attendance: " + saveError.message); return; }
      showToast("Attendance saved");
      load(activeCompany, { month: cycleMonth });
    });
  };

  // TEMP: bulk mark selected days present/absent (remove when 48-hour rule is added).
  const bulkSaveAttendance = async (employeeId, dayList, status) => {
    if (!company || loading || locked || !operatorInfo.can_mark_attendance) return false;
    const activeCompany = company;
    const companyId = activeCompany.id;
    const mark = status === "absent" ? "absent" : "present";
    const clean = [...new Set((dayList || []).filter(Boolean))];
    if (clean.length === 0) return false;
    return guarded(async () => {
      const payload = clean.map((day) => {
        const existing = days.find((d) => d.employee_id === employeeId && d.day === day);
        return {
          owner_id: operatorInfo.owner_id,
          company_id: companyId,
          employee_id: employeeId,
          day,
          status: mark,
          ot_hours: mark === "present" ? Number(existing?.ot_hours || 0) : 0,
          late_marks: mark === "present" ? Math.max(0, Math.floor(Number(existing?.late_marks || 0))) : 0,
          extra_day: mark === "present" ? !!existing?.extra_day : false,
          note: existing?.note || null,
          entered_by: user.id,
        };
      });
      const { error: saveError } = await supabase
        .from("attendance_days")
        .upsert(payload, { onConflict: "employee_id,day" });
      if (selectedCompanyIdRef.current !== companyId) return;
      if (saveError) { setError("Could not save attendance: " + saveError.message); return false; }
      showToast(`${clean.length} day${clean.length === 1 ? "" : "s"} marked ${mark}`);
      load(activeCompany, { month: cycleMonth });
      return true;
    });
  };

  // Mark one selected date for many employees (regular daily marking, not per-day bulk range).
  const markSelectedEmployees = async (status) => {
    if (!company || loading || locked || !operatorInfo.can_mark_attendance) return false;
    const activeCompany = company;
    const companyId = activeCompany.id;
    const mark = status === "absent" ? "absent" : "present";
    const day = effectiveMarkDate;
    if (!day || day < start || day > end) { setError("Choose a date inside this cycle."); return false; }
    if (isHoliday(holidays, companyId, day)) { setError("Selected date is a company holiday."); return false; }
    const ids = markSelectedIds.filter((id) => employees.some((e) => e.id === id));
    if (ids.length === 0) { setError("Select at least one employee."); return false; }
    setMarkBusy(true);
    try {
      return await guarded(async () => {
        const payload = ids.map((employeeId) => {
          const existing = days.find((d) => d.employee_id === employeeId && d.day === day);
          return {
            owner_id: operatorInfo.owner_id,
            company_id: companyId,
            employee_id: employeeId,
            day,
            status: mark,
            ot_hours: mark === "present" ? Number(existing?.ot_hours || 0) : 0,
            late_marks: mark === "present" ? Math.max(0, Math.floor(Number(existing?.late_marks || 0))) : 0,
            extra_day: mark === "present" ? !!existing?.extra_day : false,
            note: existing?.note || null,
            entered_by: user.id,
          };
        });
        const { data, error: saveError } = await supabase
          .from("attendance_days")
          .upsert(payload, { onConflict: "employee_id,day" })
          .select();
        if (selectedCompanyIdRef.current !== companyId) return;
        if (saveError) { setError("Could not save attendance: " + saveError.message); return false; }
        const saved = data || [];
        const savedKeys = new Set(saved.map((d) => `${d.employee_id}__${d.day}`));
        setDays((current) => [...current.filter((d) => !savedKeys.has(`${d.employee_id}__${d.day}`)), ...saved]);
        showToast(`${ids.length} employee${ids.length === 1 ? "" : "s"} marked ${mark} for ${day}`);
        setMarkSelectedIds([]);
        return true;
      });
    } finally {
      setMarkBusy(false);
    }
  };

  const addAdvance = async (employeeId, { date, amount, note }) => {
    if (!company || loading || locked || !operatorInfo.can_add_advances) return;
    const activeCompany = company;
    const companyId = activeCompany.id;
    return guarded(async () => {
      const { error: advanceError } = await supabase.from("advances").insert({
        user_id: operatorInfo.owner_id,
        employee_id: employeeId,
        date,
        amount,
        note: note || "Advance payment",
        entered_by: user.id,
      });
      if (selectedCompanyIdRef.current !== companyId) return;
      if (advanceError) { setError("Could not save advance: " + advanceError.message); return; }
      setAdvanceFor(null);
      showToast("Advance recorded");
      load(activeCompany, { month: cycleMonth });
    });
  };

  const submitCorrection = async ({ employeeId, day, entityType, entityId, requestedValue, reason }) => {
    if (!company) return;
    const activeCompany = company;
    const companyId = activeCompany.id;
    const month = cycleMonth;
    return guarded(async () => {
      const { error: correctionError } = await supabase.from("correction_requests").insert({
        owner_id: operatorInfo.owner_id,
        company_id: companyId,
        employee_id: employeeId,
        month,
        day: entityType === "attendance" ? day : null,
        entity_type: entityType,
        entity_id: entityId,
        requested_value: requestedValue,
        reason,
        requested_by: user.id,
        status: "pending",
      });
      if (selectedCompanyIdRef.current !== companyId) return;
      if (correctionError) { setError("Could not send correction request: " + correctionError.message); return; }
      setCorrectionFor(null);
      showToast("Correction request sent to the owner");
      load(activeCompany, { month: cycleMonth });
    });
  };

  if (operatorInfo.status === "suspended") {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-sm text-center">
          <p className="text-sm text-rose-600 dark:text-rose-400 font-medium mb-2">This login has been suspended.</p>
          <p className="text-xs text-slate-400 mb-5">Contact your company owner if you believe this is a mistake.</p>
          <button onClick={signOut} className="text-sm text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300">Sign out</button>
        </div>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filteredEmployees = employees.filter((e) =>
    !q || e.name?.toLowerCase().includes(q) || (e.employee_code || "").toLowerCase().includes(q)
  );
  const showNoCompany = !companiesLoading && !companiesError && allCompanies.length === 0;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between px-4 sm:px-6 h-16 max-w-3xl mx-auto">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0 font-bold text-sm">₹</div>
            <div className="leading-tight min-w-0">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                {company?.name || (companiesLoading ? "Loading…" : "No company assigned")}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                {company
                  ? <>Attendance · {cycleDisplayMonth(company, cycleMonth)} <span className="hidden sm:inline">({start} → {end})</span></>
                  : "Attendance"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeSelector compact />
            <button onClick={signOut} className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center gap-1">
              <Icon name="logout" size={14} /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-4">
        {allCompanies.length > 1 && (
          <div className="flex items-center gap-2.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm px-4 py-3">
            <Icon name="building" size={16} className="text-slate-400 shrink-0" />
            <label htmlFor="operator-company-switcher" className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
              Company
            </label>
            <select
              id="operator-company-switcher"
              value={selectedCompanyId}
              onChange={(e) => switchCompany(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 dark:focus:border-indigo-600"
            >
              {allCompanies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <span className="text-[11px] text-slate-400 shrink-0">{allCompanies.length} assigned</span>
          </div>
        )}
        {company && (
          <div className="flex items-center gap-2.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm px-4 py-3">
            <Icon name="calendar" size={16} className="text-slate-400 shrink-0" />
            <label htmlFor="operator-month-switcher" className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
              Month
            </label>
            <select
              id="operator-month-switcher"
              value={cycleMonth}
              onChange={(e) => setMonthOverride(e.target.value === activeCycle ? "" : e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 dark:focus:border-indigo-600"
            >
              {(availableMonths.length ? availableMonths : [activeCycle]).map((m) => (
                <option key={m} value={m}>
                  {cycleDisplayMonth(company, m)}{locks.some((l) => l.month === m) ? " (locked)" : ""}
                </option>
              ))}
            </select>
            {monthOverride && (
              <button onClick={() => setMonthOverride("")} className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 shrink-0">
                Current
              </button>
            )}
          </div>
        )}
        {showNoCompany && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-8 text-center">
            <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
              <Icon name="building" size={20} />
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No company is assigned to this operator account yet.</p>
            <p className="text-xs text-slate-400 mt-1">Ask your owner to assign at least one company in Team, then sign in again.</p>
          </div>
        )}
        {companiesLoading && <p className="text-center text-sm text-slate-400 py-10">Loading…</p>}
        {!companiesLoading && (companiesError || error) && (
          <p className="text-sm text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950 rounded-lg px-4 py-2.5">{companiesError || error}</p>
        )}
        {!companiesLoading && company && loading && <p className="text-center text-sm text-slate-400 py-10">Loading…</p>}
        {company && !loading && locked && (
          <div className="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950 border border-rose-100 dark:border-rose-900 rounded-xl px-4 py-3">
            <Icon name="lock" size={15} /> {cycleDisplayMonth(company, cycleMonth)} is locked by the owner. You can view records but cannot make changes.
          </div>
        )}

        {company && !loading && employees.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Mark attendance for a date</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Select employees, pick a date, then mark everyone Present or Absent for that day.</p>
                </div>
                <span className="text-[11px] text-slate-400">{markSelectedIds.length} selected</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="date"
                  value={effectiveMarkDate}
                  min={start}
                  max={end > today ? today : end}
                  onChange={(e) => setMarkDate(e.target.value)}
                  disabled={locked || !operatorInfo.can_mark_attendance}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-700 dark:text-slate-200 disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={locked || !operatorInfo.can_mark_attendance}
                  onClick={() => {
                    const visibleIds = filteredEmployees.map((e) => e.id);
                    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => markSelectedIds.includes(id));
                    setMarkSelectedIds((prev) => allVisibleSelected
                      ? prev.filter((id) => !visibleIds.includes(id))
                      : [...new Set([...prev, ...visibleIds])]);
                  }}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
                >
                  {filteredEmployees.length > 0 && filteredEmployees.every((e) => markSelectedIds.includes(e.id)) ? "Clear visible" : "Select visible"}
                </button>
                <button type="button" disabled={markSelectedIds.length === 0} onClick={() => setMarkSelectedIds([])} className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50">Clear</button>
                <div className="flex-1" />
                <button
                  type="button"
                  disabled={markBusy || locked || !operatorInfo.can_mark_attendance || markSelectedIds.length === 0}
                  onClick={() => markSelectedEmployees("present")}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-3 py-2 text-xs font-medium text-white"
                >
                  {markBusy ? "Saving…" : "Mark Present"}
                </button>
                <button
                  type="button"
                  disabled={markBusy || locked || !operatorInfo.can_mark_attendance || markSelectedIds.length === 0}
                  onClick={() => markSelectedEmployees("absent")}
                  className="rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 px-3 py-2 text-xs font-medium text-white"
                >
                  Mark Absent
                </button>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" size={15} /></span>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search employees by name or ID…"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900 focus:border-indigo-300 dark:focus:border-indigo-700"
                />
              </div>
              <p className="text-[11px] text-slate-400">
                {filteredEmployees.length} of {employees.length} employees · tick employees for the selected date, or tap a name to open its calendar
              </p>
            </div>
            <div className="divide-y divide-slate-50 dark:divide-slate-800">
              {filteredEmployees.map((e) => {
                const expanded = expandedId === e.id;
                const employeeDays = days.filter((d) => d.employee_id === e.id);
                const employeeAdvances = advances.filter((a) => a.employee_id === e.id);
                const markSelected = markSelectedIds.includes(e.id);
                const dayRec = employeeDays.find((d) => d.day === effectiveMarkDate);
                const dayStatus = dayRec?.status;
                return (
                  <div key={e.id} className={markSelected ? "bg-indigo-50/40 dark:bg-indigo-950/20" : ""}>
                    <div className="flex items-center gap-2 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${e.name}`}
                        checked={markSelected}
                        disabled={locked || !operatorInfo.can_mark_attendance}
                        onChange={() => setMarkSelectedIds((prev) => prev.includes(e.id) ? prev.filter((id) => id !== e.id) : [...prev, e.id])}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 disabled:opacity-40 shrink-0"
                      />
                      <button
                        onClick={() => setExpandedId(expanded ? null : e.id)}
                        aria-expanded={expanded}
                        className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-950 rounded-lg -my-1 py-1"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-xs font-semibold shrink-0">
                            {(e.name || "?").split(" ").map((n) => n[0]).slice(0, 2).join("")}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{e.name}</p>
                            <p className="text-xs text-slate-400 truncate">{e.employee_code}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {dayStatus && (
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${dayStatus === "present" ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" : "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"}`}>
                              {dayStatus === "present" ? "P" : "A"}
                            </span>
                          )}
                          <Icon name="chevronRight" size={16} className={`text-slate-400 transition-transform ${expanded ? "rotate-90" : ""}`} />
                        </div>
                      </button>
                    </div>

                    {expanded && (
                      <div className="px-4 pb-4 space-y-4 bg-slate-50/60 dark:bg-slate-950/60">
                        <div className="flex justify-end gap-3 pt-1">
                          {operatorInfo.can_add_advances && (
                            <button disabled={locked} onClick={() => setAdvanceFor(e)} className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 font-medium flex items-center gap-1 disabled:text-slate-300">
                              <Icon name="plus" size={13} /> Advance
                            </button>
                          )}
                          <button onClick={() => setCorrectionFor({ employee: e, entityType: "attendance", entries: employeeAdvances })} className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium flex items-center gap-1">
                            <Icon name="flag" size={13} /> Request fix
                          </button>
                        </div>

                        {operatorInfo.can_add_advances && employeeAdvances.length > 0 && (
                          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 px-3 py-2.5">
                            <p className="text-[11px] text-slate-400 mb-1.5">Advances this cycle · <span className="font-semibold text-amber-600 dark:text-amber-400">{inr(employeeAdvances.reduce((s, a) => s + Number(a.amount), 0))}</span></p>
                            <div className="space-y-1">
                              {employeeAdvances.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map((a) => (
                                <div key={a.id} className="flex items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
                                  <span className="truncate">{a.date} · {a.note || "Advance payment"}</span>
                                  <span className="font-semibold text-amber-600 dark:text-amber-400 shrink-0">{inr(Number(a.amount))}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {operatorInfo.can_mark_attendance ? (
                          <AttendanceGrid
                            employee={{ id: e.id }}
                            company={company}
                            companyId={company.id}
                            month={cycleMonth}
                            days={employeeDays.map((d) => ({
                              id: d.id, employeeId: d.employee_id, day: d.day,
                              status: d.status, otHours: Number(d.ot_hours), lateMarks: Number(d.late_marks || 0),
                              extraDay: !!d.extra_day,
                              note: d.note || "",
                            }))}
                            holidays={holidays}
                            locked={locked}
                            canEdit={!locked}
                            onSave={(day, values) => saveAttendance(e.id, day, values)}
                            onBulkSave={(selectedDays, status) => bulkSaveAttendance(e.id, selectedDays, status)}
                            onRequestCorrection={(day) => setCorrectionFor({ employee: e, day, entityType: "attendance", entries: employeeAdvances })}
                          />
                        ) : (
                          <p className="text-xs text-slate-400">You don't have permission to mark attendance.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredEmployees.length === 0 && (
                <p className="text-center text-sm text-slate-400 py-8">No employees match “{search}”.</p>
              )}
            </div>
          </div>
        )}

        {company && !loading && employees.length === 0 && (
          <p className="text-center text-sm text-slate-400 py-10">No employees have been added to this company yet.</p>
        )}

        {company && !loading && requests.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">Your correction requests</h3>
            <div className="space-y-2">
              {requests.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-600 dark:text-slate-300 truncate">{r.entity_type} · {r.reason}</span>
                  <Badge tone={r.status === "pending" ? "amber" : r.status === "approved" ? "green" : "rose"}>{r.status}</Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {advanceFor && company && (
        <Modal open onClose={() => setAdvanceFor(null)} title={`Advance — ${advanceFor.name}`}>
          <AdvanceForm
            defaultDate={defaultAdvanceDate}
            cycleRange={{ start, end }}
            onClose={() => setAdvanceFor(null)}
            onSubmit={(data) => addAdvance(advanceFor.id, data)}
          />
        </Modal>
      )}

      {correctionFor && company && (
        <Modal open onClose={() => setCorrectionFor(null)} title="Request a Correction">
          <CorrectionRequestForm
            initial={{
              employeeId: correctionFor.employee.id,
              month: cycleMonth,
              day: correctionFor.day,
              date: correctionFor.day,
              entityType: correctionFor.entityType,
              status: days.find((d) => d.employee_id === correctionFor.employee.id && d.day === correctionFor.day)?.status || "present",
              otHours: Number(days.find((d) => d.employee_id === correctionFor.employee.id && d.day === correctionFor.day)?.ot_hours || 0),
              lateMarks: Number(days.find((d) => d.employee_id === correctionFor.employee.id && d.day === correctionFor.day)?.late_marks || 0),
            }}
            entries={correctionFor.entries || []}
            onClose={() => setCorrectionFor(null)}
            onSubmit={(data) => submitCorrection({ ...data, employeeId: correctionFor.employee.id })}
          />
        </Modal>
      )}

      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-sm px-4 py-2 rounded-lg shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
