import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import { Button, Badge, Modal, ConfirmDialog, FilterChip } from "../components/UI";
import { HolidayForm } from "../components/Forms";
import { fmtDate } from "../lib/utils";
import { cycleDisplayMonth, formatCycleRange } from "../lib/attendance";

export default function CalendarPage({ ctx }) {
  const { companies, holidays, monthLocks, addHoliday, deleteHoliday, lockMonth, unlockMonth, months, activeCycleForCompany, cycleForCompany } = ctx;
  const [companyId, setCompanyId] = useState(companies[0]?.id || "");
  const [addOpen, setAddOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [lockMonthKey, setLockMonthKey] = useState(() => activeCycleForCompany(companies[0]?.id) || ctx.currentMonth);

  useEffect(() => {
    if (companyId) setLockMonthKey(activeCycleForCompany(companyId));
  }, [companyId, activeCycleForCompany]);

  const selectedCompany = companies.find((c) => c.id === companyId);
  const companyHolidays = holidays.filter((h) => h.companyId === companyId);
  const companyLocks = monthLocks.filter((l) => l.companyId === companyId);
  const lockRange = cycleForCompany(companyId, lockMonthKey);

  if (companies.length === 0) {
    return <p className="text-sm text-slate-400">Add a company first, then manage its calendar.</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Calendar & Month Locks</h1>
        <p className="text-sm text-slate-400 mt-0.5">Company holidays and months frozen against further edits</p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {companies.map((c) => (
          <FilterChip key={c.id} active={companyId === c.id} onClick={() => setCompanyId(c.id)}>{c.name}</FilterChip>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Company Holidays</h2>
            <p className="text-xs text-slate-400 mt-0.5">Holidays never count as absences or present days.</p>
          </div>
          <Button onClick={() => setAddOpen(true)}><Icon name="plus" size={15} /> Add Holiday</Button>
        </div>
        {companyHolidays.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">No holidays added yet.</p>
        ) : (
          <div className="divide-y divide-slate-50 dark:divide-slate-800">
            {companyHolidays.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-3 gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center"><Icon name="calendar" size={16} /></div>
                  <div><p className="text-sm font-medium text-slate-700 dark:text-slate-200">{h.label}</p><p className="text-xs text-slate-400">{fmtDate(h.date)}</p></div>
                </div>
                <button onClick={() => setConfirmDelete(h)} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-300 hover:text-rose-600 dark:hover:text-rose-400"><Icon name="trash" size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Locked Months</h2>
          <p className="text-xs text-slate-400 mt-0.5">A locked month blocks attendance, advance and payment changes for owners and operators alike. Unlock it first to make edits.</p>
        </div>
        <div className="flex items-end gap-3 flex-wrap mb-5">
          <label className="block">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Month</span>
            <select value={lockMonthKey} onChange={(e) => setLockMonthKey(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm">
              {months.map((m) => (
                <option key={m.key} value={m.key}>
                  {cycleDisplayMonth(selectedCompany, m.key)}{selectedCompany?.customCycle ? ` (${formatCycleRange(selectedCompany, m.key)})` : ""}
                </option>
              ))}
            </select>
          </label>
          <p className="text-[11px] text-slate-400 pb-2">
            {selectedCompany?.customCycle
              ? `This company's ${cycleDisplayMonth(selectedCompany, lockMonthKey)} cycle runs ${lockRange.start} → ${lockRange.end}.`
              : "This company uses calendar months."}
          </p>
          <Button
            variant={companyLocks.some((l) => l.month === lockMonthKey) ? "secondary" : "danger"}
            onClick={() => companyLocks.some((l) => l.month === lockMonthKey)
              ? unlockMonth(companyId, lockMonthKey)
              : lockMonth(companyId, lockMonthKey)}
          >
            <Icon name="shield" size={15} />
            {companyLocks.some((l) => l.month === lockMonthKey)
              ? `Unlock ${cycleDisplayMonth(selectedCompany, lockMonthKey)}`
              : `Lock ${cycleDisplayMonth(selectedCompany, lockMonthKey)}`}
          </Button>
        </div>
        {companyLocks.length === 0 ? (
          <p className="text-sm text-slate-400">No months are locked for this company.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {companyLocks.map((l) => <Badge key={l.month} tone="rose">{cycleDisplayMonth(selectedCompany, l.month)} locked</Badge>)}
          </div>
        )}
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Company Holiday">
        {addOpen && <HolidayForm onClose={() => setAddOpen(false)} onSubmit={(data) => addHoliday({ ...data, companyId })} />}
      </Modal>

      <ConfirmDialog
        open={!!confirmDelete}
        title="Remove holiday?"
        message={`Remove "${confirmDelete?.label}" on ${confirmDelete?.date ? fmtDate(confirmDelete.date) : ""}?`}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { deleteHoliday(confirmDelete.id); setConfirmDelete(null); }}
      />
    </div>
  );
}
