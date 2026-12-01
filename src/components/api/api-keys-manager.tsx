"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  Check,
  Copy,
  Globe,
  KeyRound,
  Plus,
  RefreshCw,
  Shield,
  Terminal,
  Trash2,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/card";
import { formatDateShort } from "@/lib/explorer/format";
import type { ApiKeySafe, ApiLogRecord } from "@/types/database";

const SCOPE_OPTIONS = [
  { id: "read:accounts", label: "read:accounts", hint: "List connected Google accounts" },
  { id: "read:storage", label: "read:storage", hint: "Aggregated & per-account quota analytics" },
  { id: "read:files", label: "read:files", hint: "Files, pictures, videos, docs, recent, download" },
  { id: "write:files", label: "write:files", hint: "Intelligent file uploads to Google Drive" },
  { id: "read:emails", label: "read:emails", hint: "List & read sanitized Gmail messages" },
  { id: "read:attachments", label: "read:attachments", hint: "List indexed Gmail attachments" },
  { id: "read:search", label: "read:search", hint: "Unified search across all modules" },
] as const;

const ENDPOINT_DOCS = [
  { method: "GET", path: "/api/v1/accounts", scope: "read:accounts", desc: "Connected Google accounts (safe projection)" },
  { method: "GET", path: "/api/v1/storage", scope: "read:storage", desc: "Aggregated and per-account Drive quota stats" },
  { method: "GET", path: "/api/v1/files", scope: "read:files", desc: "Paginated files with accountId, folderId, category, q" },
  { method: "GET", path: "/api/v1/files/:id", scope: "read:files", desc: "File metadata or content stream (?download=true)" },
  { method: "POST", path: "/api/v1/files/upload", scope: "write:files", desc: "Multipart upload with auto/manual quota routing" },
  { method: "GET", path: "/api/v1/pictures", scope: "read:files", desc: "Paginated photos and image files" },
  { method: "GET", path: "/api/v1/videos", scope: "read:files", desc: "Paginated video files" },
  { method: "GET", path: "/api/v1/documents", scope: "read:files", desc: "Paginated documents, spreadsheets, PDFs" },
  { method: "GET", path: "/api/v1/emails", scope: "read:emails", desc: "Paginated Gmail messages with section & q filters" },
  { method: "GET", path: "/api/v1/emails/:id", scope: "read:emails", desc: "Full Gmail message with sanitized HTML & attachments" },
  { method: "GET", path: "/api/v1/attachments", scope: "read:attachments", desc: "Paginated indexed Gmail attachments" },
  { method: "GET", path: "/api/v1/search", scope: "read:search", desc: "Unified search across files, emails, attachments, accounts" },
  { method: "GET", path: "/api/v1/recent", scope: "read:files", desc: "Recent Drive files, app uploads, and optional recent emails" },
] as const;

interface ApiKeysManagerProps {
  initialKeys: ApiKeySafe[];
  initialLogs: ApiLogRecord[];
  serverNowMs: number;
}

