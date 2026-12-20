import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Operator APK configuration. This is a SECOND ENTRY POINT for the same
 * Supabase project — not a second app or database. The WebView only ever
 * loads the operator-only bundle (dist-operator).
 *
 * Native changes here (appId, appName, icons, plugins, permissions) require a
 * new signed APK. React/CSS/JS changes are delivered through our own OTA
 * endpoint on Supabase (see src/lib/ota.js and the app-updates Edge Function).
 */
const config: CapacitorConfig = {
  appId: "com.salarycalci.operator",
  appName: "Salary Calci Operator",
  webDir: "dist-operator",
  android: {
    allowMixedContent: false,
  },
  plugins: {
    CapacitorUpdater: {
      // We drive checks/downloads/apply from JS so we can authenticate the
      // operator, block during attendance writes, and verify the signature.
      autoUpdate: "off",
      // Never phone home to a third-party OTA/stats service. The JS client
      // calls our own signed Supabase endpoint; no vendor account is needed.
      statsUrl: "",
      appReadyTimeout: 10000,
      responseTimeout: 20,
      autoDeleteFailed: true,
      autoDeletePrevious: true,
      resetWhenUpdate: true,
      httpsOnly: true,
      periodCheckDelay: 600,
    },
    StatusBar: {
      overlaysWebView: false,
      backgroundColor: "#4F46E5",
      style: "DARK",
    },
  },
};

export default config;
