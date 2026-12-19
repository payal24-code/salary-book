/**
 * Publish an operator web bundle as a self-hosted OTA update.
 *
 *   npm run build:operator
 *   SUPABASE_URL=https://... SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/publish-operator-update.mjs 1.0.7 --notes "Fix calendar labels"
 *
 * Options: --notes "text"  --mandatory  --min-native-build N  --channel production
 *
 * The private signing key comes from .keys/ota-private.pem (or the
 * OTA_SIGNING_KEY env var). It never leaves your machine. Requires `zip`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash, createPrivateKey, sign } from "node:crypto";

const [, , rawVersion, ...flags] = process.argv;
if (!rawVersion || !/^\d+\.\d+\.\d+$/.test(rawVersion)) {
  console.error("Usage: node scripts/publish-operator-update.mjs <major.minor.patch> [--notes ...] [--mandatory] [--min-native-build N] [--channel name]");
  process.exit(1);
}

function flag(name, fallback = null) {
  const index = flags.indexOf(`--${name}`);
  if (index === -1) return fallback;
  return flags[index + 1] ?? fallback;
}

const version = rawVersion;
const notes = flag("notes", "");
const mandatory = flags.includes("--mandatory");
const minNativeBuild = Number(flag("min-native-build", "1"));
const channel = flag("channel", "production");
const bundlePath = `${channel}/${version}/bundle.zip`;

const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.");
  process.exit(1);
}

const dist = path.resolve("dist-operator");
if (!fs.existsSync(path.join(dist, "index.html"))) {
  console.error("dist-operator/index.html is missing. Run `npm run build:operator` first.");
  process.exit(1);
}

const privatePem = process.env.OTA_SIGNING_KEY
  || (fs.existsSync(".keys/ota-private.pem") ? fs.readFileSync(".keys/ota-private.pem", "utf8") : null);
if (!privatePem) {
  console.error("No signing key. Run `node scripts/generate-ota-keys.mjs` first.");
  process.exit(1);
}

// 1. Zip the built web bundle.
const tmp = path.join(os.tmpdir(), `salary-calci-operator-${version}-${Date.now()}.zip`);
execFileSync("zip", ["-qr", tmp, ".", "-x", "*.DS_Store"], { cwd: dist, stdio: "inherit" });
const zip = fs.readFileSync(tmp);
fs.unlinkSync(tmp);

// 2. Checksum + detached signature over the checksum text. WebCrypto
// (crypto.subtle.verify in the app) expects a raw IEEE P-1363 signature, NOT
// Node's default DER encoding — using DER here makes every update fail.
const checksum = createHash("sha256").update(zip).digest("hex");
const signature = sign(
  "sha256",
  Buffer.from(checksum),
  { key: createPrivateKey(privatePem), dsaEncoding: "ieee-p1363" },
).toString("base64");
console.log(`Bundle ${version}: ${(zip.length / 1024).toFixed(1)} KB, sha256 ${checksum}`);

const headers = {
  Authorization: `Bearer ${serviceKey}`,
  apikey: serviceKey,
};

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${options.method} ${url} failed: ${response.status} ${await response.text()}`);
  return response;
}

// 3. Upload to the private Storage bucket (upsert so retries are safe).
await request(`${supabaseUrl}/storage/v1/object/operator-app-updates/${bundlePath}`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/zip", "x-upsert": "true" },
  body: zip,
});

// 4. Deactivate the previous bundle for this channel, then activate this one.
await request(`${supabaseUrl}/rest/v1/app_updates?channel=eq.${encodeURIComponent(channel)}&active=eq.true`, {
  method: "PATCH",
  headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
  body: JSON.stringify({ active: false }),
});

const created = await request(`${supabaseUrl}/rest/v1/app_updates`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json", Prefer: "return=representation" },
  body: JSON.stringify({
    version,
    channel,
    min_native_build: minNativeBuild,
    bundle_path: bundlePath,
    sha256: checksum,
    signature,
    notes,
    mandatory,
    active: true,
  }),
});
const rows = await created.json();
console.log(`Published ${version} to channel "${channel}" (row ${rows?.[0]?.id || "unknown"}).`);
console.log("Operators will pick it up on next launch / within 15 minutes. No APK reinstall needed.");
