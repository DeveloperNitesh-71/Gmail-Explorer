import type { ConnectedAccountSafe, FileCategory, StorageStatistics } from "@/types/database";

export interface AccountStorageSource {
  account: ConnectedAccountSafe;
  storage: StorageStatistics | null;
}

export interface AccountStorageBreakdown {
  accountId: string;
  email: string;
  displayLabel: string;
  avatarUrl: string | null;
  status: string;
  hasQuotaSnapshot: boolean;
  isUnlimited: boolean;
  totalLimitBytes: number | null;
  totalUsedBytes: number;
  driveUsedBytes: number;
  driveTrashBytes: number;
  otherServicesUsedBytes: number;
  availableBytes: number | null;
  usedPercent: number | null;
  drivePercentOfLimit: number | null;
  otherServicesPercentOfLimit: number | null;
  fileCount: number;
  folderCount: number;
  capturedAt: string | null;
}

export interface AggregateStorageSummary {
  accountCount: number;
  syncedQuotaCount: number;
  determinableAccountCount: number;
  unlimitedAccountCount: number;
  hasUnlimitedAccount: boolean;
  totalLimitBytes: number | null;
  determinableLimitBytes: number;
  totalUsedBytes: number;
  determinableUsedBytes: number;
  totalDriveUsedBytes: number;
  totalOtherServicesUsedBytes: number;
  totalDriveTrashBytes: number;
  totalAvailableBytes: number | null;
  determinableAvailableBytes: number;
  overallUsedPercent: number | null;
}

export interface FileTypeStat {
  category: FileCategory;
  label: string;
  count: number;
  totalBytes: number;
  countSharePercent: number;
  byteSharePercent: number;
}

const CATEGORY_LABELS: Record<FileCategory, string> = {
  image: "Images",
  video: "Videos",
  document: "Documents",
  google_native: "Google Workspace",
  audio: "Audio",
  archive: "Archives",
  other: "Other",
};

/**
 * Computes per-account and aggregate storage breakdowns strictly from real
 * Google Drive about.get snapshots, separating Drive usage from total Google
 * Account usage (Gmail, Google Photos, etc.) and preserving unlimited Workspace flags.
 */
