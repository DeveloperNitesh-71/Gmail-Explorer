"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownUp,
  Calendar,
  Download,
  Eye,
  LayoutGrid,
  Link2,
  List as ListIcon,
  Paperclip,
  RefreshCw,
  Search,
} from "lucide-react";
import type {
  AttachmentCategory,
  AttachmentRecord,
  ConnectedAccountSafe,
} from "@/types/database";
import {
  formatBytes,
  formatDateShort,
  type DateFilterPreset,
} from "@/lib/explorer/format";
import { FileTypeIcon } from "@/components/explorer/file-icon";
import {
  AttachmentPreviewModal,
  isPreviewableAttachmentMime,
} from "@/components/mail/attachment-preview-modal";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type CategoryFilter = "all" | AttachmentCategory;
type AttachmentSort = "date:desc" | "date:asc" | "name:asc" | "size:desc";

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "image", label: "Images" },
  { id: "video", label: "Videos" },
  { id: "pdf", label: "PDFs" },
  { id: "document", label: "Documents" },
  { id: "audio", label: "Audio" },
  { id: "archive", label: "ZIP Files" },
  { id: "other", label: "Other" },
];

export function AttachmentExplorer({
  initialAttachments,
  accounts,
}: {
  initialAttachments: AttachmentRecord[];
  accounts: ConnectedAccountSafe[];
}) {
  const router = useRouter();
  const [attachments, setAttachments] =
    React.useState<AttachmentRecord[]>(initialAttachments);
  const [category, setCategory] = React.useState<CategoryFilter>("all");
  const [accountFilter, setAccountFilter] = React.useState("all");
  const [datePreset, setDatePreset] = React.useState<DateFilterPreset>("all");
  const [referenceNowMs, setReferenceNowMs] = React.useState(() => Date.now());
  const [sort, setSort] = React.useState<AttachmentSort>("date:desc");
  const [viewMode, setViewMode] = React.useState<"list" | "grid">("list");
  const [query, setQuery] = React.useState("");
  const [previewItem, setPreviewItem] = React.useState<AttachmentRecord | null>(
    null
  );
  const [syncing, setSyncing] = React.useState(false);
  const [statusNote, setStatusNote] = React.useState<string | null>(null);

  const accountEmailById = React.useMemo(
    () => new Map(accounts.map((a) => [a.id, a.email])),
    [accounts]
  );

  const countsByCategory = React.useMemo(() => {
    const counts = new Map<CategoryFilter, number>([["all", attachments.length]]);
    for (const att of attachments) {
      counts.set(
        att.attachment_category,
        (counts.get(att.attachment_category) ?? 0) + 1
      );
    }
    return counts;
  }, [attachments]);

  const visibleAttachments = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    let minDateMs: number | null = null;
    if (datePreset === "today") {
      const start = new Date(referenceNowMs);
      start.setUTCHours(0, 0, 0, 0);
      minDateMs = start.getTime();
    } else if (datePreset === "7d") {
      minDateMs = referenceNowMs - 7 * 24 * 60 * 60 * 1000;
    } else if (datePreset === "30d") {
      minDateMs = referenceNowMs - 30 * 24 * 60 * 60 * 1000;
    } else if (datePreset === "365d") {
      minDateMs = referenceNowMs - 365 * 24 * 60 * 60 * 1000;
    }

    const filtered = attachments.filter((att) => {
      if (category !== "all" && att.attachment_category !== category) {
        return false;
      }
      if (
        accountFilter !== "all" &&
        att.connected_account_id !== accountFilter
      ) {
        return false;
      }
      if (
        minDateMs !== null &&
        new Date(att.email_date).getTime() < minDateMs
      ) {
        return false;
      }
      if (q) {
        const acct = accountEmailById.get(att.connected_account_id) ?? "";
        const hay = `${att.filename} ${att.email_subject ?? ""} ${att.sender_email ?? ""} ${acct}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sort) {
        case "date:asc":
          return (
            new Date(a.email_date).getTime() - new Date(b.email_date).getTime()
          );
        case "name:asc":
          return a.filename.localeCompare(b.filename, undefined, {
            sensitivity: "base",
          });
        case "size:desc":
          return b.size_bytes - a.size_bytes;
        case "date:desc":
        default:
          return (
            new Date(b.email_date).getTime() - new Date(a.email_date).getTime()
          );
      }
    });
  }, [
    attachments,
    category,
    accountFilter,
    datePreset,
    referenceNowMs,
    query,
    sort,
    accountEmailById,
  ]);

  const handleSyncGmail = async () => {
    setSyncing(true);
    setStatusNote(null);
    try {
      const res = await fetch("/api/sync/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "gmail",
          ...(accountFilter !== "all" ? { accountId: accountFilter } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusNote(data.error ?? "Failed to sync Gmail attachments.");
      } else {
        const listRes = await fetch("/api/gmail/attachments");
        const listData = await listRes.json();
        if (listRes.ok && Array.isArray(listData.attachments)) {
          setAttachments(listData.attachments);
        }
        setStatusNote("Gmail attachments synchronized.");
        router.refresh();
      }
    } catch {
      setStatusNote("Network error syncing Gmail.");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Toolbar */}
      <div className="shrink-0 border-b border-border-subtle bg-surface px-3 sm:px-4 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={accounts.length === 0 || syncing}
              onClick={handleSyncGmail}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", syncing && "animate-spin")}
              />
              {syncing ? "Syncing…" : "Sync Gmail"}
            </Button>

            <div className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-alt px-2 h-8">
              <ArrowDownUp className="h-3.5 w-3.5 text-ink-muted" />
              <select
                aria-label="Sort attachments"
                value={sort}
                onChange={(e) => setSort(e.target.value as AttachmentSort)}
                className="bg-transparent text-xs text-ink focus:outline-none"
              >
                <option value="date:desc">Date (Newest)</option>
                <option value="date:asc">Date (Oldest)</option>
                <option value="name:asc">Name (A-Z)</option>
                <option value="size:desc">Size (Largest)</option>
              </select>
            </div>

            <div className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-alt px-2 h-8">
              <Calendar className="h-3.5 w-3.5 text-ink-muted" />
              <select
                aria-label="Filter attachments by date"
                value={datePreset}
                onChange={(e) => {
                  setReferenceNowMs(Date.now());
                  setDatePreset(e.target.value as DateFilterPreset);
                }}
                className="bg-transparent text-xs text-ink focus:outline-none"
              >
                <option value="all">All dates</option>
                <option value="today">Today</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="365d">Last 12 months</option>
              </select>
            </div>

            {accounts.length > 0 ? (
              <select
                aria-label="Filter attachments by account"
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="h-8 rounded-md border border-border-subtle bg-surface-alt px-2 text-xs text-ink focus:outline-none max-w-[180px]"
              >
                <option value="all">All Gmail accounts</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.account_label || acc.email}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-ink-muted absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search file, subject, sender…"
                aria-label="Search attachments"
                className="h-8 w-44 sm:w-56 rounded-md border border-border-subtle bg-surface-alt pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>

            <div className="inline-flex rounded-md border border-border-subtle bg-surface-alt p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                title="Grid view"
                aria-label="Grid view"
                className={cn(
                  "h-7 w-7 rounded inline-flex items-center justify-center cursor-pointer",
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
                  "h-7 w-7 rounded inline-flex items-center justify-center cursor-pointer",
                  viewMode === "list"
                    ? "bg-surface text-accent shadow-2xs"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                <ListIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-xs">
          {CATEGORY_TABS.map((tab) => {
            const count = countsByCategory.get(tab.id) ?? 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={cn(
                  "px-2.5 py-1 rounded-md whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5",
                  category === tab.id
                    ? "bg-selected text-accent font-medium border border-accent/25"
                    : "text-ink-secondary hover:bg-hover hover:text-ink"
                )}
              >
                <span>{tab.label}</span>
                <span className="text-[10px] text-ink-muted">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {statusNote ? (
        <div className="shrink-0 bg-selected/60 border-b border-border-subtle px-4 py-1.5 text-xs text-ink flex items-center justify-between">
          <span>{statusNote}</span>
          <button
            type="button"
            onClick={() => setStatusNote(null)}
            className="text-ink-muted hover:text-ink cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        {visibleAttachments.length === 0 ? (
          <Card className="p-10 flex flex-col items-center justify-center text-center space-y-3 max-w-lg mx-auto my-8">
            <div className="h-12 w-12 rounded-xl border border-border-subtle bg-surface-alt flex items-center justify-center text-ink-muted">
              <Paperclip className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">
                {accounts.length === 0
                  ? "No Gmail accounts connected"
                  : "No attachments found"}
              </h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                {accounts.length === 0
                  ? "Connect a Google account and sync Gmail to index email attachments."
                  : "Sync Gmail or clear filters to browse images, videos, PDFs, documents, audio, and ZIP archives."}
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
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleSyncGmail}
                disabled={syncing}
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", syncing && "animate-spin")}
                />
                Sync Gmail Now
              </Button>
            )}
          </Card>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {visibleAttachments.map((att) => {
              const previewable = isPreviewableAttachmentMime(att.mime_type);
              const accountEmail =
                accountEmailById.get(att.connected_account_id) ?? "Gmail";
              return (
                <Card
                  key={att.id}
                  className="p-3.5 flex flex-col gap-2.5 hover:border-border-strong transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="h-10 w-10 rounded-lg bg-surface-alt border border-border-subtle flex items-center justify-center shrink-0">
                      <FileTypeIcon
                        kind="file"
                        mimeType={att.mime_type}
                        className="h-5 w-5"
                      />
                    </div>
                    <Badge>{att.attachment_category}</Badge>
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <p
                      title={att.filename}
                      className="text-xs font-semibold text-ink truncate"
                    >
                      {att.filename}
                    </p>
                    <p
                      title={att.email_subject ?? ""}
                      className="text-[11px] text-ink-secondary truncate"
                    >
                      {att.email_subject || "(No Subject)"}
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {att.sender_email || "Unknown sender"}
                    </p>
                  </div>

                  <div className="text-[11px] text-ink-muted flex items-center justify-between gap-2 pt-1 border-t border-border-subtle">
                    <span className="truncate">{accountEmail}</span>
                    <span className="whitespace-nowrap">
                      {formatBytes(att.size_bytes)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {previewable ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => setPreviewItem(att)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </Button>
                    ) : null}
                    <a
                      href={`/api/gmail/attachments/${att.id}?mode=download`}
                      className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover flex-1"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-alt text-ink-secondary">
                  <th className="px-4 py-2.5 font-medium">File</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell">
                    Email Subject
                  </th>
                  <th className="px-4 py-2.5 font-medium hidden sm:table-cell">
                    Sender
                  </th>
                  <th className="px-4 py-2.5 font-medium hidden lg:table-cell">
                    Gmail Account
                  </th>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium text-right">Size</th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleAttachments.map((att) => {
                  const previewable = isPreviewableAttachmentMime(att.mime_type);
                  return (
                    <tr
                      key={att.id}
                      className="border-b border-border-subtle last:border-b-0 hover:bg-hover"
                    >
                      <td className="px-4 py-2.5 font-medium text-ink">
                        <div className="flex items-center gap-2">
                          <FileTypeIcon
                            kind="file"
                            mimeType={att.mime_type}
                            className="h-4 w-4 shrink-0"
                          />
                          <span className="truncate max-w-[210px]">
                            {att.filename}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary hidden md:table-cell truncate max-w-[230px]">
                        {att.email_subject || "—"}
                      </td>
                      <td className="px-4 py-2.5 text-ink-muted hidden sm:table-cell truncate max-w-[170px]">
                        {att.sender_email || "—"}
                      </td>
                      <td className="px-4 py-2.5 hidden lg:table-cell">
                        <Badge>
                          {accountEmailById.get(att.connected_account_id) ??
                            "Gmail"}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-ink-muted whitespace-nowrap">
                        {formatDateShort(att.email_date)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-ink-muted whitespace-nowrap">
                        {formatBytes(att.size_bytes)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {previewable ? (
                            <button
                              type="button"
                              onClick={() => setPreviewItem(att)}
                              title="Preview attachment"
                              className="inline-flex items-center gap-1 h-7 px-2 rounded border border-border-subtle bg-surface-alt text-[11px] font-medium text-ink hover:bg-hover cursor-pointer"
                            >
                              <Eye className="h-3 w-3" />
                              Preview
                            </button>
                          ) : null}
                          <a
                            href={`/api/gmail/attachments/${att.id}?mode=download`}
                            title="Download attachment"
                            className="inline-flex items-center gap-1 h-7 px-2 rounded bg-accent text-accent-fg text-[11px] font-medium hover:bg-accent-hover"
                          >
                            <Download className="h-3 w-3" />
                            Save
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      <div className="shrink-0 h-6 border-t border-border-subtle bg-surface-alt px-3.5 flex items-center justify-between text-[11px] text-ink-muted">
        <span>
          {visibleAttachments.length} attachment
          {visibleAttachments.length === 1 ? "" : "s"}
        </span>
        <span>On-demand Gmail fetch (zero duplicate binary storage)</span>
      </div>

      <AttachmentPreviewModal
        attachment={previewItem}
        accountEmail={
          previewItem
            ? accountEmailById.get(previewItem.connected_account_id)
            : undefined
        }
        onClose={() => setPreviewItem(null)}
      />
    </div>
  );
}
