import { useEffect, useMemo, useState } from "react";
import { ThemeContext, THEME_KEY, THEME_MODES, systemPrefersDark } from "./theme";
import { applySystemUi, isNative } from "./nativeBridge";

function readStoredMode() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return THEME_MODES.includes(value) ? value : "system";
  } catch {
    return "system";
  }
}

/**
 * Keeps one source of truth for the active theme. The default is "system":
 * the OS/browser preference is followed live, and an optional manual override
 * (System / Light / Dark) is remembered in localStorage. The resolved theme is
 * written to <html class="dark"> and to the CSS `color-scheme` property so
 * native controls, scrollbars and the Android status bar follow along.
 */
export default function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(readStoredMode);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event) => setSystemDark(event.matches);
    if (query.addEventListener) query.addEventListener("change", onChange);
    else query.addListener(onChange);
    return () => {
      if (query.removeEventListener) query.removeEventListener("change", onChange);
      else query.removeListener(onChange);
    };
  }, []);

  const resolved = mode === "system" ? (systemDark ? "dark" : "light") : mode;

  useEffect(() => {
    const root = document.documentElement;
    // Android 15 edge-to-edge can place the status bar over the top of the
    // WebView even with setOverlaysWebView(false). CSS reserves the safe area.
    if (isNative()) root.classList.add("cap-native");
    root.classList.toggle("dark", resolved === "dark");
    root.style.colorScheme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", resolved === "dark" ? "#020617" : "#ffffff");
    // In the APK, keep the Android status bar in sync with the theme.
    // applySystemUi is a no-op on the web and load native plugins lazily.
    applySystemUi(resolved).catch(() => {});
  }, [resolved]);

  const setMode = (next) => {
    const value = THEME_MODES.includes(next) ? next : "system";
    setModeState(value);
    try {
      localStorage.setItem(THEME_KEY, value);
    } catch {
      // Storage may be unavailable (private mode); the in-memory theme still works.
    }
  };

  const value = useMemo(() => ({ mode, resolved, setMode }), [mode, resolved]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
