import { useState } from "react";
import Icon from "../components/Icon";
import { Badge, FilterChip } from "../components/UI";
import { fmtDate } from "../lib/utils";

const ACTION_TONE = { created: "green", updated: "indigo", deleted: "rose" };

function summarize(entityType, details) {
  if (!details || typeof details !== "object") return "";
  if (entityType === "companies") return details.name || "";
  if (entityType === "employees") return `${details.name || ""}${details.employee_code ? ` · ${details.employee_code}` : ""}`;
  if (entityType === "attendance_days") return `${details.day || ""} · ${details.status || ""}`;
  if (entityType === "holidays") return `${details.label || ""} on ${details.holiday_date || ""}`;
  if (entityType === "month_locks") return details.month || "";
  if (entityType === "advances" || entityType === "payments") return `${details.date || ""} · ₹${details.amount || 0}`;
  if (entityType === "deductions") return `${details.month || ""} · ₹${details.amount || 0}${details.note ? ` · ${details.note}` : ""}`;
  if (entityType === "correction_requests") return `${details.entity_type || ""} · ${details.status || ""}`;
  if (entityType === "operators") return details.email || "";
  return "";
}

export default function ActivityPage({ ctx }) {
  const { activityLog, companies, employees } = ctx;
  const [companyId, setCompanyId] = useState("all");

  const filtered = activityLog.filter((a) => companyId === "all" || a.companyId === companyId);

  const nameFor = (a) => {
    if (a.entityType === "employees") return employees.find((e) => e.id === a.entityId)?.name || "Employee";
    if (a.entityType === "companies") return companies.find((c) => c.id === a.entityId)?.name || "Company";
    return a.entityType.replace(/_/g, " ");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Activity Log</h1>
        <p className="text-sm text-slate-400 mt-0.5">Who changed what, across your account</p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        <FilterChip active={companyId === "all"} onClick={() => setCompanyId("all")}>All Companies</FilterChip>
        {companies.map((c) => <FilterChip key={c.id} active={companyId === c.id} onClick={() => setCompanyId(c.id)}>{c.name}</FilterChip>)}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-12">No activity recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-50 dark:divide-slate-800">
            {filtered.map((a) => (
              <div key={a.id} className="flex items-start gap-3 px-5 py-3.5">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${a.action === "deleted" ? "bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400" : a.action === "created" ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400" : "bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400"}`}>
                  <Icon name={a.action === "deleted" ? "trash" : a.action === "created" ? "plus" : "edit"} size={14} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm text-slate-700 dark:text-slate-200">
                      <span className="font-medium">{a.actorEmail || "System"}</span>
                      {" "}{a.action}{" "}
                      <span className="font-medium">{nameFor(a)}</span>
                    </p>
                    <Badge tone={ACTION_TONE[a.action] || "slate"}>{a.entityType.replace(/_/g, " ")}</Badge>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">{summarize(a.entityType, a.details)}</p>
                </div>
                <p className="text-[11px] text-slate-400 whitespace-nowrap pt-0.5">
                  {fmtDate(a.createdAt)} · {new Date(a.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="text-[11px] text-slate-400">Showing the latest {activityLog.length} entries.</p>
    </div>
  );
}
