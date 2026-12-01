import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { selectUploadDestinationAccount } from "@/lib/upload/intelligent-router";
import type { ConnectedAccountSafe, StorageStatistics } from "@/types/database";

const PlanSchema = z.object({
  fileSizeBytes: z.number().int().min(0),
  mode: z.enum(["manual", "auto"]),
  accountId: z.string().uuid().optional(),
});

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
  const parsed = PlanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid upload plan parameters." }, { status: 400 });
  }

  const [{ data: accounts }, { data: stats }] = await Promise.all([
    supabase
      .from("connected_accounts_safe")
      .select("*")
      .eq("user_id", user.id)
      .neq("status", "disconnected"),
    supabase
      .from("storage_statistics")
      .select("*")
      .eq("user_id", user.id),
  ]);

  const statsMap = new Map(
    ((stats as StorageStatistics[] | null) ?? []).map((s) => [
      s.connected_account_id,
      s,
    ])
  );

  const candidates = ((accounts as ConnectedAccountSafe[] | null) ?? []).map((acc) => {
    const st = statsMap.get(acc.id);
    return {
      accountId: acc.id,
      email: acc.email,
      displayLabel: acc.account_label || acc.display_name || acc.email,
      status: acc.status,
      grantedScopes: acc.granted_scopes,
      isUnlimited: Boolean(st?.is_unlimited),
      availableBytes: st?.available_bytes ?? null,
      totalLimitBytes: st?.total_limit_bytes ?? null,
    };
  });

  try {
    const plan = selectUploadDestinationAccount({
      candidates,
      fileSizeBytes: parsed.data.fileSizeBytes,
      mode: parsed.data.mode,
      requestedAccountId: parsed.data.accountId,
    });
    return NextResponse.json({ plan });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No eligible destination account found.",
      },
      { status: 422 }
    );
  }
}
