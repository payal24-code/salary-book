import { useState } from "react";
import { useAdminOverview } from "../lib/adminData";
import { inr, currentMonthKey, fmtDate } from "../lib/utils";
import Icon from "../components/Icon";

export default function AdminPage() {
  const { loading, error, profiles, companies, employees, monthlyRecords, advances, payments, reload } = useAdminOverview(true);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const currentMonth = currentMonthKey();

  const grossFor = (employeeId, month) => {
    const rec = monthlyRecords.find((r) => r.employeeId === employeeId && r.month === month);
    const emp = employees.find((e) => e.id === employeeId);
    if (!rec || !emp) return { presentDays: 0, otHours: 0, basic: 0, ot: 0, gross: 0 };
    const basic = rec.presentDays * emp.dailyWage;
    const ot = rec.otHours * emp.otRate;
    return { presentDays: rec.presentDays, otHours: rec.otHours, basic, ot, gross: basic + ot };
  };
  const deductionFor = (employeeId, month) =>
    monthlyRecords.find((r) => r.employeeId === employeeId && r.month === month)?.deduction || 0;

  const outstandingFor = (employeeId, month) => {
    const { gross } = grossFor(employeeId, month);
    const adv = advances.filter((a) => a.employeeId === employeeId && a.date.startsWith(month)).reduce((s, a) => s + a.amount, 0);
    const pay = payments.filter((p) => p.employeeId === employeeId && p.date.startsWith(month)).reduce((s, p) => s + p.amount, 0);
    return gross - deductionFor(employeeId, month) - adv - pay;
  };

  const userStats = profiles.map((p) => {
    const userCompanies = companies.filter((c) => c.userId === p.id);
    const userEmployees = employees.filter((e) => e.userId === p.id);
    const outstanding = userEmployees.reduce((s, e) => s + outstandingFor(e.id, currentMonth), 0);
    return { ...p, companyCount: userCompanies.length, employeeCount: userEmployees.length, outstanding };
  });

  if (loading) {
    return <div className="text-center py-20 text-slate-400 text-sm">Loading all users' data…</div>;
  }

  if (error) {
    return (
      <div className="max-w-lg mx-auto text-center py-16">
        <p className="text-sm text-rose-600 mb-2">{error}</p>
        <p className="text-xs text-slate-400 mb-4">
          This usually means the admin migration hasn't been run yet, or this account isn't marked as admin in the `profiles` table.
        </p>
        <button onClick={reload} className="text-xs text-indigo-600 hover:text-indigo-700">Try again</button>
      </div>
    );
  }

  const selectedUser = userStats.find((u) => u.id === selectedUserId);

  if (selectedUser) {
    const userCompanies = companies.filter((c) => c.userId === selectedUser.id);
    const userEmployees = employees.filter((e) => e.userId === selectedUser.id);
    return (
      <div className="space-y-6">
        <button onClick={() => setSelectedUserId(null)} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700">
          <Icon name="arrowLeft" size={15} /> Back to all users
        </button>

        <div>
          <h1 className="text-xl font-bold text-slate-800">{selectedUser.email}</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            {selectedUser.companyCount} companies · {selectedUser.employeeCount} employees · Outstanding this month: <span className="font-semibold text-rose-600">{inr(selectedUser.outstanding)}</span>
          </p>
        </div>

        <div className="space-y-5">
          {userCompanies.length === 0 && (
            <p className="text-sm text-slate-400 py-10 text-center">This user hasn't added any companies yet.</p>
          )}
          {userCompanies.map((co) => {
            const coEmployees = userEmployees.filter((e) => e.companyId === co.id);
            return (
              <div key={co.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">{co.name}</h3>
                    <p className="text-xs text-slate-400">{co.location}{co.type ? ` · ${co.type}` : ""}</p>
                  </div>
                  <span className="text-xs text-slate-400">{coEmployees.length} employees</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-slate-400 border-b border-slate-100">
                        <th className="px-5 py-2.5 font-medium">Employee</th>
                        <th className="px-5 py-2.5 font-medium">Daily Wage</th>
                        <th className="px-5 py-2.5 font-medium">OT Rate</th>
                        <th className="px-5 py-2.5 font-medium">Gross (this month)</th>
                        <th className="px-5 py-2.5 font-medium">Deduction</th>
                        <th className="px-5 py-2.5 font-medium">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody>
                      {coEmployees.map((e) => {
                        const { gross } = grossFor(e.id, currentMonth);
                        const out = outstandingFor(e.id, currentMonth);
                        return (
                          <tr key={e.id} className="border-b border-slate-50 last:border-0">
                            <td className="px-5 py-3 font-medium text-slate-700">{e.name}</td>
                            <td className="px-5 py-3 text-slate-500">{inr(e.dailyWage)}</td>
                            <td className="px-5 py-3 text-slate-500">{inr(e.otRate)}/hr</td>
                            <td className="px-5 py-3 text-slate-600">{inr(gross)}</td>
                            <td className="px-5 py-3 text-amber-600">{inr(deductionFor(e.id, currentMonth))}</td>
                            <td className="px-5 py-3">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${out > 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{inr(out)}</span>
                            </td>
                          </tr>
                        );
                      })}
                      {coEmployees.length === 0 && (
                        <tr><td colSpan={6} className="text-center py-6 text-slate-400 text-xs">No employees in this company.</td></tr>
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
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2"><Icon name="shield" size={18} className="text-indigo-600" /> Admin — All Users</h1>
        <p className="text-sm text-slate-400 mt-0.5">{profiles.length} registered accounts · read-only overview</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-400 border-b border-slate-100">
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
                <tr key={u.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/70 transition-colors cursor-pointer" onClick={() => setSelectedUserId(u.id)}>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-semibold shrink-0">
                        {(u.email || "?")[0].toUpperCase()}
                      </div>
                      <span className="font-medium text-slate-700">{u.email}</span>
                      {u.is_admin && <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-indigo-50 text-indigo-700">admin</span>}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-slate-500">{u.created_at ? fmtDate(u.created_at) : "—"}</td>
                  <td className="px-5 py-3.5 text-slate-600">{u.companyCount}</td>
                  <td className="px-5 py-3.5 text-slate-600">{u.employeeCount}</td>
                  <td className="px-5 py-3.5">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${u.outstanding > 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{inr(u.outstanding)}</span>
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
    </div>
  );
}
