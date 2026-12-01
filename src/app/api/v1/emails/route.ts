import type { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { authenticateApiV1Request, jsonApiV1 } from "@/lib/api/v1-auth";
import { parsePaginationParams } from "@/lib/api/v1-queries";
import type { EmailRecord } from "@/types/database";

export async function GET(request: NextRequest) {
  const auth = await authenticateApiV1Request(request, "read:emails");
  if (!auth.ok) return auth.response;

  const { limit, offset } = parsePaginationParams(request);
  const sp = request.nextUrl.searchParams;
  const accountId = sp.get("accountId");
  const section = sp.get("section") ?? "all";
  const unreadOnly = sp.get("unreadOnly") === "true";
  const q = sp.get("q")?.trim();

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("emails")
    .select("*", { count: "exact" })
    .eq("user_id", auth.ctx.userId)
    .order("internal_date", { ascending: false })
    .range(offset, offset + limit - 1);

  if (accountId && accountId !== "all") {
    query = query.eq("connected_account_id", accountId);
  }

  if (unreadOnly) {
    query = query.eq("is_read", false);
  }

  switch (section) {
    case "primary":
      query = query
        .eq("is_trash", false)
        .eq("is_spam", false)
        .contains("label_ids", ["INBOX"]);
      break;
    case "sent":
      query = query.eq("is_sent", true).eq("is_trash", false);
      break;
    case "drafts":
      query = query.eq("is_draft", true).eq("is_trash", false);
      break;
    case "starred":
      query = query.eq("is_starred", true).eq("is_trash", false);
      break;
    case "important":
      query = query.eq("is_important", true).eq("is_trash", false);
      break;
    case "spam":
      query = query.eq("is_spam", true);
      break;
    case "trash":
      query = query.eq("is_trash", true);
      break;
    case "attachments":
      query = query.eq("has_attachments", true).eq("is_trash", false);
      break;
    default:
      query = query.eq("is_trash", false).eq("is_spam", false);
      break;
  }

  if (q) {
    const safePattern = `%${q.replace(/[%_]/g, "")}%`;
    query = query.or(
      `subject.ilike.${safePattern},snippet.ilike.${safePattern},from_email.ilike.${safePattern},from_name.ilike.${safePattern}`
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
    emails: (data as EmailRecord[] | null) ?? [],
    total: count ?? 0,
    limit,
    offset,
  });
}
