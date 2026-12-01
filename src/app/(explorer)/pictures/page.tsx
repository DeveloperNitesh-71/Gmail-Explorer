import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getExplorerItemsForUser } from "@/lib/explorer/queries";
import { MediaGallery } from "@/components/media/media-gallery";

async function PicturesContent() {
  const user = await requireCurrentUser();
  const { items, accounts } = await getExplorerItemsForUser(user.id, {
    mode: "category",
    categories: ["image"],
  });

  return <MediaGallery mode="pictures" items={items} accounts={accounts} />;
}

export default function PicturesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading Pictures…</div>
      }
    >
      <PicturesContent />
    </Suspense>
  );
}
