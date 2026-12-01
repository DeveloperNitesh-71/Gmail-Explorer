import { describe, expect, it } from "vitest";
import { getDriveBarStyle } from "@/components/explorer/drive-storage-bar";
import {
  filterExplorerItems,
  formatAvailableStorage,
  formatDuration,
  formatStorageBytes,
  type ExplorerItem,
} from "@/lib/explorer/format";

describe("Windows 11 Drive Storage Bar Logic", () => {
  it("shows blue normal bar under 90% and distinguishes small occupied ratios", () => {
    const med = getDriveBarStyle(20_000_000, 15_000_000_000);
    const tiny = getDriveBarStyle(361_000_000, 5_000_000_000_000);
    expect(med.isCritical).toBe(false);
    expect(med.minWidthPx).toBeGreaterThan(tiny.minWidthPx);

    const empty = getDriveBarStyle(0, 15_000_000_000);
    expect(empty.widthPercent).toBe(0);
    expect(empty.minWidthPx).toBe(0);
    expect(empty.isCritical).toBe(false);
  });

  it("formats available storage in natural GB/TB units without showing full capacity when space is used", () => {
    expect(formatStorageBytes(16_106_127_360)).toBe("15 GB");
    expect(formatAvailableStorage(16_085_136_550, 16_106_127_360)).toBe("14.98 GB");
    expect(formatAvailableStorage(16_099_369_332, 16_106_127_360)).toBe("14.99 GB");

    expect(formatStorageBytes(5_497_558_138_880)).toBe("5 TB");
    expect(
      formatAvailableStorage(5_497_179_512_063, 5_497_558_138_880)
    ).toBe("4.99 TB");

    // Combined 5 TB + 30 GB
    expect(formatStorageBytes(5_529_770_393_600)).toBe("5.03 TB");
    expect(
      formatAvailableStorage(5_529_364_017_945, 5_529_770_393_600)
    ).toBe("5.02 TB");
  });

  it("switches to critical red bar when >= 90% occupied", () => {
    const nearlyFull = getDriveBarStyle(191_640_000_000, 195_000_000_000);
    expect(nearlyFull.isCritical).toBe(true);
    expect(nearlyFull.percent).toBe(98);
  });
});

describe("Media Duration & Date Filtering", () => {
  it("formats video durations cleanly", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(0)).toBe("—");
    expect(formatDuration(65_000)).toBe("1:05");
    expect(formatDuration(3_665_000)).toBe("1:01:05");
  });

  it("filters items accurately across date presets", () => {
    const nowMs = Date.parse("2026-12-01T15:00:00Z");
    const items: ExplorerItem[] = [
      {
        id: "today",
        kind: "file",
        name: "photo-today.jpg",
        mimeType: "image/jpeg",
        category: "image",
        sizeBytes: 1000,
        modifiedAt: "2026-12-01T10:00:00Z",
        accountId: "a1",
        accountEmail: "a@gmail.com",
        sourceProvider: "google_drive",
      },
      {
        id: "week",
        kind: "file",
        name: "clip-5d.mp4",
        mimeType: "video/mp4",
        category: "video",
        sizeBytes: 5000,
        modifiedAt: "2026-11-26T10:00:00Z",
        accountId: "a1",
        accountEmail: "a@gmail.com",
        sourceProvider: "google_drive",
      },
      {
        id: "old",
        kind: "file",
        name: "archive-2yr.png",
        mimeType: "image/png",
        category: "image",
        sizeBytes: 2000,
        modifiedAt: "2024-01-10T10:00:00Z",
        accountId: "a1",
        accountEmail: "a@gmail.com",
        sourceProvider: "google_drive",
      },
    ];

    expect(
      filterExplorerItems(items, { datePreset: "today", nowMs }).map((i) => i.id)
    ).toEqual(["today"]);
    expect(
      filterExplorerItems(items, { datePreset: "7d", nowMs }).map((i) => i.id)
    ).toEqual(["today", "week"]);
    expect(
      filterExplorerItems(items, { datePreset: "all", nowMs }).map((i) => i.id)
    ).toEqual(["today", "week", "old"]);
  });
});
