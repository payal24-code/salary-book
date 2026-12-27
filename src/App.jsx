import { useCallback, useMemo, useState } from "react";
import { AuthProvider, useAuth } from "./lib/AuthContext";
import { useSalaryData } from "./lib/dataStore";
import {
  buildAdvanceLedger,
  advanceUsedInMonth,
  advanceUsedAll,
  advanceBalance,
  advanceTotal,
} from "./lib/advanceLedger.js";
import { getRecentMonths, currentMonthKey, availableMonthKeys } from "./lib/utils";
import { cycleDateRange, cycleKeyForDate, todayISO } from "./lib/attendance";
import Icon from "./components/Icon";
import ThemeSelector from "./components/ThemeSelector";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import CompaniesPage from "./pages/Companies";
import EmployeesPage from "./pages/Employees";
import EmployeeDetailPage from "./pages/EmployeeDetail";
import ReportsPage from "./pages/Reports";
import AdminPage from "./pages/Admin";
import TeamPage from "./pages/Team";
import CalendarPage from "./pages/Calendar";
import AttendanceSheetPage from "./pages/AttendanceSheet";
import CorrectionsPage from "./pages/Corrections";
import ArchivePage from "./pages/Archive";
import ActivityPage from "./pages/Activity";
import OperatorDashboard from "./pages/OperatorDashboard";
import OperatorUnavailable from "./components/OperatorUnavailable";
import AccountantDashboard from "./pages/AccountantDashboard";
import MaintenanceScreen from "./components/MaintenanceScreen";
import { useMaintenanceEnabled, setMaintenanceMode } from "./lib/maintenance";

const NAV = [
  { key: "dashboard", label: "Dashboard", icon: "dashboard" },
  { key: "companies", label: "Companies", icon: "building" },
  { key: "employees", label: "Employees", icon: "users" },
  { key: "archive", label: "Archive", icon: "archive" },
  { key: "calendar", label: "Calendar & Locks", icon: "calendar" },
  { key: "attendanceSheet", label: "Attendance Sheet", icon: "fileSheet" },
  { key: "corrections", label: "Corrections", icon: "flag" },
  { key: "team", label: "Team", icon: "team" },
  { key: "reports", label: "Reports", icon: "reports" },
  { key: "activity", label: "Activity", icon: "history" },
];

