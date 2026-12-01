import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Globe, KeyRound } from "lucide-react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getVirtualDrivesForUser } from "@/lib/explorer/queries";
import { isGoogleOAuthConfigured } from "@/lib/google/oauth";
import { AccountsManager } from "@/components/accounts/accounts-manager";
import { Card } from "@/components/ui/card";

async function AccountsContent() {
  const user = await requireCurrentUser();
  const drives = await getVirtualDrivesForUser(user.id);
  const oauthConfigured = isGoogleOAuthConfigured();

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
      <AccountsManager drives={drives} oauthConfigured={oauthConfigured} />

      <Card className="p-4 sm:p-5 bg-surface-alt flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Globe className="h-4 w-4 text-accent" />
            Next Step: Connect This Account to Your Website
          </div>
          <p className="text-xs text-ink-secondary max-w-2xl">
            Once your Google account is connected and synced, generate a scoped
            API key and follow the 5-step guide with copy-paste code for Next.js,
            Node.js, Python, PHP, or cURL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/api-management"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-surface hover:bg-hover text-xs font-medium text-ink"
          >
            <KeyRound className="h-3.5 w-3.5 text-accent" />
            Generate API Key
          </Link>
          <Link
            href="/connect-website"
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-accent text-accent-fg text-xs font-medium hover:opacity-95"
          >
            Website Connection Steps
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function ConnectedAccountsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">
          Loading Connected Accounts…
        </div>
      }
    >
      <AccountsContent />
    </Suspense>
  );
}
