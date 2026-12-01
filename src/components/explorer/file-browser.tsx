"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownUp,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FolderPlus,
  HardDrive,
  Info,
  LayoutGrid,
  List as ListIcon,
  Link2,
  MoveRight,
  PanelRight,
  Pencil,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import {
  filterExplorerItems,
  formatBytes,
  formatDateShort,
  getFriendlyFileType,
  sortExplorerItems,
  type DateFilterPreset,
  type ExplorerItem,
  type ExplorerSortDir,
  type ExplorerSortKey,
} from "@/lib/explorer/format";
import type { ConnectedAccountSafe } from "@/types/database";
import { FileTypeIcon } from "@/components/explorer/file-icon";
import { FilePreviewModal } from "@/components/explorer/file-preview-modal";
import { SyncDriveButton } from "@/components/explorer/sync-drive-button";
import { UploadModal } from "@/components/explorer/upload-modal";
import {
  MoveOrCopyModal,
  NewFolderModal,
  RenameModal,
} from "@/components/explorer/file-action-modals";
import { Badge } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface ContextMenuState {
  x: number;
  y: number;
  item: ExplorerItem;
}

function GridThumbnail({ item }: { item: ExplorerItem }) {
  const [failed, setFailed] = React.useState(false);

  if (
    item.kind === "file" &&
    item.hasThumbnail &&
    item.sourceProvider === "google_drive" &&
    !failed
  ) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/explorer/files/${item.id}/content?mode=thumbnail`}
        alt={item.name}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-14 w-full object-cover rounded border border-border-subtle bg-surface-alt"
      />
    );
  }

  return (
    <FileTypeIcon
      kind={item.kind}
      mimeType={item.mimeType}
      className="h-10 w-10"
    />
  );
}

export function FileBrowser({
  title,
  emptyTitle,
  emptyDescription,
  items,
  accounts,
  initialViewMode = "grid",
  initialQuery = "",
  showCategoryFilter = true,
  isTrashView = false,
  syncAccountId,
  currentFolderId,
  driveBreadcrumbs,
}: {
  title: string;
  emptyTitle: string;
  emptyDescription: string;
  items: ExplorerItem[];
  accounts: ConnectedAccountSafe[];
  initialViewMode?: "grid" | "list";
  initialQuery?: string;
  showCategoryFilter?: boolean;
  isTrashView?: boolean;
  syncAccountId?: string;
  currentFolderId?: string;
  driveBreadcrumbs?: Array<{ id: string; name: string; isRoot: boolean }>;
}) {
  const router = useRouter();
  const [viewMode, setViewMode] = React.useState<"grid" | "list">(
    initialViewMode
  );
  const [sortBy, setSortBy] = React.useState<ExplorerSortKey>("modified");
  const [sortDir, setSortDir] = React.useState<ExplorerSortDir>("desc");
  const [query, setQuery] = React.useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [accountFilter, setAccountFilter] = React.useState("all");
  const [datePreset, setDatePreset] = React.useState<DateFilterPreset>("all");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [lastSelectedIndex, setLastSelectedIndex] = React.useState<number | null>(
    null
  );
  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const [contextMenu, setContextMenu] = React.useState<ContextMenuState | null>(
    null
  );
  const [previewItem, setPreviewItem] = React.useState<ExplorerItem | null>(null);
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [newFolderOpen, setNewFolderOpen] = React.useState(false);
  const [renameItem, setRenameItem] = React.useState<ExplorerItem | null>(null);
  const [moveCopyState, setMoveCopyState] = React.useState<{
    item: ExplorerItem;
    mode: "move" | "copy";
  } | null>(null);
  const [statusNote, setStatusNote] = React.useState<string | null>(null);
  const [mutatingId, setMutatingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener("click", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, []);

  const visibleItems = React.useMemo(() => {
    const filtered = filterExplorerItems(items, {
      query,
      categoryFilter,
      accountIdFilter: accountFilter,
      datePreset,
    });
    return sortExplorerItems(filtered, sortBy, sortDir);
  }, [items, query, categoryFilter, accountFilter, datePreset, sortBy, sortDir]);

  const handleSortHeader = (key: ExplorerSortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  };

  const handleSelectItem = (
    e: React.MouseEvent,
    item: ExplorerItem,
    index: number
  ) => {
    e.stopPropagation();

    if (e.shiftKey && lastSelectedIndex !== null) {
      const start = Math.min(lastSelectedIndex, index);
      const end = Math.max(lastSelectedIndex, index);
      const next = new Set(selectedIds);
      for (let i = start; i <= end; i += 1) {
        const target = visibleItems[i];
        if (target) next.add(target.id);
      }
      setSelectedIds(next);
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      const next = new Set(selectedIds);
      if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      setSelectedIds(next);
      setLastSelectedIndex(index);
      return;
    }

    setSelectedIds(new Set([item.id]));
    setLastSelectedIndex(index);
  };

  const handleToggleCheckbox = (
    e: React.MouseEvent,
    item: ExplorerItem,
    index: number
  ) => {
    e.stopPropagation();
    const next = new Set(selectedIds);
    if (next.has(item.id)) {
      next.delete(item.id);
    } else {
      next.add(item.id);
    }
    setSelectedIds(next);
    setLastSelectedIndex(index);
  };

  const handleOpenItem = (item: ExplorerItem) => {
    setContextMenu(null);
    if (item.kind === "folder") {
      router.push(`/this-pc/${item.accountId}/${item.id}`);
      return;
    }
    setPreviewItem(item);
  };

  const handleContextMenu = (e: React.MouseEvent, item: ExplorerItem) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedIds.has(item.id)) {
      setSelectedIds(new Set([item.id]));
    }
    const maxX = typeof window !== "undefined" ? window.innerWidth - 220 : e.clientX;
    const maxY = typeof window !== "undefined" ? window.innerHeight - 320 : e.clientY;
    setContextMenu({
      x: Math.max(8, Math.min(e.clientX, maxX)),
      y: Math.max(8, Math.min(e.clientY, maxY)),
      item,
    });
  };

  const handleToggleFavorite = async (item: ExplorerItem) => {
    setContextMenu(null);
    setMutatingId(item.id);
    setStatusNote(null);
    try {
      const res = await fetch("/api/explorer/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: item.id,
          itemType: item.kind,
          favorite: !item.isFavorite,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusNote(data.error ?? "Failed to update favorite.");
      } else {
        setStatusNote(
          data.favorite
            ? `Pinned "${item.name}" to Favorites.`
            : `Removed "${item.name}" from Favorites.`
        );
        router.refresh();
      }
    } catch {
      setStatusNote("Network error updating favorite.");
    } finally {
      setMutatingId(null);
    }
  };

  const handleTrashOrRestore = async (
    item: ExplorerItem,
    action: "trash" | "restore"
  ) => {
    setContextMenu(null);
    setMutatingId(item.id);
    setStatusNote(null);
    try {
      const res = await fetch(`/api/explorer/files/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: item.kind, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusNote(data.error ?? "Failed to update trash state.");
      } else {
        setStatusNote(
          action === "trash"
            ? `Moved "${item.name}" to Trash.`
            : `Restored "${item.name}" from Trash.`
        );
        router.refresh();
      }
    } catch {
      setStatusNote("Network error updating item.");
    } finally {
      setMutatingId(null);
    }
  };

  const handleDeletePermanent = async (item: ExplorerItem) => {
    setContextMenu(null);
    setMutatingId(item.id);
    setStatusNote(null);
    try {
      const res = await fetch(
        `/api/explorer/files/${item.id}?kind=${item.kind}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        setStatusNote(data.error ?? "Unable to permanently delete item.");
      } else {
        setStatusNote(`Permanently deleted "${item.name}".`);
        router.refresh();
      }
    } catch {
      setStatusNote("Network error deleting item.");
    } finally {
      setMutatingId(null);
    }
  };

  const selectedItems = visibleItems.filter((item) =>
    selectedIds.has(item.id)
  );
  const primarySelected = selectedItems.length === 1 ? selectedItems[0] : null;

  return (
    <div
      className="flex-1 flex flex-col min-h-0"
      onClick={() => setSelectedIds(new Set())}
    >
      {/* Optional Drive Folder Breadcrumb Header */}
      {driveBreadcrumbs && syncAccountId ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 border-b border-border-subtle bg-surface-alt px-3 sm:px-4 py-2 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-1 overflow-x-auto text-xs">
            <Link
              href="/this-pc"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-hover text-ink-secondary hover:text-ink whitespace-nowrap"
            >
              <HardDrive className="h-3.5 w-3.5" />
              This PC
            </Link>
            <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" />
            <Link
              href={`/this-pc/${syncAccountId}`}
              className="px-1.5 py-0.5 rounded hover:bg-hover text-ink-secondary hover:text-ink whitespace-nowrap"
            >
              {title}
            </Link>
            {driveBreadcrumbs.map((crumb, idx) => {
              const isLast = idx === driveBreadcrumbs.length - 1;
              const href = crumb.isRoot
                ? `/this-pc/${syncAccountId}`
                : `/this-pc/${syncAccountId}/${crumb.id}`;
              return (
                <React.Fragment key={crumb.id}>
                  <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                  <Link
                    href={href}
                    className={cn(
                      "px-1.5 py-0.5 rounded hover:bg-hover whitespace-nowrap",
                      isLast
                        ? "font-medium text-ink"
                        : "text-ink-secondary hover:text-ink"
                    )}
                  >
                    {crumb.name}
                  </Link>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Windows 11 Command Bar */}
      <div
        className="shrink-0 border-b border-border-subtle bg-surface px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          {accounts.length > 0 ? (
            <SyncDriveButton accountId={syncAccountId} />
          ) : null}

          <button
            type="button"
            disabled={accounts.length === 0 || isTrashView}
            onClick={() => setNewFolderOpen(true)}
            title={
              accounts.length === 0
                ? "Connect a Google account first"
                : "Create folder in Google Drive"
            }
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium text-ink bg-surface-alt border border-border-subtle hover:bg-hover disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5 text-accent" />
            <span>New</span>
          </button>

          <button
            type="button"
            disabled={accounts.length === 0 || isTrashView}
            onClick={() => setUploadOpen(true)}
            title={
              accounts.length === 0
                ? "Connect a Google account first"
                : "Upload files (manual or auto-select highest storage)"
            }
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium text-ink bg-surface-alt border border-border-subtle hover:bg-hover disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-accent" />
            <span>Upload</span>
          </button>

          <div className="h-5 w-px bg-border-subtle mx-1 hidden sm:block" />

          <div className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-alt px-2 h-8">
            <ArrowDownUp className="h-3.5 w-3.5 text-ink-muted" />
            <select
              aria-label="Sort items by"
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
              <option value="modified:desc">Date modified (Newest)</option>
              <option value="modified:asc">Date modified (Oldest)</option>
              <option value="name:asc">Name (A-Z)</option>
              <option value="name:desc">Name (Z-A)</option>
              <option value="size:desc">Size (Largest)</option>
              <option value="size:asc">Size (Smallest)</option>
              <option value="type:asc">Type (A-Z)</option>
            </select>
          </div>

          <select
            aria-label="Filter by date"
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DateFilterPreset)}
            className="h-8 rounded-md border border-border-subtle bg-surface-alt px-2 text-xs text-ink focus:outline-none cursor-pointer"
          >
            <option value="all">All dates</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="365d">Last 12 months</option>
          </select>

          {showCategoryFilter ? (
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8 rounded-md border border-border-subtle bg-surface-alt px-2 text-xs text-ink focus:outline-none cursor-pointer"
            >
              <option value="all">All types</option>
              <option value="folder">Folders</option>
              <option value="image">Images</option>
              <option value="video">Videos</option>
              <option value="document">Documents</option>
              <option value="google_native">Google Docs</option>
              <option value="audio">Audio</option>
              <option value="archive">Archives</option>
            </select>
          ) : null}

          {accounts.length > 1 && !syncAccountId ? (
            <select
              aria-label="Filter by account"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="h-8 rounded-md border border-border-subtle bg-surface-alt px-2 text-xs text-ink focus:outline-none cursor-pointer max-w-[180px]"
            >
              <option value="all">All accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.email}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        {/* Search + View Toggle + Details Toggle */}
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-ink-muted absolute left-2.5 top-2.5 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Filter ${title.toLowerCase()}…`}
              aria-label={`Filter ${title}`}
              className="h-8 w-40 sm:w-52 rounded-md border border-border-subtle bg-surface-alt pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div className="inline-flex rounded-md border border-border-subtle bg-surface-alt p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              title="Grid view"
              aria-label="Grid view"
              className={cn(
                "h-7 w-7 rounded inline-flex items-center justify-center transition-colors cursor-pointer",
                viewMode === "grid"
                  ? "bg-surface text-accent shadow-2xs"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              title="List view"
              aria-label="List view"
              className={cn(
                "h-7 w-7 rounded inline-flex items-center justify-center transition-colors cursor-pointer",
                viewMode === "list"
                  ? "bg-surface text-accent shadow-2xs"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              <ListIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDetailsOpen((o) => !o)}
            title="Toggle details pane"
            aria-label="Toggle details pane"
            className={cn(
              "inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer",
              detailsOpen
                ? "border-accent/35 bg-selected text-accent"
                : "border-border-subtle bg-surface-alt text-ink-secondary hover:bg-hover hover:text-ink"
            )}
          >
            <PanelRight className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Details</span>
          </button>
        </div>
      </div>

      {statusNote ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 bg-selected/60 border-b border-border-subtle px-4 py-1.5 text-xs text-ink flex items-center justify-between"
        >
          <span>{statusNote}</span>
          <button
            type="button"
            onClick={() => setStatusNote(null)}
            className="text-ink-muted hover:text-ink ml-3 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Main Content + Optional Right Details Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-3 sm:p-5">
          {visibleItems.length === 0 ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <div className="h-12 w-12 rounded-xl border border-border-subtle bg-surface flex items-center justify-center text-ink-muted">
                <FileTypeIcon
                  kind="folder"
                  mimeType="application/vnd.google-apps.folder"
                  className="h-6 w-6"
                />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-ink">
                  {accounts.length === 0
                    ? "No Google accounts connected"
                    : emptyTitle}
                </h2>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  {accounts.length === 0
                    ? "Connect a Google account to synchronize your Drive folders, files, and media into this explorer."
                    : emptyDescription}
                </p>
              </div>
              {accounts.length === 0 ? (
                <Link
                  href="/accounts"
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Go to Connected Accounts
                </Link>
              ) : (
                <SyncDriveButton accountId={syncAccountId} label="Sync Drive Now" />
              )}
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2.5">
              {visibleItems.map((item, idx) => {
                const isSelected = selectedIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={(e) => handleSelectItem(e, item, idx)}
                    onDoubleClick={() => handleOpenItem(item)}
                    onContextMenu={(e) => handleContextMenu(e, item)}
                    className={cn(
                      "group relative rounded-lg border p-3 flex flex-col gap-2 transition-colors select-none cursor-default",
                      isSelected
                        ? "border-accent bg-selected"
                        : "border-border-subtle bg-surface hover:bg-hover",
                      mutatingId === item.id && "opacity-60"
                    )}
                  >
                    <button
                      type="button"
                      aria-label={`Select ${item.name}`}
                      onClick={(e) => handleToggleCheckbox(e, item, idx)}
                      className={cn(
                        "absolute top-2 left-2 z-10 h-4 w-4 rounded border flex items-center justify-center transition-opacity cursor-pointer",
                        isSelected
                          ? "opacity-100 bg-accent border-accent text-accent-fg"
                          : "opacity-0 group-hover:opacity-100 border-border-strong bg-surface"
                      )}
                    >
                      {isSelected ? <Check className="h-3 w-3" /> : null}
                    </button>

                    {item.isFavorite ? (
                      <Star className="absolute top-2 right-2 h-3.5 w-3.5 text-amber-500 fill-amber-400" />
                    ) : null}

                    <div className="h-14 flex items-center justify-center overflow-hidden">
                      <GridThumbnail item={item} />
                    </div>

                    <div className="space-y-1 text-center min-w-0">
                      <p
                        title={item.name}
                        className="text-xs font-medium text-ink truncate"
                      >
                        {item.name}
                      </p>
                      <p className="text-[11px] text-ink-muted truncate">
                        {item.kind === "folder"
                          ? item.accountEmail
                          : `${item.isGoogleNative ? "Google Doc" : formatBytes(item.sizeBytes)} · ${item.accountEmail}`}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-border-subtle bg-surface overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border-subtle bg-surface-alt text-ink-secondary">
                    <th className="w-9 px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label="Select all items"
                        checked={
                          visibleItems.length > 0 &&
                          selectedIds.size === visibleItems.length
                        }
                        onChange={(e) => {
                          e.stopPropagation();
                          if (e.target.checked) {
                            setSelectedIds(
                              new Set(visibleItems.map((i) => i.id))
                            );
                          } else {
                            setSelectedIds(new Set());
                          }
                        }}
                        className="rounded border-border-strong cursor-pointer"
                      />
                    </th>
                    <th
                      onClick={() => handleSortHeader("name")}
                      className="px-3 py-2 font-medium cursor-pointer hover:text-ink"
                    >
                      Name
                    </th>
                    <th className="px-3 py-2 font-medium hidden md:table-cell">
                      Source Account
                    </th>
                    <th
                      onClick={() => handleSortHeader("modified")}
                      className="px-3 py-2 font-medium cursor-pointer hover:text-ink hidden sm:table-cell"
                    >
                      Date modified
                    </th>
                    <th
                      onClick={() => handleSortHeader("type")}
                      className="px-3 py-2 font-medium cursor-pointer hover:text-ink hidden lg:table-cell"
                    >
                      Type
                    </th>
                    <th
                      onClick={() => handleSortHeader("size")}
                      className="px-3 py-2 font-medium text-right cursor-pointer hover:text-ink"
                    >
                      Size
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item, idx) => {
                    const isSelected = selectedIds.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        onClick={(e) => handleSelectItem(e, item, idx)}
                        onDoubleClick={() => handleOpenItem(item)}
                        onContextMenu={(e) => handleContextMenu(e, item)}
                        className={cn(
                          "border-b border-border-subtle last:border-b-0 transition-colors select-none cursor-default",
                          isSelected ? "bg-selected" : "hover:bg-hover",
                          mutatingId === item.id && "opacity-60"
                        )}
                      >
                        <td
                          className="px-3 py-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.name}`}
                            checked={isSelected}
                            onChange={() => {
                              const next = new Set(selectedIds);
                              if (next.has(item.id)) next.delete(item.id);
                              else next.add(item.id);
                              setSelectedIds(next);
                            }}
                            className="rounded border-border-strong cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-2 font-medium text-ink">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileTypeIcon
                              kind={item.kind}
                              mimeType={item.mimeType}
                              className="h-4 w-4 shrink-0"
                            />
                            <span className="truncate max-w-[260px]">
                              {item.name}
                            </span>
                            {item.isFavorite ? (
                              <Star className="h-3 w-3 text-amber-500 fill-amber-400 shrink-0" />
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-ink-secondary hidden md:table-cell">
                          {item.accountEmail}
                        </td>
                        <td className="px-3 py-2 text-ink-muted hidden sm:table-cell whitespace-nowrap">
                          {formatDateShort(item.modifiedAt)}
                        </td>
                        <td className="px-3 py-2 text-ink-secondary hidden lg:table-cell">
                          {getFriendlyFileType(item.mimeType, item.kind)}
                        </td>
                        <td className="px-3 py-2 text-right text-ink-muted whitespace-nowrap">
                          {item.kind === "folder" || item.isGoogleNative
                            ? "—"
                            : formatBytes(item.sizeBytes)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Windows 11 Details / Properties Side Pane */}
        {detailsOpen ? (
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-72 shrink-0 border-l border-border-subtle bg-surface p-4 overflow-y-auto hidden md:block space-y-4"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Info className="h-4 w-4 text-accent" />
              <span>Details</span>
            </div>

            {primarySelected ? (
              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-surface-alt border border-border-subtle flex flex-col items-center text-center gap-2">
                  <FileTypeIcon
                    kind={primarySelected.kind}
                    mimeType={primarySelected.mimeType}
                    className="h-10 w-10"
                  />
                  <p className="text-xs font-semibold break-all">
                    {primarySelected.name}
                  </p>
                  <Badge>
                    {getFriendlyFileType(
                      primarySelected.mimeType,
                      primarySelected.kind
                    )}
                  </Badge>
                </div>

                <dl className="space-y-2.5 text-xs">
                  <div>
                    <dt className="text-ink-muted">Source account</dt>
                    <dd className="text-ink font-medium break-all">
                      {primarySelected.accountEmail}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Provider</dt>
                    <dd className="text-ink">
                      {primarySelected.sourceProvider === "google_photos"
                        ? "Google Photos Picker"
                        : "Google Drive"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Size</dt>
                    <dd className="text-ink">
                      {primarySelected.kind === "folder"
                        ? "Folder"
                        : primarySelected.isGoogleNative
                          ? "Google Workspace document"
                          : formatBytes(primarySelected.sizeBytes)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Modified</dt>
                    <dd className="text-ink">
                      {formatDateShort(primarySelected.modifiedAt)}
                    </dd>
                  </div>
                </dl>

                {primarySelected.kind === "file" ? (
                  <div className="pt-2 border-t border-border-subtle flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenItem(primarySelected)}
                      className="w-full h-8 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover cursor-pointer"
                    >
                      Open / Preview
                    </button>
                    {primarySelected.canDownload !== false ? (
                      <a
                        href={`/api/explorer/files/${primarySelected.id}/content?mode=download`}
                        className="w-full h-8 rounded-md border border-border-strong bg-surface-alt text-xs font-medium text-ink hover:bg-hover inline-flex items-center justify-center gap-1.5"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : selectedItems.length > 1 ? (
              <p className="text-xs text-ink-secondary">
                {selectedItems.length} items selected.
              </p>
            ) : (
              <div className="space-y-2 text-xs text-ink-secondary">
                <p className="font-medium text-ink">{title}</p>
                <p>
                  {visibleItems.length} item
                  {visibleItems.length === 1 ? "" : "s"} shown.
                </p>
                <p className="text-ink-muted">
                  Double-click a folder to open it, or double-click a file to
                  preview or export it.
                </p>
              </div>
            )}
          </aside>
        ) : null}
      </div>

      {/* Item count bar */}
      <div className="shrink-0 h-6 border-t border-border-subtle bg-surface-alt px-3.5 flex items-center justify-between text-[11px] text-ink-muted">
        <span>
          {visibleItems.length} item{visibleItems.length === 1 ? "" : "s"}
          {selectedItems.length > 0
            ? ` · ${selectedItems.length} selected`
            : ""}
        </span>
        <span className="capitalize">{viewMode} view</span>
      </div>

      {/* Right-click Context Menu */}
      {contextMenu ? (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-52 rounded-lg border border-border-strong bg-surface/95 backdrop-blur-md shadow-lg p-1 text-xs"
        >
          <button
            type="button"
            onClick={() => handleOpenItem(contextMenu.item)}
            className="w-full flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-hover text-ink cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5 text-ink-muted" />
            <span>
              {contextMenu.item.kind === "folder"
                ? "Open folder"
                : "Open / Preview"}
            </span>
          </button>

          {contextMenu.item.kind === "file" &&
          contextMenu.item.canDownload !== false ? (
            <a
              href={`/api/explorer/files/${contextMenu.item.id}/content?mode=download`}
              onClick={() => setContextMenu(null)}
              className="w-full flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-hover text-ink"
            >
              <Download className="h-3.5 w-3.5 text-ink-muted" />
              <span>Download</span>
            </a>
          ) : null}

          <button
            type="button"
            onClick={() => handleToggleFavorite(contextMenu.item)}
            className="w-full flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-hover text-ink cursor-pointer"
          >
            <Star
              className={cn(
                "h-3.5 w-3.5",
                contextMenu.item.isFavorite
                  ? "text-amber-500 fill-amber-400"
                  : "text-ink-muted"
              )}
            />
            <span>
              {contextMenu.item.isFavorite
                ? "Remove from Favorites"
                : "Add to Favorites"}
            </span>
          </button>

          <div className="my-1 border-t border-border-subtle" />

          <button
            type="button"
            disabled={contextMenu.item.canRename === false}
            onClick={() => {
              setRenameItem(contextMenu.item);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-hover text-ink disabled:opacity-40 cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 text-ink-muted" />
            <span>Rename</span>
          </button>
          <button
            type="button"
            disabled={contextMenu.item.sourceProvider !== "google_drive"}
            onClick={() => {
              setMoveCopyState({ item: contextMenu.item, mode: "move" });
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-hover text-ink disabled:opacity-40 cursor-pointer"
          >
            <MoveRight className="h-3.5 w-3.5 text-ink-muted" />
            <span>Move to…</span>
          </button>
          {contextMenu.item.kind === "file" ? (
            <button
              type="button"
              disabled={contextMenu.item.sourceProvider !== "google_drive"}
              onClick={() => {
                setMoveCopyState({ item: contextMenu.item, mode: "copy" });
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-hover text-ink disabled:opacity-40 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5 text-ink-muted" />
              <span>Copy to…</span>
            </button>
          ) : null}

          <div className="my-1 border-t border-border-subtle" />

          {isTrashView ? (
            <>
              <button
                type="button"
                onClick={() => handleTrashOrRestore(contextMenu.item, "restore")}
                className="w-full flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-hover text-ink cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5 text-ink-muted" />
                <span>Restore</span>
              </button>
              {contextMenu.item.canDelete ? (
                <button
                  type="button"
                  onClick={() => handleDeletePermanent(contextMenu.item)}
                  className="w-full flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-red-500/10 text-red-600 dark:text-red-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete permanently</span>
                </button>
              ) : null}
            </>
          ) : (
            <button
              type="button"
              disabled={contextMenu.item.canTrash === false}
              onClick={() => handleTrashOrRestore(contextMenu.item, "trash")}
              className="w-full flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-red-500/10 text-red-600 dark:text-red-400 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Move to Trash</span>
            </button>
          )}
        </div>
      ) : null}

      <FilePreviewModal item={previewItem} onClose={() => setPreviewItem(null)} />
      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        accounts={accounts}
        defaultAccountId={syncAccountId}
        defaultFolderId={currentFolderId}
      />
      <NewFolderModal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        accounts={accounts}
        defaultAccountId={syncAccountId}
        parentFolderId={currentFolderId}
      />
      <RenameModal
        key={renameItem?.id ?? "rename-closed"}
        item={renameItem}
        onClose={() => setRenameItem(null)}
      />
      <MoveOrCopyModal
        state={moveCopyState}
        onClose={() => setMoveCopyState(null)}
      />
    </div>
  );
}
