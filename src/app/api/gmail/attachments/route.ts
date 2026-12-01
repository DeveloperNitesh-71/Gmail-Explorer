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
  const category = sp.get("category") ?? "all";
  const accountId = sp.get("accountId");
  const q = sp.get("q")?.trim();

  let query = supabase
    .from("attachments")
    .select("*")
    .eq("user_id", user.id)
    .order("email_date", { ascending: false })
    .limit(200);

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

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ attachments: data ?? [] });
}
