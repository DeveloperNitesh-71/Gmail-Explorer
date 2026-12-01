import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getAttachmentsForUser } from "@/lib/explorer/queries";
import { AttachmentExplorer } from "@/components/mail/attachment-explorer";

async function AttachmentsContent() {
  const user = await requireCurrentUser();
  const { attachments, accounts } = await getAttachmentsForUser(user.id);

  return (
    <AttachmentExplorer
      initialAttachments={attachments}
      accounts={accounts}
    />
  );
}

export default function AttachmentsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">
          Loading Attachments…
        </div>
      }
    >
      <AttachmentsContent />
    </Suspense>
  );
}
