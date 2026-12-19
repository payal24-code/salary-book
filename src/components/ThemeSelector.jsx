import Icon from "./Icon";
import { useTheme } from "../lib/theme";

const OPTIONS = [
  { value: "system", label: "System", icon: "settings" },
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
];

/** Optional manual override. "System" (the default) follows the OS live. */
export default function ThemeSelector({ compact = false }) {
  const { mode, setMode } = useTheme();
  return (
    <div className={`flex items-center gap-1 ${compact ? "" : "flex-wrap"}`} aria-label="Theme">
      {OPTIONS.map((option) => {
        const active = mode === option.value;
        return (
          <button
            key={option.value}
            type="button"
            title={`${option.label} theme`}
            aria-pressed={active}
            onClick={() => setMode(option.value)}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
              active
                ? "bg-indigo-600 text-white"
                : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
            }`}
          >
            <Icon name={option.icon} size={14} />
            {!compact && <span>{option.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
