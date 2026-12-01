import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getExplorerItemsForUser } from "@/lib/explorer/queries";
import { FileBrowser } from "@/components/explorer/file-browser";

async function FavoritesContent() {
  const user = await requireCurrentUser();
  const { items, accounts } = await getExplorerItemsForUser(user.id, {
    mode: "favorites",
    includeFolders: true,
  });

  return (
    <FileBrowser
      title="Favorites"
      emptyTitle="No favorites pinned yet"
      emptyDescription="Star important files or folders from any connected account to pin them here."
      items={items}
      accounts={accounts}
      initialViewMode={user.defaultViewMode}
    />
  );
}

export default function FavoritesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading Favorites…</div>
      }
    >
      <FavoritesContent />
    </Suspense>
  );
}
