import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { extractRequestIp, recordAuditLog } from "@/lib/security/audit";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid key id." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: revoked, error } = await admin
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id)
    .is("revoked_at", null)
    .select("id, name")
    .maybeSingle();

  if (error || !revoked) {
    return NextResponse.json(
      { error: "Active API key not found." },
      { status: 404 }
    );
  }

  await recordAuditLog({
    userId: user.id,
    eventType: "api_key.revoked",
    resourceType: "api_key",
    resourceId: revoked.id as string,
    ipAddress: extractRequestIp(request),
    metadata: { name: revoked.name },
  });

  return NextResponse.json({ revoked: true, id: revoked.id });
}
