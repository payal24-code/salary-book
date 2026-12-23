import { useMemo, useState } from "react";
import Icon from "../components/Icon";
import { FilterChip } from "../components/UI";
import { fmtDate, inr } from "../lib/utils";
import { cycleDisplayMonth } from "../lib/attendance";

const ONE_HOUR = 60 * 60 * 1000;

const ACTION_WORD = { created: "created", updated: "updated", deleted: "deleted" };

const ENTITY_LABELS = {
  companies: "Company",
  employees: "Employee",
  attendance_days: "Attendance",
  monthly_records: "Monthly record",
  advances: "Advance",
  advance_applications: "Advance adjustment",
  payments: "Payment",
  deductions: "Deduction",
  holidays: "Holiday",
  month_locks: "Month lock",
  correction_requests: "Correction request",
  operators: "Operator",
  operator_companies: "Operator access",
};

const FIELD_LABELS = {
  name: "Name",
  email: "Email",
  location: "Location",
  type: "Type",
  code_prefix: "Code prefix",
  custom_cycle: "Custom cycle",
  cycle_start_day: "Cycle start day",
  cycle_end_day: "Cycle end day",
  cycle_end_offset: "Cycle end offset",
  employee_code: "Employee code",
  daily_wage: "Daily wage",
  ot_rate: "OT rate",
  archived: "Archived",
  company_id: "Company",
  employee_id: "Employee",
  status: "Status",
  day: "Day",
  date: "Date",
  ot_hours: "OT hours",
  late_marks: "Late marks",
  note: "Note",
  amount: "Amount",
  month: "Cycle",
  present_days: "Present days",
  deduction_amount: "Deduction",
  deduction: "Deduction",
  label: "Label",
  holiday_date: "Holiday date",
  requested_value: "Requested value",
  reason: "Reason",
  review_note: "Review note",
  entity_type: "Entity type",
  can_mark_attendance: "Can mark attendance",
  can_add_advances: "Can add advances",
  operator_id: "Operator",
};

const IGNORED_FIELDS = new Set([
  "id", "created_at", "updated_at", "owner_id", "user_id", "entered_by",
  "requested_by", "reviewed_by", "reviewed_at", "locked_by", "locked_at",
  "created_by", "archived_by", "archived_at", "id_auto_generated", "entity_id",
]);

const MONEY_FIELDS = new Set(["amount", "daily_wage", "ot_rate", "deduction", "deduction_amount"]);
const DATE_FIELDS = new Set(["day", "date", "holiday_date"]);
const BOOLEAN_FIELDS = new Set(["custom_cycle", "archived", "can_mark_attendance", "can_add_advances"]);

const STATUS_LABELS = {
  active: "Active",
  suspended: "Suspended",
  archived: "Archived",
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  present: "Present",
  absent: "Absent",
};

const titleize = (value) => String(value || "")
  .replace(/_/g, " ")
  .replace(/^\w/, (c) => c.toUpperCase());

const entityLabel = (type) => ENTITY_LABELS[type] || titleize(type || "Record");

function timeOf(iso) {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
}

function clockTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

function sameDay(a, b) {
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear()
    && da.getMonth() === db.getMonth()
    && da.getDate() === db.getDate();
}

function asRow(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return {};
  const { _old, ...row } = details;
  return row;
}

function oldRowOf(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return null;
  return details._old && typeof details._old === "object" && !Array.isArray(details._old)
    ? details._old
    : null;
}

function canonical(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "object") return JSON.stringify(value);
  return value;
}

function diffFields(activity) {
  const oldRow = oldRowOf(activity.details);
  if (!oldRow) return [];
  const newRow = asRow(activity.details);
  const keys = new Set([...Object.keys(oldRow), ...Object.keys(newRow)]);
  return [...keys]
    .filter((field) => !IGNORED_FIELDS.has(field))
    .filter((field) => JSON.stringify(canonical(oldRow[field])) !== JSON.stringify(canonical(newRow[field])))
    .map((field) => ({ field, before: oldRow[field], after: newRow[field] }));
}

function employeeNameFromRow(row, env) {
  const emp = env.employeeById.get(row?.employee_id);
  return emp?.name || "Employee";
}

