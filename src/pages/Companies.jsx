import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import { Button, Badge, Modal, ConfirmDialog, TextInput } from "../components/UI";
import { CompanyForm } from "../components/Forms";
import { inr } from "../lib/utils";

export default function CompaniesPage({ ctx }) {
  const { ownerCode, setOwnerCode, companies, employees, addCompany, updateCompany, deleteCompany, outstandingFor, activeCycleForCompany } = ctx;
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [codeDraft, setCodeDraft] = useState(ownerCode || "");
  const [codeError, setCodeError] = useState("");
  const formOpen = addOpen || !!editing;
  const closeForm = () => { setAddOpen(false); setEditing(null); };

  useEffect(() => { setCodeDraft(ownerCode || ""); }, [ownerCode]);

  const saveCode = async () => {
    const clean = codeDraft.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean && clean.length < 4) return setCodeError("Use at least 4 letters or numbers.");
    setCodeError("");
    await setOwnerCode(clean);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Companies</h1>
          <p className="text-sm text-slate-400 mt-0.5">{companies.length} companies registered</p>
        </div>
        <Button onClick={() => setAddOpen(true)}><Icon name="plus" size={16} /> Add Company</Button>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Employee ID code</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              One code for your account. Every employee gets <span className="font-medium text-slate-500 dark:text-slate-400">CODE-001, CODE-002…</span> across all your companies. At least 4 letters or numbers.
            </p>
          </div>
          {ownerCode && <Badge tone="indigo">{ownerCode}-</Badge>}
        </div>
        <div className="flex items-start gap-2 mt-3 max-w-sm">
          <div className="flex-1">
            <TextInput value={codeDraft} onChange={(e) => { setCodeDraft(e.target.value.toUpperCase()); setCodeError(""); }} placeholder="e.g. SBDI" maxLength={10} />
            {codeError && <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{codeError}</p>}
          </div>
          <Button onClick={saveCode}>Save</Button>
        </div>
        <p className="text-xs text-slate-400 mt-2">Changing this code renumbers all your employees in the same order.</p>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {companies.map((c) => {
          const emps = employees.filter((e) => e.companyId === c.id);
          const activeMonth = activeCycleForCompany(c.id);
          const outstanding = emps.reduce((s, e) => s + outstandingFor(e.id, activeMonth), 0);
          return (
            <div key={c.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm flex flex-col">
              <div className="flex items-start justify-between">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center"><Icon name="building" size={18} /></div>
                <div className="flex gap-1">
                  <button onClick={() => setEditing(c)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"><Icon name="edit" size={14} /></button>
                  <button onClick={() => setConfirmDelete(c)} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"><Icon name="trash" size={14} /></button>
                </div>
              </div>
              <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100 mt-3">{c.name}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{c.location}</p>
              <div className="flex gap-1.5 flex-wrap mt-2">
                {c.type && <Badge tone="indigo">{c.type}</Badge>}
                {c.customCycle && <Badge tone="indigo">Cycle {c.cycleStartDay}→{c.cycleEndDay}{c.cycleEndOffset ? " +1mo" : ""}</Badge>}
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div><p className="text-lg font-bold text-slate-800 dark:text-slate-100">{emps.length}</p><p className="text-xs text-slate-400">Employees</p></div>
                <div><p className="text-lg font-bold text-rose-600 dark:text-rose-400">{inr(outstanding)}</p><p className="text-xs text-slate-400">Outstanding</p></div>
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
