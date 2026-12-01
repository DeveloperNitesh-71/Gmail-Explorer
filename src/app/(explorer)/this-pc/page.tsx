import { Suspense } from "react";
import Link from "next/link";
import { HardDrive, Link2 } from "lucide-react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getVirtualDrivesForUser } from "@/lib/explorer/queries";
import { formatAvailableStorage, formatStorageBytes } from "@/lib/explorer/format";
import { SyncDriveButton } from "@/components/explorer/sync-drive-button";
import { DriveStorageBar } from "@/components/explorer/drive-storage-bar";
import { Badge, Card } from "@/components/ui/card";

async function ThisPcContent() {
  const user = await requireCurrentUser();
  const drives = await getVirtualDrivesForUser(user.id);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            This PC
          </h1>
          <p className="text-xs text-ink-secondary">
            Each connected Google account appears below as an independent
            virtual drive with its own quota and folder tree.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {drives.length > 0 ? <SyncDriveButton label="Sync All Drives" /> : null}
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors"
          >
            <Link2 className="h-3.5 w-3.5" />
            Connect Account
          </Link>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between border-b border-border-subtle pb-1.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Cloud Drives ({drives.length})
          </h2>
        </div>

        {drives.length === 0 ? (
          <Card className="p-10 flex flex-col items-center justify-center text-center space-y-3">
            <div className="h-12 w-12 rounded-xl border border-border-subtle bg-surface-alt flex items-center justify-center text-ink-muted">
              <HardDrive className="h-6 w-6" />
            </div>
            <div className="max-w-md space-y-1">
              <h3 className="text-sm font-semibold text-ink">
                No virtual drives available
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                You have not connected any Google accounts yet. Connect a Google
                account from Connected Accounts to mount it here as a dedicated
                virtual drive with real storage quota and folders.
              </p>
            </div>
            <Link
              href="/accounts"
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md border border-border-strong bg-surface-alt text-xs font-medium text-ink hover:bg-hover transition-colors"
            >
              <Link2 className="h-3.5 w-3.5 text-accent" />
              Go to Connected Accounts
            </Link>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {drives.map(({ account, storage }) => {
              const limit = storage?.total_limit_bytes ?? null;
              const used = storage?.total_used_bytes ?? 0;
              const available = storage?.available_bytes ?? null;

              return (
                <Card
                  key={account.id}
                  className="p-4 space-y-3 hover:border-border-strong transition-colors"
                >
                  <Link
                    href={`/this-pc/${account.id}`}
                    className="flex items-start gap-3 group"
                  >
                    {account.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={account.avatar_url}
                        alt={account.display_name || account.email}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded-lg border border-border-subtle object-cover shrink-0"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-lg bg-surface-alt border border-border-subtle flex items-center justify-center text-accent shrink-0">
                        <HardDrive className="h-5 w-5" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-ink truncate group-hover:text-accent transition-colors">
                          {account.account_label ||
                            account.display_name ||
                            account.email}
                        </p>
                        <Badge
                          variant={
                            account.status === "active"
                              ? "success"
                              : account.status === "syncing"
                                ? "accent"
                                : "warning"
                          }
                        >
                          {account.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-ink-muted truncate">
                        {account.email}
                      </p>
                    </div>
                  </Link>

                  <div className="space-y-1.5">
                    <DriveStorageBar
                      usedBytes={used}
                      limitBytes={storage?.is_unlimited ? null : limit}
                    />
                    <div className="flex items-center justify-between text-[11px] text-ink-secondary">
                      <span>
                        {storage
                          ? `${formatStorageBytes(used)} used`
                          : "Quota pending sync"}
                      </span>
                      <span
                        title={
                          available !== null
                            ? `${available.toLocaleString()} bytes free`
                            : undefined
                        }
                      >
                        {storage?.is_unlimited
                          ? "Unlimited"
                          : available !== null && limit !== null
                            ? `${formatAvailableStorage(available, limit)} free of ${formatStorageBytes(limit)}`
                            : "—"}
                      </span>
                    </div>
                  </div>

                  <div className="pt-1 border-t border-border-subtle flex items-center justify-between text-[11px] text-ink-muted">
                    <span>
                      {storage?.folder_count ?? 0} folders ·{" "}
                      {storage?.file_count ?? 0} files
                    </span>
                    <div className="flex items-center gap-3">
                      <SyncDriveButton accountId={account.id} label="Sync" />
                      <Link
                        href={`/this-pc/${account.id}`}
                        className="text-accent hover:underline font-medium"
                      >
                        Open Drive
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default function ThisPcPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading This PC…</div>
      }
    >
      <ThisPcContent />
    </Suspense>
  );
}
