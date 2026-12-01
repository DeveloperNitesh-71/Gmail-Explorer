import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const KEY_LENGTH_BYTES = 32;

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  tag: string;
  keyVersion: number;
}

function parseHexKey(hexKey: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new Error("Encryption key must be a 64-character hex string (32 bytes).");
  }
  const key = Buffer.from(hexKey, "hex");
  if (key.length !== KEY_LENGTH_BYTES) {
    throw new Error("Encryption key must decode to 32 bytes.");
  }
  return key;
}

function resolveEncryptionKey(explicitHexKey?: string): Buffer {
  const keyHex = explicitHexKey ?? process.env.TOKEN_ENCRYPTION_KEY;
  if (!keyHex) {
    throw new Error("TOKEN_ENCRYPTION_KEY is not configured.");
  }
  return parseHexKey(keyHex);
}

/**
 * Encrypts sensitive strings (e.g., Google OAuth refresh tokens or PKCE verifiers)
 * using AES-256-GCM with optional Additional Authenticated Data (AAD) context binding.
 */
export function encryptSecret(
  plaintext: string,
  options?: { aad?: string; hexKey?: string; keyVersion?: number }
): EncryptedPayload {
  if (!plaintext) {
    throw new Error("Cannot encrypt an empty secret.");
  }

  const key = resolveEncryptionKey(options?.hexKey);
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  if (options?.aad) {
    cipher.setAAD(Buffer.from(options.aad, "utf8"));
  }

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    keyVersion: options?.keyVersion ?? 1,
  };
}

/**
 * Decrypts an AES-256-GCM payload and verifies its authentication tag and AAD.
 */
export function decryptSecret(
  payload: Pick<EncryptedPayload, "ciphertext" | "iv" | "tag">,
  options?: { aad?: string; hexKey?: string }
): string {
  const key = resolveEncryptionKey(options?.hexKey);
  const iv = Buffer.from(payload.iv, "base64");
  const tag = Buffer.from(payload.tag, "base64");
  const ciphertext = Buffer.from(payload.ciphertext, "base64");

  if (iv.length !== IV_LENGTH_BYTES) {
    throw new Error("Invalid IV length for AES-256-GCM decryption.");
  }

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  if (options?.aad) {
    decipher.setAAD(Buffer.from(options.aad, "utf8"));
  }
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}

/**
 * Computes a deterministic SHA-256 hex digest (used for OAuth state lookup hashes).
 */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}
