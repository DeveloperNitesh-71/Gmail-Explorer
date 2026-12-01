import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { syncConnectedAccountDrive } from "@/lib/sync/drive-sync";
import { syncConnectedAccountGmail } from "@/lib/sync/gmail-sync";

const TriggerSchema = z
  .object({
    accountId: z.string().uuid().optional(),
    forceFull: z.boolean().optional(),
    scope: z.enum(["drive", "gmail", "all"]).optional(),
  })
  .optional();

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

  let body: unknown = undefined;
  try {
    const raw = await request.text();
    if (raw) body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = TriggerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid sync parameters." }, { status: 400 });
  }

  const scope = parsed.data?.scope ?? "drive";

  let accountsQuery = supabase
    .from("connected_accounts_safe")
    .select("id, email, status")
    .eq("user_id", user.id)
    .in("status", ["active", "error", "syncing"]);

  if (parsed.data?.accountId) {
    accountsQuery = accountsQuery.eq("id", parsed.data.accountId);
  }

  const { data: accounts, error } = await accountsQuery;
  if (error) {
    return NextResponse.json(
      { error: "Failed to query connected accounts." },
      { status: 500 }
    );
  }

  if (!accounts || accounts.length === 0) {
    return NextResponse.json(
      { error: "No eligible active Google accounts found to synchronize." },
      { status: 404 }
    );
  }

  const results: Array<{
    accountId: string;
    email: string;
    ok: boolean;
    itemsProcessed?: number;
    error?: string;
  }> = [];

  for (const acc of accounts) {
    try {
      let processed = 0;
      if (scope === "drive" || scope === "all") {
        const driveSummary = await syncConnectedAccountDrive(
          user.id,
          acc.id as string,
          { forceFull: parsed.data?.forceFull }
        );
        processed += driveSummary.itemsProcessed;
      }
      if (scope === "gmail" || scope === "all") {
        const gmailSummary = await syncConnectedAccountGmail(
          user.id,
          acc.id as string,
          { forceFull: parsed.data?.forceFull }
        );
        processed += gmailSummary.itemsProcessed;
      }

      results.push({
        accountId: acc.id as string,
        email: acc.email as string,
        ok: true,
        itemsProcessed: processed,
      });
    } catch (err) {
      results.push({
        accountId: acc.id as string,
        email: acc.email as string,
        ok: false,
        error: err instanceof Error ? err.message : "Sync failed.",
      });
    }
  }

  const anySuccess = results.some((r) => r.ok);
  return NextResponse.json(
    { results },
    { status: anySuccess ? 200 : 502 }
  );
}
