import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireCurrentUser } from "@/lib/auth/session";
import { getVirtualDriveFolderContents } from "@/lib/explorer/queries";
import { FileBrowser } from "@/components/explorer/file-browser";

async function DriveFolderContent({
  params,
}: {
  params: Promise<{ accountId: string; folderId?: string[] }>;
}) {
  const user = await requireCurrentUser();
  const { accountId, folderId } = await params;
  const activeFolderUuid = folderId?.[0];

  const driveView = await getVirtualDriveFolderContents(
    user.id,
    accountId,
    activeFolderUuid
  );

  if (!driveView) {
    notFound();
  }

  const driveTitle =
    driveView.account.account_label ||
    driveView.account.display_name ||
    driveView.account.email;

  return (
    <FileBrowser
      title={driveTitle}
      emptyTitle={
        driveView.currentFolder
          ? "This folder is empty"
          : "Drive not synchronized yet"
      }
      emptyDescription={
        driveView.currentFolder
          ? "No files or subfolders inside this Google Drive folder."
          : "Click Sync Drive Now to index this account's Google Drive folder structure."
      }
      items={driveView.items}
      accounts={[driveView.account]}
      initialViewMode={user.defaultViewMode}
      syncAccountId={driveView.account.id}
      currentFolderId={driveView.currentFolder?.id}
      driveBreadcrumbs={driveView.breadcrumbs}
    />
  );
}

export default function VirtualDriveFolderPage({
  params,
}: {
  params: Promise<{ accountId: string; folderId?: string[] }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">
          Loading Google Drive folder…
        </div>
      }
    >
      <DriveFolderContent params={params} />
    </Suspense>
  );
}
