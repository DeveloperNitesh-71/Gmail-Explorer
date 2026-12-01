export type ExplorerSortKey = "name" | "modified" | "size" | "type";
export type ExplorerSortDir = "asc" | "desc";
export type DateFilterPreset = "all" | "today" | "7d" | "30d" | "365d";

export interface ExplorerItem {
  id: string;
  kind: "folder" | "file";
  name: string;
  mimeType: string;
  category: string;
  sizeBytes: number;
  modifiedAt: string | null;
  accountId: string;
  accountEmail: string;
  sourceProvider: "google_drive" | "google_photos";
  hasThumbnail?: boolean;
  isGoogleNative?: boolean;
  isTrashed?: boolean;
  isFavorite?: boolean;
  ownedByMe?: boolean;
  canRename?: boolean;
  canTrash?: boolean;
  canDelete?: boolean;
  canDownload?: boolean;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  cameraMake?: string | null;
  cameraModel?: string | null;
  mediaTakenAt?: string | null;
}

export interface GoogleNativeExportTarget {
  mimeType: string;
  extension: string;
  label: string;
}

export const GOOGLE_NATIVE_EXPORTS: Record<string, GoogleNativeExportTarget[]> = {
  "application/vnd.google-apps.document": [
    { mimeType: "application/pdf", extension: "pdf", label: "PDF (.pdf)" },
    {
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
      label: "Word (.docx)",
    },
  ],
  "application/vnd.google-apps.spreadsheet": [
    {
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension: "xlsx",
      label: "Excel (.xlsx)",
    },
    { mimeType: "application/pdf", extension: "pdf", label: "PDF (.pdf)" },
    { mimeType: "text/csv", extension: "csv", label: "CSV (.csv)" },
  ],
  "application/vnd.google-apps.presentation": [
    { mimeType: "application/pdf", extension: "pdf", label: "PDF (.pdf)" },
    {
      mimeType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      extension: "pptx",
      label: "PowerPoint (.pptx)",
    },
  ],
  "application/vnd.google-apps.drawing": [
    { mimeType: "image/png", extension: "png", label: "PNG (.png)" },
    { mimeType: "application/pdf", extension: "pdf", label: "PDF (.pdf)" },
  ],
};

export function isSafePreviewMimeType(mimeType: string): boolean {
  const lower = mimeType.toLowerCase();
  if (lower === "image/svg+xml") {
    return false;
  }
  return (
    lower === "application/pdf" ||
    lower === "text/plain" ||
    lower.startsWith("image/") ||
    lower.startsWith("video/") ||
    lower.startsWith("audio/")
  );
}

export function formatDuration(durationMs: number | null | undefined): string {
  if (durationMs === null || durationMs === undefined || durationMs <= 0) {
    return "—";
  }
  const totalSec = Math.floor(durationMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) {
    return "—";
  }
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const exponent = Math.min(
    Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / Math.pow(1024, exponent);
  return `${value >= 100 || exponent === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exponent]}`;
}

function formatNumberWithCommas(value: number, decimals: number, floor: boolean): string {
  const factor = Math.pow(10, decimals);
  const scaled = floor
    ? Math.floor(value * factor) / factor
    : Math.round(value * factor) / factor;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(scaled);
}

/**
 * Formats storage quotas cleanly in their natural unit (KB, MB, GB, TB)
 * rounded to up to 2 decimals without trailing zeroes (e.g. 15 GB, 5 TB, 5.03 TB).
 */
export function formatStorageBytes(
  bytes: number | null | undefined,
  options?: { floor?: boolean }
): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) {
    return "—";
  }
  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const exponent = Math.min(
    Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024)),
    units.length - 1
  );
  if (exponent === 0) return `${bytes} B`;

  const value = bytes / Math.pow(1024, exponent);
  const decimals = value >= 100 ? 0 : 2;
  return `${formatNumberWithCommas(value, decimals, Boolean(options?.floor))} ${units[exponent]}`;
}

/**
 * Formats free/available storage in its natural unit (GB / TB) while never
 * rounding up to equal total capacity when any space is occupied.
 */
