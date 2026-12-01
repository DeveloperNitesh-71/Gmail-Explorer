import { Suspense } from "react";
import Link from "next/link";
import {
  FileText,
  Folder,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Link2,
  Mail,
  Music,
  Paperclip,
  Upload,
  Video,
} from "lucide-react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getHomeDashboardData } from "@/lib/explorer/queries";
import {
  formatAvailableStorage,
  formatBytes,
  formatDateShort,
  formatStorageBytes,
} from "@/lib/explorer/format";
import { FileTypeIcon } from "@/components/explorer/file-icon";
import { SyncDriveButton } from "@/components/explorer/sync-drive-button";
import { RefreshQuotasButton } from "@/components/home/refresh-quotas-button";
import {
  AccountWiseStoragePanel,
  AggregateStorageLegend,
  FileTypeDistributionPanel,
} from "@/components/home/storage-analytics-panels";
import { Badge, Card } from "@/components/ui/card";

async function HomeContent() {
  const user = await requireCurrentUser();
  const data = await getHomeDashboardData(user.id);
  const { storageSummary } = data;

  const categoryCards = [
    {
      label: "My Files",
      count: data.categoryCounts.allFiles,
      href: "/my-files",
      icon: Folder,
    },
    {
      label: "Pictures",
      count: data.categoryCounts.pictures,
      href: "/pictures",
      icon: ImageIcon,
    },
    {
      label: "Videos",
      count: data.categoryCounts.videos,
      href: "/videos",
      icon: Video,
    },
    {
      label: "Documents",
      count: data.categoryCounts.documents,
      href: "/documents",
      icon: FileText,
    },
    {
      label: "Audio",
      count: data.categoryCounts.audio,
      href: "/audio",
      icon: Music,
    },
    {
      label: "Attachments",
      count: data.categoryCounts.attachments,
      href: "/attachments",
      icon: Paperclip,
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
      {/* Welcome Header */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            Welcome back, {user.fullName || user.email}
          </h1>
          <p className="text-xs text-ink-secondary">
            Real-time storage analytics and activity across your connected
            Google accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {data.accounts.length > 0 ? (
            <>
              <SyncDriveButton label="Sync All Drives" />
              <RefreshQuotasButton />
            </>
          ) : null}
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border-strong bg-surface text-xs font-medium text-ink hover:bg-hover transition-colors"
          >
            <Link2 className="h-3.5 w-3.5 text-accent" />
            <span>Accounts ({data.accounts.length})</span>
          </Link>
          <Link
            href="/connect-website"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border-strong bg-surface text-xs font-medium text-ink hover:bg-hover transition-colors"
          >
            <Globe className="h-3.5 w-3.5 text-accent" />
            <span>Connect Website</span>
          </Link>
        </div>
      </section>

      {/* Connected Accounts & Storage Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">
              Connected Accounts
            </span>
            <Link2 className="h-4 w-4 text-accent" />
          </div>
          <div className="text-2xl font-semibold text-ink">
            {data.accounts.length}
          </div>
          {data.accounts.length === 0 ? (
            <p className="text-xs text-ink-muted">
              No Google accounts connected yet. Connect a Google account to
              start syncing Drive, Gmail, and storage quotas.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {data.accounts.map((acc) => (
                <Link key={acc.id} href={`/this-pc/${acc.id}`}>
                  <Badge variant="accent">
                    {acc.account_label || acc.email}
                  </Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4 lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-medium text-ink-secondary">
                Storage Overview
              </h2>
              <p className="text-xs text-ink-muted">
                {data.accounts.length === 0
                  ? "Real storage usage appears once at least one Google account is synchronized."
                  : storageSummary.hasUnlimitedAccount
                    ? "Includes an unlimited Workspace quota; determinable limits shown separately."
                    : "Aggregated from individual Google Drive about.get quotas (not a shared pool)."}
              </p>
            </div>
            <HardDrive className="h-4 w-4 text-accent shrink-0" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-md bg-surface-alt border border-border-subtle p-2.5">
              <div className="text-ink-muted">Total Used</div>
              <div className="text-sm font-semibold text-ink mt-0.5">
                {data.accounts.length === 0
                  ? "0 B"
                  : formatStorageBytes(storageSummary.totalUsedBytes)}
              </div>
            </div>
            <div className="rounded-md bg-surface-alt border border-border-subtle p-2.5">
              <div className="text-ink-muted">Drive Used</div>
              <div className="text-sm font-semibold text-ink mt-0.5">
                {data.accounts.length === 0
                  ? "0 B"
                  : formatStorageBytes(storageSummary.totalDriveUsedBytes)}
              </div>
            </div>
            <div className="rounded-md bg-surface-alt border border-border-subtle p-2.5">
              <div className="text-ink-muted">Available</div>
              <div className="text-sm font-semibold text-ink mt-0.5">
                {data.accounts.length === 0
                  ? "—"
                  : storageSummary.totalAvailableBytes === null
                    ? storageSummary.determinableAccountCount > 0
                      ? `${formatAvailableStorage(storageSummary.determinableAvailableBytes, storageSummary.determinableLimitBytes)} (+∞)`
                      : "Unlimited / N/A"
                    : formatAvailableStorage(
                        storageSummary.totalAvailableBytes,
                        storageSummary.totalLimitBytes
                      )}
              </div>
            </div>
            <div className="rounded-md bg-surface-alt border border-border-subtle p-2.5">
              <div className="text-ink-muted">Total Limit</div>
              <div className="text-sm font-semibold text-ink mt-0.5">
                {data.accounts.length === 0
                  ? "—"
                  : storageSummary.totalLimitBytes === null
                    ? storageSummary.determinableAccountCount > 0
                      ? `${formatStorageBytes(storageSummary.determinableLimitBytes)} (+∞)`
                      : "Unlimited / N/A"
                    : formatStorageBytes(storageSummary.totalLimitBytes)}
              </div>
            </div>
          </div>

          <AggregateStorageLegend summary={storageSummary} />
        </Card>
      </section>

      {/* Quick Access Libraries */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Quick Access Libraries
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {categoryCards.map((cat) => {
            const Icon = cat.icon;
            return (
              <Link
                key={cat.href}
                href={cat.href}
                className="rounded-lg border border-border-subtle bg-surface p-3 hover:bg-hover transition-colors flex items-center gap-3"
              >
                <div className="h-9 w-9 rounded-md bg-surface-alt border border-border-subtle flex items-center justify-center text-accent shrink-0">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-ink truncate">
                    {cat.label}
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    {cat.count} item{cat.count === 1 ? "" : "s"}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Account-Wise Storage & File Type Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <AccountWiseStoragePanel accounts={data.accountBreakdowns} />
        <FileTypeDistributionPanel distribution={data.fileTypeDistribution} />
      </section>

      {/* Recent Files, Recently Uploaded Files & Recent Emails */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Recent Files</h2>
            <Link
              href="/my-files"
              className="text-xs text-accent hover:underline"
            >
              Open My Files
            </Link>
          </div>

          {data.recentFiles.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted">
              No synchronized files yet.
            </div>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {data.recentFiles.map((file) => (
                <li
                  key={file.id}
                  className="py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileTypeIcon
                      kind={file.kind}
                      mimeType={file.mimeType}
                      className="h-4 w-4 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">
                        {file.name}
                      </p>
                      <p className="text-[11px] text-ink-muted truncate">
                        {file.accountEmail}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-ink-muted whitespace-nowrap">
                    {formatDateShort(file.modifiedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">
              Recently Uploaded
            </h2>
            <Upload className="h-4 w-4 text-ink-muted" />
          </div>

          {data.recentlyUploadedFiles.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted">
              No files uploaded via Cloud Explorer yet.
            </div>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {data.recentlyUploadedFiles.map((file) => (
                <li
                  key={file.id}
                  className="py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileTypeIcon
                      kind={file.kind}
                      mimeType={file.mimeType}
                      className="h-4 w-4 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">
                        {file.name}
                      </p>
                      <p className="text-[11px] text-ink-muted truncate">
                        {formatBytes(file.sizeBytes)} · {file.accountEmail}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-ink-muted whitespace-nowrap">
                    {formatDateShort(file.modifiedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Recent Emails</h2>
            <Link href="/emails" className="text-xs text-accent hover:underline">
              Open Emails
            </Link>
          </div>

          {data.recentEmails.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted flex flex-col items-center gap-2">
              <Mail className="h-5 w-5 text-ink-muted" />
              <span>No synchronized emails yet.</span>
            </div>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {data.recentEmails.map((email) => (
                <li
                  key={email.id}
                  className="py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-ink truncate">
                      {email.subject}
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {email.from_name || email.from_email}
                    </p>
                  </div>
                  <span className="text-[11px] text-ink-muted whitespace-nowrap">
                    {formatDateShort(email.internal_date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading Home…</div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
