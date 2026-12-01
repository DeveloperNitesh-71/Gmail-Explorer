import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getExplorerItemsForUser } from "@/lib/explorer/queries";
import { MediaGallery } from "@/components/media/media-gallery";

async function VideosContent() {
  const user = await requireCurrentUser();
  const { items, accounts } = await getExplorerItemsForUser(user.id, {
    mode: "category",
    categories: ["video"],
  });

  return <MediaGallery mode="videos" items={items} accounts={accounts} />;
}

export default function VideosPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading Videos…</div>
      }
    >
      <VideosContent />
    </Suspense>
  );
}
