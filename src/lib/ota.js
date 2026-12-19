import { supabase } from "./supabaseClient";
import { OTA_PUBLIC_KEY_SPKI_BASE64 } from "./otaPublicKey";
import { OTA_FUNCTION, OTA_CHANNEL, NATIVE_BUILD, UPDATE_CHECK_INTERVAL_MS } from "./otaConfig";
import { getUpdater, isNative, isOnline } from "./nativeBridge";
import { hasPendingOperations } from "./operationGuard";

let checking = false;
let cleanup = null;
const stateListeners = new Set();
const progressListeners = new Set();
let state = { status: "idle", percent: 0, message: "", version: "" };

function setState(patch) {
  state = { ...state, ...patch };
  stateListeners.forEach((listener) => listener(state));
}

export function onOtaState(listener) {
  stateListeners.add(listener);
  listener(state);
  return () => stateListeners.delete(listener);
}

export function onOtaProgress(listener) {
  progressListeners.add(listener);
  return () => progressListeners.delete(listener);
}

function base64ToBytes(value) {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Verify the ECDSA P-256 signature over the SHA-256 hex string. This fails
 * closed: an unsigned or badly signed bundle is never installed. The updater
 * plugin independently re-checks the SHA-256 of the downloaded zip.
 */
async function verifySignature(checksum, signature) {
  if (!/^[0-9a-f]{64}$/.test(checksum) || !signature) return false;
  try {
    const key = await crypto.subtle.importKey(
      "spki",
      base64ToBytes(OTA_PUBLIC_KEY_SPKI_BASE64),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      base64ToBytes(signature),
      new TextEncoder().encode(checksum),
    );
  } catch (error) {
    console.error("OTA signature verification failed", error);
    return false;
  }
}

/** Check the signed endpoint, download a compatible bundle, and stage it. */
export async function checkForUpdate({ manual = false } = {}) {
  if (!isNative() || checking) return;
  if (hasPendingOperations()) {
    setState({ status: "deferred", message: "Update deferred until your current entry is saved." });
    return;
  }
  if (!(await isOnline())) {
    setState({ status: "offline", message: "Offline — update check skipped." });
    return;
  }

  checking = true;
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    if (!session) return; // signed out: no authenticated update check

    // Read the URL/key from the Supabase client itself. Using
    // import.meta.env.VITE_* here lets the bundler statically remove the whole
    // update path when a build happens without a .env file.
    const base = supabase.supabaseUrl;
    const key = supabase.supabaseKey;
    if (!base || !key) return;

    const response = await fetch(`${base}/functions/v1/${OTA_FUNCTION}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        apikey: key,
      },
      body: JSON.stringify({
        version: state.version || null,
        nativeBuild: NATIVE_BUILD,
        channel: OTA_CHANNEL,
        platform: "android",
      }),
    });

    if (response.status === 204) return;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return; // not an operator / logged out
      throw new Error(payload.error || `Update check failed (${response.status}).`);
    }
    if (!payload.update) {
      if (manual) setState({ status: "current", message: "You are up to date." });
      return;
    }
    if (!(await verifySignature(payload.checksum, payload.signature))) {
      setState({ status: "error", message: "Update rejected: integrity check failed." });
      return;
    }

    const updater = await getUpdater();

    // Don't re-download the same bundle on every launch once it is installed
    // (or already staged). This keeps repeat checks cheap and offline-safe.
    const bundles = (await updater.list()).bundles || [];
    const existing = bundles.find(
      (item) => item.version === payload.version && (item.status === "success" || item.status === "pending"),
    );
    if (existing) {
      if (existing.status === "success") {
        if (manual) setState({ status: "current", message: "You are up to date." });
        return;
      }
      await updater.next({ id: existing.id });
      setState({
        status: "ready",
        percent: 100,
        message: payload.notes || "Update ready — it will apply the next time you open the app.",
      });
      return;
    }

    setState({ status: "downloading", percent: 0, version: payload.version, message: "Downloading update…" });
    const bundle = await updater.download({
      url: payload.url,
      version: payload.version,
      checksum: payload.checksum,
    });

    // `next()` only stages the bundle; it is applied on the next natural app
    // launch, never in the middle of an attendance operation. Mandatory
    // updates may apply immediately once we know nothing is in flight.
    if (payload.mandatory && !hasPendingOperations()) {
      setState({ status: "applying", percent: 100, message: "Restarting with the update…" });
      await updater.set({ id: bundle.id });
    } else {
      await updater.next({ id: bundle.id });
      setState({
        status: "ready",
        percent: 100,
        message: payload.notes || "Update ready — it will apply the next time you open the app.",
      });
    }
  } catch (error) {
    console.error("OTA update failed", error);
    setState({ status: "error", message: error.message || "Could not install the update." });
  } finally {
    checking = false;
  }
}

/** Apply an already-staged bundle now, but only when no write is in flight. */
export async function applyStagedUpdate() {
  if (!isNative() || hasPendingOperations()) return false;
  const updater = await getUpdater();
  const next = await updater.getNextBundle();
  if (!next) return false;
  await updater.set({ id: next.id });
  return true;
}

/**
 * Call once at app start. `notifyAppReady()` arms native rollback: if the new
 * bundle crashes before this call, the plugin restores the last good bundle.
 */
export function bootstrapOta() {
  if (!isNative() || cleanup) return () => {};

  // StrictMode may mount/unmount immediately; don't leave listeners behind if
  // the async bootstrap finishes after the cleanup function has already run.
  let disposed = false;
  (async () => {
    try {
      const updater = await getUpdater();
      await updater.notifyAppReady();
      const downloadHandle = await updater.addListener("download", (event) => {
        const percent = Number(event?.percent) || 0;
        progressListeners.forEach((listener) => listener(percent));
        setState({ status: "downloading", percent });
      });
      const failedHandle = await updater.addListener("downloadFailed", () => {
        setState({ status: "error", message: "Download failed. You can keep using the app." });
      });
      const remove = () => Promise.all([downloadHandle.remove(), failedHandle.remove()]);
      if (disposed) await remove();
      else cleanup = remove;
    } catch (error) {
      console.error("OTA bootstrap failed", error);
    }
  })();

  checkForUpdate();
  const timer = setInterval(() => checkForUpdate(), UPDATE_CHECK_INTERVAL_MS);
  const onVisible = () => { if (document.visibilityState === "visible") checkForUpdate(); };
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    disposed = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
    if (cleanup) cleanup();
    cleanup = null;
  };
}
