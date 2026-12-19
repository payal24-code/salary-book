/**
 * Guards the one thing that silently breaks every OTA update: a mismatch
 * between the signing key and the public key compiled into the app, or a DER
 * signature that WebCrypto cannot verify.
 *
 *   node scripts/test-ota-signature.mjs
 *
 * Skips with a clear message on machines without the private key (which is
 * intentionally gitignored).
 */
import fs from "node:fs";
import { createPrivateKey, sign, webcrypto } from "node:crypto";

const privatePath = ".keys/ota-private.pem";
if (!fs.existsSync(privatePath)) {
  console.log("SKIP  no .keys/ota-private.pem — OTA signature test needs the local signing key");
  process.exit(0);
}

const { OTA_PUBLIC_KEY_SPKI_BASE64 } = await import("../src/lib/otaPublicKey.js");
const privateKey = createPrivateKey(fs.readFileSync(privatePath, "utf8"));
const checksum = "a".repeat(64); // shape of a real SHA-256 hex digest
const data = new TextEncoder().encode(checksum);

const signature = sign(
  "sha256",
  Buffer.from(checksum),
  { key: privateKey, dsaEncoding: "ieee-p1363" },
);

const spki = Uint8Array.from(Buffer.from(OTA_PUBLIC_KEY_SPKI_BASE64, "base64"));
const publicKey = await webcrypto.subtle.importKey(
  "spki",
  spki,
  { name: "ECDSA", namedCurve: "P-256" },
  false,
  ["verify"],
);

const valid = await webcrypto.subtle.verify(
  { name: "ECDSA", hash: "SHA-256" },
  publicKey,
  signature,
  data,
);
if (!valid) {
  console.error("FAIL  embedded public key does not match .keys/ota-private.pem (or signature encoding is wrong)");
  process.exit(1);
}
console.log("ok  embedded OTA public key verifies a signature from the local private key");

const tampered = new TextEncoder().encode("b".repeat(64));
const validForOtherData = await webcrypto.subtle.verify(
  { name: "ECDSA", hash: "SHA-256" },
  publicKey,
  signature,
  tampered,
);
if (validForOtherData) {
  console.error("FAIL  signature verified for a different checksum");
  process.exit(1);
}
console.log("ok  signature does not verify for a different checksum");
console.log("\nOTA signature tests passed.");
