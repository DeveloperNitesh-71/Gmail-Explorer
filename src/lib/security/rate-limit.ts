import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Enforces per-API-key sliding-window rate limits using Upstash Redis REST
 * when configured, falling back to a 60-second PostgreSQL api_logs window count.
 */
export async function checkApiKeyRateLimit(
  apiKeyId: string,
  limitPerMin: number
): Promise<RateLimitResult> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (redisUrl && redisToken) {
    try {
      const minuteBucket = Math.floor(Date.now() / 60_000);
      const key = `uce:rl:${apiKeyId}:${minuteBucket}`;
      const res = await fetch(`${redisUrl.replace(/\/+$/, "")}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redisToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", key],
          ["EXPIRE", key, 65],
        ]),
        cache: "no-store",
      });

      if (res.ok) {
        const data = (await res.json()) as Array<{ result?: number }>;
        const count = Number(data?.[0]?.result ?? 1);
        const remaining = Math.max(0, limitPerMin - count);
        return {
          allowed: count <= limitPerMin,
          limit: limitPerMin,
          remaining,
          retryAfterSeconds: count <= limitPerMin ? 0 : 60 - (Math.floor(Date.now() / 1000) % 60),
        };
      }
    } catch {
      // Fall through to PostgreSQL window check
    }
  }

  const admin = createSupabaseAdminClient();
  const oneMinuteAgoIso = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin
    .from("api_logs")
    .select("id", { count: "exact", head: true })
    .eq("api_key_id", apiKeyId)
    .gte("created_at", oneMinuteAgoIso);

  const used = count ?? 0;
  const allowed = used < limitPerMin;
  return {
    allowed,
    limit: limitPerMin,
    remaining: Math.max(0, limitPerMin - used - (allowed ? 1 : 0)),
    retryAfterSeconds: allowed ? 0 : 60,
  };
}
