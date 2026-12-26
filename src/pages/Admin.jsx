import { useState } from "react";
import { useAdminOverview } from "../lib/adminData";
import { buildAdvanceLedger, advanceUsedInMonth } from "../lib/advanceLedger.js";
import { inr, fmtDate } from "../lib/utils";
import { attendanceSummary, cycleDateRange, cycleKeyForDate, todayISO } from "../lib/attendance";
import Icon from "../components/Icon";
import { ConfirmDialog } from "../components/UI";
import { useAuth } from "../lib/AuthContext";
import { useMaintenanceEnabled, setMaintenanceMode } from "../lib/maintenance";

export default function AdminPage() {
  const { user } = useAuth();
  const maintenanceOn = useMaintenanceEnabled();
  const [confirmPause, setConfirmPause] = useState(false);
  const [toggleError, setToggleError] = useState("");
  const { loading, error, profiles, companies, employees, monthlyRecords, attendanceDays, deductions, advances, payments, reload } = useAdminOverview(true);
  const [selectedUserId, setSelectedUserId] = useState(null);

  const applyMaintenance = async (on) => {
    setToggleError("");
    const { error: saveError } = await setMaintenanceMode(on, user?.id);
    if (saveError) setToggleError(saveError.message);
  };

  const grossFor = (employeeId, month) => {
    const emp = employees.find((e) => e.id === employeeId);
    if (!emp) return { presentDays: 0, regularDays: 0, otHours: 0, lateMarks: 0, extraDays: 0, basic: 0, ot: 0, gross: 0, lateCharge: 0 };
    const rec = monthlyRecords.find((r) => r.employeeId === employeeId && r.month === month);
    const company = companies.find((c) => c.id === emp.companyId);
    const { start, end } = cycleDateRange(company, month);
    const daily = attendanceDays.filter((d) => d.employeeId === employeeId && d.day >= start && d.day <= end);
    const summary = daily.length ? attendanceSummary(daily) : null;
    const regularDays = summary ? summary.regularDays : rec?.presentDays || 0;
    const extraDays = summary ? summary.extraDays : 0;
    const presentDays = regularDays + extraDays;
    const otHours = summary ? summary.otHours : rec?.otHours || 0;
    const lateMarks = summary ? summary.lateMarks : 0;
    const basic = regularDays * emp.dailyWage;
    const ot = otHours * emp.otRate;
    const extraPay = extraDays * emp.dailyWage;
    const lateCharge = lateMarks * emp.otRate;
    const gross = basic + ot + extraPay;
    return { presentDays, regularDays, otHours, lateMarks, extraDays, basic, ot, extraPay, gross, lateCharge, netPayable: gross - lateCharge };
  };
  const deductionFor = (employeeId, month) =>
    deductions.find((d) => d.employeeId === employeeId && d.month === month)?.amount
      ?? monthlyRecords.find((r) => r.employeeId === employeeId && r.month === month)?.deduction
      ?? 0;

  const inCycle = (employeeId, month, date) => {
    const emp = employees.find((e) => e.id === employeeId);
    const company = companies.find((c) => c.id === emp?.companyId);
    const { start, end } = cycleDateRange(company, month);
    return date >= start && date <= end;
  };

  const advanceLedger = buildAdvanceLedger({ employees, companies, advances, payments, grossFor, deductionFor });

  const outstandingFor = (employeeId, month) => {
    const { gross, lateCharge } = grossFor(employeeId, month);
    const advApplied = advanceUsedInMonth(advanceLedger, employeeId, month);
    const pay = payments.filter((p) => p.employeeId === employeeId && inCycle(employeeId, month, p.date)).reduce((s, p) => s + p.amount, 0);
    return gross - lateCharge - deductionFor(employeeId, month) - advApplied - pay;
  };

  const userStats = profiles.map((p) => {
    const userCompanies = companies.filter((c) => c.userId === p.id);
    const userEmployees = employees.filter((e) => e.userId === p.id);
    const outstanding = userEmployees.reduce((s, e) => {
      const company = userCompanies.find((c) => c.id === e.companyId);
      return s + outstandingFor(e.id, cycleKeyForDate(company, todayISO()));
    }, 0);
    return { ...p, companyCount: userCompanies.length, employeeCount: userEmployees.length, outstanding };
  });

  if (loading) {
    return <div className="text-center py-20 text-slate-400 text-sm">Loading all users' data…</div>;
  }

  if (error) {
    return (
      <div className="max-w-lg mx-auto text-center py-16">
        <p className="text-sm text-rose-600 dark:text-rose-400 mb-2">{error}</p>
        <p className="text-xs text-slate-400 mb-4">
          This usually means the admin migration hasn't been run yet, or this account isn't marked as admin in the `profiles` table.
        </p>
        <button onClick={reload} className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300">Try again</button>
      </div>
    );
  }

  const selectedUser = userStats.find((u) => u.id === selectedUserId);

  if (selectedUser) {
    const userCompanies = companies.filter((c) => c.userId === selectedUser.id);
    const userEmployees = employees.filter((e) => e.userId === selectedUser.id);
    return (
      <div className="space-y-6">
        <button onClick={() => setSelectedUserId(null)} className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
          <Icon name="arrowLeft" size={15} /> Back to all users
        </button>

        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{selectedUser.email}</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            {selectedUser.companyCount} companies · {selectedUser.employeeCount} employees · Outstanding (active cycle): <span className="font-semibold text-rose-600 dark:text-rose-400">{inr(selectedUser.outstanding)}</span>
          </p>
        </div>

        <div className="space-y-5">
          {userCompanies.length === 0 && (
            <p className="text-sm text-slate-400 py-10 text-center">This user hasn't added any companies yet.</p>
          )}
          {userCompanies.map((co) => {
            const coEmployees = userEmployees.filter((e) => e.companyId === co.id);
            const activeMonth = cycleKeyForDate(co, todayISO());
            return (
              <div key={co.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{co.name}</h3>
                    <p className="text-xs text-slate-400">{co.location}{co.type ? ` · ${co.type}` : ""}</p>
                  </div>
                  <span className="text-xs text-slate-400">{coEmployees.length} employees</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-slate-400 border-b border-slate-100 dark:border-slate-800">
                        <th className="px-5 py-2.5 font-medium">Employee</th>
                        <th className="px-5 py-2.5 font-medium">Daily Wage</th>
                        <th className="px-5 py-2.5 font-medium">OT Rate</th>
                        <th className="px-5 py-2.5 font-medium">Gross (cycle)</th>
                        <th className="px-5 py-2.5 font-medium">Late Marks</th>
                        <th className="px-5 py-2.5 font-medium">Late Charge</th>
                        <th className="px-5 py-2.5 font-medium">Deduction</th>
                        <th className="px-5 py-2.5 font-medium">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody>
                      {coEmployees.map((e) => {
                        const { gross, lateMarks, lateCharge } = grossFor(e.id, activeMonth);
                        const out = outstandingFor(e.id, activeMonth);
                        return (
                          <tr key={e.id} className="border-b border-slate-50 dark:border-slate-800 last:border-0">
                            <td className="px-5 py-3 font-medium text-slate-700 dark:text-slate-200">{e.name}</td>
                            <td className="px-5 py-3 text-slate-500 dark:text-slate-400">{inr(e.dailyWage)}</td>
                            <td className="px-5 py-3 text-slate-500 dark:text-slate-400">{inr(e.otRate)}/hr</td>
                            <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{inr(gross)}</td>
                            <td className="px-5 py-3 text-rose-600 dark:text-rose-400">{lateMarks}</td>
                            <td className="px-5 py-3 text-rose-600 dark:text-rose-400">{inr(lateCharge)}</td>
                            <td className="px-5 py-3 text-amber-600 dark:text-amber-400">{inr(deductionFor(e.id, activeMonth))}</td>
                            <td className="px-5 py-3">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${out > 0 ? "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300" : "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"}`}>{inr(out)}</span>
                            </td>
                          </tr>
                        );
                      })}
                      {coEmployees.length === 0 && (
                        <tr><td colSpan={8} className="text-center py-6 text-slate-400 text-xs">No employees in this company.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-slate-400 text-center pt-2">This is a read-only view. Edits must be made by the account owner inside their own login.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2"><Icon name="shield" size={18} className="text-indigo-600 dark:text-indigo-400" /> Admin — All Users</h1>
        <p className="text-sm text-slate-400 mt-0.5">{profiles.length} registered accounts · read-only overview</p>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">🚧 Pause the whole site (masti mode)</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {maintenanceOn
                ? "Paused for owners and operators. Only you (admin) can still get in."
                : "Everyone can use SalaryBook normally."}
            </p>
          </div>
          {maintenanceOn ? (
            <button onClick={() => applyMaintenance(false)} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-4 py-2.5">
              ✅ Turn site back on
            </button>
          ) : (
            <button onClick={() => setConfirmPause(true)} className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold px-4 py-2.5">
              🚧 Turn off the whole site
            </button>
          )}
        </div>
        {toggleError && <p className="text-xs text-rose-600 dark:text-rose-400 mt-2">{toggleError}</p>}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <th className="px-5 py-3 font-medium">User</th>
                <th className="px-5 py-3 font-medium">Joined</th>
                <th className="px-5 py-3 font-medium">Companies</th>
                <th className="px-5 py-3 font-medium">Employees</th>
                <th className="px-5 py-3 font-medium">Outstanding (this month)</th>
                <th className="px-5 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {userStats.map((u) => (
                <tr key={u.id} className="border-b border-slate-50 dark:border-slate-800 last:border-0 hover:bg-slate-50/70 dark:hover:bg-slate-950/70 transition-colors cursor-pointer" onClick={() => setSelectedUserId(u.id)}>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-xs font-semibold shrink-0">
                        {(u.email || "?")[0].toUpperCase()}
                      </div>
                      <span className="font-medium text-slate-700 dark:text-slate-200">{u.email}</span>
                      {u.is_admin && <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">admin</span>}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">{u.created_at ? fmtDate(u.created_at) : "—"}</td>
                  <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{u.companyCount}</td>
                  <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{u.employeeCount}</td>
                  <td className="px-5 py-3.5">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${u.outstanding > 0 ? "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300" : "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"}`}>{inr(u.outstanding)}</span>
                  </td>
                  <td className="px-5 py-3.5 text-right"><Icon name="chevronRight" size={14} className="text-slate-300" /></td>
                </tr>
              ))}
              {userStats.length === 0 && (
                <tr><td colSpan={6} className="text-center py-10 text-slate-400 text-sm">No users yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={confirmPause}
        title="Pause the whole site? 🚧"
        message="Owners and operators will see the 'developer is working so hard to fixx everything' screen. You (admin) keep access and can turn it back on anytime."
        onCancel={() => setConfirmPause(false)}
        onConfirm={() => { setConfirmPause(false); applyMaintenance(true); }}
      />
    </div>
  );
}
