import { useCallback, useMemo, useState } from "react";
import { AuthProvider, useAuth } from "./lib/AuthContext";
import { useSalaryData } from "./lib/dataStore";
import { getRecentMonths, currentMonthKey } from "./lib/utils";
import Icon from "./components/Icon";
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
import CorrectionsPage from "./pages/Corrections";
import ActivityPage from "./pages/Activity";
import OperatorDashboard from "./pages/OperatorDashboard";

const NAV = [
  { key: "dashboard", label: "Dashboard", icon: "dashboard" },
  { key: "companies", label: "Companies", icon: "building" },
  { key: "employees", label: "Employees", icon: "users" },
  { key: "calendar", label: "Calendar & Locks", icon: "calendar" },
  { key: "corrections", label: "Corrections", icon: "flag" },
  { key: "team", label: "Team", icon: "team" },
  { key: "reports", label: "Reports", icon: "reports" },
  { key: "activity", label: "Activity", icon: "history" },
];

function AppShell() {
  const { user, signOut, isAdmin } = useAuth();
  const [toasts, setToasts] = useState([]);
  const pushToast = useCallback((msg, tone = "success") => {
    const id = `toast_${Date.now()}_${Math.random()}`;
    setToasts((t) => [...t, { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3000);
  }, []);

  const data = useSalaryData(user?.id, pushToast);
  const months = useMemo(() => getRecentMonths(6), []);
  const currentMonth = currentMonthKey();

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

  // Daily attendance rows are authoritative once they exist for a month;
  // older months that only have a monthly summary keep working unchanged.
  const grossFor = useCallback((employeeId, month) => {
    const rec = data.monthlyRecords.find((r) => r.employeeId === employeeId && r.month === month);
    const emp = data.employees.find((e) => e.id === employeeId);
    if (!emp) return { presentDays: 0, otHours: 0, basic: 0, ot: 0, gross: 0, deduction: 0 };
    const daily = data.attendanceDays.filter((d) => d.employeeId === employeeId && d.day.startsWith(month));
    const presentDays = daily.length
      ? daily.filter((d) => d.status === "present").length
      : rec?.presentDays || 0;
    const otHours = daily.length
      ? daily.filter((d) => d.status === "present").reduce((s, d) => s + (d.otHours || 0), 0)
      : rec?.otHours || 0;
    const basic = presentDays * emp.dailyWage;
    const ot = otHours * emp.otRate;
    return { presentDays, otHours, basic, ot, gross: basic + ot, deduction: deductionFor(employeeId, month) };
  }, [data.attendanceDays, data.monthlyRecords, data.employees, deductionFor]);

  const advancesForMonth = useCallback((employeeId, month) => data.advances.filter((a) => a.employeeId === employeeId && a.date.startsWith(month)), [data.advances]);
  const paymentsForMonth = useCallback((employeeId, month) => data.payments.filter((p) => p.employeeId === employeeId && p.date.startsWith(month)), [data.payments]);
  const outstandingFor = useCallback((employeeId, month) => {
    const { gross } = grossFor(employeeId, month);
    const advTotal = advancesForMonth(employeeId, month).reduce((s, a) => s + a.amount, 0);
    const payTotal = paymentsForMonth(employeeId, month).reduce((s, p) => s + p.amount, 0);
    return gross - deductionFor(employeeId, month) - advTotal - payTotal;
  }, [grossFor, deductionFor, advancesForMonth, paymentsForMonth]);

  const monthLockFor = useCallback((companyId, month) => data.monthLocks.find((l) => l.companyId === companyId && l.month === month) || null, [data.monthLocks]);

  const totalOutstanding = useMemo(() => data.employees.reduce((s, e) => s + outstandingFor(e.id, currentMonth), 0), [data.employees, outstandingFor, currentMonth]);
  const totalAdvancesAll = useMemo(() => data.advances.reduce((s, a) => s + a.amount, 0), [data.advances]);

  const searchResults = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    return data.employees.filter((e) => e.name.toLowerCase().includes(q) || (e.code || "").toLowerCase().includes(q)).slice(0, 8);
  }, [search, data.employees]);

  const ctx = {
    ...data, months, currentMonth,
    grossFor, deductionFor, advancesForMonth, paymentsForMonth, outstandingFor, totalOutstanding, totalAdvancesAll,
    monthLockFor, goEmployee, pushToast,
  };

  if (data.loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">Loading your data…</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex">
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-100 sticky top-0 h-screen">
        <SidebarContent page={page} navigate={navigate} userEmail={user?.email} onSignOut={signOut} isAdmin={isAdmin} />
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setSidebarOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 bg-white shadow-xl">
            <SidebarContent page={page} navigate={navigate} userEmail={user?.email} onSignOut={signOut} isAdmin={isAdmin} />
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-100">
          <div className="flex items-center gap-3 px-4 sm:px-6 h-16">
            <button className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-slate-100 text-slate-500" onClick={() => setSidebarOpen(true)}>
              <Icon name="menu" size={20} />
            </button>
            <div className="relative flex-1 max-w-md">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" size={16} /></div>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employees..." className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:bg-white transition-colors" />
              {searchResults.length > 0 && (
                <div className="absolute mt-1.5 w-full bg-white rounded-xl shadow-lg border border-slate-100 overflow-hidden z-40">
                  {searchResults.map((e) => {
                    const co = data.companies.find((c) => c.id === e.companyId);
                    return (
                      <button key={e.id} onClick={() => { goEmployee(e.id); setSearch(""); }} className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-slate-50 text-left">
                        <div>
                          <p className="text-sm font-medium text-slate-700">{e.name}</p>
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
          {page === "dashboard" && <Dashboard ctx={ctx} navigate={navigate} />}
          {page === "companies" && <CompaniesPage ctx={ctx} />}
          {page === "employees" && <EmployeesPage ctx={ctx} />}
          {page === "employeeDetail" && <EmployeeDetailPage ctx={ctx} employeeId={selectedEmployeeId} back={() => navigate("employees")} />}
          {page === "calendar" && <CalendarPage ctx={ctx} />}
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

function SidebarContent({ page, navigate, userEmail, onSignOut, isAdmin }) {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2.5 px-5 h-16 border-b border-slate-100">
        <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0 font-bold text-sm">₹</div>
        <div className="leading-tight">
          <p className="text-sm font-bold text-slate-800">Salary Calci</p>
          <p className="text-[11px] text-slate-400">Wage management</p>
        </div>
      </div>
      <nav className="flex-1 px-3 py-4 space-y-1">
        {NAV.map((item) => {
          const active = page === item.key || (page === "employeeDetail" && item.key === "employees");
          return (
            <button key={item.key} onClick={() => navigate(item.key)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${active ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"}`}>
              <Icon name={item.icon} size={18} />
              {item.label}
            </button>
          );
        })}
        {isAdmin && (
          <button onClick={() => navigate("admin")} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors mt-2 pt-3 border-t border-slate-100 ${page === "admin" ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"}`}>
            <Icon name="shield" size={18} />
            Admin
          </button>
        )}
      </nav>
      <div className="p-3 space-y-2">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
          <p className="text-xs text-slate-500 truncate">{userEmail}</p>
        </div>
        <button onClick={onSignOut} className="w-full flex items-center gap-2 text-xs text-slate-500 hover:text-slate-700 hover:bg-slate-50 rounded-lg px-3 py-2 text-left transition-colors">
          <Icon name="logout" size={14} /> Sign out
        </button>
      </div>
    </div>
  );
}

function Gate() {
  const { session, isPasswordRecovery, isOperator, operatorLoading } = useAuth();
  if (session === undefined) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">Loading…</div>;
  }
  // A user who clicked a "reset password" email link lands here with a
  // temporary recovery session — show the reset form instead of the
  // normal dashboard, even though technically a session exists.
  if (isPasswordRecovery) return <ResetPassword />;
  if (!session) return <Login />;
  // Wait until we know for certain whether this login is a restricted
  // operator account before deciding which shell to render — rendering
  // the owner's full AppShell even briefly for an operator would be a
  // real (if momentary) data exposure, not just a UI glitch.
  if (operatorLoading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">Loading…</div>;
  }
  if (isOperator) return <OperatorDashboard />;
  return <AppShell />;
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
