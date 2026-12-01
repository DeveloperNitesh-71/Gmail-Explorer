import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const KEY_PREFIX = "uce_live_";

export interface GeneratedApiKey {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
}

function resolveHmacSecret(explicitSecret?: string): Buffer {
  const secretHex = explicitSecret ?? process.env.API_KEY_HMAC_SECRET;
  if (!secretHex || !/^[0-9a-fA-F]{64}$/.test(secretHex)) {
    throw new Error("API_KEY_HMAC_SECRET must be a 64-character hex string.");
  }
  return Buffer.from(secretHex, "hex");
}

/**
 * Generates a high-entropy developer API key, its non-secret display prefix,
 * and its HMAC-SHA256 hash for storage. The rawKey is returned only once at creation.
 */
export function generateApiKey(explicitSecret?: string): GeneratedApiKey {
  const randomPart = randomBytes(32).toString("base64url");
  const rawKey = `${KEY_PREFIX}${randomPart}`;
  const keyPrefix = rawKey.slice(0, 17); // e.g., uce_live_xxxxxxxx
  const keyHash = hashApiKey(rawKey, explicitSecret);

  return { rawKey, keyPrefix, keyHash };
}

/**
 * Computes the HMAC-SHA256 hex digest of an API key.
 */
export function hashApiKey(rawKey: string, explicitSecret?: string): string {
  if (!rawKey.startsWith(KEY_PREFIX) || rawKey.length < 24) {
    throw new Error("Invalid API key format.");
  }
  const secret = resolveHmacSecret(explicitSecret);
  return createHmac("sha256", secret).update(rawKey, "utf8").digest("hex");
}

/**
 * Verifies an incoming bearer API key against a stored HMAC-SHA256 hash
 * in constant time to prevent timing side-channel attacks.
 */
export function verifyApiKey(
  rawKey: string,
  storedHash: string,
  explicitSecret?: string
): boolean {
  try {
    const computed = hashApiKey(rawKey, explicitSecret);
    const computedBuf = Buffer.from(computed, "hex");
    const storedBuf = Buffer.from(storedHash, "hex");

    if (computedBuf.length !== storedBuf.length) {
      return false;
    }
    return timingSafeEqual(computedBuf, storedBuf);
  } catch {
    return false;
  }
}
