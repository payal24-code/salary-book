/** Pure helpers for the admin-only site pause flag. */

export const MAINTENANCE_KEY = "maintenance";
export const MAINTENANCE_POLL_MS = 15_000;

export function isMaintenanceEnabled(value) {
  return !!(value && typeof value === "object" && value.enabled === true);
}