function companyForActivity(activity, row, env) {
  const companyId = activity.companyId
    || row?.company_id
    || env.employeeById.get(row?.employee_id)?.companyId;
  return env.companyById.get(companyId) || null;
}

function describeEntity(activity, env) {
  const row = asRow(activity.details);
  const company = companyForActivity(activity, row, env);

  switch (activity.entityType) {
    case "companies":
      return {
        subject: row.name || company?.name || "Company",
        detail: [row.location, row.type].filter(Boolean).join(" · "),
      };
    case "employees": {
      const emp = env.employeeById.get(activity.entityId);
      const code = row.employee_code || emp?.code;
      return {
        subject: `${row.name || emp?.name || "Employee"}${code ? ` (${code})` : ""}`,
        detail: [
          row.daily_wage != null ? `Daily wage ${inr(row.daily_wage)}` : null,
          row.ot_rate != null ? `OT ${inr(row.ot_rate)}/hr` : null,
          company?.name,
        ].filter(Boolean).join(" · "),
      };
    }
    case "attendance_days":
      return {
        subject: [employeeNameFromRow(row, env), row.day ? fmtDate(row.day) : null].filter(Boolean).join(" · "),
        detail: [
          row.status ? `Status: ${STATUS_LABELS[row.status] || row.status}` : null,
          Number(row.ot_hours) ? `OT ${Number(row.ot_hours)} hr` : null,
          Number(row.late_marks) ? `Late marks ${Number(row.late_marks)}` : null,
          row.note ? `Note: ${row.note}` : null,
        ].filter(Boolean).join(" · "),
      };
    case "holidays":
      return {
        subject: row.label || "Holiday",
        detail: row.holiday_date ? fmtDate(row.holiday_date) : "",
      };
    case "month_locks":
      return {
        subject: cycleDisplayMonth(company || undefined, row.month) || row.month || "Month lock",
        detail: company?.name || "",
      };
    case "advances":
    case "payments":
      return {
        subject: [employeeNameFromRow(row, env), row.date ? fmtDate(row.date) : null].filter(Boolean).join(" · "),
        detail: [
          row.amount != null ? inr(row.amount) : null,
          row.note,
        ].filter(Boolean).join(" · "),
      };
    case "deductions":
      return {
        subject: [
          employeeNameFromRow(row, env),
          row.month ? cycleDisplayMonth(company || undefined, row.month) : null,
        ].filter(Boolean).join(" · "),
        detail: [row.amount != null ? inr(row.amount) : null, row.note].filter(Boolean).join(" · "),
      };
    case "correction_requests":
      return {
        subject: [
          employeeNameFromRow(row, env),
          row.entity_type || "Correction",
        ].filter(Boolean).join(" · "),
        detail: [
          row.status ? `Status: ${STATUS_LABELS[row.status] || row.status}` : null,
          row.reason ? `Reason: ${row.reason}` : null,
          row.review_note ? `Review: ${row.review_note}` : null,
        ].filter(Boolean).join(" · "),
      };
    case "operators":
      return {
        subject: row.email || "Operator",
        detail: [
          row.status ? STATUS_LABELS[row.status] || row.status : null,
          company?.name,
        ].filter(Boolean).join(" · "),
      };
    case "operator_companies":
      return {
        subject: company?.name || "Company",
        detail: "Operator company access",
      };
    case "monthly_records":
      return {
        subject: [
          employeeNameFromRow(row, env),
          row.month ? cycleDisplayMonth(company || undefined, row.month) : null,
        ].filter(Boolean).join(" · "),
        detail: [
          row.present_days != null ? `${row.present_days} present` : null,
          row.ot_hours != null ? `${row.ot_hours} OT hr` : null,
          Number(row.deduction_amount) ? `Deduction ${inr(row.deduction_amount)}` : null,
        ].filter(Boolean).join(" · "),
      };
    case "advance_applications":
      return {
        subject: [
          employeeNameFromRow(row, env),
          row.month ? cycleDisplayMonth(company || undefined, row.month) : null,
        ].filter(Boolean).join(" · "),
        detail: row.amount != null ? inr(row.amount) : "",
      };
    default:
      return { subject: activity.entityId || "", detail: "" };
  }
}

