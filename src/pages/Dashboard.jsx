import Icon from "../components/Icon";
import { Badge, StatCard } from "../components/UI";
import { MiniBarChart, MiniLineChart, LegendBars } from "../components/Charts";
import { inr, CHART_COLORS } from "../lib/utils";
import { cycleDisplayMonth } from "../lib/attendance";

export default function Dashboard({ ctx, navigate }) {
  const { companies, employees, months, totalAdvancesAll, totalAdvanceBalance, totalOutstanding, outstandingFor, grossFor, activeCycleForCompany } = ctx;

  const outstandingByCompany = companies.map((c) => {
    const emps = employees.filter((e) => e.companyId === c.id);
    const activeMonth = activeCycleForCompany(c.id);
    const val = emps.reduce((s, e) => s + outstandingFor(e.id, activeMonth), 0);
    return { label: c.name.split(" ")[0], value: Math.max(val, 0), display: inr(Math.max(val, 0)) };
  });

  const empByCompany = companies.map((c, i) => ({ label: c.name, value: employees.filter((e) => e.companyId === c.id).length, color: CHART_COLORS[i % CHART_COLORS.length] }));

  const labelCompany = companies[0];
  const grossTrend = months.map((m) => ({ label: cycleDisplayMonth(labelCompany, m.key).split(" ")[0], value: employees.reduce((s, e) => s + grossFor(e.id, m.key).gross, 0) }));
  const totalGrossCurrent = employees.reduce((s, e) => s + grossFor(e.id, activeCycleForCompany(e.companyId)).gross, 0);

  if (companies.length === 0) {
    return (
      <div className="text-center py-24">
        <p className="text-slate-500 dark:text-slate-400 mb-4">No companies yet. Add your first company to get started.</p>
        <button onClick={() => navigate("companies")} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white">
          <Icon name="plus" size={16} /> Add Company
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Dashboard</h1>
        <p className="text-sm text-slate-400 mt-0.5">Overview for {cycleDisplayMonth(labelCompany, months[months.length - 1].key)}</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard icon="building" label="Total Companies" value={companies.length} tone="indigo" onClick={() => navigate("companies")} />
        <StatCard icon="users" label="Total Employees" value={employees.length} tone="sky" onClick={() => navigate("employees")} />
        <StatCard icon="wallet" label="Advance Given" value={inr(totalAdvancesAll)} subtext={`${inr(totalAdvanceBalance)} pending recovery`} tone="amber" />
        <StatCard icon="receipt" label="Salary Due" value={inr(totalOutstanding)} subtext="This cycle" tone="rose" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Gross Salary Trend</h3>
              <p className="text-xs text-slate-400">All companies combined</p>
            </div>
            <Badge tone="indigo">{inr(totalGrossCurrent)} this month</Badge>
          </div>
          <MiniLineChart data={grossTrend.map((d) => ({ ...d, display: inr(d.value) }))} />
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">Employees by Company</h3>
          <p className="text-xs text-slate-400 mb-4">Workforce distribution</p>
          <LegendBars data={empByCompany} />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-4">Salary Due by Company (this cycle)</h3>
        <MiniBarChart data={outstandingByCompany} color="#f59e0b" />
      </div>
    </div>
  );
}
