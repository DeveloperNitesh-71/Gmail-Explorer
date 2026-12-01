import { cn } from "@/lib/utils";

export function getDriveBarStyle(usedBytes: number, limitBytes: number | null): {
  percent: number;
  widthPercent: number;
  minWidthPx: number;
  isCritical: boolean;
} {
  if (!limitBytes || limitBytes <= 0 || usedBytes <= 0) {
    return {
      percent: 0,
      widthPercent: 0,
      minWidthPx: usedBytes > 0 ? 3 : 0,
      isCritical: false,
    };
  }

  const rawPercent = (usedBytes / limitBytes) * 100;
  const percent = Math.min(100, Math.round(rawPercent));
  const widthPercent = Math.min(100, rawPercent);
  const isCritical = rawPercent >= 90;

  // Keep sub-1% usage visibly distinguishable proportionally without inflating all tiny drives to equal widths
  const minWidthPx =
    rawPercent >= 1
      ? 0
      : rawPercent >= 0.1
        ? 6
        : rawPercent >= 0.02
          ? 4
          : 2;

  return { percent, widthPercent, minWidthPx, isCritical };
}

/**
 * Windows 11 File Explorer-style drive usage bar:
 * Blue (#26a0da) under 90% capacity, Red (#da2626) at >= 90% capacity.
 */
export function DriveStorageBar({
  usedBytes,
  limitBytes,
  otherUsedBytes = 0,
  className,
  showSplitTooltip = false,
}: {
  usedBytes: number;
  limitBytes: number | null;
  otherUsedBytes?: number;
  className?: string;
  showSplitTooltip?: boolean;
}) {
  const { widthPercent, minWidthPx, isCritical } = getDriveBarStyle(
    usedBytes,
    limitBytes
  );

  const fillColor = isCritical
    ? "bg-[#e81123] dark:bg-[#da2626]"
    : "bg-[#0078d4] dark:bg-[#26a0da]";

  const title = showSplitTooltip
    ? `Occupied: ${usedBytes.toLocaleString()} B (Other services: ${otherUsedBytes.toLocaleString()} B)`
    : undefined;

  return (
    <div
      title={title}
      className={cn(
        "h-3.5 w-full rounded-[3px] bg-slate-200 dark:bg-[#52525b] border border-black/10 dark:border-white/10 overflow-hidden",
        className
      )}
    >
      {usedBytes > 0 ? (
        <div
          className={cn("h-full transition-all duration-300", fillColor)}
          style={{
            width: `${widthPercent}%`,
            minWidth: minWidthPx > 0 ? `${minWidthPx}px` : undefined,
          }}
        />
      ) : null}
    </div>
  );
}
