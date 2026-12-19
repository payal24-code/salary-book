import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const OUT_DIR = "dist-operator";

/**
 * Operator-only build. It emits the same React bundle as the owner app but
 * starts at operator.html (which never imports the owner shell). Capacitor
 * always loads `index.html` from webDir, so a copy of the built operator HTML
 * is emitted as index.html too. Relative asset paths (`base: "./"`) make the
 * same output work from a file:// WebView, a static host, and an OTA bundle.
 */
export default defineConfig({
  plugins: [
    react(),
    {
      name: "operator-entry-as-index",
      closeBundle() {
        const source = path.resolve(OUT_DIR, "operator.html");
        const target = path.resolve(OUT_DIR, "index.html");
        if (fs.existsSync(source)) fs.copyFileSync(source, target);
      },
    },
  ],
  base: "./",
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve("operator.html"),
    },
  },
});
