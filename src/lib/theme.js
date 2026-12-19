import { createContext, useContext } from "react";

export const THEME_KEY = "salary-calci-theme";
export const THEME_MODES = ["system", "light", "dark"];

export const ThemeContext = createContext({
  mode: "system",
  resolved: "light",
  setMode: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function systemPrefersDark() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}
