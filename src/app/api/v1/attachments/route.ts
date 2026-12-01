import type { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { authenticateApiV1Request, jsonApiV1 } from "@/lib/api/v1-auth";
import { parsePaginationParams } from "@/lib/api/v1-queries";
import type { AttachmentRecord } from "@/types/database";

export async function GET(request: NextRequest) {
  const auth = await authenticateApiV1Request(request, "read:attachments");
  if (!auth.ok) return auth.response;

  const { limit, offset } = parsePaginationParams(request);
  const sp = request.nextUrl.searchParams;
  const accountId = sp.get("accountId");
  const category = sp.get("category") ?? "all";
  const q = sp.get("q")?.trim();

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("attachments")
    .select("*", { count: "exact" })
    .eq("user_id", auth.ctx.userId)
    .order("email_date", { ascending: false })
    .range(offset, offset + limit - 1);

  if (accountId && accountId !== "all") {
    query = query.eq("connected_account_id", accountId);
  }

  if (category && category !== "all") {
    query = query.eq("attachment_category", category);
  }

  if (q) {
    const safePattern = `%${q.replace(/[%_]/g, "")}%`;
    query = query.or(
      `filename.ilike.${safePattern},email_subject.ilike.${safePattern},sender_email.ilike.${safePattern}`
    );
  }

  const { data, count, error } = await query;
  if (error) {
    return jsonApiV1(
      auth.ctx,
      { error: error.message, code: "query_failed" },
      500,
      "query_failed"
    );
  }

  return jsonApiV1(auth.ctx, {
    attachments: (data as AttachmentRecord[] | null) ?? [],
    total: count ?? 0,
    limit,
    offset,
  });
}
