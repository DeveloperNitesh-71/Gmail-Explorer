import { describe, expect, it } from "vitest";
import {
  computeFileTypeDistribution,
  computeStorageBreakdown,
} from "@/lib/analytics/storage";
import type { ConnectedAccountSafe, StorageStatistics } from "@/types/database";

function makeAccount(id: string, email: string): ConnectedAccountSafe {
  return {
    id,
    user_id: "user-1",
    google_user_id: `sub-${id}`,
    email,
    display_name: email,
    avatar_url: null,
    account_label: null,
    granted_scopes: [],
    status: "active",
    last_error_code: null,
    last_error_message: null,
    last_drive_sync_at: null,
    last_gmail_sync_at: null,
    last_quota_sync_at: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  };
}

function makeStats(
  accountId: string,
  overrides: Partial<StorageStatistics>
): StorageStatistics {
  return {
    id: `stat-${accountId}`,
    user_id: "user-1",
    connected_account_id: accountId,
    total_limit_bytes: 15_000_000_000,
    total_used_bytes: 5_000_000_000,
    drive_used_bytes: 3_000_000_000,
    drive_trash_bytes: 200_000_000,
    available_bytes: 10_000_000_000,
    is_unlimited: false,
    file_count: 10,
    folder_count: 2,
    captured_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("Storage Analytics Aggregation", () => {
  it("separates Drive usage from Gmail/Photos usage and aggregates capped accounts", () => {
    const { summary, accounts } = computeStorageBreakdown([
      {
        account: makeAccount("a1", "personal@gmail.com"),
        storage: makeStats("a1", {
          total_limit_bytes: 15_000,
          total_used_bytes: 6_000,
          drive_used_bytes: 4_000,
          drive_trash_bytes: 500,
          available_bytes: 9_000,
        }),
      },
      {
        account: makeAccount("a2", "work@gmail.com"),
        storage: makeStats("a2", {
          total_limit_bytes: 10_000,
          total_used_bytes: 4_000,
          drive_used_bytes: 1_000,
          drive_trash_bytes: 0,
          available_bytes: 6_000,
        }),
      },
    ]);

    expect(accounts[0]?.otherServicesUsedBytes).toBe(2_000);
    expect(accounts[1]?.otherServicesUsedBytes).toBe(3_000);
    expect(summary.totalLimitBytes).toBe(25_000);
    expect(summary.totalUsedBytes).toBe(10_000);
    expect(summary.totalDriveUsedBytes).toBe(5_000);
    expect(summary.totalOtherServicesUsedBytes).toBe(5_000);
    expect(summary.totalAvailableBytes).toBe(15_000);
    expect(summary.overallUsedPercent).toBe(40);
  });

  it("handles unlimited Workspace accounts without fabricating combined limits", () => {
    const { summary, accounts } = computeStorageBreakdown([
      {
        account: makeAccount("a1", "personal@gmail.com"),
        storage: makeStats("a1", {
          total_limit_bytes: 10_000,
          total_used_bytes: 2_500,
          drive_used_bytes: 2_000,
          available_bytes: 7_500,
          is_unlimited: false,
        }),
      },
      {
        account: makeAccount("a2", "enterprise@corp.com"),
        storage: makeStats("a2", {
          total_limit_bytes: null,
          total_used_bytes: 50_000,
          drive_used_bytes: 45_000,
          available_bytes: null,
          is_unlimited: true,
        }),
      },
    ]);

    expect(accounts[1]?.isUnlimited).toBe(true);
    expect(accounts[1]?.availableBytes).toBeNull();
    expect(summary.hasUnlimitedAccount).toBe(true);
    expect(summary.totalLimitBytes).toBeNull();
    expect(summary.totalAvailableBytes).toBeNull();
    expect(summary.determinableLimitBytes).toBe(10_000);
    expect(summary.determinableAvailableBytes).toBe(7_500);
    expect(summary.totalUsedBytes).toBe(52_500);
  });

  it("computes real file type distribution counts and byte shares", () => {
    const stats = computeFileTypeDistribution([
      { file_category: "image", size_bytes: 500 },
      { file_category: "image", size_bytes: 500 },
      { file_category: "video", size_bytes: 3000 },
      { file_category: "google_native", size_bytes: 0 },
    ]);

    const images = stats.find((s) => s.category === "image");
    const videos = stats.find((s) => s.category === "video");
    expect(images?.count).toBe(2);
    expect(images?.totalBytes).toBe(1000);
    expect(images?.countSharePercent).toBe(50);
    expect(images?.byteSharePercent).toBe(25);
    expect(videos?.byteSharePercent).toBe(75);
  });
});
