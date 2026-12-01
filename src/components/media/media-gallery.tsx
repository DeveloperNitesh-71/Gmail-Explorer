"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownUp,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Image as ImageIcon,
  Link2,
  Play,
  Search,
  Star,
  X,
} from "lucide-react";
import {
  filterExplorerItems,
  formatBytes,
  formatDateShort,
  formatDuration,
  sortExplorerItems,
  type DateFilterPreset,
  type ExplorerItem,
  type ExplorerSortDir,
  type ExplorerSortKey,
} from "@/lib/explorer/format";
import type { ConnectedAccountSafe } from "@/types/database";
import { SyncDriveButton } from "@/components/explorer/sync-drive-button";
import { PhotosPickerButton } from "@/components/media/photos-picker-button";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function MediaThumb({
  item,
  mode,
}: {
  item: ExplorerItem;
  mode: "pictures" | "videos";
}) {
  const [stage, setStage] = React.useState<"thumb" | "preview" | "fallback">(
    item.hasThumbnail ? "thumb" : mode === "pictures" ? "preview" : "fallback"
  );

  if (stage === "fallback") {
    return (
      <div className="w-full h-full flex items-center justify-center bg-surface-alt text-ink-muted">
        {mode === "pictures" ? (
          <ImageIcon className="h-8 w-8" />
        ) : (
          <Film className="h-8 w-8" />
        )}
      </div>
    );
  }

  const src =
    stage === "thumb"
      ? `/api/explorer/files/${item.id}/content?mode=thumbnail`
      : `/api/explorer/files/${item.id}/content?mode=preview`;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={item.name}
      loading="lazy"
      onError={() => {
        if (stage === "thumb" && mode === "pictures") {
          setStage("preview");
        } else {
          setStage("fallback");
        }
      }}
      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
    />
  );
}