function formatObjectValue(value) {
  return Object.entries(value)
    .map(([key, val]) => {
      const label = FIELD_LABELS[key] || titleize(key);
      if (typeof val === "boolean") return `${label}: ${val ? "Yes" : "No"}`;
      if (val && typeof val === "object") return `${label}: ${JSON.stringify(val)}`;
      return `${label}: ${val ?? "—"}`;
    })
    .join(", ");
}

function formatValue(field, value, activity, row, env) {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "company_id") return env.companyById.get(value)?.name || "Unknown company";
  if (field === "employee_id") return env.employeeById.get(value)?.name || "Employee";
  if (field === "month") {
    const company = companyForActivity(activity, row, env);
    return cycleDisplayMonth(company || undefined, value) || String(value);
  }
  if (DATE_FIELDS.has(field)) return fmtDate(value);
  if (MONEY_FIELDS.has(field)) return inr(Number(value));
  if (field === "ot_hours") return `${Number(value)} hr`;
  if (field === "status" && STATUS_LABELS[value]) return STATUS_LABELS[value];
  if ((field === "type" || field === "entity_type") && VALUE_LABELS[value]) return VALUE_LABELS[value];
  if (BOOLEAN_FIELDS.has(field) || typeof value === "boolean") return value ? "Yes" : "No";
  if (value && typeof value === "object") return formatObjectValue(value);
  return String(value);
}

const VALUE_LABELS = {
  attendance: "Attendance",
  advance: "Advance",
  payment: "Payment",
};

function groupSummary(items) {
  const counts = new Map();
  for (const activity of items) {
    const label = entityLabel(activity.entityType);
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()].map(([label, count]) => `${count}× ${label}`).join(" · ");
}

function groupWhen(group) {
  const newest = group.items[0];
  const oldest = group.items[group.items.length - 1];
  if (sameDay(oldest.createdAt, newest.createdAt)) {
    return `${fmtDate(oldest.createdAt)} · ${clockTime(oldest.createdAt)} – ${clockTime(newest.createdAt)}`;
  }
  return `${fmtDate(oldest.createdAt)} ${clockTime(oldest.createdAt)} – ${fmtDate(newest.createdAt)} ${clockTime(newest.createdAt)}`;
}

/** Groups each person's changes into sessions separated by more than 1 hour. */
function buildGroups(entries) {
  const sorted = [...entries].sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));
  const byActor = new Map();
  for (const activity of sorted) {
    const actorKey = activity.actorId
      || (activity.actorEmail ? activity.actorEmail.toLowerCase() : "system");
    if (!byActor.has(actorKey)) byActor.set(actorKey, []);
    byActor.get(actorKey).push(activity);
  }

  const groups = [];
  for (const [actorKey, actorEntries] of byActor) {
    let current = null;
    for (const activity of actorEntries) {
      const t = timeOf(activity.createdAt);
      if (current && current.oldestTime - t <= ONE_HOUR) {
        current.items.push(activity);
        current.oldestTime = t;
      } else {
        current = { key: `${actorKey}:${activity.id}`, items: [activity], newestTime: t, oldestTime: t };
        groups.push(current);
      }
    }
  }
  return groups.sort((a, b) => b.newestTime - a.newestTime);
}

