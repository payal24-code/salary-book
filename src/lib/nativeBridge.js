/**
 * Thin bridge to Capacitor native plugins. Everything is imported lazily and
 * only when running inside the APK, so the plain web build never loads native
 * code (and never fails on desktop browsers).
 */

export function isNative() {
  if (typeof window === "undefined") return false;
  const cap = window.Capacitor;
  return !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
}

export async function getUpdater() {
  const { CapacitorUpdater } = await import("@capgo/capacitor-updater");
  return CapacitorUpdater;
}

export async function isOnline() {
  if (!isNative()) return typeof navigator === "undefined" || navigator.onLine !== false;
  const { Network } = await import("@capacitor/network");
  const status = await Network.getStatus();
  return status.connected;
}

/** Match the Android status bar to the resolved Light/Dark theme. */
export async function applySystemUi(resolved) {
  if (!isNative()) return;
  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    // Do not overlay the WebView: the phone's status bar (time/battery)
    // must sit above the app content, not on top of it.
    await StatusBar.setOverlaysWebView({ overlay: false });
    // Style.DARK = dark icons for a light background; Style.LIGHT = light
    // icons for a dark background.
    await StatusBar.setStyle({ style: resolved === "dark" ? Style.LIGHT : Style.DARK });
    await StatusBar.setBackgroundColor({ color: resolved === "dark" ? "#020617" : "#4F46E5" });
  } catch (error) {
    console.warn("StatusBar update failed", error);
  }
}
