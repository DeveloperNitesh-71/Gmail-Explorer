"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowLeft,
  Calendar,
  Download,
  Forward,
  ImageOff,
  Inbox,
  Link2,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  RotateCcw,
  Search,
  Send,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type {
  AttachmentRecord,
  ConnectedAccountSafe,
  EmailRecord,
} from "@/types/database";
import { formatBytes, formatDateShort, type DateFilterPreset } from "@/lib/explorer/format";
import {
  AttachmentPreviewModal,
  isPreviewableAttachmentMime,
} from "@/components/mail/attachment-preview-modal";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type MailSection =
  | "all"
  | "primary"
  | "sent"
  | "drafts"
  | "starred"
  | "important"
  | "spam"
  | "trash"
  | "attachments";

const SECTIONS: Array<{ id: MailSection; label: string }> = [
  { id: "all", label: "All Inboxes" },
  { id: "primary", label: "Primary" },
  { id: "sent", label: "Sent" },
  { id: "drafts", label: "Drafts" },
  { id: "starred", label: "Starred" },
  { id: "important", label: "Important" },
  { id: "spam", label: "Spam" },
  { id: "trash", label: "Trash" },
  { id: "attachments", label: "Attachments" },
];

interface LoadedEmailDetail {
  email: EmailRecord;
  sanitizedHtmlDocument: string | null;
  textBody: string | null;
  messageIdHeader: string | null;
  attachments: AttachmentRecord[];
}

