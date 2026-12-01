import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import {
  getApiKeysForUser,
  getConnectedAccountsForUser,
} from "@/lib/explorer/queries";
import { ConnectWebsiteGuide } from "@/components/api/connect-website-guide";

async function ConnectWebsiteContent() {
  const user = await requireCurrentUser();
  const [accounts, keys] = await Promise.all([
    getConnectedAccountsForUser(user.id),
    getApiKeysForUser(user.id),
  ]);

  // eslint-disable-next-line react-hooks/purity -- async Server Component renders once per request inside Suspense
  const nowMs = Date.now();
  const activeAccountsCount = accounts.filter(
    (a) => a.status === "active"
  ).length;
  const hasSyncedData = accounts.some(
    (a) => Boolean(a.last_drive_sync_at || a.last_gmail_sync_at)
  );
  const activeApiKeysCount = keys.filter(
    (k) =>
      !k.revoked_at &&
      (!k.expires_at || new Date(k.expires_at).getTime() > nowMs)
  ).length;

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  return (
    <ConnectWebsiteGuide
      baseUrl={baseUrl}
      activeAccountsCount={activeAccountsCount}
      hasSyncedData={hasSyncedData}
      activeApiKeysCount={activeApiKeysCount}
    />
  );
}

export default function ConnectWebsitePage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">
          Loading website connection guide…
        </div>
      }
    >
      <ConnectWebsiteContent />
    </Suspense>
  );
}
