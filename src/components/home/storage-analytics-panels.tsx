import Link from "next/link";
import { HardDrive, PieChart } from "lucide-react";
import type {
  AccountStorageBreakdown,
  AggregateStorageSummary,
  FileTypeStat,
} from "@/lib/analytics/storage";
import {
  formatAvailableStorage,
  formatBytes,
  formatDateShort,
  formatStorageBytes,
} from "@/lib/explorer/format";
import { Badge, Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const CATEGORY_COLORS: Record<string, string> = {
  image: "bg-sky-500",
  video: "bg-purple-500",
  document: "bg-blue-600",
  google_native: "bg-emerald-500",
  audio: "bg-pink-500",
  archive: "bg-amber-500",
  other: "bg-slate-400",
};

export function AccountWiseStoragePanel({
  accounts,
}: {
  accounts: AccountStorageBreakdown[];
}) {
  return (
    <Card className="p-4 space-y-3.5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Account-Wise Storage Distribution
          </h2>
          <p className="text-xs text-ink-muted">
            Individual Google Drive about.get quotas (Drive vs. Gmail/Photos).
          </p>
        </div>
        <HardDrive className="h-4 w-4 text-accent" />
      </div>

      {accounts.length === 0 ? (
        <div className="py-8 text-center text-xs text-ink-muted">
          Connect a Google account to inspect per-account storage quotas.
        </div>
      ) : (
        <div className="space-y-3">
          {accounts.map((acc) => {
            const drivePct = acc.drivePercentOfLimit ?? 0;
            const otherPct = acc.otherServicesPercentOfLimit ?? 0;

            return (
              <div
                key={acc.accountId}
                className="rounded-lg border border-border-subtle bg-surface-alt p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/this-pc/${acc.accountId}`}
                    className="min-w-0 flex-1 hover:underline"
                  >
                    <p className="text-xs font-semibold text-ink truncate">
                      {acc.displayLabel}
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {acc.email}
                    </p>
                  </Link>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {acc.usedPercent !== null ? (
                      <Badge variant="accent">{acc.usedPercent}% used</Badge>
                    ) : acc.isUnlimited ? (
                      <Badge variant="success">Unlimited</Badge>
                    ) : (
                      <Badge>Pending</Badge>
                    )}
                  </div>
                </div>

                {/* Segmented Bar: Drive vs Other Google Services */}
                <div className="h-3 w-full rounded-[3px] bg-slate-200 dark:bg-[#52525b] border border-black/10 dark:border-white/10 overflow-hidden flex">
                  {acc.driveUsedBytes > 0 ? (
                    <div
                      className={
                        (acc.usedPercent ?? 0) >= 90
                          ? "h-full bg-[#e81123] dark:bg-[#da2626] transition-all"
                          : "h-full bg-[#0078d4] dark:bg-[#26a0da] transition-all"
                      }
                      style={{ width: `${Math.max(1.5, drivePct)}%` }}
                      title={`Drive: ${formatBytes(acc.driveUsedBytes)}`}
                    />
                  ) : null}
                  {acc.otherServicesUsedBytes > 0 ? (
                    <div
                      className="h-full bg-amber-500/85 transition-all"
                      style={{ width: `${Math.max(1.5, otherPct)}%` }}
                      title={`Gmail / Photos / Other: ${formatBytes(acc.otherServicesUsedBytes)}`}
                    />
                  ) : null}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-ink-muted">
                  <span>
                    <strong className="text-ink">Drive:</strong>{" "}
                    {formatStorageBytes(acc.driveUsedBytes)}
                  </span>
                  <span>
                    <strong className="text-ink">Other:</strong>{" "}
                    {formatStorageBytes(acc.otherServicesUsedBytes)}
                  </span>
                  <span>
                    <strong className="text-ink">Trash:</strong>{" "}
                    {formatStorageBytes(acc.driveTrashBytes)}
                  </span>
                  <span className="sm:text-right">
                    <strong className="text-ink">Free:</strong>{" "}
                    {acc.isUnlimited
                      ? "Unlimited"
                      : formatAvailableStorage(
                          acc.availableBytes,
                          acc.totalLimitBytes
                        )}
                  </span>
                </div>

                <div className="text-[10px] text-ink-muted flex items-center justify-between">
                  <span>
                    {acc.folderCount} folders · {acc.fileCount} files
                  </span>
                  <span>Updated: {formatDateShort(acc.capturedAt)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export function FileTypeDistributionPanel({
  distribution,
}: {
  distribution: FileTypeStat[];
}) {
  const nonZero = distribution.filter((d) => d.count > 0);
  const totalCount = nonZero.reduce((sum, d) => sum + d.count, 0);

  return (
    <Card className="p-4 space-y-3.5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            File Type Distribution
          </h2>
          <p className="text-xs text-ink-muted">
            Breakdown across {totalCount} synchronized non-trashed file
            {totalCount === 1 ? "" : "s"}.
          </p>
        </div>
        <PieChart className="h-4 w-4 text-accent" />
      </div>

      {nonZero.length === 0 ? (
        <div className="py-8 text-center text-xs text-ink-muted">
          No synchronized files to analyze yet.
        </div>
      ) : (
        <div className="space-y-3">
          {/* Combined proportional strip */}
          <div className="h-3 w-full rounded-full bg-surface-alt border border-border-subtle overflow-hidden flex">
            {nonZero.map((stat) => (
              <div
                key={stat.category}
                className={CATEGORY_COLORS[stat.category] ?? "bg-slate-400"}
                style={{ width: `${Math.max(2, stat.countSharePercent)}%` }}
                title={`${stat.label}: ${stat.count} (${stat.countSharePercent}%)`}
              />
            ))}
          </div>

          <div className="space-y-2">
            {nonZero.map((stat) => (
              <div
                key={stat.category}
                className="flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                      CATEGORY_COLORS[stat.category] ?? "bg-slate-400"
                    }`}
                  />
                  <span className="font-medium text-ink truncate">
                    {stat.label}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-ink-muted shrink-0">
                  <span>
                    {stat.count} file{stat.count === 1 ? "" : "s"} (
                    {stat.countSharePercent}%)
                  </span>
                  <span className="font-medium text-ink w-16 text-right">
                    {stat.category === "google_native"
                      ? "Workspace"
                      : formatBytes(stat.totalBytes)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

export function AggregateStorageLegend({
  summary,
}: {
  summary: AggregateStorageSummary;
}) {
  const limit = summary.determinableLimitBytes;
  const driveRaw =
    limit > 0
      ? Math.min(100, (summary.totalDriveUsedBytes / limit) * 100)
      : 0;
  const otherRaw =
    limit > 0
      ? Math.min(100 - driveRaw, (summary.totalOtherServicesUsedBytes / limit) * 100)
      : 0;

  const isCritical = (summary.overallUsedPercent ?? 0) >= 90;
  const driveBarColor = isCritical
    ? "bg-[#e81123] dark:bg-[#da2626]"
    : "bg-[#0078d4] dark:bg-[#26a0da]";

  return (
    <div className="space-y-2">
      <div className="h-3.5 w-full rounded-[3px] bg-slate-200 dark:bg-[#52525b] border border-black/10 dark:border-white/10 overflow-hidden flex">
        {summary.totalDriveUsedBytes > 0 ? (
          <div
            className={cn("h-full transition-all duration-300", driveBarColor)}
            style={{
              width: `${driveRaw}%`,
              minWidth: driveRaw < 1 ? "4px" : undefined,
            }}
            title={`Drive: ${formatBytes(summary.totalDriveUsedBytes)}`}
          />
        ) : null}
        {summary.totalOtherServicesUsedBytes > 0 ? (
          <div
            className="h-full bg-amber-500 transition-all duration-300"
            style={{
              width: `${otherRaw}%`,
              minWidth:
                otherRaw < 1
                  ? summary.totalOtherServicesUsedBytes >
                    summary.totalDriveUsedBytes
                    ? "8px"
                    : "4px"
                  : undefined,
            }}
            title={`Gmail / Photos / Other: ${formatBytes(summary.totalOtherServicesUsedBytes)}`}
          />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-[#0078d4] dark:bg-[#26a0da]" />
            Drive: {formatStorageBytes(summary.totalDriveUsedBytes)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-amber-500" />
            Gmail & Photos:{" "}
            {formatStorageBytes(summary.totalOtherServicesUsedBytes)}
          </span>
        </div>
        <span>
          {summary.overallUsedPercent !== null
            ? `${summary.overallUsedPercent}% of determinable quota`
            : "No quota cap reported"}
        </span>
      </div>
    </div>
  );
}
