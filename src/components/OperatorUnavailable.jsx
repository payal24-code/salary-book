import Icon from "./Icon";

/**
 * Shown to a suspended or archived operator or accountant login. Neither
 * status is allowed to reach the owner shell, the operator dashboard, or the
 * accountant screen.
 */
export default function OperatorUnavailable({ status, email, onSignOut, role = "operator" }) {
  const archived = status === "archived";
  const label = role === "accountant" ? "accountant" : "operator";
  const title = archived ? `This ${label} account is archived` : "This login has been suspended";
  const message = archived
    ? `Access to this ${label} account has been archived by the owner. Ask them to restore it if you need access again — your history is still safe.`
    : "Contact your company owner if you believe this is a mistake.";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6 text-center space-y-3">
        <div className="w-10 h-10 mx-auto rounded-xl bg-rose-50 dark:bg-rose-950 flex items-center justify-center text-rose-600 dark:text-rose-400">
          <Icon name="archive" size={20} />
        </div>
        <h1 className="text-base font-bold text-slate-800 dark:text-slate-100">{title}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {email ? <span className="block font-medium text-slate-600 dark:text-slate-300 mb-1">{email}</span> : null}
          {message}
        </p>
        <button
          onClick={onSignOut}
          className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium py-2.5 flex items-center justify-center gap-1.5"
        >
          <Icon name="logout" size={15} /> Sign out
        </button>
      </div>
    </div>
  );
}
