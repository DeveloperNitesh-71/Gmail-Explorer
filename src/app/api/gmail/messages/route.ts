import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const section = sp.get("section") ?? "all";
  const accountId = sp.get("accountId");
  const unreadOnly = sp.get("unreadOnly") === "true";
  const q = sp.get("q")?.trim();

  let query = supabase
    .from("emails")
    .select("*")
    .eq("user_id", user.id)
    .order("internal_date", { ascending: false })
    .limit(100);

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
      `subject.ilike.${safePattern},from_email.ilike.${safePattern},from_name.ilike.${safePattern}`
    );
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ emails: data ?? [] });
}
