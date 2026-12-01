import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { executeUnifiedSearch } from "@/lib/search/unified-search";

const VALID_ENTITY_TYPES = new Set([
  "all",
  "files",
  "emails",
  "attachments",
  "accounts",
]);

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const accountId = sp.get("accountId") || null;
  const dateFrom = sp.get("dateFrom") || null;
  const dateTo = sp.get("dateTo") || null;
  const rawType = sp.get("type") ?? "all";
  const entityType = VALID_ENTITY_TYPES.has(rawType)
    ? (rawType as "all" | "files" | "emails" | "attachments" | "accounts")
    : "all";

  if (!q) {
    return NextResponse.json({
      query: "",
      accounts: [],
      files: [],
      emails: [],
      attachments: [],
    });
  }

  const results = await executeUnifiedSearch(user.id, {
    query: q,
    accountId,
    dateFrom,
    dateTo,
    entityType,
    limit: 30,
  });

  return NextResponse.json(results);
}
