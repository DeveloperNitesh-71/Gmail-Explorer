import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, sha256Hex } from "@/lib/security/encryption";
import { generateApiKey, hashApiKey, verifyApiKey } from "@/lib/security/api-key";
import { verifySameOrigin } from "@/lib/security/csrf";
import { getPublicEnv, getServerEnv } from "@/lib/env";

const TEST_HEX_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ALT_HEX_KEY =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

describe("AES-256-GCM Token Encryption", () => {
  it("encrypts and decrypts refresh tokens with AAD binding", () => {
    const refreshToken = "1//0gExampleGoogleRefreshToken_987654321";
    const encrypted = encryptSecret(refreshToken, {
      aad: "user-123:google-sub-456",
      hexKey: TEST_HEX_KEY,
    });

    expect(encrypted.ciphertext).not.toContain(refreshToken);
    expect(encrypted.keyVersion).toBe(1);

    const decrypted = decryptSecret(encrypted, {
      aad: "user-123:google-sub-456",
      hexKey: TEST_HEX_KEY,
    });
    expect(decrypted).toBe(refreshToken);
  });

  it("rejects decryption when AAD context or auth tag is tampered", () => {
    const encrypted = encryptSecret("secret-token", {
      aad: "user-A",
      hexKey: TEST_HEX_KEY,
    });

    expect(() =>
      decryptSecret(encrypted, { aad: "user-B", hexKey: TEST_HEX_KEY })
    ).toThrow();

    expect(() =>
      decryptSecret(encrypted, { aad: "user-A", hexKey: ALT_HEX_KEY })
    ).toThrow();

    const tamperedTag = Buffer.from(encrypted.tag, "base64");
    tamperedTag[0] ^= 0xff;
    expect(() =>
      decryptSecret(
        { ...encrypted, tag: tamperedTag.toString("base64") },
        { aad: "user-A", hexKey: TEST_HEX_KEY }
      )
    ).toThrow();
  });

  it("produces deterministic SHA-256 hex digests", () => {
    const digest = sha256Hex("oauth-state-value");
    expect(digest).toHaveLength(64);
    expect(digest).toBe(sha256Hex("oauth-state-value"));
  });
});

describe("API Key Generation & HMAC Verification", () => {
  it("generates prefixed API keys and verifies HMAC hashes in constant time", () => {
    const { rawKey, keyPrefix, keyHash } = generateApiKey(TEST_HEX_KEY);

    expect(rawKey.startsWith("uce_live_")).toBe(true);
    expect(rawKey.startsWith(keyPrefix)).toBe(true);
    expect(keyHash).toHaveLength(64);
    expect(keyHash).toBe(hashApiKey(rawKey, TEST_HEX_KEY));

    expect(verifyApiKey(rawKey, keyHash, TEST_HEX_KEY)).toBe(true);
    expect(verifyApiKey(`${rawKey}x`, keyHash, TEST_HEX_KEY)).toBe(false);
    expect(verifyApiKey(rawKey, keyHash, ALT_HEX_KEY)).toBe(false);
    expect(verifyApiKey("invalid-key", keyHash, TEST_HEX_KEY)).toBe(false);
  });
});

describe("CSRF Origin Verification", () => {
  it("accepts matching origin and host and rejects cross-origin requests", () => {
    const sameOriginReq = new Request("https://app.example.com/api/keys", {
      method: "POST",
      headers: {
        origin: "https://app.example.com",
        host: "app.example.com",
      },
    });
    expect(verifySameOrigin(sameOriginReq)).toBe(true);

    const crossOriginReq = new Request("https://app.example.com/api/keys", {
      method: "POST",
      headers: {
        origin: "https://evil.example.net",
        host: "app.example.com",
      },
    });
    expect(verifySameOrigin(crossOriginReq)).toBe(false);

    const missingOriginReq = new Request("https://app.example.com/api/keys", {
      method: "POST",
      headers: {
        host: "app.example.com",
      },
    });
    expect(verifySameOrigin(missingOriginReq)).toBe(false);
  });
});

describe("Environment Validation", () => {
  it("validates required public and server env variables strictly", () => {
    const validEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "test",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-with-sufficient-length",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key-with-sufficient-length",
      GOOGLE_CLIENT_ID: "1234567890.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "GOCSPX-secret-value",
      GOOGLE_REDIRECT_URI: "http://localhost:3000/api/google/callback",
      TOKEN_ENCRYPTION_KEY: TEST_HEX_KEY,
      API_KEY_HMAC_SECRET: TEST_HEX_KEY,
      OAUTH_STATE_SECRET: TEST_HEX_KEY,
      WORKER_CRON_SECRET: "worker-secret-123456",
    };

    expect(getPublicEnv(validEnv).NEXT_PUBLIC_SUPABASE_URL).toBe(
      "https://demo.supabase.co"
    );
    expect(getServerEnv(validEnv).TOKEN_ENCRYPTION_KEY).toBe(TEST_HEX_KEY);

    expect(() =>
      getServerEnv({ ...validEnv, TOKEN_ENCRYPTION_KEY: "short-key" })
    ).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });
});
