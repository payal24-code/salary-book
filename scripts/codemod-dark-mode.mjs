/**
 * One-off codemod: appends `dark:` counterparts to the hard-coded light-mode
 * Tailwind color utilities used across the app. It is idempotent — tokens that
 * already contain a `dark:` variant are left untouched — so it is safe to re-run.
 *
 * Usage: node scripts/codemod-dark-mode.mjs
 *
 * Tokens deliberately left alone: solid accent fills (bg-*-500/600/700),
 * white-on-accent text, light text shades already readable on dark (slate-300/400),
 * focus rings, gradients, and already-dark surfaces (bg-slate-800/900).
 */
import fs from "node:fs";
import path from "node:path";

// base light utility -> base dark utility (opacity suffix, if any, is preserved)
const MAP = {
  // Surfaces
  "bg-white": "bg-slate-900",
  "bg-slate-50": "bg-slate-950",
  "bg-slate-100": "bg-slate-800",
  "bg-slate-200": "bg-slate-700",
  // Tinted accent surfaces (badges, alerts, subtle panels)
  "bg-rose-50": "bg-rose-950",
  "bg-rose-100": "bg-rose-900",
  "bg-amber-50": "bg-amber-950",
  "bg-amber-100": "bg-amber-900",
  "bg-indigo-50": "bg-indigo-950",
  "bg-indigo-100": "bg-indigo-900",
  "bg-emerald-50": "bg-emerald-950",
  "bg-emerald-100": "bg-emerald-900",
  "bg-sky-50": "bg-sky-950",
  // Body text
  "text-slate-900": "text-slate-50",
  "text-slate-800": "text-slate-100",
  "text-slate-700": "text-slate-200",
  "text-slate-600": "text-slate-300",
  "text-slate-500": "text-slate-400",
  // Accent text
  "text-rose-700": "text-rose-300",
  "text-rose-600": "text-rose-400",
  "text-amber-900": "text-amber-200",
  "text-amber-800": "text-amber-300",
  "text-amber-700": "text-amber-300",
  "text-amber-600": "text-amber-400",
  "text-indigo-700": "text-indigo-300",
  "text-indigo-600": "text-indigo-400",
  "text-emerald-700": "text-emerald-300",
  "text-emerald-600": "text-emerald-400",
  "text-sky-600": "text-sky-400",
  // Borders / dividers
  "border-slate-50": "border-slate-800",
  "border-slate-100": "border-slate-800",
  "border-slate-200": "border-slate-700",
  "border-slate-300": "border-slate-600",
  "divide-slate-50": "divide-slate-800",
  "border-rose-100": "border-rose-900",
  "border-rose-200": "border-rose-800",
  "border-rose-300": "border-rose-700",
  "border-rose-400": "border-rose-600",
  "border-amber-100": "border-amber-900",
  "border-amber-200": "border-amber-800",
  "border-emerald-200": "border-emerald-800",
  "border-emerald-300": "border-emerald-700",
  "border-indigo-100": "border-indigo-900",
  "border-indigo-200": "border-indigo-800",
  "border-indigo-300": "border-indigo-700",
  "border-indigo-400": "border-indigo-600",
  "border-indigo-600": "border-indigo-400",
  "ring-indigo-100": "ring-indigo-900",
};

const UTILITY = "(?:bg|text|border|divide|ring|from|to|via|fill|stroke)";
const COLOR =
  "(?:slate|white|black|gray|zinc|neutral|indigo|emerald|rose|amber|sky|violet|blue|green|red|yellow|orange|purple|pink|teal|lime|cyan|fuchsia)";
// group 1: variant prefixes such as `hover:`, `dark:hover:`, `sm:`
// group 2: full utility (may include /opacity)
const TOKEN = new RegExp(`((?:[a-z-]+:)*)(${UTILITY}-${COLOR}(?:-[0-9]{2,3})?(?:\\/[0-9]+)?)`, "g");

function transform(source) {
  return source.replace(TOKEN, (whole, variants, utility) => {
    if (variants.includes("dark:")) return whole;
    const slash = utility.indexOf("/");
    const base = slash === -1 ? utility : utility.slice(0, slash);
    const opacity = slash === -1 ? "" : utility.slice(slash);
    const dark = MAP[base];
    if (!dark) return whole;
    return `${variants}${utility} dark:${variants}${dark}${opacity}`;
  });
}

const changed = [];
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(file);
    } else if (/\.jsx?$/.test(entry.name)) {
      const before = fs.readFileSync(file, "utf8");
      const after = transform(before);
      if (before !== after) {
        fs.writeFileSync(file, after);
        changed.push(file);
        console.log(`updated ${file}`);
      }
    }
  }
}
walk("src");
console.log(`\n${changed.length} file(s) updated.`);