export function ApiKeysManager({
  initialKeys,
  initialLogs,
  serverNowMs,
}: ApiKeysManagerProps) {
  const [keys, setKeys] = useState<ApiKeySafe[]>(initialKeys);
  const [logs, setLogs] = useState<ApiLogRecord[]>(initialLogs);
  const nowMs = serverNowMs;

  const [name, setName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    "read:accounts",
    "read:storage",
    "read:files",
    "read:emails",
    "read:attachments",
    "read:search",
  ]);
  const [rateLimitPerMin, setRateLimitPerMin] = useState<number>(60);
  const [expiresInDays, setExpiresInDays] = useState<string>("90");

  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdRawKey, setCreatedRawKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const activeCount = keys.filter(
    (k) =>
      !k.revoked_at &&
      (!k.expires_at || new Date(k.expires_at).getTime() > nowMs)
  ).length;

  function toggleScope(scopeId: string) {
    setSelectedScopes((prev) =>
      prev.includes(scopeId)
        ? prev.filter((item) => item !== scopeId)
        : [...prev, scopeId]
    );
  }

  async function refreshKeysAndLogs() {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/keys", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to refresh API keys.");
      }
      setKeys(data.keys ?? []);
      setLogs(data.logs ?? []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to refresh API keys."
      );
    } finally {
      setRefreshing(false);
    }
  }

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg("Please enter a key name.");
      return;
    }
    if (selectedScopes.length === 0) {
      setErrorMsg("Select at least one permission scope.");
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    setCreatedRawKey(null);
    setCopiedKey(false);

    const parsedExpiry =
      expiresInDays === "never" ? null : Number.parseInt(expiresInDays, 10);

    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          scopes: selectedScopes,
          rateLimitPerMin,
          expiresInDays: Number.isFinite(parsedExpiry) ? parsedExpiry : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to generate API key.");
      }

      if (data.key) {
        setKeys((prev) => [data.key as ApiKeySafe, ...prev]);
      }
      setCreatedRawKey(data.rawKey ?? null);
      setName("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to generate API key."
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string, keyName: string) {
    setRevokingId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/keys/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? `Failed to revoke ${keyName}.`);
      }
      const revokedIso = new Date().toISOString();
      setKeys((prev) =>
        prev.map((k) => (k.id === id ? { ...k, revoked_at: revokedIso } : k))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to revoke API key.");
    } finally {
      setRevokingId(null);
    }
  }

  async function handleCopyRawKey() {
    if (!createdRawKey) return;
    await navigator.clipboard.writeText(createdRawKey);
    setCopiedKey(true);
  }

  const integrationSnippet = `// Server-side backend / Next.js API route on your website
const res = await fetch("https://your-explorer-domain.com/api/v1/files?limit=20", {
  headers: {
    Authorization: \`Bearer \${process.env.UCE_API_KEY}\`,
  },
  cache: "no-store",
});
const data = await res.json();`;

  async function handleCopySnippet() {
    await navigator.clipboard.writeText(integrationSnippet);
    setCopiedSnippet(true);
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            API Management
          </h1>
          <p className="text-xs text-ink-secondary">
            Issue scoped REST API keys for{" "}
            <code className="font-mono">/api/v1/*</code> integrations with
            sliding-window rate limits and usage logging.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral">{activeCount} active keys</Badge>
          <Link
            href="/connect-website"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-surface hover:bg-surface-hover text-xs font-medium text-ink"
          >
            <Globe className="h-3.5 w-3.5 text-accent" />
            Website Setup Steps
          </Link>
          <button
            type="button"
            onClick={refreshKeysAndLogs}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-surface hover:bg-surface-hover text-xs font-medium text-ink disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      <Card className="p-3.5 bg-surface-alt flex items-start gap-2.5 text-xs text-ink-secondary">
        <Shield className="h-4 w-4 text-accent shrink-0 mt-0.5" />
        <span>
          Raw API keys use <code className="font-mono text-[11px]">uce_live_…</code>{" "}
          format and are hashed with HMAC-SHA256 before storage in{" "}
          <code className="font-mono text-[11px]">public.api_keys</code>. A key
          is shown only once upon creation and cannot be recovered afterward.
        </span>
      </Card>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {createdRawKey && (
        <Card className="p-4 border-accent/50 bg-accent/5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <KeyRound className="h-4 w-4 text-accent" />
              Copy your new API key now — it will not be shown again
            </div>
            <button
              type="button"
              onClick={handleCopyRawKey}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-accent text-accent-fg text-[11px] font-medium hover:opacity-95"
            >
              {copiedKey ? (
                <>
                  <Check className="h-3 w-3" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy Key
                </>
              )}
            </button>
          </div>
          <pre className="p-2.5 rounded-md border border-border-subtle bg-surface font-mono text-xs text-ink overflow-x-auto select-all">
            {createdRawKey}
          </pre>
        </Card>
      )}

      {/* Create Key Form */}
      <Card className="p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Plus className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold text-ink">Generate New API Key</h2>
        </div>

        <form onSubmit={handleCreateKey} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                Key Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. CLI Sync Script"
                maxLength={80}
                className="w-full h-9 px-3 rounded-md border border-border bg-surface text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                Rate Limit (requests / min)
              </label>
              <input
                type="number"
                min={1}
                max={6000}
                value={rateLimitPerMin}
                onChange={(e) =>
                  setRateLimitPerMin(
                    Math.min(6000, Math.max(1, Number(e.target.value) || 60))
                  )
                }
                className="w-full h-9 px-3 rounded-md border border-border bg-surface text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                Expiration
              </label>
              <select
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-border bg-surface text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              >
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="365">1 year</option>
                <option value="never">No expiration</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-[11px] font-medium text-ink-secondary">
              Granted Scopes
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {SCOPE_OPTIONS.map((scope) => {
                const checked = selectedScopes.includes(scope.id);
                return (
                  <label
                    key={scope.id}
                    className={`flex items-start gap-2 rounded-md border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                      checked
                        ? "border-accent/60 bg-accent/5 text-ink"
                        : "border-border-subtle bg-surface-alt/50 text-ink-secondary hover:bg-surface-hover"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleScope(scope.id)}
                      className="mt-0.5 rounded border-border accent-accent"
                    />
                    <span className="min-w-0">
                      <span className="block font-mono text-[11px] font-medium text-ink">
                        {scope.label}
                      </span>
                      <span className="block text-[11px] text-ink-muted">
                        {scope.hint}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-accent text-accent-fg text-xs font-medium hover:opacity-95 disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {creating ? "Generating…" : "Generate API Key"}
            </button>
          </div>
        </form>
      </Card>

      {/* Issued Keys Table */}
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">Issued API Keys</h2>
          <span className="text-[11px] text-ink-muted">
            {keys.length} {keys.length === 1 ? "key" : "keys"} total
          </span>
        </div>

        {keys.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-secondary">
            No API keys issued yet. Generate one above to authenticate requests
            to <code className="font-mono">/api/v1/*</code>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-alt text-ink-secondary">
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Prefix</th>
                  <th className="px-4 py-2.5 font-medium">Scopes</th>
                  <th className="px-4 py-2.5 font-medium">Rate Limit</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Last Used</th>
                  <th className="px-4 py-2.5 font-medium">Expires</th>
                  <th className="px-4 py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => {
                  const isRevoked = Boolean(k.revoked_at);
                  const isExpired = Boolean(
                    !isRevoked &&
                      k.expires_at &&
                      new Date(k.expires_at).getTime() <= nowMs
                  );
                  return (
                    <tr
                      key={k.id}
                      className="border-b border-border-subtle last:border-b-0"
                    >
                      <td className="px-4 py-2.5 font-medium text-ink">
                        {k.name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-ink-secondary">
                        {k.key_prefix}…
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {k.scopes.map((s) => (
                            <span
                              key={s}
                              className="px-1.5 py-0.5 rounded bg-surface-alt border border-border-subtle font-mono text-[10px] text-ink-secondary"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary tabular-nums">
                        {k.rate_limit_per_min}/min
                      </td>
                      <td className="px-4 py-2.5">
                        {isRevoked ? (
                          <Badge variant="danger">Revoked</Badge>
                        ) : isExpired ? (
                          <Badge variant="warning">Expired</Badge>
                        ) : (
                          <Badge variant="success">Active</Badge>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-ink-muted">
                        {formatDateShort(k.last_used_at)}
                      </td>
                      <td className="px-4 py-2.5 text-ink-muted">
                        {k.expires_at ? formatDateShort(k.expires_at) : "Never"}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {!isRevoked && (
                          <button
                            type="button"
                            disabled={revokingId === k.id}
                            onClick={() => handleRevoke(k.id, k.name)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-border hover:border-danger/50 hover:bg-danger/10 text-[11px] text-danger disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            {revokingId === k.id ? "Revoking…" : "Revoke"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Endpoint Reference + Recent Logs */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-border-subtle flex items-center gap-2">
            <Terminal className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-ink">
              Public REST API Reference (<code className="font-mono">/api/v1/*</code>)
            </h2>
          </div>
          <div className="p-3 bg-surface-alt/60 border-b border-border-subtle font-mono text-[11px] text-ink-secondary overflow-x-auto">
            curl -H &quot;Authorization: Bearer uce_live_YOUR_KEY&quot; &quot;/api/v1/storage&quot;
          </div>
          <div className="divide-y divide-border-subtle max-h-96 overflow-y-auto">
            {ENDPOINT_DOCS.map((ep) => (
              <div
                key={`${ep.method}-${ep.path}`}
                className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold ${
                        ep.method === "POST"
                          ? "bg-accent/15 text-accent"
                          : "bg-surface-alt text-ink"
                      }`}
                    >
                      {ep.method}
                    </span>
                    <code className="font-mono text-[11px] text-ink">
                      {ep.path}
                    </code>
                  </div>
                  <p className="text-[11px] text-ink-muted mt-0.5">{ep.desc}</p>
                </div>
                <span className="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface-alt border border-border-subtle text-ink-secondary">
                  {ep.scope}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-ink">
                Recent API Request Logs
              </h2>
            </div>
            <span className="text-[11px] text-ink-muted">Latest 50</span>
          </div>

          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-secondary">
              No <code className="font-mono">/api/v1/*</code> requests recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border-subtle bg-surface-alt text-ink-secondary">
                    <th className="px-3 py-2 font-medium">Method</th>
                    <th className="px-3 py-2 font-medium">Endpoint</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Latency</th>
                    <th className="px-3 py-2 font-medium">When</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr
                      key={log.id}
                      className="border-b border-border-subtle last:border-b-0"
                    >
                      <td className="px-3 py-2 font-mono text-[11px] text-ink">
                        {log.method}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-ink-secondary truncate max-w-[180px]">
                        {log.endpoint}
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            log.status_code >= 500
                              ? "danger"
                              : log.status_code >= 400
                                ? "warning"
                                : "success"
                          }
                        >
                          {log.status_code}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-ink-muted tabular-nums">
                        {log.latency_ms} ms
                      </td>
                      <td className="px-3 py-2 text-ink-muted">
                        {formatDateShort(log.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Platform / Website Integration Guide */}
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-ink">
              Connect to Your Website or Platform
            </h2>
          </div>
          <button
            type="button"
            onClick={handleCopySnippet}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-border bg-surface hover:bg-hover text-[11px] font-medium text-ink"
          >
            {copiedSnippet ? (
              <>
                <Check className="h-3 w-3 text-accent" />
                Copied snippet
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy snippet
              </>
            )}
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <ol className="space-y-2.5 text-ink-secondary list-decimal list-inside">
            <li>
              <span className="font-medium text-ink">Connect &amp; sync accounts:</span>{" "}
              Link your Google accounts under{" "}
              <code className="font-mono text-[11px]">/accounts</code> and run an
              initial sync so files, storage quotas, and emails are indexed.
            </li>
            <li>
              <span className="font-medium text-ink">Create a least-privilege key:</span>{" "}
              Generate a key above with only the scopes your website needs (e.g.{" "}
              <code className="font-mono text-[11px]">read:files</code>,{" "}
              <code className="font-mono text-[11px]">write:files</code>).
            </li>
            <li>
              <span className="font-medium text-ink">Store in backend env vars:</span>{" "}
              Save <code className="font-mono text-[11px]">UCE_API_KEY</code> on your
              platform&apos;s server only. Never expose{" "}
              <code className="font-mono text-[11px]">uce_live_…</code> keys in
              frontend browser code.
            </li>
            <li>
              <span className="font-medium text-ink">Proxy via your backend:</span>{" "}
              Have your website&apos;s server/API routes send requests with{" "}
              <code className="font-mono text-[11px]">
                Authorization: Bearer &lt;key&gt;
              </code>{" "}
              or <code className="font-mono text-[11px]">x-api-key</code>.
            </li>
            <li>
              <span className="font-medium text-ink">Handle rate limits:</span>{" "}
              Monitor <code className="font-mono text-[11px]">X-RateLimit-Limit</code>{" "}
              and <code className="font-mono text-[11px]">X-RateLimit-Remaining</code>{" "}
              headers, and back off using{" "}
              <code className="font-mono text-[11px]">Retry-After</code> on HTTP{" "}
              <code className="font-mono text-[11px]">429</code>.
            </li>
          </ol>

          <div className="space-y-2">
            <div className="text-[11px] font-medium text-ink-secondary">
              Server-side integration example (Node.js / Next.js)
            </div>
            <pre className="p-3 rounded-md border border-border-subtle bg-surface-alt font-mono text-[11px] text-ink overflow-x-auto leading-relaxed">
              {integrationSnippet}
            </pre>
          </div>
        </div>
      </Card>
    </div>
  );
}
