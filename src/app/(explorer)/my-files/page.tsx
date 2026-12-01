import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getExplorerItemsForUser } from "@/lib/explorer/queries";
import { FileBrowser } from "@/components/explorer/file-browser";

async function MyFilesContent({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await requireCurrentUser();
  const [{ items, accounts }, params] = await Promise.all([
    getExplorerItemsForUser(user.id, { mode: "all", includeFolders: true }),
    searchParams,
  ]);

  return (
    <FileBrowser
      key={params.q ?? ""}
      title="My Files"
      emptyTitle="No files or folders yet"
      emptyDescription="Synchronized Google Drive folders and files across your connected accounts will appear here."
      items={items}
      accounts={accounts}
      initialViewMode={user.defaultViewMode}
      initialQuery={params.q ?? ""}
    />
  );
}

export default function MyFilesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading My Files…</div>
      }
    >
      <MyFilesContent searchParams={searchParams} />
    </Suspense>
  );
}
