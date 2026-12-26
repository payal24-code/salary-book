import Icon from "./Icon";

export const inputCls = "w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 dark:focus:border-indigo-600 transition-shadow";

export function Modal({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div data-modal="open" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl shadow-xl max-h-[90vh] overflow-y-auto" style={{ animation: "fadeIn .15s ease-out" }}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 z-10">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <label className="block mb-4">
      <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{label}</span>
      {children}
    </label>
  );
}

export function TextInput(props) {
  return <input {...props} className={inputCls + " " + (props.className || "")} />;
}

export function Button({ variant = "primary", className = "", type = "button", onClick, ...props }) {
  const styles = {
    primary: "bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-200",
    secondary: "bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-950 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700",
    danger: "bg-rose-600 hover:bg-rose-700 text-white shadow-sm shadow-rose-200",
  };
  return (
    <button
      type={type}
      onClick={(e) => {
        e.stopPropagation();
        if (onClick) onClick(e);
      }}
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer ${styles[variant]} ${className}`}
    />
  );
}

export function Badge({ children, tone = "slate" }) {
  const tones = { slate: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300", green: "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300", amber: "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300", rose: "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300", indigo: "bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300" };
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function ConfirmDialog({ open, title, message, onConfirm, onCancel, danger = true }) {
  if (!open) return null;
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <p className="text-sm text-slate-600 dark:text-slate-300 mb-5">{message}</p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button variant={danger ? "danger" : "primary"} onClick={onConfirm}>{danger ? "Delete" : "Confirm"}</Button>
      </div>
    </Modal>
  );
}

export function Row({ label, value, bold, tone }) {
  const toneCls = { rose: "text-rose-600 dark:text-rose-400", green: "text-emerald-600 dark:text-emerald-400", amber: "text-amber-600 dark:text-amber-400", indigo: "text-indigo-600 dark:text-indigo-400" };
  return (
    <div className="flex items-center justify-between gap-4">
      <span className={`text-slate-500 dark:text-slate-400 ${bold ? "font-medium text-slate-600 dark:text-slate-300" : ""}`}>{label}</span>
      <span className={`${bold ? "font-bold text-base" : "font-medium"} ${tone ? toneCls[tone] : "text-slate-700 dark:text-slate-200"}`}>{value}</span>
    </div>
  );
}

export function FilterChip({ active, onClick, children }) {
  return (
    <button onClick={onClick} className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${active ? "bg-indigo-600 text-white" : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-950"}`}>
      {children}
    </button>
  );
}

export function StatCard({ icon, label, value, subtext, tone, onClick }) {
  const tones = { indigo: "bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400", sky: "bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400", amber: "bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400", rose: "bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400" };
  return (
    <div onClick={onClick} className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-4 sm:p-5 shadow-sm ${onClick ? "cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition-all" : ""}`}>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${tones[tone]}`}>
        <Icon name={icon} size={17} />
      </div>
      <p className="text-lg sm:text-xl font-bold text-slate-800 dark:text-slate-100 truncate">{value}</p>
      <p className="text-xs text-slate-400 mt-0.5">{label}</p>
      {subtext && <p className="text-[11px] text-slate-400 mt-0.5">{subtext}</p>}
    </div>
  );
}

export function ListTable({ rows, empty, onDelete, fmtDate, inr, badgeFor }) {
  if (rows.length === 0) return <p className="text-center text-sm text-slate-400 py-10">{empty}</p>;
  return (
    <div className="divide-y divide-slate-50 dark:divide-slate-800">
      {rows.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map((r) => (
        <div key={r.id} className="flex items-center justify-between py-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-slate-400 shrink-0"><Icon name="calendar" size={15} /></div>
            <div><p className="text-sm font-medium text-slate-700 dark:text-slate-200">{fmtDate(r.date)}</p><p className="text-xs text-slate-400 flex items-center gap-2 flex-wrap">{r.note}{badgeFor?.(r)}</p></div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{inr(r.amount)}</span>
            {onDelete && <button onClick={() => onDelete(r.id)} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-300 hover:text-rose-600 dark:hover:text-rose-400"><Icon name="trash" size={14} /></button>}
          </div>
        </div>
      ))}
    </div>
  );
}
