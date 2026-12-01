import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getExplorerItemsForUser } from "@/lib/explorer/queries";
import { FileBrowser } from "@/components/explorer/file-browser";

async function DocumentsContent() {
  const user = await requireCurrentUser();
  const { items, accounts } = await getExplorerItemsForUser(user.id, {
    mode: "category",
    categories: ["document", "google_native"],
  });

  return (
    <FileBrowser
      title="Documents"
      emptyTitle="No documents synchronized"
      emptyDescription="PDFs, Office files, and Google Docs/Sheets/Slides from your connected accounts will appear here."
      items={items}
      accounts={accounts}
      initialViewMode={user.defaultViewMode}
      showCategoryFilter={false}
    />
  );
}

export default function DocumentsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading Documents…</div>
      }
    >
      <DocumentsContent />
    </Suspense>
  );
}
