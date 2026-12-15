import { useState } from "react";
import Icon from "../components/Icon";
import { Button, Badge, Modal, ConfirmDialog } from "../components/UI";
import { CompanyForm } from "../components/Forms";
import { inr } from "../lib/utils";

export default function CompaniesPage({ ctx }) {
  const { companies, employees, addCompany, updateCompany, deleteCompany, outstandingFor, activeCycleForCompany } = ctx;
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const formOpen = addOpen || !!editing;
  const closeForm = () => { setAddOpen(false); setEditing(null); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Companies</h1>
          <p className="text-sm text-slate-400 mt-0.5">{companies.length} companies registered</p>
        </div>
        <Button onClick={() => setAddOpen(true)}><Icon name="plus" size={16} /> Add Company</Button>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {companies.map((c) => {
          const emps = employees.filter((e) => e.companyId === c.id);
          const activeMonth = activeCycleForCompany(c.id);
          const outstanding = emps.reduce((s, e) => s + outstandingFor(e.id, activeMonth), 0);
          return (
            <div key={c.id} className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm flex flex-col">
              <div className="flex items-start justify-between">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><Icon name="building" size={18} /></div>
                <div className="flex gap-1">
                  <button onClick={() => setEditing(c)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600"><Icon name="edit" size={14} /></button>
                  <button onClick={() => setConfirmDelete(c)} className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600"><Icon name="trash" size={14} /></button>
                </div>
              </div>
              <h3 className="text-base font-semibold text-slate-800 mt-3">{c.name}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{c.location}</p>
              <div className="flex gap-1.5 flex-wrap mt-2">
                {c.type && <Badge tone="indigo">{c.type}</Badge>}
                {c.codePrefix && <Badge tone="slate">IDs: {c.codePrefix}-</Badge>}
                {c.customCycle && <Badge tone="indigo">Cycle {c.cycleStartDay}→{c.cycleEndDay}{c.cycleEndOffset ? " +1mo" : ""}</Badge>}
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100">
                <div><p className="text-lg font-bold text-slate-800">{emps.length}</p><p className="text-xs text-slate-400">Employees</p></div>
                <div><p className="text-lg font-bold text-rose-600">{inr(outstanding)}</p><p className="text-xs text-slate-400">Outstanding</p></div>
              </div>
            </div>
          );
        })}
        {companies.length === 0 && <p className="text-slate-400 text-sm">No companies yet.</p>}
      </div>

      <Modal open={formOpen} onClose={closeForm} title={editing ? "Edit Company" : "Add Company"}>
        {formOpen && <CompanyForm initial={editing} onClose={closeForm} onSubmit={(data) => (editing ? updateCompany(editing.id, data) : addCompany(data))} />}
      </Modal>

      <ConfirmDialog
        open={!!confirmDelete}
        title="Delete company?"
        message={`This will remove "${confirmDelete?.name}" and all its employees, records, advances, and payments. This cannot be undone.`}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { deleteCompany(confirmDelete.id); setConfirmDelete(null); }}
      />
    </div>
  );
}
