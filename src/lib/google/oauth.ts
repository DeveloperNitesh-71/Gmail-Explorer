import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const GOOGLE_OAUTH_SCOPES = [
  "openid",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/photospicker.mediaitems.readonly",
] as const;

export const OAUTH_BINDING_COOKIE = "uce_oauth_binding";

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
}

export interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type: string;
  id_token?: string;
}

export interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REDIRECT_URI &&
      !process.env.GOOGLE_CLIENT_ID.includes("your-") &&
      !process.env.GOOGLE_CLIENT_SECRET.includes("your-")
  );
}

/**
 * Generates a high-entropy PKCE code_verifier and S256 code_challenge (RFC 7636).
 */
export function generatePkcePair(): PkcePair {
  const codeVerifier = randomBytes(48).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

/**
 * Generates an unpredictable OAuth CSRF state token.
 */
export function generateOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

function getOAuthStateSecret(explicitSecret?: string): Buffer {
  const hex = explicitSecret ?? process.env.OAUTH_STATE_SECRET;
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error("OAUTH_STATE_SECRET must be a 64-character hex string.");
  }
  return Buffer.from(hex, "hex");
}

/**
 * Signs an OAuth state + userId binding for the HTTP-only cookie so callbacks
 * are bound to both the server DB row and the initiating browser session.
 */
export function signOAuthBindingCookie(
  state: string,
  userId: string,
  explicitSecret?: string
): string {
  const secret = getOAuthStateSecret(explicitSecret);
  const stateHash = createHash("sha256").update(state, "utf8").digest("hex");
  const sig = createHmac("sha256", secret)
    .update(`${stateHash}:${userId}`, "utf8")
    .digest("hex");
  return `${stateHash}.${sig}`;
}

export function verifyOAuthBindingCookie(
  cookieValue: string | undefined,
  state: string,
  userId: string,
  explicitSecret?: string
): boolean {
  if (!cookieValue) return false;
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return false;
  const [cookieStateHash, cookieSig] = parts;

  const expected = signOAuthBindingCookie(state, userId, explicitSecret);
  const [expectedStateHash, expectedSig] = expected.split(".");

  if (!cookieStateHash || !cookieSig || !expectedStateHash || !expectedSig) {
    return false;
  }

  try {
    const a = Buffer.from(`${cookieStateHash}.${cookieSig}`, "utf8");
    const b = Buffer.from(`${expectedStateHash}.${expectedSig}`, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

const SAFE_HOST_PATTERN = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;

/**
 * Resolves the external request origin from proxy headers or Host so Google OAuth
 * callbacks stay aligned across localhost and live deployments.
 */
export function resolveRequestOrigin(request: Request): string | null {
  const rawHost =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim();

  if (rawHost && SAFE_HOST_PATTERN.test(rawHost)) {
    const rawProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      ?.toLowerCase();
    const isLocalHost =
      rawHost.startsWith("localhost") || rawHost.startsWith("127.0.0.1");
    const proto =
      rawProto === "http" || rawProto === "https"
        ? rawProto
        : isLocalHost
          ? "http"
          : "https";
    return `${proto}://${rawHost}`;
  }

  try {
    const parsed = new URL(request.url);
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveGoogleRedirectUri(
  request: Request,
  fallbackRedirectUri: string
): string {
  const origin = resolveRequestOrigin(request);
  return origin ? `${origin}/api/google/callback` : fallbackRedirectUri;
}

export function buildGoogleAuthorizationUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  loginHint?: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_OAUTH_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (params.loginHint) {
    url.searchParams.set("login_hint", params.loginHint);
  }
  return url.toString();
}

export async function exchangeGoogleAuthCode(params: {
  code: string;
  codeVerifier: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
    grant_type: "authorization_code",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      `Google token exchange failed (${res.status}): ${data?.error_description || data?.error || "Unknown error"}`
    );
  }

  return data as GoogleTokenResponse;
}

export async function fetchGoogleUserInfo(
  accessToken: string
): Promise<GoogleUserInfo> {
  const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  const data = await res.json();
  if (!res.ok || !data?.sub || !data?.email) {
    throw new Error(
      `Failed to fetch Google user profile (${res.status}): ${data?.error_description || data?.error || "Missing userinfo"}`
    );
  }

  return data as GoogleUserInfo;
}

export async function revokeGoogleToken(token: string): Promise<boolean> {
  const body = new URLSearchParams({ token });
  const res = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });
  return res.ok;
}
