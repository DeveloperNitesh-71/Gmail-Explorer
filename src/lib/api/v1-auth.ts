import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hashApiKey, verifyApiKey } from "@/lib/security/api-key";
import { extractRequestIp } from "@/lib/security/audit";
import { checkApiKeyRateLimit, type RateLimitResult } from "@/lib/security/rate-limit";

export const API_KEY_SCOPES = [
  "read:accounts",
  "read:storage",
  "read:files",
  "write:files",
  "read:emails",
  "read:attachments",
  "read:search",
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

interface ApiKeyRow {
  id: string;
  user_id: string;
  key_hash: string;
  scopes: string[];
  rate_limit_per_min: number;
  expires_at: string | null;
  revoked_at: string | null;
}

export interface ApiV1Context {
  userId: string;
  apiKeyId: string;
  scopes: string[];
  rateLimit: RateLimitResult;
  startedAtMs: number;
  endpoint: string;
  method: string;
  ipAddress: string | null;
  userAgent: string | null;
}

export function extractBearerApiKey(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const xApiKey = request.headers.get("x-api-key")?.trim();
  return xApiKey || null;
}

export function hasRequiredApiScope(
  grantedScopes: string[],
  requiredScope: ApiKeyScope
): boolean {
  return grantedScopes.includes(requiredScope) || grantedScopes.includes("*");
}

export function isApiKeyActive(
  row: Pick<ApiKeyRow, "revoked_at" | "expires_at">,
  nowMs = Date.now()
): boolean {
  if (row.revoked_at) return false;
  if (row.expires_at) {
    const exp = new Date(row.expires_at).getTime();
    if (Number.isNaN(exp) || exp <= nowMs) return false;
  }
  return true;
}

export async function recordApiV1Log(params: {
  userId: string;
  apiKeyId: string | null;
  method: string;
  endpoint: string;
  statusCode: number;
  latencyMs: number;
  ipAddress: string | null;
  userAgent: string | null;
  errorCode?: string | null;
}): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("api_logs").insert({
      user_id: params.userId,
      api_key_id: params.apiKeyId,
      method: params.method,
      endpoint: params.endpoint,
      status_code: params.statusCode,
      latency_ms: Math.max(0, params.latencyMs),
      ip_address: params.ipAddress,
      user_agent: params.userAgent,
      error_code: params.errorCode ?? null,
    });
  } catch {
    // Non-fatal telemetry failure
  }
}

/**
 * Authenticates, authorizes, and rate-limits a public /api/v1/* request.
 * Returns either { ok: true, ctx } or { ok: false, response }.
 */
export async function authenticateApiV1Request(
  request: NextRequest,
  requiredScope: ApiKeyScope
): Promise<
  | { ok: true; ctx: ApiV1Context }
  | { ok: false; response: NextResponse }
> {
  const startedAtMs = Date.now();
  const endpoint = request.nextUrl.pathname;
  const method = request.method;
  const ipAddress = extractRequestIp(request);
  const userAgent = request.headers.get("user-agent")?.slice(0, 250) ?? null;

  const rawKey = extractBearerApiKey(request);
  if (!rawKey) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Missing API key. Pass Authorization: Bearer <api_key>." },
        { status: 401 }
      ),
    };
  }

  let computedHash: string;
  try {
    computedHash = hashApiKey(rawKey);
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Invalid API key format." }, { status: 401 }),
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: keyRow } = await admin
    .from("api_keys")
    .select("id, user_id, key_hash, scopes, rate_limit_per_min, expires_at, revoked_at")
    .eq("key_hash", computedHash)
    .maybeSingle<ApiKeyRow>();

  if (!keyRow || !verifyApiKey(rawKey, keyRow.key_hash)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Invalid API key." }, { status: 401 }),
    };
  }

  if (!isApiKeyActive(keyRow)) {
    await recordApiV1Log({
      userId: keyRow.user_id,
      apiKeyId: keyRow.id,
      method,
      endpoint,
      statusCode: 401,
      latencyMs: Date.now() - startedAtMs,
      ipAddress,
      userAgent,
      errorCode: "key_revoked_or_expired",
    });
    return {
      ok: false,
      response: NextResponse.json(
        { error: "API key has been revoked or expired." },
        { status: 401 }
      ),
    };
  }

  if (!hasRequiredApiScope(keyRow.scopes, requiredScope)) {
    await recordApiV1Log({
      userId: keyRow.user_id,
      apiKeyId: keyRow.id,
      method,
      endpoint,
      statusCode: 403,
      latencyMs: Date.now() - startedAtMs,
      ipAddress,
      userAgent,
      errorCode: "insufficient_scope",
    });
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Missing required API scope: ${requiredScope}` },
        { status: 403 }
      ),
    };
  }

  const rateLimit = await checkApiKeyRateLimit(
    keyRow.id,
    keyRow.rate_limit_per_min
  );
  if (!rateLimit.allowed) {
    await recordApiV1Log({
      userId: keyRow.user_id,
      apiKeyId: keyRow.id,
      method,
      endpoint,
      statusCode: 429,
      latencyMs: Date.now() - startedAtMs,
      ipAddress,
      userAgent,
      errorCode: "rate_limit_exceeded",
    });
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Rate limit exceeded." },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfterSeconds),
            "X-RateLimit-Limit": String(rateLimit.limit),
            "X-RateLimit-Remaining": "0",
          },
        }
      ),
    };
  }

  await admin
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", keyRow.id);

  return {
    ok: true,
    ctx: {
      userId: keyRow.user_id,
      apiKeyId: keyRow.id,
      scopes: keyRow.scopes,
      rateLimit,
      startedAtMs,
      endpoint,
      method,
      ipAddress,
      userAgent,
    },
  };
}

export async function jsonApiV1(
  ctx: ApiV1Context,
  body: unknown,
  status = 200,
  errorCode?: string
): Promise<NextResponse> {
  await recordApiV1Log({
    userId: ctx.userId,
    apiKeyId: ctx.apiKeyId,
    method: ctx.method,
    endpoint: ctx.endpoint,
    statusCode: status,
    latencyMs: Date.now() - ctx.startedAtMs,
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
    errorCode: errorCode ?? null,
  });

  return NextResponse.json(body, {
    status,
    headers: {
      "X-RateLimit-Limit": String(ctx.rateLimit.limit),
      "X-RateLimit-Remaining": String(ctx.rateLimit.remaining),
    },
  });
}
