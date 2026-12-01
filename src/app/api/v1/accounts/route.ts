import type { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { authenticateApiV1Request, jsonApiV1 } from "@/lib/api/v1-auth";

export async function GET(request: NextRequest) {
  const auth = await authenticateApiV1Request(request, "read:accounts");
  if (!auth.ok) return auth.response;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("connected_accounts_safe")
    .select("*")
    .eq("user_id", auth.ctx.userId)
    .neq("status", "disconnected")
    .order("created_at", { ascending: true });

  if (error) {
    return jsonApiV1(auth.ctx, { error: error.message }, 500, "db_error");
  }

  return jsonApiV1(auth.ctx, { accounts: data ?? [] });
}