export function MediaGallery({
  mode,
  items,
  accounts,
}: {
  mode: "pictures" | "videos";
  items: ExplorerItem[];
  accounts: ConnectedAccountSafe[];
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [accountFilter, setAccountFilter] = React.useState("all");
  const [sourceFilter, setSourceFilter] = React.useState<
    "all" | "google_drive" | "google_photos"
  >("all");
  const [datePreset, setDatePreset] = React.useState<DateFilterPreset>("all");
  const [sortBy, setSortBy] = React.useState<ExplorerSortKey>("modified");
  const [sortDir, setSortDir] = React.useState<ExplorerSortDir>("desc");
  const [activeIndex, setActiveIndex] = React.useState<number | null>(null);
  const [togglingFavId, setTogglingFavId] = React.useState<string | null>(null);

  const visibleItems = React.useMemo(() => {
    const sourceScoped =
      sourceFilter === "all"
        ? items
        : items.filter((item) => item.sourceProvider === sourceFilter);
    const filtered = filterExplorerItems(sourceScoped, {
      query,
      accountIdFilter: accountFilter,
      datePreset,
    });
    return sortExplorerItems(filtered, sortBy, sortDir);
  }, [items, sourceFilter, query, accountFilter, datePreset, sortBy, sortDir]);

  const activeItem =
    activeIndex !== null ? (visibleItems[activeIndex] ?? null) : null;

  React.useEffect(() => {
    if (activeIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveIndex(null);
      } else if (e.key === "ArrowRight") {
        setActiveIndex((idx) =>
          idx === null ? null : Math.min(visibleItems.length - 1, idx + 1)
        );
      } else if (e.key === "ArrowLeft") {
        setActiveIndex((idx) => (idx === null ? null : Math.max(0, idx - 1)));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, visibleItems.length]);

  const handleToggleFavorite = async (
    e: React.MouseEvent,
    item: ExplorerItem
  ) => {
    e.stopPropagation();
    setTogglingFavId(item.id);
    try {
      await fetch("/api/explorer/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: item.id,
          itemType: "file",
          favorite: !item.isFavorite,
        }),
      });
      router.refresh();
    } finally {
      setTogglingFavId(null);
    }
  };

  const title = mode === "pictures" ? "Pictures" : "Videos";

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Gallery Command & Filter Bar */}
      <div className="shrink-0 border-b border-border-subtle bg-surface px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {accounts.length > 0 ? (
            <>
              <SyncDriveButton />
              <PhotosPickerButton
                accounts={accounts}
                selectedAccountId={accountFilter}
              />
            </>
          ) : null}

          <div className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-alt px-2 h-8">
            <ArrowDownUp className="h-3.5 w-3.5 text-ink-muted" />
            <select
              aria-label={`Sort ${title.toLowerCase()}`}
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [k, d] = e.target.value.split(":") as [
                  ExplorerSortKey,
                  ExplorerSortDir,
                ];
                setSortBy(k);
                setSortDir(d);
              }}
              className="bg-transparent text-xs text-ink focus:outline-none cursor-pointer"
            >
              <option value="modified:desc">Newest first</option>
              <option value="modified:asc">Oldest first</option>
              <option value="name:asc">Name (A-Z)</option>
              <option value="name:desc">Name (Z-A)</option>
              <option value="size:desc">Size (Largest)</option>
              <option value="size:asc">Size (Smallest)</option>
            </select>
          </div>

          <div className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-alt px-2 h-8">
            <Calendar className="h-3.5 w-3.5 text-ink-muted" />
            <select
              aria-label="Filter by date"
              value={datePreset}
              onChange={(e) =>
                setDatePreset(e.target.value as DateFilterPreset)
              }
              className="bg-transparent text-xs text-ink focus:outline-none cursor-pointer"
            >
              <option value="all">All dates</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="365d">Last 12 months</option>
            </select>
          </div>

          <select
            aria-label="Filter by source provider"
            value={sourceFilter}
            onChange={(e) =>
              setSourceFilter(
                e.target.value as "all" | "google_drive" | "google_photos"
              )
            }
            className="h-8 rounded-md border border-border-subtle bg-surface-alt px-2 text-xs text-ink focus:outline-none cursor-pointer"
          >
            <option value="all">All sources</option>
            <option value="google_drive">Google Drive</option>
            <option value="google_photos">Google Photos</option>
          </select>

          {accounts.length > 0 ? (
            <select
              aria-label="Filter by account"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="h-8 rounded-md border border-border-subtle bg-surface-alt px-2 text-xs text-ink focus:outline-none cursor-pointer max-w-[180px]"
            >
              <option value="all">All accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.account_label || acc.email}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="relative">
          <Search className="h-3.5 w-3.5 text-ink-muted absolute left-2.5 top-2.5 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${title.toLowerCase()}…`}
            aria-label={`Search ${title}`}
            className="h-8 w-44 sm:w-56 rounded-md border border-border-subtle bg-surface-alt pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </div>
      </div>

      {/* Gallery Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        {visibleItems.length === 0 ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
            <div className="h-12 w-12 rounded-xl border border-border-subtle bg-surface flex items-center justify-center text-ink-muted">
              {mode === "pictures" ? (
                <ImageIcon className="h-6 w-6" />
              ) : (
                <Film className="h-6 w-6" />
              )}
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">
                {accounts.length === 0
                  ? "No Google accounts connected"
                  : `No ${title.toLowerCase()} found`}
              </h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                {accounts.length === 0
                  ? `Connect a Google account to browse your ${title.toLowerCase()} from Drive and Google Photos.`
                  : `Try clearing filters or syncing your connected Google Drives.`}
              </p>
            </div>
            {accounts.length === 0 ? (
              <Link
                href="/accounts"
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover"
              >
                <Link2 className="h-3.5 w-3.5" />
                Go to Connected Accounts
              </Link>
            ) : (
              <SyncDriveButton label="Sync Drive Now" />
            )}
          </div>
        ) : (
          <div
            className={cn(
              "grid gap-3",
              mode === "pictures"
                ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
                : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            )}
          >
            {visibleItems.map((item, idx) => (
              <div
                key={item.id}
                onClick={() => setActiveIndex(idx)}
                className="group rounded-lg border border-border-subtle bg-surface overflow-hidden hover:border-accent/60 transition-colors cursor-pointer flex flex-col"
              >
                <div
                  className={cn(
                    "relative overflow-hidden bg-surface-alt",
                    mode === "pictures" ? "aspect-square" : "aspect-video"
                  )}
                >
                  <MediaThumb item={item} mode={mode} />

                  {/* Source badge */}
                  <span className="absolute top-2 left-2 rounded bg-black/65 backdrop-blur-xs px-1.5 py-0.5 text-[10px] font-medium text-white">
                    {item.sourceProvider === "google_photos"
                      ? "Google Photos"
                      : "Drive"}
                  </span>

                  {/* Favorite toggle */}
                  <button
                    type="button"
                    aria-label={
                      item.isFavorite
                        ? "Remove from Favorites"
                        : "Add to Favorites"
                    }
                    disabled={togglingFavId === item.id}
                    onClick={(e) => handleToggleFavorite(e, item)}
                    className="absolute top-2 right-2 h-6 w-6 rounded-full bg-black/55 text-white flex items-center justify-center opacity-85 hover:opacity-100 cursor-pointer"
                  >
                    <Star
                      className={cn(
                        "h-3.5 w-3.5",
                        item.isFavorite && "text-amber-400 fill-amber-400"
                      )}
                    />
                  </button>

                  {/* Video Play + Duration overlay */}
                  {mode === "videos" ? (
                    <>
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="h-10 w-10 rounded-full bg-black/60 text-white flex items-center justify-center group-hover:scale-110 transition-transform">
                          <Play className="h-4 w-4 fill-white ml-0.5" />
                        </div>
                      </div>
                      {item.durationMs ? (
                        <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-mono text-white">
                          {formatDuration(item.durationMs)}
                        </span>
                      ) : null}
                    </>
                  ) : null}
                </div>

                <div className="p-2.5 space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      title={item.name}
                      className="text-xs font-medium text-ink truncate"
                    >
                      {item.name}
                    </p>
                    {item.canDownload !== false ? (
                      <a
                        href={`/api/explorer/files/${item.id}/content?mode=download`}
                        onClick={(e) => e.stopPropagation()}
                        title="Download"
                        aria-label={`Download ${item.name}`}
                        className="text-ink-muted hover:text-accent shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span className="truncate">{item.accountEmail}</span>
                    <span className="whitespace-nowrap">
                      {formatBytes(item.sizeBytes)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Status Footer */}
      <div className="shrink-0 h-6 border-t border-border-subtle bg-surface-alt px-3.5 flex items-center justify-between text-[11px] text-ink-muted">
        <span>
          {visibleItems.length} {mode === "pictures" ? "picture" : "video"}
          {visibleItems.length === 1 ? "" : "s"}
        </span>
        <span>Click an item to open {mode === "pictures" ? "viewer" : "player"}</span>
      </div>

      {/* Lightbox / Video Player Modal */}
      {activeItem ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.name}
          onClick={() => setActiveIndex(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex flex-col"
        >
          <header
            onClick={(e) => e.stopPropagation()}
            className="h-13 px-4 border-b border-white/10 bg-black/50 text-white flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{activeItem.name}</p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/70">
                <span>{activeItem.accountEmail}</span>
                <span>·</span>
                <span>{formatBytes(activeItem.sizeBytes)}</span>
                {activeItem.width && activeItem.height ? (
                  <>
                    <span>·</span>
                    <span>
                      {activeItem.width}×{activeItem.height}
                    </span>
                  </>
                ) : null}
                {mode === "videos" && activeItem.durationMs ? (
                  <>
                    <span>·</span>
                    <span>{formatDuration(activeItem.durationMs)}</span>
                  </>
                ) : null}
                {activeItem.cameraModel ? (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Camera className="h-3 w-3" />
                      {[activeItem.cameraMake, activeItem.cameraModel]
                        .filter(Boolean)
                        .join(" ")}
                    </span>
                  </>
                ) : null}
                <span>·</span>
                <span>
                  {formatDateShort(
                    activeItem.mediaTakenAt ?? activeItem.modifiedAt
                  )}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Badge className="bg-white/10 text-white border-white/20">
                {activeItem.sourceProvider === "google_photos"
                  ? "Google Photos"
                  : "Google Drive"}
              </Badge>
              {activeItem.canDownload !== false ? (
                <a
                  href={`/api/explorer/files/${activeItem.id}/content?mode=download`}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              ) : null}
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Close media viewer"
                onClick={() => setActiveIndex(null)}
                className="text-white hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </header>

          <div className="flex-1 relative flex items-center justify-center p-4 overflow-hidden">
            {activeIndex !== null && activeIndex > 0 ? (
              <button
                type="button"
                aria-label="Previous item"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIndex((i) => (i !== null ? Math.max(0, i - 1) : null));
                }}
                className="absolute left-3 z-10 h-10 w-10 rounded-full bg-black/60 text-white hover:bg-black/80 flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : null}

            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-5xl max-h-full flex items-center justify-center"
            >
              {mode === "pictures" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/explorer/files/${activeItem.id}/content?mode=preview`}
                  alt={activeItem.name}
                  className="max-h-[82vh] max-w-full rounded-md object-contain shadow-2xl"
                />
              ) : (
                <video
                  key={activeItem.id}
                  src={`/api/explorer/files/${activeItem.id}/content?mode=preview`}
                  controls
                  autoPlay
                  className="max-h-[80vh] w-full max-w-4xl rounded-md bg-black shadow-2xl"
                />
              )}
            </div>

            {activeIndex !== null && activeIndex < visibleItems.length - 1 ? (
              <button
                type="button"
                aria-label="Next item"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIndex((i) =>
                    i !== null
                      ? Math.min(visibleItems.length - 1, i + 1)
                      : null
                  );
                }}
                className="absolute right-3 z-10 h-10 w-10 rounded-full bg-black/60 text-white hover:bg-black/80 flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
