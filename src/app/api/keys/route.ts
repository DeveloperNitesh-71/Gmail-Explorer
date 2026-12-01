import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { generateApiKey } from "@/lib/security/api-key";
import { extractRequestIp, recordAuditLog } from "@/lib/security/audit";
import { API_KEY_SCOPES } from "@/lib/api/v1-auth";

const CreateKeySchema = z.object({
  name: z.string().trim().min(2, "Key name is required.").max(80),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1, "Select at least one scope."),
  rateLimitPerMin: z.number().int().min(1).max(6000).default(60),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const [{ data: keys }, { data: logs }] = await Promise.all([
    supabase
      .from("api_keys_safe")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("api_logs")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return NextResponse.json({ keys: keys ?? [], logs: logs ?? [] });
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid API key request." },
      { status: 400 }
    );
  }

  const { rawKey, keyPrefix, keyHash } = generateApiKey();
  const expiresAt = parsed.data.expiresInDays
    ? new Date(Date.now() + parsed.data.expiresInDays * 86_400_000).toISOString()
    : null;

  const admin = createSupabaseAdminClient();
  const { data: savedKey, error } = await admin
    .from("api_keys")
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      scopes: parsed.data.scopes,
      rate_limit_per_min: parsed.data.rateLimitPerMin,
      expires_at: expiresAt,
    })
    .select(
      "id, user_id, name, key_prefix, scopes, rate_limit_per_min, last_used_at, expires_at, revoked_at, created_at"
    )
    .single();

  if (error || !savedKey) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create API key." },
      { status: 500 }
    );
  }

  await recordAuditLog({
    userId: user.id,
    eventType: "api_key.created",
    resourceType: "api_key",
    resourceId: savedKey.id as string,
    ipAddress: extractRequestIp(request),
    metadata: { name: parsed.data.name, scopes: parsed.data.scopes },
  });

  // rawKey is returned ONCE at creation and never stored or returned again
  return NextResponse.json({ key: savedKey, rawKey }, { status: 201 });
}
