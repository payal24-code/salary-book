import Icon from "./Icon";

/**
 * Full-screen pause shown to everyone except the admin while the site is
 * switched off. Keeps polling via useMaintenanceEnabled, so it clears itself
 * the moment the admin turns the site back on — no manual reload needed.
 */
export default function MaintenanceScreen() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm p-8 text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950 flex items-center justify-center text-3xl">
          🛠️
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 rounded-full px-3 py-1">
          <Icon name="alert" size={13} /> Site under maintenance 🚧
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-800 dark:text-slate-100">
          Our developer is working so hard to fixx everything 😅☕
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          So hard that even the coffee ☕ has gone cold and the keyboard ⌨️ is smoking 💨.
          Grab a snack 🍿, take a deep breath 😌, and come back soon! 💪✨
        </p>
        <div className="pt-2 flex items-center justify-center gap-2 text-xs text-slate-400">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          Auto-checking… this page will clear itself as soon as we're back 🟢
        </div>
      </div>
    </div>
  );
}
