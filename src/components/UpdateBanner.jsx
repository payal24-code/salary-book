import { useEffect, useState } from "react";
import Icon from "./Icon";
import { applyStagedUpdate, checkForUpdate, onOtaState } from "../lib/ota";

/** Small, non-blocking status strip for self-hosted OTA updates (APK only). */
export default function UpdateBanner() {
  const [status, setStatus] = useState(null);

  useEffect(() => onOtaState(setStatus), []);
  if (!status || status.status === "idle" || status.status === "current") return null;

  const tone = {
    downloading: "bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border-indigo-100 dark:border-indigo-900",
    ready: "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-100 dark:border-emerald-900",
    error: "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-100 dark:border-rose-900",
    deferred: "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border-amber-100 dark:border-amber-900",
    offline: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700",
  }[status.status] || "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700";

  return (
    <div className="px-4 pt-3">
      <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${tone}`} role="status">
        <Icon name={status.status === "error" ? "alert" : "download"} size={14} />
        <span className="flex-1">
          {status.message}
          {status.status === "downloading" && status.percent ? ` ${status.percent}%` : ""}
        </span>
        {status.status === "ready" && (
          <button onClick={applyStagedUpdate} className="font-semibold underline underline-offset-2">Restart now</button>
        )}
        {status.status === "offline" && (
          <button onClick={() => checkForUpdate({ manual: true })} className="font-semibold underline underline-offset-2">Retry</button>
        )}
      </div>
    </div>
  );
}
