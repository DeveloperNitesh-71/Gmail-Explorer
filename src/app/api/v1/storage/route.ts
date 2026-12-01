import type { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { authenticateApiV1Request, jsonApiV1 } from "@/lib/api/v1-auth";
import { computeStorageBreakdown } from "@/lib/analytics/storage";
import type { ConnectedAccountSafe, StorageStatistics } from "@/types/database";

export async function GET(request: NextRequest) {
  const auth = await authenticateApiV1Request(request, "read:storage");
  if (!auth.ok) return auth.response;

  const admin = createSupabaseAdminClient();
  const [{ data: accounts }, { data: stats }] = await Promise.all([
    admin
      .from("connected_accounts_safe")
      .select("*")
      .eq("user_id", auth.ctx.userId)
      .neq("status", "disconnected"),
    admin
      .from("storage_statistics")
      .select("*")
      .eq("user_id", auth.ctx.userId),
  ]);

  const statsMap = new Map(
    ((stats as StorageStatistics[] | null) ?? []).map((s) => [
      s.connected_account_id,
      s,
    ])
  );

  const breakdown = computeStorageBreakdown(
    ((accounts as ConnectedAccountSafe[] | null) ?? []).map((account) => ({
      account,
      storage: statsMap.get(account.id) ?? null,
    }))
  );

  return jsonApiV1(auth.ctx, breakdown);
}