export function formatAvailableStorage(
  availableBytes: number | null | undefined,
  limitBytes?: number | null
): string {
  if (
    availableBytes === null ||
    availableBytes === undefined ||
    Number.isNaN(availableBytes)
  ) {
    return "—";
  }
  if (availableBytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const exponent = Math.min(
    Math.floor(Math.log(Math.abs(availableBytes)) / Math.log(1024)),
    units.length - 1
  );
  if (exponent === 0) return `${availableBytes} B`;

  const value = availableBytes / Math.pow(1024, exponent);
  const decimals = value >= 100 ? 0 : 2;
  const step = Math.pow(10, -decimals);
  let formatted = `${formatNumberWithCommas(value, decimals, true)} ${units[exponent]}`;

  if (limitBytes && limitBytes > availableBytes) {
    const limitFormatted = formatStorageBytes(limitBytes);
    if (formatted === limitFormatted) {
      const nudged = Math.max(0, Math.floor(value / step) * step - step);
      formatted = `${formatNumberWithCommas(nudged, decimals, true)} ${units[exponent]}`;
    }
  }
  return formatted;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function getFriendlyFileType(mimeType: string, kind: "folder" | "file"): string {
  if (kind === "folder") return "File folder";
  if (mimeType === "application/vnd.google-apps.document") return "Google Doc";
  if (mimeType === "application/vnd.google-apps.spreadsheet") return "Google Sheet";
  if (mimeType === "application/vnd.google-apps.presentation") return "Google Slide";
  if (mimeType === "application/pdf") return "PDF Document";
  if (mimeType.startsWith("image/")) return `${mimeType.split("/")[1]?.toUpperCase() ?? "Image"} Image`;
  if (mimeType.startsWith("video/")) return `${mimeType.split("/")[1]?.toUpperCase() ?? "Video"} Video`;
  if (mimeType.startsWith("audio/")) return `${mimeType.split("/")[1]?.toUpperCase() ?? "Audio"} Audio`;
  if (mimeType.includes("zip") || mimeType.includes("compressed")) return "Archive";
  if (mimeType.includes("word") || mimeType.includes("document")) return "Document";
  return "File";
}

export function sortExplorerItems(
  items: ExplorerItem[],
  sortBy: ExplorerSortKey,
  sortDir: ExplorerSortDir
): ExplorerItem[] {
  const dir = sortDir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    // Windows 11 Explorer always keeps folders grouped above files when sorting
    if (a.kind !== b.kind) {
      return a.kind === "folder" ? -1 : 1;
    }

    switch (sortBy) {
      case "name":
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) * dir;
      case "size":
        return (a.sizeBytes - b.sizeBytes) * dir;
      case "type":
        return (
          getFriendlyFileType(a.mimeType, a.kind).localeCompare(
            getFriendlyFileType(b.mimeType, b.kind)
          ) * dir
        );
      case "modified": {
        const ta = a.modifiedAt ? new Date(a.modifiedAt).getTime() : 0;
        const tb = b.modifiedAt ? new Date(b.modifiedAt).getTime() : 0;
        return (ta - tb) * dir;
      }
      default:
        return 0;
    }
  });
}

export function filterExplorerItems(
  items: ExplorerItem[],
  options: {
    query?: string;
    categoryFilter?: string;
    accountIdFilter?: string;
    datePreset?: DateFilterPreset;
    nowMs?: number;
  }
): ExplorerItem[] {
  const q = options.query?.trim().toLowerCase() ?? "";
  const category = options.categoryFilter ?? "all";
  const accountId = options.accountIdFilter ?? "all";
  const datePreset = options.datePreset ?? "all";
  const nowMs = options.nowMs ?? Date.now();

  let minDateMs: number | null = null;
  if (datePreset === "today") {
    const startOfDay = new Date(nowMs);
    startOfDay.setUTCHours(0, 0, 0, 0);
    minDateMs = startOfDay.getTime();
  } else if (datePreset === "7d") {
    minDateMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  } else if (datePreset === "30d") {
    minDateMs = nowMs - 30 * 24 * 60 * 60 * 1000;
  } else if (datePreset === "365d") {
    minDateMs = nowMs - 365 * 24 * 60 * 60 * 1000;
  }

  return items.filter((item) => {
    if (accountId !== "all" && item.accountId !== accountId) {
      return false;
    }
    if (category !== "all") {
      if (category === "folder" && item.kind !== "folder") return false;
      if (category !== "folder" && item.category !== category) return false;
    }
    if (minDateMs !== null) {
      const targetIso = item.mediaTakenAt ?? item.modifiedAt;
      if (!targetIso) return false;
      const ms = new Date(targetIso).getTime();
      if (Number.isNaN(ms) || ms < minDateMs) return false;
    }
    if (q) {
      const hay = `${item.name} ${item.accountEmail} ${getFriendlyFileType(item.mimeType, item.kind)}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
