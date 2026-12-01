import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getConnectedAccountsForUser } from "@/lib/explorer/queries";
import { ExplorerShell } from "@/components/explorer/explorer-shell";

async function AuthenticatedExplorerFrame({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireCurrentUser();
  const accounts = await getConnectedAccountsForUser(user.id);

  return (
    <ExplorerShell user={user} connectedAccountCount={accounts.length}>
      {children}
    </ExplorerShell>
  );
}

export default function ExplorerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-screen flex items-center justify-center bg-canvas text-xs text-ink-muted">
          Loading Unified Cloud Explorer…
        </div>
      }
    >
      <AuthenticatedExplorerFrame>{children}</AuthenticatedExplorerFrame>
    </Suspense>
  );
}
