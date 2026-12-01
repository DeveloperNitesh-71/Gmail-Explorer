import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getEmailsForUser } from "@/lib/explorer/queries";
import { MailExplorer } from "@/components/mail/mail-explorer";

async function EmailsContent() {
  const user = await requireCurrentUser();
  const { emails, accounts } = await getEmailsForUser(user.id);

  return <MailExplorer initialEmails={emails} accounts={accounts} />;
}

export default function EmailsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading Emails…</div>
      }
    >
      <EmailsContent />
    </Suspense>
  );
}
