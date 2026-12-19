import { useState } from "react";
import Icon from "../components/Icon";
import { Badge, Button, FilterChip } from "../components/UI";
import { fmtDate, inr } from "../lib/utils";
import { cycleDisplayMonth } from "../lib/attendance";

export default function CorrectionsPage({ ctx }) {
  const { corrections, employees, companies, reviewCorrectionRequest } = ctx;
  const [status, setStatus] = useState("pending");
  const [notes, setNotes] = useState({});

  const visible = corrections.filter((r) => r.status === status);

  const describe = (r) => {
    const v = r.requestedValue || {};
    if (r.entityType === "attendance") {
      return `${v.status || "present"} · OT ${v.otHours ?? 0} hr · Late ${v.lateMarks ?? v.late ?? 0}${v.note ? ` · ${v.note}` : ""}`;
    }
    return `${inr(v.amount)} on ${v.date || r.day || ""}${v.note ? ` · ${v.note}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Correction Requests</h1>
        <p className="text-sm text-slate-400 mt-0.5">Review changes requested by your operators</p>
      </div>

      <div className="flex gap-2">
        {["pending", "approved", "rejected"].map((s) => (
          <FilterChip key={s} active={status === s} onClick={() => setStatus(s)}>
            {s[0].toUpperCase() + s.slice(1)} ({corrections.filter((r) => r.status === s).length})
          </FilterChip>
        ))}
      </div>

      {visible.length === 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm py-14 text-center">
          <Icon name="check" size={28} className="mx-auto text-slate-300" />
          <p className="text-sm text-slate-400 mt-3">Nothing {status} right now.</p>
        </div>
      )}

      <div className="space-y-4">
        {visible.map((r) => {
          const emp = employees.find((e) => e.id === r.employeeId);
          const co = companies.find((c) => c.id === r.companyId);
          return (
            <div key={r.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5">
              <div className="flex items-start justify-between flex-wrap gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{emp?.name || "Employee"}{emp?.code ? ` · ${emp.code}` : ""}</h3>
                    <Badge tone={r.entityType === "attendance" ? "indigo" : "amber"}>{r.entityType}</Badge>
                    <Badge tone={r.status === "pending" ? "amber" : r.status === "approved" ? "green" : "rose"}>{r.status}</Badge>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{co?.name} · {cycleDisplayMonth(co, r.month)}{r.day ? ` · ${fmtDate(r.day)}` : ""}</p>
                </div>
                <p className="text-[11px] text-slate-400">{new Date(r.createdAt).toLocaleString("en-IN")}</p>
              </div>

              <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-950 p-4 space-y-2 text-sm">
                <p><span className="text-slate-400">Requested change: </span><span className="font-medium text-slate-700 dark:text-slate-200">{describe(r)}</span></p>
                <p><span className="text-slate-400">Reason: </span><span className="text-slate-600 dark:text-slate-300">{r.reason}</span></p>
                {r.reviewNote && <p><span className="text-slate-400">Review note: </span><span className="text-slate-600 dark:text-slate-300">{r.reviewNote}</span></p>}
              </div>

              {r.status === "pending" && (
                <div className="mt-4 flex items-end gap-2 flex-wrap">
                  <label className="block flex-1 min-w-[200px]">
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Note (optional)</span>
                    <input
                      value={notes[r.id] || ""}
                      onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                      placeholder="Add context for the operator"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm"
                    />
                  </label>
                  <Button variant="secondary" onClick={() => reviewCorrectionRequest(r.id, "rejected", notes[r.id])}>Reject</Button>
                  <Button onClick={() => reviewCorrectionRequest(r.id, "approved", notes[r.id])}><Icon name="check" size={14} /> Approve & Apply</Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
