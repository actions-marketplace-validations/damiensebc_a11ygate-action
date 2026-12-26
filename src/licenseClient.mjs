/**
 * A11yGate License Key Generator & Validator (Zero-Dependency ESM).
 * Uses the exact same FNV-1a checksum algorithm as api-worker/src/licenseVerifier.mjs.
 */

export const AGATE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const AGATE_DEFAULT_VERIFY_URL =
  "https://regcalc-compliance-api.damiensebc.workers.dev/v1/license/verify";
export const FREE_FILE_LIMIT = 25;

function computeChecksum(tierUpper, token) {
  const payload = `AGATE|${tierUpper}|${token}|WCAG22EAA`;
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  let out = "";
  let h = hash;
  for (let j = 0; j < 4; j++) {
    out += AGATE_ALPHABET.charAt(h % AGATE_ALPHABET.length);
    h = Math.floor(h / AGATE_ALPHABET.length) ^ ((hash >>> (j * 4)) & 0xff);
  }
  return out;
}

export function generateA11yGateKey(tier, token) {
  const tierUpper = String(tier || "").trim().toUpperCase();
  if (tierUpper !== "SOLO" && tierUpper !== "AGENCY") {
    throw new Error(`Invalid tier "${tier}". Expected "solo" or "agency".`);
  }
  const tokenUpper = String(token || "").trim().toUpperCase();
  if (!/^[A-Z2-9]{4}$/.test(tokenUpper)) {
    throw new Error(`Token must be 4 characters from ${AGATE_ALPHABET}.`);
  }
  return `AGATE-${tierUpper}-${tokenUpper}-${computeChecksum(tierUpper, tokenUpper)}`;
}

export function validateA11yGateKeyOffline(rawKey) {
  const cleaned = String(rawKey || "").trim().toUpperCase();
  if (!cleaned) {
    return { valid: false, tier: "free", error: "No license key provided.", source: "free" };
  }
  const match = /^AGATE-(SOLO|AGENCY)-([A-Z2-9]{4})-([A-Z2-9]{4})$/.exec(cleaned);
  if (!match) {
    return {
      valid: false,
      tier: "free",
      error: "Key must match AGATE-SOLO-XXXX-CCCC or AGATE-AGENCY-XXXX-CCCC.",
      source: "checksum",
    };
  }
  const [, tierUpper, token, given] = match;
  if (given !== computeChecksum(tierUpper, token)) {
    return {
      valid: false,
      tier: "free",
      error: "License key checksum mismatch. Check for typos.",
      source: "checksum",
    };
  }
  return {
    valid: true,
    tier: tierUpper.toLowerCase(),
    key: cleaned,
    source: "checksum",
  };
}

export async function verifyA11yGateLicense(
  rawKey,
  { endpointUrl = AGATE_DEFAULT_VERIFY_URL, fetchImpl = globalThis.fetch } = {}
) {
  const offline = validateA11yGateKeyOffline(rawKey);
  if (!offline.valid) return offline;

  if (!endpointUrl || typeof fetchImpl !== "function") {
    return offline;
  }

  try {
    const res = await fetchImpl(endpointUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseKey: offline.key, product: "a11ygate" }),
    });
    if (!res.ok) {
      return offline;
    }
    const data = await res.json();
    if (data && typeof data.valid === "boolean") {
      return {
        valid: data.valid,
        tier: data.valid ? data.tier || offline.tier : "free",
        key: offline.key,
        error: data.error || "",
        source: data.source || "remote",
      };
    }
    return offline;
  } catch {
    // Graceful offline fallback using verified FNV-1a checksum
    return offline;
  }
}