export function MailExplorer({
  initialEmails,
  accounts,
}: {
  initialEmails: EmailRecord[];
  accounts: ConnectedAccountSafe[];
}) {
  const router = useRouter();
  const [emails, setEmails] = React.useState<EmailRecord[]>(initialEmails);
  const [section, setSection] = React.useState<MailSection>("all");
  const [accountFilter, setAccountFilter] = React.useState("all");
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [datePreset, setDatePreset] = React.useState<DateFilterPreset>("all");
  const [referenceNowMs, setReferenceNowMs] = React.useState<number>(() => Date.now());
  const [query, setQuery] = React.useState("");

  const [selectedId, setSelectedId] = React.useState<string | null>(
    initialEmails[0]?.id ?? null
  );
  const [mobileReadingOpen, setMobileReadingOpen] = React.useState(false);
  const [previewAttachment, setPreviewAttachment] =
    React.useState<AttachmentRecord | null>(null);
  const [detail, setDetail] = React.useState<LoadedEmailDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [loadRemoteImages, setLoadRemoteImages] = React.useState(false);
  const [syncing, setSyncing] = React.useState(false);
  const [actionBusy, setActionBusy] = React.useState(false);
  const [statusNote, setStatusNote] = React.useState<string | null>(null);

  // Compose / Reply / Forward Modal state
  const [composeOpen, setComposeOpen] = React.useState(false);
  const [composeAccountId, setComposeAccountId] = React.useState(
    accounts[0]?.id ?? ""
  );
  const [composeTo, setComposeTo] = React.useState("");
  const [composeCc, setComposeCc] = React.useState("");
  const [composeSubject, setComposeSubject] = React.useState("");
  const [composeBody, setComposeBody] = React.useState("");
  const [composeThreadId, setComposeThreadId] = React.useState<string | undefined>(
    undefined
  );
  const [composeInReplyTo, setComposeInReplyTo] = React.useState<
    string | undefined
  >(undefined);
  const [sending, setSending] = React.useState(false);

  const accountEmailById = React.useMemo(
    () => new Map(accounts.map((a) => [a.id, a.email])),
    [accounts]
  );

  const filteredEmails = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const nowMs = referenceNowMs;
    let minDateMs: number | null = null;
    if (datePreset === "today") {
      const start = new Date(nowMs);
      start.setUTCHours(0, 0, 0, 0);
      minDateMs = start.getTime();
    } else if (datePreset === "7d") {
      minDateMs = nowMs - 7 * 24 * 60 * 60 * 1000;
    } else if (datePreset === "30d") {
      minDateMs = nowMs - 30 * 24 * 60 * 60 * 1000;
    }

    return emails.filter((e) => {
      if (accountFilter !== "all" && e.connected_account_id !== accountFilter) {
        return false;
      }
      if (unreadOnly && e.is_read) return false;
      if (minDateMs !== null && new Date(e.internal_date).getTime() < minDateMs) {
        return false;
      }

      switch (section) {
        case "primary":
          if (e.is_trash || e.is_spam || !e.label_ids.includes("INBOX")) {
            return false;
          }
          break;
        case "sent":
          if (!e.is_sent || e.is_trash) return false;
          break;
        case "drafts":
          if (!e.is_draft || e.is_trash) return false;
          break;
        case "starred":
          if (!e.is_starred || e.is_trash) return false;
          break;
        case "important":
          if (!e.is_important || e.is_trash) return false;
          break;
        case "spam":
          if (!e.is_spam) return false;
          break;
        case "trash":
          if (!e.is_trash) return false;
          break;
        case "attachments":
          if (!e.has_attachments || e.is_trash) return false;
          break;
        default:
          if (e.is_trash || e.is_spam) return false;
          break;
      }

      if (q) {
        const recipients = [
          ...e.to_addresses.map((r) => `${r.name ?? ""} ${r.email}`),
          ...e.cc_addresses.map((r) => `${r.name ?? ""} ${r.email}`),
        ].join(" ");
        const acctEmail = accountEmailById.get(e.connected_account_id) ?? "";
        const hay = `${e.subject} ${e.from_name ?? ""} ${e.from_email} ${recipients} ${e.snippet ?? ""} ${acctEmail}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    emails,
    accountFilter,
    unreadOnly,
    datePreset,
    referenceNowMs,
    section,
    query,
    accountEmailById,
  ]);

  React.useEffect(() => {
    if (!selectedId) return;

    let cancelled = false;
    fetch(
      `/api/gmail/messages/${selectedId}?loadImages=${loadRemoteImages ? "true" : "false"}`
    )
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (res.ok) {
          setDetail(data as LoadedEmailDetail);
        } else {
          setStatusNote(data.error ?? "Failed to load email body.");
        }
      })
      .catch(() => {
        if (!cancelled) setStatusNote("Network error loading email.");
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, loadRemoteImages]);

  const activeDetail = selectedId && detail?.email.id === selectedId ? detail : null;

  const handleSelectEmail = (email: EmailRecord) => {
    setLoadRemoteImages(false);
    setDetailLoading(true);
    setSelectedId(email.id);
    setMobileReadingOpen(true);
    if (!email.is_read) {
      // Optimistically mark read via API in background
      void handleMessageAction(email.id, "markRead", true);
    }
  };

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
        setStatusNote(data.error ?? "Gmail synchronization failed.");
      } else {
        const listRes = await fetch("/api/gmail/messages?section=all");
        const listData = await listRes.json();
        if (listRes.ok && Array.isArray(listData.emails)) {
          setEmails(listData.emails);
        }
        const total = ((data.results ?? []) as Array<{ itemsProcessed?: number }>).reduce(
          (acc, r) => acc + (r.itemsProcessed ?? 0),
          0
        );
        setStatusNote(`Gmail synced (${total} message updates).`);
        router.refresh();
      }
    } catch {
      setStatusNote("Network error synchronizing Gmail.");
    } finally {
      setSyncing(false);
    }
  };

  const handleMessageAction = async (
    emailId: string,
    action:
      | "markRead"
      | "markUnread"
      | "star"
      | "unstar"
      | "archive"
      | "trash"
      | "untrash",
    silent = false
  ) => {
    if (!silent) setActionBusy(true);
    try {
      const res = await fetch(`/api/gmail/messages/${emailId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (!silent) setStatusNote(data.error ?? "Gmail action failed.");
        return;
      }
      const updated = data.email as EmailRecord;
      setEmails((prev) => prev.map((m) => (m.id === emailId ? updated : m)));
      if (detail?.email.id === emailId) {
        setDetail((prev) => (prev ? { ...prev, email: updated } : null));
      }
    } catch {
      if (!silent) setStatusNote("Network error updating message.");
    } finally {
      if (!silent) setActionBusy(false);
    }
  };

  const handleDeletePermanent = async (emailId: string) => {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/gmail/messages/${emailId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setEmails((prev) => prev.filter((m) => m.id !== emailId));
        setSelectedId(null);
        setDetail(null);
        setStatusNote("Message permanently deleted.");
      }
    } finally {
      setActionBusy(false);
    }
  };

  const openComposeNew = () => {
    setComposeAccountId(
      accountFilter !== "all" ? accountFilter : (accounts[0]?.id ?? "")
    );
    setComposeTo("");
    setComposeCc("");
    setComposeSubject("");
    setComposeBody("");
    setComposeThreadId(undefined);
    setComposeInReplyTo(undefined);
    setComposeOpen(true);
  };

  const openReplyOrForward = (mode: "reply" | "forward") => {
    if (!activeDetail) return;
    const msg = activeDetail.email;
    setComposeAccountId(msg.connected_account_id);
    if (mode === "reply") {
      setComposeTo(msg.from_email);
      setComposeCc("");
      setComposeSubject(
        msg.subject.toLowerCase().startsWith("re:")
          ? msg.subject
          : `Re: ${msg.subject}`
      );
      setComposeBody(
        `\n\n--- On ${formatDateShort(msg.internal_date)}, ${msg.from_email} wrote ---\n${activeDetail.textBody ?? msg.snippet ?? ""}`
      );
      setComposeThreadId(msg.gmail_thread_id);
      setComposeInReplyTo(activeDetail.messageIdHeader ?? undefined);
    } else {
      setComposeTo("");
      setComposeCc("");
      setComposeSubject(
        msg.subject.toLowerCase().startsWith("fwd:")
          ? msg.subject
          : `Fwd: ${msg.subject}`
      );
      setComposeBody(
        `\n\n--- Forwarded message ---\nFrom: ${msg.from_email}\nDate: ${formatDateShort(msg.internal_date)}\nSubject: ${msg.subject}\n\n${activeDetail.textBody ?? msg.snippet ?? ""}`
      );
      setComposeThreadId(undefined);
      setComposeInReplyTo(undefined);
    }
    setComposeOpen(true);
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setStatusNote(null);
    try {
      const res = await fetch("/api/gmail/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: composeAccountId,
          to: composeTo,
          cc: composeCc || undefined,
          subject: composeSubject,
          bodyText: composeBody,
          threadId: composeThreadId,
          inReplyTo: composeInReplyTo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusNote(data.error ?? "Failed to send email.");
        return;
      }
      setComposeOpen(false);
      setStatusNote("Email sent via Gmail.");
      const listRes = await fetch("/api/gmail/messages?section=all");
      const listData = await listRes.json();
      if (listRes.ok && Array.isArray(listData.emails)) {
        setEmails(listData.emails);
      }
    } catch {
      setStatusNote("Network error sending email.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Mail Command Bar */}
      <div className="shrink-0 border-b border-border-subtle bg-surface px-3 sm:px-4 py-2 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              size="sm"
              disabled={accounts.length === 0}
              onClick={openComposeNew}
            >
              <PenSquare className="h-3.5 w-3.5" />
              Compose
            </Button>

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
              {syncing ? "Syncing Gmail…" : "Sync Gmail"}
            </Button>

            {accounts.length > 0 ? (
              <select
                aria-label="Filter by Gmail account"
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="h-8 rounded-md border border-border-subtle bg-surface-alt px-2 text-xs text-ink focus:outline-none max-w-[180px]"
              >
                <option value="all">All accounts</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.account_label || acc.email}
                  </option>
                ))}
              </select>
            ) : null}

            <div className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-alt px-2 h-8">
              <Calendar className="h-3.5 w-3.5 text-ink-muted" />
              <select
                aria-label="Filter emails by date"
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
              </select>
            </div>

            <button
              type="button"
              onClick={() => setUnreadOnly((v) => !v)}
              className={cn(
                "h-8 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer",
                unreadOnly
                  ? "border-accent/40 bg-selected text-accent"
                  : "border-border-subtle bg-surface-alt text-ink-secondary hover:bg-hover"
              )}
            >
              Unread
            </button>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-ink-muted absolute left-2.5 top-2.5 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search subject, sender, recipient…"
              aria-label="Search emails"
              className="h-8 w-48 sm:w-64 rounded-md border border-border-subtle bg-surface-alt pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-xs">
          {SECTIONS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={cn(
                "px-2.5 py-1 rounded-md whitespace-nowrap transition-colors cursor-pointer",
                section === tab.id
                  ? "bg-selected text-accent font-medium border border-accent/25"
                  : "text-ink-secondary hover:bg-hover hover:text-ink"
              )}
            >
              {tab.label}
            </button>
          ))}
          <Link
            href="/attachments"
            className="ml-auto px-2.5 py-1 rounded-md text-ink-secondary hover:bg-hover hover:text-ink whitespace-nowrap inline-flex items-center gap-1"
          >
            <Paperclip className="h-3 w-3" />
            Attachment Explorer
          </Link>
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

      {/* Main Split-Pane Mail Workspace */}
      {accounts.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
          <div className="h-12 w-12 rounded-xl border border-border-subtle bg-surface flex items-center justify-center text-ink-muted">
            <Mail className="h-6 w-6" />
          </div>
          <h2 className="text-sm font-semibold text-ink">
            No Gmail accounts connected
          </h2>
          <p className="text-xs text-ink-secondary max-w-md">
            Connect one or more Google accounts to read, search, compose, and
            manage emails across all inboxes.
          </p>
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover"
          >
            <Link2 className="h-3.5 w-3.5" />
            Go to Connected Accounts
          </Link>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Message List */}
          <div
            className={cn(
              "w-full md:w-[370px] lg:w-[410px] shrink-0 border-r border-border-subtle bg-surface overflow-y-auto",
              mobileReadingOpen ? "hidden md:block" : "block"
            )}
          >
            {filteredEmails.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-xs text-ink-muted">
                <Inbox className="h-6 w-6 mx-auto" />
                <p>No emails in this view.</p>
                <p>Click Sync Gmail to pull the latest messages.</p>
              </div>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {filteredEmails.map((email) => {
                  const isSelected = selectedId === email.id;
                  return (
                    <li
                      key={email.id}
                      onClick={() => handleSelectEmail(email)}
                      className={cn(
                        "px-3.5 py-3 cursor-pointer transition-colors space-y-1",
                        isSelected ? "bg-selected" : "hover:bg-hover"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          {!email.is_read ? (
                            <span
                              title="Unread"
                              className="h-2 w-2 rounded-full bg-accent shrink-0"
                            />
                          ) : null}
                          <span
                            className={cn(
                              "truncate",
                              email.is_read
                                ? "text-ink-secondary"
                                : "font-semibold text-ink"
                            )}
                          >
                            {email.from_name || email.from_email}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {email.has_attachments ? (
                            <Paperclip className="h-3 w-3 text-ink-muted" />
                          ) : null}
                          <button
                            type="button"
                            aria-label={email.is_starred ? "Unstar" : "Star"}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleMessageAction(
                                email.id,
                                email.is_starred ? "unstar" : "star"
                              );
                            }}
                            className="cursor-pointer"
                          >
                            <Star
                              className={cn(
                                "h-3.5 w-3.5",
                                email.is_starred
                                  ? "text-amber-500 fill-amber-400"
                                  : "text-ink-muted"
                              )}
                            />
                          </button>
                        </div>
                      </div>

                      <p
                        className={cn(
                          "text-xs truncate",
                          email.is_read
                            ? "text-ink"
                            : "font-semibold text-ink"
                        )}
                      >
                        {email.subject}
                      </p>

                      {email.snippet ? (
                        <p className="text-[11px] text-ink-muted truncate">
                          {email.snippet}
                        </p>
                      ) : null}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <Badge>
                          {accountEmailById.get(email.connected_account_id) ??
                            "Gmail"}
                        </Badge>
                        <span className="text-[10px] text-ink-muted">
                          {formatDateShort(email.internal_date)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Reading Pane */}
          <div
            className={cn(
              "flex-1 flex-col min-w-0 bg-canvas overflow-hidden",
              mobileReadingOpen ? "flex" : "hidden md:flex"
            )}
          >
            {detailLoading && !activeDetail ? (
              <div className="flex-1 flex items-center justify-center text-xs text-ink-muted gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading message…
              </div>
            ) : activeDetail ? (
              <>
                <div className="shrink-0 border-b border-border-subtle bg-surface p-4 space-y-3">
                  <button
                    type="button"
                    onClick={() => setMobileReadingOpen(false)}
                    className="md:hidden inline-flex items-center gap-1.5 text-xs text-accent font-medium mb-1 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to list
                  </button>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-base font-semibold text-ink">
                        {activeDetail.email.subject}
                      </h2>
                      <div className="text-xs text-ink-secondary space-y-0.5">
                        <p>
                          <span className="text-ink-muted">From:</span>{" "}
                          <span className="font-medium text-ink">
                            {activeDetail.email.from_name
                              ? `${activeDetail.email.from_name} <${activeDetail.email.from_email}>`
                              : activeDetail.email.from_email}
                          </span>
                        </p>
                        {activeDetail.email.to_addresses.length > 0 ? (
                          <p>
                            <span className="text-ink-muted">To:</span>{" "}
                            {activeDetail.email.to_addresses
                              .map((r) => r.email)
                              .join(", ")}
                          </p>
                        ) : null}
                        <p className="text-[11px] text-ink-muted">
                          {formatDateShort(activeDetail.email.internal_date)} ·{" "}
                          {accountEmailById.get(
                            activeDetail.email.connected_account_id
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={actionBusy}
                        onClick={() => openReplyOrForward("reply")}
                      >
                        <Reply className="h-3.5 w-3.5" />
                        Reply
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={actionBusy}
                        onClick={() => openReplyOrForward("forward")}
                      >
                        <Forward className="h-3.5 w-3.5" />
                        Forward
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={actionBusy}
                        onClick={() =>
                          handleMessageAction(
                            activeDetail.email.id,
                            activeDetail.email.is_read ? "markUnread" : "markRead"
                          )
                        }
                        title={
                          activeDetail.email.is_read
                            ? "Mark unread"
                            : "Mark read"
                        }
                      >
                        <MailOpen className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={actionBusy}
                        onClick={() =>
                          handleMessageAction(activeDetail.email.id, "archive")
                        }
                        title="Archive"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </Button>
                      {activeDetail.email.is_trash ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={actionBusy}
                            onClick={() =>
                              handleMessageAction(activeDetail.email.id, "untrash")
                            }
                            title="Restore from Trash"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={actionBusy}
                            onClick={() =>
                              handleDeletePermanent(activeDetail.email.id)
                            }
                            title="Delete permanently"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={actionBusy}
                          onClick={() =>
                            handleMessageAction(activeDetail.email.id, "trash")
                          }
                          title="Move to Trash"
                          className="text-red-600 dark:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {activeDetail.attachments.length > 0 ? (
                    <div className="pt-2 border-t border-border-subtle flex flex-wrap gap-2">
                      {activeDetail.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface-alt px-2.5 py-1 text-xs text-ink"
                        >
                          <Paperclip className="h-3 w-3 text-accent shrink-0" />
                          {isPreviewableAttachmentMime(att.mime_type) ? (
                            <button
                              type="button"
                              onClick={() => setPreviewAttachment(att)}
                              className="truncate max-w-[180px] hover:text-accent hover:underline cursor-pointer"
                            >
                              {att.filename}
                            </button>
                          ) : (
                            <span className="truncate max-w-[180px]">
                              {att.filename}
                            </span>
                          )}
                          <span className="text-[10px] text-ink-muted">
                            ({formatBytes(att.size_bytes)})
                          </span>
                          <a
                            href={`/api/gmail/attachments/${att.id}?mode=download`}
                            title={`Download ${att.filename}`}
                            aria-label={`Download ${att.filename}`}
                            className="text-ink-muted hover:text-accent ml-1"
                          >
                            <Download className="h-3 w-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {activeDetail.sanitizedHtmlDocument && !loadRemoteImages ? (
                    <div className="flex items-center justify-between rounded-md bg-surface-alt border border-border-subtle px-3 py-1.5 text-[11px] text-ink-secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <ImageOff className="h-3.5 w-3.5" />
                        Remote images are blocked to protect your privacy.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailLoading(true);
                          setLoadRemoteImages(true);
                        }}
                        className="text-accent hover:underline font-medium cursor-pointer"
                      >
                        Load remote images
                      </button>
                    </div>
                  ) : null}
                </div>

                {/* Sandboxed Email Body */}
                <div className="flex-1 overflow-auto p-4">
                  {activeDetail.sanitizedHtmlDocument ? (
                    <iframe
                      title={activeDetail.email.subject}
                      sandbox="allow-popups allow-popups-to-escape-sandbox"
                      srcDoc={activeDetail.sanitizedHtmlDocument}
                      className="w-full h-full min-h-[420px] rounded-lg border border-border-subtle bg-white"
                    />
                  ) : (
                    <pre className="whitespace-pre-wrap rounded-lg border border-border-subtle bg-surface p-4 text-xs text-ink font-sans leading-relaxed">
                      {activeDetail.textBody || activeDetail.email.snippet || "(Empty message)"}
                    </pre>
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-xs text-ink-muted space-y-2">
                <Mail className="h-7 w-7" />
                <p>Select an email to read it safely.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Compose / Reply / Forward Modal */}
      {composeOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Compose Email"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
        >
          <form
            onSubmit={handleSendEmail}
            className="w-full max-w-xl rounded-xl border border-border-strong bg-surface shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="h-11 px-4 border-b border-border-subtle bg-surface-alt flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">New Message</span>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                aria-label="Close compose"
                className="h-7 w-7 rounded-md hover:bg-hover flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="space-y-1">
                <Label htmlFor="composeFrom">From account</Label>
                <select
                  id="composeFrom"
                  value={composeAccountId}
                  onChange={(e) => setComposeAccountId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-ink"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.email}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="composeTo">To</Label>
                  <Input
                    id="composeTo"
                    value={composeTo}
                    onChange={(e) => setComposeTo(e.target.value)}
                    placeholder="recipient@example.com"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="composeCc">Cc (optional)</Label>
                  <Input
                    id="composeCc"
                    value={composeCc}
                    onChange={(e) => setComposeCc(e.target.value)}
                    placeholder="cc@example.com"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="composeSubject">Subject</Label>
                <Input
                  id="composeSubject"
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Subject"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="composeBody">Message</Label>
                <textarea
                  id="composeBody"
                  rows={8}
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  required
                  className="w-full rounded-md border border-border-strong bg-surface p-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-border-subtle bg-surface-alt flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setComposeOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={sending}>
                {sending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      <AttachmentPreviewModal
        attachment={previewAttachment}
        accountEmail={
          previewAttachment
            ? accountEmailById.get(previewAttachment.connected_account_id)
            : undefined
        }
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
}
