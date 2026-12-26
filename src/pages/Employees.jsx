import { useState } from "react";
import Icon from "../components/Icon";
import { Button, Badge, FilterChip, Modal, ConfirmDialog } from "../components/UI";
import PasswordConfirmDialog from "../components/PasswordConfirmDialog";
import { EmployeeForm } from "../components/Forms";
import { inr } from "../lib/utils";
import { cycleDisplayMonth } from "../lib/attendance";

export default function EmployeesPage({ ctx }) {
  const { companies, employees, addEmployee, updateEmployee, deleteEmployee, archiveEmployee, grossFor, outstandingFor, goEmployee, allMonths = [], currentMonth } = ctx;
  const [companyFilter, setCompanyFilter] = useState("all");
  const [month, setMonth] = useState(currentMonth);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirmArchive, setConfirmArchive] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const formOpen = addOpen || !!editing;
  const closeForm = () => { setAddOpen(false); setEditing(null); };

  const filtered = employees.filter((e) => companyFilter === "all" || e.companyId === companyFilter);
  const labelCompany = companies.find((c) => c.id === companyFilter) || companies[0];
  const selectedMonthLabel = cycleDisplayMonth(labelCompany, month);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Employees</h1>
          <p className="text-sm text-slate-400 mt-0.5">{filtered.length} employees · {selectedMonthLabel}</p>
        </div>
        <Button onClick={() => setAddOpen(true)} disabled={companies.length === 0}><Icon name="plus" size={16} /> Add Employee</Button>
      </div>
      {companies.length === 0 && <p className="text-sm text-amber-600 dark:text-amber-400">Add a company first before adding employees.</p>}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <FilterChip active={companyFilter === "all"} onClick={() => setCompanyFilter("all")}>All Companies</FilterChip>
          {companies.map((c) => <FilterChip key={c.id} active={companyFilter === c.id} onClick={() => setCompanyFilter(c.id)}>{c.name}</FilterChip>)}
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 ml-auto">
          Month
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200">
            {(allMonths.length ? allMonths.slice().reverse() : [{ key: currentMonth }]).map((m) => (
              <option key={m.key} value={m.key}>{cycleDisplayMonth(labelCompany, m.key)}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <th className="px-5 py-3 font-medium">Employee</th>
                <th className="px-5 py-3 font-medium">Company</th>
                <th className="px-5 py-3 font-medium">Daily Wage</th>
                <th className="px-5 py-3 font-medium">Present Days</th>
                <th className="px-5 py-3 font-medium">OT Rate</th>
                <th className="px-5 py-3 font-medium">OT Hours</th>
                <th className="px-5 py-3 font-medium">Gross</th>
                <th className="px-5 py-3 font-medium">Outstanding</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => {
                const co = companies.find((c) => c.id === e.companyId);
                const { gross, presentDays, otHours } = grossFor(e.id, month);
                const out = outstandingFor(e.id, month);
                return (
                  <tr key={e.id} className="border-b border-slate-50 dark:border-slate-800 last:border-0 hover:bg-slate-50/70 dark:hover:bg-slate-950/70 transition-colors cursor-pointer" onClick={() => goEmployee(e.id)}>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-xs font-semibold shrink-0">
                          {e.name.split(" ").map((n) => n[0]).slice(0, 2).join("")}
                        </div>
                        <span className="font-medium text-slate-700 dark:text-slate-200">{e.name}</span>
                        {e.code && <span className="text-[11px] text-slate-400">{e.code}</span>}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">{co?.name}</td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{inr(e.dailyWage)}</td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{presentDays} days</td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{inr(e.otRate)}/hr</td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{Number((otHours || 0).toFixed(1))} hrs</td>
                    <td className="px-5 py-3.5 font-medium text-slate-700 dark:text-slate-200">{inr(gross)}</td>
                    <td className="px-5 py-3.5"><Badge tone={out > 0 ? "rose" : "green"}>{inr(out)}</Badge></td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1" onClick={(ev) => ev.stopPropagation()}>
                        <button onClick={() => setEditing(e)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"><Icon name="edit" size={14} /></button>
                        <button onClick={() => setConfirmArchive(e)} className="p-1.5 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400" title="Archive (freeze and hide)"><Icon name="archive" size={14} /></button>
                        <button onClick={() => setConfirmDelete(e)} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400" title="Delete permanently"><Icon name="trash" size={14} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={9} className="text-center py-10 text-slate-400 text-sm">No employees found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={formOpen} onClose={closeForm} title={editing ? "Edit Employee" : "Add Employee"}>
        {formOpen && (
          <EmployeeForm
            initial={editing}
            companies={companies}
            employees={employees}
            defaultCompanyId={companyFilter !== "all" ? companyFilter : undefined}
            onClose={closeForm}
            onSubmit={(data) => (editing ? updateEmployee(editing.id, data) : addEmployee(data))}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmArchive}
        danger={false}
        title="Archive employee?"
        message={`"${confirmArchive?.name}" will be frozen and removed from every normal screen. You can restore them from the Archive tile at any time.`}
        onCancel={() => setConfirmArchive(null)}
        onConfirm={() => { archiveEmployee(confirmArchive.id); setConfirmArchive(null); }}
      />
      <PasswordConfirmDialog
        open={!!confirmDelete}
        name={confirmDelete?.name}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { deleteEmployee(confirmDelete.id); setConfirmDelete(null); }}
      />
    </div>
  );
}
