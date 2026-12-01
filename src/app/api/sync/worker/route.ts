import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";
import { syncConnectedAccountDrive } from "@/lib/sync/drive-sync";
import { syncConnectedAccountGmail } from "@/lib/sync/gmail-sync";

function verifyWorkerSecret(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const provided = Buffer.from(authHeader.slice("Bearer ".length).trim(), "utf8");
  const expected = Buffer.from(expectedSecret, "utf8");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

export async function POST(request: Request) {
  const env = getServerEnv();
  if (!verifyWorkerSecret(request.headers.get("authorization"), env.WORKER_CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized worker call." }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const staleCutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();

  const { data: dueAccounts, error } = await admin
    .from("connected_accounts")
    .select("id, user_id, email")
    .eq("status", "active")
    .or(`last_drive_sync_at.is.null,last_drive_sync_at.lt.${staleCutoff}`)
    .limit(5);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const processed: Array<{ accountId: string; ok: boolean; error?: string }> = [];

  for (const acc of dueAccounts ?? []) {
    try {
      await syncConnectedAccountDrive(acc.user_id as string, acc.id as string);
      await syncConnectedAccountGmail(acc.user_id as string, acc.id as string);
      processed.push({ accountId: acc.id as string, ok: true });
    } catch (err) {
      processed.push({
        accountId: acc.id as string,
        ok: false,
        error: err instanceof Error ? err.message : "Sync failed",
      });
    }
  }

  return NextResponse.json({ processedCount: processed.length, processed });
}
