/**
 * Generate the ECDSA P-256 keypair used to sign/verify OTA bundles.
 *   node scripts/generate-ota-keys.mjs
 *
 * The private key is written to .keys/ota-private.pem (gitignored, mode 600).
 * Copy the printed public key into src/lib/otaPublicKey.js and redeploy the APK
 * (the public key is native-bundled when it first ships).
 */
import fs from "node:fs";
import path from "node:path";
import { generateKeyPairSync } from "node:crypto";

const privatePath = path.resolve(".keys/ota-private.pem");
if (fs.existsSync(privatePath)) {
  console.error(`Refusing to overwrite ${privatePath}. Move it aside first if you really want new keys.`);
  process.exit(1);
}

const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
fs.mkdirSync(path.dirname(privatePath), { recursive: true, mode: 0o700 });
fs.writeFileSync(privatePath, privateKey.export({ type: "pkcs8", format: "pem" }) + "\n", { mode: 0o600 });
fs.writeFileSync(
  path.resolve(".keys/ota-public-spki.b64"),
  publicKey.export({ type: "spki", format: "der" }).toString("base64") + "\n",
);

console.log("Private key: .keys/ota-private.pem (keep this SECRET and back it up)\n");
console.log("Public key SPKI (base64) — paste into src/lib/otaPublicKey.js:");
console.log(publicKey.export({ type: "spki", format: "der" }).toString("base64"));
