import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import {
  fetchDriveStorageQuotaSnapshot,
  getValidGoogleAccessToken,
} from "@/lib/google/token-manager";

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

  const { data: accounts } = await supabase
    .from("connected_accounts_safe")
    .select("id, email, status")
    .eq("user_id", user.id)
    .in("status", ["active", "error"]);

  if (!accounts || accounts.length === 0) {
    return NextResponse.json({ refreshedCount: 0, results: [] });
  }

  const admin = createSupabaseAdminClient();
  const results: Array<{ accountId: string; email: string; ok: boolean; error?: string }> = [];

  for (const acc of accounts) {
    try {
      const { accessToken } = await getValidGoogleAccessToken(
        acc.id as string,
        user.id
      );
      const quota = await fetchDriveStorageQuotaSnapshot(accessToken);
      if (!quota) {
        results.push({
          accountId: acc.id as string,
          email: acc.email as string,
          ok: false,
          error: "Drive about.get quota unavailable.",
        });
        continue;
      }

      const nowIso = new Date().toISOString();
      await admin.from("storage_statistics").upsert(
        {
          user_id: user.id,
          connected_account_id: acc.id,
          total_limit_bytes: quota.totalLimitBytes,
          total_used_bytes: quota.totalUsedBytes,
          drive_used_bytes: quota.driveUsedBytes,
          drive_trash_bytes: quota.driveTrashBytes,
          available_bytes: quota.availableBytes,
          is_unlimited: quota.isUnlimited,
          captured_at: nowIso,
        },
        { onConflict: "connected_account_id" }
      );

      await admin.rpc("refresh_account_item_counts", {
        p_account_id: acc.id,
      });

      await admin
        .from("connected_accounts")
        .update({ last_quota_sync_at: nowIso })
        .eq("id", acc.id)
        .eq("user_id", user.id);

      results.push({
        accountId: acc.id as string,
        email: acc.email as string,
        ok: true,
      });
    } catch (err) {
      results.push({
        accountId: acc.id as string,
        email: acc.email as string,
        ok: false,
        error: err instanceof Error ? err.message : "Failed to refresh quota.",
      });
    }
  }

  return NextResponse.json({
    refreshedCount: results.filter((r) => r.ok).length,
    results,
  });
}
