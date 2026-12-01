import { connection, NextResponse } from "next/server";

export async function GET() {
  await connection();
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  const googleOAuthConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REDIRECT_URI
  );

  const cryptoConfigured = Boolean(
    process.env.TOKEN_ENCRYPTION_KEY &&
      process.env.API_KEY_HMAC_SECRET &&
      process.env.OAUTH_STATE_SECRET &&
      process.env.WORKER_CRON_SECRET
  );

  const upstashRateLimitConfigured = Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );

  const ready =
    supabaseConfigured && googleOAuthConfigured && cryptoConfigured;

  return NextResponse.json(
    {
      service: "unified-cloud-explorer",
      status: ready ? "ok" : "degraded",
      checks: {
        supabaseConfigured,
        googleOAuthConfigured,
        cryptoConfigured,
        upstashRateLimitConfigured,
      },
    },
    {
      status: ready ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