export function computeStorageBreakdown(
  sources: AccountStorageSource[]
): {
  summary: AggregateStorageSummary;
  accounts: AccountStorageBreakdown[];
} {
  const accounts: AccountStorageBreakdown[] = sources.map(({ account, storage }) => {
    const totalUsedBytes = Number(storage?.total_used_bytes ?? 0);
    const driveUsedBytes = Number(storage?.drive_used_bytes ?? 0);
    const driveTrashBytes = Number(storage?.drive_trash_bytes ?? 0);
    const otherServicesUsedBytes = Math.max(0, totalUsedBytes - driveUsedBytes);
    const isUnlimited = Boolean(storage?.is_unlimited);
    const totalLimitBytes =
      storage && !isUnlimited && storage.total_limit_bytes !== null
        ? Number(storage.total_limit_bytes)
        : null;
    const availableBytes =
      totalLimitBytes !== null
        ? Math.max(0, totalLimitBytes - totalUsedBytes)
        : null;

    const usedPercent =
      totalLimitBytes !== null && totalLimitBytes > 0
        ? Math.min(100, Math.round((totalUsedBytes / totalLimitBytes) * 100))
        : null;
    const drivePercentOfLimit =
      totalLimitBytes !== null && totalLimitBytes > 0
        ? Math.min(100, Math.round((driveUsedBytes / totalLimitBytes) * 100))
        : null;
    const otherServicesPercentOfLimit =
      totalLimitBytes !== null && totalLimitBytes > 0
        ? Math.min(
            Math.max(0, (usedPercent ?? 0) - (drivePercentOfLimit ?? 0)),
            100
          )
        : null;

    return {
      accountId: account.id,
      email: account.email,
      displayLabel: account.account_label || account.display_name || account.email,
      avatarUrl: account.avatar_url,
      status: account.status,
      hasQuotaSnapshot: Boolean(storage),
      isUnlimited,
      totalLimitBytes,
      totalUsedBytes,
      driveUsedBytes,
      driveTrashBytes,
      otherServicesUsedBytes,
      availableBytes,
      usedPercent,
      drivePercentOfLimit,
      otherServicesPercentOfLimit,
      fileCount: Number(storage?.file_count ?? 0),
      folderCount: Number(storage?.folder_count ?? 0),
      capturedAt: storage?.captured_at ?? null,
    };
  });

  const syncedAccounts = accounts.filter((a) => a.hasQuotaSnapshot);
  const determinableAccounts = syncedAccounts.filter(
    (a) => !a.isUnlimited && a.totalLimitBytes !== null
  );
  const unlimitedAccountCount = syncedAccounts.filter((a) => a.isUnlimited).length;
  const hasUnlimitedAccount = unlimitedAccountCount > 0;

  const totalUsedBytes = syncedAccounts.reduce(
    (sum, a) => sum + a.totalUsedBytes,
    0
  );
  const totalDriveUsedBytes = syncedAccounts.reduce(
    (sum, a) => sum + a.driveUsedBytes,
    0
  );
  const totalOtherServicesUsedBytes = syncedAccounts.reduce(
    (sum, a) => sum + a.otherServicesUsedBytes,
    0
  );
  const totalDriveTrashBytes = syncedAccounts.reduce(
    (sum, a) => sum + a.driveTrashBytes,
    0
  );

  const determinableLimitBytes = determinableAccounts.reduce(
    (sum, a) => sum + (a.totalLimitBytes ?? 0),
    0
  );
  const determinableUsedBytes = determinableAccounts.reduce(
    (sum, a) => sum + a.totalUsedBytes,
    0
  );
  const determinableAvailableBytes = determinableAccounts.reduce(
    (sum, a) => sum + (a.availableBytes ?? 0),
    0
  );

  const allQuotasDeterminable =
    syncedAccounts.length > 0 && !hasUnlimitedAccount;

  const totalLimitBytes = allQuotasDeterminable ? determinableLimitBytes : null;
  const totalAvailableBytes = allQuotasDeterminable
    ? determinableAvailableBytes
    : null;

  const overallUsedPercent =
    determinableLimitBytes > 0
      ? Math.min(
          100,
          Math.round((determinableUsedBytes / determinableLimitBytes) * 100)
        )
      : null;

  return {
    summary: {
      accountCount: accounts.length,
      syncedQuotaCount: syncedAccounts.length,
      determinableAccountCount: determinableAccounts.length,
      unlimitedAccountCount,
      hasUnlimitedAccount,
      totalLimitBytes,
      determinableLimitBytes,
      totalUsedBytes,
      determinableUsedBytes,
      totalDriveUsedBytes,
      totalOtherServicesUsedBytes,
      totalDriveTrashBytes,
      totalAvailableBytes,
      determinableAvailableBytes,
      overallUsedPercent,
    },
    accounts,
  };
}

/**
 * Computes real file-type distribution across non-trashed synchronized files.
 */
export function computeFileTypeDistribution(
  files: Array<{ file_category: FileCategory; size_bytes: number }>
): FileTypeStat[] {
  const buckets = new Map<FileCategory, { count: number; totalBytes: number }>();
  const order: FileCategory[] = [
    "image",
    "video",
    "document",
    "google_native",
    "audio",
    "archive",
    "other",
  ];

  for (const cat of order) {
    buckets.set(cat, { count: 0, totalBytes: 0 });
  }

  let totalCount = 0;
  let grandTotalBytes = 0;

  for (const file of files) {
    const entry = buckets.get(file.file_category) ?? buckets.get("other")!;
    const size = Math.max(0, Number(file.size_bytes ?? 0));
    entry.count += 1;
    entry.totalBytes += size;
    totalCount += 1;
    grandTotalBytes += size;
  }

  return order
    .map((category) => {
      const entry = buckets.get(category)!;
      return {
        category,
        label: CATEGORY_LABELS[category],
        count: entry.count,
        totalBytes: entry.totalBytes,
        countSharePercent:
          totalCount > 0 ? Math.round((entry.count / totalCount) * 100) : 0,
        byteSharePercent:
          grandTotalBytes > 0
            ? Math.round((entry.totalBytes / grandTotalBytes) * 100)
            : 0,
      };
    })
    .sort((a, b) => b.count - a.count || b.totalBytes - a.totalBytes);
}
