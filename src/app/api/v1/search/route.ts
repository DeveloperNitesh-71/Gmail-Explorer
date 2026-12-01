import type { NextRequest } from "next/server";
import { authenticateApiV1Request, jsonApiV1 } from "@/lib/api/v1-auth";
import { executeUnifiedSearch } from "@/lib/search/unified-search";

const VALID_ENTITY_TYPES = new Set([
  "all",
  "files",
  "emails",
  "attachments",
  "accounts",
]);

export async function GET(request: NextRequest) {
  const auth = await authenticateApiV1Request(request, "read:search");
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const accountId = sp.get("accountId");
  const dateFrom = sp.get("dateFrom");
  const dateTo = sp.get("dateTo");
  const rawType = sp.get("type") ?? "all";
  const entityType = VALID_ENTITY_TYPES.has(rawType)
    ? (rawType as "all" | "files" | "emails" | "attachments" | "accounts")
    : "all";
  const parsedLimit = Number.parseInt(sp.get("limit") ?? "20", 10);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit, 1), 100)
    : 20;

  if (!q) {
    return jsonApiV1(
      auth.ctx,
      { error: "Search query parameter `q` is required.", code: "missing_query" },
      400,
      "missing_query"
    );
  }

  try {
    const results = await executeUnifiedSearch(auth.ctx.userId, {
      query: q,
      accountId,
      dateFrom,
      dateTo,
      entityType,
      limit,
    });
    return jsonApiV1(auth.ctx, results);
  } catch (err) {
    return jsonApiV1(
      auth.ctx,
      {
        error: err instanceof Error ? err.message : "Unified search failed.",
        code: "search_failed",
      },
      500,
      "search_failed"
    );
  }
}
