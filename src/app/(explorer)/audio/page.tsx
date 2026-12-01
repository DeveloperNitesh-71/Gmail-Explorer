import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getExplorerItemsForUser } from "@/lib/explorer/queries";
import { FileBrowser } from "@/components/explorer/file-browser";

async function AudioContent() {
  const user = await requireCurrentUser();
  const { items, accounts } = await getExplorerItemsForUser(user.id, {
    mode: "category",
    categories: ["audio"],
  });

  return (
    <FileBrowser
      title="Audio"
      emptyTitle="No audio files synchronized"
      emptyDescription="Audio recordings and music files from your connected Google accounts will appear here."
      items={items}
      accounts={accounts}
      initialViewMode={user.defaultViewMode}
      showCategoryFilter={false}
    />
  );
}

export default function AudioPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading Audio…</div>
      }
    >
      <AudioContent />
    </Suspense>
  );
}
