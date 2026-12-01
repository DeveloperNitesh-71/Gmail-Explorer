import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getConnectedAccountsForUser } from "@/lib/explorer/queries";
import { executeUnifiedSearch } from "@/lib/search/unified-search";
import { UnifiedSearchView } from "@/components/explorer/unified-search-view";

const VALID_TYPES = new Set([
  "all",
  "files",
  "emails",
  "attachments",
  "accounts",
]);

async function SearchContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireCurrentUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const accountId = typeof sp.accountId === "string" ? sp.accountId : "all";
  const dateFrom = typeof sp.dateFrom === "string" ? sp.dateFrom : "";
  const dateTo = typeof sp.dateTo === "string" ? sp.dateTo : "";
  const rawType = typeof sp.type === "string" ? sp.type : "all";
  const entityType = VALID_TYPES.has(rawType)
    ? (rawType as "all" | "files" | "emails" | "attachments" | "accounts")
    : "all";

  const [accounts, initialResults] = await Promise.all([
    getConnectedAccountsForUser(user.id),
    executeUnifiedSearch(user.id, {
      query: q,
      accountId: accountId !== "all" ? accountId : null,
      dateFrom: dateFrom || null,
      dateTo: dateTo || null,
      entityType,
      limit: 30,
    }),
  ]);

  return (
    <UnifiedSearchView
      initialQuery={q}
      initialAccountId={accountId}
      initialType={entityType}
      initialDateFrom={dateFrom}
      initialDateTo={dateTo}
      accounts={accounts}
      initialResults={initialResults}
    />
  );
}

export default function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">
          Searching workspace…
        </div>
      }
    >
      <SearchContent searchParams={searchParams} />
    </Suspense>
  );
}
