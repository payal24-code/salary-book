import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { MAINTENANCE_KEY, MAINTENANCE_POLL_MS, isMaintenanceEnabled } from "./maintenanceConfig";

export { isMaintenanceEnabled };

let enabled = false;
const subscribers = new Set();
let pollTimer = null;
let visibilityHandler = null;
let users = 0;

async function refresh() {
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", MAINTENANCE_KEY)
      .maybeSingle();
    if (error) {
      console.warn("Maintenance status unavailable:", error.message);
      return;
    }
    const next = isMaintenanceEnabled(data?.value);
    if (next !== enabled) {
      enabled = next;
      subscribers.forEach((fn) => fn(next));
    }
  } catch (err) {
    console.warn("Maintenance status unavailable:", err);
  }
}

function start() {
  refresh();
  visibilityHandler = () => { if (document.visibilityState === "visible") refresh(); };
  document.addEventListener("visibilitychange", visibilityHandler);
  pollTimer = setInterval(refresh, MAINTENANCE_POLL_MS);
}

function stop() {
  clearInterval(pollTimer);
  pollTimer = null;
  if (visibilityHandler) document.removeEventListener("visibilitychange", visibilityHandler);
  visibilityHandler = null;
}

/** Subscribes to the shared 15s poll; clears automatically when admin resumes. */
export function useMaintenanceEnabled() {
  const [state, setState] = useState(enabled);
  useEffect(() => {
    subscribers.add(setState);
    users += 1;
    if (users === 1) start();
    else refresh();
    return () => {
      subscribers.delete(setState);
      users -= 1;
      if (users === 0) stop();
    };
  }, []);
  return state;
}

/** Admin-only write (enforced by RLS on app_settings). */
export async function setMaintenanceMode(on, userId) {
  const now = new Date().toISOString();
  const { error } = await supabase.from("app_settings").upsert({
    key: MAINTENANCE_KEY,
    value: { enabled: !!on, updatedAt: now },
    updated_at: now,
    updated_by: userId || null,
  }, { onConflict: "key" });
  if (error) return { error };
  enabled = !!on;
  subscribers.forEach((fn) => fn(enabled));
  return { error: null };
}
