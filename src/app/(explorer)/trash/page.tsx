import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getExplorerItemsForUser } from "@/lib/explorer/queries";
import { FileBrowser } from "@/components/explorer/file-browser";

async function TrashContent() {
  const user = await requireCurrentUser();
  const { items, accounts } = await getExplorerItemsForUser(user.id, {
    mode: "trash",
    includeFolders: true,
  });

  return (
    <FileBrowser
      title="Trash"
      emptyTitle="Trash is empty"
      emptyDescription="Deleted files and folders from your connected Google Drives will appear here."
      items={items}
      accounts={accounts}
      initialViewMode={user.defaultViewMode}
      isTrashView
    />
  );
}

export default function TrashPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading Trash…</div>
      }
    >
      <TrashContent />
    </Suspense>
  );
}
