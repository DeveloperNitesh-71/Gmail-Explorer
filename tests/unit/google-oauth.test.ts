import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  GOOGLE_OAUTH_SCOPES,
  buildGoogleAuthorizationUrl,
  generateOAuthState,
  generatePkcePair,
  resolveGoogleRedirectUri,
  signOAuthBindingCookie,
  verifyOAuthBindingCookie,
} from "@/lib/google/oauth";
import {
  buildTokenAad,
  isTokenExpiringSoon,
} from "@/lib/google/token-manager";

const TEST_STATE_SECRET =
  "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";

describe("Google OAuth 2.0 PKCE & State Security", () => {
  it("generates RFC 7636 S256 PKCE code_verifier and code_challenge", () => {
    const { codeVerifier, codeChallenge } = generatePkcePair();
    expect(codeVerifier.length).toBeGreaterThanOrEqual(43);

    const expectedChallenge = createHash("sha256")
      .update(codeVerifier, "ascii")
      .digest("base64url");
    expect(codeChallenge).toBe(expectedChallenge);
  });

  it("binds OAuth state cookie to userId and rejects tampered cookies or wrong user", () => {
    const state = generateOAuthState();
    const userId = "user-uuid-123";
    const cookie = signOAuthBindingCookie(state, userId, TEST_STATE_SECRET);

    expect(
      verifyOAuthBindingCookie(cookie, state, userId, TEST_STATE_SECRET)
    ).toBe(true);
    expect(
      verifyOAuthBindingCookie(cookie, state, "other-user", TEST_STATE_SECRET)
    ).toBe(false);
    expect(
      verifyOAuthBindingCookie(cookie, `${state}x`, userId, TEST_STATE_SECRET)
    ).toBe(false);
    expect(
      verifyOAuthBindingCookie(undefined, state, userId, TEST_STATE_SECRET)
    ).toBe(false);
  });

  it("constructs authorization URL with offline access, consent, PKCE S256, and required scopes", () => {
    const url = new URL(
      buildGoogleAuthorizationUrl({
        clientId: "test-client-id.apps.googleusercontent.com",
        redirectUri: "http://localhost:3000/api/google/callback",
        state: "state-123",
        codeChallenge: "challenge-abc",
        loginHint: "alice@gmail.com",
      })
    );

    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("include_granted_scopes")).toBe("true");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-abc");
    expect(url.searchParams.get("login_hint")).toBe("alice@gmail.com");

    const scopes = (url.searchParams.get("scope") ?? "").split(" ");
    for (const requiredScope of GOOGLE_OAUTH_SCOPES) {
      expect(scopes).toContain(requiredScope);
    }
  });

  it("resolves dynamic Google redirect URI for localhost and live forwarded hosts", () => {
    const localReq = new Request("http://localhost:3000/api/google/connect", {
      headers: { host: "localhost:3000" },
    });
    expect(
      resolveGoogleRedirectUri(
        localReq,
        "http://localhost:3000/api/google/callback"
      )
    ).toBe("http://localhost:3000/api/google/callback");

    const liveReq = new Request("http://internal/api/google/connect", {
      headers: {
        "x-forwarded-host": "gmail-explorer.vercel.app",
        "x-forwarded-proto": "https",
      },
    });
    expect(
      resolveGoogleRedirectUri(
        liveReq,
        "http://localhost:3000/api/google/callback"
      )
    ).toBe("https://gmail-explorer.vercel.app/api/google/callback");
  });
});

describe("Google Token Lifecycle Helpers", () => {
  it("computes deterministic AAD context and detects expiring access tokens", () => {
    expect(buildTokenAad("user-1", "google-sub-99")).toBe("user-1:google-sub-99");

    const now = Date.parse("2026-12-01T12:00:00Z");
    expect(isTokenExpiringSoon(null, now)).toBe(true);
    expect(isTokenExpiringSoon("2026-12-01T12:03:00Z", now)).toBe(true); // within 5 min buffer
    expect(isTokenExpiringSoon("2026-12-01T12:20:00Z", now)).toBe(false);
  });
});
