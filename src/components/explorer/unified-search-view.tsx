"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Download,
  ExternalLink,
  FileText,
  HardDrive,
  Mail,
  Paperclip,
  Search,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/card";
import { formatBytes, formatDateShort } from "@/lib/explorer/format";
import type {
  AttachmentRecord,
  ConnectedAccountSafe,
  EmailRecord,
  FileRecord,
} from "@/types/database";

interface UnifiedSearchViewProps {
  initialQuery: string;
  initialAccountId: string;
  initialType: "all" | "files" | "emails" | "attachments" | "accounts";
  initialDateFrom: string;
  initialDateTo: string;
  accounts: ConnectedAccountSafe[];
  initialResults: {
    accounts: ConnectedAccountSafe[];
    files: FileRecord[];
    emails: EmailRecord[];
    attachments: AttachmentRecord[];
  };
}

export function UnifiedSearchView({
  initialQuery,
  initialAccountId,
  initialType,
  initialDateFrom,
  initialDateTo,
  accounts,
  initialResults,
}: UnifiedSearchViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [accountId, setAccountId] = useState(initialAccountId);
  const [entityType, setEntityType] = useState<
    "all" | "files" | "emails" | "attachments" | "accounts"
  >(initialType);
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [results, setResults] = useState(initialResults);
  const [searching, setSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const accountMap = new Map(
    accounts.map((a) => [a.id, a.account_label || a.display_name || a.email])
  );

  async function runSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ accounts: [], files: [], emails: [], attachments: [] });
      return;
    }

    setSearching(true);
    setErrorMsg(null);
    const params = new URLSearchParams({ q: trimmed, type: entityType });
    if (accountId && accountId !== "all") params.set("accountId", accountId);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);

    try {
      const res = await fetch(`/api/explorer/search?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Search failed.");
      }
      setResults({
        accounts: data.accounts ?? [],
        files: data.files ?? [],
        emails: data.emails ?? [],
        attachments: data.attachments ?? [],
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setSearching(false);
    }
  }

  const totalHits =
    results.accounts.length +
    results.files.length +
    results.emails.length +
    results.attachments.length;

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            Unified Search
          </h1>
          <p className="text-xs text-ink-secondary">
            Search across Google Drive files, Photos media, Gmail subjects &amp;
            senders, attachments, and connected accounts.
          </p>
        </div>
        <Badge variant="neutral">
          {totalHits} {totalHits === 1 ? "result" : "results"}
        </Badge>
      </div>

      <Card className="p-4">
        <form onSubmit={runSearch} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-ink-muted absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search filenames, file types, email subjects, senders, or accounts…"
                className="w-full h-9 rounded-md border border-border bg-surface pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="h-9 px-4 rounded-md bg-accent text-accent-fg text-xs font-medium hover:opacity-95 disabled:opacity-50"
            >
              {searching ? "Searching…" : "Search"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <select
              value={entityType}
              onChange={(e) =>
                setEntityType(
                  e.target.value as
                    | "all"
                    | "files"
                    | "emails"
                    | "attachments"
                    | "accounts"
                )
              }
              aria-label="Filter result category"
              className="h-8 px-2.5 rounded-md border border-border bg-surface text-xs text-ink"
            >
              <option value="all">All categories</option>
              <option value="files">Files &amp; Media</option>
              <option value="emails">Emails</option>
              <option value="attachments">Attachments</option>
              <option value="accounts">Connected Accounts</option>
            </select>

            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              aria-label="Filter by account"
              className="h-8 px-2.5 rounded-md border border-border bg-surface text-xs text-ink"
            >
              <option value="all">All connected accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.account_label || acc.email}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="From date"
              className="h-8 px-2.5 rounded-md border border-border bg-surface text-xs text-ink"
            />

            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              className="h-8 px-2.5 rounded-md border border-border bg-surface text-xs text-ink"
            />
          </div>
        </form>
      </Card>

      {errorMsg && (
        <div className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {errorMsg}
        </div>
      )}

      {!query.trim() ? (
        <Card className="p-10 text-center text-xs text-ink-secondary">
          Enter a search keyword above to search across your synced Google Drive,
          Google Photos, and Gmail workspaces.
        </Card>
      ) : totalHits === 0 ? (
        <Card className="p-10 text-center text-xs text-ink-secondary">
          No indexed files, emails, attachments, or accounts matched &ldquo;{query}
          &rdquo;.
        </Card>
      ) : (
        <div className="space-y-5">
          {results.accounts.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-2 bg-surface-alt">
                <HardDrive className="h-3.5 w-3.5 text-accent" />
                <h2 className="text-xs font-semibold text-ink">
                  Connected Accounts ({results.accounts.length})
                </h2>
              </div>
              <div className="divide-y divide-border-subtle">
                {results.accounts.map((acc) => (
                  <Link
                    key={acc.id}
                    href={`/this-pc/${acc.id}`}
                    className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-hover transition-colors"
                  >
                    <div>
                      <div className="font-medium text-ink">
                        {acc.account_label || acc.display_name || acc.email}
                      </div>
                      <div className="text-[11px] text-ink-muted">{acc.email}</div>
                    </div>
                    <Badge variant="success">Open Drive</Badge>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {results.files.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-2 bg-surface-alt">
                <FileText className="h-3.5 w-3.5 text-accent" />
                <h2 className="text-xs font-semibold text-ink">
                  Files &amp; Media ({results.files.length})
                </h2>
              </div>
              <div className="divide-y divide-border-subtle">
                {results.files.map((f) => (
                  <div
                    key={f.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-ink truncate">{f.name}</div>
                      <div className="text-[11px] text-ink-muted flex flex-wrap items-center gap-2">
                        <span>{accountMap.get(f.connected_account_id) ?? "Drive"}</span>
                        <span>•</span>
                        <span>{f.file_category}</span>
                        <span>•</span>
                        <span>{formatBytes(f.size_bytes)}</span>
                        <span>•</span>
                        <span>{formatDateShort(f.external_modified_at)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={`/api/explorer/files/${f.id}/content?mode=download`}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-border bg-surface hover:bg-hover text-[11px] text-ink"
                      >
                        <Download className="h-3 w-3" />
                        Download
                      </a>
                      {f.web_view_link && (
                        <a
                          href={f.web_view_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-border bg-surface hover:bg-hover text-[11px] text-ink"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Open
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {results.emails.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-2 bg-surface-alt">
                <Mail className="h-3.5 w-3.5 text-accent" />
                <h2 className="text-xs font-semibold text-ink">
                  Emails ({results.emails.length})
                </h2>
              </div>
              <div className="divide-y divide-border-subtle">
                {results.emails.map((em) => (
                  <Link
                    key={em.id}
                    href={`/emails?q=${encodeURIComponent(em.subject || em.from_email)}`}
                    className="block px-4 py-2.5 text-xs hover:bg-hover transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink truncate">
                        {em.subject || "(No subject)"}
                      </span>
                      <span className="text-[11px] text-ink-muted shrink-0">
                        {formatDateShort(em.internal_date)}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-secondary truncate">
                      {em.from_name ? `${em.from_name} <${em.from_email}>` : em.from_email}
                      {" · "}
                      {accountMap.get(em.connected_account_id) ?? "Gmail"}
                    </div>
                    {em.snippet && (
                      <p className="text-[11px] text-ink-muted truncate mt-0.5">
                        {em.snippet}
                      </p>
                    )}
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {results.attachments.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-2 bg-surface-alt">
                <Paperclip className="h-3.5 w-3.5 text-accent" />
                <h2 className="text-xs font-semibold text-ink">
                  Gmail Attachments ({results.attachments.length})
                </h2>
              </div>
              <div className="divide-y divide-border-subtle">
                {results.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-ink truncate">
                        {att.filename}
                      </div>
                      <div className="text-[11px] text-ink-muted truncate">
                        {att.sender_email ?? "Unknown sender"} ·{" "}
                        {att.email_subject ?? "(No subject)"} ·{" "}
                        {formatBytes(att.size_bytes)}
                      </div>
                    </div>
                    <a
                      href={`/api/gmail/attachments/${att.id}?mode=download`}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-border bg-surface hover:bg-hover text-[11px] text-ink shrink-0"
                    >
                      <Download className="h-3 w-3" />
                      Download
                    </a>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
