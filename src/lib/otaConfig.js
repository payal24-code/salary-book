export const OTA_FUNCTION = "app-updates";
export const OTA_CHANNEL = "production";

// Keep this in sync with versionCode in android/app/build.gradle. Bump BOTH
// when releasing a new signed APK. It is sent to the update endpoint so a
// bundle that requires a newer native build is never installed on an old APK.
export const NATIVE_BUILD = 1;

// Checks happen on launch, on resume, and every 15 minutes while open.
export const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