function ActivityEntry({ activity, env, nested = false }) {
  const row = asRow(activity.details);
  const changes = diffFields(activity);
  const { subject, detail } = describeEntity(activity, env);
  const action = activity.action || "updated";
  const tone = action === "deleted"
    ? "bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400"
    : action === "created"
      ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400"
      : "bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400";

  return (
    <div className={`flex items-start gap-3 ${nested ? "px-4 py-3" : "px-5 py-3.5"}`}>
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${tone}`}>
        <Icon name={action === "deleted" ? "trash" : action === "created" ? "plus" : "edit"} size={14} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm text-slate-700 dark:text-slate-200 leading-snug">
            <span className="font-medium">{activity.actorEmail || "System"}</span>{" "}
            {ACTION_WORD[action] || action}{" "}
            <span className="font-medium">{entityLabel(activity.entityType)}</span>
            {subject ? <> · <span className="font-medium">{subject}</span></> : null}
          </p>
          <time className="text-[11px] text-slate-400 whitespace-nowrap pt-0.5 shrink-0" dateTime={activity.createdAt}>
            {fmtDate(activity.createdAt)} · {clockTime(activity.createdAt)}
          </time>
        </div>
        {changes.length > 0 ? (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {changes.map((change) => (
              <span
                key={change.field}
                className="inline-flex flex-wrap items-baseline gap-1 rounded-md border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-[11px] text-slate-500 dark:text-slate-400 max-w-full"
              >
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  {FIELD_LABELS[change.field] || titleize(change.field)}
                </span>
                <span className="line-through decoration-slate-400 break-words">{formatValue(change.field, change.before, activity, row, env)}</span>
                <span className="text-slate-400">→</span>
                <span className="font-medium text-slate-700 dark:text-slate-200 break-words">{formatValue(change.field, change.after, activity, row, env)}</span>
              </span>
            ))}
          </div>
        ) : detail ? (
          <p className="text-xs text-slate-400 mt-0.5 break-words">{detail}</p>
        ) : null}
      </div>
    </div>
  );
}

function ActivityGroup({ group, env, expanded, onToggle }) {
  if (group.items.length === 1) {
    return <ActivityEntry activity={group.items[0]} env={env} />;
  }
  const first = group.items[0];
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full flex items-start gap-3 px-5 py-3.5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-950/50 transition-colors"
      >
        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
          <Icon name="history" size={14} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-700 dark:text-slate-200">
            <span className="font-medium">{first.actorEmail || "System"}</span> made{" "}
            <span className="font-medium">{group.items.length} changes</span> in this session
          </p>
          <p className="text-xs text-slate-400 mt-0.5 truncate">{groupSummary(group.items)}</p>
        </div>
        <div className="flex items-start gap-2 shrink-0">
          <time className="text-[11px] text-slate-400 whitespace-nowrap pt-0.5" dateTime={first.createdAt}>
            {groupWhen(group)}
          </time>
          <Icon name="chevronRight" size={15} className={`mt-0.5 text-slate-400 transition-transform ${expanded ? "rotate-90" : ""}`} />
        </div>
      </button>
      {expanded && (
        <div className="bg-slate-50/70 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {group.items.map((activity) => (
            <ActivityEntry key={activity.id} activity={activity} env={env} nested />
          ))}
        </div>
      )}
    </div>
  );
}

export default function ActivityPage({ ctx }) {
  const { activityLog, companies, employees, archivedEmployees = [] } = ctx;
  const [companyId, setCompanyId] = useState("all");
  const [expandedGroups, setExpandedGroups] = useState(() => new Set());

  const env = useMemo(() => {
    const allEmployees = [...employees, ...archivedEmployees];
    return {
      employeeById: new Map(allEmployees.map((e) => [e.id, e])),
      companyById: new Map(companies.map((c) => [c.id, c])),
    };
  }, [companies, employees, archivedEmployees]);

  const filtered = useMemo(
    () => activityLog.filter((a) => companyId === "all" || a.companyId === companyId),
    [activityLog, companyId],
  );
  const groups = useMemo(() => buildGroups(filtered), [filtered]);

  const toggleGroup = (key) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Activity Log</h1>
        <p className="text-sm text-slate-400 mt-0.5">Who changed what, when — changes by the same person within 1 hour are grouped</p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        <FilterChip active={companyId === "all"} onClick={() => setCompanyId("all")}>All Companies</FilterChip>
        {companies.map((c) => <FilterChip key={c.id} active={companyId === c.id} onClick={() => setCompanyId(c.id)}>{c.name}</FilterChip>)}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        {groups.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-12">No activity recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-50 dark:divide-slate-800">
            {groups.map((group) => (
              <ActivityGroup
                key={group.key}
                group={group}
                env={env}
                expanded={expandedGroups.has(group.key)}
                onToggle={() => toggleGroup(group.key)}
              />
            ))}
          </div>
        )}
      </div>
      <p className="text-[11px] text-slate-400">
        Showing the latest {activityLog.length} entries · click a grouped session to expand or collapse it.
      </p>
    </div>
  );
}
