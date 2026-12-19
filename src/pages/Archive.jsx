import { useState } from "react";
import Icon from "../components/Icon";
import { Badge, Button, FilterChip } from "../components/UI";
import { fmtDate } from "../lib/utils";

/** Restores frozen workers. They never appear in any other screen. */
export default function ArchivePage({ ctx }) {
  const { companies, archivedEmployees, unarchiveEmployee } = ctx;
  const [companyFilter, setCompanyFilter] = useState("all");
  const filtered = archivedEmployees.filter((e) => companyFilter === "all" || e.companyId === companyFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Archive</h1>
        <p className="text-sm text-slate-400 mt-0.5">Frozen employees — hidden everywhere else until restored</p>
      </div>

      <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 px-4 py-3">
        <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
          Archived workers are completely frozen: attendance, advances, payments, deductions and salary records cannot change. Restore a worker to make their records editable again.
        </p>
      </div>

      <div className="flex gap-1.5 flex-wrap">
        <FilterChip active={companyFilter === "all"} onClick={() => setCompanyFilter("all")}>All Companies</FilterChip>
        {companies.map((c) => <FilterChip key={c.id} active={companyFilter === c.id} onClick={() => setCompanyFilter(c.id)}>{c.name}</FilterChip>)}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <th className="px-5 py-3 font-medium">Employee</th>
                <th className="px-5 py-3 font-medium">Company</th>
                <th className="px-5 py-3 font-medium">Archived</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id} className="border-b border-slate-50 dark:border-slate-800 last:border-0">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center text-xs font-semibold shrink-0">
                        {e.name.split(" ").map((n) => n[0]).slice(0, 2).join("")}
                      </div>
                      <div>
                        <p className="font-medium text-slate-700 dark:text-slate-200">{e.name}</p>
                        {e.code && <p className="text-[11px] text-slate-400">{e.code}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">{companies.find((c) => c.id === e.companyId)?.name || "—"}</td>
                  <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">{e.archivedAt ? fmtDate(e.archivedAt) : "—"}</td>
                  <td className="px-5 py-3.5"><Badge tone="amber">Frozen</Badge></td>
                  <td className="px-5 py-3.5 text-right">
                    <Button variant="secondary" onClick={() => unarchiveEmployee(e.id)}><Icon name="restore" size={14} /> Restore</Button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={5} className="text-center py-10 text-slate-400 text-sm">No archived employees.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
