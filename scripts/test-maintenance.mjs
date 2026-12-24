// Verifies the admin pause flag parsing used by both owner web and operator APK.
//   node scripts/test-maintenance.mjs
import assert from "node:assert/strict";
import { isMaintenanceEnabled, MAINTENANCE_KEY, MAINTENANCE_POLL_MS } from "../src/lib/maintenanceConfig.js";

assert.equal(MAINTENANCE_KEY, "maintenance");
assert.equal(MAINTENANCE_POLL_MS, 15_000);
assert.equal(isMaintenanceEnabled(null), false, "missing row means site is online");
assert.equal(isMaintenanceEnabled({}), false, "empty settings mean site is online");
assert.equal(isMaintenanceEnabled({ enabled: false }), false, "false means online");
assert.equal(isMaintenanceEnabled({ enabled: "true" }), false, "only boolean true pauses the site");
assert.equal(isMaintenanceEnabled({ enabled: true }), true, "true pauses the site");
console.log("ok  maintenance flag parsing for owner web and operator APK");
console.log("\nAll maintenance tests passed.");