function AppShell() {
  const { user, signOut, isAdmin } = useAuth();
  const maintenanceOn = useMaintenanceEnabled();
  const [toasts, setToasts] = useState([]);
  const pushToast = useCallback((msg, tone = "success") => {
    const id = `toast_${Date.now()}_${Math.random()}`;
    setToasts((t) => [...t, { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3000);
  }, []);

  const data = useSalaryData(user?.id, pushToast);
  const pendingCorrections = useMemo(
    () => data.corrections.filter((c) => c.status === "pending").length,
    [data.corrections],
  );
  const months = useMemo(() => getRecentMonths(6), []);
  const currentMonth = currentMonthKey();
  const allMonthKeys = useMemo(
    () => availableMonthKeys({
      companies: data.companies,
      employees: data.employees,
      dates: [
        ...data.advances,
        ...data.payments,
        ...data.attendanceDays,
        ...data.holidays.map((h) => ({ date: h.date, companyId: h.companyId })),
      ],
      keys: [
        ...data.monthlyRecords.map((r) => r.month),
        ...data.deductions.map((d) => d.month),
        ...data.monthLocks.map((l) => l.month),
        ...data.corrections.map((c) => c.month),
      ],
      current: currentMonth,
    }),
    [data.companies, data.employees, data.advances, data.payments, data.attendanceDays,
      data.holidays, data.monthlyRecords, data.deductions, data.monthLocks, data.corrections, currentMonth],
  );
  const allMonths = useMemo(() => allMonthKeys.map((key) => ({ key, label: key })), [allMonthKeys]);

  // Archived workers are frozen and live only in the Archive tile. Everywhere
  // else in the app works from the active list below.
  const activeEmployees = useMemo(() => data.employees.filter((e) => !e.archived), [data.employees]);
  const archivedEmployees = useMemo(() => data.employees.filter((e) => e.archived), [data.employees]);

  const [page, setPage] = useState("dashboard");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");

  const goEmployee = (id) => { setSelectedEmployeeId(id); setPage("employeeDetail"); setSidebarOpen(false); };
  const navigate = (key) => { setPage(key); setSidebarOpen(false); if (key !== "employeeDetail") setSelectedEmployeeId(null); };

  // The real `deductions` table is authoritative. Older data mirrored into
  // monthly_records.deduction_amount is used as a fallback.
  const deductionFor = useCallback((employeeId, month) => {
    return data.deductions.find((d) => d.employeeId === employeeId && d.month === month)?.amount
      ?? data.monthlyRecords.find((r) => r.employeeId === employeeId && r.month === month)?.deduction
      ?? 0;
  }, [data.deductions, data.monthlyRecords]);

  // Daily attendance rows are authoritative once they exist for a cycle;
  // older months that only have a monthly summary keep working unchanged.
  const grossFor = useCallback((employeeId, month) => {
    const rec = data.monthlyRecords.find((r) => r.employeeId === employeeId && r.month === month);
    const emp = activeEmployees.find((e) => e.id === employeeId);
    if (!emp) return { presentDays: 0, regularDays: 0, otHours: 0, lateMarks: 0, extraDays: 0, basic: 0, ot: 0, gross: 0, lateCharge: 0, netPayable: 0, deduction: 0 };
    const company = data.companies.find((c) => c.id === emp.companyId);
    const { start, end } = cycleDateRange(company, month);
    const daily = data.attendanceDays.filter((d) => d.employeeId === employeeId && d.day >= start && d.day <= end);
    const regularDays = daily.length
      ? daily.filter((d) => d.status === "present").length
      : rec?.presentDays || 0;
    const otHours = daily.length
      ? daily.filter((d) => d.status === "present").reduce((s, d) => s + (d.otHours || 0), 0)
      : rec?.otHours || 0;
    const lateMarks = daily.length
      ? daily.filter((d) => d.status === "present").reduce((s, d) => s + (d.lateMarks || 0), 0)
      : 0;
    const extraDays = daily.length
      ? daily.filter((d) => d.status === "present" && d.extraDay).length
      : 0;
    // Extra paid days are included in Present, but Basic pays only regular days.
    const presentDays = regularDays + extraDays;
    const basic = regularDays * emp.dailyWage;
    const ot = otHours * emp.otRate;
    // Extra paid day: each marked day pays one additional daily wage (max 4 per cycle, enforced on save).
    const extraPay = extraDays * emp.dailyWage;
    const gross = basic + ot + extraPay;
    // One late mark is charged as one hour at the employee's existing OT rate.
    const lateCharge = lateMarks * emp.otRate;
    return {
      presentDays, regularDays, otHours, lateMarks, extraDays, basic, ot, extraPay, gross, lateCharge,
      netPayable: gross - lateCharge,
      deduction: deductionFor(employeeId, month),
    };
  }, [data.attendanceDays, data.monthlyRecords, activeEmployees, data.companies, deductionFor]);

  const inCycle = useCallback((employeeId, month, date) => {
    const emp = activeEmployees.find((e) => e.id === employeeId);
    const company = data.companies.find((c) => c.id === emp?.companyId);
    const { start, end } = cycleDateRange(company, month);
    return date >= start && date <= end;
  }, [activeEmployees, data.companies]);

  const advancesForMonth = useCallback(
    (employeeId, month) => data.advances.filter((a) => a.employeeId === employeeId && inCycle(employeeId, month, a.date)),
    [data.advances, inCycle],
  );
  const paymentsForMonth = useCallback(
    (employeeId, month) => data.payments.filter((p) => p.employeeId === employeeId && inCycle(employeeId, month, p.date)),
    [data.payments, inCycle],
  );

  // Paying less than the salary due automatically uses the difference from
  // the employee's advance balance. The ledger derives usage and balance from
  // advances, payments, attendance and deductions so every screen stays in sync.
  const advanceLedger = useMemo(
    () => buildAdvanceLedger({
      employees: activeEmployees,
      companies: data.companies,
      advances: data.advances,
      payments: data.payments,
      grossFor,
      deductionFor,
    }),
    [activeEmployees, data.companies, data.advances, data.payments, grossFor, deductionFor],
  );
  const advanceAppliedFor = useCallback((employeeId, month) => advanceUsedInMonth(advanceLedger, employeeId, month), [advanceLedger]);
  const advanceAppliedAll = useCallback((employeeId) => advanceUsedAll(advanceLedger, employeeId), [advanceLedger]);
  const advanceTotalFor = useCallback((employeeId) => advanceTotal(advanceLedger, employeeId), [advanceLedger]);
  const advanceBalanceFor = useCallback((employeeId) => advanceBalance(advanceLedger, employeeId), [advanceLedger]);

  const outstandingFor = useCallback((employeeId, month) => {
    const { gross, lateCharge } = grossFor(employeeId, month);
    const advApplied = advanceAppliedFor(employeeId, month);
    const payTotal = paymentsForMonth(employeeId, month).reduce((s, p) => s + p.amount, 0);
    return gross - lateCharge - deductionFor(employeeId, month) - advApplied - payTotal;
  }, [grossFor, deductionFor, advanceAppliedFor, paymentsForMonth]);

  const monthLockFor = useCallback((companyId, month) => data.monthLocks.find((l) => l.companyId === companyId && l.month === month) || null, [data.monthLocks]);

  const cycleForCompany = useCallback((companyId, month) => {
    const company = data.companies.find((c) => c.id === companyId);
    return cycleDateRange(company, month);
  }, [data.companies]);

  const activeCycleForCompany = useCallback((companyId) => {
    const company = data.companies.find((c) => c.id === companyId);
    return company ? cycleKeyForDate(company, todayISO()) : currentMonth;
  }, [data.companies, currentMonth]);

  const totalOutstanding = useMemo(
    () => activeEmployees.reduce((s, e) => s + outstandingFor(e.id, activeCycleForCompany(e.companyId)), 0),
    [activeEmployees, outstandingFor, activeCycleForCompany],
  );
  const activeEmployeeIds = useMemo(() => new Set(activeEmployees.map((e) => e.id)), [activeEmployees]);
  const totalAdvancesAll = useMemo(
    () => data.advances.filter((a) => activeEmployeeIds.has(a.employeeId)).reduce((s, a) => s + a.amount, 0),
    [data.advances, activeEmployeeIds],
  );
  const totalAdvanceBalance = useMemo(
    () => activeEmployees.reduce((s, e) => s + advanceBalanceFor(e.id), 0),
    [activeEmployees, advanceBalanceFor],
  );

  const searchResults = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    return activeEmployees.filter((e) => e.name.toLowerCase().includes(q) || (e.code || "").toLowerCase().includes(q)).slice(0, 8);
  }, [search, activeEmployees]);

  const ctx = {
    ...data, employees: activeEmployees, archivedEmployees, months, allMonths, allMonthKeys, currentMonth,
    grossFor, deductionFor, advancesForMonth, paymentsForMonth,
    advanceAppliedFor, advanceAppliedAll, advanceTotalFor, advanceBalanceFor,
    outstandingFor, totalOutstanding, totalAdvancesAll, totalAdvanceBalance,
    monthLockFor, cycleForCompany, activeCycleForCompany, goEmployee, pushToast,
    saveAttendanceDay: data.saveAttendanceDay, bulkSaveAttendanceDays: data.bulkSaveAttendanceDays,
  };

  if (data.loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">Loading your data…</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex">
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 sticky top-0 h-screen">
        <SidebarContent page={page} navigate={navigate} userEmail={user?.email} onSignOut={signOut} isAdmin={isAdmin} pendingCorrections={pendingCorrections} />
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setSidebarOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 bg-white dark:bg-slate-900 shadow-xl">
            <SidebarContent page={page} navigate={navigate} userEmail={user?.email} onSignOut={signOut} isAdmin={isAdmin} pendingCorrections={pendingCorrections} />
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 px-4 sm:px-6 h-16">
            <button className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400" onClick={() => setSidebarOpen(true)}>
              <Icon name="menu" size={20} />
            </button>
            <div className="relative flex-1 max-w-md">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" size={16} /></div>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employees..." className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:bg-white dark:focus:bg-slate-900 transition-colors" />
              {searchResults.length > 0 && (
                <div className="absolute mt-1.5 w-full bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-100 dark:border-slate-800 overflow-hidden z-40">
                  {searchResults.map((e) => {
                    const co = data.companies.find((c) => c.id === e.companyId);
                    return (
                      <button key={e.id} onClick={() => { goEmployee(e.id); setSearch(""); }} className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-950 text-left">
                        <div>
                          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{e.name}</p>
                          <p className="text-xs text-slate-400">{[e.code, co?.name].filter(Boolean).join(" · ")}</p>
                        </div>
                        <Icon name="chevronRight" size={14} className="text-slate-300" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="ml-auto flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-white flex items-center justify-center text-sm font-semibold">
                {(user?.email || "?")[0].toUpperCase()}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">
          {isAdmin && maintenanceOn && (
            <div className="mb-4 flex items-center justify-between gap-3 flex-wrap rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950 px-4 py-3">
              <p className="text-xs sm:text-sm text-amber-800 dark:text-amber-200 font-medium">
                🚧 The site is paused for everyone except you (admin).
              </p>
              <button
                onClick={async () => {
                  const { error } = await setMaintenanceMode(false, user?.id);
                  pushToast(error ? error.message : "Site is back online ✅", error ? "danger" : "success");
                }}
                className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3 py-2"
              >
                Turn site back on ✅
              </button>
            </div>
          )}
          {page === "dashboard" && <Dashboard ctx={ctx} navigate={navigate} />}
          {page === "companies" && <CompaniesPage ctx={ctx} />}
          {page === "employees" && <EmployeesPage ctx={ctx} />}
          {page === "employeeDetail" && <EmployeeDetailPage ctx={ctx} employeeId={selectedEmployeeId} back={() => navigate("employees")} />}
          {page === "archive" && <ArchivePage ctx={ctx} />}
          {page === "calendar" && <CalendarPage ctx={ctx} />}
          {page === "attendanceSheet" && <AttendanceSheetPage ctx={ctx} />}
          {page === "corrections" && <CorrectionsPage ctx={ctx} />}
          {page === "reports" && <ReportsPage ctx={ctx} />}
          {page === "team" && <TeamPage ctx={ctx} />}
          {page === "activity" && <ActivityPage ctx={ctx} />}
          {page === "admin" && isAdmin && <AdminPage />}
        </main>
      </div>

      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white ${t.tone === "danger" ? "bg-rose-600" : "bg-slate-800"}`} style={{ animation: "fadeIn .15s ease-out" }}>
            <Icon name={t.tone === "danger" ? "alert" : "check"} size={16} className={t.tone === "danger" ? "" : "text-emerald-400"} />
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}

function SidebarContent({ page, navigate, userEmail, onSignOut, isAdmin, pendingCorrections = 0 }) {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2.5 px-5 h-16 border-b border-slate-100 dark:border-slate-800">
        <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0 font-bold text-sm">₹</div>
        <div className="leading-tight">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">SalaryBook</p>
          <p className="text-[11px] text-slate-400">Wage management</p>
        </div>
      </div>
      <nav className="flex-1 px-3 py-4 space-y-1">
        {NAV.map((item) => {
          const active = page === item.key || (page === "employeeDetail" && item.key === "employees");
          const showDot = item.key === "corrections" && pendingCorrections > 0;
          return (
            <button key={item.key} onClick={() => navigate(item.key)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${active ? "bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300" : "text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-950 hover:text-slate-700 dark:hover:text-slate-200"}`}>
              <span className="relative shrink-0">
                <Icon name={item.icon} size={18} />
                {showDot && <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />}
              </span>
              <span className="flex-1 text-left">{item.label}</span>
              {showDot && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none flex items-center justify-center">{pendingCorrections}</span>}
            </button>
          );
        })}
        {isAdmin && (
          <button onClick={() => navigate("admin")} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors mt-2 pt-3 border-t border-slate-100 dark:border-slate-800 ${page === "admin" ? "bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300" : "text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-950 hover:text-slate-700 dark:hover:text-slate-200"}`}>
            <Icon name="shield" size={18} />
            Admin
          </button>
        )}
      </nav>
      <div className="p-3 space-y-2">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{userEmail}</p>
        </div>
        <div className="px-1 pb-1">
          <p className="text-[11px] text-slate-400 mb-1.5">Appearance</p>
          <ThemeSelector />
        </div>
        <button onClick={onSignOut} className="w-full flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-950 rounded-lg px-3 py-2 text-left transition-colors">
          <Icon name="logout" size={14} /> Sign out
        </button>
      </div>
    </div>
  );
}

function Gate() {
  const { session, isPasswordRecovery, isOperator, operatorInfo, operatorLoading, isAccountant, accountantInfo, accountantLoading, signOut, user, isAdmin, profileLoading } = useAuth();
  const maintenanceOn = useMaintenanceEnabled();
  if (maintenanceOn) {
    if (profileLoading) return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">Loading…</div>;
    if (!isAdmin) return <MaintenanceScreen />;
  }
  if (session === undefined) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">Loading…</div>;
  }
  // A user who clicked a "reset password" email link lands here with a
  // temporary recovery session — show the reset form instead of the
  // normal dashboard, even though technically a session exists.
  if (isPasswordRecovery) return <ResetPassword />;
  if (!session) return <Login />;
  // Wait until we know for certain whether this login is a restricted
  // operator or accountant account before deciding which shell to render —
  // rendering the owner's full AppShell even briefly for one would be a
  // real (if momentary) data exposure, not just a UI glitch.
  if (operatorLoading || accountantLoading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">Loading…</div>;
  }
  if (isOperator) return <OperatorDashboard />;
  // Suspended/archived operators must never fall through to the owner shell.
  if (operatorInfo) {
    return <OperatorUnavailable status={operatorInfo.status} email={user?.email} onSignOut={signOut} />;
  }
  if (isAccountant) return <AccountantDashboard />;
  if (accountantInfo) {
    return <OperatorUnavailable status={accountantInfo.status} email={user?.email} onSignOut={signOut} role="accountant" />;
  }
  return <AppShell />;
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
