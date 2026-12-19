// Public half of the ECDSA P-256 key used to sign OTA bundles. The private key
// (.keys/ota-private.pem) NEVER ships in the app; regenerate both with
// `node scripts/generate-ota-keys.mjs` and update this constant together.
export const OTA_PUBLIC_KEY_SPKI_BASE64 =
  "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEu94wR9NxYtbUTp97CoSBwXmLzoHiONjsyR3RBHctPNgAI1sxOuQjbaG2Ds1QnxtLsByaNyB9N02ZsIbGSjxtyQ==";
